'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { openProfiles } = require('../server/profile');

function arena(kit = {}) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...kit });
  b.units = b.units.slice(0, 4);
  for (const [i, u] of b.units.entries())
    Object.assign(u, { x: i * 0.08, y: 0.76, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('tidal boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 7500; n <= 7800; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions19');
    assert.equal(b.level.bossSprite, 12 + (n - 7500) / 100);
    assert.equal(W.relics[b.level.chapter][2], 80 + (n - 7500) / 100);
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
function ledger(t) {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  function create(n) {
    const name = randomUUID();
    return db.register(name, name, 'x', 'y', { ...W.fresh(), stars: Array(n).fill(1) });
  }
  return { db, shop: db.shop, create };
}
test('the 1.18 finale save continues, old battles retain the old equipment pool and no tidal gates', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(7400).fill(3),
    hero: 67,
    weapon: 75,
    relic: 73,
    engraving: 30,
  });
  assert.equal(state.next, 7401);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(7400, s, randomUUID());
  assert.equal(run.v, 30);
  const old = Replay.restore({ ...run, v: 16 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 75);
  assert.ok(!old.choices.some((g) => g.tidal));
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 79);
  assert.throws(() => Replay.restore({ ...run, n: 7401, v: 16 }, s, undefined, ['map']));
  for (const part of [{ hero: 68 }, { weapon: 76 }, { relic: 74 }, { engraving: 31 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 16 }, variant));
  }
  const early = W.read({ ...s, hero: 71, weapon: 79, engraving: 32 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(7349).fill(1) })), true);
});
test('the first tidal gate unlocks at 9, with separate early push, charged damage and safe timeout', () => {
  assert.equal(
    new Battle(8, W.fresh()).choices.some((g) => g.tidal),
    false,
  );
  assert.ok(new Battle(9, W.fresh()).choices[0].tidal);
  for (const n of [9, 36, 7800]) {
    const b = new Battle(n, W.fresh());
    assert.ok(b.choices.every((g) => !g.tidal || (!g.paired && !g.perch)));
  }
  const quick = arena({ relic: 75 }),
    full = arena({ engraving: 32 });
  for (const b of [quick, full]) {
    b.time = b.choices[0].t + 0.751 / b.gateSpeed;
    b.activateGate();
    assert.ok(b.canTide());
    assert.equal(b.fullTide(), false);
  }
  full.tideLife = 1;
  full.hp = 40;
  const initial = full.light;
  assert.ok(full.tideShot());
  assert.equal(full.hp, 50);
  assert.equal(full.light, initial + 20);
  assert.ok(full.units.every((u) => u.frost === 1.6));
  assert.equal(full.crests, 1);
  assert.equal(full.tideShot(), false);
  assert.equal(full.surges, 1);
  const old = quick.units[0].y,
    shield = quick.shield;
  assert.ok(quick.tideShot());
  assert.ok(quick.units[0].y < old);
  assert.equal(quick.shield, shield + 3);
  assert.ok(full.units[0].hp < quick.units[0].hp);
  const b = arena({ engraving: 31 });
  b.tideLife = 1.5;
  assert.ok(b.fullTide());
  b.tideLife = 1 / 60;
  b.tick(1 / 60);
  assert.equal(b.tideShot(), false);
  assert.equal(b.surges, 0);
  b.tideLife = 2;
  b.boss = {};
  assert.equal(b.tideShot(), false);
});
test('replays validate the new input and restore the exact wave across a checkpoint', () => {
  const save = { ...W.fresh(), next: 9 },
    r = Replay.create(9, save, randomUUID()),
    b = new Battle(9, save);
  while (!b.fullTide() && r.steps < 480) Replay.step(b, r, false);
  assert.ok(b.fullTide());
  const restored = Replay.restore(r, save);
  assert.equal(restored.tideLife, b.tideLife);
  Replay.step(b, r, false, false, false, true);
  assert.equal(r.moves.at(-1)[2], 8);
  assert.equal(Replay.restore(r, save).crests, 1);
  assert.throws(() => Replay.restore({ ...r, v: 16 }, save));
  assert.throws(() => Replay.restore({ ...r, moves: [[0, 0, 8]] }, save));
  assert.throws(() =>
    Replay.restore({ ...r, steps: r.steps + 1, moves: [...r.moves, [r.steps, 0, 8]] }, save),
  );
});
test('Maris draws a taut chain, Bronn converts one block, Sairi places overlapping reefs, Nereon times an eclipse', () => {
  const m = arena({ hero: 68 });
  m.x = -0.56;
  m.skillCast();
  m.x = 0.6;
  m.seaSkills(0.35);
  assert.equal(m.sigilBonus, 1);
  assert.ok(m.units[0].x < 0);
  const b = arena({ hero: 69 });
  b.skillCast();
  b.hurt(10);
  assert.ok(b.bellEcho);
  b.seaSkills(1);
  const hp = b.units[0].hp;
  assert.equal(b.sigilBonus, 1);
  assert.equal(b.bellEcho, false);
  b.seaSkills(1);
  assert.equal(b.sigilBonus, 1);
  assert.ok(hp > b.units[0].hp);
  const s = arena({ hero: 70 });
  s.skillCast();
  for (let i = 0; i < 15; i++) s.seaSkills(0.4);
  assert.equal(s.coral.length, 3);
  assert.equal(s.units[0].frost, 0.8);
  const n = arena({ hero: 71 });
  n.skillCast();
  const cd = n.skill;
  n.seaSkills(1.4);
  assert.equal(n.skill, cd - 1);
  n.x = 0.6;
  n.seaSkills(1.4);
  assert.equal(n.skill, cd - 1);
});
test('weapon bonuses trigger on the correct shots and each relic works on a free save', () => {
  const a = arena({ weapon: 76, relic: 74 });
  assert.equal(a.plates, 2);
  a.volley = 1;
  a.moving = 0.1;
  a.shoot();
  assert.equal(a.light, 8);
  const c = arena({ weapon: 77, relic: 76 });
  c.volley = 3;
  c.shoot();
  assert.equal(c.cells, 1);
  c.hp = 60;
  const count = c.mage;
  c.skillCast();
  assert.equal(c.mage, count + 2);
  assert.equal(c.hp, 70);
  const d = arena({ weapon: 78 });
  d.units.length = 1;
  d.units[0].x = 0.27;
  d.shoot();
  const shot = d.shots[0],
    u = d.units[0],
    hp = u.hp;
  d.strike(shot);
  assert.ok(u.x < 0.27);
  assert.ok(Math.abs(hp - u.hp - shot.d * 2) < 1e-8);
  const e = arena({ weapon: 79, relic: 77 });
  e.volley = 4;
  e.skill = 4;
  e.shoot();
  assert.equal(e.skill, 3);
  e.light = 100;
  e.dawnShot();
  assert.equal(e.cells, 3);
  assert.equal(e.rainCount, 24);
});
test('a checkout lock prevents issuing and resuming invoices across devices, but preserves settlement and expires', (t) => {
  let now = Date.UTC(2026, 1, 6);
  t.mock.method(Date, 'now', () => now);
  const { db, shop, create } = ledger(t);
  const a = create(0),
    b = create(0),
    stale = db.profile(a);
  const pending = shop.checkout(stale, 'map', null, 199, null);
  const prefs = { revision: 0, oneAd: false, budget: null, lockDay: true };
  assert.throws(() => shop.configure(a, { ...prefs, lockDay: 1 }), { code: 'command' });
  const locked = shop.configure(a, prefs).limits.lockedUntil;
  assert.equal(locked, now + 86400000);
  assert.throws(() => shop.checkout(stale, 'map', null, 199, pending.invoice), { code: 'checkoutLocked' });
  assert.throws(() => shop.checkout(db.profile(a), 'heroes'), { code: 'checkoutLocked' });
  assert.ok(shop.checkout(db.profile(b), 'map'));
  now += 1900000;
  assert.equal(shop.configure(a, { ...prefs, lockDay: false, revision: 1 }).limits.lockedUntil, locked);
  shop.demoConfirm(a, pending.ref);
  assert.deepEqual(shop.rights(a), ['map']);
  const quiet = now + 604800000;
  assert.equal(shop.options(a).quietUntil, quiet);
  now = locked;
  shop.demoConfirm(a, pending.ref);
  assert.equal(shop.options(a).quietUntil, quiet);
  assert.ok(shop.checkout(db.profile(a), 'heroes'));
  assert.equal(shop.options(a).quietUntil, quiet);
});
test('schema 6 upgrade retains budgets and active locks survive a restart', (t) => {
  const fs = require('node:fs'),
    path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'tides-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'profile.sqlite'),
    open = () => openProfiles(file, { env: { DAWN_PAY_MODE: 'demo' } });
  let db = open();
  const id = db.register('Саири', 'саири', 'x', 'y');
  const prefs = { budget: 87, oneAd: true, revision: 0 };
  db.shop.configure(id, prefs);
  db.close();
  const raw = new (require('node:sqlite').DatabaseSync)(file);
  raw.exec('DROP TABLE checkout_locks; PRAGMA user_version=6;');
  raw.close();
  db = open();
  assert.equal(db.shop.options(id).limits.budget, 87);
  const until = db.shop.configure(id, { ...prefs, lockDay: true, revision: 1 }).limits.lockedUntil;
  db.close();
  db = open();
  try {
    assert.equal(db.shop.options(id).limits.lockedUntil, until);
    assert.throws(() => db.shop.checkout(db.profile(id), 'banners'), { code: 'checkoutLocked' });
  } finally {
    db.close();
  }
});
