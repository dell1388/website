/**
 * SITE CONTENT
 * ============
 * This is the ONE file you edit to add a new page to the world.
 *
 * Add a room object below and the world builder will:
 *   - carve the room out of the map
 *   - dig a corridor from the hub to it
 *   - place a shootable target that navigates to `href`
 *   - add it to the minimap + objective list
 *
 * Tile coordinates are in tiles (TILE = 40px of world space).
 * Rooms must not overlap and should stay >= 2 tiles from the map edge.
 */

export const MAP = { width: 84, height: 60 };

/** Floor styles: 'wood' | 'stone' | 'grass' | 'dirt' | 'tile' | 'sand' */
export const ROOMS = [
  {
    id: 'hub',
    name: 'The Motor Pool',
    blurb: 'Pick a road. Shoot the sign.',
    x: 35, y: 24, w: 14, h: 12,
    floor: 'stone',
    accent: '#c98f4b',
    hub: true,
  },
  {
    id: 'armory',
    name: 'Word War 3',
    blurb: 'Type words to fire shells at an armoured column.',
    x: 9, y: 5, w: 17, h: 12,
    floor: 'wood',
    accent: '#b0533f',
    href: '/clockwords/',
    corridor: { order: 'h' },
  },
  {
    id: 'spire',
    name: 'Aetherfall',
    blurb: 'A duelling arena for wizards. Bind spells, or type them.',
    x: 58, y: 5, w: 17, h: 12,
    floor: 'tile',
    accent: '#7a6bd6',
    href: '/wizardgame/',
    corridor: { order: 'h' },
  },
  {
    id: 'yard',
    name: 'Vehicle Spotter',
    blurb: 'Name the vehicle in the photo. 32 vehicles, five eras.',
    x: 8, y: 40, w: 18, h: 14,
    floor: 'sand',
    accent: '#7d9b4e',
    href: '/vehicle-spotter/',
    corridor: { order: 'h' },
  },
  {
    id: 'depot',
    name: 'Транссиб',
    blurb: 'Ride the Trans-Siberian and learn Russian words on the way.',
    x: 60, y: 24, w: 16, h: 11,
    floor: 'dirt',
    accent: '#c0503a',
    href: '/russian-vocab/',
    corridor: { order: 'h' },
  },
  {
    id: 'nursery',
    name: 'Name Nursery',
    blurb: 'Two baby names. Tap the one you like more.',
    x: 9, y: 24, w: 16, h: 11,
    floor: 'tile',
    accent: '#d98bb0',
    href: '/baby-names/',
    corridor: { order: 'h' },
  },
  {
    id: 'workshop',
    name: 'The Workshop',
    blurb: 'Where the next thing gets built. Empty for now.',
    x: 59, y: 40, w: 17, h: 14,
    floor: 'wood',
    accent: '#d3a03c',
    href: null,               // no href => target is a "locked" sign, cannot be shot open
    locked: 'UNDER CONSTRUCTION',
    corridor: { order: 'h' },
  },
  {
    id: 'friends',
    name: 'Friends & Allies',
    blurb: 'Sites I keep coming back to.',
    x: 34, y: 3, w: 16, h: 12,
    floor: 'grass',
    accent: '#e8b44a',
    href: '/friends/',
    corridor: { order: 'v' },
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
    x: 36, y: 46, w: 13, h: 11,
    floor: 'stone',
    accent: '#8d7bb0',
    href: '/classic.html',
    corridor: { order: 'v' },
  },
];

/**
 * AI tanks (tile coords), German models from content/tanks.js ENEMY_TANKS.
 * They never enter or fire into the hub.
 *   patrol: drives `route` on a loop, firing on the move.
 *   guard:  holds `at`, turret sweeping; `facing` is radians (0 = east, PI/2 = south).
 */
export const ENEMIES = [
  { id: 'yard-patrol', model: 'panther', mode: 'patrol', route: [[11, 43], [22, 43], [22, 50], [11, 50]] },
  { id: 'spire-patrol', model: 'leopard1', mode: 'patrol', route: [[72, 14], [61, 14], [61, 8], [72, 8]] },
  { id: 'armory-guard', model: 'tiger2', mode: 'guard', at: [11, 7], facing: Math.PI / 4 },
];

/**
 * Parking bays in the Motor Pool (tile coords). Drive into a parked tank to
 * take it; the one you leave goes back to its own bay. `angle` is the way it
 * faces (PI/2 = south).
 */
export const MOTOR_POOL = [
  { model: 'is7', x: 37, y: 26.2, angle: Math.PI / 2 },
  { model: 'hellcat', x: 39.4, y: 26.2, angle: Math.PI / 2 },
  { model: 'amx50', x: 45, y: 26.2, angle: Math.PI / 2 },
  { model: 'strv103', x: 47.4, y: 26.2, angle: Math.PI / 2 },
  { model: 'k9', x: 37.4, y: 33.8, angle: -Math.PI / 2 },
];

/** Where the tank starts (tile coords, inside the hub). */
export const SPAWN = { x: 42, y: 32, angle: -Math.PI / 2 };

export const SITE = {
  title: 'GARRISON',
  subtitle: 'drive · aim · breach',
  credit: {
    text: 'Background: CV90120 by Swadim, CC BY-SA 4.0',
    href: 'https://commons.wikimedia.org/wiki/File:CV90120.jpg',
  },
};
