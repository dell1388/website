/**
 * SITE CONTENT
 * ============
 * This is the ONE file you edit to add a new page to the world.
 *
 * Add a room object below and the world builder will:
 *   - clear the ground for it and stand broken walls round it
 *   - place a shootable target that navigates to `href`
 *   - add it to the minimap + objective list
 * then add a ROADS entry that reaches it (the walls open where a road meets them).
 *
 * Coordinates are in tiles (TILE = 40px of world space, 5 m); fractions are fine.
 * Rooms must not overlap each other or the river.
 *
 * Layout: a ruined city on the west bank of a river. South of the railway is the
 * REAR (Motor Pool, Field Notes, Friends, the Workshop), where nobody shoots at you.
 * North of it is the FRONT: streets, squares and gutted blocks with the game rooms
 * among them. Two bridges cross the river to Россия, with its own rooms and tanks.
 * The blocks between the streets fill themselves with ruins (world/city.js).
 */

export const MAP = { width: 120, height: 66 };

/** Tile row of the front line. South of it is the rear: enemies never fire there. */
export const FRONT_LINE = 41;

/**
 * The river, as a line of tile points down its middle, `w` tiles wide. It is the Russian
 * border: German crews keep west of it, Soviet ones east. It must only ever run downhill
 * (y growing), because the border is looked up by row. Hulls can't cross it; shells can.
 */
export const RIVER = { pts: [[80, -3], [79.6, 4], [81, 11], [81.6, 17], [80.4, 25], [81.6, 31], [86, 37], [95, 42.2], [106, 45.2], [123, 47]], w: 5.4 };

/** The railway along the front line: an embankment that stops hulls and shells, open at the crossings. */
export const RAILWAY = { pts: [[-2, 43.6], [14, 42.8], [30, 43.4], [46, 42.8], [62, 43.5], [76, 42.7], [87.2, 42.9]], w: 1.1 };

/**
 * Floor styles: 'wood' | 'stone' | 'grass' | 'dirt' | 'tile' | 'sand' | 'snow'.
 * `look` picks what stands in the room (world/city.js LOOKS): 'depot' | 'press' | 'church' | 'scrap' |
 * 'square' | 'station' | 'library' | 'hall' | 'fountain' | 'factory' | 'park'. Leave it out for a bare ruin.
 */
export const ROOMS = [
  {
    id: 'hub',
    name: 'The Motor Pool',
    blurb: 'Pick a road. Shoot the sign.',
    x: 30, y: 46, w: 30, h: 14, look: 'depot',
    floor: 'stone',
    accent: '#c98f4b',
    hub: true,
  },
  {
    id: 'armory',
    name: 'Word War 3',
    blurb: 'Type words to fire shells at an armoured column.',
    x: 4, y: 2.5, w: 15, h: 10, look: 'press',
    floor: 'wood',
    accent: '#b0533f',
    href: '/clockwords/',
  },
  {
    id: 'spire',
    name: 'Aetherfall',
    blurb: 'A duelling arena for wizards. Bind spells, or type them.',
    x: 60, y: 3, w: 15, h: 11, look: 'church',
    floor: 'tile',
    accent: '#7a6bd6',
    href: '/wizardgame/',
  },
  {
    id: 'yard',
    name: 'Vehicle Spotter',
    blurb: 'Name the vehicle in the photo. 32 vehicles, five eras.',
    x: 3, y: 21.5, w: 13, h: 13, look: 'scrap',
    floor: 'sand',
    accent: '#7d9b4e',
    href: '/vehicle-spotter/',
  },
  // --- Россия: a snowy square over the river, with a room for each Russian page
  {
    id: 'russia',
    name: 'Россия',
    blurb: 'The Russian section. Mind the heavies.',
    x: 88, y: 13.5, w: 20, h: 17, look: 'square',
    floor: 'snow',
    accent: '#c8102e',
    href: '/russian/',
  },
  {
    id: 'depot',
    name: 'Транссиб',
    blurb: 'Ride the Trans-Siberian and learn Russian words on the way.',
    x: 88, y: 2, w: 16, h: 8, look: 'station',
    floor: 'dirt',
    accent: '#c0503a',
    href: '/russian-vocab/',
  },
  {
    id: 'stories',
    name: 'Рассказы',
    blurb: 'Short stories in Russian.',
    x: 109, y: 10, w: 10, h: 11, look: 'library',
    floor: 'wood',
    accent: '#d9a441',
    href: '/russian/stories/',
  },
  {
    id: 'subjects',
    name: '83 субъекта',
    blurb: 'Name all 83 federal subjects of Russia.',
    x: 106, y: 32, w: 13, h: 9, look: 'hall',
    floor: 'tile',
    accent: '#1d4e89',
    href: '/russian/subjects/',
  },
  {
    id: 'nursery',
    name: 'Name Nursery',
    blurb: 'Two baby names. Tap the one you like more.',
    x: 36, y: 3, w: 16, h: 10, look: 'fountain',
    floor: 'tile',
    accent: '#d98bb0',
    href: '/baby-names/',
  },
  {
    id: 'workshop',
    name: 'The Workshop',
    blurb: 'Where the next thing gets built. Empty for now.',
    x: 97, y: 53, w: 14, h: 9, look: 'factory',
    floor: 'wood',
    accent: '#d3a03c',
    href: null,               // no href => target is a "locked" sign, cannot be shot open
    locked: 'UNDER CONSTRUCTION',
  },
  {
    id: 'friends',
    name: 'Friends & Allies',
    blurb: 'Sites I keep coming back to.',
    x: 72, y: 50, w: 17, h: 12, look: 'park',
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
    x: 4, y: 47, w: 14, h: 11, look: 'library',
    floor: 'stone',
    accent: '#8d7bb0',
    href: '/classic.html',
  },
];

/**
 * Streets, in tile coords: a line of points (bent smoothly through them), `w` tiles wide.
 * With `to`, painted arrows in that room's colour run along it towards the room.
 * `gate`: crosses the front line. `border`: crosses the river. `tram`: has tram rails.
 */
export const ROADS = [
  // --- the front
  { pts: [[45.5, 50], [45.5, 42.9], [44.6, 36.6], [45.8, 28.2], [44.2, 20], [44, 14.7]], w: 3.2, gate: true, tram: true },
  { pts: [[-1, 15], [9, 15.3], [18, 14.2], [30, 13], [36, 14.5], [44, 14.7], [54, 14.2], [62, 15.8], [70, 15.4], [75, 13]], w: 2.8 },
  { pts: [[18, 14.2], [18.8, 20], [17.6, 28], [18.4, 36.4], [16.4, 42.9], [15.4, 47.5], [14, 52.5]], w: 2.6, gate: true },
  { pts: [[17.6, 28], [26, 26.6], [35, 28.8], [45.8, 28.2], [56, 25.6], [64, 27], [72, 26], [80.4, 25.2], [89, 24.2], [93, 22.5]], w: 2.9, border: true, to: 'russia', from: 72 },
  { pts: [[18.4, 36.4], [27, 35.2], [36, 37], [44.6, 36.6], [56, 36], [66, 34.4], [74.6, 35]], w: 2.8 },
  { pts: [[75, 13], [74.4, 20], [73, 26.4], [74.8, 34], [73.4, 41], [70.6, 46.5], [70, 53.8]], w: 2.6, gate: true },
  { pts: [[26, 26.6], [28.6, 20], [30, 13]], w: 2.3 },
  { pts: [[56, 25.6], [59.4, 20.6], [62, 15.8]], w: 2.3 },
  { pts: [[35, 28.8], [32.6, 33], [36, 37]], w: 2.2 },
  { pts: [[56, 25.6], [59.4, 31], [57, 36]], w: 2.2 },
  // front rooms
  { pts: [[14, 15], [12.4, 10.6]], w: 2.6, to: 'armory' },
  { pts: [[44, 14.7], [44, 10.6]], w: 2.8, to: 'nursery' },
  { pts: [[67.5, 15.6], [67.5, 11]], w: 2.6, to: 'spire' },
  { pts: [[17.6, 27.4], [12.4, 28]], w: 2.6, to: 'yard' },
  // --- the rear
  { pts: [[31, 53], [23, 54], [14, 52.6]], w: 2.6, to: 'archive' },
  { pts: [[58.6, 53], [66, 54.4], [75, 56]], w: 2.6, to: 'friends' },
  { pts: [[86, 57], [92, 58.6], [100, 57.6]], w: 2.6, to: 'workshop' },
  // --- over the river
  { pts: [[75, 13], [81, 10.6], [86, 8.6], [92, 7]], w: 2.6, border: true, to: 'depot', from: 82 },
  { pts: [[98, 15], [97, 8.6]], w: 2.6, to: 'depot' },
  { pts: [[106, 21], [112, 16.6]], w: 2.6, to: 'stories' },
  { pts: [[103, 28.6], [109, 35.6]], w: 2.6, to: 'subjects' },
  { pts: [[90, 24], [90.4, 31.4], [97, 36.4], [108, 37]], w: 2.2 },
];

/** Open ground in the middle of the city: no ruins here, only craters and cover. [x, y, radius] in tiles. */
export const SQUARES = [[45.6, 23.6, 4.6], [24, 20.6, 3.6], [64.6, 30.8, 3]];

/** Places you can find your way by: { kind: 'silos' | 'house' | 'tower', at, name }. */
export const LANDMARKS = [
  { kind: 'silos', at: [27.5, 31.4], name: 'GRAIN ELEVATOR' },
  { kind: 'house', at: [67.6, 21.2], name: 'THE CORNER HOUSE' },
  { kind: 'tower', at: [52.4, 19.4], name: 'WATER TOWER' },
];

/** Fingerposts at the junctions: where they stand, and the rooms they point to. */
export const SIGNPOSTS = [
  { at: [50, 39.9], to: ['nursery', 'spire', 'armory'] },
  { at: [47.9, 30.6], to: ['yard', 'russia', 'nursery'] },
  { at: [42, 16.9], to: ['armory', 'spire'] },
  { at: [20.4, 17], to: ['armory', 'yard'] },
  { at: [20.2, 30.4], to: ['yard', 'armory'] },
  { at: [71.2, 28.6], to: ['russia', 'spire'] },
  { at: [72.6, 15.9], to: ['depot', 'spire'] },
  { at: [62.6, 50.6], to: ['friends', 'workshop'] },
  { at: [27.6, 50.9], to: ['archive'] },
];

/**
 * AI tanks (tile coords), models from content/tanks.js ENEMY_TANKS: Germans on
 * the front, Soviets in Россия. Neither side crosses the river.
 * They stay on the front and never fire south of FRONT_LINE.
 *   patrol: drives `route` on a loop, firing on the move; chases a sighting up to 900 px from home.
 *   guard:  holds `at`, turret sweeping; `facing` is radians (0 = east, PI/2 = south).
 *           Leaves its post only within `leash` px (default 280).
 *   hunter: drives `route` like a patrol, but chases you anywhere on the front.
 * Crews radio sightings to each other; see entities/enemy.js for the AI.
 */
export const ENEMIES = [
  { id: 'north-street', model: 'panther', mode: 'patrol', route: [[18, 14], [30, 13], [44, 14.5], [62, 15.5], [73.5, 19], [72.5, 26], [56, 25.5], [45.5, 28], [35, 28.5], [18, 28]] },
  { id: 'south-street', model: 'leopard1', mode: 'patrol', route: [[74, 33], [66, 34], [56, 35.5], [44, 36], [27, 35], [18, 35.5], [18, 20], [29, 19], [44, 14.5], [59, 20]] },
  { id: 'centre', model: 'pz4', mode: 'patrol', route: [[45, 32], [35, 28.5], [33, 33], [44, 36], [57, 35.5], [59, 31], [56, 25.5]] },
  { id: 'square', model: 'tiger2', mode: 'guard', at: [45, 22], facing: Math.PI / 2 },
  { id: 'west-corner', model: 'tiger1', mode: 'guard', at: [18, 23], facing: Math.PI / 2 },
  { id: 'east-ambush', model: 'jagdpanther', mode: 'guard', at: [73, 29.5], facing: Math.PI / 2, leash: 160 },
  // Россия
  { id: 'ru-patrol', model: 'is4', mode: 'patrol', route: [[90.5, 16], [105, 16], [105, 28], [90.5, 28]] },
  { id: 'ru-gate', model: 'isu152', mode: 'guard', at: [104, 24], facing: Math.PI, leash: 160 },
  { id: 'ru-rooms', model: 'obj268', mode: 'guard', at: [100, 35.6], facing: -Math.PI / 2, leash: 280 },
  { id: 'hunter', model: 'leopard2', mode: 'hunter', route: [[44, 14.5], [30, 13], [26, 26], [35, 28.5], [45, 32], [57, 35.5], [73.5, 34], [73.5, 20], [62, 15.5]] },
];

/**
 * Parking bays in the Motor Pool (tile coords), in a line along its north
 * wall either side of the gate road. Shoot a parked tank to take it; the
 * one you leave goes back to its own bay. `angle` is the way it faces (PI/2 = south).
 */
export const MOTOR_POOL = [
  { model: 'is7', x: 35, y: 48.2, angle: Math.PI / 2 },
  { model: 'hstvl', x: 38.8, y: 48.2, angle: Math.PI / 2 },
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
