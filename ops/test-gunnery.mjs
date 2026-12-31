// node ops/test-gunnery.mjs : Garrison's gunnery (garrison/3d/gunnery.js). A shell is flown step by step as the game does it (main.js _shells) and has to
// cross the line of sight at the range the gun is zeroed to, and pass the marks of the sight where they say.
import assert from 'node:assert/strict';
import { AIM, G, RANGEFINDER, MARKS, CRUISE, STOP, step, pace, rounded, zeroed, sighted, under, marks } from '../garrison/3d/gunnery.js';
import { PLAYER_TANKS, ENEMY_TANKS } from '../garrison/3d/base/content/tanks.js';

const TICK = 1 / 60, unit = (p, a = 0.7) => ({ x: Math.cos(p) * Math.cos(a), y: Math.sin(p), z: Math.cos(p) * Math.sin(a) });
/** How far under the line `s` a shell that left along `b` is, `m` m out. */
function fly(b, s, m, v) {
  const p = { x: 0, y: 0, z: 0 }, u = { x: b.x * v, y: b.y * v, z: b.z * v };
  for (;;) {
    const q = { x: p.x + u.x * TICK, y: p.y + u.y * TICK - 0.5 * G * TICK * TICK, z: p.z + u.z * TICK }, a = Math.hypot(p.x, p.y, p.z), e = Math.hypot(q.x, q.y, q.z);
    if (e >= m) { const k = (m - a) / (e - a); return s.y * m - (p.y + (q.y - p.y) * k); }
    Object.assign(p, q); u.y -= G * TICK;
  }
}

const speeds = [...new Set(Object.values(PLAYER_TANKS).flatMap((t) => [t.shell, ...(t.also || []).map((a) => a.shell)]))]; assert.ok(speeds.length > 5 && speeds.every((v) => v > 200));
for (const v of speeds) {
  for (const pitch of [-0.3, 0, 0.35]) {
    for (const m of [25, 100, 300, 600, 900]) {
      const s = unit(pitch), b = zeroed({ ...s }, m, v), off = fly(b, s, m, v); assert.ok(Math.abs(off) < 0.02, `${v} m/s, zeroed to ${m} m at ${pitch}: ${off.toFixed(3)} m off`);
      const back = sighted({ ...b }, m, v); assert.ok(Math.hypot(back.x - s.x, back.y - s.y, back.z - s.z) < 1e-6, 'sighted() undoes zeroed()');
      for (const far of [m + 100, m + 300]) { const fall = fly(b, s, far, v), say = Math.sin(under(far, m, v, pitch)) * far; assert.ok(Math.abs(fall - say * Math.cos(pitch) - (s.y * far - far * Math.sin(pitch))) < 0.35 * Math.max(1, far / 400), `mark ${far} at ${m}: ${fall} against ${say}`); }
    }
  }
  const s = unit(0); assert.equal(zeroed(s, 0, v), s, 'at 0 the bore is the line of sight'); assert.ok(Math.abs(fly(unit(0), unit(0), 300, v) - (G / 2) * (300 / v) ** 2) < 0.01, 'and the shell falls as gravity has it');
  for (const px of [900, 1870, 15000, 23000]) {
    const all = marks(0, v, px); for (let i = 1; i < all.length; i++) { assert.ok(all[i].y - all[i - 1].y >= MARKS.room * 0.98, 'room between two marks'); } assert.ok(all.every((q) => q.m <= MARKS.most && q.y >= MARKS.clear));
    assert.ok(marks(250, v, px).every((q) => q.m > 250), 'only what is farther than the zero');
  }
}
assert.ok(under(500, 0, 700) > 3.9 * under(500, 0, 1400), 'half the speed, four times the drop');

for (const id of [...Object.keys(PLAYER_TANKS), ...Object.keys(ENEMY_TANKS)]) { const a = AIM[id]; assert.ok(a, id); for (const k of ['at100', 'settle', 'move', 'hull', 'turret', 'shot']) { assert.ok(a[k] > 0, `${id} ${k}`); } }

assert.equal(rounded(3), RANGEFINDER.step); assert.equal(rounded(260), 250); assert.equal(rounded(263), 275);
assert.equal(CRUISE.length, 6); assert.equal(pace(STOP, 15, 6), 0); assert.deepEqual([0, 1, 2, 3, 4, 5].map((l) => +(pace(l, 20, 8) * 3.6).toFixed(1)), [-28.8, -5, 0, 5, 36, 72]);
assert.equal(step(5, 1), 5); assert.equal(step(0, -1), 0); assert.equal(step(STOP, 1), STOP + 1); assert.equal(pace(3, 1, 0.4), 1, 'never more than it does');
console.log(`gunnery: ${speeds.length} shells, ${Object.keys(AIM).length} guns, all well`);
