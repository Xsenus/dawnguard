const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const World = require('../src/world.js');
const Battle = require('../src/battle.js');
const { simulate } = require('./balance.js');
test('legacy saves keep medals and audio preferences, and have a starting score', () => {
  const old = {
    ...World.fresh(),
    stars: [3, 2, 1],
    records: undefined,
    volumes: undefined,
    music: false,
    fx: true,
  };
  const save = World.read(JSON.parse(JSON.stringify(old)));
  assert.equal(World.rating(save).score, 900);
  assert.equal(save.volumes.music, 0);
  assert.equal(save.volumes.menu, 70);
  assert.equal(World.read({ ...old, fx: false }).muted, true);
  assert.equal(World.read({ ...old, music: true, fx: false }).volumes.fx, 0);
  assert.equal(World.read({ ...old, music: true, fx: false }).volumes.ambient, 0);
  assert.deepEqual(World.read(save), save);
});
test('one best run per level, no double reward, tiebreaker favours the faster clear', () => {
  const save = World.fresh();
  function finish(health, time) {
    const b = simulate(1, save);
    b.time = time;
    b.hp = health;
    b.escapes = 0;
    b.longest = 76;
    return b.finish(save);
  }
  const weak = finish(35, 52);
  assert.equal(weak.score, 274);
  assert.equal(weak.gain, weak.score);
  const first = finish(100, 50);
  assert.equal(first.score, 500);
  assert.equal(first.gain, 226);
  assert.ok(first.promoted);
  assert.equal(finish(100, 33).gain, 0);
  assert.equal(finish(99, 60).gain, 0);
  assert.equal(finish(25, 11).gain, 0);
  assert.equal(save.records[1][3], 33000);
  assert.equal(World.rating(save).score, 500);
  assert.equal(World.rating(save).index, 1);
  assert.equal(World.baseScore(10, 3), 500);
  assert.equal(World.baseScore(100, 3), 700);
  const lost = simulate(World.limit, { ...save, next: World.limit }, false);
  assert.equal(lost.status, 'lost');
  assert.equal(lost.finish(save).gain, 0);
  assert.equal(World.rating(save).score, 500);
});
test('full roster of personal records fits export limit and rejects invalid imports', () => {
  const save = World.fresh();
  save.stars = Array(12600).fill(3);
  save.next = 12600;
  for (let n = 1; n <= 12600; n++)
    save.records[n] = [World.baseScore(n, 3) + 100, 119, 127, 1000000000, 10000000];
  for (let n = 2; n <= World.limit; n++) save.expeditions[n] = 3;
  const text = JSON.stringify(save);
  assert.ok(Buffer.byteLength(text) < World.saveBytes);
  assert.deepEqual(World.read(JSON.parse(text)), save);
  assert.equal(World.rating(save).score, 6451200);
  assert.equal(World.rating(save).next, undefined);
  for (const records of [
    { 12601: [1, 1, 1, 1, 1] },
    { 3: [501, 0, 1, 2, 3] },
    { 1: [500, 0, World.weapons.length, 100, 100] },
    { 1: [500, World.heroes.length, 0, 100, 100] },
  ]) {
    assert.throws(() => World.read({ ...save, records }));
  }
  assert.throws(() => World.read({ ...save, volumes: { ...save.volumes, fx: 101 } }));
  assert.throws(() => World.read({ ...save, quality: 'bad' }));
});
test('injury breaks the streak, absorbing a hit keeps it and signals the shield', () => {
  const events = [];
  const b = new Battle(1, World.fresh(), (k) => events.push(k));
  b.damage(b.units[0], 10000, 'bow');
  b.damage(b.units[1], 10000, 'bow');
  b.shield = 1;
  b.hurt(20);
  assert.equal(b.streak, 2);
  assert.ok(events.includes('block'));
  b.shield = 0;
  b.hurt(20);
  assert.equal(b.streak, 0);
  assert.equal(b.longest, 2);
});
test('out-of-order background decoding cannot evict the latest battlefield', async () => {
  const decoders = new Map();
  class Image {
    decode() {
      return new Promise((resolve) => decoders.set(this.src, resolve));
    }
  }
  const canvas = { getContext: () => ({ setTransform() {} }) };
  const context = {
    World,
    Battle,
    Image,
    document: {
      querySelector: () => canvas,
      createElement: () => canvas,
      body: { classList: { toggle() {} } },
    },
    window: { addEventListener() {} },
    matchMedia: () => ({ matches: false }),
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
  };
  const paint = vm.runInNewContext(
    fs
      .readFileSync(require.resolve('../src/paint.js'), 'utf8')
      .replace('get ready() {', 'images, sheets, get ready() {') + '\nPaint;',
    context,
  );
  assert.equal(decoders.size, 0, 'idle menus should not decode battlefield sheets');
  const initial = paint.ready;
  const ice = paint.prepare(450),
    last = paint.prepare(1000);
  for (const [key, done] of decoders) if (!key.endsWith('ice.webp') && !key.endsWith('bridge.webp')) done();
  await last;
  decoders.get('assets/ice.webp')();
  decoders.get('assets/bridge.webp')();
  await Promise.all([ice, initial]);
  assert.ok(paint.images.regions2);
  assert.equal(paint.images.ice, undefined);
  const trial = paint.sheets(50, { hero: 15, weapon: 0, next: 50 }, 3, true);
  assert.ok(trial.has('ascendants'));
  assert.ok(!trial.has('mythic') && !trial.has('sentinels'));
  const weaponAtlas = (id) =>
    id >= 124
      ? 'airship'
      : id >= 120
        ? 'talisman'
        : id >= 116
          ? 'bloom'
          : id >= 112
            ? 'plume'
            : id >= 108
              ? 'gale'
              : id >= 104
                ? 'prism'
                : id >= 100
                  ? 'corona'
                  : id >= 96
                    ? 'carillon'
                    : id >= 92
                      ? 'chronos'
                      : id >= 88
                        ? 'ember'
                        : id >= 84
                          ? 'spire'
                          : id >= 80
                            ? 'dream'
                            : id >= 76
                              ? 'tides'
                              : id >= 72
                                ? 'meridian'
                                : id >= 68
                                  ? 'jade'
                                  : id >= 64
                                    ? 'tempest'
                                    : id >= 60
                                      ? 'aurora'
                                      : id >= 56
                                        ? 'dragon'
                                        : id >= 52
                                          ? 'celestial'
                                          : id >= 48
                                            ? 'solstice'
                                            : id >= 44
                                              ? 'astral'
                                              : id >= 40
                                                ? 'grove'
                                                : id >= 36
                                                  ? 'verdant'
                                                  : id >= 32
                                                    ? 'storm'
                                                    : id >= 28
                                                      ? 'zenith'
                                                      : id >= 24
                                                        ? 'eclipse'
                                                        : id >= 20
                                                          ? 'ascendants'
                                                          : id >= 16
                                                            ? 'sentinels'
                                                            : id >= 12
                                                              ? 'mythic'
                                                              : 'relics';
  const guest = World.fresh();
  for (let n = 1; n <= World.limit; n++) {
    const l = World.stage(n);
    const required = paint.sheets(n, guest);
    assert.ok(required.has(l.region[2]));
    assert.ok(required.has(weaponAtlas(World.expedition(n).weapon)));
    for (const g of Battle.gates(l))
      for (const o of g.options) {
        if (o.kind === 'weapon') assert.ok(required.has(weaponAtlas(o.v)));
      }
  }
});
test('sound bank covers all 128 weapons, prevents overlapping bursts and stops marching when paused', async () => {
  const sources = [];
  const param = () => ({ setTargetAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), pan: param() });
  class AudioContext {
    currentTime = 1;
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
    decodeAudioData = async () => ({});
    resume = async () => {};
    createBufferSource() {
      const src = {
        ...node(),
        playbackRate: {},
        start(t, offset, duration) {
          this.offset = offset;
          this.duration = duration;
        },
        stop() {
          this.stopped = true;
          this.onended?.();
        },
      };
      sources.push(src);
      return src;
    }
  }
  const context = {
    World,
    window: { AudioContext },
    performance,
    document: { hidden: false },
    Paint: { media: (key) => key },
    Audio: class {
      paused = true;
      pause() {
        this.paused = true;
      }
      async play() {
        this.paused = false;
      }
    },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) }),
    setTimeout: () => 0,
    clearTimeout() {},
  };
  const engine = vm.runInNewContext(
    fs.readFileSync(require.resolve('../src/sound.js'), 'utf8') + '\nSound;',
    context,
  );
  const save = World.fresh();
  const decoded = engine.init();
  engine.update(save, 'army');
  await decoded;
  assert.ok(sources[0].loop);
  for (const [i, w] of World.weapons.entries()) {
    if (i >= 16) sources[i - 15].onended();
    engine.play(w[6], 0.2);
  }
  assert.equal(new Set(sources.slice(1).map((s) => s.offset)).size, 59);
  assert.equal(engine.heroSounds.length, World.heroes.length);
  for (const s of sources.slice(1)) assert.ok(s.offset > 0 && s.duration > 0);
  sources[World.weapons.length - 15].onended(); // Free a voice after auditioning the full arsenal.
  const battle = { x: 0, level: World.stage(1), base: 1 };
  for (let i = 0; i < 100; i++) engine.battle('death', { type: 0, x: 0 }, battle);
  assert.equal(sources.length, World.weapons.length + 2);
  engine.update(save, 'pause');
  assert.ok(sources.slice(World.weapons.length - 14).every((s) => s.stopped));
  engine.update({ ...save, muted: true }, 'army');
  engine.battle('shot', 'bow', { x: 0 });
  assert.equal(sources.length, World.weapons.length + 2);
});
