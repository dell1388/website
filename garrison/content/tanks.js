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
 */

/** Yours to pick from in the Motor Pool. */
export const PLAYER_TANKS = {
  is7: {
    name: 'IS-7', nation: 'USSR', role: 'Heavy tank · 130 mm',
    tip: 'Thick armor and a huge gun, but slow.',
    hp: 8, speed: 170, turn: 0.75, reload: 1.35, damage: 2, r: 18, muzzle: 52,
  },
  hellcat: {
    name: 'Super Hellcat', nation: 'USA', role: 'Tank destroyer · 90 mm',
    tip: 'The fastest thing here. Paper-thin.',
    hp: 3, speed: 330, turn: 1.35, reload: 0.55, damage: 1, r: 15, muzzle: 46,
  },
  amx50: {
    name: 'AMX 50 Surbaissé', nation: 'France', role: 'Heavy tank · 120 mm autoloader',
    tip: 'Three rounds in quick succession, then a long reload.',
    hp: 6, speed: 215, turn: 0.95, reload: 3.6, clip: { size: 3, gap: 0.3 }, damage: 2, r: 17, muzzle: 54,
  },
  strv103: {
    name: 'Strv 103', nation: 'Sweden', role: 'Turretless tank · 105 mm',
    tip: 'No turret: aim by turning the whole tank.',
    hp: 5, speed: 245, turn: 1.3, reload: 0.8, damage: 2, r: 17, muzzle: 56, fixedTurret: true,
  },
  k9: {
    name: 'K9 Vidar', nation: 'Norway', role: 'Self-propelled howitzer · 155 mm',
    tip: 'Shells arc over walls and land on your aim point.',
    hp: 4, speed: 200, turn: 0.9, reload: 2.6, damage: 3, r: 17, muzzle: 60,
    arty: { range: 640, splash: 72, flight: 0.95 },
  },
};

export const DEFAULT_TANK = 'is7';

/** The opposition: German tanks. */
export const ENEMY_TANKS = {
  panther: {
    name: 'Panther', nation: 'Germany',
    hp: 4, speed: 105, reload: 2.1, damage: 1, r: 17, muzzle: 54, shell: 540,
  },
  tiger2: {
    name: 'Tiger II', nation: 'Germany',
    hp: 6, speed: 75, reload: 2.7, damage: 2, r: 18, muzzle: 60, shell: 560,
  },
  leopard1: {
    name: 'Leopard 1', nation: 'Germany',
    hp: 3, speed: 140, reload: 1.8, damage: 1, r: 17, muzzle: 52, shell: 620,
  },
};
