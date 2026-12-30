import { TILE, targetSpots } from '../world/world.js';
import { load, save } from '../core/storage.js';

export const PAD_R = 42;             // px: the painted pad
export const PAD_WAIT = 3;           // s on a pad before its page opens

/**
 * One pad per room that has an `href`: stand your tank on it for PAD_WAIT seconds and the
 * page opens; drive off and the count starts over.
 * Rooms with `locked` get a boarded-over pad instead, which only says why.
 * A room with a `targets` list gets one pad per entry instead; those
 * can carry a `logo` image that replaces the arrow.
 * The boss's lair has a pad of its own (LAIR in content/site.js).
 */
export function buildTargets(world) {
  const targets = [];
  for (const r of world.rooms) {
    if (r.hub) { continue; }
    const spots = targetSpots(r);
    (r.targets || [null]).forEach((sub, i) => targets.push(makeTarget(r, sub, spots[i])));
  }
  const { lair } = world;
  if (lair.pad) { targets.push(makeTarget({ ...lair, id: 'lair' }, lair.pad, { tx: lair.x + lair.pad.dx, ty: lair.y + lair.pad.dy })); }
  return targets;
}

function makeTarget(r, sub, spot) {
  const id = sub ? r.id + '.' + sub.id : r.id;
  return {
      room: r,
      id,
      label: sub ? sub.label : r.name,
      blurb: sub ? sub.blurb : r.blurb,
      href: (sub ? sub.href : r.href) || null,
      external: !!(sub && /^https?:/.test(sub.href || '')),
      logo: sub && sub.logo ? sub.logo : null,
      locked: r.locked || null,
      accent: (sub && sub.accent) || r.accent || '#c98f4b',
      x: spot.tx * TILE,
      y: spot.ty * TILE,
      r: PAD_R,
      state: 'idle',              // idle | done
      wait: 0,                    // s your tank has stood on it
      spent: false,               // it has had its say: drive off before it counts again
      bob: Math.random() * 6.28,
      visited: load('garrison.visited.' + id) === '1',
  };
}

/** Is this tank on the pad? Its middle has to be, not just a track. */
export const onPad = (t, tank) => !tank.dead && Math.hypot(tank.x - t.x, tank.y - t.y) < PAD_R - 6;

export function markVisited(t) {
  save('garrison.visited.' + t.id, '1');
  t.visited = true;
}
