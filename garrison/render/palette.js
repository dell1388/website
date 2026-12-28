/** Field map: khaki map paper, olive drab, one signal orange. Flat fills, thin ink lines. */
export const P = {
  ink: '#262a1d',
  inkSoft: '#5a5e4b',
  cream: '#efe9d6',      // map paper (light)
  creamDark: '#d9d1b7',
  wood: '#8a8a5c',       // crate / khaki-olive
  woodLight: '#a9a57a',
  woodDark: '#4a4f35',
  gold: '#d9a441',
  red: '#c8532d',        // signal orange
  green: '#5f6b3c',      // olive drab
  greenDark: '#3e4728',
  sky: '#8fb3b8',
  purple: '#8f89ad',
  shadow: 'rgba(38,42,29,0.18)',
};

/** Floor tints by room style; all flat, told apart only by a shade. */
export const FLOORS = [
  { base: '#dcd6c2' },   // stone
  { base: '#d7cfb2' },   // wood
  { base: '#d0d2b1' },   // grass
  { base: '#d9cdab' },   // dirt
  { base: '#d5d2c6' },   // tile
  { base: '#e0d6b4' },   // sand
  { base: '#e8e8e0' },   // snow
];

export const WALL_C = {
  face: '#5c6640',       // wall seen from a room
  top: '#4a5233',        // solid ground between rooms
  edge: '#2c3122',       // the line where wall meets floor
  outside: '#3f4630',    // beyond the map
};

export const FONT = {
  head: '"Saira Stencil One", "Oswald", "Arial Narrow", sans-serif',
  label: '"Oswald", "Arial Narrow", sans-serif',
  body: '"IBM Plex Mono", ui-monospace, monospace',
};
