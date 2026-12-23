// What every screen shares: the canvas behind it, the sound, the clock, the
// connection, and small parts like the bar and the settings.

import { h, icon } from './dom.js';
import { Deck } from './audio.js';
import { Scene } from './scene.js';
import { FLAKE } from './knit.js';
import { CONFETTI } from './palette.js';
import { TEAMS } from './engine.js';

export const root = document.getElementById('app');
export const deck = new Deck();
export const scene = new Scene(document.getElementById('scene'));
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const list = (names) => new Intl.ListFormat('nl').format(names);
export const plural = (n, one, more) => `${n} ${n === 1 ? one : more}`;

/** The one place that knows what is going on. */
export const app = {
  songs: [], byId: new Map(),
  session: null, view: null, screen: null,
  deadline: 0,
  pictures: new Map(),    // on a phone: photo id -> {data, thumb}
  home: null,             // set by main.js, so other screens can go back
};

export const store = {
  read(key, or = null) { try { return JSON.parse(localStorage.getItem(`tijd-${key}`)) ?? or; } catch { return or; } },
  write(key, v) { try { localStorage.setItem(`tijd-${key}`, JSON.stringify(v)); } catch { /* full or blocked */ } },
};

// ---------------------------------------------------------------- screens

export function show(name, node, look) {
  app.screen?.close?.();
  app.screen = { name };
  document.body.dataset.screen = name;
  root.replaceChildren(node);
  scrollTo(0, 0);
  scene.set(look);
  return app.screen;
}

export function toast(text, action) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: 'toast', role: 'status' }, text, action && h('button', { type: 'button', onclick: () => { t.remove(); action[1](); } }, action[0]));
  document.body.append(t);
  setTimeout(() => t.remove(), action ? 8000 : 4200);
}

/** Ask before something that can't be undone. Resolves to true or false. Without `no` it only tells. */
export function ask(title, text, yes, no = 'Annuleren', name = 'check') {
  return new Promise((ok) => {
    const d = h('dialog', { class: 'ask', 'aria-labelledby': 'ask-title' }, h('h2', { id: 'ask-title' }, title), h('p', {}, text),
      h('div', { class: 'act' }, no && h('button', { class: 'btn', type: 'button', autofocus: true, onclick: () => d.close() }, no),
        h('button', { class: 'btn hot', type: 'button', onclick: () => d.close('yes') }, icon(name), yes)));
    d.addEventListener('close', () => { d.remove(); ok(d.returnValue === 'yes'); });
    document.body.append(d);
    d.showModal();
  });
}

export const soundControl = () => {
  const b = h('button', { class: 'iconbtn', type: 'button' });
  const r = h('input', { type: 'range', min: '0', max: '1', step: '0.05', 'aria-label': 'Volume' });
  const paint = () => { b.replaceChildren(icon(deck.volume ? 'sound' : 'mute')); b.setAttribute('aria-label', deck.volume ? 'Geluid uit' : 'Geluid aan'); r.value = String(deck.volume); r.style.setProperty('--v', `${deck.volume * 100}%`); };
  let before = deck.volume || 0.8;
  b.onclick = () => { if (deck.volume) { before = deck.volume; deck.setVolume(0); } else deck.setVolume(before); paint(); };
  r.oninput = () => { deck.setVolume(Number(r.value)); paint(); };
  paint();
  return h('div', { class: 'sound' }, b, r);
};

/** A field with its picture and its name inside. */
export const labelled = (input, name, text) => h('div', { class: 'say' }, input, h('label', { for: input.id }, text), icon(name), icon('check'));

/** Four digits are quicker typed over than corrected: a tap selects them all. The wait is for the browser, which puts its cursor there last. */
export function whole(input) {
  for (const t of ['focus', 'click']) input.addEventListener(t, () => setTimeout(() => input.setSelectionRange(0, 9)));
}

export const topbar = (back, middle, right) => h('header', { class: 'bar' },
  h('button', { class: 'btn slim leave', type: 'button', onclick: back[1] }, icon(back[2] ?? 'exit'), h('span', {}, back[0])), middle ?? h('span'), right ?? h('span'));

const MARKS = ['vinyl', 'cassette', 'radio', 'jukebox'];   // one per team; colour already means decade
export const teamMark = (k) => [icon(MARKS[k]), TEAMS[k]];

/** The time that is left, as a number and as a thread that gets shorter. Without a time limit both stay away. */
export function timer() {
  const num = h('p', { class: 'clock', role: 'timer' }), cord = h('div', { class: 'cord off', 'aria-hidden': 'true' }, h('i'));
  return { num, cord, tick() {
    const { phase, settings } = app.view, on = phase === 'play' && app.deadline > 0;
    const left = on ? Math.max(0, app.deadline - performance.now()) : null, text = on ? String(Math.ceil(left / 1000)) : '';
    if (on) cord.style.setProperty('--left', (left / (settings.seconds * 1000)).toFixed(4));
    if (num.textContent !== text) {
      num.textContent = text;
      cord.classList.toggle('off', !on);
      num.classList.toggle('low', on && left < 10000);
      if (left > 0 && left < 5500) deck.fx('tick');
    }
    return left;
  } };
}

// ---------------------------------------------------------------- who is who

export const sides = () => app.view.teams ?? app.view.players;
export const sideOf = (id) => (app.view.teams ? app.view.teams.find((t) => t.id === id || t.members.includes(id)) : app.view.players.find((p) => p.id === id));
export const nameOf = (id) => (app.view.players.find((p) => p.id === id) ?? sideOf(id))?.name ?? 'Iemand';

export function leave() {
  const s = app.session;
  Object.assign(app, { session: null, view: null, deadline: 0 });
  app.pictures.clear();
  deck.stop();
  awake(false);
  s?.leave();
}

// ---------------------------------------------------------------- keeping the screen on

let lock = null, wanted = false;
/** A phone that falls asleep drops out of the game, and a dark TV is no use to anyone. */
export async function awake(on) {
  wanted = on;
  if (!on) { lock?.release().catch(() => {}); lock = null; return; }
  if (lock || document.visibilityState !== 'visible') return;
  try { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } catch { /* low battery, or not supported */ }
}
document.addEventListener('visibilitychange', () => { if (wanted) awake(true); });

// ---------------------------------------------------------------- confetti

const bits = [], SPARKLE = new Path2D(FLAKE);
export function burst(el, n = 30, colours = CONFETTI) {
  if (!el || calm.matches) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = 70 + Math.random() * 330;
    bits.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 110, life: 0.7 + Math.random(), age: 0, c: colours[i % colours.length], size: 0.12 + Math.random() * 0.34, turn: a, spin: (Math.random() - 0.5) * 12 });
  }
}
export function drawSparks(dt) {
  const c = document.getElementById('sparks'), g = c.getContext('2d');
  if (!bits.length) { if (c.dataset.on) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); c.dataset.on = ''; } return; }
  const d = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(innerWidth * d) || c.height !== Math.round(innerHeight * d)) { c.width = Math.round(innerWidth * d); c.height = Math.round(innerHeight * d); }
  c.dataset.on = '1';
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i];
    b.age += dt;
    if (b.age > b.life) { bits.splice(i, 1); continue; }
    b.vy += 420 * dt; b.vx *= 1 - 1.4 * dt; b.vy *= 1 - 0.9 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.turn += b.spin * dt;
    const z = b.size * Math.min(1, (1 - b.age / b.life) * 2.5), q = Math.cos(b.turn) * z * d, w = Math.sin(b.turn) * z * d;
    g.setTransform(q, w, -w, q, b.x * d, b.y * d);
    g.fillStyle = b.c; g.fill(SPARKLE);
  }
}

// ---------------------------------------------------------------- the picture, frame by frame

// Where the light comes from: what this screen is about.
function spot() {
  const r = (root.querySelector('.tree, .bigphoto, .snap, .cover') ?? root.querySelector('h1, .result, .wait-in, .line'))?.getBoundingClientRect();
  return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.min(r.width, r.height) } : null;
}

// Where there are words straight on the wool, it doesn't snow.
const WORDS = 'h1, .lead, .safe, .wait p, .bar > :not(button), .none, .letters-page header, .album-body > .fine, .join > div, .line, .soon, .heard, .late, .now, .hosting .clock';
let words = [], lamp = null, look = 0;

let then = performance.now();
function frame(now) {
  requestAnimationFrame(frame);   // first, so one mistake below can't stop the picture for good
  const dt = Math.min(0.1, (now - then) / 1000);
  then = now;
  const levels = deck.measure();
  if (app.screen?.frame && app.view) app.screen.frame(dt, levels);
  if ((look -= dt) < 0) { look = 0.25; lamp = spot(); words = [...root.querySelectorAll(WORDS)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.bottom > 0 && r.top < innerHeight); }
  scene.draw(dt, levels, lamp, words);
  drawSparks(dt);
}

export const start = () => requestAnimationFrame(frame);
