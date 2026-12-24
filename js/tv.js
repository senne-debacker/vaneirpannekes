// The screensaver: only the knitting, with the evening passing by, or with the
// photos over it. The buttons go away by themselves; a movement, a tap or a key
// brings them back.

import { h, icon } from './dom.js';
import { TALL, evening, piece, DYES } from './knit.js';
import { Scene } from './scene.js';
import { slides, some } from './slides.js';

// Bigger stitches than in the game: this is looked at from the sofa.
const stitch = () => Math.max(8, Math.round(Math.min(innerWidth / 84, innerHeight / 42) * 2) / 2);
const PACE = 3;      // seconds for every stitch the evening moves, so nothing burns into the screen

const canvas = document.getElementById('scene'), scene = new Scene(canvas, stitch), still = matchMedia('(prefers-reduced-motion: reduce)');
scene.set('tv');

// ---------------------------------------------------------------- the buttons

const page = document.documentElement, whole = () => document.fullscreenElement ?? document.webkitFullscreenElement;
const can = document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? false;
async function toggle() {
  if (!can) return;
  try { await (whole() ? (document.exitFullscreen ?? document.webkitExitFullscreen).call(document) : (page.requestFullscreen ?? page.webkitRequestFullscreen).call(page)); } catch { /* not allowed here */ }
}
const size = h('button', { class: 'btn slim hot', type: 'button', hidden: !can, onclick: toggle });
const label = () => size.replaceChildren(icon(whole() ? 'small' : 'full'), whole() ? 'Kleiner scherm' : 'Volledig scherm');
const app = document.getElementById('app');
let stop = null;
const album = h('button', { class: 'btn slim', type: 'button', hidden: true, onclick: () => show(!stop) });
app.replaceChildren(h('header', { class: 'corner' }, h('a', { class: 'btn slim', href: '../' }, icon('prev'), 'Terug'), h('div', { class: 'both' }, album, size)));
label();

/** With the photos, or only the evening. The address remembers which. */
function show(on) {
  if (!on) { stop?.(); stop = null; } else stop ??= slides(app);
  album.replaceChildren(icon(on ? 'snow' : 'photos'), on ? 'Zonder foto’s' : 'Foto’s');
  history.replaceState(null, '', on ? '#fotos' : location.pathname);
}
some().then((yes) => { album.hidden = !yes; show(yes && location.hash === '#fotos'); });

let idle;
function wake(ms = 3500) {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.add('idle'), ms);
}
for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, () => wake());
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { label(); wake(1200); });
addEventListener('keydown', (e) => { if (e.key === 'f' && !e.metaKey && !e.ctrlKey) toggle(); });
document.addEventListener('dblclick', (e) => { if (!e.target.closest('.btn, .iconbtn')) toggle(); });
// After a click the space bar is for pausing, not for pressing that same button again.
addEventListener('click', (e) => { if (e.detail) document.activeElement?.blur(); });
wake(6000);

// The screen shouldn't go dark after a few minutes.
let lock;
async function stay() { if (lock || document.hidden) return; try { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } catch { /* low battery, or not supported */ } }
document.addEventListener('visibilitychange', stay);
stay();

// ---------------------------------------------------------------- frame by frame

let then = performance.now(), time = 0, plain;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - then) / 1000);
  then = now;
  if (!still.matches) time += dt;
  if (!scene.gl) { (plain ??= simple())(dt); return; }
  scene.pass(time / PACE % evening()[0].length);
  // the light wanders slowly
  scene.draw(dt, [0, 0, 0], { x: innerWidth * (0.5 + 0.3 * Math.sin(time / 19)), y: innerHeight * (0.42 + 0.14 * Math.sin(time / 13)), size: innerHeight * 0.7 });
}
requestAnimationFrame(frame);

/** For a browser without WebGL, as on some TVs: the same evening from ready-made pieces, a few steps a second. */
function simple() {
  const to = scene.canvas.cloneNode();       // a canvas that has tried WebGL can't be drawn on
  scene.canvas.replaceWith(to);
  const g = to.getContext('2d'), m = evening(), flakes = Array.from({ length: 90 }, () => [Math.random(), Math.random() * 99, 0.5 + Math.random() * 0.7]);
  let w, land, dot, wait = 0;
  return (dt) => {
    if ((wait -= dt) > 0 && w === stitch() && to.width === innerWidth && to.height === innerHeight) return;
    wait = 0.25;
    if (w !== stitch()) { w = stitch(); land = piece(m, DYES, w); dot = piece(['x'], { x: DYES.c }, w); page.style.setProperty('--gauge', `${w * 2}px`); }
    const wide = Math.ceil(innerWidth / w), rows = Math.floor(innerHeight / (w * TALL)) + 1, long = m[0].length;
    to.width = innerWidth; to.height = innerHeight;      // this also wipes it
    for (const [x, from, pace] of flakes) g.drawImage(dot, Math.floor(x * wide) * w, Math.floor((from + time * pace) % rows) * w * TALL);
    for (let x = -(Math.floor(time / PACE) % long); x < wide; x += long) g.drawImage(land, x * w, (rows - m.length) * w * TALL);
  };
}
