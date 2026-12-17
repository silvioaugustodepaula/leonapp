// Keeps the shared Google Calendar "Leona" in step with the app's care reminders.
// The robot (a Google service account) owns nothing: the calendar is shared with it.
// Each reminder maps to one event with a fixed id, so a run can create, update or delete it without a lookup table.

const hex = s => [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');
export const idEvento = lemId => 'lem' + hex(lemId);   // base32hex-safe: Google accepts only 0-9 and a-v
const RR = { d: 'DAILY', w: 'WEEKLY', m: 'MONTHLY', y: 'YEARLY' };
const mais1 = s => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const fimHora = (dia, h, min) => { const [a, b] = h.split(':').map(Number), t = a * 60 + b + min; const d = t >= 1440 ? mais1(dia) : dia, m = t % 1440;
  return `${d}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`; };

// The events the calendar should hold, keyed by event id. Pure: tested in agenda.test.mjs.
export function desejados(docs) {
  const out = {};
  for (const d of docs) {
    const x = d.data || {};
    if (d.col !== 'lembretes' || !/^\d{4}-\d\d-\d\d$/.test(x.proxima || '')) continue;
    const h = /^\d\d:\d\d$/.test(x.hora || '') ? x.hora : '';
    const ev = {
      summary: `Leona: ${x.titulo || 'cuidado'}`,
      description: [x.notas, 'Marcado pelo Leonapp. Para mudar, edite o lembrete no app.'].filter(Boolean).join('\n\n'),
      start: h ? { dateTime: `${x.proxima}T${h}:00`, timeZone: 'America/Sao_Paulo' } : { date: x.proxima },
      end: h ? { dateTime: fimHora(x.proxima, h, 60), timeZone: 'America/Sao_Paulo' } : { date: mais1(x.proxima) },
      extendedProperties: { private: { leonapp: '1' } },
    };
    if (x.n > 0 && RR[x.un]) ev.recurrence = [`RRULE:FREQ=${RR[x.un]};INTERVAL=${x.n}`];
    out[idEvento(d.id)] = ev;
  }
  return out;
}

// what Google gives back for the fields we set, to tell whether an update is needed
export const assinatura = e => JSON.stringify([e.summary, e.description || '', e.start?.dateTime?.slice(0, 19) || e.start?.date, e.end?.dateTime?.slice(0, 19) || e.end?.date, e.recurrence || []]);

// Google access token for the robot, from its JSON key (RS256 JWT, no library)
async function token(sa) {
  const b64 = o => btoa(typeof o === 'string' ? o : String.fromCharCode(...new Uint8Array(o))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const now = Math.floor(Date.now() / 1000);
  const corpo = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/calendar.events', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const k = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const jwt = corpo + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k, new TextEncoder().encode(corpo)));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  const j = await r.json();
  if (!j.access_token) throw new Error('token do Google: ' + (j.error_description || j.error || r.status));
  return j.access_token;
}

// One pass: create what is missing, update what changed, delete what the app no longer has. Returns counts.
export async function sincroniza(sa, agenda, docs) {
  const tk = await token(sa), base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(agenda)}/events`;
  const api = async (url, init = {}) => { const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' } });
    if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error(`agenda ${init.method || 'GET'} ${r.status}: ${(await r.text()).slice(0, 200)}`); return r; };
  const quero = desejados(docs), tem = {};
  let page = '';
  do {   // only events the app made (private property leonapp=1); people's own events in the calendar are left alone
    const j = await (await api(`${base}?privateExtendedProperty=leonapp%3D1&maxResults=2500&showDeleted=true${page ? '&pageToken=' + page : ''}`)).json();
    for (const e of j.items || []) tem[e.id] = e;
    page = j.nextPageToken || '';
  } while (page);
  const n = { criados: 0, alterados: 0, apagados: 0 };
  for (const [id, ev] of Object.entries(quero)) {
    const e = tem[id];
    if (!e) { await api(base, { method: 'POST', body: JSON.stringify({ id, ...ev }) }); n.criados++; }
    else if (e.status === 'cancelled' || assinatura(e) !== assinatura(ev)) { await api(`${base}/${id}`, { method: 'PUT', body: JSON.stringify({ ...ev, status: 'confirmed' }) }); n.alterados++; }
  }
  for (const [id, e] of Object.entries(tem)) if (!quero[id] && e.status !== 'cancelled') { await api(`${base}/${id}`, { method: 'DELETE' }); n.apagados++; }
  return n;
}
