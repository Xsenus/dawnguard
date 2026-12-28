'use strict';
// Run with node scripts/gate-reel.cjs. Staged mobile combat with campaign gates,
// ranged enemies and a regional wave. No campaign music or recorded input.
const record = require('./reel-runtime.cjs');
// Key, title, caption, level, attack upgrade, number of frames and accent.
const scenes = [
  ['add', 'Заряд ворот', 'Три залпа превращают +7 в +8', 1, 0, 84, '#89f5dc'],
  ['mul', 'Тройной набор', 'Утройте число лучников справа', 1, 0, 72, '#9de3ff'],
  ['hundred', 'Золотая корона', 'В сто раз больше лучников', 10, 20, 75, '#ffdc85'],
  ['rain', 'Дождь стрел', 'Залп из ста стрел по врагам', 601, 45, 179, '#91dcff'],
  ['archer', 'Стрела лучника', 'Уйдите вправо от метки', 301, 0, 75, '#ffd191'],
  ['mage', 'Печать шамана', 'Уйдите влево от печати', 501, 20, 75, '#ffb8ff'],
  ['boss', 'Удар Гордана', 'Покиньте круг до удара', 100, 45, 76, '#ffb2a1'],
  ['field', 'Витражи', 'Проскочите между метками', 1501, 70, 81, '#ffbb7a'],
];

record('gates', 'ВОРОТА И ОПАСНОСТИ', scenes, function gates({ scenes, audio, voices }) {
  let b, rank, gate, arrows, chapter;
  const heard = new Set();
  const emit = (event, v) => {
    Paint.fx(event, v, b, true);
    const before = voices();
    audio.battle(event, v, b);
    if (voices() > before) heard.add(event);
    if (event === 'impact' && v.p.origin === 'sky' && v.p.kind === 'bow') arrows++;
    if (event === 'gate' && v !== gate) throw Error('Crossed the wrong gate');
    if (event === 'shot' && b.gate && gate.kind === 'add' && gate.v === 8 && gate.charge === 0) {
      if (voices() - before !== 2) throw Error('Expected both launch and charge completion');
      heard.add('charged');
    }
    if (event === 'land') {
      const source = v.source?.boss
        ? 'boss'
        : v.source?.type === 2
          ? 'archer'
          : v.source
            ? 'mage'
            : 'field';
      if (source !== scenes[chapter][0]) throw Error('Unexpected strike from ' + source);
    }
  };
  return async (index, t) => {
    chapter = index;
    const [kind, title, caption, level, strength, length, tint] = scenes[chapter];
    const crossing = chapter < 4;
    const squadStart = kind === 'field' ? -0.7 : kind === 'mage' ? 0.26 : -0.26;
    if (!t) {
      const save = {
        ...World.fresh(),
        next: level,
        hero: [0, 0, 2, 4, 0, 2, 4, 5][chapter],
        weapon: 1,
      };
      save.levels[0] = strength;
      Paint.clear();
      await Paint.prepare(level, save, undefined, true);
      b = new Battle(level, save);
      rank = ['I', 'II', 'III', 'IV'][World.effectTier(level, b.base)];
      gate = null;
      arrows = 0;
      heard.clear();
      b.gate = b.schedule = null;
      b.waveTimer = b.hazardTimer = b.allyTimer = b.shot = Infinity;
      b.nextSeed = b.nextPearl = b.nextBeacon = Infinity;
      b.notified = true;
      b.shield = 0;
      b.followers = 5;
      b.time = 1;
      // Keep the campaign options and gate speed. Start near the crossing
      // and stage the same five archers and an unbroken line of targets.
      const options = b.choices[kind === 'hundred' ? b.choices.length - 1 : 0].options;
      b.choices = [];
      const first = b.units[0];
      b.units = Array.from({ length: crossing ? 10 : 4 }, (_, j) => ({
        ...first,
        id: j,
        t: 0,
        type: [0, 1, 4, 5, 6][j % 5],
        x: crossing ? ((j % 5) - 2) * 0.36 : (j - 1.5) * 0.49,
        y: crossing ? (kind === 'rain' ? 0.369 : 0.282) + Math.floor(j / 5) * 0.09 : 0.28,
        speed: crossing ? 0.016 : 0.035,
        attack: 8,
        hp: 3000,
        max: 3000,
      }));
      if (crossing) {
        gate = options.find((o) => o.kind === (kind === 'hundred' ? 'mul' : kind));
        const delay = [1.71, 1.39, 1.37, 1.28][chapter];
        b.choices = [{ t: b.time + delay - 0.75 / b.gateSpeed, options }];
        b.shot = chapter < 2 ? 0.45 : Infinity;
      } else {
        b.x = b.target = squadStart;
        if (kind === 'boss') {
          b.startDrill();
          b.boss.y = 0.45;
          b.boss.attack = 0.42;
        } else if (kind === 'field') b.hazardTimer = 0.39;
        else {
          const unit = b.units[kind === 'archer' ? 3 : 0];
          Object.assign(unit, {
            type: kind === 'archer' ? 2 : 3,
            y: 0.4,
            x: -squadStart * 2,
            attack: 0.43,
          });
        }
      }
      b.emit = emit;
    }
    if (crossing) {
      const side = kind === 'add' || kind === 'rain' ? -1 : 1;
      const progress = World.clamp((t - 5) / 17, 0, 1);
      const follow = kind === 'rain' ? World.clamp((t - 44) / 113, 0, 1) : 0;
      b.move(side * 0.21 * (1 - Math.cos(progress * Math.PI)) * Math.cos(follow * Math.PI));
    } else {
      const progress = World.clamp((t - 26) / 23, 0, 1);
      const safe = kind === 'field' ? -0.35 : kind === 'mage' ? -0.47 : 0.47;
      b.move(squadStart + ((safe - squadStart) * (1 - Math.cos(progress * Math.PI))) / 2);
    }
    b.tick(1 / 60);
    b.tick(1 / 60);
    audio.cues(b, true);
    Paint.paint(b, 1 / 30);
    const zoom =
      (crossing ? 1.12 : kind === 'field' || kind === 'boss' ? 1 : 1.23) + (0.04 * t) / length;
    // The squad counter includes its hero. Multipliers affect archers only.
    let hint = caption;
    if (crossing && heard.has('gate')) {
      if (kind === 'rain') hint = 'Попадания    ' + arrows + ' / 100      ·      Отряд    6';
      else hint = Battle.label(gate)[0] + '     ·     Отряд    6   →   ' + (1 + b.followers);
    }
    if (t + 1 === length) {
      const expected = crossing ? ['gate', chapter < 2 ? 'shot' : 'impact'] : ['warn', 'land'];
      if (kind === 'add') expected.push('charged');
      if (expected.some((k) => !heard.has(k))) throw Error(kind + ' missing cues, heard ' + [...heard]);
      if (crossing && b.followers !== [13, 15, 500, 5][chapter])
        throw Error(kind + ' squad ' + b.followers);
      if (kind === 'rain' && arrows !== 100) throw Error('Expected 100 falling arrows, got ' + arrows);
      if (kind === 'hundred' && !arrows) throw Error('Missing arrow shower');
      if (!crossing && (b.threats.length || b.hp !== b.maxHP)) throw Error('Missed dodge in ' + kind);
    }
    return { zoom, rank, hint };
  };
});
