/**
 * EVERY NUMBER OF A TANK, for the tech tree
 * =========================================
 * Nothing is kept here: all of it is read, or worked out, from what the game itself plays by (base/content/tanks.js, crews.js, gunnery.js, shells.js, plates.js,
 * modules.js, base/entities/ram.js), so it can't say one thing while the tank does another. sheet(id) gives groups of rows:
 *
 *   { title, note, shells: [{ kind, name, pen, damage, speed }], rows: [{ name, says, more, is, digits, less }] }
 *
 * `is`: the bare number, to hold against another tank's, with `digits` after the point; `less`: less of it is better.
 */
import { Vector3 } from './vendor/three.js';
import { PLAYER_TANKS, ENEMY_TANKS } from './base/content/tanks.js';
import { TONS } from './base/entities/ram.js';
import { BACK, handling, train } from './crews.js';
import { AIM } from './gunnery.js';
import { LAYS } from './laying.js';
import { BREAK, INSIDE } from './modules.js';
import { KINDS, OVER, rounds, worth, skips } from './shells.js';
import { CLASSES } from './spotting.js';
import { DEEP, M } from './block.js';
import { Model } from './tanks.js';

const n = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }), deg = 180 / Math.PI;
const guns = [...Object.values(PLAYER_TANKS), ...Object.values(ENEMY_TANKS)].map((s) => s.gun), LEAST = Math.min(...guns), MOST = Math.max(...guns);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** The plates a level shot meets from one side, biggest first: { name, mm, worth (what AP has to go through, on most of it), skip (it is so steep that AP skips off) }. */
function seen(m, way, least) {
  const by = {}, STEP = 0.08;
  for (let y = 0.3; y < 3.4; y += STEP) {
    for (let u = -4.6; u < 4.6; u += STEP) {
      const h = m.plateAt(way.o(u, y), way.d); if (!h || !h.mm || /floor|hull roof|hatch$/.test(h.name)) { continue; }
      const q = (by[h.name] ||= { name: h.name, mm: h.mm, at: [], skip: 0 }); q.at.push(worth(h, 'ap').worth); if (skips('capped', h.off) >= 0.5) { q.skip++; }
    }
  }
  return Object.values(by).filter((q) => q.at.length * STEP * STEP >= least).sort((a, b) => b.at.length - a.at.length).map((q) => { q.at.sort((a, b) => a - b); return { name: q.name, mm: q.mm, worth: q.at[q.at.length >> 1], skip: q.skip > q.at.length / 2 }; });
}
const FROM = {
  front: { o: (u, y) => new Vector3(30, y, u), d: new Vector3(-1, 0, 0) },
  side: { o: (u, y) => new Vector3(u, y, 30), d: new Vector3(0, 0, -1) },
  rear: { o: (u, y) => new Vector3(-30, y, u), d: new Vector3(1, 0, 0) },
};

const kept = {};
export function sheet(id) {
  if (kept[id]) { return kept[id]; }
  const s = PLAYER_TANKS[id], h = handling(s, id), all = rounds(s), first = all[0], clip = s.clip, { at100: aim, settle, move, hull, turret } = AIM[id], arc = train(id, s), tips = !!arc && !arc[0] && !arc[1], inn = INSIDE[id], [down, up, by] = LAYS[id], fire = BREAK.fire[inn.fuel];
  const cycle = clip ? s.reload + (clip.size - 1) * clip.gap : s.reload, shots = clip ? clip.size : 1, top = (h.top / M) * 3.6, hp = Math.round((h.power * TONS[id]) / 10) * 10;
  const row = (name, says, is, o = {}) => ({ name, says, is, ...o }), num = (name, v, unit, o = {}) => row(name, `${n(v, o.digits)}${unit}`, +v.toFixed(o.digits || 0), o);
  const m = new Model(id); m.settle(); const plates = (way, least) => seen(m, FROM[way], least).map((p) => ({ name: cap(p.name), says: `${n(p.mm)} mm`, more: p.skip && OVER * p.mm >= LEAST ? (OVER * p.mm >= MOST ? 'too steep, bounces AP' : `bounces AP from guns up to ${n(OVER * p.mm)} mm`) : p.worth >= p.mm * 1.03 ? `counts as ${n(p.worth)}` : '' }));
  m.root.traverse((o) => o.geometry?.dispose());
  const swing = tips ? 'the whole tank aims' : arc && arc[0] !== arc[1] ? `${n(arc[0] * deg)}° left, ${n(arc[1] * deg)}° right` : arc ? `${n(arc[0] * deg)}° to each side` : 'all the way round';
  return (kept[id] = [
    { title: 'Shells', shells: all.map((r) => ({ kind: KINDS[r.ammo].name, name: r.round.startsWith(KINDS[r.ammo].name) ? '' : r.round, pen: r.pen, damage: r.damage, speed: r.shell })), note: 'Damage and what it goes through vary by 10% from shell to shell.', rows: [] },
    { title: 'Gun', note: 'Loading as in the 5v5. Outside it every gun loads twice as fast.', rows: [
      row('Caliber', `${s.gun} mm`),
      ...(clip ? [num('Shells in a clip', clip.size, ''), num('Between shells', clip.gap, ' s', { digits: 2, less: true }), num('New clip', s.reload, ' s', { digits: 2, less: true })] : [num('Reload', s.reload, ' s', { digits: 2, less: true })]),
      num('Shells a minute', (60 * shots) / cycle, '', { digits: 1 }), num('Damage a minute', (first.damage * 60 * shots) / cycle, '', { more: `with ${KINDS[first.ammo].name}, if all go through` }),
      num('Aiming time', settle, ' s', { digits: 1, less: true }), num('Circle at 100 m', aim, ' m', { digits: 2, less: true, more: 'radius, settled' }), num('At full speed', aim * (1 + move), ' m', { digits: 2, less: true }), num('Hull turning', aim * (1 + hull), ' m', { digits: 2, less: true }), ...(tips ? [] : [num(arc ? 'Gun swinging' : 'Turret turning', aim * (1 + turret), ' m', { digits: 2, less: true })]),
    ] },
    { title: arc ? 'Gun mount' : 'Turret', rows: [
      row('Swings', swing), ...(tips ? [] : [num(arc ? 'Gun turns' : 'Turret turns', h.traverse * deg, '° a second')]),
      num('Gun dips', -down, '°', { digits: 1, more: by ? [by.side && `${-by.side[2]}° to the sides`, by.back && (by.back[1] ? `${-by.back[1]}° behind` : 'level behind')].filter(Boolean).join(', ') : '' }), num('Gun lifts', up, '°', { digits: 1 }),
    ] },
    { title: 'Armor from the front', note: 'Thickness, and what the slope makes of it for a level AP shell.', rows: plates('front', 0.03) },
    { title: 'From the side', rows: plates('side', 0.25) },
    { title: 'From behind', rows: plates('rear', 0.25) },
    { title: 'Health', rows: [
      num('Health', s.hp, ' HP'), num('Weight', TONS[id], ' t', { digits: 1, more: 'the heavier tank wins a crash' }),
      num('Catches fire', fire * 100, '%', { less: true, more: `when AP goes through the engine; burns ${inn.fuel === 'turbine' ? 'jet fuel' : inn.fuel}` }),
      row('Fire damage', n(s.hp * BREAK.fire.whole), undefined, { more: `over ${BREAK.fire.time} s, if you let it burn` }),
    ] },
    { title: 'Spotting', rows: [
      row('Class', cap(CLASSES[s.cls].name)), num('Camouflage', s.camo * 100, '%', { more: 'how much harder it is to spot than its size makes it' }), num('Spots at', s.view, ' m', { more: 'a common tank standing in the open; farther if it drives, fires or you use the sight' }),
    ] },
    { title: 'Driving', rows: [
      num('Top speed', top, ' km/h'), num('In reverse', top * BACK, ' km/h'), num('Hull turns', h.pivot * deg, '° a second'),
      num('Engine', hp, ' hp', { more: s.turbine ? 'gas turbine' : inn.fuel === 'turbine' ? 'diesel and a gas turbine' : `${s.engine.cyl} cylinders, ${inn.fuel}` }), num('Power', h.power, ' hp a tonne', { digits: 1 }),
      num('Wades', s.ford || 0, ' m', { digits: 2, more: (s.ford || 0) >= DEEP ? 'can ford the river' : `the river is ${n(DEEP, 2)} m, use a bridge` }),
    ] },
    { title: 'The same for every tank', rows: [
      row('Track off', `${BREAK.track.time} s to mend`, undefined, { more: `the hull turns at ${n(BREAK.track.turn * 100)}%; with both off, not at all` }),
      row('Shells hit', `${n(BREAK.rack.more * 100)}% more damage`, undefined, { more: `${n(BREAK.rack.chance * 100)}% chance; loading takes ${n(BREAK.rack.slow, 1)} times as long for ${BREAK.rack.time} s` }),
      row('Repair kits', `${BREAK.kits.full}`, undefined, { more: `a new one every ${BREAK.kits.back} s` }),
    ] },
  ]);
}
