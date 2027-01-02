'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { simulate } = require('./balance');
const { openProfiles } = require('../server/profile');
function arena(kit = {}, v = 12) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...kit }, undefined, v);
  b.units = b.units.slice(0, 4);
  for (const [i, u] of b.units.entries())
    Object.assign(u, { x: i * 0.1, y: 0.68, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('a completed 1.13 profile unlocks 5401, v11 loans and gate choices remain reproducible', () => {
  const past = W.read({
    ...W.fresh(),
    stars: Array(5400).fill(1),
    weapon: 55,
    hero: 47,
    relic: 53,
    engraving: 20,
  });
  assert.equal(past.next, 5401);
  assert.ok(W.ranked(past));
  const s = W.fresh(),
    run = Replay.create(5400, s, randomUUID());
  const restore = (r) => Replay.restore(r, s, undefined, ['map']);
  assert.equal(run.v, 30);
  const old = restore({ ...run, v: 11 });
  assert.equal(old.startWeapon, 55);
  assert.ok(old.choices.every((g) => !g.paired));
  assert.equal(restore(run).startWeapon, 59);
  assert.throws(() => restore({ ...run, n: 5401, v: 11 }));
  for (const extra of [{ hero: 48 }, { weapon: 56 }, { relic: 54 }, { engraving: 21 }]) {
    const equipped = { ...past, ...extra };
    assert.throws(() => Replay.restore({ ...Replay.create(1, equipped, randomUUID()), v: 11 }, equipped));
  }
  const paid = W.read({ ...s, hero: 51, weapon: 59, engraving: 22 }, ['guild']);
  assert.ok(!W.ranked(paid) && W.ranked(W.rankedKit(paid)));
  assert.ok(W.ranked(W.read({ ...paid, stars: Array(5349).fill(1) })));
});
test('dragon campaign boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 5500; n <= 5800; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions14');
    assert.equal(b.level.bossSprite, 12 + (n - 5500) / 100);
    assert.equal(W.relics[b.level.chapter][2], 60 + (n - 5500) / 100);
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
test('paired gates grant exactly two positive rewards, one crossing and no phantom rally', () => {
  assert.equal(
    new Battle(35, W.fresh()).choices.some((g) => g.paired),
    false,
  );
  for (const n of [36, 500, 5400, 5700, 5800]) {
    const b = new Battle(n, W.fresh());
    assert.ok(b.choices[1].paired);
    for (const g of b.choices.filter((g) => g.paired))
      assert.ok(g.options.every((o) => !['weapon', 'drain'].includes(o.kind) && o.v !== 100));
  }
  function pass(x, engraving = 0, relic = -1) {
    const b = arena({ engraving, relic });
    b.gateIndex = 1;
    b.time = b.choices[1].t + 3.7;
    b.x = x;
    b.lastGate = 0;
    b.switches = 2;
    b.copies = 1;
    b.activateGate();
    b.activateGate();
    return b;
  }
  const b = pass(0.12);
  assert.deepEqual(
    [b.mage, b.eagle, b.cells, b.gateIndex, b.unions, b.rallies, b.copies],
    [2, 2, 1, 2, 1, 0, 1],
  );
  assert.equal(pass(0.121).unions, 0);
  assert.equal(pass(-0.23, 21).shield, 3);
  assert.equal(pass(-0.25, 21).unions, 0);
  const wing = pass(0, 22, 54);
  assert.equal(wing.eagle, 7);
  assert.equal(wing.light, 25);
});
test('petals follow the previous position, forging needs uninterrupted time and lightning requires run-up', () => {
  const bloom = arena({ hero: 48 });
  bloom.skillCast();
  bloom.x = 0.8;
  bloom.dragonSkills(1 / 60);
  assert.equal(bloom.units[0].frost, 2);
  assert.equal(bloom.units[3].frost, 0);
  assert.equal(bloom.petalX, 0.8);
  const smith = arena({ hero: 49 });
  smith.skillCast();
  smith.dragonSkills(0.8);
  smith.x = 0.4;
  smith.dragonSkills(0.05);
  smith.x = 0;
  smith.dragonSkills(0.4);
  assert.equal(smith.spellHits, 0);
  for (let i = 0; i < 240; i++) smith.dragonSkills(1 / 60);
  assert.equal(smith.shield, 6);
  assert.equal(smith.spellHits, 3);
  const captain = arena({ hero: 50 });
  captain.skillCast();
  for (const x of [0.1, -0.2, 0.1, -0.05]) {
    captain.x = x;
    captain.dragonSkills(1 / 60);
  }
  assert.equal(captain.spellHits, 0);
  for (const x of [-0.65, 0.1, 0.6, -0.1]) {
    captain.x = x;
    captain.dragonSkills(1 / 60);
  }
  assert.equal(captain.light, 30);
  const flame = arena({ hero: 51 });
  flame.skillCast();
  const u = flame.units[0],
    hp = u.hp;
  flame.dragonSkills(1 / 60);
  const damaged = u.hp;
  assert.ok(u.dot > 0 && flame.units[3].dot === 0);
  flame.dragonSkills(0.25);
  assert.ok(Math.abs(damaged - u.hp - 2 * (hp - damaged)) < 0.00001);
});
test('new weapon effects and relics survive profile selection', () => {
  const bow = arena({ weapon: 56 });
  bow.volley = 2;
  bow.shoot();
  bow.strike(bow.shots[0]);
  assert.equal(bow.units[1].frost, 2);
  const hammer = arena({ weapon: 57, relic: 55 });
  assert.equal(hammer.dwarf, 4);
  assert.equal(hammer.shield, 5);
  hammer.volley = 3;
  hammer.shoot();
  hammer.strike(hammer.shots[0]);
  assert.equal(hammer.units[1].freeze, 1);
  const gun = arena({ weapon: 58, relic: 56 });
  gun.skill = 7;
  gun.volley = 3;
  gun.shoot();
  assert.equal(gun.skill, 6.5);
  gun.light = 100;
  gun.dawnShot();
  assert.equal(gun.skill, 4.5);
  const blade = arena({ weapon: 59, relic: 57, hero: 51 });
  blade.hp = 50;
  blade.skillCast();
  assert.equal(blade.hp, 60);
  assert.equal(blade.rainCount, 40);
  blade.volley = 4;
  blade.shoot();
  blade.strike(blade.shots[0]);
  assert.equal(blade.hp, 63);
  assert.ok(blade.units[2].burn > 0);
});
function store(t) {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const register = (count, extra = {}) => {
    const name = randomUUID();
    return db.register(name, name, 'x', 'y', { ...W.fresh(), stars: Array(count).fill(1), ...extra });
  };
  return { db, register, shop: db.shop };
}
test('earned styles stay equipped after a refund, progress discounts are server priced', async (t) => {
  const { db, register, shop } = store(t);
  for (const [stars, count, price] of [
    [0, 0, 79],
    [19, 0, 79],
    [20, 1, 53],
    [39, 1, 53],
    [40, 2, 27],
    [59, 2, 27],
    [60, 3, 0],
  ]) {
    const id = register(stars, { banner: count }),
      p = () => db.profile(id);
    for (let i = 1; i <= 3; i++) assert.equal(W.bannerOpen(p().state, [], i), i <= count);
    if (!price) {
      assert.throws(() => shop.checkout(p(), 'banners'), { code: 'owned' });
      continue;
    }
    assert.equal(shop.options(id).products[6][3], price);
    assert.throws(() => shop.checkout(p(), 'banners', null, price + 1), { code: 'price' });
    const invoice = shop.checkout(p(), 'banners', null, price);
    shop.demoConfirm(id, invoice.ref);
    shop.revoke(invoice.invoice);
    assert.equal(p().state.banner, count);
    await assert.rejects(
      db.apply(id, {
        player: id,
        id: randomUUID(),
        revision: p().revision,
        type: 'banner',
        value: count + 1,
      }),
      { code: 'save' },
    );
  }
});
test('a banner invoice keeps the amount as another device earns its first style', async (t) => {
  const { db, register, shop } = store(t);
  const id = register(19),
    p = db.profile(id),
    bill = shop.checkout(p, 'banners', null, 79);
  const run = Replay.create(20, p.state, randomUUID());
  simulate(20, p.state, true, 1 / 60, (b, cast) => Replay.step(b, run, cast && !b.skill));
  const after = await db.apply(id, { player: id, id: run.id, type: 'fight', revision: p.revision, run });
  assert.ok(W.bannerOpen(after.state, [], 1));
  assert.equal(shop.options(id).products[6][3], 79);
  assert.equal(shop.checkout(after, 'banners', null, 79, bill.invoice, 53).invoice, bill.invoice);
});
test('higher star tiers need both more wins and longer pauses, including across UTC midnight', (t) => {
  const { register, shop, db } = store(t);
  let now = Date.UTC(2026, 1, 11, 23, 59);
  t.mock.method(Date, 'now', () => now);
  for (const [stars, wins, minutes] of [
    [49, 4, 3],
    [50, 6, 5],
    [99, 6, 5],
    [100, 8, 8],
    [149, 8, 8],
  ]) {
    const id = register(stars);
    const win = () => shop.victory(id, db.profile(id).state);
    for (let i = 1; i < wins; i++) win();
    assert.equal(shop.claim(id), null);
    win();
    assert.ok(shop.claim(id));
    for (let i = 0; i < wins; i++) win();
    now += minutes * 60000 - 1;
    assert.equal(shop.claim(id), null);
    now++;
    assert.ok(shop.claim(id));
    assert.equal(shop.claim(id), null);
    now = Math.floor(now / 86400000 + 1) * 86400000 - 60000;
  }
});
test('full guest profile fits import, autosave preserves history and detects concurrent writes', async (t) => {
  const { db, register } = store(t);
  const guest = { records: {}, expeditions: {}, gold: 0, kills: 0 };
  for (let n = 1; n <= W.limit; n++) {
    guest.gold += W.stage(n).gold;
    guest.kills += W.stage(n).count;
    guest.records[n] = [W.baseScore(n, 1) + 99, 51, 59, 114300, n + 10];
    guest.expeditions[n] = 3;
  }
  assert.ok(guest.gold > 10000000);
  const id = register(W.limit, { ...guest, levels: W.upgrades.map((u) => u[3]), weapon: 59 }),
    p = db.profile(id);
  const run = Replay.create(5800, p.state, randomUUID());
  run.steps = 300;
  const op = { type: 'checkpoint', player: id, id: randomUUID(), revision: p.revision, run };
  const both = await Promise.all([db.apply(id, op), db.apply(id, op)]);
  assert.equal(both.filter((x) => x.duplicate).length, 1);
  const current = db.profile(id);
  assert.deepEqual(
    current,
    both.find((x) => !x.duplicate),
  );
  assert.deepEqual(current.state, p.state);
  await assert.rejects(db.apply(id, { ...op, id: randomUUID() }), { code: 'changed' });
  await assert.rejects(
    db.apply(id, { ...op, revision: current.revision, id: randomUUID(), run: { ...run, steps: 250 } }),
    { code: 'changed' },
  );
  assert.deepEqual(db.profile(id), current);
});
