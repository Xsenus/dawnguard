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
test('bloom boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 11500; n <= 11800; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions29');
    assert.equal(b.level.bossSprite, 12 + (n - 11500) / 100);
    assert.equal(W.relics[b.level.chapter][2], 120 + (n - 11500) / 100);
    const hits = b.threats;
    patterns.add(JSON.stringify(hits.map((a) => [a.x, a.life, a.radius])));
    const lanes = Array.from({ length: 47 }, (_, i) => (i - 22) * 0.04);
    let positions = [0],
      last = 0;
    for (const time of [...new Set(hits.map((a) => a.life))].sort((a, b) => a - b)) {
      const active = hits.filter((a) => a.life === time);
      if (active.length === 2) {
        const [left, right] = active.slice().sort((a, b) => a.x - b.x);
        const gap = right.x - right.radius - (left.x + left.radius);
        assert.ok(gap >= 0.26 - 1e-8, 'pinched corridor on ' + n);
      }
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

test('v26 keeps old gear, continuation and controls without seeds', () => {
  const s = W.read({
    ...W.fresh(),
    stars: Array(11400).fill(3),
    hero: 107,
    weapon: 115,
    engraving: 50,
    relic: 113,
  });
  assert.equal(s.next, 11401);
  const guest = W.fresh(),
    run = Replay.create(11400, guest, randomUUID());
  const prev = Replay.restore({ ...run, v: 26 }, guest, undefined, ['map']);
  assert.equal(prev.startWeapon, 115);
  assert.equal(prev.nextSeed, Infinity);
  assert.equal(Replay.restore(run, guest, undefined, ['map']).startWeapon, 119);
  assert.throws(() => Replay.restore({ ...run, v: 26, n: 11401 }, guest, undefined, ['map']));
  for (const part of [{ hero: 108 }, { weapon: 116 }, { relic: 114 }, { engraving: 51 }]) {
    const kit = { ...s, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, kit, randomUUID()), v: 26 }, kit));
  }
  assert.equal(new Battle(33, s).nextSeed, Infinity);
  assert.equal(new Battle(34, s).nextSeed, 6);
});
test('a seed needs a steady half second then a deliberate step, including on the last tick', () => {
  const b = arena();
  for (let i = 0; i < 29; i++) b.growSeed(1 / 60);
  assert.equal(b.planted, false);
  b.x = 0.1;
  b.growSeed(1 / 60);
  assert.equal(b.seedCharge, 0);
  for (let i = 0; i < 30; i++) b.growSeed(1 / 60);
  assert.equal(b.planted, true);
  b.x = 0.479;
  b.growSeed(1 / 60);
  assert.equal(b.awakenings, 0);
  b.x = 0.48;
  b.seedLife = 1 / 60;
  b.growSeed(1 / 60);
  assert.equal(b.awakenings, 1);
  assert.equal(b.seedLife, 0);
  assert.equal(b.slowUntil, 3);
  assert.equal(b.oakShots, 8);
  assert.ok(b.units[0].hp < 50000);
  assert.equal(b.nextSeed, 18);
  const missed = arena();
  for (let i = 0; i < 210; i++) missed.growSeed(1 / 60);
  assert.equal(missed.planted, false);
  assert.equal(missed.awakenings, 0);
});
test('free seed engravings, boss relics and longer slow timers compose', () => {
  for (const relic of [115, 116, 117]) {
    const b = arena({ engraving: 51, relic });
    b.skill = 9;
    b.slowUntil = 12;
    const { mage, shield, plates } = b;
    b.growSeed(0.25);
    assert.equal(b.planted, true);
    b.x = -0.5;
    b.growSeed(0.1);
    assert.equal(b.slowUntil, 12);
    assert.equal(b.skill, relic === 115 ? 5 : 9);
    assert.equal(b.plates, plates + (relic === 116 ? 2 : 0));
    assert.equal(b.shield, shield + (relic === 117 ? 3 : 0));
    assert.equal(b.mage, mage + (relic === 117 ? 4 : 0));
  }
  const b = arena({ engraving: 52 });
  b.hp = 5;
  b.growSeed(0.5);
  b.x = 0.6;
  b.growSeed(0.1);
  assert.equal(b.slowUntil, 5);
  assert.equal(b.hp, 5 + 0.12 * b.maxHP);
});
test('autumn rewards lane swaps, alchemy counts nearby enemies and ice overlap grants one plate', () => {
  const a = arena({ hero: 108 });
  a.x = -0.4;
  a.skillCast();
  a.x = 0.4;
  const rain = a.rainCount;
  a.bloomSkills(1);
  assert.equal(a.rainCount, rain + 8);
  a.bloomSkills(1);
  assert.equal(a.sigilBonus, 1);
  const b = arena({ hero: 109 });
  b.skillCast();
  b.hp = 1;
  b.units[0].x = 0.8;
  b.bloomSkills(2);
  assert.equal(b.hp, 1 + 0.03 * b.maxHP);
  const c = arena({ hero: 110 });
  c.skillCast();
  const armor = c.plates;
  c.bloomSkills(1);
  assert.equal(c.plates, armor + 1);
  c.x = 0.63;
  c.bloomSkills(1);
  assert.equal(c.plates, armor + 1);
});
test('world tree discharges once, early or automatically with six branches', () => {
  for (const release of [0, 2, 6]) {
    const b = arena({ hero: 111 });
    b.skillCast();
    const target = b.units[0],
      before = target.hp;
    for (let i = 0; i < release; i++) b.bloomSkills(1);
    if (release !== 6) {
      b.x = 0.52;
      b.bloomSkills(1 / 60);
    }
    assert.equal(b.spellLife, 0);
    assert.equal(b.sigilBonus, release);
    assert.ok(Math.abs((before - target.hp) / b.power() - 4 - 2 * release) < 1e-6);
    const after = target.hp;
    b.bloomSkills(1);
    assert.equal(target.hp, after);
  }
});
test('new volley triggers depend on flank, shot number and remaining staff charges', () => {
  const shoot = (weapon, volley, props = {}) => {
    const b = arena({ weapon });
    Object.assign(b, { volley: volley - 1, ...props });
    let max = 0;
    b.fire = (_, d) => {
      max = Math.max(max, d);
    };
    b.shoot();
    return { b, max };
  };

  assert.equal(new Set(W.weapons.map((w) => w[6])).size, W.weapons.length);

  const normal = shoot(116, 1, { x: -0.4 }).max;
  assert.ok(Math.abs(shoot(116, 1, { axeSide: 1, x: -0.4 }).max - 4 * normal) < 1e-7);
  assert.equal(shoot(117, 3).b.rainCount - shoot(117, 1).b.rainCount, 4);
  assert.equal(shoot(118, 4).b.slowUntil, 0.5);
  assert.equal(shoot(118, 4, { slowUntil: 4 }).b.slowUntil, 4);
  const bonus = shoot(119, 1, { oakShots: 8 });
  assert.equal(bonus.b.oakShots, 7);
  assert.ok(Math.abs(bonus.max - 3 * shoot(119, 1).max) < 1e-7);
});
