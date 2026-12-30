import { P, CITY, TONES, FLOORS, FONT } from './palette.js';
import { makeRng, TAU } from '../core/rng.js';
import { hull } from '../world/geom.js';

/*
 * The ground layer: everything about the city that never moves, drawn from world.art.
 *
 * It is painted into square chunks the first time they come into view and copied to
 * the screen after that, so a street full of rubble costs no more per frame than an
 * empty one. A device that won't hand out the canvases gets the same picture drawn
 * straight to the screen.
 */

const CHUNK = 400;           // px of world per chunk
const KEEP = 34;             // chunks held on to (fewer when they are big, see draw)
const SLICES = 4;            // a chunk nobody can see yet is painted in this many goes, one a frame
const SHARPEST = 3;          // most pixels per world px worth painting
const BLEED = 1;             // px of overlap, so no seams show between chunks

export class Ground {
  constructor(world) {
    this.world = world;
    this.chunks = new Map();
    this.k = 0;
    this.direct = false;
    this.patches = groundPatches(world);
    this.grid = fileByChunk(world.art.map((a, i) => ({ a, i })), (q) => q.a.box);
    this.patchGrid = fileByChunk(this.patches.map((a, i) => ({ a, i })), (q) => q.a.box);
    this.job = null;                                     // the chunk being painted ahead of time
    this.was = null;
    // lettering painted before the web fonts arrived is painted again with them
    document.fonts?.ready?.then(() => { this.chunks.clear(); this.job = null; });
  }

  /** Copy the visible part to the screen; `res` is screen pixels per world pixel. */
  draw(g, view, res) {
    // Zooming changes the sharpness wanted. Chunks already painted stay in use, and the ones
    // that are now too coarse (or needlessly fine) are repainted, a slice a frame. So is the
    // ground just out of sight, starting with the side the view is moving to: by the time you
    // get there it is ready, and no frame has to paint a whole chunk.
    this.k = Math.min(SHARPEST, Math.max(1, Math.ceil(res * 4) / 4));
    const stale = (c) => c.k < this.k * 0.85 || c.k > this.k * 1.8;
    let worn = null;
    const x0 = Math.floor(view.x0 / CHUNK), x1 = Math.floor(view.x1 / CHUNK);
    const y0 = Math.floor(view.y0 / CHUNK), y1 = Math.floor(view.y1 / CHUNK);
    if (this.direct) { this.paint(g, view.x0 - 2, view.y0 - 2, view.x1 + 2, view.y1 + 2); return; }
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (!this._inMap(cx, cy)) { continue; }
        let c = this.chunks.get(cy * 1000 + cx);
        if (!c) { c = this._make(cx, cy); }
        if (!c) { this.direct = true; this.draw(g, view, res); return; }
        if (!worn && stale(c)) { worn = [cx, cy]; }
        this.chunks.delete(cy * 1000 + cx); this.chunks.set(cy * 1000 + cx, c);        // most recent last
        g.drawImage(c, cx * CHUNK - BLEED, cy * CHUNK - BLEED, CHUNK + BLEED * 2, CHUNK + BLEED * 2);
      }
    }
    this._ahead(view, worn, [x0, y0, x1, y1]);
    const need = (x1 - x0 + 3) * (y1 - y0 + 3);
    for (const key of this.chunks.keys()) {
      if (this.chunks.size <= Math.max(Math.min(KEEP, Math.floor(144 / (this.k * this.k))), need)) { break; }
      this.chunks.delete(key);
    }
  }

  /** One slice of the chunk most worth having next. */
  _ahead(view, worn, [x0, y0, x1, y1]) {
    const mx = (view.x0 + view.x1) / 2, my = (view.y0 + view.y1) / 2;
    const vx = this.was ? mx - this.was[0] : 0, vy = this.was ? my - this.was[1] : 0;
    this.was = [mx, my];
    if (!this.job) {
      let best = null, top = Infinity;
      for (let cy = y0 - 1; cy <= y1 + 1; cy++) {
        for (let cx = x0 - 1; cx <= x1 + 1; cx++) {
          if (!this._inMap(cx, cy) || this.chunks.has(cy * 1000 + cx)) { continue; }
          const dx = (cx + 0.5) * CHUNK - mx, dy = (cy + 0.5) * CHUNK - my, l = Math.hypot(dx, dy);
          const far = l - ((dx * vx + dy * vy) / (Math.hypot(vx, vy) || 1)) * 0.8;
          if (far < top) { top = far; best = [cx, cy]; }
        }
      }
      best ||= worn;
      if (best) { this.job = { cx: best[0], cy: best[1], k: this.k, slice: 0, c: null }; }
    }
    const j = this.job;
    if (!j) { return; }
    if (j.k !== this.k || !this._slice(j)) { this.job = null; return; }
    if (j.slice === SLICES) { this.chunks.set(j.cy * 1000 + j.cx, j.c); this.job = null; }
  }

  /** Paint the next strip of a chunk. False if there is no canvas for it. */
  _slice(j) {
    const size = Math.round((CHUNK + BLEED * 2) * j.k), h = Math.ceil(size / SLICES);
    try {
      if (!j.c) { j.c = document.createElement('canvas'); j.c.width = j.c.height = size; j.c.k = j.k; j.out = j.c.getContext('2d', { alpha: false }); }
      if (!this.strip || this.strip.width !== size || this.strip.height !== h) {
        this.strip = document.createElement('canvas'); this.strip.width = size; this.strip.height = h;
        this.stripG = this.strip.getContext('2d', { willReadFrequently: true, alpha: false });
      }
      const g = this.stripG, s = size / (CHUNK + BLEED * 2), x = j.cx * CHUNK - BLEED, y = j.cy * CHUNK - BLEED + (j.slice * h) / s;
      if (!g || !j.out) { return false; }
      g.setTransform(s, 0, 0, s, -x * s, -y * s);
      this.paint(g, x, y, x + CHUNK + BLEED * 2, y + h / s);
      j.out.drawImage(this.strip, 0, j.slice * h);
      j.slice++;
      return true;
    } catch (e) { return false; }
  }

  _inMap(cx, cy) { return cx >= 0 && cy >= 0 && cx * CHUNK < this.world.pxW && cy * CHUNK < this.world.pxH; }

  /**
   * Paint one chunk. Thousands of tiny shapes are quickest on a plain memory canvas, so it
   * is drawn on one shared scratch canvas and then copied, as a single picture, to its own.
   */
  _make(cx, cy) {
    try {
      const size = Math.round((CHUNK + BLEED * 2) * this.k);
      if (!this.scratch || this.scratch.width !== size) {
        this.scratch = document.createElement('canvas');
        this.scratch.width = this.scratch.height = size;
        this.sg = this.scratch.getContext('2d', { willReadFrequently: true, alpha: false });
      }
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = this.sg, out = c.getContext('2d', { alpha: false });
      if (!g || !out) { return null; }
      const s = size / (CHUNK + BLEED * 2);
      g.setTransform(s, 0, 0, s, (BLEED - cx * CHUNK) * s, (BLEED - cy * CHUNK) * s);
      this.paint(g, cx * CHUNK - BLEED, cy * CHUNK - BLEED, (cx + 1) * CHUNK + BLEED, (cy + 1) * CHUNK + BLEED);
      out.drawImage(this.scratch, 0, 0);
      c.k = this.k;
      this.chunks.set(cy * 1000 + cx, c);
      return c;
    } catch (e) {
      console.warn('[garrison] no canvas for the ground; drawing it live', e);
      return null;
    }
  }

  /** Everything that touches a rectangle of the world, bottom to top. */
  paint(g, x0, y0, x1, y1) {
    const w = this.world;
    const seen = (b) => b.x1 > x0 && b.x0 < x1 && b.y1 > y0 && b.y0 < y1;
    g.save();
    g.lineJoin = 'round'; g.lineCap = 'butt';
    g.fillStyle = CITY.ground; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    this._eastBank(g);
    clip.x0 = x0; clip.y0 = y0; clip.x1 = x1; clip.y1 = y1;
    for (const p of this._filed(this.patchGrid, x0, y0, x1, y1)) { if (seen(p.box)) { g.fillStyle = p.c; blob(g, p); g.fill(); } }
    const list = this._filed(this.grid, x0, y0, x1, y1).filter((a) => seen(a.box));
    for (const a of list) { if (a.z === 2 && a.kind === 'field') { DRAW.field(g, a, w); } }          // ploughland lies under the roads
    this._streets(g);
    const low = list.filter((a) => a.z < 7 && a.kind !== 'field'), high = list.filter((a) => a.z >= 7);
    for (const a of low) { DRAW[a.kind]?.(g, a, w); }
    // long winter shadows, under everything that stands up
    g.fillStyle = 'rgba(34,32,28,0.2)';
    for (const a of high) { shadowOf(g, a); }
    for (const a of high) { DRAW[a.kind]?.(g, a, w); }
    g.restore();
  }

  _eastBank(g) {
    const l = this.world.river.line;
    g.fillStyle = CITY.east;
    g.beginPath(); g.moveTo(l[0].x, l[0].y);
    for (const p of l) { g.lineTo(p.x, p.y); }
    g.lineTo(this.world.pxW + 400, l[l.length - 1].y); g.lineTo(this.world.pxW + 400, -400); g.lineTo(l[0].x, -400);
    g.fill();
  }

  /** What is filed under the chunks a rectangle touches, in drawing order. */
  _filed(grid, x0, y0, x1, y1) {
    const found = new Set();
    for (let cy = Math.floor(y0 / CHUNK); cy <= Math.floor(y1 / CHUNK); cy++) {
      for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor(x1 / CHUNK); cx++) { for (const q of grid.get(cy * 1000 + cx) || []) { found.add(q); } }
    }
    return [...found].sort((p, q) => p.i - q.i).map((q) => q.a);
  }

  _streets(g) {
    const trace = (line) => { g.beginPath(); for (const p of line) { g.lineTo(p.x, p.y); } };
    const roads = [];
    for (const r of this.world.roads) { for (const line of inView(r.line, r.hw + 12)) { roads.push({ ...r, line }); } }
    const paved = roads.filter((r) => !r.dirt), dirt = roads.filter((r) => r.dirt);
    // tracks: two ruts worn through grass and snow
    g.lineCap = 'round';
    for (const [extra, c] of [[10, 'rgba(150,136,110,0.35)'], [-6, '#b09d7c']]) {
      g.strokeStyle = c;
      for (const r of dirt) { g.lineWidth = r.hw * 2 + extra; trace(r.line); g.stroke(); }
    }
    g.lineCap = 'butt';
    for (const r of dirt) {
      g.strokeStyle = 'rgba(112,94,68,0.5)'; g.lineWidth = 12;
      for (const k of [-1, 1]) { g.beginPath(); for (const p of r.line) { g.lineTo(p.x - Math.sin(p.a) * 19 * k, p.y + Math.cos(p.a) * 19 * k); } g.stroke(); }
      g.strokeStyle = 'rgba(196,186,160,0.4)'; g.lineWidth = 9; trace(r.line); g.stroke();
    }
    g.lineCap = 'round';
    for (const [extra, c] of [[9, 'rgba(120,112,98,0.35)'], [4, CITY.kerb], [0, CITY.street]]) {
      g.strokeStyle = c;
      for (const r of paved) { g.lineWidth = r.hw * 2 + extra; trace(r.line); g.stroke(); }
    }
    // worn setts across each street, and wheel ruts along it
    g.lineCap = 'butt';
    for (const r of paved) {
      g.strokeStyle = CITY.cobble; g.lineWidth = r.hw * 2 - 6; g.setLineDash([1.6, 9]); g.lineDashOffset = r.line[0].s; trace(r.line); g.stroke();
      g.setLineDash([]);
      g.strokeStyle = 'rgba(214,209,198,0.22)'; g.lineWidth = 11;
      for (const k of [-1, 1]) {
        g.beginPath();
        for (const p of r.line) { g.lineTo(p.x - Math.sin(p.a) * 21 * k, p.y + Math.cos(p.a) * 21 * k); }
        g.stroke();
      }
      if (r.tram) {
        for (const [off, c, lw] of [[-9, P.ink, 2.4], [9, P.ink, 2.4]]) {
          g.strokeStyle = c; g.globalAlpha = 0.5; g.lineWidth = lw;
          g.beginPath();
          for (const p of r.line) { g.lineTo(p.x - Math.sin(p.a) * off, p.y + Math.cos(p.a) * off); }
          g.stroke(); g.globalAlpha = 1;
        }
      }
    }
  }
}

/* ------------------------------------------------------------ helpers */

/** What is being painted, for the painters of things that run right across the map. */
const clip = { x0: 0, y0: 0, x1: 0, y1: 0 };

/** The stretches of a line that come within `m` px of what is being painted. */
function inView(line, m) {
  const out = [], near = (p) => p.x > clip.x0 - m - 50 && p.x < clip.x1 + m + 50 && p.y > clip.y0 - m - 50 && p.y < clip.y1 + m + 50;
  let run = null;
  for (let i = 0; i < line.length; i++) {
    if (near(line[i]) || (i && near(line[i - 1])) || (i < line.length - 1 && near(line[i + 1]))) { (run ||= []).push(line[i]); }
    else if (run) { out.push(run); run = null; }
  }
  if (run) { out.push(run); }
  return out.filter((l) => l.length > 1);
}

/** Things filed under every chunk their box touches. */
function fileByChunk(list, box) {
  const grid = new Map();
  for (const q of list) {
    const b = box(q), all = b.x1 - b.x0 > 1e5;
    for (let cy = all ? 0 : Math.floor(b.y0 / CHUNK); cy <= (all ? 40 : Math.floor(b.y1 / CHUNK)); cy++) {
      for (let cx = all ? 0 : Math.floor(b.x0 / CHUNK); cx <= (all ? 40 : Math.floor(b.x1 / CHUNK)); cx++) {
        const key = cy * 1000 + cx;
        if (!grid.has(key)) { grid.set(key, []); }
        grid.get(key).push(q);
      }
    }
  }
  return grid;
}

function groundPatches(world) {
  const rng = makeRng(77), out = [];
  for (let i = 0; i < 1100; i++) {
    const x = rng.range(0, world.pxW), y = rng.range(0, world.pxH), r = rng.range(40, 170);
    const east = world.isEast({ x, y }), roll = rng();
    const c = east ? (roll < 0.7 ? '#eeece6' : '#d5d3c9') : roll < 0.42 ? CITY.snow : roll < 0.86 ? CITY.ash : CITY.scorch;
    const k = roll >= 0.86 && !east ? 0.55 : 1;
    out.push({ x, y, r: r * k, c, seed: rng(), box: { x0: x - r * 1.3, y0: y - r * 1.3, x1: x + r * 1.3, y1: y + r * 1.3 } });
  }
  return out;
}

const seeded = (a) => makeRng(Math.floor(a.seed * 1e9) || 1);

/** A soft uneven round shape. */
function blob(g, { x, y, r, seed }, n = 9, wild = 0.35) {
  const rng = makeRng(Math.floor(seed * 1e9) || 1);
  const pts = Array.from({ length: n }, (_, i) => {
    const q = (i / n) * TAU, k = r * (1 - wild * rng());
    return [x + Math.cos(q) * k, y + Math.sin(q) * k];
  });
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    if (!i) { const z = pts[n - 1]; g.moveTo((z[0] + p[0]) / 2, (z[1] + p[1]) / 2); }
    g.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  g.closePath();
}

function trace(g, poly) { g.beginPath(); for (const [x, y] of poly) { g.lineTo(x, y); } g.closePath(); }

function ink(g, w = 1.6, c = P.ink) { g.strokeStyle = c; g.lineWidth = w; g.stroke(); }

/** Loose bricks and lumps scattered round a point. */
function stones(g, rng, x, y, r, n, tone) {
  const t = TONES[tone] || TONES[4];
  for (let i = 0; i < n; i++) {
    const q = rng() * TAU, d = r * Math.sqrt(rng()), s = rng.range(2.4, 7);
    g.save();
    g.translate(x + Math.cos(q) * d, y + Math.sin(q) * d); g.rotate(rng() * TAU);
    g.fillStyle = rng.pick([t[0], t[1], t[2], '#a39b8c', '#8d8577', '#b9b2a4']);
    g.beginPath(); g.moveTo(-s, -s * 0.5); g.lineTo(s * 0.6, -s * 0.7); g.lineTo(s, s * 0.4); g.lineTo(-s * 0.5, s * 0.7); g.closePath(); g.fill();
    if (s > 4.4) { ink(g, 0.8, 'rgba(38,36,30,0.55)'); }
    g.restore();
  }
}

/** Local frame of something with x, y, a. */
function at(g, a, draw) { g.save(); g.translate(a.x, a.y); g.rotate(a.a || 0); draw(); g.restore(); }

const TALL = { house: 15, heap: 6, wall: 7, wagon: 7, silos: 30, tent: 7, press: 5, shelf: 6, block: 4, crate: 4, wreck: 5, bags: 3, rock: 9, lowwall: 3, logs: 4, trunk: 3, bank: 2, lookout: 24 };

function shadowOf(g, a) {
  const h = a.kind === 'house' && a.open ? 0 : TALL[a.kind];
  if (h) { trace(g, hull([...a.poly, ...a.poly.map(([x, y]) => [x + h * 0.75, y + h])])); g.fill(); return; }
  const round = { pillar: 9, stump: 12, tower: 26, fountain: 5, trap: 3 }[a.kind];
  if (!round) { return; }
  g.beginPath(); g.ellipse(a.x + round * 0.6, a.y + round * 0.8, a.r + round * 0.35, a.r + round * 0.35, 0, 0, TAU); g.fill();
}

function text(g, s, x, y, { font, c, a = 1, spacing = 0 }) {
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font; g.globalAlpha = a; g.fillStyle = c;
  if ('letterSpacing' in g) { g.letterSpacing = spacing + 'px'; }
  g.fillText(s, x, y);
  g.restore();
}

/** Railway line between two points: sleepers and a pair of rails. */
function track(g, pts) {
  const line = () => { g.beginPath(); for (const [x, y] of pts) { g.lineTo(x, y); } };
  g.strokeStyle = '#6d5a45'; g.lineWidth = 25; g.setLineDash([5, 9]); line(); g.stroke(); g.setLineDash([]);
  for (const k of [-8, 8]) {
    g.beginPath();
    pts.forEach(([x, y], i) => {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      g.lineTo(x - ((q[1] - p[1]) / l) * k, y + ((q[0] - p[0]) / l) * k);
    });
    ink(g, 2.2, '#3c3a34');
  }
}

/** The river's current, and the ice on it (thickest by the banks). Worked out once. */
function current(a) {
  const rng = makeRng(31);
  return Array.from({ length: Math.round(a.line.total / 15) }, () => {
    const p = a.line[rng.int(0, a.line.length - 2)], o = rng.range(-0.85, 0.85) * a.hw, l = rng.range(14, 46);
    return [p.x - Math.sin(p.a) * o, p.y + Math.cos(p.a) * o, Math.cos(p.a) * l, Math.sin(p.a) * l];
  });
}
function floes(a) {
  const rng = makeRng(32);
  return Array.from({ length: Math.round(a.line.total / 20) }, () => {
    const p = a.line[rng.int(0, a.line.length - 1)], side = rng() < 0.5 ? -1 : 1, o = side * a.hw * (1 - rng() * rng() * 1.1);
    const r = rng.range(8, 28), n = rng.int(5, 7), x = p.x - Math.sin(p.a) * o * 0.92, y = p.y + Math.cos(p.a) * o * 0.92;
    const pts = Array.from({ length: n }, (_, k) => { const q = (k / n) * TAU, d = r * rng.range(0.7, 1); return [x + Math.cos(q) * d, y + Math.sin(q) * d]; });
    return { x, y, pts, c: rng() < 0.7 ? CITY.ice : '#c9d2d3' };
  });
}

/** The coasts of the world, very roughly (from Natural Earth, public domain): x,y in px from the middle. */
const ATLAS = '20,42 14,30 17,21 16,15 10,9 12,3 4,0 -11,2 -20,-7 -20,-18 -7,-35 12,-37 12,-32 23,-28 26,-32 40,-29 43,-36 33,-36 31,-40 50,-42 44,-46 47,-49 41,-45 38,-49 33,-43 35,-41 27,-41 29,-37 27,-36 23,-42 16,-47 15,-45 22,-40 19,-38 11,-45 4,-44 -1,-37 -7,-35 -11,-36 -11,-44 -2,-44 -1,-48 -6,-50 12,-56 10,-61 13,-61 12,-57 17,-56 25,-58 26,-61 29,-61 28,-63 36,-64 26,-65 26,-68 30,-70 27,-71 21,-67 23,-64 17,-58 13,-64 7,-62 8,-65 6,-65 9,-65 6,-67 13,-68 22,-75 33,-77 48,-74 50,-73 47,-71 38,-73 45,-69 44,-70 53,-71 52,-74 56,-72 73,-76 82,-74 80,-77 84,-80 87,-79 88,-74 83,-72 86,-71 90,-75 95,-73 89,-75 90,-79 100,-78 100,-76 97,-80 104,-80 104,-82 125,-85 137,-83 126,-79 149,-80 157,-77 174,-79 191,-77 193,-74 211,-76 228,-71 224,-69 217,-72 209,-70 215,-67 196,-64 194,-62 196,-59 188,-53 187,-60 197,-67 192,-65 189,-66 186,-63 171,-63 162,-58 170,-55 163,-45 153,-40 155,-34 152,-33 152,-37 149,-40 145,-38 146,-41 141,-39 147,-37 143,-34 146,-30 144,-28 146,-28 144,-22 132,-16 128,-17 127,-15 131,-7 126,-2 120,-8 119,-3 125,6 118,-2 117,-12 113,-11 109,-20 96,-11 93,-2 87,-19 85,-17 83,-19 85,-20 80,-23 69,-23 58,-28 62,-21 68,-24 72,-19 66,-12 53,-7 42,-27 41,-25 39,-28 51,-6 61,-6 62,-4 48,11 47,15 49,26 42,32 43,37 36,45 24,50 20,42|-69,1 -61,3 -60,7 -63,10 -60,11 -57,9 -54,12 -48,11 -42,14 -42,18 -47,23 -49,34 -58,38 -59,42 -65,50 -69,49 -70,47 -68,52 -78,57 -76,59 -81,63 -79,66 -83,68 -82,71 -89,71 -87,71 -90,69 -88,66 -91,64 -87,62 -88,53 -84,32 -97,15 -97,9 -92,3 -93,-2 -97,-1 -105,-8 -124,-14 -137,-30 -132,-19 -148,-39 -150,-50 -147,-49 -147,-51 -153,-53 -152,-55 -154,-54 -155,-59 -162,-63 -177,-65 -182,-63 -180,-66 -196,-58 -188,-63 -198,-65 -193,-70 -202,-71 -192,-72 -199,-75 -188,-78 -163,-75 -154,-77 -129,-72 -127,-74 -130,-74 -127,-75 -115,-74 -115,-72 -112,-74 -116,-76 -114,-78 -105,-73 -103,-76 -99,-76 -98,-72 -112,-69 -109,-68 -114,-65 -111,-60 -99,-58 -95,-53 -96,-58 -92,-60 -94,-67 -88,-67 -83,-65 -83,-61 -77,-64 -73,-58 -69,-58 -72,-56 -67,-56 -68,-54 -80,-52 -89,-47 -79,-51 -77,-50 -80,-50 -73,-46 -83,-45 -84,-42 -91,-40 -91,-37 -92,-39 -91,-35 -98,-29 -97,-22 -104,-29 -114,-28 -117,-25 -115,-14 -110,-14 -108,-17 -104,-18 -107,-11 -100,-10 -98,-3 -92,-2 -86,-7 -86,-3 -84,-7 -74,-5 -69,1|172,22 176,31 184,39 179,53 170,54 166,49 164,50 165,47 163,50 157,46 140,50 136,39 137,34 145,32 151,25 156,26 158,21 164,22 163,26 168,29 172,22|-36,-92 -26,-91 -36,-90 -26,-90 -28,-89 -14,-90 -24,-88 -23,-87 -26,-85 -22,-84 -27,-84 -23,-83 -27,-82 -23,-81 -27,-81 -25,-80 -33,-80 -26,-80 -32,-79 -26,-77 -35,-77 -27,-76 -48,-71 -52,-64 -58,-65 -62,-69 -60,-70 -62,-69 -61,-71 -64,-71 -61,-72 -64,-72 -61,-73 -64,-73 -60,-75 -65,-77 -61,-76 -62,-78 -67,-78 -66,-80 -70,-83 -82,-83 -85,-84 -80,-85 -87,-86 -73,-90 -36,-92|-104,-77 -99,-80 -97,-78 -86,-78 -80,-75 -83,-75 -74,-72 -76,-70 -82,-71 -77,-68 -83,-68 -79,-66 -93,-69 -88,-71 -88,-74 -95,-77 -107,-77 -105,-77 -108,-78 -107,-80 -102,-81 -104,-77|-83,-92 -74,-91 -94,-87 -89,-86 -98,-85 -94,-84 -107,-84 -102,-85 -104,-87 -98,-87 -104,-88 -92,-90 -110,-90 -83,-92|169,11 181,20 167,17 157,10 161,9 162,12 165,10 169,11|132,6 133,6 140,0 143,2 142,5 143,7 138,13 132,12 132,6|-137,-79 -129,-78 -128,-80 -121,-76 -124,-75 -136,-74 -141,-76 -134,-76 -143,-78 -137,-79|59,23 61,26 57,38 53,38 53,33 53,27 59,23|116,2 127,11 127,15 123,13 116,2|-3,-54 -6,-54 -3,-57 -7,-60 -5,-62 -2,-61 -5,-59 2,-55 0,-53 -7,-52 -3,-54|169,-42 168,-34 161,-33 157,-33 166,-37 169,-42|-144,-81 -138,-80 -149,-78 -151,-78 -150,-81 -144,-81|-19,-71 -16,-70 -22,-68 -27,-70 -19,-71|-110,-89 -102,-87 -109,-86 -116,-88 -110,-89|-113,-84 -96,-83 -100,-82 -110,-82 -116,-84 -113,-84|208,58 208,61 202,64 200,62 208,58|20,-88 26,-86 20,-84 16,-86 20,-86 13,-88 20,-88|81,-83 67,-81 81,-83|150,7 144,8 145,10 148,9 146,10 147,13 145,12 144,15 143,12 144,7 150,7|-130,-83 -139,-82 -130,-83|-67,-54 -68,-52 -64,-51 -63,-48 -71,-49 -67,-54|208,50 214,53 211,58 208,50|-9,-58 -7,-57 -8,-55 -12,-55 -12,-57 -9,-58|129,15 137,18 128,17 129,15';

/* ------------------------------------------------------------ one painter per kind of thing */
const DRAW = {
  river(g, a) {
    const parts = inView(a.line, a.hw + 40);
    if (!parts.length) { return; }
    g.save();
    for (const [w, c] of [[34, 'rgba(150,140,120,0.45)'], [16, CITY.bank], [3, P.ink], [0, CITY.water], [-a.hw * 0.9, CITY.deep]]) {
      g.strokeStyle = c; g.lineWidth = a.hw * 2 + w;
      for (const l of parts) { g.beginPath(); for (const p of l) { g.lineTo(p.x, p.y); } g.stroke(); }
    }
    const here = (x, y, m) => x > clip.x0 - m && x < clip.x1 + m && y > clip.y0 - m && y < clip.y1 + m;
    g.strokeStyle = 'rgba(223,228,227,0.35)'; g.lineWidth = 1.4;
    for (const [x, y, dx, dy] of (a.flow ||= current(a))) { if (here(x, y, 50)) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + dy); g.stroke(); } }
    for (const f of (a.ice ||= floes(a))) {
      if (!here(f.x, f.y, 30)) { continue; }
      trace(g, f.pts); g.fillStyle = f.c; g.fill(); ink(g, 0.9, 'rgba(60,78,86,0.5)');
    }
    g.restore();
  },

  bridge(g, a) {
    const [A, B, C, D] = a.poly;                                    // A-D and B-C are the parapets
    g.fillStyle = 'rgba(30,40,46,0.35)'; trace(g, a.poly.map(([x, y]) => [x + 8, y + 12])); g.fill();
    trace(g, a.poly); g.fillStyle = CITY.street; g.fill();
    const rng = seeded(a), n = 22;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      g.beginPath(); g.moveTo(A[0] + (D[0] - A[0]) * t, A[1] + (D[1] - A[1]) * t); g.lineTo(B[0] + (C[0] - B[0]) * t, B[1] + (C[1] - B[1]) * t);
      ink(g, i % 5 ? 0.9 : 2.2, i % 5 ? 'rgba(38,36,30,0.22)' : 'rgba(38,36,30,0.5)');
    }
    for (const [p, q] of [[A, D], [B, C]]) {                        // shot-up parapets
      let t = 0;
      while (t < 1) {
        const l = rng.range(0.1, 0.26), e = Math.min(1, t + l);
        g.beginPath(); g.moveTo(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t); g.lineTo(p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e);
        ink(g, 10); ink(g, 7, TONES[4][0]);
        t = e + rng.range(0.015, 0.05);
      }
    }
    for (let i = 0; i < 3; i++) {
      const t = rng.range(0.2, 0.8), u = rng.range(0.25, 0.75);
      const x = A[0] + (B[0] - A[0]) * u + (D[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * u + (D[1] - A[1]) * t;
      blob(g, { x, y, r: rng.range(8, 15), seed: rng() }); g.fillStyle = '#5d5a53'; g.fill();
    }
  },

  rails(g, a) {
    // a flat bed of ballast, and boards where the streets cross
    const line = (list) => { g.beginPath(); for (const p of list) { g.lineTo(p.x, p.y); } };
    g.strokeStyle = 'rgba(120,112,96,0.35)'; g.lineWidth = a.hw * 2 + 12; line(a.line); g.stroke();
    g.strokeStyle = '#a39a89'; g.lineWidth = a.hw * 2 - 2; line(a.line); g.stroke();
    for (const q of a.gates) {
      const near = a.line.filter((p) => p.s > q.s0 - 50 && p.s < q.s1 + 50);
      g.save();
      const m = near[near.length >> 1];
      g.translate(q.x, q.y); g.rotate(m ? m.a : 0);
      g.fillStyle = CITY.street; g.fillRect(-(q.s1 - q.s0) / 2, -a.hw - 9, q.s1 - q.s0, a.hw * 2 + 18);
      g.restore();
    }
    track(g, a.line.map((p) => [p.x, p.y]));
    for (const q of a.gates) {
      g.save(); g.translate(q.x, q.y);
      g.fillStyle = 'rgba(125,104,78,0.85)';
      const w = q.s1 - q.s0 - 20;
      for (const o of [-18, 0, 18]) { g.fillRect(-w / 2, o - (o ? 4 : 6), w, o ? 8 : 12); }
      g.restore();
    }
  },

  floor(g, a) {
    g.save();
    // the floor ends in broken edges, not a ruled line
    const er = makeRng(a.x + a.y * 3), edge = [];
    const run = (x0, y0, x1, y1, nx, ny) => {
      const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 24);
      for (let i = 0; i < n; i++) { const o = er.range(-3, 13); edge.push([x0 + ((x1 - x0) * i) / n + nx * o, y0 + ((y1 - y0) * i) / n + ny * o]); }
    };
    run(a.x, a.y, a.x + a.w, a.y, 0, 1); run(a.x + a.w, a.y, a.x + a.w, a.y + a.h, -1, 0);
    run(a.x + a.w, a.y + a.h, a.x, a.y + a.h, 0, -1); run(a.x, a.y + a.h, a.x, a.y, 1, 0);
    trace(g, edge); g.clip();
    g.fillStyle = FLOORS[a.style] || FLOORS.stone; g.fillRect(a.x, a.y, a.w, a.h);
    const rng = makeRng(a.x * 7 + a.y), step = a.style === 'tile' ? 26 : 40;
    g.strokeStyle = 'rgba(38,36,30,0.12)'; g.lineWidth = 1;
    if (a.style === 'wood') {
      for (let y = a.y; y < a.y + a.h; y += 13) {
        g.beginPath(); g.moveTo(a.x, y); g.lineTo(a.x + a.w, y); g.stroke();
        const x = a.x + rng() * a.w; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 13); g.stroke();
      }
    } else if (a.style === 'tile' || a.style === 'stone') {
      for (let x = a.x; x < a.x + a.w; x += step) { g.beginPath(); g.moveTo(x, a.y); g.lineTo(x, a.y + a.h); g.stroke(); }
      for (let y = a.y; y < a.y + a.h; y += step) { g.beginPath(); g.moveTo(a.x, y); g.lineTo(a.x + a.w, y); g.stroke(); }
    }
    for (let i = 0; i < (a.w * a.h) / 14000; i++) {                 // wear: ash, snow blown in, burns
      blob(g, { x: a.x + rng() * a.w, y: a.y + rng() * a.h, r: rng.range(20, 80), seed: rng() }, 13, 0.6);
      g.fillStyle = rng() < 0.5 ? 'rgba(244,242,236,0.13)' : 'rgba(80,72,60,0.06)'; g.fill();
    }
    if (a.style === 'tile' || a.style === 'stone') {
      for (let i = 0; i < 14; i++) {                                 // slabs gone
        const x = a.x + Math.floor(rng() * (a.w / step)) * step, y = a.y + Math.floor(rng() * (a.h / step)) * step;
        g.fillStyle = 'rgba(90,80,66,0.1)'; g.fillRect(x, y, step, step);
      }
    }
    g.restore();
  },

  crater(g, a) {
    const rng = seeded(a);
    g.globalAlpha = 0.8;
    g.fillStyle = '#9b9283'; blob(g, { ...a, r: a.r * 1.5 }, 11, 0.3); g.fill();
    g.globalAlpha = 1;
    g.fillStyle = '#7a7163'; blob(g, a, 10, 0.16); g.fill(); ink(g, 1.1, 'rgba(38,36,30,0.6)');
    g.fillStyle = '#5b5449'; blob(g, { x: a.x - a.r * 0.08, y: a.y - a.r * 0.1, r: a.r * 0.62, seed: a.seed }, 9, 0.16); g.fill();
    if (a.r > 24) { g.fillStyle = 'rgba(160,184,192,0.7)'; g.beginPath(); g.ellipse(a.x, a.y, a.r * 0.32, a.r * 0.24, 0.3, 0, TAU); g.fill(); }   // frozen puddle
    stones(g, rng, a.x, a.y, a.r * 1.5, 7, 4);
  },

  rubble(g, a) {
    const rng = seeded(a);
    g.fillStyle = 'rgba(122,112,97,0.45)'; blob(g, a, 9, 0.4); g.fill();
    stones(g, rng, a.x, a.y, a.r, Math.round(a.r * 0.8), a.tone);
  },

  chevron(g, a) {
    g.save(); g.translate(a.x, a.y); g.rotate(a.a); g.globalAlpha = 0.75; g.fillStyle = a.c;
    for (let i = 0; i < 2; i++) {
      const o = i * 11 - 6;
      g.beginPath(); g.moveTo(o, -11); g.lineTo(o + 9, 0); g.lineTo(o, 11); g.lineTo(o - 4, 11); g.lineTo(o + 5, 0); g.lineTo(o - 4, -11); g.closePath(); g.fill();
    }
    g.restore();
  },

  paint(g, a) { text(g, a.text, a.x, a.y, { font: `600 14px ${FONT.label}`, c: a.c, a: 0.8, spacing: 3 }); },
  banner(g, a) { text(g, a.text, a.x, a.y, { font: `22px ${FONT.head}`, c: '#262a1d', a: 0.42, spacing: 4 }); },
  label(g, a) { text(g, a.text, a.x, a.y, { font: `600 12px ${FONT.label}`, c: '#262a1d', a: 0.72, spacing: 3 }); },

  frontline(g, a) { g.fillStyle = P.red; for (let x = -a.r; x < a.r; x += 20) { g.fillRect(a.x + x, a.y - 3, 12, 6); } },
  border(g, a) {
    g.save(); g.translate(a.x, a.y); g.rotate(a.a); g.fillStyle = '#c8102e';
    for (let x = -a.r + 6; x < a.r - 8; x += 20) { g.fillRect(x, -3, 12, 6); }
    g.restore();
  },
  track(g, a) { track(g, a.poly); },

  redstar(g, a) {
    g.save(); g.translate(a.x, a.y); g.globalAlpha = 0.24; g.fillStyle = '#c8102e';
    g.beginPath();
    for (let i = 0; i < 10; i++) { const q = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? a.r * 0.42 : a.r; g.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
    g.closePath(); g.fill(); g.restore();
  },
  ring(g, a) {
    g.save(); g.globalAlpha = 0.3; g.strokeStyle = a.c; g.lineWidth = 5; g.setLineDash([9.2, 4.7]);
    for (const r of [a.r, a.r * 0.72]) { g.beginPath(); g.arc(a.x, a.y, r, 0, TAU); g.stroke(); }
    g.restore();
  },
  /** The Geography room's floor: the world in 432 x 216 px, under a grid of 30 degrees. */
  atlas(g, a) {
    const world = (a.land ||= ATLAS.split('|').map((l) => l.split(' ').map((p) => p.split(',').map(Number))));
    g.save(); g.translate(a.x, a.y);
    g.beginPath(); g.rect(-216, -108, 432, 216); g.fillStyle = 'rgba(111,138,150,0.42)'; g.fill(); g.clip();
    g.beginPath();
    for (let x = -180; x <= 180; x += 36) { g.moveTo(x, -108); g.lineTo(x, 108); }
    for (let y = -100; y <= 108; y += 36) { g.moveTo(-216, y); g.lineTo(216, y); }
    ink(g, 0.8, 'rgba(38,42,29,0.2)');
    for (const p of world) { trace(g, p); g.fillStyle = 'rgba(226,217,190,0.95)'; g.fill(); ink(g, 1.1, 'rgba(38,42,29,0.55)'); }
    g.restore();
    g.strokeStyle = 'rgba(38,42,29,0.6)'; g.lineWidth = 2; g.strokeRect(a.x - 216, a.y - 108, 432, 216);
  },
  glow(g, a) {
    g.save(); g.globalAlpha = 0.45; g.strokeStyle = a.c; g.lineWidth = 2.5; g.translate(a.x, a.y);
    for (const r of [a.r, a.r * 0.86]) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
    g.beginPath();                                                   // a spell circle: a seven-pointed star
    for (let i = 0; i <= 7; i++) { const q = ((i * 3) / 7) * TAU - Math.PI / 2; g.lineTo(Math.cos(q) * a.r * 0.86, Math.sin(q) * a.r * 0.86); }
    g.stroke();
    g.restore();
  },
  sheet(g, a) {
    g.save(); g.translate(a.x, a.y); g.rotate(a.a); g.fillStyle = '#f1ecdc'; g.fillRect(-5, -7, 10, 14); ink2(g, -5, -7, 10, 14);
    g.fillStyle = 'rgba(38,42,29,0.5)'; for (let i = 0; i < 3; i++) { g.fillRect(-3, -4 + i * 3.4, 6, 1); }
    g.restore();
  },

  /* ---------------------------------------- things that stand up */
  house(g, a) {
    const rng = seeded(a), t = TONES[a.tone], w = a.w, h = a.h;
    // what fell outward
    for (let i = 0; i < (a.state === 'roof' ? 1 : 5); i++) {
      const q = rng() * TAU, x = a.x + Math.cos(q) * w * 0.52, y = a.y + Math.sin(q) * h * 0.52;
      stones(g, rng, x, y, 22, 9, a.tone);
    }
    at(g, a, () => {
      if (a.state === 'roof') { roof(g, rng, a, t); return; }
      const T = 11;
      // floor and the marks of the rooms that were there
      g.fillStyle = a.open ? '#a1988a' : CITY.inside; g.fillRect(-w / 2, -h / 2, w, h);
      g.save(); g.beginPath(); g.rect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8); g.clip();
      for (let i = 0; i < 4; i++) {
        blob(g, { x: rng.range(-0.5, 0.5) * w, y: rng.range(-0.5, 0.5) * h, r: rng.range(20, 54), seed: rng() });
        g.fillStyle = a.open ? rng.pick(['rgba(90,80,68,0.25)', 'rgba(236,233,225,0.3)']) : rng.pick([CITY.insideDark, 'rgba(222,217,207,0.35)', CITY.insideDark]); g.fill();
      }
      const cuts = w > 150 ? 2 : 1;
      if (!a.open) {
        // party walls, some of them down
        for (let i = 1; i <= cuts; i++) {
          const x = -w / 2 + (w * i) / (cuts + 1) + rng.range(-9, 9), l = h * rng.range(0.55, 1);
          slab(g, x - 3.5, rng() < 0.5 ? -h / 2 : h / 2 - l, 7, l, t);
        }
        const y = rng.range(-0.14, 0.14) * h, x0 = -w / 2 + rng.range(0, 0.35) * w;
        slab(g, x0, y - 3, w * rng.range(0.4, 0.8), 6, t);
        // charred joists
        if (rng() < 0.6) {
          const bx = rng.range(-0.45, 0.1) * w, n = rng.int(3, 6);
          for (let i = 0; i < n; i++) {
            g.save(); g.translate(bx + i * 13, 0); g.rotate(rng.range(-0.08, 0.08));
            g.fillStyle = CITY.char; g.fillRect(-2, -h / 2, 4, h * rng.range(0.5, 1)); g.restore();
          }
        }
        // a corner of the roof still hanging on
        if (rng() < 0.4) {
          const rw = w * rng.range(0.25, 0.45), rh = h * rng.range(0.4, 0.8), sx = rng() < 0.5 ? -1 : 1, sy = rng() < 0.5 ? -1 : 1;
          g.beginPath(); g.moveTo((sx * w) / 2, (sy * h) / 2); g.lineTo(sx * (w / 2 - rw), (sy * h) / 2);
          g.lineTo(sx * (w / 2 - rw * 0.8), sy * (h / 2 - rh * 0.5)); g.lineTo(sx * (w / 2 - rw * 0.4), sy * (h / 2 - rh * 0.6)); g.lineTo((sx * w) / 2, sy * (h / 2 - rh)); g.closePath();
          g.fillStyle = CITY.rust; g.fill(); ink(g, 1.4);
        }
      }
      for (let i = 0; i < 3; i++) { stones(g, rng, rng.range(-0.42, 0.42) * w, rng.range(-0.42, 0.42) * h, 26, a.open ? 6 : 16, a.tone); }
      g.restore();
      if (a.open) { return; }                                       // its walls are drawn on their own
      // the shell: four thick walls, windows through them, bites out of the top
      for (const [x, y, ww, hh] of [[-w / 2, -h / 2, w, T], [-w / 2, h / 2 - T, w, T], [-w / 2, -h / 2 + T - 1, T, h - T * 2 + 2], [w / 2 - T, -h / 2 + T - 1, T, h - T * 2 + 2]]) {
        g.fillStyle = t[0]; g.fillRect(x, y, ww, hh);
        g.fillStyle = t[1]; if (ww > hh) { g.fillRect(x, y, ww, 3); } else { g.fillRect(x, y, 3, hh); }
      }
      g.fillStyle = t[2];
      for (let x = -w / 2 + 22; x < w / 2 - 26; x += 26) { g.fillRect(x, -h / 2 + 2, 10, T - 4); g.fillRect(x, h / 2 - T + 2, 10, T - 4); }
      for (let y = -h / 2 + 24; y < h / 2 - 28; y += 26) { g.fillRect(-w / 2 + 2, y, T - 4, 10); g.fillRect(w / 2 - T + 2, y, T - 4, 10); }
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); ink(g, 2);
      g.beginPath(); g.rect(-w / 2 + T, -h / 2 + T, w - T * 2, h - T * 2); ink(g, 1.2);
      for (let i = 0; i < 3; i++) {                                  // breaches, choked with brick
        const side = rng.int(0, 3), u = rng.range(-0.36, 0.36);
        const bx = side < 2 ? u * w : ((side === 2 ? -1 : 1) * (w - T)) / 2, by = side < 2 ? ((side ? 1 : -1) * (h - T)) / 2 : u * h;
        blob(g, { x: bx, y: by, r: rng.range(12, 21), seed: rng() }, 8, 0.3); g.fillStyle = '#978e7f'; g.fill(); ink(g, 1, 'rgba(38,36,30,0.45)');
        stones(g, rng, bx, by, 15, 11, a.tone);
      }
    });
  },

  heap(g, a) {
    const rng = seeded(a), t = TONES[a.tone];
    stones(g, rng, a.x, a.y, Math.max(a.w, a.h) * 0.58, 26, a.tone);
    trace(g, a.poly); g.fillStyle = '#8c8374'; g.fill(); ink(g, 1.8);
    g.save(); trace(g, a.poly); g.clip();
    blob(g, { x: a.x - 6, y: a.y - 6, r: Math.min(a.w, a.h) * 0.42, seed: a.seed }, 9, 0.3); g.fillStyle = '#a0978a'; g.fill();
    stones(g, rng, a.x, a.y, Math.max(a.w, a.h) * 0.5, Math.round((a.w * a.h) / 190), a.tone);
    at(g, a, () => {
      for (let i = 0; i < 4; i++) { g.save(); g.translate(rng.range(-0.3, 0.3) * a.w, rng.range(-0.3, 0.3) * a.h); g.rotate(rng() * TAU); g.fillStyle = CITY.char; g.fillRect(-22, -2, 44, 4); g.restore(); }
      slab(g, -a.w * 0.36, -a.h * 0.3, a.w * 0.3, 8, t);
    });
    g.restore();
  },

  wall(g, a) {
    const t = TONES[a.tone], rng = seeded(a);
    trace(g, a.poly); g.fillStyle = t[0]; g.fill();
    // lit top edge, and courses of brick across it
    const [A, B, C, D] = a.poly;
    g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.save(); trace(g, a.poly); g.clip();
    g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); ink(g, 6, t[1]);
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    for (let s = 9; s < L; s += rng.range(9, 17)) {
      const k = s / L;
      g.beginPath(); g.moveTo(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k); g.lineTo(D[0] + (C[0] - D[0]) * k, D[1] + (C[1] - D[1]) * k); ink(g, 1, t[2]);
    }
    g.restore();
    trace(g, a.poly); ink(g, 1.7);
    for (const [p, q] of [[A, D], [B, C]]) { stones(g, rng, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 12, 6, a.tone); }
  },

  wagon(g, a) {
    const rng = seeded(a), w = a.w, h = a.h;
    at(g, a, () => {
      const c = [CITY.rust, '#6b5138', '#5c5f52', '#4d4a43'][a.type];
      g.fillStyle = P.ink; g.fillRect(-w / 2 - 5, -3, w + 10, 6);
      if (a.type === 3) {                                          // tank wagon
        g.beginPath(); g.rect(-w / 2, -h / 2 + 2, w, h - 4); g.fillStyle = '#3f3d37'; g.fill(); ink(g, 1.6);
        g.beginPath(); g.ellipse(0, 0, w / 2 - 5, h / 2 - 4, 0, 0, TAU); g.fillStyle = '#6a675d'; g.fill(); ink(g, 1.4);
        g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fillStyle = '#4b483f'; g.fill(); ink(g, 1.2); return;
      }
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.fillStyle = c; g.fill(); ink(g, 1.8);
      if (a.type === 2) {                                          // open truck with coal
        g.beginPath(); g.rect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10); g.fillStyle = '#35332e'; g.fill(); ink(g, 1);
        return;
      }
      g.strokeStyle = 'rgba(38,36,30,0.4)'; g.lineWidth = 1;
      for (let x = -w / 2 + 9; x < w / 2; x += 9) { g.beginPath(); g.moveTo(x, -h / 2); g.lineTo(x, h / 2); g.stroke(); }
      g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); ink(g, 1.4);
      if (!a.whole) {                                              // burnt through
        blob(g, { x: rng.range(-0.3, 0.3) * w, y: 0, r: rng.range(9, 15), seed: rng() }, 8, 0.4); g.fillStyle = '#2f2c27'; g.fill();
      }
    });
  },

  silos(g, a) {
    at(g, a, () => {
      const t = TONES[3];
      g.beginPath(); g.rect(-95, -50, 190, 100); g.fillStyle = '#9d9583'; g.fill(); ink(g, 2);
      for (let i = 0; i < 4; i++) {
        for (const y of [-24, 24]) {
          g.beginPath(); g.arc(-68 + i * 40, y, 21, 0, TAU); g.fillStyle = t[0]; g.fill(); ink(g, 1.8);
          g.beginPath(); g.arc(-68 + i * 40, y, 13, 0, TAU); g.fillStyle = (i * 2 + (y > 0)) % 3 ? t[1] : '#4d473d'; g.fill(); ink(g, 1);
        }
      }
      g.beginPath(); g.rect(66, -38, 25, 76); g.fillStyle = t[2]; g.fill(); ink(g, 1.6);
      const rng = seeded(a); stones(g, rng, 60, 40, 24, 18, 3); stones(g, rng, -90, -44, 22, 14, 3);
    });
  },

  tower(g, a) {
    g.save(); g.translate(a.x, a.y);
    g.beginPath(); g.arc(0, 0, a.r, 0, TAU); g.fillStyle = TONES[0][0]; g.fill(); ink(g, 2);
    g.beginPath(); g.arc(0, 0, a.r * 0.74, 0, TAU); g.fillStyle = CITY.rust; g.fill(); ink(g, 1.4);
    for (let i = 0; i < 10; i++) { const q = (i / 10) * TAU; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(q) * a.r * 0.74, Math.sin(q) * a.r * 0.74); ink(g, 1, 'rgba(38,36,30,0.5)'); }
    blob(g, { x: 9, y: -7, r: 13, seed: a.seed }, 8, 0.4); g.fillStyle = '#322e28'; g.fill();
    g.beginPath(); g.arc(0, 0, 4, 0, TAU); g.fillStyle = P.ink; g.fill();
    g.restore();
  },

  stump(g, a) {
    const rng = seeded(a), t = TONES[3];
    g.beginPath(); g.arc(a.x, a.y, a.r, 0, TAU); g.fillStyle = t[0]; g.fill(); ink(g, 2);
    g.beginPath(); g.arc(a.x, a.y, a.r * 0.66, 0, TAU); g.fillStyle = CITY.insideDark; g.fill(); ink(g, 1.4);
    stones(g, rng, a.x, a.y, a.r * 0.6, 22, 3); stones(g, rng, a.x + 30, a.y + 30, 22, 14, 3);
  },
  pillar(g, a) {
    g.beginPath(); g.arc(a.x, a.y, a.r, 0, TAU); g.fillStyle = TONES[3][0]; g.fill(); ink(g, 1.8);
    g.beginPath(); g.arc(a.x - 1, a.y - 1, a.r * 0.62, 0, TAU); g.fillStyle = TONES[3][1]; g.fill(); ink(g, 1);
  },

  /** Six stone children hand in hand round a crocodile. */
  fountain(g, a) {
    g.save(); g.translate(a.x, a.y);
    g.beginPath(); g.arc(0, 0, a.r, 0, TAU); g.fillStyle = TONES[3][0]; g.fill(); ink(g, 2);
    g.beginPath(); g.arc(0, 0, a.r - 9, 0, TAU); g.fillStyle = '#b7c4c7'; g.fill(); ink(g, 1.3);
    g.beginPath(); g.arc(0, 0, a.r - 18, 0, TAU); g.fillStyle = '#d5cfbf'; g.fill(); ink(g, 1);
    g.fillStyle = '#7f8c6d'; g.beginPath(); g.moveTo(19, 0); g.lineTo(9, -4); g.lineTo(-8, -5); g.lineTo(-20, -1); g.lineTo(-8, 5); g.lineTo(9, 4); g.closePath(); g.fill(); ink(g, 1);
    const R = a.r - 26;
    g.beginPath(); g.arc(0, 0, R, 0, TAU); ink(g, 3, '#f2eee2');
    for (let i = 0; i < 6; i++) {
      const q = (i / 6) * TAU + 0.3, x = Math.cos(q) * R, y = Math.sin(q) * R;
      g.beginPath(); g.ellipse(x, y, 7, 4.6, q + Math.PI / 2, 0, TAU); g.fillStyle = '#f2eee2'; g.fill(); ink(g, 1.1);
      g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fillStyle = '#e2dccb'; g.fill(); ink(g, 0.9);
    }
    g.restore();
  },

  tent(g, a) {
    at(g, a, () => {
      const w = a.w, h = a.h;
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.fillStyle = '#7c8258'; g.fill();
      g.fillStyle = '#6b714a'; g.fillRect(-w / 2, 0, w, h / 2);
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); ink(g, 1.8);
      g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); ink(g, 1.6);
      for (let x = -w / 2 + 26; x < w / 2; x += 26) { g.beginPath(); g.moveTo(x, -h / 2); g.lineTo(x, h / 2); ink(g, 1, 'rgba(38,42,29,0.35)'); }
    });
  },
  crate(g, a) {
    at(g, a, () => {
      g.beginPath(); g.rect(-12, -12, 24, 24); g.fillStyle = '#9b8257'; g.fill(); ink(g, 1.6);
      g.beginPath(); g.rect(-8, -8, 16, 16); ink(g, 1, 'rgba(38,42,29,0.5)');
      g.beginPath(); g.moveTo(-8, -8); g.lineTo(8, 8); ink(g, 1, 'rgba(38,42,29,0.5)');
    });
  },
  press(g, a) {
    at(g, a, () => {
      const w = a.w, h = a.h;
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.fillStyle = CITY.steel; g.fill(); ink(g, 1.8);
      const long = w > h;
      for (const k of [-0.25, 0.05, 0.32]) { g.beginPath(); g.rect(long ? k * w : -w * 0.36, long ? -h * 0.36 : k * h, long ? 9 : w * 0.72, long ? h * 0.72 : 9); g.fillStyle = '#8d8d85'; g.fill(); ink(g, 1); }
    });
  },
  shelf(g, a) {
    const rng = seeded(a);
    at(g, a, () => {
      g.beginPath(); g.rect(-a.w / 2, -a.h / 2, a.w, a.h); g.fillStyle = '#6d553a'; g.fill();
      for (let y = -a.h / 2 + 3; y < a.h / 2 - 5; y += 5) {
        for (const s of [-1, 1]) { if (rng() < 0.82) { g.fillStyle = rng.pick(['#9c4a3a', '#4f6b7a', '#c0a35c', '#5f6b3c', '#d9d1b7']); g.fillRect(s < 0 ? -a.w / 2 + 2 : 1, y, a.w / 2 - 3, 4); } }
      }
      g.beginPath(); g.rect(-a.w / 2, -a.h / 2, a.w, a.h); ink(g, 1.7);
    });
  },
  bench(g, a) { g.beginPath(); g.rect(a.x - a.w / 2, a.y - a.h / 2, a.w, a.h); g.fillStyle = '#8a6f4d'; g.fill(); ink(g, 1.5); g.beginPath(); g.moveTo(a.x - a.w / 2, a.y); g.lineTo(a.x + a.w / 2, a.y); ink(g, 1); },
  block(g, a) {
    at(g, a, () => {
      g.beginPath(); g.rect(-a.w / 2, -a.h / 2, a.w, a.h); g.fillStyle = '#a5a196'; g.fill(); ink(g, 1.7);
      g.fillStyle = '#c0bdb3'; g.fillRect(-a.w / 2 + 3, -a.h / 2 + 3, a.w - 6, 5);
      g.fillStyle = '#f0eee8'; g.fillRect(-a.w / 2 + 3, a.h / 2 - 7, a.w * 0.5, 4);
    });
  },
  bags(g, a) {
    const rng = seeded(a);
    at(g, a, () => {
      for (const y of [-4, 4]) {
        for (let x = -a.w / 2 + 7; x < a.w / 2 - 2; x += 13) {
          g.beginPath(); g.ellipse(x + (y > 0 ? 4 : 0), y + rng.range(-1, 1), 8, 5, rng.range(-0.15, 0.15), 0, TAU); g.fillStyle = rng.pick(['#b3a57c', '#a89a72', '#bdb08a']); g.fill(); ink(g, 1.1);
        }
      }
    });
  },
  trap(g, a) {
    const rng = seeded(a), q = rng() * TAU;
    g.save(); g.translate(a.x, a.y); g.rotate(q);
    for (const r of [0, TAU / 6, TAU / 3]) { g.save(); g.rotate(r); g.fillStyle = P.ink; g.fillRect(-14, -3.4, 28, 6.8); g.fillStyle = '#7a5a45'; g.fillRect(-12.6, -2, 25.2, 4); g.restore(); }
    g.restore();
  },
  wreck(g, a) {
    const rng = seeded(a);
    g.fillStyle = 'rgba(40,36,30,0.35)'; blob(g, { x: a.x, y: a.y, r: 46, seed: a.seed }, 9, 0.3); g.fill();
    at(g, a, () => {
      const c = a.tidy ? '#75604b' : '#4c443a', d = a.tidy ? '#8b7359' : '#5e5446';
      g.beginPath(); g.rect(-27, -14, 54, 28); g.fillStyle = c; g.fill();
      g.fillStyle = '#2d2a25'; g.fillRect(-27, -14, 54, 5); g.fillRect(-27, 9, 54, 5);
      g.beginPath(); g.rect(-27, -14, 54, 28); ink(g, 1.6);
      g.save(); g.translate(rng.range(-6, 6), rng.range(-3, 3)); g.rotate(rng() * TAU);
      g.beginPath(); g.rect(6, -1.8, 26, 3.6); g.fillStyle = d; g.fill(); ink(g, 1.1);
      g.beginPath(); g.ellipse(0, 0, 11, 9, 0, 0, TAU); g.fillStyle = d; g.fill(); ink(g, 1.5);
      g.beginPath(); g.arc(-2, 0, 4, 0, TAU); g.fillStyle = '#1f1d19'; g.fill();
      g.restore();
      blob(g, { x: rng.range(-16, 16), y: 0, r: 8, seed: rng() }, 7, 0.4); g.fillStyle = '#26231e'; g.fill();
    });
  },
  tree(g, a) {
    // bare and burnt
    const rng = seeded(a);
    g.save(); g.translate(a.x, a.y); g.lineCap = 'round';
    for (const [dx, c] of [[4, 'rgba(34,32,28,0.16)'], [0, '#453e34']]) {
      const r2 = seeded(a);
      g.save(); g.translate(dx, dx * 1.4);
      for (let i = 0; i < 6; i++) {
        const q = (i / 6) * TAU + r2.range(-0.4, 0.4), l = a.r * r2.range(0.6, 1), x = Math.cos(q) * l, y = Math.sin(q) * l;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y); ink(g, 2.6, c);
        for (const s of [-0.5, 0.45]) { g.beginPath(); g.moveTo(x * 0.55, y * 0.55); g.lineTo(x * 0.55 + Math.cos(q + s) * l * 0.4, y * 0.55 + Math.sin(q + s) * l * 0.4); ink(g, 1.4, c); }
      }
      g.restore();
    }
    g.beginPath(); g.arc(0, 0, 3.6 + rng(), 0, TAU); g.fillStyle = '#2f2a23'; g.fill();
    g.restore();
  },
  pine(g, a) {
    g.save(); g.translate(a.x, a.y);
    g.beginPath(); g.ellipse(7, 10, a.r, a.r * 0.9, 0, 0, TAU); g.fillStyle = 'rgba(34,40,44,0.16)'; g.fill();
    const rng = seeded(a), turn = rng() * TAU;
    for (const [k, c] of [[1, '#4c5f4b'], [0.72, '#5f7460'], [0.42, '#e9ece8']]) {
      g.beginPath();
      for (let i = 0; i < 18; i++) { const q = turn + (i / 18) * TAU, r = a.r * k * (i % 2 ? 0.76 : 1); g.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
      g.closePath(); g.fillStyle = c; g.fill(); if (k === 1) { ink(g, 1.3); }
    }
    g.restore();
  },

  /* ---------------------------------------- the country */
  field(g, a) {
    const c = [['#b3a689', '#a69878'], ['#bfb79f', '#b2a98e'], ['#aaa387', '#9d9577']][a.type];
    at(g, a, () => {
      const w = a.w, h = a.h, rng = seeded(a), edge = [];
      for (let i = 0; i < 26; i++) { const q = i / 26, s = q < 0.35 ? [q / 0.35, 0] : q < 0.5 ? [1, (q - 0.35) / 0.15] : q < 0.85 ? [1 - (q - 0.5) / 0.35, 1] : [0, 1 - (q - 0.85) / 0.15]; edge.push([(s[0] - 0.5) * w + rng.range(-7, 7), (s[1] - 0.5) * h + rng.range(-7, 7)]); }
      trace(g, edge); g.fillStyle = c[0]; g.fill(); g.save(); g.clip();
      g.strokeStyle = c[1]; g.lineWidth = 4.5; g.beginPath();
      for (let y = -h / 2 + 7; y < h / 2; y += 13) { g.moveTo(-w / 2, y); g.lineTo(w / 2, y); }
      g.stroke();
      g.strokeStyle = 'rgba(238,234,224,0.5)'; g.lineWidth = 2; g.beginPath();                     // snow lying in the furrows
      for (let y = -h / 2 + 13; y < h / 2; y += 13) { let x = -w / 2 + rng.range(0, 90); while (x < w / 2) { const l = rng.range(20, 120); g.moveTo(x, y); g.lineTo(x + l, y); x += l + rng.range(30, 160); } }
      g.stroke(); g.restore();
    });
  },
  pond(g, a) {
    blob(g, { ...a, r: a.r * 1.1 }, 13, 0.24); g.fillStyle = '#b9b3a2'; g.fill();
    blob(g, a, 13, 0.24); g.fillStyle = '#c3d0d2'; g.fill(); ink(g, 1.4, 'rgba(60,78,86,0.6)');
    blob(g, { ...a, r: a.r * 0.7 }, 11, 0.3); g.fillStyle = '#d5dedf'; g.fill();
    const rng = seeded(a);
    for (let i = 0; i < 7; i++) {                                    // cracks in the ice
      let x = a.x + rng.range(-0.5, 0.5) * a.r, y = a.y + rng.range(-0.5, 0.5) * a.r, q = rng() * TAU;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { q += rng.range(-0.6, 0.6); x += Math.cos(q) * a.r * 0.12; y += Math.sin(q) * a.r * 0.12; g.lineTo(x, y); }
      ink(g, 1, 'rgba(70,92,100,0.45)');
    }
  },
  rock(g, a) {
    const rng = seeded(a);
    trace(g, a.poly); g.fillStyle = '#8b8a84'; g.fill();
    g.save(); trace(g, a.poly); g.clip();
    g.fillStyle = '#6f6e69'; g.beginPath(); g.moveTo(a.x - a.r * 1.2, a.y + a.r * 0.25); g.lineTo(a.x + a.r * 0.2, a.y + a.r * 0.1); g.lineTo(a.x + a.r * 1.2, a.y - a.r * 0.5); g.lineTo(a.x + a.r * 1.3, a.y + a.r * 1.3); g.lineTo(a.x - a.r * 1.3, a.y + a.r * 1.3); g.closePath(); g.fill();
    blob(g, { x: a.x - a.r * 0.24, y: a.y - a.r * 0.36, r: a.r * 0.56, seed: a.seed }, 8, 0.35); g.fillStyle = '#e9e7e0'; g.fill();
    g.beginPath(); g.moveTo(a.x + a.r * 0.2, a.y + a.r * 0.1); g.lineTo(a.x + a.r * rng.range(0, 0.4), a.y + a.r); ink(g, 1.1, 'rgba(38,36,30,0.6)');
    g.restore();
    trace(g, a.poly); ink(g, 2);
  },
  lowwall(g, a) {
    const rng = seeded(a), t = TONES[a.tone] || TONES[4];
    at(g, a, () => {
      const w = a.w, h = a.h;
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.fillStyle = t[2]; g.fill();
      for (const y of [-h / 4, h / 4]) {
        for (let x = -w / 2; x < w / 2 - 3;) { const l = Math.min(rng.range(7, 13), w / 2 - x); g.beginPath(); g.rect(x + 0.6, y - h / 4 + 0.6, l - 1.2, h / 2 - 1.2); g.fillStyle = rng.pick([t[0], t[1], '#b3ab9b']); g.fill(); x += l; }
      }
      g.beginPath(); g.rect(-w / 2, -h / 2, w, h); ink(g, 1.4);
    });
    stones(g, rng, a.poly[0][0], a.poly[0][1], 10, 4, a.tone); stones(g, rng, a.poly[2][0], a.poly[2][1], 10, 4, a.tone);
  },
  logs(g, a) {
    const rng = seeded(a);
    at(g, a, () => {
      for (const y of [-6.6, 6.6, 0]) {
        const o = rng.range(-4, 4), l = a.w - 8;
        g.beginPath(); g.rect(-l / 2 + o, y - 3.6, l, 7.2); g.fillStyle = y ? '#7d6547' : '#927755'; g.fill(); ink(g, 1.2);
        for (const e of [-1, 1]) { g.beginPath(); g.ellipse((e * l) / 2 + o, y, 2.2, 3.6, 0, 0, TAU); g.fillStyle = '#c9ae83'; g.fill(); ink(g, 0.9); }
      }
      g.fillStyle = 'rgba(240,238,232,0.75)'; g.fillRect(-a.w * 0.3, -2.2, a.w * 0.36, 3);
    });
  },
  trunk(g, a) {
    const rng = seeded(a), l = a.w;
    at(g, a, () => {
      g.lineCap = 'round';
      for (let i = 0; i < 7; i++) { const x = rng.range(-0.1, 0.48) * l, s = rng() < 0.5 ? -1 : 1; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + rng.range(6, 16), s * rng.range(10, 21)); ink(g, 1.8, '#5b4a35'); }
      g.beginPath(); g.moveTo(-l / 2, -5.4); g.lineTo(l / 2, -3); g.lineTo(l / 2, 3); g.lineTo(-l / 2, 5.4); g.closePath(); g.fillStyle = '#6f5a40'; g.fill(); ink(g, 1.4);
      g.beginPath(); g.moveTo(-l / 2 + 8, -2.6); g.lineTo(l / 2 - 14, -1.4); ink(g, 2, 'rgba(240,238,232,0.7)');
      g.beginPath(); g.ellipse(-l / 2, 0, 2.8, 5.6, 0, 0, TAU); g.fillStyle = '#c9ae83'; g.fill(); ink(g, 1.1);
    });
  },
  /** A bank of earth, thrown up in a hurry. */
  bank(g, a) {
    const rng = seeded(a);
    at(g, a, () => {
      const w = a.w, h = a.h, pts = [];
      for (let i = 0; i < 18; i++) { const q = (i / 18) * TAU; pts.push([Math.cos(q) * w * 0.53 * rng.range(0.92, 1.05), Math.sin(q) * h * 0.66 * rng.range(0.85, 1.1)]); }
      trace(g, pts); g.fillStyle = '#85745b'; g.fill(); ink(g, 1.5);
      g.beginPath(); g.ellipse(-w * 0.03, -h * 0.12, w * 0.4, h * 0.26, 0, 0, TAU); g.fillStyle = '#a08d70'; g.fill();
      for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(rng.range(-0.42, 0.42) * w, rng.range(-0.3, 0.4) * h, rng.range(1.2, 2.6), 0, TAU); g.fillStyle = '#6a5b46'; g.fill(); }
    });
  },
  /** The lair's floor: snow trodden to mud, rutted all over. */
  den(g, a) {
    const rng = seeded(a);
    g.fillStyle = 'rgba(120,104,80,0.3)'; blob(g, { x: a.x, y: a.y, r: a.r * 1.04, seed: a.seed }, 15, 0.12); g.fill();
    g.fillStyle = 'rgba(98,83,62,0.36)'; blob(g, { x: a.x, y: a.y, r: a.r * 0.8, seed: a.seed + 1 }, 13, 0.22); g.fill();
    g.lineWidth = 6; g.strokeStyle = 'rgba(66,55,41,0.3)'; g.setLineDash([4, 5]);
    for (let i = 0; i < 6; i++) {
      const R = a.r * rng.range(0.25, 0.68), q = rng() * TAU, o = rng.range(-26, 26);
      for (const k of [-11, 11]) { g.beginPath(); g.arc(a.x + o, a.y - o * 0.6, R + k, q, q + rng.range(1.2, 2.8)); g.stroke(); }
    }
    g.setLineDash([]);
  },
  /** Camouflage netting on poles. Only a picture: tanks stand on it. */
  net(g, a) {
    const rng = seeded(a), pts = [];
    for (let i = 0; i < 8; i++) { const q = (i / 8) * TAU + 0.39; pts.push([a.x + Math.cos(q) * a.r * 1.08, a.y + Math.sin(q) * a.r * 0.8]); }
    g.save(); trace(g, pts); g.fillStyle = 'rgba(94,100,70,0.55)'; g.fill(); g.clip();
    for (let i = 0; i < 46; i++) {
      g.fillStyle = rng.pick(['rgba(70,78,50,0.6)', 'rgba(132,118,86,0.55)', 'rgba(228,224,210,0.5)']);
      blob(g, { x: a.x + rng.range(-1, 1) * a.r, y: a.y + rng.range(-0.8, 0.8) * a.r, r: rng.range(5, 12), seed: rng() }, 6, 0.4); g.fill();
    }
    g.restore();
    trace(g, pts); ink(g, 1.2, 'rgba(38,42,29,0.6)');
    for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fillStyle = '#5f4a33'; g.fill(); ink(g, 1); }
  },
  mill(g, a) {
    g.save(); g.translate(a.x, a.y);
    g.beginPath(); g.arc(0, 0, 34, 0, TAU); g.fillStyle = TONES[3][0]; g.fill(); ink(g, 2);
    g.beginPath(); g.arc(0, 0, 25, 0, TAU); g.fillStyle = CITY.rust; g.fill(); ink(g, 1.4);
    g.rotate(0.5);
    for (let i = 0; i < 4; i++) {
      g.rotate(TAU / 4);
      if (i === 2) { g.beginPath(); g.moveTo(0, 0); g.lineTo(30, 3); ink(g, 4, '#5b4a35'); continue; }          // one sail shot away
      g.beginPath(); g.rect(10, -2, 52, 13); g.fillStyle = 'rgba(226,217,196,0.92)'; g.fill(); ink(g, 1.2);
      for (let x = 18; x < 60; x += 8) { g.beginPath(); g.moveTo(x, -2); g.lineTo(x, 11); ink(g, 0.9, 'rgba(38,42,29,0.5)'); }
      g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 0); ink(g, 3, '#5b4a35');
    }
    g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fillStyle = P.ink; g.fill(); g.restore();
  },
  lookout(g, a) {
    at(g, a, () => {
      g.beginPath(); g.rect(-24, -24, 48, 48); g.fillStyle = '#6d583f'; g.fill(); ink(g, 2);
      for (let x = -17; x < 24; x += 7) { g.beginPath(); g.moveTo(x, -24); g.lineTo(x, 24); ink(g, 0.9, 'rgba(38,36,30,0.45)'); }
      g.beginPath(); g.rect(-15, -15, 30, 30); g.fillStyle = '#e9e7e0'; g.fill(); ink(g, 1.6);
      g.beginPath(); g.moveTo(-15, -15); g.lineTo(15, 15); g.moveTo(15, -15); g.lineTo(-15, 15); ink(g, 1.1);
    });
  },

  /** A fingerpost: one plank per room, with an arrow that points the way. */
  post(g, a) {
    g.save(); g.translate(a.x, a.y);
    g.fillStyle = P.ink; g.fillRect(-2.5, -4, 5, a.arms.length * 19 + 12);
    g.font = `600 11px ${FONT.label}`; g.textBaseline = 'middle'; g.textAlign = 'left';
    if ('letterSpacing' in g) { g.letterSpacing = '1px'; }
    a.arms.forEach((m, i) => {
      const w = g.measureText(m.text).width + 34, y = i * 19;
      g.beginPath(); g.rect(-w / 2, y - 8, w, 16); g.fillStyle = '#d8c9a2'; g.fill(); ink(g, 1.5);
      g.fillStyle = m.c; g.fillRect(-w / 2 + 1, y - 7, 4, 14);
      g.save(); g.translate(-w / 2 + 15, y); g.rotate(m.a);
      g.beginPath(); g.moveTo(7, 0); g.lineTo(0, -5); g.lineTo(0, -1.6); g.lineTo(-6, -1.6); g.lineTo(-6, 1.6); g.lineTo(0, 1.6); g.lineTo(0, 5); g.closePath(); g.fillStyle = P.red; g.fill();
      g.restore();
      g.fillStyle = P.ink; g.fillText(m.text, -w / 2 + 26, y + 0.5);
    });
    g.restore();
  },
};

function ink2(g, x, y, w, h) { g.strokeStyle = 'rgba(38,42,29,0.5)'; g.lineWidth = 0.8; g.strokeRect(x, y, w, h); }

/** A stretch of inner wall. */
function slab(g, x, y, w, h, t) {
  g.beginPath(); g.rect(x, y, w, h); g.fillStyle = t[0]; g.fill(); ink(g, 1.1);
}

/** A roof that is still on: tin in the city's rear, snow over the river. */
function roof(g, rng, a, t) {
  const w = a.w, h = a.h, east = a.tone === 5, long = w >= h;
  const c = east ? ['#f1efe9', '#d9d8d1'] : rng.pick([[CITY.rust, '#73412b'], ['#77796c', '#63655a'], ['#6b7352', '#5a6145']]);
  g.beginPath(); g.rect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4); g.fillStyle = t[2]; g.fill(); ink(g, 1.8);
  g.fillStyle = c[0]; g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = c[1]; if (long) { g.fillRect(-w / 2, 0, w, h / 2); } else { g.fillRect(0, -h / 2, w / 2, h); }
  g.strokeStyle = 'rgba(38,36,30,0.25)'; g.lineWidth = 1;
  if (!east) {
    for (let s = -(long ? w : h) / 2 + 11; s < (long ? w : h) / 2; s += 11) { g.beginPath(); if (long) { g.moveTo(s, -h / 2); g.lineTo(s, h / 2); } else { g.moveTo(-w / 2, s); g.lineTo(w / 2, s); } g.stroke(); }
  }
  g.beginPath(); if (long) { g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); } else { g.moveTo(0, -h / 2); g.lineTo(0, h / 2); } ink(g, 1.6);
  const x = rng.range(-0.3, 0.3) * w, y = rng.range(-0.3, 0.3) * h;
  g.beginPath(); g.rect(x - 7, y - 7, 14, 14); g.fillStyle = TONES[0][0]; g.fill(); ink(g, 1.5);
  g.beginPath(); g.arc(x, y, 3.4, 0, TAU); g.fillStyle = P.ink; g.fill();
  if (!east && rng() < 0.45) { blob(g, { x: -x, y: -y, r: rng.range(12, 24), seed: rng() }, 8, 0.45); g.fillStyle = CITY.insideDark; g.fill(); ink(g, 1.2); }
}

