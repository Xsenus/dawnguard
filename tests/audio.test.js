'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const World = require('../src/world');
const Battle = require('../src/battle');
const soundCode = fs.readFileSync(require.resolve('../src/sound'), 'utf8') + '\nSound;';
const physics = fs.readFileSync(require.resolve('../src/battle'), 'utf8');

// Each test has its own audio clock. No wall time or audio device needed.
async function mixer(initial = 'army', beforeDecode, network = {}) {
  const counts = { gains: 0, panners: 0 };
  const sources = [],
    active = new Set(),
    save = World.fresh();
  save.music = false;
  save.volumes.ambient = 0;
  let clock;
  const param = () => ({
    cancelScheduledValues() {
      this.ramps = 0;
      this.times = [];
      this.value = this.initial = undefined;
    },
    setTargetAtTime(v) {
      this.value = v;
    },
    setValueAtTime(v) {
      this.initial = v;
      this.value = v;
    },
    linearRampToValueAtTime(v, end) {
      this.ramps = (this.ramps || 0) + 1;
      this.times?.push(end);
      this.end = end;
      this.value = v;
    },
  });
  const node = () => ({
    connect(target) {
      this.out = target;
    },
    disconnect() {},
    gain: param(),
    pan: param(),
  });
  class AudioContext {
    constructor() {
      clock = this;
    }
    currentTime = 0;
    state = 'running';
    createGain() {
      counts.gains++;
      return node();
    }
    createMediaElementSource = node;
    createStereoPanner() {
      counts.panners++;
      return node();
    }
    createDynamicsCompressor = () => ({
      ...node(),
      threshold: {},
      knee: {},
      ratio: {},
      attack: {},
      release: {},
    });
    resume = async () => {};
    decodeAudioData = async () => ({ duration: 60.5 });
    createBufferSource() {
      return {
        ...node(),
        playbackRate: {},
        detune: param(),
        start(at, offset, duration) {
          const rate = this.playbackRate.value;
          assert.ok(!this.loop && rate > 0 && Number.isFinite(rate));
          assert.ok(
            Number.isFinite(at) && offset > 0 && duration > 0 && offset + duration < this.buffer.duration,
          );
          this.signature = [offset, rate, duration, this.detune.initial || 0, this.detune.value || 0];
          this.delay = at - clock.currentTime;
          this.pan = this.out.out.pan.value || 0;
          this.startPan = this.out.out.pan.initial ?? this.pan;
          sources.push(this);
          active.add(this);
        },
        stop(at) {
          if (at > clock.currentTime) {
            this.stopAt = at;
            return;
          }
          active.delete(this);
          this.onended?.();
        },
      };
    }
  }
  const document = { hidden: false };
  const sound = vm.runInNewContext(soundCode, {
    World,
    window: { AudioContext },
    document,
    performance: network.performance || performance,
    Paint: { media: (key) => key },
    Audio: class {
      pause() {}
    },
    fetch: network.fetch || (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) })),
    setTimeout: () => 0,
    clearTimeout() {},
  });
  const decoding = sound.init();
  sound.update(save, initial);
  beforeDecode?.(sound, save);
  await decoding;
  const play = (fn, title) => {
    for (const voice of active) voice.stop();
    clock.currentTime += 4;
    fn();
    assert.ok(active.size > 0, 'No cue for ' + title);
    return [...active].map((s) => s.signature);
  };
  return { sound, play, clock, active, save, sources, document, counts };
}
test('all launches, impacts and hero abilities have distinct signatures at each tier, shared with auditions', async () => {
  const { sound, play, save } = await mixer();
  const b = { x: 0, volley: 1, base: 1, hero: 0, level: World.stage(1) };
  const launches = new Set(),
    hits = new Set(),
    skills = new Set();
  for (const [t, n] of [1, 2101, 6301, 10501].entries()) {
    b.level = World.stage(n);
    for (const [i, w] of World.weapons.entries()) {
      const kind = w[6],
        u = { type: 0, x: -0.5, hp: 100 };
      // A passed gate may already have changed the currently equipped weapon.
      b.weapon = (i + 1) % World.weapons.length;
      sound.update(save, 'army');
      const [launch] = play(() => sound.battle('shot', kind, b), kind);
      const [impact] = play(() => sound.battle('impact', { u, p: { kind } }, b), kind);
      launches.add(String(launch));
      hits.add(String(impact));
      sound.update(save, 'menu');
      assert.deepEqual(
        play(() => sound.preview('weapon', i, save, 1, t), kind),
        [launch, impact],
      );
    }
    for (const [i, hero] of World.heroes.entries()) {
      b.hero = i;
      sound.update(save, 'army');
      const cast = play(() => sound.battle('skill', hero, b), hero[0]);
      assert.equal(cast.length, 2, hero[0] + ' ' + i);
      skills.add(String(cast));
      sound.update(save, 'menu');
      assert.deepEqual(
        play(() => sound.preview('hero', i, save, 1, t), hero[0]),
        cast,
      );
    }
  }
  assert.equal(launches.size, 4 * World.weapons.length);
  assert.equal(hits.size, 4 * World.weapons.length);
  assert.equal(skills.size, 4 * World.heroes.length);
  sound.update(save, 'army');
  b.previewTier = 0;
  const launch = () => play(() => sound.battle('shot', 'bow', b), 'bow');
  const first = launch();
  b.base += 0.07;
  assert.notDeepEqual(launch(), first);
  const low = launch();
  delete b.previewTier;
  assert.notDeepEqual(launch(), low);
});
test("all battle event names have cues, including a chain's first jump", async () => {
  const { sound, play } = await mixer();
  const events = new Set(
    [...physics.matchAll(/\.emit\((.*?)(?:,|\))/g)].flatMap(([, names]) =>
      [...names.matchAll(/'(\w+)'/g)].map((m) => m[1]),
    ),
  );
  const u = { type: 0, x: 0.33, hp: 100 };
  const b = { level: World.stage(12600), x: 0.1, base: 1, hero: 0, threats: [{ x: 0, radius: 0.25 }] };
  const values = {
    gate: { kind: 'mul', v: 100 },
    shot: 'chain',
    impact: { u, p: { kind: 'foxfire' } },
    ally: 'echo',
    chain: { kind: 'chain', from: u, to: { x: 0.6 } },
    rune: 5,
    gem: 2,
    paper: 2,
    skyCast: 116,
    paperCast: 112,
    bloomCast: 108,
    plumeCast: 104,
    galeCast: 100,
    prismCast: 96,
    facet: 1,
    toll: 3,
    crystal: 0.4,
    starCatch: 0.3,
    crossbolt: -0.4,
    twin: 0.5,
    sunbeam: 0.1,
    signal: 0.1,
    warn: 0,
  };
  const cue = (k, v) => play(() => sound.battle(k, v, b), k);

  assert.ok(events.size >= 112);
  for (const k of events) cue(k, values[k] ?? u);
  const unique = (k, items) =>
    assert.equal(new Set(items.map((id) => String(cue(k, id)))).size, items.length, k);
  unique(
    'death',
    World.troops.map((_, type) => ({ ...u, type })),
  );
  unique('ally', ['mage', 'dwarf', 'eagle', 'echo', 'turret']);
  unique('gem', World.hearts.map((_, i) => i).slice(1));
  unique('rune', World.runes.map((_, i) => i).slice(1));
  unique(
    'gate',
    [
      'add',
      'mul',
      'drain',
      'power',
      'speed',
      'weapon',
      'rain',
      'ward',
      'heal',
      'mage',
      'eagle',
      'guard',
      'dwarf',
    ].map((kind) => ({ kind, v: 3 })),
  );
  const impacts = new Set();
  for (let n = 1; n <= World.limit; n += 100) {
    b.level = World.stage(n);
    if (b.level.hazard) cue('hazard', b.level.hazard);
    impacts.add(String(cue('land', { x: 0, radius: 0.2, source: null })));
  }
  assert.equal(impacts.size, World.regions.length);
});
test('warning follows the clamped attack lane, range and attacker in a live Combat', async () => {
  const { sound, play, active } = await mixer();
  const b = new Battle(1, World.fresh(), (k, v) => sound.battle(k, v, b));
  b.warn(0.9, 0.2, 1, 7, null);
  assert.equal(active.size, 0);
  const danger = (source) => String(play(() => b.warn(-0.9, 0.71, 1, 7, source), 'wide threat'));
  assert.equal(new Set([null, { type: 2 }, { type: 3 }, { boss: true }].map(danger)).size, 4);
  assert.equal([...active][0].pan, -0.86 * 0.62);
});
test('crowds share cooldowns, while warnings and result get reserved voices', async () => {
  const { sound, active, sources } = await mixer();
  const u = { type: 1, x: -0.42, hp: 1 },
    p = { kind: 'bow' };
  const b = { x: 0, base: 1, level: World.stage(12600), threats: [{ x: 0.2, radius: 0.3 }] };
  for (let i = 0; i < 10000; i++) {
    sound.battle('impact', { u, p }, b);
    sound.battle('death', u, b);
    sound.battle('shot', 'bow', b);
  }
  assert.equal(sources.length, 3);
  for (let i = 0; i < 100; i++) sound.play('bow');
  assert.equal(active.size, 16);
  for (let i = 0; i < 6; i++) sound.play('ice', 0.2, 0, 0, 'priority', 1, 'fx', true);
  assert.equal(active.size, 22);
  sound.battle('warn', 0.2, b);
  assert.equal(sources.length, 23);
  assert.equal(active.size, 22);
  assert.ok(sources.at(-1).pan > 0);
});
test('last audition wins during decode, delayed tails cancel on navigation, hidden tab or muted FX', async () => {
  const { sound, sources, active, save, clock, document } = await mixer('menu', (sound, save) => {
    sound.preview('hero', 0, save);
    sound.preview('weapon', 1, save);
  });
  assert.equal(active.size, 2);
  assert.equal(sources.at(-1).delay, 0.235);
  clock.currentTime++;
  sound.preview('hero', 2, save);
  assert.equal(active.size, 2);
  assert.ok(!active.has(sources[0]) && !active.has(sources[1]));
  sound.ui('close');
  assert.equal(active.size, 1);
  document.hidden = true;
  sound.update(save, 'menu');
  assert.equal(active.size, 0);
  document.hidden = false;
  for (const mode of [{ muted: true }, { fx: false }, { volumes: { ...save.volumes, fx: 0 } }]) {
    sound.update({ ...save, ...mode }, 'menu');
    sound.preview('weapon', 0, save);
    assert.equal(active.size, 0);
  }
  sound.update(save, 'army');
  sound.play('ice');
  sound.update(save, 'pause');
  sound.play('bow');
  assert.equal(active.size, 0);
  sound.ui('resume');
  assert.equal(active.size, 1);
});

test('interrupted bank retries on reconnect or next gesture, with no request storm or stale cues', async () => {
  for (const online of [true, false]) {
    let count = 0,
      time = 0;
    const { sound, active, save } = await mixer('menu', (s, data) => s.preview('weapon', 1, data), {
      performance: { now: () => time },
      fetch: async () => {
        if (++count === 1) throw Error('interrupted');
        return { ok: true, arrayBuffer: async () => new ArrayBuffer(16) };
      },
    });
    for (let i = 0; i < 10; i++) await sound.init();
    assert.equal(count, 1);
    if (!online) time = 2000;
    await Promise.all([sound.init(online), sound.init(online)]);
    assert.equal(count, 2);
    assert.equal(active.size, 0);
    sound.preview('hero', 2, save);
    assert.equal(active.size, 2);
  }
});
test('readiness and immediate taps have independent cues, airship follows its lane', async () => {
  const { sound, sources } = await mixer();
  const b = { x: 0.75, airX: -0.75 };
  for (const event of ['arrival', 'airStrike', 'cargo']) sound.battle(event, 0, b);
  assert.equal(sources.length, 4);
  assert.ok(sources.every((node) => node.pan === b.airX * 0.62));
  for (const event of ['drumReady', 'drum', 'dawnReady', 'ready']) sound.battle(event, 0, b);
  assert.equal(sources.length, 8);
});
test('hit material is available to graphics without playing the weapon', async () => {
  const { sources } = await mixer();
  const materials = new Set(World.weapons.map((w) => World.material(w[6])));
  assert.equal(materials.size, 14);
  assert.equal(World.material('foxfire'), 'flame');
  assert.equal(World.material('unknown'), 'impact');
  assert.equal(World.material('coin'), 'impact');
  assert.equal(sources.length, 0);
});
test('rapid shots, contacts and crowd deaths cycle through audible voices only, then rest', async () => {
  const { sound, clock, sources, active } = await mixer();
  const b = { x: 0.1, volley: 1, base: 1, level: World.stage(1) };
  const u = { type: 0, hp: 100, x: -0.5 },
    p = { kind: 'bow' };
  const burst = () => {
    sound.battle('shot', p.kind, b);
    sound.battle('impact', { u, p }, b);
    sound.battle('death', u, b);
  };
  for (let i = 0; i < 6; i++) {
    for (let n = 0; n < 128; n++) burst();
    assert.equal(active.size, 3);
    for (const voice of active) {
      assert.ok(voice.stopAt > clock.currentTime && voice.stopAt < clock.currentTime + 1);
      voice.stop();
    }
    clock.currentTime += i === 4 ? 1.2 : 0.35;
  }
  assert.equal(sources.length, 18);
  for (let i = 0; i < 3; i++) {
    const values = sources.filter((_, n) => n % 3 === i).map((s) => s.signature[1]);
    assert.equal(new Set(values).size, 5);
    assert.equal(values[0], values[5]);
  }
});
test('weapon effects, vulnerable targets and armour change one contact in place', async () => {
  const { sound, play, active } = await mixer();
  const b = { x: 0, volley: 1, base: 1, level: World.stage(1) };
  const cue = (k, v) => {
    const signature = play(() => sound.battle(k, v, b), k);
    assert.equal(active.size, 1);
    return String(signature[0]);
  };
  const hit = (type, props, hp = 100) =>
    cue('impact', { u: { type, hp, x: 0 }, p: { kind: 'bow', ...props } });
  assert.equal(new Set(World.troops.map((_, type) => hit(type))).size, 9);
  assert.notEqual(hit(0), hit(0, null, 0));
  assert.notEqual(hit(0, { kind: 'blast' }), hit(0, { kind: 'blast', origin: 'turret' }));
  const surfaces = [
    {},
    { scorch: true },
    { crush: true },
    { hook: true },
    { whirl: true },
    { aurora: 1 },
    { aurora: 2 },
    { aurora: 3 },
    { arc: true },
    { lunar: true },
    { toll: true },
  ];
  assert.equal(new Set(surfaces.map((v) => hit(0, v))).size, surfaces.length);
  const normal = cue('shot', 'bow');
  b.shotBoost = 2;
  assert.notEqual(cue('shot', 'bow'), normal);
});
test('paired gates, drops, weapon gates and the hundredfold multiplier have separate feedback', async () => {
  const { sound, sources, active, play } = await mixer();
  const b = new Battle(100, World.fresh(), (k, v) => sound.battle(k, v, b));
  b.x = 0;
  b.gate = {
    paired: true,
    options: [
      { kind: 'mage', v: 2 },
      { kind: 'ward', v: 5 },
    ],
  };
  b.collect({ kind: 'heal', x: -0.1, v: 3 });
  b.takePair(b.gate);
  assert.equal(active.size, 4);
  assert.ok(sources[1].pan < 0 && sources[2].pan > 0);
  assert.ok(sources[1].delay < sources[2].delay && sources[2].delay < sources[3].delay);
  b.gate = null;
  const gate = (kind, v) => String(play(() => b.collect({ kind, v }), kind));
  assert.equal(new Set(World.weapons.map((_, i) => gate('weapon', i))).size, World.weapons.length);
  assert.equal(new Set([2, 3, 5, 100].map((n) => gate('mul', n))).size, 4);
  assert.notEqual(gate('mul', 100), gate('rain', 100));
});
test('single gate cues travel from the chosen door and mark the reward and battle rank', async () => {
  const { sound, play, sources, active, save } = await mixer();
  const b = new Battle(1, save, (k, v) => sound.battle(k, v, b));
  b.time = 5;
  const rewards = new Set();
  for (const n of [1, 2101, 6301, 10501]) {
    b.level = World.stage(n);
    for (const [kind, v, beats] of [
      ['add', 7, 1],
      ['mul', 3, 2],
      ['mul', 100, 3],
      ['rain', 100],
      ['drain', 6],
      ['ward', 7],
      ['heal', 40],
      ['power', 35],
      ['speed', 30],
      ['weapon', 0],
      ['mage', 2],
      ['eagle', 2],
      ['guard', 2],
      ['dwarf', 2],
    ]) {
      const side = kind === 'drain' ? 1 : -1;
      b.x = side > 0 ? 0 : -0.04;
      const options = [{ kind, v }, { kind: 'add', v: 5 }];
      if (side > 0) options.reverse();
      b.choices = [{ t: 0, options }];
      b.gateIndex = 0;
      const cue = play(() => b.activateGate(), kind);
      assert.equal(active.size, 1);
      const source = sources.at(-1);
      assert.equal(source.startPan, 0.49 * side * 0.62);
      assert.equal(source.pan, b.x * 0.62);
      if (beats) assert.equal(source.out.gain.ramps, beats * 2);
      rewards.add(String(cue));
    }
  }
  assert.equal(rewards.size, 56);
});
test('six loot sounds follow the sand sweep to the squad at four ranks', async () => {
  const { sound, play, sources, active } = await mixer();
  const b = new Battle(1, World.fresh(), (k, v) => sound.battle(k, v, b));
  b.x = 0.83;
  b.sand = 1;
  const collected = new Set();
  for (const kind of ['coin', 'heal', 'mage', 'eagle', 'guard', 'dwarf']) {
    for (const n of [1, 2101, 6301, 10501]) {
      b.level = World.stage(n);
      const signature = play(() => {
        b.drops.push({ x: -0.82, y: 0.76, kind, v: 1 });
        b.advanceDrops(0);
      }, kind);
      assert.equal(active.size, 1);
      const source = sources.at(-1);
      assert.equal(source.startPan, -0.82 * 0.62);
      assert.equal(source.pan, b.x * 0.62);
      collected.add(String(signature));
    }
  }
  assert.equal(collected.size, 24);
});

test('one potion stays audible beside loot, gates and repeated recruits without queuing a muted catch', async () => {
  const { sound, clock, active, save, sources } = await mixer();
  const b = new Battle(1, World.fresh(), (k, v) => sound.battle(k, v, b));
  function catchAll() {
    for (const kind of ['mage', 'heal', 'guard', 'coin', 'dwarf', 'heal', 'coin', 'eagle'])
      b.drops.push({ kind, x: 0, y: 0.77, v: 1 });
    b.advanceDrops(0);
  }
  catchAll();
  assert.equal(active.size, 3);
  b.collect({ kind: 'heal', v: 30 });
  assert.equal(active.size, 4);
  clock.currentTime += 0.29;
  catchAll();
  assert.equal(active.size, 5, 'Only the coin lane should have recovered');
  clock.currentTime += 0.08;
  catchAll();
  assert.equal(active.size, 7);
  sound.update(save, 'pause');
  catchAll();
  assert.equal(active.size, 0);
  save.muted = true;
  sound.update(save, 'army');
  catchAll();
  assert.equal(sources.length, 7);
  save.muted = false;
  sound.update(save, 'army');
  assert.equal(active.size, 0);
  catchAll();
  assert.equal(active.size, 3);
});

test('masks and shadows have distinct entrances and a working impact cue', async () => {
  const { sound, play } = await mixer();
  const notes = new Set();
  for (const foe of World.bestiary.filter(f => f.mask >= 0 || f.echo >= 0)) {
    const b = { x: 0, level: World.stage(foe.first) };
    const arrival = play(() => sound.battle('boss', foe.name, b), foe.name);
    assert.equal(arrival.length, 2);
    notes.add(String(arrival));
    const attack = { x: 0, radius: 0.35, source: { boss: true, x: 0, hp: 100, max: 100 } };
    assert.equal(play(() => sound.battle('land', attack, b), 'land').length, 1);
  }
  assert.equal(notes.size, 133);
});

test('each regional boss has a distinct entrance, attack and an enrage warning', async () => {
  const { sound, play, active } = await mixer();
  const b = { x: 0, level: World.stage(1), threats: [] };
  const source = { x: 0, boss: true, hp: 100, max: 100 };
  const threat = { x: 0, radius: 0.35, source };
  b.threats.push(threat);
  const entrances = new Set(),
    strikes = new Set();
  for (let n = 100; n <= World.limit; n += 100) {
    b.level = World.stage(n);
    entrances.add(String(play(() => sound.battle('boss', b.level.boss, b), b.level.boss)));
    assert.equal(active.size, 2);
    strikes.add(String(play(() => sound.battle('land', threat, b), 'land')));
    assert.equal(active.size, 1);
  }
  assert.equal(entrances.size, World.regions.length);
  assert.equal(strikes.size, World.regions.length);
  const warning = () => play(() => sound.battle('warn', 0, b), 'warn');
  const normal = warning();
  source.hp = 47;
  assert.notDeepEqual(warning(), normal);
  assert.equal(active.size, 1);
});
test('menu controls pan to the selected hand, reflect rank and distinguish map targets', async () => {
  const { sound, play, active, save, sources } = await mixer('menu');
  for (const action of ['cast', 'wall', 'dawn', 'air', 'tide', 'audition']) sound.ui(action);
  assert.equal(sources.length, 0);
  const cue = (action, i) => String(play(() => sound.ui(action, i), action));
  cue('hand', 0);
  assert.ok(sources.at(-1).pan > 0);
  cue('hand', 1);
  assert.ok(sources.at(-1).pan < 0);
  const distinct = (action, ids) => assert.equal(new Set(ids.map((id) => cue(action, id))).size, ids.length);
  distinct('tier', [0, 1, 2, 3, 4]);
  distinct('pickLevel', [1, 10, 100]);
  distinct('buy', [0, 1, 2, 3, 4]);
  distinct('inspectRune', [0, 1, 2, 3, 4, 5, 6]);
  distinct('inspectHeart', [0, 1, 2, 3, 4]);
  const first = cue('buy', 0);
  save.levels[0] = 77;
  assert.notEqual(cue('buy', 0), first);
  sound.update({ ...save, volumes: { ...save.volumes, menu: 0 } }, 'menu');
  sound.ui('tier', 4);
  assert.equal(active.size, 0);
});
test('a bounded voice pool reuses gain and pan nodes after pause, including a cancelled preview tail', async () => {
  const { sound, save, clock, active, counts, sources } = await mixer('menu');
  const before = counts.gains;
  sound.preview('weapon', 0, save);
  assert.equal(active.size, 2);
  assert.ok(sources[1].delay > 0);
  sound.update(save, 'army');
  assert.equal(active.size, 0);
  for (let i = 0; i < 50; i++) {
    clock.currentTime += 1;
    for (let j = 0; j < 16; j++) sound.play('chain', 0.1, j % 2 ? 0.5 : -0.5);
    assert.equal(active.size, 16);
    for (let j = 0; j < 16; j++) assert.equal(sources.at(j - 16).pan, j % 2 ? 0.31 : -0.31);
    sound.update(save, 'pause');
    assert.equal(active.size, 0);
    sound.update(save, 'army');
  }
  assert.equal(counts.gains - before, 16);
  assert.equal(counts.panners, 16);
});
test('ally shots and ranged warnings travel from their actual origin to the threatened lane', async () => {
  const { sound, play, sources, active } = await mixer();
  const b = new Battle(1, World.fresh(), (k, v) => sound.battle(k, v, b));
  b.x = -0.5;
  const u = { x: 0.8, y: 0.2, hp: 100 };
  for (const [origin, kind] of Object.entries({
    mage: 'chain',
    eagle: 'bounce',
    echo: 'prism',
    dwarf: 'blast',
    turret: 'blast',
  })) {
    const launch = () => b.fire(u, 10, kind, '#abc', origin, -0.32);
    play(launch, origin);
    const shot = sources.at(-1);
    assert.ok(shot.startPan < 0 && shot.pan > 0, origin);
    launch();
    assert.equal(active.size, 1);
    b.level = World.stage(World.limit);
    play(launch, origin);
    assert.notDeepEqual(shot.signature, sources.at(-1).signature);
    b.level = World.stage(1);
  }
  const attacks = new Set();
  for (const source of [{ type: 2, x: 0.72 }, { type: 3, x: 0.72 }, { boss: true, x: 0.72 }, null]) {
    const warnings = new Set();
    for (let rank = 0; rank < 4; rank++) {
      b.x = -0.5;
      b.previewTier = rank;
      warnings.add(String(play(() => b.warn(-0.45, 0.2, 1, 7, source), 'windup')));
      const warning = sources.at(-1);
      assert.equal(warning.startPan > 0, !!source && !source.boss);
      assert.ok(warning.pan < 0);
      b.x = 0.68;
      attacks.add(String(play(() => b.resolveThreats(1), 'landing')));
      assert.equal(active.size, 1);
      const impact = sources.at(-1);
      assert.equal(impact.startPan, warning.pan);
      assert.equal(impact.pan, warning.pan);
      assert.equal(impact.out.gain.ramps, !source ? 6 : source.type === 2 ? 2 : 4);
    }
    assert.equal(warnings.size, 1, 'the same attack always gives the same early warning');
  }
  assert.equal(attacks.size, 16);
});
test('positional objectives sound at the object even if the hero has moved', async () => {
  const { sound, play, active } = await mixer();
  const b = { x: 0.86, thread: { x: -0.8 }, loopX: -0.7 };
  for (const name of [
    'thread',
    'loop',
    'sunFocus',
    'sunFrost',
    'dawn',
    'petalArc',
    'clockFire',
    'sporeNet',
    'crownRay',
    'chime',
    'peal',
    'hivePulse',
    'fracture',
    'broadside',
    'trace',
    'reclaim',
    'forged',
    'galeReady',
    'icePull',
  ]) {
    const lane = name === 'galeReady' ? 1 : name === 'icePull' ? 0 : -0.6;
    play(() => sound.battle(name, lane, b), name);
    for (const s of active) assert.ok(lane ? s.pan < 0 : s.pan === 0, name);
  }
});
test('confirmed gear uses its own single attack and sensitivity has three speeds', async () => {
  const { sound, save, play, active } = await mixer('menu');
  sound.preview('weapon', 1, save);
  assert.equal(active.size, 2);
  sound.ui('equip');
  assert.equal(active.size, 0);
  for (const [act, items] of [
    ['equipWeapon', World.weapons],
    ['equipHero', World.heroes],
    ['movement', [0, 1, 2]],
    ['soundHints', [0, 1]],
  ]) {
    const sounds = new Set();
    for (const i of items.keys()) {
      const signature = play(() => sound.ui(act, i), act);
      assert.equal(signature.length, 1);
      sounds.add(String(signature));
    }
    assert.equal(sounds.size, items.length, act);
  }
});
test('shields, remaining plates, final shatter, guards and critical health follow actual damage', async () => {
  const { sound, play, active, sources } = await mixer();
  const b = new Battle(1, World.fresh(), (k, v) => sound.battle(k, v, b));
  const cues = new Set();
  const hurt = () => cues.add(String(play(() => b.hurt(1, true), 'hurt')));
  b.shield = 1;
  hurt();
  b.dome = 1;
  hurt();
  b.shield = 0;
  b.plates = 2;
  hurt();
  b.hurt(1, true);
  assert.equal(active.size, 2);
  cues.add(String(sources.at(-1).signature));
  b.guard = 0;
  hurt();
  b.guard = 2;
  hurt();
  b.hp = b.maxHP * 0.25;
  hurt();
  assert.equal(cues.size, 7);
  for (const kind of ['pierce', 'stun', 'lance', 'khopesh', 'trident', 'bow']) {
    const hit = (type) =>
      play(() => sound.battle('impact', { u: { type, hp: 100, x: 0 }, p: { kind } }, b), kind)[0][0];
    assert.equal(hit(0) === hit(1), kind !== 'bow', kind);
  }
});
test('defensive contacts follow the held weapon, rank and animation clock on both flanks', async () => {
  const { sound, play, active, save, clock, sources } = await mixer();
  const b = new Battle(1, save);
  const variants = [
    ['block', { dome: 0 }],
    ['block', { dome: 1 }],
    ['plate', { plates: 1 }],
    ['plate', { plates: 0 }],
    ['hurt', { hp: 31, maxHP: 100 }],
    ['hurt', { hp: 30, maxHP: 100 }],
    ['parry', {}],
    ['wall', {}],
    ['wallReady', {}],
  ];
  const signatures = new Set(), timbres = new Set();
  for (const [kind, [event, state]] of variants.entries()) {
    Object.assign(b, state);
    assert.equal(World.defenceKind(event, b), kind);
    const beats = World.defenceBeats[kind];
    const duration = World.defenceDurations[kind];
    for (const n of [1, 2101, 6301, 10501]) {
      b.level = World.stage(n);
      for (const id of World.weapons.keys()) {
        b.weapon = id;
        b.x = id % 2 ? -0.75 : 0.75;
        const cue = play(() => sound.battle(event, 1, b), event);
        signatures.add(String(cue));
        assert.equal(active.size, 1);
        const source = sources.at(-1);
        timbres.add(source.signature[0]);
        assert.equal(source.startPan, 0.62 * b.x);
        assert.equal(source.pan, source.startPan);
        assert.equal(source.stopAt, clock.currentTime + duration);
        const envelope = source.out.gain;
        assert.equal(envelope.ramps, 2 * beats);
        for (let i = 1; i < beats; i++) {
          const accent = clock.currentTime + (duration * 0.77 * i) / beats;
          assert.equal(envelope.times[2 * i - 1], accent);
          assert.equal(envelope.times[2 * i], accent + 0.005);
        }
      }
    }
  }
  assert.equal(timbres.size, variants.length);
  assert.equal(signatures.size, variants.length * 4 * World.weapons.length);
});
test('defence reserves the critical hit and the last plate, then leaves a lethal hit to the fall', async () => {
  const { sound, save, active, sources } = await mixer();
  const b = new Battle(1, save, (k, v) => sound.battle(k, v, b));
  b.plates = 4;
  for (let i = 0; i < 4; i++) b.hurt(1, true);
  assert.equal(active.size, 2);
  b.hurt(b.maxHP * 0.15, true);
  b.hurt(b.maxHP * 0.65, true);
  assert.ok(b.hp > 0 && b.hp < b.maxHP * 0.3);
  assert.equal(active.size, 4);
  b.hurt(b.maxHP, true);
  assert.equal(b.hp, 0);
  assert.equal(active.size, 4);
  sound.update(save, 'pause');
  sound.update(save, 'army');
  sound.battle('hurt', 1, b);
  assert.equal(active.size, 0);
  sound.battle('lost', 0, b);
  assert.equal(active.size, 1);
  assert.equal(sources.at(-1).stopAt, 0.6);
});
test('a live wall rings once for readiness and adds one counterstroke only inside the parry window', async () => {
  const { sound, play, save, active, sources, clock } = await mixer();
  const b = new Battle(18, { ...save, next: 18 }, (k, v) => sound.battle(k, v, b));
  b.x = -0.5;
  const charge = () => {
    b.chargeWall(2);
    assert.equal(active.size, 0);
    b.chargeWall(1);
    b.chargeWall(1);
    assert.equal(active.size, 1);
    assert.equal(sources.at(-1).stopAt, clock.currentTime + 0.32);
  };
  play(charge, 'wallReady');
  const [ordinary] = play(() => assert.ok(b.raiseWall()), 'wall');
  assert.equal(active.size, 1);
  assert.equal(sources.at(-1).stopAt, clock.currentTime + b.wallTime);
  b.collect({ kind: 'weapon', v: 3 });
  b.x = 0.75;
  play(charge, 'changed weapon');
  b.warn(b.x, 0.3, 0.38, 10, null);
  const [wall, parry] = play(() => assert.ok(b.raiseWall()), 'timed wall');
  assert.equal(active.size, 2);
  assert.notDeepEqual(ordinary, wall);
  assert.notEqual(wall[0], parry[0]);
  assert.equal(sources.at(-2).stopAt, clock.currentTime + b.wallTime);
  assert.equal(sources.at(-1).stopAt, clock.currentTime + b.parryTime);
  assert.equal(sources.at(-1).pan, b.x * 0.62);
  assert.equal(b.raiseWall(), false);
  assert.equal(active.size, 2);
  sound.update(save, 'pause');
  assert.equal(active.size, 0);
});
test('each relic recalls its regional lord and each seal and banner has an inspect and apply cue', async () => {
  const { sound, play, save, active } = await mixer('menu');
  const cue = (act, id) => {
    const a = play(() => sound.ui(act, id), act + ' ' + id);
    assert.equal(a.length, 1);
    return a[0];
  };
  const relics = new Set();
  for (const id of World.relics.keys()) {
    const equip = cue('relic', id);
    const level = World.stage(100 * (id + 1));
    const boss = play(() => sound.battle('boss', level.boss, { x: 0, level }), level.boss);
    assert.equal(equip[0], boss[1][0]);
    relics.add(String(equip));
  }
  relics.add(String(cue('relic', -1)));
  assert.equal(relics.size, World.relics.length + 1);
  for (const [inspect, apply, items] of [
    ['inspectSeal', 'engraving', World.engravings],
    ['inspectBanner', 'setBanner', World.bannerGoals],
  ]) {
    const voices = new Set();
    for (const i of items.keys()) {
      const look = cue(inspect, i);
      sound.ui(apply, i);
      assert.equal(active.size, 2);
      const wear = cue(apply, i);
      assert.equal(look[0], wear[0]);
      voices.add(String(look));
      voices.add(String(wear));
    }
    assert.equal(voices.size, 2 * items.length);
  }
  for (const [i, row] of World.upgrades.entries()) {
    const ranks = new Set();
    for (let n = 1; n <= row[3]; n++) {
      save.levels[i] = n;
      const hit = cue('buy', i);
      assert.equal(hit[3], n === row[3] ? -390 : -95);
      ranks.add(String(hit));
    }
    assert.equal(ranks.size, row[3]);
  }
});
test('boss armour, rage, interruption and dodging track the observed combat state', async () => {
  const { sound, play, active, sources } = await mixer();
  const b = new Battle(100, World.fresh(), (k, v) => sound.battle(k, v, b));
  b.spawnBoss();
  const u = b.boss;
  b.x = 0.56;
  u.x = -0.69;
  const fire = () => {
    const [voice] = play(() => {
      b.strike({ u, kind: 'bow', origin: 'hero', d: 1 });
      sound.cues(b);
    }, 'strike');
    assert.equal(active.size, 1);
    return String(voice);
  };
  const phases = new Set([fire()]);
  u.open = 0;
  phases.add(fire());
  u.reserve = 0;
  phases.add(fire());
  u.hp = 0.47 * u.max;
  phases.add(fire());
  assert.equal(phases.size, 4);
  b.dawnX = u.x;
  b.warn(0.6, 0.2, 0.9, 10, u);
  play(() => b.interruptBoss(), 'interrupt');
  assert.equal(active.size, 2);
  assert.ok(sources.at(-2).pan < 0);
  assert.ok(sources.at(-1).startPan < 0 && sources.at(-1).pan > 0);
  b.moving = 1;
  b.warn(0.31, 0.2, 1, 7, null);
  play(() => b.resolveThreats(1), 'near miss');
  assert.equal(b.dodges, 1);
  assert.ok(sources.at(-2).startPan < sources.at(-2).pan);
});
test('field cues guide crane, pearl, plume and seed movement and identify bonus rewards', async () => {
  const { sound, play, active, sources } = await mixer();
  const b = new Battle(1, World.fresh(), (k, v) => sound.battle(k, v, b));
  b.x = 0.6;
  play(() => b.guideCrane(0.01), 'crane');
  assert.ok(sources.at(-1).startPan > 0 && sources.at(-1).pan === 0);
  b.x = 0;
  play(() => b.guideCrane(0.01), 'crane');
  assert.ok(sources.at(-1).startPan === 0 && sources.at(-1).pan < 0);
  b.x = -0.62;
  play(() => b.followPearl(0.01), 'first pearl');
  assert.ok(sources.at(-1).startPan < 0 && sources.at(-1).pan > 0);
  b.x = 0.62;
  play(() => b.followPearl(0.01), 'second pearl');
  assert.equal(sources.at(-1).startPan, sources.at(-1).pan);
  b.plumeLife = 1;
  b.plumeX = b.x;
  play(() => b.flyPlume(0.01), 'plume');
  assert.ok(sources.at(-1).startPan > 0 && sources.at(-1).pan === 0);
  b.units.length = 0; // Isolate root detonation from enemy deaths.
  play(() => b.growSeed(b.seedHold), 'seed');
  b.x = -0.5;
  play(() => b.growSeed(0.01), 'roots');
  assert.equal(active.size, 2);
  assert.ok(sources.at(-2).pan > 0);
  assert.ok(sources.at(-1).startPan > 0 && sources.at(-1).pan < 0);
  for (const [k, states] of [
    ['lantern', [-1, 0, 1]],
    ['facet', [-1, 0, 1]],
    ['beacon', [1, 2]],
    ['cargo', [3, 6, 9]],
    ['airStrike', [0, 1, 10]],
  ]) {
    const cues = new Set();
    for (const v of states) {
      b.airHits = v;
      cues.add(String(play(() => sound.battle(k, v, b), k)));
      assert.equal(active.size, k === 'airStrike' ? 2 : 1);
    }
    assert.equal(cues.size, states.length, k);
  }
});
test('combat volley strength drives every launcher, from counters to the fivefold orbit burst', async () => {
  const { sound, play, active } = await mixer();
  const b = new Battle(1, World.fresh(), (k, v) => {
    if (k === 'shot') sound.battle(k, v, b);
  });
  b.spawnBoss();
  function fire(volley = 0, counter = 0) {
    b.volley = volley;
    b.counter = counter;
    const [voice] = play(() => b.shoot(), 'weapon ' + b.weapon);
    assert.equal(active.size, 1);
    return voice;
  }
  for (const id of World.weapons.keys()) {
    b.weapon = id;
    const plain = fire();
    const boost = b.shotBoost;
    const counter = fire(0, 1);
    assert.ok(b.shotBoost > boost);
    assert.equal(plain[0], counter[0]);
    assert.ok(plain[1] > counter[1]);
  }
  b.weapon = World.weapons.findIndex((w) => w[6] === 'starwheel');
  const basic = fire();
  const third = fire(2);
  b.orbitShots = 1;
  const max = fire();
  assert.ok(basic[1] > third[1] && third[1] > max[1]);
  assert.ok(Math.abs(b.shotBoost - 5) < 1e-8);
});
test('command windows follow game time, suppress repeats after pause, and reset per practice run', async () => {
  const { sound, save, sources, clock, active } = await mixer();
  const cues = (b) => {
    for (let i = 0; i < 100; i++) sound.cues(b);
  };
  const b = new Battle(100, save);
  b.drumLife = 1.21;
  cues(b);
  assert.equal(sources.length, 0);
  b.drumLife = 1.2;
  cues(b);
  assert.equal(sources.length, 1);
  sound.update(save, 'pause');
  clock.currentTime += 30;
  sound.update(save, 'army');
  cues(b);
  assert.equal(active.size, 0);
  b.drumLife = 0;
  b.tideLife = 1.01;
  cues(b);
  assert.equal(sources.length, 1);
  b.tideLife = 1;
  cues(b);
  assert.equal(sources.length, 2);
  assert.notDeepEqual(sources[0].signature, sources[1].signature);
  const c = new Battle(100, save);
  c.tideLife = 1;
  save.tips = false;
  cues(c);
  assert.equal(sources.length, 2);
  save.tips = true;
  cues(c);
  assert.equal(sources.length, 3);
  c.cells = 3;
  c.warn(0, 0.2, 0.41, 7, null);
  cues(c);
  assert.equal(sources.length, 3);
  c.resolveThreats(0.02);
  cues(c);
  assert.equal(sources.length, 4);
  assert.ok(c.raiseWall());
  assert.equal(c.parries, 1);
  c.time = 1;
  c.threats.length = 0;
  c.startDrill();
  c.light = 100;
  c.boss.x = 0.56;
  c.warn(0.6, 0.3, 1, 7, c.boss);
  c.x = 0;
  cues(c);
  assert.equal(sources.length, 4);
  c.x = 0.42;
  cues(c);
  assert.equal(sources.length, 5);
  assert.ok(sources.at(-1).pan > 0);
  assert.ok(c.dawnShot());
  assert.equal(c.interrupts, 1);
});
test('late entry into a danger lane warns once and never repeats an audible wind-up', async () => {
  const { sound, save, sources, clock } = await mixer();
  const b = new Battle(1, save, (k, v) => sound.battle(k, v, b));
  b.x = -0.65;
  b.warn(0.6, 0.28, 1, 8, null);
  assert.equal(sources.length, 0);
  b.resolveThreats(0.42);
  sound.cues(b);
  assert.equal(sources.length, 0);
  b.x = 0.55;
  sound.cues(b);
  assert.equal(sources.length, 1);
  b.time = 1;
  clock.currentTime = 1;
  sound.cues(b);
  assert.equal(sources.length, 1);
  b.threats.length = 0;
  b.warn(0.6, 0.28, 1, 7, null);
  clock.currentTime = 2;
  b.resolveThreats(0.45);
  sound.cues(b);
  assert.equal(sources.length, 2);
});
test('one boss contact keeps final defence, ignores pooled projectile reuse, never leaks into another match or over a fall', async () => {
  const { sound, save, play, sources, active } = await mixer('boss');
  save.tips = false;
  const b = new Battle(100, save);
  b.spawnBoss();
  const u = b.boss,
    p = { kind: 'bow' };
  const hit = () => sound.battle('impact', { u, p }, b);
  const cue = (fn) =>
    play(() => {
      fn();
      sound.cues(b);
    }, 'boss')[0];
  u.open = u.reserve = 0;
  const blocked = cue(hit);
  assert.deepEqual(
    cue(() => {
      u.open = 1;
      hit();
      u.open = 0;
      u.reserve = 1;
      hit();
      u.reserve = 0;
      hit();
      p.kind = 'cannon';
      u.open = 10;
    }),
    blocked,
  );
  const n = sources.length;
  hit();
  sound.cues(new Battle(100, save));
  sound.cues(b);
  sound.update(save, 'pause');
  sound.update(save, 'boss');
  sound.cues(b);
  assert.equal(sources.length, n);
  assert.equal(active.size, 0);
  play(() => {
    hit();
    u.hp = 0;
    sound.battle('fall', u, b);
    hit();
    sound.cues(b);
  }, 'fall');
  assert.equal(active.size, 1);
});
test('gate charge, conversion and recruitment follow actual volleys on the selected side', async () => {
  const { sound, save, play, sources, active, clock } = await mixer();
  const b = new Battle(1, save, (k, v) => sound.battle(k, v, b));
  const left = { kind: 'drain', v: 2, charge: 0 },
    right = { kind: 'add', v: 5, charge: 0 };
  b.gate = { options: [left, right] };
  b.x = 0;
  play(() => b.shoot(), 'middle');
  assert.equal(active.size, 1);
  b.x = -0.11;
  const pulses = [];
  for (let i = 0; i < 9; i++) {
    const voices = play(() => b.shoot(), 'charge');
    assert.equal(voices.length, 2);
    assert.ok(sources.at(-1).pan < -0.35);
    pulses.push(voices[1]);
  }
  assert.equal(pulses[0][0], pulses[1][0]);
  assert.ok(pulses[0][1] < pulses[1][1]);
  assert.equal(new Set([pulses[2][0], pulses[5][0], pulses[8][0]]).size, 3);
  assert.deepEqual(left, { kind: 'add', v: 2, charge: 0 });
  assert.equal(right.charge, 0);
  b.x = 0.11;
  play(() => b.shoot(), 'right');
  assert.ok(sources.at(-1).pan > 0.35);
  right.kind = 'mage';
  play(() => b.shoot(), 'mage');
  assert.equal(active.size, 1);
  for (const kind of ['mage', 'eagle', 'guard', 'dwarf']) {
    const cues = new Set([1, 2, 3].map((v) => String(play(() => b.collect({ kind, v }), kind))));
    assert.equal(cues.size, 3);
  }
  clock.currentTime += 1;
  b.x = -0.6;
  left.kind = 'drain';
  left.v = 1;
  const n = sources.length;
  for (let i = 0; i < 1000; i++) sound.battle('shot', 'starwheel', b);
  assert.ok(sources.length - n <= 3);
});
test('loading, weakening, converting and recruiting through gates scale with battle rank', async () => {
  const { sound, save, play } = await mixer();
  const b = new Battle(1, save, (k, v) => sound.battle(k, v, b));
  b.x = -0.4;
  const pulses = new Set();
  for (const n of [1, 2101, 6301, 10501]) {
    b.level = World.stage(n);
    b.gate = { options: [{ kind: 'drain', v: 2, charge: 0 }] };
    for (let i = 0; i < 9; i++) {
      const voices = play(() => b.shoot(), 'charge');
      assert.equal(voices.length, 2);
      pulses.add(String(voices[1]));
    }
  }
  // Two penalty clicks, two recruit clicks and three different completions.
  assert.equal(pulses.size, 7 * 4);
});
test('ricochets follow the first real jump, preserve original weapon and drop out under load', async () => {
  const { sound, save, active, play, sources, clock } = await mixer();
  const b = new Battle(1, save, (k, v) => {
    if (k === 'chain') sound.battle(k, v, b);
  });
  b.units = b.units.slice(0, 3);
  const [u, v, w] = b.units;
  for (const [j, obj] of b.units.entries()) Object.assign(obj, { hp: 500, x: (j - 1) * 0.29, y: 0.35 });
  b.weapon = 127;
  const volley = (kind) => play(() => b.strike({ u, kind, d: 1, color: '#fff' }), kind);
  const first = volley('chain');
  assert.equal(first.length, 1);
  assert.ok(sources.at(-1).startPan < 0 && sources.at(-1).pan === 0);
  assert.notDeepEqual(volley('bounce'), first);
  const segment = { kind: 'bounce', from: v, to: w };
  for (let i = 0; i < 1000; i++) sound.battle('chain', segment, b);
  assert.equal(active.size, 1);
  for (let i = 0; i < 12; i++) sound.play('tick');
  clock.currentTime += 1;
  sound.battle('chain', segment, b);
  assert.equal(active.size, 13);
});
test('all 24 channelled hero attacks follow bonus, tier and target without stacking a second voice', async () => {
  const { sound, play, active, sources } = await mixer();
  const b = {
    x: -0.75,
    sigilX: 0.65,
    sigilWidth: 0.72,
    spellLife: 1,
    spellHits: 5,
    base: 1,
    level: World.stage(1),
  };
  const voices = new Set();
  for (let i = 96; i < 120; i++) {
    const name = ['prismCast', 'galeCast', 'plumeCast', 'bloomCast', 'paperCast', 'skyCast'][
      Math.floor((i - 96) / 4)
    ];
    const cast = () => String(play(() => sound.battle(name, i, b), name));
    b.sigilBonus = 0;
    b.previewTier = 0;
    voices.add(cast());
    b.sigilBonus = 4;
    voices.add(cast());
    b.previewTier = 3;
    voices.add(cast());
    assert.equal(active.size, 1);
    if ([98, 101, 102, 106, 109, 111].includes(i)) assert.ok(sources.at(-1).pan > 0);
    if ([97, 110, 115, 116, 117, 119].includes(i))
      assert.ok(sources.at(-1).startPan * sources.at(-1).pan < 0);
  }
  assert.equal(voices.size, 24 * 3);
});
test('nine breach contacts and three death poses share the sprite clock at every campaign rank', async () => {
  const { sound, play, clock, active, save, sources } = await mixer();
  const b = new Battle(1, save);
  b.x = 0.18;
  const signature = new Set();
  const timbres = new Set();
  assert.equal(World.fallDurations.length, World.troops.length);
  assert.equal(World.breachBeats.length, World.troops.length);
  for (const n of [1, 2101, 6301, 10501]) {
    b.level = World.stage(n);
    for (const type of World.troops.keys()) {
      const beats = World.breachBeats[type];
      const life = World.fallDurations[type];
      for (const [kind, freeze, dot, accents] of [
        ['death', 0, 0, beats],
        ['death', 1, 0, 3],
        ['death', 0, 1, 2],
        ['breach', 0, 0, beats],
      ]) {
        const u = { type, x: -0.18, freeze, dot };
        const cue = play(() => sound.battle(kind, u, b), kind);
        signature.add(String(cue));
        assert.equal(active.size, 1);
        const source = sources.at(-1);
        assert.equal(source.startPan, 0.62 * u.x);
        assert.equal(source.pan, 0.62 * (kind === 'breach' ? b.x : u.x));
        if (kind === 'breach') timbres.add(source.signature[0]);
        assert.equal(source.stopAt, clock.currentTime + life);
        const envelope = source.out.gain;
        assert.equal(envelope.ramps, 2 * accents);
        for (let i = 1; i < accents; i++) {
          const accent = clock.currentTime + (life * 0.77 * i) / accents;
          assert.equal(envelope.times[2 * i - 1], accent);
          assert.equal(envelope.times[2 * i], accent + 0.005);
        }
      }
    }
  }
  assert.equal(timbres.size, 9);
  assert.equal(signature.size, 4 * 9 * 4);
});

test('one end cue per result, synchronised to hero or crown, changes with weapon power', async () => {
  const { sound, play, save, sources, active, clock } = await mixer('boss');
  const results = new Set();
  const b = new Battle(1, save);
  for (const strength of [0, 20, 45, 70]) {
    b.base = 1 + strength * 0.07;
    for (const n of [1, 10, 100, 0]) {
      b.level = World.stage(n || 1);
      const cue = play(() => {
        if (!n) return sound.battle('lost', 0, b);
        const boss = { boss: true, x: 0.6 };
        sound.battle('death', boss, b);
        sound.battle('fall', boss, b);
      }, 'ending');
      assert.equal(active.size, 1);
      const source = sources.at(-1);
      assert.equal(source.pan, n ? 0.6 * 0.62 : b.x * 0.62);
      assert.equal(source.out.gain.ramps, 2 * (n ? b.level.tier : 2));
      assert.equal(source.stopAt, clock.currentTime + (n ? 0.8 : 0.6));
      results.add(String(cue));
      sound.update(save, 'end');
      assert.equal(active.size, 1);
      sound.update(save, 'menu');
      assert.equal(active.size, 0);
      sound.update(save, 'boss');
    }
  }
  assert.equal(results.size, 16);
});

test('crowds preserve commands, status deaths, and distinguish a missed explosive from a breach', async () => {
  const { sound, play, active, sources, save, clock } = await mixer();
  const b = new Battle(1, save);
  for (const name of ['dawn', 'wall', 'parry', 'airStrike', 'downbeat', 'tide', 'ebb']) {
    sound.update(save, 'pause');
    sound.update(save, 'army');
    for (let i = 0; i < 16; i++) sound.play('tick');
    sound.battle(name, 0, b);
    assert.equal(active.size, 17, name);
    clock.currentTime++;
  }
  for (const type of World.troops.keys()) {
    const die = (freeze, dot) =>
      String(play(() => sound.battle('death', { type, x: 0, freeze, dot }, b), 'death'));
    assert.equal(new Set([die(0, 0), die(1, 0), die(0, 1)]).size, 3);
    assert.equal(die(1, 0), die(1, 1));
  }
  const n = sources.length;
  sound.battle('breach', { type: 7, x: 0.66 }, b);
  assert.equal(sources.length, n);
  sound.battle('breach', { type: 7, x: 0.21 }, b);
  assert.equal(sources.length, n + 1);
});

test('device hints override screen tips and respect mute and the battle mixer', async () => {
  const { sound, save, sources } = await mixer();
  const b = new Battle(100, save);
  b.drumLife = 1.2;
  sound.cues(b, false);
  assert.equal(sources.length, 0);
  save.tips = false;
  save.muted = true;
  sound.update(save, 'army');
  sound.cues(b, true);
  assert.equal(sources.length, 0);
  save.muted = false;
  save.volumes.fx = 0;
  sound.update(save, 'army');
  sound.cues(b, true);
  assert.equal(sources.length, 0);
  save.volumes.fx = 80;
  sound.update(save, 'army');
  sound.cues(b, true);
  assert.equal(sources.length, 1);
});
test('impact follows the launched charge across gear changes and pool reuse, except for a closed shield', async () => {
  const { sound, play, save, active } = await mixer();
  const b = new Battle(1, save, (k, v) => {
    if (k === 'impact') sound.battle(k, v, b);
  });
  const u = { type: 0, x: 0.31, y: 0.17, hp: 1000, max: 1000, incoming: 0 };
  b.units.push(u);
  function hit(force, origin = 'hero') {
    const [cue] = play(() => {
      b.shotBoost = force;
      b.fire(u, 1, 'bow', '#fff', origin);
      b.shotBoost = 1;
      b.weapon = 119;
      b.advanceShots(1);
      const p = b.spent.at(-1);
      assert.ok(p);
      p.boost = 999;
      sound.cues(b, false);
    }, origin);
    assert.equal(active.size, 1);
    return cue;
  }
  for (const boss of [false, true]) {
    u.boss = boss;
    u.open = u.reserve = 100;
    const weak = hit(1),
      mid = hit(2),
      strong = hit(5);
    assert.ok(weak[1] > mid[1] && mid[1] > strong[1]);
    assert.ok(Math.abs(strong[4]) > Math.abs(weak[4]));
    assert.deepEqual(hit(5, 'sky'), weak);
  }
  u.open = u.reserve = 0;
  assert.deepEqual(hit(1), hit(5));
});
test('reinforcements change the sweep without extra voices or arriving after a close hit', async () => {
  const { sound, save, active, sources, play, clock } = await mixer();
  const b = new Battle(1, save, (k, v) => sound.battle(k, v, b));
  for (const [origin, kind] of [
    ['mage', 'chain'],
    ['eagle', 'bounce'],
    ['dwarf', 'blast'],
  ]) {
    let rate = Infinity;
    for (const n of [1, 3, 7, 100]) {
      b[origin] = n;
      const [cue] = play(() => b.fire({ x: 0.11, y: 0.72, hp: 50 }, 1, kind, '#fff', origin, -0.1), origin);
      assert.equal(active.size, 1);
      assert.ok(cue[1] < rate);
      rate = cue[1];
      const shot = sources.at(-1);
      assert.ok(Math.abs(shot.out.out.pan.end - clock.currentTime - b.shots.at(-1).max) < 1e-8);
      assert.ok(shot.startPan < 0 && shot.pan > 0);
    }
  }
});
test('signal, collection window and alternating rewards track real edges, threats and pause', async () => {
  const { sound, save, sources, clock } = await mixer();
  const b = new Battle(24, save, (k, v) => sound.battle(k, v, b));
  const signals = [],
    rewards = [];
  for (const [index, side] of [-1, 1].entries()) {
    const n = sources.length;
    b.x = 0;
    b.signal(0.94);
    sound.cues(b, true);
    assert.equal(sources.length, n + 1);
    signals.push(String(sources.at(-1).signature));
    assert.equal(sources.at(-1).pan, side * 0.73 * 0.62);
    b.signal(0.08);
    sound.cues(b, false);
    b.warn(-side * 0.65, 0.1, 1, 1, null);
    sound.cues(b, true);
    assert.equal(sources.length, n + 1);
    b.threats.length = 0;
    sound.cues(b, true);
    assert.equal(sources.length, n + 2);
    assert.equal(sources.at(-1).pan, side * 0.73 * 0.62);
    sound.update(save, 'pause');
    sound.update(save, 'army');
    b.time += 1;
    sound.cues(b, true);
    assert.equal(sources.length, n + 2);
    b.x = side * 0.6;
    b.signal(0.2);
    sound.cues(b, true);
    assert.equal(b.beacon, null);
    assert.equal(sources.length, n + 3);
    const prize = sources.at(-1);
    assert.equal(prize.startPan, side * 0.73 * 0.62);
    assert.equal(prize.pan, b.x * 0.62);
    rewards.push(String(prize.signature));
    clock.currentTime += 11;
    b.time += 11;
  }
  assert.notEqual(signals[0], signals[1]);
  assert.notEqual(rewards[0], rewards[1]);
  // Moving to the edge during telegraph grants the reward immediately.
  b.x = -0.73;
  b.signal(1.05);
  sound.cues(b, true);
  assert.equal(sources.length, 8);
});
test('a broadside opportunity is announced once per real pass and cargo travels to the hero', async () => {
  const { sound, save, sources, active, clock } = await mixer('boss');
  const b = new Battle(100, save, (k, v) => sound.battle(k, v, b));
  b.startDrill();
  b.x = 0.59;
  b.boss.x = 0;
  b.flight(0);
  assert.ok(sources.at(-1).startPan > sources.at(-1).pan && sources.at(-1).pan > 0);
  const n = sources.length;
  b.flight(1);
  sound.cues(b, true);
  b.flight(0.32);
  sound.cues(b, false);
  assert.equal(sources.length, n);
  sound.cues(b, true);
  assert.equal(sources.length, n + 1);
  assert.ok(sources.at(-1).startPan > 0 && sources.at(-1).pan === 0);
  sound.update(save, 'pause');
  sound.update(save, 'boss');
  b.time += 1;
  sound.cues(b, true);
  assert.equal(sources.length, n + 1);
  b.flight(3);
  assert.equal(sources.length, n + 2);
  assert.ok(sources.at(-1).startPan < 0 && sources.at(-1).pan > 0);
  b.time = clock.currentTime = 24;
  b.flight(0);
  b.flight(1.52);
  sound.cues(b, true);
  assert.equal(sources.length, n + 4);
  assert.ok(sources.at(-1).startPan < 0 && sources.at(-1).pan === 0);
  assert.ok(b.bombard());
  assert.equal(b.airHits, 1);
  assert.ok(active.size > 0);
});
test('broadside keeps hit feedback even when the decorative tail is dropped', async () => {
  const { sound, play, active } = await mixer();
  const b = { x: 0, airX: 0.21, airHits: 99 };
  const shots = new Set();
  for (const hits of [0, 1, 10]) {
    const cues = play(() => {
      for (let i = 0; i < 16; i++) sound.play('tick');
      sound.battle('airStrike', hits, b);
    }, 'crowded');
    assert.equal(active.size, 17);
    shots.add(String(cues.at(-1)));
  }
  assert.equal(shots.size, 3);
});
test('target weaknesses, shattering and shrapnel replace a single contact at every rank', async () => {
  const { sound, save, play, active, sources } = await mixer();
  const b = new Battle(1, save, (k, v) => {
    if (k === 'impact') sound.battle(k, v, b);
  });
  const u = b.units[0];
  Object.assign(u, { hp: 1e6, max: 1e6, type: 0, x: 0.31, y: 0.2 });
  b.units = [u];
  const hit = (kind, props = {}) => {
    const [cue] = play(() => b.strike({ u, kind, d: 1, ...props }), kind);
    assert.equal(active.size, 1);
    return cue;
  };
  const cues = new Set();
  for (let i = 0; i < 4; i++) {
    b.previewTier = i;
    u.type = 0;
    u.frost = 0;
    u.crystal = false;
    for (const kind of [
      'flame',
      'foxfire',
      'glacier',
      'prism',
      'wing',
      'thorn',
      'moon',
      'bounce',
      'stun',
      'mortar',
      'cannon',
    ]) {
      const plain = hit(kind);
      cues.add(String(plain));
      const ramps = sources.at(-1).out.gain.ramps;
      assert.equal(ramps, kind === 'moon' ? 4 : 2);
      if (kind === 'cannon') {
        const loaded = hit(kind, { shrapnel: true });
        assert.equal(sources.at(-1).out.gain.ramps, 6);
        cues.add(String(loaded));
      }
      if (kind === 'glacier' || kind === 'prism' || kind === 'wing') {
        if (kind === 'wing') u.type = 2;
        const strong = hit(kind);
        assert.notEqual(plain[0], strong[0]);
        cues.add(String(strong));
        u.type = 0;
      }
    }
    const before = hit('nova');
    hit('nova');
    assert.notDeepEqual(hit('nova'), before);
  }
  assert.equal(cues.size, 4 * 15);
});
test('paired foxes and flanking falcons travel independently and stay bounded', async () => {
  const { sound, save, play, sources, active } = await mixer();
  const b = new Battle(1, save, (k, v) => {
    if (k === 'ally') sound.battle(k, v, b);
  });
  const u = b.units[0];
  u.x = 0;
  u.y = 0.25;
  const sweep = (kind) =>
    play(() => {
      for (let i = 0; i < 20; i++) for (const side of [-1, 1]) b.fire(u, 1, kind, '#fff', 'sky', side * 0.8);
    }, kind);
  const variants = new Set();
  for (const kind of ['foxfire', 'bounce']) {
    for (const rank of [0, 3]) {
      b.previewTier = rank;
      const [left, right] = sweep(kind);
      assert.equal(active.size, 2);
      assert.equal(left[0], right[0]);
      assert.notEqual(left[1], right[1]);
      variants.add(String(left));
      variants.add(String(right));
      assert.ok(sources.at(-2).startPan < 0 && sources.at(-1).startPan > 0);
      assert.ok(sources.at(-2).pan === 0 && sources.at(-1).pan === 0);
    }
  }
  assert.equal(variants.size, 8);
});
test('ricochet rank follows the attacker and the original kind', async () => {
  const { sound, play, save } = await mixer();
  const b = new Battle(1, save);
  const cues = new Set();
  for (const kind of ['moon', 'bounce', 'chain'])
    for (let i = 0; i < 4; i++) {
      b.previewTier = i;
      cues.add(
        String(play(() => sound.battle('chain', { kind, from: { x: -0.6 }, to: { x: 0.6 } }, b), kind)),
      );
    }
  assert.equal(cues.size, 12);
});
test('black mark travels on cast, follows a new living target once and respects warning, pause and hints', async () => {
  const { sound, save, sources, play } = await mixer();
  const b = new Battle(1, save, (k, v) => {
    if (k === 'skill') sound.battle(k, v, b);
  });
  b.hero = 34;
  b.skill = 0;
  b.x = 0.61;
  b.units = b.units.slice(0, 3);
  const [a, c, d] = b.units;
  for (const [i, u] of b.units.entries())
    Object.assign(u, { x: i * 0.68 - 0.64, hp: 1e6 / (i + 1), max: 1e6 });
  play(() => b.skillCast(), 'curse');
  assert.equal(b.marked, a);
  const tail = sources.at(-1);
  assert.ok(tail.startPan > 0 && tail.pan < 0);
  sound.cues(b, true);
  a.hp = 0;
  b.groveSkills(0.1);
  sound.cues(b, true);
  assert.equal(sources.length, 2);
  assert.equal(b.marked, c);
  b.time = 1;
  sound.cues(b, false);
  b.warn(0, 0.2, 0.95, 1, null);
  sound.cues(b, true);
  assert.equal(sources.length, 2);
  b.threats = [];
  sound.cues(b, true);
  assert.equal(sources.length, 3);
  assert.equal(sources.at(-1).startPan, a.x * 0.62);
  assert.equal(sources.at(-1).pan, c.x * 0.62);
  sound.update(save, 'pause');
  b.time = 3;
  sound.update(save, 'army');
  sound.cues(b, true);
  assert.equal(sources.length, 3);
  c.hp = 0;
  b.groveSkills(0.1);
  sound.cues(b, true);
  assert.equal(sources.length, 4);
  assert.equal(sources.at(-1).pan, d.x * 0.62);
  b.groveSkills(9);
  b.time = 12;
  sound.cues(b, true);
  assert.equal(sources.length, 4);
});
test('four crossing strokes, seven returning stars and sunbeam phases follow the active skill', async () => {
  const { sound, save, play, sources } = await mixer();
  const b = new Battle(1, save, (k, v) => {
    if (['slash', 'starlight', 'sunbeam'].includes(k)) sound.battle(k, v, b);
  });
  b.hero = 37;
  b.x = 0.68;
  b.skill = 0;
  for (const u of b.units) u.hp = u.max = 1e6;
  b.skillCast();
  const strokes = new Set();
  for (let i = 0; i < 4; i++) {
    b.x = -b.x;
    strokes.add(String(play(() => b.astralSkills(0.6), 'slash')));
    const n = sources.at(-1);
    assert.ok(n.startPan * n.pan < 0);
    assert.equal(n.pan, b.x * 0.62);
  }
  assert.equal(strokes.size, 4);
  b.hero = 39;
  b.skill = 0;
  b.skillCast();
  const stars = new Set();
  for (let i = 0; i < 7; i++) {
    stars.add(String(play(() => b.astralSkills(0.71), 'starlight')));
    assert.equal(sources.at(-1).pan, b.x * 0.62);
  }
  assert.equal(stars.size, 7);
  b.hero = 43;
  b.skill = 0;
  b.skillCast();
  const phases = new Set();
  for (let i = 0; i < 8; i++) {
    b.x = i % 2 ? -b.sunX : b.sunX;
    phases.add(String(play(() => b.solsticeSkills(1), 'sunbeam')));
    assert.equal(sources.at(-1).pan, b.sunX * 0.62);
  }
  assert.equal(phases.size, 3);
});
test('a falcon pair keeps both launches at the movement limit and a pending shield beats an infantry hit', async () => {
  const { sound, play, save, active, sources } = await mixer();
  const b = new Battle(100, save, (k, v) => sound.battle(k, v, b));
  const u = b.units[0];
  for (const x of [-0.86, 0.86]) {
    b.x = x;
    play(() => {
      for (const side of [-1, 1]) b.fire(u, 1, 'bounce', '#fff', 'sky', side * 0.8);
    }, 'falcons');
    assert.equal(active.size, 2);
    assert.ok(sources.at(-2).startPan < x * 0.62 && sources.at(-1).startPan > x * 0.62);
  }
  b.startDrill();
  b.boss.open = b.boss.reserve = 0;
  const hit = () => sound.battle('impact', { u: b.boss, p: { kind: 'prism' }, bonus: 3 }, b);
  const c = play(() => {
    hit();
    sound.cues(b, false);
  }, 'shield');
  assert.deepEqual(
    play(() => {
      hit();
      sound.battle('impact', { u, p: { kind: 'wing' } }, b);
      sound.cues(b, false);
    }, 'crowded shield'),
    c,
  );
});
