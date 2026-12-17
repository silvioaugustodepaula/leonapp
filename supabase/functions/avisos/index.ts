// Leonapp push notifications. Called every 5 minutes by pg_cron (header x-cron),
// or by a signed-in member asking for a test notice ({teste: true}) or a calendar sync right now ({sincronizar: true}).
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { agora, devidos } from './regras.js';
import { sincroniza } from './agenda.js';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
// the shared Google Calendar "Leona": only once the robot's JSON key is set as the GOOGLE_SA secret
async function agenda(cfg: any, docs: any[]) {
  const sa = Deno.env.get('GOOGLE_SA');
  if (!sa || !cfg.agenda) return 'sem chave';
  try { return await sincroniza(JSON.parse(sa), cfg.agenda, docs.filter(d => d.col === 'lembretes')); }
  catch (e: any) { console.error('agenda', e?.message); return 'erro: ' + e?.message; }
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function enviar(subs: any[], aviso: any) {
  let n = 0;
  const payload = JSON.stringify({ title: aviso.title, body: aviso.body, tag: aviso.tag, url: aviso.url });
  for (const s of subs) {
    try { await webpush.sendNotification(s.sub, payload, { TTL: 3600 }); n++; }
    catch (e: any) {
      // the phone dropped this subscription (app uninstalled, permission removed): forget it
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('push_subs').delete().eq('endpoint', s.endpoint);
      else console.error('push', e?.statusCode, e?.body || e?.message);
    }
  }
  return n;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const { data: cfgRows, error: ce } = await sb.from('config').select('k,v');
  if (ce) return json({ erro: ce.message }, 500);
  const cfg = Object.fromEntries(cfgRows.map(r => [r.k, r.v]));
  webpush.setVapidDetails(cfg.vapid_subject, cfg.vapid_public, cfg.vapid_private);
  const body = await req.json().catch(() => ({}));

  // test notice for the member who asked, on every device of theirs
  if (req.headers.get('x-cron') !== cfg.cron) {
    if (!body?.teste && !body?.sincronizar) return json({ erro: 'não autorizado' }, 401);
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: u } = await sb.auth.getUser(jwt);
    const email = u?.user?.email;
    if (!email) return json({ erro: 'entre no app primeiro' }, 401);
    const { data: m } = await sb.from('membros').select('email').eq('email', email);
    if (!m?.length) return json({ erro: 'sem acesso' }, 403);
    if (body.sincronizar) {
      const { data: lems } = await sb.from('docs').select('col,id,data').eq('col', 'lembretes');
      return json({ agenda: await agenda(cfg, lems || []) });
    }
    const { data: subs } = await sb.from('push_subs').select('endpoint,sub').eq('email', email);
    const n = await enviar(subs || [], { title: 'Teste do Leonapp', body: 'Os avisos estão funcionando neste aparelho.', tag: 'teste', url: './' });
    return json({ enviados: n });
  }

  const { dia, min } = agora();
  const { data: docs, error: de } = await sb.from('docs').select('col,id,data').in('col', ['refeicoes', 'lembretes', 'comeu']);
  if (de) return json({ erro: de.message }, 500);
  const { data: subs } = await sb.from('push_subs').select('endpoint,sub,refeicoes,cuidados');
  let total = 0;
  for (const a of devidos(docs || [], dia, min)) {
    // claim the notice first, so a slow or repeated run never sends it twice
    const { error } = await sb.from('enviados').insert({ k: a.k });
    if (error) continue;
    total += await enviar((subs || []).filter(s => s[a.tipo]), a);
  }
  return json({ dia, min, enviados: total, agenda: await agenda(cfg, docs || []) });
});
