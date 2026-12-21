// One colour per decade, on the dots of every line and in the light of the reveal,
// so a glance tells you the era. Nothing else in the game uses colour to mean something.
// Photos can be older than any song, so the first one is for everything before 1950.
export const ERAS = [
  { label: 'vóór 1950', hex: '#cfa071' },
  { label: 'jaren 50', hex: '#ff3d4f' },
  { label: 'jaren 60', hex: '#ff7a1c' },
  { label: 'jaren 70', hex: '#ffb400' },
  { label: 'jaren 80', hex: '#ff43b4' },
  { label: 'jaren 90', hex: '#a45cff' },
  { label: 'jaren 00', hex: '#3f7dff' },
  { label: 'jaren 10', hex: '#0fd0cb' },
  { label: 'jaren 20', hex: '#74e45c' },
];
/** A lighter and a deeper ink for each decade, for the grain to fade between. */
export const INKS = [
  ['#f0dcc0', '#7a4a2c'], ['#ff9a6b', '#c4127a'], ['#ffc400', '#f0303c'], ['#fbff2b', '#ff6a1c'], ['#ffb3d9', '#8a1fd6'],
  ['#e0b8ff', '#3b1fd0'], ['#6fd3ff', '#3a12b8'], ['#b4ffe4', '#0b6fd6'], ['#f2ff3d', '#0ba58d'],
];
export const CONFETTI = ['#ffffff', '#c8b4ff', '#3fe4ff', '#ff4fc0', '#fff21f'];
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
