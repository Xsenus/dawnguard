const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../src/world.js');
const Battle = require('../src/battle.js');
const { simulate } = require('./balance.js');
test('12200 deterministic battles, rising budgets, distinct wave layouts and boss schedule', () => {
  let prev = null,
    budget = 0;
  const seeds = new Set(),
    modes = new Set(),
    foes = new Set(),
    tally = [0, 0, 0, 0],
    gifts = new Set(),
    lords = new Set();
  for (let n = 1; n <= 12200; n++) {
    const l = W.stage(n),
      timeline = W.army(l);
    assert.equal(timeline.length, n + 75);
    assert.equal(l.chapter, Math.floor((n - 1) / 100));
    assert.equal(l.tier, n % 100 === 0 ? 3 : n % 10 === 0 ? 2 : 1);
    const hp = timeline.reduce((sum, u) => sum + u.life, 0);
    assert.ok(hp > budget);
    if (prev) for (const k of ['bossHP', 'count', 'hp', 'speed']) assert.ok(l[k] > prev[k]);
    assert.ok(
      timeline.every(
        (u, i) =>
          Number.isFinite(u.life) && u.life > 0 && Math.abs(u.x) < 1 && (!i || u.t >= timeline[i - 1].t),
      ),
    );
    const b = new Battle(n, W.fresh());
    for (let i = 1; i < b.choices.length; i++)
      assert.ok(b.choices[i].t - b.choices[i - 1].t > 0.75 / b.gateSpeed + 0.04);
    const rally = b.choices.flatMap((g) => g.options).filter((o) => o.kind === 'mul' && o.v === 100);
    assert.equal(rally.length, Number(n % 10 === 0));
    for (const g of b.choices) {
      assert.notEqual(g.options[0].kind, g.options[1].kind);
      for (const o of g.options) {
        gifts.add(o.kind);
        assert.ok(Battle.label(o).every(Boolean));
      }
    }
    if (l.tier === 3) lords.add(l.boss);
    for (const u of timeline) foes.add(u.type);
    seeds.add(l.seed);
    modes.add(l.mode);
    tally[l.tier]++;
    prev = l;
    budget = hp;
  }
  assert.equal(foes.size, 9);
  assert.equal(seeds.size, 12200);
  assert.equal(modes.size, 8);
  assert.equal(lords.size, 122);
  assert.equal(gifts.size, 13);
  assert.deepEqual(tally, [0, 10980, 1098, 122]);
  assert.deepEqual(W.army(W.stage(859)), W.army(W.stage(859)));
  assert.throws(() => W.stage(0));
  assert.throws(() => W.stage(W.limit + 1));
});
test('gates affect the army, spells, equipment and attack stats', () => {
  const b = new Battle(1, W.fresh());
  b.collect({ kind: 'mul', v: 3 });
  assert.equal(b.followers, 9);
  b.collect({ kind: 'add', v: 7 });
  assert.equal(b.followers, 16);
  b.collect({ kind: 'mage', v: 4 });
  assert.equal(b.mage, 4);
  b.collect({ kind: 'eagle', v: 2 });
  assert.equal(b.eagle, 2);
  b.collect({ kind: 'rain', v: 100 });
  assert.equal(b.rainCount, 100);
  b.collect({ kind: 'mul', v: 100 });
  assert.equal(b.followers, 1600);
  assert.equal(b.rainCount, 200);
  b.collect({ kind: 'weapon', v: 11 });
  assert.equal(b.weapon, 11);
  assert.ok(b.dmg > 1);
  const o = b.gate.options[0];
  b.x = -0.5;
  const old = o.v;
  b.charge();
  b.charge();
  b.charge();
  assert.equal(o.v, old + 1);
});
test('one completed level is rewarded once, replay does not relock later levels', () => {
  let s = W.fresh(),
    b = simulate(1, s);
  assert.equal(b.status, 'won');
  assert.equal(b.finish(s).first, true);
  const gold = s.gold;
  assert.ok(gold >= 60);
  assert.equal(s.next, 2);
  assert.equal(b.finish(s), undefined);
  assert.equal(s.gold, gold);
  b = simulate(1, s);
  assert.equal(b.finish(s).first, false);
  assert.equal(s.next, 2);
  assert.deepEqual(W.read(JSON.parse(JSON.stringify(s))), s);
  const loss = simulate(12200, { ...s, next: 12200 }, false);
  assert.equal(loss.status, 'lost');
  loss.finish(s);
  assert.equal(s.next, 2);
});
test('invalid imports rejected and level cap survives a round trip', () => {
  const s = W.fresh();
  assert.throws(() => W.read({ ...s, relic: 2 }));
  assert.throws(() => W.read({ ...s, stars: [2, 0] }));
  assert.throws(() => W.read({ ...s, hero: 2 }));
  assert.throws(() => W.read({ ...s, levels: [-1, 0, 0, 0, 0] }));
  assert.throws(() => W.read({ ...s, gold: NaN }));
  s.stars = Array(12200).fill(3);
  s.next = 12200;
  s.hero = 3;
  s.weapon = 11;
  s.relic = 9;
  assert.deepEqual(W.read(s), s);
});
test('all weapon and hero combinations can complete a fight with valid numbers', () => {
  const s = W.fresh();
  s.next = 10;
  s.levels = [10, 4, 4, 5, 4];
  for (let i = 0; i < W.heroes.length; i++)
    for (let j = 0; j < W.weapons.length; j++) {
      s.hero = i;
      s.weapon = j;
      const b = simulate(10, s, true, 1 / 60);
      assert.equal(b.status, 'won');
      assert.ok(Number.isFinite(b.hp) && b.kills > 0);
    }
});
test('the 122 super bosses summon reinforcements, and the final unlock remains playable', () => {
  const s = W.fresh();
  s.weapon = 11;
  s.levels = W.upgrades.map((u) => u[3]);
  s.hero = 0;
  for (let n = 100; n <= 12200; n += 100) {
    while (s.stars.length < n - 1) s.stars.push(3);
    s.next = n;
    const b = simulate(n, s, true, 1 / 60);
    assert.equal(b.status, 'won', 'boss ' + n);
    assert.ok(b.boss.phase >= 2);
    assert.ok(b.kills + b.escapes > W.stage(n).count + 1);
    b.finish(s);
    s.relic = n / 100 - 1;
    assert.equal(s.next, Math.min(12200, n + 1));
    assert.deepEqual(W.read(s), s);
  }
});
