'use strict';
// The same 60 Hz simulation is used on both devices and on the server.
// A checkpoint contains controls, never a serialised graph of enemies or projectiles.
const Replay = (({ Battle, World }) => {
  const limit = 10800;
  function setup(s) {
    return [
      s.hero,
      s.weapon,
      s.relic,
      ...s.levels,
      ...(s.heart ? ['heart', s.heart] : []),
      ...(s.engraving ? [s.rune || 0, s.engraving] : s.rune ? [s.rune] : []),
    ];
  }
  function create(n, s, id) {
    return { v: World.combatVersion, n, id, setup: setup(s), steps: 0, moves: [] };
  }
  function step(b, run, cast, wall = false, dawn = false, tide = false, broadside = false) {
    const actions =
      (broadside && b.canBombard() ? 32 : 0) |
      (cast ? 1 : 0) |
      (wall && b.canWall() ? 2 : 0) |
      (dawn && b.canDawn() ? 4 : 0) |
      (tide && b.canTide() ? 8 : tide && b.canDrum() ? 16 : 0);
    const target = Math.round(b.target * 1000000);
    const prev = run.moves.at(-1);
    if (actions || target !== (prev?.[1] ?? 0)) run.moves.push([run.steps, target, actions]);
    b.move(target / 1000000);
    if (actions & 32) b.bombard();
    if (actions & 2) b.raiseWall();
    if (cast) b.skillCast();
    if (actions & 4) b.dawnShot();
    if (actions & 8) b.tideShot();
    if (actions & 16) b.beatDrum();
    b.tick(1 / 60);
    run.steps++;
  }
  function replay(r, save, emit, rights, prior) {
    const bad = () => {
      throw Error('Invalid run');
    };
    if (
      !r ||
      ![
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28,
        29, 30,
      ].includes(r.v) ||
      (r.v < 29 &&
        (r.n > 12200 ||
          save.hero >= 116 ||
          save.weapon >= 124 ||
          save.engraving > 54 ||
          save.relic >= 122)) ||
      (r.v < 28 &&
        (r.n > 11800 ||
          save.hero >= 112 ||
          save.weapon >= 120 ||
          save.engraving > 52 ||
          save.relic >= 118)) ||
      (r.v < 27 &&
        (r.n > 11400 ||
          save.hero >= 108 ||
          save.weapon >= 116 ||
          save.engraving > 50 ||
          save.relic >= 114)) ||
      (r.v < 26 &&
        (r.n > 11000 ||
          save.hero >= 104 ||
          save.weapon >= 112 ||
          save.engraving > 48 ||
          save.relic >= 110)) ||
      (r.v < 25 &&
        (r.n > 10600 ||
          save.hero >= 100 ||
          save.weapon >= 108 ||
          save.engraving > 46 ||
          save.relic >= 106)) ||
      (r.v < 24 &&
        (r.n > 10200 || save.hero >= 96 || save.weapon >= 104 || save.engraving > 44 || save.relic >= 102)) ||
      (r.v < 23 &&
        (r.n > 9800 || save.hero >= 92 || save.weapon >= 100 || save.engraving > 42 || save.relic >= 98)) ||
      (r.v < 22 &&
        (r.n > 9400 || save.hero >= 88 || save.weapon >= 96 || save.engraving > 40 || save.relic >= 94)) ||
      (r.v < 21 &&
        (r.n > 9000 || save.hero >= 84 || save.weapon >= 92 || save.engraving > 38 || save.relic >= 90)) ||
      (r.v < 20 &&
        (r.n > 8600 || save.hero >= 80 || save.weapon >= 88 || save.engraving > 36 || save.relic >= 86)) ||
      (r.v < 19 &&
        (r.n > 8200 || save.hero >= 76 || save.weapon >= 84 || save.engraving > 34 || save.relic >= 82)) ||
      (r.v < 18 &&
        (r.n > 7800 || save.hero >= 72 || save.weapon >= 80 || save.engraving > 32 || save.relic >= 78)) ||
      (r.v < 17 &&
        (r.n > 7400 || save.hero >= 68 || save.weapon >= 76 || save.engraving > 30 || save.relic >= 74)) ||
      (r.v < 16 &&
        (r.n > 7000 || save.hero >= 64 || save.weapon >= 72 || save.engraving > 28 || save.relic >= 70)) ||
      (r.v < 15 &&
        (r.n > 6600 || save.hero >= 60 || save.weapon >= 68 || save.engraving > 26 || save.relic >= 66)) ||
      (r.v < 14 &&
        (r.n > 6200 || save.hero >= 56 || save.weapon >= 64 || save.engraving > 24 || save.relic >= 62)) ||
      (r.v < 13 &&
        (r.n > 5800 || save.hero >= 52 || save.weapon >= 60 || save.engraving > 22 || save.relic >= 58)) ||
      (r.v < 12 &&
        (r.n > 5400 || save.hero >= 48 || save.weapon >= 56 || save.engraving > 20 || save.relic >= 54)) ||
      (r.v < 11 &&
        (r.n > 5000 || save.hero >= 44 || save.weapon >= 52 || save.engraving > 18 || save.relic >= 50)) ||
      (r.v < 10 &&
        (r.n > 4600 || save.hero >= 40 || save.weapon >= 48 || save.engraving > 16 || save.relic >= 46)) ||
      (r.v < 9 &&
        (r.n > 4200 || save.hero >= 36 || save.weapon >= 44 || save.engraving > 14 || save.relic >= 42)) ||
      (r.v < 8 &&
        (r.n > 3800 ||
          save.heart ||
          save.hero >= 32 ||
          save.weapon >= 40 ||
          save.engraving > 12 ||
          save.relic >= 38)) ||
      (r.v < 7 &&
        (r.n > 3400 || save.hero >= 28 || save.weapon >= 36 || save.engraving > 10 || save.relic >= 34)) ||
      (r.v < 6 &&
        (r.n > 3000 || save.hero >= 24 || save.weapon >= 32 || save.engraving > 8 || save.relic >= 30)) ||
      (r.v < 5 &&
        (r.n > 2600 || save.hero >= 20 || save.weapon >= 28 || save.engraving > 6 || save.relic >= 26)) ||
      (r.v < 4 &&
        (r.n > 2200 || save.hero >= 16 || save.weapon >= 24 || save.engraving > 4 || save.relic >= 22)) ||
      (r.v < 3 &&
        (r.n > 1800 || save.hero >= 12 || save.weapon >= 20 || save.engraving || save.relic >= 18)) ||
      (r.v === 1 && (r.n > 1400 || save.hero >= 8 || save.weapon >= 16 || save.rune > 4)) ||
      !Number.isInteger(r.n) ||
      r.n < 1 ||
      r.n > World.limit ||
      (r.n > save.next && !World.access(save, rights, 'map')) ||
      typeof r.id !== 'string' ||
      !/^[a-z0-9-]{16,64}$/.test(r.id) ||
      !Number.isInteger(r.steps) ||
      r.steps < 0 ||
      r.steps > limit ||
      !Array.isArray(r.moves) ||
      r.moves.length > r.steps ||
      !Array.isArray(r.setup) ||
      JSON.stringify(r.setup) !== JSON.stringify(setup(save))
    )
      bad();
    // A worker can consume a private, previously verified prefix exactly once.
    // All headers and the current expedition permission above are checked on every request.
    const reuse =
      prior &&
      prior.run.n === r.n &&
      prior.run.v === r.v &&
      prior.run.id === r.id &&
      prior.next === save.next &&
      prior.run.steps <= r.steps &&
      prior.run.setup.length === r.setup.length &&
      prior.run.setup.every((value, i) => value === r.setup[i]) &&
      prior.run.moves.length <= r.moves.length &&
      prior.run.moves.every((m, i) => {
        const next = r.moves[i];
        return (
          Array.isArray(next) && next.length === 3 && m[0] === next[0] && m[1] === next[1] && m[2] === next[2]
        );
      });
    const b = reuse ? prior.battle : new Battle(r.n, save, undefined, r.v);
    let at = reuse ? prior.run.moves.length : 0;
    for (let i = reuse ? prior.run.steps : 0; i < r.steps; i++) {
      if (b.status !== 'battle') bad();
      const m = r.moves[at];
      if (m?.[0] === i) {
        if (
          !Array.isArray(m) ||
          m.length !== 3 ||
          !Number.isInteger(m[1]) ||
          Math.abs(m[1]) > 860000 ||
          !Number.isInteger(m[2]) ||
          m[2] < 0 ||
          m[2] > (r.v < 5 ? 1 : r.v < 7 ? 3 : r.v < 17 ? 7 : r.v < 20 ? 15 : r.v < 29 ? 31 : 63)
        )
          bad();
        b.move(m[1] / 1000000);
        if (m[2] & 32 && !b.bombard()) bad();
        if (m[2] & 2 && !b.raiseWall()) bad();
        if (m[2] & 1) b.skillCast();
        if (m[2] & 4 && !b.dawnShot()) bad();
        if (m[2] & 8 && !b.tideShot()) bad();
        if (m[2] & 16 && !b.beatDrum()) bad();
        at++;
      }
      b.tick(1 / 60);
    }
    if (at !== r.moves.length) bad();
    b.emit = emit;
    return b;
  }
  function restore(r, save, emit = () => {}, rights = []) {
    return replay(r, save, emit, rights);
  }
  // The cache belongs to one worker. It never accepts a snapshot supplied by a client.
  function verifier() {
    const cache = new Map();
    return ({ player, run, state, checkpoint, rights = [] }) => {
      const key = player && JSON.stringify([player, run.id]);
      const prior = key && cache.get(key);
      cache.delete(key);
      const battle = replay(run, state, () => {}, rights, prior);
      if (key && checkpoint && battle.status === 'battle') {
        if (cache.size >= 4) cache.delete(cache.keys().next().value);
        cache.set(key, { run, next: state.next, battle });
      }
      return battle;
    };
  }
  return { create, step, restore, setup, verifier };
})(
  typeof module !== 'undefined'
    ? { Battle: require('./battle.js'), World: require('./world.js') }
    : { Battle, World },
);
if (typeof module !== 'undefined') module.exports = Replay;
