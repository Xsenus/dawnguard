'use strict';
// Time the incoming hits for close comparison. Protection, health, warning
// windows, wall charges and voice cooldowns are resolved by the game.
const record = require('./reel-runtime.cjs');
// Event, title, caption, level, attack upgrade, frames, tint and weapon.
const scenes = [
  ['block', 'Щит', 'Лук рассвета   ·   Сила 0', 40, 0, 56, '#85f7ff', 0],
  ['dome', 'Солнечный купол', 'Копьё стужи   ·   Сила 20', 40, 20, 56, '#ffdc85', 3],
  ['plates', 'Последняя пластина', 'Молот зари   ·   Два удара', 40, 45, 80, '#ffc79c', 7],
  ['hurt', 'На грани', 'Змеиные клыки   ·   Здоровье падает до 22 %', 40, 70, 86, '#ffa18a', 6],
  ['wall', 'Рубеж', 'Лук рассвета   ·   Сила 0', 40, 0, 76, '#85f7ff', 0],
  ['wall', 'Рубеж', 'Лук рассвета   ·   Сила 70', 40, 70, 76, '#85f7ff', 0],
  ['parry', 'Парирование', 'Глас грома   ·   Успейте поднять щит', 40, 70, 93, '#ffe599', 5],
];

record('defence', 'ЗАЩИТА', scenes, function defence({ scenes, audio, voices }) {
  let b, rank, heard;
  function emit(event, v) {
    Paint.fx(event, v, b, true);
    const before = voices();
    audio.battle(event, v, b);
    const kind = World.defenceKind(event, b);
    if (kind >= 0) {
      if (voices() !== before + 1) throw Error('Missing or doubled voice for ' + event);
      heard.push(kind);
    }
  }
  return async (chapter, t) => {
    const [kind, title, caption, level, strength, length, , weapon] = scenes[chapter];
    const parry = kind === 'parry';
    const wall = parry || kind === 'wall';
    if (!t) {
      const save = { ...World.fresh(), next: level, weapon };
      save.levels[0] = strength;
      save.music = false;
      save.volumes.fx = 100;
      save.volumes.ambient = 0;
      Paint.clear();
      await Paint.prepare(level, save, undefined, true);
      b = new Battle(level, save);
      b.choices = [];
      b.gate = b.schedule = null;
      b.waveTimer = b.hazardTimer = b.allyTimer = b.shot = Infinity;
      b.nextSeed = b.nextPearl = b.nextBeacon = Infinity;
      b.notified = true;
      b.time = 1;
      b.followers = 6;
      b.units.length = 0;
      b.cells = b.plates = b.shield = b.dome = 0;
      if (kind === 'block' || kind === 'dome') b.shield = 3;
      if (kind === 'dome') b.dome = 3;
      if (kind === 'plates') b.plates = 2;
      if (b.weapon !== weapon) throw Error('Wrong weapon');
      b.emit = emit;
      heard = [];
      rank = ['I', 'II', 'III', 'IV'][World.effectTier(level, b.base)];
      audio.update(save, 'army');
    }
    if (wall) {
      if (t === 12) b.chargeWall(3);
      if (parry && t === 22) b.warn(0, 0.18, 1.15, 20, null);
      if (t === (parry ? 48 : 34) && !b.raiseWall()) throw Error('Raising wall failed');
    } else if (t === 14 || (t === 43 && (kind === 'plates' || kind === 'hurt'))) {
      b.hurt(b.maxHP * (t === 14 ? 0.25 : 0.53) / (1 + level * 0.00135));
    }
    b.tick(1 / 60);
    b.tick(1 / 60);
    Paint.paint(b, 1 / 30);
    if (t + 1 === length) {
      const expected = { block: '0', dome: '1', plates: '2,3', hurt: '4,5', wall: '8,7', parry: '8,7,6,0' };
      if (heard.join() !== expected[kind] || b.hp !== b.maxHP && kind !== 'hurt')
        throw Error(title + ' invalid outcome ' + heard);
      if (kind === 'hurt' && Math.round(b.hp / b.maxHP * 100) !== 22) throw Error('Unexpected health');
    }
    const zoom = wall ? 1.16 : 2.45;
    return { zoom, top: (wall ? 0.94 : 1.025) - zoom, rank, hint: caption };
  };
});
