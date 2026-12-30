/**
 * The map: land, borders, a light for every city, and the circles. Web Mercator, because it keeps small
 * circles round; the circles themselves are drawn from true distances on the globe, so far north or very
 * large ones come out stretched. x and y run 0..1 across the whole world.
 */
import { EARTH_KM } from './core.js?v=1';

const RAD = Math.PI / 180, TAU = Math.PI * 2;
export const px = (lon) => (lon + 180) / 360;
export const py = (lat) => 0.5 - Math.asinh(Math.tan(Math.max(-89.9, Math.min(89.9, lat)) * RAD)) / TAU;
const lonOf = (x) => x * 360 - 180;
const latOf = (y) => Math.atan(Math.sinh((0.5 - y) * TAU)) / RAD;

const INK = {
  // the field map of the tank game: paper land, slate water, olive for the cities you hold, red for the ones you missed
  sea: '#a9b8ba', land: '#e6dec5', border: '#b3a98a', dark: '#8f8b76', lit: '#4d6a24',
  fill: '#d9a441', ring: '#5a5e4b', last: '#262a1d', missed: '#c23c14', text: '#262a1d', halo: '#efe9d6',
};

/** The edge of a circle of `km` round a point, ready to draw: { fill, line, box }, all in 0..1 map units. */
export function ringPath(lat, lon, km) {
  const r = km / EARTH_KM, la = lat * RAD, n = km > 1500 ? 360 : 120;
  const north = r >= Math.PI / 2 - la, south = r >= Math.PI / 2 + la;
  const pts = [];
  let last = null;
  for (let i = 0; i <= n; i++) {
    const b = (i / n) * TAU;
    const s = Math.asin(Math.max(-1, Math.min(1, Math.sin(la) * Math.cos(r) + Math.cos(la) * Math.sin(r) * Math.cos(b))));
    let x = px(lon + Math.atan2(Math.sin(b) * Math.sin(r) * Math.cos(la), Math.cos(r) - Math.sin(la) * Math.sin(s)) / RAD);
    if (last !== null) { x -= Math.round(x - last); }     // carry on over the date line instead of jumping back
    last = x;
    pts.push([x, py(s / RAD)]);
  }
  const line = new Path2D(), fill = new Path2D();
  pts.forEach(([x, y], i) => { if (i) { line.lineTo(x, y); fill.lineTo(x, y); } else { line.moveTo(x, y); fill.moveTo(x, y); } });
  let xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  if (north && south) {                                  // all but a patch on the far side of the globe
    fill.closePath();
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    fill.rect(mid - 0.5, -1, 1, 3);
    xs = [mid - 0.5, mid + 0.5]; ys = [-1, 2];
  } else if (north || south) {                           // round a pole: closed along that edge of the map
    const y = north ? -1 : 2;
    fill.lineTo(pts[n][0], y); fill.lineTo(pts[0][0], y); fill.closePath();
    ys.push(y);
  } else { fill.closePath(); }
  return { fill, line, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

export class WorldMap {
  constructor(canvas, cities, land) {
    this.cv = canvas; this.g = canvas.getContext('2d', { alpha: false });
    this.c = cities;
    const n = cities.pop.length;
    this.x = Float64Array.from(cities.lon, px); this.y = Float64Array.from(cities.lat, py);
    this.size = Float32Array.from(cities.pop, (p) => 0.75 + 0.62 * Math.log10(p / 10000));
    this.state = new Uint8Array(n);                      // 0 dark, 1 lit
    this.land = shapes(land.land.map((poly) => poly.map(unpack)));
    this.borders = land.borders.map(unpack).map((l) => { const p = new Path2D(); trace(p, l); return { path: p, box: boxOf([l]) }; });
    this.ids = []; this.rings = []; this.typed = [];
    this.view = { x: 0.5, y: 0.4, s: 400 };
    this.home = { x0: 0, x1: 1, y0: 0, y1: 1, wrap: true };
    this.showDark = true; this.over = false;
    this.mask = document.createElement('canvas'); this.shot = document.createElement('canvas');
    this.cost = 0; this.full = 0; this.busy = 0; this.touch = matchMedia('(pointer: coarse)').matches;
    this.pad = { top: 0, right: 0, bottom: 0, left: 0 };
    this.moves = []; this.dirty = false; this.fly = null; this.grow = null; this.fresh = 1; this.tip = null;
    this.onTap = null;
    this._hands();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  /* ------------------------------------------------------------ what it shows */
  /** Another region: its cities, and the part of the world you can move about in. */
  region(ids, home) { this.ids = ids; this.home = home; this.rings = []; this.typed = []; this.state.fill(0); this.over = false; this.whole(); }
  light(ids) { for (const i of ids) { this.state[i] = 1; } this.redraw(); }
  /** Start over with these circles: [{ id, km }]; the last `fresh` came from one guess. */
  circles(list, lit, fresh = 1) {
    this.state.fill(0); for (const i of lit) { this.state[i] = 1; }
    this.typed = list.map((c) => c.id);
    this.rings = list.map((c) => (c.km ? ringPath(this.c.lat[c.id], this.c.lon[c.id], c.km) : null));
    this.grow = null; this.fresh = fresh;
    this.redraw();
  }

  /** One guess's new circles, [{ id, km, steps }], growing together until they stop; `steps`: [id, km] of the cities each reaches, nearest first. */
  add(list, still) {
    this.finish();
    const ms = still ? 0 : Math.max(...list.map((c) => (c.km ? Math.min(1400, 420 + c.km * 0.7) : 0)));
    this.fresh = list.length;
    this.grow = { t0: performance.now(), ms, all: list.map(({ id, km, steps }) => {
      this.typed.push(id);
      const ring = km ? ringPath(this.c.lat[id], this.c.lon[id], km) : null;
      this.rings.push(null);
      return { id, km, ring, steps, at: 0, slot: this.rings.length - 1 };
    }) };
    this._show(this.grow.all);
    if (!ms) { this.finish(); }
    this.redraw();
  }

  finish() {
    if (!this.grow) { return; }
    for (const g of this.grow.all) {
      this.rings[g.slot] = g.ring;
      for (; g.at < g.steps.length; g.at++) { this.state[g.steps[g.at][0]] = 1; }
    }
    this.grow = null;
  }

  /* ------------------------------------------------------------ the view */
  resize() {
    const r = this.cv.getBoundingClientRect();
    if (!r.width || !r.height) { return; }
    const d = Math.min(2, window.devicePixelRatio || 1), first = !this.w;
    this.w = r.width; this.h = r.height; this.d = d;
    this.old = null;
    for (const c of [this.cv, this.mask, this.shot]) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); }
    if (first || this.atHome) { this.whole(); } else { this._clamp(); this.redraw(); }
  }

  _room() { const p = this.pad; return { w: Math.max(60, this.w - p.left - p.right), h: Math.max(60, this.h - p.top - p.bottom), dx: (p.left - p.right) / 2, dy: (p.top - p.bottom) / 2 }; }
  _min() { const { w, h } = this._room(), b = this.home; return b.wrap ? Math.max(w / 1.02, Math.min(h / (b.y1 - b.y0), w * 1.6)) : Math.min(w / (b.x1 - b.x0), h / (b.y1 - b.y0)); }

  whole() {
    if (!this.w) { return; }
    const b = this.home, r = this._room(), s = this._min();
    this.fly = null;
    this.view = { x: (b.x0 + b.x1) / 2 - r.dx / s, y: (b.y0 + b.y1) / 2 - r.dy / s, s };
    this._clamp(); this.atHome = true; this.redraw();
  }

  _clamp() {
    const v = this.view, b = this.home, r = this._room();
    v.s = Math.max(this._min(), Math.min(v.s, 90000));
    const hold = (at, a, z, room, off) => {               // the middle of the free part of the canvas stays over the region
      const half = room / 2 / v.s, mid = at + off / v.s;
      return (z - a <= half * 2 ? (a + z) / 2 : Math.max(a + half, Math.min(z - half, mid))) - off / v.s;
    };
    v.y = hold(v.y, b.y0, b.y1, r.h, r.dy);
    if (b.wrap) { v.x -= Math.floor(v.x); } else { v.x = hold(v.x, b.x0, b.x1, r.w, r.dx); }
  }

  /** Zoom by `k`, keeping the point under (sx, sy) where it is. */
  zoom(k, sx = this.w / 2, sy = this.h / 2) {
    const v = this.view, s = Math.max(this._min(), Math.min(v.s * k, 90000));
    v.x += (sx - this.w / 2) * (1 / v.s - 1 / s); v.y += (sy - this.h / 2) * (1 / v.s - 1 / s); v.s = s;
    this.fly = null; this.atHome = false; this._clamp(); this.busy = performance.now(); this.turn();
  }

  /** Move only as far as it takes to see the new circles whole, where they fit. */
  _show(list) {
    const r = this._room(), v = this.view, m = 26;
    let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
    for (const { id, ring } of list) {
      const k = this.home.wrap ? Math.round(this.x[id] - this.x[list[0].id]) : 0, b = ring ? ring.box : [this.x[id], this.y[id], this.x[id], this.y[id]];
      x0 = Math.min(x0, b[0] - k); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2] - k); y1 = Math.max(y1, b[3]);
    }
    y0 = Math.max(y0, this.home.y0); y1 = Math.min(y1, this.home.y1);
    const fit = Math.min((r.w - m * 2) / Math.max(1e-6, x1 - x0), (r.h - m * 2) / Math.max(1e-6, y1 - y0));
    let s = Math.min(v.s, Math.max(fit, this._min()));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if ((x1 - x0) * s < 5 && (x1 - x0) > 0) { s = Math.min(Math.max(s, 14 / (x1 - x0)), v.s * 5, 9000); }     // too small to see: come closer
    let nx = v.x + r.dx / s, ny = v.y + r.dy / s;                    // the middle of the free part
    let ax = cx; if (this.home.wrap) { ax += Math.round(nx - cx); }
    const hw = Math.max(0, (r.w / 2 - m) / s - (x1 - x0) / 2), hh = Math.max(0, (r.h / 2 - m) / s - (y1 - y0) / 2);
    nx = Math.max(ax - hw, Math.min(ax + hw, nx)); ny = Math.max(cy - hh, Math.min(cy + hh, ny));
    this._flyTo(nx - r.dx / s, ny - r.dy / s, s);
  }

  /** Look at one city or a box of them. */
  look(ids) {
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    const mid = this.x[ids[0]];
    for (const i of ids) { const x = this.x[i] - Math.round(this.x[i] - mid); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, this.y[i]); y1 = Math.max(y1, this.y[i]); }
    const r = this._room(), s = Math.min(6000, (r.w - 60) / Math.max(1e-4, x1 - x0), (r.h - 60) / Math.max(1e-4, y1 - y0));
    this._flyTo((x0 + x1) / 2 - r.dx / s, (y0 + y1) / 2 - r.dy / s, s);
  }

  _flyTo(x, y, s) {
    const v = this.view;
    if (this.home.wrap) { x -= Math.round(x - v.x); }
    if (Math.abs(x - v.x) * v.s < 1 && Math.abs(y - v.y) * v.s < 1 && Math.abs(s / v.s - 1) < 0.01) { return; }
    this.atHome = false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(v, { x, y, s }); this._clamp(); this.redraw(); return; }
    this.fly = { from: { ...v }, to: { x, y, s }, t0: performance.now(), ms: 520 };
    this.turn();
  }

  /* ------------------------------------------------------------ hands */
  _hands() {
    const cv = this.cv, at = new Map();
    let moved = 0, gap = 0, t0 = 0;
    const spot = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId); at.set(e.pointerId, spot(e)); this.fly = null;
      if (at.size === 1) { moved = 0; t0 = performance.now(); } else { moved = 99; }
      gap = 0;
    });
    cv.addEventListener('pointermove', (e) => {
      const was = at.get(e.pointerId), now = spot(e);
      if (!was) { return; }
      if (at.size === 1) {
        moved += Math.hypot(now[0] - was[0], now[1] - was[1]);
        if (moved > 4) { this.view.x -= (now[0] - was[0]) / this.view.s; this.view.y -= (now[1] - was[1]) / this.view.s; this.atHome = false; this._clamp(); this.busy = performance.now(); this.turn(); }
        at.set(e.pointerId, now);
        return;
      }
      const old = [...at.values()].slice(0, 2);
      at.set(e.pointerId, now);
      const cur = [...at.values()].slice(0, 2), mid = (p) => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], a = mid(old), b = mid(cur);
      const d = Math.hypot(cur[0][0] - cur[1][0], cur[0][1] - cur[1][1]);
      this.view.x -= (b[0] - a[0]) / this.view.s; this.view.y -= (b[1] - a[1]) / this.view.s;
      if (gap) { this.zoom(d / gap, b[0], b[1]); } else { this._clamp(); this.busy = performance.now(); this.turn(); }
      gap = d;
    });
    const up = (e) => {
      if (!at.delete(e.pointerId)) { return; }
      gap = 0;
      if (e.type === 'pointerup' && moved <= 4 && performance.now() - t0 < 500 && this.onTap) { this.onTap(this.nearest(...spot(e))); }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0016)), ...spot(e)); }, { passive: false });
    cv.addEventListener('dblclick', (e) => this.zoom(2, ...spot(e)));
  }

  /** The city at a point on the screen, or -1. */
  nearest(sx, sy) {
    const v = this.view, x = v.x + (sx - this.w / 2) / v.s, y = v.y + (sy - this.h / 2) / v.s;
    let best = 14, who = -1;
    for (const i of this.ids) {
      if (!this.state[i] && !this.showDark && !this.over) { continue; }
      let dx = this.x[i] - x; if (this.home.wrap) { dx -= Math.round(dx); }
      const d = Math.hypot(dx, this.y[i] - y) * v.s - this.size[i];
      if (d < best) { best = d; who = i; }
    }
    return who;
  }

  /* ------------------------------------------------------------ drawing */
  /** Something other than the view changed: the kept picture is no good. */
  redraw() { this.old = null; this.turn(); }
  turn() { if (!this.dirty) { this.dirty = true; requestAnimationFrame((t) => { this.dirty = false; this._frame(t); }); } }

  _frame(now) {
    if (!this.w) { return; }
    if (this.fly) {
      const f = this.fly, k = Math.min(1, Math.max(0, now - f.t0) / f.ms), e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2, v = this.view;
      v.s = f.from.s * (f.to.s / f.from.s) ** e;
      // straight line on the screen while the scale changes
      const w = Math.abs(f.to.s / f.from.s - 1) < 0.01 ? e : (1 / v.s - 1 / f.from.s) / (1 / f.to.s - 1 / f.from.s);
      v.x = f.from.x + (f.to.x - f.from.x) * w; v.y = f.from.y + (f.to.y - f.from.y) * w;
      this._clamp();
      if (k < 1) { this.busy = now; this.turn(); } else { this.fly = null; this.busy = 0; if (this.grow) { this.grow.t0 = now; } }
    }
    const grow = this.grow;
    if (grow && !this.fly && now - grow.t0 >= grow.ms) { this.finish(); this.old = null; }
    // while the map moves, a slow device shows the last picture shifted and scaled, and draws properly when it rests
    const slow = this.touch || this.cost > 9, rest = now - this.busy > 140;
    if (!(this.old && ((this.grow && !this.fly) || (slow && !rest && now - this.full < Math.max(260, this.cost * 5))) && this._again())) {
      const t = performance.now();
      this._draw();
      this.old = { ...this.view }; this.full = now;
      const c = this.shot.getContext('2d'); c.drawImage(this.cv, 0, 0);
      this.cost = this.cost * 0.6 + (performance.now() - t) * 0.4;
    } else if (!rest) { this.turn(); }
    if (this.grow) { if (!this.fly) { this._growing(now); } this.turn(); }
  }

  /** The last picture, moved to where the view is now; false when it is too far off to be of use. */
  _again() {
    const o = this.old, v = this.view, k = v.s / o.s;
    let dx = o.x - v.x; if (this.home.wrap) { dx -= Math.round(dx); }
    dx *= v.s; const dy = (o.y - v.y) * v.s, W = this.w, H = this.h, g = this.g;
    if (k > 4 || k < 0.4 || Math.abs(dx) > W * 0.8 || Math.abs(dy) > H * 0.8) { return false; }
    g.setTransform(this.d, 0, 0, this.d, 0, 0);
    g.fillStyle = INK.sea; g.fillRect(0, 0, W, H);
    g.drawImage(this.shot, W / 2 - (W / 2) * k + dx, H / 2 - (H / 2) * k + dy, W * k, H * k);
    return true;
  }

  /** The new circles on their way out, over the finished picture. */
  _growing(now) {
    const part = 1 - (1 - Math.min(1, Math.max(0, now - this.grow.t0) / this.grow.ms)) ** 3;
    const g = this.g, d = this.d, v = this.view, W = this.w, H = this.h, L = v.x - W / 2 / v.s, R = v.x + W / 2 / v.s, T = v.y - H / 2 / v.s;
    for (const o of this.grow.all) {
      const km = o.km * part;
      while (o.at < o.steps.length && o.steps[o.at][1] <= km) { this.state[o.steps[o.at][0]] = 1; o.at++; }
      if (km <= 0.01) { continue; }
      const r = ringPath(this.c.lat[o.id], this.c.lon[o.id], km);
      for (let n = this.home.wrap ? Math.floor(L) - 1 : 0; n <= (this.home.wrap ? Math.ceil(R) : 0); n++) {
        if (r.box[0] + n > R || r.box[2] + n < L) { continue; }
        g.setTransform(v.s * d, 0, 0, v.s * d, (W / 2 - (v.x - n) * v.s) * d, (H / 2 - v.y * v.s) * d);
        g.fillStyle = INK.fill; g.globalAlpha = 0.34; g.fill(r.fill, 'evenodd');
        g.strokeStyle = INK.last; g.globalAlpha = 0.95; g.lineWidth = 1.8 / v.s; g.stroke(r.line); g.globalAlpha = 1;
      }
    }
    g.setTransform(d, 0, 0, d, 0, 0);
    const lit = [];
    for (const o of this.grow.all) { for (let i = 0; i < o.at; i++) {
      const id = o.steps[i][0]; let x = this.x[id]; if (this.home.wrap) { x += Math.ceil(L - x); }
      for (; x < R; x += 1) { lit.push(id, (x - L) * v.s, (this.y[id] - T) * v.s); if (!this.home.wrap) { break; } }
    } }
    g.fillStyle = INK.lit; blobs(g, lit, this.size, this._scale());
  }

  _scale() { return Math.max(0.62, Math.min(2.6, 0.62 * (this.view.s / 900) ** 0.42)); }

  _draw() {
    const g = this.g, d = this.d, v = this.view, W = this.w, H = this.h;
    const L = v.x - W / 2 / v.s, R = v.x + W / 2 / v.s, T = v.y - H / 2 / v.s, B = v.y + H / 2 / v.s;
    const copies = [];
    for (let k = this.home.wrap ? Math.floor(L) - 1 : -1; k <= (this.home.wrap ? Math.ceil(R) : 1); k++) { copies.push(k); }
    const place = (c, k) => c.setTransform(v.s * d, 0, 0, v.s * d, (W / 2 - (v.x - k) * v.s) * d, (H / 2 - v.y * v.s) * d);
    const seen = (b, k) => b[0] + k < R && b[2] + k > L && b[1] < B && b[3] > T;

    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = INK.sea; g.fillRect(0, 0, W, H);
    g.fillStyle = INK.land;
    for (const k of copies) { place(g, k); for (const p of this.land) { if (seen(p.box, k)) { g.fill(p.path, 'evenodd'); } } }
    g.strokeStyle = INK.border; g.lineWidth = 0.8 / v.s; g.lineJoin = 'round';
    for (const k of copies) { place(g, k); for (const p of this.borders) { if (seen(p.box, k)) { g.stroke(p.path); } } }

    // the area of all circles together, in one even tone
    const all = this.rings;
    if (all.length) {
      const m = this.mask.getContext('2d');
      m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, this.mask.width, this.mask.height);
      m.fillStyle = INK.fill;
      for (const k of copies) { place(m, k); for (const r of all) { if (r && seen(r.box, k)) { m.fill(r.fill, 'evenodd'); } } }
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.34; g.drawImage(this.mask, 0, 0); g.globalAlpha = 1;
      const last = all.length - this.fresh;            // the newest guess's circles stand out
      all.forEach((r, i) => {
        if (!r) { return; }
        g.strokeStyle = i >= last ? INK.last : INK.ring; g.globalAlpha = i >= last ? 0.95 : 0.4; g.lineWidth = (i >= last ? 1.8 : 1) / v.s;
        for (const k of copies) { if (seen(r.box, k)) { place(g, k); g.stroke(r.line); } }
      });
      g.globalAlpha = 1;
    }
    this._dots(L, R, T, B);
    this._names(L, R, T, B);
    this.drawn = (this.drawn || 0) + 1;
  }

  /** Runs over the cities on the screen: fn(id, x, y). */
  _each(L, R, T, B, fn) {
    const v = this.view, m = 6 / v.s, wrap = this.home.wrap;
    for (const i of this.ids) {
      const y = this.y[i];
      if (y < T - m || y > B + m) { continue; }
      let x = this.x[i];
      if (wrap) { x += Math.ceil(L - m - x); }
      for (; x < R + m; x += 1) { if (x > L - m) { fn(i, (x - L) * v.s, (y - T) * v.s); } if (!wrap) { break; } }
    }
  }

  _dots(L, R, T, B) {
    const g = this.g, st = this.state, size = this.size, v = this.view;
    g.setTransform(this.d, 0, 0, this.d, 0, 0);
    const k = this._scale();
    const lit = [], dark = [];
    this._each(L, R, T, B, (i, x, y) => { (st[i] ? lit : dark).push(i, x, y); });
    if (this.showDark || this.over) {
      g.fillStyle = this.over ? INK.missed : INK.dark; g.globalAlpha = this.over ? 0.95 : 0.8;
      blobs(g, dark, size, k);
    }
    g.globalAlpha = 1; g.fillStyle = INK.lit;
    blobs(g, lit, size, k);
    // a mark on every city that was typed
    g.strokeStyle = INK.last; g.lineWidth = 1.4; g.beginPath();
    for (const id of this.typed) {
      let x = this.x[id]; if (this.home.wrap) { x += Math.ceil(L - x); }
      for (; x < R; x += 1) { const a = (x - L) * v.s, b = (this.y[id] - T) * v.s, r = size[id] * k + 2.4; g.moveTo(a + r, b); g.arc(a, b, r, 0, TAU); if (!this.home.wrap) { break; } }
    }
    g.stroke();
  }

  /** Names of the cities typed, where there is room. The others stay unnamed until the game is over, so nobody can go from name to name. */
  _names(L, R, T, B) {
    const g = this.g, st = this.state, max = this.w < 640 ? 22 : 60, taken = [];
    const typed = new Set(this.typed), want = [], k = this._scale();
    this._each(L, R, T, B, (i, x, y) => { if (typed.has(i) || this.over) { want.push([typed.has(i) ? this.c.pop[i] * 3 + 1e6 : this.c.pop[i], i, x, y]); } });
    if (want.length > 1500) { want.length = 1500; }        // ids run from big to small, so these are the biggest
    want.sort((a, b) => b[0] - a[0]);
    const p = this.pad;
    g.font = '600 12.5px "Oswald", "Arial Narrow", sans-serif'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = INK.halo;
    let n = 0;
    for (const [, i, x, y] of want.slice(0, 400)) {
      if (n >= max) { break; }
      if (x < p.left || x > this.w - p.right || y < p.top || y > this.h - p.bottom) { continue; }
      const t = this.c.name[i], w = g.measureText(t).width, r = this.size[i] * k + 5;
      const spot = [[x + r, y], [x - r - w, y], [x - w / 2, y - r - 5], [x - w / 2, y + r + 6]].find(([a, b]) => a > 2 && a + w < this.w - 2 && !taken.some((q) => a < q[2] && a + w > q[0] && b - 8 < q[3] && b + 8 > q[1]));
      if (!spot) { continue; }
      taken.push([spot[0] - 4, spot[1] - 8, spot[0] + w + 4, spot[1] + 8]);
      g.fillStyle = st[i] || typed.has(i) ? INK.text : INK.missed;
      g.strokeText(t, spot[0], spot[1]); g.fillText(t, spot[0], spot[1]);
      n++;
    }
  }
}

function blobs(g, list, size, k) {
  g.beginPath();
  for (let j = 0; j < list.length; j += 3) {
    const r = size[list[j]] * k, x = list[j + 1], y = list[j + 2];
    if (r < 1.5) { g.rect(x - r, y - r, r * 2, r * 2); } else { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
  }
  g.fill();
}

function unpack(steps) {
  const o = []; let a = 0, b = 0;
  for (let i = 0; i < steps.length; i += 2) { a += steps[i]; b += steps[i + 1]; o.push([px(a / 100), py(b / 100)]); }
  return o;
}
function trace(path, line) { line.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y))); }
function boxOf(lines) {
  let a = 9, b = 9, c = -9, d = -9;
  for (const l of lines) { for (const [x, y] of l) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } }
  return [a, b, c, d];
}
function shapes(polys) {
  return polys.map((poly) => { const p = new Path2D(); for (const r of poly) { trace(p, r); p.closePath(); } return { path: p, box: boxOf(poly) }; });
}
