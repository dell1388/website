/**
 * EVERY PLATE OF EVERY TANK
 * =========================
 * What a shell has to go through in 3D: each plate its own thickness, at the angle it has on the model.
 * The flat map keeps its own table (content/tanks.js); this one is not read there.
 *
 * Where a number comes from, best first, as the owner asked (December 2026):
 *   DOC   a document or a measurement, or a book or article that goes back to one:
 *         - Tiger I, Tiger II, Panther: Handbook on German Military Forces, TM-E 30-451, US War Department 1945
 *           (lonesentry.com); roofs and floors: Jentz and Doyle by way of panzerworld.com and F. Prado's Armor Site
 *         - Jagdtiger: F. Prado's Armor Site; roof and mantlet War Thunder
 *         - Jagdpanther: ww2-weapons.com, after the 1943 specification
 *         - Panzer IV H: Spielberger (hull front), Osprey (skirts)
 *         - IS-4: weaponsystems.net
 *         - IS-7: measured at Kubinka by N. Moran, by way of Wikipedia and tankhistoria.com
 *         - ISU-152: Wikipedia's table. Object 268: Wikipedia, after tankarchives.ca and the Kubinka museum
 *         - AMX 50: tankarchives.com (hull sides). Strv 103: H. Hogman, hhogman.se (front)
 *   WT    War Thunder's armour tables (old-wiki.warthunder.com; Conway's turret and the Sheridan: wiki.warthunder.com)
 *   WOT   World of Tanks
 *   OWN   the site owner's own number (Maus, January 2027: 220, 200 and 185 before; the foot of its side is as it was)
 *   GUESS nobody says, or they say something no single plate can stand for: ours, by its neighbours and by what plays well
 */
import { zones, slabRings, hull2 } from './parts.js';

const DOC = 'document', WT = 'War Thunder', GUESS = 'guess', OWN = 'the owner';

/**
 * For each tank its volumes in the order its design lists them (axis.js, east.js, west.js): the plates of each by the
 * way they look: up (a front that leans back), mid (upright), low (that leans in under), side, rear, roof, belly.
 * A volume marked `thin` is a sheet hung in front of the armor: what it takes comes off the shell, it stops nothing alone.
 * `cupolas`: [x, z, [[radius, height], from the foot up], mm, source, { name, slope }]: the shape of the drawn one. `steps`: a raised piece of roof, [x], [y], [z], name, mm, source. `skirts`: [[x, top, bottom]..., z, mm, source].
 */
const P = (name, mm, src) => ({ name, mm, src });
export const PLATES = {
  tiger2: {
    hull: [{ up: P('glacis', 150, DOC), low: P('lower front', 100, DOC), side: P('lower side', 80, DOC), rear: P('rear', 80, DOC), roof: P('hull roof', 40, DOC), belly: P('floor', 25, DOC) },
      { up: P('glacis', 150, DOC), side: P('upper side', 80, DOC), rear: P('rear', 80, DOC), roof: P('hull roof', 40, DOC), belly: P('sponson floor', 40, GUESS) }],
    turret: [{ mid: P('turret front', 180, DOC), side: P('turret side', 80, DOC), rear: P('turret rear', 80, DOC), roof: P('turret roof', 40, DOC) }, { mid: P('mantlet', 150, DOC) }],
    cupolas: [[-0.06, -0.42, [[0.42, 2.82], [0.42, 2.94], [0.39, 3.01], [0.34, 3.06], [0.21, 3.11]], 150, WT]], tracks: [30, WT],
  },
  jagdtiger: {
    hull: [{ up: P('glacis', 150, DOC), low: P('lower front', 100, DOC), side: P('lower side', 80, DOC), rear: P('rear', 80, DOC), roof: P('hull roof', 40, DOC), belly: P('floor', 25, DOC) },
      { up: P('glacis', 150, DOC), side: P('upper side', 80, DOC), rear: P('rear', 80, DOC), roof: P('hull roof', 40, DOC), belly: P('sponson floor', 40, GUESS) }],
    turret: [{ up: P('front plate', 250, DOC), mid: P('front plate', 250, DOC), side: P('casemate side', 80, DOC), rear: P('casemate rear', 80, DOC), roof: P('casemate roof', 45, WT) }, { mid: P('mantlet', 250, WT) }],
    tracks: [30, WT],
  },
  tiger1: {
    hull: [{ up: P('glacis', 62, DOC), mid: P('nose', 102, DOC), low: P('nose', 102, DOC), side: P('lower side', 62, DOC), rear: P('rear', 82, DOC), roof: P('hull roof', 25, DOC), belly: P('floor', 25, DOC) },
      { mid: P("driver's plate", 102, DOC), side: P('upper side', 82, DOC), rear: P('rear', 82, DOC), roof: P('hull roof', 25, DOC), belly: P('sponson floor', 25, GUESS) }],
    turret: [{ mid: P('turret front', 100, DOC), side: P('turret side', 82, DOC), rear: P('turret rear', 82, DOC), roof: P('turret roof', 40, WT) }, { mid: P('mantlet', 120, WT) }],                 // the mantlet is 90 to 200 from place to place
    cupolas: [[-0.4, -0.48, [[0.43, 2.56], [0.43, 2.69], [0.40, 2.76], [0.34, 2.82], [0.21, 2.87]], 80, WT]], tracks: [30, WT],
  },
  panther: {
    hull: [{ up: P('glacis', 80, DOC), low: P('lower front', 60, DOC), side: P('lower side', 40, DOC), rear: P('rear', 40, DOC), roof: P('hull roof', 17, WT), belly: P('floor', 16, WT) },
      { up: P('glacis', 80, DOC), side: P('upper side', 50, DOC), rear: P('rear', 40, DOC), roof: P('hull roof', 17, WT), belly: P('sponson floor', 17, GUESS) }],
    turret: [{ mid: P('turret front', 110, DOC), side: P('turret side', 45, DOC), rear: P('turret rear', 45, DOC), roof: P('turret roof', 16, WT) }, { mid: P('mantlet', 110, WT) }],
    cupolas: [[-0.6, -0.36, [[0.42, 2.58], [0.42, 2.72], [0.39, 2.80], [0.34, 2.86], [0.21, 2.91]], 80, WT]], tracks: [20, WT], skirts: { z: 1.64, mm: 5, src: WT, cuts: [[2.95, 1.45, 0.92], [-2.7, 1.45, 0.9]] },
  },
  jagdpanther: {
    hull: [{ up: P('glacis', 80, DOC), low: P('lower front', 60, DOC), side: P('lower side', 40, DOC), rear: P('rear', 40, DOC), roof: P('hull roof', 25, DOC), belly: P('floor', 16, DOC) },
      { up: P('glacis', 80, DOC), side: P('upper side', 50, DOC), rear: P('rear', 40, DOC), roof: P('hull roof', 25, DOC), belly: P('sponson floor', 16, GUESS) }],
    turret: [{ up: P('front plate', 80, DOC), side: P('casemate side', 50, DOC), rear: P('casemate rear', 40, DOC), roof: P('casemate roof', 25, DOC) }, { mid: P('mantlet', 100, DOC) }],
    tracks: [20, WT], skirts: { z: 1.64, mm: 5, src: WT, cuts: [[3.06, 1.48, 0.92], [-2.7, 1.5, 0.9]] },
  },
  pz4: {
    hull: [{ up: P('glacis', 20, WT), mid: P('nose', 80, DOC), low: P('lower nose', 80, WT), side: P('lower side', 30, WT), rear: P('rear', 20, WT), roof: P('hull roof', 10, WT), belly: P('floor', 10, GUESS) },
      { mid: P("driver's plate", 80, DOC), side: P('upper side', 30, WT), rear: P('rear', 20, WT), roof: P('hull roof', 10, WT), belly: P('sponson floor', 10, GUESS) }],
    turret: [{ mid: P('turret front', 50, WT), side: P('turret side', 30, WT), rear: P('turret rear', 30, WT), roof: P('turret roof', 16, WT) }, { mid: P('mantlet', 50, WT) }],
    cupolas: [[-0.66, 0, [[0.42, 2.18], [0.42, 2.32], [0.39, 2.41], [0.34, 2.48], [0.21, 2.53]], 95, WT]], tracks: [20, WT], skirts: { z: 1.545, mm: 5, src: DOC, cuts: [[2.5, 1.55, 0.68], [-2.44, 1.55, 0.68]] },
  },
  is4: {
    hull: [{ up: P('glacis', 140, DOC), low: P('lower front', 160, DOC), side: P('lower side', 160, DOC), rear: P('rear', 100, DOC), roof: P('hull roof', 30, DOC), belly: P('floor', 30, DOC) },
      { up: P('glacis', 140, DOC), side: P('upper side', 160, DOC), rear: P('rear', 100, DOC), roof: P('hull roof', 30, DOC), belly: P('sponson floor', 30, WT) }],
    turret: [{ up: P('turret front', 250, DOC), side: P('turret side', 200, DOC), rear: P('turret rear', 170, DOC), roof: P('turret roof', 30, DOC) }, { mid: P('mantlet', 250, WT) }],
    tracks: [30, WT],
  },
  isu152: {
    hull: [{ up: P('glacis', 60, DOC), low: P('lower front', 90, DOC), side: P('lower side', 90, DOC), rear: P('rear', 60, WT), roof: P('hull roof', 30, WT), belly: P('floor', 20, GUESS) },
      { side: P('engine side', 90, WT), rear: P('rear', 60, WT), roof: P('engine deck', 30, WT) }],
    turret: [{ up: P('front plate', 90, DOC), side: P('casemate side', 75, DOC), rear: P('casemate rear', 60, WT), roof: P('casemate roof', 30, WT) }, { mid: P('mantlet', 120, DOC) }],
    tracks: [30, WT],
  },
  obj268: {
    hull: [{ up: P('glacis', 120, DOC), low: P('lower front', 120, DOC), side: P('lower side', 80, WT), rear: P('rear', 60, DOC), roof: P('hull roof', 30, WT), belly: P('floor', 16, GUESS) },
      { up: P('glacis', 120, DOC), side: P('upper side', 80, WT), rear: P('rear', 60, DOC), roof: P('engine deck', 30, WT), belly: P('sponson floor', 20, GUESS) }],
    turret: [{ up: P('front plate', 187, DOC), side: P('casemate side', 100, DOC), rear: P('casemate rear', 50, DOC), roof: P('casemate roof', 30, WT) }, { mid: P('mantlet', 157, WT) }],
    cupolas: [[0.24, -0.66, [[0.38, 2.36], [0.38, 2.47], [0.27, 2.54], [0.18, 2.6]], 40, WT]], tracks: [30, WT],
  },
  t3457: {
    hull: [{ up: P('glacis', 45, DOC), low: P('lower front', 45, DOC), side: P('lower side', 45, DOC), rear: P('lower rear', 45, WT), roof: P('hull roof', 20, WT), belly: P('floor', 15, WT) },
      { up: P('glacis', 45, DOC), side: P('upper side', 40, DOC), rear: P('rear', 40, WT), roof: P('hull roof', 20, WT), belly: P('sponson floor', 15, GUESS) },
      { side: P('engine cover', 20, WT), rear: P('rear', 40, WT), mid: P('engine cover', 20, WT), up: P('engine cover', 20, WT), roof: P('engine deck', 20, WT) }],
    turret: [{ mid: P('turret front', 52, DOC), up: P('turret front', 52, DOC), side: P('turret side', 52, DOC), rear: P('turret rear', 45, WT), roof: P('turret roof', 15, WT) }, { mid: P('mantlet', 45, WT) }],
    tracks: [20, WT],
  },
  is3: {
    hull: [{ up: P('nose', 110, DOC), low: P('lower front', 110, WT), side: P('lower side', 90, DOC), rear: P('rear', 60, WT), roof: P('hull roof', 20, WT), belly: P('floor', 20, WT) },
      { up: P('nose', 110, DOC), side: P('upper side', 90, DOC), rear: P('rear', 60, WT), roof: P('hull roof', 20, WT), belly: P('sponson floor', 20, GUESS) }],
    turret: [{ up: P('turret front', 220, WT), side: P('turret side', 160, WT), rear: P('turret rear', 90, WT), roof: P('turret roof', 20, WT) }, { mid: P('mantlet', 250, WT) }],                 // 220 to 110 from the foot up
    tracks: [30, WT],
  },
  is7: {
    hull: [{ up: P('nose', 150, DOC), low: P('lower front', 120, DOC), side: P('lower side', 100, DOC), rear: P('rear', 60, WT), roof: P('hull roof', 30, WT), belly: P('floor', 20, GUESS) },
      { up: P('nose', 150, DOC), side: P('upper side', 150, DOC), rear: P('rear', 60, WT), roof: P('hull roof', 30, WT), belly: P('sponson floor', 30, GUESS) }],
    turret: [{ up: P('turret front', 250, DOC), side: P('turret side', 185, WT), rear: P('turret rear', 94, WT), roof: P('turret roof', 30, WT) }, { mid: P('mantlet', 350, DOC) }],                 // sides 139 to 202, rear 63 to 179 from place to place
    cupolas: [[0.74, 0.53, [[0.48, 2.33], [0.43, 2.44], [0.415, 2.465]], 30, WT, { slope: -0.167 }], [0.74, -0.53, [[0.48, 2.33], [0.43, 2.44], [0.415, 2.465]], 30, WT, { slope: 0.167 }]], tracks: [30, WT],
  },
  leopard1: {
    hull: [{ up: P('glacis', 70, WT), low: P('lower front', 50, WT), side: P('lower side', 30, WT), rear: P('rear', 25, WT), roof: P('hull roof', 25, WT), belly: P('floor', 15, GUESS) },
      { up: P('glacis', 70, WT), side: P('upper side', 35, WT), rear: P('rear', 25, WT), roof: P('hull roof', 25, WT), belly: P('sponson floor', 20, GUESS) }],
    turret: [{ mid: P('turret front', 65, WT), side: P('turret side', 45, WT), rear: P('turret rear', 52, WT), roof: P('turret roof', 25, WT) }, { mid: P('mantlet', 100, WT) }],                 // the mantlet is 45 at the rim and 200 in the middle
    cupolas: [[0.08, 0.51, [[0.4, 2.3], [0.4, 2.4], [0.25, 2.46], [0.17, 2.49]], 20, WT], [0.08, -0.51, [[0.4, 2.3], [0.4, 2.4], [0.25, 2.46], [0.17, 2.49]], 20, WT]], tracks: [20, WT],
  },
  of40: {
    hull: [{ up: P('glacis', 70, WT), low: P('lower front', 50, WT), side: P('lower side', 30, WT), rear: P('rear', 25, WT), roof: P('hull roof', 25, WT), belly: P('floor', 15, GUESS) },
      { up: P('glacis', 70, WT), side: P('upper side', 35, WT), rear: P('rear', 25, WT), roof: P('hull roof', 25, WT), belly: P('sponson floor', 20, GUESS) }],
    turret: [{ mid: P('turret front', 68, WT), side: P('turret side', 65, WT), rear: P('turret rear', 30, WT), roof: P('turret roof', 30, WT) }, { mid: P('mantlet', 75, WT) }],                 // sides: two plates, 30 and 35; mantlet: 30 and 45
    cupolas: [[-0.2, 0.46, [[0.4, 2.3], [0.4, 2.41], [0.29, 2.46], [0.2, 2.49]], 30, GUESS]], tracks: [20, GUESS], skirts: { z: 1.66, mm: 4, src: GUESS, cuts: [[2.5, 1.38, 0.72], [-3.3, 1.46, 0.78]] },                 // rubber on a steel mesh
  },
  leopard2: {
    hull: [{ up: P('hull front', 650, WT), low: P('lower front', 600, WT), side: P('hull side', 35, WT), rear: P('rear', 20, WT), roof: P('hull roof', 20, WT), belly: P('floor', 25, GUESS) }],
    turret: [{ mid: P('gun shield', 440, WT), side: P('turret side', 260, WT), rear: P('turret rear', 20, WT), roof: P('turret roof', 35, WT) }, { up: P('turret cheek', 850, WT), side: P('turret cheek', 850, WT), roof: P('turret roof', 35, WT) }],
    cupolas: [[-0.12, 0.62, [[0.36, 2.38], [0.36, 2.54], [0.24, 2.59], [0.17, 2.62]], 30, GUESS]], tracks: [25, GUESS], skirts: { z: 1.78, mm: 100, src: GUESS, name: 'heavy skirt', cuts: [[3.22, 1.42, 0.78], [1.42, 1.42, 0.76]], more: { mm: 10, cuts: [[1.4, 1.36, 0.76], [-3.8, 1.36, 0.9]] } },
  },
  strv103: {
    hull: [{ up: P('glacis', 40, DOC), low: P('lower front', 60, WT), side: P('lower side', 30, WT), rear: P('rear', 30, WT), roof: P('roof', 20, WT), belly: P('floor', 15, GUESS) },
      { up: P('glacis', 40, DOC), low: P('lower front', 60, WT), side: P('upper side', 40, WT), rear: P('rear', 30, WT), roof: P('roof', 20, WT), belly: P('sponson floor', 20, GUESS) }],
    turret: [], cupolas: [[-0.92, 0.64, [[0.44, 1.9], [0.44, 2.08], [0.28, 2.13], [0.2, 2.16]], 35, WT]], tracks: [20, WT], skirts: { z: 1.74, mm: 14, src: GUESS, name: 'fuel cans', cuts: [[2.2, 1.12, 0.6], [-1.9, 1.12, 0.6]] },
  },
  locust: {
    hull: [{ up: P('glacis', 13, WT), low: P('lower front', 25, WT), side: P('lower side', 10, WT), rear: P('rear', 10, WT), roof: P('hull roof', 10, WT), belly: P('floor', 10, WT) },
      { up: P('upper front', 13, WT), side: P('upper side', 13, WT), rear: P('rear', 10, WT), roof: P('hull roof', 10, WT), belly: P('sponson floor', 10, GUESS) }],
    turret: [{ up: P('turret front', 25, WT), mid: P('turret front', 25, WT), side: P('turret side', 25, WT), rear: P('turret rear', 25, WT), roof: P('turret roof', 10, WT) }, { up: P('mantlet', 25, WT), mid: P('mantlet', 25, WT) }],
    tracks: [15, WT],
  },
  sheridan: {
    hull: [{ up: P('bow', 31, WT), low: P('lower front', 31, WT), side: P('lower side', 25, WT), rear: P('rear', 19, WT), roof: P('hull roof', 13, GUESS), belly: P('floor', 13, GUESS) },
      { up: P('bow', 31, WT), mid: P('bow', 31, WT), side: P('upper side', 25, WT), rear: P('rear', 19, WT), roof: P('hull roof', 13, GUESS), belly: P('sponson floor', 13, GUESS) }],
    turret: [{ up: P('turret front', 25, WT), low: P('turret front', 25, WT), side: P('turret side', 25, WT), rear: P('turret rear', 25, WT), roof: P('turret roof', 13, GUESS) }, { mid: P('mantlet', 50, GUESS) }],                 // aluminum hull
    cupolas: [[-0.3, 0.42, [[0.5, 2.14], [0.48, 2.3], [0.36, 2.4], [0.2, 2.48]], 25, GUESS]], tracks: [20, WT],
  },
  amx13: {
    hull: [{ up: P('glacis', 40, WT), low: P('lower front', 40, WT), side: P('hull side', 20, WT), rear: P('rear', 15, WT), roof: P('hull roof', 10, WT), belly: P('floor', 10, WT) }],
    turret: [{ up: P('turret front', 40, WT), side: P('turret side', 20, WT), rear: P('turret rear', 20, WT), roof: P('turret roof', 10, WT) }, { mid: P('turret cradle', 40, WT), up: P('turret cradle', 40, WT), side: P('turret cradle', 20, WT), rear: P('turret cradle', 20, WT), roof: P('turret cradle', 20, WT) }, { mid: P('mantlet', 40, WT) }],
    cupolas: [[-0.62, -0.38, [[0.33, 2.0], [0.32, 2.12], [0.25, 2.2], [0.12, 2.25]], 20, WT]], tracks: [15, WT],
  },
  char25: {
    hull: [{ up: P('glacis', 50, WT), low: P('lower front', 40, WT), side: P('hull side', 25, WT), rear: P('rear', 30, WT), roof: P('hull roof', 15, WT), belly: P('floor', 15, GUESS) },
      { up: P('locker', 6, GUESS), side: P('locker', 6, GUESS), rear: P('locker', 6, GUESS), roof: P('locker', 6, GUESS), belly: P('locker', 6, GUESS), thin: true }],
    turret: [{ up: P('turret front', 50, WT), side: P('turret side', 25, WT), rear: P('turret rear', 20, WT), roof: P('turret roof', 15, WT) }, { mid: P('turret cradle', 50, WT), up: P('turret cradle', 50, WT), side: P('turret cradle', 30, WT), rear: P('turret cradle', 20, WT), roof: P('turret cradle', 20, WT) }, { mid: P('mantlet', 50, WT) }],
    cupolas: [[-0.42, -0.46, [[0.46, 2.1], [0.46, 2.13], [0.39, 2.21], [0.3, 2.28], [0.17, 2.34]], 20, WT]], tracks: [20, WT],
  },
  amx50: {
    hull: [{ up: P('glacis', 60, WT), mid: P('nose', 100, WT), low: P('lower front', 60, WT), side: P('lower side', 30, WT), rear: P('rear', 30, WT), roof: P('hull roof', 20, WT), belly: P('floor', 20, GUESS) },
      { up: P('glacis', 60, WT), side: P('upper side', 60, DOC), rear: P('rear', 30, WT), roof: P('hull roof', 20, WT), belly: P('sponson floor', 20, GUESS) }],
    turret: [{ up: P('turret cradle', 60, WT), side: P('turret cradle', 60, WT), rear: P('turret cradle', 40, WT), roof: P('turret cradle', 20, WT) }, { mid: P('turret front', 90, WT), side: P('turret side', 60, WT), rear: P('turret rear', 40, WT), roof: P('turret roof', 20, WT), belly: P('turret underside', 10, WT) }, { mid: P('mantlet', 90, WT) }],
    cupolas: [[-0.12, -0.6, [[0.46, 2.8], [0.45, 2.98], [0.34, 3.06], [0.18, 3.1]], 60, WT]], tracks: [30, WT],
  },
  conway: {
    hull: [{ up: P('glacis', 76, WT), low: P('lower front', 76, WT), side: P('hull side', 51, WT), rear: P('rear', 38, WT), roof: P('engine deck', 29, WT), belly: P('floor', 17, GUESS) },
      { thin: true, mid: P('skirt', 6, WT) }, { thin: true, mid: P('stowage bin', 3, GUESS) }],
    turret: [{ mid: P('turret front', 132, WT), up: P('turret front', 132, WT), side: P('turret side', 47, WT), rear: P('turret rear', 30, WT), roof: P('turret roof', 17, DOC) }, { mid: P('turret front', 132, WT), up: P('turret front', 132, WT), side: P('turret side', 47, WT), rear: P('turret rear', 30, WT), roof: P('turret roof', 17, DOC) }, { mid: P('bustle', 30, WT), side: P('bustle', 30, WT), rear: P('bustle', 30, WT), roof: P('turret roof', 17, DOC) }, { mid: P('mantlet', 152, GUESS) }],
    steps: [[[-0.76, 0.16], [2.98, 3.09], [0.3, 0.96], "commander's roof step", 17, DOC]], cupolas: [[-0.32, 0.62, [[0.29, 3.05], [0.29, 3.16], [0.2, 3.19]], 17, DOC, { name: "commander's hatch" }]], tracks: [20, WT],
  },
  sarc: {
    hull: [{ mid: P('front', 12, DOC), side: P('hull side', 6, DOC), rear: P('hull side', 6, DOC), roof: P('hull roof', 6, DOC), belly: P('floor', 4, GUESS) }, { mid: P('front', 12, DOC), side: P('hull side', 6, DOC), rear: P('hull side', 6, DOC), roof: P('hull roof', 6, DOC), belly: P('floor', 4, GUESS) }, { mid: P('hull side', 6, DOC), side: P('hull side', 6, DOC), rear: P('rear', 6, DOC), roof: P('hull roof', 6, DOC), belly: P('floor', 4, GUESS) }, { mid: P('bonnet', 12, DOC), side: P('bonnet', 6, DOC), rear: P('bonnet', 6, DOC), roof: P('bonnet', 6, DOC), belly: P('floor', 4, GUESS) }],
    turret: [{ up: P('turret front', 12, DOC), mid: P('turret front', 12, DOC), side: P('turret side', 6, DOC), rear: P('turret rear', 6, DOC), roof: P('turret roof', 6, DOC) }, { mid: P('turret box', 6, DOC), side: P('turret box', 6, DOC), rear: P('turret box', 6, DOC), roof: P('turret box', 6, DOC) }, { mid: P('mantlet', 12, DOC) }],
    tracks: [5, GUESS], wheels: true,
  },
  puma: {
    hull: [{ up: P('glacis', 30, WT), low: P('lower front', 15, WT), side: P('hull side', 8, WT), rear: P('rear', 10, WT), roof: P('engine deck', 6, WT), belly: P('floor', 9, WT) }, { up: P('glacis', 30, WT), mid: P("driver's plate", 30, WT), side: P('upper side', 8, WT), rear: P('rear', 10, WT), roof: P('hull roof', 6, WT) }],
    turret: [{ up: P('turret front', 30, WT), mid: P('turret front', 30, WT), side: P('turret side', 10, WT), rear: P('turret rear', 10, WT), roof: P('turret roof', 6, WT) }, { mid: P('mantlet', 40, WT) }],
    tracks: [5, GUESS], wheels: true,
  },
  pvkv: {
    hull: [{ up: P('bow', 25, WT), mid: P('front', 25, WT), low: P('lower front', 25, WT), side: P('hull side', 15, WT), rear: P('rear', 15, WT), roof: P('hull roof', 10, WT), belly: P('floor', 8, WT) }],
    turret: [1, 1].map(() => ({ up: P('turret front', 15, WT), mid: P('turret front', 15, WT), side: P('turret side', 15, WT), rear: P('turret rear', 10, WT), roof: P('open top', 1, WT) })),
    tracks: [15, WT],
  },
  ikv103: {
    hull: [{ up: P('bow', 18, WT), mid: P('lower front', 18, WT), low: P('lower front', 18, WT), side: P('lower side', 8, WT), rear: P('rear', 8, WT), roof: P('hull roof', 5, WT), belly: P('floor', 5, WT) }, { up: P('glacis', 18, WT), mid: P('glacis', 18, WT), side: P('casemate side', 8, WT), rear: P('casemate rear', 8, WT), roof: P('roof', 5, WT), belly: P('floor', 5, WT) }, { mid: P('engine house', 8, WT), up: P('engine house', 8, WT), side: P('engine house', 8, WT), rear: P('rear', 8, WT), roof: P('engine deck', 5, WT), belly: P('floor', 5, WT) }],
    turret: [{ mid: P('mantlet', 20, WT) }],
    tracks: [15, WT],
  },
  sahariano: {
    hull: [{ up: P('bow', 30, WT), mid: P('lower front', 30, WT), low: P('lower front', 30, WT), side: P('lower side', 25, WT), rear: P('rear', 25, WT), roof: P('hull roof', 15, WT), belly: P('floor', 10, WT) }, { up: P('glacis', 30, WT), mid: P('glacis', 30, WT), side: P('upper side', 25, WT), rear: P('rear', 15, WT), roof: P('hull roof', 15, WT), belly: P('sponson floor', 10, GUESS) }],
    turret: [{ up: P('turret front', 30, WT), mid: P('turret front', 30, WT), side: P('turret side', 25, WT), rear: P('turret rear', 25, WT), roof: P('turret roof', 15, WT) }, { mid: P('mantlet', 30, WT) }],
    tracks: [15, WT], skirts: { z: 1.4, mm: 8, src: GUESS, cuts: [[2.7, 1.1, 0.72], [-2.7, 1.0, 0.72]] },
  },
  breda: {
    hull: [{ mid: P('chassis', 8, WT), side: P('chassis', 8, WT), rear: P('chassis', 8, WT), roof: P('floor', 5, WT), belly: P('floor', 5, WT) }, { mid: P('engine house', 8, WT), side: P('hull side', 8, WT), rear: P('rear', 8, WT), roof: P('engine deck', 5, WT), belly: P('floor', 5, WT) }, { up: P('front', 30, WT), mid: P('front', 30, WT), low: P('lower front', 30, WT), side: P('hull side', 8, WT), rear: P('hull side', 8, WT), roof: P('hull roof', 8, WT), belly: P('floor', 5, WT) }, { thin: true, mid: P('side wall', 8, WT) }, { thin: true, mid: P('side wall', 8, WT) }],
    turret: [{ mid: P('gun shield', 30, WT) }],
    tracks: [5, GUESS], wheels: true,
  },
  maus: {
    hull: [{ up: P('lower front', 270, OWN), mid: P('lower front', 270, OWN), low: P('lower front', 270, OWN), side: P('lower side', 100, WT), rear: P('lower rear', 150, WT), roof: P('floor', 60, WT), belly: P('floor', 60, WT) }, { up: P('glacis', 270, OWN), mid: P('glacis', 270, OWN), low: P('lower front', 270, OWN), side: P('upper side', 270, OWN), rear: P('rear', 150, WT), roof: P('hull roof', 60, WT), belly: P('floor', 60, WT) }, ...[1, 1].map(() => ({ up: P('side foot', 105, WT), mid: P('side foot', 105, WT), low: P('side foot', 105, WT), side: P('side foot', 105, WT), rear: P('side foot', 105, WT), roof: P('side foot', 105, WT), belly: P('side foot', 105, WT) }))],
    turret: [{ mid: P('turret front', 270, OWN), up: P('turret front', 270, OWN), side: P('turret side', 210, WT), rear: P('turret rear', 210, WT), roof: P('turret roof', 65, WT) }, { up: P('turret front', 270, OWN), mid: P('turret front', 270, OWN), low: P('turret front', 270, OWN), side: P('turret side', 210, WT), rear: P('turret front', 270, OWN), roof: P('turret roof', 65, WT) }, { mid: P('mantlet', 250, WT) }],
    tracks: [30, WT],
  },
  fv4005: {
    hull: [{ up: P('glacis', 76, WT), low: P('lower front', 76, WT), side: P('hull side', 51, WT), rear: P('rear', 38, WT), roof: P('engine deck', 29, WT), belly: P('floor', 17, GUESS) },
      { thin: true, mid: P('skirt', 6, WT) }, { thin: true, mid: P('stowage bin', 3, GUESS) }],
    turret: [{ mid: P('turret front', 14, WT), side: P('turret side', 14, WT), rear: P('turret rear', 14, WT), roof: P('turret roof', 14, WT) }, { mid: P('turret front', 14, WT), side: P('turret side', 14, WT), rear: P('turret rear', 14, WT), roof: P('turret roof', 14, WT) }],
    tracks: [20, WT],
  },
  hstvl: {
    hull: [{ up: P('glacis', 51, WT), low: P('lower front', 25, WT), side: P('lower side', 38, WT), rear: P('rear', 19, WT), roof: P('hull roof', 25, WT), belly: P('floor', 19, GUESS) },
      { up: P('glacis', 51, WT), low: P('lower front', 25, WT), side: P('upper side', 25, WT), rear: P('rear', 19, WT), roof: P('hull roof', 25, WT), belly: P('sponson floor', 19, WT) }],
    turret: [{ mid: P('turret front', 25, WT), side: P('turret side', 25, WT), rear: P('turret rear', 25, WT), roof: P('turret roof', 25, WT) }, { mid: P('gun housing', 25, WT) }],
    cupolas: [[-0.42, -0.62, [[0.45, 1.72], [0.42, 1.95], [0.4, 2.02], [0.2, 2.1]], 25, WT]], tracks: [20, GUESS], skirts: { z: 1.4, mm: 10, src: WT, cuts: [[0.8, 1.04, 0.5], [-2.8, 1.04, 0.7]] },
  },
};

/** The plate of a volume that looks along `n`; `face` is what zones() made of it. */
function plateOf(v, n, face) {
  if (face === 'roof' && n[1] < 0 && Math.abs(n[0]) > 0.3 && (n[0] > 0 ? v.low : v.rear)) { return n[0] > 0 ? v.low : v.rear; }       // under the nose, or the tail
  if (face === 'roof') { return n[1] < 0 ? v.belly || v.roof || v.mid : v.roof || v.up || v.mid || v.side; }
  if (face === 'front') { return n[1] > 0.3 ? v.up || v.mid || v.low : n[1] < -0.25 ? v.low || v.mid || v.up : v.mid || v.low || v.up; }
  return v[face] || v.side || v.mid;
}

/** Rings of [radius, height] round (x, z) as outlines; `slope`: how much higher it is per metre to the right. */
const lathe = (x, z, rings, slope = 0) => rings.map(([r, y]) => Array.from({ length: 12 }, (_, i) => { const u = Math.sin((i / 12) * 6.2832) * r * 1.02; return [x + Math.cos((i / 12) * 6.2832) * r * 1.02, y + u * slope, z + u]; }));

/** A design's volumes with their plates: [{ part, thin, track (-1 left, 1 right), faces: [{ n, d, face, plate }] }]. */
export function armored(id, d) {
  const T = PLATES[id], out = [], shift = (faces, by) => { for (const f of faces) { f.d -= f.n[0] * by[0] + f.n[1] * by[1] + f.n[2] * by[2]; } return faces; };
  const put = (part, faces, v, more) => out.push({ part, thin: !!v.thin, ...more, faces: faces.map((f) => ({ n: f.n, d: f.d, face: f.face, plate: plateOf(v, f.n, f.face) || v.side || v.mid })) });
  const n = d.armor.hull.length - 2;                                                             // the tracks come last
  T.hull.forEach((v, i) => put('hull', d.armor.hull[i], v));
  [-1, 1].forEach((k, i) => put('hull', d.armor.hull[n + i], { mid: P('track', ...T.tracks), roof: P('track', ...T.tracks), thin: true }, { track: k }));
  T.turret.forEach((v, i) => put('turret', d.armor.turret[i], v));
  const on = d.armor.turret.length ? 'turret' : 'hull', add = (rings, v) => put(on, on === 'turret' ? shift(zones(rings, on), d.ring) : zones(rings, on), v);
  for (const [x, z, rings, mm, src, { name = 'cupola', slope } = {}] of T.cupolas || []) { const p = P(name, mm, src); add(lathe(x, z, rings, slope), { mid: p, side: p, rear: p, roof: P(name === 'cupola' ? 'hatch' : name, Math.min(mm, 25), src === GUESS || mm > 25 ? GUESS : src) }); }
  for (const [[x0, x1], ys, [z0, z1], name, mm, src] of T.steps || []) { const p = P(name, mm, src); add(ys.map((y) => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]]), { mid: p, side: p, rear: p, roof: p }); }
  const s = T.skirts; for (const q of s ? [s, ...(s.more ? [{ ...s, name: 'skirt', ...s.more }] : [])] : []) { for (const k of [-1, 1]) { const p = P(q.name || 'skirt', q.mm, q.src), o = hull2([...q.cuts.map(([x, y]) => [x, y]), ...q.cuts.map(([x, , y]) => [x, y])]); put('hull', zones(slabRings(o, q.z * k - 0.02, q.z * k + 0.02), 'hull'), { mid: p, side: p, rear: p, roof: p, thin: true }); } }
  return out;
}
