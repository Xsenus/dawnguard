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
    // Weapon rows follow the armoury. Seconds in the bank, length, pitch, gain, contact material.
    bow: [7.88694, 0.48, 1, 0.23, 'impact'],
    pierce: [8.46694, 0.71469, 1, 0.23, 'pierce'],
    bounce: [9.28163, 0.51997, 1, 0.18, 'bounce'],
    ice: [9.90159, 1.10056, 1, 0.2, 'ice'],
    blast: [11.10216, 1.32659, 1, 0.155, 'blast'],
    chain: [12.52875, 0.86209, 1, 0.16, 'chain'],
    venom: [13.49084, 0.31, 1, 0.25, 'venom'],
    stun: [13.90084, 1.20931, 1, 0.16, 'stun'],
    moon: [15.21016, 0.61378, 1, 0.24, 'moon'],
    sun: [15.92394, 1.29241, 1, 0.12, 'flame'],
    rift: [17.31634, 0.76475, 1, 0.145, 'rift'],
    flame: [18.18109, 1.53072, 0.91, 0.13, 'flame'],
    tide: [9.932, 0.82, 0.72, 0.18, 'tide'],
    fang: [8.495, 0.61, 0.78, 0.22, 'venom'],
    halo: [15.24, 0.53, 1.28, 0.16, 'halo'],
    nova: [17.35, 0.68, 1.23, 0.16, 'rift'],
    thorn: [7.91, 0.4, 0.8, 0.2, 'impact'],
    lance: [12.61, 0.71, 1.07, 0.14, 'pierce'],
    mortar: [11.14, 1.04, 0.74, 0.125, 'blast'],
    sickle: [9.99, 0.91, 1.25, 0.14, 'ice'],
    khopesh: [8.54, 0.56, 1.26, 0.17, 'moon'],
    tempest: [12.67, 0.66, 0.79, 0.16, 'chain'],
    cleaver: [13.98, 0.85, 0.72, 0.15, 'stun'],
    corona: [15.225, 0.41, 1.3, 0.21, 'halo'],
    fan: [18.25, 0.78, 1.2, 0.13, 'bounce'],
    trident: [9.96, 0.97, 0.64, 0.17, 'tide'],
    glaive: [12.59, 0.66, 1.43, 0.15, 'bounce'],
    reaper: [17.4, 0.53, 0.69, 0.16, 'moon'],
    cannon: [11.18, 0.89, 0.76, 0.14, 'blast'],
    glacier: [9.97, 0.74, 1.19, 0.15, 'ice'],
    briar: [8.52, 0.49, 0.68, 0.15, 'pierce'],
    sabre: [15.26, 0.49, 1.46, 0.14, 'forge'],
    anchor: [13.947, 0.82, 0.7, 0.14, 'stun'],
    wing: [7.942, 0.38, 1.28, 0.18, 'impact'],
    prism: [10.054, 0.76, 1.46, 0.13, 'ice'],
    katana: [12.565, 0.57, 1.23, 0.12, 'forge'],
    ivy: [8.488, 0.42, 1.36, 0.17, 'pierce'],
    folio: [15.997, 0.72, 1.27, 0.13, 'halo'],
    ember: [11.123, 0.85, 0.66, 0.15, 'flame'],
    luna: [9.948, 0.68, 0.73, 0.14, 'ice'],
    brine: [10.094, 0.63, 0.86, 0.14, 'tide'],
    amber: [13.906, 0.8, 0.67, 0.14, 'stun'],
    raven: [8.462, 0.52, 1.04, 0.13, 'impact'],
    stag: [15.218, 0.57, 1.15, 0.17, 'forge'],
    chrono: [16.144, 0.87, 1.52, 0.14, 'halo'],
    jade: [8.48, 0.5, 1.59, 0.11, 'pierce'],
    magma: [11.215, 0.88, 0.61, 0.12, 'flame'],
    comet: [17.454, 0.58, 1.34, 0.12, 'impact'],
    bell: [16.056, 0.84, 1.75, 0.16, 'halo'],
    kitsune: [11.189, 0.67, 1.55, 0.1, 'flame'],
    iceaxe: [13.914, 0.72, 0.76, 0.14, 'ice'],
    daystar: [15.214, 0.53, 1.37, 0.16, 'halo'],
    reef: [11.225, 0.64, 0.79, 0.11, 'tide'],
    chakram: [13.965, 0.58, 1.55, 0.13, 'bounce'],
    shamshir: [17.516, 0.49, 1.11, 0.13, 'forge'],
    orbit: [16.11, 0.72, 1.34, 0.12, 'halo'],
    wisteria: [11.225, 0.64, 1.55, 0.11, 'impact'],
    anvil: [15.214, 0.53, 0.79, 0.22, 'stun'],
    squall: [17.516, 0.49, 1.51, 0.12, 'blast'],
    dragonfire: [16.11, 0.72, 0.78, 0.12, 'flame'],
    hoarfrost: [15.214, 0.59, 1.28, 0.21, 'ice'],
    asp: [11.225, 0.47, 1.72, 0.11, 'venom'],
    sundial: [17.516, 0.55, 0.78, 0.14, 'halo'],
    umbra: [16.11, 0.69, 0.7, 0.12, 'moon'],
    surftip: [15.23, 0.56, 0.91, 0.19, 'tide'],
    kiln: [16.11, 0.74, 0.62, 0.15, 'flame'],
    sprig: [8.51, 0.5, 1.35, 0.13, 'impact'],
    fulgur: [13.965, 0.62, 1.41, 0.15, 'forge'],
    crane: [12.59, 0.49, 1.3, 0.13, 'bounce'],
    ankh: [9.948, 0.59, 0.83, 0.16, 'halo'],
    moth: [15.214, 0.5, 1.48, 0.16, 'moon'],
    wyrm: [16.11, 0.67, 0.71, 0.14, 'flame'],
    falcon: [12.59, 0.48, 1.26, 0.14, 'impact'],
    icefall: [9.948, 0.64, 0.68, 0.17, 'ice'],
    cinder: [15.214, 0.59, 1.13, 0.19, 'flame'],
    orrery: [16.11, 0.67, 1.65, 0.12, 'halo'],
    cutlass: [12.59, 0.48, 0.83, 0.13, 'forge'],
    brass: [9.948, 0.64, 1.04, 0.19, 'halo'],
    madrepore: [15.214, 0.59, 1.42, 0.19, 'tide'],
    moonwake: [16.11, 0.67, 0.94, 0.11, 'moon'],
    wingbow: [12.59, 0.48, 1.39, 0.14, 'impact'],
    cog: [9.948, 0.64, 0.65, 0.18, 'stun'],
    lotus: [15.214, 0.59, 1.15, 0.22, 'halo'],
    dreamblade: [16.11, 0.67, 1.32, 0.15, 'rift'],
    zephyr: [12.59, 0.48, 1.28, 0.14, 'pierce'],
    caldera: [9.948, 0.64, 0.84, 0.18, 'flame'],
    daybreak: [15.214, 0.59, 1.31, 0.21, 'impact'],
    volta: [16.11, 0.67, 0.96, 0.14, 'chain'],
    oakbow: [12.59, 0.48, 0.91, 0.15, 'impact'],
    nacre: [9.948, 0.64, 1.47, 0.17, 'ice'],
    crescent: [15.214, 0.59, 0.95, 0.22, 'moon'],
    sunfire: [16.11, 0.67, 1.23, 0.15, 'flame'],
    skyfoil: [12.59, 0.48, 1.66, 0.16, 'forge'],
    maple: [9.948, 0.64, 1.08, 0.16, 'forge'],
    mothlight: [15.214, 0.59, 1.64, 0.22, 'moon'],
    timehammer: [16.11, 0.67, 0.82, 0.15, 'stun'],
    apiary: [12.59, 0.48, 1.11, 0.17, 'venom'],
    icehook: [9.948, 0.64, 0.86, 0.17, 'ice'],
    rubyaxe: [16.11, 0.67, 1.14, 0.15, 'bounce'],
    ghostedge: [15.214, 0.59, 1.52, 0.22, 'forge'],
    petalblade: [15.214, 0.59, 1.16, 0.23, 'forge'],
    gearbow: [9.948, 0.64, 1.33, 0.17, 'pierce'],
    mycoscythe: [12.59, 0.48, 0.85, 0.18, 'venom'],
    sunlance: [16.11, 0.67, 1.44, 0.13, 'halo'],
    lotusfork: [13.495, 0.3, 1.04, 0.17, 'tide'],
    nightfang: [15.214, 0.59, 1.38, 0.19, 'venom'],
    leafbow: [9.948, 0.64, 0.92, 0.17, 'impact'],
    glassmaul: [16.11, 0.67, 0.74, 0.15, 'ice'],
    seaedge: [13.495, 0.3, 1.26, 0.16, 'forge'],
    forgeaxe: [16.11, 0.67, 0.87, 0.15, 'stun'],
    moonrod: [15.214, 0.59, 1.04, 0.19, 'moon'],
    skyarc: [9.948, 0.64, 1.17, 0.16, 'impact'],
    sandblade: [13.495, 0.3, 0.88, 0.17, 'forge'],
    oasis: [9.948, 0.64, 0.85, 0.18, 'tide'],
    starstaff: [15.214, 0.59, 1.22, 0.22, 'halo'],
    sunwing: [16.11, 0.67, 1.05, 0.15, 'flame'],
    amberaxe: [13.495, 0.3, 0.95, 0.17, 'bounce'],
    gardenbow: [9.948, 0.64, 1.22, 0.14, 'impact'],
    icefang: [15.214, 0.59, 0.81, 0.29, 'ice'],
    oakstaff: [16.11, 0.67, 0.86, 0.13, 'halo'],
    silkfan: [9.948, 0.5, 1.41, 0.14, 'bounce'],
    bamboolance: [13.495, 0.3, 0.87, 0.17, 'pierce'],
    lunaring: [15.214, 0.59, 1.09, 0.28, 'bounce'],
    kingsbow: [16.11, 0.67, 1.19, 0.13, 'impact'],
    airgun: [9.948, 0.48, 0.78, 0.18, 'blast'],
    moorhook: [13.495, 0.3, 0.71, 0.18, 'stun'],
    arcprong: [15.214, 0.59, 1.46, 0.22, 'chain'],
    starwheel: [16.11, 0.67, 0.92, 0.14, 'halo'],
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
            play(key, level, pan, cooldown, lane, rate, group, priority, limit, delay);
        });
      }
      return;
    }
    const now = ctx.currentTime;
    if (cooldown > 0 && now - (recent.get(lane) ?? -10) < cooldown) return;
    if (lane === 'test') stopPreview();
    if (voices.size >= 16 && !priority) return;
    if (voices.size >= 22) {
      // Keep warning cues and the outcome audible even during a crowded boss attack.
      for (const old of voices)
        if (!old.priority) {
          stop(old);
          break;
        }
      if (voices.size >= 22) return;
    }
    if (cooldown > 0) recent.set(lane, now);
    const [offset, length, pitch = 1] = clips[key],
      node = ctx.createBufferSource(),
      gain = ctx.createGain(),
      speed = pitch * rate,
      start = now + delay,
      sample = lane === 'test' && key === 'march',
      seconds = Math.min(length / speed, sample ? 1.3 : limit);
    node.buffer = decoded;
    node.playbackRate.value = speed;
    // Some voices begin in the middle of a source clip. Fade both cut points,
    // keeping the envelope in wall-clock time even for slowed, upgraded shots.
    const amp = gain.gain;
    if (group !== 'music' && amp.linearRampToValueAtTime) {
      amp.setValueAtTime(0, start);
      amp.linearRampToValueAtTime(level, start + 0.003);
      amp.setValueAtTime(level, start + seconds - (sample ? 0.3 : Math.min(0.08, seconds * 0.4)));
      amp.linearRampToValueAtTime(0, start + seconds);
    } else amp.value = level;
    node.connect(gain);
    let pos;
    if (pan && ctx.createStereoPanner) {
      pos = ctx.createStereoPanner();
      pos.pan.value = Math.max(-0.75, Math.min(0.75, pan * 0.62));
      gain.connect(pos);
      pos.connect(groups[group]);
    } else gain.connect(groups[group]);
    const v = { node, group, lane, priority };
    voices.add(v);
    node.onended = () => {
      voices.delete(v);
      node.disconnect();
      gain.disconnect();
      pos?.disconnect();
    };
    // The buffer source's duration is in source time (before playbackRate).
    node.start(start, offset, seconds * speed);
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
    heart: 'halo',
    engraving: 'forge',
    rune: 'stun',
    prev: 'close',
    nextChapter: 'open',
    weapons: 'equip',
    treasury: 'coin',
    settings: 'open',
    forge: 'open',
    guide: 'open',
    ranks: 'open',
    relic: 'pick',
    buy: 'forge',
    equip: 'equip',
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
    pause: 0.71,
    resume: 1.29,
    toggle: 0.77,
    rune: 1.6,
  };
  function ui(act) {
    if (act === 'cast' || act === 'sound' || act === 'audition') return;
    if (situation === 'menu') {
      pending++;
      stopPreview();
      recent.delete('test');
    }
    const key = uiMap[act] || 'tick';
    play(
      key,
      key === 'tick' || key === 'open' ? 0.46 : 0.34,
      0,
      0.045,
      'ui',
      uiRates[act] || 1,
      'menu',
      true,
      0.68,
    );
  }
  // Short, material-specific contact distinct from the sustained launch sound.
  // Pitch follows the original projectile even if a gate has changed the weapon.
  const impactInterval = 0.17;
  const contacts = {
    impact: ['impact', 0.21, 0.93],
    pierce: ['equip', 0.17, 1.21],
    bounce: ['bounce', 0.11, 0.81],
    forge: ['forge', 0.16, 1.11],
    ice: ['ice', 0.15, 1.38],
    blast: ['rock', 0.17, 1.28],
    chain: ['chain', 0.11, 1.52],
    venom: ['venom', 0.2, 0.82],
    stun: ['quake', 0.095, 0.91],
    moon: ['moon', 0.19, 0.64],
    halo: ['halo', 0.2, 1.25],
    rift: ['rift', 0.11, 0.75],
    flame: ['flame', 0.095, 1.46],
    tide: ['tide', 0.15, 1.19],
  };
  function material(kind) {
    return clips[kind === 'foxfire' ? 'flame' : kind]?.[4] ?? 'impact';
  }
  function tier(b) {
    return b.previewTier ?? World.effectTier(b.level.n, b.base);
  }
  function weight(b, t) {
    return 1 - t * 0.045 - ((b.base || 1) - 1) * 0.009;
  }
  function shot(key, b, test = false) {
    const [, length, pitch, gain] = clips[key];
    const t = tier(b),
      heavy = length / pitch > 1,
      // Slight alternating accents for successive volleys, deterministic in replays.
      rate = weight(b, t) * (b.volley % 2 === 0 ? 1.025 : 1);
    return play(
      key,
      gain * (test ? 1.65 : 1),
      b.x,
      test ? 0.15 : heavy ? 0.28 : 0.13,
      test ? 'test' : 'shot',
      rate,
      'fx',
      test,
      (heavy ? 0.48 : 0.31) + t * 0.065,
    );
  }
  function contact(key, b, u, test = false) {
    const pitch = clips[key === 'foxfire' ? 'flame' : key]?.[2] ?? 1;
    const [sound, gain, rate] = contacts[material(key)];
    const t = tier(b),
      armour = u.type === 1,
      heavy = u.boss || u.type === 8 || u.type === 5;
    play(
      armour ? 'forge' : sound,
      (armour ? 0.14 : gain) * (test ? 1.65 : 1),
      u.x,
      test ? 0 : impactInterval,
      test ? 'testTail' : 'impact',
      rate * (0.65 + pitch * 0.35) * weight(b, t) * (heavy ? 0.72 : armour ? 1.15 : 1),
      'fx',
      test,
      0.15 + 0.04 * t,
      test ? 0.235 : 0,
    );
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
  function skill(b, test = false) {
    const h = b.hero,
      key = heroSounds[h],
      t = tier(b),
      tone = weight(b, t) * (calls[h] || 1),
      accent = accents[h] || clips[key][4],
      gain = clips[key][3] ? Math.min(0.6, clips[key][3] * 2.85) : key === 'arrows' ? 0.64 : 0.35;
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
      if (shot(key, b, true)) contact(key, b, { x: 0, type: 0 }, true);
    }
  }
  const troops = [
    ['grunt', 0.11, 1],
    ['break', 0.23, 1.1],
    ['snarl', 0.13, 1.34],
    ['snarl', 0.125, 0.75],
    ['wolf', 0.125, 1.09],
    ['grunt', 0.12, 0.68],
    ['grunt', 0.11, 1.36],
    ['rock', 0.17, 1.25],
    ['roar', 0.15, 0.77],
  ];
  const allies = { mage: 'chain', eagle: 'bounce', dwarf: 'pierce', echo: 'prism' };
  const gates = {
    weapon: 'equip',
    drain: 'break',
    guard: 'forge',
    mage: 'ice',
    dwarf: 'pierce',
    eagle: 'eagle',
    ward: 'stun',
    rain: 'arrows',
    speed: 'bounce',
    heal: 'halo',
    power: 'chain',
    add: 'pick',
    mul: 'pick',
  };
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
  function bossRate(level) {
    return 1.08 - level.tier * 0.085 - level.bossSprite * 0.0015;
  }
  function battle(k, v, b) {
    if (!decoded || !settings?.fx || !settings.volumes.fx || muted || situation === 'pause') return;
    const x = b.x;
    switch (k) {
      case 'dawnReady':
        play('equip', 0.22, x, 0.9, 'dawnReady', 1.25);
        break;
      case 'dawn':
        play('arrows', 0.42, x, 0.4, 'dawn', 1.25);
        play('sun', 0.25, x, 0.4, 'ray', 0.75);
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
        play('blast', 0.22, v.x, 0.3, 'meteor', 0.86);
        break;
      case 'slash':
        play('jade', 0.35, x, 0.16, 'slash', 0.83);
        break;
      case 'starlight':
        play('halo', 0.19, v.x, 0.36, 'astral', 1.35);
        break;
      case 'arrival':
        play('halo', 0.31, b.airX ?? x, 0.1, 'arrival', 1.25);
        break;
      case 'airStrike':
        play('airgun', 0.48, b.airX ?? x, 0.18, 'ship', 0.62);
        play('trident', 0.33, b.airX ?? x, 0.13, 'skyFire', 0.88);
        break;
      case 'cargo':
        play('moorhook', 0.31, b.airX ?? x, 0.1, 'cargo', 1.36);
        break;
      case 'skyCast':
        play(['airgun', 'moorhook', 'arcprong', 'starwheel'][v - 116], 0.35, x, 0.2, 'spell', 1.12);
        break;
      case 'paper':
        play('halo', 0.34, x, 0.08, 'paper', 1 + v * 0.18);
        break;
      case 'flock':
        play('kingsbow', 0.42, x, 0.12, 'flock', 0.82);
        play('halo', 0.37, x, 0.09, 'paper', 1.64);
        break;
      case 'paperCast':
        play(['silkfan', 'bamboolance', 'lunaring', 'kingsbow'][v - 112], 0.35, x, 0.2, 'spell', 1.06);
        break;
      case 'sprout':
        play('halo', 0.31, x, 0.1, 'sprout', 1.25);
        break;
      case 'awaken':
        play('icefang', 0.42, x, 0.12, 'wood', 0.82);
        play('halo', 0.31, x, 0.1, 'sprout', 1.48);
        break;
      case 'bloomCast':
        play(['amberaxe', 'gardenbow', 'icefang', 'oakstaff'][v - 108], 0.35, x, 0.2, 'spell', 1.07);
        break;
      case 'plumeCatch':
        play('halo', 0.31, x, 0.1, 'quill', 1.45);
        break;
      case 'plumeGuard':
        play('starstaff', 0.55, x, 0.14, 'quill', 0.85);
        play('halo', 0.26, x, 0.1, 'aegis', 1.22);
        break;
      case 'plumeFire':
        play('sunwing', 0.4, x, 0.13, 'quill', 0.83);
        play('daybreak', 0.44, x, 0.12, 'flare', 1.28);
        break;
      case 'plumeCast':
        play(['sandblade', 'oasis', 'starstaff', 'sunwing'][v - 104], 0.38, x, 0.2, 'spell', 1.03);
        break;
      case 'galeReady':
        play('halo', 0.24, x, 0.12, 'breeze', 0.73);
        break;
      case 'gale':
        play('daybreak', 0.42, x, 0.13, 'gust', 1.43);
        play('halo', 0.3, x, 0.11, 'breeze', 1.1);
        break;
      case 'galeCast':
        play(['seaedge', 'forgeaxe', 'moonrod', 'skyarc'][v - 100], 0.35, x, 0.2, 'spell', 1.08);
        break;
      case 'facet':
        play('halo', 0.4, x, 0.07, 'glass', 0.95 + v * 0.23);
        break;
      case 'spectrum':
        play('daybreak', 0.49, x, 0.1, 'sol', 1.23);
        play('halo', 0.3, x, 0.09, 'glass', 1.65);
        break;
      case 'prismCast':
        play(['lotusfork', 'nightfang', 'leafbow', 'glassmaul'][v - 96], 0.36, x, 0.21, 'spell', 1.06);
        break;
      case 'sunFocus':
        play('daybreak', 0.44, x, 0.1, 'sol', 1.05);
        play('gearbow', 0.35, x, 0.12, 'accent', 0.8);
        break;
      case 'sunFrost':
        play('icehook', 0.46, x, 0.1, 'sol', 1.24);
        play('halo', 0.4, x, 0.1, 'accent', 1.47);
        break;
      case 'petalArc':
      case 'clockFire':
      case 'sporeNet':
      case 'crownRay':
        play(
          { petalArc: 'petalblade', clockFire: 'gearbow', sporeNet: 'mycoscythe', crownRay: 'sunlance' }[k],
          0.4,
          x,
          0.2,
          'spell',
          0.86,
        );
        break;
      case 'chime':
        play('halo', 0.4, x, 0.1, 'chime', 0.95);
        break;
      case 'peal':
        play('daybreak', 0.44, x, 0.1, 'chime', 1.22);
        play('halo', 0.35, x, 0.12, 'accent', 1.45);
        break;
      case 'hivePulse':
      case 'icePull':
      case 'fracture':
      case 'broadside':
        play(
          { hivePulse: 'apiary', icePull: 'icehook', fracture: 'rubyaxe', broadside: 'ghostedge' }[k],
          0.4,
          x,
          0.2,
          'spell',
          0.86,
        );
        break;
      case 'trace':
        play('halo', 0.31, x, 0.14, 'trace', 0.84);
        break;
      case 'reclaim':
        play('daybreak', 0.41, x, 0.14, 'trace', 1.31);
        play('stun', 0.3, x, 0.14, 'accent', 1.14);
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
        play('stun', 0.28, x, 0.14, 'drumReady', 0.72);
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
        play('pick', 0.3, x, 0.25, 'thread', 1.18);
        break;
      case 'loop':
        play('lotus', 0.53, x, 0.12, 'return', 1.16);
        play('halo', 0.4, x, 0.1, 'threadEnd', 1.38);
        break;
      case 'unwind':
        play('cog', 0.48, x, 0.12, 'reverse', 0.61);
        break;
      case 'tideReady':
        play('pick', 0.3, x, 0.25, 'tideReady', 0.76);
        break;
      case 'tide':
        play('moonwake', 0.54, x, 0.12, 'surf', 0.69);
        play('halo', 0.4, x, 0.1, 'crests', 1.42);
        break;
      case 'ebb':
        play('cutlass', 0.46, x, 0.12, 'ebb', 0.68);
        break;
      case 'perch':
        play('pick', 0.3, x, 0.25, 'perch', 1.33);
        break;
      case 'soar':
        play('falcon', 0.42, x, 0.12, 'soar', 0.86);
        play('halo', 0.34, x, 0.1, 'wings', 1.22);
        break;
      case 'lantern':
        play(v < 0 ? 'pick' : 'halo', 0.34, x, 0.1, 'lantern', v < 0 ? 0.93 : 1.24);
        break;
      case 'pearl':
        play('pick', 0.36, x, 0, 'pearl', v === 2 ? 1.52 : 1.12);
        break;
      case 'starCatch':
        play('bell', 0.43, v, 0.5, 'catch', 1.42);
        play('halo', 0.34, v, 0.5, 'sparkle', 1.96);
        break;
      case 'union':
        play('bell', 0.43, 0, 0.5, 'union', 1.14);
        play('halo', 0.31, 0, 0.5, 'unionecho', 1.67);
        break;
      case 'forged':
        play('anvil', 0.56, x, 0.5, 'forged', 0.84);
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
      case 'parry':
        play('forge', 0.46, x, 0.5, 'parry', 1.45);
        play('halo', 0.31, x, 0.5, 'clang', 1.69);
        break;
      case 'toll':
        play('bell', 0.43, x, 0.52, 'toll', 1 + v * 0.19);
        break;
      case 'sunbeam':
        play('daystar', 0.22, v, 0.68, 'dawnlight', 1.54);
        break;
      case 'interrupt':
        play('break', 0.46, x, 0.42, 'interrupt', 0.79);
        play('halo', 0.33, x, 0.42, 'chime', 1.33);
        break;
      case 'crystal':
        play('halo', 0.22, v, 0.32, 'crystal', 1.4);
        break;
      case 'plate':
        play('break', 0.35, x, 0.24, 'plate', 1.4);
        break;
      case 'surf':
        play('tide', 0.34, x, 0.4, 'surf', 0.84);
        break;
      case 'hunt':
        play('luna', 0.2, x, 0.6, 'hunt', 1.32);
        break;
      case 'bloom':
        play('pick', 0.13, x, 0.95, 'bloom', 1.52);
        break;
      case 'rebirth':
        play('eagle', 0.45, x, 0.95, 'firebird', 0.84);
        break;
      case 'signal':
        play('tick', 0.17, v, 1, 'signal', 0.75);
        break;
      case 'beacon':
        play('pick', 0.34, x, 1, 'beacon', 1.3);
        break;
      case 'thunder':
        play('chain', 0.31, x, 0.24, 'thunder', 0.72);
        break;
      case 'dive':
        play('pierce', 0.23, v.x, 0.49, 'dive', 0.8);
        break;
      case 'wallReady':
        play('forge', 0.18, x, 0.5, 'wallReady', 1.45);
        break;
      case 'wall':
        play('quake', 0.28, x, 0.7, 'wall', 1.24);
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
        play('equip', 0.3, x, 0.75, 'counter', 1.45);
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
        const key = c >= 32 ? World.weapons[c + 2][6] : hazards[c - 10];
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
        break;
      case 'ally':
        play(allies[v], 0.095, x, 1.3, 'ally-' + v, 1.22, 'fx', false, 0.32);
        break;
      case 'impact':
        // Reject simultaneous pellets before looking up materials and tier.
        if (voices.size < 16 && ctx.currentTime - (recent.get('impact') ?? -10) >= impactInterval)
          contact(v.p.kind, b, v.u);
        break;
      case 'death': {
        if (v.boss) break; // The following 'fall' owns the boss death cue.
        const [name, gain, rate] = troops[v.type];
        play(name, gain, v.x, 0.34, 'death', rate, 'fx', false, 0.82);
        break;
      }
      case 'hurt':
        play('break', 0.44, x, 0.35, 'hurt', 0.9, 'fx', true);
        break;
      case 'breach':
        play('impact', 0.42, v.x, 0.34, 'breach', 0.64);
        break;
      case 'block':
        play('stun', 0.19, x, 0.6, 'block', 1.21);
        break;
      case 'warn': {
        const a = b.threats.at(-1);
        // Wide sweeps can reach the player even when their centre is far away.
        if (Math.abs(a.x - x) <= a.radius + 0.18) {
          const rate = a.source?.boss ? 0.8 : a.source?.type === 2 ? 1.37 : a.source ? 1.1 : 0.94;
          play('warning', 0.16, a.x, 0.53, 'danger', rate, 'fx', true, 0.51);
        }
        break;
      }
      case 'land': {
        const key = v.source?.boss ? 'quake' : v.source?.type === 2 ? 'bow' : v.source ? 'chain' : 'rock';
        play(key, 0.17, v.x, 0.39, 'land', 1.24, 'fx', false, 0.48);
        break;
      }
      case 'coin':
        play('coin', 0.34, v.x, 0.28, 'coin', 1, 'fx', false, 0.65);
        break;
      case 'gate': {
        const name = v.kind === 'mul' && v.v === 100 ? 'arrows' : gates[v.kind];
        const rate = v.kind === 'mul' ? 1.1 + Math.min(v.v, 5) * 0.075 : 1;
        play(name, name === 'eagle' ? 0.18 : 0.34, x, 0.14, 'gate', rate, 'fx', true);
        break;
      }
      case 'skill':
        skill(b);
        break;
      case 'ready':
        play('tick', 0.25, 0, 1, 'ready', 1.3, 'fx', true);
        break;
      case 'boss':
        play('horn', 0.43, 0, 1, 'boss', bossRate(b.level), 'fx', true);
        play('roar', 0.23, 0, 1, 'roar', bossRate(b.level) * 0.94);
        break;
      case 'fall':
        play('slain', 0.34, v.x, 0, 'fall', bossRate(b.level), 'fx', true);
        break;
      case 'lost':
        play('rock', 0.44, x, 0, 'lost', 0.78, 'fx', true);
        break;
    }
  }
  function finish(won) {
    play(won ? 'victory' : 'defeat', won ? 0.56 : 0.4, 0, 0, 'finish', 1, 'music', true);
  }
  return { init, update, ui, battle, finish, play, preview, material, heroSounds };
})();
