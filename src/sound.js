'use strict';
// All one-shots and the marching ambience share one decoded recording.
// Times are in seconds, with silent guards between clips.
const Sound = (() => {
  const clips = {
    tick: [0.1, 0.19297],
    open: [0.39297, 0.66803],
    close: [1.161, 0.50219],
    locked: [1.76319, 0.49241],
    coin: [2.35559, 2.06],
    equip: [4.51559, 0.65134],
    forge: [5.26694, 0.75],
    pick: [6.11694, 1.67],
    // Weapon rows follow the armoury. Seconds in the bank, length, pitch, gain.
    bow: [7.88694, 0.48, 1, 0.23],
    pierce: [8.46694, 0.71469, 1, 0.23],
    bounce: [9.28163, 0.51997, 1, 0.18],
    ice: [9.90159, 1.10056, 1, 0.2],
    blast: [11.10216, 1.32659, 1, 0.155],
    chain: [12.52875, 0.86209, 1, 0.16],
    venom: [13.49084, 0.31, 1, 0.25],
    stun: [13.90084, 1.20931, 1, 0.16],
    moon: [15.21016, 0.61378, 1, 0.24],
    sun: [15.92394, 1.29241, 1, 0.12],
    rift: [17.31634, 0.76475, 1, 0.145],
    flame: [18.18109, 1.53072, 0.91, 0.13],
    tide: [9.932, 0.82, 0.72, 0.18],
    fang: [8.495, 0.61, 0.78, 0.22],
    halo: [15.24, 0.53, 1.28, 0.16],
    nova: [17.35, 0.68, 1.23, 0.16],
    thorn: [7.91, 0.4, 0.8, 0.2],
    lance: [12.61, 0.71, 1.07, 0.14],
    mortar: [11.14, 1.04, 0.74, 0.125],
    sickle: [9.99, 0.91, 1.25, 0.14],
    khopesh: [8.54, 0.56, 1.26, 0.17],
    tempest: [12.67, 0.66, 0.79, 0.16],
    cleaver: [13.98, 0.85, 0.72, 0.15],
    corona: [15.225, 0.41, 1.3, 0.21],
    fan: [18.25, 0.78, 1.2, 0.13],
    trident: [9.96, 0.97, 0.64, 0.17],
    glaive: [12.59, 0.66, 1.43, 0.15],
    reaper: [17.4, 0.53, 0.69, 0.16],
    cannon: [11.18, 0.89, 0.76, 0.14],
    glacier: [9.97, 0.74, 1.19, 0.15],
    briar: [8.52, 0.49, 0.68, 0.15],
    sabre: [15.26, 0.49, 1.46, 0.14],
    anchor: [13.947, 0.82, 0.7, 0.14],
    wing: [7.942, 0.38, 1.28, 0.18],
    prism: [10.054, 0.76, 1.46, 0.13],
    katana: [12.565, 0.57, 1.23, 0.12],
    ivy: [8.488, 0.42, 1.36, 0.17],
    folio: [15.997, 0.72, 1.27, 0.13],
    ember: [11.123, 0.85, 0.66, 0.15],
    luna: [9.948, 0.68, 0.73, 0.14],
    brine: [10.094, 0.63, 0.86, 0.14],
    amber: [13.906, 0.8, 0.67, 0.14],
    raven: [8.462, 0.52, 1.04, 0.13],
    stag: [15.218, 0.57, 1.15, 0.17],
    chrono: [16.144, 0.87, 1.52, 0.14],
    jade: [8.48, 0.5, 1.59, 0.11],
    magma: [11.215, 0.88, 0.61, 0.12],
    comet: [17.454, 0.58, 1.34, 0.12],
    bell: [16.056, 0.84, 1.75, 0.16],
    kitsune: [11.189, 0.67, 1.55, 0.1],
    iceaxe: [13.914, 0.72, 0.76, 0.14],
    daystar: [15.214, 0.53, 1.37, 0.16],
    reef: [11.225, 0.64, 0.79, 0.11],
    chakram: [13.965, 0.58, 1.55, 0.13],
    shamshir: [17.516, 0.49, 1.11, 0.13],
    orbit: [16.11, 0.72, 1.34, 0.12],
    wisteria: [11.225, 0.64, 1.55, 0.11],
    anvil: [15.214, 0.53, 0.79, 0.22],
    squall: [17.516, 0.49, 1.51, 0.12],
    dragonfire: [16.11, 0.72, 0.78, 0.12],
    hoarfrost: [15.214, 0.59, 1.28, 0.21],
    asp: [11.225, 0.47, 1.72, 0.11],
    sundial: [17.516, 0.55, 0.78, 0.14],
    umbra: [16.11, 0.69, 0.7, 0.12],
    surftip: [15.23, 0.56, 0.91, 0.19],
    kiln: [16.11, 0.74, 0.62, 0.15],
    sprig: [8.51, 0.5, 1.35, 0.13],
    fulgur: [13.965, 0.62, 1.41, 0.15],
    crane: [12.59, 0.49, 1.3, 0.13],
    ankh: [9.948, 0.59, 0.83, 0.16],
    moth: [15.214, 0.5, 1.48, 0.16],
    wyrm: [16.11, 0.67, 0.71, 0.14],
    falcon: [12.59, 0.48, 1.26, 0.14],
    icefall: [9.948, 0.64, 0.68, 0.17],
    cinder: [15.214, 0.59, 1.13, 0.19],
    orrery: [16.11, 0.67, 1.65, 0.12],
    cutlass: [12.59, 0.48, 0.83, 0.13],
    brass: [9.948, 0.64, 1.04, 0.19],
    madrepore: [15.214, 0.59, 1.42, 0.19],
    moonwake: [16.11, 0.67, 0.94, 0.11],
    wingbow: [12.59, 0.48, 1.39, 0.14],
    cog: [9.948, 0.64, 0.65, 0.18],
    lotus: [15.214, 0.59, 1.15, 0.22],
    dreamblade: [16.11, 0.67, 1.32, 0.15],
    zephyr: [12.59, 0.48, 1.28, 0.14],
    caldera: [9.948, 0.64, 0.84, 0.18],
    daybreak: [15.214, 0.59, 1.31, 0.21],
    volta: [16.11, 0.67, 0.96, 0.14],
    oakbow: [12.59, 0.48, 0.91, 0.15],
    nacre: [9.948, 0.64, 1.47, 0.17],
    crescent: [15.214, 0.59, 0.95, 0.22],
    sunfire: [16.11, 0.67, 1.23, 0.15],
    skyfoil: [12.59, 0.48, 1.66, 0.16],
    maple: [9.948, 0.64, 1.08, 0.16],
    mothlight: [15.214, 0.59, 1.64, 0.22],
    timehammer: [16.11, 0.67, 0.82, 0.15],
    apiary: [12.59, 0.48, 1.11, 0.17],
    icehook: [9.948, 0.64, 0.86, 0.17],
    rubyaxe: [16.11, 0.67, 1.14, 0.15],
    ghostedge: [15.214, 0.59, 1.52, 0.22],
    petalblade: [15.214, 0.59, 1.16, 0.23],
    gearbow: [9.948, 0.64, 1.33, 0.17],
    mycoscythe: [12.59, 0.48, 0.85, 0.18],
    sunlance: [16.11, 0.67, 1.44, 0.13],
    lotusfork: [13.495, 0.3, 1.04, 0.17],
    nightfang: [15.214, 0.59, 1.38, 0.19],
    leafbow: [9.948, 0.64, 0.92, 0.17],
    glassmaul: [16.11, 0.67, 0.74, 0.15],
    seaedge: [13.495, 0.3, 1.26, 0.16],
    forgeaxe: [16.11, 0.67, 0.87, 0.15],
    moonrod: [15.214, 0.59, 1.04, 0.19],
    skyarc: [9.948, 0.64, 1.17, 0.16],
    sandblade: [13.495, 0.3, 0.88, 0.17],
    oasis: [9.948, 0.64, 0.85, 0.18],
    starstaff: [15.214, 0.59, 1.22, 0.22],
    sunwing: [16.11, 0.67, 1.05, 0.15],
    amberaxe: [13.495, 0.3, 0.95, 0.17],
    gardenbow: [9.948, 0.64, 1.22, 0.14],
    icefang: [15.214, 0.59, 0.81, 0.29],
    oakstaff: [16.11, 0.67, 0.86, 0.13],
    silkfan: [9.948, 0.5, 1.41, 0.14],
    bamboolance: [13.495, 0.3, 0.87, 0.17],
    lunaring: [15.214, 0.59, 1.09, 0.28],
    kingsbow: [16.11, 0.67, 1.19, 0.13],
    airgun: [9.948, 0.48, 0.78, 0.18],
    moorhook: [13.495, 0.3, 0.71, 0.18],
    arcprong: [15.214, 0.59, 1.46, 0.22],
    starwheel: [16.11, 0.67, 0.92, 0.14],
    grunt: [19.81181, 0.87366],
    snarl: [20.78547, 0.96016],
    wolf: [21.84562, 0.93337],
    eagle: [22.879, 1.18497],
    slain: [24.16397, 1.92328],
    impact: [26.18725, 0.42],
    break: [26.70725, 1.73],
    rock: [28.53725, 2.27734],
    horn: [30.91459, 1.9435],
    quake: [32.95809, 2.25216],
    warning: [35.31025, 0.85094],
    arrows: [36.26119, 1.79113],
    roar: [38.15231, 2.54309],
    victory: [40.79541, 3.31219],
    defeat: [44.20759, 2.51569],
    march: [46.82328, 13.5],
  };
  const heroSounds = [
    'arrows',
    'stun',
    'ice',
    'quake',
    'rift',
    'roar',
    'sun',
    'chain',
    'thorn',
    'eagle',
    'mortar',
    'sickle',
    'rift',
    'tempest',
    'roar',
    'sun',
    'flame',
    'tide',
    'glaive',
    'slain',
    'forge',
    'ice',
    'briar',
    'sun',
    'tide',
    'eagle',
    'prism',
    'quake',
    'pick',
    'forge',
    'roar',
    'wolf',
    'brine',
    'forge',
    'eagle',
    'halo',
    'chrono',
    'jade',
    'quake',
    'comet',
    'bell',
    'kitsune',
    'iceaxe',
    'daystar',
    'reef',
    'chakram',
    'shamshir',
    'orbit',
    'wisteria',
    'anvil',
    'squall',
    'dragonfire',
    'hoarfrost',
    'asp',
    'sundial',
    'umbra',
    'surftip',
    'kiln',
    'sprig',
    'fulgur',
    'crane',
    'ankh',
    'moth',
    'wyrm',
    'falcon',
    'icefall',
    'cinder',
    'orrery',
    'cutlass',
    'brass',
    'madrepore',
    'moonwake',
    'wingbow',
    'cog',
    'lotus',
    'dreamblade',
    'zephyr',
    'caldera',
    'daybreak',
    'volta',
    'oakbow',
    'nacre',
    'crescent',
    'sunfire',
    'skyfoil',
    'maple',
    'mothlight',
    'timehammer',
    'apiary',
    'icehook',
    'rubyaxe',
    'ghostedge',
    'petalblade',
    'gearbow',
    'mycoscythe',
    'sunlance',
    'lotusfork',
    'nightfang',
    'leafbow',
    'glassmaul',
    'seaedge',
    'forgeaxe',
    'moonrod',
    'skyarc',
    'sandblade',
    'oasis',
    'starstaff',
    'sunwing',
    'amberaxe',
    'gardenbow',
    'icefang',
    'oakstaff',
    'silkfan',
    'bamboolance',
    'lunaring',
    'kingsbow',
    'airgun',
    'moorhook',
    'arcprong',
    'starwheel',
  ];
  const voices = new Set(),
    recent = new Map(),
    groups = {},
    tracks = {};
  let ctx,
    decoded,
    decoding,
    bus,
    storm,
    settings,
    situation = '',
    loading,
    pending = 0,
    retryAt = 0,
    failed = false,
    muted = true;
  const volume = (param, v, fade = 0.025) => param.setTargetAtTime(v, ctx.currentTime, fade);
  function load() {
    if (!loading)
      loading = fetch(Paint.media('audio/realm.mp3')).then((r) => {
        if (!r.ok) throw Error('audio');
        return r.arrayBuffer();
      });
    return loading;
  }
  // Share one download across taps. A rejected fetch or decode must release
  // both promises, since decodeAudioData also detaches the input buffer.
  function decodeBank(reconnected) {
    if (decoding || (!reconnected && performance.now() < retryAt)) return decoding;
    decoding = load()
      .then((a) => ctx.decodeAudioData(a))
      .then((buf) => {
        decoded = buf;
        ambience();
      })
      .catch(() => {
        loading = decoding = null;
        retryAt = performance.now() + 1500;
      });
    return decoding;
  }
  function init(reconnected = false) {
    if (failed) return;
    if (ctx) {
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      return decodeBank(reconnected);
    }
    const Engine = window.AudioContext || window.webkitAudioContext;
    if (!Engine) return;
    try {
      ctx = new Engine({ latencyHint: 'interactive' });
      bus = ctx.createDynamicsCompressor();
      bus.threshold.value = -11;
      bus.knee.value = 9;
      bus.ratio.value = 5;
      bus.attack.value = 0.005;
      bus.release.value = 0.15;
      bus.connect(ctx.destination);
      for (const key of ['music', 'fx', 'menu', 'ambient']) {
        const g = (groups[key] = ctx.createGain());
        g.gain.value = 0;
        g.connect(bus);
      }
      for (const name of ['dawn', 'siege']) {
        const audio = new Audio(Paint.media('audio/' + name + '.mp3'));
        audio.loop = true;
        audio.preload = 'auto';
        const source = ctx.createMediaElementSource(audio),
          fade = ctx.createGain();
        fade.gain.value = 0;
        source.connect(fade);
        fade.connect(groups.music);
        tracks[name] = { audio, fade, timer: 0 };
      }
      ctx.resume().catch(() => {});
      return decodeBank(reconnected);
    } catch {
      failed = true;
    }
  }
  // Start fetching the single shared effect bank independently of the first tap.
  load().catch(() => {
    loading = null;
  });
  function ambience() {
    if (!decoded || !settings) return;
    const marching = !muted && situation === 'army' && settings.fx && settings.volumes.ambient > 0;
    if (marching && !storm) {
      const [off, len] = clips.march;
      storm = ctx.createBufferSource();
      storm.buffer = decoded;
      storm.loop = true;
      storm.loopStart = off;
      storm.loopEnd = off + len;
      storm.connect(groups.ambient);
      storm.start(0, off);
    } else if (!marching && storm) {
      storm.stop();
      storm.disconnect();
      storm = null;
    }
  }
  function update(save, state) {
    if (state !== situation || document.hidden || save.muted || !save.fx) pending++;
    if (state === 'army' && situation !== 'army') recent.clear();
    if (state !== situation || document.hidden || save.muted || !save.fx || !save.volumes.fx)
      bossHit.owner = null;
    settings = save;
    situation = state;
    muted = document.hidden || save.muted;
    if (!bus || !groups.ambient) return;
    const paused = state === 'pause',
      music = save.music && !muted && !paused;
    for (const [key, group] of Object.entries(groups)) {
      const on = key === 'music' ? music : save.fx && !muted && (key === 'menu' || !paused);
      volume(group.gain, on ? save.volumes[key] / 100 : 0);
    }
    for (const v of voices)
      if (
        ((v.lane === 'test' || v.lane === 'testTail') && state !== 'mixer' && state !== 'menu') ||
        !save.volumes[v.group] ||
        (v.group === 'music' && !save.music) ||
        muted ||
        (paused && v.group !== 'menu') ||
        (!save.fx && v.group !== 'music') ||
        (state === 'menu' && v.group === 'fx') ||
        ((state === 'army' || state === 'menu') && v.group === 'music')
      )
        stop(v);
    const song =
      music && state !== 'end' && save.volumes.music > 0 ? (state === 'boss' ? 'siege' : 'dawn') : '';
    for (const [name, track] of Object.entries(tracks)) {
      const on = name === song;
      const target = on ? (name === 'siege' ? 0.52 : state === 'menu' ? 0.66 : 0.43) : 0;
      volume(track.fade.gain, target, song ? 0.18 : 0.04);
      clearTimeout(track.timer);
      if (on) {
        if (track.audio.paused) track.audio.play().catch(() => {});
      } else if (!song) track.audio.pause();
      else track.timer = setTimeout(() => track.audio.pause(), 850);
    }
    ambience();
  }
  // Preserve six slots for player feedback when dozens of units fall in one tick.
  // Removing stopped voices synchronously also lets the next audition start before
  // the browser posts the previous source's 'ended' event.
  function stop(v) {
    voices.delete(v);
    v.node.stop();
  }
  function stopPreview() {
    for (const v of voices) if (v.lane === 'test' || v.lane === 'testTail') stop(v);
  }
  // Buffer sources are single-use. The gain envelope and stereo panner can
  // be reused once 'ended' has detached them, even after an interrupted cue.
  const maxVoices = 22;
  // A tap has already committed the command. Its main cue can displace an
  // ordinary voice. Decorative tails still drop out under the 16-voice cap.
  const commands = new Set(['dawn', 'wall', 'parry', 'ship', 'drum', 'crest', 'ebb']);
  const gains = [],
    panners = [];
  function release(node, pool) {
    node.disconnect();
    if (pool.length < maxVoices) pool.push(node);
  }
  const stereo = (x) => Math.max(-0.75, Math.min(0.75, x * 0.62));
  function play(
    key,
    level = 0.4,
    pan = 0,
    cooldown = 0,
    lane = key,
    rate = 1,
    group = 'fx',
    priority = false,
    limit = Infinity,
    delay = 0,
    bend = 0,
    destination = pan,
    travel = Infinity,
    beats = 1,
  ) {
    if (
      muted ||
      !ctx ||
      !settings?.volumes[group] ||
      !(group === 'music' ? settings.music : settings.fx) ||
      (situation === 'pause' && group !== 'menu') ||
      !clips[key]
    )
      return;
    if (!decoded) {
      // Only replay the last gesture if it arrived before the first decode.
      // Never replay an old burst or a preview after navigating into a battle.
      if ((group === 'menu' || lane === 'test') && decoding && !failed) {
        const time = performance.now(),
          token = ++pending;
        decoding.then(() => {
          if (token === pending && decoded && performance.now() - time < 430)
            play(
              key,
              level,
              pan,
              cooldown,
              lane,
              rate,
              group,
              priority,
              limit,
              delay,
              bend,
              destination,
              travel,
              beats,
            );
        });
      }
      return;
    }
    const now = ctx.currentTime;
    if (cooldown > 0 && now - (recent.get(lane) ?? -10) < cooldown) return;
    if (lane === 'test') stopPreview();
    if (commands.has(lane)) priority = true;
    if (voices.size >= 16 && !priority) return;
    if (voices.size >= maxVoices) {
      // Keep warning cues and the outcome audible even during a crowded boss attack.
      for (const old of voices)
        if (!old.priority) {
          stop(old);
          break;
        }
      if (voices.size >= maxVoices) return;
    }
    if (cooldown > 0) recent.set(lane, now);
    const [offset, length, pitch = 1] = clips[key],
      node = ctx.createBufferSource(),
      gain = gains.pop() ?? ctx.createGain(),
      speed = pitch * rate,
      start = now + delay,
      sample = lane === 'test' && key === 'march',
      seconds = Math.min(length / speed, sample ? 1.3 : limit);
    node.buffer = decoded;
    node.playbackRate.value = speed;
    // Shape the transient on this voice, with no second sample, filter or timer.
    // Always bend below nominal pitch, so the read head cannot reach the next clip.
    if (bend && node.detune?.linearRampToValueAtTime) {
      node.detune.setValueAtTime(Math.min(0, -bend), start);
      node.detune.linearRampToValueAtTime(Math.min(0, bend), start + Math.min(0.165, seconds * 0.72));
    }
    // Some voices begin in the middle of a source clip. Fade both cut points,
    // keeping the envelope in wall-clock time even for slowed, upgraded shots.
    const amp = gain.gain;
    // A scheduled preview may have been stopped before its attack. Clear
    // both future ramps and the old base value before attaching a new source.
    amp.cancelScheduledValues?.(0);
    amp.value = 0;
    if (group !== 'music' && amp.linearRampToValueAtTime) {
      amp.setValueAtTime(0, start);
      amp.linearRampToValueAtTime(level, start + 0.003);
      // A returning crescent lands twice. Shrapnel rattles three times.
      // Shape the same voice, with all peaks below the initial transient.
      for (let i = 1; i < beats; i++) {
        const accent = start + (seconds * 0.77 * i) / beats;
        amp.linearRampToValueAtTime(level * 0.14, accent);
        amp.linearRampToValueAtTime(level * (1 - 0.09 * i), accent + 0.005);
      }
      amp.setValueAtTime(level, start + seconds - (sample ? 0.3 : Math.min(0.08, seconds * 0.4)));
      amp.linearRampToValueAtTime(0, start + seconds);
    } else amp.value = level;
    node.connect(gain);
    let pos;
    if ((pan || destination) && ctx.createStereoPanner) {
      pos = panners.pop() ?? ctx.createStereoPanner();
      pos.pan.cancelScheduledValues?.(0);
      pos.pan.value = stereo(pan);
      if (pan !== destination && pos.pan.linearRampToValueAtTime) {
        pos.pan.setValueAtTime(stereo(pan), start);
        pos.pan.linearRampToValueAtTime(stereo(destination), start + Math.min(seconds * 0.74, travel));
      }
      gain.connect(pos);
      pos.connect(groups[group]);
    } else gain.connect(groups[group]);
    const v = { node, group, lane, priority };
    voices.add(v);
    node.onended = () => {
      node.onended = null;
      voices.delete(v);
      node.disconnect();
      release(gain, gains);
      if (pos) release(pos, panners);
    };
    // The buffer source's duration is in source time (before playbackRate).
    node.start(start, offset, seconds * speed);
    // A downward bend can leave a silent tail after the envelope closes.
    if (bend && node.detune?.linearRampToValueAtTime) node.stop(start + seconds);
    return true;
  }
  const uiMap = {
    start: 'equip',
    retry: 'equip',
    advance: 'equip',
    home: 'close',
    close: 'close',
    resume: 'close',
    backup: 'open',
    map: 'open',
    load: 'open',
    pause: 'open',
    heroes: 'open',
    locked: 'locked',
    shop: 'coin',
    runes: 'halo',
    seals: 'forge',
    hearts: 'pick',
    banners: 'equip',
    account: 'open',
    inspect: 'tick',
    train: 'equip',
    returnKit: 'close',
    kitBack: 'close',
    kitFilter: 'tick',
    tier: 'halo',
    hand: 'equip',
    board: 'open',
    sync: 'open',
    prev: 'close',
    nextChapter: 'open',
    weapons: 'equip',
    treasury: 'coin',
    settings: 'open',
    forge: 'open',
    guide: 'open',
    ranks: 'open',
    accept: 'pick',
  };
  const uiRates = {
    start: 0.86,
    retry: 1.18,
    advance: 1.33,
    map: 0.81,
    heroes: 1.19,
    weapons: 1.12,
    shop: 1.38,
    settings: 1.28,
    ranks: 0.88,
    runes: 1.14,
    seals: 1.37,
    hearts: 1.32,
    inspect: 1.24,
    train: 1.38,
    returnKit: 0.79,
    kitBack: 1.57,
    board: 0.96,
    sync: 1.4,
    pause: 0.71,
    resume: 1.29,
    toggle: 0.77,
  };
  const upgrades = ['stun', 'bow', 'arrows', 'forge', 'halo'];
  // In World.engravings order. Each seal borrows from its mechanic
  // (beacon, brass bell, forge, tide, crane, airship...) in the same bank.
  // prettier-ignore
  const seals = [
    'close', 'sabre', 'cog', 'forge', 'prism', 'chain', 'reaper', 'tide',
    'arrows', 'eagle', 'tempest', 'zephyr', 'bell', 'ice', 'orbit', 'moon',
    'bow', 'bounce', 'anvil', 'umbra', 'daystar', 'halo', 'wing', 'comet',
    'nova', 'nacre', 'brine', 'folio', 'ember', 'falcon', 'sunwing', 'surftip',
    'moonwake', 'lotus', 'dreamblade', 'squall', 'volta', 'stun', 'caldera', 'mothlight',
    'timehammer', 'apiary', 'icehook', 'gearbow', 'sunlance', 'lotusfork', 'glassmaul', 'seaedge',
    'skyarc', 'starstaff', 'sunfire', 'gardenbow', 'amberaxe', 'crane', 'silkfan', 'airgun',
    'moorhook',
  ];
  const banners = ['close', 'oakstaff', 'flame', 'wolf'];
  const battleActions = new Set(['cast', 'wall', 'dawn', 'air', 'tide', 'sound', 'audition']);
  function ui(act, id) {
    // Successful combat commands have their own cues. A generic tap would
    // double every spell and would sound even on a missed command.
    if (battleActions.has(act)) return;
    if (situation === 'menu') {
      pending++;
      stopPreview();
      recent.delete('test');
    }
    // The Equip button can also be Back or lead to a confirmation.
    // Wait for the accepted selection, after cancelling any preview.
    if (act === 'equip') return;
    const index = Number.isInteger(id) && id >= 0 ? id : 0;
    if (act === 'equipHero' || act === 'equipWeapon') {
      const hero = act === 'equipHero';
      const key = hero ? heroSounds[index] : World.weapons[index]?.[6];
      if (!clips[key]) return;
      const rate = hero ? 0.94 * (calls[index] || 1) : 1.12;
      const gain = Math.min(0.42, (clips[key][3] || 0.23) * 1.85);
      const bend = hero ? 142 : contacts[World.material(key)][3];
      play(key, gain, 0, 0.08, 'equipped', rate, 'menu', true, hero ? 0.46 : 0.29, 0, bend);
      return;
    }
    let key = uiMap[act] || 'tick',
      rate = uiRates[act] || 1,
      pan = 0,
      bend = 0,
      length = 0.56;
    if (act === 'hand') {
      pan = index === 1 ? -0.78 : 0.78;
      rate = index === 1 ? 0.89 : 1.12;
      length = 0.24;
    } else if (act === 'soundHints') {
      key = 'bell';
      rate = index ? 1.24 : 0.88;
      bend = index ? 195 : -160;
      length = 0.26;
    } else if (act === 'movement') {
      key = 'bounce';
      rate = 0.82 + index * 0.18;
      bend = (index - 1) * 115;
      length = 0.22;
    } else if (act === 'tier') {
      rate = index ? 1.29 - index * 0.13 : 1.46;
      bend = index * 50;
      length = 0.36;
    } else if (act === 'pickLevel' || act === 'pickRecord') {
      // The map marks commanders and regional bosses at tens and hundreds.
      key = !index || index % 10 ? 'tick' : index % 100 ? 'equip' : 'horn';
      rate = key === 'horn' ? 1.3 : 1.09;
      length = 0.39;
    } else if (act === 'buy') {
      const progress = (settings.levels[index] || 0) / (World.upgrades[index]?.[3] || 1);
      key = upgrades[index] || 'forge';
      rate = 1.08 + 0.26 * progress;
      // The final upgrade rings out longer without adding another source.
      bend = progress >= 1 ? 390 : 95;
      length = progress >= 1 ? 0.73 : 0.35;
    } else if (act === 'relic') {
      // Relics are awarded in chapter order. Recall the defeated lord.
      const remove = id === -1;
      key = remove ? 'close' : regionCue(index);
      rate = remove ? 0.82 : 1.26 - index * 0.002;
      bend = remove ? -165 : 146;
      length = remove ? 0.27 : 0.42;
    } else if (
      act === 'inspectSeal' ||
      act === 'engraving' ||
      act === 'inspectBanner' ||
      act === 'setBanner'
    ) {
      const seal = act === 'inspectSeal' || act === 'engraving';
      const applied = act === 'engraving' || act === 'setBanner';
      key = (seal ? seals : banners)[index] || 'close';
      rate = applied ? 1.18 : 0.98;
      bend = !index ? -135 : applied ? 193 : -68;
      length = applied ? 0.42 : 0.24;
    } else if (act === 'inspectHeart' || act === 'heart' || act === 'inspectRune' || act === 'rune') {
      key = (act === 'heart' || act === 'inspectHeart' ? hearts : runes)[index] || 'close';
      rate = act === 'heart' || act === 'rune' ? 1.27 : 1;
      length = 0.37;
    } else if (act === 'inspect' || act === 'kitFilter') {
      rate *= 0.9 + (index % 5) * 0.08;
      length = 0.21;
    }
    const gain = key === 'tick' || key === 'open' ? 0.46 : key === 'horn' || key === 'flame' ? 0.2 : 0.34;
    // Confirmations must survive the 45 ms tap debounce from a preceding
    // inspection. Cap each confirmation to a single voice.
    const committed =
      act === 'relic' ||
      act === 'buy' ||
      act === 'engraving' ||
      act === 'setBanner' ||
      act === 'heart' ||
      act === 'rune';
    play(key, gain, pan, 0.045, committed ? 'applied' : 'ui', rate, 'menu', true, length, 0, bend);
  }
  // Short, material-specific contact distinct from the sustained launch sound.
  // Pitch follows the original projectile even if a gate has changed the weapon.
  const impactInterval = 0.17;
  // Launch contours in cents. Strings release upwards, heavy weapons fall,
  // and magical projectiles have a more pronounced glide at higher ranks.
  const contacts = {
    impact: ['impact', 0.21, 0.93, 74],
    pierce: ['equip', 0.17, 1.21, 52],
    bounce: ['bounce', 0.11, 0.81, 110],
    forge: ['forge', 0.16, 1.11, -56],
    ice: ['ice', 0.15, 1.38, 131],
    blast: ['rock', 0.17, 1.28, -186],
    chain: ['chain', 0.11, 1.52, 94],
    venom: ['venom', 0.2, 0.82, -85],
    stun: ['quake', 0.095, 0.91, -158],
    moon: ['moon', 0.19, 0.64, 101],
    halo: ['halo', 0.2, 1.25, 143],
    rift: ['rift', 0.11, 0.75, -128],
    flame: ['flame', 0.095, 1.46, -101],
    tide: ['tide', 0.15, 1.19, 82],
  };
  function tier(b) {
    return b.previewTier ?? World.effectTier(b.level.n, b.base);
  }
  function weight(b, t) {
    return 1 - t * 0.045 - ((b.base || 1) - 1) * 0.009;
  }
  // Cycle only through voices that actually sounded. Using the combat volley
  // index can repeat a single variant forever at high rates of fire.
  const variation = [1, 1.044, 0.958, 1.018, 0.981];
  const repeats = { shot: 0, impact: 0, death: 0 };
  function inflection(lane) {
    if (ctx.currentTime - (recent.get(lane) ?? -10) > 1.1) repeats[lane] = 0;
    return variation[repeats[lane]];
  }
  function advance(lane) {
    repeats[lane] = (repeats[lane] + 1) % variation.length;
  }
  function shot(key, b, test = false) {
    const [, length, pitch, gain] = clips[key];
    const heavy = length / pitch > 1,
      interval = test ? 0.15 : heavy ? 0.28 : 0.13;
    if (!test && (voices.size >= 16 || ctx.currentTime - (recent.get('shot') ?? -10) < interval)) return;
    const t = tier(b),
      bend = contacts[World.material(key)][3],
      // Combat has resolved the weapon's condition, counters, runes and
      // active spells. Saturate the effect so stacked bonuses stay audible.
      boost = Math.max(1, b.shotBoost || 1),
      charge = 1 - 1 / boost,
      rate = weight(b, t) * (test ? 1 : inflection('shot')) * (1 - 0.24 * charge);
    const played = play(
      key,
      gain * (test ? 1.65 : 1 + 0.22 * charge),
      b.x,
      interval,
      test ? 'test' : 'shot',
      rate,
      'fx',
      test,
      (heavy ? 0.48 : 0.31) + t * 0.065,
      0,
      bend * (1 + t * 0.23) * (1 + 0.9 * charge),
    );
    if (!test && played) advance('shot');
    return played;
  }
  // Impacts with a recognisable attack of their own use a short excerpt
  // from the existing bank. Other strikes share the material's transient.
  // Source, level, speed, pitch bend, optional number of accents.
  const strikes = {
    flame: ['flame', 0.13, 1.24, -183],
    foxfire: ['kitsune', 0.13, 1.29, 312],
    glacier: ['glacier', 0.16, 0.92, 178],
    prism: ['halo', 0.15, 1.18, 242],
    wing: ['pierce', 0.13, 1.42, 165],
    thorn: ['venom', 0.16, 0.95, -176],
    moon: ['moon', 0.2, 0.78, 162, 2],
    bounce: ['equip', 0.17, 0.98, 137],
    stun: ['stun', 0.18, 0.83, -310],
    mortar: ['rock', 0.2, 0.87, -276],
    cannon: ['impact', 0.22, 1.16, -142],
  };
  const shrapnel = ['break', 0.18, 1.6, -224, 3];
  const weakness = {
    glacier: ['break', 0.2, 1.71, -351],
    prism: ['ice', 0.19, 1.43, -271, 2],
    wing: ['eagle', 0.2, 1.45, 202],
  };
  function strikeVoice(p, key, bonus) {
    if (p.shrapnel) return shrapnel;
    if (bonus > 1 && weakness[key]) return weakness[key];
    return strikes[key] || contacts[hitMaterial(p, World.material(key))];
  }
  // Resolve effects from the projectile that landed, never the current weapon.
  // An empowered hit replaces the normal contact instead of stacking a new voice.
  function hitMaterial(p, fallback) {
    if (p.scorch) return 'flame';
    if (p.crush) return 'blast';
    if (p.honey || p.bind || p.aurora === 1 || p.aurora === 4) return 'ice';
    if (p.toll || p.blossom) return 'halo';
    if (p.surge || p.whirl || p.flood) return 'tide';
    if (p.hook) return 'forge';
    if (p.lunar) return 'moon';
    if (p.arc) return 'chain';
    if (p.gale || p.aurora === 3) return 'rift';
    if (p.aurora === 2) return 'venom';
    return fallback;
  }
  // Matches Combat.damage: only reduced damage makes the armour ring.
  const penetrating = new Set(['pierce', 'stun', 'lance', 'khopesh', 'trident']);
  function contact(key, b, u, voice, boost = 1, bonus = 1) {
    const test = !voice;
    const pitch = clips[key === 'foxfire' ? 'flame' : key]?.[2] ?? 1;
    const guarded = u.boss && u.hp > 0 && u.open <= 0;
    const [sound, gain, rate, bend, beats = 1] =
      (guarded ? null : voice) || strikes[key] || contacts[World.material(key)];
    const curve = strikes[key] ? bend : -Math.abs(bend);
    const t = tier(b),
      // A boss absorbs overflow once the open damage budget is gone.
      // Let the player hear the difference from a full-strength impact.
      blocked = guarded && u.reserve <= 0,
      armour = guarded || (u.type === 1 && !penetrating.has(key)),
      targetPitch = u.boss ? bossRate(b.level) * (enraged(u) ? 0.72 : 0.82) : (troops[u.type]?.[3] ?? 1),
      // A volley may land after the next shot or a weapon change. Use the
      // launch snapshot. A shield that absorbed it keeps its own response.
      force = blocked ? 0 : 1 - 1 / Math.max(1, boost),
      // Vulnerability is resolved against the target before its frost,
      // crystal or other status changes. Charge and weakness can coexist.
      weak = guarded ? 0 : 1 - 1 / Math.max(1, bonus),
      speed =
        rate * (0.65 + pitch * 0.35) * weight(b, t) * targetPitch * (1 - 0.19 * force) * (1 + 0.33 * weak),
      killed = u.hp <= 0;
    const played = play(
      blocked ? 'rock' : armour ? 'forge' : sound,
      (blocked ? 0.1 : armour ? 0.14 : gain) * (test ? 1.65 : killed ? 0.74 : 1),
      u.x,
      test ? 0 : impactInterval,
      test ? 'testTail' : 'impact',
      speed * (test ? 1 : inflection('impact')),
      'fx',
      test || !!u.boss,
      (killed ? 0.12 : 0.15) + 0.04 * t + 0.065 * force + 0.09 * weak,
      test ? 0.235 : 0,
      blocked ? -182 : armour ? -48 + 310 * weak : curve * (0.7 + 0.17 * t + 0.63 * force + 0.85 * weak),
      u.x,
      Infinity,
      armour ? 1 : beats,
    );
    if (!test && played) advance('impact');
  }
  // The early heroes share some calls. Give each a second, character-specific
  // attack (tiger claws, smith's hammer, frost, etc.). Later heroes inherit the
  // contact sound of their signature weapon.
  // prettier-ignore
  const accents = [
    'bow', 'forge', 'ice', 'break', 'tide', 'snarl', 'halo', 'rift',
    'thorn', 'pierce', 'blast', 'ice', 'venom', 'chain', 'horn', 'eagle',
    'sabre', 'anchor', 'bounce', 'moon', 'tick', 'bow', 'venom', 'pierce',
    'cannon', 'wing', 'halo', 'chain', 'ice', 'folio', 'flame', 'impact',
    'tide', 'stun', 'snarl', 'thorn', 'tick', 'forge', 'magma', 'moon',
  ];
  const calls = {
    12: 1.21,
    14: 0.84,
    15: 1.27,
    21: 0.78,
    23: 0.8,
    24: 0.81,
    25: 1.26,
    27: 1.18,
    29: 1.36,
    30: 1.31,
    33: 0.72,
    34: 0.72,
    38: 0.76,
  };
  // A curse follows the toughest survivor. The cast's existing accent
  // travels to the first target. Later transfers share one quiet voice.
  const curse = new WeakMap();
  function skill(b, test = false) {
    const h = b.hero,
      key = heroSounds[h],
      t = tier(b),
      tone = weight(b, t) * (calls[h] || 1),
      accent = accents[h] || World.material(key),
      gain = clips[key][3] ? Math.min(0.6, clips[key][3] * 2.85) : key === 'arrows' ? 0.64 : 0.35;
    const marked = !test && h === 34 && b.marked?.hp > 0 ? b.marked : null;
    if (marked) curse.set(b, { unit: marked, next: b.time + 0.5 });
    if (play(key, gain, b.x, 0.15, test ? 'test' : 'skill', tone * 0.9, 'fx', true, 1.75 + t * 0.08))
      play(
        accent,
        0.185,
        b.x * 0.52,
        0,
        test ? 'testTail' : 'skillTail',
        1.22 + t * 0.12,
        'fx',
        test,
        0.24 + 0.05 * t,
        0.068 + t * 0.025,
        marked ? (marked.boss ? -210 : 157) : 0,
        marked?.x ?? b.x * 0.52,
      );
  }
  function preview(kind, id, save, level = save.next, previewTier) {
    if (muted || !settings?.fx || !settings.volumes.fx || situation !== 'menu') return;
    if (!decoded) {
      if (decoding && !failed) {
        const token = ++pending;
        decoding.then(() => {
          if (token === pending && decoded) preview(kind, id, save, level, previewTier);
        });
      }
      return;
    }
    const power = level > save.next ? World.expedition(level).levels[0] : save.levels[0];
    const b = { x: 0, hero: id, volley: 1, level: { n: level }, base: 1 + power * 0.07, previewTier };
    if (kind === 'hero' && heroSounds[id]) skill(b, true);
    if (kind === 'weapon' && World.weapons[id]) {
      const key = World.weapons[id][6];
      if (shot(key, b, true)) contact(key, b, { x: 0, type: 0 });
    }
  }
  // World.troops order: death sample, gain, voice pitch, body contact pitch, death glide.
  const troops = [
    ['grunt', 0.11, 1, 1, -87],
    ['break', 0.23, 1.1, 1.15, -63],
    ['snarl', 0.13, 1.34, 1.13, 106],
    ['snarl', 0.125, 0.75, 0.92, -164],
    ['wolf', 0.125, 1.09, 1.19, 174],
    ['grunt', 0.12, 0.68, 0.79, -190],
    ['grunt', 0.11, 1.36, 0.96, 95],
    ['rock', 0.17, 1.25, 1.06, -136],
    ['roar', 0.15, 0.77, 0.66, -218],
  ];
  // Distinct contact timbres at the squad line, in World.troops order.
  // The damage response (hurt, block or plate) has a separate cooldown.
  const breaches = [
    ['impact', 0.29], // fist
    ['forge', 0.29], // shield
    ['pierce', 0.23], // arrowhead
    ['rift', 0.18], // spell
    ['fang', 0.23], // claws
    ['quake', 0.25], // hammer
    ['stun', 0.19], // twin axes
    ['blast', 0.23], // charge
    ['rock', 0.29], // boulder
  ];
  // Combat.fire emits immediately after appending the shot. Read its launch
  // and target while the pooled projectile is still owned by this attack.
  const allies = {
    mage: ['chain', 0.098, 1.15, 176, 0],
    eagle: ['eagle', 0.065, 1.37, 214, 0.04],
    dwarf: ['blast', 0.12, 0.84, -175, 0.08],
    turret: ['cannon', 0.125, 0.98, -212, 0],
    echo: ['prism', 0.115, 1.03, -125, 0.03],
    foxfire: ['kitsune', 0.115, 0.89, 276, 0],
    bounce: ['eagle', 0.095, 1.62, -225, 0],
  };
  function escort(origin, b) {
    if (voices.size >= 16) return;
    const p = b.shots?.at(-1);
    const start = p?.startX ?? (origin === 'echo' ? b.anchorX : b.x) ?? 0;
    const target = p?.u?.x ?? start;
    const [key, gain, speed, bend, delay] = allies[origin];
    const t = tier(b);
    // Reinforcements deepen an existing attack. Echo and turret are effects,
    // not unit counts. Keep the audible sweep within the projectile flight.
    const flank = origin === 'foxfire' || origin === 'bounce';
    // Opposite edges have independent cooldowns. Slightly offset the pitches
    // so the two simultaneous samples do not collapse into one central voice.
    // At the movement limit both falcons can launch on the same half
    // of the field. Classify them relative to the hero, not the bridge.
    const left = start < (b.x ?? 0);
    const lane = flank ? (left ? 'flankLeft' : 'flankRight') : origin;
    const sidePitch = flank ? (left ? 0.94 : 1.06) : 1;
    const size = flank || origin === 'echo' || origin === 'turret' ? 1 : Math.max(1, b[origin] || 1);
    const mass = 1 - 1 / Math.sqrt(size);
    const stagger = p?.max ? Math.min(delay, p.max * 0.22) : delay;
    // Align the panner, leaving the full attack audible on very short flights.
    const travel = p?.max ? p.max - stagger : Infinity;
    // Two turret mounts fire simultaneously. Let the first carry the
    // salvo and share its cooldown with the second, independent of dwarves.
    play(
      key,
      gain,
      start,
      flank ? 0.48 : 1.3,
      lane,
      speed * sidePitch * weight(b, t) * (1 - 0.24 * mass),
      'fx',
      false,
      0.3 + t * 0.026,
      stagger,
      bend * (1 + t * 0.14 + 0.8 * mass),
      target,
      travel,
    );
  }
  // Combat.charge runs immediately before the shot. Each side charges
  // independently. The third hit changes the number, and only a penalty
  // can turn into +1. Never tie the reward to an audible weapon launch:
  // fast weapons skip some launches while still powering their gate.
  function gatePulse(b) {
    if (Math.abs(b.x) < 0.11) return;
    const o = b.gate.options[b.x < 0 ? 0 : 1];
    if (o.kind !== 'add' && o.kind !== 'drain') return;
    const pan = b.x < 0 ? -0.61 : 0.61;
    const penalty = o.kind === 'drain';
    const rank = tier(b);
    const pitch = weight(b, rank);
    if (o.charge) {
      // Only a quiet click while loading. At high speed, keep the mix
      // clear for completions and warnings instead of ticking every shot.
      if (voices.size >= 12 || ctx.currentTime - (recent.get('charged') ?? -10) < 0.15) return;
      const rate = (penalty ? 0.68 : 0.92) + 0.19 * o.charge;
      const bend = (penalty ? -1 : 1) * (72 + rank * 18);
      play('tick', 0.17, pan, 0.15, 'loading', rate * pitch, 'fx', false, 0.14, 0, bend);
    } else if (!penalty && o.v === 1) {
      play('halo', 0.26, pan, 0.42, 'converted', 1.29 * pitch, 'fx', true, 0.38, 0, 326 + rank * 42);
    } else {
      const rate = penalty ? 1.28 - Math.min(20, o.v) * 0.024 : 1.13 + Math.min(28, o.v) * 0.021;
      play(
        penalty ? 'forge' : 'pick',
        0.2,
        pan,
        0.22,
        'charged',
        rate * pitch,
        'fx',
        false,
        0.23 + rank * 0.017,
        0,
        (penalty ? -112 : 149) * (1 + rank * 0.16),
      );
    }
  }
  // Source, pitch bend, duration, accents on one voice. A single pickup,
  // a multiplier and a hundredfold rally are recognisable even in mono.
  const gates = {
    weapon: ['equip', 74, 0.76],
    drain: ['break', -218, 0.58],
    guard: ['forge', -152, 0.49],
    mage: ['ice', 205, 0.67, 2],
    dwarf: ['pierce', -112, 0.52, 3],
    eagle: ['eagle', 184, 0.76],
    ward: ['stun', -89, 0.65],
    rain: ['arrows', -115, 0.76],
    speed: ['bounce', 227, 0.44, 3],
    heal: ['halo', 268, 0.46],
    power: ['chain', 121, 0.59, 2],
    add: ['pick', 74, 0.53],
    mul: ['pick', 175, 0.69, 2],
  };
  const hundredfold = ['arrows', 284, 1.48, 3];
  // Source, level, speed, pitch bend, duration, accents. The sand field can
  // collect an entire row on one tick. Keep one voice per reward family,
  // so a recruit never masks healing and the gate remains independent.
  const loot = {
    coin: ['coin', 0.32, 1, 89, 0.52, 2],
    heal: ['halo', 0.21, 1.14, 312, 0.41, 1],
    mage: ['ice', 0.2, 1.29, 176, 0.33, 2],
    eagle: ['eagle', 0.11, 1.37, 238, 0.38, 1],
    guard: ['forge', 0.2, 1.09, -193, 0.32, 1],
    dwarf: ['pierce', 0.2, 1.23, -116, 0.35, 3],
  };
  function collectLoot(kind, x, b) {
    const [key, gain, rate, bend, length, beats] = loot[kind];
    const rank = tier(b);
    const lane = kind === 'coin' ? 'coin' : kind === 'heal' ? 'potion' : 'drop';
    play(
      key,
      gain,
      x,
      kind === 'coin' ? 0.28 : 0.36,
      lane,
      rate * weight(b, rank),
      'fx',
      false,
      length + rank * 0.024,
      0,
      bend * (1 + rank * 0.16),
      b.x,
      0.26,
      beats,
    );
  }
  function pickup(v, b) {
    if (Number.isFinite(v.x) && loot[v.kind]) return collectLoot(v.kind, v.x, b);
    // A crossing still has its original option. Start at its painted centre.
    // Keep paired rewards on opposite sides for the entire staggered cue.
    const options = b.gate?.options;
    const side = options?.[0] === v ? -1 : options?.[1] === v ? 1 : 0;
    const pair = side && b.gate.paired && b.atUnion();
    const right = pair && side > 0;
    const lane = right ? 'pairRight' : 'gate';
    const pan = side ? side * (pair ? 0.6 : 0.49) : b.x;
    const weapon = v.kind === 'weapon' && World.weapons[v.v]?.[6];
    const hundred = v.kind === 'mul' && v.v === 100;
    const profile = hundred ? hundredfold : gates[v.kind];
    if (!profile) return;
    const [clip, glide, duration, beats] = profile;
    const key = weapon || clip;
    const bend = weapon ? contacts[World.material(key)][3] : glide;
    const rank = tier(b);
    let rate = 1;
    if (v.kind === 'mul') rate = hundred ? 0.82 : 1.1 + v.v * 0.075;
    if (v.kind === 'add') rate = 0.92 + v.v * 0.018;
    if (v.kind === 'drain') rate = 1 - v.v * 0.016;
    if (v.kind === 'guard' || v.kind === 'mage' || v.kind === 'eagle' || v.kind === 'dwarf')
      rate = 0.86 + 0.105 * Math.min(v.v, 4);
    if (v.kind === 'ward') rate = v.v >= 12 ? 0.8 : 1.04;
    const gain = weapon ? clips[weapon][3] * 1.5 : key === 'eagle' ? 0.18 : 0.34;
    play(
      key,
      gain * (pair ? 0.78 : 1),
      pan,
      0.14,
      lane,
      rate * weight(b, rank),
      'fx',
      true,
      duration + rank * 0.025,
      right ? 0.095 : 0,
      bend * (1 + rank * 0.16),
      pair ? pan : b.x,
      0.22,
      beats,
    );
  }
  const runes = ['', 'tide', 'flame', 'halo', 'arrows', 'stun', 'chain'];
  const hearts = ['', 'tide', 'forge', 'arrows', 'pick'];
  // One cue per regional wave. Individual danger lanes use a separate warning.
  // Chapters 10–31 in World.stage. Later waves match their armoury entries.
  // prettier-ignore
  const hazards = [
    'tide', 'rock', 'sun', 'comet', 'thorn', 'prism', 'stun', 'ice', 'rift', 'chain',
    'magma', 'halo', 'kitsune', 'brine', 'dragonfire', 'wing', 'chrono', 'glacier', 'briar', 'orbit',
    'tide', 'cannon',
  ];
  const masks = ['magma', 'rift', 'wing', 'chain', 'moon', 'forge', 'flame',
    'halo', 'venom', 'orbit', 'sun', 'glacier', 'dragonfire'];
  const guards = ['grunt', 'wolf', 'rock'];
  const chiefs = ['roar', 'rift', 'flame', 'break'];
  const lords = ['roar', 'thorn', 'tide', 'venom', 'rock', 'rift', 'ice', 'break', 'flame', 'moon'];
  function regionCue(chapter) {
    if (chapter < 10) return lords[chapter];
    if (chapter < 32) return hazards[chapter - 10];
    return World.weapons[chapter + 2]?.[6] || 'roar';
  }
  function bossCue(level) {
    if (level.foe?.mask >= 0) return masks[level.foe.mask];
    // Shadows echo the sound of their hero's signature weapon.
    if (level.foe?.echo >= 0) return World.weapons[level.foe.echo + 8][6];
    if (level.tier === 1) return guards[level.n % 3];
    if (level.tier === 2) return chiefs[level.bossSprite - 12];
    return regionCue(level.chapter);
  }
  function enraged(boss) {
    return boss.hp < boss.max * 0.48;
  }
  function bossRate(level) {
    if (level.foe?.mask >= 0) return 1.06 - level.foe.mask * 0.019;
    if (level.foe?.echo >= 0) return 1.04 - level.foe.echo * 0.002;
    // Differentiate the three ranks even when two chapters share a portrait.
    return 1.13 - level.tier * 0.085 - level.bossSprite * 0.008 - level.chapter * 0.00055;
  }
  // A frame can contain several physics steps. Snapshot the last boss hit
  // before armour regenerates and Combat returns the projectile to its pool.
  const bossHit = { boss: true, owner: null };
  const reminders = new WeakMap();
  const warned = new WeakSet();
  function cues(b, enabled = settings?.tips) {
    if (
      !decoded ||
      !settings?.fx ||
      !settings.volumes.fx ||
      muted ||
      (situation !== 'army' && situation !== 'boss') ||
      b.status !== 'battle'
    ) {
      bossHit.owner = null;
      return;
    }
    if (bossHit.owner === b) contact(bossHit.key, b, bossHit, bossHit.voice, bossHit.boost, bossHit.bonus);
    bossHit.owner = null;
    if (!enabled) return;
    // Use the simulation's input windows, not wall-clock timers. A paused
    // run keeps its latches, a new practice battle gets its own set.
    let marks = reminders.get(b);
    if (!marks) {
      marks = {
        drum: -1,
        tide: -1,
        parry: null,
        target: false,
        next: 0,
        beacon: null,
        ship: -1,
        fieldNext: 0,
      };
      reminders.set(b, marks);
    }
    let urgent = false,
      imminent = null,
      bossAttack = false;
    for (const a of b.threats) {
      if (a.source && a.source === b.boss) bossAttack = true;
      if (a.life < 1.1) urgent = true;
      if (a.life <= 0.61 && Math.abs(a.x - b.x) < a.radius && (!imminent || a.life < imminent.life))
        imminent = a;
    }
    if (!bossAttack) marks.target = false;
    if (!b.drumLife) marks.drum = -1;
    if (!b.tideLife) marks.tide = -1;
    if (marks.next > b.time) return;
    if (imminent && b.parryWindow()) {
      if (marks.parry !== imminent && imminent.life > 0.09) {
        marks.parry = imminent;
        marks.next = b.time + 0.45;
        play('forge', 0.31, b.x, 0, 'parryNow', 1.68, 'fx', true, 0.22, 0, 180);
      }
    } else if (bossAttack && b.canDawn() && b.interruptWindow() && Math.abs(b.x - b.boss.x) <= b.dawnWidth) {
      if (!marks.target && (!imminent || imminent.life > 0.15)) {
        marks.target = true;
        marks.next = b.time + 0.42;
        play('sun', 0.24, b.boss.x, 0, 'interruptNow', 1.42, 'fx', true, 0.32, 0, 265);
      }
    } else if (imminent && imminent.life > 0.24 && !b.canWall() && !warned.has(imminent)) {
      // Moving into an already announced lane can bypass the initial warning.
      warned.add(imminent);
      if (play('warning', 0.15, imminent.x, 0.76, 'danger', 1.52, 'fx', true, 0.23, 0, -166))
        marks.next = b.time + 0.28;
    } else if (!urgent && b.drumLife > 0 && b.inTime() && marks.drum !== b.gateIndex) {
      marks.drum = b.gateIndex;
      marks.fieldNext = b.time + 0.3;
      play('impact', 0.29, 0, 0, 'drumNow', 1.35, 'fx', true, 0.18, 0, 110);
    } else if (!urgent && b.tideLife > 0.15 && b.fullTide() && marks.tide !== b.gateIndex) {
      marks.tide = b.gateIndex;
      marks.fieldNext = b.time + 0.35;
      play('tide', 0.26, 0, 0, 'tideNow', 1.42, 'fx', true, 0.32, 0, 234);
    } else if (!urgent && b.time >= marks.fieldNext) {
      // Only announce actionable windows. Flight numbers are scheduled in
      // game time. A second crossing during the same sortie stays silent.
      // An incoming warning can still pre-empt either hint on the next tick.
      if (
        b.airLife > 0.18 &&
        b.boss?.hp > 0 &&
        marks.ship !== b.nextFlight &&
        Math.abs(b.airX - b.boss.x) <= b.airRadius
      ) {
        marks.ship = b.nextFlight;
        marks.fieldNext = b.time + 0.38;
        play('moorhook', 0.27, b.airX, 0, 'shipNow', 1.86, 'fx', true, 0.23, 0, 298, b.boss.x);
      } else if (b.beacon && marks.beacon !== b.beacon && b.beacon.life <= 2.4 && b.beacon.life >= 0.4) {
        marks.beacon = b.beacon;
        marks.fieldNext = b.time + 0.35;
        play('bell', 0.21, b.beacon.x, 0, 'beaconNow', 0.89, 'fx', true, 0.27, 0, 221);
      } else if (b.curse > 0 && b.marked?.hp > 0) {
        const previous = curse.get(b);
        const unit = b.marked;
        if (previous?.unit === unit || previous?.next > b.time || voices.size >= 13) return;
        const pitch = unit.boss ? bossRate(b.level) : (troops[unit.type]?.[3] ?? 1);
        if (
          play(
            'raven',
            0.2,
            previous?.unit.x ?? b.x,
            0,
            'mark',
            pitch * weight(b, tier(b)),
            'fx',
            false,
            0.31,
            0,
            unit.boss ? -210 : 157,
            unit.x,
          )
        ) {
          curse.set(b, { unit, next: b.time + 0.75 });
          marks.fieldNext = b.time + 0.32;
        }
      }
    }
  }
  // The six final sets of heroes each have four signature weapons.
  // Continuous spells already calculate their bonus and target positions.
  // Use those values to guide the next move, even if a gate swapped weapons.
  function spell(h, b) {
    const key = World.weapons[h + 8][6];
    const hits = b.spellHits || 0;
    const final = b.spellLife === 0;
    const bonus = Math.min(6, b.sigilBonus || 0);
    const rank = tier(b);
    let start = b.x,
      end = b.x;
    if (h === 97 || h === 110) end = -b.x; // mirrored blades
    if (h === 98 || h === 101 || h === 102 || h === 109 || h === 111 || (h === 106 && hits > 3))
      start = end = b.sigilX ?? b.x;
    if (h === 104) start = end = (b.scales || 0) * 0.6;
    if (h === 105 || h === 115 || h === 117) start = b.sigilX ?? b.x;
    if (h === 116 && b.sigilWidth * b.x < 0) start = b.sigilWidth;
    if (h === 119) {
      // The two stars sweep symmetrically. Cross the whole band in one voice.
      end = b.sigilWidth || 0;
      start = -end;
    }
    const bend = contacts[World.material(key)][3];
    play(
      key,
      0.29 + 0.013 * bonus,
      start,
      0.2,
      'spell',
      weight(b, rank) * (1.02 + 0.04 * bonus) * (final ? 0.86 : 1),
      'fx',
      final,
      (final ? 0.48 : 0.31) + 0.04 * rank,
      0,
      bend * (1 + 0.14 * bonus + 0.1 * rank),
      end,
    );
  }
  // World.defenceKind order. Each contact owns a single voice, including
  // a successful parry over the lower boom of the wall that triggered it.
  // Clip, level, speed, glide, cooldown lane, cooldown and mix priority.
  const defences = [
    ['stun', 0.19, 1.2, -178, 'block', 0.6, false],
    ['rift', 0.17, 0.89, 228, 'block', 0.6, false],
    ['forge', 0.29, 1.24, 132, 'plate', 0.24, false],
    ['ice', 0.39, 1.38, -284, 'lastPlate', 0.24, true],
    ['rock', 0.23, 1.08, -136, 'hurt', 0.35, true],
    ['break', 0.44, 0.82, -325, 'critical', 0.35, true],
    ['chain', 0.29, 0.97, 352, 'parry', 0.5, true],
    ['quake', 0.24, 1.24, -218, 'wall', 0.7, true],
    ['equip', 0.23, 1.46, 206, 'wallReady', 0.5, false],
  ];
  function defence(event, b) {
    // At zero health the fall replaces this reaction. A resurrection has
    // already restored health by the time the damage event reaches us.
    if (event === 'hurt' && b.hp === 0) return;
    const kind = World.defenceKind(event, b);
    const [key, gain, speed, bend, lane, cooldown, priority] = defences[kind];
    const rank = tier(b);
    // Take the weapon held at contact, not a projectile already in flight.
    // Its material colours the leading edge, its launch pitch the resonance.
    const weapon = World.weapons[b.weapon ?? 0][6];
    const contact = contacts[World.material(weapon)];
    const resonance = 1 + (clips[weapon][2] - 1) * 0.13;
    let rate = speed;
    if (lane === 'plate') rate -= Math.min(6, b.plates) * 0.055;
    if (event === 'hurt') rate -= Math.min(6, b.guard || 0) * 0.016;
    play(
      key,
      gain,
      b.x,
      cooldown,
      lane,
      rate * weight(b, rank) * resonance,
      'fx',
      priority,
      World.defenceDurations[kind],
      0,
      bend * (1 + rank * 0.16) + contact[3] * 0.59,
      b.x,
      Infinity,
      World.defenceBeats[kind],
    );
  }
  function battle(k, v, b) {
    if (!decoded || !settings?.fx || !settings.volumes.fx || muted || situation === 'pause') return;
    const x = b.x,
      lane = Number.isFinite(v) ? v : x;
    switch (k) {
      case 'dawnReady':
        play('equip', 0.22, x, 0.9, 'dawnReady', 1.25);
        break;
      case 'dawn':
        play('arrows', 0.42, lane, 0.4, 'dawn', 1.25);
        play('sun', 0.25, lane, 0.4, 'ray', 0.75);
        break;
      case 'copy':
        play('folio', 0.32, x, 0.6, 'copy', 0.83);
        break;
      case 'gem':
        play(hearts[v], 0.39, x, 0.24, 'gem', 1.18, 'fx', true);
        break;
      case 'rewind':
        play('ice', 0.27, x, 0.34, 'rewind', 1.18);
        break;
      case 'meteor':
        play(
          'blast',
          0.22,
          v.x,
          0.3,
          'meteor',
          0.98 * weight(b, tier(b)) * (v.boss ? 0.84 : 1),
          'fx',
          false,
          0.59,
          0,
          -207,
        );
        break;
      case 'slash': {
        // The sword crosses the bridge only when the hero switches sides.
        const remaining = b.slashes ?? 3;
        play(
          'jade',
          0.31,
          -x,
          0.16,
          'slash',
          (1.18 - 0.12 * remaining) * weight(b, tier(b)),
          'fx',
          remaining === 0,
          0.26,
          0,
          remaining === 0 ? -263 : 183,
          x,
        );
        break;
      }
      case 'starlight': {
        const stars = b.stars ?? 6;
        play(
          'halo',
          0.19,
          v.x,
          0.36,
          'astral',
          (1.51 - 0.07 * stars) * weight(b, tier(b)),
          'fx',
          stars === 0,
          0.28,
          0,
          stars === 0 ? -195 : 144,
          x,
        );
        break;
      }
      case 'arrival':
        play(
          'halo',
          0.31,
          b.airX ?? x,
          0.1,
          'arrival',
          1.25,
          'fx',
          true,
          0.34,
          0,
          166,
          (b.airX ?? x) + (b.airDirection || 0) * 0.1,
        );
        break;
      case 'airStrike': {
        // Use the event's hit count even if the ship has already left the
        // field. The command carries its result when the tail is culled.
        const hits = Number.isFinite(v) ? v : b.airHits || 0;
        const weight = Math.min(10, hits);
        play(
          'airgun',
          0.43,
          b.airX ?? x,
          0.18,
          'ship',
          hits ? 0.72 - weight * 0.018 : 0.92,
          'fx',
          true,
          0.66,
          0,
          hits ? -96 - 11 * weight : 85,
        );
        play(
          hits ? 'trident' : 'rift',
          0.33,
          b.airX ?? x,
          0.13,
          'skyFire',
          1.07 - weight * 0.032,
          'fx',
          false,
          0.52,
          0.055,
          hits ? -168 : 192,
        );
        break;
      }
      case 'cargo':
        play(
          'moorhook',
          0.31,
          b.airX ?? x,
          0.1,
          'cargo',
          1.45 - (Number.isFinite(v) ? v * 0.045 : 0),
          'fx',
          true,
          0.48,
          0,
          -115,
          b.airDirection ? x : (b.airX ?? x),
        );
        break;

      case 'skyCast':
      case 'paperCast':
      case 'bloomCast':
      case 'plumeCast':
      case 'galeCast':
      case 'prismCast':
        spell(v, b);
        break;
      case 'paper':
        // Combat has moved the next crane. Lead the player towards it.
        play('silkfan', 0.32, x, 0.08, 'paper', 0.94 + v * 0.19, 'fx', false, 0.41, 0, 172, b.craneX ?? x);
        break;
      case 'flock':
        play('kingsbow', 0.42, x, 0.12, 'flock', 0.82);
        play('halo', 0.37, x, 0.09, 'paper', 1.64);
        break;

      case 'sprout':
        play('gardenbow', 0.33, b.seedX ?? x, 0.1, 'sprout', 1.08, 'fx', false, 0.35, 0, 160);
        break;
      case 'awaken':
        play('oakstaff', 0.38, b.seedX ?? x, 0.12, 'wood', 0.82, 'fx', false, 0.59, 0, -184);
        play('halo', 0.27, b.seedX ?? x, 0.1, 'roots', 1.48, 'fx', false, 0.3, 0.075, 115, x);
        break;

      case 'plumeCatch':
        play('wing', 0.29, b.plumeX ?? x, 0.1, 'quill', 1.27, 'fx', false, 0.37, 0, 183, 0);
        break;
      case 'plumeGuard':
        play('starstaff', 0.55, x, 0.14, 'quill', 0.85);
        play('halo', 0.26, x, 0.1, 'aegis', 1.22);
        break;
      case 'plumeFire':
        play('sunwing', 0.4, x, 0.13, 'quill', 0.83);
        play('daybreak', 0.44, x, 0.12, 'flare', 1.28);
        break;

      case 'galeReady':
        play('halo', 0.24, -0.66 * lane, 0.12, 'breeze', 0.73);
        break;
      case 'gale':
        play('daybreak', 0.42, x, 0.13, 'gust', 1.43);
        play('halo', 0.3, x, 0.11, 'breeze', 1.1);
        break;

      case 'facet':
        play(
          v < 0 ? 'forge' : v > 0 ? 'arrows' : 'halo',
          0.28,
          0.64 * v,
          0.07,
          'glass',
          1.12 + v * 0.17,
          'fx',
          false,
          0.33,
          0,
          155,
        );
        break;
      case 'spectrum':
        play('daybreak', 0.49, x, 0.1, 'sol', 1.23);
        play('halo', 0.3, x, 0.09, 'glass', 1.65);
        break;

      case 'sunFocus':
        play('daybreak', 0.44, lane, 0.1, 'sol', 1.05);
        play('gearbow', 0.35, lane, 0.12, 'accent', 0.8);
        break;
      case 'sunFrost':
        play('icehook', 0.46, lane, 0.1, 'sol', 1.24);
        play('halo', 0.4, lane, 0.1, 'accent', 1.47);
        break;
      case 'petalArc':
      case 'clockFire':
      case 'sporeNet':
      case 'crownRay':
        play(
          { petalArc: 'petalblade', clockFire: 'gearbow', sporeNet: 'mycoscythe', crownRay: 'sunlance' }[k],
          0.4,
          lane,
          0.2,
          'spell',
          0.86,
        );
        break;
      case 'chime':
        play('halo', 0.4, lane, 0.1, 'chime', 0.95);
        break;
      case 'peal':
        play('daybreak', 0.44, lane, 0.1, 'chime', 1.22);
        play('halo', 0.35, lane, 0.12, 'accent', 1.45);
        break;
      case 'hivePulse':
      case 'icePull':
      case 'fracture':
      case 'broadside':
        play(
          { hivePulse: 'apiary', icePull: 'icehook', fracture: 'rubyaxe', broadside: 'ghostedge' }[k],
          0.4,
          lane,
          0.2,
          'spell',
          0.86,
        );
        break;
      case 'trace':
        play('halo', 0.31, lane, 0.14, 'trace', 0.84);
        break;
      case 'reclaim':
        play('daybreak', 0.41, lane, 0.14, 'trace', 1.31);
        play('stun', 0.3, lane, 0.14, 'accent', 1.14);
        break;
      case 'gust':
      case 'mapleCut':
      case 'swarm':
      case 'turnGlass':
        play(
          { gust: 'skyfoil', mapleCut: 'maple', swarm: 'mothlight', turnGlass: 'timehammer' }[k],
          0.34,
          x,
          0.18,
          'spell',
          1.12,
        );
        break;
      case 'drumReady':
        play('stun', 0.28, x, 0.14, 'drumReady', 0.72, 'fx', false, 0.49, 0, -117);
        break;
      case 'downbeat':
        play('caldera', 0.5, x, 0.14, 'drum', 0.72);
        play('halo', 0.34, x, 0.14, 'accent', 1.42);
        break;
      case 'drum':
        play('stun', 0.41, x, 0.14, 'drum', 0.87);
        break;
      case 'assault':
        play('zephyr', 0.43, x, 0.14, 'seal', 0.94);
        break;
      case 'refuge':
        play('halo', 0.48, x, 0.12, 'seal', 1.22);
        break;
      case 'discharge':
        play('volta', 0.45, x, 0.26, 'arc', 0.82);
        break;
      case 'thread':
        play('pick', 0.3, b.thread?.x ?? x, 0.25, 'thread', 1.18);
        break;
      case 'loop':
        play('lotus', 0.53, b.loopX ?? x, 0.12, 'return', 1.16);
        play('halo', 0.4, b.loopX ?? x, 0.1, 'threadEnd', 1.38);
        break;
      case 'unwind':
        play('cog', 0.48, x, 0.12, 'reverse', 0.61);
        break;
      case 'tideReady':
        play('pick', 0.3, x, 0.25, 'tideReady', 0.76, 'fx', false, 0.38, 0, 100);
        break;
      case 'tide':
        play('moonwake', 0.54, x, 0.12, 'crest', 0.69);
        play('halo', 0.4, x, 0.1, 'crests', 1.42);
        break;
      case 'ebb':
        play('cutlass', 0.46, x, 0.12, 'ebb', 0.68);
        break;
      case 'perch':
        play('falcon', 0.26, x, 0.25, 'perch', 1.33, 'fx', false, 0.46, 0, 118, 0);
        break;
      case 'soar':
        play('eagle', 0.25, 0, 0.12, 'soar', 0.98, 'fx', false, 0.7, 0, 120);
        play('halo', 0.34, x, 0.1, 'wings', 1.22);
        break;
      case 'lantern':
        play(
          v < 0 ? 'stun' : v > 0 ? 'halo' : 'sun',
          0.27,
          0.56 * lane,
          0.1,
          'lantern',
          v < 0 ? 0.93 : 1.24,
          'fx',
          false,
          0.44,
          0,
          v === 0 ? 240 : 95,
        );
        break;
      case 'pearl':
        play(
          v === 2 ? 'brine' : 'nacre',
          0.34,
          b.pearlX ?? x,
          0,
          'pearl',
          v === 2 ? 1.34 : 1.09,
          'fx',
          false,
          0.43,
          0,
          168,
          v === 1 ? (b.pearl?.x ?? x) : (b.pearlX ?? x),
        );
        break;
      case 'starCatch':
        play('bell', 0.43, v, 0.5, 'catch', 1.42);
        play('halo', 0.34, v, 0.5, 'sparkle', 1.96);
        break;
      case 'union':
        play('bell', 0.26, 0, 0.5, 'union', 1.14, 'fx', false, 0.56, 0.18);
        // Both rewards have already sounded in their own lanes.
        break;
      case 'forged':
        play('anvil', 0.56, lane, 0.5, 'forged', 0.84);
        break;
      case 'crossbolt':
        play('squall', 0.43, v, 0.4, 'crossbolt', 0.88);
        break;
      case 'twin':
        play('orbit', 0.46, v, 0.5, 'twin', 1.64);
        play('halo', 0.31, x, 0.5, 'twinecho', 0.91);
        break;
      case 'pounce':
        play('chakram', 0.43, x, 0.52, 'pounce', 0.72);
        break;
      case 'ruby':
        play('shamshir', 0.36, x, 0.42, 'ruby', 0.83);
        break;
      case 'starcatch':
        play('bell', 0.32, x, 0.42, 'starcatch', 1.78);
        break;
      case 'toll':
        play(
          'bell',
          0.4,
          x,
          0.52,
          'toll',
          (1 + v * 0.19) * weight(b, tier(b)),
          'fx',
          v === 0,
          0.73,
          0,
          v === 0 ? -159 : 112,
        );
        break;
      case 'sunbeam': {
        // Returning inside the actual gate grants healing on each pulse.
        const inside = Math.abs(v - x) <= 0.34;
        const final = b.rays === 0;
        play(
          inside ? 'daystar' : 'sun',
          0.22,
          v,
          0.68,
          'dawnlight',
          (inside ? 1.4 : 1.04) * weight(b, tier(b)) * (final ? 0.79 : 1),
          'fx',
          final,
          final ? 0.48 : 0.31,
          0,
          inside ? 245 : -144,
        );
        break;
      }
      case 'interrupt':
        play('break', 0.41, v.x, 0.42, 'interrupt', bossRate(b.level), 'fx', true, 0.64, 0, -250);
        play('halo', 0.29, v.x, 0.42, 'shatter', 1.33, 'fx', false, 0.36, 0.08, 180, x);
        break;
      case 'crystal':
        play('halo', 0.22, v, 0.32, 'crystal', 1.4);
        break;
      case 'surf':
        play('tide', 0.34, x, 0.4, 'surf', 0.84);
        break;
      case 'hunt':
        play('luna', 0.2, x, 0.6, 'hunt', 1.32);
        break;
      case 'bloom':
        play('lotus', 0.18, b.flowerX ?? x, 0.95, 'bloom', 1.32, 'fx', false, 0.4, 0, 142);
        break;
      case 'rebirth':
        play('eagle', 0.45, x, 0.95, 'firebird', 0.84);
        break;
      case 'signal':
        // The lower bell previews the next reward, the stronger call
        // follows only when the hero actually crossed the collection lane.
        play('bell', 0.19, v, 1, 'signal', b.beacons % 2 ? 0.77 : 0.62, 'fx', true, 0.31, 0, -138);
        break;
      case 'beacon':
        play(
          v % 2 ? 'eagle' : 'chain',
          0.25,
          b.beacon?.x ?? x,
          1,
          'beacon',
          1.22,
          'fx',
          true,
          0.48,
          0,
          124,
          x,
        );
        break;
      case 'thunder':
        play('chain', 0.31, x, 0.24, 'thunder', 0.72);
        break;
      case 'dive':
        play('pierce', 0.23, v.x, 0.49, 'dive', 0.8);
        break;
      case 'block':
      case 'plate':
      case 'hurt':
      case 'parry':
      case 'wall':
      case 'wallReady':
        defence(k, b);
        break;
      case 'blade':
        play('sabre', 0.22, v.x, 0.55, 'blade', 0.65);
        break;
      case 'precision':
        play(v % 2 ? 'equip' : 'pick', 0.3, x, 0.26, 'precision', 1.31);
        break;
      case 'rally':
        play('horn', 0.31, x, 0.95, 'rally', 1.22);
        break;
      case 'bolt':
        play('tempest', 0.23, v.x, 0.45, 'bolt', 1.08);
        break;
      case 'dodge':
        play('equip', 0.3, v.x, 0.75, 'counter', 1.45, 'fx', false, 0.27, 0, 144, x);
        break;
      case 'rune':
        play(runes[v], v === 5 ? 0.3 : 0.17, x, 0.48, 'rune', 1.4, 'fx', v === 5, 0.46);
        break;
      case 'engrave':
        play('forge', 0.24, x, 0.34, 'engrave', 1.44);
        break;
      case 'rose':
        play('briar', 0.17, v.x, 0.47, 'rose', 1.33);
        break;
      case 'sunwave':
        play('sun', 0.18, x, 0.57, 'sunwave', 1.26);
        break;
      case 'hazard': {
        const c = b.level.chapter;
        const key = regionCue(c);
        play(
          key,
          clips[key][3] || 0.17,
          0,
          0.75,
          'hazard',
          c === 30 ? 1.15 : c < 32 ? 0.82 : 0.94,
          'fx',
          false,
          0.58,
        );
        break;
      }
      case 'shot':
        shot(v, b);
        if (b.gate) gatePulse(b);
        break;
      case 'chain': {
        // Hundreds of segments can share a tick. Follow the first jump
        // with a short material-specific voice and let the rest stay visual.
        if (voices.size >= 13 || ctx.currentTime - (recent.get('arcJump') ?? -10) < 0.42) break;
        const material = World.material(v.kind);
        const [key, gain, speed, bend] = contacts[material];
        const pitch = clips[v.kind]?.[2] ?? 1;
        const rank = tier(b);
        play(
          key,
          gain * 0.86,
          v.from.x,
          0.42,
          'arcJump',
          speed * (0.88 + pitch * 0.31) * weight(b, rank),
          'fx',
          false,
          0.22,
          0.039,
          bend * (1.6 + rank * 0.22),
          v.to.x,
        );
        break;
      }
      case 'ally':
        escort(v, b);
        break;
      case 'impact': {
        const { p, u } = v;
        if (u.boss && u.hp <= 0) {
          // 'fall' owns the final hit, including a lethal follow-up pellet.
          bossHit.owner = null;
          break;
        }
        if (ctx.currentTime - (recent.get('impact') ?? -10) < impactInterval) break;
        const key = p.origin === 'turret' ? 'cannon' : p.kind;
        if (u.boss) {
          bossHit.owner = b;
          bossHit.key = key;
          bossHit.boost = p.boost;
          bossHit.bonus = v.bonus;
          bossHit.voice = strikeVoice(p, key, v.bonus);
          bossHit.x = u.x;
          bossHit.hp = u.hp;
          bossHit.max = u.max;
          bossHit.open = u.open;
          bossHit.reserve = u.reserve;
        } else if (voices.size < 16 && bossHit.owner !== b) {
          // A later hit on a reinforcement cannot spend the cooldown
          // reserved for this frame's deferred boss defence.
          contact(key, b, u, strikeVoice(p, key, v.bonus), p.boost, v.bonus);
        }
        break;
      }
      case 'death': {
        // The following 'fall' owns the boss death cue.
        if (v.boss || voices.size >= 16 || ctx.currentTime - (recent.get('death') ?? -10) < 0.34) break;
        const [name, gain, rate, , bend] = troops[v.type];
        const rank = tier(b);
        const speed = rate * inflection('death') * weight(b, rank);
        // Keep the species' pitch and the pose's status priority. A burning
        // silhouette crackles twice; ice breaks into three short accents.
        const frozen = v.freeze > 0;
        const burning = v.dot > 0;
        const key = frozen ? 'ice' : burning ? 'flame' : name;
        const curve = frozen ? 225 + bend * 0.25 : burning ? -252 + bend * 0.25 : bend;
        const beats = frozen ? 3 : burning ? 2 : World.breachBeats[v.type];
        if (
          play(
            key,
            gain,
            v.x,
            0.34,
            'death',
            speed,
            'fx',
            false,
            World.fallDurations[v.type],
            0,
            curve * (1 + rank * 0.16),
            v.x,
            Infinity,
            beats,
          )
        )
          advance('death');
        break;
      }
      case 'breach': {
        // A missed explosive passes silently through the empty lane.
        if (v.type === 7 && Math.abs(v.x - x) >= 0.4) break;
        const rank = tier(b);
        const [key, gain] = breaches[v.type];
        const [, , , rate, bend] = troops[v.type];
        play(
          key,
          gain,
          v.x,
          0.34,
          'breach',
          0.84 * rate * weight(b, rank),
          'fx',
          false,
          World.fallDurations[v.type],
          0,
          bend * (1 + rank * 0.16),
          x,
          Infinity,
          World.breachBeats[v.type],
        );
        break;
      }
      case 'warn': {
        const a = b.threats.at(-1);
        // Wide sweeps can reach the player even when their centre is far away.
        if (Math.abs(a.x - x) <= a.radius + 0.18) {
          const boss = a.source?.boss;
          const archer = a.source?.type === 2;
          const rate = boss ? bossRate(b.level) : archer ? 1.37 : a.source ? 1.1 : 0.94;
          // The boss shortens its recovery time below 48% HP. A rising cue
          // warns of that transition using the same single warning source.
          const angry = boss && enraged(a.source);
          // Only the caster's wind-up moves. Keep boss and terrain warnings
          // stationary on the unsafe lane, never on a distant boss sprite.
          const caster = !boss && a.source;
          const windup = caster ? (archer ? -155 : 221) : angry ? 340 : 0;
          if (play('warning', 0.16, caster?.x ?? a.x, 0.53, 'danger', rate, 'fx', true, 0.51, 0, windup, a.x))
            warned.add(a);
        }
        break;
      }
      case 'land': {
        const boss = v.source?.boss;
        const archer = !boss && v.source?.type === 2;
        let key, speed;
        if (boss) {
          key = bossCue(b.level);
          speed = (enraged(v.source) ? 0.99 : 1.18) * bossRate(b.level);
        } else if (v.source) {
          key = archer ? 'pierce' : 'rift';
          speed = archer ? 1.31 : 0.92;
        } else {
          // Keep the warning universal. The strike carries the regional wave's timbre.
          const chapter = b.level.chapter ?? 0;
          key = chapter ? regionCue(chapter) : 'rock';
          speed = 1.24 - chapter * 0.0016;
        }
        // The strike stays on the marked lane after a dodge. Arrows stop
        // short, spells rise twice, crowns crack and terrain rumbles.
        const near = Math.abs(v.x - x) <= v.radius + 0.13;
        const rank = tier(b);
        const bend = boss ? -191 : archer ? -234 : v.source ? 195 : -135;
        const beats = archer ? 1 : v.source ? 2 : 3;
        play(
          key,
          near ? 0.17 : 0.1,
          v.x,
          0.39,
          'land',
          speed * weight(b, rank),
          'fx',
          false,
          (archer ? 0.21 : 0.46) + rank * 0.024,
          0,
          bend * (1 + rank * 0.16),
          v.x,
          0,
          beats,
        );
        break;
      }
      case 'coin':
        collectLoot('coin', v.x, b);
        break;
      case 'gate':
        pickup(v, b);
        break;
      case 'skill':
        skill(b);
        break;
      case 'ready':
        play('tick', 0.25, 0, 1, 'ready', 1.3, 'fx', true);
        break;
      case 'boss': {
        const rate = bossRate(b.level),
          key = bossCue(b.level);
        play('horn', 0.38, 0, 1, 'boss', rate, 'fx', true, 1.8);
        play(
          key,
          clips[key][3] ? clips[key][3] * 1.65 : 0.23,
          0,
          1,
          'roar',
          rate,
          'fx',
          false,
          1.28,
          0.17,
          -120,
        );
        break;
      }
      case 'fall': {
        bossHit.owner = null;
        const rank = tier(b);
        // One, two or three broken crown accents before the results sound.
        play(
          'slain',
          0.34,
          v.x,
          0,
          'fall',
          bossRate(b.level) * weight(b, rank),
          'fx',
          true,
          0.8,
          0,
          -90 * b.level.tier - rank * 44,
          v.x,
          Infinity,
          b.level.tier,
        );
        break;
      }
      case 'lost': {
        const rank = tier(b);
        // Knockdown and ground contact share the hero's 600 ms fall.
        play(
          'rock',
          0.44,
          x,
          0,
          'lost',
          0.78 * weight(b, rank),
          'fx',
          true,
          0.6,
          0,
          -184 - rank * 57,
          x,
          Infinity,
          2,
        );
        break;
      }
    }
  }
  function finish(won) {
    play(won ? 'victory' : 'defeat', won ? 0.56 : 0.4, 0, 0, 'finish', 1, 'music', true);
  }
  return { init, update, ui, battle, cues, finish, play, preview, heroSounds };
})();
