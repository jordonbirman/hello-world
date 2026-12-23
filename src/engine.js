/*
 * MoonBase simulation engine.
 * No DOM access: the browser loads it as a plain script (so index.html works
 * from file://) and Node loads it with require() for the tests.
 * State is plain JSON, including the random generator, so saves are exact.
 */
(function (root) {
  'use strict';

  const W = 12, H = 10;
  const DAYLIGHT = 14;          // Earth days of sun, then the same of darkness
  const CYCLE = DAYLIGHT * 2;
  const SHUTTLE_EVERY = 7;
  const GOAL = 13000;           // residents needed to petition for statehood
  const MILESTONES = [500, 2000, 5000, 10000];
  const RESOURCES = ['power', 'water', 'oxygen', 'food', 'metal'];
  const NEEDS = { oxygen: 0.005, food: 0.005, water: 0.0025 }; // per resident per day
  const EVENT_START_DAY = 12;

  // `uses` and `makes` are per day. Lower `priority` gets power first.
  const BUILDINGS = {
    lander: { name: 'Lander', cost: 0, uses: {}, makes: { power: 8 }, store: { power: 100, water: 150, oxygen: 150, food: 150, metal: 400 }, housing: 100, fixed: true, info: 'Where it all began. Has a small generator, storage and 100 bunks.' },
    solar: { name: 'Solar array', cost: 20, uses: {}, makes: { power: 12 }, info: 'Works only in sunlight, except on a peak, where the sun never sets.' },
    battery: { name: 'Battery bank', cost: 25, uses: {}, makes: {}, store: { power: 200 }, info: 'Stores 200 power for the two-week night.' },
    reactor: { name: 'Reactor', cost: 220, uses: {}, makes: { power: 40 }, info: 'Steady power, day and night.' },
    mine: { name: 'Ice mine', cost: 30, uses: { power: 3 }, makes: { water: 10 }, needs: 'ice', priority: 1, info: 'Melts crater ice into water. Must be built on ice.' },
    electrolyzer: { name: 'Electrolyzer', cost: 35, uses: { power: 5, water: 3 }, makes: { oxygen: 12 }, priority: 2, info: 'Splits water into breathable oxygen.' },
    greenhouse: { name: 'Greenhouse', cost: 40, uses: { power: 5, water: 2 }, makes: { food: 10, oxygen: 1 }, priority: 3, info: 'Grows food, plus a little oxygen.' },
    smelter: { name: 'Smelter', cost: 45, uses: { power: 8 }, makes: { metal: 4 }, priority: 4, info: 'Turns regolith into metal for building.' },
    habitat: { name: 'Habitat', cost: 50, uses: { power: 2 }, makes: {}, housing: 500, priority: 0, info: 'Pressurized homes for 500 residents.' },
    depot: { name: 'Depot', cost: 30, uses: {}, makes: {}, store: { water: 200, oxygen: 200, food: 200, metal: 200 }, info: 'Raises storage for everything except power by 200.' },
  };
  const BUILD_ORDER = ['solar', 'battery', 'mine', 'electrolyzer', 'greenhouse', 'habitat', 'smelter', 'reactor', 'depot'];

  /* ---------- helpers ---------- */

  function random(s) { // mulberry32
    s.rng = (s.rng + 0x6d2b79f5) | 0;
    let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const pick = (s, list) => list[Math.floor(random(s) * list.length)];
  const index = (x, y) => y * W + x;
  const inside = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < W && y < H;
  const clone = (s) => JSON.parse(JSON.stringify(s));
  const isDay = (day) => day % CYCLE < DAYLIGHT;
  const daysToFlip = (day) => DAYLIGHT - (day % DAYLIGHT);

  function log(s, kind, text) {
    s.log.push({ day: s.day, kind, text });
    if (s.log.length > 60) s.log.shift();
  }

  function buildings(s) {
    const out = [];
    s.tiles.forEach((t, i) => { if (t.b) out.push({ i, x: i % W, y: Math.floor(i / W), tile: t, b: t.b, def: BUILDINGS[t.b.type] }); });
    return out;
  }

  /* ---------- setup ---------- */

  function newGame(seed) {
    seed = seed >>> 0;
    const s = {
      version: 1, seed, rng: seed | 0, day: 0, population: 100, peak: 100,
      stock: { power: 100, water: 100, oxygen: 100, food: 100, metal: 260 },
      tiles: Array.from({ length: W * H }, () => ({ terrain: 'plain', b: null })),
      flare: 0, reached: 0, status: 'playing', wonOn: null, shortages: [], log: [],
    };
    const cx = Math.floor(W / 2), cy = Math.floor(H / 2);
    const scatter = (terrain, clusters, size) => {
      for (let c = 0; c < clusters; c++) {
        let left = size, x = 0, y = 0, tries = 0;
        while (left > 0 && tries++ < 500) {
          if (left === size) { x = Math.floor(random(s) * W); y = Math.floor(random(s) * H); }
          else { x += Math.floor(random(s) * 3) - 1; y += Math.floor(random(s) * 3) - 1; }
          x = Math.max(0, Math.min(W - 1, x)); y = Math.max(0, Math.min(H - 1, y));
          const t = s.tiles[index(x, y)];
          if (t.terrain === 'plain' && !(x === cx && y === cy)) { t.terrain = terrain; left--; }
        }
      }
    };
    scatter('ice', 3, 4);
    scatter('peak', 2, 3);
    scatter('crater', 5, 2);
    s.tiles[index(cx, cy)].b = { type: 'lander', on: true, damaged: false, state: 'running' };
    log(s, 'info', 'Touchdown. 100 settlers, one lander, and 14 days until sunset.');
    return s;
  }

  /* ---------- derived values ---------- */

  function capacity(s) {
    const cap = { power: 0, water: 0, oxygen: 0, food: 0, metal: 0 };
    for (const { b, def } of buildings(s)) {
      if (b.damaged || !def.store) continue;
      for (const r in def.store) cap[r] += def.store[r];
    }
    return cap;
  }

  const housing = (s) => buildings(s).reduce((n, { b, def }) => n + (b.damaged ? 0 : def.housing || 0), 0);

  function powerOutput(s, type, terrain, day) {
    const base = BUILDINGS[type].makes.power || 0;
    if (type !== 'solar') return base;
    if (s.flare > 0) return 0;
    return isDay(day) || terrain === 'peak' ? base : 0;
  }

  /* ---------- actions: each returns null, or the reason it was refused ---------- */

  function canBuild(s, type, x, y) {
    const def = BUILDINGS[type];
    if (!def || def.fixed) return 'Unknown building.';
    if (s.status === 'lost') return 'The base has been abandoned.';
    if (!inside(x, y)) return 'Outside the survey area.';
    const t = s.tiles[index(x, y)];
    if (t.b) return 'Something is already built here.';
    if (t.terrain === 'crater') return 'Craters are too steep to build on.';
    if (def.needs && t.terrain !== def.needs) return `${def.name} must be built on ${def.needs}.`;
    if (s.stock.metal < def.cost) return `Needs ${def.cost} metal; you have ${Math.floor(s.stock.metal)}.`;
    return null;
  }

  function build(s, type, x, y) {
    const why = canBuild(s, type, x, y);
    if (why) return why;
    s.stock.metal -= BUILDINGS[type].cost;
    s.tiles[index(x, y)].b = { type, on: true, damaged: false, state: 'running' };
    return null;
  }

  function buildingAt(s, x, y) { return inside(x, y) ? s.tiles[index(x, y)].b : null; }
  const repairCost = (type) => Math.ceil(BUILDINGS[type].cost * 0.3);
  const refund = (b) => (b.damaged ? 0 : Math.floor(BUILDINGS[b.type].cost / 2));

  function repair(s, x, y) {
    const b = buildingAt(s, x, y);
    if (!b || !b.damaged) return 'Nothing to repair here.';
    const cost = repairCost(b.type);
    if (s.stock.metal < cost) return `Repair needs ${cost} metal.`;
    s.stock.metal -= cost;
    b.damaged = false;
    b.state = 'running';
    return null;
  }

  function demolish(s, x, y) {
    const b = buildingAt(s, x, y);
    if (!b) return 'Nothing to demolish here.';
    if (BUILDINGS[b.type].fixed) return 'The lander stays.';
    const back = refund(b);
    s.tiles[index(x, y)].b = null;
    s.stock.metal = Math.min(Math.max(s.stock.metal, capacity(s).metal), s.stock.metal + back);
    return null;
  }

  function toggle(s, x, y) {
    const b = buildingAt(s, x, y);
    if (!b || !BUILDINGS[b.type].uses.power) return 'This building has no switch.';
    b.on = !b.on;
    return null;
  }

  /* ---------- simulation ---------- */

  // One day of generation, industry and consumption. Returns what ran short.
  function runDay(s) {
    const st = s.stock, short = new Set(), all = buildings(s);
    for (const { b, tile } of all) {
      if (b.damaged) { b.state = 'damaged'; continue; }
      const out = powerOutput(s, b.type, tile.terrain, s.day);
      st.power += out;
      b.state = b.type === 'solar' && out === 0 ? 'dark' : 'running';
    }
    const consumers = all.filter(({ b, def }) => def.uses.power && !b.damaged)
      .sort((a, c) => a.def.priority - c.def.priority || a.i - c.i);
    for (const { b, def } of consumers) {
      if (!b.on) { b.state = 'off'; if (b.type === 'habitat') short.add('power'); continue; }
      const missing = Object.keys(def.uses).find((r) => st[r] < def.uses[r]);
      if (missing) {
        b.state = 'no ' + missing;
        if (b.type === 'habitat') short.add('power');
        continue;
      }
      for (const r in def.uses) st[r] -= def.uses[r];
      for (const r in def.makes) st[r] += def.makes[r];
    }
    for (const r in NEEDS) {
      const want = s.population * NEEDS[r];
      if (st[r] + 1e-9 < want) short.add(r);
      st[r] = Math.max(0, st[r] - want);
    }
    const cap = capacity(s);
    for (const r of RESOURCES) st[r] = Math.min(st[r], cap[r]);
    return [...short];
  }

  // Net change per resource if tomorrow were run right now.
  function forecast(s) {
    const t = clone(s);
    const before = { ...t.stock };
    t.day++;
    if (t.flare > 0) t.flare--;
    const short = runDay(t);
    const net = {};
    for (const r of RESOURCES) net[r] = t.stock[r] - before[r];
    return { net, short };
  }

  // Can the stored power carry the base through a whole night?
  function nightOutlook(s) {
    let gen = 0, demand = 0;
    for (const { b, tile, def } of buildings(s)) {
      if (b.damaged) continue;
      if (b.type === 'solar') gen += tile.terrain === 'peak' ? def.makes.power : 0;
      else gen += def.makes.power || 0;
      if (b.on) demand += def.uses.power || 0;
    }
    const nights = isDay(s.day) ? DAYLIGHT : daysToFlip(s.day) - 1;
    const needed = Math.max(0, demand - gen) * nights;
    const available = isDay(s.day) ? capacity(s).power : s.stock.power;
    return { gen, demand, needed, available, ok: available >= needed };
  }

  function shuttle(s) {
    const cap = capacity(s);
    s.stock.metal = Math.max(s.stock.metal, Math.min(cap.metal, s.stock.metal + 25));
    const free = housing(s) - s.population;
    if (free <= 0) return log(s, 'info', 'Shuttle delivered 25 metal. No settlers: housing is full.');
    // Newcomers come only if the base could feed everyone for three days.
    let room = Math.min(free, Math.floor(100 + s.population * 0.25));
    let limit = null;
    for (const r in NEEDS) {
      const most = Math.floor(s.stock[r] / (NEEDS[r] * 3)) - s.population;
      if (most < room) { room = most; limit = r; }
    }
    if (s.shortages.length || room <= 0) {
      return log(s, 'warn', `Shuttle delivered 25 metal. Settlers stayed home: not enough ${s.shortages[0] || limit}.`);
    }
    s.population += room;
    log(s, 'good', `Shuttle landed with ${room.toLocaleString('en-US')} settlers and 25 metal.`);
  }

  function randomEvent(s) {
    if (s.day < EVENT_START_DAY || random(s) > 0.07) return;
    const targets = buildings(s).filter(({ b, def }) => !def.fixed && !b.damaged);
    const kind = pick(s, ['meteor', 'meteor', 'flare', 'quake', 'metal', 'ice']);
    const cap = capacity(s);
    if (kind === 'meteor' && targets.length) {
      const hit = pick(s, targets);
      hit.b.damaged = true;
      hit.b.state = 'damaged';
      log(s, 'bad', `Meteorite strike! ${hit.def.name} damaged. Select it to repair.`);
      return { kind, x: hit.x, y: hit.y };
    }
    if (kind === 'flare') {
      s.flare = 3;
      log(s, 'bad', 'Solar flare. Solar arrays are offline for the next 2 days.');
    } else if (kind === 'quake') {
      const lost = Math.floor(s.stock.water * 0.25);
      s.stock.water -= lost;
      log(s, 'bad', `Moonquake cracked a pipe. Lost ${lost} water.`);
    } else if (kind === 'metal') {
      s.stock.metal = Math.max(s.stock.metal, Math.min(cap.metal, s.stock.metal + 50));
      log(s, 'good', 'Surveyors found an iron meteorite: 50 metal.');
    } else if (kind === 'ice') {
      s.stock.water = Math.max(s.stock.water, Math.min(cap.water, s.stock.water + 60));
      log(s, 'good', 'Drillers hit a buried ice pocket: 60 water.');
    }
    return { kind };
  }

  // Advance one Earth day. Returns the random event, if any, for the UI.
  function tick(s) {
    if (s.status === 'lost') return null;
    s.day++;
    if (s.flare > 0) s.flare--;
    if (s.day % CYCLE === 0) log(s, 'info', 'Sunrise. Solar arrays are back online.');
    else if (s.day % CYCLE === DAYLIGHT) log(s, 'warn', 'Sunset. 14 days of darkness begin.');

    const before = s.shortages;
    s.shortages = runDay(s);
    for (const r of s.shortages) if (!before.includes(r)) log(s, 'bad', `Shortage: ${r === 'power' ? 'habitats have no power' : 'not enough ' + r}. Residents are leaving.`);

    if (s.shortages.length) {
      s.population -= Math.min(s.population, Math.ceil(s.population * 0.05 * s.shortages.length) + 3);
    }
    const homes = housing(s);
    if (s.population > homes) s.population -= Math.min(s.population - homes, Math.ceil(s.population * 0.1));

    if (s.population <= 0) {
      s.population = 0;
      s.status = 'lost';
      log(s, 'bad', 'The last residents have gone home. The base is abandoned.');
      return null;
    }
    if (s.day % SHUTTLE_EVERY === 0) shuttle(s);
    const event = randomEvent(s) || null;

    s.peak = Math.max(s.peak, s.population);
    while (s.reached < MILESTONES.length && s.population >= MILESTONES[s.reached]) {
      log(s, 'good', `Milestone: ${MILESTONES[s.reached].toLocaleString('en-US')} residents.`);
      s.reached++;
    }
    if (s.status === 'playing' && s.population >= GOAL) {
      s.status = 'won';
      s.wonOn = s.day;
      log(s, 'good', `13,000 residents on day ${s.day}. The statehood petition is on its way to Congress.`);
    }
    return event;
  }

  /* ---------- saves ---------- */

  const serialize = (s) => JSON.stringify(s);

  // Returns a state, or null if the text is not a usable save.
  function deserialize(text) {
    try {
      const s = JSON.parse(text);
      const num = Number.isFinite;
      const ok = s && s.version === 1 && num(s.rng) && num(s.seed) && num(s.day) && num(s.population) &&
        num(s.flare) && num(s.reached) && num(s.peak) &&
        ['playing', 'won', 'lost'].includes(s.status) && Array.isArray(s.log) && Array.isArray(s.shortages) &&
        s.stock && RESOURCES.every((r) => num(s.stock[r])) &&
        Array.isArray(s.tiles) && s.tiles.length === W * H &&
        s.tiles.every((t) => t && ['plain', 'ice', 'peak', 'crater'].includes(t.terrain) &&
          (t.b === null || (t.b && Object.hasOwn(BUILDINGS, t.b.type))));
      return ok ? s : null;
    } catch { return null; }
  }

  const api = {
    W, H, DAYLIGHT, CYCLE, SHUTTLE_EVERY, GOAL, RESOURCES, NEEDS, BUILDINGS, BUILD_ORDER,
    newGame, tick, build, canBuild, repair, repairCost, demolish, refund, toggle,
    capacity, housing, forecast, nightOutlook, buildings, index, inside, isDay, daysToFlip,
    serialize, deserialize, clone,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MoonBase = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
