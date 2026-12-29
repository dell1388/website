/**
 * TANKS
 * =====
 * Game stats for every vehicle. Drawing lives in render/models.js (same ids).
 *
 *   hp       armor points            speed   top speed, px/s
 *   turn     hull turn multiplier    reload  seconds between shots
 *   damage   per hit on a tank       r       collision radius, px
 *   shell    shell speed, px/s       muzzle  barrel-tip distance from the hull centre, px
 *   clip     { size, gap }: autoloader, `gap` between rounds, `reload` refills the clip
 *   fixedTurret  no turret: the gun points where the hull does
 *   arty     { range, splash, flight }: shells arc over walls to the aim point
 *   traverse turret turn rate, rad/s (default 6.2)
 *   turbine  a gas turbine: it whistles
 *   look     how far, in px, the camera may lean toward the mouse
 *   hull, turret   [front, sides, rear] plate in mm; no `turret` means there isn't one; on a tank with fixedTurret it is the casemate
 *   slope    { hull, turret }: degrees the front plate leans back from upright
 *   gun      caliber, mm (how it sounds)   pen   mm of plate it goes through
 *   round    the shell that figure is for   hesh   goes through the same plate at any angle
 *
 * Every tank is one thing taken to an extreme, and pays for it: health for speed,
 * rate of fire for punch. Reloads are set against the FV4005's ten seconds. A sign
 * takes three light hits to breach, two from a big gun, one from anything bigger
 * (breachHits).
 */

/*
 * WHERE THE ARMOR AND PENETRATION COME FROM: the vehicle cards of the War Thunder wiki, looked
 * up December 2026 (game version 2.59.0.49; Tiger H1 and Leopard 2A4 2.63.0.31, K9 2.59.0.7).
 * Plate is the card's front / side / back, penetration its figure at 100 m for `round`, each
 * tank's main armor-piercing shell. The cards used, where the name doesn't settle it:
 *
 *   Strv 103   Strv 103C          Pz IV        Pz.IV G         Tiger I      Tiger H1
 *   Panther    Panther G          Tiger II     Tiger II (H)    Jagdpanther  Jagdpanther G1
 *   IS-4       IS-4M              ISU-152      the ML-20S one: the game has no BL-10, so its
 *                                              best shell (HEAT, 250) stands in for that gun
 *
 * The cards don't give slopes. Stated elsewhere: IS-7 65 (its War Thunder article), HSTV-L 80,
 * Tiger II 50, Panther and Jagdpanther 55, FV4005 57, Leopard 1 55, AMX 50 50 (its prototypes),
 * IS-4 45. Worked back from an effective thickness: Strv 103 78, Object 268's casemate 44, the
 * AMX and IS-4 turrets. A guess: Object 268's hull. None found, so upright: Pz IV, Tiger I,
 * ISU-152, K9.
 *
 * The Leopard 2A4's front is composite, and the card's 80 mm is only its steel shell. Its 330
 * (hull) and 400 (turret) are the low end of what players measure in the game.
 */

/** Yours to pick from in the Motor Pool. */
export const PLAYER_TANKS = {
  is7: {
    name: 'IS-7', nation: 'USSR', kind: 'Heavy', role: 'Heavy tank · 130 mm',
    tip: 'A wall from the front, thick even at the side. Nothing about it is quick.',
    hp: 24, speed: 130, turn: 0.6, reload: 4.5, damage: 10, r: 18, muzzle: 62, shell: 1700, traverse: 2.6,
    hull: [150, 150, 60], turret: [250, 203, 99], slope: { hull: 65 }, gun: 130, pen: 309, round: 'BR-482B',
  },
  hstvl: {
    name: 'HSTV-L', nation: 'USA', kind: 'Light', role: 'Light tank · 75 mm autocannon',
    tip: 'Very fast, never stops firing, made of foil. Get round behind them.',
    hp: 3, speed: 370, turn: 1.6, reload: 0.35, damage: 1.5, r: 15, muzzle: 44, shell: 2400, traverse: 9, turbine: true,
    hull: [38, 38, 25], turret: [25, 25, 25], slope: { hull: 80 }, gun: 75, pen: 273, round: 'XM885 dart',
  },
  amx50: {
    name: 'AMX 50 Surbaissé', nation: 'France', kind: 'Autoloader', role: 'Heavy tank · 120 mm autoloader',
    tip: 'Four big rounds in one second, then ten seconds with nothing. Its armor stops very little.',
    hp: 10, speed: 215, turn: 0.95, reload: 10, clip: { size: 4, gap: 0.33 }, damage: 9, r: 17, muzzle: 61, shell: 1900,
    hull: [60, 30, 30], turret: [90, 60, 40], slope: { hull: 50, turret: 48 }, gun: 120, pen: 298, round: 'AP shell',
  },
  strv103: {
    name: 'Strv 103', nation: 'Sweden', kind: 'Sniper', role: 'Turretless tank · 105 mm',
    tip: 'Sees farther: push the mouse out to look ahead. Shells skip off its nose; its sides stop nothing.',
    hp: 5, speed: 230, turn: 1.25, reload: 2.5, damage: 8, r: 17, muzzle: 43, shell: 2700, fixedTurret: true, look: 380,
    hull: [40, 30, 30], slope: { hull: 78 }, gun: 105, pen: 336, round: 'm/80 dart',
  },
  k9: {
    name: 'K9 Vidar', nation: 'Norway', kind: 'Artillery', role: 'Self-propelled howitzer · 155 mm',
    tip: 'Land one on the roof and armor counts for nothing. A near miss only rattles the thick ones.',
    hp: 4, speed: 190, turn: 0.85, reload: 8, damage: 18, r: 17, muzzle: 62,
    hull: [40, 35, 35], turret: [35, 35, 35], gun: 155, pen: 61, round: 'M107 HE',
    arty: { range: 720, splash: 105, flight: 0.65 },
  },
  fv4005: {
    name: 'FV4005', nation: 'UK', kind: 'Heavy hitter', role: 'Tank destroyer · 183 mm',
    tip: 'If it goes through, it kills. Then ten seconds of hiding behind a tin turret.',
    hp: 4, speed: 150, turn: 0.7, reload: 10, damage: 40, r: 18, muzzle: 62, shell: 1500, traverse: 1.1,
    hull: [76, 51, 38], turret: [14, 14, 14], slope: { hull: 57 }, gun: 183, pen: 228, round: 'L1 HESH', hesh: true,
  },
};

export const DEFAULT_TANK = 'is7';

/** Saved picks that no longer exist -> what took their place. */
export const REPLACED = { hellcat: 'hstvl' };

/** Hits a sign loses to one shell: 3 breach it. */
export const breachHits = (damage) => (damage >= 10 ? 3 : damage >= 4 ? 2 : 1);

/**
 * The opposition: German tanks, and Soviet ones in Россия. `shell` is shell speed (px/s, yours is
 * faster); `ai` tunes the crew: `sight` (px, 560 if not given), preferred fighting `range` (px), `retreat`
 * below this share of armor, aim `spread` (radians), `strafe` sideways when
 * holding range.
 */
export const ENEMY_TANKS = {
  // light and quick: little armor, quick little shells
  pz4: {
    name: 'Panzer IV', nation: 'Germany',
    hp: 4, speed: 145, reload: 1.3, damage: 1, r: 15, muzzle: 29, shell: 1150,
    hull: [80, 30, 20], turret: [50, 30, 30], gun: 75, pen: 135, round: 'PzGr 39',
    ai: { range: 260, retreat: 0.34, spread: 0.07 },
  },
  leopard1: {
    name: 'Leopard 1', nation: 'Germany',
    hp: 3, speed: 215, reload: 1.5, damage: 2, r: 17, muzzle: 48, shell: 1450,
    hull: [70, 35, 25], turret: [65, 45, 52], slope: { hull: 55 }, gun: 105, pen: 347, round: 'DM13',
    ai: { range: 320, retreat: 0.34, spread: 0.06, strafe: true },
  },
  panther: {
    name: 'Panther', nation: 'Germany',
    hp: 7, speed: 125, reload: 2.1, damage: 2, r: 17, muzzle: 42, shell: 1350,
    hull: [80, 50, 40], turret: [110, 45, 45], slope: { hull: 55 }, gun: 75, pen: 188, round: 'PzGr 39/42',
    ai: { range: 340, retreat: 0.3, spread: 0.05 },
  },
  // heavies: a lot of armor, very slow
  tiger1: {
    name: 'Tiger I', nation: 'Germany',
    hp: 11, speed: 75, reload: 2.6, damage: 3, r: 17, muzzle: 42, shell: 1150,
    hull: [100, 80, 80], turret: [100, 80, 80], gun: 88, pen: 162, round: 'PzGr 39',
    ai: { range: 280, retreat: 0.2, spread: 0.06 },
  },
  tiger2: {
    name: 'Tiger II', nation: 'Germany',
    hp: 16, speed: 58, reload: 3.0, damage: 4, r: 18, muzzle: 52, shell: 1300,
    hull: [150, 80, 80], turret: [185, 80, 80], slope: { hull: 50 }, gun: 105, pen: 234, round: 'PzGr 39/43',
    ai: { range: 320, retreat: 0.12, spread: 0.045 },
  },
  // tank destroyers and big guns: thin sides, and destroyers see and shoot twice as far as the rest
  jagdpanther: {
    name: 'Jagdpanther', nation: 'Germany',
    hp: 5, speed: 100, reload: 3.6, damage: 5, r: 17, muzzle: 51, shell: 1500, fixedTurret: true,
    hull: [80, 40, 40], turret: [80, 50, 40], slope: { hull: 55, turret: 55 }, gun: 105, pen: 234, round: 'PzGr 39/43',
    ai: { sight: 1200, range: 760, retreat: 0.3, spread: 0.02 },
  },
  leopard2: {
    name: 'Leopard 2A4', nation: 'Germany',
    hp: 9, speed: 180, reload: 2.4, damage: 3, r: 18, muzzle: 47, shell: 1650,
    hull: [330, 65, 25], turret: [400, 80, 25], gun: 120, pen: 407, round: 'DM23 dart',
    ai: { range: 320, retreat: 0.34, spread: 0.04, strafe: true },
  },
  // Soviet: slower, thicker-skinned and bigger-gunned still
  is4: {
    name: 'IS-4', nation: 'USSR',
    hp: 20, speed: 60, reload: 3.0, damage: 4, r: 18, muzzle: 52, shell: 1300,
    hull: [160, 160, 100], turret: [250, 200, 170], slope: { hull: 45, turret: 27 }, gun: 122, pen: 227, round: 'BR-471D',
    ai: { range: 300, retreat: 0.1, spread: 0.05 },
  },
  isu152: {
    name: 'ISU-152 BL-10', nation: 'USSR',
    hp: 6, speed: 65, reload: 6.5, damage: 40, r: 17, muzzle: 66, shell: 1450, fixedTurret: true,
    hull: [90, 90, 60], turret: [90, 75, 60], gun: 152, pen: 250, round: 'BP-540 HEAT',
    ai: { sight: 1300, range: 820, retreat: 0.3, spread: 0.02 },
  },
  obj268: {
    name: 'Object 268', nation: 'USSR',
    hp: 8, speed: 100, reload: 4.6, damage: 40, r: 18, muzzle: 46, shell: 1500, fixedTurret: true,
    hull: [120, 80, 60], turret: [187, 100, 50], slope: { hull: 55, turret: 44 }, gun: 152, pen: 237, round: 'BR-540B',
    ai: { sight: 1300, range: 760, retreat: 0.25, spread: 0.02 },
  },
};
