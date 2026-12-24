'use strict';
// A simple rule-based player, used to prove that the game can be won.
const M = require('../src/engine.js');

function place(s, type) {
  const want = M.BUILDINGS[type].needs;
  const spots = s.tiles.map((t, i) => ({ t, x: i % M.W, y: Math.floor(i / M.W) }))
    .filter(({ t }) => !t.b && t.terrain !== 'crater' && (want ? t.terrain === want : true));
  const rank = type === 'solar' ? { peak: 0, plain: 1, ice: 2 } : { plain: 0, peak: 1, ice: want ? 0 : 2 };
  spots.sort((a, b) => rank[a.t.terrain] - rank[b.t.terrain]);
  return spots.length > 0 && M.build(s, type, spots[0].x, spots[0].y) === null;
}

function nextBuild(s) {
  const n = {};
  for (const { b } of M.buildings(s)) n[b.type] = (n[b.type] || 0) + 1;
  const c = (t) => n[t] || 0;
  // Plan for everyone the housing could hold after the next habitat.
  const target = Math.min(M.housing(s), s.population * 1.25 + 600);
  const eat = (r) => target * M.NEEDS[r];
  const night = M.nightOutlook(s);
  const peaksFree = s.tiles.some((t) => t.terrain === 'peak' && !t.b);
  if (night.demand + 6 > night.gen) return peaksFree ? 'solar' : 'reactor';
  if (c('mine') * 10 < eat('water') + c('electrolyzer') * 3 + c('greenhouse') * 2 + 3) return 'mine';
  if (c('electrolyzer') * 12 + c('greenhouse') < eat('oxygen') + 1) return 'electrolyzer';
  if (c('greenhouse') * 10 < eat('food') + 1) return 'greenhouse';
  if (c('smelter') < 1 + s.population / 1500 && c('smelter') < 6) return 'smelter';
  if (c('depot') < s.population / 3000) return 'depot';
  if (M.housing(s) - s.population < 600 + s.population * 0.25 && M.housing(s) < M.GOAL + 500) return 'habitat';
  return null;
}

function play(seed, maxDays) {
  const s = M.newGame(seed);
  while (s.status === 'playing' && s.day < maxDays) {
    for (const { x, y, b } of M.buildings(s)) if (b.damaged) M.repair(s, x, y);
    for (let type; (type = nextBuild(s)) && place(s, type);) { /* keep building */ }
    M.tick(s);
  }
  return s;
}
module.exports = { play };
