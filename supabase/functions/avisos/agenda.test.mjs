// node agenda.test.mjs — which calendar events the reminders should become (no Google needed)
import assert from 'node:assert/strict';
import { desejados, idEvento, assinatura } from './agenda.js';
const L = (id, data) => ({ col: 'lembretes', id, data });
const q = desejados([
  L('a1', { titulo: 'Consulta', proxima: '2026-12-20', hora: '15:00', notas: 'Levar carteirinha' }),
  L('b-2', { titulo: 'Banho', proxima: '2026-12-29', n: 1, un: 'm' }),
  L('c3', { titulo: 'Tarde', proxima: '2026-12-31', hora: '23:30' }),
  L('d4', { titulo: 'Sem data', proxima: '' }),
  { col: 'refeicoes', id: 'r1', data: { hora: '08:00' } },
]);
assert.deepEqual(Object.keys(q).sort(), [idEvento('a1'), idEvento('b-2'), idEvento('c3')].sort());
assert.match(idEvento('b-2'), /^[0-9a-v]{5,}$/);                                   // Google's allowed event id characters
const a = q[idEvento('a1')];
assert.equal(a.start.dateTime, '2026-12-20T15:00:00'); assert.equal(a.end.dateTime, '2026-12-20T16:00:00');
assert.match(a.description, /^Levar carteirinha/);
const b = q[idEvento('b-2')];
assert.deepEqual([b.start.date, b.end.date], ['2026-12-29', '2026-12-30']); assert.deepEqual(b.recurrence, ['RRULE:FREQ=MONTHLY;INTERVAL=1']);
assert.equal(q[idEvento('c3')].end.dateTime, '2027-01-01T00:30:00');               // an hour past 23:30 crosses into the next year
// Google echoes the time with its offset; the signature must still match, so an unchanged event is not rewritten every run
assert.equal(assinatura({ ...a, start: { dateTime: '2026-12-20T15:00:00-03:00' }, end: { dateTime: '2026-12-20T16:00:00-03:00' } }), assinatura(a));
console.log('agenda ok');
