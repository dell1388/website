/** Field map of a ruined city: ash and snow, brick and plaster, olive drab, one signal orange. Flat fills, thin ink lines. */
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
export const FLOORS = {
  stone: '#d2ccbc', wood: '#cdbd9d', grass: '#c3c4a6', dirt: '#cfc2a3',
  tile: '#d3cfc4', sand: '#d8cba8', snow: '#eceae3',
};

/** The city: winter ground, streets, and what the walls are built of. */
export const CITY = {
  ground: '#c0b9aa', ash: '#b6ae9f', snow: '#cdc7ba', scorch: '#a49b8c', east: '#e2e0d8',
  street: '#a8a193', kerb: '#8b8374', cobble: 'rgba(60,54,44,0.075)',
  water: '#6f8a96', deep: '#607c89', ice: '#dfe4e3', bank: '#a59b87',
  inside: '#81786a', insideDark: '#665e52', char: '#3b362e', steel: '#6f6f68', rust: '#8a4f34',
};

/** Wall tones: [face, light, dark]. Brick, dark brick, ochre plaster, pale stone, concrete, timber. */
export const TONES = [
  ['#a3604a', '#b87560', '#7a4433'],
  ['#87513f', '#9b6552', '#633829'],
  ['#c39d66', '#d3b382', '#94734a'],
  ['#cfc6b0', '#ded8c6', '#a1977f'],
  ['#949085', '#a8a499', '#6e6a60'],
  ['#826648', '#967a5a', '#5f4931'],
];

export const FONT = {
  head: '"Saira Stencil One", "Oswald", "Arial Narrow", sans-serif',
  label: '"Oswald", "Arial Narrow", sans-serif',
  body: '"IBM Plex Mono", ui-monospace, monospace',
};
