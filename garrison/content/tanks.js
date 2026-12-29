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
 *   look     how far, in px, the camera may lean toward the mouse
 *   armor    share of a hit the front plate stops, 0 to 1 (see FRONT below)
 *
 * Every tank is one thing taken to an extreme, and pays for it: health for speed,
 * rate of fire for punch. Reloads are set against the FV4005's ten seconds. A sign
 * takes three light hits to breach, two from a big gun, one from anything bigger
 * (breachHits).
 */

/**
 * Front armor: a shell that strikes within this angle of the nose, either side, does
 * `armor` less damage. Sides, rear and roof (howitzer shells fall from above) take it all.
 */
export const FRONT = Math.PI / 4;

/** Yours to pick from in the Motor Pool. */
export const PLAYER_TANKS = {
  is7: {
    name: 'IS-7', nation: 'USSR', kind: 'Heavy', role: 'Heavy tank · 130 mm',
    tip: 'The thickest nose on the map. Keep it pointed at them: nothing else about it is quick.',
    hp: 24, armor: 0.6, speed: 130, turn: 0.6, reload: 4.5, damage: 10, r: 18, muzzle: 62, shell: 820, traverse: 2.6,
  },
  hstvl: {
    name: 'HSTV-L', nation: 'USA', kind: 'Light', role: 'Light tank · 75 mm autocannon',
    tip: 'Very fast, never stops firing. Get round the side: two hits and you are done.',
    hp: 3, armor: 0, speed: 370, turn: 1.6, reload: 0.35, damage: 1.5, r: 15, muzzle: 44, shell: 1150, traverse: 9,
  },
  amx50: {
    name: 'AMX 50 Surbaissé', nation: 'France', kind: 'Autoloader', role: 'Heavy tank · 120 mm autoloader',
    tip: 'Four big rounds, 2.5 seconds apart, then ten seconds with nothing.',
    hp: 10, armor: 0.35, speed: 215, turn: 0.95, reload: 10, clip: { size: 4, gap: 2.5 }, damage: 9, r: 17, muzzle: 61, shell: 900,
  },
  strv103: {
    name: 'Strv 103', nation: 'Sweden', kind: 'Sniper', role: 'Turretless tank · 105 mm',
    tip: 'Sees farther: push the mouse out to look ahead. Let go of the keys and the hull swings to it.',
    hp: 8, armor: 0.5, speed: 230, turn: 1.25, reload: 2.5, damage: 8, r: 17, muzzle: 43, shell: 1350, fixedTurret: true, look: 380,
  },
  k9: {
    name: 'K9 Vidar', nation: 'Norway', kind: 'Artillery', role: 'Self-propelled howitzer · 155 mm',
    tip: 'Shells arc over the ruins and come down on the roof, where armor counts for nothing. Eight seconds each.',
    hp: 4, armor: 0, speed: 190, turn: 0.85, reload: 8, damage: 15, r: 17, muzzle: 62,
    arty: { range: 720, splash: 105, flight: 1.05 },
  },
  fv4005: {
    name: 'FV4005', nation: 'UK', kind: 'Heavy hitter', role: 'Tank destroyer · 183 mm',
    tip: 'One shell kills anything on the map. Then ten seconds of hiding.',
    hp: 4, armor: 0, speed: 150, turn: 0.7, reload: 10, damage: 40, r: 18, muzzle: 62, shell: 760, traverse: 1.1,
  },
};

export const DEFAULT_TANK = 'is7';

/** Saved picks that no longer exist -> what took their place. */
export const REPLACED = { hellcat: 'hstvl' };

/** Hits a sign loses to one shell: 3 breach it. */
export const breachHits = (damage) => (damage >= 10 ? 3 : damage >= 4 ? 2 : 1);

/**
 * The opposition: German tanks, and Soviet ones in Россия. `shell` is shell speed (px/s, yours is
 * faster); `ai` tunes the crew: preferred fighting `range` (px), `retreat`
 * below this share of armor, aim `spread` (radians), `strafe` sideways when
 * holding range.
 */
export const ENEMY_TANKS = {
  // light and quick: little armor, quick little shells
  pz4: {
    name: 'Panzer IV', nation: 'Germany',
    hp: 4, armor: 0.1, speed: 145, reload: 1.3, damage: 1, r: 15, muzzle: 29, shell: 580,
    ai: { range: 260, retreat: 0.34, spread: 0.07 },
  },
  leopard1: {
    name: 'Leopard 1', nation: 'Germany',
    hp: 3, armor: 0, speed: 215, reload: 1.5, damage: 2, r: 17, muzzle: 48, shell: 680,
    ai: { range: 320, retreat: 0.34, spread: 0.06, strafe: true },
  },
  panther: {
    name: 'Panther', nation: 'Germany',
    hp: 7, armor: 0.4, speed: 125, reload: 2.1, damage: 2, r: 17, muzzle: 42, shell: 640,
    ai: { range: 340, retreat: 0.3, spread: 0.05 },
  },
  // heavies: a lot of armor, very slow
  tiger1: {
    name: 'Tiger I', nation: 'Germany',
    hp: 11, armor: 0.35, speed: 75, reload: 2.6, damage: 3, r: 17, muzzle: 42, shell: 560,
    ai: { range: 280, retreat: 0.2, spread: 0.06 },
  },
  tiger2: {
    name: 'Tiger II', nation: 'Germany',
    hp: 16, armor: 0.5, speed: 58, reload: 3.0, damage: 4, r: 18, muzzle: 52, shell: 620,
    ai: { range: 320, retreat: 0.12, spread: 0.045 },
  },
  // big guns, thin sides, long reloads
  jagdpanther: {
    name: 'Jagdpanther', nation: 'Germany',
    hp: 5, armor: 0.35, speed: 100, reload: 3.6, damage: 5, r: 17, muzzle: 51, shell: 720, fixedTurret: true,
    ai: { range: 440, retreat: 0.3, spread: 0.035 },
  },
  leopard2: {
    name: 'Leopard 2A4', nation: 'Germany',
    hp: 9, armor: 0.4, speed: 180, reload: 2.4, damage: 3, r: 18, muzzle: 47, shell: 760,
    ai: { range: 320, retreat: 0.34, spread: 0.04, strafe: true },
  },
  // Soviet: slower, thicker-skinned and bigger-gunned still
  is4: {
    name: 'IS-4', nation: 'USSR',
    hp: 20, armor: 0.5, speed: 60, reload: 3.0, damage: 4, r: 18, muzzle: 52, shell: 620,
    ai: { range: 300, retreat: 0.1, spread: 0.05 },
  },
  isu152: {
    name: 'ISU-152 BL-10', nation: 'USSR',
    hp: 6, armor: 0.25, speed: 65, reload: 6.5, damage: 7, r: 17, muzzle: 66, shell: 700, fixedTurret: true,
    ai: { range: 460, retreat: 0.3, spread: 0.035 },
  },
  obj268: {
    name: 'Object 268', nation: 'USSR',
    hp: 8, armor: 0.4, speed: 100, reload: 4.6, damage: 6, r: 18, muzzle: 46, shell: 720, fixedTurret: true,
    ai: { range: 400, retreat: 0.25, spread: 0.035 },
  },
};
