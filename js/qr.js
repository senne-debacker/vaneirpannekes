// A small QR code writer, so nobody has to type a web address. Text goes in as
// bytes at error level M, in the smallest of versions 1 to 10 that fits.

const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];      // check bytes per block
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const LEVEL = 0;                                              // the format bits for level M

const raw = (v) => { let n = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; } return n; };
const room = (v) => Math.floor(raw(v) / 8) - ECC[v] * BLOCKS[v];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function checks(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((c, k) => c ^ (k ? mul(gen[k - 1], EXP[i]) : 0));
  const rest = new Uint8Array(n);
  for (const b of data) { const f = b ^ rest[0]; rest.copyWithin(0, 1); rest[n - 1] = 0; for (let k = 0; k < n; k++) rest[k] ^= mul(gen[k + 1], f); }
  return rest;
}

const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

/** @returns {boolean[][]} rows of modules, true for dark */
export function qr(text) {
  const bytes = new TextEncoder().encode(text);
  let v = 1;
  while (v <= 10 && room(v) < bytes.length + (v < 10 ? 2 : 3)) v++;
  if (v > 10) throw new Error('too long for a code');

  // the message: what kind, how long, the bytes, and filler
  const bits = [], push = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(4, 4); push(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, room(v) * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < room(v); pad ^= 0xec ^ 0x11) data.push(pad);

  // cut into blocks, add the check bytes, and weave them together
  const total = Math.floor(raw(v) / 8), n = BLOCKS[v], short = Math.floor(total / n) - ECC[v], longs = total % n, blocks = [];
  for (let i = 0, at = 0; i < n; i++) { const size = short + (i < n - longs ? 0 : 1), d = data.slice(at, at + size); at += size; blocks.push({ d, e: checks(d, ECC[v]) }); }
  const stream = [];
  for (let i = 0; i <= short; i++) for (const b of blocks) if (i < b.d.length) stream.push(b.d[i]);
  for (let i = 0; i < ECC[v]; i++) for (const b of blocks) stream.push(b.e[i]);

  // the fixed patterns
  const S = v * 4 + 17, grid = Array.from({ length: S }, () => Array(S).fill(false)), fixed = grid.map((r) => [...r]);
  const set = (x, y, on) => { grid[y][x] = !!on; fixed[y][x] = true; };
  for (let i = 0; i < S; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [S - 4, 3], [3, S - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
    if (x >= 0 && x < S && y >= 0 && y < S) set(x, y, d !== 2 && d !== 4);
  }
  if (v > 1) {
    const count = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (count * 2 - 2)) * 2, at = [6];
    for (let i = 0; i < count - 1; i++) at.splice(1, 0, S - 7 - i * step);
    at.forEach((cx, i) => at.forEach((cy, j) => {
      if ((!i && !j) || (!i && j === count - 1) || (i === count - 1 && !j)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1f25);
    const word = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const a = S - 11 + (i % 3), b = Math.floor(i / 3), on = (word >> i) & 1; set(a, b, on); set(b, a, on); }
  }
  const format = (mask) => {
    const d = (LEVEL << 3) | mask;
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
    const word = ((d << 10) | r) ^ 0x5412, bit = (i) => (word >> i) & 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(S - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, S - 15 + i, bit(i));
    set(8, S - 8, true);
  };
  format(0);

  // the message, zigzagging up and down from the right
  let at = 0;
  for (let right = S - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < S; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? S - 1 - k : k;
      if (!fixed[y][x] && at < stream.length * 8) { grid[y][x] = !!((stream[at >> 3] >> (7 - (at & 7))) & 1); at++; }
    }
  }

  // the mask that leaves the calmest picture
  const flip = (m) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (!fixed[y][x] && !MASKS[m](x, y)) grid[y][x] = !grid[y][x]; };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++) { flip(m); format(m); const p = penalty(grid); if (p < least) { least = p; best = m; } flip(m); }
  flip(best); format(best);
  return grid;
}

function penalty(g) {
  const S = g.length, lines = [...g, ...g.map((_, x) => g.map((r) => r[x]))].map((r) => r.map(Number).join(''));
  let p = 0, dark = 0;
  for (const l of lines) {
    for (const run of l.match(/0{5,}|1{5,}/g) ?? []) p += run.length - 2;
    p += 40 * ((`0000${l}0000`.match(/(?=10111010000|00001011101)/g) ?? []).length);
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    dark += g[y][x];
    if (x && y && g[y][x] === g[y - 1][x] && g[y][x] === g[y][x - 1] && g[y][x] === g[y - 1][x - 1]) p += 3;
  }
  return p + Math.floor(Math.abs(dark * 20 - S * S * 10) / (S * S)) * 10;
}

/** As one path, one unit per module, for an SVG. */
export function path(text) {
  const g = qr(text);
  return { size: g.length, d: g.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('') };
}

/** The code as a picture. */
export function qrCode(text, label = 'QR-code om mee te doen') {
  const { size, d } = path(text), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', `-3 -3 ${size + 6} ${size + 6}`); s.setAttribute('class', 'qr'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', label);
  s.setAttribute('shape-rendering', 'crispEdges');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d); s.append(p);
  return s;
}
