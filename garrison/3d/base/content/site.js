/**
 * SITE CONTENT
 * ============
 * This is the ONE file you edit to add a new page to the world.
 *
 * Add a room object below and the world builder will:
 *   - clear the ground for it and stand broken walls round it
 *   - paint a pad in it that opens `href` once a tank has stood on it for three seconds
 *   - add it to the minimap + objective list
 * then add a ROADS entry that reaches it (the walls open where a road meets them).
 *
 * Coordinates are in tiles (TILE = 40px of world space, 5 m) counted from the city's
 * north-west corner; fractions are fine, and ground north of the city has a negative y.
 * (The bottom of this file moves everything to its place on the whole map.)
 * Rooms must not overlap each other or the river.
 *
 * Layout: a ruined city on the west bank of a river. In the south is the REAR (Motor
 * Pool, Field Notes, Friends, Geography, the Workshop), where nobody shoots at you. North of the
 * railway is the FRONT: streets, squares and gutted blocks with the game rooms among
 * them. The OUTSKIRTS lie between the two, wide enough that neither can see into the other. Two bridges cross the river to Россия, with its own rooms and tanks.
 * The blocks between the streets fill themselves with ruins (world/city.js).
 *
 * Round the city lies open COUNTRY (world/wilds.js): the Fields to the north of it, and over
 * the river the Steppe and the Forest, where the tank destroyers shoot from far off. One page
 * opens out there: Garrison, the 3D game, from a pad in the boss's lair.
 */

/** The whole map, and where the city (120 x 81) sits on it. */
export const MAP = { width: 180, height: 120 };
export const CITY = { x: 0, y: 39, w: 120, h: 81 };

/**
 * Tile rows. Enemy crews live north of the railway. Chasing you, they come as far south as
 * CHASE_LINE; south of SAFE_LINE is the rear, and they don't fire at you there (unless you
 * hit one of them a moment ago).
 */
export const FRONT_LINE = CITY.y + 41;
export const CHASE_LINE = CITY.y + 49;
export const SAFE_LINE = CITY.y + 56;

/**
 * The river, as a line of tile points down its middle, `w` tiles wide. It is the Russian
 * border: German crews keep west of it, Soviet ones east. It must only ever run downhill
 * (y growing), because the border is looked up by row. Hulls can't cross it; shells can.
 * `north` and `south` carry it on through the country, from its two ends in the city.
 */
const river = { pts: [[80, -3], [79.6, 4], [81, 11], [81.6, 17], [80.4, 25], [81.6, 31], [86, 37], [95, 42.2], [106, 45.2], [123, 47]], w: 5.4,
  north: [[89, -43], [86.4, -32], [82, -21], [83.4, -11], [80, -3]], south: [[123, 47], [134, 48.2], [146, 50], [160, 50.6], [185, 53]] };

/** The railway along the front line. Nothing stops you driving or shooting across it, anywhere. */
const railway = { pts: [[-2, 43.6], [14, 42.8], [30, 43.4], [46, 42.8], [62, 43.5], [76, 42.7], [87.2, 42.9]], w: 1.1 };

/**
 * Floor styles: 'wood' | 'stone' | 'grass' | 'dirt' | 'tile' | 'sand' | 'snow'.
 * `look` picks what stands in the room (world/city.js LOOKS): 'depot' | 'press' | 'church' | 'scrap' |
 * 'square' | 'station' | 'library' | 'hall' | 'fountain' | 'factory' | 'park' | 'geography'. Leave it out for a bare ruin.
 * `later: true`, on a room and on the street to it (or on one pad), builds them after the city stands and clears their ground, so
 * that no ruin moves anywhere else (the tank destroyers' posts were picked by what stands round them).
 */
const rooms = [
  {
    id: 'hub',
    name: 'The Motor Pool',
    blurb: 'Pick a road. Park on a pad to go in.',
    x: 30, y: 61, w: 30, h: 14, look: 'depot',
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
    x: 97, y: 68, w: 14, h: 9, look: 'factory',
    floor: 'wood',
    accent: '#d3a03c',
    href: null,               // no href => the pad is boarded over and opens nothing
    locked: 'UNDER CONSTRUCTION',
  },
  {
    id: 'friends',
    name: 'Friends & Allies',
    blurb: 'Sites I keep coming back to.',
    x: 72, y: 65, w: 17, h: 12, look: 'park',
    floor: 'grass',
    accent: '#e8b44a',
    // Several pads instead of one: each shows the friend's logo and
    // opens their site. dx/dy are tile offsets from the room centre.
    targets: [
      { id: 'ryan', label: 'Ryan Moffitt', blurb: 'sintfoap.xyz', href: 'https://sintfoap.xyz',
        logo: '/garrison/3d/base/logos/ryan-moffitt.svg', accent: '#d6ae5e', dx: -5, dy: 0.5 },
      { id: 'josh', label: 'Josh Hammer', blurb: 'joshammer.com', href: 'https://joshammer.com',
        logo: '/garrison/3d/base/logos/josh-hammer.png', accent: '#40e0d0', dx: 0, dy: -0.5 },
      { id: 'rhys', label: 'Rhys Fuller', blurb: 'rhysfuller.com', href: 'https://rhysfuller.com',
        logo: '/garrison/3d/base/logos/rhys-fuller.png', accent: '#46beff', dx: 5, dy: 0.5 },
    ],
  },
  {
    id: 'archive',
    name: 'Field Notes',
    blurb: 'Notes, credits and the old plain-text front page.',
    x: 4, y: 62, w: 14, h: 11, look: 'library',
    floor: 'stone',
    accent: '#8d7bb0',
    href: '/classic.html',
  },
  {
    // One pad per geography game. The room has space for three: put the next ones at dx -4 and 4.
    id: 'geography',
    name: 'Geography',
    blurb: 'Map games. Pick a pad.',
    x: 90, y: 57, w: 14, h: 9.5, look: 'geography',
    floor: 'tile',
    accent: '#4f7f8c',
    later: true,
    targets: [
      { id: 'cities', label: 'City Coverage', blurb: 'Type a city and watch its circle grow. Cover the world.',
        href: '/city-coverage/', accent: '#4f7f8c', dx: 0, dy: 0.4 },
    ],
  },
];

/**
 * Streets, in tile coords: a line of points (bent smoothly through them), `w` tiles wide.
 * With `to`, painted arrows in that room's colour run along it towards the room.
 * `gate`: runs from the rear through the outskirts to the front (it bends on the way, so nobody can shoot straight down it). `border`: crosses the river. `tram`: has tram rails.
 */
const roads = [
  // --- the front
  { pts: [[45.5, 65], [45.5, 58.6], [42.6, 53.4], [47.8, 47.8], [45.5, 42.9], [44.6, 36.6], [45.8, 28.2], [44.2, 20], [44, 14.7]], w: 3.2, gate: true, tram: true },
  { pts: [[-1, 15], [9, 15.3], [18, 14.2], [30, 13], [36, 14.5], [44, 14.7], [54, 14.2], [62, 15.8], [70, 15.4], [75, 13]], w: 2.8 },
  { pts: [[18, 14.2], [18.8, 20], [17.6, 28], [18.4, 36.4], [16.4, 42.9], [19.6, 48], [13.8, 54], [16, 59.4], [14, 67.5]], w: 2.6, gate: true },
  { pts: [[17.6, 28], [26, 26.6], [35, 28.8], [45.8, 28.2], [56, 25.6], [64, 27], [72, 26], [80.4, 25.2], [89, 24.2], [93, 22.5]], w: 2.9, border: true, to: 'russia', from: 72 },
  { pts: [[18.4, 36.4], [27, 35.2], [36, 37], [44.6, 36.6], [56, 36], [66, 34.4], [74.6, 35]], w: 2.8 },
  { pts: [[75, 13], [74.4, 20], [73, 26.4], [74.8, 34], [73.4, 41], [70.4, 45.6], [75.8, 51], [69.4, 57], [71, 62], [70, 68.8]], w: 2.6, gate: true },
  { pts: [[26, 26.6], [28.6, 20], [30, 13]], w: 2.3 },
  { pts: [[56, 25.6], [59.4, 20.6], [62, 15.8]], w: 2.3 },
  { pts: [[35, 28.8], [32.6, 33], [36, 37]], w: 2.2 },
  { pts: [[56, 25.6], [59.4, 31], [57, 36]], w: 2.2 },
  // across the outskirts
  { pts: [[18.6, 49], [30, 50.6], [46.4, 49.4], [60, 51], [74.6, 49.6]], w: 2.3 },
  // front rooms
  { pts: [[14, 15], [12.4, 10.6]], w: 2.6, to: 'armory' },
  { pts: [[44, 14.7], [44, 10.6]], w: 2.8, to: 'nursery' },
  { pts: [[67.5, 15.6], [67.5, 11]], w: 2.6, to: 'spire' },
  { pts: [[17.6, 27.4], [12.4, 28]], w: 2.6, to: 'yard' },
  // --- the rear
  { pts: [[31, 68], [23, 69], [14, 67.6]], w: 2.6, to: 'archive' },
  { pts: [[58.6, 68], [66, 69.4], [75, 71]], w: 2.6, to: 'friends' },
  { pts: [[86, 72], [92, 73.6], [100, 72.6]], w: 2.6, to: 'workshop' },
  { pts: [[91.6, 73.4], [92.4, 70], [95.6, 67.6], [97, 63.6]], w: 2.6, to: 'geography', later: true },
  // --- over the river
  { pts: [[75, 13], [81, 10.6], [86, 8.6], [92, 7]], w: 2.6, border: true, to: 'depot', from: 82 },
  { pts: [[98, 15], [97, 8.6]], w: 2.6, to: 'depot' },
  { pts: [[106, 21], [112, 16.6]], w: 2.6, to: 'stories' },
  { pts: [[103, 28.6], [109, 35.6]], w: 2.6, to: 'subjects' },
  { pts: [[90, 24], [90.4, 31.4], [97, 36.4], [108, 37]], w: 2.2 },
];

/** Dirt tracks through the country, as ROADS. Where one starts inside the city, whatever stood in its way is gone. */
const tracks = [
  { pts: [[30, 13], [27.4, 6], [28.6, -3], [24, -14.6], [19, -25], [23, -34], [21, -43]], w: 2.4 },
  { pts: [[56, 14.6], [56.4, 6], [55, -4], [58, -15.4], [52, -26], [56, -35], [54, -43]], w: 2.4 },
  { pts: [[-2, -13], [10, -15.6], [24, -14.6], [40, -18], [58, -15.4], [71, -18.6], [82.4, -17.6], [95, -19], [109, -15.6], [130, -20], [150, -15], [166, -19], [183, -17]], w: 2.5, border: true },
  { pts: [[100, 26], [109, 26.6], [118, 25.4], [129, 28], [141, 25.4], [154, 30], [168, 26.4], [183, 29]], w: 2.5 },
  { pts: [[106.3, 21], [106.4, 6], [108.4, -4], [109, -15.6], [104, -26], [108, -43]], w: 2.3 },
  { pts: [[75.6, 51], [88, 52.6], [101, 53.4], [114, 54.2], [127, 55.6], [137.4, 54.6], [139.6, 48.9], [141, 42], [138, 34], [141, 25.4], [147, 13], [142, 2], [133, -8], [130, -20], [136, -30], [133, -43]], w: 2.4, border: true },
  { pts: [[127, 55.6], [131, 64], [126, 72.4], [134, 78], [140, 84]], w: 2.2 },
  { pts: [[137.4, 54.6], [150, 60], [164, 58], [183, 63]], w: 2.2 },
  { pts: [[154, 30], [160, 39], [156, 45.4]], w: 2 },
  { pts: [[158.6, 36.6], [162.4, 35.2], [166, 34]], w: 2 },
  { pts: [[150, -15], [160, -4], [158, 10], [154, 30]], w: 2.1 },
];

/** What the country round the city is like: the first box a point is in. [x, y, w, h] in tiles. */
const country = [
  { id: 'forest', name: 'The Forest', blurb: 'long shots: go from cover to cover', box: [120, -8, 62, 60] },
  { id: 'steppe', name: 'The Steppe', blurb: 'snow, a few cabins and a lot of sky', box: [80, -43, 102, 44] },
  { id: 'fields', name: 'The Fields', blurb: 'low walls hide your hull, not your turret', box: [-2, -43, 84, 45] },
  { id: 'meadows', name: 'The Meadows', blurb: 'nobody shoots at you here, unless you just hit them', box: [120, 49, 62, 34] },
];

/**
 * The boss's lair, a clearing in the forest: where it is, and how wide (tiles). Built in world/wilds.js.
 * Its pad, behind the boss, opens Garrison. Garrison itself, which reads this file too, leaves that one out.
 */
const lair = {
  x: 166, y: 34, r: 6.4, name: 'The Lair', blurb: 'a Leopard 2A7+ lives here: go for its sides',
  pad: { id: 'garrison', label: 'Garrison', blurb: 'The whole map in 3D, from behind the turret.', href: '/garrison/', accent: '#c8532d', dx: 3.5, dy: 0 },
};

/** Open ground in the middle of the city: no ruins here, only craters and cover. [x, y, radius] in tiles. */
const squares = [[45.6, 23.6, 4.6], [24, 20.6, 3.6], [64.6, 30.8, 3]];

/** Places you can find your way by: { kind: 'silos' | 'house' | 'tower', at, name }. */
const landmarks = [
  { kind: 'silos', at: [27.5, 31.4], name: 'GRAIN ELEVATOR' },
  { kind: 'house', at: [67.6, 21.2], name: 'THE CORNER HOUSE' },
  { kind: 'tower', at: [52.4, 19.4], name: 'WATER TOWER' },
];

/** Fingerposts at the junctions: where they stand, and the rooms they point to. */
const signposts = [
  { at: [50, 39.9], to: ['nursery', 'spire', 'armory'] },
  { at: [47.9, 30.6], to: ['yard', 'russia', 'nursery'] },
  { at: [42, 16.9], to: ['armory', 'spire'] },
  { at: [20.4, 17], to: ['armory', 'yard'] },
  { at: [20.2, 30.4], to: ['yard', 'armory'] },
  { at: [71.2, 28.6], to: ['russia', 'spire'] },
  { at: [72.6, 15.9], to: ['depot', 'spire'] },
  { at: [49.6, 58.4], to: ['nursery', 'spire', 'yard'] },
  { at: [62.6, 65.6], to: ['friends', 'geography', 'workshop'] },
  { at: [27.6, 65.9], to: ['archive'] },
];

/**
 * Where the tank destroyers lie in wait: [x, y, facing]. A crew keeps to one for as long as it lives and
 * comes back at another on its list, so no two lists share a post. Each was picked by measuring: a clear
 * view of 700 px or more, and a wall close behind or beside it. Moved a street or a room?
 * Drive past them and look again.
 */
const SNIPER_POSTS = {
  west: [[24.9, 14.2, -0.17], [17.1, 40.1, -1.57], [33.4, 36.9, 0], [42.4, 12.9, 1.4]],
  east: [[54.4, 15.1, 0], [73.4, 23.9, 2.79], [57.6, 28.8, -0.35], [67.7, 33.2, 2.97]],
  north: [[86.3, 7.2, 2.27], [106, 23.3, Math.PI], [100.8, 15, 2.44], [86.1, 25.5, Math.PI], [88.8, 14.3, 1.57]],
  south: [[92.4, 32.3, -2.44], [101.8, 37.6, -2.97], [106, 30.3, -2.79], [100, 28.5, -1.75], [91.8, 24.8, -2.62]],
};

/** The same in the country, where each is dug in: world/wilds.js throws up a bank of earth in front. */
const COUNTRY_POSTS = {
  fieldsWest: [[8, -30, 0.5], [33, -8, -0.6], [6, -8, -0.4]],
  fieldsEast: [[70, -30, 2.7], [68, -9, -2.9]],
  steppe: [[112, -28, 1.2], [128, -11, -2.6], [146, -24, 2.6], [90, -26, 0.6]],
  forestWest: [[124, 8, 0.2], [128, 20, 0.1], [126, 38, -0.4], [136, 44, -1.1], [134, -4, 1.0], [146, 18, 0.4], [150, -5, 1.6]],
  forestEast: [[176, 26, 3.1], [176, 10, 3], [168, -4, 2.3], [172, 44, -2.4], [160, 20, 2.6], [150, 44, -1.5]],
};

/**
 * Ground the ruins and the country are built round, kept as it was when they were laid out: [x, y] in the town, [x, y, facing] for a
 * dug-in post in the country. Changing these moves houses and trees all over the map; crews may move (below) without touching them.
 */
const clearings = { town: [[45, 22], [18, 23]], posts: Object.values(COUNTRY_POSTS).flat(), other: [...Object.values(SNIPER_POSTS).flat(), [41, -27], [lair.x, lair.y]] };

/** Posts dug later, for the heavies that left the town: picked where the country as it stands gives a view and room for a bank. */
const NEW_POSTS = { fieldsNorth: [[15, -24, 0.4], [29, -30, 1.95], [27, -20, 0]], fieldsMiddle: [[63, -24, 2.75], [51, -36, 1.2], [53, -12, 3.5]] };

/**
 * AI tanks (tile coords), models from content/tanks.js ENEMY_TANKS: Germans on
 * the front, Soviets in Россия. Neither side crosses the river.
 * They live on the front and never drive south of CHASE_LINE or fire south of SAFE_LINE.
 *   patrol: drives `route` on a loop, firing on the move; chases a sighting up to 900 px from home.
 *   guard:  holds `at`, turret sweeping; `facing` is radians (0 = east, PI/2 = south).
 *           Leaves its post only within `leash` px (default 280).
 *   sniper: tank destroyers, and in the town whatever lies in wait like one. `posts` are its firing positions, [x, y, facing]: at the edge of
 *           a street or square, with a long clear view and something behind it. It takes one and
 *           stays there, turning on the spot; destroyed, it comes back at another.
 * A tank you shoot at knows where you are from any distance, and so does every crew that can
 * see it: for a while patrols then come for you however far it takes them.
 * Crews radio sightings to each other; see entities/enemy.js for the AI.
 */
const enemies = [
  // the town: what a tank of the first tier can take on, and the Jagdtiger, which is too slow to follow one
  { id: 'north-street', model: 'pz4', mode: 'patrol', route: [[18, 14], [30, 13], [44, 14.5], [62, 15.5], [73.5, 19], [72.5, 26], [56, 25.5], [45.5, 28], [35, 28.5], [18, 28]] },
  { id: 'south-street', model: 'panther', mode: 'patrol', route: [[74, 33], [66, 34], [56, 35.5], [44, 36], [27, 35], [18, 35.5], [18, 20], [29, 19], [44, 14.5], [59, 20]] },
  { id: 'centre', model: 'pz4', mode: 'patrol', route: [[45, 32], [35, 28.5], [33, 33], [44, 36], [57, 35.5], [59, 31], [56, 25.5]] },
  { id: 'square', model: 'jagdtiger', mode: 'guard', at: [45, 22], facing: Math.PI / 2 },
  { id: 'west-corner', model: 'pz4', mode: 'guard', at: [18, 23], facing: Math.PI / 2 },
  { id: 'west-ambush', model: 'pz4', mode: 'sniper', posts: SNIPER_POSTS.west },
  { id: 'east-ambush', model: 'panther', mode: 'sniper', posts: SNIPER_POSTS.east.slice(0, 3) },
  // Россия
  { id: 'ru-patrol', model: 'is4', mode: 'patrol', route: [[90.5, 16], [105, 16], [105, 28], [90.5, 28]] },
  { id: 'ru-gate', model: 'isu152', mode: 'sniper', posts: SNIPER_POSTS.north },
  { id: 'ru-rooms', model: 'obj268', mode: 'sniper', posts: SNIPER_POSTS.south },
  // the country
  { id: 'fields-patrol', model: 'panther', mode: 'patrol', route: [[27.5, -5], [24, -14.5], [40, -18], [57.5, -15], [55, -5], [57.5, -15], [40, -18], [20, -24], [24, -14.5]] },
  { id: 'fields-farm', model: 'tiger1', mode: 'guard', at: [41, -27], facing: Math.PI / 2 },
  { id: 'fields-west', model: 'jagdpanther', mode: 'sniper', posts: COUNTRY_POSTS.fieldsWest, ai: { sight: 2100 } },
  { id: 'fields-east', model: 'jagdpanther', mode: 'sniper', posts: COUNTRY_POSTS.fieldsEast, ai: { sight: 2100 } },
  { id: 'fields-leopard', model: 'leopard1', mode: 'patrol', route: [[54, -35], [53, -23], [58, -16], [74, -18], [58, -16], [50, -16], [24, -15], [19, -25], [25, -35], [19, -25], [24, -15], [50, -16], [58, -16], [53, -23]] },
  { id: 'fields-mill', model: 'tiger1', mode: 'guard', at: [21, -12], facing: 0 },
  { id: 'fields-north', model: 'jagdpanther', mode: 'sniper', posts: NEW_POSTS.fieldsNorth, ai: { sight: 2100 } },
  { id: 'fields-middle', model: 'jagdpanther', mode: 'sniper', posts: NEW_POSTS.fieldsMiddle, ai: { sight: 2100 } },
  { id: 'steppe-patrol', model: 'is4', mode: 'patrol', route: [[95, -19], [109, -15.6], [130, -20], [150, -15], [130, -20], [109, -15.6]] },
  { id: 'steppe-268', model: 'obj268', mode: 'sniper', posts: COUNTRY_POSTS.steppe },
  { id: 'forest-west', model: 'isu152', mode: 'sniper', posts: COUNTRY_POSTS.forestWest, ai: { sight: 2550 } },
  { id: 'forest-east', model: 'obj268', mode: 'sniper', posts: COUNTRY_POSTS.forestEast, ai: { sight: 2550 } },
  { id: 'boss', model: 'leopard2', mode: 'guard', at: [lair.x, lair.y], facing: Math.PI, leash: 900 },
];

/**
 * Parking bays in the Motor Pool (tile coords), one to a nation, in a line along its north
 * wall either side of the gate road. In it stands the tank of that nation you drove last (garage.js).
 * Shoot a parked tank to take it. `angle` is the way it faces (PI/2 = south).
 */
const motorPool = [['USSR', 32.6], ['USA', 35.8], ['France', 39], ['Sweden', 42.2], ['Italy', 48.8], ['UK', 52.4], ['Germany', 56.2]]
  .map(([nation, x]) => ({ nation, x, y: 63.2, angle: Math.PI / 2 }));

/** Where the tank starts (tile coords, inside the hub). */
const spawn = { x: 45.5, y: 67, angle: -Math.PI / 2 };

export const SITE = {
  title: 'GARRISON',
  subtitle: 'drive · aim · park',
  credit: {
    text: 'Background: CV90120 by Swadim, CC BY-SA 4.0',
    href: 'https://commons.wikimedia.org/wiki/File:CV90120.jpg',
  },
};

/* ------------------------------------------------ from the city's corner to the whole map */
const put = (o) => ({ ...o, x: o.x + CITY.x, y: o.y + CITY.y });
const move = ([x, y, ...more]) => [x + CITY.x, y + CITY.y, ...more];
const line = (o) => ({ ...o, pts: o.pts.map(move) });

export const ROOMS = rooms.map(put);
export const ROADS = roads.map(line);
export const TRACKS = tracks.map(line);
export const RIVER = { ...line(river), north: river.north.map(move), south: river.south.map(move) };
export const RAILWAY = line(railway);
export const COUNTRY = country.map((c) => ({ ...c, box: move(c.box) }));
export const LAIR = put(lair);
export const SQUARES = squares.map(move);
export const LANDMARKS = landmarks.map((m) => ({ ...m, at: move(m.at) }));
export const SIGNPOSTS = signposts.map((m) => ({ ...m, at: move(m.at) }));
export const ENEMIES = enemies.map((e) => ({
  ...e, ...(e.at && { at: move(e.at) }), ...(e.route && { route: e.route.map(move) }), ...(e.posts && { posts: e.posts.map(move) }),
}));
export const CLEARINGS = Object.fromEntries(Object.entries(clearings).map(([k, v]) => [k, v.map(move)]));
export const DUG = Object.values(NEW_POSTS).flat().map(move);
export const MOTOR_POOL = motorPool.map(put);
export const SPAWN = put(spawn);
