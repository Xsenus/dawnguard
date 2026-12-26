'use strict';
// Each engine runs alone in a new V8 process. A shared call site with two different
// constructors can bias the timings, even for identical copies of the same source.
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const tag = 'v1.26.0';
if (process.argv[2] === '--sample') {
  const W = process.argv[3] === 'old' ? {} : require('../src/world');
  if (process.argv[3] === 'old') {
    const original = { exports: {} };
    const world = execFileSync('git', ['show', tag + ':src/world.js'], { encoding: 'utf8' });
    require('node:vm').compileFunction(world, ['module'])(original);
    Object.assign(W, original.exports);
  }
  const source =
    process.argv[3] === 'old'
      ? execFileSync('git', ['show', tag + ':src/battle.js'], { encoding: 'utf8' })
      : require('node:fs').readFileSync(require.resolve('../src/battle.js'), 'utf8');
  const loaded = { exports: {} };
  require('node:vm').compileFunction(source, ['module', 'require'])(loaded, () => W);
  const Engine = loaded.exports;
  const save = { ...W.fresh(), next: 2600, weapon: 23, hero: 15, levels: [80, 30, 25, 45, 10] };
  function simulate(Engine) {
    let record = [];
    for (const n of [1500, 1600, 1721, 1800, 1900, 2012, 2400, 2600]) {
      const b = new Engine(n, save, undefined, 11);
      while (b.status === 'battle' && b.time < 160) {
        if (b.skill === 0) b.skillCast();
        b.move(Math.sin(b.time * 0.77) * 0.67);
        b.tick(1 / 60);
      }
      record.push([n, b.status, b.time, b.kills, b.escapes, b.hp, b.volley, b.streak, b.followers]);
    }
    return record;
  }
  const expected = simulate(Engine);
  const times = [];
  for (let i = 0; i < 6; i++) {
    const t = performance.now();
    const result = simulate(Engine);
    if (i > 0) times.push(performance.now() - t);
    assert.deepEqual(result, expected);
  }
  console.log(JSON.stringify({ expected, times }));
} else {
  const samples = { old: [], current: [] };
  let reference;
  for (const name of ['old', 'current', 'current', 'old']) {
    const { expected, times } = JSON.parse(execFileSync(process.execPath, [__filename, '--sample', name]));
    reference ??= expected;
    assert.deepEqual(expected, reference);
    samples[name].push(...times);
  }
  function median(arr) {
    arr.sort((a, b) => a - b);
    return (arr[4] + arr[5]) * 0.5;
  }
  console.log('Equal results for', reference.length, 'battles');
  console.log('Median simulation ms,', tag, 'and current', median(samples.old), median(samples.current));
}
