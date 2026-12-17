// Which notices are due right now. Pure, so it can be tested apart from the server.
// docs: [{col, id, data}] from the "docs" table; dia: today's date (YYYY-MM-DD, São Paulo); min: minutes since midnight
const minDe = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const mais1 = s => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const br = s => s.split('-').reverse().join('/');

export function devidos(docs, dia, min) {
  const out = [];
  const comeu = docs.find(d => d.col === 'comeu' && d.id === dia)?.data || {};
  for (const d of docs) {
    const x = d.data || {};
    // a meal: from its time until 30 min later (the job runs every 5 min), unless already ticked as given
    // a "só hoje" time set in the app wins over the usual one, for today only
    const hora = d.col === 'refeicoes' ? (comeu._horas?.[d.id] || x.hora || '') : '';
    if (d.col === 'refeicoes' && /^\d\d:\d\d$/.test(hora)) {
      const m = minDe(hora);
      if (min >= m && min < m + 30 && !comeu[d.id]) out.push({
        k: `ref:${d.id}:${dia}:${hora}`, tipo: 'refeicoes', title: 'Hora da comida da Leona',
        body: `${x.nome || 'Refeição'}${x.qtd ? ' · ' + x.qtd : ''}. Toque para marcar como dada.`, tag: `ref-${d.id}`, url: `./?ref=${encodeURIComponent(d.id)}#hoje`,
      });
    }
    // a care reminder: the evening before (19h), on the day (9h), and every morning while overdue
    if (d.col === 'lembretes' && /^\d{4}-\d\d-\d\d$/.test(x.proxima || '')) {
      const p = x.proxima, t = x.titulo || 'Cuidado da Leona';
      const base = { tipo: 'cuidados', tag: `lem-${d.id}`, url: './#saude' };
      const h = /^\d\d:\d\d$/.test(x.hora || '') ? x.hora : '';
      // with a time set: also one hour before it
      if (h && p === dia && min >= minDe(h) - 60 && min < minDe(h)) out.push({ ...base, k: `lem:${d.id}:${p}:1h`, title: `Daqui a 1 hora: ${t}`, body: `Às ${h}. Lembrete da Leona.` });
      // the 9h notice, unless a time before 10h makes the one-hour notice the morning one
      if (p === dia && min >= 9 * 60 && !(h && minDe(h) < 10 * 60)) out.push({ ...base, k: `lem:${d.id}:${p}:dia`, title: `Hoje${h ? ' às ' + h : ''}: ${t}`, body: 'Quando fizer, marque como feito no Leonapp.' });
      else if (p === mais1(dia) && min >= 19 * 60) out.push({ ...base, k: `lem:${d.id}:${p}:vespera`, title: `Amanhã: ${t}`, body: 'Lembrete da Leona.' });
      else if (p < dia && min >= 9 * 60) out.push({ ...base, k: `lem:${d.id}:${p}:atraso:${dia}`, title: `Atrasado: ${t}`, body: `Estava marcado para ${br(p)}. Quando fizer, marque como feito.` });
    }
  }
  return out;
}

// Today and the minute of the day in São Paulo
export function agora(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map(x => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
