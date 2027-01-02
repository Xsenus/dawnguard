'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');

function arena(kit = {}) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...kit });
  b.units = b.units.slice(0, 4);
  for (const [i, u] of b.units.entries())
    Object.assign(u, { x: i * 0.08, y: 0.76, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('dream boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 7900; n <= 8200; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions20');
    assert.equal(b.level.bossSprite, 12 + (n - 7900) / 100);
    assert.equal(W.relics[b.level.chapter][2], 84 + (n - 7900) / 100);
    const hits = b.threats;
    patterns.add(JSON.stringify(hits.map((a) => [a.x, a.life, a.radius])));
    const lanes = Array.from({ length: 43 }, (_, i) => (i - 21) * 0.04);
    let positions = [0],
      last = 0;
    for (const time of [...new Set(hits.map((a) => a.life))].sort((a, b) => a - b)) {
      const active = hits.filter((a) => a.life === time);
      positions = lanes.filter(
        (x) =>
          active.every((a) => Math.abs(a.x - x) >= a.radius + 0.04) &&
          positions.some((p) => Math.abs(x - p) < (time - last - 0.18) * 2.8),
      );
      assert.ok(positions.length, 'no reachable safe lane on ' + n + ' at ' + time);
      last = time;
    }
    assert.ok(b.boss.attack + 0.83 - last > 0.7);
  }
  assert.equal(patterns.size, 4);
});
test('the 1.19 finale save continues, old battles retain the old equipment pool and no thread gates', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(7800).fill(3),
    hero: 71,
    weapon: 79,
    relic: 77,
    engraving: 32,
  });
  assert.equal(state.next, 7801);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(7800, s, randomUUID());
  assert.equal(run.v, 30);
  const old = Replay.restore({ ...run, v: 17 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 79);
  assert.ok(!old.choices.some((g) => g.thread));
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 83);
  assert.throws(() => Replay.restore({ ...run, n: 7801, v: 17 }, s, undefined, ['map']));
  for (const part of [{ hero: 72 }, { weapon: 80 }, { relic: 78 }, { engraving: 33 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 17 }, variant));
  }
  const early = W.read({ ...s, hero: 75, weapon: 83, engraving: 34 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(7749).fill(1) })), true);
});

test('a thread requires a real outbound crossing and a timely return, never overlaps another gate bonus', () => {
  assert.ok(!new Battle(10, W.fresh()).choices.some((g) => g.thread));
  for (const n of [11, 36, 8200]) {
    const b = new Battle(n, W.fresh());
    assert.ok(b.choices[3].thread);
    assert.ok(b.choices.every((g) => !g.thread || (!g.tidal && !g.perch && !g.paired)));
  }
  const b = arena({ engraving: 34, relic: 79 });
  b.gateIndex = 3;
  b.time = b.choices[3].t + 0.751 / b.gateSpeed;
  b.x = -0.5;
  b.activateGate();
  b.cells = b.light = b.shield = 0;
  b.hp = 40;
  b.skill = 7;
  const rain = b.rainCount;
  b.x = 0.27;
  b.followThread(0.2);
  assert.equal(b.threads, 0);
  b.x = 0.4;
  b.followThread(0.3);
  b.followThread(0.4);
  assert.equal(b.threads, 1);
  assert.equal(b.rainCount, rain + 12);
  b.x = -0.48;
  b.followThread(0.3);
  assert.equal(b.thread, null);
  assert.equal(b.loops, 1);
  assert.equal(b.hp, 52);
  assert.equal(b.cells, 2);
  assert.equal(b.skill, 4);
  assert.equal(b.light, 20);
  assert.equal(b.shield, 2);
  const a = arena({ engraving: 33 });
  a.thread = { x: 0, life: 2 };
  a.x = 0.56;
  a.followThread(1 / 60);
  assert.equal(a.threads, 1);
  for (let i = 0; i < 119; i++) a.followThread(1 / 60);
  assert.equal(a.thread, null);
  assert.equal(a.loops, 0);
  assert.equal(a.hp, a.maxHP);
  a.thread = { x: 0.2, life: 2, stretched: true };
  a.boss = {};
  a.followThread(0.2);
  assert.equal(a.thread, null);
});
test('clockwork reinforcement ranks arrive separately, keeping their full numbers and health', () => {
  const b = new Battle(8000, W.fresh());
  b.startDrill();
  b.boss.phase = 1;
  b.bossAttack(b.boss);
  const adds = b.units.filter((u) => !u.boss);
  assert.equal(adds.length, 83);
  assert.ok(adds.every((u) => u.hp === b.level.hp * 2));
  assert.equal(new Set(adds.map((u) => u.speed)).size, 3);
  assert.ok(
    Math.max(...adds.map((u) => (0.8 - u.y) / u.speed)) -
      Math.min(...adds.map((u) => (0.8 - u.y) / u.speed)) >
      0.3,
  );
});
test('butterflies switch wings, clock rewinds living infantry, lotus trades healing for damage and beams overlap', () => {
  const activate = (hero, relic = -1) => {
    const a = arena({ hero, relic });
    a.skillCast();
    return a;
  };
  const hp = (b) => b.units[0].hp;
  const a = activate(72);
  a.x = 0.4;
  a.dreamSkills(1);
  const before = hp(a);
  assert.equal(a.sigilBonus, 1);
  assert.ok(a.sigilX < 0);
  a.dreamSkills(1);
  assert.equal(a.sigilBonus, 1);
  assert.ok(Math.abs(before - hp(a) - 0.65 * a.power()) < 1e-7);
  const b = activate(73);
  const u = b.units[0];
  u.x = 0.7;
  u.y = 0.79;
  b.units[1].hp = 0;
  b.dreamSkills(1);
  assert.equal(u.x, 0.7);
  b.dreamSkills(1);
  assert.equal(u.x, 0);
  assert.equal(u.y, 0.76);
  assert.equal(b.sigilBonus, 3);
  assert.equal(b.memories.size, 0);
  const d = activate(74, 80);
  assert.equal(d.shield, 4);
  d.hp = 50;
  const h = hp(d);
  d.dreamSkills(2);
  assert.equal(d.hp, 58);
  const inside = hp(d);
  d.x = 0.6;
  d.dreamSkills(2);
  assert.equal(d.hp, 58);
  assert.ok(Math.abs((h - inside) * 2 - (inside - hp(d))) < 1e-7);
  const e = activate(75);
  e.x = 0.12;
  const one = hp(e),
    two = e.units[3].hp;
  e.dreamSkills(0.3);
  assert.ok(Math.abs(one - hp(e) - 3 * (two - e.units[3].hp)) < 1e-7);
});
test('all four new volley bonuses and relics work in the free campaign', () => {
  const b = arena({ weapon: 80, relic: 78 });
  assert.equal(b.eagle, 6);
  assert.equal(b.mage, 3);
  b.volley = 2;
  b.shoot();
  assert.equal(b.eagle, 8);
  const c = arena({ weapon: 81 });
  c.skill = 6;
  c.volley = 3;
  c.shoot();
  c.strike(c.shots[0]);
  assert.equal(c.skill, 4.5);
  assert.ok(c.units.every((u) => u.freeze === 1));
  const d = arena({ weapon: 82 }),
    f = arena({ weapon: 82 });
  d.hp = 50;
  d.volley = f.volley = 2;
  d.shoot();
  f.shoot();
  assert.equal(d.hp, 55);
  assert.ok(Math.abs(f.shots[0].d - d.shots[0].d * 3) < 1e-8);
  const e = arena({ weapon: 83, relic: 81 });
  e.light = 0;
  e.volley = 4;
  e.shoot();
  assert.equal(e.light, 15);
  e.light = 100;
  e.dawnShot();
  assert.equal(e.mage, 4);
  assert.equal(e.rainCount, 32);
});
