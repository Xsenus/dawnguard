'use strict';
// Local staged close-ups. The roster, armour openings and shot times are fixed.
// The game resolves movement, contacts, health, deaths and the outcome.
const record = require('./reel-runtime.cjs');
// Title, caption, level, attack upgrade, frames, accent and troop types.
const scenes = [
  ['breach', 'На рубеже', 'Орк   ·   Щитоносец   ·   Лучник', 1, 0, 76, '#ffdc85', [0, 1, 2]],
  ['breach', 'Звериная ярость', 'Шаман   ·   Волколак   ·   Крушитель', 301, 20, 76, '#ffc79c', [3, 4, 5]],
  ['breach', 'Тяжёлый удар', 'Берсерк   ·   Подрывник   ·   Тролль', 501, 45, 76, '#ffa18a', [6, 7, 8]],
  ['death', 'Сила оружия · 0', 'Лук рассвета   ·   Обычный удар, огонь и лёд', 401, 0, 78, '#97e0ff', [5, 5, 5]],
  ['death', 'Сила оружия · 70', 'Лук рассвета   ·   Обычный удар, огонь и лёд', 401, 70, 78, '#ffe2a0', [5, 5, 5]],
  ['crown', 'Кровавый клык', 'Один удар   ·   Страж', 1, 0, 66, '#ffd274'],
  ['crown', 'Шаман теней', 'Два удара   ·   Вождь', 10, 20, 66, '#c6a9ff'],
  ['crown', 'Гордан', 'Три удара   ·   Князь орков', 100, 45, 66, '#ffba6b'],
  ['lost', 'Последний рубеж', 'Падение Эйры   ·   Два удара', 701, 70, 64, '#ff9b80', [8]],
];

record('finale', 'НА МОСТУ', scenes, function finale({ scenes, audio, voices }) {
  let b, rank, line, heard;
  function emit(event, unit) {
    Paint.fx(event, unit, b, true);
    const before = voices();
    audio.battle(event, unit, b);
    if (event === 'death' && unit.boss) return;
    if (['breach', 'death', 'fall', 'lost'].includes(event)) {
      if (voices() !== before + 1) throw Error('Missing or doubled voice for ' + event);
      heard.push(event);
    }
  }

  return async (chapter, t) => {
    const [kind, title, caption, level, strength, length, , types] = scenes[chapter];
    const boss = kind === 'crown', loss = kind === 'lost';
    if (!t) {
      const save = { ...World.fresh(), next: level };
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
      b.followers = loss ? 0 : 4;
      b.time = 1;
      heard = [];
      rank = ['I', 'II', 'III', 'IV'][World.effectTier(level, b.base)];
      if (boss) {
        b.startDrill();
        if (!b.level.boss.startsWith(title)) throw Error('Unexpected boss');
        b.time = Math.PI / (0.68 + 0.09 * b.level.tier) - 1.12;
        Object.assign(b.boss, { attack: 6, y: 0.475, hp: 1, open: 1, reserve: 1 });
        line = [b.boss];
      } else {
        const first = b.units[0];
        line = types.map((type, id) => {
          const death = kind === 'death';
          const speed = death ? 0.012 : 0.18;
          const arrival = loss ? 1.23 : 0.65 + id * 0.63;
          const x = loss ? 0 : (id - 1) * (death ? 0.42 : 0.28);
          return {
            ...first, id, type, x, speed,
            y: death ? 0.58 : 0.8 - speed * arrival,
            attack: 8,
            hp: 10,
            max: 10,
            freeze: death && id === 2 ? 3 : 0,
            dot: death && id === 1 ? 0.01 : 0,
            burn: 3,
          };
        });
        b.units = line.slice();
        if (loss) b.hp = 5;
      }
      b.emit = emit;
      audio.update(save, boss ? 'boss' : 'army');
    }

    if (kind === 'death' || boss) {
      const index = boss ? (t === 29 ? 0 : -1) : (t - 14) / 20;
      if (Number.isInteger(index) && line[index]) {
        const w = World.weapons[b.weapon];
        b.fire(line[index], b.power(), w[6], w[5], 'hero');
        emit('shot', w[6]);
      }
    }
    b.tick(1 / 60);
    b.tick(1 / 60);
    Paint.paint(b, 1 / 30);
    if (t + 1 === length) {
      const expected = boss ? 'fall' : loss ? 'breach,lost' : [kind, kind, kind].join(',');
      if (heard.join(',') !== expected) throw Error(title + ' events ' + heard);
      if (b.status !== (boss ? 'won' : loss ? 'lost' : 'battle')) throw Error(title + ' ' + b.status);
      if (b.units.length || (!loss && !b.hp)) throw Error('Invalid outcome in ' + title);
    }
    const zoom = boss
      ? 1 + (3 - b.level.tier) * 0.13
      : (loss ? 2.3 : kind === 'death' ? 1.62 : 2.24) + (0.09 * t) / length;
    const top = kind === 'death' ? 0.39 - 0.58 * zoom : 1 - zoom;
    return { zoom, top, rank, hint: caption };
  };
});
