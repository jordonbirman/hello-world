/* Draws the base as an isometric scene on a 2D canvas. */
(function () {
  'use strict';
  const M = window.MoonBase;
  const HW = 32, HH = 16; // half a tile, in world units
  const SKY = 74;         // room above the map for buildings and stars

  function createRenderer(canvas) {
    const c = canvas.getContext('2d');
    let vw = 0, vh = 0, scale = 1, ox = 0, oy = 0, dark = 0;
    const hash = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
    const stars = Array.from({ length: 170 }, (_, i) => [hash(i), hash(i + 400), hash(i + 900)]);

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      vw = canvas.clientWidth; vh = canvas.clientHeight;
      canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
      const ww = (M.W + M.H) * HW, wh = (M.W + M.H) * HH;
      scale = Math.min(vw / (ww + 24), vh / (wh + SKY + 48));
      ox = vw / 2 + ((M.H - M.W) * HW * scale) / 2;
      oy = (vh - (wh + SKY + 24) * scale) / 2 + SKY * scale;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const pos = (x, y) => [(x - y) * HW, (x + y + 1) * HH]; // centre of a tile

    function pickTile(px, py) {
      const wx = (px - ox) / scale / HW, wy = (py - oy) / scale / HH;
      const x = Math.floor((wx + wy) / 2), y = Math.floor((wy - wx) / 2);
      return M.inside(x, y) ? { x, y } : null;
    }

    /* ---------- primitives ---------- */

    // Mixes a colour toward cold night shadow.
    function shade(hex, k = 1) {
      const n = parseInt(hex.slice(1), 16), night = [22, 27, 44], f = dark * 0.68;
      const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v, i) => Math.round(Math.min(255, v * k) * (1 - f) + night[i] * f));
      return `rgb(${ch})`;
    }
    function poly(points, fill) {
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath(); c.fillStyle = fill; c.fill();
    }
    function ellipse(x, y, rx, ry, fill, from = 0, to = Math.PI * 2) {
      c.beginPath(); c.ellipse(x, y, rx, ry, 0, from, to); c.fillStyle = fill; c.fill();
    }
    const diamond = (x, y, k = 1) => [[x, y - HH * k], [x + HW * k, y], [x, y + HH * k], [x - HW * k, y]];
    // Box with a footprint of k tiles, h tall, lit from the left.
    function box(x, y, k, h, color) {
      const w = HW * k, d = HH * k;
      poly([[x - w, y], [x, y + d], [x, y + d - h], [x - w, y - h]], shade(color, 0.86));
      poly([[x + w, y], [x, y + d], [x, y + d - h], [x + w, y - h]], shade(color, 0.6));
      poly(diamond(x, y - h, k), shade(color, 1.08));
    }
    function cylinder(x, y, r, h, color) {
      const g = c.createLinearGradient(x - r, 0, x + r, 0);
      g.addColorStop(0, shade(color, 1.05)); g.addColorStop(1, shade(color, 0.55));
      c.beginPath(); c.ellipse(x, y, r, r / 2, 0, 0, Math.PI); c.lineTo(x - r, y - h); c.lineTo(x + r, y - h); c.closePath();
      c.fillStyle = g; c.fill();
      ellipse(x, y - h, r, r / 2, shade(color, 1.12));
    }
    function dome(x, y, r, color, squash = 0.85) {
      const g = c.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.1, x, y, r * 1.15);
      g.addColorStop(0, shade(color, 1.25)); g.addColorStop(1, shade(color, 0.55));
      c.beginPath(); c.ellipse(x, y, r, r * squash, 0, Math.PI, 0); c.ellipse(x, y, r, r / 2, 0, 0, Math.PI);
      c.fillStyle = g; c.fill();
    }
    // Lamps come on as it gets dark, if the building is working.
    function lamp(x, y, r, on, color = '#ffd27a') {
      c.fillStyle = on ? (dark > 0.4 ? color : '#fff3d6') : '#2b2d33';
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      if (on && dark > 0.2) {
        const g = c.createRadialGradient(x, y, 0, x, y, r * 6);
        g.addColorStop(0, color + '66'); g.addColorStop(1, color + '00');
        c.globalAlpha *= dark; c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 6, 0, 7); c.fill(); c.globalAlpha /= dark;
      }
    }

    /* ---------- buildings: x, y is the centre of the tile ---------- */

    const draw = {
      lander(x, y, on) {
        c.strokeStyle = shade('#8c8a86'); c.lineWidth = 2;
        for (const [a, b] of [[-17, 4], [17, 4], [0, 11]]) { c.beginPath(); c.moveTo(x + a * 0.4, y - 10); c.lineTo(x + a, y + b); c.stroke(); ellipse(x + a, y + b, 4, 2, shade('#b9b5ab')); }
        cylinder(x, y - 4, 13, 9, '#d3a24a');
        cylinder(x, y - 13, 9, 9, '#e4e1d8');
        dome(x, y - 22, 9, '#e4e1d8');
        lamp(x - 3, y - 17, 2, on);
        c.strokeStyle = shade('#d8d5cc'); c.lineWidth = 1; c.beginPath(); c.moveTo(x + 4, y - 28); c.lineTo(x + 9, y - 40); c.stroke();
      },
      solar(x, y, on) {
        for (const [dx, dy] of [[-8, -4], [8, 4]]) {
          const px = x + dx, py = y + dy;
          c.strokeStyle = shade('#a7a49b'); c.lineWidth = 2; c.beginPath(); c.moveTo(px, py + 2); c.lineTo(px, py - 7); c.stroke();
          const q = [[px - 13, py - 6], [px + 1, py - 15], [px + 14, py - 9], [px, py + 1]];
          poly(q, on ? shade('#3f6ea8', 1.1) : shade('#2c3c56'));
          c.strokeStyle = shade('#b8c6d6'); c.lineWidth = 0.8;
          c.beginPath(); c.moveTo(px - 6, py - 10.5); c.lineTo(px + 7, py - 4); c.moveTo(px + 7.5, py - 12); c.lineTo(px - 6.5, py - 2.5); c.stroke();
        }
      },
      battery(x, y, on, s, cap) {
        box(x, y, 0.62, 8, '#77797c');
        const level = cap.power ? s.stock.power / cap.power : 0;
        for (const [dx, dy] of [[-9, -1], [0, 3.5], [9, -1], [0, -5.5]].sort((a, b) => a[1] - b[1])) {
          cylinder(x + dx, y + dy - 8, 5, 9, '#c9c6bd');
          lamp(x + dx, y + dy - 17, 1.5, level > 0.02, level > 0.25 ? '#9fe0a8' : '#f08b76');
        }
      },
      reactor(x, y, on, s, cap, t) {
        box(x, y, 0.74, 6, '#85837d');
        const taper = (h1, h2, r1, r2, col) => {
          const g = c.createLinearGradient(x - r1, 0, x + r1, 0); g.addColorStop(0, shade(col, 1.08)); g.addColorStop(1, shade(col, 0.5));
          c.beginPath(); c.moveTo(x - r1, y - h1); c.quadraticCurveTo(x - r2, y - (h1 + h2) / 2, x - r2, y - h2);
          c.lineTo(x + r2, y - h2); c.quadraticCurveTo(x + r2, y - (h1 + h2) / 2, x + r1, y - h1); c.ellipse(x, y - h1, r1, r1 / 2, 0, 0, Math.PI); c.fillStyle = g; c.fill();
        };
        taper(6, 32, 15, 9, '#d6d2c7');
        ellipse(x, y - 32, 9, 4, shade('#6b6963'));
        if (on) { c.globalAlpha *= 0.7 + 0.2 * Math.sin(t / 700); ellipse(x, y - 32, 6, 2.6, '#8fd6e8'); c.globalAlpha = 1; }
      },
      mine(x, y, on, s, cap, t) {
        box(x, y + 1, 0.55, 6, '#8d8a83');
        c.strokeStyle = shade('#d3a24a'); c.lineWidth = 2;
        c.beginPath(); c.moveTo(x - 11, y); c.lineTo(x, y - 32); c.lineTo(x + 11, y); c.moveTo(x - 7, y - 12); c.lineTo(x + 7, y - 12); c.moveTo(x - 4, y - 21); c.lineTo(x + 4, y - 21); c.stroke();
        const dip = on ? 4 * Math.sin(t / 260) : 0;
        c.strokeStyle = shade('#dfe4e6'); c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - 26 + dip); c.lineTo(x, y - 6 + dip); c.stroke();
        lamp(x, y - 33, 2, on);
      },
      electrolyzer(x, y, on) {
        box(x, y, 0.72, 5, '#85837d');
        dome(x - 8, y - 11, 9, '#dfe6ea', 1); dome(x + 9, y - 7, 9, '#9fc3d6', 1);
        c.strokeStyle = shade('#d8d5cc'); c.lineWidth = 2; c.beginPath(); c.moveTo(x - 8, y - 20); c.lineTo(x - 8, y - 25); c.lineTo(x + 9, y - 17); c.lineTo(x + 9, y - 14); c.stroke();
        lamp(x, y + 2, 1.8, on, '#8fd6e8');
      },
      greenhouse(x, y, on) {
        ellipse(x, y, 23, 11.5, shade('#9b978d'));
        if (on && dark > 0.2) { const g = c.createRadialGradient(x, y - 5, 2, x, y - 5, 36); g.addColorStop(0, '#d98fd066'); g.addColorStop(1, '#d98fd000'); c.globalAlpha *= dark; ellipse(x, y - 5, 36, 26, g); c.globalAlpha = 1; }
        for (let i = 0; i < 9; i++) ellipse(x - 13 + (i % 5) * 6.5, y - 3 + Math.floor(i / 5) * 6 - (i % 2) * 2, 4, 4.5, on ? (i % 2 ? '#5f9a56' : '#77b268') : shade('#6b6d4c'));
        c.globalAlpha *= 0.38; dome(x, y, 21, '#d6ecee', 1); c.globalAlpha = 1;
        c.strokeStyle = shade('#eef3f0'); c.lineWidth = 0.9;
        for (const r of [21, 11, 0.1]) { c.beginPath(); c.ellipse(x, y, r, 21, 0, Math.PI, 0); c.stroke(); }
        c.beginPath(); c.ellipse(x, y - 11, 18, 5, 0, 0, Math.PI); c.stroke();
      },
      smelter(x, y, on, s, cap, t) {
        box(x, y, 0.74, 14, '#9a6a53');
        cylinder(x + 5, y - 13, 5, 19, '#77716a'); cylinder(x - 9, y - 13, 4, 11, '#77716a');
        const heat = on ? 0.75 + 0.25 * Math.sin(t / 180) : 0;
        poly([[x - 17, y + 1], [x - 7, y + 6], [x - 7, y], [x - 17, y - 5]], on ? `rgb(255 ${Math.round(110 + 70 * heat)} 60)` : '#2b2624');
        lamp(x + 5, y - 34, 1.8, on, '#f08b76');
      },
      habitat(x, y, on) {
        dome(x + 13, y - 3, 10, '#d9d5cb'); dome(x - 13, y + 1, 11, '#d9d5cb'); dome(x + 1, y + 3, 16, '#ece9e0', 1);
        for (const [dx, dy] of [[-8, -1], [-1, 2], [6, 0], [-4, -6], [4, -6], [-17, 0], [16, -4]]) lamp(x + dx, y + dy, 1.5, on);
      },
      depot(x, y) {
        box(x, y, 0.76, 4, '#85837d');
        box(x - 9, y - 6, 0.3, 11, '#6f8f9c'); box(x + 10, y - 5, 0.3, 11, '#b0803f');
        box(x, y - 1, 0.3, 11, '#a9a69c'); box(x, y - 12, 0.28, 9, '#8f5c4b');
      },
    };

    /* ---------- ground ---------- */

    function ground(tile, x, y) {
      const [px, py] = pos(x, y), n = hash(x * 31 + y * 57);
      const base = { plain: '#a19c91', ice: '#a9c6d1', peak: '#d9cfb6', crater: '#918c82' }[tile.terrain];
      poly(diamond(px, py, 1.015), shade(base, 0.95 + n * 0.09));
      for (let i = 0; i < 3; i++) {
        const a = hash(x * 13 + y * 7 + i * 3.3) - 0.5, b = hash(x * 5 + y * 17 + i * 9.1) - 0.5;
        ellipse(px + a * 34, py + b * 14, 2 + n * 2.5, 1 + n, shade(base, 0.84));
      }
      if (tile.terrain === 'crater') {
        ellipse(px, py, 23, 11, shade('#bdb7aa')); ellipse(px + 1, py + 1, 19, 8.5, shade('#5c5953')); ellipse(px + 3, py + 3, 14, 5.5, shade('#79756c'));
      } else if (tile.terrain === 'ice' && !tile.b) {
        for (const [dx, dy, h] of [[-10, 1, 9], [3, -3, 12], [10, 4, 7]]) {
          poly([[px + dx - 4, py + dy], [px + dx, py + dy - h], [px + dx, py + dy + 2]], shade('#eaf6fa')); poly([[px + dx + 4, py + dy], [px + dx, py + dy - h], [px + dx, py + dy + 2]], shade('#7fa9ba'));
        }
      } else if (tile.terrain === 'peak') {
        // Peaks catch sunlight all month, so they stay lit at night.
        c.globalAlpha = 0.25 + dark * 0.4; poly(diamond(px, py, 0.96), '#ffd98a'); c.globalAlpha = 1;
        if (!tile.b) {
          poly([[px - 18, py + 3], [px - 3, py - 17], [px, py + 9]], '#fff0c8'); poly([[px + 17, py + 2], [px - 3, py - 17], [px, py + 9]], shade('#a08f6c'));
        }
      }
    }

    function sky() {
      c.fillStyle = '#0d0e13'; c.fillRect(0, 0, vw, vh);
      for (const [a, b, m] of stars) { c.globalAlpha = 0.25 + m * 0.6; c.fillStyle = '#fff'; c.fillRect(a * vw, b * vh, m > 0.85 ? 2 : 1, m > 0.85 ? 2 : 1); }
      c.globalAlpha = 1;
      const r = Math.max(16, Math.min(vw, vh) * 0.07), ex = vw * 0.13, ey = Math.max(r + 10, vh * 0.16);
      c.save(); c.beginPath(); c.arc(ex, ey, r, 0, 7); c.clip();
      c.fillStyle = '#3f79b5'; c.fillRect(ex - r, ey - r, r * 2, r * 2);
      ellipse(ex - r * 0.35, ey - r * 0.25, r * 0.42, r * 0.36, '#6f9c62'); ellipse(ex - r * 0.1, ey + r * 0.5, r * 0.24, r * 0.4, '#6f9c62'); ellipse(ex + r * 0.7, ey - r * 0.1, r * 0.3, r * 0.5, '#b49c67');
      c.globalAlpha = 0.75; ellipse(ex, ey - r * 0.55, r * 0.7, r * 0.09, '#fff'); ellipse(ex + r * 0.3, ey + r * 0.15, r * 0.6, r * 0.08, '#fff'); ellipse(ex, ey + r * 0.95, r * 0.6, r * 0.15, '#fff');
      // Earth is nearly new in the lunar day and nearly full in the lunar night.
      c.globalAlpha = 0.85; ellipse(ex + r * (0.55 + dark * 1.0), ey, r * 1.1, r * 1.25, '#0d0e13');
      c.restore(); c.globalAlpha = 1;
    }

    function outline(x, y, color, width) {
      const [px, py] = pos(x, y); c.beginPath(); diamond(px, py).forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
      c.closePath(); c.strokeStyle = color; c.lineWidth = width; c.stroke();
    }

    /* ---------- frame ---------- */

    function render(s, view, t) {
      const target = M.isDay(s.day) ? 0 : 1;
      dark = view.still ? target : dark + (target - dark) * 0.05;
      if (Math.abs(target - dark) < 0.003) dark = target;
      sky();
      c.save(); c.translate(ox, oy); c.scale(scale, scale);
      const w = M.W, h = M.H, L = [-h * HW, h * HH], B = [(w - h) * HW, (w + h) * HH], R = [w * HW, w * HH];
      poly([L, B, [B[0], B[1] + 12], [L[0], L[1] + 12]], shade('#6d6960')); poly([R, B, [B[0], B[1] + 12], [R[0], R[1] + 12]], shade('#4f4c46'));

      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ground(s.tiles[M.index(x, y)], x, y);
      if (view.tool) {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const tile = s.tiles[M.index(x, y)], needs = M.BUILDINGS[view.tool].needs;
          if (tile.b || tile.terrain === 'crater' || (needs && tile.terrain !== needs)) continue;
          c.globalAlpha = 0.14; const [px, py] = pos(x, y); poly(diamond(px, py, 0.92), '#fff'); c.globalAlpha = 1;
        }
      }
      if (view.selected) outline(view.selected.x, view.selected.y, '#f0b650', 2.5);
      if (view.hover) outline(view.hover.x, view.hover.y, view.tool && M.canBuild(s, view.tool, view.hover.x, view.hover.y) ? '#f08b76' : '#fff', 2);

      const cap = M.capacity(s);
      const order = M.buildings(s).sort((a, b) => a.x + a.y - b.x - b.y);
      for (const { x, y, b } of order) {
        const [px, py] = pos(x, y), on = b.state === 'running' && !b.damaged && b.on;
        c.globalAlpha = 0.3; ellipse(px + 7, py + 3, 23, 9, '#0d0e13'); c.globalAlpha = 1;
        draw[b.type](px, py, on, s, cap, view.still ? 0 : t);
        if (b.damaged || (!on && b.type !== 'solar')) {
          const by = py - 40;
          c.beginPath(); c.arc(px, by, 8, 0, 7); c.fillStyle = b.damaged ? '#f08b76' : b.on ? '#f0b650' : '#a5a39c'; c.fill();
          c.fillStyle = '#1b1508'; c.font = 'bold 12px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          if (b.on || b.damaged) c.fillText('!', px, by + 0.5); else { c.fillRect(px - 3.5, by - 3.5, 2.5, 7); c.fillRect(px + 1, by - 3.5, 2.5, 7); }
        }
      }
      if (view.tool && view.hover && !M.canBuild(s, view.tool, view.hover.x, view.hover.y)) {
        const [px, py] = pos(view.hover.x, view.hover.y);
        c.globalAlpha = 0.6; draw[view.tool](px, py, true, s, cap, 0); c.globalAlpha = 1;
      }
      if (view.impact) {
        const age = (t - view.impact.t) / 900;
        if (age < 1) {
          const [px, py] = pos(view.impact.x, view.impact.y);
          if (age < 0.25) { const k = 1 - age * 4; c.strokeStyle = '#ffe2a8'; c.lineWidth = 4; c.beginPath(); c.moveTo(px + 260 * k, py - 420 * k); c.lineTo(px + 260 * k + 40, py - 420 * k - 65); c.stroke(); }
          else { const k = (age - 0.25) / 0.75; c.globalAlpha = 1 - k; c.strokeStyle = '#ffe2a8'; c.lineWidth = 3; c.beginPath(); c.ellipse(px, py, 60 * k, 30 * k, 0, 0, 7); c.stroke(); c.globalAlpha = 1; }
        }
      }
      c.restore();
    }
    return { resize, render, pickTile };
  }
  window.createRenderer = createRenderer;
})();
