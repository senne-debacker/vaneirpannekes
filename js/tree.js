// What the big screen shows while a song plays: a knitted tree. Its lights follow
// the music, the low notes at the foot and the high ones at the top, so you can
// see that something is playing. It says nothing about the song.

import { h } from './dom.js';
import { TALL, piece } from './knit.js';
import { WOOL } from './palette.js';

const HALF = 14, PAD = 3;                                     // stitches from the trunk to the widest branch, and room for the glow
const STAR = ['...y...', '...y...', 'yyyyyyy', '.yyyyy.', '..yyy..', '.yy.yy.', '.y...y.'];
const TIERS = [[1, 5, 6], [3, 8, 7], [5, 11, 8], [7, HALF, 9]];  // how wide it starts and ends, and in how many rows
/** Every light: stitches from the middle, row, band of sound (0 is the bass), colour. */
const LIGHTS = [[0, 11, 6, 'y'], [-2, 17, 5, 'r'], [3, 18, 4, 'y'], [-5, 25, 3, 'y'], [0, 24, 4, 'r'], [5, 26, 3, 'r'], [-9, 34, 1, 'r'], [-3, 33, 2, 'y'], [3, 34, 0, 'r'], [9, 34, 1, 'y'], [0, 28, 2, 'y']];
const ON = { y: '#ffd76a', r: '#ff5148' }, OFF = { y: '#8f6a24', r: '#7e1a1c' };

/** The tree with its lights off, one character per stitch. */
function chart() {
  const row = (at) => Array.from({ length: HALF * 2 + 1 }, (_, i) => at(i - HALF)).join('');
  const rows = STAR.map((r) => row((x) => r[x + 3] ?? '.'));
  TIERS.forEach(([a, b, n], t) => { for (let y = 0; y < n; y++) {
    const wide = Math.round(a + (b - a) * y / (n - 1)), last = y === n - 1;
    rows.push(row((x) => (Math.abs(x) > wide ? '.' : last && (x + b) % 2 === 0 ? 'c' : t && y === 0 ? 'd' : 'g')));   // snow on the tips, shade under them
  } });
  for (let y = 0; y < 4; y++) rows.push(row((x) => (Math.abs(x) < 3 ? (x === 2 ? 'n' : 'b') : '.')));
  for (const [x, y, , c] of LIGHTS) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = [...rows[y + dy]]; r[x + dx + HALF] = c.toUpperCase(); rows[y + dy] = r.join(''); }
  const side = '.'.repeat(PAD), air = Array(PAD).fill('.'.repeat((HALF + PAD) * 2 + 1));
  return [...air, ...rows.map((r) => side + r + side), ...air.slice(0, 1)];
}
const CHART = chart();

export class Tree {
  constructor() {
    this.el = h('canvas', { class: 'tree', 'aria-hidden': 'true', width: 1, height: 1 });
    this.el.style.setProperty('--shape', (CHART[0].length / (CHART.length * TALL)).toFixed(3));
    this.now = new Float32Array(8); this.top = new Float32Array(8).fill(0.2); this.time = 0;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
  }

  /** Knit it at the size it is shown. */
  #fit() {
    const want = Math.round(this.el.clientHeight * Math.min(2, devicePixelRatio || 1));
    if (!want || Math.abs(want - this.el.height) < 3) return false;
    const w = this.w = want / (CHART.length * TALL), wool = { g: WOOL.green, d: WOOL.pine, c: WOOL.cream, y: WOOL.gold, b: WOOL.brown, n: WOOL.bark, Y: OFF.y, R: OFF.r };
    this.el.height = want; this.el.width = Math.round(CHART[0].length * w);
    this.dark = piece(CHART, wool, w);
    this.lit = Object.fromEntries(Object.entries(ON).map(([k, c]) => {
      const n = 11, side = Math.round(n * w), s = Object.assign(document.createElement('canvas'), { width: side, height: side }), g = s.getContext('2d');
      const glow = g.createRadialGradient(side / 2, side / 2, 0, side / 2, side / 2, side / 2);
      glow.addColorStop(0, `${c}aa`); glow.addColorStop(0.35, `${c}44`); glow.addColorStop(1, `${c}00`);
      g.fillStyle = glow; g.fillRect(0, 0, side, side);
      const plus = piece(['.x.', 'xxx', '.x.'], { x: c }, w, '');
      g.drawImage(plus, (side - plus.width) / 2, (side - plus.height) / 2);
      return [k, s];
    }));
    return true;
  }

  /** state: what the music is doing, in the words of audio.js. */
  draw(dt, levels, state) {
    if (!this.el.isConnected) return;
    let moved = this.#fit();
    if (!this.dark) return;
    this.time += dt;
    for (let b = 0; b < 8; b++) {
      // Every band against its own loudest moment, or only the bass would show.
      this.top[b] = Math.max(0.12, levels[b], this.top[b] * (1 - dt * 0.12));
      const want = state === 'playing' ? (this.calm.matches ? 0.7 : 0.12 + 0.88 * (levels[b] / this.top[b]) ** 1.8)
        : state === 'loading' ? Math.max(0, 1 - Math.abs((this.time * 7) % 9 - b)) : 0;
      const next = this.now[b] + (want - this.now[b]) * Math.min(1, dt * (want > this.now[b] ? 22 : 7));
      if (Math.abs(next - this.now[b]) > 0.003) { this.now[b] = next; moved = true; }
    }
    if (!moved) return;
    const g = this.el.getContext('2d'), w = this.w, h = w * TALL;
    g.globalAlpha = 1; g.clearRect(0, 0, this.el.width, this.el.height);
    g.drawImage(this.dark, 0, 0);
    const light = (x, y, c, on, size = 1) => { const s = this.lit[c], d = s.width * size; g.globalAlpha = Math.min(1, on); g.drawImage(s, (x + HALF + PAD + 0.65) * w - d / 2, (y + PAD + 0.78) * h - d / 2, d, d); };
    for (const [x, y, b, c] of LIGHTS) light(x, y, c, this.now[b]);
    g.globalCompositeOperation = 'lighter'; light(0, 2.8, 'y', this.now[7] * 0.55, 1.5); g.globalCompositeOperation = 'source-over';
  }
}
