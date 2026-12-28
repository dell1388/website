/**
 * TANKS
 * =====
 * Game stats for every vehicle. Drawing lives in render/models.js (same ids).
 *
 *   hp       armor points            speed   top speed, px/s (old default 235)
 *   turn     hull turn multiplier    reload  seconds between shots
 *   damage   per hit on a tank       r       collision radius, px
 *   muzzle   barrel-tip distance from the hull centre, px
 *   clip     { size, gap }: autoloader, `gap` between rounds, `reload` refills the clip
 *   fixedTurret  no turret: the gun points where the hull does
 *   arty     { range, splash, flight }: shells arc over walls to the aim point
 *   traverse turret turn rate, rad/s (default 6.2)
 */

/** Yours to pick from in the Motor Pool. */
export const PLAYER_TANKS = {
  is7: {
    name: 'IS-7', nation: 'USSR', role: 'Heavy tank · 130 mm',
    tip: 'Thick armor and a huge gun, but slow.',
    hp: 9, speed: 165, turn: 0.75, reload: 1.5, damage: 2, r: 18, muzzle: 62,
  },
  hellcat: {
    name: 'Super Hellcat', nation: 'USA', role: 'Tank destroyer · 90 mm',
    tip: 'The fastest thing here. Paper-thin.',
    hp: 4, speed: 320, turn: 1.35, reload: 0.5, damage: 1, r: 14, muzzle: 39,
  },
  amx50: {
    name: 'AMX 50 Surbaissé', nation: 'France', role: 'Heavy tank · 120 mm autoloader',
    tip: 'Three rounds in quick succession, then a long reload.',
    hp: 6, speed: 215, turn: 0.95, reload: 4.2, clip: { size: 3, gap: 0.35 }, damage: 2, r: 17, muzzle: 61,
  },
  strv103: {
    name: 'Strv 103', nation: 'Sweden', role: 'Turretless tank · 105 mm',
    tip: 'No turret: let go of the keys and the whole tank swings to your mouse.',
    hp: 6, speed: 245, turn: 1.3, reload: 1.15, damage: 2, r: 17, muzzle: 43, fixedTurret: true,
  },
  k9: {
    name: 'K9 Vidar', nation: 'Norway', role: 'Self-propelled howitzer · 155 mm',
    tip: 'Shells arc over walls and land on your aim point.',
    hp: 5, speed: 200, turn: 0.9, reload: 2.8, damage: 3, r: 17, muzzle: 62,
    arty: { range: 640, splash: 72, flight: 0.95 },
  },
  fv4005: {
    name: 'FV4005', nation: 'UK', role: 'Tank destroyer · 183 mm',
    tip: 'One shell wrecks almost anything. Long reload, slow turret.',
    hp: 5, speed: 185, turn: 0.8, reload: 6.0, damage: 5, r: 18, muzzle: 62, traverse: 1.3,
  },
};

export const DEFAULT_TANK = 'is7';

/**
 * The opposition: German tanks, and Soviet ones in Россия. `shell` is shell speed (px/s, yours is
 * faster); `ai` tunes the crew: preferred fighting `range` (px), `retreat`
 * below this share of armor, aim `spread` (radians), `strafe` sideways when
 * holding range.
 */
export const ENEMY_TANKS = {
  pz4: {
    name: 'Panzer IV', nation: 'Germany',
    hp: 3, speed: 130, reload: 1.7, damage: 1, r: 15, muzzle: 29, shell: 560,
    ai: { range: 260, retreat: 0.34, spread: 0.07 },
  },
  leopard1: {
    name: 'Leopard 1', nation: 'Germany',
    hp: 3, speed: 150, reload: 1.6, damage: 1, r: 17, muzzle: 48, shell: 640,
    ai: { range: 300, retreat: 0.34, spread: 0.06, strafe: true },
  },
  panther: {
    name: 'Panther', nation: 'Germany',
    hp: 4, speed: 115, reload: 2.0, damage: 1, r: 17, muzzle: 42, shell: 600,
    ai: { range: 340, retreat: 0.3, spread: 0.05 },
  },
  tiger1: {
    name: 'Tiger I', nation: 'Germany',
    hp: 5, speed: 90, reload: 2.4, damage: 2, r: 17, muzzle: 42, shell: 560,
    ai: { range: 280, retreat: 0.25, spread: 0.06 },
  },
  jagdpanther: {
    name: 'Jagdpanther', nation: 'Germany',
    hp: 5, speed: 100, reload: 2.6, damage: 2, r: 17, muzzle: 51, shell: 680, fixedTurret: true,
    ai: { range: 440, retreat: 0.3, spread: 0.035 },
  },
  tiger2: {
    name: 'Tiger II', nation: 'Germany',
    hp: 6, speed: 80, reload: 2.8, damage: 2, r: 18, muzzle: 52, shell: 600,
    ai: { range: 320, retreat: 0.2, spread: 0.045 },
  },
  leopard2: {
    name: 'Leopard 2A4', nation: 'Germany',
    hp: 6, speed: 165, reload: 2.2, damage: 2, r: 18, muzzle: 47, shell: 720,
    ai: { range: 320, retreat: 0.34, spread: 0.04, strafe: true },
  },
  // Soviet: slow, thick-skinned and big-gunned
  is4: {
    name: 'IS-4', nation: 'USSR',
    hp: 7, speed: 85, reload: 2.6, damage: 2, r: 18, muzzle: 52, shell: 620,
    ai: { range: 300, retreat: 0.15, spread: 0.05 },
  },
  isu152: {
    name: 'ISU-152 BL-10', nation: 'USSR',
    hp: 5, speed: 80, reload: 4.4, damage: 3, r: 17, muzzle: 66, shell: 720, fixedTurret: true,
    ai: { range: 460, retreat: 0.3, spread: 0.035 },
  },
  obj268: {
    name: 'Object 268', nation: 'USSR',
    hp: 6, speed: 105, reload: 3.4, damage: 3, r: 18, muzzle: 46, shell: 700, fixedTurret: true,
    ai: { range: 400, retreat: 0.25, spread: 0.035 },
  },
};
