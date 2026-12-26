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
test('paper boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 11900; n <= 12200; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions30');
    assert.equal(b.level.bossSprite, 12 + (n - 11900) / 100);
    assert.equal(W.relics[b.level.chapter][2], 124 + (n - 11900) / 100);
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

test('v27 keeps old gear, continuation and controls without paper cranes', () => {
  const s = W.read({
    ...W.fresh(),
    stars: Array(11800).fill(3),
    hero: 111,
    weapon: 119,
    engraving: 52,
    relic: 117,
  });
  assert.equal(s.next, 11801);
  const guest = W.fresh(),
    run = Replay.create(11800, guest, randomUUID());
  const prev = Replay.restore({ ...run, v: 27 }, guest, undefined, ['map']);
  assert.equal(prev.startWeapon, 119);
  assert.equal(prev.nextCrane, Infinity);
  assert.equal(Replay.restore(run, guest, undefined, ['map']).startWeapon, 123);
  assert.throws(() => Replay.restore({ ...run, v: 27, n: 11801 }, guest, undefined, ['map']));
  for (const part of [{ hero: 112 }, { weapon: 120 }, { relic: 118 }, { engraving: 53 }]) {
    const kit = { ...s, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, kit, randomUUID()), v: 27 }, kit));
  }
  assert.equal(new Battle(37, s).nextCrane, Infinity);
  assert.equal(new Battle(38, s).nextCrane, 10);
});

test('late archers leave room for the first corridor, and one warning cannot wipe a full party', () => {
  for (const n of [11801, 11900, 12000, 12100, 12200]) {
    const b = new Battle(n, W.fresh());
    b.threats.length = 0;
    b.hazardTimer = 0;
    b.waveTimer = 5;
    b.warn(0.2, 0.24, 1.34, 11, {});
    b.regionalWaves(1 / 60);
    assert.equal(b.threats.length, 1);
    b.threats[0].life = 0.4;
    b.regionalWaves(1 / 60);
    assert.equal(b.threats.length, 9);
    b.shield = b.plates = 0;
    b.hurt(9999, false, true);
    assert.ok(b.hp > 0 && b.hp < 0.02 * b.maxHP);
  }
});
test('three distinct marks in sequence, partial credit on timeout, mirrored second pass', () => {
  const b = arena();
  b.guideCrane(0.1);
  assert.equal(b.craneX, -0.6);
  b.x = 0.6;
  b.guideCrane(0.1);
  assert.equal(b.marks, 0);
  b.x = -0.6;
  b.guideCrane(0.1);
  b.guideCrane(0.1);
  assert.equal(b.marks, 1);
  assert.equal(b.rainCount, 4);
  b.guideCrane(3.6);
  assert.equal(b.craneLife, 0);
  assert.equal(b.flocks, 0);
  b.x = 0;
  b.guideCrane(0.1);
  assert.equal(b.craneX, 0.6);
  for (const x of [0.6, 0, -0.6]) {
    b.x = x;
    b.guideCrane(0.1);
  }
  assert.equal(b.craneLife, 0);
  assert.equal(b.flocks, 1);
  assert.equal(b.marks, 4);
  assert.equal(b.fireArrows, 16);
  assert.equal(b.rainCount, 16);
  assert.ok(b.units.every((u) => u.hp < u.max));
});
test('engraving and relic bonuses pay once per crane mark or completed flight', () => {
  for (const relic of [119, 120, 121]) {
    const b = arena({ relic, engraving: 54 });
    b.hp = b.maxHP / 2;
    b.skill = 7;
    const { mage, shield, plates } = b;
    for (const x of [-0.6, 0, 0.6]) {
      b.x = x;
      b.guideCrane(0.1);
    }
    assert.equal(b.rainCount, 42);
    assert.equal(b.plates, plates + 6);
    assert.equal(b.skill, relic === 120 ? 1 : 7);
    assert.equal(b.mage, mage + (relic === 121 ? 8 : 0));
    assert.equal(b.shield, shield + (relic === 121 ? 6 : 0));
    assert.equal(b.hp, relic === 119 ? 62 : 50);
  }
  assert.equal(arena({ engraving: 53 }).craneDuration, 6);
  assert.equal(arena({ relic: 118 }).plates, 4);
});
test('fan width, planted lanes, lunar timing and dragon trail follow actual movement', () => {
  const skill = (hero) => {
    const b = arena({ hero });
    b.skillCast();
    return b;
  };
  const fan = skill(112);
  fan.x = 0.45;
  fan.paperSkills(1);
  assert.equal(fan.sigilWidth, 0.68);
  fan.paperSkills(1);
  assert.equal(fan.sigilWidth, 0.34);
  assert.equal(fan.sigilBonus, 1);
  const bamboo = skill(113);
  const armor = bamboo.plates;
  for (const x of [-0.6, -0.6, 0.6]) {
    bamboo.x = x;
    bamboo.paperSkills(2);
  }
  assert.equal(bamboo.bambooMask, 5);
  assert.equal(bamboo.plates, armor + 4);
  const moon = skill(114);
  const start = moon.rainCount;
  for (const x of [0, 0.5, 0, 0, 0.55, -0.67]) {
    moon.x = x;
    moon.paperSkills(1);
  }
  assert.equal(moon.sigilBonus, 4);
  assert.equal(moon.rainCount, start + 24);
  const dragon = skill(115);
  dragon.x = 0.85;
  dragon.paperSkills(2);
  assert.equal(dragon.sigilBonus, 1);
  dragon.paperSkills(2);
  dragon.paperSkills(2);
  dragon.paperSkills(2);
  assert.equal(dragon.spellHits, 3);
});
test('volley effects respect motion, armor ceiling, center, and individual charges', () => {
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

  assert.equal(shoot(120, 2, { moving: 0.1 }).b.rainCount - shoot(120, 2).b.rainCount, 3);
  assert.equal(shoot(121, 4, { plates: 5 }).b.plates, 6);
  assert.equal(shoot(121, 4, { plates: 8 }).b.plates, 8);
  assert.equal(shoot(122, 3, { skill: 0.3 }).b.skill, 0);
  assert.equal(shoot(122, 3, { skill: 1, x: 0.4 }).b.skill, 1);
  const bonus = shoot(123, 3, { fireArrows: 1 });
  assert.equal(bonus.b.fireArrows, 0);
  assert.ok(Math.abs(bonus.max - 4 * shoot(123, 1).max) < 1e-7);
});
test('a restart reuses the plan but no battle can mutate the next party or spawn data', () => {
  const make = () => new Battle(W.limit, W.fresh());
  const a = make(),
    b = make(),
    expected = W.formation(W.stage(W.limit));
  assert.deepEqual(a.schedule, expected);
  assert.notEqual(a.schedule.order.buffer, b.schedule.order.buffer);
  for (const key of Object.keys(a.schedule)) a.schedule[key].fill(0);
  assert.deepEqual(b.schedule, expected);
  assert.deepEqual(make().schedule, expected);
  assert.deepEqual(new Battle(1, W.fresh()).schedule, W.formation(W.stage(1)));
  assert.deepEqual(make().schedule, expected);
});
