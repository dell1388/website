/*
 * SPOTTING: the rules
 * ===================
 * How well your side sees each enemy tank: one number V from 0 to 1, the same for everybody on the side. The owner's own design (December 2026).
 * EVERY NUMBER of it is in SPOT here, apart from what differs from tank to tank: `camo` (K), `view` and `cls` in base/content/tanks.js.
 *
 *   V    what you see (ghosts.js draws it, main.js has the marks)
 *   V1   a shimmer
 *   V2   a blurred grey shape without its gun
 *   V3   the tank itself, a round mark over it and on the map, its health as your side last saw it
 *   V4   its class instead of the round mark, its health as it is, and how thick the plate under your gun is
 *
 * Only sums: nothing of the page or the 3D library in here, since the server of the battles between players does them too (garrison-live/server.mjs
 * keeps V there, one for each side). Who looks at what, with walls and trees between, is in spotted.js.
 * The crews, bots or not, go by the same rules for whom they may fire at, each by what it has seen itself.
 */
export const SPOT = {
  /** Where V1, V2, V3 and V4 begin. */
  levels: [0.08, 0.3, 0.65, 0.9],
  /** B, how easy a tank is to spot: 1 is a common tank standing in the open. */
  tank: {
    area: 10, power: 0.5,                                         // m² of it in sight that make B 1, and how much the area tells
    front: 0.85, side: 0.75, top: 0.8,                            // the share of its box, seen from there, that is tank
    moving: 0.5,                                                  // at top speed that much more
    still: { after: 5, by: 0.8 },                                 // s without moving, and what that makes of it
    shot: { more: 0.6, fades: 6 },                                // just fired; s until that is forgotten
    veil: { less: 0.7, trees: 6 },                                // behind leaves; so many trees on the line are all the cover there is
  },
  /** Closer than R it is seen at once. R = m × B, so what is easy to spot shows from farther off: the owner's word (December 2026). */
  reveal: { m: 50, way: 1, to: 0.8 },
  /** Sd, how far off it can be spotted at all: the tank's own `view` × zoom^`zoom` × B, never more than `most` m. */
  far: { zoom: 0.35, most: 340 },
  /** A, how hard somebody looks at it. */
  look: {
    core: 4, edge: 25, atEdge: 0.3, rest: 0.1,                    // degrees off the crosshair: 1 within the first, that much at the second, that much beyond and behind you
    steady: { under: 6, after: 1.5, by: 1.4 },                    // degrees a second, s
    sweep: { over: 45, by: 0.6 },
    alert: { by: 1.5, for: 8, near: 25, hears: 60 },              // s, and m from where something was noticed; m an engine is heard
    pace: 400,                                                    // km/h of your own that would leave nothing of it
    most: 1.5,
    crew: 0.4,                                                    // a bot of yours, wherever its gun points
    hit: { zoom: 2 },                                             // a bot in the 5v5 that was hit and doesn't know by whom (bots.js, HIT): it looks where its gun points, as you would through the sight
  },
  /** V a second at best; s it stays with nobody seeing the tank; V a second it loses after that. */
  grow: 1.6, hold: 0.5, fall: 0.35,
  /** A shot is seen by whoever has a clear line to it, however far. `on: false` takes it out. */
  flash: { on: true, to: 0.45, for: 1.2 },
  /** The old help: what your shell would do to the plate under the gun, in words and by the color of the circle. The owner wants the plain thickness only. */
  calculator: false,
};

/**
 * The marks over a tank and on the map, in a box from -10 to 10. The owner picked these (December 2026; the bars on January 1, 2027, as light tanks and
 * destroyers were too much alike): two bars, a square in four pieces, a hexagon in six, and for a destroyer a triangle in three, point down. Gaps are 2 wide: thinner ones close at this size.
 */
export const CLASSES = {
  light: { name: 'light tank', path: 'M-5.5 -8H-1V8H-5.5ZM1 -8H5.5V8H1Z' },
  medium: { name: 'medium tank', path: 'M6.95 1L6.95 6.95L1 6.95L1 1ZM-1 1L-1 6.95L-6.95 6.95L-6.95 1ZM-6.95 -6.95L-1 -6.95L-1 -1L-6.95 -1ZM1 -6.95L6.95 -6.95L6.95 -1L1 -1Z' },
  heavy: { name: 'heavy tank', path: 'M7.87 1L7.87 4.54L4.8 6.32L1.73 1ZM3.07 7.32L0 9.09L-3.07 7.32L0 2ZM-1.73 1L-4.8 6.32L-7.87 4.54L-7.87 1ZM-1.73 -1L-7.87 -1L-7.87 -4.55L-4.8 -6.32ZM0 -9.09L3.07 -7.32L0 -2L-3.07 -7.32ZM4.8 -6.32L7.87 -4.54L7.87 -1L1.73 -1Z' },
  td: { name: 'tank destroyer', path: 'M-1 -1.88L-1 5.63L-7.5 -5.63ZM-6.5 -7.36L6.5 -7.36L0 -3.61ZM7.5 -5.63L1 5.63L1 -1.88Z' },
};
export const ROUND_MARK = 'M-6 0A6 6 0 1 1 6 0A6 6 0 1 1 -6 0Z';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 0: nothing of it shows; 1 to 4. */
export const level = (v) => { let n = 0; while (n < 4 && v >= SPOT.levels[n]) { n++; } return n; };

/** m² of a tank `long` by `wide` by `high` m in sight from a direction, given as how far along its own axes that points: [ahead, up, across]. */
export function areaOf([long, wide, high], [x, y, z]) { const t = SPOT.tank; return Math.abs(x) * wide * high * t.front + Math.abs(z) * long * high * t.side + Math.abs(y) * long * wide * t.top; }

/** B. `camo` K; `area` m² in sight; `run` 0 to 1 of its top speed; `still` s since it moved; `shot` s since it fired; `veil` 0 to 1. */
export function observability({ camo, area, run, still, shot, veil }) {
  const t = SPOT.tank, fired = clamp(1 - shot / t.shot.fades, 0, 1);
  return ((1 - camo) * (area / t.area) ** t.power * (1 + t.moving * clamp(run, 0, 1)) * (1 + t.shot.more * fired) * (still >= t.still.after ? t.still.by : 1)) / (1 + t.veil.less * clamp(veil, 0, 1));
}

/** R, m. */
export const revealed = (b) => SPOT.reveal.m * b ** SPOT.reveal.way;
/** Sd, m, for a crew that sees `view` m, through a sight of `zoom`. */
export const spotFar = (view, zoom, b) => Math.min(SPOT.far.most, view * zoom ** SPOT.far.zoom * b);
/** C: 1 close by, 0 at Sd and past it. */
export const closeness = (d, sd) => (sd > 0 ? Math.max(0, 1 - (d / sd) ** 2) : 0);

/** A, for a player. `off`: degrees from the crosshair; `zoom`; `calm`: s the eye has been steady; `swing`: degrees a second it turns; `alert`; `kmh`. */
export function attention({ off, zoom = 1, calm = 0, swing = 0, alert = false, kmh = 0 }) {
  const l = SPOT.look, core = l.core / Math.sqrt(zoom);
  let a = off <= core ? 1 : off <= l.edge ? 1 - ((1 - l.atEdge) * (off - core)) / (l.edge - core) : l.rest;
  if (calm >= l.steady.after) { a *= l.steady.by; } if (swing > l.sweep.over) { a *= l.sweep.by; } if (alert) { a *= l.alert.by; }
  return clamp(a * (1 - Math.abs(kmh) / l.pace), 0, l.most);
}

/** V of one tank for one side, as time goes by. */
export class Track {
  v = 0; gone = 0; flash = 0;
  /** It fired. */
  shot() { this.flash = SPOT.flash.for; }
  /** `rate`: the best C × A of anybody on the side; `sees`: somebody sees it; `reveal`: is within R of it; `line`: has a clear line to it, however far. */
  step(dt, { rate = 0, sees = false, reveal = false, line = false } = {}) {
    if (sees || reveal) {
      this.gone = 0; if (reveal && this.v < SPOT.reveal.to) { this.v = SPOT.reveal.to; }
      this.v = Math.min(1, this.v + SPOT.grow * rate * dt);
    } else { this.gone += dt; if (this.gone > SPOT.hold) { this.v = Math.max(0, this.v - SPOT.fall * dt); } }
    if (this.flash > 0) { this.flash -= dt; if (SPOT.flash.on && line) { this.v = Math.max(this.v, SPOT.flash.to); } }
    return this.v;
  }
}
/** The best of several looks at one tank. */
export const best = (looks) => looks.reduce((a, b) => ({ rate: Math.max(a.rate, b.rate || 0), sees: a.sees || !!b.sees, reveal: a.reveal || !!b.reveal, line: a.line || !!b.line }), { rate: 0, sees: false, reveal: false, line: false });
