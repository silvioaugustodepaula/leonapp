// node regras.test.mjs — checks which notices are due (no server needed)
import assert from 'node:assert/strict';
import { devidos } from './regras.js';
const lem = (data) => [{ col: 'lembretes', id: 'l1', data: { titulo: 'Consulta', proxima: '2026-12-20', ...data } }];
const ks = (docs, dia, min) => devidos(docs, dia, min).map(a => a.k.split(':').pop());
assert.deepEqual(ks(lem({ hora: '15:00' }), '2026-12-20', 13 * 60 + 59), ['dia']);          // 14:59 → only the 9h one
assert.deepEqual(ks(lem({ hora: '15:00' }), '2026-12-20', 14 * 60), ['1h', 'dia']);         // 14:00 → one hour before
assert.deepEqual(ks(lem({ hora: '15:00' }), '2026-12-20', 15 * 60), ['dia']);               // at 15:00 the 1h window is over
assert.deepEqual(ks(lem({ hora: '08:30' }), '2026-12-20', 7 * 60 + 30), ['1h']);            // early time: before the 9h notice
assert.deepEqual(ks(lem({}), '2026-12-20', 14 * 60), ['dia']);                               // no time: as before
assert.equal(devidos(lem({ hora: '15:00' }), '2026-12-20', 10 * 60)[0].title, 'Hoje às 15:00: Consulta');
assert.deepEqual(ks(lem({ hora: '15:00' }), '2026-12-19', 19 * 60), ['vespera']);           // the evening before is unchanged
assert.deepEqual(ks(lem({ hora: '08:30' }), '2026-12-20', 9 * 60), []);                             // 08:30: no 9h notice after the fact
console.log('regras ok');
