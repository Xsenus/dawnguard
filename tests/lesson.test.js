'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const World = require('../src/world');
const Battle = require('../src/battle');
const Lesson = require('../src/lesson');

function practice() {
  const b = new Battle(Lesson.level, { ...World.fresh(), next: Lesson.level });
  const lesson = new Lesson(b);
  const tick = (frames, ...input) => {
    for (let i = 0; i < frames; i++) lesson.tick(1 / 60, ...input);
  };
  return { b, lesson, tick };
}

test('the bridge waits for a correct gate, a real cast, a dodge, a parry and an aligned interrupt', () => {
  const { b, lesson, tick } = practice();
  tick(1800, true, true, true);
  assert.equal(lesson.step, 1);
  assert.equal(b.hp, b.maxHP);
  b.move(-0.75);
  tick(2400);
  assert.equal(lesson.step, 2);
  assert.equal(b.gateIndex, 0);
  assert.equal(b.followers, 3);
  b.move(0.7);
  tick(60);
  b.move(0);
  tick(200);
  assert.equal(b.gateIndex, 0, 'leaving the gate pauses it');
  b.move(0.7);
  tick(300);
  assert.equal(lesson.step, 3);
  assert.equal(b.followers, 10);
  assert.equal(b.skill, 0);
  const count = b.kills;
  tick(1, true);
  assert.ok(b.kills > count);
  tick(1800, true, true, true);
  assert.equal(lesson.step, 4);
  assert.equal(b.threats.length, 1);
  assert.equal(b.hp, b.maxHP);
  b.move(-0.7);
  tick(120);
  assert.equal(lesson.step, 5);
  tick(1, false, true);
  assert.equal(b.walls, 0, 'premature input cannot waste the shield');
  tick(300);
  assert.equal(b.parryWindow(), true);
  b.move(0.7);
  tick(50);
  tick(1, false, true);
  assert.equal(b.walls, 0);
  b.move(-0.7);
  tick(50);
  tick(1, false, true);
  assert.equal(b.parries, 1);
  tick(1800);
  assert.equal(lesson.step, 6);
  assert.equal(b.interruptWindow(), true);
  assert.equal(b.threats.length, 3, 'the shaman teaches his normal opening pattern');
  assert.ok(b.threats.every((a) => a.source === b.boss));
  assert.equal(b.canDawn(), true);
  assert.equal(b.hp, b.maxHP);
  assert.ok(b.boss.hp > 0);
  b.move(b.boss.x >= 0 ? -0.86 : 0.86);
  tick(40);
  assert.equal(lesson.aligned, false);
  tick(1, false, false, true);
  assert.equal(b.dawns, 0, 'a missed alignment cannot consume the lesson volley');
  for (let i = 0; i < 60 && !lesson.aligned; i++) {
    b.move(b.boss.x);
    tick(1);
  }
  tick(1, false, false, true);
  assert.equal(b.interrupts, 1);
  assert.equal(b.threats.length, 0);
  assert.ok(b.shatter > 0);
  tick(84);
  assert.equal(b.status, 'trained');
  assert.equal(b.finish(World.fresh()), undefined);
});

test('a late turn back into the strike waits, but standing just outside the lane succeeds', () => {
  const { lesson, tick, b } = practice();
  for (let i = 0; i < 900 && lesson.step < 4; i++) {
    if (lesson.goal !== null) b.move(lesson.goal);
    tick(1, lesson.step === 3);
  }
  assert.equal(lesson.step, 4);
  const lane = b.threats[0];
  const outside = lane.x - lane.radius - 0.001;
  b.move(outside);
  tick(20);
  for (let i = 0; i < 120 && lane.life > 1 / 60; i++) tick(1);
  b.move(lane.x);
  tick(1);
  assert.ok(lesson.inDanger());
  b.move(outside);
  tick(120);
  assert.equal(lesson.step, 5);
  assert.equal(b.hp, b.maxHP);
  assert.equal(b.followers, 10);
});

test('both steering extremes can finish the lesson without taking damage', () => {
  for (const edge of [-0.86, 0, 0.86]) {
    const { lesson, tick, b } = practice();
    for (let i = 0; i < 2400 && b.status === 'battle'; i++) {
      if (lesson.step === 3) b.move(edge);
      else if (lesson.goal !== null) b.move(lesson.goal);
      tick(1, lesson.step === 3, b.parryWindow(), lesson.aligned);
    }
    assert.equal(b.hp, b.maxHP);
    assert.equal(b.status, 'trained');
  }
});
