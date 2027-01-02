'use strict';
const Battle = (({
  limit,
  creditBoss,
  combatVersion,
  expedition,
  weaponFloor,
  clamp,
  stage,
  formation,
  random,
  weapons,
  heroes,
  troops,
  baseScore,
  bestScore,
  rating,
}) => {
  const { abs } = Math;
  const silent = () => {};
  // A retry or a second validation usually starts on the same bridge.
  // Cache only its read-only spawn data. Neither live units nor player
  // progress belong here. Each consumer gets its own packed buffer.
  let previousPlan;
  function schedule(level) {
    if (previousPlan?.n !== level.n) previousPlan = { n: level.n, data: formation(level) };
    const { time, lane, order, types, life } = previousPlan.data;
    const copy = time.buffer.slice(0);
    return {
      time: new Float64Array(copy, time.byteOffset, time.length),
      lane: new Float64Array(copy, lane.byteOffset, lane.length),
      order: new Uint16Array(copy, order.byteOffset, order.length),
      types: new Uint8Array(copy, types.byteOffset, types.length),
      life: life.slice(),
    };
  }
  const skyPaths = [
    [0, 1, 0, -1, 0],
    [-1, 1, -1, 0, 1],
    [1, 1, -1, 0, 1],
    [-1, 0, 1, -1, 0],
  ];
  const paperPaths = [
    [-1, 0, 1, 0, -1],
    [1, -1, 1, -1, 0],
    [0, -1, 0, -1, 1],
    [-1, 0, 1, -1, 0],
  ];
  const allies = [
    ['mage', 'chain', '#ce91ff'],
    ['eagle', 'bounce', '#ffe373'],
    ['dwarf', 'blast', '#ffab65'],
  ];
  const dist2 = (a, b) => (a.x - b.x) ** 2 + 4 * (a.y - b.y) ** 2;
  // The simulation owns these arrays. Compact them without allocating a new array every tick.
  function retain(list, keep) {
    let write = 0;
    for (let i = 0; i < list.length; i++) if (keep(list[i])) list[write++] = list[i];
    list.length = write;
  }
  const gateLabels = {
    add: 'Лучники',
    mul: 'Лучники',
    mage: 'Маги',
    eagle: 'Орлы',
    dwarf: 'Гномы',
    guard: 'Рыцари',
    speed: 'Скорость',
    power: 'Урон',
    heal: 'Здоровье',
    ward: 'Щит',
    drain: 'Потери',
    rain: 'Стрелы',
  };
  function gates(l, version = combatVersion) {
    // At 60 Hz one gate is visible at a time. Never start the next gate in the past.
    // Older input logs retain the original absolute timings and choice sequence.
    const interval = version >= 13 ? Math.max(2.15, 4.35 - l.n * 0.00058) : 4.35 - l.n * 0.00058;
    const r = random(l.seed ^ 99882),
      pick = (a) => a[Math.floor(r() * a.length)];
    const list = [];
    for (let i = 0, t = 0; t < l.seconds; t += interval, i++) {
      const number = () =>
        r() < 0.43 ? ['mul', r() < 0.23 ? 3 : 2] : ['add', 5 + Math.floor(r() * (l.n > 1000 ? 15 : 11))];
      const ally = () => [pick(['mage', 'eagle', 'guard', 'dwarf']), 1 + Math.floor(r() * 3)];
      const effect = () =>
        pick([
          ['power', 35],
          ['speed', 30],
          ['heal', 40],
          ['ward', 7],
          ['rain', 100],
        ]);
      let pair = [number(), ally()];
      if (i === 1)
        pair = [
          ['mage', 2],
          ['eagle', 2],
        ];
      else if (i === 2)
        pair = [
          effect(),
          [
            'weapon',
            1 +
              Math.floor(r() * (l.n > 2200 ? 27 : l.n > 1800 ? 23 : l.n > 1400 ? 19 : l.n > 1000 ? 15 : 11)),
          ],
        ];
      else if (i > 2) {
        if (r() < 0.7) pair[Math.floor(r() * 2)] = effect();
        if (l.n >= 3 && r() < 0.32) pair[Math.floor(r() * 2)] = ['drain', 4 + Math.floor(r() * 16)];
        if (l.n >= 5 && r() < 0.3)
          pair[Math.floor(r() * 2)] = [
            'weapon',
            Math.floor(r() * (l.n > 2200 ? 28 : l.n > 1800 ? 24 : l.n > 1400 ? 20 : l.n > 1000 ? 16 : 12)),
          ];
        if (r() < 0.07) pair[1] = ['mul', 5];
      }
      if (i === 0)
        pair =
          l.n === 1
            ? [
                ['add', 7],
                ['mul', 3],
              ]
            : [number(), pick([ally(), effect()])];
      // Late encounters need the area damage of the advanced arsenal even on a forced swap.
      if (l.n > 2600) {
        for (const option of pair) if (option[0] === 'weapon') option[1] = weaponFloor(l.n) + (option[1] % 8);
      } else if (l.n > 2200)
        for (const option of pair)
          if (option[0] === 'weapon' && option[1] < 16) option[1] = 16 + (option[1] % 12);
      // Rally before each commander. Take the army or save a shield for the duel.
      if (l.tier > 1 && (version >= 13 ? t + interval : t + 4.35 - l.n * 0.00058) >= l.seconds)
        pair = [
          ['mul', 100],
          ['ward', 12],
        ];
      if (pair[0][0] === pair[1][0]) pair[1] = ['power', 35];
      if (r() < 0.5) pair.reverse();
      list.push({
        t: t - (i === 0 ? 1 : 0),
        options: pair.map(([kind, v]) => ({ kind, v, charge: 0 })),
        y: 0,
      });
    }
    return list;
  }
  function label({ kind: k, v }) {
    if (k === 'weapon') return ['✦', weapons[v][0]];
    const sign = k === 'mul' || k === 'rain' ? '×' : k === 'drain' ? '−' : '+';
    return [sign + v + (['power', 'speed'].includes(k) ? '%' : k === 'ward' ? ' с' : ''), gateLabels[k]];
  }
  // Infantry, reinforcements and bosses share a layout. Adding a status mid-fight
  // must not change the shape of the objects visited in the movement loop.
  class Unit {
    constructor(id, type, x, y, hp, speed, attack, t) {
      this.id = id;
      this.type = type;
      this.boss = id === -1;
      this.x = x;
      this.y = y;
      this.max = this.hp = hp;
      this.speed = speed;
      this.attack = attack;
      this.dot = this.frost = this.freeze = this.flash = this.incoming = this.burn = 0;
      this.open = this.reserve = this.phase = this.marks = this.waveHit = 0;
      this.crystal = false;
      this.t = t;
      this.life = hp;
    }
  }
  class Combat {
    constructor(n, save, emit = silent, version = combatVersion) {
      const l = (this.level = stage(n, version));
      this.away = n > save.next;
      this.version = version;
      if (this.away) save = { ...save, ...expedition(n, version) };
      this.rune = save.rune || 0;
      this.engraving = save.engraving || 0;
      this.sand = this.storm = this.bolt = this.oath = this.converts = this.dome = this.resonance = 0;
      this.slowUntil = 0;
      this.fox = this.focus = this.eclipse = this.harvest = this.precision = 0;
      this.targets = null;
      this.needsPurge = false;
      this.inRange = [];
      this.wallEnabled = version >= 5 && n >= 18;
      this.cells = this.walls = this.wallTime = 0;
      this.overdrive = this.iceTime = this.iceX = this.roses = this.snared = 0;
      this.swords = this.swordTimer = 0;
      this.eddy = this.dives = this.reflection = this.thunder = this.monsoon = 0;
      this.eddyTimer = this.diveTimer = this.anchorX = this.arcs = this.bank = 0;
      this.beacon = null;
      this.nextBeacon = version >= 6 && n >= 24 ? 5 : Infinity;
      this.beacons = this.flashes = 0;
      this.banner = save.banner || 0;
      this.dawnEnabled = version >= 7 && n >= 3;
      this.lightPerKill = 100 / Math.ceil(l.count / 4) + 1e-10;
      this.light = this.dawns = this.dawnTime = this.dawnX = 0;
      this.interrupts = this.shatter = 0;
      this.rewind = this.savedHP = this.dance = this.slashes = this.edge = this.slash = 0;
      this.forge = this.meteors = this.stars = this.starTimer = 0;
      this.dawnWidth = this.engraving === 11 ? 0.48 : 0.32;
      this.lotus = this.copies = this.feathers = this.pack = this.nextPulse = this.flowerX = 0;
      this.heart = save.heart || 0;
      this.crystal = this.marked = null;
      this.gems =
        this.growth =
        this.plates =
        this.waves =
        this.curse =
        this.grove =
        this.rootX =
        this.tideTimer =
        this.surf =
          0;
      this.seals = version >= 4 && n >= 12;
      this.lastGate = -1;
      this.switches = this.crossings = this.rallies = this.rally = 0;
      this.solar = this.rage = this.pulse = 0;
      this.mirror = this.turret = this.turretTimer = this.roots = this.blooms = 0;
      this.counter = this.dodges = this.counterDelay = this.moving = 0;
      this.wardUsed = false;
      this.hazardTimer = 8;
      this.hazardCount = 0;
      this.schedule = schedule(l);
      this.gateIndex = 0;
      this.r = random(l.seed ^ 1736);
      this.emit = emit;
      this.choices = gates(l, version);
      this.gateSpeed = version >= 13 ? Math.max(0.207, 0.75 / Math.max(1.95, 4.15 - n * 0.00058)) : 0.207;
      // The lanterns flash twice between the star and the next pearl.
      this.perch = null;
      this.summons = this.soarFlash = this.vortex = this.previousX = this.orbitIndex = 0;
      this.perchWidth = this.engraving === 29 ? 0.34 : 0.22;
      this.perchHold = this.engraving === 29 ? 0.35 : 0.6;
      if (version >= 16 && n >= 12)
        for (let i = 2; i < this.choices.length; i += 5) this.choices[i].perch = true;
      this.nextLantern = version >= 15 && n >= 16 ? 14 : Infinity;
      this.lantern = null;
      this.lit = this.lanternFlash = this.lanternSide = this.rings = this.focusTime = 0;
      this.nextPearl = version >= 14 && n >= 48 ? 4 : Infinity;
      this.pearl = null;
      this.pearls = this.pearlFlash = this.pearlX = this.pearlIndex = 0;
      this.embers = save.hero === 57 ? new Float64Array(9) : null;
      this.nextStar = version >= 13 && n >= 42 ? 10 : Infinity;
      this.star = null;
      this.catches = this.starFlash = this.starX = this.starIndex = 0;
      this.sigilX = this.sigilWidth = this.sigilBonus = 0;
      this.starGoal = this.engraving === 23 ? 0.55 : 0.9;
      this.lootEvery = Math.max(14, Math.floor(l.count / 6));
      this.time = 0;
      this.next = 0;
      // In the eclipse chapters an early starter can engage enemies further up the bridge.
      // Keep a minimum reaction window as the final armies get faster.
      this.range = 0.241 + 0.000091 * n - (n > 2200 && save.weapon < 16 ? 0.12 : 0);
      if (n > 2600)
        this.range = Math.min(
          this.range,
          0.8 -
            l.speed *
              (n > 12200
                ? 3.63
                : n > 11800
                  ? 3.56
                  : n > 11400
                    ? 3.49
                    : n > 11000
                      ? 3.42
                      : n > 10600
                        ? 3.35
                        : n > 10200
                          ? 3.28
                          : n > 9800
                            ? 3.21
                            : n > 9400
                              ? 3.14
                              : n > 9000
                                ? 3.07
                                : n > 8600
                                  ? 3
                                  : n > 8200
                                    ? 2.93
                                    : n > 7800
                                      ? 2.86
                                      : n > 7400
                                        ? 2.8
                                        : n > 7000
                                          ? 2.72
                                          : n > 6600
                                            ? 2.65
                                            : n > 6200
                                              ? 2.6
                                              : n > 5800
                                                ? 2.54
                                                : n > 5400
                                                  ? 2.48
                                                  : n > 5000
                                                    ? 2.36
                                                    : n > 4600
                                                      ? 2.23
                                                      : n > 4200
                                                        ? 2.08
                                                        : save.weapon < 16
                                                          ? 2.12
                                                          : n > 3800
                                                            ? 1.94
                                                            : n > 3400
                                                              ? 1.77
                                                              : n > 3000
                                                                ? 1.57
                                                                : 1.41),
        );
      this.x = this.target = 0;
      this.units = [];
      this.shots = [];
      this.spent = [];
      this.threats = [];
      this.drops = [];
      this.hero = save.hero;
      this.weapon = save.weapon;
      this.relic = save.relic ?? -1;
      this.base = 1 + save.levels[0] * 0.07;
      this.rate = 1 + save.levels[1] * 0.02;
      this.maxHP = this.hp = 100 + save.levels[3] * 8;
      this.followers = 3 + save.levels[2] + (version >= 5 ? clamp(Math.ceil((n - 2200) * 0.06), 0, 24) : 0);
      if (n > 3000) this.followers += Math.ceil((n - 3000) * 0.035);
      this.mage = 0;
      this.eagle = 0;
      this.guard = 0;
      this.dwarf = 0;
      this.skillMax = 14 - save.levels[4] * 0.4;
      this.skill = 2;
      this.shield = 0;
      this.frenzy = 0;
      this.rainCount = 0;
      this.rainTimer = 0;
      this.dmg = 1;
      this.haste = 1;
      this.coins = 0;
      this.kills = 0;
      this.streak = 0;
      this.longest = 0;
      this.startWeapon = save.weapon;
      this.minWeapon = weaponFloor(n);
      // The weapon can change at a gate. The chapter's area-damage rules
      // cannot. Preserve the two early exceptions and resolve once per fight.
      this.supportBefore = n > 5400 ? this.minWeapon + 4 : n > 5000 ? 48 : n > 4200 ? 16 : 0;
      this.supportTargets = n > 5000 ? 14 + Math.floor((n - 5001) / 400) : 12;
      // A paired gate is a third route, never a replacement for the two original rewards.
      this.unionWidth = this.engraving === 21 ? 0.24 : 0.12;
      this.unions = this.unionFlash = this.spellLife = this.spellTick = this.spellHits = 0;
      this.petalX = this.anvilX = this.sailSide = this.boltSide = this.spellFlash = 0;
      if (version >= 12 && n >= 36) {
        for (let i = 1; i < this.choices.length; i += 4) {
          const g = this.choices[i];
          if (g.options.every((o) => o.kind !== 'drain' && o.kind !== 'weapon' && o.v !== 100))
            g.paired = true;
        }
      }
      // Tidal gates never compete with a falcon or the paired gate marker.
      this.tideLife = this.tideFlash = this.surges = this.crests = 0;
      this.tideDelay = this.engraving === 31 ? 0.5 : 1;
      this.crest = false;
      this.bellEcho = false;
      this.coral = save.hero === 70 ? [] : null;
      if (version >= 17 && n >= 9)
        for (let i = 0; i < this.choices.length; i += 5)
          if (!this.choices[i].paired) this.choices[i].tidal = true;
      // A thread records the spot of the crossing. It never replaces a gate reward.
      this.thread = null;
      this.threads = this.loops = this.loopFlash = this.loopX = 0;
      this.threadReach = this.engraving === 33 ? 0.56 : 0.84;
      this.memories = save.hero === 73 ? new Map() : null;
      if (version >= 18 && n >= 11)
        for (let i = 3; i < this.choices.length; i += 5)
          if (!this.choices[i].paired) this.choices[i].thread = true;
      // Two independent bonuses. Entering the neutral strip or changing sides resets the hold.
      this.pact = null;
      this.assaults = this.refuges = this.sealFlash = this.sealSide = 0;
      this.sealHold = this.engraving === 35 ? 0.2 : 0.4;
      // The drum uses the free slot between tide and falcon gates. Its clock
      // follows simulation time, so pauses and saved replays keep the beat.
      this.drumLife = this.drumFlash = this.beats = this.perfectBeats = 0;
      this.beatWindow = this.engraving === 37 ? 0.4 : 0.2;
      this.onBeat = false;
      // A ship follows a fixed flight plan. The decision and even the
      // fallback supply drop must be reproducible without a wall clock.
      this.nextFlight = version >= 29 && n >= 40 ? 14 : Infinity;
      this.airX = this.airDirection = this.airLife = this.airFlash = this.airHits = 0;
      this.airRadius = this.engraving === 55 ? 0.5 : 1 / 3;
      this.airShots = this.cargo = this.orbitShots = 0;
      this.airFired = false;
      // Paper cranes use the replay clock and level parity, never the combat RNG.
      this.nextCrane = version >= 28 && n >= 38 ? 10 : Infinity;
      this.craneDuration = this.engraving === 53 ? 6 : 4;
      this.craneX = this.craneSide = this.craneStep = this.craneLife = this.craneFlash = 0;
      this.marks = this.flocks = this.fireArrows = 0;
      this.bambooMask = 0;
      // A seed uses only recorded movement. Keep the planting point fixed
      // so tiny pointer corrections cannot accumulate into a free harvest.
      this.nextSeed = version >= 27 && n >= 34 ? 6 : Infinity;
      this.seedHold = this.engraving === 51 ? 0.25 : 0.5;
      this.seedLife = this.seedCharge = this.seedX = this.seedFlash = this.awakenings = this.oakShots = 0;
      this.planted = false;
      this.axeSide = 0;
      // Fixed simulation time drives the travelling current. No extra replay controls or RNG.
      // Fixed-tick pickup and choice. Alternate sides without drawing from the gate RNG.
      this.nextPlume = version >= 26 && n >= 32 ? 13 : Infinity;
      this.plumeX = n % 2 ? 0.62 : -0.62;
      this.plumeDelay = this.engraving === 49 ? 1.4 : 0.8;
      this.plumeLife = this.carry = this.flares = this.wards = this.plumeFlash = this.wingShots = 0;
      this.nextGust = version >= 25 && n >= 28 ? 8 : Infinity;
      this.gustLife = this.gustX = this.gustHeld = this.tailwind = this.gusts = this.lastBoard = 0;
      this.gustDir = n % 2 ? -1 : 1;
      this.gustNeed = this.engraving === 47 ? 0.7 : 1.2;
      this.facetMask = this.facetLife = this.facetFlash = this.collectedFacets = this.spectra = 0;
      this.facetDuration = this.engraving === 45 ? 6 : 4;
      this.sunLife = this.sunFocus = this.sunFlash = this.dialX = this.sunBeams = this.sunWaves = 0;
      this.sunHold = this.engraving === 43 ? 0.6 : 1;
      this.sunReach = this.engraving === 43 ? 0.57 : 0.84;
      this.sunFrozen = false;
      this.bladeSide = 0;
      this.chimeLife = this.chimeMask = this.chimeFlash = this.chimeX = this.chimes = this.peals = 0;
      this.chimeDuration = this.engraving === 41 ? 4 : 2.5;
      this.facets = save.hero === 90 ? new Float64Array(4) : null;
      this.salvoSide = 0;
      this.traceLife = this.traceFlash = this.traceX = this.reclaims = 0;
      this.traceDuration = this.engraving === 39 ? 2.5 : 1.6;
      this.traceWidth = this.engraving === 39 ? 0.24 : 0.155;
      this.glide = this.lastWing = this.cutFrom = this.cutTo = this.hourHP = 0;
      this.emberKills = this.emberPower = 0;
      if (version >= 20 && n >= 15)
        for (let i = 1; i < this.choices.length; i += 5)
          if (!this.choices[i].paired) this.choices[i].drum = true;
      this.spikes = save.hero === 78 ? [] : null;
      this.stormCharge = this.spellOrigin = this.spellDir = 0;
      if (version >= 19 && n >= 13)
        for (let i = 4; i < this.choices.length; i += 5)
          if (!this.choices[i].paired) this.choices[i].pact = true;
      this.echoEnabled = version >= 11 && n >= 30;
      this.echoLife = this.echoX = this.echoFlash = this.echoBeam = this.twins = this.orbitBoost = 0;
      this.reefTime =
        this.reefX =
        this.astralTimer =
        this.hunt =
        this.leaps =
        this.huntSide =
        this.leapTime =
          0;
      this.jewels =
        this.rubyTime =
        this.rubyFlash =
        this.rubyBase =
        this.skyTime =
        this.skyX =
        this.catchDelay =
          0;
      this.iceWave =
        this.sunGate =
        this.parries =
        this.parryTime =
        this.tolls =
        this.spirits =
        this.front =
        this.rays =
        this.sunX =
        this.sunTimer =
          0;
      this.escapes = 0;
      this.shot = 0;
      this.volley = 0;
      this.allyTimer = 0;
      this.waveTimer = 5;
      this.immunity = 0;
      this.status = 'battle';
      this.boss = null;
      switch (this.relic) {
        case 122:
          this.eagle += 7;
          this.mage += 4;
          break;
        case 118:
          this.eagle += 6;
          this.plates += 4;
          break;
        case 114:
          this.eagle += 8;
          this.plates += 2;
          break;
        case 110:
          this.mage += 8;
          this.shield += 3;
          break;
        case 106:
          this.eagle += 7;
          this.chargeWall(2);
          break;
        case 102:
          this.mage += 6;
          this.plates += 3;
          break;
        case 98:
          this.eagle += 5;
          this.chargeWall(2);
          break;
        case 94:
          this.mage += 8;
          this.plates += 3;
          break;
        case 90:
          this.eagle += 8;
          this.plates += 2;
          break;
        case 86:
          this.guard += 6;
          this.plates += 2;
          break;
        case 82:
          this.eagle += 8;
          this.addLight(30);
          break;
        case 78:
          this.eagle += 6;
          this.mage += 3;
          break;
        case 74:
          this.plates = 2;
          break;
        case 71:
          this.guard = 4;
          this.shield = 6;
          break;
        case 67:
          this.dwarf = 6;
          this.mage = 6;
          break;
        case 63:
          this.dwarf = 5;
          this.guard = 5;
          break;
        case 59:
          this.guard = 4;
          this.eagle = 5;
          break;
        case 55:
          this.dwarf = 4;
          this.shield = 5;
          break;
        case 51:
          this.eagle = 6;
          this.chargeWall(3);
          break;
        case 47:
          this.mage = 4;
          this.shield = 3;
          break;
        case 43:
          this.eagle = 5;
          this.shield = 5;
          break;
        case 39:
          this.plates = 1;
          break;
        case 41:
          this.mage = 7;
          this.guard = 3;
          break;
        case 34:
          if (this.dawnEnabled) this.light = 100;
          break;
        case 37:
          this.mage = 5;
          this.guard = 2;
          break;
        case 31:
          this.eagle = 5;
          this.rainCount = 30;
          break;
        case 32:
          this.resonance = 12;
          break;
        case 26:
          if (this.wallEnabled) this.cells = 3;
          break;
        case 27:
          this.slowUntil = 10;
          break;
        case 29:
          this.swords = 6;
          break;
        case 22:
          this.fox = 9;
          break;
        case 23:
          this.mage += 4;
          this.shield = 10;
          break;
        case 24:
          break;
        case 25:
          this.eclipse = 12;
          break;
        case 18:
          this.sand = Infinity;
          break;
        case 19:
          break;
        case 20:
          this.followers += 8;
          this.dmg += 0.25;
          break;
        case 21:
          this.dome = this.shield = 12;
          break;
        case 14:
          this.hp = this.maxHP += 100;
          this.mage += 3;
          break;
        case 15:
          this.eagle += 5;
          this.shield = 8;
          break;
        case 16:
          this.dwarf += 5;
          this.dmg += 0.25;
          break;
        case 17:
          this.dmg += 0.35;
          this.mirror = 8;
          break;
        case 10:
          this.shield = 8;
          this.mage += 5;
          break;
        case 11:
          this.maxHP += 80;
          this.hp = this.maxHP;
          this.guard += 3;
          break;
        case 12:
          this.dmg += 0.25;
          this.eagle += 4;
          break;
        case 13:
          this.haste += 0.35;
          this.rainCount = 100;
          break;
        case 0:
          this.followers += 4;
          break;
        case 1:
          this.guard++;
          break;
        case 2:
          this.shield = 9;
          break;
        case 3:
          this.mage++;
          break;
        case 4:
          this.maxHP += 40;
          this.hp = this.maxHP;
          break;
        case 5:
          this.skillMax -= 1.5;
          break;
        case 6:
          this.haste += 0.2;
          break;
        case 7:
          this.eagle += 2;
          break;
        case 8:
          this.dwarf += 2;
          this.dmg += 0.14;
          break;
        case 9:
          this.shield += 12;
          this.mage += 3;
          this.eagle += 3;
          break;
      }
      // Fast vanguard units can reach the player before the initial skill cooldown ends.
      if (n > 7000)
        this.shield = Math.max(
          this.shield,
          n > 12200 ? 3.55 : n > 11800 ? 3.35 : n > 11400 ? 3.15 : n > 11000 ? 2.95 : n > 10600 ? 2.7 : 2.2,
        );
      this.spawn();
      this.activateGate();
    }
    static label = label;
    static gates = gates;
    move(x) {
      this.target = clamp(x, -0.86, 0.86);
    }
    spawn() {
      const l = this.level;
      const plan = this.schedule;
      if (plan) {
        const horizon = this.time + 0.32;
        while (this.next < l.count) {
          const id = plan.order[this.next],
            t = plan.time[id];
          if (t > horizon) break;
          const type = plan.types[id];
          this.next++;
          this.units.push(
            new Unit(
              id,
              type,
              plan.lane[id],
              t < 0 ? 0.045 - t * 0.109 : 0.02,
              plan.life[type],
              l.speed * troops[type][2],
              0.66 + this.r() * 0.7,
              t,
            ),
          );
        }
        if (this.next === l.count) this.schedule = null;
      }
      if (this.next === l.count && !this.boss && this.time >= l.seconds + 1.6) this.spawnBoss();
    }
    startDrill() {
      this.units.length = 0;
      this.next = this.level.count;
      this.schedule = null;
      this.choices = [];
      this.gate = null;
      this.nextBeacon = Infinity;
      this.spawnBoss();
      this.boss.attack = 0.85;
      this.boss.max = this.boss.hp = this.boss.hp * 5;
    }
    startBossPractice() {
      this.startDrill();
      // This squad has a loaned weapon but no reinforcements from gates.
      // Keep every skill and summon type, with waves sized for that squad.
      this.practiceBoss = true;
      this.boss.max = this.boss.hp = this.level.bossHP * 2;
      this.boss.attack = 1.65;
      this.skill = 0;
      this.chargeWall(3);
      this.addLight(100);
    }
    spawnBoss() {
      const l = this.level;
      const hp = l.bossHP;
      this.boss = new Unit(-1, undefined, 0, 0.25, hp, 0.185, 1.7);
      // Close out the last lane pattern before beginning a duel. Slow-time effects
      // can still leave an announced regional strike in flight at this point.
      if (this.version >= 13)
        for (const a of this.threats) this.boss.attack = Math.max(this.boss.attack, a.life);
      this.boss.motion = 0;
      this.boss.open = hp * 0.045;
      this.boss.reserve = hp * 0.02;
      this.units.push(this.boss);
      this.emit('boss', l.boss);
    }
    static sealX = 0.55;
    static sealRadius = 0.13;
    onSeal() {
      return abs(abs(this.x) - Combat.sealX) <= Combat.sealRadius;
    }
    // Light is earned from kills, not time. A player can save a full charge for the boss.
    addLight(n) {
      if (!this.dawnEnabled || this.light >= 100) return;
      this.light = Math.min(100, this.light + n);
      if (this.light === 100) this.emit('dawnReady');
    }
    canDawn() {
      return this.dawnEnabled && this.light === 100 && this.status === 'battle';
    }
    // Only the living boss can be interrupted. Ambient hazards and archer attacks survive.
    interruptWindow() {
      return (
        this.version >= 9 &&
        this.level.n >= 10 &&
        this.boss?.hp > 0 &&
        this.threats.some((a) => a.source === this.boss)
      );
    }
    interruptBoss() {
      if (!this.interruptWindow() || abs(this.boss.x - this.dawnX) > this.dawnWidth) return;
      retain(this.threats, (a) => a.source !== this.boss);
      this.interrupts++;
      this.shatter = 0.8;
      this.boss.freeze = Math.max(this.boss.freeze, 1.5);
      if (this.engraving === 15) {
        this.addLight(35);
        this.rainCount += 16;
      }
      if (this.engraving === 16) {
        this.skill = Math.max(0, this.skill - 5);
        this.shield += 4;
      }
      if (this.relic === 42) this.hp = Math.min(this.maxHP, this.hp + 0.15 * this.maxHP);
      this.emit('interrupt', this.boss);
    }
    echoReady() {
      return this.echoLife > 1e-8 && abs(this.x - this.echoX) >= 0.55;
    }
    // Move away from a planted shield to cover two lanes with a single shot.
    echoShot(power) {
      this.twins++;
      this.echoBeam = this.echoX;
      this.echoFlash = 0.75;
      this.echoLife = 0;
      if (this.engraving === 20) {
        this.chargeWall(2);
        this.addLight(40);
      }
      if (this.relic === 52) this.hp = Math.min(this.maxHP, this.hp + 0.2 * this.maxHP);
      for (const u of this.units)
        if (u.hp > 0 && abs(u.x - this.echoBeam) <= this.dawnWidth) {
          if (!u.boss && this.engraving === 19) u.freeze = Math.max(u.freeze, 2);
          this.damage(u, power * (this.engraving === 19 ? 1 : 0.75), 'skill');
        }
      this.emit('twin', this.echoBeam);
    }
    dawnShot() {
      if (!this.canDawn()) return false;
      this.light = 0;
      this.dawns++;
      if (this.version >= 23 && this.level.n >= 24) {
        this.dialX = this.x;
        this.sunLife = 2.4;
        this.sunFocus = this.sunFlash = 0;
      }
      if (this.relic === 101) {
        this.mage += 4;
        this.shield += 2;
      }
      if (this.relic === 81) {
        this.mage += 4;
        this.rainCount += 32;
      }
      if (this.relic === 77) {
        this.chargeWall(3);
        this.rainCount += 24;
      }
      if (this.relic === 73) {
        this.skill = Math.max(0, this.skill - 4);
        this.shield += 3;
      }
      if (this.relic === 69) {
        this.hp = Math.min(this.maxHP, this.hp + 0.15 * this.maxHP);
        this.chargeWall(3);
      }
      if (this.relic === 65) this.addLight(30);
      if (this.relic === 61) {
        this.shield += 4;
        this.rainCount += 30;
      }
      if (this.relic === 56) this.skill = Math.max(0, this.skill - 2);
      if (this.relic === 48) this.hp = Math.min(this.maxHP, this.hp + 0.12 * this.maxHP);
      this.dawnTime = 0.75;
      this.dawnX = this.x;
      if (this.engraving === 12) {
        this.skill = Math.max(0, this.skill - 3);
        this.shield += 2;
      }
      if (this.relic === 35) this.rainCount += 24;
      const power = this.power() * 3;
      this.emit('dawn', this.dawnX);
      this.interruptBoss();
      if (this.echoReady()) this.echoShot(power);
      for (const u of this.units)
        if (u.hp > 0 && abs(u.x - this.dawnX) <= this.dawnWidth) {
          if (!u.boss && this.engraving === 11) u.freeze = Math.max(u.freeze, 2);
          this.damage(u, power, 'skill');
        }
      return true;
    }
    // A crossing makes one timed choice, regardless of how many rewards the hero repeats.
    dropCrystal(side) {
      this.crystal = { x: side ? -0.49 : 0.49, life: 2.2 };
      this.emit('crystal', this.crystal.x);
    }
    checkCrystal(dt) {
      const o = this.crystal;
      o.life -= dt;
      if (o.life <= 0) {
        this.crystal = null;
        return;
      }
      if (abs(o.x - this.x) > 0.19) return;
      this.crystal = null;
      this.gems++;
      if (this.heart === 1) {
        this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.12);
        for (const u of this.units) if (!u.boss && u.y > 0.42) u.y = Math.max(0.02, u.y - 0.23);
      } else if (this.heart === 2) {
        this.shield += 3;
        this.guard += 2;
      } else if (this.heart === 3) {
        this.rainCount += 24;
        this.eagle += 2;
      } else if (this.heart === 4) {
        this.growth = 6;
        this.chargeWall(1);
      }
      if (this.engraving === 13) this.addLight(20);
      if (this.engraving === 14) {
        this.skill = Math.max(0, this.skill - 2);
        this.eagle++;
      }
      this.emit('gem', this.heart);
    }
    canWall() {
      return this.wallEnabled && this.cells === 3 && this.status === 'battle';
    }
    // Resolve against the telegraphs at input time, before pushing enemies back.
    parryWindow() {
      return (
        this.version >= 10 &&
        this.canWall() &&
        this.threats.some((a) => a.life > 0 && a.life <= 0.4 && abs(a.x - this.x) < a.radius)
      );
    }
    raiseWall() {
      const precise = this.parryWindow();
      if (!this.canWall()) return false;
      this.cells = 0;
      this.walls++;
      this.shield += 2.5;
      this.wallTime = 1;
      if (this.version >= 22 && this.level.n >= 20) {
        this.chimeMask = this.chimeFlash = 0;
        this.chimeLife = this.chimeDuration;
      }
      const empowered = this.engraving === 7;
      if (empowered) this.rainCount += 16;
      if (this.relic === 38) this.addLight(15);
      if (this.relic === 44) this.rainCount += 36;
      if (this.relic === 28) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.15);
      for (const u of this.units)
        if (!u.boss && u.hp > 0) {
          u.y = Math.max(0.02, u.y - (empowered ? 0.32 : 0.16));
          if (this.relic === 33) u.freeze = Math.max(u.freeze, 2);
        }
      if (this.echoEnabled) {
        this.echoLife = 6;
        this.echoX = this.x;
      }
      if (this.weapon === 55) this.orbitBoost = 6;
      if (this.relic === 50) this.overdrive = Math.max(3, this.overdrive);
      this.emit('wall', this.walls);
      if (precise) {
        this.parries++;
        this.parryTime = 0.76;
        this.addLight(30);
        this.counter = Math.max(this.counter, 3);
        if (this.engraving === 17) {
          this.rainCount += 24;
          this.chargeWall(1);
        }
        if (this.engraving === 18) {
          this.hp = Math.min(this.maxHP, this.hp + 0.18 * this.maxHP);
          this.skill = Math.max(0, this.skill - 4);
        }
        if (this.relic === 46) this.eagle += 2;
        this.emit('parry', this.x);
      }
      return true;
    }
    // Each side pays once per wall. Staying on the first bell cannot
    // complete the pair. Keep the two rewards independent of frame rate.
    ringBells(dt) {
      this.chimeLife = Math.max(0, this.chimeLife - dt);
      if (this.chimeLife < 1e-8) {
        this.chimeLife = 0;
        return;
      }
      if (abs(abs(this.x) - 0.61) > 0.16) return;
      const side = this.x < 0 ? 1 : 2;
      if (this.chimeMask & side) return;
      this.chimeMask |= side;
      this.chimeX = this.x < 0 ? -0.61 : 0.61;
      this.chimeFlash = 0.44;
      if (this.chimeMask !== 3) {
        this.chimes++;
        this.hp = Math.min(this.maxHP, this.hp + this.maxHP * (this.relic === 95 ? 0.2 : 0.08));
        this.emit('chime', this.chimeX);
        return;
      }
      this.chimeLife = 0;
      this.peals++;
      this.eagle += 2;
      this.rainCount += 24;
      if (this.engraving === 42) {
        this.chargeWall(1);
        this.skill = Math.max(0, this.skill - 3);
      }
      if (this.relic === 96) {
        this.plates += 4;
        this.addLight(30);
      }
      this.emit('peal', this.chimeX);
    }
    // Only the displacement from the shot matters. Moving back and forth
    // inside the ring cannot accumulate distance for the frost wave.
    sundial(dt) {
      this.sunLife = Math.max(0, this.sunLife - dt);
      if (this.sunLife < 1e-8) {
        this.sunLife = this.sunFocus = 0;
        return;
      }
      const delta = abs(this.x - this.dialX);
      this.sunFocus = delta <= 0.18 ? this.sunFocus + dt : 0;
      const frost = delta >= this.sunReach - 1e-8;
      if (!frost && this.sunFocus + 1e-8 < this.sunHold) return;
      this.sunLife = this.sunFocus = 0;
      this.sunFlash = 0.55;
      this.sunFrozen = frost;
      if (frost) {
        this.sunWaves++;
        for (const u of this.units) if (!u.boss && u.hp > 0) u.freeze = Math.max(u.freeze, 2);
        this.plates += 2;
        if (this.relic === 100) {
          this.hp = Math.min(this.maxHP, this.hp + 0.15 * this.maxHP);
          this.plates += 3;
        }
      } else {
        this.sunBeams++;
        const strength = this.power() * 5;
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.dialX) <= 0.4) this.damage(u, strength, 'skill');
      }
      if (this.relic === 99) this.skill = Math.max(0, this.skill - 4);
      if (this.engraving === 44) {
        this.addLight(35);
        this.chargeWall(1);
      }
      this.emit(frost ? 'sunFrost' : 'sunFocus', this.dialX);
    }
    chargeWall(count) {
      if (!this.wallEnabled || this.cells === 3) return;
      this.cells = Math.min(3, this.cells + count);
      if (this.cells === 3) this.emit('wallReady');
    }
    atUnion() {
      return !!this.gate?.paired && abs(this.x) <= this.unionWidth;
    }
    takePair(gate) {
      // Stable left-to-right order, including when a multiplier follows a recruit.
      for (const o of gate.options) this.collect(o);
      this.unions++;
      this.unionFlash = 0.72;
      if (this.engraving === 21) this.shield += 3;
      if (this.engraving === 22) {
        this.eagle += 3;
        this.addLight(25);
      }
      if (this.relic === 54) this.eagle += 2;
      this.emit('union', this.unions);
    }
    activateGate() {
      const next = this.choices[this.gateIndex];
      const gate = (this.gate = next && this.time >= next.t ? next : null);
      if (!gate) return;
      gate.y = 0.035 + (this.time - gate.t) * this.gateSpeed;
      const i = this.x >= 0 ? 1 : 0;
      const o = gate.options[i];
      if (gate.y >= 0.785) {
        const both = this.atUnion();
        if (both) this.takePair(gate);
        else if (this.copies > 0) {
          this.copies--;
          if (o.kind === 'drain') this.collect({ kind: 'mage', v: 2 });
          else {
            this.collect(o);
            this.collect(o);
          }
          this.emit('copy');
        } else this.collect(o);
        const precise = this.seals && this.onSeal();
        this.chargeWall(precise && this.engraving === 8 ? 2 : 1);
        if (precise) {
          this.precision++;
          if (this.relic === 24) this.guard += 2;
          if (this.engraving === 5) this.rainCount += 6;
          if (this.precision % 2 === 0) {
            this.shield += 3;
            this.rainCount += 18;
          }
          this.emit('precision', this.precision);
        }
        if (this.engraving === 3 && (this.gateIndex + 1) % 3 === 0) {
          this.shield += 2;
          this.emit('engrave', 3);
        }
        // Only actual gate crossings count. Drops can also trigger collect().
        if (!both && this.version >= 3 && this.level.n >= 6) {
          if (this.lastGate === i) this.switches = 0;
          else if (this.lastGate !== -1) {
            this.crossings++;
            if (++this.switches === 3) {
              this.rallies++;
              this.switches = 0;
              this.rally = 5;
              this.emit('rally');
            }
          }
          this.lastGate = i;
        }
        if (this.heart && this.gateIndex % 2 === 1) this.dropCrystal(i);
        if (gate.drum && !this.boss) {
          this.drumLife = 2;
          this.emit('drumReady');
        }
        if (gate.pact && !this.boss) this.pact = { side: 0, held: 0, life: 1.75 };
        if (gate.thread && !this.boss) {
          this.thread = { x: this.x, life: 2, stretched: false };
        }
        if (gate.tidal && !this.boss) {
          this.tideLife = 2;
          this.emit('tideReady');
        }
        if (gate.perch && !this.boss) {
          this.perch = { life: 1.75, held: 0 };
          this.emit('perch');
        }
        gate.passed = true;
        this.gateIndex++;
        this.gate = null;
      }
    }
    collect(o) {
      const k = o.kind,
        v = o.v;
      if (k === 'mul') {
        this.followers = Math.max(1, this.followers) * v;
        if (v === 100) {
          this.rainCount += 100;
          this.rainTimer = 0;
        }
      }
      if (k === 'add') this.followers += v;
      if (k === 'drain') this.followers = Math.max(0, this.followers - v);
      if (k === 'power') this.dmg += v * 0.01;
      if (k === 'speed') this.haste += v * 0.01;
      if (k === 'weapon') {
        this.weapon = v;
        this.dmg += 0.18;
      }
      if (k === 'rain') {
        this.rainCount += 100;
        this.rainTimer = 0;
      }
      if (k === 'ward') this.shield += v;
      if (k === 'heal') this.hp = Math.min(this.maxHP, this.hp + v);
      if (['mage', 'eagle', 'guard', 'dwarf'].includes(k)) this[k] += v;
      this.emit('gate', o);
    }
    // A volley that travels through a numbered gate improves that side.
    charge() {
      const g = this.gate;
      if (!g || abs(this.x) < 0.11) return;
      const o = g.options[this.x < 0 ? 0 : 1];
      if (!['add', 'drain'].includes(o.kind)) return;
      if (++o.charge >= 3) {
        o.charge = 0;
        if (o.kind === 'drain') {
          if (--o.v === 0) {
            o.kind = 'add';
            o.v = 1;
          }
        } else o.v++;
      }
    }
    skillCast() {
      if (this.skill > 0 || this.status !== 'battle') return;
      this.skill = this.skillMax;
      this.notified = false;
      const h = this.hero;
      const strike =
        this.power() *
        [
          1.65, 1.25, 1.45, 2, 1.6, 2.4, 1.25, 1.65, 1.42, 1.8, 1.25, 1.6, 1.5, 1.4, 1.6, 1.25, 1.55, 1.5,
          1.6, 1.7, 1.45, 1.5, 1.6, 1.25, 1.35, 1.45, 1.45, 1.5, 1.38, 1.56, 1.45, 1.55, 1.37, 1.45, 1.52,
          1.4, 1.39, 1.46, 1.55, 1.42, 1.42, 1.48, 1.38, 1.46, 1.39, 1.49, 1.36, 1.43, 1.35, 1.52, 1.45, 1.38,
          1.42, 1.46, 1.55, 1.38, 1.44, 1.4, 1.36, 1.46, 1.35, 1.41, 1.46, 1.44, 1.42, 1.47, 1.41, 1.49, 1.51,
          1.39, 1.47, 1.49, 1.35, 1.55, 1.41, 1.42, 1.39, 1.53, 1.45, 1.49, 1.42, 1.48, 1.54, 1.5, 1.48, 1.53,
          1.5, 1.47, 1.51, 1.54, 1.49, 1.48, 1.52, 1.55, 1.49, 1.51, 1.52, 1.48, 1.55, 1.53, 1.51, 1.54, 1.49,
          1.55, 1.52, 1.55, 1.51, 1.54, 1.52, 1.5, 1.55, 1.54, 1.52, 1.55, 1.51, 1.54, 1.53, 1.56, 1.52, 1.55,
        ][h];
      if (this.engraving === 4) this.resonance = Math.max(5, this.resonance);
      if (this.relic === 36) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.12);
      if (this.relic === 40) this.eagle += 2;
      if (this.relic === 45) this.addLight(25);
      if (this.relic === 49) {
        this.rainCount += 20;
        this.shield += 4;
      }
      if (this.relic === 53) {
        this.addLight(30);
        this.chargeWall(1);
      }
      if (this.relic === 57) {
        this.rainCount += 40;
        this.hp = Math.min(this.maxHP, this.hp + 0.1 * this.maxHP);
      }
      if (this.relic === 60) this.chargeWall(2);
      if (this.relic === 64) this.hp = Math.min(this.maxHP, this.hp + 0.2 * this.maxHP);
      if (this.relic === 68) {
        this.rainCount += 24;
        this.addLight(15);
      }
      if (this.relic === 72) this.rainCount += 28;
      if (this.relic === 76) {
        this.mage += 2;
        this.hp = Math.min(this.maxHP, this.hp + 0.1 * this.maxHP);
      }
      if (this.relic === 80) {
        this.shield += 4;
        this.hp = Math.min(this.maxHP, this.hp + 0.15 * this.maxHP);
      }
      if (this.relic === 85) {
        this.rainCount += 40;
        this.addLight(20);
      }
      if (this.relic === 89) {
        this.shield += 3;
        this.rainCount += 48;
      }
      if (this.relic === 93) {
        this.plates += 2;
        this.addLight(30);
      }
      if (this.relic === 97) {
        this.eagle += 3;
        this.chargeWall(1);
      }
      if (this.relic === 105) {
        this.addLight(40);
        this.shield += 3;
      }
      if (this.version >= 24 && this.level.n >= 26) {
        this.facetLife = this.facetDuration;
        this.facetFlash = this.facetMask = 0;
      }
      if (this.relic === 109) this.tailwind = Math.max(this.tailwind, 5);
      if (h >= 116) {
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = this.sigilWidth = 0;
        this.spellLife = 6;
        this.spellTick = h === 117 ? 2 : 1;
      } else if (h >= 112) {
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = this.bambooMask = this.sigilWidth = 0;
        this.spellLife = 6;
        this.spellTick = h % 2 ? 2 : 1;
      } else if (h >= 108) {
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = 0;
        this.spellLife = 6;
        this.spellTick = h === 109 ? 2 : 1;
      } else if (h >= 104) {
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = this.scales = 0;
        this.spellLife = 6;
        this.spellTick = h === 105 ? 2 : 1;
        if (h === 106) this.constellation = [];
      } else if (h >= 100) {
        this.sigilX = h === 102 ? -0.58 : this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = 0;
        this.spellLife = 6;
        this.spellTick = h === 101 ? 2 : 1;
      } else if (h >= 96) {
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = 0;
        this.spellLife = 6;
        this.spellTick = h === 96 || h === 99 ? 2 : 1;
        this.huntId = null;
        if (h === 99) this.shards = [];
      } else if (h >= 92) {
        this.sigilX = h === 95 ? -0.54 : this.x;
        this.slashStart = this.slashEnd = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = this.springCharge = 0;
        this.spellLife = 6;
        this.spellTick = h === 92 ? 1.5 : h === 94 ? 2 : 1;
      } else if (h >= 88) {
        this.sigilX = this.x;
        this.salvoSide = this.sigilBonus = this.spellHits = this.spellFlash = 0;
        this.spellLife = 6;
        this.spellTick = h === 89 ? 2 : h === 90 ? 1.5 : 1;
      } else if (h >= 84) {
        this.sigilX = this.lastWing = this.cutFrom = this.cutTo = this.x;
        this.glide = this.sigilBonus = this.spellHits = this.spellFlash = 0;
        this.spellLife = h === 84 ? 7 : h === 87 ? 3 : 6;
        this.spellTick = h === 85 ? 1.5 : h === 86 ? 1 : 3;
        this.hourHP = this.hp;
      } else if (h >= 80) {
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = this.emberPower = 0;
        this.spellLife = 6.25;
        this.spellTick = h === 81 ? 1.5 : h === 83 ? 2 : 1;
        this.spellDir = this.x > 0 ? -1 : 1;
        this.emberKills = this.kills;
      } else if (h >= 76) {
        this.sigilX = this.spellOrigin = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = this.stormCharge = 0;
        this.spellLife = h === 79 ? 7 : 6.25;
        this.spellTick = h === 77 ? 2 : 1;
        if (h === 76) this.spellDir = this.x > 0 ? -1 : 1;
        if (h === 77) this.spellOrigin = this.volley;
        if (h === 78) this.spikes.length = 0;
      } else if (h >= 72) {
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = 0;
        this.spellLife = [6.25, 2.4, 6.35, 6.35][h - 72];
        this.spellTick = [1, 2, 2, 0.3][h - 72];
        if (h === 72) this.sigilX = this.x > 0 ? -0.5 : 0.5;
        if (h === 73) {
          this.memories.clear();
          for (const u of this.units) if (u.hp > 0 && !u.boss) this.memories.set(u, [u.x, u.y]);
        }
      } else if (h >= 68) {
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = 0;
        this.spellLife = [7.2, 6, 6.7, 7.3][h - 68];
        this.spellTick = [0.35, 1, 0.4, 1.4][h - 68];
        if (h === 69) {
          this.shield = Math.max(this.shield, 6);
          this.bellEcho = false;
        }
        if (h === 70) {
          this.coral.length = 0;
          this.coral.push(this.x);
        }
      } else if (h >= 64) {
        this.spellLife = [7.2, 6.2, 8, 7.7][h - 64];
        this.sigilX = this.previousX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = this.vortex = this.orbitIndex = 0;
        this.danceSide = abs(this.x) >= 0.32 ? Math.sign(this.x) : 0;
        this.spellTick = h === 64 ? 0.7 : h === 65 ? 1 : h === 67 ? 1.5 : 0;
        if (h === 67) this.sigilX = -0.56;
      } else if (h >= 60) {
        this.spellLife = [6, 7, 8, 7][h - 60];
        this.sigilX = this.x;
        this.sigilBonus = this.spellHits = this.spellFlash = this.rings = this.focusTime = 0;
        this.spellTick = h === 62 ? 1 : 0;
        this.sigilWidth = 0.2;
      } else if (h >= 56) {
        this.spellLife = [6, 7, 8, 6][h - 56];
        this.sigilX = this.x;
        this.sigilBonus = this.spellTick = this.spellHits = this.spellFlash = 0;
        this.boltSide = abs(this.x) >= 0.5 ? Math.sign(this.x) : 0;
        if (this.embers) this.embers.fill(0);
      } else if (h >= 52) {
        this.spellLife = [6, 8, 7, 6][h - 52];
        this.spellTick = this.spellHits = this.spellFlash = this.sigilBonus = 0;
        this.sigilWidth = 0.28;
        this.sigilX = h === 52 ? 0.87 : h === 53 ? 0 : this.x;
      } else if (h >= 48) {
        this.spellLife = [7, 8, 8, 6][h - 48];
        this.spellTick = this.spellHits = this.spellFlash = 0;
        this.anvilX = this.petalX = this.x;
        this.sailSide = abs(this.x) >= 0.45 ? Math.sign(this.x) : 0;
      }
      if (h === 44) {
        this.reefTime = 6;
        this.reefX = this.x;
        this.astralTimer = 0;
      }
      if (h === 45) {
        this.hunt = 8;
        this.huntSide = abs(this.x) >= 0.45 ? Math.sign(this.x) : 0;
        this.leaps = 0;
      }
      if (h === 46) {
        this.rubyTime = 7;
        this.rubyBase = this.kills;
        this.jewels = 0;
      }
      if (h === 47) {
        this.skyTime = 8;
        this.skyX = 0.76;
        this.catchDelay = this.astralTimer = 0;
      }
      if (h === 40) {
        this.tolls = 3;
        this.sunTimer = 0;
      }
      if (h === 41) this.spirits = 9;
      if (h === 42) {
        this.front = 0.87;
        this.iceWave++;
      }
      if (h === 43) {
        this.sunGate = 8;
        this.rays = 8;
        this.sunX = this.x;
        this.sunTimer = 0;
      }
      if (h === 36) {
        this.rewind = 5;
        this.savedHP = this.hp;
      }
      if (h === 37) {
        this.dance = 8;
        this.slashes = 4;
        this.edge = this.x > 0 ? 1 : -1;
      }
      if (h === 38) {
        this.forge = 8;
        this.meteors = 0;
      }
      if (h === 39) {
        this.stars = 7;
        this.starTimer = 0;
      }
      if (h === 32) {
        this.waves = 3;
        this.sendTide();
      }
      if (h === 33) this.plates = 3;
      if (h === 34) {
        this.curse = 8;
        this.chooseMark();
      }
      if (h === 35) {
        this.rootX = this.x;
        this.grove = 9;
        this.nextPulse = 0;
      }
      if (h === 28) {
        this.lotus = 8;
        this.nextPulse = 0;
        this.flowerX = this.x;
      }
      if (h === 29) {
        this.copies = Math.min(2, this.choices.length - this.gateIndex);
        this.copyEnd = this.time + 12;
        if (!this.copies) this.rainCount += 36;
      }
      if (h === 30) this.feathers = 8;
      if (h === 31) {
        this.pack = 8;
        this.nextPulse = 0;
      }
      if (h === 24 || h === 26) this.anchorX = this.x;
      if (h === 24) {
        this.eddy = 7;
        this.eddyTimer = 0;
      }
      if (h === 25) {
        this.dives = 5;
        this.diveTimer = 0;
      }
      if (h === 26) this.reflection = 8;
      if (h === 27) {
        this.thunder = 8;
        this.arcs = 4;
        this.bank = this.x < 0 ? -1 : 1;
        this.shield += 3;
      }
      if (h === 20) {
        this.overdrive = 6;
        this.chargeWall(1);
      }
      if (h === 21) {
        this.iceTime = 7;
        this.iceX = this.x;
      }
      if (h === 22) {
        this.roses = 8;
        this.snared = 0;
      }
      if (h === 23) {
        this.shield += 3;
        this.swords += 6;
        this.swordTimer = 0;
      }
      if (h === 16) this.fox += 9;
      if (h === 17) this.shield += Math.min(10, 2 * this.threats.length);
      if (h === 18) this.focus = 8;
      if (h === 19) {
        this.eclipse = 7;
        this.harvest = 0;
      }
      if (h === 12) {
        this.sand = Math.max(this.sand, 7);
        this.slowUntil = this.time + 7;
      }
      if (h === 13) {
        this.storm = 5;
        this.bolt = 0;
      }
      if (h === 14) {
        this.oath = 7;
        this.converts = 0;
      }
      if (h === 15) {
        this.dome = Math.max(this.dome, 7);
        this.shield += 7;
        this.hp = Math.min(this.maxHP, this.hp + 0.2 * this.maxHP);
      }
      if (h === 0) this.frenzy = 5;
      if (h === 1) {
        this.shield += 6;
        this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.35);
      }
      if (h === 4) this.shield += 3;
      if (h === 5) this.rage = 5;
      if (h === 6) {
        this.solar = 7;
        this.pulse = 0;
      }
      if (h === 8) {
        this.roots = 6;
        this.blooms = 0;
      }
      if (h === 9) {
        this.shield += 4;
        this.rainCount += 24 + 12 * this.threats.length;
      }
      if (h === 10) {
        this.turret = 8;
        this.turretTimer = 0;
      }
      if (h === 11) this.mirror = 6;
      if (h === 7) this.rainCount += 48;
      for (const u of this.units) {
        if (h === 36 && !u.boss) u.freeze = Math.max(2, u.freeze);
        if (h === 17 && !u.boss) u.y = Math.max(0.035, u.y - 0.25);
        if (h === 18 && !u.boss) u.x *= 0.14;
        if (h === 8 && !u.boss) u.freeze = 4;
        if (h === 11) u.freeze = u.boss ? 1 : 2;
        if (h === 4 && !u.boss) {
          u.frost = 4;
          u.y = Math.max(0.035, u.y - 0.24);
        }
        if (h === 5) {
          if (!u.boss && u.hp <= u.max * 0.4) this.damage(u, u.max * 2, 'skill');
          else for (let j = 0; j < 2; j++) this.damage(u, strike * 0.35, 'skill');
        }
        if (h === 7) {
          u.freeze = u.boss ? 1.5 : 3;
          if (!u.boss) u.x *= 0.18;
        }
        if (h === 2) u.freeze = u.boss ? 2 : 5;
        if (h === 3) {
          u.dot += strike * 0.48;
          u.burn = 6;
        }
        this.damage(u, strike * (u.boss ? 1 : 0.45), 'skill');
      }
      this.threats.length = 0;
      this.emit('skill', heroes[h]);
    }
    power() {
      // Deaths, a spell and a volley can all request the same army strength in one tick.
      if (
        this.lastArmy === this.followers &&
        this.lastGuard === this.guard &&
        this.lastBase === this.base &&
        this.lastDmg === this.dmg
      )
        return this.lastPower;
      this.lastArmy = this.followers;
      this.lastGuard = this.guard;
      this.lastBase = this.base;
      this.lastDmg = this.dmg;
      return (this.lastPower =
        (16 +
          4.8 * Math.pow(Math.min(this.followers, 80), 0.6) +
          Math.log1p(Math.max(0, this.followers - 80)) * 3 +
          this.guard * 2.7) *
        this.base *
        this.dmg);
    }
    damage(u, d, kind) {
      if (u.hp <= 0) return;
      if (this.marked === u) d *= 2;
      if (this.iceTime > 0 && !u.boss && abs(u.x - this.iceX) < 0.32) d *= 2;
      if (
        u.type === 1 &&
        kind !== 'pierce' &&
        kind !== 'stun' &&
        kind !== 'lance' &&
        kind !== 'khopesh' &&
        kind !== 'trident'
      )
        d *= 0.77;
      if (u.boss) {
        // Armour recovers between volleys. Surplus damage wears it down at a lower rate.
        const spend = Math.min(d, u.open);
        u.open -= spend;
        d = spend + Math.min((d - spend) * 0.04, u.reserve);
        u.reserve -= d - spend;
      }
      u.hp -= d;
      if (this.eclipse > 0 && !u.boss && u.hp <= u.max * 0.25) u.hp = 0;
      u.flash = 0.07;
      if (u.hp <= 0) {
        this.needsPurge = true;
        this.kills++;
        // Keep charging intervals comparable across army sizes. The last kill of the boss gives no charge.
        if (this.dawnEnabled && this.light < 100 && !u.boss) this.addLight(this.lightPerKill);
        if (this.roses > 0 && !u.boss) {
          let caught = 0;
          for (const v of this.units) {
            if (v.hp <= 0 || v.boss || dist2(u, v) > 0.32 ** 2) continue;
            v.freeze = Math.max(v.freeze, 0.65);
            if (++caught === 3) break;
          }
          if (caught) {
            this.emit('rose', u);
            if (++this.snared % 5 === 0) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.02);
          }
        }
        if (this.eclipse > 0 && ++this.harvest % 10 === 0)
          this.hp = Math.min(this.maxHP, this.hp + 0.03 * this.maxHP);
        if (this.engraving === 6 && this.kills % 40 === 0)
          this.hp = Math.min(this.maxHP, this.hp + 0.04 * this.maxHP);
        if (this.oath > 0 && ++this.converts % 8 === 0) this.followers++;
        if (this.roots > 0 && ++this.blooms % 5 === 0)
          this.hp = Math.min(this.maxHP, this.hp + 0.02 * this.maxHP);
        this.longest = Math.max(this.longest, ++this.streak);
        if (this.rune === 3 && this.streak % 30 === 0) {
          this.shield += 1.5;
          this.emit('rune', 3);
        }
        this.emit('death', u);
        if (u.boss) {
          this.threats.length = 0;
          this.emit('fall', u);
        } else if ((u.id + 5) % this.lootEvery === 0) {
          const kind = ['coin', 'coin', 'mage', 'eagle', 'heal', 'dwarf', 'guard'][Math.floor(this.r() * 7)];
          if (this.away && kind === 'coin') return;
          this.drops.push({
            x: u.x,
            y: u.y,
            kind,
            v: kind === 'coin' ? 8 + this.level.chapter * 4 : kind === 'heal' ? 18 : 1,
          });
        }
      }
    }
    hurt(d, breach = false, telegraphed = false) {
      if (this.shield > 0) {
        if (this.hero === 69 && this.spellLife > 0) this.bellEcho = true;
        if (this.dome > 0) this.rainCount += 12;
        this.emit('block');
        return;
      }
      if (!breach && this.immunity > 0) return;
      if (this.plates > 0) {
        this.plates--;
        this.rainCount += 12;
        this.emit('plate');
        return;
      }
      d = (d * (1 + this.level.n * 0.00135)) / (1 + 0.18 * this.guard);
      // Even at the last bridge a single telegraphed blow cannot kill a healthy party.
      // Breaches are still cumulative. Shields and guards are evaluated before this limit.
      if (telegraphed && this.version >= 13) {
        const n = this.level.n;
        // Approach one full health bar gradually. The old linear formula
        // reached lethal damage on bridge 12000 even with full upgrades.
        const fraction = n <= 11800 ? 0.4 + n * 0.00005 : 1 - 4 / (400 + n - 11800);
        d = Math.min(d, this.maxHP * fraction);
      }
      this.hp = Math.max(0, this.hp - d);
      if (this.hp === 0 && this.feathers > 0) {
        this.hp = this.maxHP * 0.45;
        this.feathers = 0;
        this.shield = 3;
        this.emit('rebirth');
      }
      if (this.rune === 5 && !this.wardUsed && this.hp < this.maxHP * 0.4) {
        this.wardUsed = true;
        this.hp += this.maxHP * 0.25;
        this.shield = 4;
        this.emit('rune', 5);
      }
      if (!breach) this.immunity = 0.55;
      if (this.followers > 0) this.followers = Math.max(0, this.followers - Math.ceil(this.followers * 0.09));
      this.streak = 0;
      this.emit('hurt', d);
    }
    warn(x, radius, time, damage, source) {
      if (this.hero === 54 && this.spellLife > 0) {
        time += 1;
        if (this.spellHits++ < 8) this.skill = Math.max(0, this.skill - 0.5);
        this.spellFlash = 0.34;
      }
      this.threats.push({ x: clamp(x, -0.86, 0.86), radius, life: time, max: time, damage, source });
      // Observers can now read the exact source, radius and clamped lane.
      this.emit('warn', x);
    }
    // A mirrored rehearsal precedes the duel. The gap stays wide
    // enough to reach the next opening even after missing one input.
    paperWave(ch, side, delay, source) {
      const path = paperPaths[ch - 118],
        r = 0.36 + 0.007 * (ch - 118);
      for (let i = 0; i < (source ? 5 : 4); i++) {
        const x = (side * path[i]) / 3,
          t = delay + i * (0.87 - 0.016 * (ch - 118));
        this.warn(x - 0.52, r, t, ch - 3, source);
        this.warn(x + 0.52, r, t, ch - 3, source);
      }
    }
    // A wide pulse alternates with split strikes. On the final bridge
    // the player must pass through a moving gap on all five beats.
    skyWave(ch, side, delay, source) {
      const path = skyPaths[ch - 122],
        r = 0.374 + 0.005 * (ch - 122);
      for (let i = 0; i < (source ? 5 : 4); i++) {
        const x = (side * path[i]) / 3,
          t = delay + i * (0.83 - 0.012 * (ch - 122));
        if ((i === 1 && ch === 123) || (i === 2 && ch === 124)) {
          this.warn(-x, 0.51, t, ch - 3, source);
        } else {
          this.warn(x - 0.52, r, t, ch - 3, source);
          this.warn(x + 0.52, r, t, ch - 3, source);
        }
      }
    }
    // Matching approach and duel teach the same path. Even the widest
    // pair leaves a 0.26 corridor and the outer centres fit inside ±0.86.
    branchWave(ch, side, delay, source) {
      const paths = [
        [-1, 0, 1, 0, -1],
        [1, -1, 0, 1, 0],
        [0, 1, -1, 1, -1],
        [-1, 1, -1, 1, 0],
      ];
      const path = paths[ch - 114],
        r = 0.372 + 0.006 * (ch - 114);
      for (let i = 0; i < (source ? 5 : 4); i++) {
        const x = side * path[i] * 0.34,
          t = delay + i * (0.88 - 0.015 * (ch - 114));
        this.warn(x - 0.52, r, t, ch - 3, source);
        this.warn(x + 0.52, r, t, ch - 3, source);
      }
    }
    // All beats enter the normal warning queue together, so the player can
    // see where to move and a single Dawn interruption cancels the whole cast.
    signature(u, delay, angry) {
      const { foe, pressure, tier, chapter } = this.level;
      // Signature casts occur on even phases. Alternate the direction
      // on the next cast, keeping aimed strikes locked to the actual lane.
      const side = (this.x < 0 ? -1 : 1) * (u.phase % 4 === 2 ? -1 : 1);
      const beat = 0.94 - pressure * 0.12 - (angry ? 0.06 : 0);
      const damage = 14 + tier * 3 + pressure * 10;
      let end = 0;
      const strike = (x, radius, at = 0) => {
        end = Math.max(end, at);
        this.warn(x, radius + pressure * 0.028, delay + at * beat, damage, u);
      };
      const pair = (x, r, at) => {
        strike(-x, r, at);
        strike(x, r, at);
      };
      switch (foe.art) {
        case 0: strike(this.x, 0.32); strike(-side * 0.48, 0.37, 1); break;
        case 1: strike(-side * 0.67, 0.33); strike(0, 0.29); break;
        case 2: strike(0, 0.43); pair(0.73, 0.22, 1); break;
        case 3: strike(this.x, 0.33); strike(0, 0.52, 1); break;
        case 4:
          strike(this.x, 0.19);
          strike(this.x - side * 0.38, 0.19, 0.55);
          strike(this.x + side * 0.76, 0.19, 1.1);
          break;
        case 5:
          for (let i = 0; i < 4; i++) strike(side * (0.72 - i * 0.48), 0.24, i * 0.64);
          break;
        case 6: pair(0.63, 0.36, 0); strike(0, 0.44, 1); break;
        case 7:
          for (let i = 0; i < 3; i++) strike(side * (0.58 - i * 0.58), 0.34, i * 0.78);
          break;
        case 8: strike(this.x, 0.3); pair(0.67, 0.29, 1); break;
        case 9: pair(0.7, 0.23, 0); pair(0.46, 0.24, 1); break;
        case 10: strike(side * 0.46, 0.47); strike(-side * 0.46, 0.47, 1); break;
        case 11:
          strike(side * 0.7, 0.32);
          strike(0, 0.31, 0.8);
          strike(side * 0.7, 0.35, 1.6);
          break;
        case 12: strike(this.x, 0.38); strike(-side * 0.57, 0.38, 1); break;
        case 13: pair(0.71, 0.28, 0); strike(0, 0.56, 1.15); break;
      }
      if (foe.kind === 'champion') {
        // Nine openings × fourteen different exits. A new pair always has
        // a traversable gap, including the last chapter and the rage phase.
        const finish = Math.floor(chapter / 9);
        const t = end + 1.1;
        switch (finish) {
          case 0: strike(-0.49, 0.5, t); break;
          case 1: strike(0.49, 0.5, t); break;
          case 2: pair(0.63, 0.38, t); break;
          case 3: strike(0, 0.56, t); break;
          case 4: strike(-0.62, 0.36, t); strike(0, 0.29, t+1); break;
          case 5: strike(0.62, 0.36, t); strike(0, 0.29, t+1); break;
          case 6: strike(this.x, 0.3, t); pair(0.61, 0.33, t+1); break;
          case 7: pair(0.75, 0.26, t); strike(this.x, 0.37, t+1); break;
          case 8: strike(-0.46, 0.47, t); strike(0.46, 0.47, t+1); break;
          case 9: strike(0.46, 0.47, t); strike(-0.46, 0.47, t+1); break;
          case 10: pair(0.49, 0.25, t); pair(0.72, 0.31, t+1); break;
          case 11: strike(0, 0.51, t); pair(0.64, 0.36, t+1); break;
          case 12: strike(this.x, 0.33, t); strike(-this.x, 0.4, t+1); break;
          case 13: pair(0.64, 0.36, t); strike(0, 0.46, t+1); pair(0.7, 0.29, t+2); break;
        }
      }
      u.phase++;
      u.attack = Math.max(delay + end * beat, 3.32 - 0.2 * tier - pressure * 0.86 - (angry ? 0.44 : 0));
    }
    bossAttack(u) {
      const l = this.level,
        t = l.tier;
      const pattern = (u.phase + (t === 3 ? l.chapter : l.n)) % 4;
      const angry = u.hp < u.max * 0.48;
      const delay = Math.max(this.version >= 2 ? 0.83 : 0, 1.48 - 0.00038 * l.n - (angry ? 0.13 : 0));
      if (this.version >= 30 && t !== 3 && u.phase % 2 === 0) return this.signature(u, delay, angry);
      if (t === 3 && u.phase % 3 === 0) {
        // Each chapter lord opens with a distinct telegraphed attack.
        const mark = (x, r, time = 0, d = 25) => this.warn(x, r, delay + time, d, u);
        switch (l.chapter) {
          case 0:
            mark(this.x, 0.41, 0, 33);
            break;
          case 1:
            mark(-0.52, 0.47);
            mark(0.52, 0.47);
            break;
          case 2:
            for (let i = 0; i < 4; i++) mark(-0.72 + 0.48 * i, 0.24, i * 0.47);
            break;
          case 3:
            mark(this.x, 0.27);
            mark(-this.x, 0.27, 0.68);
            mark(this.x, 0.27, 1.3);
            break;
          case 4:
            mark(0, 0.62, 0, 49);
            break;
          case 5:
            mark(this.x <= 0 ? -0.44 : 0.44, 0.52);
            mark(0, 0.44, 0.67);
            break;
          case 6:
            for (const i of [-1, 0, 1]) mark(i * 0.78, 0.21, 0, 29);
            break;
          case 7:
            mark(-0.64, 0.36);
            mark(0, 0.34, 0.65);
            mark(0.64, 0.36, 1.3);
            mark(0, 0.34, 1.95);
            break;
          case 8:
            mark(0, 0.48);
            mark(0.71, 0.35, 0.9);
            mark(-0.71, 0.35, 0.9);
            mark(0, 0.48, 1.8);
            break;
          case 10:
            for (let i = 0; i < 3; i++)
              for (const side of [-1, 1]) mark(side * (0.76 - 0.34 * i), 0.24, i * 0.6, 32);
            break;
          case 11:
            mark(this.x, 0.5, 0, 46);
            mark(-this.x, 0.47, 0.86, 39);
            break;
          case 12:
            for (const x of [-0.7, 0, 0.7]) mark(x, 0.24, 0, 28);
            for (const x of [-0.35, 0.35]) mark(x, 0.31, 0.8, 33);
            break;
          case 13:
            for (const [i, x] of [0.6, -0.3, 0, 0.3, -0.6].entries()) mark(x, 0.36, i * 0.43, 39);
            break;
          case 14:
            for (const side of [-1, 1]) mark(side * 0.65, 0.36, 0, 29);
            mark(0, 0.44, 0.88, 32);
            break;
          case 15:
            for (const x of [-0.78, 0, 0.78]) mark(x, 0.2, 0, 32);
            for (const x of [-0.39, 0.39]) mark(x, 0.32, 0.88, 34);
            break;
          case 16:
            for (let i = 0; i < 4; i++) mark(i % 2 ? 0.48 : -0.48, 0.45, 0.65 * i, 34);
            break;
          case 17:
            for (const [i, x] of [-0.67, -0.23, 0.23, 0.67].entries()) mark(x, 0.31, 0.48 * i, 34);
            mark(0, 0.37, 2.18, 38);
            break;
          case 18:
            for (const side of [-1, 1]) mark(0.59 * side, 0.41, 0, 33);
            mark(this.x, 0.33, 0.79, 42);
            mark(-this.x, 0.32, 1.58, 42);
            break;
          case 19:
            for (const [i, x] of [0.51, -0.47, 0.36, -0.29].entries()) mark(x, 0.44, 0.62 * i, 34);
            break;
          case 20:
            mark(0, 0.64, 0, 44);
            for (const side of [-1, 1]) mark(side * 0.7, 0.4, 0.93, 33);
            mark(0, 0.57, 1.81, 44);
            break;
          case 21:
            for (let i = 0; i < 4; i++)
              for (const side of [-1, 1])
                mark(side * (i % 2 ? 0.28 : 0.74), i % 2 ? 0.33 : 0.42, i * 0.72, 33);
            break;
          case 22:
            for (let i = 0; i < 3; i++)
              for (let j = -1; j < 2; j++) mark(j * 0.64 + 0.12 * (i - 1), 0.18, i * 0.79, 33);
            break;
          case 23:
            for (let i = 0; i < 3; i++)
              for (const side of [-1, 1]) mark(side * (0.76 - i * 0.29), 0.28, 0.68 * i, 36);
            mark(0, 0.5, 2.14, 43);
            break;
          case 24:
            for (let i = 0; i < 5; i++) mark(0.62 * Math.cos((i * Math.PI) / 2), 0.34, i * 0.62, 36);
            break;
          case 25:
            for (const side of [-1, 1]) mark(side * 0.53, 0.43, 0, 42);
            mark(0, 0.55, 0.81, 45);
            mark(this.x > 0.1 ? -0.46 : 0.46, 0.49, 1.58, 38);
            mark(this.x > 0.1 ? 0.46 : -0.46, 0.49, 2.38, 38);
            break;
          case 26:
            for (let i = 0; i < 5; i++) mark(Math.sin((i * Math.PI) / 2) * 0.62, 0.36, i * 0.66, 39);
            break;
          case 27:
            for (const side of [-1, 1]) {
              mark(side * 0.7, 0.36, 0, 40);
              mark(side * 0.25, 0.32, 0.81, 40);
              mark(side * 0.66, 0.4, 1.65, 40);
            }
            mark(0, 0.5, 2.44, 42);
            break;
          case 28:
            for (let i = 0; i < 3; i++) {
              const x = (i - 1) * 0.56;
              mark(x, 0.37, 0.7 * i, 40);
              mark(-x, 0.19, 2.24, 38);
            }
            break;
          case 38:
            for (const [j, x] of [-0.57, 0, 0.57, 0].entries())
              mark((u.phase % 2 ? -1 : 1) * x, 0.46, j * 0.8, 49);
            break;
          case 39:
            for (const sign of [-1, 1]) {
              mark(sign * 0.62, 0.38, 0, 50);
              mark(sign * 0.36, 0.24, 1.59, 48);
            }
            mark(0, 0.54, 0.79, 50);
            mark(this.x, 0.41, 2.4, 48);
            break;
          case 40:
            mark(this.x, 0.38, 0, 49);
            mark(-this.x, 0.47, 0.8, 49);
            mark(this.x * 0.56, 0.36, 1.6, 50);
            mark(-this.x * 0.56, 0.44, 2.4, 50);
            break;
          case 122:
          case 123:
          case 124:
          case 125:
            this.skyWave(l.chapter, 1, delay, u);
            break;
          case 118:
          case 119:
          case 120:
          case 121:
            this.paperWave(l.chapter, 1, delay, u);
            break;
          case 114:
          case 115:
          case 116:
          case 117:
            this.branchWave(l.chapter, 1, delay, u);
            break;
          case 110:
          case 111:
          case 112:
          case 113: {
            const path = [
              [-0.32, 0, -0.32, 0, 0.34],
              [null, 0, 0.33, 0, -0.34],
              [0.34, 0.04, -0.34, 0.04, 0.34],
              [0.32, -0.34, 0.34, -0.32, 0],
            ][l.chapter - 110];
            for (const [i, x] of path.entries()) {
              if (x === null) mark(this.x, 0.54, 0, 109);
              else
                for (const q of [-1, 1])
                  mark(x + q * 0.52, 0.37 + 0.005 * (l.chapter - 110), i * 0.85, l.chapter - 2);
            }
            break;
          }
          case 106:
            for (const [i, x] of [-0.54, -0.14, 0.26, 0.56, -0.44].entries())
              for (const q of [-1, 1]) mark(x + q * 0.6, 0.45, i * 0.85, 104);
            break;
          case 107:
            for (const t of [0, 1.7, 3.4]) for (const q of [-1, 1]) mark(q * 0.56, 0.44, t, 105);
            mark(this.x, 0.54, 0.85, 105);
            mark(-this.x, 0.54, 2.55, 105);
            break;
          case 108:
            for (const [i, x] of [0.55, -0.55, 0, 0.4, -0.4].entries())
              for (const q of [-1, 1]) mark(x + q * 0.6, 0.46, i * 0.85, 106);
            break;
          case 109:
            for (const [i, x] of [0, 0.54, -0.54, -0.24, 0].entries())
              for (const q of [-1, 1]) mark(x + q * 0.6, 0.475, i * 0.85, 107);
            break;
          case 102:
            for (const [i, x] of [-0.5, 0, 0.5].entries())
              for (const q of [-1, 1]) mark(x + q * 0.6, 0.46, i * 0.85, 100);
            mark(this.x, 0.53, 2.55, 100);
            for (const q of [-1, 1]) mark(q * 0.56, 0.43, 3.4, 100);
            break;
          case 103:
            mark(this.x, 0.51, 0, 101);
            mark(0.24, 0.83, 0.85, 101);
            mark(-0.24, 0.83, 1.7, 101);
            mark(-this.x, 0.47, 2.55, 101);
            mark(0.18, 0.79, 3.4, 101);
            break;
          case 104:
            for (const t of [0, 1.7, 3.4]) for (const q of [-1, 1]) mark(q * 0.55, 0.435, t, 102);
            mark(-0.1, 0.72, 0.85, 102);
            mark(0.1, 0.72, 2.55, 102);
            break;
          case 105:
            for (const [i, x] of [0.48, 0, -0.48].entries())
              for (const q of [-1, 1]) mark(x + q * 0.6, 0.465, 0.85 * i, 103);
            mark(this.x, 0.54, 2.55, 103);
            mark(0.21, 0.83, 3.4, 103);
            break;
          case 98:
            for (const [i, x] of [0, 0.45, -0.45].entries())
              for (const q of [-1, 1]) mark(x + q * 0.6, 0.46, 0.86 * i, 96);
            mark(this.x, 0.55, 2.57, 96);
            for (const q of [-1, 1]) mark(q * 0.56, 0.42, 3.4, 96);
            break;
          case 99:
            for (const [i, x] of [-0.51, -0.17, 0.17, 0.51].entries())
              for (const q of [-1, 1]) mark(x + q * 0.6, 0.46, 0.85 * i, 97);
            mark(0.33, 0.64, 3.4, 97);
            break;
          case 100:
            mark(this.x, 0.49, 0, 98);
            mark(0, 0.64, 0.85, 98);
            mark(0.28, 0.78, 1.7, 98);
            mark(-0.28, 0.78, 2.55, 98);
            mark(0, 0.64, 3.4, 98);
            break;
          case 101:
            mark(-0.25, 0.84, 0, 99);
            mark(0.25, 0.84, 0.85, 99);
            for (const q of [-1, 1]) mark(q * 0.54, 0.44, 1.7, 99);
            mark(0, 0.74, 2.55, 99);
            for (const q of [-1, 1]) mark(q * 0.54, 0.44, 3.4, 99);
            break;
          case 94:
            for (const [i, x] of [0, -0.39, 0.39].entries())
              for (const q of [-1, 1]) mark(x + q * 0.59, 0.46, 0.88 * i, 92);
            mark(this.x, 0.55, 2.65, 92);
            mark(0, 0.61, 3.43, 92);
            break;
          case 95:
            for (let i = 0; i < 2; i++) {
              mark(0, 0.7, i * 1.76, 93);
              for (const q of [-1, 1]) mark(q * 0.56, 0.44, i * 1.76 + 0.88, 93);
            }
            mark(this.x, 0.55, 3.43, 93);
            break;
          case 96:
            mark(this.x, 0.5, 0, 94);
            for (const [i, x] of [0.44, 0.15, -0.15, -0.44].entries())
              for (const q of [-1, 1]) mark(x + q * 0.58, 0.46, 0.85 * (i + 1), 94);
            break;
          case 97:
            for (let i = 0; i < 3; i++) mark(i === 1 ? 0.26 : -0.26, 0.83, 0.84 * i, 95);
            for (const q of [-1, 1]) mark(q * 0.54, 0.43, 2.55, 95);
            mark(0, 0.72, 3.41, 95);
            break;
          case 90:
            for (const q of [-1, 1]) {
              mark(q * 0.66, 0.45, 0, 88);
              mark(q * 0.49, 0.38, 0.8, 88);
              mark(q * 0.54, 0.42, 2.52, 88);
            }
            mark(0, 0.66, 1.65, 88);
            mark(this.x, 0.5, 3.37, 88);
            break;
          case 91:
            for (let i = 0; i < 4; i++) mark(i % 2 ? 0.28 : -0.28, 0.79, 0.84 * i, 89);
            mark(this.x, 0.59, 3.36, 89);
            break;
          case 92:
            mark(this.x, 0.58, 0, 90);
            mark(-this.x, 0.47, 0.86, 90);
            for (const [i, x] of [0.36, 0, -0.36].entries())
              for (const q of [-1, 1]) mark(x + q * 0.59, 0.46, 0.83 * (i + 2), 90);
            break;
          case 93:
            for (const [i, x] of [0, 0.38, 0, -0.38].entries())
              for (const q of [-1, 1]) mark(x + q * 0.61, 0.48, 0.84 * i, 91);
            mark(0, 0.63, 3.37, 91);
            break;
          case 86:
            for (const q of [-1, 1]) {
              mark(q * 0.74, 0.38, 0, 84);
              mark(q * 0.56, 0.42, 0.8, 84);
              mark(q * 0.48, 0.38, 2.51, 84);
            }
            mark(0, 0.64, 1.65, 84);
            mark(this.x, 0.48, 3.38, 84);
            break;
          case 87:
            mark(-0.26, 0.79, 0, 85);
            mark(0.26, 0.79, 1, 85);
            for (const q of [-1, 1]) mark(q * 0.5, 0.38, 1.85, 85);
            mark(0.24, 0.76, 2.61, 85);
            mark(-0.24, 0.76, 3.44, 85);
            break;
          case 88:
            mark(this.x, 0.55, 0, 86);
            for (const [i, x] of [0.38, -0.38].entries())
              for (const q of [-1, 1]) mark(x + q * 0.58, 0.445, 0.84 * (i + 1), 86);
            mark(0, 0.6, 2.57, 86);
            mark(this.x, 0.5, 3.4, 86);
            break;
          case 89:
            for (const [i, x] of [-0.38, 0, 0.38].entries())
              for (const q of [-1, 1]) mark(x + q * 0.59, 0.47, 0.83 * i, 87);
            mark(0, 0.68, 2.51, 87);
            for (const q of [-1, 1]) mark(q * 0.56, 0.45, 3.4, 87);
            break;
          case 82:
            for (const [i, x] of [0.36, 0, -0.36].entries())
              for (const q of [-1, 1]) mark(x + q * 0.58, 0.445, 0.85 * i, 80);
            mark(0, 0.64, 2.55, 80);
            break;
          case 83:
            for (let i = 0; i < 2; i++) {
              mark(this.x, 0.43 + i * 0.08, i * 1.68, 81);
              mark(i ? 0.48 : -0.48, 0.68, 0.84 + i * 1.68, 81);
            }
            mark(0, 0.57, 3.36, 81);
            break;
          case 84:
            mark(-0.25, 0.78, 0, 82);
            mark(0.25, 0.78, 1.05, 82);
            for (const q of [-1, 1]) mark(q * 0.56, 0.45, 2.1, 82);
            mark(this.x, 0.46, 3.15, 82);
            break;
          case 85:
            for (const [i, x] of [-0.42, 0.4, -0.08].entries())
              for (const q of [-1, 1]) mark(x + q * 0.61, 0.46, 0.88 * i, 83);
            mark(-0.27, 0.72, 2.54, 83);
            mark(0.27, 0.72, 3.42, 83);
            break;
          case 78:
            for (const [i, x] of [-0.27, 0, 0.27, 0].entries())
              for (const q of [-1, 1]) mark(x + q * 0.6, 0.455, 0.78 * i, 76);
            mark(0, 0.68, 3.15, 76);
            break;
          case 79:
            for (let i = 0; i < 3; i++) mark(this.x, 0.4 + i * 0.06, i * 1.6, 77);
            mark(-0.48, 0.57, 0.8, 77);
            mark(0.48, 0.57, 2.4, 77);
            break;
          case 80:
            for (const q of [-1, 1]) {
              mark(q * 0.66, 0.46, 0, 78);
              mark(q * 0.56, 0.36, 1.64, 78);
              mark(q * 0.47, 0.35, 3.26, 78);
            }
            mark(0, 0.54, 0.82, 78);
            mark(0, 0.62, 2.46, 78);
            break;
          case 81:
            mark(-0.19, 0.67, 0, 79);
            for (const q of [-1, 1]) {
              mark(q * 0.55, 0.42, 0.8, 79);
              mark(q * 0.59, 0.42, 2.4, 79);
            }
            mark(0.19, 0.67, 1.6, 79);
            mark(this.x, 0.52, 3.2, 79);
            break;
          case 74:
            for (const q of [-1, 1]) {
              mark(q * 0.66, 0.5, 0, 72);
              mark(q * 0.44, 0.29, 0.78, 72);
              mark(q * 0.61, 0.48, 2.4, 72);
            }
            mark(0, 0.68, 1.58, 72);
            mark(this.x, 0.41, 3.21, 72);
            break;
          case 75:
            mark(-0.32, 0.72, 0, 73);
            mark(0.32, 0.72, 0.83, 73);
            for (const q of [-1, 1]) mark(q * 0.56, 0.4, 1.64, 73);
            mark(this.x, 0.48, 2.47, 73);
            mark(-this.x, 0.47, 3.29, 73);
            break;
          case 76:
            for (const [i, x] of [-0.32, -0.1, 0.12, 0.34].entries())
              for (const q of [-1, 1]) mark(x + q * 0.56, 0.42, 0.8 * i, 74);
            mark(0, 0.69, 3.2, 74);
            break;
          case 77:
            mark(0, 0.65, 0, 75);
            for (const q of [-1, 1]) {
              mark(q * 0.54, 0.42, 0.83, 75);
              mark(q * 0.67, 0.38, 2.47, 75);
            }
            mark(this.x, 0.51, 1.66, 75);
            mark(0, 0.64, 3.3, 75);
            break;
          case 70:
            for (const [i, x] of [0.18, -0.18, 0.18].entries())
              for (const q of [-1, 1]) mark(x + q * 0.58, 0.4, i * 0.76, 68);
            mark(0, 0.6, 2.38, 68);
            mark(this.x, 0.46, 3.15, 68);
            break;
          case 71:
            for (const [i, x] of [-0.32, 0, 0.32].entries())
              for (const q of [-1, 1]) mark(x + q * 0.55, 0.39, i * 0.8, 69);
            mark(0, 0.58, 2.43, 69);
            for (const q of [-1, 1]) mark(q * 0.56, 0.46, 3.24, 69);
            break;
          case 72:
            for (const [i, x] of [-0.31, 0.31, -0.31, 0.31].entries()) mark(x, 0.62, 0.78 * i, 70);
            for (const q of [-1, 1]) mark(q * 0.61, 0.48, 3.14, 70);
            break;
          case 73:
            for (const q of [-1, 1]) {
              mark(q * 0.57, 0.44, 0, 71);
              mark(q * 0.57, 0.45, 1.6, 71);
            }
            mark(0, 0.6, 0.81, 71);
            mark(this.x, 0.55, 2.38, 71);
            mark(-this.x, 0.52, 3.22, 71);
            break;
          case 66:
            for (const [i, x] of [-0.23, 0.23, 0].entries())
              for (const q of [-1, 1]) mark(x + q * 0.58, 0.4, i * 0.76, 64);
            mark(0, 0.61, 2.4, 65);
            mark(this.x, 0.41, 3.2, 65);
            break;
          case 67:
            mark(0, 0.5, 0, 65);
            for (const q of [-1, 1]) {
              mark(q * 0.66, 0.45, 0.82, 65);
              mark(q * 0.52, 0.31, 2.4, 65);
            }
            mark(this.x, 0.43, 1.6, 65);
            mark(0, 0.58, 3.18, 65);
            break;
          case 68:
            for (const [i, x] of [-0.34, 0.34, -0.34].entries()) mark(x, 0.62, 0.8 * i, 66);
            for (const q of [-1, 1]) mark(q * 0.62, 0.44, 2.42, 66);
            mark(this.x, 0.5, 3.2, 66);
            break;
          case 69:
            mark(this.x, 0.5, 0, 67);
            for (const q of [-1, 1]) {
              mark(q * 0.59, 0.42, 0.8, 67);
              mark(q * 0.64, 0.46, 2.4, 67);
            }
            mark(0, 0.6, 1.6, 67);
            mark(-this.x, 0.48, 3.2, 67);
            break;
          case 62:
            for (const q of [-1, 1]) {
              mark(q * 0.66, 0.44, 0, 60);
              mark(q * 0.38, 0.24, 0.8, 61);
            }
            mark(0, 0.58, 1.6, 62);
            mark(this.x, 0.43, 2.4, 62);
            for (const q of [-1, 1]) mark(q * 0.62, 0.44, 3.2, 62);
            break;
          case 63:
            for (const [j, x] of [0.32, -0.32, 0.36, -0.36].entries()) mark(x, 0.62, 0.8 * j, 62);
            mark(this.x, 0.49, 3.2, 63);
            break;
          case 64:
            for (const [j, x] of [0.26, 0, -0.26].entries())
              for (const q of [-1, 1]) mark(x + q * 0.58, 0.415, j * 0.78, 62);
            mark(0, 0.62, 2.4, 63);
            mark(-this.x, 0.47, 3.22, 63);
            break;
          case 65:
            mark(-0.3, 0.62, 0, 63);
            mark(0.3, 0.62, 0.8, 63);
            for (const q of [-1, 1]) {
              mark(q * 0.6, 0.43, 1.6, 64);
              mark(q * 0.66, 0.47, 3.2, 64);
            }
            mark(0, 0.56, 2.4, 64);
            break;
          case 58:
            for (const q of [-1, 1]) {
              mark(q * 0.67, 0.38, 0, 56);
              mark(q * 0.47, 0.32, 0.78, 56);
            }
            mark(0, 0.55, 1.56, 58);
            mark(this.x < 0 ? -0.63 : 0.63, 0.42, 2.38, 58);
            mark(0, 0.56, 3.18, 58);
            break;
          case 59:
            for (const [j, gap] of [-0.32, 0, 0.32, 0].entries())
              for (const q of [-1, 1]) mark(gap + q * 0.6, 0.39, 0.78 * j, 57);
            mark(this.x, 0.43, 3.16, 59);
            break;
          case 60:
            for (const [j, x] of [0.36, -0.36, 0.36].entries()) mark(x, 0.61, 0.8 * j, 57);
            mark(0, 0.47, 2.4, 59);
            for (const q of [-1, 1]) mark(q * 0.65, 0.39, 3.2, 59);
            break;
          case 61:
            mark(this.x, 0.5, 0, 58);
            for (const q of [-1, 1]) mark(q * 0.64, 0.42, 0.8, 58);
            for (const [j, x] of [-0.28, 0.28, 0].entries()) mark(x, 0.57, 1.6 + 0.8 * j, 61);
            break;
          case 54:
            for (const q of [-1, 1]) {
              mark(q * 0.66, 0.32, 0, 50);
              mark(q * 0.41, 0.28, 0.8, 50);
            }
            mark(0, 0.54, 1.6, 51);
            mark(this.x < 0 ? -0.64 : 0.64, 0.45, 2.4, 51);
            break;
          case 55:
            mark(-0.39, 0.53, 0, 52);
            mark(0.39, 0.53, 0.78, 52);
            for (const q of [-1, 1]) mark(q * 0.62, 0.4, 1.56, 52);
            mark(-0.3, 0.68, 2.36, 54);
            mark(0.48, 0.46, 3.15, 54);
            break;
          case 56:
            for (const [j, gap] of [-0.29, 0.29, 0].entries())
              for (const q of [-1, 1]) mark(gap + q * 0.6, 0.39, 0.82 * j, 53);
            mark(this.x, 0.41, 2.54, 55);
            break;
          case 57:
            for (const [j, x] of [-0.5, 0, 0.5].entries()) mark(x, 0.52, 0.78 * j, 54);
            for (const q of [-1, 1]) mark(q * 0.66, 0.43, 2.34, 54);
            mark(0, 0.57, 3.16, 57);
            break;
          case 50:
            mark(this.x, 0.39, 0, 57);
            mark(0, 0.52, 0.76, 60);
            for (const sign of [-1, 1]) mark(sign * 0.63, 0.36, 1.58, 58);
            mark(this.x, 0.4, 2.4, 61);
            break;
          case 51:
            for (const [j, gap] of [-0.38, 0.26, -0.18, 0.4].entries())
              for (const sign of [-1, 1]) mark(gap + sign * 0.62, 0.4, 0.8 * j, 60);
            break;
          case 52:
            for (const [j, x] of [0.33, -0.33, 0.4, -0.4, 0.18].entries()) mark(x, 0.59, 0.78 * j, 62);
            break;
          case 53:
            for (const [j, x] of [0.76, 0.48, 0.68, 0.56].entries())
              for (const sign of [-1, 1]) mark(sign * x, 0.32, 0.82 * j, 62);
            mark(0, 0.56, 3.38, 66);
            break;
          case 46:
            for (const [j, x] of [this.x, -this.x, this.x, -this.x].entries()) mark(x, 0.41, j * 0.77, 56);
            break;
          case 47:
            for (let j = 0; j < 4; j++)
              for (const side of [-1, 1]) mark(side * (0.8 - j * 0.2), 0.27, j * 0.78, 54);
            mark(0, 0.37, 3.1, 58);
            break;
          case 48:
            for (const [j, x] of [-0.44, 0, 0.44, 0].entries())
              for (const side of [-1, 1]) mark(x + side * 0.59, 0.37, j * 0.8, 59);
            break;
          case 49:
            for (const [j, x] of [-0.49, 0.49, -0.49, 0.49, 0].entries()) mark(x, 0.54, j * 0.72, 60);
            break;
          case 42:
            for (const sign of [-1, 1]) {
              mark(sign * 0.65, 0.35, 0, 50);
              mark(sign * 0.32, 0.28, 0.81, 52);
              mark(sign * 0.69, 0.35, 2.38, 53);
            }
            mark(0, 0.37, 1.6, 53);
            break;
          case 43:
            for (const [i, x] of [0.55, -0.56, 0.36, this.x].entries()) mark(x, 0.46, i * 0.77, 54);
            break;
          case 44:
            for (const [i, gap] of [-0.35, 0.35, -0.24, 0.24].entries()) {
              for (const sign of [-1, 1]) mark(gap + sign * 0.68, 0.48, i * 0.84, 54);
            }
            break;
          case 45:
            for (let i = 0; i < 5; i++) {
              if (i % 2 === 0) mark(0, 0.56, 0.68 * i, 55);
              else for (const sign of [-1, 1]) mark(sign * 0.65, 0.41, 0.68 * i, 54);
            }
            break;
          case 41:
            for (const sign of [-1, 1]) {
              mark(sign * 0.68, 0.33, 0, 51);
              mark(sign * 0.47, 0.28, 0.8, 50);
              mark(sign * 0.65, 0.35, 2.4, 52);
            }
            mark(0, 0.48, 1.6, 52);
            break;
          case 34:
            for (let i = 0; i < 3; i++)
              for (const side of [-1, 1]) mark(side * (0.76 - 0.24 * i), 0.32, 0.81 * i, 45);
            mark(this.x, 0.33, 2.44, 47);
            break;
          case 35:
            mark(this.x, 0.37, 0, 45);
            mark(-this.x, 0.47, 0.77, 47);
            mark(this.x, 0.51, 1.57, 47);
            for (const x of [-0.64, 0.64]) mark(x, 0.33, 2.42, 46);
            break;
          case 36:
            for (const side of [-1, 1]) {
              mark(side * 0.6, 0.44, 0, 48);
              mark(side * 0.7, 0.32, 1.62, 48);
            }
            mark(0, 0.5, 0.8, 48);
            mark(0, 0.54, 2.45, 48);
            break;
          case 37:
            for (const [j, x] of [0.55, -0.4, 0.4, -0.55].entries()) {
              const sign = u.phase % 2 ? 1 : -1;
              mark(sign * x, 0.43, j * 0.77, 49);
              mark(-sign * x * 0.24, 0.18, j * 0.77, 46);
            }
            break;
          case 30:
            for (const sign of [-1, 1]) {
              mark(sign * 0.68, 0.38, 0, 42);
              mark(sign * 0.28, 0.34, 0.78, 43);
            }
            mark(0, 0.56, 1.56, 46);
            mark(this.x, 0.45, 2.38, 44);
            break;
          case 31:
            for (const sign of [-1, 1]) mark(sign * 0.56, 0.48, 0, 43);
            mark(0, 0.53, 0.8, 46);
            for (const sign of [-1, 1]) mark(sign * 0.48, 0.4, 1.62, 43);
            mark(0, 0.44, 2.43, 46);
            break;
          case 32:
            for (const [j, x] of [-0.62, 0.25, -0.25, 0.62].entries()) mark(x, 0.41, j * 0.72, 44);
            mark(0, 0.27, 2.16, 42);
            break;
          case 33:
            for (const [j, x] of [0.46, -0.46, 0.46, -0.46].entries()) mark(x, 0.51, j * 0.74, 46);
            mark(0.8, 0.2, 0.74, 42);
            mark(0.8, 0.2, 2.22, 42);
            break;
          case 29:
            mark(this.x, 0.38, 0, 45);
            for (const side of [-1, 1]) {
              mark(side * 0.68, 0.38, 0.78, 44);
              mark(side * 0.23, 0.34, 1.56, 44);
            }
            mark(this.x < 0 ? 0.47 : -0.47, 0.49, 2.4, 48);
            break;
          case 9:
            for (let i = 0; i < 4; i++) mark(i % 2 ? 0.46 : -0.46, 0.55, i * 0.74, 37);
            break;
        }
        u.phase++;
        // The last antler burst hits 3.38 s after the opening strike. Leave a
        // full movement window before the next pattern can close its safe lane.
        u.attack = l.chapter >= 118 ? 4.4 : l.chapter >= 114 ? 4.36 : l.chapter >= 50 ? 4.18 : 3.45;
        return;
      }
      if (pattern === 0) this.warn(this.x, 0.33, delay, 19 + 3 * t, u);
      if (pattern === 1) {
        const gap = this.x <= 0 ? 0.67 : -0.67;
        this.warn(-gap, 0.33, delay, 17, u);
        this.warn(0, 0.29, delay, 17, u);
      }
      if (pattern === 2) {
        for (let i = 0; i < t + 1; i++)
          this.warn(this.x + (i % 2 === 0 ? 1 : -1) * 0.38 * i, 0.19, delay + 0.34 * i, 15, u);
      }
      if (pattern === 3) {
        this.warn(this.x < 0 ? -0.44 : 0.44, 0.48, delay, 23, u);
        if (t === 3) this.warn(this.x < 0 ? 0.44 : -0.44, 0.48, delay + 0.9, 23, u);
      }
      if (t === 3 && u.phase % 3 === 1) {
        const adds = 4 + (this.practiceBoss ? Math.floor(Math.sqrt(l.chapter)) : l.chapter);
        for (let i = 0; i < adds; i++) {
          // Spread a late rush across three ranks so a single frame cannot deliver every breach.
          const rank = l.n > 7800 ? i % 3 : 0;
          let type = 1 + (l.chapter % 8),
            hp = l.hp * 2;
          this.units.push(
            new Unit(
              2000 + u.phase * 100 + i,
              type,
              ((i + 0.5) / adds) * 1.7 - 0.85,
              0.13 - rank * 0.05,
              hp,
              l.speed * (1.2 - rank * 0.12),
              2,
            ),
          );
        }
      }
      u.phase++;
      // Each new stage shortens the gap between attacks, never the warning time.
      u.attack = 3.45 - 0.29 * t - (angry ? 0.45 : 0) - Math.max(0, l.n - 5000) * 0.00072;
    }
    fight(u, dt) {
      if (u.boss) {
        const rate = u.max / [0, 6, 9, 16][this.level.tier];
        u.open = Math.min(u.max * 0.1, u.open + rate * dt);
        u.reserve = Math.min(u.max * 0.04, u.reserve + rate * dt * 0.36);
      }
      if (u.flash > 0) u.flash = Math.max(0, u.flash - dt);
      if (u.dot > 0) {
        this.damage(u, u.dot * dt, 'burn');
        if ((u.burn -= dt) <= 0) u.dot = 0;
      }
      if (u.hp <= 0) return;
      if (u.freeze > 0) {
        u.freeze -= dt;
        return;
      }
      if (u.frost > 0) u.frost -= dt;
      if (u.boss || u.type === 2 || u.type === 3) u.attack -= dt;
      if (u.boss) {
        u.y = Math.min(0.483, u.y + dt * u.speed);
        const freq = 0.68 + this.level.tier * 0.09;
        if (this.version < 30) u.x = 0.49 * Math.sin(this.time * freq);
        else {
          const { pressure, foe } = this.level;
          // Spawn at the bridge entrance. Stuns also stop the movement
          // clock, so thawing cannot teleport a boss across the reticle.
          u.motion += dt;
          const t = u.motion * (freq + pressure * 0.29);
          const stride = Math.sin(t);
          // Casters linger at the limits of their orbit. Heavy opponents
          // change direction slowly, hunters cut back across the centre.
          const arc = foe.art % 3 === 0 ? stride :
            foe.art % 3 === 1 ? stride * (1.34 - 0.34 * stride * stride) :
              stride * 0.8 + 0.2 * Math.sin(t * 3);
          u.x = (0.49 + pressure * 0.075) * arc;
        }
        if (u.attack <= 0) {
          if (this.version >= 13)
            for (const a of this.threats)
              if (this.level.n > 11800 || !a.source || a.source === u) u.attack = Math.max(u.attack, a.life);
          if (u.attack <= 0) this.bossAttack(u);
        }
        return;
      }
      if (u.type === 2 || u.type === 3) {
        if (u.attack <= 0 && u.y < 0.63 && this.threats.length < 2) {
          this.warn(this.x, u.type === 2 ? 0.14 : 0.24, 1.38, 7 + u.type, u);
          u.attack = 4;
        }
      }
      u.y +=
        dt *
        u.speed *
        (this.slowUntil > this.time ? 0.42 : 1) *
        (u.frost > 0 || (this.iceTime > 0 && abs(this.iceX - u.x) < 0.32) ? 0.38 : 1) *
        (this.level.mode === 4 && u.hp < u.max * 0.6 ? 1.32 : 1);
      if (u.y > 0.8) {
        if (u.type !== 7 || abs(this.x - u.x) < 0.4) this.hurt(8 * troops[u.type][3], true);
        u.hp = 0;
        this.needsPurge = true;
        this.escapes++;
        this.streak = 0;
        this.emit('breach', u);
      }
    }
    choose(offset = 0) {
      let best = null,
        score = Infinity;
      const lane = this.x + offset,
        ready = this.targets,
        list = ready || this.units;
      // The compact list already excludes defeated and distant enemies.
      if (ready && ready.length <= 1) return ready[0] ?? null;
      for (let i = 0; i < list.length; i++) {
        const u = list[i];
        if (!ready && (u.hp <= 0 || (u.y < this.range && !u.boss))) continue;
        const s = abs(lane - u.x) * 0.37 - u.y + (u.boss ? 0.15 : 0) + (u.incoming >= u.hp ? 0.8 : 0);
        if (s < score) {
          score = s;
          best = u;
        }
      }
      return best;
    }
    fire(u, d, kind, color, origin, offset = 0) {
      const startX = clamp(this.x + offset, -0.97, 0.97),
        startY = origin === 'sky' ? 0.04 : origin === 'eagle' ? 0.62 : 0.788;
      const duration = 0.046 + Math.hypot((u.x - startX) * 0.27, startY - u.y) * 0.34;
      // Rendering interpolates the trail on demand. Server replays need only lifetime and target.
      const shot = this.spent.pop() || {};
      shot.u = u;
      shot.startX = startX;
      shot.startY = startY;
      shot.d = d;
      shot.kind = kind;
      shot.aurora =
        (kind === 'kiln' || kind === 'moth' || kind === 'icefall') && this.volley % 4 === 0
          ? 4
          : (kind === 'surftip' || kind === 'crane') && this.volley % 3 === 0
            ? 3
            : kind === 'hoarfrost' && this.volley % 3 === 0
              ? 1
              : kind === 'asp'
                ? 2
                : kind === 'sundial' && this.volley % 4 === 0
                  ? 3
                  : 0;
      shot.gale = kind === 'skyfoil' && this.volley % 3 === 0;
      shot.blossom = kind === 'wisteria' && this.volley % 3 === 0;
      shot.crush = kind === 'anvil' && this.volley % 4 === 0;
      shot.whirl = kind === 'reef' && this.volley % 3 === 0;
      shot.toll = kind === 'bell' && this.volley % 4 === 0;
      shot.surge = kind === 'trident' && this.volley % 3 === 0;
      shot.hook = kind === 'anchor' && this.volley % 4 === 0;
      shot.flood = kind === 'brine' && this.volley % 3 === 0;
      shot.honey =
        (kind === 'icehook' && this.volley % 3 === 0) ||
        (kind === 'amber' && this.volley % 4 === 0) ||
        ((kind === 'daybreak' || kind === 'chrono') && this.volley % 3 === 0);
      shot.bind = (kind === 'ivy' && this.volley % 3 === 0) || (kind === 'cog' && this.volley % 4 === 0);
      shot.scorch =
        (kind === 'sunfire' && this.volley % 5 === 0) ||
        (kind === 'caldera' && this.volley % 4 === 0) ||
        ((kind === 'ember' || kind === 'magma' || kind === 'cinder') && this.volley % 3 === 0);
      shot.lunar = kind === 'luna' && this.volley % 4 === 0;
      shot.arc = kind === 'katana' && this.volley % 4 === 0;
      shot.shrapnel = kind === 'cannon' && this.volley % 3 === 0;
      shot.color = color;
      shot.origin = origin;
      // Pooled projectiles outlive the firing animation and weapon changes.
      // Do not leak a previous hero's charge into a companion or sky shot.
      shot.boost = origin === 'hero' ? this.shotBoost || 1 : 1;
      shot.life = shot.max = duration;
      u.incoming = (u.incoming || 0) + d;
      this.shots.push(shot);
      if (origin === 'sky') {
        if (kind === 'foxfire' || kind === 'bounce') this.emit('ally', kind);
      } else if (origin !== 'hero') this.emit('ally', origin);
    }
    foxFire(side, strength) {
      const u = this.choose(side * 0.71);
      if (u) this.fire(u, strength * 0.76, 'foxfire', '#ff6928', 'sky', side * 0.89 - this.x);
    }
    shoot() {
      const w = weapons[this.weapon],
        k = w[6],
        speed = w[3];
      const volley = w[4],
        strength = this.power() / speed;
      const count = Math.max(volley, Math.min(12, Math.ceil(this.followers / 6)));
      const total = count;
      const proc = this.volley + 1;
      if (this.fox > 0) {
        const u = this.choose();
        if (u) {
          this.fire(u, strength * 0.8, 'flame', '#ff843b', 'sky');
          this.fox--;
        }
      }
      if (k === 'chakram' && proc % 4 === 0)
        for (const side of [-1, 1]) {
          const u = this.choose(side * 0.71);
          if (u) this.fire(u, strength * 0.58, k, w[5], 'sky', side * 0.88 - this.x);
        }
      let shipScale = 1;
      if (k === 'airgun' && proc % 2 === 0) {
        shipScale = 3;
        if (abs(this.x) >= 0.5) this.rainCount += 4;
      } else if (k === 'moorhook' && proc % 3 === 0) {
        shipScale = 3;
        if (this.moving === 0 && this.plates < 8) this.plates++;
      } else if (k === 'arcprong' && proc % 4 === 0) {
        shipScale = 4;
        if (this.moving > 0) this.skill = Math.max(0, this.skill - 1);
      } else if (k === 'starwheel') {
        if (this.orbitShots > 0) {
          shipScale = 5;
          this.orbitShots--;
        } else if (proc % 3 === 0) shipScale = 3;
      }
      let paperScale = 1;
      if (k === 'silkfan' && proc % 2 === 0) {
        paperScale = 2;
        if (this.moving > 0) this.rainCount += 3;
      } else if (k === 'bamboolance' && proc % 4 === 0) {
        paperScale = 3;
        if (this.plates < 6) this.plates++;
      } else if (k === 'lunaring' && proc % 3 === 0) {
        paperScale = 3;
        if (abs(this.x) < 0.3) this.skill = Math.max(0, this.skill - 0.5);
      } else if (k === 'kingsbow') {
        if (this.fireArrows > 0) {
          paperScale = 4;
          this.fireArrows--;
        } else if (proc % 3 === 0) paperScale = 3;
      }
      let bloomScale = 1;
      if (k === 'amberaxe') {
        const flank = this.x < -0.2 ? -1 : this.x > 0.2 ? 1 : 0;
        if (flank && this.axeSide && flank !== this.axeSide) bloomScale = 4;
        else if (proc % 2 === 0) bloomScale = 2;
        if (flank) this.axeSide = flank;
      } else if (k === 'gardenbow' && proc % 3 === 0) {
        bloomScale = 3;
        this.rainCount += 4;
      } else if (k === 'icefang' && proc % 4 === 0) {
        bloomScale = 4;
        this.slowUntil = Math.max(this.slowUntil, this.time + 0.5);
      } else if (k === 'oakstaff') {
        if (proc % 3 === 0 || this.oakShots > 0) bloomScale = 3;
        if (this.oakShots > 0) this.oakShots--;
      }
      let plumeScale = 1;
      if (k === 'sandblade' && proc % 2 === 0) plumeScale = this.hp < this.maxHP ? 3 : 2;
      if (k === 'oasis' && proc % 4 === 0) {
        plumeScale = 3;
        if (this.hp < this.maxHP) this.hp = Math.min(this.maxHP, this.hp + 0.02 * this.maxHP);
        else this.addLight(6);
      }
      if (k === 'starstaff' && proc % 3 === 0) {
        plumeScale = 3;
        this.skill = Math.max(0, this.skill - 0.5);
      }
      if (k === 'sunwing') {
        if (proc % 3 === 0 || this.wingShots > 0) plumeScale = 3;
        if (this.wingShots > 0) this.wingShots--;
      }
      let windScale = 1;
      if (k === 'seaedge') {
        const board = this.x < 0 ? -1 : 1;
        if (proc % 2 === 0) windScale = this.lastBoard === -board ? 3 : 2;
        this.lastBoard = board;
      } else if (k === 'forgeaxe' && proc % 4 === 0) {
        windScale = 3;
        if (this.plates < 3) this.plates++;
      } else if (k === 'moonrod' && proc % 3 === 0) {
        windScale = 2;
        this.addLight(this.tailwind > 0 ? 16 : 8);
      } else if (k === 'skyarc' && proc % (this.tailwind > 0 ? 2 : 3) === 0) windScale = 3;
      let prismScale = 1;
      if (k === 'lotusfork' && proc % 3 === 0) {
        prismScale = 2;
        this.addLight(6);
      } else if (k === 'nightfang' && proc % 2 === 0) prismScale = abs(this.x) >= 0.56 ? 3 : 2;
      else if (k === 'leafbow' && proc % 4 === 0) {
        prismScale = 3;
        this.rainCount += this.facetMask === 7 ? 24 : 12;
      } else if (k === 'glassmaul' && proc % 3 === 0) prismScale = 2 + 0.5 * this.facetCount();
      let coronaScale = 1;
      if (k === 'petalblade' && proc % 3 === 0) {
        const side = Math.sign(this.x);
        coronaScale = side && side === -this.bladeSide ? 3 : 2;
        this.bladeSide = side;
      } else if (k === 'gearbow' && proc % 4 === 0) {
        coronaScale = this.boss?.hp > 0 ? 3 : 2;
        this.rainCount += 8;
      } else if (k === 'mycoscythe' && proc % 5 === 0) {
        coronaScale = 3;
        if (this.hp < this.maxHP * 0.5) this.hp += this.maxHP * 0.04;
      } else if (k === 'sunlance' && proc % (this.sunLife ? 2 : 3) === 0) coronaScale = this.sunLife ? 3 : 2;
      let carillonScale = 1;
      if (k === 'apiary' && proc % 4 === 0) {
        carillonScale = 2;
        this.mage += this.shield > 0 ? 2 : 1;
      } else if (k === 'icehook' && proc % 3 === 0) carillonScale = this.boss?.hp > 0 ? 3 : 2;
      else if (k === 'rubyaxe' && proc % (this.units.length >= 12 ? 3 : 5) === 0) carillonScale = 3;
      else if (k === 'ghostedge' && proc % 4 === 0) {
        carillonScale = 2;
        if (this.light < 100) this.addLight(15);
        else this.skill = Math.max(0, this.skill - 2);
      }
      let chronosScale = 1;
      if (k === 'skyfoil' && proc % 3 === 0) {
        chronosScale = 2;
        if (this.moving > 0) this.eagle++;
      } else if (k === 'maple' && (proc % 4 === 0 || this.counter > 0)) chronosScale = 3;
      else if (k === 'mothlight' && proc % 3 === 0) {
        chronosScale = 2;
        if (this.hp <= 0.5 * this.maxHP) this.hp = Math.min(this.maxHP, this.hp + 0.08 * this.maxHP);
        else this.mage++;
      } else if (k === 'timehammer' && proc % 5 === 0) {
        chronosScale = 2;
        if (this.skill > 0) this.skill = Math.max(0, this.skill - 1);
        else this.addLight(20);
      }
      let emberScale = 1;
      if (k === 'oakbow' && proc % 3 === 0) {
        if (this.moving > 0) emberScale = 2;
        else this.rainCount += 16;
      } else if (k === 'nacre' && proc % 4 === 0) {
        if (this.hp >= this.maxHP) this.addLight(15);
        else this.hp = Math.min(this.maxHP, this.hp + 0.06 * this.maxHP);
      } else if (k === 'crescent' && proc % 3 === 0) emberScale = abs(this.x) >= 0.5 ? 3 : 2;
      else if (k === 'sunfire' && proc % 5 === 0) {
        const danger = this.hp < this.maxHP * 0.5;
        if (danger) this.plates++;
        emberScale = danger ? 3 : 2;
      }
      const wind = k === 'zephyr' && proc % 3 === 0,
        volta = k === 'volta' && proc % 5 === 0;
      if (wind) this.rainCount += 12;
      if (k === 'caldera' && proc % 4 === 0 && this.plates < 3) this.plates++;
      if (k === 'daybreak' && proc % 3 === 0) this.addLight(10);
      if (volta) this.chargeWall(1);
      const swarm = k === 'wingbow' && proc % 3 === 0;
      const lotus = k === 'lotus' && proc % 3 === 0;
      const bloom = lotus && this.hp === this.maxHP;
      const dreamblade = k === 'dreamblade' && proc % 5 === 0;
      if (swarm) this.eagle += 2;
      if (lotus && !bloom) this.hp = Math.min(this.maxHP, this.hp + 0.05 * this.maxHP);
      if (k === 'cog' && proc % 4 === 0) this.skill = Math.max(0, this.skill - 1.5);
      if (dreamblade) this.addLight(15);
      const slash = k === 'cutlass' && proc % 2 === 0 && this.moving > 0;
      const chime = k === 'brass' && proc % 4 === 0;
      const fullChime = chime && this.cells === 3;
      const moonwake = k === 'moonwake' && proc % 5 === 0;
      if (slash) this.addLight(8);
      if (chime && !fullChime) this.chargeWall(1);
      if (moonwake) this.skill = Math.max(0, this.skill - 1);
      const fullOrbit = k === 'orrery' && proc % 5 === 0 && this.canDawn();
      if (k === 'falcon' && proc % 3 === 0) {
        if (this.eagle < 6) this.eagle++;
        else this.rainCount += 14;
      }
      if (k === 'orrery' && proc % 5 === 0 && !fullOrbit) this.addLight(12);
      const fullAnkh = k === 'ankh' && proc % 5 === 0 && this.cells === 3;
      if (k === 'crane' && proc % 3 === 0) this.addLight(6);
      if (k === 'ankh' && proc % 5 === 0 && !fullAnkh) this.chargeWall(1);
      if (k === 'moth' && proc % 4 === 0) this.rainCount += 12;
      if (k === 'surftip' && proc % 3 === 0) this.mage += 2;
      if (k === 'sprig' && proc % 5 === 0) {
        if (this.hp >= this.maxHP) this.rainCount += 16;
        else this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.04);
      }
      if (k === 'sundial' && proc % 4 === 0) this.addLight(8);
      if (k === 'umbra' && proc % 5 === 0) this.rainCount += 8;
      if (k === 'squall' && proc % 4 === 0) this.skill = Math.max(0, this.skill - 0.5);
      if (k === 'dragonfire' && proc % 5 === 0) this.hp = Math.min(this.maxHP, this.hp + 0.03 * this.maxHP);
      if (k === 'shamshir' && proc % 4 === 0) this.chargeWall(1);
      if (k === 'orbit' && proc % 5 === 0) this.addLight(6);
      if (this.spirits) this.foxFire(this.spirits-- % 2 ? 1 : -1, strength);
      if (k === 'bell' && proc % 4 === 0) this.addLight(5);
      if (k === 'kitsune' && proc % 3 === 0) {
        this.foxFire(1, strength);
        this.foxFire(-1, strength);
      }
      if (k === 'daystar' && proc % 5 === 0) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.02);
      if (this.forge > 0 && ++this.meteors % 3 === 0) this.meteor();
      if (k === 'comet' && proc % 5 === 0) this.addLight(6);
      if (k === 'jade' && proc % 4 === 0)
        for (const side of [-1, 1]) {
          const u = this.choose(side * 0.72);
          if (u) this.fire(u, strength * 0.64, 'sickle', '#aaffb0', 'sky', 0.86 * side - this.x);
        }
      if (k === 'stag' && proc % 6 === 0) {
        this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.02);
        this.addLight(5);
      }
      if (k === 'folio' && proc % 5 === 0) this.rainCount += 8;
      if (k === 'wing' && proc % 3 === 0) {
        for (const side of [-1, 1]) {
          const u = this.choose(side * 0.78);
          if (u) this.fire(u, strength * 0.54, 'bounce', '#ffd268', 'sky', side * 0.8);
        }
      }
      if (k === 'sabre' && proc % 5 === 0)
        for (const side of [-1, 1]) {
          const u = this.choose(side * 0.65);
          if (u) this.fire(u, strength * 0.58, 'bow', '#b6dfff', 'sky', side * 0.8);
        }
      if (k === 'glaive' && proc % 4 === 0)
        for (const side of [-1, 1]) {
          const u = this.choose(side * 0.7);
          if (u) this.fire(u, strength * 0.62, 'chain', '#6fffc3', 'sky', side * 0.7);
        }
      if (this.rune === 1 && proc % 5 === 0) {
        this.hp = Math.min(this.maxHP, this.hp + 0.03 * this.maxHP);
        this.emit('rune', 1);
      }
      if (this.rune === 4 && proc % 6 === 0) {
        this.rainCount += 8;
        this.emit('rune', 4);
      }
      const fury = this.rune === 2 && proc % 4 === 0;
      if (fury) this.emit('rune', 2);
      if (this.rune === 6 && proc % 5 === 0) {
        const u = this.choose();
        if (u) {
          this.fire(u, strength * 0.76, 'chain', '#b1e5ff', 'sky');
          this.emit('rune', 6);
        }
      }
      if (this.engraving === 2 && proc % 6 === 0) this.skill = Math.max(0, this.skill - 0.5);
      if (this.relic === 19 && proc % 8 === 0) {
        const u = this.choose();
        if (u) this.fire(u, strength * 0.83, 'chain', '#c795ff', 'sky');
      }
      const counter = this.counter > 0;
      if (counter) this.counter--;
      const weaponScale =
        1 + (this.level.n > 1400 ? Math.max(this.weapon, this.startWeapon, this.minWeapon) : this.weapon) * 0.04;
      const damage =
        strength *
        (this.oath > 0 ? 1.4 : 1) *
        (this.resonance > 0 ? 1.35 : 1) *
        (this.rally > 0 ? 1.25 : 1) *
        ((k === 'corona' || k === 'sabre') && proc % 5 === 0 ? 2 : 1) *
        (this.sunGate > 0 && abs(this.x - this.sunX) <= 0.34 ? 1.5 : 1) *
        ((k === 'anvil' && proc % 4 === 0) || (k === 'dragonfire' && proc % 5 === 0) ? 3 : 1) *
        shipScale *
        paperScale *
        bloomScale *
        plumeScale *
        windScale *
        prismScale *
        coronaScale *
        carillonScale *
        chronosScale *
        emberScale *
        (wind && this.moving > 0 ? 2 : volta ? 3 : 1) *
        (swarm ? 2 : bloom || dreamblade ? 3 : 1) *
        (slash || moonwake ? 2 : fullChime ? 3 : 1) *
        (fullOrbit ? 3 : 1) *
        (k === 'icefall' && this.shield > 0 ? 2 : 1) *
        (fullAnkh ? 3 : 1) *
        (k === 'wyrm' && abs(this.x) >= 0.5 ? 2 : 1) *
        (k === 'fulgur' && this.moving > 0 ? 2 : 1) *
        (k === 'kiln' && proc % 4 === 0 ? 3 : 1) *
        (k === 'shamshir' && proc % 4 === 0 ? 3 : 1) *
        (k === 'orbit' && this.orbitBoost > 0 ? 2 : 1) *
        (k === 'daystar' && this.shield > 0 ? 2 : 1) *
        (k === 'jade' && this.moving > 0 ? 2 : 1) *
        (k === 'katana' && this.moving > 0 ? 1.35 : 1) *
        (this.feathers > 0 ? 1.4 : 1) *
        (k === 'amber' && this.shield > 0 ? 1.35 : 1) *
        (counter ? 1.6 : 1) *
        (k === 'lance' && proc % 3 === 0 ? 2 : 1) *
        weaponScale *
        (fury ? 1.65 : 1) *
        (this.rage > 0 ? 1.55 : 1) *
        (k === 'bow' && this.volley % 4 === 3 ? 2 : 1);
      // Presentation follows the outgoing volley, before target-specific
      // bonuses. Never feed this derived multiplier back into combat.
      this.shotBoost = damage / (strength * weaponScale);
      this.charge();
      this.volley++;
      for (let j = 0; j < total; j++) {
        const s = total === 1 ? 0 : j / (total - 1) - 0.5;
        const u = this.choose(s * (volley > 2 ? 1.65 : 0.8));
        if (!u) break;
        const aimed = abs(this.x - u.x) < 0.32;
        if (this.reflection > 0 && this.x * this.anchorX <= 0 && abs(this.x - this.anchorX) > 0.05)
          this.fire(u, (damage / total) * 0.7, 'prism', '#de99ff', 'echo', this.anchorX - this.x);
        if (this.mirror > 0) this.fire(u, (damage / total) * 0.72, 'ice', '#84ebff', 'sky', -s * 0.52);
        this.fire(
          u,
          (damage / total) *
            (aimed && (k === 'ivy' || k === 'stag' || k === 'wisteria') ? 2 : 1) *
            (aimed ? (this.engraving === 1 ? 1.27 * 1.2 : 1.27) * (this.focus > 0 ? 2 : 1) : 0.92),
          k,
          w[5],
          'hero',
          s * 0.52,
        );
      }
      this.emit('shot', k);
      this.shot +=
        1 /
        (speed *
          this.rate *
          this.haste *
          (this.tailwind > 0 ? 1.5 : 1) *
          (this.growth > 0 ? 1.3 : 1) *
          (this.grove > 0 && abs(this.x - this.rootX) <= 0.34 ? 1.45 : 1) *
          (this.monsoon > 0 ? 1.25 : 1) *
          (this.overdrive > 0 ? 1.5 : 1) *
          (this.frenzy > 0 ? 2 : 1));
    }
    strike(p) {
      let u = p.u;
      u.incoming = Math.max(0, (u.incoming || 0) - p.d);
      if (u.hp <= 0) {
        u = this.choose();
        if (!u) return;
      }
      // Resolve the target multiplier before this hit consumes a crystal
      // or applies frost. Rendering and sound share this exact result.
      const k = p.kind;
      const weakness =
        (k === 'hoarfrost' && u.freeze > 0) || (k === 'umbra' && u.hp < u.max * 0.5)
          ? 3
          : (k === 'asp' || k === 'cinder') && u.dot > 0
            ? 2
            : k === 'reef' && u.frost > 0
              ? 2
              : k === 'iceaxe' && u.frost > 0
                ? 3
                : k === 'kitsune' && u.dot > 0
                  ? 2
                  : k === 'chrono' && u.freeze > 0
                    ? 2
                    : k === 'magma' && u.dot > 0
                      ? 3
                      : k === 'brine' && u.frost > 0
                        ? 2
                        : k === 'raven' && u.hp < u.max * 0.5
                          ? 3
                          : k === 'ember' && u.type === 1
                            ? 3
                            : k === 'luna' && u.frost > 0
                              ? 2
                              : k === 'anchor' && u.type === 1
                                ? 2
                                : k === 'wing' && (u.type === 2 || u.type === 3)
                                  ? 3
                                  : k === 'prism' && u.crystal
                                    ? 3
                                    : k === 'glacier' && u.frost > 0
                                      ? 3
                                      : k === 'fan' && u.dot > 0
                                        ? 2
                                        : k === 'reaper' && u.hp <= u.max * 0.35
                                          ? 4
                                          : k === 'cleaver' && u.hp <= u.max * 0.5
                                            ? 3
                                            : 1;
      const d = p.d * weakness;
      if (k === 'foxfire' || k === 'iceaxe' || p.toll) this.solsticeHit(u, p, d);
      if (k === 'shamshir' || p.whirl) this.celestialHit(u, p, d);
      if (p.flood && !u.boss) {
        u.frost = 1.6;
        u.x = clamp(u.x * 1.35, -0.93, 0.93);
      }
      if (p.scorch && (k === 'sunfire' || k === 'magma' || k === 'caldera')) {
        u.dot += 0.36 * d;
        u.burn = 2;
        if (!u.boss) u.freeze = Math.max(u.freeze, 0.6);
      }
      if (p.honey && !u.boss) u.freeze = Math.max(u.freeze, 1);
      if (p.bind && !u.boss) u.freeze = Math.max(u.freeze, 1);
      if (p.lunar) u.frost = 2;
      if (k === 'prism') u.crystal = !u.crystal;
      if (p.hook && !u.boss) u.y = Math.max(0.02, u.y - 0.09);
      if (k === 'glacier') u.frost = 1.6;
      if (p.shrapnel && !u.boss) u.freeze = 0.55;
      if (k === 'briar') {
        u.dot += d * 0.42;
        u.burn = 2;
      }
      if (k === 'fan') {
        u.dot += 0.36 * d;
        u.burn = 2;
      }
      if (p.surge && !u.boss) {
        u.frost = 2;
        u.x = clamp(u.x * 1.25, -0.93, 0.93);
      }
      if (k === 'khopesh' && !u.boss) u.x *= 0.6;
      if (k === 'tempest' && !u.boss) u.freeze = 0.4;
      if (k === 'corona') {
        u.dot += 0.46 * d;
        u.burn = 2;
      }
      if (k === 'thorn') {
        u.dot += d * 0.6;
        u.burn = 1.5;
      }
      if (k === 'mortar' && !u.boss) u.y = Math.max(0.035, u.y - 0.075);
      if (k === 'sickle') {
        if (u.frost > 0) this.damage(u, d, k);
        u.frost = 1.3;
      }
      if (k === 'halo') this.hp = Math.min(this.maxHP, this.hp + 0.21);
      if (k === 'tide' && !u.boss) {
        u.y = Math.max(0.035, u.y - 0.035);
        u.frost = 1.2;
      }
      if (p.aurora) this.auroraHit(u, p.aurora, d);
      if (p.blossom || p.crush || k === 'dragonfire') this.dragonHit(u, p, d);
      if (k === 'nova') u.marks = ((u.marks || 0) + 1) % 3;
      if (k === 'madrepore' && !u.boss) u.x *= 0.8;
      const finishing = (k === 'madrepore' && abs(u.x) <= 0.3) || (k === 'fang' && u.hp < u.max * 0.4)
        ? 2 : k === 'nova' && !u.marks ? 2.5 : 1;
      this.damage(u, d * finishing, k);
      if (this.emit !== silent) this.emit('impact', { u, p, bonus: weakness * finishing });
      if (k === 'venom' || k === 'flame' || k === 'sun') {
        u.dot += d * 0.42;
        u.burn = 2.15;
        if (k === 'flame') this.hp = Math.min(this.maxHP, this.hp + 0.16);
      }
      if ((k === 'bow' || k === 'venom' || k === 'sun') && this.level.n <= 1000) return;
      if (k === 'moon') this.damage(u, d * 0.42, k);
      if (k === 'ice') u.frost = 2;
      if (k === 'stun' && !u.boss) u.freeze = 0.75;
      const chain =
        (k === 'skyfoil' && p.gale) ||
        k === 'crescent' ||
        k === 'volta' ||
        k === 'dreamblade' ||
        k === 'moonwake' ||
        k === 'orrery' ||
        k === 'wyrm' ||
        k === 'fulgur' ||
        k === 'asp' ||
        k === 'squall' ||
        k === 'orbit' ||
        k === 'chakram' ||
        k === 'daystar' ||
        k === 'bell' ||
        k === 'comet' ||
        k === 'raven' ||
        k === 'folio' ||
        p.arc ||
        k === 'briar' ||
        k === 'tempest' ||
        k === 'halo' ||
        k === 'chain' ||
        k === 'bounce' ||
        k === 'moon';
      const carillon = k === 'apiary' || k === 'icehook' || k === 'rubyaxe' || k === 'ghostedge';
      const corona = k === 'petalblade' || k === 'gearbow' || k === 'mycoscythe' || k === 'sunlance';
      const glass = k === 'lotusfork' || k === 'nightfang' || k === 'leafbow' || k === 'glassmaul';
      const sky = k === 'seaedge' || k === 'forgeaxe' || k === 'moonrod' || k === 'skyarc';
      const plume = k === 'sandblade' || k === 'oasis' || k === 'starstaff' || k === 'sunwing';
      const bloom = k === 'amberaxe' || k === 'gardenbow' || k === 'icefang' || k === 'oakstaff';
      const paper = k === 'silkfan' || k === 'bamboolance' || k === 'lunaring' || k === 'kingsbow';
      const ship = k === 'airgun' || k === 'moorhook' || k === 'arcprong' || k === 'starwheel';
      let left = ship
        ? 34
        : paper
          ? 33
          : bloom
            ? 32
            : plume
              ? 31
              : sky
                ? 30
                : glass
                  ? 29
                  : corona
                    ? 28
                    : carillon
                      ? 27
                      : k === 'skyfoil' || k === 'maple' || k === 'mothlight' || k === 'timehammer'
                        ? 26
                        : k === 'crescent'
                          ? 25
                          : k === 'nacre' || k === 'sunfire' || k === 'oakbow'
                            ? 24
                            : k === 'volta'
                              ? 24
                              : k === 'zephyr' || k === 'caldera' || k === 'daybreak'
                                ? 23
                                : k === 'dreamblade'
                                  ? 23
                                  : k === 'lotus' || k === 'cog' || k === 'wingbow'
                                    ? 22
                                    : k === 'moonwake'
                                      ? 22
                                      : k === 'cutlass' || k === 'brass' || k === 'madrepore'
                                        ? 21
                                        : k === 'orrery'
                                          ? 21
                                          : k === 'icefall' || k === 'falcon' || k === 'cinder'
                                            ? 20
                                            : k === 'wyrm'
                                              ? 20
                                              : k === 'crane' || k === 'ankh' || k === 'moth'
                                                ? 19
                                                : k === 'fulgur'
                                                  ? 19
                                                  : k === 'surftip' || k === 'sprig' || k === 'kiln'
                                                    ? 18
                                                    : k === 'asp'
                                                      ? 18
                                                      : k === 'hoarfrost' || k === 'sundial' || k === 'umbra'
                                                        ? 17
                                                        : k === 'squall'
                                                          ? 17
                                                          : k === 'wisteria' ||
                                                              k === 'anvil' ||
                                                              k === 'dragonfire'
                                                            ? 16
                                                            : k === 'orbit'
                                                              ? 16
                                                              : k === 'chakram'
                                                                ? 15
                                                                : k === 'reef' || k === 'shamshir'
                                                                  ? 14
                                                                  : k === 'daystar'
                                                                    ? 14
                                                                    : k === 'bell' ||
                                                                        k === 'iceaxe' ||
                                                                        k === 'kitsune'
                                                                      ? 13
                                                                      : k === 'comet'
                                                                        ? 13
                                                                        : k === 'raven' || p.flood || p.honey
                                                                          ? 12
                                                                          : k === 'folio'
                                                                            ? 10
                                                                            : p.lunar || p.scorch
                                                                              ? 12
                                                                              : p.arc
                                                                                ? 12
                                                                                : p.shrapnel
                                                                                  ? 14
                                                                                  : k === 'briar'
                                                                                    ? 9
                                                                                    : k === 'sabre'
                                                                                      ? 11
                                                                                      : k === 'tempest'
                                                                                        ? 8
                                                                                        : k === 'cleaver'
                                                                                          ? 11
                                                                                          : k === 'corona'
                                                                                            ? 10
                                                                                            : k === 'mortar'
                                                                                              ? 12
                                                                                              : k === 'halo'
                                                                                                ? 5
                                                                                                : k ===
                                                                                                    'chain'
                                                                                                  ? this.level
                                                                                                      .n >
                                                                                                    3800
                                                                                                    ? 8
                                                                                                    : 4
                                                                                                  : k ===
                                                                                                      'pierce'
                                                                                                    ? 6
                                                                                                    : chain
                                                                                                      ? this
                                                                                                          .level
                                                                                                          .n >
                                                                                                        1400
                                                                                                        ? 5
                                                                                                        : 2
                                                                                                      : 8;
      const support = this.weapon < this.supportBefore;
      if (support) left = Math.max(this.supportTargets, left);
      const radius2 =
        (this.level.n > 12200
          ? 1.21
          : this.level.n > 11800 || ship
            ? 1.18
            : this.level.n > 11400 || paper
              ? 1.15
              : this.level.n > 11000 || bloom
                ? 1.12
                : this.level.n > 10600 || plume
                  ? 1.09
                  : this.level.n > 10200 || sky
                    ? 1.06
                    : this.level.n > 9800 || glass
                      ? 1.03
                      : this.level.n > 9400 || corona
                        ? 1
                        : this.level.n > 9000 || carillon
                          ? 0.97
                          : this.level.n > 8600 ||
                              k === 'skyfoil' ||
                              k === 'maple' ||
                              k === 'mothlight' ||
                              k === 'timehammer'
                            ? 0.94
                            : this.level.n > 8200 ||
                                k === 'crescent' ||
                                k === 'nacre' ||
                                k === 'sunfire' ||
                                k === 'oakbow'
                              ? 0.91
                              : this.level.n > 7800 ||
                                  k === 'volta' ||
                                  k === 'zephyr' ||
                                  k === 'caldera' ||
                                  k === 'daybreak'
                                ? 0.88
                                : this.level.n > 7400 ||
                                    k === 'dreamblade' ||
                                    k === 'wingbow' ||
                                    k === 'lotus' ||
                                    k === 'cog'
                                  ? 0.85
                                  : this.level.n > 7000 ||
                                      k === 'moonwake' ||
                                      k === 'cutlass' ||
                                      k === 'brass' ||
                                      k === 'madrepore'
                                    ? 0.82
                                    : this.level.n > 6600 ||
                                        k === 'orrery' ||
                                        k === 'icefall' ||
                                        k === 'falcon' ||
                                        k === 'cinder'
                                      ? 0.79
                                      : this.level.n > 6200 ||
                                          k === 'wyrm' ||
                                          k === 'ankh' ||
                                          k === 'crane' ||
                                          k === 'moth'
                                        ? 0.76
                                        : this.level.n > 5800 ||
                                            k === 'surftip' ||
                                            k === 'sprig' ||
                                            k === 'kiln' ||
                                            k === 'fulgur'
                                          ? 0.73
                                          : this.level.n > 5400 ||
                                              k === 'asp' ||
                                              k === 'umbra' ||
                                              k === 'sundial' ||
                                              k === 'hoarfrost'
                                            ? 0.7
                                            : k === 'wisteria' || k === 'anvil' || k === 'dragonfire'
                                              ? 0.66
                                              : k === 'reef' || k === 'shamshir'
                                                ? 0.64
                                                : k === 'iceaxe' || k === 'kitsune'
                                                  ? 0.62
                                                  : support
                                                    ? 0.69
                                                    : chain
                                                      ? 0.65
                                                      : p.shrapnel
                                                        ? 0.61
                                                        : k === 'mortar'
                                                          ? 0.54
                                                          : k === 'rift'
                                                            ? 0.55
                                                            : 0.39) ** 2;
      let from = u;
      const group = this.units;
      // These weapons have no secondary status effects or per-target damage modifiers.
      const plain =
        ship ||
        paper ||
        bloom ||
        plume ||
        sky ||
        glass ||
        corona ||
        (carillon && !p.honey) ||
        k === 'skyfoil' ||
        k === 'maple' ||
        k === 'mothlight' ||
        k === 'timehammer' ||
        k === 'crescent' ||
        k === 'nacre' ||
        k === 'oakbow' ||
        k === 'volta' ||
        k === 'zephyr' ||
        k === 'dreamblade' ||
        k === 'wingbow' ||
        k === 'lotus' ||
        k === 'moonwake' ||
        k === 'cutlass' ||
        k === 'brass' ||
        k === 'orrery' ||
        k === 'falcon' ||
        k === 'bow' ||
        k === 'chain' ||
        k === 'halo' ||
        k === 'wyrm' ||
        k === 'ankh' ||
        k === 'sprig' ||
        k === 'fulgur' ||
        k === 'squall' ||
        k === 'umbra' ||
        k === 'orbit' ||
        k === 'glaive' ||
        k === 'bounce' ||
        k === 'blast';
      const plainDamage = d * 0.7;
      for (let j = 0; j < group.length; j++) {
        const v = group[j];
        if (v === u || v.hp <= 0) continue;
        if (k === 'pierce' && !support ? abs(v.x - u.x) > 0.17 || v.y > u.y : dist2(v, from) > radius2)
          continue;
        if (plain) {
          if (chain) {
            if (this.emit !== silent) this.emit('chain', { from, to: v, color: p.color, kind: p.kind });
            from = v;
          }
          this.damage(v, plainDamage, k);
          if (--left === 0) break;
          continue;
        }
        if (k === 'foxfire' || k === 'iceaxe' || p.toll) this.solsticeHit(v, p, d);
        if (p.aurora) this.auroraHit(v, p.aurora, d);
        if (p.blossom || p.crush || k === 'dragonfire') this.dragonHit(v, p, d);
        if (k === 'shamshir' || p.whirl) this.celestialHit(v, p, d);
        if (p.flood && !v.boss) {
          v.frost = 1.6;
          v.x = clamp(v.x * 1.35, -0.93, 0.93);
        }
        if (p.honey && !v.boss) v.freeze = Math.max(v.freeze, 1);
        if (p.lunar) v.frost = 2;
        if (p.scorch) {
          v.dot += 0.36 * d;
          v.burn = 2;
          if (!v.boss) v.freeze = Math.max(v.freeze, 0.6);
        }
        if (p.hook && !v.boss) v.y = Math.max(0.02, v.y - 0.07);
        if (k === 'cog' && p.bind && !v.boss) v.freeze = Math.max(v.freeze, 1);
        if (p.shrapnel && !v.boss) v.freeze = 0.55;
        if (k === 'glacier') v.frost = 1.6;
        if (k === 'briar') {
          v.dot += d * 0.24;
          v.burn = 2;
        }
        if (k === 'tide' && !v.boss) {
          v.y = Math.max(0.035, v.y - 0.018);
          v.frost = 0.8;
        }
        if (p.surge && !v.boss) {
          v.frost = 2;
          v.x = clamp(v.x * 1.15, -0.93, 0.93);
        }
        if (k === 'fan') {
          v.dot += 0.18 * d;
          v.burn = 2;
        }
        if (k === 'madrepore' && !v.boss) v.x *= 0.92;
        if (k === 'khopesh' && !v.boss) v.x *= 0.9;
        if (k === 'tempest' && !v.boss) v.freeze = 0.4;
        if (k === 'corona') {
          v.dot += 0.24 * d;
          v.burn = 2;
        }
        if (k === 'thorn' || k === 'sickle') v.frost = 1;
        if (k === 'mortar' && !v.boss) v.y = Math.max(0.035, v.y - 0.018);
        if (k === 'ice') v.frost = 2;
        if (k === 'stun' && !v.boss) v.freeze = 0.65;
        if (k === 'rift' && !v.boss) v.x += (u.x - v.x) * 0.5;
        if (chain) {
          if (this.emit !== silent) this.emit('chain', { from, to: v, color: p.color, kind: p.kind });
          from = v;
        }
        this.damage(
          v,
          d *
            (k === 'madrepore' && abs(v.x) <= 0.3
              ? 2
              : k === 'raven' && v.hp < v.max * 0.5
                ? 3
                : (k === 'brine' || k === 'luna') && v.frost > 0
                  ? 2
                  : k === 'ember' && v.type === 1
                    ? 3
                    : k === 'fang' && v.hp < v.max * 0.4
                      ? 2
                      : k === 'nova' && !u.marks
                        ? 1.6
                        : 1) *
            (k === 'ice' ? 0.43 : k === 'pierce' ? 0.9 : 0.7),
          k,
        );
        if (--left === 0) break;
      }
    }
    // The marker alternates sides on a fixed schedule. It never advances the loot RNG.
    signal(dt) {
      if (this.boss || this.time > this.level.seconds) {
        this.beacon = null;
        this.nextBeacon = Infinity;
        return;
      }
      if (!this.beacon) {
        const x = ((this.level.n + this.flashes++) % 2 ? 1 : -1) * 0.73;
        this.beacon = { x, life: 3.4 };
        this.emit('signal', x);
      }
      const fire = this.beacon;
      fire.life -= dt;
      // First second is a telegraph. Move to that edge to pick up the signal.
      if (fire.life <= 2.4 && abs(this.x - fire.x) < (this.engraving === 9 ? 0.34 : 0.17)) {
        if (++this.beacons % 2 === 1) this.eagle += 2;
        else {
          this.mage += 2;
          this.shield += 2;
        }
        if (this.engraving === 9) this.chargeWall(1);
        if (this.engraving === 10) this.monsoon = 8;
        if (this.relic === 30) this.hp = Math.min(this.maxHP, this.hp + 0.1 * this.maxHP);
        this.emit('beacon', this.beacons);
      } else if (fire.life > 0) return;
      this.beacon = null;
      this.nextBeacon += 11;
    }
    tempestSkills(dt) {
      if (this.monsoon > 0) this.monsoon -= dt;
      if (this.reflection > 0) this.reflection -= dt;
      if (this.eddy > 0) {
        this.eddy -= dt;
        if ((this.eddyTimer -= dt) <= 0) {
          this.eddyTimer = 1;
          const d = this.power() * 0.49;
          for (const u of this.units)
            if (u.hp > 0) {
              if (!u.boss) u.x += (this.anchorX - u.x) * 0.38;
              this.damage(u, d, 'skill');
            }
        }
      }
      if (this.dives && (this.diveTimer -= dt) <= 0) {
        let first;
        for (const u of this.units) if (u.hp > 0 && (!first || u.y > first.y)) first = u;
        if (first) {
          this.dives--;
          this.diveTimer = 0.86;
          const d = this.power() * 1.25;
          this.emit('dive', first);
          for (const u of this.units) if (abs(u.x - first.x) < 0.31) this.damage(u, d, 'skill');
        }
      }
      if (this.thunder > 0) {
        this.thunder -= dt;
        if (this.arcs > 0 && this.x * this.bank <= -0.51) {
          this.bank *= -1;
          this.arcs--;
          this.emit('thunder', this.x);
          const d = this.power() * 0.88;
          for (const u of this.units) {
            if (!u.boss) u.freeze = Math.max(u.freeze, 0.72);
            this.damage(u, d, 'skill');
          }
        }
      }
    }
    sendTide() {
      this.waves--;
      this.tideTimer = 2;
      this.surf = 0.96;
      for (const u of this.units)
        if (!u.boss && u.hp > 0) {
          u.y = Math.max(0.02, u.y - 0.23);
          u.frost = 1.6;
        }
      this.emit('surf');
    }
    chooseMark() {
      let best = null;
      for (const u of this.units) if (u.hp > 0 && (!best || u.hp > best.hp)) best = u;
      this.marked = best;
    }
    // A missed star costs nothing. Time outside the moving ring drains progress.
    // The pair is an optional shortcut across the bridge, offset from the moving star.
    canDrum() {
      return this.version >= 20 && this.drumLife > 0 && !this.boss && this.status === 'battle';
    }
    inTime() {
      return this.canDrum() && abs(1 - this.drumLife) <= this.beatWindow + 1e-8;
    }
    beatDrum() {
      if (!this.canDrum()) return false;
      this.onBeat = this.inTime();
      this.drumLife = 0;
      this.drumFlash = 0.5;
      this.beats++;
      this.rainCount += 12;
      if (this.relic === 87) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.12);
      if (this.onBeat) {
        this.perfectBeats++;
        this.mage += this.relic === 88 ? 7 : 3;
        this.shield += 2;
        if (this.engraving === 38) {
          this.plates++;
          this.addLight(25);
        }
      }
      this.emit(this.onBeat ? 'downbeat' : 'drum');
      return true;
    }
    canBombard() {
      return this.version >= 29 && this.airLife > 0 && this.status === 'battle';
    }
    finishFlight(fired) {
      this.airLife = 0;
      this.airFlash = 0.7;
      this.airFired = fired;
      this.orbitShots += 5;
      if (this.relic === 125) {
        this.shield += 4;
        this.eagle += 6;
      }
    }
    bombard() {
      if (!this.canBombard()) return false;
      this.finishFlight(true);
      this.airShots++;
      this.airHits = 0;
      if (this.relic === 124) this.skill = Math.max(0, this.skill - 3);
      if (this.engraving === 56) this.rainCount += 24;
      const damage = 8 * this.power();
      for (const u of this.units)
        if (u.hp > 0 && abs(this.airX - u.x) <= this.airRadius) {
          this.airHits++;
          this.damage(u, damage, 'skill');
        }
      this.emit('airStrike', this.airHits);
      return true;
    }
    flight(dt) {
      if (this.airLife === 0) {
        this.airDirection = this.airDirection ? -this.airDirection : this.level.n % 2 ? 1 : -1;
        this.airLife = 4;
        this.nextFlight = this.time + 24;
        this.airX = -0.86 * this.airDirection;
        this.emit('arrival');
        return;
      }
      this.airLife = Math.max(0, this.airLife - dt);
      this.airX = this.airDirection * (0.86 - 0.43 * this.airLife);
      if (this.airLife > 1e-8) return;
      this.finishFlight(false);
      this.cargo++;
      const amount = 3 + (this.engraving === 56 ? 3 : 0) + (this.relic === 123 ? 3 : 0);
      this.plates += amount;
      if (this.relic === 123) this.hp = Math.min(this.maxHP, this.hp + 0.05 * this.maxHP);
      this.emit('cargo', amount);
    }
    orbitX() {
      return [0.18, 0.47, 0.74, 0.47, 0.18, 0.47][this.spellHits % 6];
    }
    skySkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      if ((this.spellLife -= dt) < 1e-8) this.spellLife = 0;
      if ((this.spellTick -= dt) > 1e-8) return;
      const h = this.hero,
        p = this.power();
      this.spellTick += h === 117 ? 2 : 1;
      this.spellFlash = 0.62;
      if (h === 116) {
        const cross = this.sigilX * this.x < 0;
        this.sigilWidth = this.sigilX;
        if (cross) this.sigilBonus++;
        for (const u of this.units)
          if (u.hp > 0) {
            const hits = Number(abs(u.x - this.x) <= 0.3) + Number(cross && abs(u.x - this.sigilX) <= 0.3);
            if (hits) this.damage(u, hits * 4 * p, 'skill');
          }
        this.sigilX = this.x;
      } else if (h === 117) {
        if (abs(this.sigilX - this.x) >= 0.86) {
          this.plates += 3;
          this.sigilBonus++;
        }
        this.sigilWidth = this.x;
        for (const u of this.units)
          if (u.hp > 0) {
            const hits = Number(abs(u.x - this.x) <= 0.32) + Number(abs(u.x - this.sigilX) <= 0.32);
            if (hits) this.damage(u, hits * 5 * p, 'skill');
          }
      } else if (h === 118) {
        let count = 0;
        this.sigilX = this.x;
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.x) <= 0.33) {
            count++;
            this.damage(u, 4 * p, 'skill');
          }
        this.sigilWidth = count;
        if (count >= 6) {
          this.sigilBonus++;
          for (const u of this.units) if (u.hp > 0) this.damage(u, 2 * p, 'skill');
        }
      } else {
        this.sigilWidth = this.orbitX();
        const boosted = abs(abs(this.x) - this.sigilWidth) <= 0.23;
        if (boosted) {
          this.sigilBonus++;
          this.rainCount += 4;
        }
        for (const u of this.units)
          if (u.hp > 0 && abs(abs(u.x) - this.sigilWidth) <= 0.27)
            this.damage(u, (boosted ? 7 : 4) * p, 'skill');
      }
      this.spellHits++;
      this.emit('skyCast', h);
    }
    // Each crossing pays once. An expired chain leaves its individual rewards intact.
    guideCrane(dt) {
      if (this.craneLife <= 0) {
        this.nextCrane = this.time + 22;
        this.craneSide = this.craneSide ? -this.craneSide : this.level.n % 2 ? 1 : -1;
        this.craneX = 0.6 * this.craneSide;
        this.craneLife = this.craneDuration;
        this.craneStep = 0;
      }
      if (abs(this.craneX - this.x) <= 0.21) {
        this.craneStep++;
        this.marks++;
        this.rainCount += 4;
        this.fireArrows += 4;
        if (this.engraving === 54) this.plates += 2;
        if (this.relic === 119) this.hp = Math.min(this.maxHP, this.hp + 0.04 * this.maxHP);
        if (this.relic === 120) this.skill = Math.max(0, this.skill - 2);
        this.craneFlash = 0.5;
        if (this.craneStep === 3) {
          this.craneLife = 0;
          this.flocks++;
          if (this.relic === 121) {
            this.shield += 6;
            this.mage += 8;
          }
          if (this.engraving === 54) this.rainCount += 30;
          const strength = 6 * this.power();
          for (const u of this.units) if (u.hp > 0) this.damage(u, strength, 'skill');
          this.emit('flock');
          return;
        }
        this.craneX = this.craneStep === 1 ? 0 : -0.6 * this.craneSide;
        this.emit('paper', this.craneStep);
      }
      if ((this.craneLife -= dt) < 1e-8) this.craneLife = 0;
    }
    paperSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      if ((this.spellLife -= dt) < 1e-8) this.spellLife = 0;
      if ((this.spellTick -= dt) > 1e-8) return;
      const h = this.hero,
        p = this.power();
      this.spellTick += h % 2 ? 2 : 1;
      this.spellFlash = 0.62;
      this.spellHits++;
      if (h === 112) {
        const wide = abs(this.x - this.sigilX) >= 0.42;
        this.sigilWidth = wide ? 0.68 : 0.34;
        this.sigilX = this.x;
        if (wide) this.sigilBonus++;
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.x) < this.sigilWidth) this.damage(u, (wide ? 6 : 3) * p, 'skill');
      } else if (h === 113) {
        const lane = (x) => (x < -0.3 ? 1 : x > 0.3 ? 4 : 2);
        const bit = lane(this.x);
        if (!(this.bambooMask & bit)) {
          this.bambooMask |= bit;
          this.plates += 2;
          this.sigilBonus++;
        }
        for (const u of this.units)
          if (u.hp > 0 && this.bambooMask & lane(u.x)) this.damage(u, 5 * p, 'skill');
      } else if (h === 114) {
        const inner = this.spellHits % 2 === 1;
        if (abs(this.x) < 0.33 === inner) {
          this.sigilBonus++;
          this.rainCount += 6;
        }
        for (const u of this.units) if (u.hp > 0 && abs(u.x) < 0.33 === inner) this.damage(u, 4 * p, 'skill');
      } else {
        const long = abs(this.x - this.sigilX) >= 0.84;
        const left = Math.min(this.x, this.sigilX) - 0.18,
          right = Math.max(this.x, this.sigilX) + 0.18;
        if (long) this.sigilBonus++;
        for (const u of this.units)
          if (u.hp > 0 && u.x >= left && u.x <= right) this.damage(u, (long ? 8 : 4) * p, 'skill');
      }
      this.emit('paperCast', h);
    }
    growSeed(dt) {
      if (this.seedLife <= 0) {
        this.nextSeed = this.time + 18;
        this.seedLife = 3.5;
        this.seedCharge = 0;
        this.seedX = this.x;
        this.planted = false;
      }
      if (!this.planted) {
        if (abs(this.x - this.seedX) > 0.055) {
          this.seedX = this.x;
          this.seedCharge = 0;
        } else if ((this.seedCharge += dt) + 1e-8 >= this.seedHold) {
          this.planted = true;
          this.emit('sprout');
        }
      } else if (abs(this.x - this.seedX) >= 0.38 - 1e-8) {
        this.seedFlash = 0.8;
        this.seedLife = 0;
        this.planted = false;
        this.awakenings++;
        this.oakShots = 8;
        this.slowUntil = Math.max(this.slowUntil, this.time + (this.engraving === 52 ? 5 : 3));
        if (this.engraving === 52) this.hp = Math.min(this.maxHP, this.hp + 0.12 * this.maxHP);
        if (this.relic === 115) this.skill = Math.max(0, this.skill - 4);
        if (this.relic === 116) this.plates += 2;
        if (this.relic === 117) {
          this.shield += 3;
          this.mage += 4;
        }
        const strength = 4 * this.power();
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.seedX) < 0.34) this.damage(u, strength, 'skill');
        this.emit('awaken');
        return;
      }
      if ((this.seedLife -= dt) < 1e-8) {
        this.seedLife = 0;
        this.planted = false;
      }
    }
    bloomSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife -= dt;
      if (this.spellLife < 1e-8) this.spellLife = 0;
      const h = this.hero,
        release = h === 111 && abs(this.x - this.sigilX) >= 0.5;
      if ((this.spellTick -= dt) > 1e-8 && !release) return;
      this.spellTick += h === 109 ? 2 : 1;
      this.spellFlash = 0.64;
      this.spellHits++;
      const power = this.power();
      if (h === 108) {
        const cross = this.sigilX * this.x < 0 && abs(this.x) > 0.2;
        if (abs(this.x) > 0.2) this.sigilX = this.x;
        if (cross) {
          this.sigilBonus++;
          this.rainCount += 8;
        }
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.x) < 0.38) this.damage(u, (cross ? 6 : 3) * power, 'skill');
      } else if (h === 109) {
        let near = 0;
        for (const u of this.units) if (u.hp > 0 && abs(u.x - this.sigilX) < 0.38) near++;
        this.sigilBonus = Math.min(10, near);
        this.hp = Math.min(this.maxHP, this.hp + 0.01 * this.sigilBonus * this.maxHP);
        for (const u of this.units)
          if (u.hp > 0) this.damage(u, (2 + 0.3 * this.sigilBonus) * power, 'skill');
      } else if (h === 110) {
        let double = false;
        for (const u of this.units)
          if (u.hp > 0) {
            const hits = Number(abs(u.x - this.x) < 0.28) + Number(abs(u.x + this.x) < 0.28);
            if (hits === 2) double = true;
            if (hits) this.damage(u, 2 * hits * power, 'skill');
          }
        if (double) {
          this.sigilBonus++;
          this.plates++;
        }
      } else {
        if (abs(this.x - this.sigilX) <= 0.22) this.sigilBonus++;
        if (release || !this.spellLife) {
          this.spellLife = 0;
          for (const u of this.units)
            if (u.hp > 0) this.damage(u, (4 + 2 * this.sigilBonus) * power, 'skill');
        }
      }
      this.emit('bloomCast', h);
    }
    // A held feather resolves at the centre or on timeout, never twice.
    // Reaching the sanctuary on the last tick still grants protection.
    flyPlume(dt) {
      if (this.carry > 0) {
        const ward = abs(this.x) <= 0.2;
        this.carry -= dt;
        if (!ward && this.carry > 1e-8) return;
        this.carry = 0;
        this.plumeFlash = 0.72;
        this.plumeWard = ward;
        this.wingShots = 6;
        if (ward) {
          this.wards++;
          this.shield += 3;
          this.mage += 3;
          if (this.relic === 111) this.hp = Math.min(this.maxHP, this.hp + 0.18 * this.maxHP);
        } else {
          this.flares++;
          const dmg = 3 * this.power();
          for (const u of this.units) if (u.hp > 0) this.damage(u, dmg, 'skill');
          if (this.relic === 112) this.rainCount += 24;
        }
        if (this.relic === 113) {
          this.eagle += 3;
          this.chargeWall(3);
        }
        if (this.engraving === 50) {
          this.addLight(20);
          this.chargeWall(1);
        }
        this.emit(ward ? 'plumeGuard' : 'plumeFire');
      } else {
        if (this.plumeLife <= 0) {
          this.nextPlume = this.time + 16;
          this.plumeLife = 2.4;
          this.plumeX = -this.plumeX;
        }
        if (abs(this.x - this.plumeX) <= 0.19) {
          this.plumeLife = 0;
          this.carry = this.plumeDelay;
          this.emit('plumeCatch');
        } else {
          this.plumeLife -= dt;
          if (this.plumeLife < 1e-8) this.plumeLife = 0;
        }
      }
    }
    plumeSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife -= dt;
      if (this.spellLife < 1e-8) this.spellLife = 0;
      if ((this.spellTick -= dt) > 1e-8) return;
      const h = this.hero,
        power = this.power(),
        n = ++this.spellHits;
      this.spellTick += h === 105 ? 2 : 1;
      this.spellFlash = 0.62;
      if (h === 104) {
        let diff = 0;
        for (const u of this.units) if (u.hp > 0) diff += u.x < 0 ? -1 : 1;
        this.scales = Math.sign(diff);
        if (!diff || diff < 0 === this.x < 0) {
          this.addLight(8);
          this.sigilBonus++;
        }
        for (const u of this.units)
          if (u.hp > 0 && (!diff || diff < 0 === u.x < 0)) this.damage(u, 3 * power, 'skill');
      } else if (h === 105) {
        const far = abs(this.x - this.sigilX) >= 0.5;
        if (far) {
          this.hp = Math.min(this.maxHP, this.hp + 0.08 * this.maxHP);
          this.sigilBonus++;
        }
        for (const u of this.units)
          if (u.hp > 0) {
            if (!u.boss) u.x += (this.sigilX - u.x) * 0.5;
            this.damage(u, (far ? 4 : 2) * power, 'skill');
          }
      } else if (h === 106) {
        if (n <= 3) this.constellation.push(this.x);
        else {
          this.sigilX = this.constellation[6 - n];
          const aligned = abs(this.x - this.sigilX) <= 0.31;
          if (aligned) this.sigilBonus++;
          for (const u of this.units)
            if (u.hp > 0 && abs(u.x - this.sigilX) <= 0.31)
              this.damage(u, (aligned ? 9 : 3) * power, 'skill');
        }
      } else {
        this.sigilX = this.x;
        let wings = 0;
        for (const u of this.units)
          if (u.hp > 0) {
            if (n < 6 && abs(u.x - this.sigilX) < 0.22) continue;
            wings |= u.x < this.sigilX ? 1 : 2;
            this.damage(u, power * (n === 6 ? 3 + this.sigilBonus : 1.5), 'skill');
          }
        if (n < 6 && wings === 3) this.sigilBonus++;
      }
      this.emit('plumeCast', h);
    }
    followWind(dt) {
      if (this.gustLife <= 0) {
        this.gustLife = 3;
        this.gustHeld = 0;
        this.gustDir = -this.gustDir;
        this.nextGust = this.time + 16;
        this.emit('galeReady', this.gustDir);
      }
      this.gustX = this.gustDir * (0.66 - 0.44 * this.gustLife);
      // Time inside accumulates. Dodging out of the stream cannot undo progress.
      if (abs(this.x - this.gustX) <= 0.19) this.gustHeld += Math.min(dt, this.gustLife);
      this.gustLife = Math.max(0, this.gustLife - dt);
      if (this.gustLife < 1e-8) this.gustLife = 0;
      if (this.gustHeld + 1e-8 < this.gustNeed) return;
      this.gusts++;
      this.gustLife = 0;
      this.tailwind = Math.max(this.tailwind, this.engraving === 48 ? 8 : 5);
      if (this.relic === 107) this.plates += 4;
      if (this.relic === 108) {
        this.mage += 4;
        this.hp = Math.min(this.maxHP, this.hp + 0.12 * this.maxHP);
      }
      this.emit('gale', this.tailwind);
    }
    galeSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if (this.spellLife < 1e-8) this.spellLife = 0;
      if ((this.spellTick -= dt) > 1e-8) return;
      const h = this.hero,
        power = this.power(),
        n = ++this.spellHits;
      this.spellTick += h === 101 ? 2 : 1;
      this.spellFlash = 0.52;
      if (h === 100) {
        const crossed = this.x < 0 !== this.sigilX < 0;
        if (crossed) {
          this.rainCount += 8;
          this.sigilBonus++;
        }
        this.sigilX = this.x;
        for (const u of this.units)
          if (u.hp > 0 && u.x < 0 === this.x < 0) this.damage(u, power * (crossed ? 4 : 2), 'skill');
      } else if (h === 101) {
        const width = 0.22 + 0.14 * n;
        if (abs(this.x - this.sigilX) <= width) {
          this.plates += 2;
          this.sigilBonus++;
        }
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.sigilX) <= width) this.damage(u, (2 + n) * power, 'skill');
      } else if (h === 102) {
        this.sigilX = [-0.58, 0, 0.58, 0.58, 0, -0.58][n - 1];
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.sigilX) <= 0.34) {
            if (!u.boss) u.freeze = Math.max(u.freeze, 1);
            this.damage(u, 4 * power, 'skill');
          }
      } else {
        this.sigilX = this.x;
        let hit = false;
        for (const u of this.units)
          if (u.hp > 0) {
            if (abs(u.x - this.sigilX) <= 0.33) hit = true;
            this.damage(u, power * (n === 6 ? 2 + this.sigilBonus : 1), 'skill');
          }
        if (n < 6 && hit) this.sigilBonus++;
      }
      this.emit('galeCast', h);
    }
    facetCount() {
      const m = this.facetMask;
      return (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
    }
    collectFacets(dt) {
      this.facetLife = Math.max(0, this.facetLife - dt);
      if (this.facetLife <= 0) return;
      const lane = Math.round(this.x / 0.64),
        bit = 1 << (lane + 1);
      if (this.facetMask & bit || abs(this.x - lane * 0.64) > 0.15) return;
      this.facetMask |= bit;
      this.collectedFacets++;
      if (lane === -1) this.plates += 2;
      else if (lane === 0) this.addLight(20);
      else this.rainCount += 30;
      if (this.relic === 103) this.eagle++;
      if (this.engraving === 46) this.chargeWall(1);
      this.emit('facet', lane);
      if (this.facetMask !== 7) return;
      this.spectra++;
      this.facetLife = 0;
      this.facetFlash = 0.72;
      if (this.relic === 104) this.hp = Math.min(this.maxHP, this.hp + 0.2 * this.maxHP);
      const pulse = this.power() * 3;
      for (const u of this.units) if (u.hp > 0) this.damage(u, pulse, 'skill');
      this.emit('spectrum', this.x);
    }
    glassSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if (this.spellLife < 1e-8) this.spellLife = 0;
      if ((this.spellTick -= dt) > 1e-8) return;
      const h = this.hero,
        power = this.power();
      this.spellHits++;
      this.spellTick += h === 96 || h === 99 ? 2 : 1;
      this.spellFlash = 0.55;
      if (h === 96) {
        if (abs(this.x - this.sigilX) >= 0.45) {
          this.hp = Math.min(this.maxHP, this.hp + 0.07 * this.maxHP);
          this.sigilBonus++;
        }
        this.sigilX = this.x;
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.x) <= 0.45) this.damage(u, 4 * power, 'skill');
      } else if (h === 97) {
        this.sigilX = this.x;
        for (const u of this.units)
          if (u.hp > 0) {
            const hits = Number(abs(u.x - this.x) <= 0.29) + Number(abs(u.x + this.x) <= 0.29);
            if (hits) this.damage(u, hits * 2 * power, 'skill');
          }
      } else if (h === 98) {
        let prey = null;
        for (const u of this.units) if (u.hp > 0 && (!prey || u.hp > prey.hp)) prey = u;
        if (!prey) {
          this.huntId = null;
          this.sigilBonus = 0;
          this.spellFlash = 0;
          return;
        }
        this.sigilBonus = prey.id === this.huntId ? this.sigilBonus + 1 : 1;
        this.huntId = prey.id;
        this.sigilX = prey.x;
        this.huntY = prey.y;
        this.damage(prey, 5 * power, 'skill');
        if (this.sigilBonus % 3 === 0) this.rainCount += 36;
      } else {
        this.shards.push(this.x);
        if (this.shards.length === 3) {
          for (const x of this.shards)
            for (const u of this.units)
              if (u.hp > 0 && abs(u.x - x) <= 0.4) this.damage(u, 5 * power, 'skill');
        }
      }
      this.emit('prismCast', h);
    }
    coronaSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if (this.spellLife < 1e-8) this.spellLife = 0;
      if ((this.spellTick -= dt) > 1e-8) return;
      const power = this.power(),
        h = this.hero;
      this.spellFlash = 0.5;
      this.spellHits++;
      if (h === 92) {
        this.spellTick += 1.5;
        const from = (this.slashStart = this.sigilX),
          to = (this.slashEnd = this.sigilX = this.x);
        const cross = from * to < 0;
        if (cross) this.sigilBonus++;
        const lo = Math.min(from, to) - 0.18,
          hi = Math.max(from, to) + 0.18;
        for (const u of this.units)
          if (u.hp > 0 && u.x >= lo && u.x <= hi) this.damage(u, power * (cross ? 5 : 2.5), 'skill');
        this.emit('petalArc', to);
      } else if (h === 93) {
        this.spellTick += 1;
        const near = abs(this.x - this.sigilX) <= 0.3;
        this.sigilBonus = near ? 0 : this.springCharge;
        this.springCharge = near ? this.springCharge + 1 : 0;
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.sigilX) <= 0.48)
            this.damage(u, power * 2 * (1 + this.sigilBonus), 'skill');
        this.emit('clockFire', this.sigilX);
      } else if (h === 94) {
        this.sigilX = this.x;
        this.spellTick += 2;
        let caught = false;
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.x) <= 0.42) {
            caught = true;
            if (!u.boss) u.freeze = Math.max(u.freeze, 1.2);
            this.damage(u, power * 3.5, 'skill');
          }
        if (caught) {
          this.hp = Math.min(this.maxHP, this.hp + 0.06 * this.maxHP);
          this.mage++;
          this.sigilBonus++;
        }
        this.emit('sporeNet', this.x);
      } else {
        this.spellTick += 1;
        this.slashStart = this.sigilX;
        const strength = power * (1 + 0.5 * this.sigilBonus);
        for (const u of this.units) if (u.hp > 0) this.damage(u, strength, 'skill');
        if (abs(this.x - this.sigilX) <= 0.24 && ++this.sigilBonus === 3) this.eagle += 3;
        this.sigilX = this.spellHits % 4 === 0 ? -0.54 : this.spellHits % 4 === 2 ? 0.54 : 0;
        this.emit('crownRay', this.slashStart);
      }
    }
    carillonSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if (this.spellLife < 1e-8) this.spellLife = 0;
      if ((this.spellTick -= dt) > 1e-8) return;
      const power = this.power(),
        h = this.hero;
      this.spellFlash = 0.5;
      this.spellHits++;
      if (h === 88) {
        this.spellTick += 1;
        const inside = abs(this.x - this.sigilX) <= 0.32;
        if (inside) {
          this.mage++;
          this.sigilBonus++;
        }
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.sigilX) <= 0.32) this.damage(u, power * (inside ? 2 : 4), 'skill');
        this.emit('hivePulse', this.sigilX);
      } else if (h === 89) {
        this.spellTick += 2;
        for (const u of this.units)
          if (u.hp > 0) {
            const frozen = u.freeze > 0;
            if (!u.boss) {
              u.x *= 0.35;
              u.freeze = Math.max(u.freeze, 1);
            }
            this.damage(u, power * (frozen ? 4.6 : 2.3), 'skill');
          }
        this.emit('icePull', 0);
      } else if (h === 90) {
        this.spellTick += 1.5;
        this.facets[this.spellHits - 1] = this.x;
        if (this.spellHits < 4) return;
        this.spellLife = 0;
        for (const u of this.units)
          if (u.hp > 0) {
            let hits = 0;
            for (const x of this.facets) if (abs(u.x - x) <= 0.29) hits++;
            if (hits) this.damage(u, power * hits * 3.2, 'skill');
          }
        this.emit('fracture', this.x);
      } else {
        this.spellTick += 1;
        const side = this.x < 0 ? 1 : -1;
        const doubled = this.salvoSide === -side;
        if (doubled) this.sigilBonus++;
        this.salvoSide = side;
        for (const u of this.units)
          if (u.hp > 0 && u.x * side >= 0) this.damage(u, power * (doubled ? 4 : 2), 'skill');
        this.emit('broadside', side * 0.5);
      }
    }
    chronosSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if (this.spellLife < 1e-8) this.spellLife = 0;
      const h = this.hero;
      if (h === 84) {
        this.glide += abs(this.x - this.lastWing);
        this.lastWing = this.x;
        if (this.glide < 0.84) return;
        this.glide -= 0.84;
      } else if ((this.spellTick -= dt) > 1e-8) return;
      const power = this.power();
      this.spellFlash = 0.45;
      this.spellHits++;
      if (h === 84) {
        if (this.spellHits === 6) this.spellLife = 0;
        this.eagle++;
        for (const u of this.units)
          if (u.hp > 0) {
            if (!u.boss) u.y = Math.max(0.035, u.y - 0.14);
            this.damage(u, power * 1.65, 'skill');
          }
        this.emit('gust');
      } else if (h === 85) {
        this.spellTick += 1.5;
        this.cutFrom = this.sigilX;
        this.cutTo = this.sigilX = this.x;
        const lo = Math.min(this.cutFrom, this.cutTo),
          hi = Math.max(this.cutFrom, this.cutTo);
        for (const u of this.units)
          if (u.hp > 0 && u.x >= lo - 0.21 && u.x <= hi + 0.21)
            this.damage(u, power * (1.8 + (hi - lo) * 2), 'skill');
        this.emit('mapleCut');
      } else if (h === 86) {
        this.spellTick += 1;
        let hits = 0;
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.x) <= 0.42) {
            this.damage(u, power * 2.7, 'skill');
            hits++;
          }
        if (hits >= 3) {
          this.sigilBonus++;
          this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.04);
        }
        this.emit('swarm');
      } else {
        this.spellLife = 0;
        this.sigilBonus = Number(this.hp >= this.hourHP);
        this.hp = Math.max(this.hourHP, this.hp);
        for (const u of this.units)
          if (u.hp > 0) this.damage(u, power * (this.sigilBonus ? 9 : 4.5), 'skill');
        this.emit('turnGlass');
      }
    }
    emberSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if ((this.spellTick -= dt) > 1e-8) return;
      const h = this.hero,
        power = this.power();
      this.spellTick += h === 81 ? 1.5 : h === 83 ? 2 : 1;
      this.spellFlash = 0.42;
      this.spellHits++;
      if (h === 80) {
        for (const u of this.units)
          if (u.hp > 0) {
            if (!u.boss) u.x += clamp(this.sigilX - u.x, -0.24, 0.24);
            const entangled = abs(u.x - this.sigilX) <= 0.32;
            if (entangled && !u.boss) u.freeze = Math.max(u.freeze, 0.75);
            this.damage(u, power * (entangled ? 3 : 1), 'skill');
          }
      } else if (h === 81) {
        this.emberPower = this.x * this.spellDir >= 0.44 ? 1 : 0;
        if (this.emberPower) {
          this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.08);
          this.mage += 2;
          this.sigilBonus++;
          this.spellDir *= -1;
        }
        for (const u of this.units) if (u.hp > 0) this.damage(u, power * 1.95, 'skill');
      } else if (h === 82) {
        const split = abs(this.x - this.sigilX) >= 0.84;
        if (split) this.sigilBonus++;
        const middle = (this.x + this.sigilX) / 2;
        for (const u of this.units)
          if (u.hp > 0) {
            const hits =
              Number(abs(this.sigilX - u.x) <= 0.31) +
              Number(abs(this.x - u.x) <= 0.31) +
              Number(split && abs(middle - u.x) <= 0.31);
            if (hits) this.damage(u, power * 1.6 * hits, 'skill');
          }
      } else {
        const charge = (this.emberPower = this.plumes());
        this.sigilBonus += charge;
        this.emberKills = this.kills;
        this.hp = Math.min(this.maxHP, this.hp + charge * this.maxHP * 0.035);
        for (const u of this.units) if (u.hp > 0) this.damage(u, power * (2 + charge * 0.85), 'skill');
      }
    }
    plumes() {
      return Math.min(3, Math.floor((this.kills - this.emberKills) / 5));
    }
    holdSeal(dt) {
      const t = this.pact;
      if (this.boss || t.life < 1e-8) {
        this.pact = null;
        return;
      }
      const side = abs(this.x) < 0.31 ? 0 : Math.sign(this.x);
      if (side !== t.side) {
        t.held = 0;
        t.side = side;
      }
      if (side) t.held += Math.min(dt, t.life);
      t.life -= dt;
      if (t.held + 1e-8 < this.sealHold) {
        if (t.life < 1e-8) this.pact = null;
        return;
      }
      this.pact = null;
      this.sealSide = side;
      this.sealFlash = 0.55;
      if (this.engraving === 36) {
        this.eagle += 2;
        this.skill = Math.max(0, this.skill - 2);
      }
      if (side < 0) {
        this.assaults++;
        this.eagle += 3;
        this.rainCount += 18;
        if (this.relic === 83) {
          this.plates++;
          this.rainCount += 12;
        }
        this.emit('assault');
      } else {
        this.refuges++;
        this.shield += this.relic === 84 ? 4 : 2;
        this.hp = Math.min(this.maxHP, this.hp + this.maxHP * (this.relic === 84 ? 0.2 : 0.1));
        this.emit('refuge');
      }
    }
    spireSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      const h = this.hero;
      if (h === 79) {
        if (this.moving <= 0) this.stormCharge = Math.min(1, this.stormCharge + dt);
        if (this.spellLife > 0 && (this.moving <= 0 || this.stormCharge < 0.18)) return;
        if (this.stormCharge <= 0) return;
        const full = this.stormCharge >= 1 - 1e-8;
        if (full) this.sigilBonus++;
        const strike = this.power() * (full ? 3 : 1);
        for (const u of this.units) if (u.hp > 0) this.damage(u, strike, 'skill');
        this.stormCharge = 0;
        this.sigilX = this.x;
        this.spellFlash = 0.31;
        this.spellHits++;
        this.emit('discharge');
        return;
      }
      if ((this.spellTick -= dt) > 1e-8) return;
      const power = this.power();
      this.spellTick += h === 77 ? 2 : 1;
      this.spellHits++;
      this.spellFlash = 0.32;
      if (h === 76) {
        const tailwind = (this.x - this.spellOrigin) * this.spellDir >= 0.22;
        if (tailwind) this.sigilBonus++;
        for (const u of this.units)
          if (u.hp > 0) {
            if (tailwind && !u.boss) u.y = Math.max(0.035, u.y - 0.08);
            this.damage(u, power * (tailwind ? 2 : 1), 'skill');
          }
        this.spellDir *= -1;
        this.spellOrigin = this.x;
      } else if (h === 77) {
        const hot = this.volley - this.spellOrigin >= 3;
        if (hot) {
          this.sigilBonus++;
          this.plates++;
        }
        this.spellOrigin = this.volley;
        for (const u of this.units) if (u.hp > 0) this.damage(u, power * (hot ? 2.8 : 1.6), 'skill');
      } else {
        const ice = this.spikes;
        if (ice.length === 3) ice.shift();
        ice.push(this.x);
        for (const u of this.units)
          if (u.hp > 0) {
            let hits = 0;
            for (const x of ice) if (abs(u.x - x) <= 0.29) hits++;
            if (hits) {
              if (!u.boss) u.freeze = Math.max(u.freeze, 0.68);
              this.damage(u, power * (1.55 + 0.45 * (hits - 1)), 'skill');
            }
          }
      }
    }
    followThread(dt) {
      const t = this.thread;
      if (this.boss || t.life <= 0) {
        this.thread = null;
        return;
      }
      const gap = abs(this.x - t.x);
      if (!t.stretched && gap + 1e-8 >= this.threadReach) {
        t.stretched = true;
        this.threads++;
        this.rainCount += 12;
        this.emit('thread');
      } else if (t.stretched && gap <= 0.16) {
        this.thread = null;
        this.loops++;
        this.loopFlash = 0.65;
        this.loopX = t.x;
        this.shield += 2;
        this.addLight(20);
        if (this.engraving === 34) {
          this.chargeWall(2);
          this.hp = Math.min(this.maxHP, this.hp + 0.12 * this.maxHP);
        }
        if (this.relic === 79) this.skill = Math.max(0, this.skill - 3);
        this.emit('loop');
        return;
      }
      t.life -= dt;
      if (t.life <= 1e-8) this.thread = null;
    }
    dreamSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if ((this.spellTick -= dt) > 1e-8) return;
      const h = this.hero;
      const power = this.power();
      this.spellTick += h === 72 ? 1 : h === 75 ? 0.3 : 2;
      this.spellHits++;
      this.spellFlash = 0.28;
      if (h === 72) {
        const caught = this.x * this.sigilX >= 0.1;
        if (caught) this.sigilBonus++;
        this.sigilX = -this.sigilX;
        for (const u of this.units) if (u.hp > 0) this.damage(u, power * (caught ? 1.95 : 0.65), 'skill');
      } else if (h === 73) {
        for (const u of this.units)
          if (u.hp > 0) {
            const pos = this.memories.get(u);
            let distance = 0;
            if (pos) {
              distance = Math.max(0, u.y - pos[1]);
              u.x = pos[0];
              u.y = Math.min(u.y, pos[1]);
              this.sigilBonus++;
            }
            this.damage(u, power * (3 + distance * 9), 'skill');
          }
        this.memories.clear();
        this.emit('unwind');
      } else if (h === 74) {
        const inside = abs(this.x - this.sigilX) <= 0.27;
        if (inside) {
          this.sigilBonus++;
          this.hp = Math.min(this.maxHP, this.hp + 0.08 * this.maxHP);
        }
        for (const u of this.units) if (u.hp > 0) this.damage(u, power * (inside ? 1.55 : 3.1), 'skill');
      } else {
        for (const u of this.units)
          if (u.hp > 0) {
            const hits = Number(abs(this.x - u.x) <= 0.24) + Number(abs(this.x + u.x) <= 0.24);
            if (hits === 2) this.sigilBonus++;
            if (hits) this.damage(u, power * (hits === 2 ? 1.56 : 0.52), 'skill');
          }
      }
    }
    canTide() {
      return this.tideLife > 0 && this.status === 'battle' && !this.boss;
    }
    fullTide() {
      return this.canTide() && this.tideLife <= 2 - this.tideDelay + 1e-8;
    }
    tideShot() {
      if (!this.canTide()) return false;
      const full = (this.crest = this.fullTide());
      this.tideLife = 0;
      this.tideFlash = 0.78;
      this.surges++;
      if (this.relic === 75) this.shield += 3;
      if (full) {
        this.crests++;
        if (this.engraving === 32) {
          this.hp = Math.min(this.maxHP, this.hp + 0.1 * this.maxHP);
          this.addLight(20);
        }
      }
      const power = this.power() * (full ? 1.38 : 0.48);
      for (const u of this.units)
        if (u.hp > 0 && !u.boss) {
          if (!full) u.y = Math.max(0.035, u.y - 0.24);
          else u.frost = Math.max(u.frost, 1.6);
          this.damage(u, power, 'skill');
        }
      this.emit(full ? 'tide' : 'ebb');
      return true;
    }
    seaSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if ((this.spellTick -= dt) > 1e-8) return;
      const h = this.hero;
      const power = this.power();
      this.spellTick += h === 68 ? 0.35 : h === 69 ? 1 : h === 70 ? 0.4 : 1.4;
      this.spellHits++;
      this.spellFlash = 0.32;
      if (h === 68) {
        const taut = abs(this.x - this.sigilX) >= 0.48;
        if (taut) this.sigilBonus++;
        const lo = Math.min(this.x, this.sigilX) - 0.16,
          hi = Math.max(this.x, this.sigilX) + 0.16;
        for (const u of this.units)
          if (u.hp > 0 && u.x >= lo && u.x <= hi) {
            if (!u.boss && taut) u.x += (this.sigilX - u.x) * 0.22;
            this.damage(u, power * (taut ? 0.76 : 0.38), 'skill');
          }
      } else if (h === 70) {
        if (this.spellHits % 5 === 0 && this.coral.length < 3) this.coral.push(this.x);
        for (const u of this.units)
          if (u.hp > 0) {
            let hits = 0;
            for (const x of this.coral) if (abs(u.x - x) <= 0.29) hits++;
            if (hits) {
              if (!u.boss) u.frost = Math.max(u.frost, 0.8);
              this.damage(u, hits * power * 0.52, 'skill');
            }
          }
      } else {
        const strong = h === 69 ? this.bellEcho : abs(this.x) <= 0.2;
        if (strong) {
          this.sigilBonus++;
          if (h === 71) this.skill = Math.max(0, this.skill - 1);
        }
        this.bellEcho = false;
        const damage = power * (strong ? 3 : 1) * (h === 69 ? 0.72 : 0.85);
        for (const u of this.units) if (u.hp > 0) this.damage(u, damage, 'skill');
      }
    }
    // A perch rewards a continuous hold, not a series of brief crossings.
    holdPerch(dt) {
      const a = this.perch;
      if (this.boss) {
        this.perch = null;
        return;
      }
      a.held = abs(this.x) <= this.perchWidth ? a.held + Math.min(dt, a.life) : 0;
      a.life -= dt;
      if (a.held + 1e-8 >= this.perchHold) {
        this.perch = null;
        this.soarFlash = 0.82;
        this.summons++;
        this.eagle += this.relic === 70 ? 3 : 1;
        this.rainCount += 14;
        if (this.engraving === 30) {
          this.chargeWall(1);
          this.hp = Math.min(this.maxHP, this.hp + 0.08 * this.maxHP);
        }
        this.emit('soar', this.summons);
      } else if (a.life <= 1e-8) this.perch = null;
    }
    meridianSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      if (!this.spellLife) {
        this.vortex = 0;
        return;
      }
      const h = this.hero;
      if (h === 66) {
        this.vortex = Math.max(0, this.vortex - dt);
        if (abs(this.x) >= 0.32 && this.danceSide !== Math.sign(this.x)) {
          if (this.danceSide) {
            this.vortex = 2;
            this.sigilBonus++;
          }
          this.danceSide = Math.sign(this.x);
        }
      }
      this.spellTick -= dt;
      if (this.spellTick > 1e-8) return;
      this.spellTick += h === 64 ? 0.7 : h === 65 ? 1 : h === 66 ? 0.4 : 1.5;
      if (h === 66 && this.vortex <= 0) return;
      this.spellFlash = 0.39;
      this.spellHits++;
      let power = this.power();
      if (h === 64) {
        this.previousX = this.sigilX;
        this.sigilX = this.x;
        const cross = this.previousX * this.x < 0 && Math.min(abs(this.x), abs(this.previousX)) >= 0.32;
        if (cross) this.sigilBonus++;
        power *= cross ? 1.52 : 0.76;
        const lo = Math.min(this.x, this.previousX) - 0.19,
          hi = Math.max(this.x, this.previousX) + 0.19;
        for (const u of this.units) if (u.hp > 0 && u.x >= lo && u.x <= hi) this.damage(u, power, 'skill');
      } else if (h === 65) {
        const strong = abs(abs(this.x) - 0.55) <= 0.21;
        if (strong) {
          this.shield += 1;
          this.sigilBonus++;
        }
        for (const u of this.units)
          if (u.hp > 0) {
            if (strong && !u.boss) u.freeze = Math.max(u.freeze, 0.75);
            if (abs(abs(u.x) - 0.55) <= 0.31) this.damage(u, power * 1.14, 'skill');
          }
      } else if (h === 66) {
        for (const u of this.units) if (u.hp > 0) this.damage(u, power * 0.46, 'skill');
      } else {
        this.previousX = this.sigilX;
        const strong = abs(this.x - this.sigilX) <= 0.23;
        if (strong) {
          this.addLight(25);
          this.sigilBonus++;
        }
        for (const u of this.units)
          if (u.hp > 0 && (strong || abs(u.x - this.sigilX) <= 0.35))
            this.damage(u, power * (strong ? 2.16 : 0.72), 'skill');
        this.sigilX = [-0.56, 0, 0.56, -0.56, 0.56][++this.orbitIndex] ?? 0;
      }
    }
    followLantern(dt) {
      if (this.boss || this.time > this.level.seconds) {
        this.lantern = null;
        this.nextLantern = Infinity;
        return;
      }
      const a = (this.lantern ??= { life: 1.75, pulse: 1, width: this.engraving === 27 ? 0.31 : 0.21 });
      a.life -= dt;
      if (a.life > 1e-8) return;
      if (abs(abs(this.x) - 0.56) <= a.width) {
        const both = this.engraving === 28 && a.pulse === 2,
          side = Math.sign(this.x);
        if (both || side < 0) this.shield += 2;
        if (both || side > 0) {
          this.addLight(20);
          this.rainCount += 10;
        }
        if (this.engraving === 27) this.shield += 1;
        if (this.relic === 66) this.eagle += 3;
        this.lanternFlash = 0.58;
        this.lanternSide = both ? 0 : side;
        this.lit++;
        this.emit('lantern', this.lanternSide);
      }
      if (a.pulse === 1) {
        a.pulse++;
        a.life = 1.75;
      } else {
        this.nextLantern += 16;
        this.lantern = null;
      }
    }
    jadeSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      const h = this.hero;
      let strength;
      if (h === 63) {
        if (this.moving > 0) {
          this.focusTime += dt;
          this.rings = Math.min(5, Math.floor(this.focusTime * 4 + 1e-8));
          if (this.spellLife > 1e-8) return;
        }
        this.focusTime = 0;
        if (!this.rings) return;
        strength = this.rings * 0.44;
        this.sigilBonus = this.rings;
        this.rings = 0;
        this.spellFlash = 0.62;
      } else {
        if (h === 61) this.focusTime = this.moving > 0 ? 0 : Math.min(1, this.focusTime + dt);
        this.spellTick -= dt;
        if (this.spellTick > 1e-8 || this.spellLife < 1e-8) return;
        this.spellTick += h === 60 ? 0.5 : 1;
        this.spellFlash = 0.46;
        if (h === 60) strength = 0.47;
        else if (h === 61) {
          this.sigilX = this.x;
          this.sigilWidth = 0.2 + 0.45 * this.focusTime;
          strength = 0.52 * (1 + 2 * this.focusTime);
        } else {
          // The swarm homes in on the position sampled one second earlier.
          if (this.spellHits % 2) {
            this.sigilX = this.x;
            this.spellHits++;
            this.spellFlash = 0;
            return;
          }
          if (abs(this.x - this.sigilX) > 0.22) {
            this.spellHits++;
            this.spellFlash = 0;
            return;
          }
          this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.06);
          this.sigilBonus++;
          strength = 1.3;
        }
      }
      this.spellHits++;
      const power = this.power() * strength;
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        if (h === 61 && abs(u.x - this.sigilX) > this.sigilWidth) continue;
        const hits = h === 60 ? Number(abs(u.x - this.x) <= 0.23) + Number(abs(u.x + this.x) <= 0.23) : 1;
        if (hits) this.damage(u, power * hits, 'skill');
      }
    }
    followPearl(dt) {
      if (this.boss || this.time > this.level.seconds) {
        this.pearl = null;
        this.nextPearl = Infinity;
        return;
      }
      if (!this.pearl) {
        const x = (this.pearlIndex++ % 2 === 0 ? -1 : 1) * 0.62;
        this.pearl = { x, second: false, life: 2.4, max: 2.4 };
      }
      const p = this.pearl;
      p.life -= dt;
      if (p.life > 0) {
        if (abs(this.x - p.x) > 0.18) return;
        this.pearlFlash = 0.46;
        this.pearlX = p.x;
        if (!p.second) {
          p.x = -p.x;
          p.second = true;
          p.max = p.life = this.engraving === 25 ? 4.1 : 2.1;
          this.emit('pearl', 1);
          return;
        }
        this.pearls++;
        this.shield += this.engraving === 25 ? 5 : 2;
        this.addLight(25);
        if (this.engraving === 26) {
          this.mage += 5;
          this.chargeWall(3);
        }
        if (this.relic === 62) this.eagle += 4;
        this.emit('pearl', 2);
      }
      this.nextPearl += 16;
      this.pearl = null;
    }
    citadelSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      const h = this.hero;
      if (h === 57) this.embers[4 + Math.round(this.x * 4.5)] = this.time + 2;
      if (h === 59 && abs(this.x) >= 0.5 && Math.sign(this.x) !== this.boltSide) {
        if (this.boltSide) {
          this.addLight(10);
          this.sigilBonus++;
        }
        this.boltSide = Math.sign(this.x);
      }
      this.spellTick -= dt;
      if (this.spellTick > 1e-8 || this.spellLife < 1e-8) return;
      this.spellTick += h === 56 ? 2 : h === 58 ? 1 : 0.5;
      this.spellHits++;
      this.spellFlash = h === 56 ? 0.94 : 0.43;
      if (h === 58) {
        if (abs(abs(this.x) - 0.56) > 0.21) return;
        this.sigilX = this.x > 0 ? -0.56 : 0.56;
        this.hp = Math.min(this.maxHP, this.hp + 0.04 * this.maxHP);
        this.sigilBonus++;
      }
      const power = this.power() * (h === 56 ? 0.77 : h === 58 ? 0.92 : 0.48);
      let hit = false;
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        if (h === 56) {
          if (!u.boss) u.y = Math.max(0.02, u.y - 0.14);
        } else if (h === 57) {
          if (!(this.embers[4 + clamp(Math.round(u.x * 4.5), -4, 4)] > this.time)) continue;
          u.dot += power * 0.22;
          u.burn = 2;
        } else if (h === 58) {
          if (abs(u.x - this.sigilX) > 0.34) continue;
          if (!u.boss) u.freeze = Math.max(u.freeze, 1.25);
        } else if (u.x < Math.min(this.x, this.sigilX) - 0.12 || u.x > Math.max(this.x, this.sigilX) + 0.12)
          continue;
        hit = true;
        this.damage(u, power, 'skill');
      }
      if (h === 56 && hit) {
        this.shield += 1;
        this.sigilBonus++;
      }
    }
    followStar(dt) {
      if (this.boss || this.time > this.level.seconds) {
        this.star = null;
        this.nextStar = Infinity;
        return;
      }
      if (!this.star) {
        const side = (this.level.n + this.starIndex++) % 2 ? 1 : -1;
        this.star = { side, x: 0.68 * side, age: 0, held: 0 };
      }
      const a = this.star;
      a.age += dt;
      a.x = a.side * (0.68 - 0.34 * a.age);
      if (abs(a.x - this.x) <= 0.19) a.held += dt;
      else a.held = Math.max(0, a.held - dt * 1.5);
      if (a.held >= this.starGoal - 1e-8) {
        this.catches++;
        this.shield += 2;
        this.addLight(this.engraving === 23 ? 40 : 20);
        if (this.engraving === 24) {
          this.hp = Math.min(this.maxHP, this.hp + 0.15 * this.maxHP);
          this.rainCount += 24;
        }
        if (this.relic === 58) this.mage += 3;
        this.starFlash = 0.68;
        this.starX = a.x;
        this.emit('starCatch', a.x);
      } else if (a.age < 4) return;
      this.star = null;
      this.nextStar += 16;
    }
    auroraHit(u, effect, d) {
      if (effect === 4 && !u.boss) u.freeze = Math.max(u.freeze, 0.7);
      if (effect === 1 && !u.boss) u.freeze = Math.max(u.freeze, 1);
      if (effect === 2) {
        u.dot += 0.29 * d;
        u.burn = 3;
      }
      if (effect === 3 && !u.boss) u.y = Math.max(0.02, u.y - 0.08);
    }
    auroraSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      const h = this.hero;
      if (h === 54) return;
      const elapsed = (h === 53 ? 8 : 6) - this.spellLife;
      if (h === 52) this.sigilX = 0.87 * (1 - ((elapsed + 1e-8) % 2) / 2);
      if (h === 53) this.sigilX = 0.68 * Math.sin(elapsed * 1.57);
      if (h === 55) this.sigilWidth = abs(this.x - this.sigilX) >= 0.57 ? 0.56 : 0.28;
      this.spellTick -= dt;
      if (this.spellTick > 1e-8 || this.spellLife < 1e-8) return;
      this.spellTick += h === 52 ? 0.2 : 0.5;
      this.spellHits++;
      this.spellFlash = h === 52 ? 0.18 : 0.34;
      const aligned = h === 53 && abs(this.x - this.sigilX) < 0.22;
      const power = this.power() * (h === 52 ? 0.27 : h === 53 ? (aligned ? 0.68 : 0.34) : 0.42);
      let hit = false;
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        if (h === 52) {
          if (abs(abs(u.x) - this.sigilX) > 0.135) continue;
          if (!u.boss) u.freeze = Math.max(u.freeze, 0.75);
        } else {
          if (h === 55 && !u.boss) u.x += (this.sigilX - u.x) * 0.24;
          if (abs(u.x - this.sigilX) > this.sigilWidth) continue;
        }
        hit = true;
        this.damage(u, power, 'skill');
      }
      if (aligned && hit) {
        this.addLight(5);
        this.sigilBonus++;
      }
    }
    dragonHit(u, p, d) {
      if (p.blossom) u.frost = Math.max(2, u.frost);
      if (p.crush && !u.boss) u.freeze = Math.max(1, u.freeze);
      if (p.kind === 'dragonfire') {
        u.dot += 0.36 * d;
        u.burn = 2;
      }
    }
    dragonSkills(dt) {
      this.spellFlash = Math.max(0, this.spellFlash - dt);
      if (this.spellLife <= 0) return;
      this.spellLife = Math.max(0, this.spellLife - dt);
      const h = this.hero;
      if (h === 49) {
        if (abs(this.x - this.anvilX) > 0.23) {
          this.spellTick = 0;
          return;
        }
        this.spellTick += dt;
        if (this.spellTick < 1 - 1e-8) return;
        this.spellTick = 0;
        this.shield += 2;
        this.emit('forged', this.anvilX);
      } else if (h === 50) {
        // A crossing requires a run-up. Jitter at the centre never earns a charge.
        if (!this.sailSide) {
          if (abs(this.x) >= 0.45) this.sailSide = Math.sign(this.x);
          return;
        }
        if (this.x * this.sailSide > 0) return;
        this.boltSide = -this.sailSide;
        this.sailSide = 0;
        this.addLight(15);
        this.emit('crossbolt', this.boltSide);
      } else {
        this.spellTick -= dt;
        if (this.spellTick > 1e-8 || this.spellLife < 1e-8) return;
        this.spellTick += h === 48 ? 0.5 : 0.25;
      }
      this.spellHits++;
      this.spellFlash = h === 51 ? 0.23 : 0.42;
      const power = this.power() * (h === 49 ? 1.12 : h === 50 ? 0.96 : h === 48 ? 0.32 : 0.18);
      for (const u of this.units) {
        if (u.hp <= 0) continue;
        if (h === 48) {
          if (abs(u.x - this.petalX) > 0.25) continue;
          u.frost = 2;
        }
        if (h === 50 && u.x * this.boltSide < 0) continue;
        if (h === 51) {
          if (abs(u.x - this.x) > 0.23) continue;
          const burning = u.dot > 0;
          u.dot += power * 0.36;
          u.burn = 2;
          this.damage(u, burning ? power * 2 : power, 'skill');
        } else this.damage(u, power, 'skill');
      }
      if (h === 48) {
        this.petalHit = this.petalX;
        this.petalX = this.x;
      }
      if ((h === 49 && this.spellHits >= 3) || (h === 50 && this.spellHits >= 5)) this.spellLife = 0;
    }
    celestialHit(u, p, d) {
      if (p.whirl) {
        if (!u.boss) {
          u.x += (p.startX - u.x) * 0.38;
          u.frost = 1.8;
        }
      } else {
        u.dot += 0.28 * d;
        u.burn = 2;
      }
    }
    celestialSkills(dt) {
      if (this.reefTime > 0) {
        this.reefTime -= dt;
        for (const u of this.units)
          if (!u.boss && abs(u.x - this.reefX) < 0.53) u.x += (this.reefX - u.x) * Math.min(1, dt * 1.8);
        if ((this.astralTimer -= dt) <= 0 && this.reefTime > 1e-8) {
          this.astralTimer += 1;
          let hit = false;
          for (const u of this.units)
            if (u.hp > 0 && abs(u.x - this.reefX) < 0.32) {
              this.damage(u, this.power() * 0.66, 'skill');
              hit = true;
            }
          if (hit) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.03);
        }
      }
      if (this.leapTime > 0) this.leapTime -= dt;
      if (this.hunt > 0) {
        this.hunt -= dt;
        if (abs(this.x) >= 0.45 && Math.sign(this.x) !== this.huntSide) {
          if (this.huntSide) {
            this.leapTime = 0.52;
            this.addLight(20);
            this.emit('pounce', this.x);
            for (const u of this.units)
              if (u.hp > 0) {
                if (!u.boss) u.y = Math.max(0.02, u.y - 0.14);
                this.damage(u, this.power() * 0.9, 'skill');
              }
            if (++this.leaps === 3) this.hunt = 0;
          }
          this.huntSide = Math.sign(this.x);
        }
      }
      if (this.rubyFlash > 0) this.rubyFlash -= dt;
      if (this.rubyTime > 0) {
        this.rubyTime -= dt;
        if (this.kills - this.rubyBase >= 12 && this.rubyFlash <= 0) {
          this.rubyBase += 12;
          this.rubyFlash = 0.42;
          this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.05);
          for (const u of this.units)
            if (u.hp > 0) {
              u.dot += this.power() * 0.39;
              u.burn = 2;
            }
          this.emit('ruby', this.x);
          if (++this.jewels === 6) this.rubyTime = 0;
        }
      }
      if (this.skyTime > 0) {
        this.skyTime -= dt;
        this.skyX = 0.76 * Math.cos((8 - this.skyTime) * Math.PI * 0.75);
        this.catchDelay -= dt;
        if (abs(abs(this.x) - abs(this.skyX)) < 0.14 && this.catchDelay <= 0) {
          this.shield += 1;
          this.addLight(10);
          this.catchDelay = 1;
          this.emit('starcatch', this.x);
        }
        if ((this.astralTimer -= dt) <= 0 && this.skyTime > 1e-8) {
          this.astralTimer += 0.5;
          for (const u of this.units)
            if (u.hp > 0 && abs(abs(u.x) - abs(this.skyX)) <= 0.27)
              this.damage(u, this.power() * 0.68, 'skill');
        }
      }
    }
    solsticeHit(u, p, d) {
      if (p.kind === 'foxfire') {
        u.dot += d * 0.4;
        u.burn = 2;
      }
      if (u.boss) return;
      if (p.toll) u.freeze = Math.max(0.8, u.freeze);
      if (p.kind === 'iceaxe') {
        u.frost = 1.5;
        u.y = Math.max(0.02, u.y - 0.025);
      }
    }
    solsticeSkills(dt) {
      if (this.front > 0) {
        this.front = Math.max(0, this.front - dt * 0.42);
        for (const u of this.units)
          if (!u.boss && u.hp > 0 && u.y >= this.front && u.waveHit !== this.iceWave) {
            u.waveHit = this.iceWave;
            u.y = Math.max(0.02, u.y - 0.18);
            u.freeze = Math.max(2, u.freeze);
            this.damage(u, this.power() * 0.72, 'skill');
          }
      }
      if (!(this.tolls || this.rays) || (this.sunTimer -= dt) > 0) return;
      if (this.tolls) {
        this.tolls--;
        this.sunTimer += 1.5;
        this.addLight(6);
        for (const u of this.units)
          if (u.hp > 0) {
            if (!u.boss) u.freeze = Math.max(u.freeze, 0.56);
            this.damage(u, this.power() * 0.47, 'skill');
          }
        this.emit('toll', this.tolls);
      } else {
        this.rays--;
        this.sunTimer += 1;
        if (abs(this.x - this.sunX) <= 0.34) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.04);
        for (const u of this.units)
          if (u.hp > 0 && abs(u.x - this.sunX) <= 0.34) this.damage(u, this.power() * 0.88, 'skill');
        this.emit('sunbeam', this.sunX);
      }
    }
    meteor() {
      let target;
      for (const u of this.units) if (u.hp > 0 && (!target || u.y > target.y)) target = u;
      if (!target) return;
      this.emit('meteor', target);
      const power = this.power() * 0.58;
      for (const u of this.units)
        if (u.hp > 0 && dist2(u, target) < 0.23) {
          u.dot += power * 0.38;
          u.burn = 2;
        }
    }
    astralSkills(dt) {
      if (this.slash > 0) this.slash -= dt;
      if (this.rewind > 0 && (this.rewind -= dt) <= 0) {
        this.hp = Math.min(this.maxHP, Math.max(this.hp, this.savedHP) + this.maxHP * 0.12);
        this.emit('rewind', this.x);
      }
      if (this.dance > 0) {
        this.dance -= dt;
        if (this.slashes && this.x * this.edge <= -0.34) {
          this.edge *= -1;
          this.slashes--;
          this.shield += 1;
          this.slash = 0.43;
          this.emit('slash', this.x);
          const power = this.power() * 0.84;
          for (const u of this.units) if (abs(u.x) <= 0.5) this.damage(u, power, 'skill');
        }
      }
      if (this.forge > 0) this.forge -= dt;
      if (this.stars && (this.starTimer -= dt) <= 0) {
        let aim;
        for (const u of this.units) if (u.hp > 0 && (!aim || u.y < aim.y)) aim = u;
        if (aim) {
          this.stars--;
          this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.02);
          this.starTimer = 0.68;
          this.fire(aim, this.power() * 0.63, 'comet', '#aae4ff', 'sky', aim.x - this.x);
          this.addLight(4);
          this.emit('starlight', aim);
        }
      }
    }
    groveSkills(dt) {
      if (this.surf > 0) this.surf -= dt;
      if (this.waves && (this.tideTimer -= dt) <= 0) this.sendTide();
      if (this.curse > 0) {
        if ((this.curse -= dt) <= 0) this.marked = null;
        else if (!this.marked || this.marked.hp <= 0) this.chooseMark();
      }
      if (this.grove > 0) {
        this.grove -= dt;
        if ((this.nextPulse -= dt) <= 0) {
          this.nextPulse = 1;
          if (abs(this.rootX - this.x) > 0.34) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.04);
        }
      }
    }
    moonSkills(dt) {
      if (this.feathers > 0) this.feathers -= dt;
      if (this.copies && this.time >= this.copyEnd) this.copies = 0;
      if (this.pack <= 0 && this.lotus <= 0) return;
      if (this.nextPulse <= 1e-8 && (this.pack > 1e-8 || this.lotus > 1e-8)) {
        this.nextPulse = 1;
        if (this.lotus > 0 && abs(this.flowerX - this.x) <= 0.33) {
          this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.04);
          this.addLight(10);
          this.emit('bloom');
        }
        if (this.pack > 0) {
          const power = this.power() * 0.58;
          for (const u of this.units)
            if (u.hp > 0 && abs(abs(u.x - this.x) - 0.36) < 0.28) {
              u.frost = 1.5;
              this.damage(u, power, 'skill');
            }
          this.emit('hunt');
        }
      }
      this.nextPulse -= dt;
      if (this.lotus > 0) this.lotus -= dt;
      if (this.pack > 0) this.pack -= dt;
    }
    // A trace belongs to the last group of simultaneous boss strikes. Neither
    // environmental warnings nor an interrupted combo can award one.
    resolveThreats(dt) {
      const threats = this.threats;
      let missed = null,
        hit = false;
      let live = 0;
      for (let i = 0; i < threats.length; i++) {
        const a = threats[i];
        if ((a.life -= dt) > 0) {
          if (i !== live) threats[live] = a;
          live++;
          continue;
        }
        const edge = abs(this.x - a.x) - a.radius;
        if (this.version >= 21 && this.level.n >= 16 && a.source && a.source === this.boss) {
          if (edge < 0) hit = true;
          else if (!missed || abs(a.x - this.x) < abs(missed.x - this.x)) missed = a;
        }
        if (edge < 0) this.hurt(a.damage, false, true);
        else if (this.version >= 2 && edge < 0.13 && this.moving > 0 && this.counterDelay <= 0) {
          this.dodges++;
          this.counter = Math.max(this.counter, 2);
          this.counterDelay = 1;
          this.emit('dodge', a);
        }
        this.emit('land', a);
      }
      if (live !== threats.length) threats.length = live;
      if (missed && !hit && this.boss.hp > 0 && !threats.some((a) => a.source === this.boss)) {
        this.traceX = clamp(missed.x, -0.82, 0.82);
        this.traceLife = this.traceDuration;
        this.emit('trace', this.traceX);
      }
    }
    collectTrace(dt) {
      this.traceLife = Math.max(0, this.traceLife - dt);
      if (!this.boss || this.boss.hp <= 0) {
        this.traceLife = 0;
        return;
      }
      if (!this.traceLife || abs(this.traceX - this.x) > this.traceWidth) return;
      this.traceLife = 0;
      this.traceFlash = 0.5;
      this.reclaims++;
      this.mage += this.relic === 92 ? 7 : 3;
      this.rainCount += 18;
      this.shield += 1.5;
      if (this.relic === 91) this.hp = Math.min(this.maxHP, this.hp + this.maxHP * 0.15);
      if (this.relic === 92) this.addLight(25);
      if (this.engraving === 40) {
        this.plates++;
        this.skill = Math.max(0, this.skill - 3);
      }
      this.emit('reclaim', this.traceX);
    }
    advanceUnits(dt) {
      // Most of a wave is plain infantry. Avoid timer writes and combat calls until a status
      // effect, a ranged attack or a breach actually requires them. Bosses may append reinforcements.
      const slow = this.slowUntil > this.time ? 0.42 : 1;
      const infantryFast = this.iceTime <= 0 && dt <= 1 / 30,
        berserk = this.level.mode === 4;
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (
          !u.boss &&
          u.hp > 0 &&
          u.dot <= 0 &&
          u.freeze <= 0 &&
          u.frost <= 0 &&
          infantryFast &&
          u.y < 0.74 &&
          (!berserk || u.hp >= u.max * 0.6)
        ) {
          if (u.flash > 0) u.flash = Math.max(0, u.flash - dt);
          if (u.type === 2 || u.type === 3) {
            u.attack -= dt;
            if (u.attack <= 0 && u.y < 0.63 && this.threats.length < 2) {
              this.warn(this.x, u.type === 2 ? 0.14 : 0.24, 1.38, 7 + u.type, u);
              u.attack = 4;
            }
          }
          u.y += dt * u.speed * slow;
        } else this.fight(u, dt);
      }
    }
    regionalWaves(dt) {
      // The shortest delay in the Sun Crown is 1.31 s. A lingering strike
      // must resolve at least 0.9 s before the next lane closes.
      const overlap = this.level.n > 9800 ? 0.4 : 0.68;
      // A late archer can otherwise cover the only gap in a paired wave.
      // Let that arrow land at least 0.98 seconds before closing the lane.
      const paired = this.level.n > 11800;
      // Give the player time to exit a wide wave before the next regional pattern.
      if (
        (this.hazardTimer -= dt) <= 0 &&
        this.waveTimer > 1.5 &&
        // Leave at least 0.65 s to reach a safe lane after the last scripted strike.
        (this.level.n <= 2200 || !this.threats.some((a) => (paired || !a.source) && a.life > overlap)) &&
        (this.level.n <= 1800 || !this.threats.some((a) => a.radius > 0.46 && a.life <= 1))
      ) {
        const side = ++this.hazardCount % 2 ? 1 : -1;
        this.waveTimer = Math.max(this.waveTimer, this.level.n > 2600 ? 4.1 : 3.8);
        this.hazardTimer = Math.max(0, 11 - (this.level.n - 1000) * 0.006);
        // A visible safe side alternates with every surge.
        const type = this.level.chapter;
        if (type === 10) this.warn(side * 0.45, 0.54, 1.7, 24, null);
        if (type === 11)
          for (let i = 0; i < 3; i++) this.warn(side * (0.72 - i * 0.34), 0.27, 1.6 + i * 0.4, 23, null);
        if (type === 12) for (const x of [-0.62, 0.62]) this.warn(x, 0.37, 1.45, 26, null);
        if (type === 13)
          for (let i = 0; i < 4; i++)
            this.warn(side * (i % 2 ? 0.54 : -0.54), 0.38, 1.45 + i * 0.58, 27, null);
        if (type === 14) for (const x of [-0.65, 0.65]) this.warn(x, 0.35, 1.55, 24, null);
        if (type === 15) for (const x of [-0.7, 0, 0.7]) this.warn(x, 0.21, 1.65, 25, null);
        if (type === 16)
          for (let i = 0; i < 3; i++)
            this.warn(side * (i % 2 ? -0.49 : 0.49), 0.43, 1.45 + i * 0.67, 25, null);
        if (type === 17)
          for (let i = 0; i < 4; i++) this.warn(side * (0.72 - i * 0.48), 0.3, 1.38 + i * 0.48, 28, null);
        if (type === 18) {
          this.warn(side * 0.45, 0.49, 1.46, 27, null);
          this.warn(-side * 0.48, 0.44, 2.38, 29, null);
        }
        if (type === 19)
          for (const [i, x] of [-0.7, 0.7, 0].entries()) this.warn(side * x, 0.33, 1.33 + i * 0.55, 27, null);
        if (type === 20) {
          this.warn(0, 0.45, 1.48, 30, null);
          for (const x of [-0.64, 0.64]) this.warn(x, 0.38, 2.36, 26, null);
        }
        if (type === 21)
          for (let i = 0; i < 4; i++)
            this.warn(side * (i % 2 ? 0.47 : -0.47), 0.45, 1.38 + i * 0.63, 28, null);
        if (type >= 22) this.hazardTimer = Math.max(3.35, 5 - (this.level.n - 2200) * 0.004);
        if (type === 22)
          for (let i = 0; i < 3; i++) this.warn(side * (0.63 - i * 0.57), 0.36, 1.35 + 0.57 * i, 30, null);
        if (type === 23) {
          for (const x of [-0.6, 0.6]) this.warn(x, 0.4, 1.4, 30, null);
          this.warn(0, 0.47, 2.22, 31, null);
        }
        if (type === 24)
          for (let i = 0; i < 4; i++)
            this.warn(side * (i % 2 ? 0.51 : -0.51), 0.43, 1.38 + 0.63 * i, 31, null);
        if (type === 25) {
          this.warn(0, 0.55, 1.48, 34, null);
          for (const x of [-0.63, 0.63]) this.warn(x, 0.43, 2.28, 33, null);
          this.warn(side * 0.45, 0.45, 3.04, 33, null);
        }
        if (type === 26)
          for (let j = 0; j < 3; j++) this.warn(side * (j - 1) * 0.58, 0.38, 1.42 + j * 0.66, 33, null);
        if (type === 27) {
          for (const x of [-0.79, 0, 0.79]) this.warn(x, 0.18, 1.43, 33, null);
          for (const x of [-0.42, 0.42]) this.warn(x, 0.29, 2.17, 34, null);
        }
        if (type === 28) {
          for (const x of [-0.72, 0.72]) this.warn(x, 0.4, 1.36, 35, null);
          this.warn(0, 0.42, 2.14, 36, null);
          this.warn(side * 0.5, 0.48, 2.89, 34, null);
        }
        if (type === 29)
          for (let j = 0; j < 4; j++)
            this.warn(side * [-0.36, 0.45, 0, -0.65][j], 0.4, 1.38 + j * 0.68, 36, null);
        if (type === 30) {
          for (const sign of [-1, 1]) this.warn(sign * 0.64, 0.42, 1.42, 34, null);
          this.warn(0, 0.52, 2.21, 36, null);
          this.warn(side * 0.55, 0.42, 3.04, 36, null);
        }
        if (type === 31)
          for (let j = 0; j < 4; j++)
            this.warn(side * [-0.72, -0.25, 0.25, 0.72][j], 0.37, 1.37 + j * 0.66, 35, null);
        if (type === 32) {
          for (const x of [-0.6, 0.14]) this.warn(side * x, 0.29, 1.39, 36, null);
          for (const x of [-0.14, 0.6]) this.warn(side * x, 0.29, 2.23, 36, null);
          this.warn(side * 0.43, 0.46, 3.03, 36, null);
        }
        if (type === 33)
          for (let j = 0; j < 4; j++)
            this.warn(side * [0.53, -0.38, 0.38, -0.53][j], 0.42, 1.31 + j * 0.71, 37, null);
        if (type === 34) {
          for (const x of [-0.75, 0, 0.75]) this.warn(x, 0.17, 1.36, 38, null);
          for (const x of [-0.4, 0.4]) this.warn(x, 0.27, 2.18, 38, null);
          this.warn(side * 0.45, 0.45, 3.04, 38, null);
        }
        if (type === 35)
          for (const [i, x] of [this.x, -this.x, this.x].entries())
            this.warn(x, 0.39, 1.38 + i * 0.81, 39, null);
        if (type === 36) {
          for (const x of [-0.64, 0.64]) this.warn(x, 0.39, 1.4, 39, null);
          this.warn(0, 0.58, 2.16, 40, null);
          this.warn(side * 0.6, 0.38, 3.05, 40, null);
        }
        if (type === 37)
          for (const [j, x] of [-0.52, 0.52, -0.32].entries()) {
            this.warn(side * x, 0.38, 1.36 + j * 0.84, 42, null);
            this.warn(-side * x * 0.25, 0.16, 1.36 + j * 0.84, 40, null);
          }
        if (type === 38)
          for (const [i, x] of [-0.58, 0, 0.58].entries())
            this.warn(side * x, 0.36, 1.37 + i * 0.82, 42, null);
        if (type === 39) {
          for (const x of [-0.69, 0.69]) this.warn(x, 0.31, 1.42, 42, null);
          this.warn(0, 0.42, 2.23, 43, null);
          this.warn(this.x, 0.36, 3.05, 43, null);
        }
        if (type === 40)
          for (const [j, x] of [this.x, -this.x, this.x * 0.6].entries())
            this.warn(x, 0.39, 1.38 + j * 0.86, 43, null);
        if (type === 41) {
          for (const x of [-0.66, 0.66]) this.warn(x, 0.32, 1.35, 43, null);
          this.warn(0, 0.48, 2.23, 44, null);
          this.warn(side * 0.59, 0.37, 3.14, 44, null);
        }
        if (type === 42)
          for (const [i, x] of [this.x, -this.x, 0].entries()) this.warn(x, 0.39, 1.4 + i * 0.86, 44, null);
        if (type === 43)
          for (const [i, x] of [-0.64, 0.52, -0.25, 0.25].entries())
            this.warn(side * x, 0.34, 1.37 + i * 0.77, 44, null);
        if (type === 44)
          for (const [i, x] of [0.4, 0, -0.4].entries())
            for (const sign of [-1, 1]) this.warn(side * x + sign * 0.66, 0.42, 1.34 + 0.85 * i, 45, null);
        if (type === 45)
          for (let i = 0; i < 4; i++)
            this.warn(side * Math.sin(i * 1.72) * 0.66, 0.35, 1.36 + i * 0.75, 46, null);
        if (type === 46)
          for (const [j, x] of [this.x, 0, this.x].entries()) this.warn(x, 0.37, 1.4 + j * 0.83, 47, null);
        if (type === 47)
          for (let j = 0; j < 3; j++)
            for (const sign of [-1, 1]) this.warn(sign * (0.71 - 0.28 * j), 0.28, 1.35 + j * 0.84, 48, null);
        if (type === 48)
          for (const [j, x] of [-0.38, 0, 0.38].entries())
            for (const sign of [-1, 1]) this.warn(x * side + sign * 0.63, 0.43, 1.33 + j * 0.87, 49, null);
        if (type === 49)
          for (const [j, x] of [0, 0.62, 0, -0.62].entries())
            this.warn(x * side, 0.49, 1.32 + j * 0.74, 50, null);
        if (type === 50) {
          this.warn(this.x, 0.32, 1.24, 49, null);
          for (const q of [-1, 1]) this.warn(q * 0.57, 0.34, 2.15, 49, null);
          this.warn(0, 0.36, 3.05, 50, null);
        }
        if (type === 51)
          for (const [j, gap] of [-0.27, 0.27, 0].entries())
            for (const q of [-1, 1]) this.warn(gap * side + q * 0.61, 0.37, 1.28 + j * 0.88, 51, null);
        if (type === 52)
          for (const [j, x] of [-0.41, 0.4, -0.31].entries())
            this.warn(x * side, 0.55, 1.34 + j * 0.8, 52, null);
        if (type === 53)
          for (const [j, x] of [-0.61, 0, 0.61, 0].entries())
            this.warn(x * side, 0.46, 1.31 + j * 0.74, 53, null);
        if (type === 54) {
          for (const q of [-1, 1]) this.warn(q * 0.63, 0.34, 1.34, 51, null);
          this.warn(0, 0.44, 2.19, 52, null);
          this.warn(0.52 * side, 0.48, 3.03, 52, null);
        }
        if (type === 55)
          for (const [j, x] of [0.35, -0.35, 0.35].entries())
            this.warn(x * side, 0.62, 1.3 + 0.82 * j, 53, null);
        if (type === 56) {
          this.warn(this.x, 0.42, 1.29, 53, null);
          for (const q of [-1, 1]) this.warn(0.22 * side + q * 0.63, 0.42, 2.14, 54, null);
          this.warn(-0.36 * side, 0.51, 3.02, 54, null);
        }
        if (type === 57)
          for (const [j, gap] of [-0.31, 0, 0.31, 0].entries())
            for (const q of [-1, 1]) this.warn(gap * side + q * 0.6, 0.39, 1.28 + 0.76 * j, 55, null);
        if (type === 58) {
          this.warn(this.x, 0.39, 1.27, 57, null);
          for (const q of [-1, 1]) this.warn(q * 0.58, 0.38, 2.08, 58, null);
          this.warn(0, 0.53, 2.9, 58, null);
        }
        if (type === 59)
          for (const [j, gap] of [-0.32, 0, 0.32].entries())
            for (const q of [-1, 1]) this.warn(gap * side + q * 0.61, 0.39, 1.25 + 0.8 * j, 58, null);
        if (type === 60) {
          for (const q of [-1, 1]) this.warn(q * 0.65, 0.37, 1.24, 58, null);
          this.warn(0.34 * side, 0.61, 2.06, 59, null);
          this.warn(-0.34 * side, 0.61, 2.89, 59, null);
        }
        if (type === 61) {
          this.warn(0, 0.48, 1.23, 60, null);
          this.warn(this.x, 0.39, 2.04, 60, null);
          for (const q of [-1, 1]) this.warn(q * 0.61, 0.4, 2.88, 61, null);
        }
        if (type === 62) {
          for (const q of [-1, 1]) this.warn(q * 0.57, 0.4, 1.38, 61, null);
          this.warn(0, 0.52, 2.21, 62, null);
          this.warn(this.x, 0.39, 3.05, 62, null);
        }
        if (type === 63)
          for (const [i, x] of [0.37, -0.37, 0.37].entries())
            this.warn(x * side, 0.61, 1.29 + i * 0.82, 62, null);
        if (type === 64)
          for (const [i, x] of [-0.25, 0.25, 0].entries())
            for (const q of [-1, 1]) this.warn(side * x + q * 0.595, 0.39, 1.3 + i * 0.8, 63, null);
        if (type === 65) {
          this.warn(this.x, 0.42, 1.24, 64, null);
          for (const q of [-1, 1]) this.warn(q * 0.63, 0.43, 2.05, 64, null);
          this.warn(0, 0.57, 2.86, 64, null);
        }
        if (type === 66) {
          for (const [i, x] of [0.24, -0.24].entries())
            for (const q of [-1, 1]) this.warn(x * side + q * 0.58, 0.37, 1.35 + i * 0.89, 63, null);
          this.warn(0, 0.49, 3.15, 64, null);
        }
        if (type === 67) {
          this.warn(0, 0.58, 1.34, 64, null);
          for (const q of [-1, 1]) this.warn(q * 0.61, 0.42, 2.2, 64, null);
          this.warn(this.x, 0.4, 3.07, 65, null);
        }
        if (type === 68)
          for (const [i, x] of [-0.35, 0.35, -0.35].entries())
            this.warn(side * x, 0.63, 1.35 + i * 0.84, 65, null);
        if (type === 69) {
          this.warn(-this.x, 0.48, 1.3, 66, null);
          this.warn(this.x, 0.51, 2.12, 66, null);
          for (const q of [-1, 1]) this.warn(q * 0.64, 0.44, 3.04, 66, null);
        }
        if (type >= 122 && type <= 125) this.skyWave(type, side, 1.38, null);
        if (type >= 118 && type <= 121) this.paperWave(type, side, 1.38, null);
        if (type >= 114 && type <= 117) this.branchWave(type, side, 1.38, null);
        if (type >= 110 && type <= 113) {
          const path = [
            [-0.32, 0, -0.32, 0.34],
            [0, 0.34, 0, -0.34],
            [0.34, 0, -0.34, 0],
            [-0.32, 0.34, -0.34, 0],
          ][type - 110];
          for (let i = 0; i < 4; i++) {
            const t = 1.38 + i * 0.84;
            if (type === 111 && i === 0) this.warn(this.x, 0.56, t, 108, null);
            else
              for (const q of [-1, 1])
                this.warn(side * path[i] + q * 0.52, 0.37 + 0.005 * (type - 110), t, type - 3, null);
          }
        }
        if (type >= 106 && type <= 109) {
          const path = [
            [-0.58, 0, 0.58, -0.38],
            [0, 0.58, 0, -0.58],
            [0.59, -0.59, 0, 0.39],
            [0, 0.56, -0.56, 0],
          ][type - 106];
          for (let i = 0; i < 4; i++) {
            const t = 1.33 + i * 0.86;
            if (type === 107 && i % 2 === 1) this.warn(i === 1 ? this.x : -this.x, 0.53, t, 104, null);
            else
              for (const q of [-1, 1])
                this.warn(side * path[i] + q * 0.6, 0.45 + 0.008 * (type - 106), t, type - 3, null);
          }
        }
        if (type >= 102 && type <= 105) {
          const delay = 1.34,
            step = 0.87,
            kind = type - 3;
          for (let i = 0; i < 4; i++) {
            const t = delay + i * step;
            if (type === 102 || type === 105) {
              const gap = side * (type === 102 ? [-0.46, 0, 0.46, 0] : [0.5, -0.35, 0.35, -0.5])[i];
              for (const q of [-1, 1]) this.warn(gap + q * 0.6, 0.455, t, kind, null);
            } else if (type === 104 && i % 2 === 0) {
              for (const q of [-1, 1]) this.warn(q * 0.55, 0.43, t, kind, null);
            } else if (type === 103 && (i === 0 || i === 3))
              this.warn(i === 0 ? this.x : -this.x, 0.5, t, kind, null);
            else this.warn(side * (i % 2 ? 0.23 : -0.23), 0.8, t, kind, null);
          }
        }
        if (type === 98) {
          for (let i = 0; i < 3; i++) this.warn(side * (i % 2 ? 0.3 : -0.3), 0.78, 1.37 + i * 0.87, 95, null);
          this.warn(this.x, 0.48, 3.98, 95, null);
        }
        if (type === 99) {
          for (const [i, x] of [-0.44, 0, 0.44, 0].entries())
            for (const q of [-1, 1]) this.warn(side * x + q * 0.6, 0.45, 1.35 + 0.87 * i, 96, null);
        }
        if (type === 100) {
          this.warn(this.x, 0.49, 1.31, 97, null);
          this.warn(0, 0.66, 2.18, 97, null);
          for (const q of [-1, 1]) this.warn(q * 0.55, 0.42, 3.05, 97, null);
          this.warn(this.x, 0.56, 3.92, 97, null);
        }
        if (type === 101) {
          for (let i = 0; i < 4; i++) {
            if (i % 2) this.warn(0, 0.72, 1.34 + 0.87 * i, 98, null);
            else for (const q of [-1, 1]) this.warn(q * 0.56, 0.44, 1.34 + 0.87 * i, 98, null);
          }
        }
        if (type === 94) {
          for (let i = 0; i < 3; i++)
            this.warn(side * (i % 2 ? 0.28 : -0.28), 0.76, 1.32 + i * 0.91, 91, null);
        }
        if (type === 95) {
          for (const q of [-1, 1]) this.warn(q * 0.57, 0.43, 1.3, 92, null);
          this.warn(0, 0.62, 2.22, 92, null);
          this.warn(this.x, 0.48, 3.11, 92, null);
        }
        if (type === 96) {
          for (const [i, x] of [-0.35, 0, 0.35].entries())
            for (const q of [-1, 1]) this.warn(side * x + q * 0.58, 0.46, 1.34 + 0.87 * i, 93, null);
        }
        if (type === 97) {
          this.warn(0, 0.67, 1.31, 94, null);
          for (const q of [-1, 1]) this.warn(q * 0.53, 0.41, 2.2, 94, null);
          this.warn(0, 0.69, 3.09, 94, null);
          this.warn(this.x, 0.49, 3.98, 94, null);
        }
        if (type === 90) {
          this.warn(side * 0.29, 0.78, 1.34, 87, null);
          for (const q of [-1, 1]) this.warn(q * 0.55, 0.39, 2.26, 87, null);
          this.warn(0, 0.58, 3.19, 87, null);
        }
        if (type === 91) {
          for (let i = 0; i < 4; i++)
            this.warn(side * (i % 2 ? 0.33 : -0.33), 0.75, 1.33 + i * 0.89, 88, null);
        }
        if (type === 92) {
          this.warn(this.x, 0.45, 1.32, 89, null);
          for (const q of [-1, 1]) this.warn(q * 0.57, 0.44, 2.19, 89, null);
          this.warn(-this.x, 0.49, 3.08, 89, null);
        }
        if (type === 93) {
          for (const [i, x] of [0, 0.4, 0, -0.4].entries())
            for (const q of [-1, 1]) this.warn(side * x + q * 0.61, 0.47, 1.32 + 0.84 * i, 90, null);
        }
        if (type === 86) {
          for (const q of [-1, 1]) this.warn(q * 0.55, 0.42, 1.35, 83, null);
          this.warn(0, 0.58, 2.26, 83, null);
          this.warn(this.x, 0.45, 3.16, 83, null);
        }
        if (type === 87) {
          this.warn(side * 0.25, 0.73, 1.36, 84, null);
          this.warn(-side * 0.25, 0.73, 2.36, 84, null);
          for (const q of [-1, 1]) this.warn(q * 0.58, 0.44, 3.27, 84, null);
        }
        if (type === 88) {
          this.warn(this.x, 0.43, 1.34, 85, null);
          this.warn(-this.x, 0.47, 2.18, 85, null);
          this.warn(0, 0.63, 3.04, 85, null);
        }
        if (type === 89) {
          for (const [i, x] of [-0.4, 0, 0.4].entries())
            for (const q of [-1, 1]) this.warn(side * x + q * 0.61, 0.48, 1.36 + 0.84 * i, 86, null);
          this.warn(0, 0.58, 3.85, 86, null);
        }
        if (type === 82) {
          for (let i = 0; i < 3; i++) this.warn(side * (i - 1) * 0.52, 0.46, 1.34 + 0.84 * i, 79, null);
        }
        if (type === 83) {
          this.warn(this.x, 0.46, 1.34, 80, null);
          for (const q of [-1, 1]) this.warn(q * 0.56, 0.4, 2.16, 80, null);
          this.warn(0, 0.64, 3, 80, null);
        }
        if (type === 84) {
          this.warn(0.25 * side, 0.72, 1.32, 81, null);
          this.warn(-0.25 * side, 0.72, 2.32, 81, null);
          this.warn(this.x, 0.48, 3.32, 81, null);
        }
        if (type === 85) {
          for (const [i, x] of [0.38, -0.38, 0].entries())
            for (const q of [-1, 1]) this.warn(side * x + q * 0.62, 0.44, 1.35 + 0.87 * i, 82, null);
        }
        if (type === 78)
          for (const [i, x] of [-0.3, 0, 0.3].entries())
            for (const q of [-1, 1]) this.warn(x * side + q * 0.58, 0.43, 1.3 + i * 0.82, 75, null);
        if (type === 79) {
          this.warn(this.x, 0.46, 1.32, 76, null);
          this.warn(-side * 0.48, 0.6, 2.16, 76, null);
          this.warn(this.x, 0.54, 3, 76, null);
        }
        if (type === 80) {
          this.warn(0, 0.62, 1.32, 77, null);
          for (const q of [-1, 1]) this.warn(q * 0.55, 0.43, 2.16, 77, null);
          this.warn(0, 0.64, 3, 77, null);
        }
        if (type === 81) {
          this.warn(side * 0.19, 0.68, 1.3, 78, null);
          for (const q of [-1, 1]) this.warn(q * 0.56, 0.42, 2.14, 78, null);
          this.warn(-side * 0.19, 0.68, 2.98, 78, null);
        }
        if (type === 74) {
          for (const q of [-1, 1]) this.warn(q * 0.58, 0.43, 1.32, 71, null);
          this.warn(0, 0.63, 2.16, 71, null);
          this.warn(this.x, 0.52, 3.01, 71, null);
        }
        if (type === 75) {
          this.warn(side * 0.33, 0.72, 1.32, 72, null);
          this.warn(-side * 0.33, 0.72, 2.18, 72, null);
          for (const q of [-1, 1]) this.warn(q * 0.54, 0.4, 3.05, 72, null);
        }
        if (type === 76)
          for (const [i, x] of [-0.33, 0, 0.33].entries())
            for (const q of [-1, 1]) this.warn(x * side + q * 0.56, 0.41, 1.32 + i * 0.85, 73, null);
        if (type === 77) {
          this.warn(0, 0.62, 1.3, 74, null);
          for (const q of [-1, 1]) this.warn(q * 0.56, 0.42, 2.16, 74, null);
          this.warn(-this.x, 0.57, 3.03, 74, null);
        }
        if (type === 70) {
          for (const [i, x] of [0.24, -0.24].entries())
            for (const q of [-1, 1]) this.warn(x * side + q * 0.58, 0.38, 1.29 + i * 0.88, 67, null);
          this.warn(this.x, 0.52, 3.02, 68, null);
        }
        if (type === 71) {
          for (const [i, x] of [-0.3, 0, 0.3].entries())
            for (const q of [-1, 1]) this.warn(x * side + q * 0.56, 0.395, 1.31 + i * 0.86, 68, null);
        }
        if (type === 72)
          for (const [i, x] of [-0.28, 0.28, -0.28].entries())
            this.warn(side * x, 0.66, 1.32 + i * 0.83, 69, null);
        if (type === 73) {
          for (const q of [-1, 1]) this.warn(q * 0.6, 0.45, 1.33, 70, null);
          this.warn(0, 0.58, 2.18, 70, null);
          this.warn(this.x, 0.53, 3.02, 70, null);
        }
        this.emit('hazard', this.level.hazard);
      }
    }
    advanceShots(dt) {
      // Resolve projectiles in creation order and reuse storage, with no tick-local closure.
      let keep = 0;
      const shots = this.shots;
      for (let i = 0; i < shots.length; i++) {
        const p = shots[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.strike(p);
          if (this.spent.length < 96) {
            p.u = null;
            this.spent.push(p);
          }
          continue;
        }
        if (i !== keep) shots[keep] = p;
        keep++;
      }
      if (keep !== shots.length) shots.length = keep;
    }
    advanceDrops(dt) {
      // Preserve collection order and avoid capturing the whole tick in a callback.
      const drops = this.drops;
      let keep = 0;
      for (let i = 0; i < drops.length; i++) {
        const o = drops[i];
        o.y += dt * 0.24;
        if (o.y >= 0.752) {
          if (this.sand > 0 || abs(o.x - this.x) < 0.29) {
            if (o.kind === 'coin') {
              this.coins += o.v;
              this.emit('coin', o);
            } else this.collect(o);
            continue;
          }
          if (o.y >= 0.865) continue;
        }
        if (i !== keep) drops[keep] = o;
        keep++;
      }
      if (keep !== drops.length) drops.length = keep;
    }
    tick(dt) {
      if (this.status !== 'battle') return;
      this.time += dt;
      if (this.wallTime > 0) this.wallTime -= dt;
      if (this.overdrive > 0) this.overdrive -= dt;
      if (this.iceTime > 0) this.iceTime -= dt;
      if (this.roses > 0) this.roses -= dt;
      if (this.swords && (this.swordTimer -= dt) <= 0) {
        let target;
        for (const u of this.units) if (u.hp > 0 && (!target || u.hp > target.hp)) target = u;
        if (target) {
          this.emit('blade', target);
          this.damage(target, this.power() * 1.45, 'skill');
          this.swords--;
          this.swordTimer = 0.72;
        }
      }
      if (this.focus > 0) this.focus -= dt;
      if (this.eclipse > 0) this.eclipse -= dt;
      if (this.sand > 0) this.sand -= dt;
      if (this.oath > 0) this.oath -= dt;
      if (this.dome > 0) this.dome -= dt;
      if (this.rally > 0) this.rally -= dt;
      if (this.resonance > 0) this.resonance -= dt;
      if (this.storm > 0 && (this.bolt -= dt) <= 0) {
        const u = this.choose() || this.units.find((u) => u.hp > 0);
        if (u) {
          this.fire(u, this.power() * 0.8, 'chain', '#cb88ff', 'sky');
          this.storm--;
          this.bolt = 0.68;
          this.emit('bolt', u);
        }
      }
      if (this.counterDelay > 0) this.counterDelay -= dt;
      this.moving = abs(this.target - this.x) > 0.015 ? 0.16 : Math.max(0, this.moving - dt);
      if (this.roots > 0) this.roots -= dt;
      if (this.mirror > 0) this.mirror -= dt;
      if (this.turret > 0) {
        this.turret -= dt;
        if ((this.turretTimer -= dt) <= 0) {
          this.turretTimer = 0.5;
          for (const side of [-1, 1]) {
            const u = this.choose(side * 0.36);
            if (u) this.fire(u, this.power() * 0.36, 'blast', '#ffb74c', 'turret', side * 0.32);
          }
        }
      }
      this.x += clamp(this.target - this.x, -2.8 * dt, 2.8 * dt);
      if (this.time >= this.nextBeacon) this.signal(dt);
      if (this.dawnTime > 0) this.dawnTime -= dt;
      if (this.crystal) this.checkCrystal(dt);
      if (this.growth > 0) this.growth -= dt;
      if (this.shatter > 0) this.shatter -= dt;
      if (this.parryTime > 0) this.parryTime -= dt;
      if (this.sunGate > 0) this.sunGate -= dt;
      if (this.unionFlash > 0) this.unionFlash -= dt;
      if (this.echoLife > 0) this.echoLife = Math.max(0, this.echoLife - dt);
      if (this.echoFlash > 0) this.echoFlash -= dt;
      if (this.orbitBoost > 0) this.orbitBoost -= dt;
      if (this.starFlash > 0) this.starFlash -= dt;
      if (this.time >= this.nextStar) this.followStar(dt);
      if (this.pearlFlash > 0) this.pearlFlash -= dt;
      if (this.time >= this.nextPearl) this.followPearl(dt);
      if (this.lanternFlash > 0) this.lanternFlash -= dt;
      if (this.time >= this.nextLantern) this.followLantern(dt);
      if (this.soarFlash > 0) this.soarFlash -= dt;
      if (this.perch) this.holdPerch(dt);
      if (this.tideFlash > 0) this.tideFlash = Math.max(0, this.tideFlash - dt);
      if (this.tideLife > 0) this.tideLife = this.boss || this.tideLife <= dt + 1e-8 ? 0 : this.tideLife - dt;
      if (this.loopFlash > 0) this.loopFlash = Math.max(0, this.loopFlash - dt);
      if (this.thread) this.followThread(dt);
      if (this.sealFlash > 0) this.sealFlash = Math.max(0, this.sealFlash - dt);
      if (this.pact) this.holdSeal(dt);
      if (this.drumLife > 0) this.drumLife = this.boss || this.drumLife <= dt + 1e-8 ? 0 : this.drumLife - dt;
      if (this.drumFlash > 0) this.drumFlash = Math.max(0, this.drumFlash - dt);
      if (this.traceFlash > 0) this.traceFlash = Math.max(0, this.traceFlash - dt);
      if (this.traceLife > 0) this.collectTrace(dt);
      if (this.chimeFlash > 0) this.chimeFlash = Math.max(0, this.chimeFlash - dt);
      if (this.chimeLife > 0) this.ringBells(dt);
      if (this.sunFlash > 0) this.sunFlash = Math.max(0, this.sunFlash - dt);
      if (this.sunLife > 0) this.sundial(dt);
      if (this.facetFlash > 0) this.facetFlash = Math.max(0, this.facetFlash - dt);
      if (this.facetLife > 0) this.collectFacets(dt);
      if (this.tailwind > 0) this.tailwind = Math.max(0, this.tailwind - dt);
      if (this.gustLife > 0 || this.time >= this.nextGust) this.followWind(dt);
      if (this.plumeFlash > 0) this.plumeFlash = Math.max(0, this.plumeFlash - dt);
      if (this.carry > 0 || this.plumeLife > 0 || this.time >= this.nextPlume) this.flyPlume(dt);
      if (this.seedFlash > 0) this.seedFlash = Math.max(0, this.seedFlash - dt);
      if (this.seedLife > 0 || this.time >= this.nextSeed) this.growSeed(dt);
      if (this.craneFlash > 0) this.craneFlash = Math.max(0, this.craneFlash - dt);
      if (this.craneLife > 0 || this.time >= this.nextCrane) this.guideCrane(dt);
      if (this.airFlash > 0) this.airFlash = Math.max(0, this.airFlash - dt);
      if (this.airLife > 0 || this.time >= this.nextFlight) this.flight(dt);
      if (this.hero >= 116) this.skySkills(dt);
      else if (this.hero >= 112) this.paperSkills(dt);
      else if (this.hero >= 108) this.bloomSkills(dt);
      else if (this.hero >= 104) this.plumeSkills(dt);
      else if (this.hero >= 100) this.galeSkills(dt);
      else if (this.hero >= 96) this.glassSkills(dt);
      else if (this.hero >= 92) this.coronaSkills(dt);
      else if (this.hero >= 88) this.carillonSkills(dt);
      else if (this.hero >= 84) this.chronosSkills(dt);
      else if (this.hero >= 80) this.emberSkills(dt);
      else if (this.hero >= 76) this.spireSkills(dt);
      else if (this.hero >= 72) this.dreamSkills(dt);
      else if (this.hero >= 68) this.seaSkills(dt);
      else if (this.hero >= 64) this.meridianSkills(dt);
      else if (this.hero >= 60) this.jadeSkills(dt);
      else if (this.hero >= 56) this.citadelSkills(dt);
      else if (this.hero >= 52) this.auroraSkills(dt);
      else if (this.hero >= 48) this.dragonSkills(dt);
      else if (this.hero >= 44) this.celestialSkills(dt);
      else if (this.hero >= 40) this.solsticeSkills(dt);
      else if (this.hero >= 36) this.astralSkills(dt);
      else if (this.hero >= 32) this.groveSkills(dt);
      else if (this.hero >= 28) this.moonSkills(dt);
      if ((this.hero >= 24 && this.hero <= 27) || this.monsoon > 0) this.tempestSkills(dt);
      this.skill = Math.max(0, this.skill - dt);
      this.shield = Math.max(0, this.shield - dt);
      this.frenzy = Math.max(0, this.frenzy - dt);
      this.immunity = Math.max(0, this.immunity - dt);
      if (this.rage > 0) this.rage -= dt;
      if (this.solar > 0) {
        this.solar -= dt;
        if ((this.pulse -= dt) <= 0) {
          this.pulse = 1.01;
          this.hp = Math.min(this.maxHP, this.hp + 0.045 * this.maxHP);
          const power = this.power() * 0.36;
          for (const u of this.units) this.damage(u, power, 'skill');
          this.emit('sunwave');
        }
      }
      const wavesOpen = !this.boss && (this.version < 13 || this.time < this.level.seconds - 1.6);
      if (this.level.hazard && wavesOpen) this.regionalWaves(dt);
      if (this.skill === 0 && !this.notified) {
        this.notified = true;
        this.emit('ready');
      }
      this.spawn();
      this.activateGate();
      if (this.level.n > 1 && (this.waveTimer -= dt) <= 0 && wavesOpen) {
        const l = this.level;
        this.warn(
          this.x,
          0.21 + 0.00015 * Math.min(2600, l.n),
          Math.max(this.version >= 2 ? 0.82 : 0, 1.65 - l.n * 0.0006),
          13 + l.n * 0.014,
          null,
        );
        if (l.n >= 15) this.warn(this.x < 0 ? 0.61 : -0.61, 0.21, 1.55, 14, null);
        if (l.n > 150 && l.mode % 2) this.warn(this.x * 0.6, 0.29, 2.1, 18, null);
        this.waveTimer = (l.mode === 3 ? 4 : 6.7) - Math.min(1000, l.n) * 0.0019;
      }
      this.advanceUnits(dt);
      if (this.threats.length) this.resolveThreats(dt);
      if (this.drops.length) this.advanceDrops(dt);
      if (this.shots.length) this.advanceShots(dt);
      // Targets stay alive and stationary from compaction through the last volley in this tick.
      const firing = this.shot <= dt || this.allyTimer <= dt || (this.rainCount && this.rainTimer <= dt);
      const candidates = this.inRange;
      let readyCount = 0;
      let active = false,
        write = 0;
      // Movement alone never changes the roster. Skip a second full scan on idle frames.
      if (firing || this.needsPurge) {
        this.needsPurge = false;
        for (let i = 0; i < this.units.length; i++) {
          const u = this.units[i];
          if (u.hp > 0) {
            if (write !== i) this.units[write] = u;
            write++;
            if (u.y >= this.range || u.boss) {
              active = true;
              if (firing) candidates[readyCount++] = u;
            }
          }
        }
        if (write !== this.units.length) this.units.length = write;
      }
      if (this.hp <= 0) {
        this.status = 'lost';
        this.emit('lost');
        return;
      }
      if (this.boss && !this.units.length) {
        this.status = 'won';
        return;
      }
      if (firing && candidates.length !== readyCount) candidates.length = readyCount;
      this.targets = firing ? candidates : null;
      this.shot = Math.max(this.shot - dt, -dt);
      this.allyTimer -= dt;
      if (this.rainCount && this.units.length) {
        this.rainTimer -= dt;
        while (this.rainCount && this.rainTimer <= 0) {
          const u = this.choose(this.r() * 1.7 - 0.85);
          if (!u) {
            this.rainTimer = 0;
            break;
          }
          this.rainCount--;
          this.fire(u, this.power() * 0.08, 'bow', '#eaffad', 'sky', this.r() - 0.5);
          this.rainTimer += 0.04;
        }
      }
      if (active) {
        if (this.shot <= 0) this.shoot();
        if (this.allyTimer <= 0) {
          this.allyTimer = 0.73;
          for (const [name, type, c] of allies) {
            if (this[name]) {
              const u = this.choose(this.r() * 1.5 - 0.75);
              if (u)
                this.fire(
                  u,
                  this[name] * 7.2 * this.base * this.dmg,
                  type,
                  c,
                  name,
                  name === 'mage' ? -0.15 : 0.15,
                );
            }
          }
        }
      }
      this.targets = null;
    }
    finish(save) {
      if (!['won', 'lost'].includes(this.status)) return;
      const won = this.status === 'won',
        l = this.level,
        first = won && l.n > save.stars.length;
      const stars = won ? 1 + Number(this.hp >= this.maxHP * 0.4) + Number(this.hp >= this.maxHP * 0.8) : 0;
      const gold =
        this.coins +
        Math.floor(l.gold * (won ? (first ? 1 : 0.48) : Math.min(0.4, (0.42 * this.kills) / l.count)));
      if (!this.away) save.gold += gold;
      if (!this.away) save.kills += this.kills;
      if (this.away) {
        if (won) save.expeditions[l.n] = Math.max(stars, save.expeditions[l.n] || 0);
        this.status = 'settled';
        return { away: true, won, first: false, stars, gold: 0, score: 0, gain: 0, promoted: false };
      }
      const old = rating(save);
      const previous = bestScore(save, l.n);
      // A flawless run earns 100 extra points. Reinforcements cannot inflate this above the cap.
      const score = won
        ? baseScore(l.n, stars) +
          Math.round((this.hp / this.maxHP) * 40) +
          Math.min(40, Math.floor((this.longest * 40) / l.count)) +
          (this.escapes === 0 ? 20 : 0)
        : 0;
      const gain = Math.max(0, score - previous);
      if (won) {
        creditBoss(save.trophies ??= {}, l.foe.id, l.n, stars);
        const elapsed = Math.max(1, Math.round(this.time * 1000));
        const prior = save.records[l.n];
        if (gain > 0 || (score === previous && (!prior || prior[3] > elapsed)))
          save.records[l.n] = [score, this.hero, this.startWeapon, elapsed, this.longest];
        save.stars[l.n - 1] = Math.max(stars, save.stars[l.n - 1] || 0);
        save.next = Math.min(limit, save.stars.length + 1);
      }
      this.status = 'settled';
      return { first, gold, stars, won, score, gain, promoted: rating(save).index > old.index };
    }
  }
  return Combat;
})(typeof module !== 'undefined' ? require('./world.js') : World);
if (typeof module !== 'undefined') module.exports = Battle;
