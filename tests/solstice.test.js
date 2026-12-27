'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { simulate } = require('./balance');
const { openProfiles } = require('../server/profile');
function arena(kit = {}, v = 10) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...kit }, undefined, v);
  b.units = b.units.slice(0, 4);
  for (const [i, u] of b.units.entries())
    Object.assign(u, { x: i * 0.1, y: 0.68, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('completed 1.11 campaign advances to 4601 and legacy expedition preserves its loan', () => {
  const past = W.read({
    ...W.fresh(),
    hero: 39,
    weapon: 47,
    stars: Array(4600).fill(1),
    engraving: 16,
    relic: 45,
  });
  assert.equal(past.next, 4601);
  assert.equal(past.relic, 45);
  const s = W.fresh(),
    run = Replay.create(4600, s, randomUUID());
  assert.equal(run.v, 29);
  const restore = (r) => Replay.restore(r, s, undefined, ['map']);
  assert.equal(restore({ ...run, v: 9 }).startWeapon, 47);
  assert.equal(restore(run).startWeapon, 51);
  assert.throws(() => restore({ ...run, n: 4601, v: 9 }));
  for (const opts of [{ hero: 40 }, { weapon: 48 }, { engraving: 17 }, { relic: 46 }]) {
    const kit = { ...s, ...opts };
    assert.throws(() => Replay.restore({ ...Replay.create(1, kit, randomUUID()), v: 9 }, kit));
  }
  assert.ok(W.ranked({ ...past, hero: 43, weapon: 51, engraving: 18 }));
  assert.ok(!W.ranked({ ...s, hero: 43, weapon: 51, engraving: 18 }));
  for (const n of [2600, 2601, 3000, 3001, 4201, 4600, 4601, 5000]) {
    const b = new Battle(n, s);
    assert.equal(b.minWeapon, W.weaponFloor(n));
    if (n > 2600)
      for (const g of b.choices)
        for (const o of g.options)
          if (o.kind === 'weapon') assert.ok(o.v >= b.minWeapon && o.v < b.minWeapon + 8);
  }
});
test('all four solar bosses have a way out of each phase and give distinct relics', () => {
  const patterns = new Set();
  for (let n = 4700; n <= 5000; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    const i = (n - 4700) / 100;
    assert.equal(W.relics[b.level.chapter][2], 52 + i);
    assert.equal(b.level.bossSprite, 12 + i);
    assert.equal(b.level.region[2], 'regions12');
    assert.ok(b.threats.length >= 4);
    patterns.add(JSON.stringify(b.threats.map((a) => [a.x, a.life, a.radius])));
    for (const time of new Set(b.threats.map((a) => a.life))) {
      const attacks = b.threats.filter((a) => a.life === time);
      assert.ok(time >= 0.83);
      assert.ok(
        [-0.84, -0.45, 0, 0.45, 0.84].some((x) => attacks.every((a) => Math.abs(a.x - x) >= a.radius + 0.04)),
      );
    }
  }
  assert.equal(patterns.size, 4);
});
test('one timed wall can parry overlapping attacks once and awards the chosen engraving', () => {
  for (const engraving of [0, 17, 18]) {
    const b = arena({ engraving, relic: 46 });
    b.cells = 3;
    b.hp = 50;
    b.skill = 7;
    b.warn(0, 0.35, 0.4, 80, null);
    b.warn(-0.12, 0.2, 0.3, 80, null);
    assert.ok(b.parryWindow());
    assert.ok(b.raiseWall());
    assert.equal(b.parries, 1);
    assert.equal(b.counter, 3);
    assert.equal(b.light, 30);
    assert.equal(b.eagle, 2);
    assert.equal(b.cells, engraving === 17 ? 1 : 0);
    assert.equal(b.rainCount, engraving === 17 ? 24 : 0);
    assert.equal(b.hp, engraving === 18 ? 68 : 50);
    assert.equal(b.skill, engraving === 18 ? 3 : 7);
    b.resolveThreats(0.42);
    assert.equal(b.hp, engraving === 18 ? 68 : 50);
    assert.ok(!b.raiseWall());
    for (const i of [2, 1, 0]) {
      b.shoot();
      assert.equal(b.counter, i);
    }
  }
});
test('early, expired, out-of-lane and legacy walls only apply regular protection', () => {
  for (const [v, x, t] of [
    [10, 0, 0.401],
    [10, 0, 0],
    [10, 0.37, 0.31],
    [9, 0, 0.2],
  ]) {
    const b = arena({}, v);
    b.cells = 3;
    b.warn(x, 0.3, t, 40, null);
    assert.ok(!b.parryWindow());
    assert.ok(b.raiseWall());
    assert.equal(b.parries, 0);
    assert.equal(b.shield, 2.5);
    assert.equal(b.light, 0);
  }
});
test('hero abilities use three tolls, nine alternating flames, one advancing front and a fixed healing lane', () => {
  const moon = arena({ hero: 40 });
  moon.skillCast();
  for (let i = 0; i < 4; i++) moon.solsticeSkills(1.5);
  assert.equal(moon.tolls, 0);
  assert.equal(moon.light, 18);
  assert.ok(moon.units.every((u) => u.freeze > 0));
  const fox = arena({ hero: 41 });
  fox.skillCast();
  for (let i = 0; i < 11; i++) fox.shoot();
  const fire = fox.shots.filter((p) => p.kind === 'foxfire');
  assert.equal(fire.length, 9);
  assert.ok(fire.every((p, i) => p.startX === (i % 2 ? -0.89 : 0.89)));
  fox.strike(fire[0]);
  assert.ok(fox.units.every((u) => u.burn === 2));
  const ice = arena({ hero: 42 });
  ice.skillCast();
  ice.solsticeSkills(0.1);
  assert.equal(ice.units[0].freeze, 0);
  ice.solsticeSkills(0.5);
  assert.equal(ice.units[0].freeze, 2);
  const hp = ice.units[0].hp;
  ice.solsticeSkills(0.7);
  assert.equal(ice.units[0].hp, hp);
  const sun = arena({ hero: 43 });
  sun.hp = 40;
  sun.skillCast();
  sun.solsticeSkills(0.01);
  sun.x = 0.72;
  sun.solsticeSkills(1);
  assert.equal(sun.hp, 44);
  assert.equal(sun.rays, 6);
  assert.equal(sun.sunX, 0);
  sun.x = 0;
  for (let i = 0; i < 8; i++) sun.solsticeSkills(1);
  assert.equal(sun.hp, 68);
  assert.equal(sun.rays, 0);
});
test('unique weapon impacts and solar relics work in a free loadout', () => {
  const bell = arena({ weapon: 48 });
  bell.volley = 3;
  bell.shoot();
  bell.strike(bell.shots[0]);
  assert.equal(bell.light, 5);
  assert.ok(bell.units.every((u) => u.freeze === 0.8));
  const fan = arena({ weapon: 49 });
  fan.volley = 2;
  fan.shoot();
  assert.equal(fan.shots.filter((p) => p.kind === 'foxfire').length, 2);
  const axe = arena({ weapon: 50 });
  axe.shoot();
  axe.strike(axe.shots[0]);
  assert.ok(axe.units.every((u) => u.y < 0.68 && u.frost > 0));
  const pike = arena({ weapon: 51 });
  pike.hp = 38;
  pike.volley = 4;
  pike.shoot();
  assert.equal(pike.hp, 40);
  const boosted = arena({ weapon: 51 });
  boosted.shield = 1;
  boosted.shoot();
  assert.equal(boosted.shots[0].d, 2 * pike.shots[0].d);
  const maple = arena({ relic: 47 });
  assert.equal(maple.mage, 4);
  assert.equal(maple.shield, 3);
  const ivory = arena({ relic: 48 });
  ivory.hp = 50;
  ivory.light = 100;
  ivory.dawnShot();
  assert.equal(ivory.hp, 62);
  const crown = arena({ relic: 49, hero: 40 });
  crown.skillCast();
  assert.equal(crown.shield, 4);
  assert.equal(crown.rainCount, 20);
});
function ledger(t) {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  let index = 0;
  const register = (stars) => {
    const name = 'День' + ++index;
    return db.register(name, name, 'x', 'y', { ...W.fresh(), stars: Array(stars).fill(1) });
  };
  const quote = (id, key) => db.shop.options(id).products.find((p) => p[0] === key)[3];
  return { db, register, quote, shop: db.shop };
}
test('server quotes each travel milestone in either order and stops sales at earned thresholds', (t) => {
  const { db, register, quote, shop } = ledger(t);
  for (const [stars, map, ads, journey] of [
    [24, 199, 99, 239],
    [25, 159, 89, 189],
    [50, 119, 79, 139],
    [75, 79, 69, 89],
    [99, 79, 69, 89],
    [100, 0, 49, 0],
    [125, 0, 29, 0],
    [150, 0, 0, 0],
  ]) {
    const id = register(stars);
    for (const [sku, price] of Object.entries({ map, ads, journey })) {
      if (!price) assert.throws(() => shop.checkout(db.profile(id), sku), { code: 'owned' });
      else {
        assert.equal(quote(id, sku), price);
        assert.throws(() => shop.checkout(db.profile(id), sku, null, price + 1), { code: 'price' });
      }
    }
    assert.equal(shop.options(id).history.length, 0);
    if (!journey) continue;
    for (const first of ['ads', 'map']) {
      const user = register(stars),
        second = first === 'map' ? 'ads' : 'map';
      const paid = quote(user, first);
      const ticket = shop.checkout(db.profile(user), first, null, paid);
      assert.throws(() => shop.checkout(db.profile(user), second), { code: 'pending' });
      shop.demoConfirm(user, ticket.ref);
      assert.equal(paid + quote(user, second), journey);
      shop.revoke(ticket.invoice);
      assert.equal(quote(user, second), second === 'map' ? map : ads);
      assert.equal(W.starsOf(db.profile(user).state), stars);
    }
  }
});
test('an earlier quote requires fresh consent after earning stars, existing invoice stays fixed', async (t) => {
  const { db, register, quote, shop } = ledger(t);
  for (const pending of [true, false]) {
    const id = register(24),
      p = db.profile(id),
      s = p.state,
      run = Replay.create(1, s, randomUUID());
    const ticket = pending && shop.checkout(p, 'map', null, 199);
    simulate(1, s, true, 1 / 60, (b, cast) => Replay.step(b, run, cast && !b.skill));
    await db.apply(id, { id: run.id, player: id, revision: p.revision, type: 'fight', run });
    assert.equal(quote(id, 'map'), pending ? 199 : 159);
    if (pending) {
      assert.throws(() => shop.checkout(db.profile(id), 'map', null, 199, ticket.invoice), { code: 'price' });
      assert.equal(shop.options(id).products.find((p) => p[0] === 'map')[5].currentPrice, 159);
    }
    if (pending)
      assert.deepEqual(shop.checkout(db.profile(id), 'map', null, 199, ticket.invoice, 159), ticket);
    else assert.throws(() => shop.checkout(db.profile(id), 'map', null, 199), { code: 'price' });
  }
});
test('muting before an ad clears old wins and never carries muted victories across midnight', (t) => {
  const { register, shop } = ledger(t);
  const id = register(0);
  let now = Date.UTC(2026, 1, 5, 23, 59);
  t.mock.method(Date, 'now', () => now);
  const victory = () => shop.victory(id, W.fresh());
  for (let i = 0; i < 4; i++) victory();
  assert.ok(shop.due(id));
  shop.quiet(id);
  for (let i = 0; i < 9; i++) victory();
  assert.equal(shop.options(id).adStats.wins, 0);
  now += 60001;
  for (let i = 0; i < 3; i++) victory();
  assert.equal(shop.claim(id), null);
  victory();
  assert.ok(shop.claim(id));
});
