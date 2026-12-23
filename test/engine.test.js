'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/engine.js');
const { play } = require('./bot.js');

const find = (s, terrain) => {
  const i = s.tiles.findIndex((t) => t.terrain === terrain && !t.b);
  return [i % M.W, Math.floor(i / M.W)];
};
const rich = (seed = 1) => { const s = M.newGame(seed); s.stock.metal = 5000; return s; };

test('the same seed always gives the same game', () => {
  const a = M.newGame(42), b = M.newGame(42);
  for (let i = 0; i < 60; i++) { M.tick(a); M.tick(b); }
  assert.deepEqual(a, b);
  assert.notDeepEqual(M.newGame(1).tiles, M.newGame(2).tiles);
});

test('every map has the ice and peaks a base needs', () => {
  for (let seed = 0; seed < 300; seed++) {
    const s = M.newGame(seed);
    const count = (k) => s.tiles.filter((t) => t.terrain === k).length;
    assert.equal(count('ice'), 12);
    assert.equal(count('peak'), 6);
    assert.equal(s.tiles.filter((t) => t.b).length, 1);
  }
});

test('building charges metal and enforces placement rules', () => {
  const s = M.newGame(7);
  const plain = find(s, 'plain');
  const metal = s.stock.metal;
  assert.equal(M.build(s, 'solar', ...plain), null);
  assert.equal(s.stock.metal, metal - M.BUILDINGS.solar.cost);
  assert.match(M.build(s, 'solar', ...plain), /already/);
  assert.match(M.build(s, 'solar', ...find(s, 'crater')), /Craters/);
  assert.match(M.build(s, 'mine', ...find(s, 'plain')), /on ice/);
  assert.match(M.build(s, 'solar', -1, 0), /Outside/);
  assert.match(M.build(s, 'lander', ...find(s, 'plain')), /Unknown/);
  s.stock.metal = 5;
  assert.match(M.build(s, 'solar', ...find(s, 'plain')), /Needs 20 metal/);
  assert.equal(s.stock.metal, 5);
});

test('solar works at night only on a peak', () => {
  const s = rich();
  const [x, y] = find(s, 'plain');
  const [px, py] = find(s, 'peak');
  M.build(s, 'solar', x, y);
  M.build(s, 'solar', px, py);
  M.tick(s);
  assert.equal(s.tiles[M.index(x, y)].b.state, 'running');
  s.day = 14;
  M.tick(s);
  assert.equal(s.tiles[M.index(x, y)].b.state, 'dark');
  assert.equal(s.tiles[M.index(px, py)].b.state, 'running');
});

test('machines stop when an input runs out', () => {
  const s = rich();
  const [x, y] = find(s, 'plain');
  M.build(s, 'electrolyzer', x, y);
  s.stock.water = 0;
  M.tick(s);
  assert.equal(s.tiles[M.index(x, y)].b.state, 'no water');
});

test('forecast predicts the next day without changing the state', () => {
  const s = rich();
  M.build(s, 'greenhouse', ...find(s, 'plain'));
  const copy = M.clone(s);
  const f = M.forecast(s);
  assert.deepEqual(s, copy);
  M.tick(s);
  for (const r of ['power', 'water', 'food', 'oxygen']) {
    assert.ok(Math.abs(s.stock[r] - copy.stock[r] - f.net[r]) < 1e-9, r);
  }
});

test('damage, repair, switches and demolition', () => {
  const s = rich();
  const at = find(s, 'plain');
  M.build(s, 'habitat', ...at);
  const b = s.tiles[M.index(...at)].b;
  assert.equal(M.housing(s), 600);
  b.damaged = true;
  assert.equal(M.housing(s), 100);
  assert.equal(M.refund(b), 0);
  assert.equal(M.repair(s, ...at), null);
  assert.equal(M.housing(s), 600);
  assert.equal(M.toggle(s, ...at), null);
  assert.equal(b.on, false);
  assert.equal(M.demolish(s, ...at), null);
  assert.equal(M.housing(s), 100);
  assert.match(M.demolish(s, M.W / 2, M.H / 2), /lander stays/);
});

test('a neglected base is eventually abandoned', () => {
  const s = M.newGame(3);
  while (s.status === 'playing' && s.day < 1000) M.tick(s);
  assert.equal(s.status, 'lost');
  assert.equal(s.population, 0);
  const day = s.day;
  M.tick(s);
  assert.equal(s.day, day);
});

test('sensible play reaches statehood on many maps', () => {
  for (let seed = 0; seed < 50; seed++) {
    const s = play(seed, 400);
    assert.equal(s.status, 'won', `seed ${seed}`);
    assert.ok(s.wonOn > 100, `seed ${seed} was too easy: day ${s.wonOn}`);
    for (const r of M.RESOURCES) assert.ok(s.stock[r] >= 0 && Number.isFinite(s.stock[r]));
  }
});

test('saves round-trip and bad saves are rejected', () => {
  const s = play(5, 60);
  const t = M.deserialize(M.serialize(s));
  assert.deepEqual(t, s);
  M.tick(s); M.tick(t);
  assert.deepEqual(t, s);
  for (const bad of ['', 'null', '{}', '[1]', '{"version":1}', M.serialize({ ...s, tiles: [] })]) {
    assert.equal(M.deserialize(bad), null);
  }
});
