'use strict';
// Run the same 60 Hz battles on the old and current engines. Version 8 keeps the original rules.
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const W = require('../src/world');
// Compile both engines in the same context. Alternate the order to reduce warm-up bias.
function compile(code) {
  const loaded = { exports: {} };
  require('node:vm').compileFunction(code, ['module', 'require'])(loaded, () => W);
  return loaded.exports;
}
const old = execFileSync('git', ['show', 'v1.10.0:src/battle.js'], { encoding: 'utf8' });
const current = require('node:fs').readFileSync(require.resolve('../src/battle.js'), 'utf8');
const engines = [compile(old), compile(current)],
  samples = [[], []];
const save = { ...W.fresh(), next: 2600, weapon: 23, hero: 15, levels: [80, 30, 25, 45, 10] };
function simulate(Engine) {
  let record = [];
  for (const n of [1500, 1600, 1721, 1800, 1900, 2012, 2400, 2600]) {
    const b = new Engine(n, save, undefined, 8);
    while (b.status === 'battle' && b.time < 160) {
      if (b.skill === 0) b.skillCast();
      b.move(Math.sin(b.time * 0.77) * 0.67);
      b.tick(1 / 60);
    }
    record.push([n, b.status, b.time, b.kills, b.escapes, b.hp, b.volley, b.streak, b.followers]);
  }
  return record;
}
const expected = simulate(engines[0]);
assert.deepEqual(simulate(engines[1]), expected);
for (const i of [0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]) {
  const t = performance.now();
  const record = simulate(engines[i]);
  samples[i].push(performance.now() - t);
  assert.deepEqual(record, expected);
}
console.log('Equal results for', expected.length, 'battles');
console.log(
  'Median simulation ms, v1.10.0 vs current',
  samples.map((a) => a.sort((x, y) => x - y)[3]),
);
