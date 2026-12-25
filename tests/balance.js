const World = require('../src/world.js'),
  Battle = require('../src/battle.js');
const { fresh, stage, cost, upgrades, weapons } = World;
function spend(s) {
  const weights = [2, 1.3, 1.1, 1.25, 1.1];
  while (true) {
    const choices = upgrades
      .map((u, i) => i)
      .filter((i) => s.levels[i] < upgrades[i][3] && cost(i, s.levels[i]) <= s.gold);
    choices.sort((a, b) => s.levels[a] / weights[a] - s.levels[b] / weights[b]);
    if (!choices.length) return;
    const i = choices[0];
    s.gold -= cost(i, s.levels[i]);
    s.levels[i]++;
  }
}
function simulate(n, s, bot = true, step = 1 / 30, record = null) {
  const b = new Battle(n, s);
  for (let i = 0; i < 180 / step && b.status === 'battle'; i++) {
    let cast = false;
    if (bot && i % 4 === 0) {
      const o = b.gate?.options;
      let target = b.units.find((u) => u.y > 0.41)?.x ?? b.boss?.x ?? 0;
      if (o) {
        const score = (q) =>
          ({
            add: 10,
            mul: b.followers > 8 ? 15 : 7,
            drain: -10,
            power: 12,
            weapon: 5,
            guard: 10,
            mage: 11,
            eagle: 9,
            dwarf: 10,
            speed: 14,
            heal: b.hp / b.maxHP < 0.65 ? 15 : 1,
            rain: 3,
            ward: 6,
          })[q.kind];
        target = score(o[0]) >= score(o[1]) ? -0.35 : 0.35;
      }
      const danger = b.threats.filter((a) => a.life < 0.6);
      if (danger.length)
        target =
          [-0.82, -0.5, -0.2, 0, 0.2, 0.5, 0.82]
            .filter((x) => danger.every((a) => Math.abs(a.x - x) > a.radius + 0.03))
            .sort((a, c) => Math.abs(a - b.x) - Math.abs(c - b.x))[0] ?? target;
      b.move(target);
      cast = !!(b.units.length > 2 || b.boss);
    }
    if (record) record(b, cast);
    else {
      if (cast) b.skillCast();
      b.tick(step);
    }
  }
  return b;
}
if (require.main === module) {
  let s = fresh(),
    lost = [],
    times = 0,
    stars = 0,
    maxEsc = 0;
  for (let n = 1; n <= World.limit; n++) {
    spend(s);
    s.weapon = weapons.findLastIndex((w) => w[1] <= n);
    const b = simulate(n, s, true, 1 / 60);
    if (b.status !== 'won') lost.push(n);
    times += b.time;
    stars += b.hp / b.maxHP;
    maxEsc = Math.max(maxEsc, b.escapes);
    if (n < 11 || n % 50 === 0 || n === World.limit - 1)
      console.log(
        n,
        s.weapon,
        s.levels,
        b.kills,
        b.escapes,
        b.hp.toFixed(1),
        b.time.toFixed(1),
        b.followers,
        b.boss?.max,
      );
    if (b.status === 'won' && !lost.length) b.finish(s);
    else s.gold += stage(n).gold;
  }
  console.log({
    lost: lost.length,
    first: lost.slice(0, 40),
    time: times,
    health: stars / World.limit,
    maxEsc,
    completed: s.stars.length,
  });
  if (lost.length) process.exitCode = 1;
}
module.exports = { spend, simulate };
