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
    bow: [7.88694, 0.48],
    pierce: [8.46694, 0.71469],
    bounce: [9.28163, 0.51997],
    ice: [9.90159, 1.10056],
    blast: [11.10216, 1.32659],
    chain: [12.52875, 0.86209],
    venom: [13.49084, 0.31],
    stun: [13.90084, 1.20931],
    moon: [15.21016, 0.61378],
    sun: [15.92394, 1.29241],
    rift: [17.31634, 0.76475],
    flame: [18.18109, 1.53072],
    cannon: [11.18, 0.89],
    glacier: [9.97, 0.74],
    briar: [8.52, 0.49],
    sabre: [15.26, 0.49],
    anchor: [13.947, 0.82],
    wing: [7.942, 0.38],
    prism: [10.054, 0.76],
    katana: [12.565, 0.57],
    ivy: [8.488, 0.42],
    folio: [15.997, 0.72],
    ember: [11.123, 0.85],
    luna: [9.948, 0.68],
    brine: [10.094, 0.63],
    amber: [13.906, 0.8],
    raven: [8.462, 0.52],
    stag: [15.312, 0.61],
    chrono: [16.144, 0.87],
    jade: [8.57, 0.5],
    magma: [11.215, 0.88],
    comet: [17.454, 0.58],
    bell: [16.056, 0.84],
    kitsune: [11.189, 0.67],
    iceaxe: [13.914, 0.72],
    daystar: [15.377, 0.53],
    reef: [11.225, 0.64],
    chakram: [13.965, 0.58],
    shamshir: [17.516, 0.49],
    orbit: [16.11, 0.72],
    wisteria: [11.225, 0.64],
    anvil: [15.377, 0.53],
    squall: [17.516, 0.49],
    dragonfire: [16.11, 0.72],
    hoarfrost: [15.377, 0.59],
    asp: [11.225, 0.47],
    sundial: [17.516, 0.55],
    umbra: [16.11, 0.69],
    surftip: [15.32, 0.64],
    kiln: [16.11, 0.74],
    sprig: [8.51, 0.5],
    fulgur: [13.965, 0.62],
    crane: [12.59, 0.49],
    ankh: [9.948, 0.59],
    moth: [15.377, 0.5],
    wyrm: [16.11, 0.67],
    falcon: [12.59, 0.48],
    icefall: [9.948, 0.64],
    cinder: [15.377, 0.59],
    orrery: [16.11, 0.67],
    apiary: [12.59, 0.48],
    icehook: [9.948, 0.64],
    rubyaxe: [16.11, 0.67],
    petalblade: [15.377, 0.59],
    gearbow: [9.948, 0.64],
    mycoscythe: [12.59, 0.48],
    lotusfork: [13.31, 0.45],
    nightfang: [15.377, 0.59],
    leafbow: [9.948, 0.64],
    glassmaul: [16.11, 0.67],
    seaedge: [13.31, 0.45],
    forgeaxe: [16.11, 0.67],
    moonrod: [15.377, 0.59],
    skyarc: [9.948, 0.64],
    sandblade: [13.31, 0.45],
    oasis: [9.948, 0.64],
    starstaff: [15.377, 0.59],
    sunwing: [16.11, 0.67],
    amberaxe: [13.31, 0.45],
    gardenbow: [9.948, 0.64],
    icefang: [15.377, 0.59],
    oakstaff: [16.11, 0.67],
    silkfan: [9.948, 0.5],
    bamboolance: [13.31, 0.45],
    lunaring: [15.377, 0.59],
    kingsbow: [16.11, 0.67],
    airgun: [9.948, 0.48],
    moorhook: [13.31, 0.45],
    arcprong: [15.377, 0.59],
    starwheel: [16.11, 0.67],
    sunlance: [16.11, 0.67],
    ghostedge: [15.377, 0.59],
    skyfoil: [12.59, 0.48],
    maple: [9.948, 0.64],
    mothlight: [15.377, 0.59],
    timehammer: [16.11, 0.67],
    oakbow: [12.59, 0.48],
    nacre: [9.948, 0.64],
    crescent: [15.377, 0.59],
    sunfire: [16.11, 0.67],
    zephyr: [12.59, 0.48],
    caldera: [9.948, 0.64],
    daybreak: [15.377, 0.59],
    volta: [16.11, 0.67],
    wingbow: [12.59, 0.48],
    cog: [9.948, 0.64],
    lotus: [15.377, 0.59],
    dreamblade: [16.11, 0.67],
    cutlass: [12.59, 0.48],
    brass: [9.948, 0.64],
    madrepore: [15.377, 0.59],
    moonwake: [16.11, 0.67],
    fan: [18.25, 0.78],
    trident: [9.96, 0.97],
    glaive: [12.59, 0.66],
    reaper: [17.4, 0.53],
    khopesh: [8.54, 0.56],
    tempest: [12.67, 0.66],
    cleaver: [13.98, 0.85],
    corona: [15.36, 0.41],
    thorn: [7.91, 0.4],
    lance: [12.61, 0.71],
    mortar: [11.14, 1.04],
    sickle: [9.99, 0.91],
    tide: [9.932, 0.82],
    fang: [8.495, 0.61],
    halo: [15.24, 0.53],
    nova: [17.35, 0.68],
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
  function init() {
    if (ctx) {
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      return;
    }
    const Engine = window.AudioContext || window.webkitAudioContext;
    if (!Engine || failed) return;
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
      decoding = load()
        .then((a) => ctx.decodeAudioData(a))
        .then((buf) => {
          decoded = buf;
          ambience();
        })
        .catch(() => {
          failed = true;
        });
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
        (v.lane === 'test' && state !== 'mixer' && state !== 'menu') ||
        muted ||
        (paused && v.group !== 'menu') ||
        (!save.fx && v.group !== 'music') ||
        (state === 'menu' && v.group === 'fx') ||
        ((state === 'army' || state === 'menu') && v.group === 'music')
      )
        v.node.stop();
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
  function play(
    key,
    level = 0.4,
    pan = 0,
    cooldown = 0,
    lane = key,
    rate = 1,
    group = 'fx',
    priority = false,
  ) {
    if (
      muted ||
      !ctx ||
      !settings ||
      !settings.volumes[group] ||
      !(group === 'music' ? settings.music : settings.fx)
    )
      return;
    if (!decoded) {
      if (group === 'menu' && decoding && !failed) {
        const time = performance.now();
        decoding.then(() => {
          if (decoded && performance.now() - time < 430)
            play(key, level, pan, cooldown, lane, rate, group, priority);
        });
      }
      return;
    }
    const time = ctx.currentTime;

    if (time - (recent.get(lane) ?? -10) < cooldown) return;
    if (voices.size >= 16 && !priority) return;
    if (voices.size >= 22) return;
    if (lane === 'test') for (const sound of voices) if (sound.lane === 'test') sound.node.stop();
    recent.set(lane, time);
    const [offset, length] = clips[key],
      node = ctx.createBufferSource(),
      gain = ctx.createGain();
    node.buffer = decoded;
    node.playbackRate.value =
      rate *
      ({
        cannon: 0.76,
        glacier: 1.19,
        briar: 0.68,
        sabre: 1.46,
        anchor: 0.7,
        wing: 1.28,
        prism: 1.46,
        katana: 1.23,
        ivy: 1.36,
        folio: 1.27,
        ember: 0.66,
        luna: 0.73,
        brine: 0.86,
        amber: 0.67,
        raven: 1.04,
        stag: 1.15,
        chrono: 1.52,
        jade: 1.59,
        magma: 0.61,
        comet: 1.34,
        bell: 1.75,
        kitsune: 1.55,
        iceaxe: 0.73,
        daystar: 1.27,
        reef: 0.79,
        chakram: 1.55,
        shamshir: 1.23,
        orbit: 1.34,
        wisteria: 1.55,
        anvil: 0.72,
        squall: 1.51,
        dragonfire: 0.78,
        hoarfrost: 1.28,
        asp: 1.72,
        sundial: 0.78,
        umbra: 0.7,
        surftip: 0.91,
        kiln: 0.62,
        sprig: 1.35,
        fulgur: 1.41,
        crane: 1.55,
        ankh: 0.83,
        moth: 1.48,
        wyrm: 0.71,
        falcon: 1.26,
        icefall: 0.68,
        cinder: 1.13,
        orrery: 1.52,
        cutlass: 0.83,
        wingbow: 1.55,
        zephyr: 1.28,
        oakbow: 0.91,
        nacre: 1.47,
        crescent: 0.95,
        sunfire: 1.23,
        skyfoil: 1.55,
        maple: 1.08,
        mothlight: 1.31,
        timehammer: 0.82,
        apiary: 1.26,
        icehook: 0.86,
        rubyaxe: 1.14,
        ghostedge: 1.52,
        petalblade: 1.16,
        gearbow: 1.08,
        mycoscythe: 0.85,
        sunlance: 1.34,
        lotusfork: 1.04,
        nightfang: 1.38,
        leafbow: 0.92,
        glassmaul: 0.74,
        seaedge: 1.26,
        forgeaxe: 0.87,
        moonrod: 1.04,
        skyarc: 1.17,
        sandblade: 0.88,
        oasis: 0.85,
        starstaff: 1.28,
        sunwing: 1.14,
        amberaxe: 1.04,
        gardenbow: 1.22,
        icefang: 0.72,
        oakstaff: 0.86,
        silkfan: 1.41,
        bamboolance: 0.87,
        lunaring: 1.14,
        kingsbow: 1.28,
        airgun: 0.78,
        moorhook: 0.71,
        arcprong: 1.46,
        starwheel: 0.92,
        caldera: 0.84,
        daybreak: 1.31,
        volta: 0.96,
        cog: 0.72,
        lotus: 1.15,
        dreamblade: 1.32,
        brass: 1.04,
        madrepore: 1.42,
        moonwake: 0.94,
        fan: 1.41,
        trident: 0.64,
        glaive: 1.43,
        reaper: 0.69,
        khopesh: 1.26,
        tempest: 0.79,
        cleaver: 0.72,
        corona: 1.3,
        thorn: 0.8,
        lance: 1.28,
        mortar: 0.74,
        sickle: 1.25,
        tide: 0.72,
        fang: 0.78,
        halo: 1.28,
        nova: 1.32,
      }[key] || 1);
    gain.gain.value = level;
    node.connect(gain);
    let pos;
    if (pan && ctx.createStereoPanner) {
      pos = ctx.createStereoPanner();
      pos.pan.value = Math.max(-0.75, Math.min(0.75, pan * 0.62));
      gain.connect(pos);
      pos.connect(groups[group]);
    } else gain.connect(groups[group]);
    const v = { node, group, lane };
    voices.add(v);
    node.onended = () => {
      voices.delete(v);
      node.disconnect();
      gain.disconnect();
      pos?.disconnect();
    };
    if (lane === 'test' && key === 'march') gain.gain.setTargetAtTime(0, time + 1, 0.05);
    node.start(0, offset, lane === 'test' && key === 'march' ? 1.3 : length);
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
  function ui(act) {
    if (act === 'cast' || act === 'sound' || act === 'audition') return;
    const key = uiMap[act] || 'tick';
    play(key, key === 'tick' || key === 'open' ? 0.46 : 0.34, 0, 0.045, 'ui', 1, 'menu', true);
  }
  const weaponVolume = {
    cannon: 0.14,
    glacier: 0.15,
    briar: 0.15,
    sabre: 0.14,
    anchor: 0.14,
    wing: 0.18,
    prism: 0.13,
    katana: 0.12,
    ivy: 0.17,
    folio: 0.13,
    ember: 0.15,
    luna: 0.14,
    brine: 0.14,
    amber: 0.14,
    raven: 0.13,
    stag: 0.12,
    chrono: 0.14,
    jade: 0.11,
    magma: 0.15,
    comet: 0.12,
    bell: 0.16,
    kitsune: 0.12,
    iceaxe: 0.14,
    daystar: 0.115,
    reef: 0.14,
    chakram: 0.13,
    shamshir: 0.13,
    orbit: 0.15,
    wisteria: 0.14,
    anvil: 0.16,
    squall: 0.12,
    dragonfire: 0.15,
    hoarfrost: 0.15,
    asp: 0.13,
    sundial: 0.14,
    umbra: 0.15,
    surftip: 0.14,
    kiln: 0.18,
    sprig: 0.13,
    fulgur: 0.15,
    crane: 0.13,
    ankh: 0.16,
    moth: 0.115,
    wyrm: 0.17,
    falcon: 0.14,
    icefall: 0.17,
    cinder: 0.14,
    orrery: 0.15,
    cutlass: 0.13,
    wingbow: 0.14,
    zephyr: 0.14,
    oakbow: 0.15,
    nacre: 0.17,
    crescent: 0.16,
    sunfire: 0.18,
    skyfoil: 0.16,
    maple: 0.16,
    mothlight: 0.16,
    timehammer: 0.18,
    apiary: 0.17,
    icehook: 0.17,
    rubyaxe: 0.18,
    ghostedge: 0.16,
    petalblade: 0.17,
    gearbow: 0.17,
    mycoscythe: 0.18,
    sunlance: 0.16,
    lotusfork: 0.17,
    nightfang: 0.14,
    leafbow: 0.17,
    glassmaul: 0.18,
    seaedge: 0.16,
    forgeaxe: 0.19,
    moonrod: 0.14,
    skyarc: 0.16,
    sandblade: 0.17,
    oasis: 0.18,
    starstaff: 0.16,
    sunwing: 0.18,
    amberaxe: 0.17,
    gardenbow: 0.14,
    icefang: 0.21,
    oakstaff: 0.16,
    silkfan: 0.14,
    bamboolance: 0.17,
    lunaring: 0.2,
    kingsbow: 0.16,
    airgun: 0.18,
    moorhook: 0.18,
    arcprong: 0.16,
    starwheel: 0.17,
    caldera: 0.18,
    daybreak: 0.15,
    volta: 0.17,
    cog: 0.18,
    lotus: 0.16,
    dreamblade: 0.18,
    brass: 0.19,
    madrepore: 0.14,
    moonwake: 0.14,
    fan: 0.13,
    trident: 0.17,
    glaive: 0.15,
    reaper: 0.16,
    khopesh: 0.17,
    tempest: 0.16,
    cleaver: 0.15,
    corona: 0.15,
    thorn: 0.2,
    lance: 0.14,
    mortar: 0.17,
    sickle: 0.14,
    tide: 0.18,
    fang: 0.22,
    halo: 0.16,
    nova: 0.16,
    bow: 0.23,
    pierce: 0.32,
    bounce: 0.25,
    ice: 0.18,
    blast: 0.22,
    chain: 0.2,
    venom: 0.26,
    stun: 0.22,
    moon: 0.21,
    sun: 0.085,
    rift: 0.23,
    flame: 0.13,
  };
  function battle(k, v, b) {
    if (!settings?.fx || muted) return;
    const x = b.x;
    const variance = () => 0.95 + Math.random() * 0.1;
    switch (k) {
      case 'dawnReady':
        play('equip', 0.22, x, 0.9, 'ready', 1.25);
        break;
      case 'dawn':
        play('arrows', 0.42, x, 0.4, 'dawn', 1.25);
        play('sun', 0.25, x, 0.4, 'ray', 0.75);
        break;
      case 'copy':
        play('folio', 0.32, x, 0.6, 'copy', 0.83);
        break;
      case 'gem':
        play('pick', 0.6, x, 0.24, 'gem', 1.18);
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
        play('halo', 0.31, x, 0.1, 'ship', 1.25);
        break;
      case 'airStrike':
        play('airgun', 0.48, x, 0.18, 'ship', 0.62);
        play('trident', 0.33, x, 0.13, 'skyFire', 0.88);
        break;
      case 'cargo':
        play('moorhook', 0.31, x, 0.1, 'cargo', 1.36);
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
        play('stun', 0.28, x, 0.14, 'drum', 0.72);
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
        if (v === 5) play('stun', 0.3, x, 0.6, 'ward', 1.4);
        break;
      case 'shot':
        play(v, weaponVolume[v], x, ['sun', 'flame', 'blast'].includes(v) ? 0.38 : 0.145, 'shot', variance());
        break;
      case 'ally':
        play({ eagle: 'bounce', dwarf: 'pierce', mage: 'chain' }[v], 0.08, x, 1.3, 'ally-' + v, 1.22);
        break;
      case 'impact':
        if (v.u.hp > 0)
          play(
            v.u.type === 1 ? 'forge' : 'impact',
            v.u.type === 1 ? 0.1 : 0.18,
            v.u.x,
            0.21,
            'impact',
            variance(),
          );
        break;
      case 'death': {
        if (v.boss) break;
        const name = ['grunt', 'break', 'snarl', 'snarl', 'wolf', 'grunt', 'grunt', 'rock', 'roar'][v.type];
        play(
          name,
          name === 'break' ? 0.23 : 0.115,
          v.x,
          0.39,
          'death',
          v.type === 8 || v.type === 5 ? 0.77 : variance(),
        );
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
      case 'warn':
        if (Math.abs(v - x) < 0.4) play('warning', 0.105, v, 0.99, 'danger', 0.79, 'fx', true);
        break;
      case 'land':
        play('rock', 0.17, v.x, 0.6, 'land', 1.24);
        break;
      case 'coin':
        play('coin', 0.38, v.x, 0.28);
        break;
      case 'gate': {
        const name =
          {
            weapon: 'equip',
            drain: 'break',
            guard: 'forge',
            mage: 'ice',
            dwarf: 'pierce',
            eagle: 'eagle',
            ward: 'stun',
            rain: 'arrows',
            mul: v.v === 100 ? 'arrows' : 'pick',
            speed: 'bounce',
          }[v.kind] || 'pick';
        play(name, name === 'eagle' ? 0.18 : 0.34, x, 0.14, 'gate', 1, 'fx', true);
        break;
      }
      case 'skill':
        play(heroSounds[b.hero], b.hero === 3 ? 0.35 : 0.58, x, 0, 'skill', 0.86, 'fx', true);
        break;
      case 'ready':
        play('tick', 0.25, 0, 1, 'ready', 1.3);
        break;
      case 'boss':
        play('horn', 0.43, 0, 1, 'boss', 1, 'fx', true);
        play('roar', 0.23, 0, 1, 'roar', 0.92);
        break;
      case 'fall':
        play('slain', 0.39, v.x, 0, 'fall', 0.87, 'fx', true);
        break;
      case 'lost':
        play('rock', 0.44, x, 0, 'lost', 0.78, 'fx', true);
        break;
    }
  }
  function finish(won) {
    play(won ? 'victory' : 'defeat', won ? 0.56 : 0.4, 0, 0, 'finish', 1, 'music', true);
  }
  return { init, update, ui, battle, finish, play, heroSounds };
})();
