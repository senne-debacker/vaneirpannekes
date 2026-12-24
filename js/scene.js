// The sweater the whole game is played on. It is one sheet of knitting: a chart
// says which stitches have a colour, snow falls through the rest a stitch at a
// time, and what matters on the page throws a warm light on it. A bass hit pulls a ripple through
// the wool. On the reveal the light takes the colour of the card's decade.

import { ERAS, WOOL, rgb } from './palette.js';
import { LEAN, SLANT, TALL, between, pattern, swatches } from './knit.js';

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
const RINGS = 4, BOXES = 10, vec = (hex) => `vec3(${rgb(hex).map((x) => x.toFixed(4)).join()})`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes, uFrom, uCell; uniform vec4 uCalm[${BOXES}]; uniform float uTime, uSnow, uLight, uSize, uEraMix;
uniform vec3 uEra; uniform vec2 uRing[${RINGS}]; uniform sampler2D uMap;
out vec4 o;

// Integer hash: no visible pattern, however large the screen.
float speck(uvec2 q){ q = q*1664525u+1013904223u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q>>16u; q.x += q.y*1664525u; q.y += q.x*1664525u; q ^= q>>16u; return float(q.x>>8u)/16777216.; }

// Whether a flake sits in this stitch, counting down from the top of its column.
float flake(float col, float row){ return step(1.-uSnow*.03, speck(uvec2(int(col)+7000, int(row)+90000))); }

void main(){
  vec2 at = vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y);
  vec2 q = (at-uFrom)/uRes.y; float r = length(q)+1e-4;
  for(int i=0;i<${RINGS};i++){ float d = (r-uRing[i].x)/.09; at -= q/r*uRing[i].y*exp(-d*d)*uCell.x*.75; }

  // two slanting halves make a stitch
  vec2 g = at/uCell;
  float col = floor(g.x), h = abs(fract(g.x)-.5)*2., y = g.y+h*${SLANT.toFixed(2)}-${(SLANT / 2).toFixed(2)}, row = floor(y), s = fract(y);
  vec2 e = vec2((h-.52+(s-.5)*${(LEAN * 1.0).toFixed(2)})/.42, (s-.5)/.6); float d = dot(e,e);
  float body = 1.-smoothstep(.5,1.02,d);
  float ply = .5+.5*sin((s*1.6+h*1.3)*9.4);               // the twist of the yarn

  vec3 wool = ${vec(WOOL.ground)}; float own = 0.;
  vec4 m = texelFetch(uMap, ivec2(col, row), 0);
  wool = mix(wool, m.rgb, m.a); own = m.a;

  float pace = .7+speck(uvec2(int(col)+7000,3u))*1.1, t = uTime*pace, n = floor(t), f = smoothstep(.55,1.,fract(t));
  // no snow behind words
  float open = 1.;
  for(int i=0;i<${BOXES};i++){ vec2 b = smoothstep(uCalm[i].xy-uCell, uCalm[i].xy, at)*(1.-smoothstep(uCalm[i].zw, uCalm[i].zw+uCell, at)); open *= 1.-b.x*b.y; }
  float snow = mix(flake(col,row-n), flake(col,row-n-1.), f)*(1.-step(.02,own))*open;
  wool = mix(wool, ${vec(WOOL.cream)}, snow*.8);

  float glow = uLight*exp(-max(r/uSize-.45,0.)*2.1);
  vec3 warm = mix(vec3(1.,.72,.42), uEra, uEraMix);
  vec3 c = wool*(.93+.11*ply)*mix(.5,1.,body);
  c *= .8+.26*smoothstep(1.25,.2,length((at/uRes-vec2(.5,.45))*vec2(1.1,1.2)));
  c += warm*glow*mix(.07,.3,uEraMix)*(.35+.65*body)*(.55+.45*ply);
  o = vec4(c+(speck(uvec2(gl_FragCoord.xy))-.5)*.02, 1.);
}`;

const LOOKS = {
  home: { snow: 1, light: 1, eraMix: 0 },       // first and last screens
  stage: { snow: 0.3, light: 0.5, eraMix: 0 },   // rooms, photos and setup
  secret: { snow: 0.45, light: 1, eraMix: 0 },  // a card is on the table
  tv: { snow: 1.1, light: 1.5, eraMix: 0 },     // the screensaver
};
const UNIFORMS = ['uRes', 'uFrom', 'uCell', 'uTime', 'uSnow', 'uLight', 'uSize', 'uEraMix', 'uEra', 'uRing', 'uMap', 'uCalm'];

/** How wide a stitch is on this screen, in pixels of the page. */
export const gauge = () => Math.round(Math.max(9, Math.min(15, innerWidth / 116)) * 2) / 2;

export class Scene {
  /** stitch: how wide a stitch is, when the page wants something else than the game. */
  constructor(canvas, stitch = gauge) {
    this.canvas = canvas; this.gauge = stitch; this.at = 0; this.part = 0;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    this.now = { ...LOOKS.home, x: 0.5, y: 0.5, size: 0.5 };
    this.to = { ...this.now };
    this.look = 'home'; this.era = 3; this.time = 40; this.scale = 1;
    this.rings = Array.from({ length: RINGS }, () => ({ r: 0, k: 0 })); this.slow = 0; this.rest = 0;
    swatches();
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!this.gl || !this.#build()) { this.gl = null; canvas.classList.add('flat'); return; }
    addEventListener('resize', () => { if (this.gl) { this.#size(); this.#chart(); } });
    this.#size(); this.#chart();
  }

  #build() {
    const gl = this.gl, prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return false; }
      gl.attachShader(prog, s);
    }
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(prog, n)]));
    return true;
  }

  #size() {
    // Small stitches need the pixels; past 3.2 million they only cost battery.
    const d = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (innerWidth * innerHeight))) * this.scale;
    document.documentElement.style.setProperty('--gauge', `${this.gauge() * 2}px`);
    this.canvas.width = Math.round(innerWidth * d);
    this.canvas.height = Math.round(innerHeight * d);
  }

  /** The chart for this screen. A stitch past the edge is plain, so one spare row and column will do. */
  #chart() {
    const gl = this.gl, w = this.gauge(), cols = Math.ceil(innerWidth / w) + 1, rows = Math.floor(innerHeight / (w * TALL)) + 1;
    if (this.look === 'tv') {
      const now = pattern('tv', cols, rows, this.at);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.part ? between(now, pattern('tv', cols, rows, this.at + 1), this.part) : now);
      return;
    }
    const taken = document.documentElement.scrollHeight > innerHeight + 4 ? null : [...document.querySelectorAll('.desk > *, .result, .over .line, .wait-in')]
      .map((e) => e.getBoundingClientRect()).filter((r) => r.width)
      .map((r) => ({ left: r.left / w - 1, right: r.right / w + 1, top: r.top / (w * TALL) - 1, bottom: r.bottom / (w * TALL) + 1 }));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, pattern(this.look, cols, rows, taken));
  }

  set(look) {
    Object.assign(this.to, LOOKS[look]);
    if (look === this.look && look !== 'home') return;
    this.look = look;
    if (!this.gl) return;
    this.#chart();
    // Once more when the page has settled: the knitted title arrives a moment later.
    clearTimeout(this.later);
    if (look === 'home') this.later = setTimeout(() => this.gl && this.#chart(), 500);
  }

  /** Let the evening of the screensaver pass by: so many stitches from where it began, one melting into the next. */
  pass(stitches) {
    const at = Math.floor(stitches), part = Math.max(0, (stitches - at - 0.8) / 0.2);
    if (!this.gl || (at === this.at && part === this.part)) return;
    this.at = at; this.part = part;
    this.#chart();
  }

  /** The light takes the colour of the decade; less of it if you missed. */
  reveal(era, strong) {
    this.era = era;
    Object.assign(this.to, { light: strong ? 1.5 : 0.6, eraMix: 1 });
  }

  /** lamp: where the light comes from, as {x, y, size} in pixels; null leaves it where it was. words: the boxes where it shouldn't snow. */
  draw(dt, levels, lamp, words = []) {
    const calm = this.still.matches, now = this.now, to = this.to, bass = calm ? 0 : levels[0];
    if (lamp) Object.assign(to, { x: lamp.x / innerWidth, y: lamp.y / innerHeight, size: lamp.size / innerHeight });
    if (lamp && !this.placed) { this.placed = true; now.x = to.x; now.y = to.y; now.size = to.size; }
    const ease = calm ? 1 : 1 - Math.exp(-dt * 4);
    for (const k in now) now[k] += (to[k] - now[k]) * ease;
    if (!calm) this.time = (this.time + dt * (0.9 + bass * 2.2)) % 40000;

    // A hit is bass that jumps well above what it has been doing.
    this.slow += (bass - this.slow) * Math.min(1, dt * 2.5); this.rest -= dt;
    if (bass > 0.22 && bass > this.slow * 1.25 && this.rest < 0) { const old = this.rings.reduce((a, b) => (a.k < b.k ? a : b)); old.r = now.size * 0.5; old.k = Math.min(1, bass * 1.2); this.rest = 0.3; }
    for (const ring of this.rings) { ring.r += dt * 0.9; ring.k *= Math.exp(-dt * 1.5); }
    if (!this.gl) return;
    this.#adapt(dt);
    if (!this.gl) return; // it just gave up on this machine

    const gl = this.gl, u = this.u, one = (n, v) => gl.uniform1f(u[n], v), W = this.canvas.width, H = this.canvas.height, w = this.gauge() * W / innerWidth;
    gl.viewport(0, 0, W, H);
    gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uFrom, now.x * W, now.y * H); gl.uniform2f(u.uCell, w, w * TALL);
    one('uTime', this.time); one('uSnow', now.snow); one('uLight', now.light); one('uSize', Math.max(0.1, now.size)); one('uEraMix', now.eraMix);
    gl.uniform3fv(u.uEra, rgb(ERAS[this.era].hex));
    gl.uniform2fv(u.uRing, this.rings.flatMap((g) => [g.r, g.k]));
    const k = W / innerWidth;
    gl.uniform4fv(u.uCalm, Array.from({ length: BOXES }, (_, i) => (words[i] ? [words[i].left, words[i].top, words[i].right, words[i].bottom].map((x) => x * k) : [0, 0, -99, -99])).flat());
    gl.uniform1i(u.uMap, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Trade sharpness for smoothness on slower machines. Some browsers cap every
   * page at 30 frames a second; there it would gain nothing, so a step that
   * doesn't help is taken back and that's the end of it.
   */
  #adapt(dt) {
    // A few very slow frames in a row: too much for this machine. Halve it, and
    // if even that is too much, make do with a plain piece of knitting.
    this.slowRun = dt > 0.09 && document.visibilityState === 'visible' ? (this.slowRun ?? 0) + 1 : 0;
    if (this.slowRun >= 3) {
      this.slowRun = 0; this.before = 0; this.sum = this.n = 0;
      if (this.scale > 0.3) { this.scale *= 0.5; this.#size(); } else this.#plain();
      return;
    }
    if (this.settled || dt > 0.09) return;
    this.sum = (this.sum ?? 0) + dt; this.n = (this.n ?? 0) + 1;
    if (this.n < 45) return;
    const mean = this.sum / this.n;
    this.sum = this.n = 0;
    if (this.before && mean > this.before * 0.85) { this.scale = this.was; this.settled = true; this.#size(); return; }
    this.before = 0;
    if (mean > 0.024 && this.scale > 0.4) { this.before = mean; this.was = this.scale; this.scale *= 0.7; this.#size(); }
  }

  /** Swap the canvas for one without WebGL, so the wool from the stylesheet shows. */
  #plain() {
    const flat = this.canvas.cloneNode();
    flat.width = flat.height = 1; flat.classList.add('flat');
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
    this.canvas.replaceWith(flat);
    this.canvas = flat;
  }
}
