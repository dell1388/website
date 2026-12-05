import { TILE, targetSpots } from '../world/world.js';
import { load, save } from '../core/storage.js';

/**
 * One shootable target per room that has an `href`.
 * Rooms with `locked` get an unbreakable sign instead - shooting it just
 * rattles and shows the locked label.
 * A room with a `targets` list gets one target per entry instead; those
 * can carry a `logo` image that replaces the bullseye.
 */
export function buildTargets(world) {
  const targets = [];
  for (const r of world.rooms) {
    if (r.hub) { continue; }
    const spots = targetSpots(r);
    (r.targets || [null]).forEach((sub, i) => targets.push(makeTarget(r, sub, spots[i])));
  }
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
      r: 26,
      hp: 3,
      maxHp: 3,
      state: 'idle',              // idle | breaking | done
      shake: 0,
      bob: Math.random() * 6.28,
      openT: 0,
      visited: load('garrison.visited.' + id) === '1',
      dead: false,
  };
}

export function markVisited(t) {
  save('garrison.visited.' + t.id, '1');
  t.visited = true;
}
