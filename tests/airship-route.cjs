'use strict';
// Exercise real input recording in all four new regions, with only gear available at level 12201.
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const W = require('../src/world');
const Replay = require('../src/replay');
const { simulate } = require('./balance');
const s = W.read({ ...W.fresh(), stars: Array(12200).fill(1), levels: W.upgrades.map((u) => u[3]) });
let guns = 0,
  cargo = 0,
  flocks = 0,
  marks = 0,
  awakenings = 0,
  wards = 0,
  flares = 0,
  gusts = 0,
  facets = 0,
  spectra = 0,
  beams = 0,
  freezes = 0,
  peals = 0,
  reclaims = 0,
  beats = 0,
  perfect = 0,
  assaults = 0,
  refuges = 0,
  loops = 0,
  threads = 0,
  surges = 0,
  crests = 0,
  summons = 0,
  lit = 0,
  pearls = 0,
  catches = 0,
  unions = 0,
  twins = 0,
  parries = 0,
  interrupts = 0,
  crystals = 0,
  shots = 0,
  walls = 0;
for (let n = 12201; n <= W.limit; n++) {
  const i = Math.floor((n - 12201) / 100);
  Object.assign(s, {
    hero: 116 + i,
    weapon: 124 + i,
    heart: i + 1,
    banner: 1 + (i % 3),
    engraving: i % 2 ? 56 : 55,
  });
  assert.ok(W.ranked(s));
  const run = Replay.create(n, s, randomUUID());
  const copy = W.read(s);
  const battle = simulate(n, s, true, 1 / 60, (b, cast) => {
    const danger = b.threats.some((a) => a.life < 0.34 && Math.abs(a.x - b.x) <= a.radius);
    if (b.crystal && !b.threats.some((a) => a.life < 0.6)) b.move(b.crystal.x);
    // Bank a shot in the closing wave. Aim when the boss telegraphs a strike.
    const duel = b.boss?.hp > 0;
    if (!duel && b.echoLife > 0 && b.canDawn() && !danger) b.move(b.echoX > 0 ? -0.75 : 0.75);
    if (duel && b.canDawn()) b.move(b.boss.x);
    const interrupt = duel && b.interruptWindow() && Math.abs(b.x - b.boss.x) <= b.dawnWidth;
    if (!duel && b.gate?.paired && b.gate.y > 0.53 && !b.threats.some((a) => a.life < 0.65)) b.move(0);
    if (!duel && b.star && !b.threats.some((a) => a.life < 0.7)) b.move(b.star.x);
    if (!duel && b.pearl && !b.threats.some((a) => a.life < 0.7)) b.move(b.pearl.x);
    if (!duel && b.lantern && !b.threats.some((a) => a.life < 0.7))
      b.move(b.lantern.pulse === 1 ? -0.56 : 0.56);
    if (!duel && b.perch && !b.threats.some((a) => a.life < 0.7)) b.move(0);
    if (!duel && b.thread && !b.threats.some((q) => q.life < 0.65))
      b.move(b.thread.stretched ? b.thread.x : b.thread.x < 0 ? 0.86 : -0.86);
    if (!duel && b.pact && !b.threats.some((q) => q.life < 0.65))
      b.move((b.assaults + b.refuges) % 2 ? 0.56 : -0.56);
    if (duel && b.traceLife > 0 && !b.threats.some((q) => q.life < 0.44)) b.move(b.traceX);
    if (!duel && b.chimeLife > 0 && !danger) b.move(b.chimeMask === 1 ? 0.61 : -0.61);
    if (!duel && b.sunLife > 0 && !danger) b.move(n % 2 ? b.dialX : b.dialX > 0 ? -0.86 : 0.86);
    if (!duel && b.facetLife > 0 && !danger)
      b.move(!(b.facetMask & 1) ? -0.64 : !(b.facetMask & 2) ? 0 : 0.64);
    if (b.gustLife > 0 && !danger && !duel) b.move(b.gustX);
    if (!danger && !duel) {
      if (b.plumeLife > 0) b.move(b.plumeX);
      if (b.carry > 0) b.move(b.wards > b.flares ? b.plumeX : 0);
    }
    if (b.seedLife > 0 && !duel && !b.threats.some((q) => q.life < 0.8))
      b.move(b.planted ? (b.seedX > 0 ? -0.6 : 0.6) : b.seedX);
    if (b.craneLife > 0 && !duel && !b.threats.some((q) => q.life < 0.7)) b.move(b.craneX);
    Replay.step(
      b,
      run,
      cast && b.skill === 0 && (!duel || !b.canDawn()),
      danger,
      duel ? interrupt : b.echoReady(),
      b.inTime() || (b.beats === 0 && b.canDrum()) || b.fullTide() || (b.surges === 0 && b.canTide()),
      b.canBombard() && b.airShots <= b.cargo && Math.abs(b.airX) < 0.18,
    );
  });
  assert.equal(battle.status, 'won', 'Level ' + n);
  const restored = Replay.restore(run, copy);
  assert.equal(battle.interrupts, restored.interrupts);
  assert.equal(restored.parries, battle.parries);
  assert.equal(restored.twins, battle.twins);
  assert.equal(restored.unions, battle.unions);
  assert.equal(restored.catches, battle.catches);
  catches += battle.catches;
  assert.equal(restored.pearls, battle.pearls);
  pearls += battle.pearls;
  assert.equal(restored.lit, battle.lit);
  lit += battle.lit;
  assert.equal(restored.summons, battle.summons);
  summons += battle.summons;
  assert.equal(restored.surges, battle.surges);
  assert.equal(restored.crests, battle.crests);
  surges += battle.surges;
  crests += battle.crests;
  assert.equal(restored.loops, battle.loops);
  assert.equal(restored.threads, battle.threads);
  loops += battle.loops;
  threads += battle.threads;
  assert.equal(restored.assaults, battle.assaults);
  assert.equal(restored.refuges, battle.refuges);
  assaults += battle.assaults;
  refuges += battle.refuges;
  assert.equal(restored.beats, battle.beats);
  assert.equal(restored.perfectBeats, battle.perfectBeats);
  beats += battle.beats;
  perfect += battle.perfectBeats;
  assert.equal(restored.reclaims, battle.reclaims);
  reclaims += battle.reclaims;
  assert.equal(restored.peals, battle.peals);
  peals += battle.peals;
  assert.equal(restored.sunBeams, battle.sunBeams);
  assert.equal(restored.sunWaves, battle.sunWaves);
  beams += battle.sunBeams;
  freezes += battle.sunWaves;
  assert.equal(restored.collectedFacets, battle.collectedFacets);
  assert.equal(restored.spectra, battle.spectra);
  facets += battle.collectedFacets;
  spectra += battle.spectra;
  assert.equal(restored.gusts, battle.gusts);
  gusts += battle.gusts;
  assert.equal(restored.wards, battle.wards);
  assert.equal(restored.flares, battle.flares);
  wards += battle.wards;
  flares += battle.flares;
  assert.equal(restored.awakenings, battle.awakenings);
  awakenings += battle.awakenings;
  assert.equal(restored.marks, battle.marks);
  assert.equal(restored.flocks, battle.flocks);
  flocks += battle.flocks;
  marks += battle.marks;
  assert.equal(restored.airShots, battle.airShots);
  assert.equal(restored.cargo, battle.cargo);
  guns += battle.airShots;
  cargo += battle.cargo;
  unions += battle.unions;
  twins += battle.twins;
  parries += battle.parries;
  interrupts += battle.interrupts;
  assert.equal(battle.dawns, restored.dawns);
  assert.equal(battle.gems, restored.gems);
  assert.ok(battle.gems > 0);
  crystals += battle.gems;
  assert.deepEqual(battle.finish(s), restored.finish(copy));
  assert.deepEqual(s, copy);
  shots += battle.dawns;
  walls += battle.walls;
  if (n % 100 === 0)
    console.log(
      n,
      W.heroes[s.hero][0],
      'completed',
      shots,
      'shots,',
      walls,
      'walls and',
      crystals,
      'crystals and',
      twins,
      'twins',
      unions,
      'pairs',
      catches,
      'stars',
      pearls,
      'pearls',
      lit,
      'flashes',
      summons,
      'falcons',
      facets,
      'facets',
      gusts,
      'winds',
      awakenings,
      'awakenings',
      guns,
      'broadsides',
      cargo,
      'supplies',
      marks,
      'marks',
      flocks,
      'flocks',
      wards,
      'wards',
      flares,
      'flares',
      spectra,
      'spectra',
      beams,
      'beams',
      freezes,
      'freezes',
      peals,
      'peals',
      reclaims,
      'traces',
      beats,
      'beats',
      perfect,
      'in time',
      assaults,
      'assaults',
      refuges,
      'refuges',
      threads,
      'threads',
      loops,
      'loops',
      surges,
      'waves',
      crests,
      'crests',
      parries,
      'parries',
      interrupts,
      'interrupts so far',
    );
}
assert.ok(
  beats > perfect &&
    perfect > 400 &&
    spectra > 0 &&
    guns > 500 &&
    cargo > 500 &&
    flocks > 500 &&
    marks >= 3 * flocks &&
    awakenings > 500 &&
    wards > 400 &&
    flares > 400 &&
    gusts > 400 &&
    facets >= 3 * spectra &&
    beams > 0 &&
    freezes > 0 &&
    peals > 0 &&
    reclaims > 0 &&
    assaults > 400 &&
    refuges > 400 &&
    loops > 400 &&
    surges > crests &&
    crests > 400 &&
    summons > 400 &&
    lit > 400 &&
    pearls > 400 &&
    catches > 400 &&
    unions > 0 &&
    twins > 0 &&
    parries > 0 &&
    shots > 0 &&
    walls > 0 &&
    interrupts > 0,
);
