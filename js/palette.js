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
/** The yarn: what the whole room is knitted from. */
export const WOOL = {
  ground: '#7c0a11', shade: '#4d0509', tone: '#a01a21',
  cream: '#fdf0d5', red: '#d8232a', green: '#1f7a4d', pine: '#0f4a33', gold: '#f3b53a', brown: '#b0733c', bark: '#3b1d10',
};
export const CONFETTI = [WOOL.cream, WOOL.gold, '#ff5a4e', '#3fae74', '#ffffff'];
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
