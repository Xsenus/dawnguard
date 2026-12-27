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
  execFileSync('git', ['show', 'v1.31.0:src/world.js'], { encoding: 'utf8' }),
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
  'Final army generation median ms, v1.31.0 and current',
  times.map((a) => a.sort((x, y) => x - y)[7]),
);
// Time actual retries separately so reuse cannot hide cold generation costs.
// Use the same stage, kit and gate rules to isolate schedule construction.

const makeEngine = (source) => {
  const mod = { exports: {} };
  require('node:vm').compileFunction(source, ['module', 'require'])(mod, () => W);
  return mod.exports;
};
const engines = [
  makeEngine(execFileSync('git', ['show', 'v1.31.0:src/battle.js'], { encoding: 'utf8' })),
  makeEngine(require('node:fs').readFileSync(require.resolve('../src/battle'), 'utf8')),
];
const retry = [[], []],
  state = { ...W.fresh(), next: l.n, weapon: 123 };
for (let sample = 0; sample < 15; sample++)
  for (const i of [sample % 2, 1 - (sample % 2)]) {
    const Engine = engines[i],
      now = performance.now();
    let battle;
    for (let j = 0; j < 20; j++) battle = new Engine(l.n, state, undefined, 29);
    if (sample) retry[i].push((performance.now() - now) / 20);
    assert.deepEqual(battle.schedule, W.formation(l));
  }
console.log(
  'Repeated battle startup median ms, v1.31.0 and current',
  retry.map((a) => a.sort((x, y) => x - y)[7]),
);

// Compare a first click on the final expedition, before the free kit table exists.
// Use fresh modules, excluding compilation time from the samples.
const worlds = [
  execFileSync('git', ['show', 'v1.31.0:src/world.js'], { encoding: 'utf8' }),
  require('node:fs').readFileSync(require.resolve('../src/world'), 'utf8'),
].map((source) => require('node:vm').compileFunction(source, ['module']));
const expeditions = [[], []];
for (let sample = 0; sample < 11; sample++) {
  for (const i of [sample % 2, 1 - (sample % 2)]) {
    const mod = { exports: {} };
    worlds[i](mod);
    const t = performance.now();
    const kit = mod.exports.expedition(W.limit);
    if (sample) expeditions[i].push(performance.now() - t);
    assert.deepEqual(kit, W.expedition(W.limit));
  }
}
console.log(
  'Cold final expedition kit median ms, v1.31.0 and current',
  expeditions.map((a) => a.sort((x, y) => x - y)[5]),
);
for (let n = W.limit; n >= 1; n--) {
  assert.deepEqual(W.expedition(n), previous.exports.expedition(n), 'expedition ' + n);
  assert.equal(W.stage(n).gold, previous.exports.stage(n).gold);
}
console.log('All', W.limit, 'expedition kits and stage rewards match v1.31.0.');
