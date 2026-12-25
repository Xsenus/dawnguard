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
    return { v: 10, n, id, setup: setup(s), steps: 0, moves: [] };
  }
  function step(b, run, cast, wall = false, dawn = false) {
    const actions = (cast ? 1 : 0) | (wall && b.canWall() ? 2 : 0) | (dawn && b.canDawn() ? 4 : 0);
    const target = Math.round(b.target * 1000000);
    const prev = run.moves.at(-1);
    if (actions || target !== (prev?.[1] ?? 0)) run.moves.push([run.steps, target, actions]);
    b.move(target / 1000000);
    if (actions & 2) b.raiseWall();
    if (cast) b.skillCast();
    if (actions & 4) b.dawnShot();
    b.tick(1 / 60);
    run.steps++;
  }
  function restore(r, save, emit = () => {}, rights = []) {
    const bad = () => {
      throw Error('Invalid run');
    };
    if (
      !r ||
      ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10].includes(r.v) ||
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
    const b = new Battle(r.n, save, undefined, r.v);
    let at = 0;
    for (let i = 0; i < r.steps; i++) {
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
          m[2] > (r.v < 5 ? 1 : r.v < 7 ? 3 : 7)
        )
          bad();
        b.move(m[1] / 1000000);
        if (m[2] & 2 && !b.raiseWall()) bad();
        if (m[2] & 1) b.skillCast();
        if (m[2] & 4 && !b.dawnShot()) bad();
        at++;
      }
      b.tick(1 / 60);
    }
    if (at !== r.moves.length) bad();
    b.emit = emit;
    return b;
  }
  return { create, step, restore, setup };
})(
  typeof module !== 'undefined'
    ? { Battle: require('./battle.js'), World: require('./world.js') }
    : { Battle, World },
);
if (typeof module !== 'undefined') module.exports = Replay;
