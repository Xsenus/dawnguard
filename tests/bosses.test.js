'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const World = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');

test('campaign fields the entire roster and increases boss health and pressure at every stage', () => {
  const roster = World.bestiary, first = new Map();
  assert.equal(roster.length, 266);
  assert.equal(new Set(roster.map(f => f.name)).size, roster.length);
  assert.equal(new Set(roster.map(f => f.skill)).size, roster.length);
  let prev;
  for (let n = 1; n <= World.limit; n++) {
    const l = World.stage(n);
    if (!first.has(l.foe)) first.set(l.foe, n);
    if (prev) {
      assert.ok(l.bossHP > prev.bossHP);
      assert.ok(l.pressure > prev.pressure);
    }
    assert.equal(l.foe.kind, n % 100 === 0 ? 'lord' : n % 100 === 50 ? 'champion' :
      n % 10 === 0 ? 'chief' : 'guard');
    prev = l;
  }
  assert.equal(first.size, roster.length);
  roster.forEach((f, i) => {
    assert.equal(f.id, i);
    assert.equal(first.get(f), f.first);
  });
});

// Group simultaneous strikes at the simulation's 60 Hz. Keep 180 ms to react,
// another 60 ms between beats and 0.02 of lane clearance on either side.
function canDodge(x, threats) {
  const lanes = Array.from({ length: 43 }, (_, i) => (i - 21) / 25);
  const hits = new Map();
  for (const a of threats) {
    const t = Math.round(a.life * 60);
    if (!hits.has(t)) hits.set(t, []);
    hits.get(t).push(a);
  }
  let safe = [x], last = 0;
  for (const t of [...hits.keys()].sort((a, b) => a - b)) {
    const distance = 2.8 * ((t - last) / 60 - (last ? 0.06 : 0.18));
    safe = lanes.filter(p => hits.get(t).every(a => Math.abs(p - a.x) >= a.radius + 0.02)
      && safe.some(q => Math.abs(p - q) <= distance));
    last = t;
  }
  return safe.length > 0;
}

test('distinct boss sequences leave a route without parry, interrupt or damage immunity', () => {
  const patterns = new Set();
  for (const f of World.bestiary) {
    const b = new Battle(f.first, { ...World.fresh(), next: f.first });
    b.startDrill();
    for (const x of [0, -0.86, 0.86]) for (const rage of [false, true]) {
      b.boss.phase = 0;
      b.boss.hp = b.boss.max * (rage ? 0.4 : 1);
      b.x = x;
      b.threats = [];
      b.bossAttack(b.boss);
      assert.ok(b.threats.length && b.threats.every(a => a.life >= 0.83 && a.source === b.boss));
      assert.ok(canDodge(x, b.threats), f.name + ' x=' + x + ' rage=' + rage);
      if (x === 0 && !rage) {
        const first = Math.min(...b.threats.map(a => a.life));
        const step = f.kind === 'lord' ? 1 : 0.94 - b.level.pressure * 0.12;
        const extra = f.kind === 'lord' ? 0 : b.level.pressure * 0.028;
        const key = b.threats.map(a => [a.x, a.radius - extra, (a.life - first) / step]
          .map(k => Math.round(k * 100)).join('/')).sort().join(',');
        assert.ok(!patterns.has(key), f.name);
        patterns.add(key);
      }
    }
  }
});

test('legacy saves credit the original opponents once and retain best stars', () => {
  const legacy = World.fresh();
  delete legacy.trophies;
  legacy.stars = Array(100).fill(1);
  legacy.stars[3] = 3;
  const s = World.read(legacy);
  const old = World.bossId(4, 29);
  assert.equal(s.trophies[old][2], 3);
  assert.equal(s.trophies[World.bossId(4)], undefined);
  assert.equal(Object.values(s.trophies).reduce((sum, t) => sum + t[0], 0), 100);
  assert.deepEqual(World.read(s).trophies, s.trophies);
  for (const invalid of [[-1, 4, 1], [1, 3, 1], [1, 4, 4], [1, 104, 3]]) {
    assert.throws(() => World.read({ ...s, trophies: { [old]: invalid } }));
  }
});

test('only completed campaign wins count, once per attempt', () => {
  const save = World.fresh();
  const settle = (n, status, hp) => {
    const b = new Battle(n, save);
    b.status = status;
    b.hp = b.maxHP * hp;
    b.finish(save);
    assert.equal(b.finish(save), undefined);
  };
  settle(4, 'won', 1);
  settle(1, 'lost', 0);
  assert.deepEqual(save.trophies, {});
  settle(1, 'won', 1);
  settle(1, 'won', 0.3);
  assert.deepEqual(World.read(save).trophies, { [World.bossId(1)]: [2, 1, 3] });
});

test('restoring an in-flight attack selects the original boss and deterministic timing', () => {
  const s = { ...World.fresh(), stars: [3, 3, 3], next: 4, levels: [6, 6, 6, 6, 6] };
  for (const v of [29, World.combatVersion]) {
    const run = Replay.create(4, s, 'test-boss-1234567');
    run.v = v;
    const b = new Battle(4, s, undefined, v);
    while (b.status === 'battle' && !b.boss?.phase && run.steps < 2400) Replay.step(b, run, false);
    assert.equal(b.boss?.phase, 1);
    const copy = Replay.restore(run, s);
    assert.equal(copy.level.boss, v === 29 ? 'Кровавый клык' : 'Ловец душ');
    assert.deepEqual(copy.threats, b.threats);
    assert.deepEqual(copy.boss, b.boss);
  }
});

test('entry and recovery from stun do not snap the target across the reticle', () => {
  for (const n of [1, 4, 50, 650, 12600]) {
    const b = new Battle(n, World.fresh());
    b.startDrill();
    const u = b.boss;
    b.time = 51;
    b.fight(u, 1 / 60);
    assert.ok(Math.abs(u.x) < 0.02);
    for (let i = 0; i < 30; i++) b.fight(u, 1 / 60);
    const previous = u.x;
    u.freeze = 1.5;
    for (let i = 0; i < 90; i++) {
      b.time += 1 / 60;
      b.fight(u, 1 / 60);
    }
    assert.equal(u.x, previous);
    b.fight(u, 1 / 60);
    assert.ok(Math.abs(u.x - previous) < 0.02);
  }
});

test('all 266 drills are winnable with their loaned squad, dodging and shielding against reinforcements', () => {
  const lanes = Array.from({ length: 43 }, (_, i) => (i - 21) / 25);
  for (const foe of World.bestiary) {
    const n = foe.first;
    const kit = { ...World.fresh(), ...World.expedition(n), next: n };
    const b = new Battle(n, kit);
    b.startBossPractice();
    const run = Replay.create(n, kit, 'practice-test-12345');
    // React ten times a second. Use only visible lanes, the boss, incoming
    // troops and the state of the three buttons, with no future inputs.
    while (run.steps < 10800 && b.status === 'battle') {
      let cast = false, wall = false, dawn = false;
      if (run.steps % 6 === 0) {
        const danger = b.threats.filter(t => t.life < 0.57);
        const target = b.boss.x;
        const safe = lanes.filter(x => danger.every(t => Math.abs(x - t.x) >= t.radius + 0.015));
        b.move(safe.sort((a, c) => Math.abs(a - target) - Math.abs(c - target))[0] ?? target);
        wall = b.canWall() && (b.units.some(u => !u.boss && u.y > 0.5) ||
          danger.some(t => t.life < 0.24 && Math.abs(t.x - b.x) <= t.radius));
        dawn = b.canDawn() && b.interruptWindow() && Math.abs(target - b.x) < b.dawnWidth;
        cast = b.skill <= 0 && b.boss.y > 0.43;
      }
      Replay.step(b, run, cast, wall, dawn);
    }
    assert.equal(b.status, 'won', foe.name);
  }
});
