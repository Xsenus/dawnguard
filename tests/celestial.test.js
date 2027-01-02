'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { simulate } = require('./balance');
const { openProfiles } = require('../server/profile');
function arena(kit = {}, v = 11) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...kit }, undefined, v);
  b.units = b.units.slice(0, 4);
  for (const [i, u] of b.units.entries())
    Object.assign(u, { x: i * 0.1, y: 0.68, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('the 1.12 finale opens 5001, existing gear and v10 loans stay valid', () => {
  const s = W.read({
    ...W.fresh(),
    hero: 43,
    weapon: 51,
    relic: 49,
    engraving: 18,
    stars: Array(5000).fill(1),
  });
  assert.equal(s.next, 5001);
  assert.equal(s.relic, 49);
  assert.ok(W.ranked(s));
  const fresh = W.fresh(),
    run = Replay.create(5000, fresh, randomUUID());
  const restore = (r) => Replay.restore(r, fresh, undefined, ['map']);
  assert.equal(run.v, 30);
  assert.equal(restore({ ...run, v: 10 }).weapon, 51);
  assert.equal(restore(run).weapon, 55);
  assert.throws(() => restore({ ...run, v: 10, n: 5001 }));
  for (const extra of [{ hero: 44 }, { weapon: 52 }, { engraving: 19 }, { relic: 50 }]) {
    const state = { ...s, ...extra };
    assert.throws(() => Replay.restore({ ...Replay.create(100, state, randomUUID()), v: 10 }, state));
  }
  const early = W.read({ ...fresh, hero: 47, weapon: 55, engraving: 20 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.ok(W.ranked(W.rankedKit(early)));
  assert.ok(W.ranked(W.read({ ...early, stars: Array(4949).fill(1) })));
});
test('new super boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 5100; n <= 5400; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions13');
    assert.equal(b.level.bossSprite, 12 + (n - 5100) / 100);
    assert.equal(W.relics[b.level.chapter][2], 56 + (n - 5100) / 100);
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
test('twin volley has two independent lanes, a six-second window and one use per wall', () => {
  for (const engraving of [0, 19, 20]) {
    const b = arena({ engraving, relic: 52 });
    b.hp = 40;
    b.cells = 3;
    b.light = 100;
    b.x = -0.5;
    b.units[0].x = -0.5;
    b.units[1].x = 0.5;
    assert.ok(b.raiseWall());
    assert.ok(!b.echoReady());
    b.x = 0.5;
    assert.ok(b.echoReady());
    assert.ok(b.dawnShot());
    const echo = 50000 - b.units[0].hp,
      main = 50000 - b.units[1].hp;
    assert.ok(Math.abs(echo / main - (engraving === 19 ? 1 : 0.75)) < 1e-8);
    assert.equal(b.units[0].freeze, engraving === 19 ? 2 : 0);
    assert.equal(b.hp, 60);
    assert.equal(b.light, engraving === 20 ? 40 : 0);
    assert.equal(b.cells, engraving === 20 ? 2 : 0);
    b.light = 100;
    b.dawnShot();
    assert.equal(b.twins, 1);
  }
  const expired = arena();
  expired.cells = 3;
  expired.raiseWall();
  expired.move(0.8);
  for (let i = 0; i < 360; i++) expired.tick(1 / 60);
  assert.ok(!expired.echoReady());
  for (const b of [new Battle(29, W.fresh()), arena({}, 10)]) {
    b.cells = 3;
    b.raiseWall();
    b.x = 0.7;
    assert.ok(!b.echoReady());
  }
});
test('new hero powers reward a held lane, alternating edges, kills and catching a star', () => {
  const tide = arena({ hero: 44 });
  tide.hp = 50;
  tide.skillCast();
  tide.celestialSkills(0.1);
  assert.ok(tide.units[3].x < 0.3);
  assert.equal(tide.hp, 53);
  const jaguar = arena({ hero: 45 });
  jaguar.skillCast();
  for (const x of [-0.6, -0.6, 0.6, 0.7, -0.6, 0.6, -0.6]) {
    jaguar.x = x;
    jaguar.celestialSkills(0.1);
  }
  assert.equal(jaguar.leaps, 3);
  assert.equal(jaguar.light, 60);
  const ruby = arena({ hero: 46 });
  ruby.hp = 40;
  ruby.skillCast();
  ruby.kills += 11;
  ruby.celestialSkills(0.1);
  assert.equal(ruby.jewels, 0);
  ruby.kills++;
  ruby.celestialSkills(0.1);
  assert.equal(ruby.hp, 45);
  assert.ok(ruby.units[0].dot > 0);
  ruby.kills += 90;
  for (let i = 0; i < 7; i++) ruby.celestialSkills(0.5);
  assert.equal(ruby.jewels, 6);
  const stars = arena({ hero: 47 });
  stars.skillCast();
  stars.x = -0.75;
  stars.celestialSkills(0.01);
  stars.celestialSkills(0.01);
  assert.equal(stars.light, 10);
  assert.equal(stars.shield, 1);
});
test('new weapon properties and relics work together without purchased rights', () => {
  const sea = arena({ weapon: 52 });
  sea.volley = 2;
  sea.shoot();
  sea.strike(sea.shots[0]);
  assert.ok(sea.units[1].frost > 0);
  const ring = arena({ weapon: 53, relic: 51 });
  ring.volley = 3;
  ring.shoot();
  assert.equal(ring.eagle, 6);
  assert.ok(ring.canWall());
  assert.equal(ring.shots.filter((p) => p.origin === 'sky').length, 2);
  const blade = arena({ weapon: 54, relic: 50 });
  blade.volley = 3;
  blade.shoot();
  blade.strike(blade.shots[0]);
  assert.equal(blade.cells, 1);
  assert.ok(blade.units[0].burn > 0);
  blade.chargeWall(2);
  blade.raiseWall();
  assert.equal(blade.overdrive, 3);
  const orbit = arena({ weapon: 55, relic: 53 });
  orbit.skillCast();
  assert.equal(orbit.light, 30);
  assert.equal(orbit.cells, 1);
  orbit.chargeWall(2);
  orbit.raiseWall();
  orbit.volley = 4;
  orbit.shoot();
  assert.equal(orbit.light, 36);
  assert.equal(orbit.orbitBoost, 6);
});
test('verified checkpoint continuation matches full replay including divergent inputs, gear and permissions', () => {
  const verify = Replay.verifier();
  const state = W.read({
    ...W.fresh(),
    stars: Array(49).fill(3),
    hero: 44,
    engraving: 19,
    levels: [12, 10, 5, 5, 4],
  });
  const run = Replay.create(50, state, randomUUID()),
    b = new Battle(50, state);
  const send = (r, player = 'one', s = state, rights = []) =>
    verify({ player, run: structuredClone(r), state: s, rights, checkpoint: true });
  const compare = (r, s = state, player = 'one') => {
    const full = Replay.restore(r, s),
      incremental = send(r, player, s);
    for (const k of [
      'hp',
      'kills',
      'time',
      'x',
      'target',
      'hero',
      'volley',
      'twins',
      'light',
      'cells',
      'dawns',
      'skill',
      'status',
      'echoLife',
      'followers',
    ])
      assert.equal(incremental[k], full[k], k);
    assert.deepEqual(incremental.units, full.units);
  };
  for (let i = 0; i < 1200; i++) {
    if (i % 180 === 0) b.move(b.target < 0 ? 0.65 : -0.65);
    Replay.step(b, run, !b.skill, b.canWall(), b.echoReady());
    if (run.steps % 300 === 0) compare(run);
  }
  const alternate = structuredClone(run);
  alternate.moves[0][1] = -820000;
  compare(alternate);
  compare(run, state, 'two');
  compare(run);
  const variant = { ...state, hero: 0 };
  compare({ ...run, setup: Replay.setup(variant) }, variant);
  assert.throws(() => send({ ...run, moves: [...run.moves, [1200, 0, 4]] }));
  const fresh = W.fresh(),
    away = Replay.create(5400, fresh, randomUUID());
  away.steps = 300;
  send(away, 'one', fresh, ['map']);
  assert.throws(() => send(away, 'one', fresh, []));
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
test('gear prices decline with cleared levels, both purchase orders agree, campaigns unlock ownership', (t) => {
  const { db, register, quote, shop } = ledger(t);
  for (const [levels, arms, heroes, guild] of [
    [99, 149, 129, 219],
    [100, 139, 109, 189],
    [500, 119, 89, 149],
    [1000, 99, 69, 109],
    [1500, 69, 39, 79],
    [1899, 69, 39, 79],
    [2000, 59, 39, 69],
    [2049, 59, 39, 69],
    [2050, 59, 19, 69],
    [2199, 59, 19, 69],
    [2349, 59, 19, 69],
    [2499, 59, 19, 69],
    [2649, 59, 19, 69],
    [2799, 59, 19, 69],
    [2949, 59, 19, 69],
    [3099, 59, 19, 69],
    [3249, 59, 19, 69],
    [3399, 59, 19, 69],
    [3499, 59, 19, 69],
    [3500, 39, 19, 49],
    [3549, 39, 19, 49],
    [3699, 39, 19, 49],
    [3849, 39, 19, 49],
    [3999, 39, 19, 49],
    [4149, 39, 19, 49],
    [4299, 39, 19, 49],
    [4449, 39, 19, 49],
    [4500, 19, 19, 29],
    [4599, 19, 0, 0],
    [4949, 19, 0, 0],
    [5349, 19, 0, 0],
    [5350, 10, 0, 0],
    [6149, 10, 0, 0],
    [6549, 10, 0, 0],
    [6949, 10, 0, 0],
    [7349, 10, 0, 0],
    [7749, 10, 0, 0],
    [8149, 10, 0, 0],
    [8549, 10, 0, 0],
    [8949, 10, 0, 0],
    [9349, 10, 0, 0],
    [9749, 10, 0, 0],
    [10149, 10, 0, 0],
    [10549, 10, 0, 0],
    [10949, 10, 0, 0],
    [11349, 10, 0, 0],
    [11749, 10, 0, 0],
    [12149, 0, 0, 0],
  ]) {
    const id = register(levels);
    for (const [sku, price] of Object.entries({ arms, heroes, guild })) {
      if (!price) assert.throws(() => shop.checkout(db.profile(id), sku), { code: 'owned' });
      else assert.equal(quote(id, sku), price);
    }
    if (!guild) continue;
    for (const [first, second, cost] of [
      ['heroes', 'arms', heroes],
      ['arms', 'heroes', arms],
    ]) {
      const key = register(levels);
      const o = shop.checkout(db.profile(key), first, null, cost);
      assert.throws(() => shop.checkout(db.profile(key), second), { code: 'pending' });
      shop.demoConfirm(key, o.ref);
      assert.equal(quote(key, second), guild - cost);
      shop.revoke(o.invoice);
      assert.equal(quote(key, second), second === 'arms' ? arms : heroes);
    }
  }
});
test('a completed 100th battle refreshes a quote and preserves an invoice issued earlier', async (t) => {
  const { db, register, quote, shop } = ledger(t);
  for (const pending of [false, true]) {
    const id = register(99),
      p = db.profile(id),
      s = p.state,
      run = Replay.create(100, s, randomUUID());
    const ticket = pending && shop.checkout(p, 'guild', null, 219);
    const b = simulate(100, s, true, 1 / 60, (b, cast) => Replay.step(b, run, cast && !b.skill));
    assert.equal(b.status, 'won');
    await db.apply(id, { player: id, id: run.id, revision: p.revision, type: 'fight', run });
    assert.equal(quote(id, 'guild'), pending ? 219 : 189);
    if (pending) {
      assert.throws(() => shop.checkout(db.profile(id), 'guild', null, 219, ticket.invoice), {
        code: 'price',
      });
      assert.equal(shop.options(id).products.find((p) => p[0] === 'guild')[5].currentPrice, 189);
    }
    if (pending)
      assert.equal(
        shop.checkout(db.profile(id), 'guild', null, 219, ticket.invoice, 189).invoice,
        ticket.invoice,
      );
    else assert.throws(() => shop.checkout(db.profile(id), 'guild', null, 219), { code: 'price' });
  }
});
test('daily limits decline with earned stars, apply on claim and reset on UTC day change', (t) => {
  const { db, register, shop } = ledger(t);
  let now = Date.UTC(2026, 1, 7, 10);
  t.mock.method(Date, 'now', () => now);
  for (const [stars, max] of [
    [0, 3],
    [49, 3],
    [50, 2],
    [99, 2],
    [100, 1],
    [149, 1],
    [150, 0],
  ]) {
    const id = register(stars),
      s = db.profile(id).state;
    assert.equal(W.adLimit(stars), max);
    const win = () => {
      for (let i = 0; i < W.adWins(stars); i++) shop.victory(id, s);
      now += W.adInterval(stars) + 1000;
    };
    for (let i = 0; i < max; i++) {
      win();
      assert.ok(db.profile(id).adDue);
      assert.ok(shop.claim(id));
    }
    win();
    assert.equal(db.profile(id).adDue, false);
    assert.equal(shop.claim(id), null);
    now += 86400000;
    assert.equal(!!shop.claim(id), !!max);
  }
});
