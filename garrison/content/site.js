/**
 * SITE CONTENT
 * ============
 * This is the ONE file you edit to add a new page to the world.
 *
 * Add a room object below and the world builder will:
 *   - carve the room out of the map
 *   - place a shootable target that navigates to `href`
 *   - add it to the minimap + objective list
 * then add a ROADS entry that reaches it (roads are what connect rooms).
 *
 * Tile coordinates are in tiles (TILE = 40px of world space).
 * Rooms must not overlap and should stay >= 2 tiles from the map edge.
 *
 * Layout: a safe REAR (Motor Pool, Field Notes, Friends) south of the front
 * line, one gate road north, and a ring road on the FRONT that the game rooms
 * hang off. Inside the ring is no-man's land: open ground with low cover.
 * East of BORDER is Россия: its own yard, its own rooms, and Soviet tanks.
 */

export const MAP = { width: 120, height: 66 };

/** Tile row of the front line. South of it is the rear: enemies never fire there. */
export const FRONT_LINE = 41;

/** Tile column of the Russian border. German crews stay west of it, Soviet ones east. */
export const BORDER = 79;

/** Floor styles: 'wood' | 'stone' | 'grass' | 'dirt' | 'tile' | 'sand' | 'snow' */
export const ROOMS = [
  {
    id: 'hub',
    name: 'The Motor Pool',
    blurb: 'Pick a road. Shoot the sign.',
    x: 30, y: 46, w: 32, h: 14,
    floor: 'stone',
    accent: '#c98f4b',
    hub: true,
  },
  {
    id: 'armory',
    name: 'Word War 3',
    blurb: 'Type words to fire shells at an armoured column.',
    x: 3, y: 2, w: 16, h: 11,
    floor: 'wood',
    accent: '#b0533f',
    href: '/clockwords/',
  },
  {
    id: 'spire',
    name: 'Aetherfall',
    blurb: 'A duelling arena for wizards. Bind spells, or type them.',
    x: 73, y: 2, w: 17, h: 11,
    floor: 'tile',
    accent: '#7a6bd6',
    href: '/wizardgame/',
  },
  {
    id: 'yard',
    name: 'Vehicle Spotter',
    blurb: 'Name the vehicle in the photo. 32 vehicles, five eras.',
    x: 2, y: 18, w: 12, h: 13,
    floor: 'sand',
    accent: '#7d9b4e',
    href: '/vehicle-spotter/',
  },
  // --- Россия: a yard behind the border, with a room for each Russian page
  {
    id: 'russia',
    name: 'Россия',
    blurb: 'The Russian section. Mind the heavies.',
    x: 82, y: 15, w: 22, h: 22,
    floor: 'snow',
    accent: '#c8102e',
    href: '/russian/',
  },
  {
    id: 'depot',
    name: 'Транссиб',
    blurb: 'Ride the Trans-Siberian and learn Russian words on the way.',
    x: 92, y: 2, w: 13, h: 9,
    floor: 'dirt',
    accent: '#c0503a',
    href: '/russian-vocab/',
  },
  {
    id: 'stories',
    name: 'Рассказы',
    blurb: 'Short stories in Russian.',
    x: 107, y: 15, w: 11, h: 10,
    floor: 'wood',
    accent: '#d9a441',
    href: null,
    locked: 'СКОРО',
  },
  {
    id: 'subjects',
    name: '83 субъекта',
    blurb: 'Name all 83 federal subjects of Russia.',
    x: 107, y: 27, w: 11, h: 10,
    floor: 'tile',
    accent: '#1d4e89',
    href: '/russian/subjects/',
  },
  {
    id: 'nursery',
    name: 'Name Nursery',
    blurb: 'Two baby names. Tap the one you like more.',
    x: 38, y: 2, w: 16, h: 8,
    floor: 'tile',
    accent: '#d98bb0',
    href: '/baby-names/',
  },
  {
    id: 'workshop',
    name: 'The Workshop',
    blurb: 'Where the next thing gets built. Empty for now.',
    x: 64, y: 60, w: 10, h: 4,
    floor: 'wood',
    accent: '#d3a03c',
    href: null,               // no href => target is a "locked" sign, cannot be shot open
    locked: 'UNDER CONSTRUCTION',
  },
  {
    id: 'friends',
    name: 'Friends & Allies',
    blurb: 'Sites I keep coming back to.',
    x: 75, y: 48, w: 15, h: 10,
    floor: 'grass',
    accent: '#e8b44a',
    href: '/friends/',
    // Several targets instead of one: each shows the friend's logo and
    // opens their site. dx/dy are tile offsets from the room centre.
    targets: [
      { id: 'ryan', label: 'Ryan Moffitt', blurb: 'sintfoap.xyz', href: 'https://sintfoap.xyz',
        logo: '/friends/ryan-moffitt.svg', accent: '#d6ae5e', dx: -5, dy: 0.5 },
      { id: 'josh', label: 'Josh Hammer', blurb: 'joshammer.com', href: 'https://joshammer.com',
        logo: '/friends/josh-hammer.png', accent: '#40e0d0', dx: 0, dy: -0.5 },
      { id: 'rhys', label: 'Rhys Fuller', blurb: 'rhysfuller.com', href: 'https://rhysfuller.com',
        logo: '/friends/rhys-fuller.png', accent: '#46beff', dx: 5, dy: 0.5 },
    ],
  },
  {
    id: 'archive',
    name: 'Field Notes',
    blurb: 'Notes, credits and the old plain-text front page.',
    x: 3, y: 48, w: 14, h: 10,
    floor: 'stone',
    accent: '#8d7bb0',
    href: '/classic.html',
  },
];

/**
 * Roads, in tile coords: a polyline dug `w` tiles wide. With `to`, painted
 * arrows in that room's colour run along it towards the room.
 */
export const ROADS = [
  // the ring road around no-man's land
  { pts: [[16, 12], [76, 12], [76, 35], [16, 35], [16, 12]], w: 3 },
  // through the front line: Motor Pool -> ring
  { pts: [[46, 46], [46, 35]], w: 3, gate: true },
  // rear road: Field Notes - Motor Pool - Friends, and the Workshop spur
  { pts: [[30, 53], [16, 53]], w: 3, to: 'archive' },
  { pts: [[61, 53], [75, 53]], w: 3, to: 'friends' },
  { pts: [[69, 53], [69, 60]], w: 3, to: 'workshop' },
  // ring -> rooms
  { pts: [[46, 12], [46, 9]], w: 3, to: 'nursery' },
  { pts: [[16, 24], [13, 24]], w: 3, to: 'yard' },
  // over the border into Россия, and on to its rooms
  { pts: [[76, 26], [82, 26]], w: 3, to: 'russia', border: true },
  { pts: [[98, 15], [98, 10]], w: 3, to: 'depot' },
  { pts: [[103, 20], [107, 20]], w: 3, to: 'stories' },
  { pts: [[103, 32], [107, 32]], w: 3, to: 'subjects' },
  { pts: [[20, 12], [18, 12]], w: 3, to: 'armory' },
  { pts: [[72, 12], [73, 12]], w: 3, to: 'spire' },
  // ring -> no-man's land
  { pts: [[28, 12], [28, 16]], w: 3 },
  { pts: [[64, 12], [64, 16]], w: 3 },
  { pts: [[33, 35], [33, 31]], w: 3 },
  { pts: [[59, 35], [59, 31]], w: 3 },
  { pts: [[16, 24], [20, 24]], w: 3 },
  { pts: [[76, 24], [72, 24]], w: 3 },
];

/** No-man's land: open ground inside the ring road. */
export const FIELD = { x: 20, y: 16, w: 53, h: 16, floor: 'grass' };

/** Low cover: solid blocks [x, y, w, h] in tiles. Blocks movement, shells and sight. */
export const COVER = [
  // no-man's land
  [24, 20, 5, 1], [28, 27, 4, 1], [34, 24, 1, 4], [40, 18, 1, 3], [43, 28, 6, 1],
  [52, 23, 1, 4], [57, 19, 6, 1], [63, 27, 5, 1], [67, 21, 1, 3],
  // a little in each front room, clear of the targets and doors
  [5, 10, 3, 1], [16, 4, 1, 3],          // Word War 3
  [75, 4, 1, 3], [85, 10, 3, 1],         // Aetherfall
  [4, 27, 3, 1], [4, 20, 1, 2],          // Vehicle Spotter
  // Россия
  [87, 20, 4, 1], [87, 31, 4, 1], [96, 19, 1, 4], [96, 29, 1, 4],
];

/**
 * AI tanks (tile coords), models from content/tanks.js ENEMY_TANKS: Germans on
 * the front, Soviets in Россия. Neither side drives across BORDER.
 * They stay on the front and never fire south of FRONT_LINE.
 *   patrol: drives `route` on a loop, firing on the move; chases a sighting up to 900 px from home.
 *   guard:  holds `at`, turret sweeping; `facing` is radians (0 = east, PI/2 = south).
 *           Leaves its post only within `leash` px (default 280).
 *   hunter: drives `route` like a patrol, but chases you anywhere on the front.
 * Crews radio sightings to each other; see entities/enemy.js for the AI.
 */
export const ENEMIES = [
  { id: 'ring-north', model: 'panther', mode: 'patrol', route: [[16, 12], [76, 12], [76, 35], [16, 35]] },
  { id: 'ring-south', model: 'leopard1', mode: 'patrol', route: [[76, 35], [16, 35], [16, 12], [76, 12]] },
  { id: 'field-patrol', model: 'pz4', mode: 'patrol', route: [[24, 18], [68, 18], [68, 30], [24, 30]] },
  { id: 'field-guard', model: 'tiger2', mode: 'guard', at: [46, 22], facing: Math.PI / 2 },
  { id: 'west-guard', model: 'tiger1', mode: 'guard', at: [22, 25], facing: Math.PI / 2 },
  { id: 'east-ambush', model: 'jagdpanther', mode: 'guard', at: [69, 29], facing: Math.PI, leash: 160 },
  // Россия
  { id: 'ru-patrol', model: 'is4', mode: 'patrol', route: [[84, 17], [98, 17], [98, 34], [84, 34]] },
  { id: 'ru-gate', model: 'isu152', mode: 'guard', at: [100, 26], facing: Math.PI, leash: 160 },
  { id: 'ru-rooms', model: 'obj268', mode: 'guard', at: [101, 32], facing: Math.PI, leash: 280 },
  { id: 'hunter', model: 'leopard2', mode: 'hunter', route: [[46, 12], [16, 12], [16, 35], [76, 35], [76, 12]] },
];

/**
 * Parking bays in the Motor Pool (tile coords), in a line along its north
 * wall either side of the gate road. Drive into a parked tank to take it; the
 * one you leave goes back to its own bay. `angle` is the way it faces (PI/2 = south).
 */
export const MOTOR_POOL = [
  { model: 'is7', x: 35, y: 48.2, angle: Math.PI / 2 },
  { model: 'hellcat', x: 38.8, y: 48.2, angle: Math.PI / 2 },
  { model: 'amx50', x: 42.6, y: 48.2, angle: Math.PI / 2 },
  { model: 'strv103', x: 48.8, y: 48.2, angle: Math.PI / 2 },
  { model: 'k9', x: 52.6, y: 48.2, angle: Math.PI / 2 },
  { model: 'fv4005', x: 56.6, y: 48.2, angle: Math.PI / 2 },
];

/** Where the tank starts (tile coords, inside the hub). */
export const SPAWN = { x: 45.5, y: 52, angle: -Math.PI / 2 };

export const SITE = {
  title: 'GARRISON',
  subtitle: 'drive · aim · breach',
  credit: {
    text: 'Background: CV90120 by Swadim, CC BY-SA 4.0',
    href: 'https://commons.wikimedia.org/wiki/File:CV90120.jpg',
  },
};
