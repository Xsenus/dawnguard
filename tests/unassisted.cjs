'use strict';
// The same bot and normal rewards, with the optional gate bonus disabled for this process.
const assert = require('node:assert/strict');
const W = require('../src/world'),
  Battle = require('../src/battle'),
  { spend, simulate } = require('./balance');
const s = W.fresh(),
  losses = [];
Battle.prototype.holdSeal = function () {
  this.pact = null;
};
Battle.prototype.collectTrace = function () {
  this.traceLife = 0;
};
Battle.prototype.followThread = function () {
  this.thread = null;
};
Battle.prototype.holdPerch = function () {
  this.perch = null;
};
Battle.prototype.followLantern = function () {
  this.nextLantern = Infinity;
};
Battle.prototype.followPearl = function () {
  this.nextPearl = Infinity;
};
Battle.prototype.followStar = function () {
  this.nextStar = Infinity;
};
Battle.prototype.atUnion = () => false;
Battle.prototype.collectFacets = function () {
  this.facetLife = 0;
};
Battle.prototype.flight = function () {
  this.nextFlight = Infinity;
};
Battle.prototype.guideCrane = function () {
  this.nextCrane = Infinity;
};
Battle.prototype.growSeed = function () {
  this.nextSeed = Infinity;
};
Battle.prototype.flyPlume = function () {
  this.nextPlume = Infinity;
};
Battle.prototype.followWind = function () {
  this.nextGust = Infinity;
};
Battle.prototype.onSeal = () => false;
Battle.prototype.signal = function () {
  this.nextBeacon = Infinity;
};
for (let n = 1; n <= W.limit; n++) {
  spend(s);
  s.weapon = W.weapons.findLastIndex((w) => w[1] <= n);
  const b = simulate(n, s, true, 1 / 60);
  assert.equal(
    b.unions +
      b.precision +
      b.walls +
      b.beacons +
      b.catches +
      b.pearls +
      b.lit +
      b.summons +
      b.surges +
      b.threads +
      b.loops +
      b.assaults +
      b.refuges +
      b.beats +
      b.reclaims +
      b.chimes +
      b.peals +
      b.sunBeams +
      b.sunWaves +
      b.collectedFacets +
      b.gusts +
      b.wards +
      b.flares +
      b.awakenings +
      b.marks +
      b.cargo +
      b.airShots,
    0,
  );
  if (b.status !== 'won') {
    losses.push(n);
    s.stars.push(1);
    s.gold += W.stage(n).gold;
    s.next = n + 1;
  } else b.finish(s);
}
assert.deepEqual(losses, []);
console.log(
  s.stars.length,
  'campaign wins without precise gates, wall beacons, stars pearls lanterns falcons tides loops pacts drums traces bells sundial facets wind feathers seeds cranes or airships',
);
