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
  const sources = [],
    active = new Set(),
    save = World.fresh();
  save.music = false;
  save.volumes.ambient = 0;
  let clock;
  const param = () => ({
    setTargetAtTime(v) {
      this.value = v;
    },
    setValueAtTime(v) {
      this.value = v;
    },
    linearRampToValueAtTime(v) {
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
    createGain = node;
    createMediaElementSource = node;
    createStereoPanner = node;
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
        start(at, offset, duration) {
          const rate = this.playbackRate.value;
          assert.ok(!this.loop && rate > 0 && Number.isFinite(rate));
          assert.ok(
            Number.isFinite(at) && offset > 0 && duration > 0 && offset + duration < this.buffer.duration,
          );
          this.signature = [offset, rate, duration];
          this.delay = at - clock.currentTime;
          this.pan = this.out.out.pan.value || 0;
          sources.push(this);
          active.add(this);
        },
        stop() {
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
  return { sound, play, clock, active, save, sources, document };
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
test('all battle event names have cues except the individual segments of an audible chain', async () => {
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
  events.delete('chain');
  assert.ok(events.size >= 112);
  for (const k of events) cue(k, values[k] ?? u);
  const unique = (k, items) =>
    assert.equal(new Set(items.map((id) => String(cue(k, id)))).size, items.length, k);
  unique(
    'death',
    World.troops.map((_, type) => ({ ...u, type })),
  );
  unique('ally', ['mage', 'dwarf', 'eagle', 'echo']);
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
  for (let n = 1; n <= World.limit; n += 100) {
    b.level = World.stage(n);
    if (b.level.hazard) cue('hazard', b.level.hazard);
  }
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
  const { sound, sources } = await mixer();
  const materials = new Set(World.weapons.map((w) => sound.material(w[6])));
  assert.equal(materials.size, 14);
  assert.equal(sound.material('foxfire'), 'flame');
  assert.equal(sound.material('unknown'), 'impact');
  assert.equal(sound.material('coin'), 'impact');
  assert.equal(sources.length, 0);
});
