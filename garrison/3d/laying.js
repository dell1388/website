/*
 * HOW FAR EACH GUN DIPS AND LIFTS
 * ===============================
 * The real tanks' own limits, as the owner asked (December 2026): degrees from the plane the hull stands on.
 *
 *   id: [down, up]                        the whole way round, or
 *   id: [down, up, { side, back }]        `side`: [from, to, down] and `back`: [from, down] by how far the turret is turned off the nose, degrees
 *
 * Looked up December 2026. Two sources or more agree on, or one that names its document gives:
 *   T-34-57 (30 or 29 in some books, for the 76), IS-3 (5 down on Russian Wikipedia), IS-4, Object 268, Locust, Sheridan, OF-40, Conway,
 *   Strv 103 (it tips on its suspension), Puma (7 down, 25 up elsewhere), Maus, Panther, Leopard 1, Jagdpanther (US handbook TM-E 30-451), AMX-13 (War Thunder rounds it to 6 and 13)
 *   FV4005: the Tank Museum, off its blueprints (War Thunder has 7 and 15)      HSTV-L: 17 ahead, 30 to the sides, 6 behind
 *   Jagdtiger: 6.5, all the mount as built allowed (7 to 7.5 was asked for)       Tiger II: 7.4 elsewhere
 *   Tiger I: Germans 8 and 15; other books 6.5 and 17, and the British got 4 and 11 out of a captured one
 *   Pz IV: 8 (War Thunder 10)      IS-7: 3 (4 elsewhere)      Celere Sahariano: as the M15/42 with the same gun
 *   Leopard 2A7: 9 and 20 by the Bundeswehr, 7.4 and 17.4 in the maker's leaflet
 * Only War Thunder gives one, and says no more: Char 25t, AMX 50, Pvkv II, Ikv 103, Breda 501, the armored car.
 * Nobody gives the ISU-152 with the long BL-10: these are the same mount's with its usual gun.
 *
 * Behind, over the engine, nobody but the HSTV-L's makers gives a figure. Where the barrel would sink into the deck it is held up to
 * where the tank's own drawing lets it lie; worked out the same way the HSTV-L comes to just its 6.
 */
import { TAU } from './base/core/rng.js';

export const LAYS = {
  t3457: [-5, 28], is3: [-3, 20], is7: [-3, 15],
  locust: [-10, 30], sheridan: [-8, 19.5, { back: [140, -5] }], hstvl: [-17, 45, { side: [45, 125, -30], back: [145, -6] }],
  amx13: [-5, 12.5], char25: [-6, 13], amx50: [-8, 14],
  pvkv: [-11, 17], ikv103: [-16, 20], strv103: [-10, 12],
  sahariano: [-10, 20, { back: [140, -7] }], breda: [-5, 21], of40: [-9, 20, { back: [135, 0] }],
  sarc: [-5, 20], conway: [-5, 10], fv4005: [-5, 10],
  puma: [-10, 20, { back: [150, -8] }], tiger2: [-8, 15, { back: [155, -5] }], maus: [-7, 23],
  pz4: [-8, 20], leopard1: [-9, 20, { back: [140, 3] }], panther: [-8, 18], tiger1: [-8, 15, { back: [145, -3] }],
  jagdpanther: [-8, 14], jagdtiger: [-6.5, 15], leopard2: [-9, 20, { back: [135, 1] }],
  is4: [-3, 19], isu152: [-3, 20], obj268: [-5, 15],
};

const RAD = Math.PI / 180, SLOPE = 10;                                         // degrees of turret over which it goes from one limit to the next

/** The lowest it goes at so many degrees off the nose: [degrees, limit]..., straight lines between. */
const FLOORS = Object.fromEntries(Object.entries(LAYS).map(([id, [down, , by]]) => {
  const l = [[0, down]]; let low = down; if (by && by.side) { const [from, to, d] = by.side; l.push([from - SLOPE, low], [from, d], [to, d]); low = d; }
  if (by && by.back) { l.push([by.back[0] - SLOPE, low], [by.back[0], by.back[1]]); } return [id, l];
}));

/** [lowest, highest] the gun of `id` goes, rad, with the turret turned `yaw` rad off the nose. */
export function lays(id, yaw = 0) {
  const l = FLOORS[id], a = Math.abs(yaw - TAU * Math.round(yaw / TAU)) / RAD; let i = l.length - 1; while (i && l[i][0] > a) { i--; }
  const [x, low] = l[i], next = l[i + 1];
  return [(next ? low + ((next[1] - low) * (a - x)) / (next[0] - x) : low) * RAD, LAYS[id][1] * RAD];
}
