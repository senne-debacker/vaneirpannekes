// Everything that looks knitted is knitted here, stitch by stitch: the letters,
// the trimmings, the pictures along the hem and the tree in tree.js. A picture is a
// small chart with one character per stitch, the way a knitting pattern is.

import { WOOL } from './palette.js';

/** A stitch is a little wider than it is tall, and its two halves hang from the outside in. The shader in scene.js uses the same numbers. */
export const TALL = 0.86, SLANT = 0.55, LEAN = 0.42;
const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

/** Add one stitch to a path; its cell has its top left corner at x, y. */
function stitch(path, x, y, w, grow = 0) {
  const h = w * TALL;
  for (const side of [-1, 1]) {
    path.addPath(LEAF[grow ? 1 : 0], new DOMMatrix([side * w, -SLANT * h, 0, h, x + w / 2, y + SLANT * h * 0.32]));
  }
}
// Half a stitch, in units of the cell: across runs from the middle to the side, down from top to bottom.
const LEAF = typeof Path2D === 'undefined' ? [] : [1, 1.16].map((k) => { const round = new Path2D(), p = new Path2D(); round.arc(0, 0, 1, 0, 7); p.addPath(round, new DOMMatrix([0.2 * k, 0, -LEAN * 0.31 * k, 0.6 * k, 0.26, 0.5])); return p; });

/**
 * Knit a chart onto a canvas. chart: rows of characters. wool: character ->
 * colour; anything else is left open. Every stitch sits in a little shadow, so
 * it stays readable on any ground.
 */
export function work(g, chart, wool, w, left = 0, top = 0, shadow = 'rgb(38 2 5 / .62)') {
  const paths = new Map(), under = new Path2D(), h = w * TALL;
  chart.forEach((row, y) => { for (let x = 0; x < row.length; x++) {
    const c = wool[row[x]];
    if (!c) continue;
    if (!paths.has(c)) paths.set(c, new Path2D());
    stitch(paths.get(c), left + x * w, top + y * h, w);
    if (shadow) stitch(under, left + x * w, top + y * h + w * 0.05, w, 1);
  } });
  if (shadow) { g.fillStyle = shadow; g.fill(under); }
  for (const [c, p] of paths) { g.fillStyle = c; g.fill(p); }
}

/** A chart as a canvas of its own. w: the width of a stitch in canvas pixels. */
export function piece(chart, wool, w, shadow) {
  const c = sheet((Math.max(...chart.map((r) => r.length)) + 0.3) * w, (chart.length + SLANT) * w * TALL);
  work(c.getContext('2d'), chart, wool, w, w * 0.15, SLANT * w * TALL * 0.5, shadow);
  return c;
}

// ---------------------------------------------------------------- letters

const FACE = "'Jersey 10'", UP = 11, DOWN = 3, DOT = 4;      // one dot of this typeface is one stitch
let ready;
const typeface = () => (ready ??= document.fonts.load(`${DOT * 56 / 3}px ${FACE}`, 'Vé?1').then((f) => f.length > 0, () => false));

let pen;
/** A line of text as a chart: x for a stitch, . for none. */
function letters(text) {
  pen ??= sheet(1, 1).getContext('2d', { willReadFrequently: true });
  const font = `${DOT * 56 / 3}px ${FACE}`, words = text.split(' ');
  pen.font = font;
  const at = [], H = (UP + DOWN) * DOT;
  let n = 0;
  for (const w of words) { at.push(n); n += Math.round(pen.measureText(w).width / DOT) + 4; }     // four stitches between words
  n = Math.max(1, n - 4);
  Object.assign(pen.canvas, { width: n * DOT, height: H });
  Object.assign(pen, { font, fillStyle: '#000', textBaseline: 'alphabetic' });
  words.forEach((w, i) => pen.fillText(w, at[i] * DOT, UP * DOT));
  const px = pen.getImageData(0, 0, n * DOT, H).data;
  return Array.from({ length: UP + DOWN }, (_, y) => Array.from({ length: n }, (_, x) => (px[((y * DOT + DOT / 2) * n * DOT + x * DOT + DOT / 2) * 4 + 3] > 110 ? 'x' : '.')).join(''));
}

/** Break text into lines of at most so many stitches: as few as it takes, and about as long as each other. */
function lines(text, most) {
  const words = text.split(' '), wide = (a, b) => letters(words.slice(a, b).join(' '))[0].length;
  const cut = (from, left) => {
    if (left === 1) return { worst: wide(from, words.length), ends: [words.length] };
    let best = null;
    for (let e = from + 1; e <= words.length - left + 1; e++) { const rest = cut(e, left - 1), worst = Math.max(wide(from, e), rest.worst); if (!best || worst < best.worst) best = { worst, ends: [e, ...rest.ends] }; }
    return best;
  };
  for (let n = 1; ; n++) {
    const { worst, ends } = cut(0, n);
    if (worst <= most || n === words.length) return ends.map((e, k) => words.slice(ends[k - 1] ?? 0, e).join(' '));
  }
}

/** Knit a word, cut to the stitches it needs. */
export function word(text, colour, { w = 14, most = 999 } = {}) {
  const parts = lines(text, most).map(letters), wide = Math.max(...parts.map((p) => p[0].length)), empty = (r) => !r.includes('x');
  const rows = parts.flatMap((p) => p.map((r) => '.'.repeat((wide - r.length) >> 1) + r));      // the lines centred under each other
  while (rows.length > 1 && empty(rows[0])) rows.shift();
  while (rows.length > 1 && empty(rows.at(-1))) rows.pop();
  return { canvas: piece(rows, { x: colour }, w), stitches: Math.max(...rows.map((r) => r.length)) };
}

/**
 * Turn a heading into a knitted one as soon as the letters are there. Without
 * them it just stays text. A long one is knitted twice, on one line and folded
 * for a phone; the stylesheet picks.
 */
export function knitted(el, text, { most = 66, colour = WOOL.cream } = {}) {
  el.textContent = text;
  typeface().then((ok) => {
    if (!ok) return;
    const made = [word(text, colour, { w: 16 })];
    if (made[0].stitches > most) made.push(word(text, colour, { w: 16, most }));
    el.setAttribute('aria-label', text); el.setAttribute('role', el.tagName[0] === 'H' ? 'heading' : 'text');
    el.classList.add('knitted');
    el.replaceChildren(...made.map(({ canvas, stitches }, i) => {
      canvas.setAttribute('aria-hidden', 'true'); canvas.style.setProperty('--n', stitches);
      if (made[1]) canvas.className = i ? 'folded' : 'straight';
      return canvas;
    }));
  });
  return el;
}

/** A year that can count up or down, knitted anew at every step. */
export function year(el, y, colour) {
  el.setAttribute('aria-label', y); el.setAttribute('role', 'text');
  let shown;
  const show = (n) => { if (n === shown) return; shown = n; const { canvas } = word(String(n), colour, { w: 18 }); el.classList.add('knitted'); el.replaceChildren(canvas); };
  el.textContent = y;
  typeface().then((ok) => { if (ok) show(shown ?? y); });
  return (n) => { if (el.classList.contains('knitted')) show(n); else { shown = n; el.textContent = n; } };
}

// ---------------------------------------------------------------- pictures

/** Mirror a quarter into a whole. */
const whole = (quarter) => { const half = quarter.map((r) => r + [...r].slice(0, -1).reverse().join('')); return [...half, ...half.slice(0, -1).reverse()]; };

// c cream, r red, g green, d dark green, y gold, b brown, n brown in the shade
export const CHARTS = {
  flake: whole(['.....c', '.c...c', '..c.cc', '...c.c', '..c.cc', 'cccccr']),
  bud: whole(['..c', '.c.', 'c.r']),
  heart: ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
  tree: ['.....y.....', '.....g.....', '....ggg....', '...ggcgg...', '....ggg....', '...ggggg...', '..gcggggg..', '...ggggg...', '..gggggcg..', '.ggcgggggg.', 'ggggggcgggg', '.....b.....', '.....b.....'],
  sapling: ['...y...', '...g...', '..ggg..', '.ggcgg.', '..ggg..', '.gcggg.', 'ggggcgg', '...b...'],
  deer: [
    'c..c....c..c.......',
    'c..cc..cc..c.......',
    '.cccc..cccc........',
    '....cccc...........',
    '.....bb............',
    '...bbbbb...........',
    '.bbbnbbbb..........',
    'rbbbbbbbb..........',
    '.....bbbb..........',
    '.....rrrr........c.',
    '.....bbbbbbbbbbbbb.',
    '.....bbbbbbbbbbbbb.',
    '......bbbbbbbbbbb..',
    '.....bb.bb...bb.bb.',
    '....bb..b.....b..b.',
    '...bb...b.....b..b.',
    '...c....c.....c..c.'],
  snowman: ['...ddddd...', '...ddddd...', '...drrrd...', '.ddddddddd.', '...ccccc...', '..ccncncc..', '..cccrccc..', '...ccccc...', '..rrrrrrr..', '.ccccccrcc.', 'ccccnccrccc', 'ccccccccccc', 'ccccncccccc', 'ccccccccccc', '.ccccccccc.'],
};
export const DYES = { c: WOOL.cream, r: WOOL.red, g: WOOL.green, d: WOOL.pine, y: WOOL.gold, b: WOOL.brown, n: WOOL.bark };

/** The band that runs along an edge, one repeat of it. */
export const TRIM = ['cccccccccccc', 'c.c.c.c.c.c.', '...r.....g..', '..rrr...ggg.', '...r.....g..', 'c.c.c.c.c.c.', 'cccccccccccc'];

// ---------------------------------------------------------------- the sweater: a chart for the whole screen

let strip;
/** The winter evening of the screensaver, as one chart whose ends fit together. */
export function evening() {
  if (strip) return strip;
  const row = ['tree', 'sapling', 'deer', 'sapling', 'tree', 'snowman', 'sapling'], wide = 99, tall = 19;
  const grid = Array.from({ length: tall }, (_, y) => Array.from({ length: wide }, (_, x) => (y > tall - 3 || (y === tall - 3 && (x * 7) % 11 < 4) ? 'c' : '.')));
  let left = 2;
  row.forEach((k, i) => { const m = CHARTS[k]; m.forEach((r, y) => [...r].forEach((c, x) => { if (c !== '.') grid[tall - 2 - m.length + y][left + x] = c; })); left += m[0].length + (i < 5 ? 4 : 3); });
  return (strip = grid.map((r) => r.join('')));
}

const LOOKS = {
  /** First and last screens: a winter evening along the hem. */
  home(put, cols, rows, taken) {
    if (!taken) { quiet(put, cols, rows); return; }      // the page scrolls: words would pass over the pictures
    // Nobody stands behind a button: what doesn't fit makes way for something smaller, or for nothing.
    const free = (x, m) => { const y = rows - 2 - m.length; return !taken.some((t) => x < t.right && x + m[0].length > t.left && y < t.bottom && y + m.length > t.top); };
    const row = ['tree', 'sapling', 'deer', 'sapling', 'tree', 'snowman', 'sapling'], gap = 3;
    for (let x = 2, i = 0; x < cols - 6;) {
      const m = [row[i % row.length], 'tree', 'sapling'].map((k) => CHARTS[k]).find((m) => x + m[0].length < cols - 1 && free(x, m));
      if (!m) { x++; continue; }
      m.forEach((r, y) => [...r].forEach((c, k) => put(x + k, rows - 2 - m.length + y, c)));
      x += m[0].length + gap; i++;
    }
    for (let x = 0; x < cols; x++) { if (taken.some((t) => x < t.right && x + 1 > t.left && t.bottom > rows - 1 && t.top < rows)) continue; put(x, rows - 2, 'c'); put(x, rows - 1, 'c'); if ((x * 7) % 11 < 4) put(x, rows - 3, 'c'); }
  },
  /** Behind panels and photos: the same red on red, for whoever looks twice. */
  stage(put, cols, rows) { quiet(put, cols, rows); },
  secret(put, cols, rows) { quiet(put, cols, rows); },
  /** The screensaver. at: how many stitches the evening has moved along. */
  tv(put, cols, rows, at) {
    const m = evening();
    quiet(put, cols, rows - m.length - 1);
    for (let y = 0; y < m.length; y++) for (let x = 0; x < cols; x++) put(x, rows - m.length + y, m[y][(x + at) % m[y].length]);
  },
};
function quiet(put, cols, rows) {
  const { flake, bud } = CHARTS;
  for (let y = 3, j = 0; y < rows; y += 11, j++) for (let x = (j % 2 ? -1 : 9) - 3; x < cols; x += 20) {
    const m = j % 2 ? bud : flake, dx = j % 2 ? 3 : 0, dy = j % 2 ? 3 : 0;
    m.forEach((r, v) => [...r].forEach((c, u) => put(x + u + dx, y + v + dy, c === '.' ? c : 'q')));
  }
}
const rgba = (hex, a = 255) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), a];

/** One pixel per stitch: its colour, and nothing where the plain sweater shows. taken: places that are covered, in stitches; null for a page longer than the screen. */
export function pattern(look, cols, rows, taken) {
  const px = new Uint8Array(cols * rows * 4), dye = Object.fromEntries(Object.entries({ ...DYES, q: WOOL.tone }).map(([k, v]) => [k, rgba(v, k === 'q' ? 150 : 255)]));
  LOOKS[look]((x, y, c) => { if (dye[c] && x >= 0 && y >= 0 && x < cols && y < rows) px.set(dye[c], (y * cols + x) * 4); }, cols, rows, taken);
  return px;
}

/** Halfway from one chart to another. */
export function between(a, b, f) {
  const px = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i += 4) {
    const p = a[i + 3] * (1 - f), q = b[i + 3] * f;
    if (!(p + q)) continue;
    for (let k = 0; k < 3; k++) px[i + k] = Math.round((a[i + k] * p + b[i + k] * q) / (p + q));
    px[i + 3] = Math.round(p + q);
  }
  return px;
}

/** A plain swatch and the trimming, for the stylesheet. */
export function swatches() {
  const css = document.documentElement.style, w = 24, h = w * TALL;
  const tile = (chart, wool, ground) => {
    const c = sheet(chart[0].length * w, chart.length * h), g = c.getContext('2d');
    if (ground) { g.fillStyle = ground; g.fillRect(0, 0, c.width, c.height); }
    for (const dy of [-1, 0, 1]) work(g, chart, wool, w, 0, dy * chart.length * h, ground ? '' : undefined);   // so it joins up
    return `url(${c.toDataURL()})`;
  };
  css.setProperty('--wool', tile(['xx', 'xx'], { x: WOOL.ground }, WOOL.shade));
  css.setProperty('--felt', tile(['xx', 'xx'], { x: '#113f2e' }, '#0c3324'));
  css.setProperty('--cord', tile(['x'], { x: WOOL.gold }));
  css.setProperty('--trim', tile(TRIM.map((r) => r.replaceAll('.', 'x')), { ...DYES, x: '#113f2e' }, '#0c3324'));
}

/** What flies about when something goes right: a snowflake of small squares, 100 units wide around 0,0. */
export const FLAKE = CHARTS.flake.flatMap((r, y) => [...r].map((c, x) => (c === '.' ? '' : `M${(x - 5.5) * 9} ${(y - 5.5) * 9}h9v9h-9z`))).join('');
