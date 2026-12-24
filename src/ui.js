/* Input, panels, saving and the game loop. */
(function () {
  'use strict';
  const M = window.MoonBase, $ = (id) => document.getElementById(id);
  const SAVE = 'moonbase.save', BEST = 'moonbase.best', DAY_MS = 1600;
  const LABEL = { power: 'Power', water: 'Water', oxygen: 'Oxygen', food: 'Food', metal: 'Metal' };
  const fmt = (n) => Math.floor(n + 1e-9).toLocaleString('en-US');
  const signed = (n) => { const v = Math.round(n * 10) / 10; return v > 0 ? '+' + v : v < 0 ? '−' + -v : '0'; };
  const list = (o) => Object.entries(o).map(([r, n]) => `${n} ${r}`).join(', ');
  // Storage can be blocked (private windows, file://); the game still works.
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* not saved */ } },
  };

  const canvas = $('map'), renderer = window.createRenderer(canvas), dialog = $('dialog');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const view = { tool: null, hover: null, selected: null, impact: null, still: reduced.matches };
  reduced.addEventListener('change', () => { view.still = reduced.matches; });
  let game = M.deserialize(store.get(SAVE) || '');
  const resumed = !!game;
  if (!game) game = M.newGame(newSeed());
  let speed = 0, lastSpeed = 1, clock = 0, last = 0, hintTimer = 0;

  function newSeed() { return Math.floor(Math.random() * 1e6); }

  /* ---------- static parts ---------- */

  $('resources').innerHTML = M.RESOURCES.map((r) => `<li id="r-${r}"><div class="row"><span class="name">${LABEL[r]}</span><span class="net"></span></div><div class="row"><b></b><span class="cap"></span></div><div class="track"><i></i></div></li>`).join('');
  $('palette').innerHTML = M.BUILD_ORDER.map((t, i) => {
    const d = M.BUILDINGS[t], makes = { ...d.makes };
    const gain = t === 'habitat' ? '500 homes' : t === 'battery' ? '200 power stored' : t === 'depot' ? '+200 storage' : '+' + list(makes);
    return `<button data-tool="${t}" aria-pressed="false" title="${d.info} Costs ${d.cost} metal. (key ${i + 1})"><span class="top"><span>${d.name}</span><span class="cost" aria-label="${d.cost} metal">${d.cost}</span></span><small>${gain}</small><small>${Object.keys(d.uses).length ? '−' + list(d.uses) : 'No upkeep'}</small></button>`;
  }).join('');

  /* ---------- panels ---------- */

  function hint(text, bad) {
    clearTimeout(hintTimer);
    $('hint').textContent = text; $('hint').className = bad ? 'bad' : '';
    if (bad) hintTimer = setTimeout(idleHint, 2600);
  }
  function idleHint() {
    if (view.tool) hint(`Placing ${M.BUILDINGS[view.tool].name.toLowerCase()}. ${M.BUILDINGS[view.tool].needs === 'ice' ? 'Choose an ice tile.' : 'Choose a tile.'} Esc to stop.`);
    else if (speed === 0 && game.status !== 'lost' && !dialog.open) hint('Paused. You can still build.');
    else hint('');
  }
  // Only touch the DOM when the markup changes, so buttons keep focus.
  const cache = {};
  function html(id, markup) {
    if (cache[id] === markup) return;
    const focused = $(id).contains(document.activeElement) ? document.activeElement.dataset.act : null;
    cache[id] = markup; $(id).innerHTML = markup;
    if (focused) $(id).querySelector(`[data-act="${focused}"]:not(:disabled)`)?.focus();
  }

  function refresh() {
    const s = game, cap = M.capacity(s), f = M.forecast(s), homes = M.housing(s);
    $('pop').textContent = fmt(s.population);
    $('housing').textContent = `${fmt(homes)} homes`;
    $('popbar').style.width = Math.min(100, (s.population / M.GOAL) * 100) + '%';
    $('day').textContent = `Day ${s.day}`;
    const flip = M.daysToFlip(s.day);
    $('sun').textContent = `${M.isDay(s.day) ? 'Sunset' : 'Sunrise'} in ${flip} day${flip === 1 ? '' : 's'}`;
    for (const r of M.RESOURCES) {
      const li = $('r-' + r), net = li.querySelector('.net');
      li.querySelector('b').textContent = fmt(s.stock[r]);
      li.querySelector('.cap').textContent = 'of ' + fmt(cap[r]);
      const full = s.stock[r] >= cap[r] && f.net[r] >= 0;
      net.textContent = full ? 'Full' : signed(f.net[r]) + '/day';
      net.className = 'net ' + (full ? '' : f.net[r] > 0.05 ? 'pos' : f.net[r] < -0.05 ? 'neg' : '');
      li.querySelector('i').style.width = Math.min(100, (s.stock[r] / (cap[r] || 1)) * 100) + '%';
      li.classList.toggle('low', r !== 'metal' && f.net[r] < 0 && s.stock[r] < -f.net[r] * 7);
    }
    for (const b of $('palette').children) {
      b.setAttribute('aria-pressed', b.dataset.tool === view.tool);
      b.classList.toggle('poor', s.stock.metal < M.BUILDINGS[b.dataset.tool].cost);
    }
    for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', +b.dataset.speed === speed);

    const n = M.nightOutlook(s), day = M.isDay(s.day);
    const text = n.needed === 0 ? 'Steady power covers everything after dark.'
      : n.ok ? `${day ? 'The night will use' : 'The rest of the night needs'} ${fmt(n.needed)} stored power. ${day ? `Batteries hold ${fmt(n.available)}, so fill them before sunset.` : `You have ${fmt(n.available)}.`}`
        : `${day ? 'The night will use' : 'The rest of the night needs'} ${fmt(n.needed)} stored power, but ${day ? 'batteries hold only' : 'you have only'} ${fmt(n.available)}. ${day ? 'Add batteries, a reactor or solar on peaks.' : 'Switch off what you can spare.'}`;
    html('night', `<h2>${day ? 'Night outlook' : 'Night power'}</h2><p${n.ok ? '' : ' class="neg"'}>${text}</p>`);
    html('log', s.log.slice(-40).reverse().map((e) => `<li class="${e.kind}"><span>${e.day}</span><span>${e.text}</span></li>`).join(''));
    inspector();
  }

  const TERRAIN = {
    plain: ['Regolith', 'Flat ground. Anything but an ice mine can go here.'],
    ice: ['Ice deposit', 'The only place for ice mines, so save it for them.'],
    peak: ['Peak of eternal light', 'Solar arrays here work through the night.'],
    crater: ['Crater', 'Too steep to build on.'],
  };
  function inspector() {
    const sel = view.selected;
    if (view.tool) {
      const d = M.BUILDINGS[view.tool];
      return html('inspector', `<h2>${d.name}</h2><p>${d.info}</p><p>Costs ${d.cost} metal.</p><div class="actions"><button data-act="cancel">Stop placing</button></div>`);
    }
    if (!sel) return html('inspector', '<h2>Nothing selected</h2><p>Pick a building below to place it, or select a tile to inspect it.</p>');
    const t = game.tiles[M.index(sel.x, sel.y)], b = t.b;
    if (!b) return html('inspector', `<h2>${TERRAIN[t.terrain][0]}</h2><p>${TERRAIN[t.terrain][1]}</p>`);
    const d = M.BUILDINGS[b.type];
    const state = b.damaged ? 'Damaged' : !b.on ? 'Switched off' : b.state === 'dark' ? (game.flare ? 'Offline: solar flare' : 'Waiting for sunrise') : b.state.startsWith('no ') ? `Stopped: not enough ${b.state.slice(3)}` : 'Working';
    const acts = [];
    if (b.damaged) acts.push(`<button data-act="repair" ${game.stock.metal < M.repairCost(b.type) ? 'disabled' : ''}>Repair for ${M.repairCost(b.type)} metal</button>`);
    if (d.uses.power && !b.damaged) acts.push(`<button data-act="toggle">${b.on ? 'Switch off' : 'Switch on'}</button>`);
    if (!d.fixed) acts.push(`<button data-act="demolish">Demolish${M.refund(b) ? ` (+${M.refund(b)} metal)` : ''}</button>`);
    html('inspector', `<h2>${d.name}</h2><p class="state">${state}</p><p>${d.info}</p><div class="actions">${acts.join('')}</div>`);
  }

  /* ---------- actions ---------- */

  const save = () => store.set(SAVE, M.serialize(game));
  function setSpeed(n) { if (game.status === 'lost') n = 0; if (n) lastSpeed = n; speed = n; clock = 0; refresh(); idleHint(); }
  function setTool(t) { view.tool = view.tool === t ? null : t; view.selected = null; refresh(); idleHint(); }
  function act(x, y) {
    if (view.tool) {
      const why = M.build(game, view.tool, x, y);
      if (why) return hint(why, true);
      save();
    } else {
      view.selected = view.selected && view.selected.x === x && view.selected.y === y ? null : { x, y };
    }
    refresh();
  }

  function advance() {
    const was = game.status, event = M.tick(game);
    if (event && event.kind === 'meteor') view.impact = { x: event.x, y: event.y, t: performance.now() };
    save();
    if (game.status !== was) { setSpeed(0); game.status === 'won' ? showWin() : showLoss(); } else refresh();
  }

  function restart() {
    game = M.newGame(newSeed());
    view.tool = view.selected = view.impact = null;
    save(); setSpeed(1);
  }

  /* ---------- dialogs ---------- */

  function show(markup) { $('dialog-body').innerHTML = markup; if (!dialog.open) dialog.showModal(); idleHint(); }
  const HELP = `<p>Grow the base from 100 settlers to 13,000 residents, enough to petition for statehood.</p>
    <ul><li>Residents need water, oxygen and food. Ice mines feed electrolyzers and greenhouses.</li>
    <li>The sun is up for 14 days, then gone for 14. Store power, build reactors, or put solar on the bright peaks.</li>
    <li>A shuttle lands every 7 days. Settlers join if there are free homes and three days of supplies for them.</li>
    <li>Build smelters early. Metal pays for everything.</li></ul>
    <p>Keys: 1 to 9 choose a building, Space pauses, arrows and Enter use the map, Esc cancels.</p>`;
  function showIntro() { show(`<h2>${resumed ? 'Welcome back' : 'Welcome to MoonBase'}</h2>${resumed ? `<p>Your base is on day ${game.day} with ${fmt(game.population)} residents.</p>` : ''}${HELP}<div class="actions"><button class="primary" data-go="play" autofocus>${resumed ? 'Continue' : 'Start'}</button>${resumed ? '<button data-go="new">New game</button>' : ''}</div>`); }
  function showMenu() {
    if (dialog.open) return;
    const best = +store.get(BEST);
    const resume = speed; setSpeed(0);
    show(`<h2>Paused</h2>${best ? `<p>Fastest statehood: day ${best}.</p>` : ''}${HELP}<div class="actions"><button class="primary" data-go="${resume ? 'play' : 'close'}" autofocus>Back to the base</button><button data-go="new">New game</button></div><p></p><p>A new game replaces the current base.</p>`);
  }
  function showWin() {
    const best = +store.get(BEST), record = !best || game.wonOn < best;
    if (record) store.set(BEST, game.wonOn);
    show(`<h2>Statehood!</h2><p>MoonBase reached 13,000 residents on day ${game.wonOn}. The petition is on its way to Congress.</p><p>${record ? 'That is your fastest yet.' : `Your fastest is day ${best}.`}</p><div class="actions"><button class="primary" data-go="play" autofocus>Keep building</button><button data-go="new">New game</button></div>`);
  }
  function showLoss() {
    show(`<h2>The base is abandoned</h2><p>Everyone had left by day ${game.day}. At its height, ${fmt(game.peak)} people lived here.</p><div class="actions"><button class="primary" data-go="new" autofocus>Try again</button></div>`);
  }
  dialog.addEventListener('click', (e) => {
    const go = e.target.dataset.go;
    if (!go) return;
    dialog.close();
    if (go === 'new') restart(); else if (go === 'play') setSpeed(lastSpeed);
  });
  dialog.addEventListener('close', () => { idleHint(); canvas.focus({ preventScroll: true, focusVisible: false }); });

  /* ---------- input ---------- */

  const tileAt = (e) => { const r = canvas.getBoundingClientRect(); return renderer.pickTile(e.clientX - r.left, e.clientY - r.top); };
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') view.hover = tileAt(e); });
  canvas.addEventListener('pointerleave', () => { view.hover = null; });
  canvas.addEventListener('click', (e) => { const t = tileAt(e); if (t) act(t.x, t.y); });
  canvas.addEventListener('contextmenu', (e) => { if (view.tool) { e.preventDefault(); setTool(null); } });
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (step) {
      e.preventDefault();
      const from = view.hover, x = from ? from.x + step[0] : M.W / 2, y = from ? from.y + step[1] : M.H / 2;
      if (M.inside(x, y)) {
        view.hover = { x, y };
        const t = game.tiles[M.index(x, y)];
        hint(`${t.b ? M.BUILDINGS[t.b.type].name : TERRAIN[t.terrain][0]}, column ${x + 1}, row ${y + 1}`);
      }
    } else if (e.key === 'Enter' && view.hover) { e.preventDefault(); act(view.hover.x, view.hover.y); }
  });
  document.addEventListener('keydown', (e) => {
    if (dialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); setSpeed(speed ? 0 : lastSpeed); }
    else if (e.key === 'Escape') { view.selected = null; setTool(null); }
    else if (M.BUILD_ORDER[+e.key - 1]) setTool(M.BUILD_ORDER[+e.key - 1]);
  });
  // After a mouse click, hand focus back to the map so Space still pauses.
  for (const el of [$('palette'), document.querySelector('.speed')]) {
    el.addEventListener('click', (e) => { if (e.detail) canvas.focus({ preventScroll: true, focusVisible: false }); });
  }
  $('palette').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTool(b.dataset.tool); });
  document.querySelector('.speed').addEventListener('click', (e) => { if (e.target.dataset.speed) setSpeed(+e.target.dataset.speed); });
  $('menu').addEventListener('click', () => (game.status === 'lost' ? showLoss() : showMenu()));
  $('inspector').addEventListener('click', (e) => {
    const a = e.target.dataset.act;
    if (!a) return;
    if (a === 'cancel') return setTool(null);
    const why = M[a](game, view.selected.x, view.selected.y);
    if (why) hint(why, true);
    save(); refresh();
  });

  /* ---------- loop ---------- */

  function frame(t) {
    const dt = Math.min(t - last, 250); last = t;
    if (speed && !dialog.open) { clock += dt * speed; if (clock >= DAY_MS) { clock -= DAY_MS; advance(); } }
    renderer.render(game, view, t);
    requestAnimationFrame(frame);
  }
  new ResizeObserver(() => renderer.resize()).observe(canvas);
  renderer.resize(); refresh();
  if (game.status === 'lost') showLoss(); else showIntro();
  requestAnimationFrame(frame);
})();
