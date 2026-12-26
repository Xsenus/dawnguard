'use strict';
// An original 1.18 recording must see exactly the same enemy, in exactly the same lane, on each frame.
const { execFileSync } = require('node:child_process');
const W = require('../src/world');
const assert = require('node:assert/strict');
const old = { exports: {} };
require('node:vm').compileFunction(
  execFileSync('git', ['show', 'v1.18.0:src/world.js'], { encoding: 'utf8' }),
  ['module'],
)(old);
const levels = [1, 2, 9, 10, 99, 120, 670, 900, 1200, 2399, 4999, 6100, 7131, 7400, 7500, 7800];

for (const n of process.argv.includes('--all') ? Array.from({ length: W.limit }, (_, i) => i + 1) : levels) {
  const l = W.stage(n),
    before = old.exports.army(l),
    f = W.formation(l);
  let count = 0;
  for (const u of before) {
    const id = f.order[count];
    count++;
    if (
      id !== u.id ||
      f.types[id] !== u.type ||
      f.lane[id] !== u.x ||
      f.life[u.type] !== u.life ||
      f.time[id] !== u.t
    )
      assert.fail('Diverged on level ' + n + ' at unit ' + u.id);
  }
}
console.log('All spawn times, lanes, enemy types, IDs and health values match the original algorithm.');
const previous = { exports: {} };
require('node:vm').compileFunction(
  execFileSync('git', ['show', 'v1.28.0:src/world.js'], { encoding: 'utf8' }),
  ['module'],
)(previous);
const times = [[], []],
  l = W.stage(W.limit);
for (let sample = 0; sample < 15; sample++)
  for (const i of [sample % 2, 1 - (sample % 2)]) {
    const t = performance.now();
    for (let j = 0; j < 20; j++) (i ? W.formation : previous.exports.formation)(l);
    if (sample) times[i].push((performance.now() - t) / 20);
  }
console.log(
  'Final army generation median ms, v1.28.0 and current',
  times.map((a) => a.sort((x, y) => x - y)[7]),
);
