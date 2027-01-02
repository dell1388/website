/**
 * TANKS
 * =====
 * Game stats for every vehicle. Drawing lives in render/models.js (same ids).
 *
 *   hp       health                  speed   top speed, px/s
 *   turn     hull turn multiplier    reload  seconds between shots in the 5v5; outside it times SOLO (3d/gunnery.js)
 *   damage   per hit on a tank       r       collision radius, px
 *   shell    the real shell's muzzle velocity, m/s, and that is how fast it flies   muzzle  barrel-tip distance from the hull centre, px
 *   clip     { size, gap }: autoloader, `gap` between rounds, `reload` refills the clip
 *   fixedTurret  no turret: the gun points where the hull does
 *   traverse turret turn rate, rad/s (default 6.2)
 *   engine   { cyl, idle, max, rough, ... }: cylinders, revs a minute, how uneven it runs; the rest in motor.js
 *   turbine  a gas turbine instead: a roar and a whistle
 *   brake    its gun has a muzzle brake: a second, sharper front in its sound (guns.js)
 *   loud     how loud the gun is, 1 if not given: less for one that fires so fast that its shots pile up
 *   hull, turret   [front, sides, rear] plate in mm; no `turret` means there isn't one; on a tank with fixedTurret it is the casemate
 *   slope    { hull, turret }: degrees the front plate leans back from upright
 *   gun      caliber, mm (how it sounds)   pen   mm of plate it goes through
 *   round    the shell that figure is for   ammo   what kind it is (shells.js KINDS), AP if not given; ford: m of water it may stand in (its own data sheet); skip: how it bounces, if not as its kind does
 *   also     what else it carries: { ammo, round, pen, damage, shell }, as the real gun did
 *
 *   cls      light, medium, heavy or td: the mark over it once it is fully seen, and on the map (3d/spotting.js)
 *   camo     0 to 0.25: how much harder than its size it is to spot   view   m: how far its crew spots a tank of B = 1 with the bare eye
 *            Both are fitted by feel: camo from the Maus (none) to the Ikv 103 (the most) as the owner asked, view from 145 m (Maus) to
 *            188 m (HSTV-L, Puma), light tanks ahead of all others: 30% from the worst scout to the best, the owner's wish (January 2027)
 *
 * Damage and penetration are the middle of a range: every shell rolls each within ROLL of it.
 *
 * Your six tanks' damage and health are the site owner's own figures (December 2026), and so are the
 * AMX 50's penetration and the IS-7's turret front; the enemies' are fitted to them: an IS-7
 * shell did 490 then (800 since the owner asked for it, December 2026).
 *
 * January 1, 2027, all the owner's word: "the tanks need to take longer to kill each other". Health is what it was (the Breda 501 1,400, 1,100
 * before); the HSTV-L does 100 damage (300 before), the Strv 103 650 (450) with a steadier gun (gunnery.js), the Maus has 270 mm in front and on the
 * hull's sides (plates.js). How long yours take to load is worked out from that damage: see DPM, below the table.
 */

/** Damage and penetration each vary by this share either way, shell by shell. */
export const ROLL = 0.1;

/**
 * Every shell leaves the gun at its real muzzle velocity (`shell`), as the owner asked. Where the velocities come from (looked up December 2026):
 *   Wikipedia's tables of the guns and their rounds: ZiS-2/4, 37 mm M6, 2-pounder, 5 cm KwK 39, 7.5 cm KwK 40 L/48 and KwK 42, 8.8 cm KwK 36 and
 *   KwK 43, 12.8 cm Pak 44 (Jagdtiger, Maus), SA 50, all 105 mm NATO rounds (OF-40, Leopard 1, Strv 103), DM53 from the long 120
 *   War Thunder's wiki, gun pages: 122 mm D-25T, BR-482B, XM885, AMX 50's AP, Ikv 103, 90/53, 120 mm L1A2 (Conway), 183 mm L4, 152 mm M-64
 *   as an earlier look at War Thunder had them: Sheridan, Char 25t, Pvkv II, 47/40, and the HE of the Tiger II
 *   guesses, nobody says: HE of the IS-7, AMX 50 and HSTV-L; the ISU-152's HEAT (680)
 */

/** px/s to km/h: 8 px to the metre. */
export const KMH = 3.6 / 8;

/*
 * WHERE THE ARMOR AND PENETRATION COME FROM: the vehicle cards of the War Thunder wiki, looked
 * up December 2026 (game version 2.59.0.49; Tiger H1 and Leopard 2A4 2.63.0.31, and OF-40).
 * Plate is the card's front / side / back, penetration its figure at 100 m for `round`, each
 * tank's main armor-piercing shell. The cards used, where the name doesn't settle it:
 *
 *   Strv 103   Strv 103C          Pz IV        Pz.IV G         Tiger I      Tiger H1
 *   Panther    Panther G          Tiger II     Tiger II (H)    Jagdpanther  Jagdpanther G1
 *   IS-4       IS-4M              ISU-152      the ML-20S one: the game has no BL-10, so its
 *                                              best shell (HEAT, 250) stands in for that gun
 *
 * The cards don't give slopes. Stated elsewhere: IS-7 65 (its War Thunder article), HSTV-L 80,
 * Tiger II 50, Panther and Jagdpanther 55, FV4005 57, Leopard 1 55 (and so the OF-40, built on its hull), AMX 50 50 (its prototypes),
 * IS-4 45. Worked back from an effective thickness: Strv 103 78, Object 268's casemate 44, the
 * AMX and IS-4 turrets. A guess: Object 268's hull. None found, so upright: Pz IV, Tiger I,
 * ISU-152.
 *
 * The Leopard 2A7+ isn't in the game: its sides, rear and gun are the 2A7V's card (2.63.0.31). Its front
 * is composite, and the card's 80 mm is only the steel shell. 600 (hull) and 750 (turret) are a
 * guess; past 385 it makes no odds, for no gun of yours goes through more.
 */

/**
 * Yours, once the tree (tree.js) has given them to you: three to a nation, the first one free. The six at the top of it carry the site
 * owner's own numbers; the others' pens, rounds and speeds are the real ones as War Thunder has them, their health, damage and
 * reload are fitted under those. `arc`: rad a gun may swing either way, where it can't go all the way round.
 */
export const PLAYER_TANKS = {
  t3457: {
    name: 'T-34-57', nation: 'USSR', kind: 'Medium', role: 'Medium tank · 57 mm',
    tip: 'Sloped all round, with a thin, sharp gun. Good at everything, best at nothing.',
    cls: 'medium', camo: 0.15, view: 159,
    tier: 1, hp: 1050, speed: 226, turn: 1.25, ford: 1.3, damage: 220, r: 16, muzzle: 30, shell: 990, traverse: 5,
    hull: [45, 45, 40], turret: [53, 53, 45], slope: { hull: 60, turret: 20 }, gun: 57, pen: 145, round: 'BR-271',
    also: [{ ammo: 'he', round: 'O-271U', pen: 12, damage: 290, shell: 700 }],
    engine: { cyl: 12, idle: 600, max: 1800, rough: 1.1, diesel: true, pipe: 1.5, cogs: 1.3 },
  },
  is3: {
    name: 'IS-3', nation: 'USSR', kind: 'Heavy', role: 'Heavy tank · 122 mm',
    tip: 'A pike for a nose and a turret like a bowl. Let them hit it while you load.',
    cls: 'heavy', camo: 0.1, view: 148,
    tier: 2, hp: 2100, speed: 129, turn: 0.75, ford: 1.3, damage: 430, r: 18, muzzle: 52, shell: 795, traverse: 3,
    hull: [110, 110, 60], turret: [249, 150, 90], slope: { hull: 60, turret: 45 }, gun: 122, brake: true, pen: 205, round: 'BR-471B',
    also: [{ ammo: 'he', round: 'OF-471', pen: 42, damage: 560, shell: 800 }],
    engine: { cyl: 12, idle: 580, max: 2000, rough: 1.1, diesel: true, pipe: 1.7, cogs: 1.2 },
  },
  is7: {
    name: 'IS-7', nation: 'USSR', kind: 'Heavy', role: 'Heavy tank · 130 mm',
    tip: 'A wall from the front, thick even at the side. Nothing about it is quick.',
    cls: 'heavy', camo: 0.06, view: 152,
    tier: 3, hp: 2500, speed: 130, turn: 0.6, ford: 1.5, damage: 800, r: 18, muzzle: 62, shell: 900, traverse: 2.6,
    hull: [150, 150, 60], turret: [320, 203, 99], slope: { hull: 65 }, gun: 130, pen: 309, round: 'BR-482B',
    also: [{ ammo: 'he', round: 'OF-482M', pen: 46, damage: 1010, shell: 900 }],
    engine: { cyl: 12, idle: 560, max: 1850, rough: 1.15, diesel: true, pipe: 2, cogs: 1.2 },
  },
  locust: {
    name: 'M22 Locust', nation: 'USA', kind: 'Light', role: 'Airborne tank · 37 mm',
    tip: 'The smallest thing here. Its shells only sting, so hit sides and turrets, and never stand still.',
    cls: 'light', camo: 0.22, view: 177,
    tier: 1, hp: 800, speed: 284, turn: 1.7, ford: 1.07, tap: true, damage: 120, r: 12, muzzle: 17, shell: 884, traverse: 6,
    hull: [25, 13, 10], turret: [25, 25, 25], slope: { hull: 65 }, gun: 37, pen: 79, round: 'M51',
    also: [{ ammo: 'he', round: 'M63', pen: 5, damage: 150, shell: 792 }],
    engine: { cyl: 6, idle: 700, max: 2800, rough: 1, pipe: 1.5 },
  },
  sheridan: {
    name: 'M551 Sheridan', nation: 'USA', kind: 'Light', role: 'Light tank · 152 mm',
    tip: 'A huge shell on a tin tank. It can finish a Tiger with one. Then a very long wait for the next.',
    cls: 'light', camo: 0.16, view: 182,
    tier: 2, hp: 1100, speed: 306, turn: 1.4, ford: 3, damage: 1600, r: 15, muzzle: 25, shell: 683, traverse: 5,
    hull: [31, 25, 19], turret: [25, 25, 25], slope: { hull: 60 }, gun: 152, pen: 380, round: 'M409A1', ammo: 'heat', skip: 'finned',
    also: [{ ammo: 'he', round: 'M657A2', pen: 38, damage: 1900, shell: 683 }],
    engine: { cyl: 6, idle: 700, max: 2800, rough: 0.8, diesel: true, two: true, pipe: 1.6, blow: 1, cogs: 0.8 },
  },
  hstvl: {
    name: 'HSTV-L', nation: 'USA', kind: 'Light', role: 'Light tank · 75 mm autocannon',
    tip: 'Very fast, never stops firing, made of foil. Get round behind them.',
    cls: 'light', camo: 0.23, view: 188,
    tier: 3, hp: 1500, speed: 370, turn: 1.6, ford: 1.07, tap: true, damage: 100, r: 15, muzzle: 44, shell: 1463, traverse: 9, turbine: true, loud: 0.55,
    hull: [38, 38, 25], turret: [25, 25, 25], slope: { hull: 80 }, gun: 75, pen: 273, round: 'XM885', ammo: 'apfsds',
    also: [{ ammo: 'he', round: 'XM884', pen: 18, damage: 110, shell: 750 }],
  },
  amx13: {
    name: 'AMX-13', nation: 'France', kind: 'Light', role: 'Light tank · 75 mm autoloader',
    tip: 'Six shells in its drums, then it has to hide. Small, quick, and no armor to speak of.',
    cls: 'light', camo: 0.21, view: 181,
    tier: 1, hp: 900, speed: 261, turn: 1.35, ford: 0.6, clip: { size: 6, gap: 1.5 }, damage: 270, r: 14, muzzle: 32, shell: 1000, traverse: 3.4,
    hull: [40, 20, 15], turret: [40, 20, 20], slope: { hull: 55, turret: 45 }, gun: 75, brake: true, pen: 202, round: 'PCOT-51P',
    also: [{ ammo: 'he', round: 'OE Mle 49', pen: 15, damage: 340, shell: 750 }],
    engine: { cyl: 8, idle: 700, max: 3200, rough: 1, pipe: 1.8 },
  },
  char25: {
    name: 'Char 25t', nation: 'France', kind: 'Autoloader', role: 'Medium tank · 90 mm autoloader',
    tip: 'The AMX-13 grown up: five 90 mm shells, then a long while without. Sixty-five on the road.',
    cls: 'medium', camo: 0.16, view: 165,
    tier: 2, hp: 1400, speed: 289, turn: 1.2, ford: 1.1, clip: { size: 5, gap: 1.1 }, damage: 330, r: 16, muzzle: 32, shell: 1025, traverse: 3.6,
    hull: [50, 25, 30], turret: [50, 25, 20], slope: { hull: 68, turret: 45 }, gun: 90, brake: true, pen: 209, round: 'PCOT-90',
    also: [{ ammo: 'he', round: 'OE-90', pen: 19, damage: 440, shell: 775 }],
    engine: { cyl: 12, idle: 700, max: 2600, rough: 0.9, pipe: 2.1 },
  },
  amx50: {
    name: 'AMX 50 Surbaissé', nation: 'France', kind: 'Autoloader', role: 'Heavy tank · 120 mm autoloader',
    tip: 'Four big rounds in three seconds, then a long while with nothing. Its armor stops very little.',
    cls: 'heavy', camo: 0.05, view: 156,
    tier: 3, hp: 2000, speed: 215, turn: 0.95, ford: 1.2, clip: { size: 4, gap: 1 }, damage: 500, r: 17, muzzle: 61, shell: 1067,
    hull: [60, 30, 30], turret: [90, 60, 40], slope: { hull: 50, turret: 48 }, gun: 120, pen: 320, round: 'AP shell',
    also: [{ ammo: 'he', round: 'HE shell', pen: 40, damage: 650, shell: 900 }],
    engine: { cyl: 12, idle: 720, max: 2600, rough: 0.8, pipe: 2.5 },
  },
  pvkv: {
    name: 'Pvkv II', nation: 'Sweden', kind: 'Tank destroyer', role: 'Tank destroyer · 75 mm',
    tip: 'An anti-aircraft gun in an open box. It sees them off from afar; anything that hits it goes through.',
    cls: 'td', camo: 0.18, view: 166,
    tier: 1, hp: 850, speed: 175, turn: 1.2, ford: 0.9, damage: 310, r: 14, muzzle: 31, shell: 925, traverse: 3.4,
    hull: [25, 15, 15], turret: [15, 15, 10], slope: { turret: 40 }, gun: 75, pen: 145, round: 'slpprj m/42',
    also: [{ ammo: 'he', round: 'sgr m/38', pen: 12, damage: 390, shell: 825 }],
    engine: { cyl: 6, idle: 650, max: 2200, rough: 1, pipe: 1.9 },
  },
  ikv103: {
    name: 'Ikv 103', nation: 'Sweden', kind: 'Tank destroyer', role: 'Assault gun · 105 mm',
    tip: 'No turret and no armor, but its shell goes through nearly anything. Slow in flight: lead them.',
    cls: 'td', camo: 0.25, view: 159,
    tier: 2, hp: 1050, speed: 243, turn: 1.35, ford: 0.9, damage: 700, r: 14, muzzle: 27, shell: 530, traverse: 5, fixedTurret: true,
    hull: [18, 8, 8], slope: { hull: 50 }, gun: 105, brake: true, pen: 400, round: 'slpsgr m/54', ammo: 'heat', skip: 'finned',
    also: [{ ammo: 'he', round: 'sgr m/54', pen: 23, damage: 820, shell: 400 }],
    engine: { cyl: 4, idle: 650, max: 2400, rough: 1.1, pipe: 1.3 },
  },
  strv103: {
    name: 'Strv 103', nation: 'Sweden', kind: 'Sniper', role: 'Turretless tank · 105 mm',
    tip: 'Shells skip off its nose, but its sides stop nothing. Keep it pointed at them.',
    cls: 'td', camo: 0.24, view: 168,
    tier: 3, hp: 1800, speed: 230, turn: 1.25, ford: 1.5, damage: 650, r: 17, muzzle: 43, shell: 1455, fixedTurret: true,
    hull: [40, 30, 30], slope: { hull: 78 }, gun: 105, pen: 336, round: 'slpprj m/80', ammo: 'apfsds',
    also: [{ ammo: 'hesh', round: 'slspgr m/61', pen: 127, damage: 840, shell: 732 }, { ammo: 'he', round: 'slsgr m/61A', pen: 25, damage: 810, shell: 680 }],
    engine: { cyl: 12, idle: 640, max: 2500, rough: 0.7, diesel: true, pipe: 1.7, blow: 0.6 },
  },
  sahariano: {
    name: 'Celere Sahariano', nation: 'Italy', kind: 'Light', role: 'Fast tank · 47 mm',
    tip: 'Built for the desert: very fast and very flat. A small gun, so run round to their sides.',
    cls: 'light', camo: 0.21, view: 177,
    tier: 1, hp: 950, speed: 324, turn: 1.35, ford: 1.0, damage: 150, r: 15, muzzle: 19, shell: 630, traverse: 5.5,
    hull: [30, 25, 15], turret: [30, 25, 25], slope: { hull: 65, turret: 20 }, gun: 47, pen: 62, round: 'Granata Perforante',
    also: [{ ammo: 'he', round: 'Granata Mod. 35', pen: 5, damage: 200, shell: 565 }],
    engine: { cyl: 12, idle: 700, max: 2400, rough: 0.9, pipe: 2 },
  },
  breda: {
    name: 'Breda 501', nation: 'Italy', kind: 'Tank destroyer', role: 'Truck gun · 90 mm',
    tip: 'A 90 mm anti-aircraft gun on an armored truck. All gun: it can only fire forward and to the sides.',
    cls: 'light', camo: 0.1, view: 174,
    tier: 2, hp: 1400, speed: 261, turn: 1.05, ford: 0.7, damage: 380, r: 16, muzzle: 31, shell: 758, traverse: 2.6, arc: 1.571,
    hull: [30, 8, 8], turret: [30, 5, 5], gun: 90, pen: 152, round: 'Granata Perforante',
    also: [{ ammo: 'he', round: 'Granata Dirompente', pen: 20, damage: 520, shell: 830 }],
    engine: { cyl: 6, idle: 600, max: 2200, rough: 1, pipe: 2.2, wheels: true },
  },
  of40: {
    name: 'OF-40', nation: 'Italy', kind: 'Medium', role: 'Main battle tank · 105 mm',
    tip: 'Quick, with a turret and a gun that goes through nearly anything. Keep moving: its armor is thin.',
    cls: 'medium', camo: 0.11, view: 168,
    tier: 3, hp: 1800, speed: 290, turn: 1.3, ford: 1.2, damage: 625, r: 17, muzzle: 47, shell: 1478, traverse: 5,
    hull: [70, 35, 25], turret: [68, 47, 30], slope: { hull: 55 }, gun: 105, pen: 347, round: 'M392A2', ammo: 'apds',
    also: [{ ammo: 'apfsds', round: 'DM33', pen: 404, damage: 500, shell: 1455 }, { ammo: 'hesh', round: 'M393A2', pen: 127, damage: 780, shell: 732 }],
    engine: { cyl: 10, idle: 680, max: 2300, rough: 0.9, diesel: true, pipe: 1.9, blow: 0.8 },
  },
  sarc: {
    name: 'SARC Mk IV', nation: 'UK', kind: 'Light', role: 'Armored car · 2-pounder',
    tip: 'Four wheels, two guns and nothing between you and them. Drive like it.',
    cls: 'light', camo: 0.2, view: 182,
    tier: 1, hp: 750, speed: 364, turn: 1.35, ford: 0.6, damage: 135, r: 12, muzzle: 14, shell: 792, traverse: 5.5,
    hull: [12, 6, 6], turret: [12, 6, 6], gun: 40, pen: 80, round: 'Shot Mk I APC',
    also: [{ ammo: 'he', round: 'HE/T Mk II', pen: 5, damage: 170, shell: 792 }],
    engine: { cyl: 8, idle: 700, max: 3600, rough: 0.9, pipe: 2.2, wheels: true, cogs: 1.2 },
  },
  conway: {
    name: 'Conway', nation: 'UK', kind: 'Tank destroyer', role: 'Tank destroyer · 120 mm',
    tip: 'A 120 with a shell that goes through anything, in a tall turret that needs hiding.',
    cls: 'td', camo: 0.03, view: 159,
    tier: 2, hp: 1600, speed: 117, turn: 0.8, ford: 1.45, damage: 560, r: 18, muzzle: 56, shell: 1463, traverse: 2.2,
    hull: [76, 51, 38], turret: [132, 47, 30], slope: { hull: 57, turret: 20 }, gun: 120, pen: 502, round: 'L15A3', ammo: 'apds',
    also: [{ ammo: 'hesh', round: 'L31', pen: 152, damage: 820, shell: 792 }],
    engine: { cyl: 12, idle: 640, max: 2350, rough: 0.8, pipe: 2.8 },
  },
  fv4005: {
    name: 'FV4005', nation: 'UK', kind: 'Heavy hitter', role: 'Tank destroyer · 183 mm',
    tip: 'If it goes through, it kills. Then the longest reload of all, hiding behind a tin turret.',
    cls: 'td', camo: 0.01, view: 151,
    tier: 3, hp: 1850, speed: 150, turn: 0.7, ford: 1.45, damage: 3000, r: 18, muzzle: 62, shell: 762, traverse: 1.1,
    hull: [76, 51, 38], turret: [14, 14, 14], slope: { hull: 57 }, gun: 183, pen: 228, round: 'L1', ammo: 'hesh',
    engine: { cyl: 12, idle: 640, max: 2350, rough: 0.8, pipe: 2.8 },
  },
  puma: {
    name: 'Sd.Kfz. 234/2 Puma', nation: 'Germany', kind: 'Light', role: 'Armored car · 50 mm',
    tip: 'Eight wheels and eighty on the clock. Bites hard for its size and dies fast.',
    cls: 'light', camo: 0.17, view: 188,
    tier: 1, hp: 900, speed: 387, turn: 1.3, ford: 1.2, damage: 175, r: 15, muzzle: 29, shell: 835, traverse: 5,
    hull: [30, 8, 10], turret: [30, 10, 10], slope: { hull: 55, turret: 40 }, gun: 50, brake: true, pen: 106, round: 'PzGr 39',
    also: [{ ammo: 'he', round: 'SprGr 38', pen: 8, damage: 230, shell: 550 }],
    engine: { cyl: 12, idle: 650, max: 2250, rough: 0.9, diesel: true, pipe: 1.8, wheels: true },
  },
  tiger2: {
    name: 'Tiger II', nation: 'Germany', kind: 'Heavy', role: 'Heavy tank · 88 mm',
    tip: 'The long 88 behind 150 mm of sloped steel. Keep your nose to them: the sides are half as thick.',
    cls: 'heavy', camo: 0.03, view: 156,
    tier: 2, hp: 2000, speed: 135, turn: 0.65, ford: 1.75, damage: 400, r: 18, muzzle: 52, shell: 1000, traverse: 2.4,
    hull: [150, 80, 80], turret: [185, 80, 80], slope: { hull: 50 }, gun: 88, brake: true, pen: 237, round: 'PzGr 39/43',
    also: [{ ammo: 'he', round: 'SprGr 43', pen: 11, damage: 520, shell: 750 }],
    engine: { cyl: 12, idle: 600, max: 2300, rough: 0.9, pipe: 2.3 },
  },
  maus: {
    name: 'Maus', nation: 'Germany', kind: 'Heavy', role: 'Superheavy tank · 128 mm',
    tip: 'A hundred and eighty-eight tons. Hardly a gun here gets through its front. It walks, so pick your road.',
    cls: 'heavy', camo: 0, view: 145,
    tier: 3, hp: 4000, speed: 37, turn: 0.45, ford: 2, damage: 1000, r: 22, muzzle: 45, shell: 950, traverse: 1.6,
    hull: [270, 270, 150], turret: [270, 210, 210], slope: { hull: 55, turret: 10 }, gun: 128, pen: 272, round: 'PzGr 43',
    also: [{ ammo: 'he', round: 'SprGr', pen: 37, damage: 1250, shell: 880 }],
    engine: { cyl: 12, idle: 520, max: 1900, rough: 1.1, pipe: 2.7, links: 0.4 },
  },
};

/**
 * How long yours take to load. Each tier has its damage a minute in the 5v5, and round that the harder a shell hits the less of it a tank gets:
 * both the owner's (January 1, 2027: "Normalize all tier one dpm to 3k, tier 2 to 4K and tier 3 to 6K", then "scale the dpm of each tank by
 * alpha damage, higher alpha should have less dpm"). DPM is the average of a tier. STEEP is how much the shell counts, and ours: 0 makes them all the
 * same, 0.15 takes a tenth off for every doubling of the damage, 1 would give all of them the same reload. CLIP is the share of that left to a
 * tank that fires from a clip ("autoloaders should have a slight bias against them"; how much is ours), and the others get none of it. Worked out with the main shell, all
 * of them going through, and the gaps of a clip, which stay as they are. Nothing else sets a `reload` of yours.
 */
export const DPM = { 1: 3000, 2: 4000, 3: 6000 }, STEEP = 0.15, CLIP = 0.9;
for (const [tier, mean] of Object.entries(DPM)) {
  const all = Object.values(PLAYER_TANKS).filter((s) => s.tier === +tier), share = (s) => s.damage ** -STEEP, sum = all.reduce((n, s) => n + share(s), 0);
  for (const s of all) {
    const { size, gap } = s.clip || { size: 1, gap: 0 }, dpm = ((mean * all.length * share(s)) / sum) * (s.clip ? CLIP : 1);
    s.reload = Math.round(((size * s.damage * 60) / dpm - (size - 1) * gap) * 100) / 100;
  }
}

export const DEFAULT_TANK = 'is7';

/** Saved picks that no longer exist -> what took their place. */
export const REPLACED = { hellcat: 'hstvl', k9: 'of40' };

/**
 * The opposition: German tanks, and Soviet ones in Россия. `ai` tunes the crew: `sight` (px, 840 if not given), preferred fighting `range` (px), `retreat`
 * below this share of health, `strafe` sideways when holding range, and aim `spread`: how far
 * off, in radians, a typical shot goes (two in three are nearer the mark, one in twenty twice as far).
 */
export const ENEMY_TANKS = {
  // light and quick: little armor, quick little shells
  pz4: {
    name: 'Panzer IV', nation: 'Germany', kind: 'Medium',
    tip: 'Quick and thin-skinned. One big shell and it is gone.',
    cls: 'medium', camo: 0.12, view: 159,
    hp: 480, speed: 145, reload: 2.925, damage: 150, r: 15, muzzle: 29, shell: 750,
    hull: [80, 30, 20], turret: [50, 30, 30], gun: 75, brake: true, pen: 135, round: 'PzGr 39',
    ai: { range: 260, retreat: 0.34, spread: 0.025 },
  },
  leopard1: {
    name: 'Leopard 1', nation: 'Germany', kind: 'Medium',
    tip: 'Fast, with a gun that goes through anything you drive. It circles, so lead it.',
    cls: 'medium', camo: 0.11, view: 168,
    hp: 1000, speed: 215, reload: 3.375, damage: 280, r: 17, muzzle: 51, shell: 1478,
    hull: [70, 35, 25], turret: [65, 45, 52], slope: { hull: 55 }, gun: 105, pen: 347, round: 'DM13', ammo: 'apds',
    ai: { range: 320, retreat: 0.34, spread: 0.0225, strafe: true },
  },
  panther: {
    name: 'Panther', nation: 'Germany', kind: 'Medium',
    tip: 'Hard from the front, soft from the side.',
    cls: 'medium', camo: 0.07, view: 164,
    hp: 950, speed: 125, reload: 4.725, damage: 240, r: 17, muzzle: 42, shell: 935,
    hull: [80, 50, 40], turret: [110, 45, 45], slope: { hull: 55 }, gun: 75, brake: true, pen: 188, round: 'PzGr 39/42',
    ai: { range: 340, retreat: 0.3, spread: 0.02 },
  },
  // heavies: a lot of armor, very slow
  tiger1: {
    name: 'Tiger I', nation: 'Germany', kind: 'Heavy',
    tip: 'Upright plate, the same nearly all round. Slow to turn on you.',
    cls: 'heavy', camo: 0.04, view: 155,
    hp: 1500, speed: 75, reload: 5.85, damage: 320, r: 17, muzzle: 42, shell: 773,
    hull: [100, 80, 80], turret: [100, 80, 80], gun: 88, brake: true, pen: 162, round: 'PzGr 39',
    ai: { range: 280, retreat: 0.2, spread: 0.02 },
  },
  tiger2: {
    name: 'Tiger II', nation: 'Germany', kind: 'Heavy',
    tip: 'The wall on the square. Go round it: the sides are half as thick.',
    cls: 'heavy', camo: 0.03, view: 156,
    hp: 2000, speed: 58, reload: 6.75, damage: 400, r: 18, muzzle: 52, shell: 1000,
    hull: [150, 80, 80], turret: [185, 80, 80], slope: { hull: 50 }, gun: 88, brake: true, pen: 234, round: 'PzGr 39/43',
    ai: { range: 320, retreat: 0.12, spread: 0.017 },
  },
  // tank destroyers and big guns: thin sides, and destroyers see and shoot twice as far as the rest, and never leave their post
  jagdpanther: {
    name: 'Jagdpanther', nation: 'Germany', kind: 'Tank destroyer',
    tip: 'Dug in, and it stays there. No turret, so it has to swing its whole hull at you: come from the side.',
    cls: 'td', camo: 0.13, view: 159,
    hp: 950, speed: 100, reload: 8.1, damage: 600, r: 17, muzzle: 51, shell: 1000, fixedTurret: true,
    hull: [80, 40, 40], turret: [80, 50, 40], slope: { hull: 55, turret: 55 }, gun: 88, brake: true, pen: 234, round: 'PzGr 39/43',
    ai: { sight: 1800, spread: 0.008 },
  },
  jagdtiger: {
    name: 'Jagdtiger', nation: 'Germany', kind: 'Tank destroyer',
    tip: 'The wall on the square: 250 mm in front, and a gun that hurts anything. It turns like a barn, so get to its side.',
    cls: 'td', camo: 0.03, view: 154,
    hp: 2200, speed: 50, reload: 11.7, damage: 1000, r: 19, muzzle: 53, shell: 950, fixedTurret: true,
    hull: [150, 80, 80], turret: [250, 80, 80], slope: { hull: 50, turret: 15 }, gun: 128, pen: 272, round: 'PzGr 43',
    ai: { range: 340, retreat: 0, spread: 0.014 },
  },
  leopard2: {
    name: 'Leopard 2A7+', nation: 'Germany', kind: 'Boss', role: 'Boss · main battle tank',
    tip: 'Nothing you have goes through its front. Get it to turn, stay close, and shoot its sides or its back.',
    cls: 'medium', camo: 0.06, view: 171,
    hp: 2500, speed: 180, reload: 8.1, damage: 500, r: 18, muzzle: 56, shell: 1750, boss: true,
    hull: [600, 35, 20], turret: [750, 80, 25], gun: 120, pen: 650, round: 'DM53', ammo: 'apfsds',
    ai: { range: 360, retreat: 0.12, spread: 0.014, strafe: true },
  },
  // Soviet: slower, thicker-skinned and bigger-gunned still
  is4: {
    name: 'IS-4', nation: 'USSR', kind: 'Heavy',
    tip: 'The thickest thing out here. Hit it from behind.',
    cls: 'heavy', camo: 0.05, view: 146,
    hp: 2400, speed: 60, reload: 6.75, damage: 460, r: 18, muzzle: 52, shell: 800,
    hull: [160, 160, 100], turret: [250, 200, 170], slope: { hull: 45, turret: 27 }, gun: 122, brake: true, pen: 227, round: 'BR-471D',
    ai: { range: 300, retreat: 0.1, spread: 0.02 },
  },
  isu152: {
    name: 'ISU-152 BL-10', nation: 'USSR', kind: 'Assault gun',
    tip: 'If it goes through, most tanks are gone. Seven seconds to reload: cross the open then.',
    cls: 'td', camo: 0.09, view: 149,
    hp: 1100, speed: 65, reload: 14.625, damage: 2800, r: 17, muzzle: 66, shell: 680, fixedTurret: true,
    hull: [90, 90, 60], turret: [90, 75, 60], gun: 152, brake: true, pen: 250, round: 'BP-540', ammo: 'heat',
    ai: { sight: 1950, spread: 0.009 },
  },
  obj268: {
    name: 'Object 268', nation: 'USSR', kind: 'Tank destroyer',
    tip: 'As deadly as the ISU, quicker to reload and better armored in front.',
    cls: 'td', camo: 0.1, view: 152,
    hp: 1500, speed: 100, reload: 10.35, damage: 2800, r: 18, muzzle: 46, shell: 760, fixedTurret: true,
    hull: [120, 80, 60], turret: [187, 100, 50], slope: { hull: 55, turret: 44 }, gun: 152, brake: true, pen: 237, round: 'BR-540B',
    ai: { sight: 1950, spread: 0.0085 },
  },
};
