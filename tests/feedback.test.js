'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Battle = require('../src/battle');
const World = require('../src/world');

function fight(config = {}) {
  const b = new Battle(1, World.fresh());
  const u = { id: 1, x: 0, y: 0.5, max: 1000, hp: 1000, type: 0, freeze: 0, frost: 0, dot: 0, ...config };
  b.units = [u];
  const hits = [], sounds = [];
  b.emit = (event, v) => {
    if (event === 'impact') hits.push(v.bonus);
    if (event === 'ally') sounds.push([v, b.shots.at(-1).startX]);
  };
  return { b, u, hits, sounds };
}

test('weapon feedback carries the multiplier at contact, before consuming or applying a weakness', () => {
  for (const [kind, setup, expected] of [
    ['prism', {}, [1, 3, 1, 3]],
    ['glacier', {}, [1, 3, 3]],
    ['fan', {}, [1, 2]],
    ['nova', {}, [1, 1, 2.5, 1]],
    ['wing', { type: 2 }, [3]],
    ['wing', { type: 4 }, [1]],
    ['reaper', { hp: 360 }, [1, 4]],
    ['fang', { hp: 400 }, [1, 2]],
    ['madrepore', { x: 0.36 }, [2]],
  ]) {
    const { b, u, hits } = fight(setup);
    for (const multiplier of expected) {
      const hp = u.hp;
      b.strike({ u, kind, d: 10, boost: 3 });
      assert.equal(hp - u.hp, multiplier * 10, kind);
    }
    assert.deepEqual(hits, expected, kind);
  }
});

test('retargeting reads the new enemy, even if the previous one was vulnerable', () => {
  const { b, u, hits } = fight();
  b.strike({ u: { ...u, hp: 0, crystal: true }, kind: 'prism', d: 10 });
  assert.equal(u.hp, 990);
  assert.deepEqual(hits, [1]);
});

test('side attacks announce their actual launch position without duplicating ordinary sky shots', () => {
  const { b, u, sounds } = fight();
  for (const kind of ['foxfire', 'bounce', 'chain', 'bow'])
    b.fire(u, 1, kind, '#abc', 'sky', kind === 'bounce' ? -0.8 : 0.85);
  b.fire(u, 1, 'bounce', '#ccc', 'hero');
  b.fire(u, 1, 'cannon', '#ccc', 'turret');
  assert.deepEqual(sounds, [['foxfire', 0.85], ['bounce', -0.8], ['turret', 0]]);
});
