'use strict';
const Paint = (() => {
  const names = ['horde', 'guard', 'relics'];
  const images = {};
  const field = document.querySelector('#field'),
    c = field.getContext('2d');
  const dust = document.querySelector('#dust'),
    dc = dust.getContext('2d');
  const media = (key) => window.embedded?.[key] || 'assets/' + key;
  const loads = new Map();
  // Decoding is keyed by the physical file. Only the newest request
  // publishes its sheets, so a delayed phone load cannot replace HD art.
  function decode(key) {
    if (!loads.has(key)) {
      const image = new Image();
      image.src = media(key + '.webp');
      const pending = image
        .decode()
        .then(() => image)
        .catch((err) => {
          if (loads.get(key) === pending) loads.delete(key);
          throw err;
        });
      loads.set(key, pending);
    }
    return loads.get(key);
  }
  async function load(name, mini) {
    const key = mini && names.includes(name) ? name + '-mini' : name;
    return { name, key, image: await decode(key) };
  }
  let generation = 0;
  // Each expansion ships four matching portraits, characters, weapons and bosses.
  const editions = [
    'guard',
    'mythic',
    'sentinels',
    'ascendants',
    'eclipse',
    'zenith',
    'storm',
    'verdant',
    'grove',
    'astral',
    'solstice',
    'celestial',
    'dragon',
    'aurora',
    'tempest',
    'jade',
    'meridian',
    'tides',
    'dream',
    'spire',
    'ember',
    'chronos',
    'carillon',
    'corona',
    'prism',
    'gale',
    'plume',
    'bloom',
    'talisman',
    'airship',
  ];
  const heroSheet = (id) => editions[id >> 2];
  const heroCell = (id) => (id >= 8 ? 4 + (id % 4) : id >= 4 ? id - 4 : id + 12);
  const weaponSheet = (id) => (id >= 12 ? editions[(id - 8) >> 2] : 'relics');
  // Match the exact loan, hero and gate rolls for this battle, including older checkpoints.
  function sheets(level, save = {}, version = World.combatVersion, practice = false) {
    const l = World.stage(level, version);
    const weapon = level > save.next ? World.expedition(level, version).weapon : save.weapon;
    const requested = new Set([
      ...names,
      l.region[2],
      heroSheet(save.hero),
      weaponSheet(weapon),
      bossSheet(l),
    ]);
    if (!practice)
      for (const gate of Battle.gates(l, version)) {
        for (const o of gate.options) if (o.kind === 'weapon') requested.add(weaponSheet(o.v));
      }
    return requested;
  }
  async function activate(requested, mini) {
    const request = ++generation;
    const fetchSheets = (small) => Promise.all([...requested].map((name) => load(name, small)));
    let sheets;
    try {
      sheets = await fetchSheets(mini);
    } catch (error) {
      if (!mini || request !== generation) throw error;
      // Use a single resolution throughout the HUD and battlefield if
      // any mobile variant has not yet reached the web host.
      mini = false;
      sheets = await fetchSheets(false);
    }
    if (request !== generation) return;
    const needed = new Set();
    for (const { name, key, image } of sheets) {
      needed.add(key);
      if (images[name] && images[name] !== image) release(name);
      images[name] = image;
    }
    for (const name of Object.keys(images)) if (!requested.has(name)) release(name);
    for (const key of loads.keys()) if (!needed.has(key)) loads.delete(key);
    // Keep HTML icons on the same decoded sheets as the battlefield.
    document.body.classList.toggle('compact-art', mini);
  }
  function release(name) {
    delete images[name];
    const first = offsets[name];
    if (first !== undefined) for (let j = 0; j < 16; j++) tiles.delete(first + j);
    if (name === 'horde' || name === 'guard') {
      soldiers.clear();
      auras.clear();
    }
  }
  async function prepare(level, save = {}, version = World.combatVersion, practice = false) {
    const mini =
      !window.embedded &&
      (mode === 'low' || (mode === 'auto' && Math.min(W, H) <= 600 && unit * ratio <= 108));
    return activate(sheets(level, save, version, practice), mini);
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const tiles = new Map(),
    lights = new Map(),
    // Stable bins preserve draw order without per-frame comparison sorting.
    layers = Array.from({ length: 96 }, () => []),
    layerSize = new Uint16Array(96),
    sparks = [],
    shadow = document.createElement('canvas'),
    maxCorpses = 20;
  function shadowAt(x, y, w, h) {
    if (shadow.width !== 64) {
      shadow.width = 64;
      shadow.height = 24;
      const ctx = shadow.getContext('2d');
      ctx.scale(32, 12);
      const grad = ctx.createRadialGradient(1, 1, 0, 1, 1, 1);
      grad.addColorStop(0, '#080710d9');
      grad.addColorStop(0.66, '#100d10a2');
      grad.addColorStop(1, '#0c0a1000');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 2, 2);
    }
    c.drawImage(shadow, x - w, y - h, w * 2, h * 2);
  }
  let cast = null,
    fireTime = -10,
    lean = 0,
    fallTime = 0,
    aftermathTime = 0,
    mode = 'auto',
    economy = false,
    slow = 0,
    frames = 0;
  function quality(value) {
    const low = value === 'low';
    if (value === mode) return;
    mode = value;
    economy = low;
    slow = frames = 0;
    size();
  }
  let W,
    H,
    unit,
    zoom,
    ratio,
    particles = [],
    shakes = 0;
  // The scenery is a separate stationary layer. Only the transparent action canvas is cleared each frame.
  const bg = document.querySelector('#realm');
  let cached = '';
  let ember,
    lastDust = -100;
  const motes = Array.from({ length: 88 }, () => [
    Math.random(),
    Math.random(),
    0.5 + 1.6 * Math.random(),
    Math.random(),
  ]);
  function size() {
    const prevW = W, prevH = H, prevRatio = ratio;
    W = Math.max(1, innerWidth);
    H = Math.max(1, innerHeight);
    const pixels = economy ? 740000 : mode === 'high' ? 3600000 : 2000000;
    ratio = Math.min(devicePixelRatio || 1, economy ? 1 : 2, Math.sqrt(pixels / (W * H)));
    document.body.classList.toggle('low', economy);
    if (W === prevW && H === prevH && ratio === prevRatio) return;
    for (const [el, ct] of [
      [field, c],
      [dust, dc],
    ]) {
      const scale = el === dust ? Math.min(ratio, 1, Math.sqrt(600000 / (W * H))) : ratio;
      const width = Math.max(1, Math.round(W * scale));
      const height = Math.max(1, Math.round(H * scale));
      // Reassigning even an unchanged dimension clears the backing store.
      if (el.width !== width) el.width = width;
      if (el.height !== height) el.height = height;
      ct.setTransform(scale, 0, 0, scale, 0, 0);
    }
    unit = Math.min(W * 0.134, H * 0.094);
    zoom = Math.max(1, Math.min(1.47, 1.58 - (W / H) * 0.37));
    cached = '';
  }
  size();
  window.addEventListener('resize', size);
  function idle(t) {
    // Don't wake a 90/120 Hz panel just to discard the next few callbacks.
    // The timer is the only cadence limiter. Some engines invoke the next
    // animation frame immediately after it fires, others wait for vsync.
    const interval = economy ? 1 / 15 : 1 / 30;
    if (reduced.matches) return 0;
    if (t - lastDust < interval - 0.003) return Math.ceil((interval - t + lastDust) * 1000);
    lastDust = t;
    dc.clearRect(0, 0, W, H);
    if (!ember) {
      ember = document.createElement('canvas');
      ember.width = ember.height = 32;
      const e = ember.getContext('2d');
      e.fillStyle = '#ffcf68';
      e.shadowBlur = 7;
      e.shadowColor = '#ff8400';
      e.beginPath();
      e.ellipse(16, 16, 3, 5.6, 0.51, 0, Math.PI * 2);
      e.fill();
    }
    // Keep an even ember density on a small display. A phone previously
    // paid for the desktop's 88 overlapping glow sprites at every refresh.
    const count = Math.min(economy ? 32 : 88, Math.max(18, Math.ceil((W * H) / (economy ? 15000 : 7800))));
    for (let i = 0; i < count; i++) {
      const [x, y, r, k] = motes[i];
      dc.globalAlpha = ((0.46 + 0.43 * Math.sin(t * 1.7 + x * 50)) * r) / 2;
      dc.drawImage(
        ember,
        W * x + Math.sin(k * 10 + t * 0.47) * 23 - r * 4,
        H * (1 - ((y + t * 0.028 * r) % 1)) - r * 4,
        r * 8,
        r * 8,
      );
    }
    return Math.floor(interval * 1000);
  }
  const screenY = (y) => y * H;
  const half = (y) => Math.min((0.087 + y * 0.337) * W * zoom, W * 0.491);
  const screenX = (x, y) => W / 2 + x * half(y);
  const scale = (y) => 0.48 + 0.65 * y;
  const decorCache = [],
    motePaths = [];
  let decorTick = -1;
  function scenery(ch) {
    if (decorCache[ch]) return decorCache[ch];
    const color =
      ch >= 10
        ? [
            '#7dfffb',
            '#f1feff',
            '#ffdb87',
            '#c1a8ff',
            '#a2ffb3',
            '#ffc7a6',
            '#ffa25c',
            '#b2efff',
            '#7cffe4',
            '#d89bff',
            '#ff732f',
            '#fffab7',
            '#ffb04b',
            '#83efff',
            '#a6ff99',
            '#fc72ff',
            '#ffb856',
            '#87feff',
            '#ff5478',
            '#95c5ff',
            '#59ffe1',
            '#fff195',
            '#d7a2ff',
            '#98cfff',
            '#aeffc8',
            '#fff3ae',
            '#ff9e59',
            '#adfaff',
            '#afffff',
            '#fff397',
            '#ffa6fb',
            '#fffaaf',
            '#ffdf77',
            '#99ffc7',
            '#ff741c',
            '#acdaff',
            '#dc9eff',
            '#ff9e3a',
            '#bbfcff',
            '#fff49f',
            '#87fff5',
            '#a0ff91',
            '#ffbd62',
            '#b5deff',
            '#fac2ff',
            '#ffbf6a',
            '#7fe5ff',
            '#ff7a47',
            '#9ffbff',
            '#acf379',
            '#ffe983',
            '#dd9fff',
            '#8cfaff',
            '#ffa43b',
            '#fff591',
            '#b7edff',
            '#ffd0df',
            '#ffdc7f',
            '#d3acff',
            '#98ffda',
            '#ffdc7f',
            '#b7f9ff',
            '#ff8952',
            '#ddaeff',
            '#fcfeca',
            '#ffbe65',
            '#ff94e9',
            '#b6edff',
            '#baff70',
            '#ffba4b',
            '#ff96f5',
            '#69deff',
            '#73ffec',
            '#ff993c',
            '#a0eaff',
            '#db9fff',
            '#c8ff6a',
            '#ffbdcd',
            '#c692ff',
            '#ffe093',
            '#c1ffff',
            '#ff8651',
            '#f5b5ff',
            '#ffdc79',
            '#fff595',
            '#cffcff',
            '#ff5073',
            '#5fffd1',
            '#ffc7df',
            '#ffcf66',
            '#b4ff44',
            '#5ecaff',
            '#75fff1',
            '#509fff',
            '#ffba40',
            '#ef86ff',
            '#baffff',
            '#ff862a',
            '#ebaaff',
            '#ffefaa',
            '#5bfbe5',
            '#bcff79',
            '#ff81ff',
            '#ffb24c',
            '#ff8229',
            '#9bffc7',
            '#75d2ff',
            '#ffdb75',
            '#ff8170',
            '#93ffad',
            '#e6acff',
            '#ffdb63',
            '#ffb04e',
            '#8effd8',
            '#acaaff',
            '#ffdf9a',
          ][ch - 10]
        : ch === 4
          ? '#e1faff'
          : ch === 3
            ? '#aeff82'
            : '#ffd788';

    const starlight = [
      45, 46, 48, 49, 53, 58, 60, 61, 62, 65, 67, 68, 73, 77, 80, 81, 82, 85, 87, 88, 90, 92, 95, 96, 99, 101,
      103, 105, 108, 109, 112, 113, 115, 117, 121, 122, 125,
    ].includes(ch);
    const falling = [
      1, 4, 11, 15, 17, 19, 22, 24, 27, 28, 29, 31, 33, 34, 35, 37, 40, 41, 43, 45, 47, 48, 51, 52, 54, 56,
      58, 59, 64, 65, 66, 69, 70, 71, 75, 78, 79, 83, 84, 86, 89, 91, 93, 94, 97, 98, 100, 102, 104, 106, 107,
      110, 111, 114, 116, 118, 119, 120, 123, 124,
    ].includes(ch);
    const diamond =
      ch === 125 ||
      ch === 119 ||
      ch === 116 ||
      ch === 112 ||
      ch === 108 ||
      ch === 105 ||
      ch === 101 ||
      ch === 96 ||
      ch === 93 ||
      ch === 90 ||
      ch === 87 ||
      ch === 88 ||
      ch === 84 ||
      ch === 85 ||
      ch === 79 ||
      ch === 80 ||
      ch === 70 ||
      ch === 72 ||
      ch === 66 ||
      ch === 69 ||
      ch === 64 ||
      ch === 59 ||
      ch === 54 ||
      ch === 34 ||
      ch === 35 ||
      ch === 41 ||
      ch === 43 ||
      ch === 51 ||
      ch === 47;
    return (decorCache[ch] = { color, falling, starlight, diamond });
  }
  function background(b) {
    const l = b.level;
    if (cached !== l.n) {
      const ctx = bg.getContext('2d', { alpha: false });
      bg.width = field.width;
      bg.height = field.height;
      ctx.scale(ratio, ratio);
      const key = l.region[2],
        i = images[key],
        v = l.region[3];
      const tiles = key.startsWith('regions') ? 2 : 1;
      const sw = i.width / tiles,
        sh = i.height / tiles;
      const trim =
        l.chapter >= 50
          ? sh * 0.177
          : l.chapter >= 46
            ? sh * 0.132
            : l.chapter >= 42
              ? sh * 0.119
              : l.chapter >= 22
                ? sh * 0.112
                : l.chapter >= 18
                  ? sh * 0.15
                  : 0;
      ctx.drawImage(
        i,
        sw * (v % tiles) + 1,
        sh * Math.floor(v / tiles) + 1 + trim,
        sw - 2,
        sh - 2 - trim,
        (W * (1 - zoom)) / 2,
        0,
        W * zoom,
        H,
      );
      const tint = ctx.createLinearGradient(0, 0, 0, H);
      tint.addColorStop(0, '#000d1d60');
      tint.addColorStop(0.42, '#110e0d10');
      tint.addColorStop(1, '#0c0b1336');
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, W, H);
      if (Math.floor((l.n - 1) / 10) % 2) {
        ctx.fillStyle = ['#3549a02f', '#cb521624', '#331c6b3b'][l.n % 3];
        ctx.fillRect(0, 0, W, H);
      }
      cached = l.n;
      decorTick = -1;
    }

    if (reduced.matches) return;
    const decor = scenery(l.chapter);
    c.fillStyle = decor.color;
    const { starlight, falling, diamond } = decor;
    // Slow ambient motion can reuse geometry across frames. Keep the glow at display rate.
    const tick = Math.floor(b.time * (economy ? 20 : 30)),
      refresh = tick !== decorTick;
    decorTick = tick;
    // Stagger the twinkle of four groups. One fill per group instead of per spark.
    for (let phase = 0; phase < 4; phase++) {
      c.globalAlpha = 0.35 + 0.26 * Math.sin((phase * Math.PI) / 2 + b.time * 2);
      let path = motePaths[phase];
      if (refresh) {
        path = motePaths[phase] = new Path2D();
        for (let i = phase; i < (economy ? 22 : 64); i += 4) {
          const [x, y, r] = motes[i];
          const cx = x * W + 14 * Math.sin(b.time * 0.81 + r * 3);
          const cy = H * ((y + b.time * 0.034 * r) % 1) * (falling ? 1 : -1) + (falling ? 0 : H);
          if (diamond) {
            const dx = Math.cos(i + b.time) * r * 1.9;
            path.moveTo(cx + dx, cy);
            path.lineTo(cx, cy + r * 2);
            path.lineTo(cx - dx, cy);
            path.lineTo(cx, cy - r * 2);
            path.closePath();
          } else if (starlight) {
            path.moveTo(cx, cy - 3 * r);
            path.lineTo(cx + r * 0.7, cy - r * 0.4);
            path.lineTo(cx + r * 2, cy);
            path.lineTo(cx, cy + r * 0.6);
            path.lineTo(cx, cy + 3 * r);
            path.lineTo(cx - r * 0.55, cy + r * 0.3);
            path.lineTo(cx - 2 * r, cy);
            path.lineTo(cx - r * 0.55, cy - r * 0.4);
            path.closePath();
          } else if (l.chapter === 118 || l.chapter === 120) {
            const dx = r * Math.sin(i + 2 * b.time) * 2.5;
            path.moveTo(cx + dx, cy - r);
            path.quadraticCurveTo(cx - 2 * r, cy - 2 * r, cx - dx, cy + 2 * r);
            path.quadraticCurveTo(cx + 3 * r, cy + r, cx + dx, cy - r);
          } else if (l.chapter === 56) {
            path.moveTo(cx, cy);
            path.lineTo(cx + 1, cy);
            path.lineTo(cx - r * 2, cy + r * 8);
            path.closePath();
          } else if (l.chapter === 33) path.rect(cx, cy, 1, r * 6);
          else if (
            l.chapter === 30 ||
            l.chapter === 38 ||
            l.chapter === 50 ||
            l.chapter === 74 ||
            l.chapter === 76
          ) {
            path.moveTo(cx + r * 2, cy);
            path.arc(cx, cy, r * 2, 0, Math.PI * 2);
          } else path.rect(cx - r * 0.8, cy - r * 0.8, r * 1.6, r * 1.6);
        }
      }
      if (l.chapter === 30 || l.chapter === 38 || l.chapter === 50 || l.chapter === 74 || l.chapter === 76) {
        c.strokeStyle = c.fillStyle;
        c.lineWidth = 1;
        c.stroke(path);
      } else c.fill(path);
    }
    c.globalAlpha = 1;
  }
  const offsets = {
    guard: 0,
    horde: 16,
    relics: 32,
    mythic: 48,
    sentinels: 64,
    ascendants: 80,
    eclipse: 96,
    zenith: 112,
    storm: 128,
    verdant: 144,
    grove: 160,
    astral: 176,
    solstice: 192,
    celestial: 208,
    dragon: 224,
    aurora: 240,
    tempest: 256,
    jade: 272,
    meridian: 288,
    tides: 304,
    dream: 320,
    spire: 336,
    ember: 352,
    chronos: 368,
    carillon: 384,
    corona: 400,
    prism: 416,
    gale: 432,
    plume: 448,
    bloom: 464,
    talisman: 480,
    airship: 496,
  };
  // Most soldiers occupy a small number of physical pixels. Cache one
  // antialiased raster per size band and draw it at native scale on the hot path.
  // Only infantry and escort use stamps. Direct indexing saves a Map lookup
  // per draw. FIFO rings bound the number of live bitmaps after DPI changes.
  function stampCache(capacity, slots) {
    const data = new Array(slots);
    const order = new Uint16Array(capacity);
    let cursor = 0,
      count = 0;
    return {
      data,
      clear() {
        for (let i = 0; i < count; i++) {
          data[order[i]]?.close?.();
          data[order[i]] = undefined;
        }
        count = cursor = 0;
      },
      store(key, image) {
        if (count === capacity) {
          const id = order[cursor];
          data[id].close?.();
          data[id] = undefined;
        } else count++;
        order[cursor] = key;
        cursor = (cursor + 1) % capacity;
        data[key] = image;
        return image;
      },
    };
  }
  const soldiers = stampCache(160, 32 * 32);

  // Anchors on the painted horde sheet, in a 100 × 100 cell. The four
  // orc poses have different axe positions. Other units have one pose each.
  const armament = [
    ['#ff8534', 7, 74, 'M19 54 L4 72 L14 78 L21 69'],
    ['#ff8534', 8, 77, 'M19 53 L5 76 L15 80 L20 60'],
    ['#ff8534', 9, 69, 'M12 52 L6 68 L18 74 L22 61'],
    ['#ff8534', 8, 68, 'M20 50 L4 67 L14 74 L21 60'],
    ['#ff4137', 81, 51, 'M77 37 L86 50 L80 64 L76 52 L86 41 M69 25 L82 30 L92 25'],
    ['#ffb634', 91, 50, 'M55 44 L94 51 L84 46 M94 51 L83 53 M73 14 Q88 27 82 43'],
    ['#da52ff', 21, 14, 'M21 5 L26 13 L22 21 L17 13 Z M85 34 L89 40 L83 43 L80 38 Z'],
    ['#ff4323', 55, 55, 'M45 53 L49 56 M62 53 L58 56 M47 66 L48 71 M59 66 L58 71'],
    ['#ffb75a', 14, 53, 'M10 30 L3 55 L20 62 L29 37 M12 46 L18 42 L20 50 L14 54 Z'],
    ['#ff4024', 85, 82, 'M5 74 L19 89 L22 76 M96 78 L80 94 L79 82'],
    ['#ff6c11', 76, 8, 'M65 21 Q68 8 76 8 M68 4 L71 7 M81 6 L89 3 M81 12 L85 16'],
    ['#55cfff', 86, 81, 'M8 40 L18 33 L20 43 L13 48 M70 40 L76 33 L84 42 L78 48 M80 81 L86 73 L86 87'],
  ];
  function equipment(idx) {
    const gear = armament[idx];
    if (gear.art) return gear.art;
    const [tint, x, y, engraving] = gear;
    const art = (gear.art = document.createElement('canvas'));
    art.width = art.height = 144;
    const q = art.getContext('2d');
    q.scale(1.44, 1.44);
    const path = new Path2D(engraving);
    q.lineJoin = q.lineCap = 'round';
    q.strokeStyle = tint;
    q.shadowBlur = 6;
    q.shadowColor = tint;
    q.lineWidth = 3.6;
    q.stroke(path);
    q.shadowBlur = 0;
    q.lineWidth = 1.45;
    q.strokeStyle = '#fff8d5';
    q.stroke(path);
    if (idx !== 7) {
      q.drawImage(haloTexture(tint), x - 14, y - 14, 28, 28);
      q.translate(x, y);
      q.fillStyle = '#fffbe4';
      q.fill(new Path2D('M0 -9 L2 -2 L7 0 L2 2 L0 9 L-2 2 L-7 0 L-2 -2 Z'));
    }
    return art;
  }
  // Rim shapes distinguish frost, burn and simultaneous effects even when
  // their colours are hard to see. Keep faces and the HP bar clear.
  const statusArt = [];
  function statusRim(kind) {
    if (statusArt[kind]) return statusArt[kind];
    const art = (statusArt[kind] = document.createElement('canvas'));
    art.width = art.height = 144;
    const q = art.getContext('2d');
    q.translate(72, 76);
    q.scale(0.9, 0.9);
    q.lineJoin = 'round';
    for (let side = 0; side < 2; side++) {
      q.scale(-1, 1);
      const ice = kind === 1 || (kind === 3 && !side);
      const edge = q.createLinearGradient(0, -6, 0, 49);
      edge.addColorStop(0, ice ? '#e5ffff' : '#f74616');
      edge.addColorStop(0.65, ice ? '#5ee4ff' : '#ffae1a');
      edge.addColorStop(1, ice ? '#197dc4' : '#ffe97b');
      const path = new Path2D(
        ice
          ? 'M9 49 L19 25 L25 32 L47 -5 L43 26 L58 18 L46 40 L31 48 Z'
          : 'M11 47 Q26 33 23 19 L32 28 Q44 15 37 -6 Q53 4 46 28 L55 18 Q59 47 11 47 Z',
      );
      q.lineWidth = 2;
      q.strokeStyle = ice ? '#0d3a61' : '#822012';
      q.stroke(path);
      q.fillStyle = edge;
      q.fill(path);
      q.strokeStyle = ice ? '#e9ffff' : '#fffad6';
      q.lineWidth = 2.8;
      q.stroke(
        new Path2D(
          ice
            ? 'M11 48 L19 27 L24 35 L45 0 L34 39 L54 21 M27 47 L34 39'
            : 'M15 45 Q30 43 29 32 L34 37 Q43 32 44 20 Q48 34 39 40',
        ),
      );
    }
    return art;
  }
  // A burning or frozen troop uses the same depth order as the rest of the army.
  // Bake its coloured rim and halo into the size-band stamp to avoid changing
  // blend mode twice per soldier. Keep these larger stamps in their own bounded cache.
  const auras = stampCache(192, 32 * 32 * 16);
  function auraStamp(stamp, px, key, kind, edge) {
    // Low two bits encode frost/fire. The next two select a bright or
    // fading impact, so hit glints stay at the correct depth in a crowd.
    const id = key * 16 + kind;
    const glint = kind >> 2;
    kind &= 3;
    // A hit on an ordinary soldier has a radius of 0.52 * px. Include
    // the whole shadow below it without a frost/fire margin on all sides.
    const width = px + edge * 2;
    const height = kind ? width : edge + stamp.height;
    const center = px / 2 + edge;
    const canvas =
      typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(width, height)
        : document.createElement('canvas');
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const q = canvas.getContext('2d');
    q.drawImage(stamp, edge, edge);
    if (kind) {
      q.globalCompositeOperation = 'source-atop';
      q.fillStyle = kind === 1 ? '#6ad4ff4a' : kind === 2 ? '#ff4c2036' : '#cc8dff48';
      q.fillRect(0, 0, canvas.width, canvas.height);
      q.globalCompositeOperation = 'destination-over';
      const gradient = q.createRadialGradient(center, center, 0, center, center, center);
      gradient.addColorStop(0, '#ffffffed');
      gradient.addColorStop(0.54, kind === 1 ? '#55ceffb3' : kind === 2 ? '#ff6424b3' : '#d091ffbd');
      gradient.addColorStop(1, kind === 1 ? '#278aff00' : kind === 2 ? '#ff3d1200' : '#ba76ff00');
      q.fillStyle = gradient;
      q.fillRect(0, 0, canvas.width, canvas.height);
      q.globalCompositeOperation = 'source-over';
      q.drawImage(statusRim(kind), 0, 0, width, width);
    }
    if (glint) {
      const gleam = q.createRadialGradient(center, center, 0, center, center, px * 0.52);
      gleam.addColorStop(0, '#fff1c8');
      gleam.addColorStop(1, '#fff1c800');
      q.globalCompositeOperation = 'lighter';
      q.globalAlpha = glint === 2 ? 0.51 : 0.18;
      q.fillStyle = gleam;
      q.fillRect(0, 0, canvas.width, canvas.height);
    }
    return auras.store(id, canvas.transferToImageBitmap?.() || canvas);
  }
  function soldier(sheet, idx, x, y, s, aura = 0, pixels = false) {
    if (sheet === 'guard' && s * ratio > 112) return tile(sheet, idx, x, y, s);
    const px = Math.max(8, Math.round((s * ratio) / 4) * 4);
    const key = (offsets[sheet] + idx) * 32 + (px >> 2);
    const pad = aura & 3 ? px / 4 : aura ? Math.ceil(px * 0.02) : 0;
    // A cached burning/frozen unit already contains its base frame. Keep the
    // normal sprite out of the hot cache until we actually need it.
    let stamp = aura ? auras.data[key * 16 + aura] : soldiers.data[key];
    if (!stamp) {
      stamp = soldiers.data[key] || makeSoldier(sheet, idx, px, key);
      if (aura) stamp = auraStamp(stamp, px, key, aura, pad);
    }
    const tx = Math.round(x * ratio - px / 2) - pad,
      ty = Math.round(y * ratio - px) - pad;
    if (pixels || ratio === 1) c.drawImage(stamp, tx, ty);
    else c.drawImage(stamp, tx / ratio, ty / ratio, stamp.width / ratio, stamp.height / ratio);
  }
  function makeSoldier(sheet, idx, px, key) {
    let stamp =
      typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(px, px) : document.createElement('canvas');
    stamp.width = px;
    stamp.height = px + Math.ceil(px * 0.18);
    const ctx = stamp.getContext('2d'),
      original = images[sheet],
      cell = original.width / 4;
    // Stamp the contact shadow once. Drawing normal infantry now takes one blit.
    const shade = ctx.createRadialGradient(px * 0.5, px, 0, px * 0.5, px, px * 0.49);
    shade.addColorStop(0, '#080710dc');
    shade.addColorStop(0.63, '#0e0a13a2');
    shade.addColorStop(1, '#0c0a1000');
    ctx.save();
    ctx.translate(0, px);
    ctx.scale(1, 0.3);
    ctx.translate(0, -px);
    ctx.fillStyle = shade;
    ctx.fillRect(0, px * 0.5, px, px);
    ctx.restore();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      original,
      cell * (idx % 4) + 2,
      Math.floor(idx / 4) * cell + 2,
      cell - 4,
      cell - 4,
      0,
      0,
      px,
      px,
    );
    if (sheet === 'horde') ctx.drawImage(equipment(idx), 0, 0, px, px);
    if (stamp.transferToImageBitmap) stamp = stamp.transferToImageBitmap();
    return soldiers.store(key, stamp);
  }
  function tile(sheet, idx, x, y, s, target = c, i = images[sheet]) {
    if (sheet === 'horde' && idx >= 16) {
      target.drawImage(relicMask(idx - 16), x-s/2, y-s, s, s);
      return;
    }
    const n = sheet === 'lords' ? 3 : 4,
      cell = i.width / n;
    let h = cell,
      sy = Math.floor(idx / n) * cell;
    if (sheet === 'eclipse' || sheet === 'zenith' || sheet === 'storm' || sheet === 'verdant') {
      const row = Math.floor(idx / 4);
      // The four painted rows have slightly different heights.
      const bounds =
        sheet === 'verdant'
          ? [0, 0.244, 0.5, 0.75, 1]
          : sheet === 'storm'
            ? [0, 0.241, 0.498, 0.734, 1]
            : sheet === 'zenith'
              ? [0, 0.24, 0.497, 0.725, 1]
              : [0, 0.236, 0.502, 0.732, 1];
      sy = bounds[row] * i.height;
      h = (bounds[row + 1] - bounds[row]) * i.height;
    }
    if (sheet === 'chronos') {
      const bounds = [0, 313, 627, 932, 1254],
        row = idx >> 2;
      sy = (bounds[row] * i.height) / 1254;
      h = ((bounds[row + 1] - bounds[row]) * i.height) / 1254;
    }
    if (sheet === 'ember') {
      const bounds = [0, 316, 626, 928, 1254],
        row = idx >> 2;
      sy = (bounds[row] * i.height) / 1254;
      h = ((bounds[row + 1] - bounds[row]) * i.height) / 1254;
    }
    if (sheet === 'tempest') {
      const bounds = [0, 310, 627, 936, 1254],
        row = idx >> 2;
      sy = (bounds[row] * i.height) / 1254;
      h = ((bounds[row + 1] - bounds[row]) * i.height) / 1254;
    }
    if (sheet === 'aurora') {
      const bounds = [0, 303, 627, 935, 1254],
        row = idx >> 2;
      sy = (bounds[row] * i.height) / 1254;
      h = ((bounds[row + 1] - bounds[row]) * i.height) / 1254;
    }
    if (sheet === 'dragon') {
      const bounds = [0, 295, 625, 935, 1254],
        row = idx >> 2;
      sy = (bounds[row] * i.height) / 1254;
      h = ((bounds[row + 1] - bounds[row]) * i.height) / 1254;
    }
    if (sheet === 'celestial') {
      const bounds = [0, 306, 621, idx % 4 === 1 ? 899 : 911, 1254];
      const row = Math.floor(idx / 4);
      sy = (bounds[row] * i.height) / 1254;
      h = ((bounds[row + 1] - bounds[row]) * i.height) / 1254;
    }
    if (sheet === 'solstice') {
      // The wings reach the edge of the painted weapon row.
      const bounds = [0, 295, 600, idx % 4 < 2 ? 899 : 891, 1222];
      const row = Math.floor(idx / 4);
      sy = (bounds[row] * i.height) / 1254;
      h = ((bounds[row + 1] - bounds[row]) * i.height) / 1254;
    }
    if (sheet === 'guard' && idx >= 8) {
      const scale = i.height / 1254;
      if (idx < 12) h = 227 * scale;
      else ((sy = 854 * scale), (h = 395 * scale));
    }
    // Most characters are drawn at a small fraction of the sprite sheet's size.
    // Reuse a downscaled copy to keep mobile draw calls inexpensive.
    if (target === c && sheet !== 'lords' && s * ratio <= 108) {
      const id = idx + offsets[sheet];
      let image = tiles.get(id);
      if (!image) {
        image = document.createElement('canvas');
        image.width = 108;
        image.height = Math.ceil((108 * h) / cell);
        const ctx = image.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(i, cell * (idx % n) + 2, sy + 2, cell - 4, h - 4, 0, 0, image.width, image.height);
        tiles.set(id, image);
      }
      c.drawImage(image, x - s / 2, y - (s * h) / cell, s, (s * h) / cell);
      return;
    }
    target.drawImage(
      i,
      cell * (idx % n) + 2,
      sy + 2,
      cell - 4,
      h - 4,
      x - s / 2,
      y - (s * h) / cell,
      s,
      (s * h) / cell,
    );
  }
  function oval(x, y, rx, ry, col, stroke = false) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    if (stroke) {
      c.strokeStyle = col;
      c.stroke();
    } else {
      c.fillStyle = col;
      c.fill();
    }
  }
  function line(x1, y1, x2, y2, col, lw) {
    c.lineWidth = lw;
    c.strokeStyle = col;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }
  function haloTexture(col) {
    // Reuse a 64-pixel light texture per colour for all projectiles and impacts.
    let sprite = lights.get(col);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 64;
      const ctx = sprite.getContext('2d'),
        g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, col);
      g.addColorStop(1, col + '00');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      lights.set(col, sprite);
    }
    return sprite;
  }
  function light(x, y, r, col, amt = 0.72) {
    const sprite = haloTexture(col);
    const alpha = c.globalAlpha,
      operation = c.globalCompositeOperation;
    c.globalAlpha = Math.min(1, alpha * amt);
    if (operation !== 'lighter') c.globalCompositeOperation = 'lighter';
    c.drawImage(sprite, x - r, y - r, 2 * r, 2 * r);
    if (operation !== 'lighter') c.globalCompositeOperation = operation;
    c.globalAlpha = alpha;
  }
  const lettering = new Map();
  function caption(value, x, y, px, width) {
    const text = String(value);
    let stamp = lettering.get(text);
    if (!stamp) {
      stamp = document.createElement('canvas');
      const q = stamp.getContext('2d');
      const font = '600 54px Golos, sans-serif';
      q.font = font;
      stamp.width = Math.ceil(q.measureText(text).width) + 18;
      stamp.height = 86;
      q.font = font;
      q.textAlign = 'center';
      q.textBaseline = 'middle';
      q.lineWidth = 6;
      q.lineJoin = 'round';
      q.strokeStyle = '#160f11c9';
      q.fillStyle = '#fffae7';
      q.strokeText(text, stamp.width / 2, 43);
      q.fillText(text, stamp.width / 2, 43);
      if (lettering.size >= 90) lettering.delete(lettering.keys().next().value);
      lettering.set(text, stamp);
    }
    const w = Math.min(width, (stamp.width * px) / 54),
      h = (stamp.height * px) / 54;
    c.drawImage(stamp, x - w / 2, y - h / 2, w, h);
  }
  document.fonts?.ready.then(() => lettering.clear());
  const panels = new Map();
  function gatePanel(w, h, base, lightCol, lit) {
    const key = base + String(lit) + String(economy);
    let stamp = panels.get(key);
    if (!stamp) {
      stamp = document.createElement('canvas');
      stamp.width = 568;
      stamp.height = 192;
      const q = stamp.getContext('2d');
      q.translate(284, 168);
      const back = q.createLinearGradient(0, -144, 0, 0);
      back.addColorStop(0, base + 'ef');
      back.addColorStop(0.66, base + 'bd');
      back.addColorStop(1, lightCol + '70');
      q.shadowColor = lightCol;
      q.shadowBlur = economy ? 0 : lit ? 15 : 7;
      q.lineWidth = lit ? 4 : 2;
      q.strokeStyle = lightCol;
      q.fillStyle = back;
      q.beginPath();
      q.moveTo(-256, 0);
      q.lineTo(-256, -120);
      q.lineTo(-184, -137);
      q.lineTo(0, -144);
      q.lineTo(184, -137);
      q.lineTo(256, -120);
      q.lineTo(256, 0);
      q.closePath();
      q.fill();
      q.stroke();
      q.shadowBlur = 0;
      for (const side of [-1, 1]) {
        const end = side * 256;
        const shine = q.createLinearGradient(end - 5, 0, end + 5, 0);
        shine.addColorStop(0, '#723b12');
        shine.addColorStop(0.5, '#ffec9f');
        shine.addColorStop(1, '#9f5814');
        q.fillStyle = shine;
        q.fillRect(end - 5, -131, 10, 131);
        q.fillStyle = lightCol;
        q.beginPath();
        q.ellipse(end, -131, 7, 9, 0, 0, Math.PI * 2);
        q.fill();
      }
      panels.set(key, stamp);
    }
    c.drawImage(stamp, (-284 * w) / 512, (-168 * h) / 144, (568 * w) / 512, (192 * h) / 144);
  }
  // The gold wings frame the selected route. Reuse the same ornament
  // above the squad after collection, without scaling the amount or label.
  const wings = [];
  function prizeWings(tier, x, y, d) {
    let stamp = wings[tier];
    if (!stamp) {
      stamp = wings[tier] = document.createElement('canvas');
      stamp.width = 224;
      stamp.height = 96;
      const q = stamp.getContext('2d');
      q.translate(112, 48);
      q.lineWidth = 3;
      q.strokeStyle = '#583619';
      const gold = q.createLinearGradient(0, -30, 0, 24);
      gold.addColorStop(0, '#fffce4');
      gold.addColorStop(0.45, '#ffdc7f');
      gold.addColorStop(1, '#c87628');
      q.fillStyle = gold;
      for (let side = 0; side < 2; side++) {
        q.scale(-1, 1);
        for (let j = 0; j <= tier; j++) {
          const y = 16 - j * 10, end = 50 + j * 14;
          q.beginPath();
          q.moveTo(20, y);
          q.quadraticCurveTo(end - 18, y, end, y - 16);
          q.quadraticCurveTo(end - 7, y + 9, 20, y + 11);
          q.stroke();
          q.fill();
        }
      }
    }
    c.drawImage(stamp, x - d * 1.167, y - d / 2, d * 2.334, d);
  }
  // Crest, rank vanes and pointer share one stamp. Keys are independent
  // of the rolled amount, the weapon index and the width of the field.
  const gateCrests = stampCache(36, 14 * 8);
  const crests = {
    add:   [0, 5, 'M28 0L45 -13L53 -12L39 4L29 10Z'],
    mul:   [1, 7, 'M28 6Q45 3 55 -18L54 -3Q46 10 30 14Z'],
    host:  [2, 4, 'M28 -9L41 1L58 -20L53 8L31 16Z'],
    drain: [3, 6, 'M24 7L42 -13L59 -8L44 -3L33 13Z'],
    rain:  [4, 9, 'M38 -21H44V1L52 -5L41 14L30 -5L38 1Z'],
    guard: [5, 3, 'M27 -4L43 -12L55 -6L49 8L34 16Z'],
    mage:  [6, 4, 'M27 5L39 -3L44 -17L48 -4L59 0L48 4L43 14L39 7Z'],
    eagle: [7, 8, 'M23 -1Q42 -2 62 -22Q56 0 29 10Z'],
    dwarf: [8, 6, 'M23 1L41 -10L56 -6L53 6L34 10Z'],
    ward:  [9, 3, 'M31 -5L45 -12L57 -5V5L45 13L31 5Z'],
    power: [10, 5, 'M24 4L56 -18L47 2L30 12Z'],
    speed: [11, 10, 'M28 -9L46 -12L58 -1L44 11L30 11L42 0Z'],
    heal:  [12, 4, 'M28 5Q33 -11 56 -11Q51 11 28 8Z'],
    weapon:[13, 7, 'M25 2L47 -11L57 -10L52 0L29 10Z'],
  };
  function gateCrest(name, tier, lit) {
    const [id, , vane] = crests[name];
    const key = id * 8 + (lit ? tier + 4 : 0);
    if (gateCrests.data[key]) return gateCrests.data[key];
    const stamp = document.createElement('canvas');
    stamp.width = 224;
    stamp.height = 112;
    const q = stamp.getContext('2d');
    q.translate(112, 56);
    q.lineJoin = q.lineCap = 'round';
    const host = name === 'host';
    const emblem = prizes[host ? 'mul' : name];
    const ink = emblem[0];
    const gold = q.createLinearGradient(0, -26, 0, 22);
    gold.addColorStop(0, '#fffdeb');
    gold.addColorStop(0.48, host ? '#ffca37' : ink);
    gold.addColorStop(1, host ? '#e57708' : '#966029');
    function jewel(path, fill, rim, width = 3) {
      q.fillStyle = fill;
      q.strokeStyle = rim;
      q.lineWidth = width;
      q.fill(path);
      q.stroke(path);
    }
    const feather = new Path2D(vane);
    for (const sign of [-1, 1]) {
      q.save();
      q.scale(sign, 1);
      const n = lit ? tier : 0;
      for (let j = n; j >= 0; j--) {
        q.save();
        q.translate(j * 15, (n * 0.5 - j) * (name === 'drain' || name === 'rain' ? -9 : 9));
        jewel(feather, gold, '#372020');
        q.restore();
      }
      q.restore();
    }
    if (lit) jewel(new Path2D('M-25 23L0 53L25 23Z'), '#fff0a2', '#643515');
    q.drawImage(haloTexture(ink), -48, -48, 96, 96);
    jewel(new Path2D('M0 -36L24 -24L35 0L24 24L0 36L-24 24L-35 0L-24 -24Z'), '#101d34', gold, 4);
    q.lineWidth = 6;
    q.strokeStyle = ink;
    q.stroke(new Path2D(name === 'weapon' ? 'M-14 -16L14 16M14 -16L-14 16M-18 7L-6 18M6 18L18 7' : emblem[1]));
    if (host) {
      jewel(new Path2D('M-32 -36L-15 -28L0 -51L15 -28L32 -36L22 -17L0 -23L-22 -17Z'), gold, '#753116');
      jewel(new Path2D('M0 -44L6 -34L0 -27L-6 -34Z'), '#df202d', '#fff4bd', 2);
    }
    return gateCrests.store(key, stamp);
  }
  const gateCharges = [];
  function chargeMarks(charge) {
    if (gateCharges[charge]) return gateCharges[charge];
    const stamp = gateCharges[charge] = document.createElement('canvas');
    stamp.width = 160;
    stamp.height = 32;
    const q = stamp.getContext('2d');
    for (let i = 0; i < 2; i++) {
      q.setTransform(1, 0, 0, 1, i ? 144 : 16, 16);
      q.fillStyle = i < charge ? '#fff5a8' : '#0b1528';
      q.strokeStyle = '#ffdb76';
      q.lineWidth = 3;
      const gem = new Path2D('M0 -12L12 0L0 12L-12 0Z');
      q.fill(gem);
      q.stroke(gem);
    }
    return stamp;
  }
  const gateArt = new WeakMap();
  const squadDepth = 0.836;
  const squadLabelY = () => screenY(squadDepth) - unit * 1.46;
  const squadLabelSize = () => World.clamp(unit * 0.26, 14, 24);
  function gate(g, b, tier) {
    // Keep both choices readable below the HUD from the moment the gate appears.
    const start = Math.min(0.35, Math.max(0.22, 145 / H));
    // Stop the moving artwork above the squad count. Even the diamond on
    // a precision gate needs clearance. Keep the simulation's arrival time.
    const bottom = squadLabelY() - squadLabelSize() * 0.7 - 17;
    const finish = Math.min(0.785, bottom / H);
    const depth = start + ((g.y - 0.035) * (finish - start)) / 0.75;
    const y = screenY(depth),
      r = half(depth),
      u = Math.max(40, unit * scale(depth)),
      w = r * 0.91;
    const h = Math.min(Math.max(54, u * 1.42), H * 0.17);
    const time = reduced.matches ? 0 : b.time;
    const union = g.paired && b.atUnion();
    for (let i = 0; i < g.options.length; i++) {
      const o = g.options[i];
      const x = W / 2 + (i === 0 ? -1 : 1) * r * 0.49;
      // Battle.charge mutates the same object on every third volley, even
      // turning a loss into a gain. Refresh the value AND the palette.
      let art = gateArt.get(o);
      if (!art || art.kind !== o.kind || art.value !== o.v) {
        const [a, t] = Battle.label(o);
        const name = o.kind === 'mul' && o.v === 100 ? 'host' : o.kind;
        const [lightCol, base] =
          o.kind === 'drain'
            ? ['#ff7154', '#921824']
            : o.kind === 'mage' || o.kind === 'weapon'
              ? ['#e3acff', '#6032bb']
              : ['eagle', 'dwarf', 'host', 'power'].includes(name)
                ? ['#ffdf78', '#91551b']
                : ['#7ffbff', '#046686'];
        art = { a, t, base, lightCol, name, kind: o.kind, value: o.v };
        gateArt.set(o, art);
      }
      const { a, t, base, lightCol } = art;
      const lit = union || (b.x >= 0 ? 1 : 0) === i;
      c.save();
      c.translate(x, y);
      gatePanel(w, h, base, lightCol, lit);
      line(-w / 2, -3, w / 2, -3, lightCol, 1);
      // Light flows down a penalty or arrow shower, up a positive gate.
      if (time && !economy) {
        const falling = o.kind === 'drain' || o.kind === 'rain';
        const pace = o.kind === 'speed' ? 1.55 : o.kind === 'ward' ? 0.58 : 0.88;
        c.fillStyle = '#fff7cd';
        c.beginPath();
        for (let j = 0; j < (lit ? 4 + tier : 3); j++) {
          const f = (j * 0.277 + time * pace) % 1;
          const px = w / 2 - 3 - Math.sin(j * 19 + time) * 3;
          const py = -h * (falling ? 1 - f : f) * 0.83 - 4;
          c.rect(-px - 1, py, 2, 3.2);
          c.rect(px - 1, py, 2, 3.2);
        }
        c.fill();
      }
      if (b.seals) {
        const center = (i ? 1 : -1) * r * (Battle.sealX - 0.49);
        const margin = Battle.sealRadius * r;
        const aligned = lit && b.onSeal();
        const col = aligned ? '#ffffa8' : '#ffc344';
        line(center - margin, 0, center + margin, 0, col, aligned ? 6 : 3);
        if (aligned) light(center, 0, Math.min(50, r * 0.2), '#ffb32a', 0.9);
        c.save();
        c.translate(center, 0);
        c.rotate(Math.PI / 4);
        const d = aligned ? 8 : 6;
        c.fillStyle = aligned ? '#ffffac' : '#513117';
        c.fillRect(-d, -d, 2 * d, 2 * d);
        c.lineWidth = 2;
        c.strokeStyle = '#ffdb76';
        c.strokeRect(-d, -d, 2 * d, 2 * d);
        c.restore();
      }
      if (o.kind === 'weapon')
        tile(weaponSheet(o.v), o.v >= 16 ? 8 + (o.v % 4) : o.v >= 12 ? o.v - 8 : o.v, 0, -h * 0.38, h * 0.55);
      else caption(a, 0, -h * 0.62, Math.min(h * 0.405, w * 0.27), w * 0.93);
      caption(t, 0, -h * 0.22, Math.max(12, Math.min(20, h * 0.21)), w * 0.88);
      // Keep the emblem above the caption even on a narrow phone. The
      // prominent gold pointer still marks the chosen side without colour.
      const d = Math.min(42, h * 0.56, w * 0.36);
      const name = art.name;
      const charge = o.charge || 0;
      const phase = time * (crests[name][1] + charge);
      const beat = lit && time ? Math.sin(phase) : 0;
      const cy = -h - d * (0.25 + 0.06 * (name === 'rain' || name === 'drain' ? -beat : beat));
      const span = d * (1.16 + 0.08 * beat);
      c.drawImage(gateCrest(name, tier, lit), -span, cy - d * 0.58, span * 2, d * 1.16);
      if (o.kind === 'add' || o.kind === 'drain') {
        // Keep both pips outside the pointer, even on a narrow phone.
        const pip = Math.min(4, w * 0.035);
        const dx = Math.min(0.42 * w, Math.max(w * 0.29, d * 0.82));
        c.drawImage(chargeMarks(charge), -dx * 1.25, -h + pip * 0.3, dx * 2.5, pip * 2.6);
      }
      c.restore();
    }
    if (g.drum) drumIcon(W / 2, y - h * 0.72, Math.min(h * 0.35, unit * 0.38), false);
    if (g.pact)
      for (const side of [-1, 1])
        pactIcon(W / 2 + side * h * 0.31, y - h * 0.78, Math.min(h * 0.28, unit * 0.33), side);
    if (g.thread) threadSeal(W / 2, y - h * 0.72, Math.min(h * 0.35, unit * 0.38), '#ffb0fa');
    if (g.tidal) {
      c.save();
      const rr = Math.min(h * 0.33, unit * 0.38);
      c.translate(W / 2, y - h * 0.72);
      light(0, 0, rr * 2.15, '#2bfaff', 0.65);
      oval(0, 0, rr, rr, '#074654');
      c.lineWidth = 1.5;
      oval(0, 0, rr, rr, '#9bfff9', true);
      c.scale(rr / 20, rr / 20);
      for (let j = 0; j < 3; j++) {
        c.beginPath();
        c.moveTo(-14, -4);
        c.bezierCurveTo(-3, -13, 1, 3, 14, -5);
        c.strokeStyle = j ? '#59eadc' : '#f6fff4';
        c.lineWidth = 3;
        c.stroke();
        c.translate(0, 5);
      }
      c.restore();
    }
    if (g.perch) {
      const size = Math.max(11, Math.min(unit * 0.32, h * 0.3));
      light(W / 2, y - h + 5, size * 1.6, '#ffb145', 0.66);
      falcon(W / 2, y - h + 5, size, 0);
    }
    if (g.paired) {
      // A third, clearly bounded route with the exact pickup width at contact.
      const mid = W / 2,
        a = r * b.unionWidth,
        selected = b.atUnion(),
        blocked = b.threats.some((q) => q.life < 0.75 && Math.abs(q.x) <= q.radius + b.unionWidth),
        color = blocked ? '#ff8b67' : selected ? '#c2ffb6' : '#49ffbb',
        d = Math.min(19, w * 0.14);
      c.save();
      c.translate(mid, y);
      const y2 = screenY(0.795) - y,
        end = half(0.795) * b.unionWidth;
      c.beginPath();
      c.moveTo(-a, 0);
      c.lineTo(-end, y2);
      c.lineTo(end, y2);
      c.lineTo(a, 0);
      c.fillStyle = blocked ? '#ed4d2826' : selected ? '#50ffb638' : '#34ffbf1f';
      c.fill();
      line(-a, 0, -end, y2, color + '99', 1.5);
      line(a, 0, end, y2, color + '99', 1.5);
      line(-a, 0, a, 0, color, selected ? 6 : 3);
      c.translate(0, -h * 0.54);
      light(0, 0, d * 2.7, color, selected ? 0.87 : 0.42);
      c.rotate(Math.PI / 4);
      c.fillStyle = blocked ? '#621d24' : '#023d35';
      c.fillRect(-d * 0.8, -d * 0.8, d * 1.6, d * 1.6);
      c.strokeStyle = color;
      c.lineWidth = 2.2;
      c.strokeRect(-d * 0.8, -d * 0.8, d * 1.6, d * 1.6);
      c.rotate(-Math.PI / 4);
      caption(blocked ? '!' : '+', 0, 0, d * 1.33, d * 1.45);
      c.restore();
    }
  }
  function bossSheet(l) {
    if (l.foe.echo >= 0) return heroSheet(l.foe.echo);
    if (l.tier !== 3 || l.chapter === 9) return 'horde';
    if (l.chapter >= 122) return 'airship';
    if (l.chapter >= 118) return 'talisman';
    if (l.chapter >= 114) return 'bloom';
    if (l.chapter >= 110) return 'plume';
    if (l.chapter >= 106) return 'gale';
    if (l.chapter >= 102) return 'prism';
    if (l.chapter >= 98) return 'corona';
    if (l.chapter >= 94) return 'carillon';
    if (l.chapter >= 90) return 'chronos';
    if (l.chapter >= 86) return 'ember';
    if (l.chapter >= 82) return 'spire';
    if (l.chapter >= 78) return 'dream';
    if (l.chapter >= 74) return 'tides';
    if (l.chapter >= 70) return 'meridian';
    if (l.chapter >= 66) return 'jade';
    if (l.chapter >= 62) return 'tempest';
    if (l.chapter >= 58) return 'aurora';
    if (l.chapter >= 54) return 'dragon';
    if (l.chapter >= 50) return 'celestial';
    if (l.chapter >= 46) return 'solstice';
    if (l.chapter >= 42) return 'astral';
    if (l.chapter >= 38) return 'grove';
    if (l.chapter >= 34) return 'verdant';
    if (l.chapter >= 30) return 'storm';
    if (l.chapter >= 26) return 'zenith';
    return l.chapter >= 22
      ? 'eclipse'
      : l.chapter >= 18
        ? 'ascendants'
        : l.chapter >= 14
          ? 'sentinels'
          : l.chapter >= 10
            ? 'mythic'
            : 'lords';
  }
  // Cadence, vertical lift, lateral shift and defeat animation for World.troops.
  // The same stride drives both axes. No second trigonometric pass or sprite
  // transform is needed, even for an entire mixed regiment.
  const marches = [
    { rate: 10, lift: 0.068, sway: 0.012, tint: '#ffce72' }, // Orc
    { rate: 7, lift: 0.032, sway: 0.035, tint: '#d3e2ef' }, // Shield bearer
    { rate: 8.6, lift: 0.05, sway: 0.02, tint: '#ffd7a3' }, // Archer
    { rate: 4.2, lift: 0.09, sway: 0.013, tint: '#e0a2ff' }, // Shaman
    { rate: 16, lift: 0.11, sway: 0.024, tint: '#e2ffac' }, // Warg
    { rate: 5.9, lift: 0.045, sway: 0.04, tint: '#ffc692' }, // Crusher
    { rate: 13, lift: 0.081, sway: 0.037, tint: '#ff8b67' }, // Berserker
    { rate: 11, lift: 0.076, sway: 0.025, tint: '#ff993a' }, // Sapper
    { rate: 5.1, lift: 0.039, sway: 0.052, tint: '#a4e7ff' }, // Troll
  ];
  const bossMarch = { rate: 10, lift: 0.016, sway: 0, fall: 0.8, tint: '#ffce72' };
  // Each attack has a distinct silhouette. Construct the Paths lazily so
  // opening a menu never needs the battlefield renderer or its art.
  const attackMarks = [
    'M-42 30 Q-2 -25 44 -33 Q-3 -10 -42 30 Z', // axe
    'M-28 -27 L0 -36 L28 -27 Q30 12 0 39 Q-30 12 -28 -27 Z M0 -22 V20 M-16 -7 H16',
    'M0 -39 V34 M-14 10 L0 36 L14 10 M-10 -38 L0 -25 L10 -38',
    'M0 -41 L31 8 L0 39 L-31 8 Z M0 -17 L12 6 L0 18 L-12 6 Z',
    'M-32 19 Q-32 -11 -3 -32 M-19 29 Q-16 -8 14 -33 M-3 34 Q3 -8 31 -24', // claws
    'M-41 -1 L-15 -1 L-25 -20 L-7 -11 L0 -37 L8 -11 L31 -16 L15 0 L41 3 M-21 16 H21 M-12 30 H12',
    'M-32 -31 Q0 -11 29 36 Q-5 5 -32 -31 Z M33 -32 Q22 -8 -33 32 Q-4 -9 33 -32 Z',
    'M-38 -16 L-12 -11 L0 -39 L9 -10 L36 -18 L16 4 L34 25 L6 18 L-6 39 L-15 17 L-40 20 L-21 0 Z',
    'M-43 4 L-27 -12 L-12 7 L0 -31 L12 7 L27 -12 L43 4 M-27 21 L0 32 L27 21',
  ];
  // Audio and movement share a start time. A second accent falls at
  // 38.5% of the clip, or two shorter echoes at 25.7% and 51.3%.
  function accentAt(age, beats) {
    const beat = age * beats / 0.77;
    const i = Math.round(beat);
    return i < beats ? Math.max(0, 1 - 3.2 * Math.abs(beat - i)) : 0;
  }
  const strikes = [], strikeArt = [];
  let strikeCount = 0;
  function recordStrike(u, ranged, b) {
    if (strikeCount >= (economy ? 3 : 7)) return;
    const hit = (strikes[strikeCount++] ??= {});
    hit.x = u.x;
    hit.y = Math.min(0.8, u.y);
    hit.type = u.type;
    hit.age = 0;
    hit.ranged = ranged;
    // The sapper still breaks the streak in an empty lane. Keep the
    // missed fuse distinct from an explosion and lock it at crossing.
    hit.missed = u.type === 7 && Math.abs(u.x - b.x) >= 0.4;
    hit.rank = b.previewTier ?? World.effectTier(b.level.n, b.base);
  }
  function strikeMark(type, rank, missed) {
    const id = (missed ? marches.length : type) * 4 + rank;
    if (strikeArt[id]) return strikeArt[id];
    const tint = missed ? '#80f0e2' : marches[type].tint;
    const mark = strikeArt[id] = document.createElement('canvas');
    mark.width = mark.height = 144;
    const q = mark.getContext('2d');
    q.drawImage(haloTexture(tint), 0, 0, 144, 144);
    q.translate(72, 72);
    q.lineCap = q.lineJoin = 'round';
    const rim = q.createLinearGradient(0, -50, 0, 45);
    rim.addColorStop(0, '#fffde3');
    rim.addColorStop(0.46, tint);
    rim.addColorStop(1, '#e7723b');
    for (let side = 0; side < 2; side++) {
      q.scale(-1, 1);
      q.save();
      q.rotate(-rank * 0.2);
      for (let n = 0; n <= rank; n++) {
        inlay(q, 'M45 0L56 -5L68 0L54 5Z', rim, '#512231');
        q.rotate(0.4);
      }
      q.restore();
    }
    const path = new Path2D(missed
      ? 'M-29 3A29 29 0 1 0 29 3L12 -16H-12Z M0 -16Q-1 -33 15 -31M-32 31L32 -33'
      : attackMarks[type]);
    q.lineWidth = 12;
    q.strokeStyle = '#43101c';
    q.stroke(path);
    q.fillStyle = '#571726';
    if (type !== 2 && type !== 4 && type !== 5 && type !== 8) q.fill(path, 'evenodd');
    q.lineWidth = 6;
    q.strokeStyle = rim;
    q.stroke(path);
    return mark;
  }
  // Principal displacement of each attack: swipe, bash, plunge, lift,
  // rake, slam, scissor, detonation, ice quake. No per-hit rotations.
  const strikeDx = [0.34, 0, 0, 0, -0.29, 0, 0.13, 0, 0];
  const strikeDy = [-0.12, 0.09, 0.35, -0.3, 0.08, 0.3, 0.1, -0.12, 0.16];
  function drawStrikes(dt, still) {
    if (economy && strikeCount > 3) strikeCount = 3;
    let count = 0;
    for (let i = 0; i < strikeCount; i++) {
      const hit = strikes[i];
      const type = hit.type;
      const age = (hit.age += dt) / (hit.ranged ? 0.32 : World.fallDurations[type]);
      if (age >= 1) continue;
      strikes[i] = strikes[count];
      strikes[count++] = hit;
      const f = still ? 0.4 : age;
      const pulse = still || hit.ranged || hit.missed ? 0 : accentAt(age, World.breachBeats[type]);
      const arc = still || hit.ranged ? 0 : 1 - (1 - age) ** 3 - 0.55;
      const x = screenX(hit.x, hit.y) + unit * arc * (hit.missed ? Math.sign(hit.x) * 0.38 : strikeDx[type]);
      const y = screenY(hit.y) + unit * (hit.ranged ? -scale(hit.y) * (1.1 + f * 0.4)
        : 0.36 + f * 0.51 + arc * strikeDy[type]);
      const r = unit * (hit.ranged ? 0.4 : 0.53) * (0.83 + hit.rank * 0.05 + f * 0.38 + pulse * 0.2);
      const h = r * (1 + pulse * (type === 5 || type === 8 ? -0.28 : 0.1));
      c.globalAlpha = Math.min(1, (1 - age) * 1.65);
      c.drawImage(strikeMark(type, hit.rank, hit.missed), x - r, y - h, r * 2, h * 2);
    }
    c.globalAlpha = 1;
    strikeCount = count;
  }
  // A glancing arc, shield echo, drawn arrow, spell circle, fangs,
  // hammer shock, twin blades, fuse sparks and the troll's ice knuckles.
  const charging = [
    'M-29 21 Q-14 -20 31 -22 Q-7 -14 -29 21 Z',
    'M0 -29 L24 -21 Q27 9 0 30 Q-27 9 -24 -21 Z',
    'M-33 -5 L28 4 L11 -9 M28 4 L9 12',
    'M0 -28 A28 28 0 1 1 -0.01 -28 M0 -22 L12 0 L0 22 L-12 0 Z',
    'M-20 -17 L-14 17 L-9 -9 M20 -17 L14 17 L9 -9',
    'M-31 16 L-12 10 L-22 -15 L-5 -2 L0 -30 L9 -5 L28 -16 L15 4 L32 10',
    'M-29 -23 Q0 -11 27 30 M28 -25 Q13 9 -27 27',
    'M-21 -23 L-10 -10 M-8 12 L-19 24 M11 -8 L29 -18 M13 11 L24 25',
    'M-29 9 L-16 -12 L-9 10 L0 -22 L9 9 L19 -11 L28 11',
  ];
  // Charge the actual arrowhead or staff before a ranged release. A
  // melee weapon catches the light on the last strides before a breach.
  // Leave the large-formation path at one blit and never signal a blocked shot.
  function windup(u, b, idx, x, y, size, still) {
    const ranged = u.type === 2 || u.type === 3;
    let charge;
    if (ranged && u.y < 0.63) {
      if (!(u.attack > 0 && u.attack < 0.52) || b.threats.length >= 2 || u.y + u.speed * u.attack >= 0.63)
        return;
      charge = 1 - u.attack / 0.52;
    } else {
      if (u.y < 0.64 || (u.type === 7 && Math.abs(u.x - b.x) >= 0.4)) return;
      charge = (u.y - 0.64) / 0.16;
    }
    const gear = armament[idx];
    const d = size * (still ? 0.36 : 0.14 + charge * (ranged ? 0.55 : 0.36));
    const dx = x + size * (gear[1] / 100 - 0.5),
      dy = y + size * (gear[2] / 100 - 1);
    if (!gear.spark) {
      const spark = (gear.spark = document.createElement('canvas'));
      spark.width = spark.height = 80;
      const q = spark.getContext('2d');
      q.drawImage(haloTexture(gear[0]), 0, 0, 80, 80);
      q.translate(40, 40);
      q.lineWidth = 4;
      q.lineCap = q.lineJoin = 'round';
      q.strokeStyle = '#fffbe8';
      q.stroke(new Path2D(charging[u.type]));
      q.fillStyle = '#fffbe8';
      q.fill(new Path2D('M0 -15 L3 -3 L15 0 L3 3 L0 15 L-3 3 L-15 0 L-3 -3 Z'));
    }
    c.drawImage(gear.spark, dx - d / 2, dy - d / 2, d, d);
  }
  const lordTints = [
    '#7df255',
    '#ff5544',
    '#ffbf40',
    '#459bfa',
    '#49fbc6',
    '#bd5bff',
    '#ff4e13',
    '#ffec7a',
    '#ff8330',
    '#56cfff',
    '#45ff9a',
    '#db4aff',
    '#ffa11b',
    '#46faff',
    '#ff1c5e',
    '#506dff',
    '#11fada',
    '#ffd285',
    '#c967ff',
    '#ff421a',
    '#83ff83',
    '#ffbf3d',
    '#ff4e12',
    '#61c5ff',
    '#29f9fa',
    '#ffb322',
    '#ee65ff',
    '#a3ff88',
    '#ffe457',
    '#9bffb5',
    '#ff5109',
    '#95eaff',
    '#b67cff',
    '#ff4931',
    '#74f5ff',
    '#ffbf14',
    '#39ffe6',
    '#96ff33',
    '#ff4532',
    '#87b7ff',
    '#d080ff',
    '#ff9921',
    '#10b8ff',
    '#ff2d13',
    '#1ee3ff',
    '#1eff86',
    '#ffb43d',
    '#bf29ff',
    '#1dffda',
    '#ff340a',
    '#c9ff55',
    '#125cff',
    '#ff4931',
    '#ffbc29',
    '#bc62ff',
    '#31ffc2',
    '#ffda7d',
    '#55dfff',
    '#ff4218',
    '#9854ff',
    '#38ffd2',
    '#ffb42c',
    '#ff308d',
    '#399fff',
    '#ccff5e',
    '#ff922b',
    '#ff58ff',
    '#6bd9ff',
    '#48fdd9',
    '#ff6c24',
    '#92eaff',
    '#d788ff',
    '#bdff50',
    '#ff7a66',
    '#aa70ff',
    '#ffbf22',
    '#5ce6ff',
    '#ff381e',
    '#d656ff',
    '#ffb627',
    '#ffb520',
    '#72dbff',
    '#ff184a',
    '#22ffb4',
    '#ff5f99',
    '#ff9327',
    '#9ffe40',
    '#358eff',
    '#39fff7',
    '#377eff',
    '#ff9e1d',
    '#b565ff',
    '#11fae7',
    '#ff4505',
    '#dc77ff',
    '#ffc025',
    '#00fdea',
    '#36ef72',
    '#b263fc',
    '#ff4200',
    '#ff6c09',
    '#22ff86',
    '#409bff',
    '#ffbc24',
    '#ff443b',
    '#15ff9e',
    '#bc55ff',
    '#ffa914',
    '#ff704e',
    '#39ffa9',
    '#a76dff',
    '#ffe189',
  ];
  // Thirteen sentient reliquaries. The mask, brow, horns and moving side
  // armour are separate pieces. Keep just the last mask at full resolution.
  const enamel = ['#ffc144','#c282ff','#74dfff','#6c93ff','#e38dff','#ff9249','#ff564a',
    '#fff199','#52ffc0','#a4aaff','#ffbd6e','#97ffff','#ff6432'];
  let lastMask, maskStamp;
  function relicMask(index) {
    if (lastMask === index) return maskStamp;
    lastMask = index;
    const art = maskStamp = document.createElement('canvas');
    art.width = art.height = 384;
    const q = art.getContext('2d');
    q.translate(192,190);
    q.lineJoin = 'round';
    const ink = enamel[index], dark = '#170f21';
    const gradient = (x,y,stops) => {
      const g = q.createLinearGradient(0,0,x,y);
      stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v));
      return g;
    };
    const ore = gradient(121,-58,['#221728','#ac6536','#f3c679','#6d331c','#fbe6ae','#95512a']);
    const steel = gradient(104,15,['#674448','#271832','#121125','#39253d','#846067']);
    const frost = gradient(42,-30,['#fffada',ink,'#71404d',dark]);
    const shape = (path, fill, edge=dark, weight=5) => inlay(q,path,fill,edge,weight);
    const horns = [
      'M56 -58 Q138 -50 141 -164 Q183 -36 84 2Z',
      'M38 -68 L147 -167 120 -54 172 -95 104 14Z',
      'M63 -48 Q204 -124 138 -145 Q76 -158 94 -105 Q66 -170 137 -169 Q217 -142 103 -8Z',
      'M35 -88 L76 -167 82 -88 131 -144 97 -33Z',
      'M55 -62 C111 -147 208 -82 150 -21 Q175 -92 89 -13Z',
    ];
    const wings = [
      'M53 -53 L174 -94 139 -31 99 -5 153 -14 124 31 76 60Z',
      'M44 -32 Q168 -108 168 -143 Q168 -35 120 -7 L154 -28 101 69Z',
      'M64 -31 L180 -29 136 9 170 8 96 87Z',
      'M67 -50 Q189 -83 157 45 L129 -2 128 81 72 26Z',
    ];
    const bill = index % 3 === 2;
    const chin = bill ? 144 : 110 + index % 5 * 9;
    for (const sign of [-1,1]) {
      q.save();
      q.scale(sign,1);
      shape(horns[index%5],ore);
      shape(wings[Math.floor(index/3)%4],steel,'#e1aa67',3);
      shape('M57 5 L138 -33 115 3 66 40Z',ore);
      shape('M48 22 L123 10 92 70 42 100Z',steel,'#bd8a55',4);
      shape('M0 -124 L69 -91 99 -20 81 44 31 107 0 '+chin+'Z',steel, '#120d19',8);
      shape('M0 -114 L58 -83 82 -34 11 -4Z',ore);
      shape('M0 -88 L45 -59 63 -29 0 -7Z',steel);
      shape('M16 20 Q55 8 110 -26 L71 46 8 85Z',ore);
      shape('M21 32 L82 -1 61 36 16 70Z',dark);
      shape('M24 35 L74 10 54 35 21 50Z',ink);
      shape('M28 34 L62 18 42 36 29 40Z','#fffeea',null);
      shape('M0 4 L44 62 0 '+chin+'Z',ore);
      shape('M4 35 L24 63 3 '+(chin-20)+'Z',frost);
      if (!bill) shape('M43 60 L80 35 Q78 104 36 133 L49 91Z',ore);
      shape('M4 -44 L'+(97+index%4*11)+' -92 85 -38 33 8Z',ore);
      shape('M28 -36 L85 -72 67 -43 34 -16Z',frost);
      for (let j=0;j<2+index%4;j++) {
        q.save();
        q.translate(116-j*10, 28+j*20);
        shape('M0 -9 L8 0 0 12 -6 0Z',ink,'#e7b66c',2);
        q.restore();
      }
      q.restore();
    }
    const crown = index%2 ? 'M0 -170 L38 -76 0 22 -38 -76Z' :
      'M0 -147 L49 -69 27 -26 0 13 -27 -26 -49 -69Z';
    shape(crown,ore);
    shape('M0 -117 L26 -66 0 -5 -26 -66Z',dark);
    shape('M0 -105 L17 -67 0 -27 -17 -67Z',ink,'#fff1c7',3);
    shape('M0 -95 L4 -62 -9 -52Z','#fffbe9',null);
    q.globalCompositeOperation='lighter';
    for (const x of [-43,43]) q.drawImage(haloTexture(ink),x-33,-7,66,66);
    return art;
  }
  function bossCell(l) {
    if (l.foe.mask >= 0) return 16 + l.foe.mask;
    if (l.foe.echo >= 0) return heroCell(l.foe.echo);
    return l.bossSprite;
  }
  // Draw only the selected entry. A slow image cannot overwrite another card
  // or evict the textures of a match that has already started.
  async function portrait(canvas, n) {
    const l = World.stage(n);
    const sheet = bossSheet(l);
    let source = images[sheet];
    if (!source && l.foe.mask < 0) {
      source = new Image();
      source.src = media(sheet + '.webp');
      await source.decode();
    }
    if (!canvas.isConnected) return;
    const q = canvas.getContext('2d');
    q.drawImage(bossMantle(l, 0), 0, 0, 384, 384);
    tile(sheet, bossCell(l), 192, 315, l.foe.echo >= 0 && l.foe.echo < 4 ? 205 : 249, q, source);
  }
  // Cache a complete charge, including its rotating rim. Each hand used to
  // switch blend mode four times and rebuild a stroked path on every frame.
  const charges = [];
  function handFlare(state, ink) {
    if (charges[state]) return charges[state];
    const art = charges[state] = document.createElement('canvas');
    art.width = art.height = 128;
    const q = art.getContext('2d');
    q.drawImage(haloTexture(ink),0,0,128,128);
    q.globalCompositeOperation = 'lighter';
    q.drawImage(haloTexture('#fff2a1'),35,35,58,58);
    q.beginPath();
    q.arc(64,64,38,0,Math.PI*1.52);
    q.strokeStyle = '#fff2c3';
    q.lineWidth = 3;
    q.stroke();
    return art;
  }
  const clanTints = {
    8: '#efb26d', 9: '#ff6045', 11: '#64cfff', 12: '#ff8b38',
    13: '#d791ff', 14: '#ff6622', 15: '#ffdb82',
  };
  function bossTint(l, state) {
    if (state === 2) return '#66dcff';
    if (state === 1) return '#ff4a26';
    if (l.foe.mask >= 0) return enamel[l.foe.mask];
    if (l.foe.echo >= 0) return World.heroes[l.foe.echo][7];
    return l.tier === 3 ? lordTints[l.chapter - 14] || '#ffb547' : clanTints[l.bossSprite];
  }

  // One hinged half of the headdress, reflected at the other shoulder.
  // Cache only the current encounter, alongside its three mantle textures.
  const diadems = [];
  function crestHalf(l, state, tint) {
    if (diadems[state]) return diadems[state];
    const art = diadems[state] = document.createElement('canvas');
    art.width = 180;
    art.height = 240;
    const q = art.getContext('2d');
    q.translate(10, 178);
    q.lineJoin = 'round';
    const metal = q.createLinearGradient(0, -142, 0, 29);
    metal.addColorStop(0, '#fff8cc');
    metal.addColorStop(0.27, tint);
    metal.addColorStop(0.54, '#35192d');
    metal.addColorStop(0.82, tint);
    metal.addColorStop(1, '#211521');
    const blade = (outline, ridge) => {
      const shape = new Path2D(outline);
      q.lineWidth = 8;
      q.strokeStyle = '#160e1b';
      q.stroke(shape);
      q.fillStyle = metal;
      q.fill(shape);
      q.lineWidth = 2;
      q.strokeStyle = '#ffe4ab';
      q.stroke(shape);
      q.fillStyle = '#180f26c7';
      q.fill(new Path2D(ridge));
    };
    if (l.tier === 1) {
      blade('M0 12 Q97 -10 103 -109 Q128 -17 0 34Z', 'M23 15 Q87 -12 104 -74 Q100 -18 23 15Z');
    } else if (l.tier === 2) {
      blade('M0 19 Q119 -12 88 -149 Q165 -33 28 44Z', 'M25 25 Q116 -23 104 -99 Q135 -12 25 25Z');
      blade('M47 13 L134 -63 118 -15 64 18Z', 'M61 11 L126 -48 104 -11Z');
    } else {
      for (let i = 0; i < 3; i++) {
        q.save();
        q.rotate(i * 0.39);
        q.scale(1 - i * 0.13, 1 - i * 0.13);
        blade('M0 0 L41 -77 98 -164 88 -73 30 20Z', 'M16 0 L88 -139 68 -74Z');
        q.restore();
      }
    }
    const gem = new Path2D('M47 -29L75 -5L52 24L33 2Z');
    q.lineWidth = 6;
    q.strokeStyle = '#261027';
    q.stroke(gem);
    q.fillStyle = tint;
    q.fill(gem);
    q.lineWidth = 2;
    q.strokeStyle = '#fff1c8';
    q.stroke(gem);
    q.fillStyle = '#fff8df';
    q.fill(new Path2D('M48 -19L54 -3L49 10L40 1Z'));
    return art;
  }

  // The actual telegraph supplies the release beat, including delayed fans,
  // paused frames and mid-duel restores. Keep the centre on the combat lane.
  function bossPose(u, b, x, y, s, wind, still, recoil) {
    const l = b.level, idx = l.bossSprite;
    const frozen = u.freeze > 0;
    const rage = u.hp < u.max * 0.48;
    const state = frozen ? 2 : rage ? 1 : 0;
    const tint = bossTint(l, state);
    const back = bossMantle(l, state);
    // Keep the incoming lane and interrupt reticle legible while the last
    // wave still surrounds the boss. Resume the full pose as it clears.
    const crowded = b.units.length > (economy ? 10 : 24);
    const blade = !crowded && crestHalf(l, state, tint);
    const floating = l.foe.mask >= 0 || (l.tier === 2 ? idx === 13 :
      l.tier === 3 && (idx % 4 === 3 || l.chapter === 122));
    const heavy = !floating && (l.tier === 1 ? idx !== 9 : l.tier === 2 ? idx === 14 : true);
    const moving = !still && !frozen;
    const time = moving ? b.time : 0;
    const cycle = time * (floating ? 3.3 : heavy ? 5.2 : 8.6);
    const stride = Math.sin(cycle);
    const lift = floating ? (1 - Math.cos(cycle)) * 0.031 : Math.abs(stride) * (heavy ? 0.022 : 0.037);
    const pull = wind * wind;
    const approach = World.clamp((0.483 - u.y) / 0.233, 0, 1);
    let release = 0;
    if (moving) {
      for (const a of b.threats) {
        if (a.source !== u) continue;
        const age = (a.max - a.life) / (heavy ? 0.48 : 0.36);
        if (age >= 0 && age < 1) release = Math.max(release, Math.sin(Math.sqrt(age) * Math.PI));
      }
    }
    const span = s * (1.56 + pull * 0.19);
    c.drawImage(back, x - span / 2, y - span * 0.8125, span, span);
    const flare = (moving ? Math.sin(time * 2.8) * 0.055 : 0) +
      (rage ? 0.12 : 0) + pull * 0.27 - release * 0.21 - (frozen ? 0.29 : 0);
    const reach = s * (l.tier === 1 ? 0.66 : 0.75);
    if (blade) for (let side = -1; side <= 1; side += 2) {
      c.save();
      c.translate(x + side * s * 0.31, y - s * (0.32 + lift * 0.5));
      c.scale(side, 1);
      c.rotate(flare - 0.12 - 0.26 * approach);
      c.drawImage(blade, -reach / 24, -reach * 178 / 240, reach * 0.75, reach);
      c.restore();
    }
    if (!crowded && (release || (moving && approach > 0 && !floating))) {
      const t = release || (cycle / Math.PI) % 1;
      c.save();
      c.lineWidth = 1.6;
      c.globalAlpha = release ? release * 0.85 : (1 - t) * 0.55;
      const r = s * (release ? 0.46 + release * 0.23 : 0.19 + t * 0.3);
      oval(x, y, r, r * 0.21, tint, true);
      c.restore();
    }
    if (u.dot > 0) light(x, y - s * 0.42, s * 0.66, '#ff6323');
    if (u.frost > 0 && !frozen) light(x, y - s * 0.45, s * 0.79, '#75e0ff');

    const turn = u.phase % 2 ? -1 : 1;
    const sway = stride * (heavy ? 0.029 : 0.055);
    const tilt = sway + turn * (pull * 0.1 + release * 0.105);
    const push = release * (heavy ? 0.1 : 0.074);
    c.save();
    c.translate(x, y + s * (push - lift - pull * 0.04) - (moving ? recoil * 0.36 : 0));
    c.rotate(tilt);
    const size = s * (1 + push - pull * 0.04);
    tile(bossSheet(l), bossCell(l), 0, 0, l.foe.echo >= 0 && l.foe.echo < 4 ? size * 0.81 : size);
    c.scale(s, s);
    // For the seven recurring enemies the sockets follow the painted weapon,
    // staff or gauntlets. Chapter lords channel through their two side gems.
    const energy = crowded ? wind : Math.max(wind, release);
    if (energy > 0) {
      const art = handFlare(state, tint);
      const r = 0.04 + energy * 0.23;
      c.globalAlpha = energy;
      c.globalCompositeOperation = 'lighter';
      for (let side = -1; side <= 1; side += 2) {
        const spirit = l.foe.id >= 133;
        if (!spirit && l.tier !== 3 && (idx === 8 || idx === 12 || idx === 15) && side > 0) continue;
        const hand = spirit ? 0.34 : l.tier === 3 ? 0.47 : idx === 8 ? 0.31 : 0.35;
        const high = spirit ? 0.42 : l.tier === 3 ? 0.35 : idx === 13 && side < 0 ? 0.81 : idx === 9 ? 0.16 : 0.37;
        c.save();
        c.translate(side * hand, -high);
        c.rotate(time * 8);
        c.drawImage(art,-r,-r,r*2,r*2);
        c.restore();
      }
    }
    c.restore();
  }
  // Three bounded textures for the current duel. Bake shadow, light and
  // crest together instead of switching blend modes for every boss frame.
  let mantleLevel = 0;
  const mantles = [];
  function bossMantle(l, state) {
    if (mantleLevel !== l.foe.id) {
      mantleLevel = l.foe.id;
      charges.length = diadems.length = mantles.length = 0;
    }
    if (mantles[state]) return mantles[state];
    const art = mantles[state] = document.createElement('canvas');
    art.width = art.height = 384;
    const q = art.getContext('2d');
    const rage = state === 1;
    const ice = state === 2;
    const gem = bossTint(l, state);
    q.save();
    q.translate(192, 312);
    q.scale(1, 0.28);
    q.globalAlpha = 0.94;
    q.drawImage(haloTexture('#080710'), -126, -126, 252, 252);
    q.restore();
    q.translate(192, 188);
    q.globalAlpha = ice || rage ? 0.61 : 0.38;
    q.drawImage(haloTexture(gem), -188, -188, 376, 376);
    q.globalAlpha = 1;
    q.lineJoin = 'round';
    const petals = 3 + l.tier + (l.bossSprite % 3);
    const radius = 121 + l.tier * 5;
    const ring = new Path2D();
    ring.arc(0, 0, radius, -Math.PI * 0.87, -Math.PI * 0.13);
    ring.moveTo(-radius - 6, 0);
    ring.arc(0, 0, radius + 6, -Math.PI, -0.02);
    q.strokeStyle = '#140c218c';
    q.lineWidth = 5;
    q.stroke(ring);
    q.strokeStyle = gem;
    q.lineWidth = 2;
    q.stroke(ring);
    const crystal = new Path2D(ice ? 'M0 -28 L8 0 L1 13 L-5 0 Z' :
      rage ? 'M-8 9 L-12 -11 L-3 -5 L0 -23 L3 -5 L12 -11 L8 9 L0 17 Z' :
        'M0 -17 L8 0 L0 13 L-8 0 Z');
    const inner = new Path2D('M0 -11 L4 0 L0 7 L-4 0 Z');
    for (let k = -petals; k <= petals; k++) {
      q.save();
      q.rotate(k * Math.PI * 0.48 / petals);
      q.translate(0, -radius - 3);
      if (k === 0) q.scale(1.38, 1.45);
      else if (k % 2) q.scale(0.69, 0.69);
      q.fillStyle = '#1c0c27';
      q.strokeStyle = gem;
      q.lineWidth = 3;
      q.fill(crystal);
      q.stroke(crystal);
      q.fillStyle = ice ? '#edffff' : '#ffedb9';
      q.fill(inner);
      q.restore();
    }
    return art;
  }
  // Prism and nova can both mark one enemy, including after a weapon gate.
  // Read the combat state, so restoring a replay never needs a visual timer.
  const markArt = [];
  function targetMark(u, x, y, s, time, pixels) {
    const n = (u.crystal ? 3 : 0) + (u.marks || 0);
    let art = markArt[n];
    if (!art) {
      art = markArt[n] = document.createElement('canvas');
      art.width = art.height = 72;
      const q = art.getContext('2d');
      q.translate(36, 36);
      q.lineJoin = 'round';
      if (u.crystal) {
        q.drawImage(haloTexture('#ac57ff'), -36, -36, 72, 72);
        const jewel = new Path2D('M0 -26 L18 -4 L0 21 L-18 -4Z');
        q.strokeStyle = '#2c1445';
        q.lineWidth = 12;
        q.stroke(jewel);
        q.fillStyle = '#9b35d7';
        q.fill(jewel);
        q.strokeStyle = '#ffdfff';
        q.lineWidth = 4;
        q.stroke(jewel);
        q.fillStyle = '#fff6ff';
        q.fill(new Path2D('M0 -20 L-13 -4 L0 12Z'));
        q.fillStyle = '#5afaff';
        q.fill(new Path2D('M1 -20 L12 -4 L1 -7Z'));
      }
      for (let i = 0; i < u.marks; i++) {
        q.save();
        q.translate((i - (u.marks - 1) / 2) * 25, u.crystal ? 22 : 0);
        const star = new Path2D('M0 -14 L4 -4 L12 0 L4 4 L0 14 L-4 4 L-12 0 L-4 -4Z');
        q.lineWidth = 8;
        q.strokeStyle = '#41171c';
        q.stroke(star);
        q.fillStyle = '#ffdb59';
        q.fill(star);
        q.restore();
      }
    }
    const edge = Math.min(34, Math.max(15, s * 0.53));
    const dx = x + s * (u.boss ? 0.32 : 0.39) - edge / 2;
    const dy = y - s * (u.boss ? 0.87 : 0.85) - edge / 2 + (time ? 1.6 * Math.sin(time * 6) : 0);
    const k = pixels ? ratio : 1;
    c.drawImage(art, dx * k, dy * k, edge * k, edge * k);
  }
  function enemy(u, b, still, pixels = false) {
    const big = u.boss,
      l = b.level;
    const s =
      unit *
      scale(u.y) *
      (big ? 2.55 + 0.45 * l.tier : u.type === 8 || u.type === 5 ? 1.24 : u.type === 4 ? 0.75 : 0.96);
    const x = screenX(u.x, u.y),
      y = screenY(u.y);
    if (!big && (x + s < 0 || x - s > W || y < -s * 0.35 || y - s * 1.5 > H)) return;
    const march = big ? bossMarch : marches[u.type];
    const phase = still || u.freeze > 0 ? 0 : b.time * march.rate + u.id * 7;
    const step = Math.sin(phase);
    const sx = x + s * march.sway * step;
    const idx = big ? l.bossSprite : u.type ? u.type + 3 : Math.floor(phase * 0.68) % 4;
    const aura = (u.frost > 0 || u.freeze > 0 ? 1 : 0) | (u.dot > 0 ? 2 : 0);
    // Normal troops use a single cached stamp. Avoid all boss, lighting and
    // animation setup below for the crowds that dominate late levels.
    // Use all 31 four-pixel size bands for large front-line creatures.
    const compact = pixels || (!big && s * ratio <= 124);
    const elevation = Math.abs(step) * s * march.lift;
    const recoil = still ? 0 : Math.max(0, u.flash) * s;
    const foot = y - elevation - recoil * 0.92;
    if (compact) {
      const flash = !still && u.flash > 0 ? (u.flash > 0.035 ? 8 : 4) : 0;
      soldier('horde', idx, sx, foot, s, aura | flash, pixels);
      if (!pixels && b.units.length <= (economy ? 10 : 24) && u.freeze <= 0) windup(u, b, idx, sx, foot, s, still);
      if (u.hp < u.max * 0.98 && s > 22) healthBar(u, x, y, s, pixels);
      if (u.crystal || u.marks) targetMark(u, x, y, s, still ? 0 : b.time, pixels);
      return;
    }
    if (big) {
      // At late levels the next cooldown can be negative while the previous
      // fan is resolving. Only telegraph a real, unblocked countdown.
      let wind = !still && u.attack > 0 && u.attack < 0.55 && u.freeze <= 0
        ? 1 - u.attack / 0.55 : 0;
      if (wind && b.version >= 13) {
        for (const a of b.threats) {
          if (a.life > u.attack && (l.n > 11800 || !a.source || a.source === u)) {
            wind = 0;
            break;
          }
        }
      }
      bossPose(u, b, x, y, s, wind, still, recoil);
      if (u.crystal || u.marks) targetMark(u, x, y, s, still ? 0 : b.time, false);
      if (!still && u.flash > 0) light(x, y - s * 0.51, s * 0.52, '#fff1c8', u.flash * 2.4);
      return;
    }
    shadowAt(x, y, s * 0.49, s * 0.145);
    if (aura & 1) light(x, y - s * 0.45, s * 0.79, '#75e0ff');
    if (aura & 2) light(x, y - s * 0.5, s * 0.66, '#ff6323');
    tile('horde', idx, sx, foot, s);
    c.drawImage(equipment(idx), sx - s / 2, foot - s, s, s);
    if (aura) c.drawImage(statusRim(aura), sx - 0.75 * s, foot - 1.25 * s, s * 1.5, s * 1.5);
    if (b.units.length <= (economy ? 10 : 24) && u.freeze <= 0) windup(u, b, idx, sx, foot, s, still);
    if (!still && u.flash > 0) light(x, y - s * 0.51, s * 0.52, '#fff1c8', u.flash * 9);
    if (u.hp < u.max * 0.98 && s > 22) healthBar(u, x, y, s);
    if (u.crystal || u.marks) targetMark(u, x, y, s, still ? 0 : b.time, false);
  }
  // Draw directly on the pixel grid in depth order. Preserve the final pixel
  // of health. The rim becomes taller at 25%, even without colour.
  function healthBar(u, x, y, s, pixels = false) {
    const low = u.hp <= u.max * 0.25;
    const w = Math.round(s * 0.64 * ratio);
    const left = Math.round(x * ratio - w / 2);
    const h = Math.round((low ? 5 : 4) * ratio);
    const top = Math.round((y - s * 1.07) * ratio) - (low ? 1 : 0);
    const tip = Math.max(1, Math.round((w - 2) * u.hp / u.max));
    const k = pixels ? 1 : 1 / ratio;
    c.fillStyle = '#1c0c18';
    c.fillRect(left * k, top * k, w * k, h * k);
    c.fillStyle = low ? '#ff422c' : '#f57f3c';
    c.fillRect((left + 1) * k, (top + 1) * k, tip * k, (h - 2) * k);
  }
  // The escort moves as one formation. Batch its infantry into a transparent stamp,
  // redrawn only on an animation step, roster change, or canvas resize.
  const ranks = document.createElement('canvas');
  let rankStep = -1,
    rankCount = 0,
    rankScale = 0,
    rankSize = 0,
    rankSpace = 0;
  function drawRanks(amount, cols, step, sz, base, sy, time) {
    if (!amount) return;
    const frame = reduced.matches ? 0 : Math.floor(time * 8);
    if (amount < 10 || sz * ratio > 112) {
      for (let i = 0; i < amount; i++) {
        const row = Math.floor(i / cols);
        const x =
          base + ((i % cols) - (Math.min(cols, amount - row * cols) - 1) * 0.5 + (row % 2) * 0.12) * step;
        const y = sy + unit * (0.25 + row * 0.34) + Math.sin(i + time * 4) * 1.5;
        if (sz * ratio > 112) shadowAt(x, y, sz * 0.4, sz * 0.16);
        soldier('guard', (frame + i) & 3, x, y, sz);
      }
      return;
    }
    const px = Math.max(8, Math.round((sz * ratio) / 4) * 4);
    if (
      rankStep !== frame ||
      rankCount !== amount ||
      rankScale !== ratio ||
      rankSize !== unit ||
      rankSpace !== step
    ) {
      rankStep = frame;
      rankCount = amount;
      rankScale = ratio;
      rankSize = unit;
      rankSpace = step;
      const width = Math.ceil(cols * step * ratio + px + 6),
        height = Math.ceil(Math.ceil(amount / cols) * unit * ratio * 0.34 + px * 1.36 + 6);
      if (ranks.width !== width || ranks.height !== height) {
        ranks.width = width;
        ranks.height = height;
      }
      const q = ranks.getContext('2d');
      q.clearRect(0, 0, width, height);
      for (let i = 0; i < amount; i++) {
        const row = Math.floor(i / cols);
        const x =
          width * 0.5 +
          ((i % cols) - (Math.min(cols, amount - row * cols) - 1) * 0.5 + (row % 2) * 0.12) * step * ratio;
        const y = (unit * (0.25 + row * 0.34) + Math.sin(i + frame * 0.5) * 1.5) * ratio + px;
        const index = (frame + i) & 3;
        const key = index * 32 + (px >> 2);
        q.drawImage(
          soldiers.data[key] || makeSoldier('guard', index, px, key),
          Math.round(x - px * 0.5),
          Math.round(y - px),
        );
      }
    }
    const x = Math.round(base * ratio - ranks.width / 2),
      y = Math.round(sy * ratio - px);
    if (ratio === 1) c.drawImage(ranks, x, y);
    else c.drawImage(ranks, x / ratio, y / ratio, ranks.width / ratio, ranks.height / ratio);
  }
  const escorts = [
    { kind: 'mage', cell: 4, lift: 0.068, rate: 3.8, tint: '#cc88ff' },
    { kind: 'guard', cell: 5, lift: 0.02, rate: 6, tint: '#72deff' },
    { kind: 'dwarf', cell: 7, lift: 0.038, rate: 9, tint: '#ff8839' },
  ];
  const eagle = { kind: 'eagle', tint: '#ffcc51' };
  const releases = { mage: -10, guard: -10, dwarf: -10, eagle: -10, turret: -10, echo: -10 };
  // Only the lead ally in each role emits a flare. Draw all its rays and
  // facets once, then animate that single texture with the attack pose.
  function allyFlare(ally, x, y, strength, tier) {
    let mark = ally.stamp;
    if (!mark) {
      mark = ally.stamp = document.createElement('canvas');
      mark.width = mark.height = 96;
      const q = mark.getContext('2d');
      q.drawImage(haloTexture(ally.tint), 0, 0, 96, 96);
      q.translate(48, 48);
      q.strokeStyle = '#fff8df';
      q.fillStyle = ally.tint;
      q.lineWidth = 3.5;
      q.lineJoin = 'round';
      if (ally.kind === 'mage') {
        q.beginPath();
        q.arc(0, 0, 26, 0, Math.PI * 2);
        q.stroke();
        q.fillStyle = '#fff4ff';
        q.fill(new Path2D('M0 -43 L8 -9 L38 0 L8 9 L0 43 L-8 9 L-38 0 L-8 -9 Z'));
      } else if (ally.kind === 'guard') {
        const rim = new Path2D('M0 -34 L28 -24 Q30 16 0 36 Q-30 16 -28 -24 Z');
        q.fill(rim);
        q.stroke(rim);
        q.fillStyle = '#083357';
        q.fill(new Path2D('M0 -24 L6 -5 L21 0 L6 5 L0 25 L-6 5 L-21 0 L-6 -5 Z'));
      } else if (ally.kind === 'dwarf') {
        q.fillStyle = '#fff1aa';
        q.fill(
          new Path2D('M0 -44 L8 -14 L30 -29 L17 -6 L43 -1 L13 7 L0 20 L-13 7 L-43 -1 L-17 -6 L-30 -29 L-8 -14 Z'),
        );
      } else {
        q.fillStyle = '#fff7b2';
        for (let i = 0; i < 2; i++) {
          q.scale(-1, 1);
          q.fill(new Path2D('M0 17 Q18 -23 45 -24 L31 -10 L43 -9 L27 1 L36 3 L0 22 Z'));
        }
      }
    }
    const r = unit * (0.2 + 0.03 * tier + 0.09 * strength);
    c.globalAlpha = Math.min(1, strength * 1.6);
    c.drawImage(mark, x - r, y - r, r * 2, r * 2);
    c.globalAlpha = 1;
  }
  function drawEscorts(b, x, y, s, time, tier) {
    // Reserve room for the hero, then fill complete rows on each flank.
    // If a flank runs out of space, reinforcements form on the open side
    // rather than being clamped on top of each other at the viewport edge.
    const gap = s * 0.72;
    const left = Math.max(0, Math.floor((x - s * 0.6) / gap));
    const right = Math.max(0, Math.floor((W - x - s * 0.6) / gap));
    const cols = Math.max(1, Math.min(6, left + right));
    const leftCols = Math.min(left, Math.max(Math.ceil(cols / 2), cols - right));
    const balanced = Math.min(leftCols, cols - leftCols) * 2;
    const reserve = b.turret > 0 || b.mirror > 0 ? 2 : 0;
    const count = Math.min(3, b.mage) + Math.min(3, b.guard) + Math.min(3, b.dwarf) + reserve;
    // Interleave classes by rank so every specialist has a lead position.
    let slot = count;
    for (let row = 2; row >= 0; row--) {
      for (let j = escorts.length - 1; j >= 0; j--) {
        const ally = escorts[j];
        if (row >= b[ally.kind]) continue;
        slot--;
        const col = slot % cols;
        const side = col < balanced ? (col % 2 ? 1 : -1) : leftCols > cols / 2 ? -1 : 1;
        const distance = col < balanced ? col >> 1 : col - balanced / 2;
        const back = Math.floor(slot / cols);
        const sx = x + side * (0.89 * s + gap * distance);
        const age = b.time - releases[ally.kind];
        const power = reduced.matches ? 0 : Math.max(0, 1 - age * 3.8);
        const lift = ally.lift * Math.sin(time * ally.rate + row * 2);
        const offset = ally.kind === 'mage' ? 0.21 : ally.kind === 'guard' ? 0.12 : -0.1;
        const sy = y - s * (0.18 + back * 0.7 + lift + offset * power);
        tile('guard', ally.cell, sx, sy, s * (0.78 + power * 0.08));
        if (!row && power > 0) {
          const guard = ally.kind === 'guard';
          allyFlare(ally, sx, sy - s * (guard ? 0.31 : 0.83), power, tier);
        }
      }
    }
  }
  // Build just the equipped hero's crest. The tips fan out from behind the
  // shoulders on each release, leaving the face and the squad counter clear.
  const crest = document.createElement('canvas');
  let crestHero = -1,
    crestWeapon = -1,
    crestTier = -1;
  function prepareCrest(b, tier, ink) {
    crestHero = b.hero;
    crestWeapon = b.weapon;
    crestTier = tier;
    crest.width = 168;
    crest.height = 108;
    const q = crest.getContext('2d');
    q.scale(0.75, 0.75);
    q.translate(112, 90);
    q.drawImage(haloTexture(ink), -84, -85, 168, 139);
    const boost = World.weapons[b.weapon][5];
    const rim = q.createLinearGradient(36, 0, 94, 0);
    rim.addColorStop(0, ink + '00');
    rim.addColorStop(0.35, ink);
    rim.addColorStop(0.84, boost);
    rim.addColorStop(1, '#fffce1');
    for (let side = 0; side < 2; side++) {
      q.scale(-1, 1);
      q.fillStyle = rim;
      q.shadowColor = boost;
      q.shadowBlur = 7;
      for (let i = 0; i <= tier; i++) {
        const x = 97 - i * 6,
          y = -45 - (b.hero % 4) * 9 + i * 22;
        q.beginPath();
        q.moveTo(31, 24 + i * 4);
        q.quadraticCurveTo(x - 19, 3 + i * 10, x, y);
        q.quadraticCurveTo(x - 7, y * 0.6 + 16, x - 17, y * 0.55 + 12);
        q.lineTo(x - 8, y * 0.5 + 6);
        q.quadraticCurveTo(x - 21, 21 + i * 6, 31, 26 + i * 5);
        q.fill();
      }
      q.fillStyle = '#fff8c6';
      q.beginPath();
      q.moveTo(95, -25);
      q.lineTo(99, -13);
      q.lineTo(109, -10);
      q.lineTo(99, -7);
      q.lineTo(95, 5);
      q.lineTo(92, -7);
      q.lineTo(82, -10);
      q.lineTo(92, -13);
      q.fill();
    }
  }
  // A single textured flash per volley, even with twelve arrows and echoes.
  // Cache only the latest weapon. The stamp follows the launch, not a weapon
  // gate picked up a moment later, and has no independent animation clock.
  let muzzle;
  let volleyPower = 0;
  let firedWeapon = 0;
  function launchFlare(x, y, size, recoil, tier) {
    const weapon = World.weapons[firedWeapon], colour = weapon[5], kind = weapon[6];
    if (muzzle?.kind !== kind || muzzle.tier !== tier) {
      const stamp = document.createElement('canvas');
      stamp.width = 224;
      stamp.height = 144;
      const q = stamp.getContext('2d');
      q.translate(112, 103);
      q.drawImage(haloTexture(colour), -96, -88, 192, 154);
      q.lineJoin = q.lineCap = 'round';
      const material = World.material(kind);
      const heavy = ['blast', 'stun', 'forge'].includes(material);
      const arcane = ['rift', 'halo', 'tide', 'moon', 'bounce'].includes(material);
      const jagged = material === 'chain' || material === 'ice';
      // Paired crescents, forks of lightning, hot fragments or arrow fletching.
      for (const side of [-1, 1]) {
        q.save();
        q.scale(side, 1);
        for (let i = 0; i <= tier; i++) {
          const d = 72 - 10 * i;
          q.strokeStyle = i % 2 ? '#fff9ce' : colour;
          q.fillStyle = q.strokeStyle;
          q.lineWidth = i ? 3 : 6;
          q.beginPath();
          q.moveTo(11, -9);
          if (arcane) {
            q.bezierCurveTo(58, -8, d + 6, -55, 22, -d);
            q.quadraticCurveTo(d + 23, -38, 11, -9);
          } else if (jagged) {
            q.lineTo(32, -40);
            q.lineTo(21, -37);
            q.lineTo(43, -d);
          } else if (heavy) {
            q.lineTo(43, -48);
            q.lineTo(36, -52);
            q.lineTo(58, -d);
            q.lineTo(49, -32);
          } else {
            q.quadraticCurveTo(27, -31, 25, -d);
            q.lineTo(35, -37);
          }
          if (jagged) q.stroke();
          else q.fill();
          q.rotate(0.25);
        }
        q.restore();
      }
      q.drawImage(contactStamp(kind, colour, tier).stamp, -44, -58, 88, 88);
      muzzle = { stamp, kind, tier };
    }
    const r = size * (0.7 + 0.1 * tier + volleyPower * 0.39) * (1.2 - recoil * 0.36);
    c.globalAlpha = Math.min(1, recoil * (1.4 + volleyPower));
    c.drawImage(muzzle.stamp, x - r, y - 0.92 * r, 2 * r, (9 / 7) * r);
    c.globalAlpha = 1;
  }
  // Each protection has its own silhouette. Bake the translucent shell,
  // gemstones and solar rays once instead of rebuilding them on every tick.
  const heroBarriers = [];
  function barrierArt(sun, tier) {
    const id = (sun ? 4 : 0) + tier;
    if (heroBarriers[id]) return heroBarriers[id];
    const art = document.createElement('canvas');
    art.width = 288;
    art.height = sun ? 152 : 288;
    const q = art.getContext('2d');
    q.translate(144, 144);
    const tint = sun ? '#ffb33a' : '#52dcff';
    const rim = sun ? '#fff3ae' : '#b0faff';
    const grad = q.createRadialGradient(0, 0, 0, 0, 0, 116);
    grad.addColorStop(0, tint + '06');
    grad.addColorStop(0.73, tint + '24');
    grad.addColorStop(0.94, tint + '74');
    grad.addColorStop(1, tint + '27');
    q.beginPath();
    q.arc(0, 0, 116, Math.PI, sun ? 2 * Math.PI : 3 * Math.PI);
    q.fillStyle = grad;
    q.fill();
    q.lineWidth = 3.5;
    q.strokeStyle = rim;
    q.stroke();
    q.lineWidth = 2.4;
    q.strokeStyle = tint;
    for (let i = 0; i < (sun ? 8 : 16); i++) {
      q.beginPath();
      q.arc(0, 0, 108, Math.PI + 0.02, Math.PI + Math.PI / 8 - 0.02);
      q.stroke();
      q.rotate(Math.PI / 8);
    }
    const gem = new Path2D(sun ? 'M0 -141 L6 -117 L0 -104 L-6 -117Z' : 'M0 -126 L7 -116 L0 -101 L-7 -116Z');
    for (let side = 0; side < 2; side++) {
      q.save();
      q.scale(side ? -1 : 1, sun ? -1 : 1);
      q.rotate(1.55);
      const n = (sun ? 3 : 1) + tier;
      for (let i = 0; i < n; i++) {
        q.fillStyle = i % 2 ? tint : '#fffcec';
        q.fill(gem);
        q.stroke(gem);
        q.rotate(-1.22 / n);
      }
      q.restore();
    }
    return (heroBarriers[id] = art);
  }
  // Keep the material and rank captured at contact, even if a gate swaps
  // weapons before the echo. Each of the nine effects owns one cached image.
  const protections = [];
  let struckKind = -1, struckWeapon = 0, struckRank = 0;
  let wallWeapon = -1, wallRank = 0, readyAt = -10, readyWeapon = 0, readyRank = 0;
  function defenceArt(kind, weapon, tier) {
    const cache = protections[kind];
    if (cache && cache.weapon === weapon && cache.tier === tier) return cache.art;
    const art = document.createElement('canvas');
    const wall = kind === 7;
    art.width = wall ? 960 : 240;
    art.height = wall ? 164 : 192;
    const q = art.getContext('2d');
    q.lineJoin = q.lineCap = 'round';
    const [, , , , , colour, shot] = World.weapons[weapon];
    const star = contactStamp(shot, colour, tier).stamp;
    const hurt = kind === 4 || kind === 5;
    const rim = hurt ? '#ffa298' : kind === 0 ? '#99faff' : wall ? '#83ffff' : '#ffe286';
    const ink = hurt ? '#670725' : kind === 0 || wall ? '#073352' : '#6e310d';
    const gold = '#fff6ca';
    const gem = new Path2D('M0 -7L5 0L0 7L-5 0Z');
    function jewel(x, y, d) {
      q.fillStyle = colour;
      q.strokeStyle = ink;
      q.lineWidth = 3;
      q.save();
      q.translate(x, y);
      q.stroke(gem);
      q.fill(gem);
      q.restore();
      q.drawImage(star, x - d, y - d, d * 2, d * 2);
    }
    function studs(x, y, spacing) {
      q.fillStyle = gold;
      for (let j = 0; j <= tier; j++) {
        q.save();
        q.translate(x + (j - tier / 2) * spacing, y);
        q.fill(gem);
        q.restore();
      }
    }
    if (wall) {
      // A single transparent ribbon in perspective. A high central shield
      // carries the weapon seal, flanked by four pairs of enamelled scales.
      const wave = q.createLinearGradient(0, 4, 0, 146);
      wave.addColorStop(0, '#278cff00');
      wave.addColorStop(0.76, '#24bfff40');
      wave.addColorStop(1, '#4dfaf7d1');
      q.fillStyle = wave;
      q.fillRect(0, 0, 960, 146);
      q.fillStyle = '#d7fffc';
      q.fillRect(0, 143, 960, 5);
      q.fillStyle = '#3ecffc';
      q.fillRect(0, 153, 960, 2);
      for (let j = -4; j <= 4; j++) {
        q.save();
        q.translate(480 + j * 105, 78 + Math.abs(j) * 4);
        const scale = 1 - 0.083 * Math.abs(j);
        q.scale(scale, scale);
        inlay(q, 'M0 -68L51 -36Q49 21 0 59Q-49 21 -51 -36Z', '#0b3767e0', ink, 10);
        inlay(q, 'M0 -68L51 -36Q49 21 0 59Q-49 21 -51 -36Z', '#0c4d72', j ? rim : gold, 5);
        inlay(q, 'M0 -59L-42 -32Q-35 15 0 48Z', '#14859f');
        inlay(q, 'M0 -58L41 -32L0 -43L-41 -32Z', gold);
        inlay(q, 'M-36 -16L0 15L36 -16L0 29Z', colour, ink, 3);
        jewel(0, -9, j ? 25 : 39);
        if (!j || Math.abs(j) === 2) studs(0, -37, 13);
        q.restore();
      }
    } else {
      q.translate(120, 96);
      for (let side = -1; side <= 1; side += 2) {
        q.save();
        q.scale(side, 1);
        // Keep the squad count clear. The outside carries rank studs.
        if (kind < 2) {
          if (kind === 0) {
            inlay(q, 'M20 -23Q47 27 91 5Q62 42 23 10L0 42V-9Z', '#039cd2', ink, 6);
            inlay(q, 'M0 25L19 -15Q52 32 91 5Q47 49 19 5Z', '#d2ffff');
            inlay(q, 'M46 7L66 -20L106 -36L79 -9Z', rim, ink, 3);
          } else {
            inlay(q, 'M0 37Q65 15 100 -29L75 18L101 12L65 41L37 36L24 48Z', '#ff9125', ink, 5);
            inlay(q, 'M0 37Q74 9 100 -29L76 9L46 28Z', gold);
            inlay(q, 'M28 20L47 -21L50 12ZM9 16L17 -41L24 15Z', rim, ink);
          }
          studs(53, 38, 13);
        } else if (kind === 2 || kind === 3) {
          inlay(q, 'M12 -42L51 -19L47 20L13 45L23 10L5 -4L22 -17Z', '#963309', '#562207', 8);
          inlay(q, 'M12 -42L51 -19L47 20L13 45L23 10L5 -4L22 -17Z', '#ec8620', rim, 4);
          inlay(q, 'M12 -42L51 -19L31 -9L5 -4L22 -17Z', gold);
          inlay(q, 'M47 20L13 45L23 10L36 8Z', '#a23008');
          if (kind === 3) {
            inlay(q, 'M56 -27L91 -54L79 -21L61 -9Z M60 10L91 3L103 27Z M45 40L71 38L84 71Z', rim, ink, 4);
            inlay(q, 'M42 -38L54 -73L65 -49Z M15 55L33 58L34 83Z', gold);
          }
        } else if (hurt) {
          inlay(q, 'M65 -68Q117 -24 81 53L40 74Q110 4 65 -68Z', '#cf1843', ink, 5);
          inlay(q, 'M65 -68Q116 -9 65 66Q127 0 65 -68Z', gold);
          if (kind === 5) {
            inlay(q, 'M89 -73L114 -22L104 16L96 -27Z M45 51L63 9L68 30Z', '#ff593b', ink);
            inlay(q, 'M12 73L39 49L28 75Z', gold);
          }
          jewel(82, 2, 22);
          studs(54, 72, 12);
        } else if (kind === 6) {
          // A pair of swept wings above two separate sets of tail feathers.
          inlay(q, 'M0 -75Q59 -39 114 -53L84 -27L106 -31L74 -4L91 -8L68 9L57 -21L0 -52Z',
            '#f0a52e', '#65330d', 6);
          inlay(q, 'M0 -75Q59 -39 114 -53Q84 -27 0 -63Z M52 -34L90 -38L58 -22Z M59 -17L79 -22L66 -9Z', gold);
          inlay(q, 'M75 5Q68 63 0 75L10 51Q45 57 75 5Z', rim, ink, 4);
          inlay(q, 'M74 25L95 27L57 43Z M52 49L74 57L29 62Z', gold);
          studs(51, -61, 13);
        }
        q.restore();
      }
      if (kind === 8) {
        inlay(q, 'M0 -83L66 -53L53 24L0 77L-53 24L-66 -53Z', '#10374a', '#061927', 15);
        inlay(q, 'M0 -83L66 -53L53 24L0 77L-53 24L-66 -53Z', '#006782', '#fff0a1', 7);
        inlay(q, 'M0 -69L-52 -47L-43 19L0 62Z', '#15aabd');
        inlay(q, 'M-41 -2L0 20L41 -2L0 45Z', gold);
        studs(0, -46, 16);
        jewel(0, -11, 42);
      } else if (kind === 6) jewel(0, -63, 32);
      else if (!hurt) {
        jewel(0, kind === 1 ? 17 : 0, kind === 1 ? 44 : 34);
        if (kind > 1) studs(0, -54, 14);
      }
    }
    protections[kind] = { art, weapon, tier };
    return art;
  }
  // Only one contact and one ready indicator can be visible. They follow
  // the squad, never a stale lane. Paused redraws use the same fight time.
  function showProtection(kind, weapon, rank, t, x, y, s, still) {
    if (t < 0 || t >= 1) return;
    const age = still ? 0.18 : t;
    const pulse = still ? 0 : accentAt(t, World.defenceBeats[kind]);
    let w;
    if (kind === 8) {
      // All three cells are ready. Keep the seal on screen on either flank.
      w = Math.max(34, s * 0.92) * (1 + pulse * 0.18);
      const side = x + s * 1.12 + w / 2 < W ? 1 : -1;
      x += side * s * 1.12;
      y -= s * (0.32 + age * 0.48);
    } else if (kind === 6) {
      w = s * (2.32 + 0.69 * age + 0.25 * pulse);
      y -= s * 0.41;
    } else if (kind >= 4) {
      w = s * (2.25 - age * 0.59 + pulse * 0.3);
      y -= s * 0.43;
    } else if (kind >= 2) {
      w = s * ((kind === 3 ? 1.47 : 1.23) + 0.52 * age + 0.18 * pulse);
      y -= s * (0.12 + 0.68 * age - 0.92 * age * age);
    } else {
      w = s * (1.69 + 0.57 * age + 0.18 * pulse);
      y -= s * (0.64 + 0.22 * age);
    }
    const h = w * 0.8;
    c.globalAlpha = still ? 0.83 : Math.min(1, 2.45 * (1 - age)) * (0.87 + pulse * 0.13);
    c.drawImage(defenceArt(kind, weapon, rank), x - w / 2, y - h / 2, w, h);
    c.globalAlpha = 1;
  }
  let reaction = '', struckAt = -10, force = 0;
  function barrier(b, x, sy, s, time, tier, brace) {
    const sun = b.dome > 0;
    const power = brace * brace;
    const r = s * (sun ? 1.47 : 1) * (1.24 + 0.013 * Math.sin(time * 4) + 0.12 * power);
    const w = sun ? r : r * 0.85;
    const y = sun ? sy : sy - s * 0.47;
    const h = sun ? r * (152 / 144) : r * 2;
    const art = barrierArt(sun, tier);
    c.drawImage(art, x - w, y - r, 2 * w, h);
  }
  // The old orbit drew every fourth plate exactly over the first. Keep
  // a single count on the open flank, with separate stacked amber edges.
  const plating = [];
  function armour(b, x, y, width, s, crack) {
    const count = b.plates;
    const layers = Math.min(3, count);
    let art = plating[layers];
    if (!art) {
      art = plating[layers] = document.createElement('canvas');
      art.width = 96;
      art.height = 112;
      const q = art.getContext('2d');
      q.translate(48, 46);
      q.drawImage(haloTexture('#ffae27'), -48, -46, 96, 110);
      const cell = new Path2D('M0 -38 L36 -18 L36 18 L0 38 L-36 18 L-36 -18Z');
      q.lineWidth = 4;
      for (let i = layers - 1; i >= 0; i--) {
        q.save();
        q.translate(0, i * 9);
        q.fillStyle = i ? '#963a12' : '#321a10';
        q.strokeStyle = i ? '#f49a2d' : '#ffdc6b';
        q.fill(cell);
        q.stroke(cell);
        q.restore();
      }
      q.fillStyle = '#fff6c4';
      q.fill(new Path2D('M-29 -17 L0 -33 L29 -17 L0 -25Z'));
    }
    const d = Math.max(26, s * 0.65);
    const w = d * (1 + crack * 0.17);
    const gap = width / 2 + 0.48 * d;
    const px = x - gap < 0.6 * d ? x + gap : x - gap;
    c.drawImage(art, px - 0.5 * w, y - w * 46 / 96, w, w * 112 / 96);
    caption(count, px, y + 0.015 * w, Math.max(13, s * 0.29), 0.68 * w);
  }
  // Match a shoulder ornament to the actual skill. Each column in a row
  // belongs to one hero in an expansion. Pick shape and pose together.
  // Feathers, shields, ice, fire, waves, bolts, stars, leaves, gears and blades.
  const spellStyles = [
    'wSif', 'tbss', 'pwgi', 'gbfS', 'ftls', 'bips', 'twsb', 'pgfs',
    'tSsp', 'gwgs', 'sfit', 'tlls', 'pgbf', 'ipgs', 'tfpb', 'wgsl',
    'wifs', 'tgps', 'pgpi', 'wgib', 'ptlw', 'wpsg', 'Silw', 'pgps',
    'tlwb', 'lgsl', 'gpsw', 'ppip', 'ppsl', 'ftbs',
  ];
  const skillGlyphs = {
    w: 'M3 19 Q24 4 54 -44 Q51 -18 38 -7 L47 -12 Q35 5 23 7 L31 6 Q18 18 3 19Z',
    S: 'M4 -16 L23 -34 L43 -21 Q44 12 23 25 Q8 21 4 -16Z M14 -10 L22 9 L34 -17 L22 -6Z',
    i: 'M4 20 L34 -54 L40 -20 L23 14Z M27 21 L48 -16 L43 11Z',
    f: 'M6 23 Q-5 -3 32 -42 Q16 -12 32 -9 L49 -27 Q47 13 28 24 L28 5 L17 23Z',
    t: 'M4 12 Q14 -52 47 -26 Q26 -27 29 -6 Q34 8 48 -12 Q35 33 4 12Z',
    b: 'M3 20 L22 -8 L14 -9 L44 -47 L34 -19 L45 -19 L18 22Z',
    s: 'M7 0 L23 -7 L30 -34 L37 -7 L53 0 L37 6 L30 27 L23 6Z',
    p: 'M4 21 Q0 -26 49 -38 Q45 14 14 16 L34 -17Z',
    g: 'M5 -12 L15 -14 L13 -25 L26 -28 L30 -19 L40 -24 L47 -12 L40 -5 L49 0 L47 13 L34 14 L30 23 L17 20 L15 12 L5 10Z M16 -1 A10 10 0 1 0 36 -1 A10 10 0 1 0 16 -1Z',
    l: 'M4 28 Q33 -2 39 -44 Q57 -11 4 28Z',
  };
  let lastMantle;
  function castMantle(style, ink, tier) {
    if (lastMantle?.style === style && lastMantle.colour === ink && lastMantle.tier === tier) return lastMantle.art;
    const art = document.createElement('canvas');
    art.width = art.height = 144;
    const q = art.getContext('2d');
    q.translate(9, 87);
    q.drawImage(haloTexture(ink), -12, -84, 146, 141);
    const glyph = new Path2D(skillGlyphs[style]);
    const metal = q.createLinearGradient(0, -68, 0, 29);
    metal.addColorStop(0, '#fffde3');
    metal.addColorStop(0.38, ink);
    metal.addColorStop(0.58, '#fffde6');
    metal.addColorStop(1, '#21143b');
    q.fillStyle = metal;
    q.lineJoin = 'round';
    for (let i = tier; i >= 0; i--) {
      q.save();
      q.translate(i * 19, i * 5);
      q.rotate(-0.15 + 0.19 * i);
      q.scale(1.28 - 0.18 * i, 1.28 - 0.18 * i);
      q.globalAlpha = 1 - 0.14 * i;
      q.fill(glyph, 'evenodd');
      q.lineWidth = 3.6;
      q.strokeStyle = '#1c183e9c';
      q.stroke(glyph);
      q.lineWidth = 1.7;
      q.strokeStyle = ink;
      q.stroke(glyph);
      q.restore();
    }
    lastMantle = { art, style, colour: ink, tier };
    return art;
  }
  function flourish(x, y, s, style, ink, tier, t) {
    const art = castMantle(style, ink, tier);
    const beat = Math.sin(t * Math.PI);
    const w = s * (0.65 + beat * 0.36 + 0.05 * tier);
    const flap = style === 'w' || style === 'p';
    const thrust = style === 'l' || style === 'b';
    const angle = flap ? Math.cos(t * 7) * 0.5 : thrust ? (0.5 - t) * 1.4 : 0.17 - beat * 0.31;
    c.save();
    c.globalAlpha = Math.min(1, 4 * beat);
    c.translate(x, y - s * (0.48 + 0.37 * beat));
    for (let i = 0; i < 2; i++) {
      c.scale(-1, 1);
      c.save();
      c.translate(s * (0.2 + t * 0.37), 0);
      c.rotate(angle);
      c.drawImage(art, -w * 0.07, -w * 0.60, w, w);
      c.restore();
    }
    c.restore();
  }
  function friends(b, tier) {
    const y = squadDepth,
      x = screenX(b.x, y),
      sy = screenY(y),
      s = unit;
    const amount = Math.min(economy ? 30 : 46, b.followers),
      cols = Math.min(10, Math.ceil(Math.sqrt(amount * 2)));
    const step = Math.min(unit * 0.53, (W * 0.48) / Math.max(1, cols));
    const base = World.clamp(
      x,
      Math.max((cols * step) / 2 + 8, W / 2 - half(0.9) + cols * step * 0.45),
      Math.min(W - (cols * step) / 2 - 8, W / 2 + half(0.9) - cols * step * 0.45),
    );
    if (b.banner) standard(b, x, sy, s);
    const ink = World.heroes[b.hero][7];
    c.lineWidth = 2;
    oval(x, sy, s * 0.51, s * 0.15, ink, true);
    const sz = Math.min(unit * 0.85, step * 1.57);
    const time = reduced.matches ? 0 : b.time;
    const speed = World.weapons[firedWeapon][3];
    const recoil = reduced.matches ? 0 : Math.max(0, 1 - (b.time + aftermathTime - fireTime) * (3.4 + speed));
    drawRanks(amount, cols, step, sz, base, sy, time);
    if (b.mage || b.guard || b.dwarf) drawEscorts(b, x, sy, s, time, tier);
    if (b.counter > 0) {
      c.lineWidth = 2;
      for (let j = 0; j < b.counter; j++)
        oval(x, sy - s * (0.14 + j * 0.13), s * (0.68 + j * 0.08), s * 0.17, '#91ffdc', true);
    }
    if (b.turret > 0 || b.mirror > 0) {
      const salvo = reduced.matches ? 0 : Math.max(0, 1 - (time - releases.turret) * 5);
      const flank = x < s * 1.32 ? 1 : W - x < s * 1.32 ? -1 : 0;
      for (const side of [-1, 1]) {
        const px = x + s * (side === -flank ? flank * 1.61 : side * 0.89);
        if (b.turret > 0) {
          const kick = salvo * (0.1 + tier * 0.025);
          c.save();
          c.translate(px, sy - s * (0.24 - kick));
          c.scale(-side, 1);
          c.rotate(-kick);
          tile('sentinels', 10, 0, s * 0.14, s * 0.74);
          c.restore();
          if (salvo > 0) light(px - side * 0.26 * s, sy - s * 0.73, s * (0.32 + kick), '#ffb04e', salvo);
        } else {
          c.save();
          // The mirror sends an ice shot with each volley. Face the
          // twins in opposite directions and let them rise on release.
          const lift = recoil * (0.12 + tier * 0.03);
          c.translate(px, sy - s * (0.1 + lift));
          c.scale(side, 1);
          c.globalAlpha = 0.67 + 0.32 * recoil;
          tile(heroSheet(b.hero), heroCell(b.hero), 0, 0, s * 0.92);
          light(0, -s * 0.54, s * (0.48 + lift), '#8cdcff', 0.39 + recoil * 0.39);
          c.restore();
        }
      }
    }
    if (b.rune) {
      const col = ['', '#87efff', '#ff6f56', '#ffdb54', '#d191ff', '#88ffc7', '#b2dbff'][b.rune];
      const a = reduced.matches ? 0 : b.time * 2;
      for (let j = 0; j < 2; j++) {
        const side = j ? 1 : -1;
        light(
          x + side * s * 0.76 * Math.cos(a),
          sy - s * (0.52 + side * 0.4 * Math.sin(a)),
          s * 0.25,
          col,
          0.88,
        );
      }
    }
    if (b.fox || b.focus > 0 || b.eclipse > 0) {
      const col = b.eclipse > 0 ? '#fa38c0' : b.focus > 0 ? '#50ffb5' : '#ff7923';
      const n = b.fox ? Math.min(9, b.fox) : 6;
      for (let j = 0; j < n; j++) {
        const angle = (reduced.matches ? 0 : b.time * 2.6) + (j * Math.PI * 2) / n;
        const px = x + s * 0.85 * Math.cos(angle),
          py = sy - s * 0.35 + s * 0.32 * Math.sin(angle);
        light(px, py, s * 0.25, col);
        oval(px, py, 2, 3, '#fffada');
      }
    }
    if (b.rally > 0 || b.oath > 0 || b.resonance > 0) {
      const tint = b.oath > 0 ? '#ff6436' : b.rally > 0 ? '#ffcb5c' : '#75ffe9';
      for (let j = 0; j < 12; j++) {
        const a = (reduced.matches ? 0 : b.time * 2) + (j * Math.PI) / 6;
        const dx = s * Math.sin(a),
          dy = 0.28 * s * Math.cos(a);
        line(x + dx, sy + dy, x + dx * 1.18, sy + dy * 1.18, tint, 2);
      }
    }
    const elapsed = b.time + aftermathTime - struckAt;
    const response = reduced.matches ? 0 : Math.max(0, 1 - elapsed * 3.1);
    const brace = reaction === 'block' || reaction === 'parry' ? response : 0;
    const stagger = reaction === 'hurt' ? response * response * force : 0;
    if (b.shield > 0 || b.dome > 0) barrier(b, x, sy, s, time, tier, brace);
    // A faster weapon recovers sooner. All motion is clocked by the fight,
    // including the idle pose, so an interrupted game cannot advance it.
    const t = cast ? cast.age : 1;
    const style = cast ? spellStyles[b.hero >> 2][b.hero % 4] : '';
    const planted = style === 'S' || style === 'g';
    const duration = planted ? 0.46 : style === 'w' || style === 's' ? 0.68 : 0.54;
    const rise = !reduced.matches && t < duration ? Math.sin((Math.PI * t) / duration) : 0;
    const breath = Math.sin(time * (2.65 + (b.hero % 7) * 0.16)) * 0.015;
    const kick = recoil * (0.25 / speed + tier * 0.007 + volleyPower * 0.071);
    if (crestHero !== b.hero || crestWeapon !== b.weapon || crestTier !== tier) prepareCrest(b, tier, ink);
    const pulse = Math.max(rise, recoil);
    const glow = s * (0.76 + 0.09 * tier + 0.28 * pulse + 0.02 * (b.base - 1) + breath);
    c.globalAlpha = 0.25 + pulse * 0.65;
    c.drawImage(crest, x - glow, sy - s * 0.46 - glow * 0.8, glow * 2, glow * 1.286);
    c.globalAlpha = 1;
    if (rise) flourish(x, sy, s, style, ink, tier, t / duration);
    const lift = planted ? -0.055 : style === 'w' ? 0.16 : 0.10;
    c.save();
    c.translate(x, sy + s * (kick - lift * rise + 0.17 * stagger));
    if (fallTime > 0 && !reduced.matches) {
      c.rotate(fallTime ** 2 * 1.22);
      c.globalAlpha = 1 - 0.6 * fallTime;
    }
    if (!reduced.matches) {
      // Avoid rotating the full-resolution character atlas for idle breathing.
      if (lean || kick) c.rotate(lean * 0.105 + (b.hero & 1 ? -1 : 1) * kick * 0.54);
      if (stagger) c.rotate(-0.2 * stagger);
      if (rise && !planted) {
        const swing = style === 'l' || style === 'f' || style === 'b' ? 0.32 : 0.13;
        c.rotate((b.hero & 1 ? -1 : 1) * swing * Math.sin(2 * Math.PI * t / duration));
      }
      c.scale(1 + 0.06 * brace, 1 + breath - kick * 0.24 - 0.14 * (brace + stagger));
    }
    const scaleHero = b.hero >= 8 ? 1.25 : b.hero >= 4 ? 1.28 : 1.03;
    tile(heroSheet(b.hero), heroCell(b.hero), 0, 0, s * scaleHero);
    c.restore();
    if (recoil > 0) {
      if (volleyPower > 0) launchFlare(x, sy - s * 0.87, s, recoil, tier);
      else if (!economy)
        light(x, sy - s * 0.86, s * (0.27 + tier * 0.049), World.weapons[firedWeapon][5], recoil * 0.52);
    }
    if (b.hp <= 0) {
      if (reduced.matches) light(x, sy - s * 0.47, s * 1.4, '#ff2209', 0.44);
      else if (fallTime < 1) breakSeal(0, tier, '#ff472a', x, sy - s * 0.5, s * 1.48, fallTime);
    }
    if (b.eagle) {
      const birds = Math.min(4, b.eagle);
      const dive = reduced.matches ? 0 : Math.max(0, 1 - (time - releases.eagle) * 3.25);
      const radius = s * (0.7 + 0.51 * birds);
      const centre = World.clamp(x, radius, W - radius);
      for (let i = 0; i < birds; i++) {
        const phase = time * 2.4 + i * 1.4;
        const column = i - (birds - 1) / 2;
        const sx = centre + s * (column * 1.08 + Math.cos(phase) * 0.16);
        const syBird = sy - s * (1.87 + Math.sin(phase) * 0.12 + dive * 0.43 - Math.abs(column) * 0.09);
        tile('guard', 8 + (Math.floor(time * 9 + i + dive * 2) % 4), sx, syBird, s * 1.11);
        if (!i && dive > 0) allyFlare(eagle, sx, syBird - s * 0.68, dive, tier);
      }
    }
    // The squad has fallen. Retire the last live count before the results.
    if (b.hp <= 0) return;
    if (struckKind >= 0 && struckKind < 6 && elapsed < World.defenceDurations[struckKind])
      showProtection(struckKind, struckWeapon, struckRank, elapsed / World.defenceDurations[struckKind],
        x, sy, s, reduced.matches);
    if (b.parryTime > 0) {
      const t = 1 - b.parryTime / World.defenceDurations[6];
      showProtection(6, wallWeapon < 0 ? b.weapon : wallWeapon, wallWeapon < 0 ? tier : wallRank,
        t, x, sy, s, reduced.matches);
    }
    if (b.cells === 3 && b.time - readyAt < World.defenceDurations[8])
      showProtection(8, readyWeapon, readyRank, (b.time + aftermathTime - readyAt) / World.defenceDurations[8],
        x, sy, s, reduced.matches);
    const total = b.followers + 1 + b.mage + b.eagle + b.dwarf + b.guard;
    const label = total >= 1000000 ? World.squadSize(total) : String(total);
    const f = squadLabelSize();
    const ty = squadLabelY();
    const tw = label.length * f * 0.7 + 19;
    const labelX = World.clamp(x, tw / 2 + 4, W - tw / 2 - 4);
    if (b.plates) armour(b, labelX, ty, tw, s, reaction === 'plate' ? response : 0);
    // The squad number changes only on a pickup or a hit. Rasterise its type and border together.
    const tagW = Math.ceil((tw + 6) * ratio),
      tagH = Math.ceil((f * 1.4 + 6) * ratio);
    if (label !== lastLabel || tag.width !== tagW || tag.height !== tagH || f !== tagSize) {
      lastLabel = label;
      tagSize = f;
      if (tag.width !== tagW || tag.height !== tagH) {
        tag.width = tagW;
        tag.height = tagH;
      }
      const q = tag.getContext('2d');
      q.setTransform(ratio, 0, 0, ratio, tagW / 2, tagH / 2);
      q.clearRect(-tagW, -tagH, tagW * 2, tagH * 2);
      q.lineWidth = 1;
      q.strokeStyle = '#ffdb81';
      q.fillStyle = '#092a34ec';
      q.beginPath();
      q.roundRect(-tw / 2, -f * 0.7, tw, f * 1.4, 6);
      q.fill();
      q.stroke();
      q.font = '600 ' + f + 'px Golos, sans-serif';
      q.textAlign = 'center';
      q.textBaseline = 'middle';
      q.fillStyle = '#ffeed1';
      q.fillText(label, 0, 0, tw - 5);
    }
    const tx = Math.round(labelX * ratio - tagW / 2),
      tyPix = Math.round(ty * ratio - tagH / 2);
    if (ratio === 1) c.drawImage(tag, tx, tyPix);
    else c.drawImage(tag, tx / ratio, tyPix / ratio, tagW / ratio, tagH / ratio);
  }
  const tag = document.createElement('canvas');
  let tagSize = 0,
    lastLabel = '';
  document.fonts?.ready.then(() => (lastLabel = ''));
  // The target stays centred on the collision point. Bake a few poses on
  // demand, including the painted sprite, so even six drops need just six blits.
  const loot = {
    coin: { cell: 12, rate: 1.15 },
    heal: { rate: 0.92 },
    mage: { cell: 4, rate: 0.73 },
    eagle: { rate: 2.25 },
    guard: { cell: 5, rate: 0.84 },
    dwarf: { cell: 7, rate: 1.28 },
  };
  let glimmer;
  function lootPose(kind, data, sheet, px, phase, tier) {
    const tint = prizes[kind][0];
    const icon =
      typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(px, px) : document.createElement('canvas');
    if (icon.width !== px) icon.width = icon.height = px;
    const q = icon.getContext('2d');
    q.scale(px / 144, px / 144);
    q.drawImage(haloTexture(tint), 0, 0, 144, 144);
    q.translate(72, 72);
    q.beginPath();
    q.arc(0, 0, 44, 0, Math.PI * 2);
    const edge = q.createLinearGradient(0, -44, 0, 44);
    edge.addColorStop(0, '#fffce1');
    edge.addColorStop(0.35, tint);
    edge.addColorStop(1, tint + 'aa');
    q.fillStyle = '#091424ed';
    q.fill();
    q.lineWidth = 5;
    q.strokeStyle = edge;
    q.stroke();
    q.lineWidth = 2;
    q.beginPath();
    q.arc(0, 0, 38, Math.PI * 1.15, Math.PI * 1.85);
    q.stroke();
    q.fillStyle = edge;
    for (const sign of [-1, 1]) {
      q.beginPath();
      q.moveTo(sign * 41, 0);
      q.lineTo(sign * 47, -9);
      q.lineTo(sign * 54, 0);
      q.lineTo(sign * 47, 9);
      q.fill();
    }

    const a = phase * Math.PI * 2,
      sin = Math.sin(a),
      cos = Math.cos(a);
    // Gemstones stay below the item so the player can still identify it
    // while the eagle flaps or a potion pulses. Bake them into the same pose.
    q.save();
    q.lineJoin = 'round';
    q.strokeStyle = '#091424';
    q.lineWidth = 3;
    for (let i = 0; i <= tier; i++) {
      q.save();
      q.rotate((i - tier / 2) * 0.335);
      q.translate(0, 51);
      q.beginPath();
      q.moveTo(0, -9);
      q.lineTo(7, 0);
      q.lineTo(0, 11);
      q.lineTo(-7, 0);
      q.closePath();
      q.stroke();
      q.fillStyle = tint;
      q.fill();
      q.fillStyle = '#fffce1';
      q.globalAlpha = 0.68 + 0.3 * Math.cos(a + i * 1.65);
      q.beginPath();
      q.moveTo(0, -9);
      q.lineTo(7, 0);
      q.lineTo(-7, 0);
      q.fill();
      q.restore();
    }
    q.restore();
    if (kind === 'heal') {
      // Pulse inside the fixed ring, then let a second wave travel outwards.
      q.lineWidth = 4;
      q.globalAlpha = 1 - phase;
      q.beginPath();
      q.arc(0, 0, 45 + phase * 21, 0, Math.PI * 2);
      q.stroke();
      q.globalAlpha = 1;
      const beat = 1 + 0.17 * cos;
      q.scale(beat, beat);
      q.fillRect(-9, -26, 18, 52);
      q.fillRect(-26, -9, 52, 18);
    } else {
      const eagle = kind === 'eagle';
      const cell = eagle ? 8 + Math.floor(phase * 4) : data.cell;
      const w = sheet.width / 4, h = eagle ? (227 * sheet.height) / 1254 : w;
      const width = eagle ? 78 : 65, height = width * h / w;
      q.save();
      if (kind === 'coin') q.scale(0.38 + 0.62 * Math.abs(cos), 1);
      if (kind === 'mage') q.translate(0, -sin * 6);
      if (eagle) q.translate(0, -cos * 5);
      if (kind === 'guard') q.translate(-sin * 3, 0);
      if (kind === 'dwarf') {
        q.translate(0, -Math.max(0, sin) * 7);
        q.rotate(sin * 0.21);
      }
      q.imageSmoothingQuality = 'high';
      q.drawImage(
        sheet, w * (cell % 4) + 2, w * (cell >> 2) + 2, w - 4, h - 4,
        -width / 2, -height / 2, width, height,
      );
      q.restore();
      q.fillStyle = '#fffce2';
      if (kind === 'guard') {
        // Moving reflection on the shield.
        q.translate(-23 + phase * 24, 13 - phase * 31);
        q.rotate(0.31);
        q.scale(0.9, 1.5);
      } else if (kind === 'dwarf') {
        q.translate(25 + 10 * cos, 14 + sin * 14);
        q.scale(1 - 0.44 * sin, 1 - 0.44 * sin);
      } else if (eagle) q.translate(30 * cos, 37 - 8 * sin);
      else if (kind === 'mage') q.translate(39 * cos, 29 * sin);
      else q.translate(-23 * cos, -18 - 8 * sin);
      glimmer ??= new Path2D('M0 -10 L2 -2 L8 0 L2 2 L0 10 L-2 2 L-8 0 L-2 -2 Z');
      q.fill(glimmer);
    }
    return icon.transferToImageBitmap?.() || icon;
  }
  function pickup(o, time, tier) {
    const kind = o.kind, data = loot[kind];
    const sheet = kind === 'coin' ? images.relics : images.guard;
    // Keep only one scale per kind. Mini and full atlases never share poses.
    const px = economy ? 64 : unit * ratio <= 66 ? 80 : 112;
    const count = economy ? 8 : 12;
    if (data.px !== px || data.sheetWidth !== sheet.width || data.tier !== tier) {
      if (data.poses) for (const pose of data.poses) pose?.close?.();
      data.tier = tier;
      data.px = px;
      data.sheetWidth = sheet.width;
      data.poses = new Array(count);
    }
    const cycle = time ? time * data.rate + o.x * 0.3 : 0;
    const phase = Math.floor((cycle - Math.floor(cycle)) * count);
    const frame = (data.poses[phase] ??= lootPose(kind, data, sheet, px, phase / count, tier));
    const s = unit * 0.61;
    c.drawImage(frame, screenX(o.x, o.y) - s, screenY(o.y) - s, s * 2, s * 2);
  }
  // After a pickup, keep its shape legible above the squad even when the
  // player cannot hear the cue. A pair opens left and right in sound order.
  // Bake each gilded emblem once. Effects hold no live references to a gate.
  const prizes = {
    coin: ['#ffcc54', 'M0 -19 A19 19 0 1 1 -0.01 -19 M0 -12 L8 0 L0 12 L-8 0 Z'],
    heal: ['#66f7aa', 'M-6 -19 H6 V-6 H19 V6 H6 V19 H-6 V6 H-19 V-6 H-6 Z'],
    mage: ['#ce99ff', 'M0 -22 L6 -6 L18 0 L6 5 L0 21 L-6 5 L-18 0 L-6 -6 Z M13 -18 V-10 M9 -14 H17'],
    eagle: [
      '#ffed99',
      'M0 16 L-8 6 L-16 4 L-12 0 L-21 -6 L-16 -7 L-23 -15 L-7 -9 L0 -2 L7 -9 L23 -15 L16 -7 L21 -6 L12 0 L16 4 L8 6 Z',
    ],
    guard: ['#84dfff', 'M0 -20 L17 -14 Q17 10 0 20 Q-17 10 -17 -14 Z M0 -13 V12 M-9 -4 H9'],
    dwarf: ['#ff9950', 'M-16 -2 L1 -19 L15 -5 L-2 12 Z M-2 5 L-16 19 M-10 -7 L4 7'],
    ward: ['#89ffff', 'M0 -20 L18 -10 V10 L0 20 L-18 10 V-10 Z M0 -11 L8 0 L0 11 L-8 0 Z'],
    rain: [
      '#fff383',
      'M-14 -18 V6 L-19 0 M-14 6 L-9 0 M0 -8 V18 L-5 12 M0 18 L5 12 M14 -18 V6 L9 0 M14 6 L19 0',
    ],
    drain: ['#ff7864', 'M-18 -14 L0 4 L18 -14 M-18 0 L0 18 L18 0'],
    speed: ['#7dfcd9', 'M-18 -15 L-3 0 L-18 15 M-1 -15 L14 0 L-1 15'],
    power: ['#ffbe63', 'M-14 14 L-5 5 M-11 -1 L1 11 M-5 5 L-3 -5 L17 -17 L8 2 Z'],
    add: ['#83ffff', 'M0 -18 V18 M-18 0 H18'],
    mul: ['#ffdf78', 'M-14 -14 L14 14 M-14 14 L14 -14'],
    weapon: ['#e3acff'],
  };
  function prizeStamp([tint, path]) {
    const art = document.createElement('canvas');
    art.width = art.height = 96;
    const q = art.getContext('2d');
    q.drawImage(haloTexture(tint), 0, 0, 96, 96);
    q.translate(48, 48);
    q.lineJoin = q.lineCap = 'round';
    const rim = q.createLinearGradient(0, -30, 0, 30);
    rim.addColorStop(0, '#fffde0');
    rim.addColorStop(0.5, tint);
    rim.addColorStop(1, '#ce923c');
    q.strokeStyle = rim;
    q.fillStyle = '#091528f5';
    q.lineWidth = 3;
    q.beginPath();
    q.arc(0, 0, 30, 0, Math.PI * 2);
    q.fill();
    q.stroke();
    if (path) {
      q.lineWidth = 3.8;
      q.stroke(new Path2D(path));
    }
    return art;
  }
  const rewards = [];
  function reward(v, b) {
    const art = prizes[v.kind];
    if (!art) return;
    if (rewards.length === 3) rewards.shift();
    const pair = !Number.isFinite(v.x) && b.gate?.paired && b.atUnion() && b.gate.options.includes(v);
    const side = pair ? (v === b.gate.options[0] ? -1 : 1) : 0;
    const weapon = v.kind === 'weapon';
    rewards.push({
      art: (art.stamp ??= prizeStamp(art)),
      tier: b.previewTier ?? World.effectTier(b.level.n, b.base),
      kind: v.kind,
      x: b.x,
      side,
      age: 0,
      weapon: weapon ? v.v : null,
      label: weapon ? '' : v.kind === 'coin' ? '+' + v.v : Battle.label(v)[0],
    });
  }
  function drawRewards(dt, still) {
    let count = 0;
    const size = World.clamp(unit * 0.94, 31, 66);
    for (const p of rewards) {
      p.age += dt;
      const t = p.age / 0.62;
      if (t >= 1) continue;
      rewards[count++] = p;
      const lift = still ? 0.55 : t * (2 - t);
      const pulse = still ? 0 : Math.sin(t * Math.PI);
      const x = World.clamp(screenX(p.x, 0.8) + p.side * size * (0.85 + lift * 0.45), size, W - size);
      let y = H * 0.78 - size * (1.3 + lift);
      let w = 1,
        angle = 0,
        zoom = 1;
      if (!still) {
        if (p.kind === 'coin') w = 0.26 + 0.74 * Math.abs(Math.cos(t * Math.PI * 2));
        if (p.kind === 'heal') zoom += 0.17 * pulse * Math.sin(t * 11);
        if (p.kind === 'eagle') y -= size * 0.44 * pulse;
        if (p.kind === 'mage') angle = lift * Math.PI * 2;
        if (p.kind === 'dwarf') angle = -pulse * Math.sin(t * 10) * 0.65;
        if (p.kind === 'guard') y += size * 0.24 * pulse;
        if (p.kind === 'speed') angle = -pulse * 0.28;
        if (p.kind === 'drain' || p.kind === 'rain') y += size * (2 * lift - 1);
        if (p.kind === 'weapon' || p.kind === 'power') angle = -0.65 * (1 - lift);
        if (p.kind === 'mul' || p.kind === 'ward') zoom += 0.24 * pulse;
      }
      c.save();
      c.globalAlpha = Math.min(1, 4 * (1 - t));
      c.translate(x, y);
      if (p.label) caption(p.label, 0, -size * 0.56, Math.max(13, size * 0.35), size * 1.4);
      if (p.tier && !economy) prizeWings(p.tier, 0, 0, size * (0.74 + pulse * 0.14));
      c.rotate(angle);
      c.scale(w * zoom, zoom);
      c.drawImage(p.art, -size / 2, -size / 2, size, size);
      const i = p.weapon;
      if (i !== null)
        tile(weaponSheet(i), i >= 16 ? 8 + (i % 4) : i >= 12 ? i - 8 : i, 0, size * 0.24, size * 0.52);
      c.restore();
    }
    rewards.length = count;
  }
  const specials = {
    tide: 4,
    fang: 5,
    halo: 6,
    nova: 7,
    lance: 9,
    sickle: 11,
    khopesh: 12,
    tempest: 13,
    cleaver: 14,
    corona: 15,
    fan: 16,
    trident: 17,
    glaive: 18,
    reaper: 19,
    briar: 22,
    sabre: 23,
    anchor: 24,
    katana: 27,
    ivy: 28,
    folio: 29,
    ember: 30,
    luna: 31,
    brine: 32,
    amber: 33,
    raven: 34,
    stag: 35,
    chrono: 36,
    jade: 37,
    magma: 38,
    comet: 39,
    bell: 40,
    kitsune: 41,
    iceaxe: 42,
    daystar: 43,
    reef: 44,
    chakram: 45,
    shamshir: 46,
    orbit: 47,
    wisteria: 48,
    anvil: 49,
    squall: 50,
    dragonfire: 51,
    hoarfrost: 52,
    asp: 53,
    sundial: 54,
    umbra: 55,
    surftip: 56,
    kiln: 57,
    sprig: 58,
    fulgur: 59,
    crane: 60,
    ankh: 61,
    moth: 62,
    wyrm: 63,
    falcon: 64,
    icefall: 65,
    cinder: 66,
    orrery: 67,
    cutlass: 68,
    brass: 69,
    madrepore: 70,
    moonwake: 71,
    wingbow: 72,
    cog: 73,
    lotus: 74,
    dreamblade: 75,
    zephyr: 76,
    caldera: 77,
    daybreak: 78,
    volta: 79,
    oakbow: 80,
    nacre: 81,
    crescent: 82,
    sunfire: 83,
    skyfoil: 84,
    maple: 85,
    mothlight: 86,
    timehammer: 87,
    apiary: 88,
    icehook: 89,
    rubyaxe: 90,
    ghostedge: 91,
    petalblade: 92,
    gearbow: 93,
    mycoscythe: 94,
    sunlance: 95,
    lotusfork: 96,
    nightfang: 97,
    leafbow: 98,
    glassmaul: 99,
    seaedge: 100,
    forgeaxe: 101,
    moonrod: 102,
    skyarc: 103,
    sandblade: 104,
    oasis: 105,
    starstaff: 106,
    sunwing: 107,
    amberaxe: 108,
    gardenbow: 109,
    icefang: 110,
    oakstaff: 111,
    silkfan: 112,
    bamboolance: 113,
    lunaring: 114,
    kingsbow: 115,
    airgun: 116,
    moorhook: 117,
    arcprong: 118,
    starwheel: 119,
  };
  const spins = new Uint8Array(editions.length * 4);
  for (const kind of [
    'moonwake',
    'brass',
    'icefall',
    'cinder',
    'moth',
    'crane',
    'halo',
    'hoarfrost',
    'kiln',
    'umbra',
    'anvil',
    'chakram',
    'orbit',
    'iceaxe',
    'kitsune',
    'magma',
    'chrono',
    'ember',
    'luna',
    'anchor',
    'briar',
    'reaper',
    'fan',
    'sickle',
    'cleaver',
    'corona',
    'khopesh',
    'rubyaxe',
    'mycoscythe',
    'glassmaul',
    'nightfang',
    'seaedge',
    'forgeaxe',
    'sandblade',
    'sunwing',
    'amberaxe',
    'icefang',
    'oakstaff',
    'silkfan',
    'bamboolance',
    'lunaring',
    'moorhook',
    'starwheel',
  ])
    spins[specials[kind]] = 1;
  // Hide duplicate icons only when a volley converges. Keep individual trails on
  // approach. A fixed grid bounds the cost of the closest volleys on narrow screens.
  const shotCells = new Uint16Array(128 * 128);
  let shotStamp = 0;
  // Dense volleys share nearby angles. Bake the halo into each blade and
  // avoid a second draw + additive blend pass across an entire formation.
  const blades = new Map();
  // Spinning discs from one volley share the frame's exact angle. Reuse
  // its last atlas entry and scaled bounds, including across adjacent hits.
  let lastBlade;
  function weaponStamp(special, angle, size, x, y, p) {
    const glow = economy ? 0 : p.u.boss ? 1 : 2;
    if (
      lastBlade && lastBlade.special === special && lastBlade.angle === angle &&
      lastBlade.size === size && lastBlade.ratio === ratio && lastBlade.glow === glow
    ) {
      drawBlade(lastBlade, x, y);
      return true;
    }
    const step = ((Math.round((angle * 24) / Math.PI) % 48) + 48) % 48;
    const px = Math.ceil(size * ratio * 0.81);
    const key = ((special * 48 + step) * 64 + px) * 3 + glow;
    let blade = blades.get(key);
    if (!blade) {
      const sheet = editions[special >> 2],
        idx = special >= 8 ? 8 + (special % 4) : special;
      const image = tiles.get(idx + offsets[sheet]);
      // The first normal draw creates the source tile, including the atlas-specific trim.
      if (!image) return false;
      const edge = px * 2;
      blade =
        typeof OffscreenCanvas === 'function'
          ? new OffscreenCanvas(edge, edge)
          : document.createElement('canvas');
      blade.width = blade.height = edge;
      const q = blade.getContext('2d');
      if (glow) {
        q.globalAlpha = glow === 2 ? 0.38 : 0.16;
        q.drawImage(haloTexture(p.color), 0, 0, edge, edge);
        q.globalAlpha = 1;
      }
      q.translate(px, px);
      q.rotate((step * Math.PI) / 24);
      const width = size * ratio * 0.92,
        height = (width * image.height) / image.width;
      q.drawImage(image, -width / 2, width / 2 - height, width, height);
      if (blade.transferToImageBitmap) blade = blade.transferToImageBitmap();
      if (blades.size >= 96) {
        const oldest = blades.keys().next().value;
        blades.get(oldest).close?.();
        blades.delete(oldest);
      }
      blades.set(key, blade);
    }
    lastBlade ??= {};
    lastBlade.special = special;
    lastBlade.angle = angle;
    lastBlade.size = size;
    lastBlade.ratio = ratio;
    lastBlade.glow = glow;
    lastBlade.blade = blade;
    lastBlade.px = px;
    lastBlade.edge = (2 * px) / ratio;
    drawBlade(lastBlade, x, y);
    return true;
  }
  function drawBlade({ blade, px, edge }, x, y) {
    const tx = Math.round(x * ratio) - px,
      ty = Math.round(y * ratio) - px;
    if (ratio === 1) c.drawImage(blade, tx, ty);
    else c.drawImage(blade, tx / ratio, ty / ratio, edge, edge);
  }
  // Aim at the same height as the impact sprite. The old fixed offset
  // aimed at a boss's feet and could flip a nearby arrow as it landed.
  function hitY(u) {
    return screenY(u.y) - unit * scale(u.y) * (u.boss ? 1.24 : 0.46);
  }
  function charge(p) {
    return p.boost > 1 ? 1 - 1 / p.boost : 0;
  }
  function volley(b, tier, still, after) {
    const time = still ? 0 : b.time + after;
    if (b.shots.length <= 8) {
      for (const p of b.shots) if (p.life > after) shot(p, time, tier, after);
      return;
    }
    if (++shotStamp > 65535) {
      shotCells.fill(0);
      shotStamp = 1;
    }
    const cellSize = Math.max(8, unit * (economy ? 0.42 : 0.23), W / 127, H / 127);
    // Submit shafts in colour runs, then paint arrowheads in batches.
    // Quantise only the drawing grid. Collision and damage still use every shot.
    let n = 0, ink = null, arrows = 0;
    flockSize.fill(0);
    const length = unit * (0.44 + tier * 0.025);
    c.lineWidth = Math.max(2, unit * 0.053);
    for (const p of b.shots) {
      if (p.life <= after) continue;
      const f = 1 - (p.life - after) / p.max;
      const py = p.startY + (p.u.y - p.startY) * f;
      const x = screenX(p.startX + (p.u.x - p.startX) * f, py);
      const targetY = hitY(p.u);
      const dy = (screenY(p.startY) - unit * scale(p.startY) * 0.48 - targetY) * (1 - f);
      const y = targetY + dy;
      const cell = ((y / cellSize) | 0) * 128 + ((x / cellSize) | 0);
      if (shotCells[cell] === shotStamp) continue;
      shotCells[cell] = shotStamp;
      const dx = x - screenX(p.u.x, p.u.y);
      const boost = charge(p);
      const k = (length * (1 + boost * 0.66)) / (Math.sqrt(dx * dx + dy * dy) || 1);
      const point = (trails[n++] ??= {});
      // Arrows are path-only. They never need an atlas or an angle lookup.
      point.arrow = p.kind === 'bow' || p.kind === 'pierce' || p.kind === 'venom';
      if (point.arrow) arrows++;
      else {
        const family = flightType(p);
        point.family = family;
        if (family !== undefined) flockSize[family]++;
      }
      point.p = p;
      point.x = x;
      point.y = y;
      point.dx = dx * k;
      point.dy = dy * k;
      if (p.color !== ink) {
        if (ink) c.stroke();
        ink = p.color;
        c.strokeStyle = ink;
        c.beginPath();
      }
      c.moveTo(x, y);
      c.lineTo(x + point.dx, y + point.dy);
      if (boost) {
        const tx = point.dx, ty = point.dy;
        c.moveTo(x + tx * 0.39 + ty * 0.16, y + ty * 0.39 - tx * 0.16);
        c.lineTo(x + tx * 0.77, y + ty * 0.77);
        c.lineTo(x + tx * 0.39 - ty * 0.16, y + ty * 0.39 + tx * 0.16);
      }
    }
    if (ink) c.stroke();
    // In a uniform volley each stamp already has the desired pixel size.
    // Avoid a scale and a five-argument draw for every head. Fall back to
    // individual transforms for mixed volleys, zoomed sprites or camera shake.
    if (!arrows && n > 8 && ratio !== 1 && shakes <= 0 && pixelVolley(n, tier)) return;
    let tips = null;
    const width = 1 / (unit * 0.44);
    for (let i = 0; i < n; i++) {
      const v = trails[i], p = v.p;
      v.p = null;
      if (v.arrow) {
        const tint = p.kind === 'venom' ? '#adff4c' : '#fffad1';
        if (tips !== tint) {
          if (tips) c.fill();
          c.fillStyle = tips = tint;
          c.beginPath();
        }
        const k = (p.kind === 'pierce' ? 4 : 2.6) * width;
        const x = v.x, y = v.y, tx = v.dx * k, ty = v.dy * k;
        c.moveTo(x - 2 * tx, y - 2 * ty);
        c.lineTo(x + tx + ty, y + ty - tx);
        c.lineTo(x + 0.42 * tx, y + 0.42 * ty);
        c.lineTo(x + tx - ty, y + ty + tx);
      } else {
        if (tips) {
          c.fill();
          tips = null;
        }
        // A crossing volley must not shrink a lone tip or arrest its motion.
        const group = flockSize[v.family] || 0;
        projectile(p, time, v.x, v.y, v.dx, v.dy, !group || group > 8, tier, group);
      }
    }
    if (tips) c.fill();
  }
  const trails = [];
  // Rasterise each weapon's tracer on demand. A short cache covers weapons
  // still in flight after switching at a gate and bounds memory across trials.
  const wakes = new Map(), chargedWakes = new Map();
  function tracer(p, tier, powered) {
    const kind = p.kind;
    const arrow = kind === 'bow' || kind === 'pierce' || kind === 'venom';
    const spell = kind === 'chain' || kind === 'ice' || kind === 'blast' || kind === 'rift' || kind === 'sun';
    const stamp = document.createElement('canvas');
    stamp.width = 128;
    stamp.height = 64;
    const q = stamp.getContext('2d');
    q.scale(2 / 3, 2 / 3);
    q.translate(48, 48);
    q.globalAlpha = spell ? 0.94 : 0.64;
    q.drawImage(haloTexture(p.color), -46, -46, 92, 92);
    q.globalAlpha = 1;
    const ink = q.createLinearGradient(0, 0, 135, 0);
    ink.addColorStop(0, '#fffbe3');
    ink.addColorStop(0.28, p.color);
    ink.addColorStop(1, p.color + '00');
    q.fillStyle = q.strokeStyle = ink;
    q.lineJoin = 'round';
    q.lineWidth = 2.5;
    // At higher tiers the thread splits into two arcs and gains embers.
    const width = 8 + tier * 2;
    q.beginPath();
    q.moveTo(0, -width);
    q.quadraticCurveTo(32, -2, 130, 0);
    q.quadraticCurveTo(32, 2, 0, width);
    q.fill();
    for (let i = 0; i < tier; i++) {
      q.beginPath();
      const side = i === 1 ? -1 : 1;
      q.moveTo(5, side * width);
      q.quadraticCurveTo(30, side * (28 + i * 5), 92 + i * 9, side * 4);
      q.stroke();
      q.fillRect(53 + i * 11, side * 22, 4, 4);
    }
    if (powered) {
      // A paired wake stays visible after the launch flash is over. Match
      // the weapon's material even when an old shot crosses a weapon gate.
      const material = World.material(kind);
      const jagged = material === 'chain' || material === 'ice';
      const feather = material === 'impact' || material === 'pierce' || material === 'venom';
      q.strokeStyle = '#fff5cb';
      q.lineWidth = 3;
      for (const side of [-1, 1]) {
        q.save();
        q.scale(1, side);
        q.beginPath();
        q.moveTo(-13, 3);
        if (jagged) {
          q.lineTo(24, 28);
          q.lineTo(24, 13);
          q.lineTo(68, 34);
          q.lineTo(122, 7);
        } else if (feather) {
          q.lineTo(28, 27);
          q.lineTo(21, 17);
          q.lineTo(57, 27);
          q.lineTo(44, 13);
        } else {
          q.bezierCurveTo(8, 41, 65, 36, 112, 6);
          q.bezierCurveTo(45, 28, 16, 11, 12, 4);
        }
        q.fill();
        q.stroke();
        q.restore();
      }
    }
    if (arrow) {
      q.fillStyle = kind === 'venom' ? '#bfff58' : '#fffad1';
      const w = kind === 'pierce' ? 13 : 9;
      q.beginPath();
      q.moveTo(-2 * w, 0);
      q.lineTo(w, w);
      q.lineTo(3, 0);
      q.lineTo(w, -w);
      q.fill();
      q.fillStyle = p.color;
      for (const side of [-1, 1]) {
        q.beginPath();
        q.moveTo(49, 0);
        q.lineTo(65, side * w);
        q.lineTo(80, side * w);
        q.lineTo(65, 0);
        q.fill();
      }
    } else if (spell) {
      q.fillStyle = q.strokeStyle = '#fff8d8';
      q.beginPath();
      if (kind === 'chain') {
        q.moveTo(-12, 0);
        q.lineTo(19, -11);
        q.lineTo(14, 8);
        q.lineTo(36, -4);
        q.lineTo(52, 6);
        q.lineWidth = 4;
        q.stroke();
      } else if (kind === 'ice') {
        q.moveTo(-25, 0);
        q.lineTo(5, -12);
        q.lineTo(25, 0);
        q.lineTo(5, 12);
        q.closePath();
        q.stroke();
        q.fillRect(-13, -2, 30, 4);
      } else {
        q.arc(0, 0, 11, 0, Math.PI * 2);
        q.fillStyle = kind === 'rift' ? '#521866' : '#ffffbe';
        q.fill();
        q.stroke();
        if (kind === 'rift') {
          q.beginPath();
          q.ellipse(0, 0, 9, 24, 0.7, 0, Math.PI * 2);
          q.stroke();
        } else if (kind === 'sun') {
          for (let i = 0; i < 8; i++) {
            q.rotate(Math.PI / 4);
            q.fillRect(-1.6, 14, 3.2, i % 2 ? 11 : 6);
          }
        } else {
          q.fillRect(17, -10, 10, 4);
          q.fillRect(31, 8, 8, 4);
        }
      }
    }
    const entry = { stamp, complete: arrow || spell, tier, color: p.color };
    const cache = powered ? chargedWakes : wakes;
    if (cache.size >= 8 && !cache.has(kind)) cache.delete(cache.keys().next().value);
    cache.set(kind, entry);
    return entry;
  }
  function wake(p, x, y, dx, dy, tier, f) {
    const boost = charge(p);
    let art = (boost ? chargedWakes : wakes).get(p.kind);
    if (art?.tier !== tier || art.color !== p.color) art = tracer(p, tier, boost);
    const swell = reduced.matches ? 0 : 4 * f * (1 - f);
    const size = unit * (0.63 + 0.044 * tier + boost * (0.18 + swell * 0.27));
    c.save();
    c.translate(x, y);
    c.rotate(Math.atan2(dy, dx));
    if (p.u.boss && f > 0.7) c.globalAlpha = 1 - (f - 0.7) * 2;
    c.drawImage(art.stamp, -size / 2, -size / 2, 2 * size, size);
    c.restore();
    return art.complete;
  }
  function shot(p, time, tier, after) {
    const f = 1 - (p.life - after) / p.max;
    const px = p.startX + (p.u.x - p.startX) * f,
      py = p.startY + (p.u.y - p.startY) * f;
    const x = screenX(px, py);
    const targetY = hitY(p.u);
    const dx = x - screenX(p.u.x, p.u.y);
    const dy = (screenY(p.startY) - unit * scale(p.startY) * 0.48 - targetY) * (1 - f);
    const y = targetY + dy;
    if (p.origin === 'hero' && (!economy || p.boost > 1)) {
      if (wake(p, x, y, dx, dy, tier, f)) return;
    } else {
      const k = (unit * 0.44) / (Math.sqrt(dx * dx + dy * dy) || 1);
      line(x, y, x + dx * k, y + dy * k, p.color, Math.max(2, unit * 0.053));
    }
    projectile(p, time, x, y, dx, dy, false, tier);
  }
  // Once trails converge, draw the glow and the spell emblem together.
  // Limit the cache across successive weapons, ranks and training sessions.
  const spellTips = new Map();
  let lastTip;
  function spellTip(kind, color, tier) {
    if (lastTip?.kind === kind && lastTip.color === color && lastTip.tier === tier) return lastTip;
    const key = kind + '/' + tier + '/' + color;
    lastTip = spellTips.get(key);
    if (lastTip) return lastTip;
    const art = document.createElement('canvas');
    art.width = art.height = 64;
    const q = art.getContext('2d');
    q.drawImage(haloTexture(color), 0, 0, 64, 64);
    q.translate(32, 32);
    q.fillStyle = '#fffde4';
    q.strokeStyle = '#fffbe6';
    q.lineJoin = 'round';
    q.lineWidth = 2.5;
    q.beginPath();
    if (kind === 'chain') {
      q.moveTo(6, -17);
      q.lineTo(-10, 2);
      q.lineTo(-2, 2);
      q.lineTo(-5, 16);
      q.lineTo(11, -3);
      q.lineTo(2, -3);
      q.closePath();
      q.fill();
    } else if (kind === 'ice') {
      q.moveTo(0, -16);
      q.lineTo(10, 0);
      q.lineTo(0, 16);
      q.lineTo(-10, 0);
      q.closePath();
      q.stroke();
      q.fillRect(-2, -8, 4, 16);
    } else {
      q.arc(0, 0, kind === 'sun' ? 8 : 5, 0, Math.PI * 2);
      q.fill();
      if (kind === 'rift' || kind === 'blast') {
        q.beginPath();
        q.ellipse(0, 0, 14, kind === 'rift' ? 7 : 14, -0.8, 0, Math.PI * 2);
        q.stroke();
      }
    }
    const rays = (kind === 'sun' ? 4 : 0) + tier * 2;
    for (let n = 0; n < rays; n++) {
      q.rotate((2 * Math.PI) / rays);
      q.fillRect(16, -1.5, 3 + tier, 3);
    }
    if (spellTips.size >= 24) spellTips.delete(spellTips.keys().next().value);
    lastTip = { kind, color, tier, art };
    spellTips.set(key, lastTip);
    return lastTip;
  }
  // Cannonballs and mortar shells used to share two circles over an additive glow.
  // Bake the light, casing and rank into one tip. Rotate the trail and
  // keep the glowing fuse on the trailing side of the shot.
  const shells = [];
  function shellTip(kind, tier) {
    const cannon = kind === 'cannon';
    const id = (cannon ? 4 : 0) + tier;
    if (shells[id]) return shells[id];
    const art = document.createElement('canvas');
    art.width = art.height = 80;
    const q = art.getContext('2d');
    q.drawImage(haloTexture(cannon ? '#ff6732' : '#faae35'), 0, 0, 80, 80);
    q.translate(40, 40);
    q.fillStyle = '#451828';
    q.lineJoin = 'round';
    q.lineWidth = 2.8;
    q.strokeStyle = cannon ? '#ffcc73' : '#ffe19f';
    q.beginPath();
    if (cannon) q.arc(0, 0, 11, 0, Math.PI * 2);
    else {
      q.moveTo(-14, 0);
      q.lineTo(-5, -10);
      q.lineTo(10, -9);
      q.lineTo(10, 9);
      q.lineTo(-5, 10);
      q.closePath();
    }
    q.fill();
    q.stroke();
    q.fillStyle = '#fff6cb';
    if (cannon) {
      q.beginPath();
      q.arc(-3, -3, 4, 0, Math.PI * 2);
      q.fill();
    } else q.fillRect(-3, -8, 4, 16);
    for (let side = -1; side <= 1; side += 2) {
      q.fillStyle = '#ff992d';
      q.beginPath();
      q.moveTo(6, side * 8);
      q.lineTo(21 + tier * 4, side * (11 + tier * 2));
      q.lineTo(12, side * 2);
      q.fill();
      q.fillStyle = '#fff6ce';
      for (let i = 0; i < tier; i++) q.fillRect(6 + i * 7, side * (14 + i * 3) - 2, 4, 4);
    }
    shells[id] = art;
    return art;
  }
  // Dense volleys repeatedly use the same few angles. Draw each casing at
  // device resolution once per angle. Isolated shots keep continuous rotation.
  const shellAngles = stampCache(64, 8 * 48 * 64);
  // Tip artwork faces left. Wings fold around their shoulder and the plume
  // streams behind the body. The shaft, flight direction and target all come
  // from the live projectile, including the two falcons summoned from the sky.
  const flights = { glacier: 0, prism: 1, thorn: 2, wing: 3, flame: 4, foxfire: 5, falcon: 6 };
  const flockSize = new Uint16Array(7);
  // Crystal marks and frost can appear or expire during flight. Hint
  // at the live x3 window without predicting a hit or mutating the shot.
  const markedPrism = 7, frozenShard = 8;
  function tipVariant(type, u) {
    if (type === flights.prism && u.crystal && u.hp > 0) return markedPrism;
    if (type === flights.glacier && u.frost > 0 && u.hp > 0) return frozenShard;
    return type;
  }
  const flightInk = ['#52dfff', '#cb87ff', '#81e53d', '#ffd360', '#ff6518', '#ff401e', '#f7a940'];
  const flightFrames = [];
  function flightTip(type, tier, pose) {
    // The fourth pose is reserved for compact silhouettes. Retain the
    // three individual poses, including the wings of single birds.
    const compact = pose === 3;
    const key = type * 16 + tier * 4 + pose;
    if (flightFrames[key]) return flightFrames[key];
    const art = flightFrames[key] = document.createElement('canvas');
    art.width = art.height = 96;
    const q = art.getContext('2d');
    const marked = type === markedPrism;
    const frozen = type === frozenShard;
    if (marked) type = flights.prism;
    else if (frozen) type = flights.glacier;
    const ink = marked || frozen ? '#ffae45' : flightInk[type];
    const white = type === 0 ? '#e5ffff' : '#fffad6';
    const dark = ['#104a89', '#632bb4', '#194b28', '#8e3d12', '#b62910', '#9c2118', '#633923'][type];
    q.drawImage(haloTexture(ink), 0, 0, 96, 96);
    q.translate(48, 48);
    q.lineJoin = q.lineCap = 'round';
    const shine = q.createLinearGradient(-24, -12, 17, 18);
    shine.addColorStop(0, white);
    shine.addColorStop(0.43, ink);
    shine.addColorStop(1, dark);
    const shape = (path, fill, stroke, width = 2) => {
      const curve = new Path2D(path);
      if (fill) {
        q.fillStyle = fill;
        q.fill(curve);
      }
      if (stroke) {
        q.strokeStyle = stroke;
        q.lineWidth = width;
        q.stroke(curve);
      }
    };
    for (const sign of [-1, 1]) {
      q.save();
      q.scale(1, sign);
      if (marked) {
        // Split gold core, with three rays instead of a single leading
        // point. Keep the violet centre for recognition on a bright field.
        shape('M-42 0 L-21 7 L-29 20 L-12 15 L2 22 L31 0Z', '#ffbc21', '#621864', 3.8);
        shape('M-25 0 L-4 14 L21 0Z', sign > 0 ? '#943ce8' : '#fff3fc', '#fff897', 2);
        shape('M-13 0 L-2 5 L13 0Z', sign > 0 ? '#f5ffff' : '#6ee8ff');
      } else if (compact && type === flights.prism) {
        // An amethyst with a bright edge and a central split. Each extra
        // rank adds one pair of facets rather than a cloud of luminous dots.
        shape('M-42 0 L-8 22 L12 18 L32 0Z', sign > 0 ? '#7941ce' : '#c490ff', '#321363', 3.8);
        shape('M-36 0 L-8 17 L3 0Z', sign > 0 ? '#9253f0' : '#fcf2ff');
        shape('M-5 16 L3 0 L25 0Z', sign > 0 ? '#55d6ff' : '#dc90ff', '#f7ecff', 2);
        shape('M-29 0 L-3 3 L12 0', null, '#ffffff', 2);
      }
      if (marked || (compact && type === flights.prism)) {
        for (let j = 0; j < tier; j++) {
          const y = 16 - j * 7;
          const x = 9 + j * 10;
          shape('M' + x + ' ' + y + 'l4 14 8 -6Z', j === 1 ? '#69f9ff' : '#ffebff', '#592195', 2.5);
        }
        q.restore();
        continue;
      }
      if (frozen || (compact && type === flights.glacier)) {
        // A split sapphire harpoon. Two gold outriggers appear when an
        // earlier impact has chilled the target and the next can deal x3.
        shape('M-42 0 L-7 14 L12 10 L32 0Z', sign > 0 ? '#3dbafe' : '#a1ffff', '#072c71', 4);
        shape('M-36 0 L-7 10 L-1 0Z', sign > 0 ? '#1652bf' : white);
        shape('M-26 0 L1 4 L24 0Z', white);
        if (frozen) {
          shape('M-31 25 L-9 13 L14 19 L-6 24Z', '#ffbc19', '#623410', 4);
          shape('M-25 23 L-10 15 L8 19Z', '#fff8ac');
        }
        for (let j = 0; j < tier; j++) {
          const y = 9 - j * 3;
          shape('M' + (8 + 9 * j) + ' ' + y + 'l9 15 1 -13Z', '#92ffff', '#104485', 2);
        }
        q.restore();
        continue;
      }
      if (compact && type === flights.foxfire) {
        // White mask and tapered eyes carry the fox silhouette even at
        // low quality. Additional ranks fan out into pairs of fire tails.
        shape('M-36 0 L-12 22 L24 28 L9 10 L18 0Z', '#ff4a19', '#68112a', 4);
        shape('M-34 0 L-11 17 L4 14 L-9 6 L3 0Z', '#fff8cc');
        shape('M-18 6 L-9 13 L-2 12Z', '#7a132c');
        for (let j = 0; j < tier; j++) {
          const y = 23 - j * 8;
          shape('M-8 0 Q16 ' + y + ' 38 ' + y + ' Q25 ' + (y-9) + ' 1 0Z', j === 1 ? '#ff6919' : '#ffde42', '#8e1713', 2);
        }
        q.restore();
        continue;
      }
      if (compact && type === flights.flame) {
        // Sweep back the phoenix's wings, carving bright primary feathers
        // against the outline rather than laying a second halo over it.
        shape('M-39 0 Q-17 1 -11 10 Q-11 27 14 35 L6 24 L28 28 L14 14 L35 10 L9 0Z', shine, '#791527', 4);
        shape('M-36 0 Q-20 1 -11 6 L21 0Z', '#fff8bb');
        shape('M-9 10 Q-6 21 5 26 L1 15Z', '#fff88e');
        for (let j = 0; j < tier; j++) {
          const y = 17 - j * 5;
          shape('M-6 4 Q3 ' + y + ' ' + (21 + j * 7) + ' ' + (y+4) + ' L5 4Z', '#ffde64', '#b62812', 2);
        }
        q.restore();
        continue;
      }
      if (compact && type === flights.thorn) {
        // The narrow tip leaves space for a sprig of paired barbs. Keep
        // the dark rim visible against both grass and the icy bridge.
        shape('M-44 0 Q-20 1 -3 16 L-7 9 Q14 13 34 0Z', shine, '#133b23', 3.8);
        shape('M-35 0 Q-20 1 -6 9 L-14 3 Q7 9 23 0Z', sign > 0 ? '#ffe86e' : '#e5ff86');
        for (let j = 0; j < tier; j++) {
          q.save();
          q.translate(j * 11, 0);
          q.scale(1, 1 - j * 0.21);
          shape('M-15 2 Q3 6 13 25 Q-5 24 -15 2Z', j === 1 ? '#63e558' : '#b0ff4d', '#184b19', 3);
          shape('M-7 8 L9 22', null, '#ffffdb', 2.5);
          q.restore();
        }
        shape('M-36 0 L-3 2 L32 0Z', '#fffde1');
        q.restore();
        continue;
      }
      if (compact) {
        // Dark leading edge and bright vanes stay separated even when
        // neighbouring birds cross. Each upgrade opens one more feather.
        shape('M-34 0 L-21 7 L-14 8 Q-9 29 9 40 L5 26 L22 30 L12 15 L24 14 L12 6 L35 0Z',
          shine, '#862f0a', 3);
        shape('M-17 4 Q-6 28 5 34 L-1 16 L13 21 L3 9Z', '#ffac22', white, 2);
        for (let n = 0; n < tier; n++) {
          const y = 12 + n * 8;
          shape('M-5 5 L' + (11 + n * 6) + ' ' + y + ' L' + (3 + n * 5) + ' ' + (y + 3) + 'Z', white);
        }
        shape('M-36 0 Q-21 4 -14 3 Q-6 11 31 0Z', '#fffdeb');
        shape('M-19 2 L-10 5 L-16 5Z', dark);
        q.restore();
        continue;
      }
      if (type === 0) {
        // Serrated ice and two floating splinters.
        shape('M-34 0 L-4 12 L12 8 L25 0Z', shine, white);
        shape('M-29 0 L-4 10 L-9 3 L21 0Z', sign > 0 ? dark : white);
        shape('M-9 15 L16 12 L27 17 L3 18Z', ink, white, 1.5);
      } else if (type === 1) {
        shape('M-28 0 L-7 21 L13 16 L23 0Z', shine, '#ffe4ff');
        shape('M-28 0 L-7 21 L-11 0Z M-11 0 L13 16 L6 0Z', sign > 0 ? '#8740df' : '#fff6ff');
        shape('M-7 21 L6 0 L13 16 M-24 0 L22 0', null, '#ffc7ff', 2);
        shape('M5 4 L24 0 L16 11Z', '#78f6ff');
      } else if (type === 2) {
        shape('M-33 0 Q-16 2 -2 14 L-5 7 Q14 9 30 1 L8 0Z', shine, '#d6ff80');
        shape('M-20 1 L5 3 Q18 18 29 19 Q13 22 -6 6Z', '#46c357', '#efff9d', 1.7);
        shape('M-7 1 Q15 4 25 0', null, '#f3ffa0', 2.5);
      } else if (type === 5) {
        const curl = [26, 18, 11][pose];
        shape('M-13 3 Q9 ' + curl + ' 36 ' + (curl - 4) + ' Q17 1 1 1Z', shine, '#ffb72a');
        shape('M-23 0 L-12 13 L14 22 L6 6 L16 0Z', '#ff4a1d', '#fff293');
        shape('M-22 0 L-9 10 L2 10 L-3 3Z', white);
        shape('M-15 3 L-1 8 L-8 9Z', dark);
        shape('M0 11 L9 17 L5 9Z', '#ffdf50');
      } else {
        const phoenix = type === 4;
        const falcon = type === 6;
        q.save();
        q.translate(-6, 3);
        q.rotate([0.03, -0.29, -0.58][pose]);
        if (phoenix) {
          shape('M-10 -1 Q-16 16 -4 36 Q-3 23 10 34 L5 21 Q20 31 27 31 Q5 8 24 11 Q10 -3 -10 -1Z', shine, '#ffe67d');
          shape('M-7 1 Q-12 16 -6 26 Q-4 9 12 23 Q2 9 12 11Z', '#fff9a6');
        } else {
          shape(falcon
            ? 'M-6 0 L-16 20 L18 35 L7 21 L21 24 L13 12 L19 5 L4 0Z'
            : 'M-9 0 Q-13 13 5 38 L9 24 L18 30 L16 19 L25 20 L13 4Z', shine, white);
          shape('M-7 3 Q-8 18 6 26 L1 13 L13 18 L5 5Z', falcon ? dark : '#fff8b6');
        }
        q.restore();
        shape('M5 2 L32 14 L22 4 L35 0 L8 0Z', phoenix ? '#ffe440' : ink, white, 1.5);
        shape('M-25 0 Q-18 9 0 7 L18 0Z', falcon ? '#563225' : white, '#ffe686', 1.8);
        shape('M-32 0 L-21 4 L-15 0Z', '#ffd647');
      }
      // Feathered darts, prisms and ice shards show rank even at rest.
      for (let n = 0; n < tier; n++) {
        q.fillStyle = n === 1 ? ink : white;
        q.beginPath();
        q.arc(12 + n * 9, (type < 3 ? 26 : 31) - n * 4, 3.2 - n * 0.3, 0, Math.PI * 2);
        q.fill();
      }
      q.restore();
    }
    return art;
  }
  // Twenty-four headings for a dense formation. Single projectiles are
  // drawn at their exact angle with articulated wings and a breathing tail.
  const flockAngles = stampCache(72, 9 * 4 * 24 * 64);
  function flightType(p) {
    return p.kind === 'bounce' && p.origin === 'sky' ? flights.falcon : flights[p.kind];
  }
  function compactFlight(type) {
    return type !== flights.falcon;
  }
  function flightRadius(type, size, tier, group) {
    // Limit alpha overdraw inside the formation. The spread, trails and
    // actual hit tests are independent of this visual radius.
    if (group > 8 && compactFlight(type)) {
      // Ease into the compact footprint as the flock fills the screen.
      const k = Math.min(1, (group - 8) / 16);
      if (type !== flights.wing) {
        const start = type < 3 ? 0.86 : 1.02;
        return Math.max(12 - 4 * k, size * (start - (start - 0.55) * k)) * (1 + tier * 0.065);
      }
      return Math.max(12 - 3 * k, size * (1.02 - 0.42 * k)) * (1 + tier * 0.065);
    }
    return Math.max(12, size * (type < 3 ? 0.86 : 1.02)) * (1 + tier * 0.065);
  }
  function pixelVolley(n, tier) {
    const first = trails[0].p, kind = first.kind;
    if (kind === 'chain' || kind === 'ice' || kind === 'sun' || kind === 'rift' || kind === 'blast') {
      // Preserve mixed hero/companion colours. When every visible emblem
      // matches, scale it only once for this pixel density, not per spell.
      for (let i = 1; i < n; i++) {
        const p = trails[i].p;
        if (p.kind !== kind || p.color !== first.color) return false;
      }
      const radius = Math.ceil(ratio * Math.max(9, unit * (0.214 + 0.015 * tier)));
      if (radius > 48) return false;
      const tip = spellTip(kind, first.color, tier);
      if (tip.radius !== radius) {
        const stamp = document.createElement('canvas');
        stamp.width = stamp.height = 2 * radius;
        stamp.getContext('2d').drawImage(tip.art, 0, 0, stamp.width, stamp.height);
        tip.radius = radius;
        tip.stamp = stamp;
      }
      c.resetTransform();
      for (let i = 0; i < n; i++) {
        const v = trails[i];
        c.drawImage(tip.stamp, Math.round(v.x * ratio) - radius, Math.round(v.y * ratio) - radius);
        v.p = null;
      }
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      return true;
    }
    const shell = kind === 'mortar' || kind === 'cannon';
    const type = shell ? (kind === 'cannon' ? 1 : 0) : flightType(first);
    if (type === undefined) return false;
    const size = unit * 0.44;
    const radius = Math.ceil(ratio * (shell
      ? Math.max(10, size * (0.8 + tier * 0.045)) : flightRadius(type, size, tier, n)));
    if (radius > 64) return false;
    for (let i = 1; i < n; i++) {
      const p = trails[i].p;
      if (p.kind !== kind || (kind === 'bounce' && p.origin !== 'sky')) return false;
    }
    const cache = shell ? shellAngles : flockAngles;
    const steps = shell ? 48 : 24;
    const reactive = !shell && (type === flights.prism || type === flights.glacier);
    const base = (type * 4 + tier) * steps;
    c.resetTransform();
    for (let i = 0; i < n; i++) {
      const v = trails[i];
      const variant = reactive ? tipVariant(type, v.p.u) : type;
      const image = orientedTip(cache, variant === type ? base : (variant * 4 + tier) * steps,
        steps, Math.atan2(v.dy, v.dx), radius, variant, tier);
      c.drawImage(image, Math.round(v.x * ratio) - radius, Math.round(v.y * ratio) - radius);
      v.p = null;
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    return true;
  }
  function flight(type, time, x, y, dx, dy, dense, tier, size, group, variant) {
    const turn = Math.atan2(dy, dx);
    const t = !dense && !reduced.matches && !economy ? time * (type === 4 ? 21 : 18) : 0;
    const pose = type < 3 ? 0 : Math.abs(2 - (((t + 2) | 0) & 3));
    const r = flightRadius(type, size, tier, group);
    if (dense && r * ratio <= 64)
      return rotatedTip(flockAngles, variant, tier, 24, turn, r, x, y);
    const art = flightTip(variant, tier, dense && compactFlight(type) ? 3 : pose);
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    const glint = t && type < 3 ? 1 + 0.11 * Math.sin(t) : 1;
    c.drawImage(art, -r, -r * glint, 2 * r, 2 * r * glint);
    c.restore();
  }
  function orientedTip(cache, base, steps, turn, radius, type, tier) {
    const step = Math.round(turn * (steps / 2) / Math.PI);
    const frame = base + (step < 0 ? step + steps : step);
    const key = frame * 64 + radius - 1;
    let image = cache.data[key];
    if (!image) {
      const sprite = cache === shellAngles
        ? shellTip(type ? 'cannon' : 'mortar', tier) : flightTip(type, tier, compactFlight(type) ? 3 : 0);
      const side = 2 * radius;
      const art = typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(side, side) : document.createElement('canvas');
      art.width = art.height = side;
      const q = art.getContext('2d');
      q.translate(radius, radius);
      q.rotate((frame - base) * Math.PI / (steps / 2));
      q.drawImage(sprite, -radius, -radius, side, side);
      image = cache.store(key, art.transferToImageBitmap?.() || art);
    }
    return image;
  }
  function rotatedTip(cache, type, tier, steps, turn, r, x, y) {
    const radius = Math.ceil(r * ratio);
    const side = 2 * radius;
    const image = orientedTip(cache, (type * 4 + tier) * steps, steps, turn, radius, type, tier);
    const tx = Math.round(x * ratio) - radius, ty = Math.round(y * ratio) - radius;
    if (ratio === 1) c.drawImage(image, tx, ty);
    else c.drawImage(image, tx / ratio, ty / ratio, side / ratio, side / ratio);
  }
  function projectile(p, time, x, y, dx, dy, dense, tier, group = 0) {
    const size = unit * 0.44;
    const special = specials[p.kind];
    if (special && p.origin === 'hero') {
      const spinning = spins[special];
      const turn = spinning ? time * (p.kind === 'halo' ? 12 : 16) : Math.atan2(-dy, -dx) + Math.PI / 4;
      if (dense && size * ratio <= 72 && weaponStamp(special, turn, size, x, y, p)) return;
      c.save();
      c.translate(x, y);
      c.rotate(turn);
      tile(editions[special >> 2], special >= 8 ? 8 + (special % 4) : special, 0, size * 0.46, size * 0.92);
      c.restore();
    } else if (p.kind in flights || (p.kind === 'bounce' && p.origin === 'sky')) {
      const type = p.kind === 'bounce' ? flights.falcon : flights[p.kind];
      flight(type, time, x, y, dx, dy, dense, tier, size, group, tipVariant(type, p.u));
    } else if (p.kind === 'mortar' || p.kind === 'cannon') {
      const r = Math.max(10, size * (0.8 + tier * 0.045));
      const turn = Math.atan2(dy, dx);
      if (dense && r * ratio <= 64)
        return rotatedTip(shellAngles, p.kind === 'cannon' ? 1 : 0, tier, 48, turn, r, x, y);
      c.save();
      c.translate(x, y);
      c.rotate(turn);
      c.drawImage(shellTip(p.kind, tier), -r, -r, r * 2, r * 2);
      c.restore();
    } else if (['moon', 'bounce', 'stun'].includes(p.kind) && p.origin === 'hero') {
      c.save();
      c.translate(x, y);
      c.rotate(time * 18);
      tile('relics', { moon: 8, bounce: 2, stun: 7 }[p.kind], 0, size * 0.38, size * 0.76);
      c.restore();
    } else if (p.kind === 'bow' || p.kind === 'pierce' || p.kind === 'venom') {
      const steel = p.kind === 'pierce',
        w = steel ? 4 : 2.6;
      c.save();
      c.translate(x, y);
      c.rotate(Math.atan2(dy, dx));
      c.fillStyle = p.kind === 'venom' ? '#adff4c' : '#fffad1';
      c.beginPath();
      c.moveTo(-w * 2, 0);
      c.lineTo(w, w);
      c.lineTo(w, -w);
      c.fill();
      if (!economy) {
        line(size, 0, size * 1.3, -w, p.color, 1.4);
        line(size, 0, size * 1.3, w, p.color, 1.4);
      }
      c.restore();
    } else {
      const r = Math.max(9, unit * (0.214 + 0.015 * tier));
      c.drawImage(spellTip(p.kind, p.color, tier).art, x - r, y - r, r * 2, r * 2);
    }
  }
  // A telegraph stays on its lane while the charge animates. Rebuild only
  // if the attacking unit advances or the viewport changes.
  const markers = new WeakMap();
  // Terrain, boss, archer, shaman. The same source and rank choose the
  // silhouette in flight and the brief mark left on the stone.
  const attackGlow = ['#ff4a0b', '#fc1443', '#ff9214', '#b334ff'];
  const attackEdge = ['#ffae43', '#ff6486', '#ffd664', '#ea9aff'];
  const warningHeads = [], landingMarks = [];
  function attackKind(source) {
    return !source ? 0 : source.boss ? 1 : source.type === 2 ? 2 : 3;
  }
  function inlay(q, path, color, edge, width = 3) {
    const shape = new Path2D(path);
    if (edge) {
      q.strokeStyle = edge;
      q.lineWidth = width;
      q.stroke(shape);
    }
    q.fillStyle = color;
    q.fill(shape);
  }
  // One sprite per lane, independent of rank. At most four frames per
  // variant. Sampling the telegraph clock also freezes the art on pause.
  function attackHead(kind, tier, frame) {
    const key = (kind * 4 + tier) * 4 + frame;
    if (warningHeads[key]) return warningHeads[key];
    const art = document.createElement('canvas');
    art.width = art.height = 112;
    const q = art.getContext('2d'),
      edge = attackEdge[kind], hot = attackGlow[kind],
      beat = [0, 1, 0.35, -1][frame], sway = [1, 0, -1, 0][frame];
    q.drawImage(haloTexture(hot), 0, 0, 112, 112);
    q.translate(56, 56);
    q.lineJoin = 'round';
    const tail = q.createLinearGradient(0, -54, 0, 14);
    tail.addColorStop(0, hot + '00');
    tail.addColorStop(0.65, hot);
    tail.addColorStop(1, '#fffdd9');
    for (const sign of [-1, 1]) {
      q.save();
      q.scale(sign, 1);
      inlay(q, 'M2 14 Q25 -4 9 -55 Q9 -21 0 -12 Z', tail);
      for (let i = 0; i < tier; i++) {
        q.translate(i ? 7 : 25, i ? -11 : beat * 3);
        inlay(q, 'M-3 -5 L0 -13 L3 -5 L0 2 Z', '#fffad3', hot);
      }
      q.restore();
    }
    if (kind === 0) {
      // A broken basalt shell with a flickering molten core.
      inlay(q, `M-11 13 Q-28 4 -19 -28 L-12 -17 L${beat * 6} -51 L12 -11 L20 -23 Q23 10 11 15 Z`, tail);
      q.rotate(beat * 0.19);
      inlay(q, 'M-18 6 L-9 -10 L7 -13 L18 2 L13 16 L0 23 L-14 17 Z', '#5a1921', edge, 5);
      inlay(q, 'M-13 10 L-3 5 L-7 -5 L3 1 L11 -4 L8 9 L14 13 L3 12 L-1 20 L-4 11 Z', '#fff68f', hot);
    } else if (kind === 1) {
      inlay(q, 'M-23 -15 L-9 -6 L0 -25 L9 -6 L23 -15 L16 11 L0 23 L-16 11 Z', '#590624', '#ffce80', 5);
      inlay(q, 'M-17 -6 L-11 7 L0 17 L11 7 L17 -6 L0 4 Z', '#ff3154');
      q.scale(1 + beat * 0.16, 1 + beat * 0.16);
      inlay(q, 'M0 -13 L7 1 L0 12 L-7 1 Z', '#fff6dc', '#f94269', 5);
    } else if (kind === 2) {
      q.scale(1 + beat * 0.15, 1);
      inlay(q, 'M-13 -39 L0 -30 L13 -39 L10 -20 L0 -15 L-10 -20 Z', hot, edge);
      inlay(q, 'M-2 -31 H2 V1 L14 -9 L0 29 L-14 -9 L-2 1 Z', '#fff9bd', '#5c1913', 5);
      inlay(q, 'M0 1 L11 -5 L0 25 Z', '#ff9921');
    } else {
      inlay(q, 'M0 -25 L14 1 L0 25 L-14 1 Z', '#660bbf', edge, 5);
      inlay(q, 'M0 -19 L9 1 L0 16 L-7 1 Z', '#ffedff');
      q.rotate(-0.3 + beat * 0.32);
      inlay(q, 'M15 -8 C47 -7 -12 23 -24 7 Q-27 2 -13 -3 C-44 17 42 0 15 -8 Z', '#fff3ff', hot);
      q.translate(21 * sway, 6 * beat);
      inlay(q, 'M0 -6 L4 0 L0 6 L-4 0 Z', '#fffaff', edge);
    }
    return (warningHeads[key] = art);
  }
  function landingMark(kind, tier) {
    const key = kind * 4 + tier;
    if (landingMarks[key]) return landingMarks[key];
    const art = document.createElement('canvas');
    art.width = 152;
    art.height = 112;
    const q = art.getContext('2d'), edge = attackEdge[kind], hot = attackGlow[kind];
    q.drawImage(haloTexture(hot), 0, 20, 152, 84);
    q.translate(76, 64);
    q.lineJoin = 'round';
    for (const sign of [-1, 1]) {
      q.save();
      q.scale(sign, 1);
      for (let i = 0; i <= tier; i++) {
        q.save();
        q.translate(30 + i * 11, -34 + (i % 2) * 16);
        q.rotate(0.45 + i * 0.21);
        inlay(q, 'M-3 1 L0 -9 L3 1 L0 8 Z', '#fffbdd', hot);
        q.restore();
      }
      if (kind === 0) {
        inlay(q, 'M0 4 L17 -5 L36 -4 L64 -14 L40 0 L21 1 L29 10 L57 17 L26 15 L14 5 Z', '#fff9aa', hot);
        inlay(q, 'M0 3 L12 -21 L19 -30 L16 -14 L8 3 L18 25 L0 14 Z', edge, hot);
      } else if (kind === 1) {
        inlay(q, 'M2 17 L9 -32 L19 -9 L40 -21 L27 10 Z', '#a7003b', '#ffd994', 4);
        inlay(q, 'M11 8 L14 -7 L21 2 Z', '#ffefc2');
      } else if (kind === 2) {
        inlay(q, 'M0 3 L24 -11 L16 -3 L51 -1 L17 4 L23 10 Z', '#fff9bb', hot);
      } else {
        inlay(q, 'M0 -22 Q82 0 0 22 Q108 0 0 -22 Z M0 -14 L36 0 L0 14 L24 0 Z', '#fff8ff', edge);
      }
      q.restore();
    }
    if (kind === 2) {
      inlay(q, 'M0 4 L-17 -39 L-13 -40 L4 0 Z M-12 -23 L-24 -29 L-27 -49 L-14 -41 L-8 -54 L-6 -35 Z', edge, '#6d2518');
    } else if (kind === 3) {
      inlay(q, 'M0 -30 L10 -6 L0 13 L-10 -6 Z', '#fff8ff', hot, 5);
    }
    return (landingMarks[key] = art);
  }
  // Retain no references to attackers or threats. Reuse up to eight slots
  // across overlapping volleys instead of scheduling 16 particles per hit.
  const landings = Array.from({ length: 8 }, () => ({}));
  let landingCount = 0;
  function paintLandings(dt) {
    const y = screenY(0.84);
    for (let i = landingCount - 1; i >= 0; i--) {
      const mark = landings[i];
      const t = (mark.age += dt) / mark.duration;
      if (t >= 1) {
        landings[i] = landings[--landingCount];
        landings[landingCount] = mark;
        continue;
      }
      // Follow the landing sound's accent pattern even with sound muted.
      // The crystal rises on its second beat, the crown splits sideways,
      // and the stone shudders twice after the initial shock.
      let w = (unit / 100) * (1 + mark.tier * 0.06), h = w, lift = 0;
      if (!reduced.matches) {
        const spread = 0.65 + 0.48 * (1 - (1 - t) ** 4);
        const beats = mark.kind === 2 ? 1 : mark.kind === 0 ? 3 : 2;
        const beat = (t * beats) / 0.77;
        const accent = Math.round(beat);
        const pulse = accent > 0 && accent < beats ? Math.max(0, 1 - Math.abs(beat - accent) * 3) : 0;
        w *= spread + (mark.kind === 1 ? 0.23 : 0.11) * pulse;
        h *= spread + (mark.kind === 3 ? 0.22 : 0.08) * pulse;
        if (mark.kind === 3) lift = unit * t * 0.29;
      }
      c.globalAlpha = 1 - t * t;
      c.drawImage(mark.art, screenX(mark.x, 0.84) - w * 76, y - h * 64 - lift, w * 152, h * 112);
    }
    c.globalAlpha = 1;
  }
  // Distant warnings do not move along the bridge. Build each outline once
  // and group the dashed strokes under a single canvas state change.
  const futureRings = new WeakMap(),
    dash = [5, 6];
  function warnings(b, tier) {
    const hits = b.threats,
      combos = b.level.chapter >= 50 || (b.version >= 30 && b.boss?.hp > 0);
    let pending = false;
    if (combos)
      for (const a of hits) {
        if (a.life <= 1.5) continue;
        if (!pending) {
          pending = true;
          c.save();
          c.lineWidth = 1.5;
          c.strokeStyle = '#ffd895aa';
          c.setLineDash(dash);
        }
        let m = futureRings.get(a);
        if (!m || m.w !== W || m.h !== H || m.x !== a.x || m.r !== a.radius) {
          const ring = new Path2D();
          ring.ellipse(
            screenX(a.x, 0.84),
            screenY(0.84),
            half(0.84) * a.radius,
            unit * 0.21,
            0,
            0,
            Math.PI * 2,
          );
          m = { ring, w: W, h: H, x: a.x, r: a.radius };
          futureRings.set(a, m);
        }
        c.stroke(m.ring);
      }
    if (pending) c.restore();
    // A boss often sends a full fan on the same beat. Resolve the matching
    // lanes as one path so their overlap never obscures a neighbouring cue.
    // Later beats and moving casters keep independent charge and geometry.
    for (let i = 0; i < hits.length;) {
      const a = hits[i];
      if (combos && a.life > 1.5) {
        i++;
        continue;
      }
      let end = i + 1;
      while (end < hits.length) {
        const next = hits[end];
        if (next.source !== a.source || next.life !== a.life || next.max !== a.max) break;
        end++;
      }
      const top = a.source?.y ?? 0;
      const charge = 1 - a.life / (combos ? Math.min(1.5, a.max) : a.max);
      const group = warningGroup(hits, i, end, top);
      c.globalAlpha = 0.085 + charge * 0.19;
      c.fillStyle = '#ff1800';
      c.fill(group.strip);
      c.globalAlpha = 1;
      c.strokeStyle = '#ff5848';
      c.lineWidth = 1;
      c.stroke(group.strip);
      const t = charge ** 1.8;
      const y = screenY(0.84);
      const startY = screenY(top);
      const py = startY * (1 - t) + y * t;
      const phase = (charge * 12) & 3;
      const frame = reduced.matches ? 0 : economy ? phase | 1 : phase;
      const head = attackHead(attackKind(a.source), tier, frame);
      const size = unit * (1.02 + 0.06 * tier);
      for (const lane of group.lanes) {
        const { x, r, tile } = lane;
        c.drawImage(tile.rim, x - tile.w, y - tile.y, tile.w * 2, tile.height);
        if (charge > 0) oval(x, y, r * charge, unit * 0.27 * charge, '#ff4629b9');
        const originX = a.source?.x ?? lane.aim;
        const startX = screenX(originX, top);
        const px = startX * (1 - t) + x * t;
        if (a.source && x !== startX) {
          c.save();
          c.translate(px, py);
          c.rotate(Math.atan2(startX - x, y - startY));
          c.drawImage(head, -size / 2, -size / 2, size, size);
          c.restore();
        } else c.drawImage(head, px - size / 2, py - size / 2, size, size);
      }
      i = end;
    }
  }
  // Mark the closest paired strike, never a later lane or an overlapping
  // hazard. Draw above the formation so the route is visible in a crowd.
  function openLane(b) {
    let left, right;
    for (const a of b.threats) {
      if (!left || a.life < left.life) {
        left = a;
        right = null;
      } else if (a.life === left.life) right = a;
    }
    if (!right || left.life > 1.2 || left.source !== right.source || Math.abs(left.x - right.x) < 1.03)
      return;
    if (left.x > right.x) [left, right] = [right, left];
    const lo = left.x + left.radius,
      hi = right.x - right.radius;
    if (hi - lo < 0.25) return;
    for (const a of b.threats) if (a !== left && a !== right && a.life - left.life < 0.35) return;
    const px = screenX((lo + hi) * 0.5, 0.84),
      py = screenY(0.84),
      w = half(0.84) * (hi - lo) * 0.48;
    const inside = b.x >= lo && b.x <= hi,
      ink = inside ? '#5effca' : '#ffdd7d';
    c.save();
    c.lineCap = 'round';
    oval(px, py, w, 0.155 * unit, '#05232bd6');
    c.lineWidth = 0.026 * unit;
    oval(px, py, w, 0.155 * unit, ink, true);
    const dir = inside ? 0 : b.x < lo ? 1 : -1;
    if (!dir) {
      line(px - 0.11 * unit, py, px - 0.03 * unit, py + 0.071 * unit, ink, 0.047 * unit);
      line(px - 0.03 * unit, py + 0.071 * unit, px + 0.11 * unit, py - 0.077 * unit, ink, 0.047 * unit);
    } else {
      const k = Math.min(unit, w * 2.7);
      for (const d of [-1, 1]) {
        const x = px + d * 0.11 * k;
        for (const sign of [-1, 1])
          line(x - dir * 0.065 * k, py + sign * 0.077 * k, x + dir * 0.035 * k, py, ink, 0.042 * k);
      }
    }
    c.restore();
  }
  // Cache the stationary rim at screen resolution. The fill advances each frame.
  // The actual horizontal radius remains the one tested by resolveThreats.
  const landingRings = new Map();
  function landingRing(r) {
    const h = unit * 0.27;
    const key = [r, h, ratio].join('/');
    let art = landingRings.get(key);
    if (art) return art;
    const w = Math.ceil((r + 3) * ratio),
      y = Math.ceil((h + 3) * ratio);
    const rim = document.createElement('canvas');
    rim.width = w * 2;
    rim.height = y + Math.ceil(Math.max(h + 3, unit * 0.34 + 16) * ratio);
    const q = rim.getContext('2d');
    q.translate(w, y);
    q.scale(ratio, ratio);
    q.beginPath();
    q.ellipse(0, 0, r, h, 0, 0, Math.PI * 2);
    q.fillStyle = '#ed260961';
    q.fill();
    q.lineWidth = 2;
    q.strokeStyle = '#ff9067';
    q.stroke();
    // Gold notches mark the exact two edges even against orange scenery.
    q.fillStyle = '#fff2a5';
    for (const sign of [-1, 1]) {
      q.beginPath();
      q.moveTo(sign * r, -h * 0.5);
      q.lineTo(sign * r, h * 0.5);
      q.lineTo(sign * (r - Math.min(7, r * 0.21)), 0);
      q.fill();
    }
    // Bake a bright warning diamond with a contrasting stroke into the rim.
    // No font dependency or separate caption draw for each danger zone.
    q.translate(0, unit * 0.34);
    q.beginPath();
    q.moveTo(0, -13);
    q.lineTo(10, 0);
    q.lineTo(0, 13);
    q.lineTo(-10, 0);
    q.closePath();
    q.fillStyle = '#511313';
    q.strokeStyle = '#ffb883';
    q.lineWidth = 1.4;
    q.fill();
    q.stroke();
    q.fillStyle = '#fff6db';
    q.fillRect(-1.6, -6.5, 3.2, 8.5);
    q.fillRect(-1.6, 4, 3.2, 3);
    art = { rim, w: w / ratio, y: y / ratio, height: rim.height / ratio };
    if (landingRings.size >= 12) landingRings.delete(landingRings.keys().next().value);
    landingRings.set(key, art);
    return art;
  }
  function warningGroup(hits, start, end, top) {
    const first = hits[start];
    let group = markers.get(first);
    // resolveThreats compacts its array in place. Validate the whole group,
    // including lane order, before reusing a path on the following frame.
    if (group && group.w === W && group.h === H && group.ratio === ratio && group.lanes.length === end - start) {
      let valid = true;
      for (let i = start; i < end; i++) {
        const lane = group.lanes[i - start];
        if (lane.aim !== hits[i].x || lane.radius !== hits[i].radius) {
          valid = false;
          break;
        }
      }
      if (valid && group.top === top) return group;
      if (!valid) group = null;
    } else group = null;
    if (!group) {
      group = { w: W, h: H, ratio, lanes: [] };
      for (let i = start; i < end; i++) {
        const { x: aim, radius } = hits[i];
        const r = half(0.84) * radius;
        group.lanes.push({ aim, radius, x: screenX(aim, 0.84), r, tile: landingRing(r) });
      }
      markers.set(first, group);
    }
    const strip = new Path2D();
    for (const { aim, radius, x, r } of group.lanes) {
      strip.moveTo(screenX(aim - radius, top), screenY(top));
      strip.lineTo(x - r, screenY(0.84));
      strip.lineTo(x + r, screenY(0.84));
      strip.lineTo(screenX(aim + radius, top), screenY(top));
      strip.closePath();
    }
    group.top = top;
    group.strip = strip;
    return group;
  }
  const activeArcs = new Map(),
    bolts = [];
  let arcs = 0;
  const sparkHeads = Array(8).fill(null);
  function paintSparks(ink) {
    if (!ink) return;
    c.fillStyle = ink;
    for (let i = 0; i < 8; i++) {
      let p = sparkHeads[i];
      if (!p) continue;
      sparkHeads[i] = null;
      c.beginPath();
      while (p) {
        const { sx, sy, sr } = p;
        c.rect(sx, sy, sr, sr);
        const next = p.nextSpark;
        p.nextSpark = null;
        p = next;
      }
      c.globalAlpha = (i + 1) / 8;
      c.fill();
    }
  }
  // Recycle expired particles and those displaced by the global effects cap.
  function recycle(p) {
    if (p.spark && sparks.length < 360) sparks.push(p);
    if (p.pooledArc) {
      if (activeArcs.get(p.from) === p) activeArcs.delete(p.from);
      arcs--;
      p.from = p.to = null;
      bolts.push(p);
    }
  }
  // Render the same material that is heard on contact. Cache only the most
  // recent colours, including allies and projectiles fired before a gate.
  const contactArt = new Map();
  let lastContact;
  function contactStamp(kind, colour, tier, weakness = false) {
    if (lastContact?.kind === kind && lastContact.colour === colour &&
        lastContact.tier === tier && lastContact.weakness === weakness)
      return lastContact;
    const key = kind + '/' + tier + '/' + colour + (weakness ? '!' : '');
    lastContact = contactArt.get(key);
    if (lastContact) return lastContact;
    const material = World.material(kind);
    const stamp = document.createElement('canvas');
    stamp.width = stamp.height = 96;
    const q = stamp.getContext('2d');
    q.drawImage(haloTexture(colour), 0, 0, 96, 96);
    q.translate(48, 48);
    q.lineJoin = q.lineCap = 'round';
    q.lineWidth = 2.8;
    q.strokeStyle = q.fillStyle = colour;
    const repeats = 4 + tier;
    const step = (Math.PI * 2) / repeats;
    for (let i = 0; i < repeats; i++) {
      q.beginPath();
      const long = i % 2 === 0;
      const r = long ? 42 : 33;
      if (material === 'ice') {
        // Faceted shards with alternating lengths and a bright bevel.
        q.moveTo(-6, -18);
        q.lineTo(1, -r);
        q.lineTo(7, -21);
        q.lineTo(0, -7);
        q.fill();
        q.beginPath();
        q.strokeStyle = '#e9ffff';
        q.moveTo(0, -r + 6);
        q.lineTo(2, -18);
      } else if (material === 'chain') {
        q.moveTo(0, -6);
        q.lineTo(8, -24);
        q.lineTo(-2, -22);
        q.lineTo(7, -r);
      } else if (material === 'venom') {
        q.arc(0, -r + 7, long ? 5 : 3, 0, Math.PI * 2);
        q.moveTo(5, -12);
        q.quadraticCurveTo(-8, -18, 2, -22);
      } else if (material === 'flame' || material === 'blast') {
        const twist = material === 'flame' ? 16 : 0;
        q.moveTo(-10, -9);
        q.quadraticCurveTo(-6, -30, twist, -r);
        q.quadraticCurveTo(3, -23, 12, -9);
        q.fill();
      } else if (material === 'halo' || material === 'stun') {
        const radius = material === 'stun' ? 29 : 21;
        q.arc(0, 0, radius, 0.1, step - 0.1);
        q.moveTo(radius - 6, 0);
        q.lineTo(39, 0);
      } else if (material === 'moon' || material === 'bounce' || material === 'tide') {
        const curl = material === 'moon' ? -1 : 1;
        q.moveTo(0, -r);
        q.quadraticCurveTo(23 * curl, -26, 16 * curl, -6);
        if (material !== 'tide') {
          q.quadraticCurveTo(13 * curl, -28, 0, -r);
          q.fill();
        }
      } else if (material === 'rift') {
        q.ellipse(0, 0, 12, r, 0, 0, Math.PI);
      } else {
        const w = material === 'forge' ? 7 : material === 'pierce' ? 4 : 2;
        q.moveTo(-w, -10);
        q.lineTo(w, -r);
        q.lineTo(w, -19);
        q.fill();
      }
      q.stroke();
      q.rotate(step);
    }
    q.fillStyle = '#fffde3';
    for (let j = 0; j < 4; j++) {
      q.beginPath();
      q.moveTo(-6, 0);
      q.lineTo(0, j % 2 ? 11 : 19);
      q.lineTo(6, 0);
      q.fill();
      q.rotate(Math.PI / 2);
    }
    const spin = material === 'moon' || material === 'bounce' || material === 'rift' || material === 'flame';
    const heavy = material === 'blast' || material === 'stun' || material === 'ice';
    if (weakness) {
      // Split the ring into four facets so the weak-point strike survives
      // downscaling. This costs no extra draw on the battlefield.
      q.resetTransform();
      q.translate(48, 48);
      q.lineWidth = 4;
      q.strokeStyle = kind === 'glacier' ? '#86eeff' : kind === 'prism' ? '#f699ff' : '#ffe155';
      const facet = new Path2D('M-16 -32 L0 -45 L16 -32 M-4 -27 L0 -34 L4 -27Z');
      for (let j = 0; j < 4; j++) {
        q.stroke(facet);
        q.rotate(Math.PI / 2);
      }
    }
    lastContact = { kind, stamp, colour, tier, spin, heavy, weakness };
    if (contactArt.size >= 24) contactArt.delete(contactArt.keys().next().value);
    contactArt.set(key, lastContact);
    return lastContact;
  }
  // One still image on selection, no frame callback or simulation behind a
  // dialog. Weapons use the same material stamp as an impact in combat.
  function insignia(canvas, hero, id, tier) {
    const q = canvas.getContext('2d');
    const item = (hero ? World.heroes : World.weapons)[id];
    const colour = item[hero ? 7 : 5];
    const art = hero ? null : contactStamp(item[6], colour, tier);
    q.clearRect(0, 0, 160, 160);
    q.save();
    q.translate(80, 74);
    q.fillStyle = colour;
    if (hero) {
      q.drawImage(haloTexture(colour), -78, -74, 156, 156);
      // A crown of rays in the hero's own spell colour.
      q.save();
      const n = 8 + (id % 4) + tier * 2;
      for (let i = 0; i < n; i++) {
        q.rotate((2 * Math.PI) / n);
        q.beginPath();
        q.moveTo(-8, -42);
        q.lineTo(0, -(59 + ((i * 13 + id) % 15)));
        q.lineTo(8, -42);
        q.fill();
      }
      q.restore();
    } else {
      q.drawImage(art.stamp, -80, -80, 160, 160);
    }
    q.strokeStyle = '#ffe5a2';
    q.lineWidth = 2;
    q.fillStyle = hero ? '#162634' : '#0c1a21ed';
    q.beginPath();
    q.arc(0, 0, 47, 0, 2 * Math.PI);
    q.fill();
    q.stroke();
    q.strokeStyle = '#112029';
    q.lineWidth = 4;
    for (let j = 0; j <= tier; j++) {
      const x = (j - tier / 2) * 23;
      const y = 69 - x * x * 0.006;
      q.fillStyle = '#ffdb7c';
      q.beginPath();
      q.moveTo(x, y - 14);
      q.lineTo(x + 11, y);
      q.lineTo(x, y + 14);
      q.lineTo(x - 11, y);
      q.closePath();
      q.fill();
      q.stroke();
    }
    q.restore();
    if (!canvas.animate) return;
    const sprite = canvas.nextElementSibling;
    for (const layer of [canvas, sprite]) {
      for (const animation of layer.getAnimations()) animation.cancel();
    }
    if (reduced.matches) return;
    const duration = 410 + 75 * tier;
    const timing = { duration, easing: 'cubic-bezier(.16,.76,.26,1)' };
    const angle = hero ? -22 : art.spin ? -105 : art.heavy ? 12 : -38;
    canvas.animate(
      [
        { transform: 'scale(.5) rotate(' + angle + 'deg)', opacity: 0.3 },
        { transform: 'scale(1.09) rotate(4deg)', opacity: 1, offset: 0.62 },
        { transform: 'none', opacity: 1 },
      ],
      timing,
    );
    sprite.animate(
      [
        { transform: hero ? 'translateY(12%) scale(.8)' : 'rotate(-32deg)' },
        { transform: hero ? 'translateY(-4%)' : 'rotate(8deg) scale(1.15)' },
        { transform: 'none' },
      ],
      timing,
    );
  }
  // Snapshot coordinates, never the pooled projectile. One reserved slot
  // lets a boss register a hit even during a wave of simultaneous deaths.
  const contacts = [];
  let activeHits = 0;
  function contact(u, p, b, bonus, merge, cell = -1) {
    // When the second bolt breaks the first bolt's crystal on the same tick,
    // promote its pending stamp. A closed boss shield takes priority.
    const weakness = bonus > 1 && !(u.boss && defence);
    if (merge) {
      if (!weakness && !(u.boss && defence)) return;
      for (let i = activeHits - 1; i >= 0; i--) {
        const hit = contacts[i];
        if (hit.target !== u || hit.cell !== cell) continue;
        // A second bonus on the same volley must not recolour an older
        // flash from a different shot. Boss sparks merge across colours.
        if (hit.art.weakness === weakness || (!u.boss && hit.art.colour !== p.color)) return;
        hit.art = contactStamp(p.kind, p.color, hit.art.tier, weakness);
        hit.age = 0;
        hit.size = hit.base + (weakness ? 0.18 : 0);
        return;
      }
      return;
    }
    const limit = economy ? 6 : 20;
    if (activeHits >= limit + (u.boss ? 1 : 0)) return;
    const tier = b.previewTier ?? World.effectTier(b.level.n, b.base);
    const hit = (contacts[activeHits++] ??= {});
    hit.target = u;
    hit.cell = cell;
    hit.art = contactStamp(p.kind, p.color, tier, weakness);
    hit.x = u.x;
    hit.y = u.y;
    hit.age = 0;
    hit.life = (hit.art.heavy ? 0.2 : 0.16) + tier * 0.02;
    hit.base = (u.boss ? 0.78 : hit.art.heavy ? 0.57 : 0.46) + tier * 0.085 + charge(p) * 0.36;
    hit.size = hit.base + (weakness ? 0.18 : 0);
    hit.height = u.boss ? 1.24 : 0.46;
  }
  function drawContacts(dt, still) {
    let count = 0;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < activeHits; i++) {
      const hit = contacts[i];
      const age = (hit.age += dt) / hit.life;
      if (age >= 1) {
        hit.target = null;
        continue;
      }
      // Swap expired records to the tail for reuse without allocations.
      contacts[i] = contacts[count];
      contacts[count++] = hit;
      const depth = unit * scale(hit.y);
      const x = screenX(hit.x, hit.y);
      const y = screenY(hit.y) - depth * hit.height;
      const r = depth * hit.size * (still ? 0.57 : 0.34 + age * (2 - age));
      c.globalAlpha = (1 - age) * (still ? 0.44 : 0.94);
      if (hit.art.spin && !economy && !still) {
        c.save();
        c.translate(x, y);
        c.rotate(age * 1.65);
        c.drawImage(hit.art.stamp, -r, -r, r * 2, r * 2);
        c.restore();
      } else c.drawImage(hit.art.stamp, x - r, y - r, r * 2, r * 2);
    }
    activeHits = count;
    c.restore();
  }
  const impactTimes = new Float64Array(64 * 48),
    impactColors = new Array(64 * 48);
  let lastBoss, lastSpark;
  // Chain volleys generate many repeated edges. Bypass unrelated event
  // handlers, and let an existing edge refresh even at the particle limit.
  // Lightning forks. Returning blades follow a sweeping curve, while
  // orbiting magic alternates its bend between adjacent enemies.
  function chainArc(v) {
    // Refresh a visible bolt rather than overdrawing the same path each frame.
    const current = activeArcs.get(v.from);
    if (current && current.to === v.to && current.color === v.color && current.kind === v.kind) {
      current.life = current.max;
      return;
    }
    if (arcs >= (economy ? 14 : 48) || particles.length >= (economy ? 120 : 396)) return;
    const arc = bolts.pop() || { zap: true, pooledArc: true, max: 0.19 };
    arc.life = 0.19;
    arc.from = v.from;
    arc.to = v.to;
    arc.color = v.color;
    arc.kind = v.kind;
    const material = World.material(v.kind);
    arc.curve = material === 'bounce' || material === 'moon' || material === 'forge' ? 1 :
      material === 'halo' || material === 'rift' || material === 'tide' ? 2 : 0;
    arc.seed = (v.from.id * 3 + v.to.id * 7) | 0;
    activeArcs.set(arc.from, arc);
    particles.push(arc);
    arcs++;
  }
  function fx(event, v, b, effects) {
    if (event === 'chain') return chainArc(v);
    if (event === 'warn') {
      const source = b.threats[b.threats.length - 1]?.source;
      if (source && !source.boss && (source.type === 2 || source.type === 3)) recordStrike(source, true, b);
      return;
    }
    if (event === 'breach') {
      recordStrike(v, false, b);
      return;
    }
    if (event === 'ally') {
      if (v === 'mage' || v === 'dwarf' || v === 'eagle' || v === 'turret' || v === 'echo')
        releases[v] = b.time;
      return;
    }
    if (event === 'hurt' || event === 'block' || event === 'plate' || event === 'parry') {
      if (b.guard) releases.guard = b.time;
      reaction = event;
      struckAt = b.time;
      struckKind = World.defenceKind(event, b);
      struckWeapon = b.weapon;
      struckRank = b.previewTier ?? World.effectTier(b.level.n, b.base);
      if (event === 'hurt') force = Math.min(1, 0.38 + (v * 3) / b.maxHP);
    }
    if (event === 'wall' || event === 'parry') {
      wallWeapon = b.weapon;
      wallRank = b.previewTier ?? World.effectTier(b.level.n, b.base);
      readyAt = -10;
      return;
    }
    if (event === 'wallReady') {
      readyWeapon = b.weapon;
      readyRank = b.previewTier ?? World.effectTier(b.level.n, b.base);
      readyAt = b.time;
      return;
    }
    function ring(px, py, col, s = 1) {
      particles.push({ x: px, y: py, col, s, ring: true, life: 0.36, max: 0.36 });
    }
    function burst(px, py, col, n) {
      const room = (economy ? 110 : 350) - particles.length;
      if (room <= 0) return;
      const count = Math.min(room, economy ? Math.ceil(n * 0.36) : n);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2,
          f = Math.random() * 0.32 + 0.036,
          t = Math.random() * 0.37 + 0.22;
        const spark = sparks.pop() || { spark: true };
        spark.x = px;
        spark.y = py;
        spark.col = col;
        spark.vx = Math.cos(a) * f;
        spark.vy = Math.sin(a) * f - 0.14;
        spark.life = spark.max = t;
        particles.push(spark);
      }
    }
    if (event === 'soar') {
      ring(0, 0.813, '#82fff3', 2.2);
      burst(0, 0.77, '#ffcb74', 22);
    }
    if (event === 'precision' || event === 'rally' || event === 'engrave') {
      ring(b.x, 0.82, '#ffc752', 2.45);
      burst(b.x, 0.79, '#fff088', 18);
    }
    if (event === 'meteor' || event === 'starlight') {
      const hot = event === 'meteor',
        col = hot ? '#ff7b32' : '#86eaff';
      if (!reduced.matches) particles.push({ x: v.x, y: v.y, life: 0.42, max: 0.42, meteor: true, col });
      ring(v.x, v.y, col, hot ? 2.45 : 1.55);
      burst(v.x, v.y, col, hot ? 19 : 8);
    }
    if (event === 'interrupt') {
      ring(v.x, v.y - 0.12, '#9bfff2', 2.4);
      burst(v.x, v.y - 0.1, '#a9ffe6', 38);
    }
    if (event === 'unwind') {
      burst(0, 0.41, '#ffe294', 30);
      ring(0, 0.43, '#ffb83c', 3.65);
    }
    if (event === 'downbeat') burst(b.x, 0.76, '#ffff91', 23);
    if (event === 'assault' || event === 'refuge')
      burst(b.x, 0.76, event === 'assault' ? '#ffca65' : '#83ffef', 18);
    if (event === 'discharge') ring(b.sigilX, 0.58, '#edc3ff', 2.4);
    if (event === 'loop') burst(b.loopX, 0.78, '#93ffda', 16);
    if (event === 'rewind' || event === 'slash') {
      ring(b.x, 0.82, event === 'rewind' ? '#ffdc62' : '#6bffe1', 2.35);
      burst(b.x, 0.78, '#edffff', 19);
    }
    if (event === 'toll') {
      ring(b.x, 0.54, '#ecbcff', 3.3);
      burst(b.x, 0.53, '#bf84ff', 12);
    }
    if (event === 'sunbeam') {
      ring(v, 0.78, '#fffcb5', 1.22);
      burst(v, 0.65, '#ffdb6b', 9);
    }
    if (event === 'dawn') {
      for (let j = 0; j < 7; j++) burst(b.x, 0.78 - j * 0.1, '#ffec88', 7);
    }
    if (event === 'copy' || event === 'bloom' || event === 'rebirth') {
      const tone = event === 'bloom' ? '#6affe1' : event === 'copy' ? '#ffe898' : '#ff6231';
      ring(b.x, 0.79, tone, event === 'rebirth' ? 4 : 1.3);
      burst(b.x, 0.77, tone, event === 'rebirth' ? 54 : 12);
    }
    if (event === 'starCatch') {
      burst(v, 0.76, '#fff6b0', 26);
      ring(v, 0.76, '#ffd366', 1.72);
    }
    if (event === 'airStrike' && v > 0) {
      // Combat emits before defeated units are removed. Copy only a few
      // coordinates, never a reference to a pooled unit or an old battle.
      const limit = economy || reduced.matches ? 3 : 4 + (b.previewTier ?? World.effectTier(b.level.n, b.base));
      salvoSize = 0;
      for (const foe of b.units) {
        if (Math.abs(foe.x - b.airX) > b.airRadius || (foe.hp <= 0 && !foe.flash)) continue;
        const aim = (salvoTargets[salvoSize++] ??= {});
        aim.x = foe.x;
        aim.y = foe.y;
        aim.boss = foe.boss;
        if (salvoSize >= limit || salvoSize >= v) break;
      }
    }
    if (event === 'cargo') supplyCount = v;
    if (event === 'beacon') {
      const first = v % 2;
      reward({ kind: first ? 'eagle' : 'mage', v: 2 }, b);
      if (!reduced.matches) {
        burst(b.x, 0.79, first ? '#ffde6e' : '#db9dff', 16);
        ring(b.x, 0.81, first ? '#ffffb0' : '#7bfcff', 2.4);
      }
    }
    if (event === 'dive') {
      particles.push({ dive: true, x: v.x, y: v.y, life: 0.46, max: 0.46 });
      burst(v.x, v.y, '#ffc946', 16);
    }
    if (event === 'thunder') {
      for (const x of [-0.65, 0, 0.65]) {
        particles.push({
          zap: true,
          from: { x: -x * 0.3, y: 0.1 },
          to: { x, y: 0.81 },
          color: '#fff1d7',
          life: 0.32,
          max: 0.32,
        });
        burst(x, 0.71, '#ff553b', 12);
      }
    }
    if (event === 'rose' && particles.length < (economy ? 60 : 165)) {
      ring(v.x, v.y, '#ff4979', 1.25);
      burst(v.x, v.y, '#ef4860', 4);
    }
    if (event === 'blade') {
      particles.push({ blade: true, x: v.x, y: v.y, life: 0.46, max: 0.46, col: '#9bdfff' });
      burst(v.x, v.y, '#ffe692', 14);
    }
    if (event === 'bolt') {
      particles.push({
        zap: true,
        from: { x: v.x - 0.32, y: 0.035 },
        to: v,
        color: '#cc98ff',
        life: 0.28,
        max: 0.28,
      });
      ring(v.x, v.y, '#da9cff', 1.2);
    }
    if (event === 'dodge') {
      burst(b.x, 0.82, '#a8ffe1', 15);
      ring(b.x, 0.82, '#5fffdc', 2);
    }
    if (event === 'rune' || event === 'sunwave') {
      const ink =
        event === 'sunwave'
          ? '#ffcd56'
          : ['', '#74f5ff', '#ff7968', '#ffcb5b', '#bd89ff', '#88ffc7', '#b2dbff'][v];
      ring(b.x, 0.81, ink, event === 'sunwave' ? 5 : 1.55);
      burst(b.x, 0.8, ink, 10);
    }
    if (event === 'impact') {
      const { p, u } = v;
      // Merge simultaneous hits on a large target into a single flash.
      if (u.boss) {
        // Several arrows in the same volley can exhaust both armour pools.
        // Capture the last state before merging the actual impact flashes.
        if (u.hp > 0 && u.open <= 0) {
          defence = u.reserve <= 0 ? 2 : 1;
          deflectedAt = b.time;
        } else defence = 0;
        if (u === lastBoss && b.time - lastSpark < 0.1) return contact(u, p, b, v.bonus, true);
        lastBoss = u;
        lastSpark = b.time;
      } else {
        // Only merge same-colour flashes that overlap in space AND time.
        const col = Math.floor((u.x + 1) * 32),
          row = Math.floor(u.y * 48);
        if (col >= 0 && col < 64 && row >= 0 && row < 48) {
          const slot = row * 64 + col;
          if (impactColors[slot] === p.color && impactTimes[slot] > b.time)
            return contact(u, p, b, v.bonus, true, slot);
          impactTimes[slot] = b.time + (economy ? 0.16 : 0.11);
          impactColors[slot] = p.color;
          return contact(u, p, b, v.bonus, false, slot);
        }
      }
      contact(u, p, b, v.bonus, false);
      return;
    }
    if (event === 'shot') {
      fireTime = b.time;
      firedWeapon = b.weapon;
      volleyPower = 1 - 1 / Math.max(1, b.shotBoost || 1);
    }
    if (event === 'death') return recordFall(v, b);
    if (event === 'hurt' && b.hp > 0) shakes = 0.16;
    if (event === 'gem') {
      const col = World.hearts[v][3];
      burst(b.x, 0.78, col, 22);
      ring(b.x, 0.78, col, 1.3);
    }
    if (event === 'gate' || event === 'coin') {
      reward(v, b);
      if (!reduced.matches) {
        const tint = prizes[v.kind]?.[0] || '#7effda';
        burst(b.x, 0.77, tint, Number.isFinite(v.x) ? 6 : 12);
        ring(b.x, 0.83, tint, 1.45);
      }
    }
    if (event === 'reclaim') {
      ring(v, 0.82, '#ffec92', 1.72);
      burst(v, 0.79, '#ffd265', 22);
    }
    if (event === 'land' && landingCount < landings.length) {
      const mark = landings[landingCount++];
      mark.x = v.x;
      mark.kind = attackKind(v.source);
      mark.tier = b.previewTier ?? World.effectTier(b.level.n, b.base);
      mark.duration = (mark.kind === 2 ? 0.21 : 0.46) + mark.tier * 0.024;
      mark.art = landingMark(mark.kind, mark.tier);
      mark.age = 0;
    }
    if (event === 'boss' || event === 'fall') shakes = 0.45;
    if (event === 'pearl') {
      const col = v === 2 ? '#ffeb89' : '#6ffaff';
      ring(b.x, 0.79, col, v === 2 ? 3 : 1.55);
      burst(b.x, 0.75, col, v === 2 ? 26 : 12);
    }
    if (event === 'union') {
      ring(0, 0.79, '#75ffc2', 5);
      burst(0, 0.78, '#87ffd4', 22);
    }
    if (event === 'forged') {
      ring(v, 0.74, '#ffb040', 7);
      burst(v, 0.77, '#ffe184', 26);
    }
    if (event === 'crossbolt') burst(v * 0.43, 0.49, '#59f7ff', 18);
    if (event === 'skill') {
      cast = { age: 0, hero: b.hero, col: v[7], x: b.x };
      if (!reduced.matches) {
        const tier = b.previewTier ?? World.effectTier(b.level.n, b.base);
        shakes = 0.15 + tier * 0.04;
        // A fan of sparks leads from the caster up the bridge. Leave enemy
        // warnings readable instead of flashing a full-screen colour wash.
        const count = 5 + tier * 2;
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1);
          burst(b.x * 0.44 + (t - 0.5) * 1.02, 0.53 + 0.28 * Math.abs(t - 0.5), v[7], 5);
        }
        ring(b.x, 0.79, v[7], 3.2 + tier * 1.3);
      }
    }
    if (!effects || reduced.matches) shakes = 0;
    if (particles.length > 460) {
      const excess = particles.length - 460;
      for (let i = 0; i < excess; i++) recycle(particles[i]);
      particles.splice(0, excess);
    }
  }
  // Shattered diadem for a defeated leader, split shield for the squad.
  // Keep the 0.8/0.6 s motion inside the existing results delays. Each
  // half is cached separately so its spin stays smooth at any frame rate.
  const brokenSeals = [];
  function regalia(crown, rank, side) {
    const id = (crown * 4 + rank) * 2 + (side > 0 ? 1 : 0);
    if (brokenSeals[id]) return brokenSeals[id];
    const art = brokenSeals[id] = document.createElement('canvas');
    art.width = art.height = 144;
    const q = art.getContext('2d');
    q.translate(72, 72);
    q.lineJoin = 'round';
    const metal = q.createLinearGradient(0, -48, 0, 40);
    metal.addColorStop(0, '#fffddd');
    metal.addColorStop(0.5, crown ? '#ffba36' : '#f47a54');
    metal.addColorStop(0.61, '#7b3624');
    metal.addColorStop(1, '#fff9bd');
    const ink = ['#fa5143', '#5be8fc', '#e071ff', '#ff4a46'][crown];
    q.drawImage(haloTexture(ink), -72, -72, 144, 144);
    q.scale(side, 1);
    // Opposing fracture edges meet at the beginning of the fall.
    const crack = side > 0 ? 'L-28 9L-18 1L-30 -6L-20 -17' : 'L-22 9L-32 1L-20 -6L-30 -17';
    if (crown) {
      inlay(q, 'M-25 -37L-6 -13L5 -32L12 -7L42 -34L27 25L-25 25' + crack + 'Z', metal, '#371925', 6);
      inlay(q, 'M-18 9L25 6L23 18L-21 19Z', '#572127', '#ffde78');
      inlay(q, 'M-2 -18L9 -2L-2 12L-11 -1Z', ink, '#fffac6');
      for (let j = 0; j < crown; j++) {
        q.save();
        q.translate(-21 + j * 24, j === 0 ? -40 : j === 1 ? -35 : -27);
        inlay(q, 'M0 -9L6 0L0 8L-6 0Z', ink, '#fff9af');
        q.restore();
      }
    } else {
      inlay(q, 'M-25 -46L32 -24Q31 26 -25 52' + crack + 'Z', metal, '#3f101a', 6);
      inlay(q, 'M-15 -28L21 -16Q17 10 -15 32L-8 7L-17 -2Z', '#551828', '#fffab7');
      inlay(q, 'M-5 -19L12 -10L0 4Z', '#fb5535');
    }
    for (let i = 0; i <= rank; i++) {
      q.save();
      q.translate(-16 + i * 12, crown ? 34 : -47 + i * 5);
      inlay(q, 'M0 -6L4 0L0 6L-4 0Z', '#fff8c6', '#b95a22', 2);
      q.restore();
    }
    return art;
  }
  function breakSeal(crown, rank, tint, x, y, size, t) {
    const pulse = accentAt(t, crown || 2);
    const reach = 1 - (1 - t) ** 3;
    const span = size * (0.32 + rank * 0.025 + pulse * 0.046);
    const dx = span * 0.34 + reach * size * (crown ? 0.67 : 0.49);
    const dy = size * t * (1.92 * t - (crown ? 1.21 : 0.84));
    c.save();
    c.globalAlpha = Math.min(1, (1 - t) * 2.8);
    const ring = size * (0.17 + reach * 0.73 + pulse * 0.07);
    light(x, y, ring, tint, 0.43 + 0.35 * pulse);
    c.lineWidth = Math.max(1, size * (0.013 + 0.015 * pulse));
    oval(x, y, ring, ring * (crown ? 0.69 : 0.39), crown ? '#ffdf91' : '#ff6743', true);
    for (let side = -1; side <= 1; side += 2) {
      c.save();
      c.translate(x + side * dx, y + dy);
      c.rotate(side * t * (crown ? 2.9 : 1.62));
      c.drawImage(regalia(crown, rank, side), -span, -span, 2 * span, 2 * span);
      c.restore();
    }
    c.restore();
  }
  // Preserve the leader during a simultaneous wipe. Each slot contains
  // numbers and short asset keys only, never a reference to a combat unit.
  const fallen = Array.from({ length: maxCorpses }, () => ({}));
  let fallenCount = 0, replaceAt = 0;
  function recordFall(u, b) {
    if (reduced.matches) return;
    const limit = economy ? 8 : maxCorpses;
    let p;
    if (fallenCount < limit) {
      p = fallen[fallenCount++];
    } else {
      if (replaceAt >= limit) replaceAt = 0;
      if (fallen[replaceAt].big) replaceAt = (replaceAt + 1) % limit;
      p = fallen[replaceAt++];
    }
    const big = !!u.boss, frozen = u.freeze > 0;
    p.x = u.x;
    p.y = u.y;
    p.id = u.id;
    p.type = u.type;
    p.big = big;
    p.effect = big ? 0 : frozen ? 1 : u.dot > 0 ? 2 : 0;
    p.age = 0;
    p.life = big ? bossMarch.fall : World.fallDurations[u.type];
    p.rank = b.previewTier ?? World.effectTier(b.level.n, b.base);
    p.crown = b.level.tier;
    p.tint = big ? World.weapons[b.weapon][5] : null;
    p.inertia = frozen ? 0 : 0.32 / p.life;
    p.sheet = big ? bossSheet(b.level) : 'horde';
    p.tile = big ? bossCell(b.level) : u.type ? u.type + 3
      : frozen ? 0 : Math.floor((b.time * 10 + u.id * 7) * 0.68) % 4;
    p.scale = big ? (2.55 + 0.45 * p.crown) * (b.level.foe.echo >= 0 && b.level.foe.echo < 4 ? 0.81 : 1) : u.type === 8 || u.type === 5 ? 1.24 : u.type === 4 ? 0.75 : 0.96;
  }
  // Equipment takes a separate arc as the silhouette falls. These are
  // decorative fragments, never pick-ups or incoming projectiles.
  const relicShapes = [
    'M-16 20L9 -21L13 -18L-12 23Z M-7 -26Q4 -14 22 -13L26 0Q0 3 -12 -15Z', // axe
    'M-23 -17L0 -25L-5 -2L5 0L-9 22Q-23 13 -23 -17Z M7 -23L23 -17Q21 8 0 23L13 -4L3 -7Z',
    'M-20 18Q9 23 23 -21Q5 13 -20 11Z M-20 18L-6 -5 M23 -21L5 -12', // snapped bow
    'M0 -27L15 -6L1 3L-16 -5Z M-16 1L0 10L16 0L0 25Z', // staff crystal
    'M-20 -19Q-20 10 2 22Q-7 0 -3 -12Z M6 -12L22 -18Q22 1 11 11Z',
    'M-21 -18L20 -21L23 0L-21 4Z M-3 6L5 5L8 22L-2 23Z', // hammer
    'M-21 -21L12 -2L16 9L5 6Z M-21 18L-3 -3L4 2L-5 11Z M7 -8L21 -19L14 -4Z',
    'M-22 8L-11 -9L-4 0L8 -13L11 -5L22 -8Q23 19 0 20Q-14 20 -22 8Z M-4 -14L-9 -24L3 -20L2 -12Z',
    'M-23 -5L-9 -17L0 -3L-8 13Z M2 3L10 -26L23 -7L12 16Z M-9 19L-2 9L6 22Z',
  ];
  const relicArt = [];
  function looseGear(type, rank) {
    const id = type * 4 + rank;
    if (relicArt[id]) return relicArt[id];
    const art = relicArt[id] = document.createElement('canvas');
    art.width = art.height = 96;
    const q = art.getContext('2d');
    const ink = marches[type].tint;
    q.drawImage(haloTexture(ink), 0, 0, 96, 96);
    q.translate(48, 48);
    const metal = q.createLinearGradient(-14, -19, 9, 20);
    metal.addColorStop(0, '#fffde6');
    metal.addColorStop(0.44, ink);
    metal.addColorStop(0.5, '#533229');
    metal.addColorStop(0.81, ink);
    metal.addColorStop(1, '#fff3cb');
    q.lineJoin = q.lineCap = 'round';
    inlay(q, relicShapes[type], metal, '#251426', 5);
    for (let j = 0; j < rank + 1; j++) {
      inlay(q, 'M29 0L34 -4L44 0L34 4Z', '#fff8ce', ink, 2);
      q.rotate(1.63);
    }
    return art;
  }
  // Contact on the bridge, a rising arc and a shorter ground bounce.
  // Heavy shields spin less than axes and arrowheads.
  const tumble = [4.1, 1.5, 3.9, 2.1, 4.7, 2.4, 5.3, 3.3, 1.3];
  function disarm(p, t, size, side) {
    const pulse = accentAt(t, World.breachBeats[p.type]);
    const arc = t < 0.72 ? 4 * t * (0.72 - t) : 2.4 * (t - 0.72) * (1 - t);
    const x = side * size * (0.06 + t * (0.63 + 0.34 * p.inertia));
    const y = size * (-0.53 + 0.66 * t - arc * (0.61 + p.inertia * 0.44));
    const r = size * (0.32 + p.rank * 0.027 + pulse * 0.06) * (1 - t * 0.26);
    c.globalAlpha = Math.min(1, (1 - t) * 2.4);
    c.translate(x, y);
    c.rotate(side * (0.4 - t * tumble[p.type]));
    c.drawImage(looseGear(p.type, p.rank), -r, -r, 2 * r, 2 * r);
  }
  // Shards fall under gravity, embers drift upward. Keep each burst to a
  // single draw and limit the atlas to two elements × four ranks × six poses.
  const fragments = [];
  function fracture(p, age, size) {
    const ice = p.effect === 1;
    const frame = Math.min(5, (age * 6) | 0);
    const id = (ice ? 0 : 24) + p.rank * 6 + frame;
    let art = fragments[id];
    if (!art) {
      art = fragments[id] = document.createElement('canvas');
      art.width = art.height = 128;
      const q = art.getContext('2d');
      const t = frame / 5;
      const core = new Path2D(ice ? 'M0 -14 L1 0 L-2 10 L-5 0 Z' : 'M1 -5 Q9 6 0 8 Q-6 7 1 -5');
      const flake = new Path2D(ice ? 'M0 -14 L6 -2 L-2 10 L-5 0 Z' : 'M3 -15 Q2 -8 6 -2 Q9 8 0 9 Q-13 6 3 -15');
      const count = 5 + p.rank * 2;
      for (let i = 0; i < count; i++) {
        const a = i * 2.4 + 0.5;
        const radius = 11 + t * (24 + (i % 3) * 5);
        q.save();
        q.translate(64 + Math.cos(a) * radius, 64 + Math.sin(a) * radius * 0.58 +
          (ice ? 38 * t * t - 17 * t : -27 * t));
        q.rotate(ice ? a + t * 3 : 0.42 * Math.sin(a + 4 * t));
        q.scale(1 - 0.55 * t, 1 - 0.23 * t);
        q.fillStyle = ice ? '#53cfff' : '#ff6b0f';
        q.fill(flake);
        q.fillStyle = ice ? '#eeffff' : '#fff1a4';
        q.fill(core);
        q.restore();
      }
    }
    const pulse = accentAt(age, ice ? 3 : 2);
    const r = size * (0.74 + 0.36 * age + 0.055 * p.rank + 0.08 * pulse);
    c.globalAlpha = Math.min(1, (1 - age) * 2);
    c.drawImage(art, -r, -r - size * 0.48, 2 * r, 2 * r);
  }
  function aftermath(dt) {
    if (!fallenCount) return;
    if (reduced.matches) fallenCount = 0;
    // The automatic budget may change in the middle of a large volley.
    // Keep an active leader even if the remaining slots are discarded.
    const limit = economy ? 8 : maxCorpses;
    if (fallenCount > limit) {
      for (let i = limit; i < fallenCount; i++) {
        if (!fallen[i].big) continue;
        const old = fallen[0];
        fallen[0] = fallen[i];
        fallen[i] = old;
        break;
      }
      fallenCount = limit;
    }
    let write = 0;
    for (let i = 0; i < fallenCount; i++) {
      const p = fallen[i];
      const age = (p.age += dt) / p.life;
      if (age >= 1) continue;
      fallen[i] = fallen[write];
      fallen[write++] = p;
      const size = unit * scale(p.y) * p.scale,
        side = p.id % 2 === 0 ? -1 : 1;
      const x = screenX(p.x, p.y) + size * age * side * 0.21 * p.inertia;
      const y = screenY(p.y) + size * (0.1 * age - Math.sin(age * Math.PI) * 0.13 * p.inertia);
      c.save();
      c.globalAlpha = 1 - age * age;
      c.translate(x, y);
      if (p.effect) {
        const frozen = p.effect === 1;
        if (frozen) c.globalAlpha = Math.max(0, 1 - age * 1.7);
        c.save();
        if (!frozen) c.rotate(side * age * age * p.inertia);
        tile(p.sheet, p.tile, 0, 0, size * (1 - age * (frozen ? 0.48 : 0.29)));
        c.restore();
        fracture(p, age, size);
      } else {
        c.save();
        c.rotate(side * age * age * (p.big ? 0.88 : 1.55 * p.inertia));
        tile(p.sheet, p.tile, 0, 0, size * (1 - age * 0.2));
        c.restore();
        if (!p.big) disarm(p, age, size, -side);
      }
      c.restore();
      if (p.big) breakSeal(p.crown, p.rank, p.tint, x, y - size * 0.47, size, age);
    }
    fallenCount = write;
    if (write < limit) replaceAt = 0;
  }
  function drawEclipseSpell(cast, sx, sy, t) {
    const f = Math.min(1, t),
      r = unit * (0.7 + Math.sin(f * 2.7) * 0.95);
    const x = screenX(0, 0.4),
      y = screenY(0.42);
    const tint = cast.col;
    c.lineCap = 'round';
    if (cast.hero === 16) {
      // Nine distinct tails unfurl from the caster and curl outwards.
      for (let j = -4; j <= 4; j++) {
        const theta = j * 0.285;
        const length = (sy - y) * (0.6 + 0.63 * Math.sin(f * 2.6)) * (1 - Math.abs(j) * 0.037);
        c.save();
        c.translate(sx, sy - unit * 0.5);
        c.rotate(theta);
        const dx = 0.18 * length * Math.sin(f * 8 + j);
        for (let band = 0; band < 3; band++) {
          c.beginPath();
          c.moveTo(0, 0);
          c.bezierCurveTo(-dx * 0.3, -length * 0.52, dx, -length * 0.65, dx * 0.32, -length);
          c.strokeStyle = ['#a7250b77', '#f5440cbb', '#ffe09c'][band];
          c.lineWidth = r * [0.19, 0.079, 0.016][band];
          c.stroke();
        }
        light(dx * 0.32, -length, r * 0.33, '#ff630d');

        c.restore();
      }
      tile('eclipse', 8, sx, sy - r * 0.39, r * 0.93);
    } else if (cast.hero === 17) {
      for (let j = 0; j < 3; j++) {
        const p = Math.max(0, f * 1.17 - j * 0.12),
          depth = 0.83 - 0.66 * p;
        const w = half(depth) * 1.12,
          h = screenY(depth);
        const wave = c.createLinearGradient(0, h - r * 0.29, 0, h + r * 0.8);
        wave.addColorStop(0, '#e1ffff');
        wave.addColorStop(0.24, '#1ed7ffbc');
        wave.addColorStop(1, '#2757cc00');
        c.beginPath();
        c.moveTo(x - w, h + r * 0.86);
        for (let i = 0; i <= 36; i++) {
          const a = i / 18 - 1,
            bend = Math.cos(a * 8 + f * 10 + j) * 0.082 + a * a * 0.36;
          const py = h + (bend - 0.13) * r;
          c.lineTo(x + a * w, py);
          if (!(i % 3)) light(x + a * w, py, r * 0.14, '#77faff');
        }
        c.lineTo(x + w, h + r * 0.86);
        c.closePath();
        c.fillStyle = wave;
        c.fill();
      }
      c.translate(x, sy - f * H * 0.52);
      c.rotate(-Math.PI / 4);
      tile('eclipse', 9, 0, r * 0.44, r * 1.26);
    } else if (cast.hero === 18) {
      for (const side of [-1, 1]) {
        let px = sx,
          py = sy;
        for (let j = 0; j < 50; j++) {
          const p = (Math.min(1, f * 1.7) * j) / 49;
          const a = p * 5.2 + f * 2.5;
          const tx = sx * (1 - p) + x * p + Math.sin(a) * side * half(0.45) * 0.87 * Math.sin(p * Math.PI);
          const ty = sy - (sy - y) * 1.36 * p + r * Math.cos(a) * 0.37;
          line(px, py, tx, ty, '#24c27c99', r * (0.02 + j / 400));
          line(px, py, tx, ty, j % 3 ? '#ffd66e' : '#c3ffc6', 1.8);
          if (j % 4 === 0) light(tx, ty, r * 0.23, tint, 0.68);
          px = tx;
          py = ty;
        }
        tile('eclipse', 14, px, py + r * 0.41, r * 0.79);
      }
    } else {
      // Moving occultation and a corona with long, uneven crimson rays.
      c.translate(x, y);
      light(0, 0, r * 2.27, '#ed1f72', 0.85);
      for (let i = 0; i < (economy ? 16 : 36); i++) {
        const a = i * 2.39996 + f * 0.79,
          span = (1.03 + 0.63 * Math.sin(i * 19 + f * 5) ** 2) * r;
        line(
          r * 0.75 * Math.sin(a),
          r * 0.75 * Math.cos(a),
          span * Math.sin(a),
          span * Math.cos(a),
          i % 2 ? '#ff3e61' : '#a44bffaa',
          i % 3 ? 1.4 : 3,
        );
      }
      c.globalCompositeOperation = 'source-over';
      oval(0, 0, r * 0.79, r * 0.79, '#ffcd82');
      oval(Math.cos(f * 2.95) * r * 0.36, 0, r * 0.77, r * 0.77, '#180d2bef');
      c.globalCompositeOperation = 'lighter';
      c.lineWidth = 2;
      oval(0, 0, r * 0.81, r * 0.81, '#ff6392', true);
      c.rotate(f * 5.45);
      for (const side of [-1, 1]) {
        c.rotate(Math.PI);
        tile('eclipse', 11, 0, -r * 0.71, r * 0.82);
      }
    }
  }
  // The ground strip stays where Eydis cast it, independent of subsequent movement.
  function frostTrail(b) {
    const end = 0.79,
      top = 0.04;
    const a = World.clamp(b.iceX - 0.32, -1, 1),
      d = World.clamp(b.iceX + 0.32, -1, 1);
    c.save();
    c.globalAlpha = Math.min(1, b.iceTime * 2);
    c.beginPath();
    for (const [x, y] of [
      [a, top],
      [d, top],
      [d, end],
      [a, end],
    ])
      c.lineTo(screenX(x, y), screenY(y));
    c.closePath();
    c.fillStyle = '#56eaff36';
    c.strokeStyle = '#a0ffffb5';
    c.lineWidth = 2;
    c.fill();
    c.stroke();
    if (!economy && !reduced.matches)
      for (let j = 0; j < 20; j++) {
        const depth = top + ((j * 0.37 + b.time * 0.19) % 1) * (end - top);
        const x = screenX(a + ((d - a) * ((j * 17) % 19)) / 19, depth),
          y = screenY(depth);
        line(x - 2, y, x + 2, y, '#abfdff', 1.5);
        line(x, y - 4, x, y + 4, '#dbfeff', 1.5);
      }
    c.restore();
  }
  function wallWave(b, tier) {
    const still = reduced.matches;
    const t = 1 - b.wallTime / World.defenceDurations[7];
    const depth = 0.78 - (still ? 0.04 : t * 0.47);
    const y = screenY(depth), w = half(depth) * 0.98;
    const pulse = still ? 0 : accentAt(t, World.defenceBeats[7]);
    const h = Math.min(w * 0.5, unit * (1.12 + pulse * 0.24));
    const art = defenceArt(7, wallWeapon < 0 ? b.weapon : wallWeapon, wallWeapon < 0 ? tier : wallRank);
    c.globalAlpha = still ? 0.8 : Math.min(1, b.wallTime * 2) * (0.83 + pulse * 0.17);
    c.drawImage(art, W / 2 - w, y - h, 2 * w, h);
    c.globalAlpha = 1;
  }
  function drawZenithSpell(spell, sx, sy, t) {
    const f = Math.min(1, t),
      ink = spell.col;
    const X = W / 2,
      Y = H * 0.54,
      radius = Math.min(W * 0.27, unit * 2.35);
    const r = radius * (0.6 + 0.4 * Math.sin(f * Math.PI * 0.75));
    if (spell.hero === 20) {
      // Counter-rotating clockwork with two separate hands and a second gear.
      for (let k = 0; k < 2; k++) {
        c.save();
        c.translate(X + (k ? 0.81 : -0.31) * r, Y + (k ? -0.43 : 0.1) * r);
        const a = r * (k ? 0.38 : 0.85);
        c.rotate((k ? -2 : 1) * f * 2.6);
        light(0, 0, a * 1.4, '#ed5c02', 0.37);
        c.lineWidth = 3;
        oval(0, 0, a, a, ink, true);
        oval(0, 0, a * 0.87, a * 0.87, '#ffed91', true);
        for (let j = 0; j < 12; j++) {
          c.fillStyle = '#ffa43e';
          c.fillRect(-a * 0.08, -a * 1.1, a * 0.16, a * 0.13);
          line(0, -a * 0.8, 0, -a * 0.71, '#ffffac', 2);
          c.rotate(Math.PI / 6);
        }
        line(0, 0, 0, -a * 0.67, '#fff7bb', 4);
        line(0, 0, Math.cos(f * 9) * a * 0.55, Math.sin(f * 9) * a * 0.55, '#ffba43', 4);
        oval(0, 0, a * 0.07, a * 0.07, '#ffffda');
        c.restore();
      }
    } else if (spell.hero === 21) {
      const y = H * (0.78 - 0.55 * f),
        x = screenX(spell.x, y / H);
      c.save();
      c.translate(x, y);
      c.rotate(f * 1.6);
      light(0, 0, r * 1.3, '#27dbff', 0.55);
      for (let j = 0; j < 6; j++) {
        line(0, 0, 0, -r, '#e1ffff', 3);
        for (const m of [-1, 1])
          for (const a of [0.36, 0.65]) line(0, -a * r, m * 0.18 * r, -(a + 0.17) * r, ink, 2.4);
        c.rotate(Math.PI / 3);
      }
      c.restore();
    } else if (spell.hero === 22) {
      // The rose opens from its centre, with three staggered rings of petals.
      c.save();
      c.translate(X, Y);
      c.rotate(-f);
      light(0, 0, r * 1.45, '#aa002b', 0.59);
      for (let layer = 0; layer < 3; layer++) {
        const s = r * (1 - layer * 0.28);
        for (let j = 0; j < 7; j++) {
          c.beginPath();
          c.moveTo(0, -s * 0.17);
          c.bezierCurveTo(-s * 0.6, -s * 0.6, -s * 0.22, -s * 1.09, 0, -s);
          c.bezierCurveTo(s * 0.52, -s * 0.87, s * 0.26, -s * 0.46, 0, -s * 0.17);
          c.fillStyle = '#bb002035';
          c.fill();
          c.strokeStyle = layer === 2 ? '#ffcdab' : '#ff2669';
          c.lineWidth = 2.2;
          c.stroke();
          c.rotate((Math.PI * 2) / 7);
        }
        c.rotate(0.38 + 0.23 * f);
      }
      c.restore();
    } else {
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 3 + f * 2.2;
        const x = X + Math.cos(a) * r * 1.22,
          y = Y + Math.sin(a) * r * 0.62;
        c.save();
        c.translate(x, y);
        c.rotate(a - Math.PI * 0.75);
        light(0, 0, r * 0.5, '#4e8dff', 0.63);
        tile('zenith', 11, 0, r * 0.34, r * 0.73);
        c.restore();
        line(x, y, X, Y, '#739bffab', 1.4);
      }
      light(X, Y, r * 0.6, '#ebd47e', 0.58);
      line(X - r * 0.48, Y, X + r * 0.48, Y, '#ffedb9', 3);
      line(X, Y - r * 0.78, X, Y + r * 0.78, '#fff5cd', 3);
    }
  }
  // A signal spends one second descending, then opens for 2.4 s. The
  // floor brackets always follow the simulation, including a wider beacon.
  const signals = [];
  function signalFrame(first, ready) {
    const key = Number(first) + Number(ready) * 2;
    if (signals[key]) return signals[key];
    const art = (signals[key] = document.createElement('canvas'));
    art.width = art.height = 160;
    const q = art.getContext('2d');
    const ink = first ? '#ffcd54' : '#c792ff';
    q.drawImage(haloTexture(ink), 0, 0, 160, 160);
    q.translate(80, 80);
    q.lineJoin = 'round';
    const metal = q.createLinearGradient(0, -55, 0, 55);
    metal.addColorStop(0, '#fff8d7');
    metal.addColorStop(0.55, ink);
    metal.addColorStop(1, '#a1581f');
    q.fillStyle = '#091728';
    q.strokeStyle = metal;
    q.lineWidth = 6;
    q.beginPath();
    q.arc(0, 0, 46, 0, Math.PI * 2);
    q.fill();
    q.stroke();
    q.lineWidth = 3;
    for (let j = 0; j < 2; j++) {
      q.scale(-1, 1);
      const wing = new Path2D(
        ready
          ? 'M48 -6 Q64 -9 76 -27 Q70 1 49 9 M46 14 L66 4 Q61 22 39 27'
          : 'M48 -6 L63 11 L47 7 M47 14 L60 28 L38 26',
      );
      q.fillStyle = metal;
      q.fill(wing);
      q.stroke(wing);
    }
    // A shield behind the mage distinguishes the second reinforcement.
    if (!first) {
      const shield = new Path2D('M0 -34 L31 -24 Q35 5 0 34 Q-35 5 -31 -24 Z');
      q.fillStyle = '#254968';
      q.strokeStyle = '#83fdff';
      q.fill(shield);
      q.stroke(shield);
    }
    return art;
  }
  function signal(b) {
    const fire = b.beacon,
      first = b.beacons % 2 === 0;
    const ready = fire.life <= 2.4;
    const quiet = reduced.matches || economy;
    const hue = first ? '#ffdf78' : '#d8baff';
    const x = screenX(fire.x, 0.823),
      y = screenY(0.823),
      r = Math.max(16, unit * 0.4),
      span = half(0.823) * (b.engraving === 9 ? 0.34 : 0.17);
    const lift = ready || quiet ? 0 : (fire.life - 2.4) * r * 1.6;
    const cy = y - lift - r * 1.65;
    const ink = !ready ? '#ffdb77' : fire.life < 0.6 ? '#ff9d59' : '#80ffda';
    c.save();
    c.lineWidth = 2;
    oval(x, y, span, r * 0.31, ready ? '#65f3cd4a' : '#07142db0');
    oval(x, y, span, r * 0.31, ready ? ink : hue, true);
    c.drawImage(signalFrame(first, ready), x - r * 1.6, cy - r * 1.6, r * 3.2, r * 3.2);
    const progress = ready ? fire.life / 2.4 : 3.4 - fire.life;
    c.lineCap = 'round';
    c.strokeStyle = ink;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(x, cy, r + 2, -Math.PI / 2, Math.PI * (2 * progress - 0.5));
    c.stroke();
    const beat = quiet ? 0 : Math.sin(b.time * 6);
    const cell = first ? (quiet ? 9 : 8 + (Math.floor(b.time * 9) % 4)) : 4;
    tile('guard', cell, x, cy + r * ((first ? 0.42 : 0.59) - beat * 0.08), r * (first ? 1.62 : 1.31));
    caption('+2', x, cy + r * 0.96, Math.max(14, r * 0.67), r * 1.9);
    c.restore();
  }
  function currents(b) {
    c.save();
    const t = reduced.matches ? 0 : b.time;
    const x = screenX(b.anchorX, 0.55),
      y = screenY(0.55);
    if (b.eddy > 0) {
      const size = Math.min(unit * 2.7, W * 0.31);
      c.translate(x, y);
      c.scale(1, 0.52);
      c.globalCompositeOperation = 'lighter';
      light(0, 0, size, '#04aaad', 0.5);
      c.globalAlpha = Math.min(0.75, b.eddy);
      for (let j = 0; j < 6; j++) {
        c.beginPath();
        for (let i = 0; i < 32; i++) {
          const a = (j * Math.PI) / 3 + t * 2.6 - i * 0.075,
            r = size * (0.1 + 0.029 * i);
          c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.strokeStyle = j % 2 ? '#24dbd8' : '#a2ffe4';
        c.lineWidth = j % 2 ? 4 : 2;
        c.stroke();
      }
    }
    if (b.reflection > 0) {
      const px = screenX(b.anchorX, 0.79),
        py = screenY(0.79) - unit * 0.46;
      const active = b.x * b.anchorX <= 0 && Math.abs(b.x - b.anchorX) > 0.05;
      const pulse = reduced.matches ? 0 : Math.max(0, 1 - (b.time - releases.echo) * 6);
      c.translate(px, py);
      c.globalAlpha = active ? 1 : 0.64;
      light(0, 0, unit * 1.1, '#aa26ff', active ? 0.95 : 0.5);
      c.translate(0, unit * 0.09 * Math.sin(t * 5));
      facet(unit * (0.5 + pulse * 0.22), '#c176ff');
      if (pulse > 0) {
        c.lineWidth = 1.8;
        oval(0, 0, unit * (0.9 - pulse * 0.5), unit * 0.3, '#eabaff', true);
      }
      if (active) line(0, 0, screenX(b.x, 0.79) - px, 0, '#debaff8c', 2);
    }
    if (b.arcs && b.thunder > 0) {
      const px = screenX(-b.bank * 0.61, 0.81),
        py = screenY(0.81);
      for (let i = 0; i < b.arcs; i++) {
        const sx = px + (i - (b.arcs - 1) / 2) * 14;
        line(sx + 4, py - 16, sx - 3, py, '#ff7953', 5);
        line(sx - 3, py, sx + 3, py - 2, '#fffcad', 3);
        line(sx + 3, py - 2, sx - 4, py + 12, '#ff7953', 5);
      }
    }
    c.restore();
  }
  function facet(r, col) {
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(s * 0.5 * r, 0);
      c.lineTo(0, r);
      c.closePath();
      c.fillStyle = s === 1 ? col : '#fff1ff';
      c.fill();
    }
  }
  function drawStormSpell(spell, t) {
    const x = screenX(spell.x, 0.48),
      y = screenY(0.48),
      r = unit * (1.45 + Math.min(t, 0.42) * 2.1);
    c.save();
    c.translate(x, y);
    c.globalCompositeOperation = 'source-over';
    if (spell.hero === 24) {
      for (let j = 0; j < 7; j++) {
        const a = t * 3 + (j * Math.PI * 2) / 7;
        c.save();
        c.translate(Math.cos(a) * r, Math.sin(a) * r * 0.58);
        c.rotate(a);
        light(0, 0, unit * 0.7, '#17ffc0', 0.55);
        tile('storm', 8, 0, unit * 0.47, unit * 0.96);
        c.restore();
      }
    } else if (spell.hero === 25) {
      for (const s of [-1, 1]) {
        c.save();
        c.scale(s, 1);
        for (let j = 0; j < 13; j++) {
          c.save();
          c.translate(r * (0.18 + j * 0.066), r * (0.32 - 0.09 * j + Math.sin(j * 0.24 + t * 6) * 0.18));
          c.rotate(0.39 + j * 0.048);
          const length = r * (0.45 - j * 0.014);
          c.beginPath();
          c.moveTo(0, -length * 0.85);
          c.quadraticCurveTo(-0.53 * length, 0.24 * length, 0.05 * length, length);
          c.quadraticCurveTo(0.36 * length, 0.18 * length, 0, -length * 0.85);
          c.fillStyle = j % 2 ? '#fff5bf' : '#ffce67';
          c.fill();
          c.lineWidth = 1.5;
          c.strokeStyle = '#9f4b24';
          c.stroke();
          line(0, -length * 0.74, 0, length * 0.7, '#fffada', 2);
          c.restore();
        }
        c.restore();
      }
      light(0, 0, r * 0.8, '#ff9900', 0.7);
      tile('guard', 9, 0, r * 0.46, r);
    } else if (spell.hero === 26) {
      c.rotate(t * 1.8);
      for (let j = 0; j < 10; j++) {
        c.rotate(Math.PI / 5);
        c.save();
        c.translate(0, -r);
        light(0, 0, unit * 0.85, '#8f3bff', 0.85);
        facet(unit * 0.5, spell.col);
        c.restore();
      }
    } else {
      c.globalCompositeOperation = 'lighter';
      c.rotate(-0.63 + t * 0.3);
      for (const s of [-1, 1]) {
        c.rotate(Math.PI);
        for (let j = 0; j < 3; j++) {
          c.lineWidth = (3 - j) * 3;
          c.strokeStyle = j === 1 ? '#fff5b4' : '#ff3826';
          c.beginPath();
          c.ellipse(0, 0, r * (1.56 - 0.1 * j), r * 0.5, 0, t * 3, t * 3 + 2.7);
          c.stroke();
        }
        for (let j = 0; j < 9; j++) {
          const dx = Math.cos(t * 3 + j * 0.26) * r * 1.5,
            dy = Math.sin(t * 3 + j * 0.26) * r * 0.5;
          light(dx, dy, unit * 0.59, '#ff3e10', 0.7);
        }
      }
    }
    c.restore();
  }
  // The reticle and the hit test share the same world coordinates. The beam stays
  // on the firing line while the player moves to dodge the next attack.
  function dawnLane(b) {
    const firing = b.dawnTime > 0,
      x = firing ? b.dawnX : b.x,
      r = b.dawnWidth;
    c.save();
    const t = reduced.matches ? 0 : b.time;
    const a = firing ? Math.min(1, b.dawnTime * 2.7) : 0.25 + 0.06 * Math.sin(t * 5);
    c.globalAlpha = a;
    if (firing) {
      c.globalCompositeOperation = 'lighter';
      if (b.shatter > 0) c.globalAlpha *= 0.52;
      c.beginPath();
      for (const [dx, y] of [
        [-r, 0.81],
        [-r, 0.08],
        [r, 0.08],
        [r, 0.81],
      ])
        c.lineTo(screenX(x + dx, y), screenY(y));
      c.closePath();
      c.fillStyle = '#ffae2952';
      c.fill();
      for (let j = -4; j <= 4; j++) {
        const px = x + (r * j) / 4,
          dy = reduced.matches ? 0 : Math.min(0.62, (0.75 - b.dawnTime) * 3);
        line(
          screenX(px, 0.81),
          screenY(0.81),
          screenX(px, 0.72 - dy),
          screenY(0.72 - dy),
          j % 2 ? '#fff5b4' : '#ffb122',
          j === 0 ? 5 : 1.75,
        );
        light(screenX(px, 0.72 - dy), screenY(0.72 - dy), unit * 0.56, '#ffb322', a * 0.8);
      }
    } else c.setLineDash([6, 9]);
    for (const sign of [-1, 1]) {
      const px = x + r * sign;
      line(screenX(px, 0.8), screenY(0.8), screenX(px, 0.15), screenY(0.15), '#ffe592', firing ? 2.4 : 1.6);
    }
    c.restore();
  }
  function standard(b, x, y, s) {
    const tones = [null, ['#046956', '#7dffae'], ['#ac2619', '#ff9d42'], ['#2649ab', '#9ceaff']][b.banner];
    const t = reduced.matches ? 0 : b.time;
    c.save();
    c.translate(x + (b.x > 0.4 ? -1 : 1) * s * 0.78, y + s * 0.06);
    c.scale(s / 68, s / 68);
    line(0, 4, 0, -94, '#25160e', 4);
    line(0, 4, 0, -94, '#fadb8d', 1.8);
    const sway = Math.sin(t * 4) * 3 - lean * 6;
    c.beginPath();
    c.moveTo(-16, -85);
    c.lineTo(16, -85);
    c.quadraticCurveTo(16 + sway, -61, 16 + sway, -42);
    c.lineTo(sway, -51);
    c.lineTo(-16 + sway, -42);
    c.quadraticCurveTo(-16 + sway, -61, -16, -85);
    c.closePath();
    c.fillStyle = tones[0];
    c.fill();
    c.strokeStyle = '#ffdc87';
    c.lineWidth = 1.6;
    c.stroke();
    line(-20, -85, 20, -85, '#ffe9a8', 3);
    c.fillStyle = '#fff4c4';
    c.font = 'bold 22px serif';
    c.textAlign = 'center';
    c.fillText(['', '✥', '✦', '☾'][b.banner], sway * 0.56, -59);
    light(0, -91, 10, tones[1]);
    c.restore();
    // Discrete motes avoid drawing a path through gates when the squad changes sides.
    for (let i = 0; i < (economy ? 4 : 10); i++) {
      const p = (t * 1.35 + i * 0.1) % 1;
      light(x + s * (Math.sin(i * 9) * 0.58 - lean * p * 1.8), y + s * (0.5 + p), s * 0.13, tones[1], 1 - p);
    }
  }
  function petalWheel(x, y, r, t) {
    c.save();
    c.translate(x, y);
    c.scale(1, 0.54);
    c.rotate(t);
    const grad = c.createLinearGradient(0, 0, r, 0);
    grad.addColorStop(0, '#fffdae');
    grad.addColorStop(0.38, '#ff80d7');
    grad.addColorStop(1, '#ff3faa24');
    for (let j = 0; j < 12; j++) {
      c.rotate(Math.PI / 6);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(r * 0.5, -r * 0.23, r, 0);
      c.quadraticCurveTo(r * 0.48, r * 0.23, 0, 0);
      c.fillStyle = grad;
      c.fill();
      c.strokeStyle = '#fff8c797';
      c.lineWidth = 1.3;
      c.stroke();
    }
    c.restore();
  }
  function heartDrop(b) {
    const o = b.crystal,
      x = screenX(o.x, 0.79),
      y = H * 0.79,
      r = unit * 0.37;
    const col = World.hearts[b.heart][3],
      time = reduced.matches ? 0 : b.time;
    c.save();
    c.translate(x, y);
    light(0, -r, r * 2, col, 0.78);
    oval(0, 0, r * 1.55, r * 0.38, '#082036bb');
    c.lineWidth = 2;
    oval(0, 0, r * 1.55, r * 0.38, col, true);
    c.translate(0, -r * (1.15 + 0.09 * Math.sin(time * 5)));
    oval(0, 0, r * 1.1, r * 1.1, '#0c182bdf');
    c.strokeStyle = col;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(0, 0, r * 1.1, -Math.PI / 2, Math.PI * ((2 * o.life) / 2.2 - 0.5));
    c.stroke();
    c.scale(0.97 + 0.26 * Math.cos(time * 4), 1);
    facet(0.87 * r, col);
    c.restore();
  }
  function groveField(b) {
    const x = screenX(b.x, 0.81),
      y = H * 0.81,
      r = unit,
      t = reduced.matches ? 0 : b.time;
    c.save();
    if (b.grove > 0) {
      const cx = screenX(b.rootX, 0.81),
        w = half(0.81) * 0.34;
      c.lineWidth = 2;
      oval(cx, y, w, 0.48 * r, '#52d97938');
      oval(cx, y, w, 0.48 * r, '#a5ffad', true);
      for (let i = 0; i < 14; i++) {
        const a = (i * Math.PI) / 7 - t * 0.41;
        const px = cx + w * Math.cos(a),
          py = y + 0.48 * r * Math.sin(a);
        line(px, py, px + r * 0.08 * Math.sin(a), py - r * (0.13 + 0.05 * Math.cos(a * 4)), '#daffb1', 2);
      }
    }
    if (b.surf > 0) {
      c.globalAlpha = Math.min(1, b.surf * 3);
      for (let j = 0; j < 3; j++) {
        const dy = 0.11 + 0.72 * b.surf + 0.024 * j,
          w = half(dy);
        c.beginPath();
        for (let i = -20; i <= 20; i++) {
          const px = W / 2 + (w * i) / 20,
            py = dy * H + r * 0.075 * Math.cos(i * 0.9 + t * 6);
          if (i === -20) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.strokeStyle = ['#ffffff', '#65ffe2', '#2aabe3'][j];
        c.lineWidth = (j + 1) * 2;
        c.stroke();
      }
    }
    const u = b.marked;
    if (u && u.hp > 0) {
      const px = screenX(u.x, u.y),
        py = screenY(u.y) - r * (u.boss ? 1.38 : 0.43),
        s = r * (u.boss ? 1.04 : 0.46);
      c.translate(px, py);
      c.rotate(t * 1.5);
      c.lineWidth = 2;
      oval(0, 0, s, s, '#e18cff', true);
      for (let i = 0; i < 4; i++) {
        c.rotate(Math.PI / 2);
        line(s * 0.64, 0, s * 1.21, 0, '#ffcef8', 3);
      }
    }
    c.restore();
  }
  function honeyCell(x, y, r) {
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    }
    c.closePath();
    c.fillStyle = '#ffae2347';
    c.fill();
    c.strokeStyle = '#ffde77';
    c.lineWidth = 2;
    c.stroke();
  }
  function starGem(x, y, r, ink) {
    light(x, y, r * 2.7, ink, 0.68);
    c.fillStyle = '#fffcde';
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4,
        d = i % 2 ? r * 0.27 : r;
      c.lineTo(x + d * Math.cos(a), y + 1.3 * d * Math.sin(a));
    }
    c.closePath();
    c.fill();
  }
  function echoLane(b) {
    const fired = b.echoFlash > 0,
      ready = b.echoReady() && b.canDawn(),
      x = fired ? b.echoBeam : b.echoX,
      px = screenX(x, 0.79),
      py = H * 0.79;
    const t = reduced.matches ? 0 : b.time;
    c.save();
    c.globalAlpha = fired ? Math.min(1, b.echoFlash * 2.6) : Math.min(1, b.echoLife * 2);
    if (!fired) c.setLineDash([6, 6]);
    for (const side of [-1, 1]) {
      const lane = x + side * b.dawnWidth;
      line(
        screenX(lane, 0.8),
        H * 0.8,
        screenX(lane, 0.14),
        H * 0.14,
        ready || fired ? '#81fffb' : '#68caf980',
        ready ? 2.3 : 1.55,
      );
    }
    c.setLineDash([]);
    if (fired) {
      c.globalCompositeOperation = 'lighter';
      for (let j = -3; j <= 3; j++) {
        const lane = x + (j * b.dawnWidth) / 4;
        const y = reduced.matches
          ? 0.18
          : 0.79 - Math.min(0.67, (0.75 - b.echoFlash) * 2.1) + Math.abs(j) * 0.027;
        line(screenX(lane, 0.79), py, screenX(lane, y), H * y, j % 2 ? '#7efffe' : '#2caffe', j ? 2 : 4);
        starGem(screenX(lane, y), H * y, unit * 0.12, '#66f8ff');
      }
    } else {
      const r = unit * 0.53;
      oval(px, py, r, r * 0.49, '#07255fc9');
      c.lineWidth = 3;
      c.strokeStyle = '#7efaff';
      c.beginPath();
      c.ellipse(px, py, r, r * 0.49, 0, -Math.PI / 2, (Math.PI * b.echoLife) / 3 - Math.PI / 2);
      c.stroke();
      starGem(px, py - r * 0.49, r * (ready ? 0.72 : 0.49) + Math.sin(t * 5) * 1.5, '#4bf0ff');
    }
    c.restore();
  }
  function blossom(x, y, r, t) {
    c.save();
    c.translate(x, y);
    c.rotate(t);
    for (let i = 0; i < 6; i++) {
      c.rotate(Math.PI / 3);
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(r * 0.62, -r * 0.51, r * 0.83, -r * 0.3, r, 0);
      c.bezierCurveTo(r * 0.83, r * 0.3, r * 0.62, r * 0.51, 0, 0);
      c.fillStyle = i % 2 ? '#b044ffa8' : '#f8bcffa6';
      c.fill();
      c.strokeStyle = '#ffcdfc';
      c.lineWidth = 1.5;
      c.stroke();
    }
    starGem(0, 0, 0.26 * r, '#fff6a6');
    c.restore();
  }
  function lightning(x, y, X, Y, t) {
    c.beginPath();
    c.moveTo(x, y);
    for (let j = 1; j < 12; j++) {
      const bend = unit * 0.24 * Math.sin(j * 23 + Math.floor(t * 22));
      c.lineTo(x + ((X - x) * j) / 12 + bend, y + ((Y - y) * j) / 12 - bend * 0.42);
    }
    c.lineTo(X, Y);
    c.lineJoin = 'round';
    c.lineWidth = 6;
    c.strokeStyle = '#128affab';
    c.stroke();
    c.lineWidth = 1.7;
    c.strokeStyle = '#c9ffff';
    c.stroke();
  }
  function pearlPair(b) {
    const p = b.pearl,
      t = reduced.matches ? 0 : b.time;
    const r = unit * 0.39,
      y = H * 0.7,
      ink = p?.second ? '#ffdf78' : '#66fff0';
    c.save();
    if (b.pearlFlash > 0) {
      const size = r * (1 + 3 * (1 - b.pearlFlash / 0.46));
      c.globalAlpha = Math.min(1, b.pearlFlash * 3);
      c.lineWidth = 2;
      oval(screenX(b.pearlX, 0.836), y, size, size, '#91fffc', true);
      c.globalAlpha = 1;
    }
    if (p) {
      const x = screenX(p.x, 0.836),
        danger = b.threats.some((q) => q.life < 0.84 && Math.abs(q.x - p.x) < q.radius);
      if (danger) c.globalAlpha = 0.46;
      if (p.second && !danger) {
        const prev = screenX(-p.x, 0.836);
        for (let i = 1; i < 14; i++) {
          const u = (i + ((t * 3) % 1)) / 14;
          oval(prev + (x - prev) * u, y + Math.sin(Math.PI * u) * 0.055 * H, 2, 2, ink);
        }
      }
      const reach = 0.18 * half(0.836);
      for (const q of [-1, 1]) line(x + q * reach, y + r * 0.7, x + q * reach, 0.827 * H, ink, 1.5);
      light(x, y, r * 1.94, ink, 0.68);
      oval(x, y, r, r, '#08263be8');
      c.beginPath();
      c.arc(x, y, r, -Math.PI / 2, Math.PI * ((2 * p.life) / p.max - 0.5));
      c.lineWidth = 3;
      c.strokeStyle = ink;
      c.stroke();
      const f = r * (0.61 + 0.044 * Math.sin(t * 7));
      oval(x, y, f, f, '#38aeca');
      oval(x, y - f * 0.11, f * 0.98, f * 0.87, '#a4f5f2');
      oval(x - f * 0.12, y - f * 0.28, f * 0.72, f * 0.54, '#fffae5');
      starGem(x - f * 0.35, y - f * 0.53, 0.43 * f, '#ffffff');
      for (const q of [-1, 1])
        oval(x + q * r * 0.32, y + r * 1.29, r * 0.17, r * 0.17, p.second || q < 0 ? ink : '#11212e');
    }
    c.restore();
  }
  // The illuminated ring is also the catch timer. Its landing ellipse and
  // guide lines use the same world-space half-width as the simulation.
  function lanterns(b) {
    const a = b.lantern,
      r = Math.max(14, unit * 0.31),
      y = H * 0.65,
      t = reduced.matches ? 0 : b.time;
    c.save();
    for (const side of [-1, 1]) {
      const chosen = b.lanternFlash > 0 && (!b.lanternSide || b.lanternSide === side);
      if (!a && !chosen) continue;
      const lane = side * 0.56,
        full = b.engraving === 28 && a?.pulse === 2;
      const ink = full ? '#c6a9ff' : side < 0 ? '#62eaff' : '#ffc45c',
        x = screenX(lane, 0.81);
      if (chosen) {
        c.globalAlpha = Math.min(1, b.lanternFlash * 2);
        light(x, y, r * 3.2, ink, 0.91);
        if (!reduced.matches)
          for (let k = 0; k < (economy ? 4 : 9); k++) {
            const phase = k * 0.698 + side * t,
              d = (0.6 - b.lanternFlash) * r * 4.6;
            starGem(x + Math.cos(phase) * d, y + Math.sin(phase) * d, r * 0.16, ink);
          }
        c.globalAlpha = 1;
      }
      if (!a) continue;
      const on = Math.abs(b.x - lane) <= a.width;
      const reach = a.width * half(0.81),
        cy = y + r * 0.09 * Math.cos(4 * t + side);
      c.lineWidth = on ? 3 : 1.6;
      oval(x, 0.81 * H, reach, r * 0.55, ink + (on ? '66' : '28'));
      oval(x, 0.81 * H, reach, r * 0.55, ink, true);
      for (const q of [-1, 1])
        line(x + q * reach * 0.86, 0.81 * H, x + q * r * 0.46, cy + r * 0.8, ink + '94', 1.3);
      light(x, cy, r * 2.7, ink, on ? 0.9 : 0.45);
      c.save();
      c.translate(x, cy);
      c.scale(r, r);
      c.lineWidth = 0.11;
      oval(0, 0, 1.31, 1.31, '#031425da');
      c.beginPath();
      c.arc(0, 0, 1.25, -Math.PI / 2, Math.PI * (1.5 - (a.life / 1.75) * 2));
      c.strokeStyle = on ? '#fffbd9' : ink;
      c.stroke();
      oval(0, 0, 0.82, 0.92, ink);
      oval(0, 0, 0.54, 0.91, '#fff6d5');
      for (const q of [-1, 1]) {
        line(-0.48, q * 0.85, 0.48, q * 0.85, '#845321', 0.2);
        line(-0.45, q * 0.85, 0.45, q * 0.85, '#ffeaa3', 0.083);
      }
      if (full) starGem(0, 0, 0.54, '#9b37ff');
      else if (side < 0) {
        c.fillStyle = '#094679';
        c.beginPath();
        c.moveTo(-0.48, -0.38);
        c.lineTo(0, -0.55);
        c.lineTo(0.48, -0.38);
        c.quadraticCurveTo(0.47, 0.39, 0, 0.61);
        c.quadraticCurveTo(-0.47, 0.39, -0.48, -0.38);
        c.fill();
        line(0, -0.39, 0, 0.36, '#98efff', 0.09);
      } else
        for (let i = -1; i <= 1; i++) {
          c.save();
          c.rotate(i * 0.55);
          line(0, 0.39, 0, -0.49, '#783300', 0.1);
          for (const q of [-1, 1]) line(0, -0.59, 0.18 * q, -0.3, '#783300', 0.1);
          c.restore();
        }
      for (let j = 0; j < 2; j++)
        oval((j - 0.5) * 0.49, -1.58, 0.135, 0.135, j < a.pulse ? '#fff5b0' : '#464d59');
      c.restore();
    }
    c.restore();
  }
  // Wing roots stay on the body while the three primary feathers fan on the upstroke.
  function falcon(x, y, r, beat) {
    c.save();
    c.translate(x, y);
    c.scale(r, r);
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.rotate(-0.27 + beat * 0.31);
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.moveTo(0.04, 0.1);
        c.quadraticCurveTo(0.49, -0.41, 1.08 - i * 0.18, -0.34 + i * 0.19);
        c.quadraticCurveTo(0.78 - i * 0.14, -0.11 + i * 0.25, 0.09, 0.26);
        c.closePath();
        c.fillStyle = ['#fff6ca', '#ffbf48', '#5fe3ce'][i];
        c.fill();
        c.lineWidth = 0.043;
        c.strokeStyle = '#80441a';
        c.stroke();
        c.rotate(0.095);
      }
      c.restore();
    }
    c.beginPath();
    c.moveTo(0, -0.37);
    c.lineTo(0.18, 0.09);
    c.lineTo(0, 0.62);
    c.lineTo(-0.18, 0.09);
    c.closePath();
    c.fillStyle = '#fffdcd';
    c.fill();
    c.strokeStyle = '#b76732';
    c.lineWidth = 0.043;
    c.stroke();
    c.restore();
  }
  function tidalWave(b) {
    const t = 1 - b.tideFlash / 0.78;
    const depth = reduced.matches ? 0.68 : 0.83 - 0.68 * (1 - (1 - t) ** 2);
    const y = screenY(depth),
      w = half(depth) * 1.12,
      h = unit * (b.crest ? 1.13 : 0.64);
    c.save();
    c.translate(W / 2, y);
    c.globalAlpha = Math.min(1, (1 - t) * 2.5);
    const surf = c.createLinearGradient(0, -h, 0, h * 0.95);
    surf.addColorStop(0, '#eaffff');
    surf.addColorStop(0.24, '#47faffce');
    surf.addColorStop(0.56, b.crest ? '#009bf9bc' : '#00e7c37a');
    surf.addColorStop(1, '#06459500');
    for (let j = 0; j < 3; j++) {
      c.beginPath();
      for (let i = 0; i <= 42; i++) {
        const f = i / 21 - 1;
        const dy =
          h * (0.18 * Math.sin(f * 11 + j - t * 12) + 0.07 * Math.sin(f * 33 + t * 17) + 0.47 * f * f - 0.64);
        c.lineTo(w * f, dy);
      }
      c.lineWidth = j ? 1.4 : 3;
      c.strokeStyle = j ? '#a1faffaf' : '#eaffff';
      c.stroke();
      if (!j) {
        c.lineTo(w, h);
        c.lineTo(-w, h);
        c.closePath();
        c.fillStyle = surf;
        c.fill();
      }
      c.translate(0, h * 0.24);
    }
    if (!economy && !reduced.matches) {
      c.fillStyle = '#edffff';
      c.beginPath();
      for (let j = 0; j < 52; j++) {
        const x = Math.sin(j * 1.6) * w;
        c.rect(x, -h * (1.04 + 0.9 * Math.abs(Math.sin(j * 376.2 + t * 5))), 2 + (j % 3), 2 + (j % 3));
      }
      c.fill();
    }
    c.restore();
  }
  // Draw fine reef branches once, then sway the sprites independently.
  const reefs = [];
  function reef(index) {
    if (reefs[index]) return reefs[index];
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 144;
    const pen = sprite.getContext('2d');
    pen.scale(3, 3);
    pen.translate(24, 41);
    const hue = pen.createLinearGradient(0, 0, 0, -34);
    hue.addColorStop(0, '#9b1448');
    hue.addColorStop(0.42, '#ff497d');
    hue.addColorStop(0.78, '#ffb090');
    hue.addColorStop(1, '#fffee6');
    pen.lineCap = 'round';
    function branch(x, y, angle, len, width, depth, seed) {
      const px = x + Math.sin(angle) * len,
        py = y - Math.cos(angle) * len;
      const bend = Math.sin(seed) * len * 0.25;
      pen.beginPath();
      pen.moveTo(x, y);
      pen.quadraticCurveTo((x + px) * 0.5 + bend, (y + py) * 0.5, px, py);
      pen.lineWidth = width + 0.9;
      pen.strokeStyle = '#5e143cb0';
      pen.stroke();
      pen.lineWidth = width;
      pen.strokeStyle = hue;
      pen.stroke();
      pen.translate(-width * 0.22, 0);
      pen.lineWidth = width * 0.23;
      pen.strokeStyle = '#ffe9b680';
      pen.stroke();
      pen.translate(width * 0.22, 0);
      if (!depth) {
        pen.beginPath();
        pen.arc(px, py, 1.1, 0, Math.PI * 2);
        pen.fillStyle = '#ffefb0';
        pen.fill();
        return;
      }
      for (const sign of [-1, 1]) {
        branch(
          px,
          py,
          angle * 0.61 + sign * (0.5 + 0.2 * Math.sin(seed + sign)),
          len * (0.71 + 0.1 * Math.cos(seed * 2 + sign)),
          width * 0.67,
          depth - 1,
          seed * 2 + sign,
        );
      }
    }
    branch(0, 0, 0, 12, 4.6, 3, index + 1);
    for (const sign of [-1, 1]) branch(0, -4, sign * 1.21, 10, 3.2, 2, index + 4 + sign);
    return (reefs[index] = sprite);
  }
  // Haloes are separate from the markers so colours stay legible on bright paving.
  function threadSeal(x, y, r, ink) {
    c.save();
    c.translate(x, y);
    light(0, 0, r * 2.2, ink, 0.5);
    oval(0, 0, r, r, '#300e46');
    c.lineWidth = 1.6;
    oval(0, 0, r, r, ink, true);
    c.scale(r / 20, r / 20);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-21, -25, -21, 25, 0, 0);
    c.bezierCurveTo(21, -25, 21, 25, 0, 0);
    c.strokeStyle = '#ffedb4';
    c.lineWidth = 3.6;
    c.stroke();
    c.restore();
  }
  // Keep the pact symbols in screen space, just above the two selectable lanes.
  function pactIcon(x, y, r, side, progress = 0) {
    const ink = side < 0 ? '#ffc766' : '#7bfff3';
    c.save();
    c.translate(x, y);
    light(0, 0, r * 2.15, ink, 0.47);
    c.lineWidth = 1.6;
    oval(0, 0, r, r, side < 0 ? '#43180b' : '#052d46');
    oval(0, 0, r, r, ink, true);
    if (progress > 0) {
      c.beginPath();
      c.arc(0, 0, r + 4, -Math.PI / 2, Math.PI * (progress * 2 - 0.5));
      c.strokeStyle = '#fff9ce';
      c.lineWidth = 3.5;
      c.stroke();
    }
    c.scale(r / 20, r / 20);
    c.lineJoin = 'round';
    c.lineWidth = 1.4;
    c.strokeStyle = '#fff4c4';
    if (side < 0) {
      c.rotate(0.68);
      c.fillStyle = '#ffae3c';
      c.beginPath();
      c.moveTo(0, -16);
      c.lineTo(3, -9);
      c.lineTo(2.5, 6);
      c.lineTo(-2.5, 6);
      c.lineTo(-3, -9);
      c.closePath();
      c.fill();
      c.stroke();
      line(-8, 6, 8, 6, '#ffe7ac', 3);
      line(0, 6, 0, 13, '#fff5b4', 3);
      oval(0, 14, 2.4, 2.4, '#ffb251');
    } else {
      c.beginPath();
      c.moveTo(0, -13);
      c.lineTo(11, -9);
      c.quadraticCurveTo(11, 7, 0, 14);
      c.quadraticCurveTo(-11, 7, -11, -9);
      c.closePath();
      c.fillStyle = '#138991';
      c.fill();
      c.stroke();
      line(-6, -1, 6, -1, '#e1fff6', 3);
      line(0, -7, 0, 5, '#e1fff6', 3);
    }
    c.restore();
  }
  function pactField(b) {
    const t = b.pact,
      r = unit,
      py = H * 0.81,
      y = py - r * 1.65;
    c.save();
    const imminent = b.threats.some((q) => q.life < 1.1);
    for (const side of [-1, 1]) {
      if (!t && side !== b.sealSide) continue;
      const active = t?.side === side;
      const x = screenX(0.59 * side, 0.81),
        w = half(0.81) * 0.28;
      const ink = side < 0 ? '#ffbf57' : '#61ffea';
      c.globalAlpha = (imminent ? 0.43 : 1) * (t ? Math.min(1, t.life * 4) : b.sealFlash / 0.55);
      if (!t) {
        const f = 1 - b.sealFlash / 0.55;
        light(x, py, r * 2, ink, 0.4);
        c.lineWidth = 3;
        oval(x, py, w * (1 + f), r * (0.2 + 0.65 * f), ink, true);
        continue;
      }
      if (!imminent) {
        oval(x, py, w, r * 0.25, side < 0 ? '#ffaa3636' : '#68ffea36');
        c.lineWidth = active ? 3 : 1.5;
        oval(x, py, w, r * 0.25, ink, true);
        line(x, y + r * 0.32, x, py - r * 0.23, ink, 1.4);
      }
      pactIcon(x, y, r * (active ? 0.395 : 0.34), side, active ? t.held / b.sealHold : 0);
    }
    c.restore();
  }
  // This ring contracts in simulation time. The solid disc and caption stay
  // usable without motion, with the same timing window for both control modes.
  function drumIcon(x, y, r, ready) {
    c.save();
    c.translate(x, y);
    c.scale(r / 24, r / 24);
    oval(0, 0, 24, 24, ready ? '#0c5438' : '#511c17');
    c.lineWidth = 2;
    oval(0, 0, 23, 23, ready ? '#afff94' : '#ffd489', true);
    oval(0, 9, 14, 5, '#b7602e');
    c.fillStyle = '#ab4a20';
    c.fillRect(-14, -3, 28, 12);
    for (let i = -14; i < 14; i += 7) line(i, 0, i + 3, 10, '#ffc460', 1.8);
    oval(0, -3, 14, 5, '#f8d379');
    oval(0, -3, 14, 5, '#fffed3', true);
    for (const side of [-1, 1]) {
      line(side * 13, -15, side * 3, -5, '#fff5b3', 2.2);
      oval(side * 3, -5, 2.7, 2.7, '#8e2714');
    }
    c.restore();
  }
  function drumField(b) {
    const active = b.drumLife > 0,
      exact = active ? b.inTime() : b.onBeat;
    const r = unit,
      x = screenX(b.x, 0.81),
      y = H * 0.81;
    const danger = b.threats.some((q) => q.life < 1.1);
    c.save();
    c.globalAlpha = danger ? 0.32 : 1;
    const ink = exact ? '#adff8d' : '#ffd28d';
    if (active) {
      const size = reduced.matches ? 1.33 : 0.35 + 0.65 * b.drumLife;
      c.lineWidth = 4;
      oval(x, y, r, r * 0.44, '#341728c0', true);
      c.lineWidth = 1.6;
      oval(x, y, r, r * 0.44, ink, true);
      if (!reduced.matches) {
        c.lineWidth = exact ? 4 : 2.5;
        oval(x, y, r * size, r * 0.44 * size, '#fffdf1', true);
      }
      if (!danger) {
        light(x, y - 1.6 * r, 0.79 * r, ink, exact ? 0.85 : 0.22);
        drumIcon(x, y - 1.6 * r, r * 0.365, exact);
      }
    } else {
      const k = b.drumFlash * 2;
      c.globalAlpha *= k;
      const radius = r * (1 + (reduced.matches ? 0 : (1 - k) * 2.65));
      c.lineWidth = 3;
      oval(x, y, radius, radius * 0.45, ink, true);
      if (exact) oval(x, y, radius * 0.84, radius * 0.38, '#fff3af', true);
    }
    c.restore();
  }

  // Draw the spell under units, gates and threat markers. Only the visual
  // oscillation is tied to elapsed time. The hit pulse comes from the battle.
  let bellShape, comb;
  function chimeField(b) {
    bellShape ??= new Path2D(
      'M-16 10 Q-11 5 -11 -3 Q-11 -15 0 -15 Q11 -15 11 -3 Q11 5 16 10 L16 12 L-16 12 Z',
    );

    const t = reduced.matches ? 0 : b.time,
      u = unit,
      y = 0.826 * H;
    const r = half(0.826) * 0.16;
    c.save();
    if (b.chimeFlash > 0) {
      const f = 1 - b.chimeFlash / 0.44,
        x = screenX(b.chimeX, 0.826);
      light(x, y - u * 0.49, u * (1.3 + f), '#64ffee', 0.6 * (1 - f));
      if (!reduced.matches) {
        c.globalAlpha = 1 - f;
        c.lineWidth = 2;
        for (let j = 1; j <= 3; j++)
          oval(x, y, r * (0.5 + j * f), u * (0.12 + j * 0.12 * f), '#ffed94', true);
        c.globalAlpha = 1;
      }
    }
    if (b.chimeLife > 0) {
      for (const side of [-1, 1]) {
        if (b.chimeMask & (side < 0 ? 1 : 2)) continue;
        const x = screenX(0.61 * side, 0.826);
        const ink = b.chimeMask ? '#ffcd49' : '#6dffdb';
        c.lineWidth = 2;
        oval(x, y, r, u * 0.18, '#061929cf');
        oval(x, y, r, u * 0.18, ink, true);
        const top = y - u * 0.96;
        const scale = Math.max(0.56, Math.min(1.03, u / 62));
        c.save();
        c.translate(x, top);
        c.scale(scale, scale);
        light(0, 0, 45, ink, 0.5);
        oval(0, 0, 22, 22, '#171725f5');
        c.strokeStyle = ink;
        c.lineWidth = 3.1;
        c.beginPath();
        c.arc(0, 0, 22, -Math.PI / 2, Math.PI * ((2 * b.chimeLife) / b.chimeDuration - 0.5));
        c.stroke();
        c.rotate(Math.sin(7 * t) * 0.21);
        oval(0, 14, 3, 3, '#fff8b6');
        c.fillStyle = '#ffae37';
        c.fill(bellShape);
        c.strokeStyle = '#ffea89';
        c.lineWidth = 1.6;
        c.stroke(bellShape);
        line(-9, 6, 9, 6, '#a94e12', 2);
        line(-5, -6, -6, 1, '#ffffe0', 3);
        if (b.chimeMask) starGem(14, -15, 6, '#ffffff');
        c.restore();
      }
    }
    c.restore();
  }
  // Labels sit above the contact circles, leaving the enemy warnings visible.
  const glassColors = ['#45fff0', '#ffcc57', '#ed78ff'];
  const glassNames = ['+2', '+20%', '+30'];
  // Compact cut gems stay legible on both bright and dark paving.
  function facetField(b) {
    const t = reduced.matches ? 0 : b.time,
      u = unit,
      // A cast can leave a gem and its reward directly above the hero.
      // Keep every lane clear of the squad count and armour on short screens.
      y = Math.min(0.745 * H, squadLabelY() - Math.max(13, squadLabelSize()) - 0.62 * u);
    c.save();
    if (b.facetFlash) {
      const f = 1 - b.facetFlash / 0.72;
      c.globalAlpha = 1 - f;
      for (let j = 0; j < 3; j++) {
        const d = 0.79 - (reduced.matches ? 0.32 : f * 0.74) + j * 0.032;
        const radius = half(d);
        c.beginPath();
        c.moveTo(W / 2 - radius, d * H);
        c.quadraticCurveTo(W / 2, (d - 0.13) * H, W / 2 + radius, d * H);
        c.lineWidth = u * 0.061;
        c.strokeStyle = glassColors[j];
        c.stroke();
        for (let i = -3; i <= 3; i++)
          starGem(screenX(i * 0.3, d), H * (d - 0.065 * (1 - (i * i) / 9)), u * 0.098, glassColors[j]);
      }
    } else {
      for (let j = 0; j < 3; j++) {
        const x = screenX((j - 1) * 0.64, 0.82),
          ink = glassColors[j],
          taken = b.facetMask & (1 << j);
        if (taken) {
          starGem(x, y, u * 0.09, ink);
          continue;
        }
        const fy = y - u * (0.32 + 0.045 * Math.sin(t * 5 + j));
        c.save();
        oval(x, y + u * 0.36, u * 0.42, u * 0.12, '#071323cb');
        c.lineWidth = 1.8;
        oval(x, y + u * 0.36, u * 0.42, u * 0.12, ink, true);
        line(x, fy, x, y + u * 0.35, ink, 1.3);
        light(x, fy, u * 0.78, ink, 0.52);
        c.translate(x, fy);
        oval(0, 0, u * 0.31, u * 0.31, '#151430ea');
        c.lineWidth = 2;
        c.strokeStyle = ink;
        c.beginPath();
        c.arc(0, 0, u * 0.32, -Math.PI / 2, (2 * Math.PI * b.facetLife) / b.facetDuration - Math.PI / 2);
        c.stroke();
        facet(u * 0.244, ink);
        starGem(u * 0.14, -u * 0.14, u * 0.056, ink);
        caption(glassNames[j], 0, u * 0.47, Math.max(14, u * 0.235), u * 0.85);
        c.restore();
      }
    }
    c.restore();
  }
  // Same projected X and pickup width as the simulation. The gold progress bar
  // is accumulated time, independent of decorative particle density.
  function windField(b) {
    const u = unit,
      still = reduced.matches,
      t = still ? 0 : b.time;
    c.save();
    c.lineCap = 'round';
    if (b.gustLife > 0) {
      const x = screenX(b.gustX, 0.82),
        y = 0.785 * H,
        r = half(0.82) * 0.19,
        d = b.gustDir;
      const inside = Math.abs(b.x - b.gustX) <= 0.19;
      light(x, y, r * 1.65, '#17ffe2', inside ? 0.78 : 0.42);
      c.fillStyle = '#073941a8';
      c.beginPath();
      c.roundRect(x - r, y - u * 0.23, r * 2, u * 0.46, u * 0.22);
      c.fill();
      c.lineWidth = u * 0.038;
      c.strokeStyle = '#7ffff4';
      c.stroke();
      for (let j = -1; j < 2; j++) {
        const a = x + d * (j * r * 0.48 + Math.sin(t * 7) * u * 0.064);
        line(a - d * u * 0.06, y - u * 0.108, a + d * u * 0.037, y, '#efffff', u * 0.045);
        line(a - d * u * 0.06, y + u * 0.108, a + d * u * 0.037, y, '#efffff', u * 0.045);
      }
      const top = y - u * 0.41;
      line(x - r, top, x + r, top, '#092336', u * 0.08);
      line(x - r, top, x - r + 2 * r * Math.min(1, b.gustHeld / b.gustNeed), top, '#ffec82', u * 0.052);
      if (!still)
        for (let j = 0; j < 7; j++) {
          const f = (t * 1.5 + j * 0.347) % 1,
            q = x + d * (f * 2 - 1) * r * 1.45,
            yy = y - u * (0.56 + 0.07 * (j % 3));
          c.globalAlpha = Math.sin(f * Math.PI) * 0.82;
          c.strokeStyle = '#a9fff5';
          c.lineWidth = 0.017 * u;
          c.beginPath();
          c.moveTo(q - d * 0.27 * u, yy);
          c.quadraticCurveTo(q, yy - u * 0.1, q + d * u * 0.17, yy);
          c.stroke();
        }
    } else {
      const px = screenX(b.x, 0.82);
      c.globalAlpha = Math.min(1, b.tailwind * 2);
      for (const q of [-1, 1])
        for (let i = 0; i < 3; i++) {
          const x = px + q * u * (0.39 + i * 0.088),
            y = H * 0.81 + u * i * 0.097;
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(
            x + q * 0.22 * u,
            y + 0.036 * u,
            x + q * 0.44 * u,
            y - u * (0.3 + 0.06 * Math.sin(t * 9)),
          );
          c.quadraticCurveTo(x + q * 0.18 * u, y - 0.08 * u, x, y - u * 0.09);
          c.closePath();
          c.fillStyle = i === 0 ? '#fff5b8' : '#87ffed';
          c.fill();
        }
    }
    c.restore();
  }
  // Feather and halo share an anchor. Keep the pickup radius tied to the
  // simulation even when motion and particles are disabled.
  // Immutable feather outlines are shared by the pickup, the
  // twelve-feather burst and both wings. Reuse paths at any scale or DPI.
  let vane, shaft, barbs;
  function quill(x, y, s, a, col) {
    if (!vane) {
      vane = new Path2D('M0 .35 C-.48 .02 -.11 -.46 .17 -.56 Q.32 -.1 .13 .06 L.19 .035 Q.18 .24 0 .35');
      shaft = new Path2D('M-.06 .53 Q.03 -.21 .16 -.51');
      barbs = new Path2D();
      for (let i = 0; i < 4; i++) {
        const py = 0.23 - i * 0.108;
        barbs.moveTo(0.014 + i * 0.014, py);
        barbs.lineTo(-0.132 + i * 0.006, py - 0.12);
      }
    }
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.scale(s, s);
    c.fillStyle = col;
    c.fill(vane);
    c.strokeStyle = '#ffffdb';
    c.lineWidth = 0.032;
    c.stroke(shaft);
    c.strokeStyle = '#fff6b8';
    c.lineWidth = 0.027;
    c.stroke(barbs);
    c.restore();
  }
  function plumeField(b) {
    const u = unit,
      t = reduced.matches ? 0 : b.time,
      y = H * 0.75,
      mid = screenX(0, 0.82);
    c.save();
    c.lineCap = 'round';
    if (b.plumeLife > 0 || b.carry > 0) {
      const carrying = b.carry > 0,
        x = screenX(carrying ? b.x : b.plumeX, 0.82);
      const r = u * 0.36,
        fill = carrying ? b.carry / b.plumeDelay : b.plumeLife / 2.4;
      if (carrying) {
        const w = half(0.82) * 0.2;
        light(mid, y, w * 1.35, '#30f2f4', 0.66);
        oval(mid, y, w, 0.29 * u, '#08243edb');
        c.lineWidth = 0.026 * u;
        oval(mid, y, w, 0.29 * u, '#7affff', true);
        caption('Щит', mid, y, 0.26 * u, w * 1.6);
        for (let i = 1; i <= 3; i++)
          starGem(x + (mid - x) * i * 0.25, y - Math.sin(i * 0.785) * 0.14 * u, 0.065 * u, '#97ffea');
      } else {
        const w = half(0.82) * 0.19;
        oval(x, y + u * 0.32, w, 0.1 * u, '#29132bba');
        c.lineWidth = 0.025 * u;
        oval(x, y + u * 0.32, w, 0.1 * u, '#ffec85', true);
      }
      light(x, y, u * 0.84, '#ff9b1c', 0.75);
      oval(x, y, r, r, '#37170dde');
      c.beginPath();
      c.arc(x, y, r, -Math.PI / 2, Math.PI * (2 * fill - 0.5));
      c.strokeStyle = '#ffec87';
      c.lineWidth = 0.044 * u;
      c.stroke();
      quill(x, y + 0.028 * u * Math.sin(t * 7), 0.55 * u, 0.38 + 0.1 * Math.sin(t * 5), '#ffb429');
    } else {
      const k = b.plumeFlash / 0.72,
        ward = b.plumeWard;
      c.globalAlpha = Math.min(1, k * 2);
      const x = ward ? mid : screenX(b.x, 0.82);
      const p = reduced.matches ? 0.5 : 1 - k;
      light(x, y, u * 1.65, ward ? '#44fff2' : '#ff7519', 0.84 * k);
      for (let j = 0; j < 12; j++) {
        const a = (j - 5.5) * 0.24;
        quill(
          x + Math.sin(a) * u * (0.65 + p * 2.35),
          y - Math.cos(a) * u * (0.82 + p * 1.8),
          u * 0.62,
          a,
          ward ? '#6bfdfb' : '#ff8122',
        );
      }
    }
    c.restore();
  }
  // Share the leaf silhouettes across heroes and the movement exercise.
  let leafBlade, leafVeins;
  function mapleLeaf(x, y, r, angle, col) {
    if (!leafBlade) {
      leafBlade = new Path2D(
        'M0 .52 L-.07 .2 L-.45 .24 L-.35 .1 L-.56 -.16 L-.23 -.12 L-.27 -.34 L-.11 -.27 L0 -.63 L.11 -.27 L.27 -.34 L.23 -.12 L.56 -.16 L.35 .1 L.45 .24 L.07 .2 Z',
      );
      leafVeins = new Path2D('M0 .42 L0 -.46 M0 .12 L-.37 -.06 M0 .12 L.37 -.06');
    }
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(r, r);
    c.fillStyle = col;
    c.fill(leafBlade);
    c.strokeStyle = '#fff4a8';
    c.lineWidth = 0.043;
    c.stroke(leafVeins);
    c.restore();
  }
  function seedField(b) {
    const u = unit,
      x = screenX(b.seedX, 0.81),
      y = H * 0.685,
      t = reduced.matches ? 0 : b.time;
    const planted = b.planted,
      glow = b.seedFlash / 0.8,
      ink = planted ? '#ffd24a' : '#5cffad';
    c.save();
    c.lineCap = 'round';
    if (b.seedLife > 0) {
      light(x, y, 0.76 * u, ink, 0.45);
      oval(x, y, 0.38 * u, 0.38 * u, '#052521e6');
      c.lineWidth = 0.042 * u;
      oval(x, y, 0.38 * u, 0.38 * u, '#d7f4ce66', true);
      c.strokeStyle = ink;
      c.beginPath();
      c.arc(
        x,
        y,
        0.38 * u,
        -Math.PI / 2,
        Math.PI * (2 * (planted ? b.seedLife / 3.5 : b.seedCharge / b.seedHold) - 0.5),
      );
      c.stroke();
      mapleLeaf(x, y, 0.46 * u, 0.2 * Math.sin(t * 5), ink);
      if (planted)
        for (const d of [-1, 1]) {
          if (Math.abs(b.seedX + d * 0.38) > 0.86) continue;
          const goal = screenX(b.seedX + d * 0.38, 0.81);
          for (let i = 1; i <= 3; i++) {
            const px = x + (goal - x) * (0.38 + 0.2 * i);
            c.globalAlpha = 0.72 + 0.27 * Math.sin(6 * t - i);
            line(px - 0.1 * u * d, y - 0.105 * u, px, y, ink, 0.043 * u);
            line(px - 0.1 * u * d, y + 0.105 * u, px, y, ink, 0.043 * u);
          }
        }
    } else {
      c.globalAlpha = Math.min(1, glow * 2);
      for (let j = 0; j < 7; j++) {
        const end = screenX(b.seedX + (j - 3) * 0.125, 0.34),
          top = H * (0.31 + 0.054 * (j % 3)),
          f = reduced.matches ? 1 : 1 - glow ** 3;
        const tx = x + (end - x) * f,
          ty = y + (top - y) * f;
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x + (j - 3) * 0.8 * u, y - u, tx + (j % 2 ? 1 : -1) * u, ty + u, tx, ty);
        c.strokeStyle = '#174934';
        c.lineWidth = 0.083 * u;
        c.stroke();
        c.strokeStyle = '#8eff9e';
        c.lineWidth = 0.03 * u;
        c.stroke();
        mapleLeaf(tx, ty, 0.31 * u, j, '#6fed99');
      }
    }
    c.restore();
  }
  // Paper folds share a hinge. The two planes meet at the spine even while turning.
  function crane(x, y, r, heading, t) {
    c.save();
    c.translate(x, y);
    c.scale(heading * r, r);
    c.lineJoin = 'round';
    c.lineWidth = 0.024;
    c.strokeStyle = '#ad5917';
    function fold(ax, ay, bx, by, cx, cy, ink) {
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(bx, by);
      c.lineTo(cx, cy);
      c.closePath();
      c.fillStyle = ink;
      c.fill();
      c.stroke();
    }
    const flap = 0.68 + 0.28 * Math.sin(t * 7);
    fold(-0.28, 0.08, -0.98, -0.38, 0.05, 0.22, '#fff2bf');
    fold(-0.26, 0.05, -0.62, -flap, 0.25, 0.04, '#ffb835');
    fold(-0.35, 0.04, 0.5, -0.05, -0.11, 0.36, '#ffdf84');
    fold(0.24, 0.08, 0.54, -0.58, 0.65, -0.48, '#fff7dd');
    fold(0.54, -0.58, 0.65, -0.44, 0.95, -0.41, '#ed5c32');
    fold(-0.24, 0.08, -0.45, flap, 0.23, 0.02, '#fffefa');
    fold(-0.09, 0.14, -0.45, flap, -0.26, 0.03, '#ffcd79');
    c.restore();
  }
  function craneField(b) {
    const t = reduced.matches ? 0 : b.time,
      u = unit,
      y = H * 0.75,
      side = b.craneSide,
      x = screenX(b.craneX, 0.82),
      f = b.craneFlash * 2;
    const quiet = economy || reduced.matches;
    c.save();
    c.lineCap = 'round';
    if (b.craneLife > 0) {
      const urgent = b.threats.some((q) => q.life < 1.1);
      if (urgent) c.globalAlpha = 0.4;
      const ink = b.craneLife < 1.1 ? '#ff9b53' : '#ffdf61';
      if (!urgent) {
        for (let i = 0; i < 2; i++) {
          const a = screenX((1 - i) * side * 0.6, 0.82),
            z = screenX(-i * side * 0.6, 0.82);
          line(a, y, z, y, i < b.craneStep ? '#83ffcea0' : '#ffdb7059', 0.04 * u);
          const mid = (a + z) * 0.5;
          for (let d = -1; d <= 1; d += 2)
            line(mid + side * u * 0.07, y + u * 0.06 * d, mid - side * u * 0.03, y, '#fff1c4', 0.03 * u);
        }
      }
      for (let j = 0; j < 3; j++) {
        const px = screenX((1 - j) * side * 0.6, 0.82),
          hit = j < b.craneStep;
        if (j === b.craneStep) continue;
        oval(px, y, 0.17 * u, 0.17 * u, '#071726de');
        c.lineWidth = 0.027 * u;
        oval(px, y, 0.17 * u, 0.17 * u, hit ? '#66ffa3' : '#ffcf85', true);
        if (hit) starGem(px, y, 0.09 * u, '#71ffd9');
        else caption(j + 1, px, y, 0.2 * u, 0.26 * u);
      }
      light(x, y, 0.94 * u, ink, 0.56);
      oval(x, y, 0.39 * u, 0.39 * u, '#25151ae6');
      c.beginPath();
      c.arc(x, y, 0.4 * u, -Math.PI / 2, Math.PI * ((2 * b.craneLife) / b.craneDuration - 0.5));
      c.strokeStyle = ink;
      c.lineWidth = 0.051 * u;
      c.stroke();
      crane(x, y + u * 0.014, 0.35 * u, -side, t);
      c.lineWidth = 0.03 * u;
      oval(x, 0.82 * H, 0.21 * half(0.82), 0.12 * u, ink, true);
    }
    if (f > 0 && b.craneStep === 3) {
      c.globalAlpha = Math.min(1, f * 3);
      for (let j = -2; j <= 2; j++) {
        if (quiet && Math.abs(j) > 1) continue;
        const cy = H * (quiet ? 0.55 : 0.28 + 0.5 * f + 0.04 * Math.abs(j)),
          cx = screenX(j * 0.32, cy / H);
        light(cx, cy, 0.82 * u, '#ffae22', 0.74);
        crane(cx, cy, 0.45 * u, j < 0 ? -1 : 1, t + j);
      }
    }
    c.restore();
  }
  // Paint the envelope and rigging once. The hull, targeting lane and
  // impact share one simulation coordinate, even after a resume or resize.
  let dirigible;
  function balloon() {
    if (dirigible) return dirigible;
    const a = (dirigible = document.createElement('canvas'));
    a.width = 312;
    a.height = 182;
    const q = a.getContext('2d');
    q.translate(151, 70);
    const gradient = q.createLinearGradient(0, -58, 0, 58);
    for (const [p, col] of [
      [0, '#ffec9a'],
      [0.22, '#ff7140'],
      [0.52, '#ba3025'],
      [0.8, '#741626'],
      [1, '#231834'],
    ])
      gradient.addColorStop(p, col);
    q.lineJoin = 'round';
    const ink = (path, fill, stroke = '#ffda79', w = 3) => {
      const shape = new Path2D(path);
      if (fill) {
        q.fillStyle = fill;
        q.fill(shape);
      }
      q.strokeStyle = stroke;
      q.lineWidth = w;
      q.stroke(shape);
    };
    q.shadowColor = '#220a13';
    q.shadowBlur = 6;
    ink('M-80 -14L-142 -62L-125 -12L-149 2L-125 9L-138 50L-76 21Z', '#41203b');
    for (const x of [-84, -39, 36, 81]) ink('M' + x + ' 21L' + x * 0.62 + ' 77', null, '#e1b065', 4);
    ink('M-113 0C-84 -76 86 -87 146 -1C98 68 -64 82 -113 0Z', gradient);
    q.shadowBlur = 0;
    for (const x of [-65, -18, 32, 79]) {
      const h = 57 - Math.abs(x - 12) * 0.18;
      ink('M' + x + ' ' + -h + 'q-28 ' + h + ' 0 ' + h * 1.86, null, '#faca61', 4);
    }
    ink('M-112 0Q15 -30 144 -1Q20 21 -112 0Z', '#293854');
    ink('M15 -36L26 -19L47 -8L24 2L15 25L4 2L-19 -9L3 -19Z', '#ffe693');
    ink('M15 -23L28 -9L15 8L2 -9Z', '#7fe5e6');
    ink('M-86 63Q-45 78 90 59L59 94L-42 97L-71 85Z', '#462738');
    ink('M-62 78L68 76', null, '#b97542', 5);
    for (let i = -38; i <= 52; i += 18) {
      q.fillStyle = '#ffec91';
      q.fillRect(i, 81, 8, 7);
    }
    return a;
  }
  // Propeller and exhaust share a single cached pose. More powerful
  // formations add gold vanes without changing range or flight speed.
  const engines = [];
  function engine(tier, phase) {
    const key = tier * 4 + phase;
    if (engines[key]) return engines[key];
    const art = (engines[key] = document.createElement('canvas'));
    art.width = 192;
    art.height = 100;
    const q = art.getContext('2d');
    q.translate(142, 50);
    q.drawImage(haloTexture('#ff9522'), -110, -50, 125, 100);
    q.lineJoin = 'round';
    for (let j = 0; j <= tier; j++) {
      const length = 88 + 10 * tier - 6 * phase - j * 9;
      const y = (j - tier / 2) * 11;
      q.beginPath();
      q.moveTo(-14, y - 6);
      q.quadraticCurveTo(-52, y, -length, y + (j % 2 ? 3 : -3));
      q.lineTo(-14, y + 6);
      q.fillStyle = j % 2 ? '#fff1aa' : '#ff8727';
      q.fill();
    }
    q.rotate(phase * Math.PI / 4);
    q.strokeStyle = '#6f341c';
    q.fillStyle = '#ffdc87';
    q.lineWidth = 4;
    const blade = new Path2D('M0 0 Q-16 -23 2 -45 Q14 -31 0 0 Q16 23 -2 45 Q-14 31 0 0 Z');
    q.stroke(blade);
    q.fill(blade);
    q.fillStyle = '#ecffff';
    q.fillRect(-6, -6, 12, 12);
    return art;
  }
  const salvoTargets = [];
  let supplies, supplyCount = 0, salvoSize = 0;
  function cargoArt() {
    if (supplies) return supplies;
    const art = (supplies = document.createElement('canvas'));
    art.width = 160;
    art.height = 184;
    const q = art.getContext('2d');
    q.translate(80, 86);
    q.lineJoin = 'round';
    const paint = (path, fill, ink, width = 4) => {
      const outline = new Path2D(path);
      q.strokeStyle = ink;
      q.lineWidth = width;
      if (fill) {
        q.fillStyle = fill;
        q.fill(outline);
      }
      q.stroke(outline);
    };
    paint('M-65 -26 L-27 21 M65 -26 L27 21 M-22 -26 L-8 20 M22 -26 L8 20', null, '#ffe193', 3);
    const silk = q.createLinearGradient(0, -74, 0, -21);
    silk.addColorStop(0, '#c6ffff');
    silk.addColorStop(1, '#188da9');
    paint('M-68 -22 C-65 -98 65 -98 68 -22 Q46 -35 24 -22 Q0 -37 -24 -22 Q-46 -35 -68 -22 Z', silk, '#ffe294');
    paint('M-24 -22 Q-21 -69 0 -79 Q21 -69 24 -22 Q0 -37 -24 -22 Z', '#075073', '#ffe294');
    paint('M-43 12 H43 V70 L0 90 L-43 70 Z', '#0b2643', '#ffe39c', 6);
    paint('M-32 58 L0 73 L32 58 M-32 45 L0 60 L32 45', null, '#86f7ff', 5);
    return art;
  }
  function airshipField(b, tier) {
    const u = unit,
      x = b.airX,
      r = b.airRadius,
      low = economy || reduced.matches;
    const flying = b.airLife > 0,
      f = b.airFlash / 0.7;
    const y = 0.31,
      shipX = screenX(x, y),
      shipY = H * y - (low ? 0 : Math.sin(b.time * 3) * u * 0.046);
    c.save();
    if (flying || b.airFired) {
      // Combat tests lateral distance at every depth, including enemies
      // just entering the bridge. Clip the projected edges to the bridge.
      const left = Math.max(-1, x - r), right = Math.min(1, x + r);
      const bend = Math.min(0.8, (0.491 / zoom - 0.087) / 0.337);
      c.beginPath();
      c.moveTo(screenX(left, 0), 0);
      c.lineTo(screenX(right, 0), 0);
      c.lineTo(screenX(right, bend), H * bend);
      c.lineTo(screenX(right, 0.8), H * 0.8);
      c.lineTo(screenX(left, 0.8), H * 0.8);
      c.lineTo(screenX(left, bend), H * bend);
      c.closePath();
      c.globalAlpha = flying ? 1 : f;
      c.fillStyle = flying ? '#ffc75922' : b.airHits ? '#ff922470' : '#ffcf7e24';
      c.fill();
      c.lineWidth = Math.max(1.3, u * 0.03);
      c.strokeStyle = flying ? '#ffde87c2' : '#ffdb72';
      if (flying) c.setLineDash([u * 0.14, u * 0.1]);
      c.stroke();
      c.setLineDash([]);
      let count = b.airHits;
      if (flying) {
        count = 0;
        for (const foe of b.units) {
          if (foe.hp > 0 && Math.abs(foe.x - x) <= r) count++;
        }
        c.save();
        c.translate(shipX, shipY);
        c.scale(b.airDirection, 1);
        const size = u * 1.54;
        const phase = low ? 0 : Math.floor(b.time * 18) % 4;
        c.drawImage(engine(tier, phase), -size * 0.76, -size * 0.21, size * 0.48, size * 0.42);
        c.drawImage(balloon(), -size * 0.5, -size * 0.29, size, size * 0.583);
        c.restore();
      } else if (count > 0 && salvoSize) {
        const radius = u * (low ? 0.43 : 0.72 - 0.46 * f);
        const spark = haloTexture('#ff9522');
        c.beginPath();
        for (let i = 0; i < (low ? Math.min(3, salvoSize) : salvoSize); i++) {
          const aim = salvoTargets[i];
          const px = screenX(aim.x, aim.y), py = hitY(aim);
          c.moveTo(shipX, shipY);
          c.lineTo(px, py);
          c.drawImage(spark, px - radius, py - radius, radius * 2, radius * 2);
        }
        c.strokeStyle = '#ffeb9e';
        c.lineWidth = u * (low ? 0.04 : f * 0.07);
        c.stroke();
      }
      // An airborne crosshair reports live targets, then the actual hit count.
      // Keep it upright when the ship changes direction.
      const d = Math.max(10, u * 0.235), cy = shipY + u * 0.54;
      const ink = count ? '#9affdc' : '#efc080';
      c.lineWidth = 2;
      oval(shipX, cy, d, d, '#0b1c2cf0');
      oval(shipX, cy, d, d, ink, true);
      c.strokeStyle = ink;
      c.beginPath();
      for (let i = -1; i <= 1; i += 2) {
        c.moveTo(shipX + i * d * 0.88, cy);
        c.lineTo(shipX + i * d * 1.4, cy);
        c.moveTo(shipX, cy + i * d * 0.88);
        c.lineTo(shipX, cy + i * d * 1.4);
      }
      c.stroke();
      caption(count, shipX, cy, d * 1.18, d * 1.6);
    } else {
      // Supply arrives on timeout. Display the amount granted, never the
      // player's current plate balance (which may already have changed).
      const px = screenX(b.x, 0.807);
      const py = H * 0.807 - (low ? 2.2 : 1.2 + 2.25 * f) * u;
      const w = Math.max(43, u * 1.07);
      c.globalAlpha = Math.min(1, 3 * f);
      c.drawImage(cargoArt(), px - w / 2, py - w * 0.54, w, w * 1.15);
      if (supplyCount) caption('+' + supplyCount, px, py + w * 0.2, w * 0.3, w * 0.55);
    }
    c.restore();
  }
  function archipelagoField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const u = unit,
      h = b.hero,
      col = World.heroes[h][7],
      low = economy || reduced.matches;
    const phase = low ? 0 : b.time,
      f = b.spellFlash / 0.62;
    c.save();
    c.lineCap = 'round';
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    if (h === 116) {
      const cross = b.sigilWidth * b.sigilX < 0;
      for (const dx of cross ? [b.sigilX, b.sigilWidth] : [b.sigilX]) {
        const py = H * 0.52,
          px = screenX(dx, 0.52);
        for (let j = 0; j < 3; j++) {
          const rad = u * (0.4 + (1 - f) * 0.52 + j * 0.12);
          c.beginPath();
          const a = phase * 4 + j * 2;
          c.arc(px, py, rad, a, a + 3.3);
          c.strokeStyle = j % 2 ? col : '#ffdc74';
          c.lineWidth = u * (0.018 + f * 0.045);
          c.stroke();
          light(px + Math.cos(a) * rad, py + Math.sin(a) * rad, u * 0.39, '#ff6428');
        }
        if (f > 0.05) light(px, py, u * 0.96, '#ff9636', f);
      }
    } else if (h === 117) {
      const y = H * 0.59,
        a = screenX(b.sigilX, 0.59),
        z = screenX(b.x, 0.59);
      c.setLineDash([0.1 * u, 0.065 * u]);
      line(a, y, z, y, '#bfffee', 0.068 * u);
      c.setLineDash([]);
      for (const px of [a, z]) {
        light(px, y, u * 0.9, col, 0.54);
        tile('airship', 9, px, y + 0.38 * u, u * 0.87);
        for (let j = 0; j < 2; j++) {
          c.lineWidth = u * 0.035;
          oval(
            px,
            y + u * 0.36,
            u * (0.5 + f * 0.45 + j * 0.24),
            u * (0.16 + f * 0.13 + j * 0.07),
            '#8affec',
            true,
          );
        }
      }
    } else if (h === 118) {
      const base = b.spellHits ? b.sigilX : b.x;
      for (let j = -1; j <= 1; j++) {
        const bolt = new Path2D();
        for (let i = 0; i <= 12; i++) {
          const z = 0.18 + i * 0.043,
            dx = j * z * 0.44 + Math.sin(i * 33 + Math.floor(phase * 12) * 7 + j * 3) * 0.07;
          bolt.lineTo(screenX(base + dx, z), z * H);
        }
        c.strokeStyle = '#a152ffab';
        c.lineWidth = u * (0.036 + f * 0.064);
        c.stroke(bolt);
        c.strokeStyle = '#fff3ff';
        c.lineWidth = u * 0.025;
        c.stroke(bolt);
      }
      if (b.sigilWidth >= 6)
        for (let j = -1; j <= 1; j++) light(screenX(j * 0.62, 0.58), H * 0.58, u, col, f);
    } else {
      const next = b.spellLife ? b.orbitX() : b.sigilWidth;
      for (const side of [-1, 1]) {
        const x = screenX(next * side, 0.61),
          y = 0.61 * H;
        c.lineWidth = u * 0.024;
        oval(x, y, u * 0.61, u * 0.25, '#ffc252b3', true);
        line(x, y, screenX(next * side, 0.82), H * 0.82, '#ffdd8899', u * 0.04);
        oval(screenX(next * side, 0.82), H * 0.82, half(0.82) * 0.23, 0.09 * u, '#ffe79d', true);
        light(x, y, u * (0.64 + 0.43 * f), col);
        c.save();
        c.translate(x, y);
        c.rotate(phase * side * 1.7);
        c.beginPath();
        for (let i = 0; i < 16; i++) {
          const rad = u * (i % 2 ? 0.13 : i % 4 ? 0.29 : 0.48);
          c.lineTo(Math.cos((i * Math.PI) / 8) * rad, Math.sin((i * Math.PI) / 8) * rad);
        }
        c.fillStyle = '#fffbd6';
        c.fill();
        c.restore();
      }
    }
    c.restore();
  }
  function paperField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const h = b.hero,
      u = unit,
      t = reduced.matches ? 0 : b.time,
      f = b.spellFlash / 0.62,
      ink = World.heroes[h][7],
      y = H * 0.535,
      x = screenX(b.x, 0.535),
      low = economy || reduced.matches;
    c.save();
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    c.lineCap = 'round';
    if (h === 112) {
      // Lacquered fan: pivot follows the player, width matches the previous sweep.
      const sweep = b.sigilWidth > 0.4 ? 0.45 : 0.31,
        r = u * (1.9 + f * 0.45);
      c.translate(x, H * 0.67);
      c.rotate(0.12 * Math.sin(t * 6));
      light(0, -r * 0.7, r * 1.25, ink, 0.51);
      for (let i = 0; i < 10; i++) {
        const a = Math.PI * (-0.5 + sweep * (i * 0.2 - 1)),
          z = a + 0.2 * sweep * Math.PI;
        c.beginPath();
        c.arc(0, 0, r, a, z);
        c.arc(0, 0, r * 0.44, z, a, true);
        c.closePath();
        c.fillStyle = i % 2 ? '#bc1735dd' : '#ff593ec7';
        c.fill();
        line(0, 0, r * Math.cos(a), r * Math.sin(a), '#ffd690', 0.025 * u);
        if (!low && i % 2 === 0)
          starGem(Math.cos(z) * r * 0.85, Math.sin(z) * r * 0.85, 0.066 * u, '#ffab5e');
      }
      c.beginPath();
      c.arc(0, 0, r, Math.PI * (-0.5 - sweep), Math.PI * (-0.5 + sweep));
      c.strokeStyle = '#fff4c4';
      c.lineWidth = 0.05 * u;
      c.stroke();
      starGem(0, 0, 0.18 * u, ink);
    } else if (h === 113) {
      for (let j = -1; j <= 1; j++) {
        const px = screenX(j * 0.6, 0.535),
          live = b.bambooMask & (1 << (j + 1));
        c.lineWidth = 0.025 * u;
        oval(px, y + 0.55 * u, u * 0.76, 0.2 * u, live ? '#76ffc5' : '#e5ffe893', true);
        if (!live) continue;
        light(px, y, u * 1.5, ink, 0.49);
        for (let i = -1; i <= 1; i++) {
          const a = px + i * u * 0.29,
            base = y + 0.55 * u,
            len = (0.49 + 0.08 * f - 0.09 * Math.abs(i)) * u;
          for (let k = 0; k < 4; k++) {
            const by = base - len * k,
              dir = (i + k) % 2 ? -1 : 1;
            line(a, by, a, by - len + 0.022 * u, '#135d4d', 0.13 * u);
            line(a - 0.03 * u, by, a - 0.03 * u, by - len + 0.022 * u, ink, 0.033 * u);
            line(a - 0.08 * u, by, a + 0.08 * u, by, '#fff9a6', 0.035 * u);
            if (!low || k > 1) {
              c.beginPath();
              c.ellipse(
                a + dir * 0.17 * u,
                by - len * 0.85,
                u * 0.23,
                u * 0.057,
                -dir * 0.61,
                0,
                Math.PI * 2,
              );
              c.fillStyle = k % 2 ? '#91f879' : '#fff79d';
              c.fill();
            }
          }
        }
      }
    } else if (h === 114) {
      const inner = b.spellHits % 2 === 0;
      for (let j = -1; j <= 1; j++) {
        const active = inner === (j === 0),
          px = screenX(j * 0.67, 0.535),
          r = u * (active ? 0.51 : 0.33 + 0.18 * f);
        if (!active && !f) continue;
        light(px, y, r * 3.1, ink, active ? 0.68 : 0.48 * f);
        c.beginPath();
        c.arc(px, y, r, -1.23, 1.23, true);
        c.bezierCurveTo(
          px - r * 0.71,
          y + 0.58 * r,
          px - r * 0.71,
          y - 0.58 * r,
          px + 0.33 * r,
          y - 0.94 * r,
        );
        c.fillStyle = active ? '#fffbd6' : '#ce86ff';
        c.fill();
        starGem(px + 0.32 * r, y, 0.25 * r, ink);
        if (active) {
          c.lineWidth = 0.03 * u;
          oval(px, H * 0.7, half(0.7) * 0.32, 0.19 * u, '#e1bdff', true);
        }
      }
    } else {
      const from = screenX(b.sigilX, 0.535),
        n = low ? 12 : 26,
        long = Math.abs(b.x - b.sigilX) >= 0.84;
      const color = long ? '#ff8b16' : '#ec5544';
      // Lay scales from tail to head along the stroke the player has drawn.
      for (let i = 0; i <= n; i++) {
        const d = i / n,
          px = from + (x - from) * d,
          py = y + u * 0.49 * Math.sin(8 * d - t * 3.7),
          r = u * (0.055 + 0.16 * d + f * 0.07);
        if (!low && i % 3 === 0) light(px, py, r * 3, color, 0.72);
        oval(px, py, r, r, '#6b210f');
        oval(px, py - r * 0.15, r * 0.89, r * 0.85, i % 2 ? color : '#ffd247');
        if (i === n) {
          light(px, py, 1.3 * u, '#ff9f16', 0.76);
          tile('talisman', 15, px, py + 0.49 * u, 1.13 * u);
        }
      }
      starGem(from, y + 0.49 * u * Math.sin(-t * 3.7), 0.18 * u, ink);
    }
    c.restore();
  }
  function bloomField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const h = b.hero,
      ink = World.heroes[h][7],
      u = unit,
      low = economy || reduced.matches,
      t = reduced.matches ? 0 : b.time;
    const y = H * 0.55,
      x = screenX(h === 108 ? b.x : b.sigilX, 0.55),
      f = b.spellFlash / 0.64;
    c.save();
    c.lineCap = 'round';
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    if (h === 108) {
      light(x, y, u * (1.7 + f), ink, 0.44);
      const n = low ? 8 : 17;
      for (let j = 0; j < n; j++) {
        const a = t * 3 + j * 2.4,
          fade = (j * 0.618 + t * 0.7) % 1;
        const px = x + Math.sin(a) * u * (1.8 - fade * 0.85),
          py = y + u * (fade - 0.52) * 3.2;
        mapleLeaf(px, py, u * (0.24 + 0.17 * f + 0.07 * (j % 3)), a, j % 2 ? '#ff8b22' : '#f6430c');
      }
    } else if (h === 109) {
      light(x, y, u * (1.6 + f), ink, 0.64);
      c.lineWidth = u * 0.033;
      oval(x, y, half(0.55) * 0.38, 0.46 * u, ink, true);
      for (let i = 0; i < 12; i++) {
        const a = t + (i * Math.PI) / 6,
          px = x + Math.cos(a) * u * 1.1,
          py = y + Math.sin(a) * u * 0.36;
        line(px, py, px + u * 0.16 * Math.cos(a), py + u * 0.08 * Math.sin(a), '#ffd36a', 0.1 * u);
        if (!low || i % 2 === 0)
          oval(px, py - u * ((i * 0.39 + t * 0.8) % 1) * 1.25, u * 0.066, u * 0.066, ink, true);
      }
      c.beginPath();
      c.moveTo(x - 0.16 * u, y - 0.9 * u);
      c.lineTo(x - 0.16 * u, y - 0.55 * u);
      c.arc(x, y - 0.22 * u, 0.37 * u, -2.04, -1.1, true);
      c.lineTo(x + 0.16 * u, y - 0.9 * u);
      c.closePath();
      c.fillStyle = '#086747dc';
      c.fill();
      c.strokeStyle = '#fff6cd';
      c.stroke();
      line(x - 0.22 * u, y - 0.9 * u, x + 0.22 * u, y - 0.9 * u, '#ffde90', 0.09 * u);
      starGem(x, y - 0.22 * u, u * (0.13 + 0.14 * f), ink);
    } else if (h === 110) {
      for (const d of [-1, 1]) {
        const px = screenX(d * b.x, 0.55);
        light(px, y, u * (1.3 + f), ink, 0.69);
        for (let j = 0; j < 6; j++) {
          const a = (j * Math.PI) / 3 + d * t * 0.56,
            r = u * (0.73 + 0.3 * f),
            dx = Math.sin(a) * r,
            dy = Math.cos(a) * r;
          line(px, y, px + dx, y + dy, '#c7f7ff', 0.047 * u);
          for (const k of [-1, 1])
            line(
              px + dx * 0.61,
              y + dy * 0.61,
              px + dx * 0.82 + k * dy * 0.18,
              y + dy * 0.82 - k * dx * 0.18,
              ink,
              0.045 * u,
            );
        }
        starGem(px, y, 0.32 * u, '#ffffff');
      }
    } else {
      const px = screenX(b.sigilX, 0.62),
        py = H * 0.62;
      light(px, py - u * 0.78, u * (1.7 + f), ink, 0.48);
      line(px, py, px, py - u * 1.58, '#be6c17', 0.17 * u);
      line(px, py, px, py - u * 1.58, '#fff0a1', 0.064 * u);
      for (let i = 0; i < 6; i++) {
        const d = i % 2 ? 1 : -1,
          tx = px + d * u * (1.03 - 0.09 * i),
          ty = py - u * (0.89 + i * 0.21),
          active = i < b.sigilBonus;
        c.beginPath();
        c.moveTo(px, py - u * (0.22 + i * 0.185));
        c.quadraticCurveTo(tx, ty + 0.6 * u, tx, ty);
        c.lineWidth = u * 0.063;
        c.strokeStyle = active ? ink : '#fac8698f';
        c.stroke();
        if (active) mapleLeaf(tx, ty, u * 0.49, d * 0.54, '#ffb127');
        else starGem(tx, ty, 0.08 * u, ink);
      }
      starGem(px, py - u * 1.73, u * 0.3, ink);
      if (!b.spellLife) {
        c.lineWidth = 0.08 * u;
        oval(px, py, 1.3 * u + half(0.62) * (1 - f), u * (1 - f) + 0.3 * u, ink, true);
      }
    }
    c.restore();
  }
  function desertField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const h = b.hero,
      ink = World.heroes[h][7],
      u = unit,
      still = reduced.matches;
    const t = still ? 0 : b.time,
      y = H * 0.59,
      f = b.spellFlash / 0.62;
    c.save();
    c.lineCap = 'round';
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    if (h === 104) {
      const mid = screenX(0, 0.59);
      for (const d of [-1, 1]) {
        const x = screenX(0.5 * d, 0.59),
          py = y + b.scales * d * 0.22 * u;
        line(mid, y - 0.45 * u, x, py - 0.45 * u, '#ffd768', 0.04 * u);
        for (const q of [-1, 1]) line(x, py - 0.45 * u, x + q * 0.4 * u, py, ink, 0.02 * u);
        if (!b.scales || b.scales === d) {
          light(x, py, u * (0.98 + f), ink, 0.44 + f * 0.42);
          starGem(x, py - u * 0.19, 0.14 * u, ink);
        }
        c.beginPath();
        c.arc(x, py - u * 0.27, u * 0.48, 0.18 * Math.PI, 0.82 * Math.PI);
        c.strokeStyle = '#fff5a8';
        c.lineWidth = 0.065 * u;
        c.stroke();
      }
      starGem(mid, y - 0.45 * u, 0.19 * u, ink);
    } else if (h === 105) {
      const x = screenX(b.sigilX, 0.59);
      light(x, y, u * 1.64, ink, 0.65);
      for (let i = 0; i < 3; i++) {
        c.lineWidth = (0.035 + 0.026 * f) * u;
        const radius = u * (0.32 + i * 0.34 + f * 0.3);
        oval(x, y, radius, 0.41 * radius, i === 0 ? '#ffffdd' : ink, true);
      }
      for (let j = 0; j < 9; j++) {
        const phase = j * 2.4 + t * 3;
        starGem(x + Math.sin(phase) * u * 0.65, y + u * (Math.cos(phase) * 0.34 - 0.46 - f), u * 0.072, ink);
      }
    } else if (h === 106) {
      const stars = b.constellation;
      for (let j = 0; j < stars.length; j++) {
        const x = screenX(stars[j], 0.59),
          py = y - u * j * 0.49;
        if (j > 0) line(x, py, screenX(stars[j - 1], 0.59), py + 0.49 * u, ink, 0.026 * u);
        const focus = j === 5 - b.spellHits,
          hit = j === 6 - b.spellHits;
        if (focus || hit) {
          const a = screenX(stars[j], 0.82);
          line(x, py, a, 0.82 * H, focus ? '#ffecca' : ink, 0.028 * u);
          light(a, H * 0.8, u * (0.6 + f), ink, 0.56);
        }
        starGem(x, py, (focus ? 0.29 : hit ? 0.17 + f * 0.18 : 0.13) * u, focus ? '#ffd56a' : ink);
      }
    } else {
      const x = screenX(b.spellLife ? b.x : b.sigilX, 0.59);
      const sweep = still ? 0 : Math.sin(t * 5) * 0.17 - f * 0.42;
      for (const d of [-1, 1])
        for (let j = 0; j < 7; j++) {
          const a = 0.27 + j * 0.147 + sweep;
          const dist = u * (1.85 - 0.15 * j + f * 0.47);
          quill(
            x + d * Math.cos(a) * dist,
            y - Math.sin(a) * dist,
            dist * 0.72,
            d * (1.3 - a),
            j % 2 ? '#ff8b23' : '#ffce5c',
          );
        }
      starGem(x, y - u * 0.6, u * (0.18 + f * 0.16), ink);
    }
    c.restore();
  }
  function skyField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const h = b.hero,
      ink = World.heroes[h][7],
      u = unit,
      t = reduced.matches ? 0 : b.time,
      f = b.spellFlash / 0.52;
    const lane = h === 100 ? (b.sigilX < 0 ? -0.5 : 0.5) : h === 103 ? b.x : b.sigilX;
    const w =
      h === 100
        ? 0.5
        : h === 101
          ? 0.22 + Math.min(3, b.spellHits + (f ? 0 : 1)) * 0.14
          : h === 102
            ? 0.34
            : 0.33;
    c.save();
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    c.beginPath();
    for (const [x, y] of [
      [lane - w, 0.79],
      [lane - w, 0.15],
      [lane + w, 0.15],
      [lane + w, 0.79],
    ])
      c.lineTo(screenX(x, y), y * H);
    c.closePath();
    c.fillStyle = ink + '21';
    c.fill();
    c.strokeStyle = ink + 'ae';
    c.lineWidth = 0.018 * u;
    c.stroke();
    const x = screenX(lane, 0.61),
      y = 0.61 * H;
    light(x, y, u * (0.82 + f), ink, 0.34 + f * 0.42);
    c.lineCap = 'round';
    if (h === 100) {
      const d = lane > 0 ? 1 : -1;
      for (let i = 0; i < 3; i++) {
        const py = y + i * u * 0.11;
        c.strokeStyle = i === 0 ? '#e4fffd' : ink;
        c.lineWidth = u * (0.03 + 0.032 * f);
        c.beginPath();
        c.moveTo(x - d * u * 0.64, py + u * 0.28);
        c.quadraticCurveTo(x + u * d * 0.44, py + u * 0.02, x + d * u * (0.57 + 0.22 * f), py - u * 0.4);
        c.stroke();
      }
    } else if (h === 101) {
      for (let j = 1; j <= 3; j++) {
        c.lineWidth = 0.03 * u;
        oval(x, y, u * j * (0.33 + 0.13 * f), u * j * (0.14 + 0.06 * f), j === 1 ? '#ffec85' : ink, true);
      }
      c.translate(x, y - u * (0.66 - 0.54 * f));
      c.rotate(-0.43);
      line(0, 0, 0, 0.49 * u, '#ffd472', 0.075 * u);
      c.fillStyle = '#ffd589';
      c.fillRect(-0.275 * u, -0.096 * u, 0.55 * u, 0.19 * u);
      c.fillStyle = ink;
      c.fillRect(-0.19 * u, -0.075 * u, 0.38 * u, 0.15 * u);
    } else if (h === 102) {
      c.translate(x, y);
      c.rotate(-0.45);
      c.fillStyle = '#fff0ff';
      c.beginPath();
      c.arc(0, 0, u * 0.43, 0.5 * Math.PI, 1.5 * Math.PI);
      c.bezierCurveTo(-0.21 * u, -0.15 * u, -0.21 * u, 0.15 * u, 0, 0.43 * u);
      c.fill();
      for (let i = 0; i < 6; i++)
        starGem(Math.cos(t + i) * u * 0.54, Math.sin(t + i) * u * 0.54, u * 0.072, ink);
    } else {
      for (let j = 0; j < 5; j++)
        starGem(
          x + (j - 2) * u * 0.26,
          y - u * (0.36 - 0.04 * (j - 2) ** 2),
          u * 0.103,
          j < b.sigilBonus ? '#fff8bf' : '#926539',
        );
      if (f)
        for (let i = 0; i < 3; i++) {
          c.globalAlpha = f;
          c.lineWidth = u * 0.034;
          oval(
            x,
            y,
            u * (1 - f + i * 0.24 + 0.1) * (b.spellHits === 6 ? 3 : 1),
            u * (1 - f + i * 0.24 + 0.1) * 0.52,
            ink,
            true,
          );
        }
    }
    c.restore();
  }
  function glassField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const u = unit,
      ink = World.heroes[b.hero][7],
      t = reduced.matches ? 0 : b.time,
      f = b.spellFlash / 0.55;
    c.save();
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    if (b.hero === 96) {
      const x = screenX(b.sigilX, 0.63),
        y = 0.63 * H;
      light(x, y, u * 1.6, ink, 0.35);
      c.translate(x, y);
      c.scale(1, 0.48);
      c.rotate(t * 0.48);
      for (let i = 0; i < 10; i++) {
        c.rotate(Math.PI / 5);
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(-u * 0.47, -u * 0.58, -u * 0.12, -u * 0.97, 0, -u * (1.12 + 0.55 * f));
        c.bezierCurveTo(u * 0.12, -u * 0.97, u * 0.47, -u * 0.58, 0, 0);
        c.fillStyle = i % 2 ? '#1fecda83' : '#ffd4f489';
        c.fill();
        c.strokeStyle = i % 2 ? ink : '#fff4fe';
        c.lineWidth = 2;
        c.stroke();
      }
      starGem(0, 0, u * 0.31, '#ffec82');
      if (f) {
        c.lineWidth = 3;
        oval(0, 0, u * (2.5 - f), u * (2.5 - f), ink, true);
      }
    } else if (b.hero === 97) {
      for (const side of [-1, 1]) {
        const lane = (f ? b.sigilX : b.x) * side,
          x = screenX(lane, 0.6);
        c.save();
        c.translate(x, 0.6 * H);
        c.scale(side, 1);
        c.rotate(-0.43 + f * 0.74);
        c.beginPath();
        c.moveTo(-u * 0.45, -u * 1.44);
        c.quadraticCurveTo(u * 1.41, 0, -0.55 * u, 1.6 * u);
        c.quadraticCurveTo(0.68 * u, 0, -0.45 * u, -u * 1.44);
        c.fillStyle = '#15377fc7';
        c.fill();
        c.strokeStyle = ink;
        c.lineWidth = 2 + f * 3;
        c.stroke();
        starGem(0.36 * u, u * (f - 0.5), u * 0.16, '#a2faff');
        c.restore();
      }
    } else if (b.hero === 98 && b.spellHits && b.huntY != null) {
      const y = H * b.huntY,
        x = screenX(b.sigilX, b.huntY),
        r = u * (0.48 + f * 0.4);
      line(screenX(b.x, 0.8), 0.8 * H, x, y, ink, f * 4 + 0.8);
      c.translate(x, y);
      c.rotate(t * 1.2);
      c.lineWidth = 2;
      oval(0, 0, r, r, ink, true);
      for (let i = 0; i < 4; i++) {
        c.rotate(Math.PI / 2);
        line(0, r * 0.68, 0, r * 1.22, '#fff6b8', 3);
        starGem(0, r, u * 0.073, ink);
      }
      if (f) light(0, 0, u * f, ink, 0.7);
    } else if (b.hero === 99) {
      const blast = b.shards.length === 3;
      for (let j = 0; j < Math.min(b.shards.length + 1, 3); j++) {
        const x = b.shards[j] ?? b.x,
          y = 0.58 - j * 0.084;
        const p = screenX(x, y),
          q = H * y;
        line(screenX(x, 0.79), H * 0.79, p, q, ink, 1.8);
        if (blast) {
          line(p, q, screenX(x, 0), 0, '#e872ff95', u * 0.49 * f);
          line(p, q, screenX(x, 0), 0, '#fff3ff', u * 0.09);
          light(p, q, u * 1.5, ink, f);
        }
        c.save();
        c.translate(p, q);
        if (j >= b.shards.length) c.globalAlpha = 0.56;
        c.rotate(t * 0.7);
        c.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          c.rotate(Math.PI / 4);
          c.save();
          c.translate(0, u * 0.45);
          facet(0.26 * u, i % 2 ? ink : '#ffda58');
          c.restore();
        }
        starGem(0, 0, 0.26 * u, '#fff7fd');
        c.restore();
      }
    }
    c.restore();
  }
  function dialField(b) {
    const y = H * 0.823,
      u = unit,
      x = screenX(b.dialX, 0.823),
      r = half(0.823) * 0.18,
      t = reduced.matches ? 0 : b.time;
    c.save();
    if (b.sunLife > 0) {
      const f = b.sunFocus / b.sunHold;
      c.lineWidth = 2;
      oval(x, y, r, 0.24 * u, '#41200088');
      oval(x, y, r, 0.24 * u, '#edbb53', true);
      c.strokeStyle = '#ffffce';
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(x, y, r, 0.24 * u, 0, -Math.PI / 2, Math.PI * (2 * f - 0.5));
      c.stroke();
      const top = y - 1.42 * u;
      light(x, top, u * 0.79, '#ffb122', 0.56 + f * 0.42);
      c.save();
      c.translate(x, top);
      c.rotate(0.48 * t);
      for (let j = 0; j < 12; j++) {
        c.rotate(Math.PI / 6);
        line(0, u * 0.21, 0, u * (j % 2 ? 0.28 : 0.34), '#fff2bb', 1.9);
      }
      oval(0, 0, 0.175 * u, 0.175 * u, '#ffd44e');
      oval(0, 0, 0.17 * u, 0.17 * u, '#fff8d2', true);
      c.restore();
      for (const side of [-1, 1]) {
        const v = b.dialX + b.sunReach * side;
        if (Math.abs(v) > 0.86001) continue;
        const dest = screenX(v, 0.823),
          cy = y - u * (0.95 + 0.04 * Math.sin(t * 5));
        line(dest, y, dest, cy, '#9bfbffaf', 1.5);
        oval(dest, y, 0.39 * u, 0.11 * u, '#91eaff', true);
        light(dest, cy, 0.81 * u, '#45acff', 0.85);
        c.save();
        c.translate(dest, cy);
        c.rotate(t * 0.36);
        c.beginPath();
        for (let j = 0; j < 6; j++) {
          c.rotate(Math.PI / 3);
          c.moveTo(0, 0);
          c.lineTo(0, -0.32 * u);
          c.moveTo(-0.09 * u, -0.24 * u);
          c.lineTo(0, -0.16 * u);
          c.lineTo(0.09 * u, -0.24 * u);
        }
        c.strokeStyle = '#e2ffff';
        c.lineWidth = 2;
        c.stroke();
        c.restore();
      }
    } else {
      const k = b.sunFlash / 0.55;
      c.globalAlpha = k;
      if (b.sunFrozen) {
        const v = reduced.matches ? 0.52 : 0.83 - 0.68 * (1 - k);
        c.lineWidth = 2.7;
        oval(W / 2, H * v, half(v), 0.04 * H, '#9afcff', true);
        for (let j = -7; j <= 7; j++) {
          const sx = screenX(j / 7, v),
            sy = H * v;
          light(sx, sy, u, '#64d6ff', 0.44);
          starGem(sx, sy - u * 0.12, u * 0.15, '#cfffff');
        }
      } else {
        const sx = screenX(b.dialX, 0.13);
        line(sx, H * 0.13, x, y, '#ffb4236e', half(0.54) * 0.6);
        line(sx, H * 0.13, x, y, '#fffbc1', u * 0.12);
        for (let j = 0; j < 7; j++) {
          const v = 0.15 + j * 0.1;
          light(screenX(b.dialX, v), H * v, 1.3 * u, '#ffd746', 0.55);
        }
      }
    }
    c.restore();
  }
  let petal, gear;
  function coronaField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const u = unit,
      ink = World.heroes[b.hero][7],
      t = reduced.matches ? 0 : b.time,
      f = b.spellFlash * 2,
      x = screenX(b.sigilX, 0.63),
      y = H * 0.63;
    c.save();
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    if (b.hero === 92) {
      petal ??= new Path2D('M0 0 Q-10 -4 -6 -16 L-2 -13 L1 -18 Q10 -8 0 0');
      const ax = f ? b.slashStart : b.sigilX,
        bx = f ? b.slashEnd : b.x;
      const left = screenX(ax, 0.62),
        right = screenX(bx, 0.62);
      const apex = H * (0.4 - 0.09 * f);
      c.beginPath();
      c.moveTo(left, y);
      c.quadraticCurveTo(W * 0.5, apex, right, y);
      c.strokeStyle = '#ff659d70';
      c.lineWidth = u * (0.11 + 0.28 * f);
      c.stroke();
      c.strokeStyle = '#ffebf5';
      c.lineWidth = 1.6 + f * 2.6;
      c.stroke();
      for (let j = 0; j < (economy ? 8 : 18); j++) {
        const a = (t * 0.36 + j * 0.382) % 1,
          inv = 1 - a;
        const px = inv * inv * left + 2 * inv * a * W * 0.5 + a * a * right + Math.sin(j * 4 + t) * u * 0.6;
        const py = y + 2 * inv * a * (apex - y) + Math.cos(j * 2.3 + t * 4) * u * (0.65 + f);
        c.save();
        c.translate(px, py);
        c.rotate(t * 2 + j * 4.6);
        c.scale(u / 64, u / 64);
        c.fillStyle = j % 3 ? '#ff8ebc' : '#ffeaf7';
        c.fill(petal);
        c.restore();
      }
      light(right, y, u * 1.65, ink, 0.25 + 0.54 * f);
    } else if (b.hero === 93) {
      gear ??= new Path2D('M-3 -18 L-2.8 -23 L2.8 -23 L3 -18');
      c.lineWidth = 2;
      oval(screenX(b.sigilX, 0.82), 0.82 * H, half(0.82) * 0.3, u * 0.26, '#ffdf89', true);
      const q = u * (0.84 + f * 0.15);
      light(x, y, q * 1.9, ink, 0.49);
      c.save();
      c.translate(x, y);
      c.rotate(t * 1.5);
      c.scale(q / 28, q / 28);
      for (let j = 0; j < 12; j++) {
        c.rotate(Math.PI / 6);
        c.fillStyle = j % 2 ? '#e59033' : '#ffce60';
        c.fill(gear);
        if (j % 2) line(0, 0, 0, 17, '#fac450', 3.3);
      }
      c.lineWidth = 4;
      oval(0, 0, 16, 16, '#e99827', true);
      c.lineWidth = 1.4;
      oval(0, 0, 18, 18, '#fff0ae', true);
      oval(0, 0, 6, 6, '#ffde72');
      oval(0, 0, 3, 3, '#562108');
      c.restore();
      for (let j = 0; j < b.springCharge; j++)
        starGem(x + (j - (b.springCharge - 1) * 0.5) * u * 0.26, y - u, u * 0.12, '#ffdb68');
      if (f) {
        c.globalAlpha = f;
        const end = screenX(b.sigilX, 0.14);
        line(x, y, end, H * 0.14, ink, 3 + b.sigilBonus * 4);
        line(x, y, end, H * 0.14, '#fffbe6', 1.7);
      }
    } else if (b.hero === 94) {
      const v = f ? b.sigilX : b.x;
      for (const side of [-1, 1]) {
        c.lineWidth = 1.6;
        c.strokeStyle = '#c2ff87b0';
        c.beginPath();
        c.moveTo(screenX(v + 0.42 * side, 0.81), H * 0.81);
        for (let j = 0; j < 12; j++) {
          const z = 0.81 - 0.052 * (j + 1);
          c.lineTo(screenX(v + (0.42 + 0.034 * Math.sin(t * 4 + j * 1.6)) * side, z), H * z);
        }
        c.stroke();
      }
      for (let j = 0; j < (economy ? 9 : 20); j++) {
        const a = 2.4 * j + t * 1.25,
          z = 0.73 - ((t * 0.24 + j * 0.213) % 0.56),
          px = screenX(v + 0.38 * Math.cos(a), z),
          py = H * z;
        light(px, py, u * (0.35 + 0.35 * f), ink, 0.46);
        oval(px, py, 0.049 * u, 0.049 * u, '#e0ffab');
      }
      if (f) oval(screenX(v, 0.53), 0.53 * H, half(0.53) * 0.42, H * 0.24 * (1 - f), '#ccff9a', true);
    } else {
      const tx = screenX(b.sigilX, 0.823),
        ty = 0.823 * H,
        top = ty - 1.45 * u;
      c.lineWidth = 2.4;
      oval(tx, ty, half(0.823) * 0.24, 0.23 * u, '#ffe381', true);
      light(tx, top, 1.04 * u, ink, 0.65);
      for (let j = 0; j < 8; j++) {
        const a = t + j * Math.PI * 0.25;
        line(
          tx + u * 0.16 * Math.cos(a),
          top + u * 0.16 * Math.sin(a),
          tx + u * 0.32 * Math.cos(a),
          top + u * 0.32 * Math.sin(a),
          '#ffd566',
          2.2,
        );
      }
      starGem(tx, top, u * 0.22, '#fffac6');
      if (f) {
        c.globalAlpha = f;
        for (let j = -3; j <= 3; j++) {
          const sx = screenX(j * 0.27, 0.73);
          line(screenX(b.slashStart, 0.13), 0.13 * H, sx, 0.73 * H, '#77caff70', 0.17 * u);
          line(screenX(b.slashStart, 0.13), 0.13 * H, sx, 0.73 * H, '#fff6bb', 2.1);
          light(sx, 0.73 * H, u, ink, 0.55);
        }
      }
    }
    c.restore();
  }
  function carillonField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const still = reduced.matches,
      t = still ? 0 : b.time,
      f = still ? 0 : b.spellFlash * 2,
      u = unit,
      ink = World.heroes[b.hero][7];
    c.save();
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    if (b.hero === 88) {
      comb ??= new Path2D('M-10 0 L-5 -8.66 L5 -8.66 L10 0 L5 8.66 L-5 8.66 Z');
      // Both edges track the actual reach of the hive at each depth.
      for (const side of [-1, 1]) {
        const v = b.sigilX + side * 0.32;
        line(screenX(v, 0.19), H * 0.19, screenX(v, 0.81), H * 0.81, '#ffe774b0', 1.8);
      }
      const x = screenX(b.sigilX, 0.66);
      light(x, H * 0.66, 1.9 * u, ink, 0.37 + 0.32 * f);
      c.save();
      c.translate(x, H * 0.66);
      c.scale(u / 44, u / 66);
      c.fillStyle = '#e9761940';
      c.strokeStyle = '#ffe386';
      c.lineWidth = 1.15;
      for (let j = 0; j < 7; j++) {
        const a = (j * Math.PI) / 3 + Math.PI / 6;
        c.save();
        if (j) c.translate(18 * Math.cos(a), 18 * Math.sin(a));
        c.fill(comb);
        c.stroke(comb);
        c.restore();
      }
      c.restore();
      for (let j = 0; j < (economy ? 4 : 9); j++) {
        const a = t * 3 + j * 2.39,
          y = H * (0.49 + 0.24 * Math.cos(a * 0.75 + j));
        starGem(screenX(b.sigilX + Math.cos(a) * 0.3, y / H), y, u * 0.055, '#fff2a1');
      }
    } else if (b.hero === 89) {
      const x = W / 2,
        top = 0.24 * H;
      for (const side of [-1, 1]) {
        const x1 = screenX(side * (0.8 - 0.5 * f), 0.51);
        line(x, top, x1, H * 0.51, '#083d63', 5);
        line(x, top, x1, H * 0.51, '#c7fcff', 2);
        for (let i = 1; i <= 6; i++) {
          const a = (i - ((t * 3) % 1)) / 6;
          starGem(x + (x1 - x) * a, top + 0.27 * H * a, 3, ink);
        }
        starGem(x1, H * 0.51, 0.17 * u, '#efffff');
      }
      light(x, top, u * (1.3 + f), ink, 0.66);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + t * 0.55;
        line(x, top, x + Math.sin(a) * u * 0.42, top + Math.cos(a) * u * 0.42, '#e6ffff', 2.4);
      }
      if (f) oval(x, 0.52 * H, half(0.52) * (0.3 + f), u * 0.52, '#86ecff', true);
    } else if (b.hero === 90) {
      for (let j = 0; j < Math.min(4, b.spellHits + 1); j++) {
        const set = j < b.spellHits,
          lane = set ? b.facets[j] : b.x;
        const y = 0.67 - 0.105 * j,
          x = screenX(lane, y),
          r = u * (set ? 0.26 : 0.17);
        if (!set) c.setLineDash([4, 5]);
        for (const q of [-1, 1])
          line(
            screenX(lane + q * 0.29, 0.16),
            0.16 * H,
            screenX(lane + q * 0.29, 0.8),
            0.8 * H,
            set ? '#ff627584' : '#ffe6c5a0',
            1.2,
          );
        c.setLineDash([]);
        c.save();
        c.translate(x, y * H);
        light(0, 0, r * (set ? 3 : 2), ink, set ? 0.75 : 0.34);
        if (b.spellHits === 4) c.scale(1 + f, 1 + f);
        for (const q of [-1, 1]) {
          c.beginPath();
          c.moveTo(0, -r * 1.6);
          c.lineTo(q * r, 0);
          c.lineTo(0, r * 1.2);
          c.closePath();
          c.fillStyle = !set ? '#32133266' : q === 1 ? '#e4024e' : '#ff829c';
          c.fill();
          c.strokeStyle = '#ffe3dd';
          c.lineWidth = 1.35;
          c.stroke();
        }
        c.restore();
      }
    } else {
      const side = b.salvoSide || (b.x < 0 ? 1 : -1);
      const depth = 0.56,
        x = screenX(side * 0.62, depth);
      light(x, H * depth, u * 2, ink, 0.27 + f * 0.42);
      c.fillStyle = '#44ffb318';
      c.beginPath();
      c.moveTo(W / 2, 0.12 * H);
      c.lineTo(screenX(side, 0.12), 0.12 * H);
      c.lineTo(screenX(side, 0.8), 0.8 * H);
      c.lineTo(W / 2, 0.8 * H);
      c.closePath();
      c.fill();
      for (let j = 0; j < (economy ? 3 : 6); j++) {
        const d = 0.23 + j * (economy ? 0.18 : 0.09),
          y = d * H,
          end = screenX(side * (0.92 - 0.85 * f), d);
        line(screenX(side, d), y, end, y, '#8effdacc', 1.5);
        starGem(end, y, u * (0.055 + 0.065 * f), '#e1fff5');
      }
      // A translucent square-rigged ship marks the firing side.
      c.save();
      c.translate(x, H * depth + Math.sin(t * 3) * 3);
      c.scale((side * u) / 52, u / 52);
      line(0, -35, 0, 9, '#feefbb', 2.2);
      c.fillStyle = '#063c3cdc';
      c.strokeStyle = '#7affa9';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(-34, 4);
      c.lineTo(31, 4);
      c.lineTo(20, 18);
      c.lineTo(-19, 18);
      c.closePath();
      c.fill();
      c.stroke();
      for (const q of [-1, 1]) {
        c.beginPath();
        c.moveTo(q * 3, -32);
        c.quadraticCurveTo(q * 24, -22, q * 24, 0);
        c.lineTo(q * 3, 0);
        c.closePath();
        c.fillStyle = '#8effd783';
        c.fill();
        c.stroke();
      }
      for (let j = -1; j <= 1; j++) oval(j * 11, 10, 2.4, 2.4, '#ffffcf');
      c.restore();
    }
    c.restore();
  }
  function traceField(b) {
    const t = reduced.matches ? 0 : b.time,
      x = screenX(b.traceX, 0.823),
      y = H * 0.823,
      r = half(0.823) * b.traceWidth,
      remaining = b.traceLife / b.traceDuration;
    const pulse = 1 - b.traceFlash * 2;
    c.save();
    c.translate(x, y);
    if (!b.traceLife) {
      c.globalAlpha = 1 - pulse;
      if (!reduced.matches) c.scale(1 + pulse, 1 + pulse);
    }
    light(0, -unit * 0.4, unit * 1.1, '#ffb934', 0.56);
    c.lineWidth = 2;
    oval(0, 0, r, unit * 0.21, '#281407cc');
    oval(0, 0, r, unit * 0.21, '#ffdc75', true);
    // The thin pillar stands on the exact width that the player can collect.
    const tip = -unit * (0.94 + 0.045 * Math.sin(t * 5));
    const pillar = c.createLinearGradient(0, 0, 0, tip);
    pillar.addColorStop(0, '#ffba3bbb');
    pillar.addColorStop(1, '#ffbd2900');
    c.fillStyle = pillar;
    c.fillRect(-r, tip, r * 2, -tip);
    c.translate(0, tip);
    const s = unit * 0.37;
    c.lineWidth = 2;
    oval(0, 0, s, s, '#2d170ff2');
    oval(0, 0, s, s, '#986825', true);
    if (remaining > 0) {
      c.strokeStyle = '#ffed99';
      c.lineWidth = 3.5;
      c.beginPath();
      c.arc(0, 0, s, -1.571, -1.571 + Math.PI * 2 * remaining);
      c.stroke();
    }
    c.scale(s, s);
    c.fillStyle = '#ffdc70';
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4,
        d = i % 2 ? 0.28 : 0.78;
      c.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    c.closePath();
    c.fill();
    c.restore();
  }
  function chronosField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const t = reduced.matches ? 0 : b.time,
      f = reduced.matches ? 0 : b.spellFlash / 0.45,
      u = unit,
      x = screenX(b.x, 0.75),
      y = 0.75 * H,
      ink = World.heroes[b.hero][7];
    c.save();
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    if (b.hero === 84) {
      // Thin wind ribbons climb through the wake of the captain's ship.
      const k = economy ? 4 : 8;
      c.translate(x, y);
      c.scale(u, u);
      const wind = c.createLinearGradient(0, 0, 0, -3.3);
      wind.addColorStop(0, '#ebffff');
      wind.addColorStop(0.58, '#47efffbe');
      wind.addColorStop(1, '#53baff0d');
      for (let j = 0; j < k; j++) {
        const a = (t * 1.55 + j / k) % 1,
          spread = 0.48 + 1.57 * a + f * 0.42;
        const cy = -a * 3.1,
          phase = t * 5 + j * 0.7;
        c.beginPath();
        c.ellipse(0, cy, spread, 0.12 + 0.21 * a, -0.14, phase, phase + 3.54);
        c.strokeStyle = wind;
        c.lineWidth = 0.035 + 0.038 * (1 - a);
        c.stroke();
        const ex = spread * Math.cos(phase),
          ey = cy + 0.27 * Math.sin(phase) - ex * 0.14;
        oval(ex, ey, 0.052, 0.04, '#edffff');
      }
      c.lineWidth = 0.075;
      c.strokeStyle = '#ffdf86';
      c.beginPath();
      c.arc(0, 0, 0.62, -Math.PI / 2, -Math.PI / 2 + Math.min(1, b.glide / 0.84) * 2 * Math.PI);
      c.stroke();
    } else if (b.hero === 85) {
      const start = b.spellFlash > 0 ? b.cutFrom : b.sigilX,
        end = b.spellFlash > 0 ? b.cutTo : b.x,
        sx = screenX(start, 0.76),
        ex = screenX(end, 0.76),
        cy = 0.66 * H;
      const sweep = c.createLinearGradient(0, 0.27 * H, 0, 0.78 * H);
      sweep.addColorStop(0, '#ff452000');
      sweep.addColorStop(0.75, '#fe362451');
      sweep.addColorStop(1, '#ffbd6b14');
      c.beginPath();
      c.moveTo(sx, y);
      c.lineTo(screenX(start, 0.27), 0.27 * H);
      c.lineTo(screenX(end, 0.27), 0.27 * H);
      c.lineTo(ex, y);
      c.closePath();
      c.fillStyle = sweep;
      c.fill();
      for (let j = 0; j < 2; j++) {
        c.beginPath();
        c.moveTo(sx, y);
        c.quadraticCurveTo((ex + sx) / 2, cy - u * (0.66 + j * 0.25 + f), ex, y - u * 0.49);
        c.strokeStyle = j ? '#fff5cd' : '#ff421c';
        c.lineWidth = (j ? 2 : 5) + f * 3;
        c.stroke();
      }
      const n = economy ? 6 : 15;
      for (let j = 0; j < n; j++) {
        const p = (j / n + t * 0.52) % 1,
          px = sx + (ex - sx) * p,
          py = y - u * (0.52 + p * 0.6 + Math.sin(p * Math.PI) * 1.3 + 0.28 * Math.sin(j * 3 + t * 4));
        c.save();
        c.translate(px, py);
        c.rotate(j + t * 3);
        c.scale(u * 0.13, u * 0.13);
        c.beginPath();
        for (let i = 0; i < 12; i++) {
          const a = (Math.PI * i) / 6,
            r = i % 2 ? 0.36 : 1;
          c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.closePath();
        c.fillStyle = j % 3 ? '#fe4e21' : '#ffcf6a';
        c.fill();
        c.restore();
      }
    } else if (b.hero === 86) {
      const n = economy ? 5 : 11;
      for (let i = 0; i < n; i++) {
        const a = (6.283 * i) / n + t * (i % 2 ? 1.7 : -1.6),
          z = 0.53 + 0.21 * Math.sin(a),
          px = screenX(b.x + 0.42 * Math.cos(a), z),
          py = H * z;
        const scale = u * (0.12 + z * 0.13 + f * 0.09);
        light(px, py, scale * 2.35, '#c56aff', 0.61);
        c.save();
        c.translate(px, py);
        c.rotate(Math.sin(a) * 0.58);
        c.scale((0.64 + 0.35 * Math.sin(14 * t + i * 3)) * scale, scale);
        for (const side of [-1, 1]) {
          c.save();
          c.scale(side, 1);
          c.beginPath();
          c.moveTo(0, 0);
          c.bezierCurveTo(0.72, -1.5, 1.9, -1.24, 0.79, 0.06);
          c.bezierCurveTo(1.43, 0.78, 0.22, 1.14, 0, 0.07);
          c.fillStyle = i % 2 ? '#edb0ff' : '#bc77ff';
          c.fill();
          c.strokeStyle = '#ffecc5';
          c.lineWidth = 0.08;
          c.stroke();
          oval(0.66, -0.42, 0.19, 0.19, '#fffaf5');
          c.restore();
        }
        c.restore();
      }
    } else {
      const px = screenX(b.sigilX, 0.63),
        py = 0.63 * H,
        radius = Math.min(W * 0.18, u * 1.64);
      light(px, py, radius * 1.58, ink, 0.38 + f * 0.45);
      c.translate(px, py);
      c.scale(radius, radius);
      c.lineWidth = 0.043;
      oval(0, 0, 1, 1, '#41221980');
      oval(0, 0, 1, 1, '#ffe294', true);
      oval(0, 0, 0.83, 0.83, '#d58a32', true);
      for (let i = 0; i < 24; i++) {
        c.rotate(Math.PI / 12);
        c.fillStyle = i % 2 ? '#dca95e' : '#ffef9a';
        c.fillRect(-0.023, -0.97, 0.046, i % 2 ? 0.06 : 0.12);
      }
      c.lineCap = 'round';
      c.lineWidth = 0.044;
      c.beginPath();
      c.arc(0, 0, 1.09, -1.57, -1.57 + (6.283 * b.spellLife) / 3);
      c.strokeStyle = '#ffaf21';
      c.stroke();
      if (!reduced.matches) c.rotate(f * Math.PI);
      c.beginPath();
      c.moveTo(-0.39, -0.56);
      c.lineTo(0.39, -0.56);
      c.bezierCurveTo(0.38, -0.16, -0.38, 0.16, -0.39, 0.56);
      c.lineTo(0.39, 0.56);
      c.bezierCurveTo(0.38, 0.16, -0.38, -0.16, -0.39, -0.56);
      c.closePath();
      c.fillStyle = '#4b2b18';
      c.fill();
      c.strokeStyle = '#fff0bb';
      c.stroke();
      const p = b.spellLife / 3;
      c.fillStyle = '#ffd451';
      for (const sign of [-1, 1]) {
        const v = sign === 1 ? 1 - p : p;
        c.beginPath();
        c.moveTo(-0.3 * v, sign * 0.46 * v);
        c.lineTo(0.3 * v, sign * 0.46 * v);
        c.lineTo(0, 0);
        c.fill();
      }
      c.fillRect(-0.017, 0, 0.034, 0.5);
    }
    c.restore();
  }
  function emberField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const still = reduced.matches,
      t = still ? 0 : b.time,
      f = still ? 0 : b.spellFlash / 0.42,
      r = unit,
      y = H * 0.72,
      x = screenX(b.x, 0.72),
      h = b.hero,
      ox = screenX(b.sigilX, 0.72);
    c.save();
    c.globalAlpha = Math.min(1, Math.max(b.spellLife, b.spellFlash) * 4);
    if (h === 80) {
      // A living arch follows the perspective of the entangling lane.
      const base = screenX(b.sigilX, 0.8);
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(base, H * 0.81);
        const steps = economy ? 11 : 20;
        for (let i = 0; i <= steps; i++) {
          const d = i / steps,
            z = 0.8 - 0.61 * d;
          const vx = screenX(b.sigilX + side * (0.29 + 0.045 * Math.sin(16 * d - 3 * t) - f * 0.08), z);
          c.lineTo(vx, H * z);
        }
        c.strokeStyle = '#174627ed';
        c.lineWidth = r * 0.099;
        c.stroke();
        c.strokeStyle = '#9afa57';
        c.lineWidth = r * 0.044;
        c.stroke();
        c.strokeStyle = '#fcffa4';
        c.lineWidth = r * 0.016;
        c.stroke();
        for (let j = 0; j < (economy ? 5 : 10); j++) {
          const d = (j + 0.5) / (economy ? 5 : 10),
            z = 0.8 - 0.61 * d;
          const vx = screenX(b.sigilX + side * (0.29 + 0.045 * Math.sin(16 * d - 3 * t) - f * 0.08), z);
          const size = r * scale(z) * (0.44 + 0.15 * f);
          c.save();
          c.translate(vx, H * z);
          c.rotate(side * (j % 2 ? 1 : -1) * (0.78 + 0.14 * Math.sin(t * 5 + j)));
          c.scale(size, size);
          c.beginPath();
          c.moveTo(0, 0);
          c.bezierCurveTo(-0.5, -0.4, -0.23, -0.76, 0, -1);
          c.bezierCurveTo(0.18, -0.56, 0.52, -0.4, 0, 0);
          c.fillStyle = j % 2 ? '#79ee49' : '#cafd62';
          c.fill();
          line(0, 0, 0, -0.8, '#2f8040', 0.045);
          c.restore();
        }
      }
      light(ox, y, r * 1.6, '#a8ff63', 0.31 + 0.46 * f);
    } else if (h === 81) {
      // Pearls travel from the shell to the next shore.
      const goal = screenX(b.spellDir * 0.62, 0.69),
        wave = still ? 0.5 : 1 - b.spellTick / 1.5;
      for (let i = 0; i < (economy ? 6 : 11); i++) {
        const d = (wave + i / (economy ? 6 : 11)) % 1;
        const px = x + (goal - x) * d,
          py = y - r * (0.58 + Math.sin(d * Math.PI) * 1.62);
        const s = r * (0.067 + 0.064 * d);
        light(px, py, s * 2.35, '#ffa0de', 0.57);
        oval(px, py, s, s, '#75e4f9');
        oval(px, py - s * 0.24, s * 0.85, s * 0.72, '#ffb9ec');
        oval(px - s * 0.24, py - s * 0.42, s * 0.38, s * 0.34, '#fffffa');
      }
      light(goal, y - r * 0.56, 1.3 * r, '#ff87bf', 0.7);
      c.save();
      c.translate(goal, y);
      c.scale(r, r);
      for (let i = -5; i <= 5; i++) {
        c.save();
        c.rotate(i * 0.188);
        oval(0, -0.53, 0.145, 0.57, i % 2 ? '#ed679b' : '#ffb59e');
        line(0, -0.11, 0, -1, '#fff3b6', 0.024);
        c.restore();
      }
      oval(0, -0.38, 0.26, 0.26, '#86ddfd');
      oval(0, -0.45, 0.21, 0.17, '#eefcff');
      c.restore();
      if (f) {
        c.lineWidth = 2.5;
        oval(goal, y - r * 0.45, r * (2 - f), r * (1 - f * 0.5), '#ffdfec', true);
      }
    } else if (h === 82) {
      const split = Math.abs(b.x - b.sigilX) >= 0.84;
      const ghost = screenX(b.sigilX, 0.81);
      light(ghost, H * 0.75, r * 1.2, '#bb5eff', 0.72);
      c.save();
      c.globalAlpha *= 0.64;
      tile('ember', 6, ghost, H * 0.81, r * 1.34);
      c.restore();
      for (let j = 0; j < (split ? 3 : 2); j++) {
        const lane = j === 0 ? b.x : j === 1 ? b.sigilX : (b.x + b.sigilX) / 2;
        const v = screenX(lane, 0.76),
          u = screenX(lane, 0.19);
        const color = j === 2 ? '#f2ceff' : '#ac76ff';
        line(v, H * 0.76, u, H * 0.19, '#370b65a3', r * (0.32 + 0.25 * f));
        line(v, H * 0.76, u, H * 0.19, color, r * (0.036 + 0.045 * f));
        const z = 0.76 - 0.56 * (still ? 0.5 : 1 - b.spellTick);
        const cx = screenX(lane, z),
          cy = H * z;
        light(cx, cy, r * 0.91, color, 0.51);
        c.beginPath();
        c.arc(cx, cy, r * 0.61, Math.PI * 1.05, Math.PI * 1.95);
        c.quadraticCurveTo(cx, cy - r * 0.78, cx - r * 0.61, cy - 0.1 * r);
        c.fillStyle = '#fff4ff';
        c.fill();
      }
    } else {
      // Phoenix pinions unfold on each pulse. Three embers mirror stored plumes.
      const count = b.plumes();
      const wings = economy ? 6 : 10;
      const strength = still ? 0.45 : f * (0.6 + b.emberPower * 0.14);
      light(x, y, r * 1.8, '#ff8536', 0.43 + 0.4 * strength);
      for (const side of [-1, 1]) {
        c.save();
        c.translate(x, y);
        c.scale(side * r, r);
        c.rotate(-strength * 0.24 + (still ? 0 : 0.09 * Math.sin(t * 4)));
        const span = Math.min((W * 0.39) / r, 3.8);
        const sheen = c.createLinearGradient(0, 0.15, span, -1.35);
        sheen.addColorStop(0, '#ffec96');
        sheen.addColorStop(0.4, '#ff982e');
        sheen.addColorStop(0.72, '#e43c13');
        sheen.addColorStop(1, '#ffed86');
        for (let j = 0; j < wings; j++) {
          const k = j / wings,
            dx = (1 - k * 0.46) * span * (0.88 + 0.12 * strength),
            dy = -1.68 + k * 2.68 + 0.14 * Math.sin(k * 4 + t * 3);
          c.beginPath();
          c.moveTo(0, 0.15);
          c.quadraticCurveTo(dx * 0.52, dy * 0.31 - 0.65, dx, dy);
          c.quadraticCurveTo(dx * 0.78, dy * 0.82 + 0.64, 0, 0.15);
          c.fillStyle = j % 2 ? sheen : '#cf3314ef';
          c.fill();
          c.strokeStyle = '#ffde63';
          c.lineWidth = 0.015;
          c.stroke();
          c.beginPath();
          c.moveTo(0.13, 0.12);
          c.quadraticCurveTo(dx * 0.6, dy * 0.35 - 0.3, dx * 0.95, dy * 0.99);
          c.strokeStyle = '#fff1ab';
          c.lineWidth = 0.031;
          c.stroke();
        }
        c.restore();
      }
      for (let i = -1; i <= 1; i++) {
        const px = x + i * r * 0.35,
          py = y - r * (1.17 - 0.14 * Math.abs(i));
        oval(px, py, r * 0.121, r * 0.15, '#63211c');
        oval(px, py, r * 0.09, r * 0.12, i + 1 < count ? '#fff39a' : '#ae6239');
      }
    }
    c.restore();
  }
  function spireField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const t = reduced.matches ? 0 : b.time,
      r = unit,
      x = screenX(b.x, 0.81);
    const flash = reduced.matches ? 0 : b.spellFlash / 0.32;
    c.save();
    c.globalAlpha = Math.min(1, (b.spellLife + b.spellFlash) * 4);
    if (b.hero === 76) {
      // A stream of feather barbs travels in the direction of the next gust.
      const dir = b.spellDir;
      c.translate(W / 2, H * 0.54);
      c.scale(dir, 1);
      const L = half(0.54);
      for (let j = 0; j < (economy ? 4 : 9); j++) {
        const f = (t * 0.82 + j * 0.381) % 1,
          y = r * ((j % 5) - 2) * 0.44;
        const u = (f * 2 - 1) * L,
          d = r * (0.48 + 0.38 * (j % 3));
        c.strokeStyle = j % 3 ? '#79f8ffae' : '#fff1c8';
        c.lineWidth = j % 3 ? 2 : 3;
        c.beginPath();
        c.moveTo(u - d, y);
        c.bezierCurveTo(u - 0.5 * d, y + r * 0.34, u - 0.45 * d, y - r * 0.23, u, y - r * 0.1);
        c.stroke();
        if (j % 3 === 0) starGem(u, y - r * 0.1, r * 0.07, '#baffef');
      }
      const p = r * 0.55;
      for (let i = 0; i < 3; i++) {
        const q = (i - 1) * p * 0.92;
        light(q, 0, r * 0.8, '#50ffe6', 0.4 + flash * 0.2);
        for (const j of [-1, 1]) {
          line(q - p * 0.4, p * 0.58 * j, q + p * 0.24, 0, '#006c73', r * 0.21);
          line(q - p * 0.4, p * 0.58 * j, q + p * 0.24, 0, '#cffff0', r * 0.105);
        }
      }
    } else if (b.hero === 77) {
      const size = r * 0.96,
        y = H * 0.46,
        heat = Math.min(3, b.volley - b.spellOrigin);
      c.translate(W / 2, y);
      light(0, 0, size * 2.4, '#ff7728', 0.36 + flash * 0.54);
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.arc(0, 0, size, 2.094 * i + 0.12, 2.094 * (i + 1) - 0.12);
        c.lineWidth = 7;
        c.strokeStyle = '#631d04';
        c.stroke();
        c.lineWidth = 4;
        c.strokeStyle = i < heat ? '#ffed86' : '#df6825';
        c.stroke();
      }
      for (let i = 0; i < (economy ? 6 : 15); i++) {
        const a = i * 2.4 + t * 0.6,
          d = size * (1.12 + (i % 6) / 9 + flash * 0.4);
        line(
          Math.sin(a) * d,
          Math.cos(a) * d,
          Math.sin(a) * (d + r * 0.22),
          Math.cos(a) * (d + r * 0.22),
          '#ffd062',
          2,
        );
      }
      c.rotate(-0.8 + flash * 0.82);
      tile('spire', 9, 0, r * (0.58 + flash * 0.19), r * 1.39);
      if (flash > 0) {
        c.globalAlpha *= flash;
        oval(0, 0, r * (3 - flash), r * (3 - flash), '#ffbd50', true);
      }
    } else if (b.hero === 78) {
      for (const [j, lane] of b.spikes.entries()) {
        const y = 0.67 - j * 0.132,
          px = screenX(lane, y),
          py = screenY(y),
          s = r * (1 - j * 0.07);
        light(px, py - s * 0.4, s * 1.5, '#8dcfff', 0.51);
        oval(px, py, half(y) * 0.29, s * 0.19, '#9befff55');
        for (const k of [-1, 1, 0]) {
          c.save();
          c.translate(px, py);
          c.rotate(k * 0.49);
          const h = s * (k ? 0.76 : 1.17) * (1 + 0.3 * flash);
          c.beginPath();
          c.moveTo(0, -h);
          c.lineTo(-s * 0.22, -s * 0.24);
          c.lineTo(0, 0);
          c.lineTo(s * 0.19, -s * 0.16);
          c.closePath();
          c.fillStyle = '#4999efce';
          c.fill();
          c.strokeStyle = '#c4faff';
          c.lineWidth = 1.6;
          c.stroke();
          c.beginPath();
          c.moveTo(0, -h);
          c.lineTo(-s * 0.22, -s * 0.24);
          c.lineTo(0, 0);
          c.fillStyle = '#dcffffdb';
          c.fill();
          c.restore();
        }
        starGem(px, py - s * 1.15, s * 0.14, '#dcffff');
      }
      const px = screenX(b.x, 0.67);
      oval(px, H * 0.67, half(0.67) * 0.29, r * 0.17, '#defaff', true);
    } else {
      const k = b.stormCharge,
        y = H * 0.58,
        d = r * (0.37 + k * 0.32);
      const ball = flash ? screenX(b.sigilX, 0.81) : x;
      light(ball, y, d * 2.85, '#ba65ff', 0.66);
      oval(ball, y, d, d, '#381671cb');
      for (let j = 0; j < (economy ? 3 : 6); j++) {
        const a = t * 2 + (j * Math.PI) / 3;
        lightning(ball, y, ball + Math.sin(a) * d, y + Math.cos(a) * d, t + j);
      }
      c.beginPath();
      c.arc(ball, y, d, -Math.PI / 2, Math.PI * (2 * k - 0.5));
      c.lineWidth = 3.5;
      c.strokeStyle = '#ffe592';
      c.stroke();
      starGem(ball, y, r * 0.2, '#fff7ff');
      if (flash > 0) {
        c.globalAlpha *= flash;
        for (let i = -1; i <= 1; i++) lightning(ball, y, screenX(i * 0.67, 0.22), H * 0.22, t);
      }
    }
    c.restore();
  }
  function dreamThread(b) {
    const t = b.thread,
      x = screenX(t ? t.x : b.loopX, 0.81),
      y = H * 0.81,
      r = unit;
    c.save();
    if (!t) {
      const f = b.loopFlash / 0.65;
      c.globalAlpha = f;
      light(x, y, r * 1.3, '#83fff2', 0.6 * f);
      c.lineWidth = 2 + f * 2;
      oval(x, y, r * (2 - f), r * (0.78 - 0.38 * f), '#aafff4', true);
      c.restore();
      return;
    }
    const ink = t.stretched ? '#58ffe1' : '#ffa6ff';
    const dx = screenX(b.x, 0.81);
    const top = y - 0.98 * r;
    const goal = t.stretched ? x : screenX(t.x + (t.x > 0 ? -1 : 1) * b.threadReach, 0.81);
    const offset = Math.min(0.11 * H, r * 0.78);
    const p = reduced.matches ? 0.5 : (b.time * 1.6) % 1;
    c.lineCap = 'round';
    c.lineWidth = 2.2;
    oval(x, y, half(0.81) * 0.16, r * 0.25, ink + '65');
    oval(x, y, half(0.81) * 0.16, r * 0.25, ink, true);
    line(x, y, x, top, ink, 2);
    c.beginPath();
    c.moveTo(x, top);
    c.quadraticCurveTo((dx + x) / 2, top + offset, dx, top);
    c.strokeStyle = '#49085d';
    c.lineWidth = 5;
    c.stroke();
    c.strokeStyle = ink;
    c.lineWidth = 2.5;
    c.stroke();
    const dir = goal > dx ? 1 : -1;
    c.setLineDash([6, 7]);
    line(dx, top, goal, top, '#fff2be', 2);
    c.setLineDash([]);
    if (!t.stretched) {
      light(goal, top, r * 0.42, ink, 0.61);
      for (const q of [-1, 1]) line(goal - dir * r * 0.16, top + q * r * 0.14, goal, top, '#fff8cb', 3);
      if (Math.abs(t.x) + b.threadReach <= 0.86)
        starGem(
          screenX(2 * t.x - (t.x > 0 ? t.x - b.threadReach : t.x + b.threadReach), 0.81),
          top,
          r * 0.095,
          ink,
        );
    }
    starGem(dx + (goal - dx) * p, top, 0.09 * r, ink);
    threadSeal(x, top, r * 0.29, ink);
    c.beginPath();
    c.arc(x, top, 0.36 * r, -Math.PI / 2, Math.PI * t.life - Math.PI / 2);
    c.lineWidth = 3.4;
    c.strokeStyle = '#ffed93';
    c.stroke();
    c.restore();
  }
  let butterflyWing;
  function butterfly(x, y, s, t) {
    butterflyWing ??= new Path2D('M0 0C-3 -8 16 -18 21 -20C22 -4 18 -1 11 1C19 4 14 16 6 14Q0 10 0 0Z');
    c.save();
    c.translate(x, y);
    c.rotate(Math.sin(t * 0.35) * 0.45);
    c.scale(s / 22, s / 22);
    for (const dir of [-1, 1]) {
      c.save();
      c.scale(dir * (0.59 + 0.38 * Math.cos(t)), 1);
      c.fillStyle = '#153721';
      c.fill(butterflyWing);
      c.lineWidth = 1.8;
      c.strokeStyle = '#ffef95';
      c.stroke(butterflyWing);
      c.scale(0.83, 0.83);
      c.fillStyle = '#b8fa36';
      c.fill(butterflyWing);
      line(1, 0, 19, -18, '#437726', 1.8);
      line(2, 0, 9, 10, '#437726', 1.6);
      oval(14, -7, 3, 2.4, '#1a6046');
      c.restore();
    }
    line(0, -6, 0, 8, '#ffecbd', 2.4);
    c.restore();
  }
  let petalPath;
  const petalData = 'M0 0Q-25 -16 0 -49Q25 -16 0 0Z';
  function dreamField(b) {
    if (b.spellLife <= 0) return;
    const t = reduced.matches ? 0 : b.time;
    const ink = World.heroes[b.hero][7],
      r = unit,
      pulse = Math.min(1, b.spellFlash / 0.28);
    const y = H * 0.8,
      x = screenX(b.sigilX, 0.8);
    c.save();
    c.globalAlpha = Math.min(1, b.spellLife * 4);
    if (b.hero === 72) {
      const py = H * 0.44;
      const goal = screenX(b.sigilX, 0.44);
      const q = screenX(b.sigilX > 0 ? 0.2 : -0.2, 0.81),
        edge = screenX(b.sigilX > 0 ? 0.97 : -0.97, 0.81);
      oval((q + edge) / 2, y, Math.abs(q - edge) * 0.5, r * 0.2, '#b4ff6655');
      oval((q + edge) / 2, y, Math.abs(q - edge) * 0.5, r * 0.2, '#f1ff9d', true);
      light(goal, py, r * 1.26, ink, 0.31 + pulse * 0.5);
      for (let j = 0; j < (economy ? 4 : 9); j++) {
        const a = t * 3 + j * 2.4;
        const u = (j + 0.75) / 9;
        butterfly(
          goal + Math.cos(a) * u * r * 1.65,
          py + Math.sin(a) * u * r * 0.87,
          r * (0.17 + 0.12 * u),
          t * 13 + j,
        );
      }
      butterfly(goal, py, r * (0.61 + 0.23 * pulse), t * 10);
      c.beginPath();
      c.arc(goal, py, r * 0.87, -Math.PI / 2, 2 * Math.PI * b.spellTick - Math.PI / 2);
      c.strokeStyle = '#edff88';
      c.lineWidth = 3;
      c.stroke();
    } else if (b.hero === 73) {
      const cx = W * 0.5,
        cy = H * 0.47;
      const size = Math.min(W * 0.25, r * 1.53);
      if (!economy && !b.spellHits) {
        let n = 0;
        for (const [u, pos] of b.memories) {
          if (u.hp <= 0) continue;
          if (++n > 16) break;
          const sx = screenX(pos[0], pos[1]),
            sy = screenY(pos[1]);
          line(screenX(u.x, u.y), screenY(u.y), sx, sy, '#ffd26777', 1.7);
          oval(sx, sy, r * 0.06, r * 0.06, '#ffe79d');
        }
      }
      c.translate(cx, cy);
      c.scale(size / 100, size / 100);
      light(0, 0, 146, ink, 0.25 + 0.56 * pulse);
      oval(0, 0, 100, 100, '#4e210b7a');
      c.lineWidth = 3;
      for (const rr of [100, 94, 77, 32, 28]) oval(0, 0, rr, rr, '#ffdc84', true);
      c.save();
      c.rotate(-t * 0.4);
      for (let i = 0; i < 60; i++) {
        c.rotate(Math.PI / 30);
        line(0, -93, 0, i % 5 ? -87 : -78, i % 5 ? '#ffecab' : '#fffbd9', i % 5 ? 1.6 : 5);
      }
      c.restore();
      for (const q of [-1, 1]) {
        c.save();
        c.translate(q * 46, 0);
        c.rotate(q * t);
        c.lineWidth = 3;
        oval(0, 0, 19, 19, '#ffcf6f', true);
        for (let i = 0; i < 10; i++) {
          c.rotate(Math.PI / 5);
          line(0, 14, 0, 24, '#ffbb57', 5);
        }
        c.restore();
      }
      const a = b.spellHits ? 0 : Math.PI * b.spellTick;
      line(0, 0, Math.sin(a) * 74, -Math.cos(a) * 74, '#fff3b7', 5);
      line(0, 0, Math.sin(a * 0.5 - 1) * 50, -Math.cos(a * 0.5 - 1) * 50, '#ffb334', 7);
      starGem(0, 0, 15, '#ffda78');
    } else if (b.hero === 74) {
      const inside = Math.abs(b.x - b.sigilX) <= 0.27;
      petalPath ??= new Path2D(petalData);
      const hue = inside ? '#63ffde' : '#f392ff';
      const w = half(0.8) * 0.27;
      c.lineWidth = 2.2;
      oval(x, y, w, r * 0.3, hue + '4a');
      oval(x, y, w, r * 0.3, hue, true);
      const py = H * 0.43;
      const px = screenX(b.sigilX, 0.43);
      for (const q of [-1, 1]) line(px, py, x + q * w, y, hue + '94', 1.6);
      c.translate(px, py);
      const s = (r * (1.56 + pulse * 0.7)) / 50;
      light(0, 0, r * 1.98, hue, 0.48);
      c.scale(s, s * 0.72);
      c.rotate(t * 0.42);
      for (let i = 0; i < 16; i++) {
        c.rotate(Math.PI / 4);
        if (i === 8) {
          c.rotate(Math.PI / 8);
          c.scale(0.66, 0.66);
        }
        c.fillStyle = i < 8 ? '#912cf8bc' : '#f475ffce';
        c.fill(petalPath);
        c.strokeStyle = i < 8 ? '#ffbfff' : '#fff6b8';
        c.lineWidth = 1.2;
        c.stroke(petalPath);
        line(0, 0, 0, -38, '#ffcbfca6', 1);
      }
      starGem(0, 0, 18, hue);
    } else {
      const k = half(0.81),
        sx = W / 2;
      for (const q of [-1, 1]) {
        const lane = b.x * q,
          px = screenX(lane, 0.81),
          tx = screenX(lane, 0.18);
        c.beginPath();
        c.moveTo(px - 0.24 * k, y);
        c.lineTo(tx - 0.24 * half(0.18), H * 0.18);
        c.lineTo(tx + 0.24 * half(0.18), H * 0.18);
        c.lineTo(px + 0.24 * k, y);
        c.closePath();
        c.fillStyle = q === 1 ? '#33e7ff34' : '#9272ff3f';
        c.fill();
        c.strokeStyle = q === 1 ? '#66fff0' : '#b0a7ff';
        c.lineWidth = 1.5;
        c.stroke();
        line(px, y, tx, H * 0.18, '#e1fcff', 1 + 3 * pulse);
        for (let j = 0; j < 5; j++) {
          const a = 0.8 - ((t * 1.1 + j / 5) % 1) * 0.62;
          starGem(screenX(lane, a), H * a, r * 0.077, ink);
        }
      }
      c.translate(sx, H * 0.36);
      light(0, 0, r * 1.38, ink, 0.6);
      c.scale(r / 38, r / 38);
      c.beginPath();
      c.moveTo(-44, 0);
      c.quadraticCurveTo(0, -33, 44, 0);
      c.quadraticCurveTo(0, 33, -44, 0);
      c.fillStyle = '#092455';
      c.fill();
      c.strokeStyle = '#ffe3a1';
      c.lineWidth = 2;
      c.stroke();
      oval(0, 0, 14, 14, '#5de3ff');
      oval(b.x * 7, 0, 4, 12, '#102752');
      starGem(b.x * 7 - 4, -6, 4, '#fff6ce');
    }
    c.restore();
  }
  function seaField(b) {
    if (b.spellLife <= 0) return;
    const ink = World.heroes[b.hero][7],
      x = screenX(b.x, 0.81),
      y = H * 0.81;
    const pulse = b.spellFlash / 0.32,
      t = reduced.matches ? 0 : b.time;
    const r = unit;
    c.save();
    if (b.hero === 68) {
      const end = screenX(b.sigilX, 0.31),
        top = H * 0.31;
      const stretched = Math.abs(b.x - b.sigilX) >= 0.48,
        hue = stretched ? '#faffc4' : ink;
      c.beginPath();
      c.moveTo(screenX(b.x, 0.21), H * 0.21);
      c.lineTo(screenX(b.sigilX, 0.21), H * 0.21);
      c.lineTo(screenX(b.sigilX, 0.81), y);
      c.lineTo(x, y);
      c.fillStyle = hue + '28';
      c.fill();
      c.translate(x, y);
      c.rotate(Math.atan2(top - y, end - x));
      const d = Math.hypot(end - x, top - y);
      line(0, 0, d, 0, '#12343f', 5);
      c.lineWidth = 2;
      c.strokeStyle = hue;
      c.beginPath();
      for (let i = 0; i < d; i += 12) {
        c.moveTo(i + 8, 0);
        c.ellipse(i, 0, 8, 3, 0, 0, Math.PI * 2);
      }
      c.stroke();
      c.translate(d, 0);
      c.rotate(Math.PI * 0.5);
      c.scale(r / 46, r / 46);
      light(0, 0, 55, ink, 0.68);
      c.lineCap = 'round';
      line(0, -19, 0, 21, hue, 4);
      line(-12, -7, 12, -7, hue, 4);
      oval(0, -24, 5, 5, hue, true);
      c.beginPath();
      c.arc(0, 0, 21, 0.22, Math.PI - 0.22);
      c.stroke();
      for (const q of [-1, 1]) line(q * 21, 5, q * 11, 12, hue, 4);
    } else if (b.hero === 69) {
      const hue = b.bellEcho ? '#fffbd1' : ink;
      c.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const f = (Math.max(0, 1 - b.spellTick) + i * 0.25) % 1;
        c.globalAlpha = 0.88 * (1 - f);
        oval(x, y - f * H * 0.62, r * (0.83 + f * 3), r * (0.3 + f * 0.42), hue, true);
      }
      c.globalAlpha = 1;
      light(x, y - r * 0.94, r * 1.86, hue, 0.24 + pulse * 0.54);
      c.translate(x, y - r * 0.9);
      const n = 10;
      for (let i = 0; i < n; i++) {
        c.rotate((Math.PI * 2) / n);
        c.beginPath();
        c.arc(0, 0, r * (1.28 + 0.18 * pulse), 0, 0.46);
        c.strokeStyle = hue;
        c.lineWidth = b.bellEcho ? 4 : 2;
        c.stroke();
        starGem(r * (1.28 + 0.18 * pulse), 0, r * 0.075, hue);
      }
    } else if (b.hero === 70) {
      for (const center of b.coral) {
        const w = half(0.76) * 0.29;
        const base = screenX(center, 0.76);
        c.lineWidth = 2;
        oval(base, H * 0.76, w, r * 0.19, '#ff497b47');
        oval(base, H * 0.76, w, r * 0.19, '#ffabde', true);
        for (let i = 0; i < (economy ? 4 : 7); i++) {
          const depth = 0.72 - i * 0.068;
          const dx = screenX(center + (i % 2 ? 0.18 : -0.18), depth),
            dy = screenY(depth);
          const len = r * scale(depth) * (0.74 + 0.28 * Math.sin(i + center * 4) + 0.18 * pulse);
          c.save();
          c.translate(dx, dy);
          c.scale(len / 30, len / 30);
          c.rotate(Math.sin(i + t * 2) * 0.12);
          c.drawImage(reef(i % 3), -24, -41, 48, 48);
          starGem(0, -31, 3.6, '#ffe6c0');
          if (!economy) {
            const rise = (t * 0.86 + i * 0.37) % 1;
            c.globalAlpha = 1 - rise;
            c.lineWidth = 0.85;
            oval(10 * Math.sin(i + rise * 4), -27 - rise * 26, 1.6, 1.6, '#ffefdf', true);
          }
          c.restore();
        }
      }
    } else {
      const k = Math.max(0, b.spellTick) / 1.4;
      const align = Math.abs(b.x) <= 0.2;
      const tint = align ? '#fff2b0' : ink;
      c.lineWidth = 2;
      oval(W / 2, y, half(0.81) * 0.2, r * 0.22, tint + '49');
      oval(W / 2, y, half(0.81) * 0.2, r * 0.22, tint, true);
      const top = H * 0.37;
      for (const q of [-1, 1]) {
        const dx = W / 2 + q * half(0.54) * k * 0.84,
          dy = top + Math.sin(k * Math.PI) * r * 0.38 * q;
        line(dx, dy, W / 2 + q * half(0.81) * 0.2, y, tint + '85', 1.8);
        light(dx, dy, r * 1.27, tint, 0.68);
        oval(dx, dy, r * 0.5, r * 0.5, tint);
        oval(dx + q * r * 0.14, dy - r * 0.064, r * 0.45, r * 0.45, '#1b2461');
        for (let i = 0; i < 6; i++)
          starGem(dx + r * 0.75 * Math.sin(t + i), dy + r * 0.75 * Math.cos(t + i), r * 0.045, tint);
      }
      if (pulse > 0) {
        light(W / 2, top, r * 2.5, tint, pulse * 0.8);
        starGem(W / 2, top, pulse * r * 0.64, tint);
      }
    }
    c.restore();
  }
  function falconWatch(b) {
    const t = reduced.matches ? 0 : b.time,
      x = W / 2,
      y = H * 0.813,
      w = half(0.813) * b.perchWidth;
    c.save();
    if (b.perch) {
      const danger = b.threats.some((q) => q.life < 1.1 && Math.abs(q.x) <= q.radius + b.perchWidth);
      const ink = danger ? '#ff785f' : b.perch.held ? '#65ffdc' : '#ffe681';
      const d = Math.min(unit * 0.38, w * 0.55);
      oval(x, y, w, d, ink + '30');
      c.lineWidth = 2;
      oval(x, y, w, d, ink, true);
      if (b.perch.held) {
        c.beginPath();
        c.ellipse(x, y, w, d, 0, -Math.PI / 2, Math.PI * ((2 * b.perch.held) / b.perchHold - 0.5));
        c.strokeStyle = '#ffffc9';
        c.lineWidth = 5;
        c.stroke();
      }
      const top = y - unit * 1.53;
      oval(x, top, unit * 0.38, unit * 0.38, '#0b1725dc');
      c.lineWidth = 2;
      oval(x, top, unit * 0.38, unit * 0.38, ink, true);
      if (danger) caption('!', x, top, unit * 0.5, unit * 0.5);
      else falcon(x, top, unit * 0.33, Math.sin(t * 7));
    } else {
      const k = 1 - b.soarFlash / 0.82;
      c.globalAlpha = Math.min(1, b.soarFlash * 4);
      const f = reduced.matches ? 0.52 : 0.76 - k * 0.62,
        side = reduced.matches ? 0 : Math.sin(k * 5) * 0.24;
      const p = screenX(side, f),
        q = screenY(f);
      light(p, q, unit * 1.7, '#ffc549', 0.46);
      falcon(p, q, unit * (0.65 + f), Math.sin(t * 14));
    }
    c.restore();
  }
  function meridianField(b) {
    if (b.spellLife <= 0 && b.spellFlash <= 0) return;
    const h = b.hero,
      ink = World.heroes[h][7],
      t = reduced.matches ? 0 : b.time,
      r = unit * 0.62;
    c.save();
    if (h === 64) {
      const x = screenX(b.sigilX, 0.49),
        y = 0.49 * H;
      const k = Math.max(0, 1 - b.spellFlash / 0.39);
      const px = screenX(b.previousX, 0.49);
      line(x, y, screenX(b.x, 0.79), H * 0.79, ink + 'aa', 1.8);
      c.lineWidth = 1.6;
      oval(x, y, r * 0.76, r * 0.29, ink, true);
      const f = x * k + px * (1 - k),
        v = y - Math.sin(Math.PI * k) * r * 1.2;
      if (b.spellFlash > 0) {
        c.beginPath();
        c.moveTo(px, y);
        c.quadraticCurveTo((px + x) / 2, y - 2.4 * r, x, y);
        c.lineWidth = 3;
        c.strokeStyle = '#ffdc78';
        c.stroke();
      }
      light(f, v, r * 1.8, ink, 0.56);
      falcon(f, v, r * 0.98, Math.sin(12 * t));
    } else if (h === 65) {
      for (const side of [-1, 1]) {
        const x = screenX(side * 0.55, 0.78),
          y = 0.78 * H,
          d = half(0.78) * 0.21;
        const lit = Math.abs(b.x - side * 0.55) <= 0.21;
        oval(x, y, d, r * 0.39, ink + '50');
        c.lineWidth = 2;
        oval(x, y, d, r * 0.39, lit ? '#fff9ab' : ink, true);
        const tip = screenX(side * 0.55, 0.28);
        line(tip, 0.28 * H, x, y, ink + '77', 3);
        for (let i = 0; i < 5; i++) {
          const depth = 0.28 + i * 0.084,
            a = screenX(side * 0.55, depth),
            v = H * depth;
          const size = (0.61 + scale(depth)) * r * (0.78 + 0.38 * b.spellFlash);
          light(a, v, size, ink, lit ? 0.7 : 0.35);
          c.beginPath();
          c.moveTo(a - 0.25 * size, v);
          c.lineTo(a + 0.08 * size, v - size);
          c.lineTo(a + 0.29 * size, v - 0.11 * size);
          c.lineTo(a, v + 0.05 * size);
          c.closePath();
          c.fillStyle = '#51cbffae';
          c.fill();
          c.strokeStyle = '#c9faff';
          c.lineWidth = 1.3;
          c.stroke();
          line(a, v, a + 0.08 * size, v - size, '#f3ffff', 1.5);
        }
      }
    } else if (h === 66) {
      for (const sign of [-1, 1]) {
        const a = screenX(0.46 * sign, 0.785),
          v = H * 0.785;
        c.lineWidth = 2;
        oval(a, v, r, r * 0.35, b.danceSide === sign ? '#ff7432' : '#ffeba0', true);
        starGem(a, v, r * 0.23, ink);
      }
      if (b.vortex > 0) {
        c.globalAlpha = Math.min(1, b.vortex * 2);
        for (let i = 0; i < (economy ? 2 : 4); i++) {
          const angle = t * 5 + i * Math.PI * 0.5;
          c.beginPath();
          for (let j = 0; j <= 32; j++) {
            const z = j / 32,
              y = 0.72 - z * 0.48;
            c.lineTo(screenX(Math.sin(angle + z * 6.28) * (0.32 + z * 0.65), y), H * y);
          }
          c.strokeStyle = i % 2 ? '#ffb636c9' : '#ff4400b2';
          c.lineWidth = unit * 0.13;
          c.stroke();
          c.strokeStyle = '#fff0c3';
          c.lineWidth = 1.4;
          c.stroke();
          const x = screenX(Math.sin(angle) * 0.92, 0.24);
          light(x, H * 0.24, r, ink, 0.68);
          starGem(x, H * 0.24, r * 0.23, ink);
        }
      }
    } else {
      const hit = b.spellFlash > 0;
      const lane = hit ? b.previousX : b.sigilX;
      const d = half(0.79) * 0.23,
        x = screenX(lane, 0.79),
        y = H * 0.79;
      const py = hit ? 0.79 : 0.26 + 0.53 * (1 - b.spellTick / 1.5);
      const px = screenX(lane, py);
      const lit = Math.abs(b.x - lane) <= 0.23;
      const col = lit ? '#ffe89a' : ink;
      if (hit || b.spellHits < 5) {
        c.lineWidth = 2;
        oval(x, y, d, r * 0.43, col + '45');
        oval(x, y, d, r * 0.43, col, true);
        line(x, y, px, py * H, col + '97', 2);
        light(px, py * H, r * 2, col, 0.52);
        c.translate(px, py * H);
        for (let j = 0; j < 3; j++) {
          c.rotate(Math.PI / 3);
          c.lineWidth = 1.7;
          oval(0, 0, r * 1.48, r * 0.61, col, true);
          const angle = t * 3 + j * 2;
          starGem(Math.cos(angle) * r * 1.48, Math.sin(angle) * r * 0.61, r * 0.14, col);
        }
        starGem(0, 0, r * 0.5, col);
      }
    }
    c.restore();
  }
  function jadeCast(spell, t) {
    const id = spell.hero - 60,
      ink = spell.col,
      r = unit * (0.85 + 0.34 * Math.sin(t * Math.PI));
    c.save();
    c.translate(screenX(spell.x, 0.38), 0.39 * H);
    c.rotate(t * 0.68 - 0.38);
    light(0, 0, 2.1 * r, ink, 0.68);
    c.lineWidth = 2;
    oval(0, 0, r, r, ink, true);
    for (let i = 0; i < 8; i++) {
      c.rotate(Math.PI * 0.25);
      c.beginPath();
      c.arc(0, 0, r * 1.24, -0.26, 0.26);
      c.strokeStyle = '#fff3c9';
      c.stroke();
      if (!(i % 2)) starGem(0, -r * 1.28, r * 0.16, ink);
    }
    tile('jade', id + 8, 0, r * 0.88, 1.76 * r);
    c.restore();
  }
  function jadeField(b) {
    if (!b.spellLife && b.spellFlash <= 0) return;
    const h = b.hero,
      ink = World.heroes[h][7],
      t = reduced.matches ? 0 : b.time,
      r = unit * 0.58;
    c.save();
    if (h === 60) {
      for (const sign of [-1, 1]) {
        const lane = b.x * sign,
          y = 0.28 + 0.38 * (0.5 + 0.5 * Math.sin(t * 3 + sign)),
          x = screenX(lane, y);
        for (const q of [-1, 1])
          line(
            screenX(lane + 0.23 * q, 0.12),
            H * 0.12,
            screenX(lane + 0.23 * q, 0.81),
            H * 0.81,
            ink + '8c',
            1.3,
          );
        c.save();
        c.translate(x, H * y);
        light(0, 0, 2.2 * r, ink, 0.9);
        line(0, -r, 0, r, '#ffeec7', 0.18 * r);
        line(0, -r, 0, -1.5 * r, ink, 0.1 * r);
        for (const q of [-1, 1]) {
          c.save();
          c.scale(q, 1);
          c.rotate(Math.sin(8 * t + sign) * 0.25);
          c.fillStyle = '#fff6df';
          c.beginPath();
          c.moveTo(0, -0.44 * r);
          c.quadraticCurveTo(0.84 * r, -0.92 * r, 1.86 * r, -0.14 * r);
          for (let j = 0; j < 6; j++) {
            c.lineTo((1.77 - j * 0.27) * r, (0.9 - j * 0.04) * r);
            c.lineTo((1.47 - j * 0.27) * r, (0.45 - j * 0.04) * r);
          }
          c.closePath();
          c.fill();
          c.strokeStyle = ink;
          c.lineWidth = 1.6;
          c.stroke();
          c.restore();
        }
        c.restore();
      }
    } else if (h === 61) {
      const x = screenX(b.x, 0.26),
        y = H * 0.26,
        s = r * (0.82 + 0.58 * b.focusTime);
      const flash = Math.min(1, b.spellFlash * 2),
        width = 0.2 + 0.45 * b.focusTime;
      c.beginPath();
      for (const q of [-1, 1]) {
        c.lineTo(screenX(b.x + q * width, q < 0 ? 0.16 : 0.81), H * (q < 0 ? 0.16 : 0.81));
        c.lineTo(screenX(b.x + q * width, q < 0 ? 0.81 : 0.16), H * (q < 0 ? 0.81 : 0.16));
      }
      c.closePath();
      c.fillStyle = ink + '30';
      c.fill();
      c.strokeStyle = ink;
      c.stroke();
      c.translate(x, y);
      light(0, 0, 3.8 * s, ink, 0.6 + flash * 0.35);
      c.rotate(t * 0.62);
      c.lineWidth = 2;
      oval(0, 0, s, s, '#ffb93d', true);
      oval(0, 0, 0.7 * s, 0.7 * s, '#fff4ac');
      for (let j = 0; j < 16; j++) {
        c.rotate(Math.PI / 8);
        line(0, s * 1.07, 0, s * (j % 2 ? 1.32 : 1.78), ink, 2.6);
      }
    } else if (h === 62) {
      const target = b.spellHits % 2 ? b.x : b.sigilX,
        x = screenX(target, 0.81),
        y = H * 0.81;
      const phase = b.spellHits % 2 ? 1 : Math.max(0, b.spellTick);
      c.lineWidth = 2;
      oval(x, y, half(0.81) * 0.22, r * 0.48, ink, true);
      if (b.spellFlash > 0) light(x, y - r * 0.5, r * 5, ink, b.spellFlash * 2);
      for (let j = 0; j < (economy ? 5 : 12); j++) {
        const a = t * 3 + j * 2.4,
          f = 0.78 - phase * (0.38 + 0.02 * j),
          lane = target + Math.sin(a) * phase * 0.54,
          sx = screenX(lane, f),
          sy = f * H + Math.cos(a) * phase * r * 0.82;
        const w = r * (0.14 + 0.21 * Math.abs(Math.sin(t * 9 + j)));
        light(sx, sy, r * 0.88, ink, 0.92);
        for (const q of [-1, 1]) {
          oval(sx + q * w * 0.58, sy - w * 0.24, 0.6 * w, 0.76 * w, '#e5c4ff');
          oval(sx + q * w * 0.42, sy + w * 0.47, w * 0.43, w * 0.41, '#9962ff');
        }
        line(sx, sy - w * 0.34, sx, sy + w * 0.42, '#fff2c4', 1.5);
      }
    } else {
      const k = b.spellFlash / 0.62;
      for (let i = 0; i < b.rings; i++) {
        const a = t * 4 + i * 1.2566;
        starGem(
          screenX(b.x, 0.81) + r * 1.38 * Math.cos(a),
          H * 0.8 - r * 0.8 + r * 0.86 * Math.sin(a),
          r * 0.29,
          ink,
        );
      }
      if (k > 0)
        for (let j = 0; j < b.sigilBonus; j++) {
          c.globalAlpha = k;
          const f = 0.07 + (0.7 - j * 0.045) * k;
          c.beginPath();
          for (let i = 0; i <= 36; i++) {
            const lane = i / 18 - 1,
              v = f + 0.048 * Math.sin(lane * 7 + t * 6 - j * 0.72);
            c.lineTo(screenX(lane, v), H * v);
          }
          c.lineWidth = r * 0.16;
          c.strokeStyle = '#4effbd';
          c.stroke();
          c.lineWidth = r * 0.04;
          c.strokeStyle = '#fffdd9';
          c.stroke();
        }
    }
    c.restore();
  }
  function tempestCast(spell, t) {
    const h = spell.hero,
      ink = spell.col,
      r = unit * (1.01 + 0.31 * Math.sin(t * 3));
    c.save();
    c.translate(screenX(spell.x, 0.38), H * 0.4);
    light(0, 0, r * 1.9, ink, 0.49);
    const n = economy ? 6 : 12;
    c.lineWidth = 2;
    oval(0, 0, r * 1.24, r * 1.24, ink, true);
    for (let i = 0; i < n; i++) {
      c.save();
      c.rotate((i * Math.PI * 2) / n + t * 1.38);
      if (h === 59) lightning(0, -r * 0.64, 0, -r * 1.72, t + i);
      else if (h === 58) oval(0, -r * 1.25, r * 0.16, r * 0.54, ink, true);
      else if (h === 56) {
        c.beginPath();
        c.arc(0, -r * 1.3, r * 0.4, 0, Math.PI * 1.39);
        c.strokeStyle = ink;
        c.stroke();
      } else {
        line(0, -r * 0.85, 0, -r * 1.82, ink, 3);
        starGem(0, -r * 1.86, r * 0.14, '#ffd174');
      }
      c.restore();
    }
    tile('tempest', 8 + h - 56, 0, r * 0.88, r * 1.76);
    c.restore();
  }
  function tempestField(b) {
    if (!b.spellLife) return;
    const t = reduced.matches ? 0 : b.time,
      h = b.hero,
      U = unit,
      col = World.heroes[h][7];
    c.save();
    c.globalAlpha = Math.min(1, b.spellLife * 4);
    if (h === 56) {
      const y = reduced.matches ? 0.52 : 0.16 + 0.63 * b.spellFlash;
      const span = half(y);
      if (b.spellFlash > 0 || reduced.matches) {
        c.beginPath();
        for (let j = 0; j <= 32; j++) {
          const k = j / 16 - 1;
          c.lineTo(W / 2 + k * span, H * y + U * (k * k * 0.55 + Math.sin(22 * k + t * 7) * 0.055));
        }
        c.strokeStyle = '#08d9e451';
        c.lineWidth = U * 0.6;
        c.stroke();
        c.strokeStyle = '#5ffffc';
        c.lineWidth = 4;
        c.stroke();
        c.strokeStyle = '#efffff';
        c.lineWidth = 1.6;
        c.stroke();
        for (let i = -5; i <= 5; i++) {
          const k = i / 5,
            r = U * (0.05 + 0.03 * Math.sin(i + t * 7));
          oval(W / 2 + k * span, H * y + U * (k * k * 0.55 - 0.28), r, r, col, true);
        }
      }
    } else if (h === 57) {
      for (let j = 0; j < 9; j++) {
        if (b.embers[j] <= b.time) continue;
        c.globalAlpha = Math.min(1, b.embers[j] - b.time, b.spellLife * 4);
        const lane = (j - 4) / 4.5;
        c.beginPath();
        for (const [x, y] of [
          [-0.102, 0.11],
          [0.102, 0.11],
          [0.102, 0.8],
          [-0.102, 0.8],
        ])
          c.lineTo(screenX(lane + x, y), H * y);
        c.closePath();
        c.fillStyle = '#ff330745';
        c.fill();
        c.strokeStyle = '#ff9731';
        c.lineWidth = 1.6;
        c.stroke();
        for (let i = 0; i < (economy ? 3 : 7); i++) {
          const y = 0.8 - ((i * 0.138 + t * 0.37 + j * 0.08) % 0.68);
          const x = screenX(lane + 0.062 * Math.sin(i + j * 3 + t * 4), y);
          light(x, H * y, U * 0.4, '#ff6a18', 0.6);
          starGem(x, H * y, U * 0.078, '#ffe263');
        }
      }
    } else if (h === 58) {
      for (const q of [-1, 1]) {
        const x = screenX(0.56 * q, 0.836),
          y = H * 0.736,
          r = U * 0.43;
        const held = Math.abs(b.x - 0.56 * q) < 0.21;
        if (!held && Math.abs(b.x + 0.56 * q) <= 0.21) {
          for (const d of [-1, 1]) {
            c.beginPath();
            for (let i = 0; i <= 26; i++) {
              const v = 0.76 - i * 0.024;
              c.lineTo(screenX(0.56 * q + d * (0.22 + 0.07 * Math.sin(i * 0.68 + t * 5)), v), v * H);
            }
            c.strokeStyle = '#458433';
            c.lineWidth = 6;
            c.stroke();
            c.lineWidth = 2;
            c.strokeStyle = '#c9ff8b';
            c.stroke();
          }
        }
        light(x, y, r * 2, col, held ? 0.9 : 0.52);
        c.save();
        c.translate(x, y);
        c.rotate(t * 0.48);
        for (let i = 0; i < 8; i++) {
          c.rotate(Math.PI / 4);
          oval(0, r * 0.57, r * 0.25, r * 0.49, held ? '#ffffa1' : '#a7f460');
        }
        oval(0, 0, r * 0.42, r * 0.42, '#ed921e');
        starGem(0, 0, r * 0.31, '#fffada');
        c.restore();
      }
    } else {
      const a = screenX(b.sigilX, 0.73),
        x = screenX(b.x, 0.8);
      c.beginPath();
      for (const [lane, y] of [
        [b.sigilX, 0.13],
        [b.x, 0.13],
        [b.x, 0.79],
        [b.sigilX, 0.79],
      ])
        c.lineTo(screenX(lane, y), H * y);
      c.closePath();
      c.fillStyle = '#4490ff38';
      c.fill();
      lightning(a, H * 0.72, x, H * 0.8, t);
      for (const lane of [b.x, b.sigilX])
        lightning(screenX(lane, 0.14), 0.14 * H, screenX(lane, 0.74), 0.74 * H, t + lane);
      tile('tempest', 11, a, H * 0.78, U * 0.8);
      light(a, H * 0.72, U * 0.65, col, 0.86);
    }
    c.restore();
  }
  function shootingStar(b) {
    const a = b.star,
      pos = a ? a.x : b.starX,
      x = screenX(pos, 0.836),
      y = H * 0.718;
    const r = unit * 0.37,
      held = a ? Math.min(1, a.held / b.starGoal) : 1;
    const danger = b.threats.some((q) => q.life < 0.84 && Math.abs(q.x - pos) < q.radius + 0.19);
    const ink = danger ? '#ff8b69' : held ? '#89ffcc' : '#ffe183';
    c.save();
    if (!a) c.globalAlpha = Math.min(1, b.starFlash * 2.2);
    if (a) {
      // Track the player's actual x coordinate. The gold progress arc is also visible without motion.
      const span = 0.19 * half(0.836);
      c.fillStyle = danger ? '#d432291a' : '#ffe27824';
      c.fillRect(x - span, y, 2 * span, H * 0.118);
      for (const q of [-1, 1]) line(x + q * span, y, x + q * span, H * 0.836, ink, 1.3);
      if (!economy && !reduced.matches)
        for (let i = 1; i <= 7; i++) {
          c.globalAlpha = 1 - i * 0.125;
          starGem(x + i * r * 0.46 * a.side, y - Math.sin(i * 0.32) * r * 0.62, r * (0.25 - i * 0.02), ink);
        }
      c.globalAlpha = 1;
    }
    c.lineWidth = 2;
    oval(x, y, r * 1.24, r * 1.24, '#0e1834de');
    oval(x, y, r * 1.24, r * 1.24, ink, true);
    c.beginPath();
    c.arc(x, y, r * 1.08, -Math.PI / 2, (2 * held - 0.5) * Math.PI);
    c.strokeStyle = '#adffad';
    c.lineWidth = 4;
    c.stroke();
    if (danger) caption('!', x, y, r * 1.23, r);
    else starGem(x, y, r * (0.64 + (reduced.matches ? 0 : 0.08 * Math.sin(7 * b.time))), ink);
    c.restore();
  }
  function dial(x, y, r, t, ink) {
    c.save();
    c.translate(x, y);
    c.lineWidth = 2;
    oval(0, 0, r, r, ink, true);
    oval(0, 0, r * 0.91, r * 0.91, '#fff3ba', true);
    for (let i = 0; i < 24; i++) {
      c.rotate(Math.PI / 12);
      line(0, -r * 0.9, 0, -r * (i % 2 ? 0.83 : 0.73), ink, i % 2 ? 1 : 3);
    }
    c.rotate(t);
    line(0, 0, 0, -0.8 * r, '#fff3c8', 3);
    c.rotate(t * 0.2 - 1.6);
    line(0, 0, 0, -0.54 * r, ink, 5);
    starGem(0, 0, r * 0.12, ink);
    c.restore();
  }
  function auroraCast(spell, t) {
    const id = spell.hero - 52,
      ink = spell.col;
    const r = unit * (1.12 + 0.32 * Math.sin(t * 3));
    c.save();
    c.translate(screenX(spell.x, 0.41), H * 0.403);
    light(0, 0, 1.92 * r, ink, 0.44);
    c.save();
    c.rotate(t * 0.38);
    if (id === 0) {
      for (let j = 0; j < 8; j++) {
        c.rotate(Math.PI / 4);
        line(0, 0, 0, r * 1.58, ink, 3);
        for (const q of [-1, 1]) {
          line(0, r * 0.72, q * r * 0.38, r * 1.08, ink, 2);
          line(0, r * 1.04, q * r * 0.21, r * 1.24, '#ecffff', 2);
        }
        starGem(0, 1.58 * r, r * 0.12, ink);
      }
    } else if (id === 1) {
      for (let j = 0; j < 12; j++) {
        c.rotate(Math.PI / 6);
        c.save();
        c.translate(0, r * 0.95);
        c.rotate(0.31);
        c.beginPath();
        c.moveTo(0, -r * 0.27);
        c.quadraticCurveTo(-0.34 * r, 0.09 * r, 0, 0.62 * r);
        c.quadraticCurveTo(0.36 * r, 0.11 * r, 0, -r * 0.27);
        c.fillStyle = j % 2 ? '#1de56c99' : '#96bb3688';
        c.fill();
        line(0, -r * 0.16, 0, r * 0.61, '#ffe792', 1.6);
        c.restore();
      }
    } else if (id === 2) dial(0, 0, r * 1.36, -t * 5, ink);
    else {
      c.globalCompositeOperation = 'source-over';
      oval(0, 0, 0.97 * r, 0.97 * r, '#140822cf');
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        c.rotate(Math.PI / 3);
        c.beginPath();
        c.arc(0.09 * r, 0, r, t * 4 + i * 0.06, t * 4 + 1.3);
        c.strokeStyle = i % 2 ? '#ffda82' : ink;
        c.lineWidth = i % 2 ? 3 : 6;
        c.stroke();
        line(0, r * 0.96, 0.24 * r, r * 1.54, ink, 1.6);
        starGem(0.24 * r, 1.54 * r, r * 0.1, ink);
      }
    }
    c.restore();
    c.globalCompositeOperation = 'source-over';
    c.rotate(0.13 * Math.sin(6 * t));
    tile('aurora', 8 + id, 0, r * 0.84, r * 1.68);
    c.restore();
  }
  function auroraField(b) {
    if (!b.spellLife) return;
    const t = reduced.matches ? 0 : b.time,
      h = b.hero,
      ink = World.heroes[h][7],
      U = unit;
    c.save();
    c.globalAlpha = Math.min(1, b.spellLife * 3);
    if (h === 54) {
      const x = screenX(b.x, 0.836),
        y = H * 0.68;
      if (b.spellFlash > 0) light(x, y, U * 1.65, ink, b.spellFlash * 2);
      dial(x, y, U * 0.64, -t * 3, ink);
    } else if (h === 55) {
      const x = screenX(b.sigilX, 0.49),
        y = H * 0.49,
        r = b.sigilWidth * half(0.49);
      for (const q of [-1, 1])
        line(
          screenX(b.sigilX + q * b.sigilWidth, 0.13),
          0.13 * H,
          screenX(b.sigilX + q * b.sigilWidth, 0.76),
          0.76 * H,
          '#ebbcff99',
          1.6,
        );
      c.translate(x, y);
      c.scale(1, 0.51);
      oval(0, 0, r, r, '#170732a8');
      light(0, 0, r * 1.3, '#b033ff', 0.31 + b.spellFlash);
      for (let i = 0; i < (economy ? 4 : 9); i++) {
        const d = r * (1 - ((i / 9 + t * 0.62) % 1)),
          a = i * 2.39 + t * 2;
        c.beginPath();
        c.arc(0, 0, d, a, a + 3.4);
        c.strokeStyle = i % 3 ? '#d59cff' : '#ffce87';
        c.lineWidth = 1 + i * 0.36;
        c.stroke();
      }
    } else if (h === 53) {
      const x = screenX(b.sigilX, 0.73),
        y = H * 0.73;
      c.lineCap = 'round';
      for (const [color, width] of [
        ['#10331ae6', 0.27],
        ['#4be975', 0.16],
        ['#ffed93', 0.047],
      ]) {
        c.beginPath();
        for (let i = 0; i <= 24; i++) {
          const f = i / 24,
            p = 0.73 - f * 0.65;
          c.lineTo(screenX(b.sigilX + Math.sin(f * 16 - t * 7) * 0.14 * Math.min(f * 4, 1), p), p * H);
        }
        c.strokeStyle = color;
        c.lineWidth = width * U;
        c.stroke();
      }
      light(x, y, U, ink, Math.abs(b.x - b.sigilX) < 0.22 ? 0.87 : 0.42);
      tile('aurora', 13, x, y + U * 0.17, U * 0.83);
    } else {
      for (const q of [-1, 1]) {
        const x = b.sigilX * q;
        line(screenX(x, 0.1), 0.1 * H, screenX(x, 0.76), 0.76 * H, '#45eaff71', U * 0.27);
        for (let i = 0; i < (economy ? 4 : 8); i++) {
          const p = 0.73 - i * 0.083;
          c.save();
          c.translate(screenX(x, p), p * H);
          c.rotate(q * (0.29 + Math.sin(t * 4 + i) * 0.15));
          facet(U * (0.14 + p * 0.46), ink);
          c.restore();
        }
      }
    }
    c.restore();
  }
  function dragonCast(spell, t) {
    const id = spell.hero - 48,
      col = spell.col,
      r = unit * (1.17 + 0.51 * Math.sin(t * 3));
    c.save();
    c.translate(screenX(spell.x, 0.41), H * 0.403);
    light(0, 0, r * 1.72, col, 0.6);
    c.save();
    c.rotate(t * 0.42);
    if (id === 0) {
      blossom(0, 0, r * 1.46, t);
      for (let j = 0; j < 7; j++) {
        c.rotate((2 * Math.PI) / 7);
        blossom(r * 1.49, 0, r * 0.18, t * 4);
      }
    } else if (id === 1) {
      for (let j = 0; j < 3; j++) {
        c.rotate(Math.PI / 6);
        const d = r * (0.75 + j * 0.14);
        c.strokeStyle = j % 2 ? '#ff912b' : '#ffe6a3';
        c.lineWidth = 2.4;
        c.strokeRect(-d, -d, 2 * d, 2 * d);
        for (let i = 0; i < 4; i++) {
          c.rotate(Math.PI / 2);
          starGem(d, d, r * 0.12, col);
        }
      }
    } else if (id === 2) {
      for (let j = 0; j < 7; j++) {
        c.rotate((2 * Math.PI) / 7);
        lightning(0, 0, r * 1.48, r * 0.44, t + j * 0.22);
        starGem(r * 1.48, r * 0.44, r * 0.075, col);
      }
    } else {
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        c.rotate(-0.27 * Math.sin(t * 4));
        for (let i = 0; i < 5; i++) {
          c.beginPath();
          c.moveTo(0, r * 0.55);
          c.quadraticCurveTo(0.75 * r, -1.09 * r, 1.56 * r, -0.92 * r);
          c.quadraticCurveTo(r * 1.12, -0.38 * r, r * 1.44, 0.05 * r);
          c.quadraticCurveTo(0.8 * r, -0.26 * r, 0, r * 0.55);
          c.fillStyle = '#ff360940';
          c.fill();
          c.strokeStyle = i % 2 ? '#ffce87' : '#ff6235';
          c.lineWidth = 1.8;
          c.stroke();
          c.scale(0.86, 0.86);
          c.rotate(0.27);
        }
        c.restore();
      }
    }
    c.restore();
    c.globalCompositeOperation = 'source-over';
    c.rotate(id === 1 ? -0.7 * Math.sin(t * 6) : -0.16 * Math.cos(t * 4));
    tile('dragon', id + 8, 0, r * 0.82, r * 1.64);
    c.restore();
  }
  function dragonField(b) {
    if (!b.spellLife && !b.spellFlash) return;
    const t = reduced.matches ? 0 : b.time,
      U = unit;
    c.save();
    if (b.hero === 48) {
      const x = screenX(b.petalHit ?? b.x, 0.56),
        y = screenY(0.56);
      line(x, y, screenX(b.x, 0.8), screenY(0.8), '#f4cbff99', 3);
      light(x, y, U * 1.36, '#c45aff', 0.64);
      blossom(x, y, U * (0.65 + b.spellFlash), t);
    } else if (b.hero === 49) {
      const x = screenX(b.anvilX, 0.8),
        y = screenY(0.8),
        w = half(0.8) * 0.23;
      oval(x, y, w, U * 0.29, '#f5963655');
      c.lineWidth = 2;
      oval(x, y, w, U * 0.29, '#ffb948', true);
      c.beginPath();
      c.ellipse(x, y, w, U * 0.29, 0, -Math.PI / 2, -Math.PI / 2 + 6.283 * b.spellTick);
      c.lineWidth = 6;
      c.strokeStyle = '#fff9ab';
      c.stroke();
      if (b.spellFlash > 0) light(x, y, U * 2, '#ffac29', b.spellFlash * 2);
      tile('dragon', 9, x, y - U * 0.54, U * 0.68);
    } else if (b.hero === 50) {
      const mid = W / 2;
      line(mid, H * 0.31, mid, screenY(0.82), '#71f6ff99', 2);
      for (const q of [-1, 1])
        starGem(screenX(0.45 * q, 0.79), screenY(0.79), U * 0.13, b.sailSide === q ? '#fff17a' : '#77fdff');
      if (b.spellFlash > 0) {
        c.globalAlpha = Math.min(1, b.spellFlash * 3);
        for (let i = 0; i < 3; i++)
          lightning(mid, H * 0.24, screenX(b.boltSide * (0.19 + i * 0.25), 0.68), screenY(0.68), t + i);
      }
    } else {
      const y = screenY(0.8),
        top = screenY(0.08),
        x = screenX(b.x, 0.8);
      for (let j = 0; j < 3; j++) {
        const w = 0.23 - j * 0.094;
        c.fillStyle = ['#f031115b', '#ff691176', '#ffdf9ba4'][j];
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(screenX(b.x - w, 0.53), screenY(0.53));
        c.lineTo(screenX(b.x - w, 0.08), top);
        c.lineTo(screenX(b.x + w, 0.08), top);
        c.lineTo(screenX(b.x + w, 0.53), screenY(0.53));
        c.closePath();
        c.fill();
      }
      if (!economy)
        for (let j = 0; j < 16; j++) {
          const f = (t * 1.3 + j * 0.063) % 1,
            d = 0.8 - 0.72 * f;
          starGem(screenX(b.x + 0.18 * Math.sin(t * 9 + j * 14), d), screenY(d), U * 0.049, '#ffc460');
        }
    }
    c.restore();
  }
  function celestialField(b) {
    const t = reduced.matches ? 0 : b.time,
      r = unit;
    c.save();
    if (b.reefTime > 0) {
      const x = screenX(b.reefX, 0.43),
        y = H * 0.43;
      c.translate(x, y);
      c.scale(1, 0.51);
      c.globalAlpha = Math.min(0.93, b.reefTime);
      for (let i = 0; i < 4; i++) {
        c.rotate(Math.PI / 2);
        c.beginPath();
        for (let j = 0; j <= 24; j++) {
          const a = j * 0.11 + t * 2,
            d = (0.16 + j * 0.07) * r;
          c.lineTo(d * Math.cos(a), d * Math.sin(a));
        }
        c.strokeStyle = i % 2 ? '#affffd' : '#27ebea';
        c.lineWidth = i % 2 ? 2 : 4;
        c.stroke();
      }
    } else if (b.hunt > 0 || b.leapTime > 0) {
      for (const side of [-1, 1])
        if (b.huntSide !== side && b.hunt > 0) {
          const x = screenX(side * 0.62, 0.745);
          for (let i = 0; i < 2; i++)
            for (const f of [-1, 1])
              line(
                x + i * side * 9 - side * 9,
                H * 0.745 + f * 10,
                x + i * side * 9,
                H * 0.745,
                '#bfff6c',
                4,
              );
          light(x, H * 0.745, r * 0.65, '#82ff38');
        }
      if (b.leapTime > 0) {
        c.globalAlpha = b.leapTime / 0.52;
        for (let i = 0; i < 3; i++)
          line(
            screenX(-b.huntSide * 0.81, 0.61),
            H * (0.61 + i * 0.035),
            screenX(0.79 * b.huntSide, 0.27),
            H * (0.27 + i * 0.035),
            '#cfff74',
            3,
          );
      }
    } else if (b.rubyTime > 0 || b.rubyFlash > 0) {
      const x = screenX(b.x, 0.8),
        y = H * 0.8;
      for (let i = 0; i < 6 - b.jewels; i++) {
        const a = t + (i * Math.PI) / 3;
        starGem(x + r * Math.cos(a), y + r * 0.4 * Math.sin(a), r * 0.095, '#ff4539');
      }
      if (b.rubyFlash > 0) {
        c.globalAlpha = b.rubyFlash / 0.42;
        const d = r * (reduced.matches ? 2 : 1 + (0.42 - b.rubyFlash) * 6);
        c.lineWidth = 5;
        oval(W / 2, H * 0.49, d, d * 0.61, '#ff6227', true);
      }
    } else if (b.skyTime > 0) {
      for (const sign of [-1, 1]) {
        const lane = sign * b.skyX;
        line(screenX(lane, 0.78), H * 0.78, screenX(lane, 0.12), H * 0.12, '#a4e7ff6b', 3);
        starGem(screenX(lane, 0.755), H * 0.755, r * 0.29, '#4797ff');
        for (let j = 0; j < 4; j++)
          light(screenX(lane, 0.73 - j * 0.076), H * (0.73 - j * 0.076), r * 0.2, '#947afa', 0.63 - j * 0.11);
      }
    }
    c.restore();
  }
  function celestialCast(spell, t) {
    const id = spell.hero - 44,
      col = spell.col,
      r = unit * (1.38 + Math.sin(t * Math.PI) * 0.44);
    c.save();
    c.translate(screenX(spell.x, 0.45), H * 0.445);
    light(0, 0, r * 1.52, col, 0.51);
    c.save();
    c.rotate(t * (id === 1 ? 3 : 0.6));
    if (id === 0) {
      for (let i = 0; i < 9; i++) {
        c.rotate((Math.PI * 2) / 9);
        c.beginPath();
        c.moveTo(r * 0.28, 0);
        c.bezierCurveTo(r, -0.84 * r, 1.52 * r, 0, r * 1.16, 0.5 * r);
        c.quadraticCurveTo(1.13 * r, -0.14 * r, 0.28 * r, 0);
        c.fillStyle = i % 2 ? '#36f7ff99' : '#348affae';
        c.fill();
        c.strokeStyle = '#96ffff';
        c.lineWidth = 1.6;
        c.stroke();
        starGem(r * 1.25, 0, r * 0.051, col);
      }
    } else if (id === 1) {
      for (let i = 0; i < 16; i++) {
        c.rotate(Math.PI / 8);
        c.beginPath();
        c.moveTo(r * 0.73, 0);
        c.lineTo(r * (i % 2 ? 1.13 : 1.4), -r * 0.32);
        c.lineTo(r * 0.9, r * 0.22);
        c.closePath();
        c.fillStyle = i % 2 ? '#7ee81b99' : '#0aad52c9';
        c.fill();
        c.strokeStyle = '#e7ff7c';
        c.lineWidth = 1.4;
        c.stroke();
      }
    } else if (id === 2) {
      for (let i = 0; i < 8; i++) {
        c.rotate(Math.PI / 4);
        c.beginPath();
        c.moveTo(0.54 * r, 0);
        c.quadraticCurveTo(1.59 * r, 0.32 * r, 1.24 * r, -r * 0.52);
        c.quadraticCurveTo(1.33 * r, -r * 0.05, 0.54 * r, 0);
        c.fillStyle = '#ff4613cc';
        c.fill();
        c.strokeStyle = '#ffb960';
        c.lineWidth = 2;
        c.stroke();
        starGem(1.1 * r, 0, 0.088 * r, '#ff5632');
      }
    } else {
      for (let i = 0; i < 3; i++) {
        c.rotate(Math.PI / 3);
        c.lineWidth = 1.8;
        oval(0, 0, 1.56 * r, 0.55 * r, i ? '#ffeeb7' : '#6dcaff', true);
        const a = t * 3 + i * 2;
        starGem(1.56 * r * Math.cos(a), 0.55 * r * Math.sin(a), r * 0.136, col);
      }
    }
    c.restore();
    c.globalCompositeOperation = 'source-over';
    tile('celestial', id + 8, 0, r * 0.8, r * 1.6);
    c.restore();
  }
  function solsticeCast(spell, t) {
    const id = spell.hero - 40,
      r = unit * (1.59 + 0.42 * Math.sin(t * 3));
    c.save();
    c.translate(screenX(spell.x, 0.48), H * 0.46);
    light(0, 0, r * 1.52, spell.col, 0.45);
    c.lineWidth = Math.max(1.3, unit * 0.029);
    if (id === 0) {
      // A silver crescent encircles the ringing bell.
      c.save();
      c.rotate(-0.43 + t * 0.77);
      for (let j = 0; j < 3; j++) {
        const d = r * (0.83 + j * 0.26);
        c.strokeStyle = j === 1 ? '#e1a3ff' : '#ab74ff';
        c.beginPath();
        c.arc(0, 0, d, 0.12 * Math.PI, 1.88 * Math.PI);
        c.stroke();
      }
      c.fillStyle = '#f0caff';
      c.beginPath();
      c.arc(0, 0, r * 1.2, Math.PI * 0.56, Math.PI * 1.44);
      c.bezierCurveTo(-r * 0.96, -r * 0.87, -r * 0.96, r * 0.87, -r * 0.22, r * 1.18);
      c.fill();
      for (let j = 0; j < 9; j++) {
        c.rotate(0.698);
        light(0, -1.34 * r, r * 0.18, '#d7aaff', 0.86);
      }
      c.restore();
    } else if (id === 1) {
      for (let i = -4; i <= 4; i++) {
        c.save();
        c.translate(0, r * 0.46);
        c.rotate(i * (0.08 + Math.min(0.37, t * 1.09)));
        const h = r * (1.85 + Math.sin(7 * t + i) * 0.15);
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(-0.52 * r, -h * 0.5, r * 0.32, -h * 0.59, 0, -h);
        c.bezierCurveTo(0.59 * r, -h * 0.63, -r * 0.24, -h * 0.46, 0, 0);
        c.fillStyle = i % 2 ? '#f33809ca' : '#ff7514d8';
        c.fill();
        light(0, -h * 0.83, 0.24 * r, '#ff6e35', 0.86);
        c.strokeStyle = '#ffb049';
        c.lineWidth = 1.6;
        c.stroke();
        c.restore();
      }
    } else if (id === 2) {
      c.save();
      c.rotate(0.5 * t);
      for (let j = 0; j < 6; j++) {
        c.rotate(Math.PI / 3);
        line(0, 0, 0, -r * 1.49, '#37aeff', 5);
        line(0, 0, 0, -r * 1.53, '#cfffff', 1.5);
        for (const sign of [-1, 1])
          for (const d of [0.65, 1.02]) {
            line(0, -r * d, 0.3 * r * sign, -r * (d + 0.31), '#95eaff', 2.5);
          }
        c.save();
        c.translate(0, -r * 1.56);
        facet(r * 0.14, '#5edaff');
        c.restore();
      }
      c.restore();
    } else {
      c.save();
      c.rotate(-t);
      oval(0, 0, r, r, '#ffd768', true);
      oval(0, 0, r * 0.94, r * 0.94, '#fff8d8', true);
      for (let i = 0; i < 32; i++) {
        c.rotate(Math.PI / 16);
        const h = r * (i % 2 ? 1.24 : 1.55);
        c.beginPath();
        c.moveTo(0, -h);
        c.lineTo(-0.067 * r, -r);
        c.lineTo(0.067 * r, -r);
        c.closePath();
        c.fillStyle = i % 2 ? '#ff8b22' : '#ffd765';
        c.fill();
      }
      c.restore();
    }
    c.globalCompositeOperation = 'source-over';
    c.rotate(-0.64 + 0.18 * Math.sin(t * 9));
    tile('solstice', id + 8, 0, r * 0.81, 1.62 * r);
    c.restore();
  }
  function solsticeField(b) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const t = reduced.matches ? 0 : b.time;
    if (b.spirits > 0) {
      for (let i = 0; i < b.spirits; i++) {
        const a = t * 3 + (i * 2 * Math.PI) / 9;
        light(
          screenX(b.x, 0.8) + unit * Math.sin(a),
          H * 0.75 + unit * 0.34 * Math.cos(a),
          unit * 0.29,
          '#ff6428',
          0.8,
        );
      }
    }
    if (b.front > 0) {
      const y = screenY(b.front),
        r = half(b.front);
      line(W / 2 - r, y, W / 2 + r, y, '#60dfff', 3);
      for (let i = -8; i <= 8; i++) {
        c.save();
        c.translate(W / 2 + i * r * 0.119, y);
        c.scale(0.55, 1.8);
        facet(unit * (0.24 + 0.07 * Math.sin(10 * t + i)), '#59cdff');
        c.restore();
      }
    }
    if (b.sunGate > 0) {
      const glow = reduced.matches ? 0.5 : Math.max(0.15, b.sunTimer);
      const x = screenX(b.sunX, 0.83);
      c.globalAlpha = 0.46 * glow;
      c.beginPath();
      for (const [d, sign] of [
        [0.06, -1],
        [0.06, 1],
        [0.83, 1],
        [0.83, -1],
      ])
        c.lineTo(screenX(b.sunX + 0.34 * sign, d), H * d);
      c.closePath();
      c.fillStyle = '#bc7916';
      c.fill();
      c.globalAlpha = 0.58 + 0.22 * glow;
      for (const sign of [-1, 1]) {
        const edge = b.sunX + 0.34 * sign;
        line(screenX(edge, 0.06), H * 0.06, screenX(edge, 0.83), H * 0.83, '#ffd750', 2.4);
      }
      light(x, H * 0.79, 1.36 * unit, '#ffba33', 0.5 * glow);
    }
    c.restore();
  }
  // The six gold segments indicate a live parry window. The winged
  // response replaces the ring only when the player actually parries.
  let readyRing;
  function parryShield(b) {
    if (!readyRing) {
      readyRing = document.createElement('canvas');
      readyRing.width = readyRing.height = 192;
      const q = readyRing.getContext('2d');
      q.drawImage(haloTexture('#ffb530'), 6, 6, 180, 180);
      q.translate(96, 96);
      for (let i = 0; i < 6; i++) {
        q.rotate(Math.PI / 3);
        q.beginPath();
        q.arc(0, 0, 74, 0.12, 0.92);
        q.strokeStyle = '#5b2a01';
        q.lineWidth = 10;
        q.stroke();
        q.strokeStyle = '#ffeb7a';
        q.lineWidth = 5;
        q.stroke();
        inlay(q, 'M61 0L74 -6L88 0L74 6Z', '#fff5bf', '#623400');
      }
    }
    const r = unit * 1.3;
    c.drawImage(readyRing, screenX(b.x, 0.814) - r, screenY(0.812) - unit * 0.42 - r, 2 * r, 2 * r);
  }
  function astralCast(spell, t) {
    const id = spell.hero - 36,
      r = unit * (1.72 + 0.35 * Math.sin(t * 3));
    c.save();
    c.translate(screenX(spell.x, 0.48), H * 0.46);
    light(0, 0, r * 1.58, spell.col, 0.58);
    c.strokeStyle = spell.col;
    c.lineWidth = Math.max(1.3, unit * 0.035);
    if (id === 0) {
      // A dial winds backwards as the sand falls.
      for (const size of [1.01, 1.22]) oval(0, 0, r * size, r * size, spell.col, true);
      for (let j = 0; j < 36; j++) {
        c.rotate(Math.PI / 18);
        line(0, -r * 1.19, 0, -r * (j % 3 ? 1.14 : 1.04), j % 3 ? '#ffe9b2' : '#91ffef', j % 3 ? 1 : 3.5);
      }
      for (const a of [-5 * t, 2 - t]) {
        line(0, 0, Math.sin(a) * r, -Math.cos(a) * r, '#fffcca', 3);
      }
    } else if (id === 1) {
      c.save();
      c.rotate(t * 4.5);
      for (let i = 0; i < 5; i++) {
        c.rotate(Math.PI * 0.4);
        c.fillStyle = i % 2 ? '#9effc2b8' : '#51eebbde';
        c.beginPath();
        c.moveTo(r * 1.32, -r * 0.68);
        c.quadraticCurveTo(r * 0.94, r * 0.98, -r * 0.52, r);
        c.quadraticCurveTo(r * 1.25, r * 0.65, r * 1.32, -r * 0.68);
        c.fill();
        oval(r, 0.56 * r, r * 0.034, r * 0.08, '#fff5b4');
      }
      c.restore();
    } else if (id === 2) {
      for (let i = 0; i < (economy ? 9 : 19); i++) {
        const a = i * 2.4,
          reach = r * (0.74 + 0.85 * t + 0.14 * Math.sin(i * 31));
        const x = Math.sin(a) * reach,
          y = Math.cos(a) * reach;
        line(x * 0.66, y * 0.66, x, y, '#ff7429', 3);
        light(x, y, r * 0.2, '#ff5820', 0.85);
        c.save();
        c.translate(x, y);
        c.rotate(-a);
        facet(r * 0.139, '#ff8b38');
        c.restore();
      }
    } else {
      c.save();
      c.rotate(-t * 0.7);
      oval(0, 0, r * 1.27, r * 1.27, spell.col, true);
      for (let i = 0; i < 7; i++) {
        const a = (i * Math.PI * 4) / 7,
          b = ((i + 1) * Math.PI * 4) / 7;
        const x = Math.cos(a) * r * 1.27,
          y = Math.sin(a) * r * 1.27;
        line(x, y, r * 1.27 * Math.cos(b), r * 1.27 * Math.sin(b), '#a4d5ff', 1.8);
        light(x, y, r * 0.35, '#93b7ff', 0.91);
        line(x - r * 0.11, y, x + r * 0.11, y, '#fffada', 2);
        line(x, y - r * 0.16, x, y + r * 0.16, '#fffada', 2);
      }
      c.restore();
    }
    // A solid weapon silhouette keeps the cast legible against bright scenery.
    c.globalCompositeOperation = 'source-over';
    c.rotate(-0.63 + 0.21 * Math.sin(t * 5));
    tile('astral', id + 8, 0, r * 0.78, 1.56 * r);
    c.restore();
  }
  function astralField(b) {
    const x = screenX(b.x, 0.83),
      y = H * 0.81,
      t = reduced.matches ? 0 : b.time;
    c.save();
    c.globalCompositeOperation = 'lighter';
    if (b.rewind > 0) {
      c.strokeStyle = '#ffdc6b';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x, y - unit * 0.45, unit * 0.85, -Math.PI * 0.5, (b.rewind * 0.4 - 0.5) * Math.PI);
      c.stroke();
    }
    if (b.dance > 0 && b.slashes) {
      const dx = screenX(-b.edge * 0.43, 0.78);
      for (let i = 0; i < b.slashes; i++)
        line(dx + i * 6, H * 0.738, dx + 7 + i * 6, H * 0.716, '#8bffbd', 3);
    }
    if (b.slash > 0 && !reduced.matches) {
      c.globalAlpha = b.slash / 0.43;
      for (let i = 0; i < 3; i++)
        line(
          screenX(-0.6, 0.68),
          H * (0.68 + i * 0.03),
          screenX(0.64, 0.3),
          H * (0.28 + i * 0.03),
          '#8affdd',
          4 - i,
        );
    }
    if (b.forge > 0) light(x, y, unit * 1.35, '#ff5410', 0.46 + 0.12 * Math.sin(t * 9));
    for (let i = 0; i < b.stars; i++) {
      const a = i * 0.9 + t;
      light(x + unit * Math.cos(a), y + unit * (0.38 * Math.sin(a) - 0.71), unit * 0.29, '#80cfff', 0.84);
    }
    c.restore();
  }
  // A glancing hit throws off two sparks. A full stop locks the facets
  // together. The underlying hit keeps its material and original rank.
  const barriers = [];
  let defence = 0, deflectedAt = -10;
  function bossDefence(b, still) {
    const age = (b.time + aftermathTime - deflectedAt) / 0.28;
    if (!defence || age >= 1 || age < 0 || lastBoss !== b.boss) return;
    let art = barriers[defence];
    if (!art) {
      art = barriers[defence] = document.createElement('canvas');
      art.width = 256;
      art.height = 144;
      const q = art.getContext('2d');
      q.translate(128, 62);
      const hard = defence === 2;
      const colour = hard ? '#82eeff' : '#ffc86b';
      const gradient = q.createLinearGradient(0, -44, 0, 62);
      gradient.addColorStop(0, '#142438');
      gradient.addColorStop(0.43, hard ? '#257cbb' : '#ae6026');
      gradient.addColorStop(1, '#132439');
      q.lineJoin = 'round';
      for (const sign of [-1, 1]) {
        q.save();
        q.scale(sign, 1);
        q.fillStyle = colour;
        q.beginPath();
        q.moveTo(28, 27);
        q.quadraticCurveTo(97, 3, 110, -35);
        q.quadraticCurveTo(104, 7, 28, 36);
        q.fill();
        q.fillStyle = '#fffce1';
        q.beginPath();
        q.moveTo(58, 32);
        q.lineTo(118, -2);
        q.lineTo(89, 22);
        q.fill();
        if (!hard) {
          q.translate(8, 0);
          q.rotate(0.15);
        }
        q.beginPath();
        q.moveTo(0, -41);
        q.lineTo(42, -24);
        q.quadraticCurveTo(44, 35, 0, 61);
        q.closePath();
        q.strokeStyle = '#071628';
        q.lineWidth = 12;
        q.stroke();
        q.fillStyle = gradient;
        q.fill();
        q.lineWidth = 5;
        q.strokeStyle = colour;
        q.stroke();
        q.beginPath();
        q.moveTo(0, -24);
        q.lineTo(18, 2);
        q.lineTo(0, 33);
        q.fillStyle = sign === 1 ? '#fff8d8' : colour;
        q.fill();
        q.restore();
      }
    }
    const u = b.boss;
    const r = unit * (1.03 + b.level.tier * 0.09) * (still ? 1 : 0.84 + Math.sin(age * Math.PI) * 0.25);
    const x = screenX(u.x, u.y);
    const y = screenY(u.y) - unit * 0.14;
    c.globalAlpha = Math.min(1, 2 * (1 - age));
    c.drawImage(art, x - r, y - r * 0.48, r * 2, r * 1.125);
    c.globalAlpha = 1;
  }
  // Cache four ranks of the two aiming directions, lock and confirmed break.
  // Bake the glyph into the sight to keep each state at one blit.
  const sights = [];
  function bossTarget(b, rank) {
    const boss = b.boss;
    const hit = b.shatter > 0;
    const ready = hit || Math.abs(boss.x - b.x) <= b.dawnWidth;
    const aim = hit ? 3 : ready ? 2 : boss.x > b.x ? 1 : 0;
    const id = aim * 4 + rank;
    let stamp = sights[id];
    if (!stamp) {
      stamp = sights[id] = document.createElement('canvas');
      stamp.width = stamp.height = 256;
      const q = stamp.getContext('2d');
      q.translate(128, 128);
      const col = hit ? '#deffff' : ready ? '#74ffe5' : '#ffd472';
      if (ready) {
        q.globalAlpha = 0.23;
        q.drawImage(haloTexture(col), -80, -80, 160, 160);
        q.globalAlpha = 1;
      }
      q.lineCap = q.lineJoin = 'round';
      const mark = new Path2D();
      for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 2;
        const span = hit ? 0.29 : ready ? 0.6 : 0.44;
        mark.moveTo(98 * Math.cos(angle - span), 98 * Math.sin(angle - span));
        mark.arc(0, 0, 98, angle - span, angle + span);
        const dx = Math.cos(angle), dy = Math.sin(angle);
        mark.moveTo(78 * dx, 78 * dy);
        mark.lineTo(114 * dx, 114 * dy);
        for (let n = 0; n < rank; n++) {
          const a = angle + (n === 2 ? 0.38 : n === 1 ? -0.21 : 0.21);
          mark.moveTo(97 * Math.cos(a), 97 * Math.sin(a));
          mark.lineTo(107 * Math.cos(a), 107 * Math.sin(a));
        }
      }
      if (hit) {
        mark.moveTo(-30, 0);
        mark.lineTo(-8, 24);
        mark.lineTo(36, -22);
      } else if (!ready) {
        const dir = aim === 1 ? 1 : -1;
        mark.moveTo(-dir * 12, -24);
        mark.lineTo(dir * 15, 0);
        mark.lineTo(-dir * 12, 24);
      } else {
        mark.moveTo(0, -17);
        mark.lineTo(14, 0);
        mark.lineTo(0, 17);
        mark.lineTo(-14, 0);
        mark.closePath();
      }
      q.strokeStyle = '#112030';
      q.lineWidth = 13;
      q.stroke(mark);
      q.strokeStyle = col;
      q.lineWidth = 6;
      q.stroke(mark);
    }
    const r = unit * (0.57 + 0.1 * b.level.tier);
    const pulse = reduced.matches ? 1 : hit ? 2 - b.shatter : 1 + Math.sin(b.time * 6) * 0.04;
    const d = r * 1.28 * pulse;
    const x = screenX(boss.x, boss.y), y = hitY(boss);
    if (hit) c.globalAlpha = Math.min(1, b.shatter * 2);
    c.drawImage(stamp, x - d, y - d, 2 * d, 2 * d);
    c.globalAlpha = 1;
  }
  function groveCast(spell, t) {
    const id = spell.hero - 32,
      x = screenX(spell.x, 0.48),
      y = H * 0.47;
    const r = unit * (1.42 + Math.min(1, t * 3) * 0.65);
    c.save();
    c.translate(x, y);
    light(0, 0, r * 1.6, spell.col, 0.57);
    const count = economy ? 6 : 12;
    if (id === 1) {
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          if (Math.abs(j) + Math.abs(i) > 3) continue;
          honeyCell(i * r * 0.54, j * r * 0.62 + (i % 2) * r * 0.31, 0.34 * r);
        }
    } else {
      for (let j = 0; j < count; j++) {
        const a = (j * 2 * Math.PI) / count + t * (id === 2 ? 3 : 1.55);
        c.save();
        c.rotate(a);
        if (id === 0) {
          c.strokeStyle = j % 2 ? '#7bfff2' : '#70d6ff';
          c.lineWidth = r * 0.023;
          c.beginPath();
          c.moveTo(0.45 * r, 0);
          c.bezierCurveTo(1.3 * r, 0.44 * r, 1.5 * r, -0.63 * r, 1.1 * r, -0.7 * r);
          c.stroke();
          oval(1.1 * r, -0.7 * r, 0.04 * r, 0.04 * r, '#ffffff');
        } else if (id === 2) {
          c.translate(r * (0.82 + 0.45 * t), 0);
          c.rotate(0.52);
          c.fillStyle = j % 2 ? '#c088ff' : '#ffbaff';
          c.beginPath();
          c.moveTo(0, -0.18 * r);
          c.quadraticCurveTo(-0.23 * r, -0.12 * r, 0, 0.25 * r);
          c.quadraticCurveTo(0.11 * r, -0.09 * r, 0, -0.18 * r);
          c.fill();
        } else {
          c.translate(r * (1.02 + 0.1 * Math.sin(t * 7)), 0);
          line(0, 0, 0.31 * r, 0, '#faff96', 2);
          c.rotate(Math.PI * 0.5);
          facet(0.16 * r, spell.col);
        }
        c.restore();
      }
    }
    c.globalCompositeOperation = 'source-over';
    c.translate(0, -r * 0.15 * t);
    tile('grove', 12 + id, 0, r * 0.87, 1.72 * r);
    c.restore();
  }
  function moonField(b) {
    const x = screenX(b.x, 0.81),
      y = screenY(0.81),
      s = unit,
      t = reduced.matches ? 0 : b.time;
    c.save();
    if (b.lotus > 0) {
      const px = screenX(b.flowerX, 0.81),
        r = 0.33 * half(0.81),
        active = Math.abs(b.x - b.flowerX) <= 0.33;
      c.lineWidth = active ? 2.5 : 1.4;
      oval(px, y, r, s * 0.55, active ? '#73ffb3' : '#dce991', true);
      light(px, y, r * 0.76, '#25ff9c', active ? 0.56 : 0.19);
      petalWheel(px, y, s * 0.79, t * 0.51);
    }
    if (b.copies) {
      for (let i = 0; i < b.copies; i++)
        tile(
          'verdant',
          9,
          x + (i ? 1 : -1) * s * 0.73,
          y - s * (0.92 + 0.08 * Math.sin(t * 3 + i)),
          s * 0.56,
        );
    }
    if (b.feathers > 0) {
      c.globalCompositeOperation = 'lighter';
      for (const sign of [-1, 1])
        for (let i = 0; i < 6; i++) {
          const dy = Math.sin(t * 6) * 0.15;
          const px = x + sign * s * (1.22 - i * 0.1),
            py = y - s * (1.3 + dy - 0.19 * i);
          c.beginPath();
          c.moveTo(x, y - s * 0.32);
          c.quadraticCurveTo(px, y - s * 0.5, px, py);
          c.quadraticCurveTo(px - sign * s * 0.38, py + s * 0.42, x, y - s * 0.32);
          c.fillStyle = i % 2 ? '#ff8b267a' : '#ff2812c9';
          c.fill();
          c.strokeStyle = '#ffcc58';
          c.lineWidth = 1.2;
          c.stroke();
        }
    }
    if (b.pack > 0) {
      for (const sign of [-1, 1]) {
        const lane = b.x + sign * 0.36,
          px = screenX(lane, 0.77);
        const py = screenY(0.75) - s * 0.11 * Math.abs(Math.sin(t * 9));
        c.globalAlpha = 0.78;
        light(px, py - s * 0.32, s * 0.76, '#3b8aff');
        tile('verdant', 15, px, py, s * 0.86);
        const reach = reduced.matches ? 0.52 : 0.78 - b.nextPulse * 0.68;
        c.globalAlpha = 0.5 * b.nextPulse;
        for (let i = -1; i <= 1; i++)
          line(px + i * 6, py - s * 0.64, screenX(lane, reach) + i * 4, screenY(reach), '#b2f6ff', 2.2);
      }
    }
    c.restore();
  }
  function moonCast(spell, t) {
    const x = screenX(spell.x, 0.47),
      y = screenY(0.47),
      r = unit * (1.12 + Math.sin(t * 3) * 0.65),
      h = spell.hero;
    c.save();
    if (h === 28) {
      petalWheel(x, y, r, t * 1.24);
      petalWheel(x, y, r * 0.62, -t * 1.24);
      light(x, y, r * 0.69, '#81ff91', 0.8);
    } else if (h === 29) {
      c.translate(x, y);
      c.rotate(t * 0.88);
      c.lineWidth = 2;
      for (const k of [0.94, 1.08]) oval(0, 0, r * k, r * k, '#ffd77b', true);
      for (let i = 0; i < 12; i++) {
        c.rotate(Math.PI / 6);
        line(0, -r * 0.87, 0, -r * 1.16, '#ffeaa1', 2.5);
        if (i % 2 === 0) line(0, -r * 0.86, r * 0.745, r * 0.43, '#ffb74a', 1.7);
      }
      c.rotate(-t * 0.88);
      c.globalCompositeOperation = 'source-over';
      tile('verdant', 9, 0, r * 0.58, r * 1.18);
    } else if (h === 30) {
      c.translate(x, y + r * (0.61 - t));
      c.globalCompositeOperation = 'source-over';
      tile('verdant', 14, 0, r * 0.85, r * 1.9);
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4 + t * 2.1,
          d = r * (0.84 + t * 0.52);
        light(Math.cos(a) * d, Math.sin(a) * d, r * 0.35, '#ff8919', 0.91);
      }
    } else {
      c.lineWidth = r * 0.16;
      c.strokeStyle = '#7edfff';
      c.beginPath();
      c.arc(x, y, r, -1, 3.8);
      c.stroke();
      c.globalCompositeOperation = 'source-over';
      tile('verdant', 15, x, y + r * 0.73, r * 1.5);
      for (const s of [-1, 1])
        for (let j = 0; j < 3; j++) {
          const px = x + r * s * (0.9 + j * 0.17);
          line(px, y - r * 0.56, px - 0.34 * r * s, y + r * 0.62, '#cbfaff', 3.3);
        }
    }
    c.restore();
  }

  function magic() {
    if (!cast || reduced.matches) return;
    const t = cast.age;
    c.save();
    c.globalCompositeOperation = 'lighter';
    const sx = screenX(cast.x, 0.83),
      sy = screenY(0.83);
    c.globalAlpha = Math.min(1, (1.06 - t) * 3);
    if (cast.hero >= 64) {
      const radius = unit * (0.62 + 0.42 * t),
        ink = cast.col;
      c.translate(screenX(cast.x, 0.39), H * (0.49 - 0.16 * t));
      light(0, 0, radius * 2, ink, 0.47);
      c.rotate(t * 1.8);
      for (let j = 0; j < 6; j++) {
        c.rotate(Math.PI / 3);
        c.beginPath();
        c.arc(0, 0, radius, 0.1, 0.84);
        c.strokeStyle = ink;
        c.lineWidth = 2;
        c.stroke();
        starGem(radius, 0, radius * 0.076, ink);
      }
      c.rotate(-t * 1.8);
      tile(heroSheet(cast.hero), 8 + (cast.hero % 4), 0, radius * 0.72, radius * 1.44);
    } else if (cast.hero >= 60) jadeCast(cast, t);
    else if (cast.hero >= 56) tempestCast(cast, t);
    else if (cast.hero >= 52) auroraCast(cast, t);
    else if (cast.hero >= 48) dragonCast(cast, t);
    else if (cast.hero >= 44) celestialCast(cast, t);
    else if (cast.hero >= 40) solsticeCast(cast, t);
    else if (cast.hero >= 36) astralCast(cast, t);
    else if (cast.hero >= 32) groveCast(cast, t);
    else if (cast.hero >= 28) moonCast(cast, t);
    else if (cast.hero >= 24) drawStormSpell(cast, t);
    else if (cast.hero >= 20) {
      drawZenithSpell(cast, sx, sy, t);
    } else if (cast.hero >= 16) {
      drawEclipseSpell(cast, sx, sy, t);
    } else if (cast.hero >= 12) {
      const f = Math.min(t, 1),
        col = cast.col;
      const x = screenX(0, 0.43),
        y = screenY(0.43);
      if (cast.hero === 12) {
        // Two mirrored sand streams pour around a suspended hourglass.
        const r = unit * (1.12 + 0.35 * Math.sin(f * 3));
        for (const side of [-1, 1]) {
          c.beginPath();
          c.moveTo(x - side * r * 0.58, y - r);
          c.bezierCurveTo(
            x - side * r * 0.55,
            y - r * 0.12,
            x + side * r * 0.55,
            y + r * 0.12,
            x + side * r * 0.58,
            y + r,
          );
          c.strokeStyle = col;
          c.lineWidth = 2.7;
          c.stroke();
          line(x - r * 0.68, y + r * side, x + r * 0.68, y + r * side, '#ffc663', 5);
          for (let j = 0; j < 56; j++) {
            const phase = (j / 56 + f * 0.95) % 1;
            const a = j * 2.39 + f * 7;
            const px = x + r * side * (0.4 + phase) * Math.cos(a),
              py = y + r * (phase * 2.5 - 1.25);
            line(px, py, px + r * 0.08 * Math.sin(a), py - r * 0.032, j % 2 ? '#ffb647' : col, 2);
          }
          light(x, y + side * r * 0.98, r * 0.55, col, 0.45);
        }
        line(x, y - r * 0.48, x, y + r * 0.8, '#ffcd68', 3);
        light(x, y, r * 0.54, '#ffcb6b', 0.86);
      } else if (cast.hero === 13) {
        for (let i = -2; i <= 2; i++) {
          const phase = f - Math.abs(i) * 0.12;
          if (phase <= 0 || phase > 0.76) continue;
          const lane = i * 0.38,
            h = 0.28 + 0.13 * (2 - Math.abs(i));
          let px = screenX(lane, 0.02),
            py = 0;
          for (let j = 1; j <= 12; j++) {
            const ry = (h * j) / 12,
              rx = screenX(lane + 0.062 * Math.sin(i + j * 2.5 + f * 33), ry);
            line(px, py, rx, ry * H, '#7844f888', 9);
            line(px, py, rx, ry * H, '#e5c4ff', 2.2);
            px = rx;
            py = ry * H;
          }
          light(px, py, unit * 1.35, col, 0.6);
          oval(px, py, unit * phase * 2, unit * phase * 0.66, col, true);
        }
      } else if (cast.hero === 14) {
        const r = unit * (0.85 + 1.15 * f);
        for (const sign of [-1, 1]) {
          c.save();
          c.translate(x + sign * r * (1 - f), y);
          c.rotate(sign * (0.8 + 1.5 * (1 - f)));
          c.strokeStyle = '#f33a1980';
          c.lineWidth = unit * 0.3;
          c.beginPath();
          c.arc(0, 0, r * 1.17, 0, Math.PI * 1.38);
          c.stroke();
          c.globalCompositeOperation = 'source-over';
          tile('ascendants', 10, 0, r * 0.64, r * 1.44);
          c.restore();
        }
        light(x, y, r * 0.88, col, 0.5);
      } else {
        const r = unit * (0.62 + 1.25 * f);
        c.translate(x, y);
        c.rotate(-f * 0.72);
        for (let j = 0; j < 24; j++) {
          c.rotate(Math.PI / 12);
          const reach = j % 3 ? 1.13 : 1.55;
          line(0, -r * 0.71, 0, -r * reach, col, j % 3 ? 1.4 : 3.1);
        }
        c.lineWidth = 2;
        oval(0, 0, r, r, '#ffd174', true);
        oval(0, 0, r * 0.78, r * 0.78, col, true);
        light(0, 0, r * 1.4, '#ffb420', 0.6);
        c.globalCompositeOperation = 'source-over';
        tile('ascendants', 11, 0, r * 0.61, r * 1.22);
      }
    } else if (cast.hero >= 8) {
      const f = Math.min(1, t),
        col = cast.col;
      const mx = screenX(0, 0.42),
        my = screenY(0.42);
      c.lineWidth = 1.6;
      if (cast.hero === 8) {
        const grow = Math.min(1, f * 1.85);
        for (let i = 0; i < 8; i++) {
          const lane = (i - 3.5) * 0.24;
          let x = sx,
            y = sy;
          for (let j = 1; j <= 24; j++) {
            const phase = j / 24,
              py = 0.82 - 0.68 * phase * grow;
            const px = screenX(lane + 0.062 * Math.sin(phase * 14 + i + f * 4), py);
            const tip = H * py;
            const w = Math.max(1, unit * (0.064 - 0.05 * phase));
            line(x, y, px, tip, '#54fe92a8', w);
            if (j % 4 === 2) {
              c.save();
              c.translate(px, tip);
              c.rotate(Math.atan2(tip - y, px - x) + ((j + i) % 3 ? 0.61 : -0.61));
              const leaf = unit * (1 - phase * 0.75) * 0.26 * grow;
              c.beginPath();
              c.moveTo(0, 0);
              c.quadraticCurveTo(leaf * 0.58, -leaf * 0.44, leaf, 0);
              c.quadraticCurveTo(leaf * 0.58, leaf * 0.42, 0, 0);
              c.fillStyle = j % 8 === 2 ? '#e1ff76bc' : '#51e681dc';
              c.fill();
              c.restore();
            }
            x = px;
            y = tip;
          }
          light(x, y, unit * 0.38, col);
        }
      } else if (cast.hero === 9) {
        c.globalCompositeOperation = 'source-over';
        for (const side of [-1, 1]) {
          c.save();
          c.translate(sx, sy - unit * 0.43);
          c.scale(side, 1);
          const span = half(0.68) * Math.sin(f * 2.35);
          const rise = H * 0.55 * f;
          const feather = c.createLinearGradient(0, 0, span, -rise);
          feather.addColorStop(0, '#ffdba0c0');
          feather.addColorStop(0.45, '#ff912a76');
          feather.addColorStop(0.9, '#ffe5a2a3');
          feather.addColorStop(1, '#fff5b372');
          for (let i = 10; i >= 0; i--) {
            const p = i / 11,
              x = span * (1 - p * 0.58),
              y = -rise * (0.96 - 0.95 * p);
            const baseX = span * (0.21 - 0.19 * p),
              baseY = -rise * (0.46 - 0.43 * p);
            c.beginPath();
            c.moveTo(0, 0);
            c.quadraticCurveTo(baseX, baseY, x, y);
            c.quadraticCurveTo(x * 0.7, y + rise * 0.29, baseX * 0.6, baseY * 0.56);
            c.closePath();
            c.fillStyle = feather;
            c.fill();
            c.strokeStyle = i % 2 ? '#ffba61d9' : '#fff5caed';
            c.lineWidth = 1.2;
            c.stroke();
            light(x, y, unit * 0.16, '#ffcc7b', 0.64);
          }
          c.restore();
        }
      } else if (cast.hero === 10) {
        for (let j = 0; j < 5; j++) {
          const q = World.clamp((f - j * 0.115) * 2.1, 0, 1);
          if (q === 0) continue;
          const x = screenX((((j * 3) % 5) - 2) * 0.34, 0.45),
            y = my + Math.cos(j * 2.1) * H * 0.155;
          line(x, y, x, y - H * 0.5 * (1 - q), col, 2);
          const r = q * unit * 0.94;
          light(x, y, r * 1.16, '#ff741f', 1 - q * 0.74);
          oval(x, y, r * 0.58, r * 0.28, col, true);
          line(x - r * 0.28, y, x + r * 0.28, y, col, 1.3);
          line(x, y - r * 0.16, x, y + r * 0.16, col, 1.3);
          oval(x, y, r, r * 0.49, '#ffb64d', true);
          for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6 + q;
            line(
              x + Math.cos(a) * r,
              y + Math.sin(a) * r * 0.49,
              x + Math.cos(a) * r * 1.14,
              y + Math.sin(a) * r * 0.6,
              col,
              3,
            );
          }
        }
      } else {
        const r = unit * (0.4 + 1.68 * f);
        c.translate(mx, my);
        c.rotate(f * 1.1);
        for (let i = 0; i < 6; i++) {
          c.rotate(Math.PI / 3);
          line(0, 0, 0, -r, '#94d4ff', 3);
          for (const side of [-1, 1])
            for (let j = 1; j <= 3; j++)
              line(0, -r * 0.2 * j, side * r * (0.27 - 0.04 * j), -r * (0.2 * j + 0.22), col, 2);
          light(0, -r, unit * 0.38, col, 0.9);
        }
        oval(0, 0, r, r, col, true);
        light(0, 0, r * 0.48, col, 0.72);
      }
    } else if (cast.hero >= 4) {
      const h = cast.hero,
        k = Math.min(1, t / 1.04),
        mid = screenY(0.4);
      const x0 = screenX(0, 0.43);
      if (h === 4) {
        for (let j = 0; j < 4; j++) {
          c.beginPath();
          const f = 0.84 - k * 0.78 + j * 0.036;
          for (let a = 0; a <= 32; a++) {
            const x = a / 16 - 1,
              y = f + 0.05 * Math.sin(5 * x + k * 7 + j * 0.32);
            c.lineTo(screenX(x, y), screenY(y));
          }
          c.strokeStyle = j ? '#27c8e8' : '#d7ffff';
          c.lineWidth = (5 - j) * 1.3;
          c.stroke();
        }
      } else if (h === 5) {
        for (let i = 0; i < 3; i++) {
          const d = World.clamp((k - i * 0.15) * 2.1, 0, 1);
          if (!d) continue;
          const sign = i === 1 ? -1 : 1,
            span = half(0.61);
          c.beginPath();
          c.moveTo(x0 - sign * span, H * (0.62 - i * 0.07));
          c.quadraticCurveTo(x0, H * 0.16, x0 + sign * span * (2 * d - 1), H * (0.15 + i * 0.17));
          c.strokeStyle = cast.col;
          c.lineWidth = (1 - d) * unit * 0.24 + 0.6;
          c.stroke();
        }
      } else {
        const r = unit * (0.85 + k * (h === 6 ? 2.45 : 1.3));
        light(x0, mid, r * 1.45, cast.col, 0.51);
        c.translate(x0, mid);
        c.rotate(k * (h === 6 ? 1.4 : -3.6));
        for (let j = 0; j < 12; j++) {
          const a = (j * Math.PI) / 6;
          const X = r * Math.cos(a),
            Y = r * Math.sin(a);
          if (h === 6) line(X * 0.7, Y * 0.7, X * 1.55, Y * 1.55, '#ffec93', 2.4);
          else line(X, Y, r * Math.cos(a + 2.62), r * Math.sin(a + 2.62), cast.col, 1.3);
          light(X, Y, unit * 0.33, cast.col, 0.92);
        }
        c.lineWidth = 2;
        oval(0, 0, r, r, cast.col, true);
        oval(0, 0, r * 0.91, r * 0.91, cast.col, true);
        tile('mythic', h + 8, 0, unit * 0.56, unit * 1.12);
      }
    } else if (cast.hero === 0) {
      for (let j = 0; j < (economy ? 12 : 30); j++) {
        const d = (t - (j % 7) * 0.064) * 1.7;
        if (d <= 0 || d > 1) continue;
        const x = screenX(((j * 19) % 31) / 16 - 0.91, 0.46),
          y = H * (0.07 + d * (0.28 + (j % 4) * 0.115));
        line(x, y, x + 16, y - H * 0.13, '#fff6b8', 2);
        light(x, y, unit * 0.24, '#ffbc5f', 0.68);
      }
    } else if (cast.hero === 1) {
      for (let j = 0; j < 3; j++) {
        const k = Math.max(0, t - j * 0.11);
        c.lineWidth = 2;
        oval(sx, sy - unit * 0.54, unit * (0.7 + k), unit * (0.77 + k), cast.col, true);
      }
      tile('relics', 14, sx, sy - unit * 0.8, unit * (0.66 + 0.6 * t));
    } else {
      const ice = cast.hero === 2;
      for (let j = 0; j < 14; j++) {
        const f = 0.835 - t * 0.85 + 0.035 * Math.sin(j * 17);
        if (f < 0) continue;
        const x = screenX((j - 6.5) / 7, f),
          y = screenY(f),
          s = unit * (0.6 + 0.32 * Math.sin(j + t * 13));
        light(x, y, s, cast.col, 0.5);
        if (ice) {
          c.beginPath();
          c.moveTo(x - s * 0.15, y);
          c.lineTo(x + s * 0.18, y - s);
          c.lineTo(x + s * 0.14, y);
          c.closePath();
          c.fillStyle = '#bcffffb3';
          c.fill();
        } else if (j % 2 === 0) tile('relics', 11, x, y, s);
      }
    }
    c.restore();
  }
  // On a phone the thumb can cover the destination. Project its position on
  // the squad's actual lane and float the marker above the collision point.
  const destinations = [];
  function destination(b) {
    const target = b.target;
    let danger = false;
    for (const a of b.threats) {
      if (a.life <= 1.5 && Math.abs(target - a.x) < a.radius) {
        danger = true;
        break;
      }
    }
    const index = Number(danger);
    let stamp = destinations[index];
    if (!stamp) {
      stamp = destinations[index] = document.createElement('canvas');
      stamp.width = 96;
      stamp.height = 144;
      const q = stamp.getContext('2d');
      q.translate(48, 40);
      q.lineJoin = q.lineCap = 'round';
      const ink = danger ? '#ff7555' : '#ffe293';
      q.beginPath();
      q.moveTo(0, 29);
      q.lineTo(0, 95);
      q.strokeStyle = '#081623d9';
      q.lineWidth = 9;
      q.stroke();
      q.strokeStyle = ink;
      q.lineWidth = 4;
      q.stroke();
      q.beginPath();
      q.moveTo(0, -31);
      q.lineTo(34, danger ? 23 : 0);
      if (!danger) q.lineTo(0, 31);
      q.lineTo(-34, danger ? 23 : 0);
      q.closePath();
      q.fillStyle = danger ? '#701c18' : '#132c38';
      q.fill();
      q.strokeStyle = '#0a101d';
      q.lineWidth = 12;
      q.stroke();
      q.strokeStyle = ink;
      q.lineWidth = 6;
      q.stroke();
      q.beginPath();
      if (danger) {
        q.moveTo(0, -8);
        q.lineTo(0, 2);
        q.moveTo(0, 12);
        q.lineTo(0, 13);
      } else {
        q.moveTo(-11, -4);
        q.lineTo(0, 6);
        q.lineTo(11, -4);
      }
      q.strokeStyle = '#fff9dc';
      q.lineWidth = 7;
      q.stroke();
    }
    const x = screenX(target, squadDepth);
    const y = screenY(squadDepth);
    const w = World.clamp(unit * 0.57, 21, 33);
    // Keep the leader visible over the last few pixels of a drag.
    if (Math.abs(x - screenX(b.x, squadDepth)) < w * 0.86) return;
    c.drawImage(stamp, x - w / 2, y - w * 1.43, w, w * 1.5);
  }
  function lessonMarker(target, time) {
    const x = screenX(target, squadDepth);
    const y = screenY(squadDepth);
    const r = World.clamp(unit * 0.62, 18, 42);
    const pulse = reduced.matches ? 0 : (1 + Math.sin(time * 5)) / 2;
    c.save();
    c.lineWidth = 2;
    light(x, y, r * 1.65, '#ffbd47', 0.5 + pulse * 0.25);
    oval(x, y, r, r * 0.37, '#573010', true);
    oval(x, y, r - 2, (r - 2) * 0.37, '#fff3a6', true);
    c.globalAlpha = 1 - pulse * 0.8;
    oval(x, y, r * (1 + pulse * 0.5), r * (0.37 + pulse * 0.22), '#ffcd69', true);
    c.globalAlpha = 1;
    c.translate(x, y - r * (0.55 + pulse * 0.25));
    c.scale(r / 28, r / 28);
    c.fillStyle = '#ffdb71';
    c.strokeStyle = '#412715';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(-14, -18);
    c.lineTo(0, -11);
    c.lineTo(14, -18);
    c.lineTo(0, 0);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }
  function paint(b, dt, steering = false, view = null) {
    const afterMatch = b.status !== 'battle';
    aftermathTime = afterMatch ? aftermathTime + dt : 0;
    // Smooth out short frame spikes, then keep the lower budget until the quality setting changes.
    if (mode === 'auto' && !economy && dt > 0) {
      if (dt > 0.029) slow++;
      if (++frames === 90) {
        if (slow >= 45) {
          economy = true;
          size();
        }
        slow = frames = 0;
      }
    }
    lean += (World.clamp((b.target - b.x) * 6, -1, 1) - lean) * Math.min(1, dt * 12);

    c.save();
    c.clearRect(0, 0, W, H);
    shakes = Math.max(0, shakes - dt);
    // A redraw while paused must not roll a new camera position.
    if (shakes > 0 && !reduced.matches)
      c.translate(Math.sin(b.time * 89) * 10 * shakes, Math.cos(b.time * 121) * 10 * shakes);
    background(b);
    if (b.iceTime > 0) frostTrail(b);
    if (b.eddy > 0 || b.reflection > 0 || b.thunder > 0) currents(b);
    if (b.hero >= 116) archipelagoField(b);
    else if (b.hero >= 112) paperField(b);
    else if (b.hero >= 108) bloomField(b);
    else if (b.hero >= 104) desertField(b);
    else if (b.hero >= 100) skyField(b);
    else if (b.hero >= 96) glassField(b);
    else if (b.hero >= 92) coronaField(b);
    else if (b.hero >= 88) carillonField(b);
    else if (b.hero >= 84) chronosField(b);
    else if (b.hero >= 80) emberField(b);
    else if (b.hero >= 76) spireField(b);
    else if (b.hero >= 72) dreamField(b);
    else if (b.hero >= 68) seaField(b);
    else if (b.hero >= 64) meridianField(b);
    else if (b.hero >= 60) jadeField(b);
    else if (b.hero >= 56) tempestField(b);
    else if (b.hero >= 52) auroraField(b);
    else if (b.hero >= 48) dragonField(b);
    else if (b.hero >= 44) celestialField(b);
    else if (b.hero >= 40) solsticeField(b);
    if (b.tideFlash > 0) tidalWave(b);
    const tier = b.previewTier ?? World.effectTier(b.level.n, b.base);
    if (landingCount) paintLandings(dt);
    if (b.threats.length) warnings(b, tier);
    aftermath(dt);
    const still = reduced.matches;
    let nearest = 0,
      farthest = 96;
    for (let i = 0; i < b.units.length; i++) {
      const u = b.units[i];
      if (u.boss) continue;
      const slot = Math.min(95, Math.max(0, (u.y * 112) | 0));
      if (slot < farthest) farthest = slot;
      if (slot > nearest) nearest = slot;
      layers[slot][layerSize[slot]++] = u;
    }
    // A dense row of compact sprites needs neither CSS scaling nor wind-ups.
    // Use the nearest bin's upper bound and the largest troop. The last bin
    // also holds off-screen enemies, so it has no finite bound.
    const direct = b.units.length > (economy ? 10 : 24) && ratio !== 1 && shakes <= 0 && nearest < 95 &&
      unit * scale((nearest + 1) / 112) * 1.24 * ratio <= 124;
    if (direct) c.resetTransform();
    for (let i = farthest; i <= nearest; i++) {
      const n = layerSize[i];
      if (!n) continue;
      const row = layers[i];
      for (let j = 0; j < n; j++) {
        enemy(row[j], b, still, direct);
        row[j] = null;
      }
      layerSize[i] = 0;
    }
    if (direct) c.setTransform(ratio, 0, 0, ratio, 0, 0);
    // At settlement the simulation stops. Let the last shots reach their
    // targets on a presentation clock without mutating pooled shots or saves.
    if (b.shots.length && (!still || !afterMatch)) volley(b, tier, still, aftermathTime);
    if (activeHits && !b.boss) drawContacts(dt, still);
    for (const o of b.drops) pickup(o, still ? 0 : b.time, tier);
    // Keep the boss in front of the spell lane and converging projectiles.
    // Keep the labels of an active choice readable throughout the cast.
    // Sample one cast age for the spell and the hero pose, irrespective of
    // layer order. Repainting at dt=0 then preserves the exact same pose.
    if (cast && (cast.age += dt * (b.shatter > 0 ? 3 : 1)) > 1.06) cast = null;
    const castBehindGate = b.gate && cast && cast.hero >= 44 && !b.boss;
    const behindHero = cast?.hero === 1;
    if (castBehindGate) magic();
    if (b.gate && !view?.preparing) gate(b.gate, b, tier);
    if (b.hp <= 0) fallTime = Math.min(1, fallTime + dt / 0.6);
    if (b.dawnTime > 0 || b.canDawn()) dawnLane(b);
    if (b.echoLife > 0 || b.echoFlash > 0) echoLane(b);
    if (b.lotus > 0 || b.pack > 0 || b.feathers > 0 || b.copies) moonField(b);
    if (b.wallTime > 0) wallWave(b, tier);
    if (b.surf > 0 || b.marked || b.grove > 0) groveField(b);
    if (b.hero >= 36 && b.hero < 40) astralField(b);
    if (b.parryWindow()) parryShield(b);
    if (b.boss?.hp > 0) enemy(b.boss, b, still);
    if (activeHits && b.boss) drawContacts(dt, still);
    if (defence && b.boss?.hp > 0) bossDefence(b, still);
    if (b.boss?.hp > 0 && (b.shatter > 0 || (b.canDawn() && b.interruptWindow()))) bossTarget(b, tier);
    if (behindHero) magic();
    const goal = view?.goal;
    if (goal != null) lessonMarker(goal, b.time);
    friends(b, tier);
    if (strikeCount) drawStrikes(dt, still);
    if (b.thread || b.loopFlash > 0) dreamThread(b);
    if (b.pact || b.sealFlash > 0) pactField(b);
    if (b.drumLife > 0 || b.drumFlash > 0) drumField(b);
    if (b.traceLife || b.traceFlash) traceField(b);
    if (b.chimeLife || b.chimeFlash) chimeField(b);
    if (b.sunLife || b.sunFlash) dialField(b);
    if (b.facetLife || b.facetFlash) facetField(b);
    if (b.gustLife > 0 || b.tailwind > 0) windField(b);
    if (b.plumeLife > 0 || b.carry > 0 || b.plumeFlash > 0) plumeField(b);
    if (b.seedLife > 0 || b.seedFlash > 0) seedField(b);
    if (b.craneLife > 0 || b.craneFlash > 0) craneField(b);
    if (b.airLife > 0 || b.airFlash > 0) airshipField(b, tier);
    if (b.level.chapter >= 114 && b.threats.length > 1) openLane(b);
    if (b.beacon) signal(b);
    if (b.crystal) heartDrop(b);
    if (b.lantern || b.lanternFlash > 0) lanterns(b);
    if (b.perch || b.soarFlash > 0) falconWatch(b);
    if (b.pearl || b.pearlFlash > 0) pearlPair(b);
    if (b.star || b.starFlash > 0) shootingStar(b);
    if (b.boss?.hp > 0 && cast && cast.hero >= 40) {
      c.save();
      c.translate(W * 0.15, H * 0.31);
      c.scale(0.7, 0.7);
      magic();
      c.restore();
    } else if (!castBehindGate && !behindHero) magic();
    if (rewards.length) drawRewards(dt, still);
    if (steering && b.status === 'battle') destination(b);
    c.globalCompositeOperation = 'lighter';
    // Additive sparks of a common colour can share one path at each of eight
    // brightness levels. Keep their true sizes and trajectories. Reuse the linked
    // lists each frame and leave small bursts on the unquantised path.
    const batchSparks = particles.length >= 80;
    let live = 0,
      lastInk = null;
    if (arcs) c.lineJoin = 'round';
    const boltSegments = reduced.matches ? 1 : economy ? 3 : 5;
    let lastTarget = null,
      lastX = 0,
      lastY = 0;
    let strokeColor = null,
      strokeLife = 0,
      strokeGrade = 0;
    // Simultaneous lightning segments share a path and fade together.
    function flushArc() {
      if (strokeColor === null) return;
      c.globalAlpha = strokeLife;
      c.strokeStyle = strokeColor;
      // Share a slim white core between all connected edges of a rank.
      const grade = strokeGrade;
      c.lineWidth = 2.3 + grade * 0.6;
      c.stroke();
      if (grade && !economy && !still && arcs <= 14) {
        c.strokeStyle = '#fffbe6';
        c.lineWidth = 0.52 + grade * 0.27;
        c.stroke();
      }
      strokeColor = null;
    }
    for (const p of particles) {
      p.life -= dt;
      if (p.life <= 0) {
        recycle(p);
        continue;
      }
      particles[live++] = p;
      const k = p.life / p.max;
      if (strokeColor !== null && (!p.zap || p.color !== strokeColor || k !== strokeLife ||
        (p.pooledArc ? tier : 0) !== strokeGrade)) flushArc();
      if (p.spark) {
        p.x += dt * p.vx;
        p.y += dt * p.vy;
        p.vy += dt * 0.75;
        if (k * ratio < 0.15) continue;
        // A bright core and a fading tail for fast embers. Tiny subpixel strokes
        // get expensive when hundreds overlap, so use two additive rectangles.
        const x = screenX(p.x, p.y),
          y = screenY(p.y),
          r = k * 2.7;
        if (batchSparks) {
          if (p.col !== lastInk) {
            paintSparks(lastInk);
            lastInk = p.col;
          }
          // A larger core replaces the secondary tail at high density.
          const index = Math.max(0, Math.round(k * 8) - 1);
          p.sx = x;
          p.sy = y;
          p.sr = r * 1.13;
          p.nextSpark = sparkHeads[index];
          sparkHeads[index] = p;
          continue;
        }
        if (p.col !== lastInk) {
          c.fillStyle = p.col;
          lastInk = p.col;
        }
        c.globalAlpha = k;
        c.fillRect(x, y, r, r);
        if (!economy && r * ratio >= 1.15 && k > 0.33) {
          c.globalAlpha = k * 0.52;
          c.fillRect(x - p.vx * 8, y - p.vy * 7, r * 0.8, r * 0.8);
        }
        continue;
      }
      if (batchSparks) paintSparks(lastInk);
      lastInk = null;
      c.globalAlpha = k;
      if (p.meteor) {
        const x = screenX(p.x, p.y),
          y = screenY(p.y) - unit * 0.23;
        line(x + unit * 2.7 * k, y - unit * 5.7 * k, x, y, p.col, unit * 0.29 * k);
        line(x + unit * 3.1 * k, y - unit * 6.4 * k, x, y, '#fffada', unit * 0.074 * k);
        light(x, y, unit * 1.1, p.col, k);
      } else if (p.dive) {
        const sy = screenY(p.y),
          x = screenX(p.x, p.y);
        line(screenX(p.x, 0.07), screenY(0.07), x, sy, '#ffaa30', 11 * k);
        line(screenX(p.x, 0.07), screenY(0.07), x, sy, '#fffad4', 3 * k);
        tile('guard', 9, x, sy + unit * 0.25, unit * 0.85);
      } else if (p.blade) {
        const x = screenX(p.x, p.y),
          y = screenY(p.y);
        line(x, y - unit * 4 * k, x, y, '#729fff', 9 * k);
        line(x, y - unit * 5 * k, x, y, '#fff7dd', 3 * k);
        light(x, y - unit * 0.19, unit * 0.97, p.col, k);
      } else if (p.zap) {
        // A chain normally starts at the preceding edge's endpoint.
        // Keep the pen there while the path and its opacity are unchanged.
        const joined = strokeColor !== null && p.from === lastTarget;
        const x = joined ? lastX : screenX(p.from.x, p.from.y);
        const y = joined ? lastY : p.pooledArc ? hitY(p.from) : screenY(p.from.y) - unit * 0.33;
        lastTarget = p.to;
        lastX = screenX(p.to.x, p.to.y);
        lastY = p.pooledArc ? hitY(p.to) : screenY(p.to.y) - unit * 0.33;
        if (strokeColor === null) {
          c.beginPath();
          strokeColor = p.color;
          strokeLife = k;
          strokeGrade = p.pooledArc ? tier : 0;
        }
        if (!joined) c.moveTo(x, y);
        const dx = lastX - x,
          dy = lastY - y;
        const span = Math.abs(dx) + Math.abs(dy);
        // A displacement normal to the segment preserves a visible fork
        // between units on the same row. Keep both endpoints on the target.
        if (boltSegments === 1 || span * ratio <= 7) {
          c.lineTo(lastX, lastY);
        } else {
          const side = p.seed & 1 ? 1 : -1;
          const weight = side * Math.min(0.18, (7 + tier) / span) * k;
          const nx = -dy * weight, ny = dx * weight;
          if (p.curve === 1) {
            c.quadraticCurveTo(x + dx * 0.5 + nx * 2.4, y + dy * 0.5 + ny * 2.4, lastX, lastY);
          } else if (p.curve === 2) {
            c.bezierCurveTo(
              x + dx * 0.25 + nx * 2, y + dy * 0.25 + ny * 2,
              x + dx * 0.75 - nx * 2, y + dy * 0.75 - ny * 2, lastX, lastY,
            );
          } else {
            if (boltSegments === 3 || span * ratio < 40) {
              c.lineTo(x + dx / 3 + nx, y + dy / 3 + ny);
              c.lineTo(x + (dx * 2) / 3 - nx * 0.5, y + (dy * 2) / 3 - ny * 0.5);
            } else {
              c.lineTo(x + dx * 0.2 + nx, y + dy * 0.2 + ny);
              c.lineTo(x + dx * 0.4 - nx * 0.25, y + dy * 0.4 - ny * 0.25);
              c.lineTo(x + dx * 0.6 + nx * 0.83, y + dy * 0.6 + ny * 0.83);
              c.lineTo(x + dx * 0.8 - nx * 0.58, y + dy * 0.8 - ny * 0.58);
            }
            c.lineTo(lastX, lastY);
          }
        }
      } else if (p.ring) {
        c.lineWidth = 3 * k;
        oval(screenX(p.x, p.y), screenY(p.y), unit * p.s * (1 - k), unit * p.s * 0.52 * (1 - k), p.col, true);
      }
    }
    if (batchSparks) paintSparks(lastInk);
    if (strokeColor !== null) flushArc();
    particles.length = live;
    c.restore();
  }
  function clear() {
    for (const p of particles) recycle(p);
    particles.length = fallenCount = replaceAt = 0;
    arcs = 0;
    activeArcs.clear();
    activeHits = 0;
    rewards.length = 0;
    supplyCount = salvoSize = 0;
    contacts.length = 0;
    strikeCount = landingCount = 0;
    impactColors.fill(null);
    lastBoss = null;
    defence = volleyPower = firedWeapon = 0;
    layerSize.fill(0);
    for (const row of layers) row.length = 0;
    cast = null;
    lean = 0;
    fallTime = aftermathTime = 0;
    fireTime = struckAt = -10;
    for (const key in releases) releases[key] = -10;
    shakes = 0;
    struckKind = wallWeapon = -1;
    readyAt = -10;
  }
  // Legacy consumers may request the default field. The menu only draws dust,
  // and a real battle loads its own terrain through prepare().
  return {
    get ready() {
      return activate(new Set([...names, 'bridge']), false);
    },
    prepare,
    portrait,
    insignia,
    quality,
    idle,
    paint,
    fx,
    clear,
    media,
    aim: (x) => (x - W / 2) / half(squadDepth),
  };
})();
