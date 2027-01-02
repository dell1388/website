// node garrison-live/test_spotting.mjs : the rules of spotting in Garrison (garrison/3d/spotting.js) and what each tank has for them.
import assert from 'node:assert/strict';
import { SPOT, CLASSES, Track, best, level, areaOf, observability, revealed, spotFar, closeness, attention } from '../garrison/3d/spotting.js';
import { PLAYER_TANKS, ENEMY_TANKS } from '../garrison/3d/base/content/tanks.js';

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`), run = (name, f) => { try { f(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, e.message); process.exitCode = 1; } };
const open = { camo: 0, area: 10, run: 0, still: 0, shot: 99, veil: 0 };

run('every tank has its class, camo and view', () => {
  const all = [...Object.entries(PLAYER_TANKS), ...Object.entries(ENEMY_TANKS)]; for (const [id, s] of all) { assert.ok(CLASSES[s.cls], id); assert.ok(s.camo >= 0 && s.camo <= 0.25, id); assert.ok(s.view >= 140 && s.view <= 190, id); }
  const mine = Object.values(PLAYER_TANKS).map((s) => s.view), gap = Math.max(...mine) / Math.min(...mine); assert.ok(gap >= 1.2 && gap <= 1.301, `best scout over worst: ${gap}`);
  assert.equal(PLAYER_TANKS.maus.camo, 0); assert.equal(PLAYER_TANKS.ikv103.camo, 0.25); const lights = all.filter(([, s]) => s.cls === 'light').map(([, s]) => s.view), rest = all.filter(([, s]) => s.cls !== 'light').map(([, s]) => s.view); assert.ok(Math.min(...lights) > Math.max(...rest));
});
run('B: 1 in the open, less when still or behind leaves, more when driving or firing', () => {
  near(observability(open), 1); near(observability({ ...open, camo: 0.25 }), 0.75); near(observability({ ...open, still: 5 }), 0.8); near(observability({ ...open, run: 1 }), 1.5); near(observability({ ...open, shot: 0 }), 1.6); near(observability({ ...open, shot: 3 }), 1.3); near(observability({ ...open, veil: 1 }), 1 / 1.7); near(observability({ ...open, area: 40 }), 2);
  assert.ok(areaOf([6.5, 3.3, 2.4], [0, 0, 1]) > areaOf([6.5, 3.3, 2.4], [1, 0, 0]));
});
run('R, Sd and C', () => { near(revealed(2), 100); near(spotFar(150, 1, 1), 150); near(spotFar(150, 4, 1), 150 * 4 ** 0.35); near(spotFar(170, 25, 2), 340); near(closeness(0, 100), 1); near(closeness(50, 100), 0.75); near(closeness(120, 100), 0); });
run('A', () => {
  near(attention({ off: 3 }), 1); near(attention({ off: 25 }), 0.3); near(attention({ off: 26 }), 0.1); near(attention({ off: 170 }), 0.1); near(attention({ off: 1.9, zoom: 4 }), 1); assert.ok(attention({ off: 3, zoom: 4 }) < 1);
  near(attention({ off: 0, calm: 1.5 }), 1.4); near(attention({ off: 0, swing: 50 }), 0.6); near(attention({ off: 0, calm: 2, alert: true }), 1.5); near(attention({ off: 0, kmh: 80 }), 0.8);
});
run('V builds, jumps, holds, fades and flashes', () => {
  const t = new Track(), go = (s, q) => { for (let i = 0; i < Math.round(s * 60); i++) { t.step(1 / 60, q); } }; go(0.25, { rate: 1, sees: true }); near(t.v, 0.4, 1e-6); go(0.5, {}); near(t.v, 0.4, 0.01); go(1, {}); near(t.v, 0.05, 0.02); go(1, {}); near(t.v, 0);
  t.step(1 / 60, { reveal: true }); near(t.v, 0.8); go(5, {}); t.shot(); go(1, { line: true }); near(t.v, SPOT.flash.to); go(5, {}); t.shot(); go(0.5, {}); near(t.v, 0);
  assert.deepEqual([0, 0.08, 0.3, 0.65, 0.9, 1].map(level), [0, 1, 2, 3, 4, 4]); assert.deepEqual(best([{ rate: 0.2, sees: true }, { rate: 0.5, line: true }]), { rate: 0.5, sees: true, reveal: false, line: true });
});
