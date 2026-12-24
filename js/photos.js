// The family's photos. They live in this browser, on this device, and nowhere
// else. Every photo is redrawn onto a canvas before it is kept, which makes it
// smaller and drops everything hidden in the file: place, date, camera.

import { isYear } from './engine.js';

// ---------------------------------------------------------------- a year to suggest

/** The year a camera wrote in the file, or null. Works for JPEG and HEIC. */
export function exifYear(bytes) {
  const at = (i, s) => [...s].every((c, k) => bytes[i + k] === c.charCodeAt(0));
  for (let i = 0; i < bytes.length - 20; i++) {
    if (bytes[i] !== 69 || !at(i, 'Exif\0\0') || !(at(i + 6, 'II*\0') || at(i + 6, 'MM\0*'))) continue;
    const base = i + 6, little = bytes[base] === 73, view = new DataView(bytes.buffer, bytes.byteOffset + base, bytes.length - base);
    const find = (dir, want) => {
      const n = view.getUint16(dir, little);
      for (let k = 0; k < n; k++) { const e = dir + 2 + k * 12; if (view.getUint16(e, little) === want) return view.getUint32(e + 8, little); }
      return null;
    };
    try {
      const more = find(view.getUint32(4, little), 0x8769);
      const taken = more != null && find(more, 0x9003);
      if (!taken) return null;
      return Number(String.fromCharCode(...bytes.subarray(base + taken, base + taken + 4))) || null;
    } catch { return null; }
  }
  return null;
}

/** A year in the file name: "oma 1974.jpg" was typed by a person, "IMG-20191224" by a phone. */
export function nameYear(name) {
  const stem = String(name ?? '').replace(/\.[a-z0-9]+$/i, '');
  // IMG_1987 is the 1987th photo on an iPhone, not one from 1987.
  const counter = /^_?(img|mg|dsc[nf]?|pict|mvi|gopr)[ _-]*\d{4}(?!\d)/i.test(stem);
  const typed = counter ? [] : [...stem.matchAll(/(?<!\d)(1[89]\d\d|20\d\d)(?!\d)/g)].map((m) => Number(m[1])).filter((y) => isYear(y));
  const stamped = stem.match(/(?<!\d)(19\d\d|20\d\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?!\d)/);
  return { typed: typed.length === 1 ? typed[0] : null, stamped: stamped && isYear(Number(stamped[1])) ? Number(stamped[1]) : null };
}

/** Only ever a suggestion: a scan carries the day it was scanned, not the day it was taken. */
export function suggest(name, bytes) {
  const { typed, stamped } = nameYear(name), camera = exifYear(bytes);
  if (typed) return { year: typed, from: 'naam' };
  if (camera && isYear(camera)) return { year: camera, from: 'bestand' };
  return stamped ? { year: stamped, from: 'naam' } : null;
}

// ---------------------------------------------------------------- smaller, and clean

const BIG = 1800, PHONE = 1000, THUMB = 200, PEEK = 480, LETTER = 900_000;

function draw(source, w, h, max, square) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  let cut = [0, 0, w, h];
  if (square) { const s = Math.min(w, h); cut = [(w - s) / 2, (h - s) / 2, s, s]; }
  const k = Math.min(1, max / Math.max(cut[2], cut[3]));
  c.width = Math.max(1, Math.round(cut[2] * k)); c.height = Math.max(1, Math.round(cut[3] * k));
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // see-through PNGs
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, ...cut, 0, 0, c.width, c.height);
  return c;
}
/** toBlob and decode() both wait until the page is in view. This has to go on while you do something else. */
function toBytes(c, q) {
  const text = atob(c.toDataURL('image/jpeg', q).split(',')[1]), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

function decode(blob) {
  const url = URL.createObjectURL(blob), img = new Image();
  return new Promise((ok, fail) => {
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('This browser can’t open it'));
    img.src = url;
  }).finally(() => setTimeout(() => URL.revokeObjectURL(url), 20000));
}

const isHeic = (file, bytes) => /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name ?? '') || /^ftyp(hei|hev|mif|msf)/.test(String.fromCharCode(...bytes.subarray(4, 11)));

/**
 * Chrome and Firefox can't open the photos iPhones take. The converter is large,
 * so it is loaded only when one turns up. It sits in this site rather than on
 * somebody else's, because it gets to see the photos.
 */
let heic;
async function convert(file) {
  const { heicTo } = await (heic ??= import('./vendor/heic-to.js')), bits = await heicTo({ blob: file, type: 'bitmap' });
  try { return draw(bits, bits.width, bits.height, BIG); } finally { bits.close(); }
}

async function open(file, bytes) {
  try { return await decode(file); } catch (e) {
    if (!isHeic(file, bytes)) throw e;
    return convert(file);
  }
}

/** The three sizes the game uses: for the big screen, for the phones, and for on a line. Each is made from the one before. */
function sizes(img) {
  const w = img.naturalWidth ?? img.width, h = img.naturalHeight ?? img.height;
  if (!w || !h) throw new Error('empty');
  const large = draw(img, w, h, BIG), small = draw(large, large.width, large.height, PHONE);
  let q = 0.72, phone = small.toDataURL('image/jpeg', q);
  while (phone.length > 420000 && q > 0.35) phone = small.toDataURL('image/jpeg', (q -= 0.12));
  const thumb = draw(small, small.width, small.height, THUMB, true).toDataURL('image/jpeg', 0.72), big = toBytes(large, 0.84);
  for (const c of [large, small]) c.width = c.height = 0;      // iPhones are quick to run out of canvas memory
  return { big, phone, thumb, ratio: w / h };
}

/** What someone sends in: one clean copy that fits in the letterbox, and a small one to recognise it by. */
export async function letter(file) {
  const bytes = new Uint8Array(await file.slice(0, 4 << 20).arrayBuffer()), img = await open(file, bytes);
  const w = img.naturalWidth ?? img.width, h = img.naturalHeight ?? img.height;
  if (!w || !h) throw new Error('empty');
  const large = draw(img, w, h, BIG), peek = draw(large, large.width, large.height, PEEK).toDataURL('image/jpeg', 0.72);
  let q = 0.84, photo = toBytes(large, q);
  while (photo.length > LETTER && q > 0.3) photo = toBytes(large, (q -= 0.12));
  large.width = large.height = 0;
  return { photo, peek, ratio: w / h, hint: suggest(file.name, bytes) };
}

const newId = () => `f-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')}`;

// ---------------------------------------------------------------- the box they are kept in

let db;
function box() {
  db ??= new Promise((ok, fail) => {
    const r = indexedDB.open('tijdlijn-fotos', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('cards', { keyPath: 'id' }); r.result.createObjectStore('files', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { db = null; fail(r.error); };
  });
  return db;
}
async function run(stores, mode, work) {
  const t = (await box()).transaction(stores, mode);
  const out = work(...stores.map((s) => t.objectStore(s)));
  return new Promise((ok, fail) => { t.oncomplete = () => ok(out?.result); t.onabort = t.onerror = () => fail(t.error); });
}

/**
 * Everything but the large files, in the order they were added: {id, y, t, hint,
 * thumb, ratio, at}. A photo someone sent in also has `by`, their name, and
 * `fresh` until you have looked at it. `on: false` keeps a photo out of the game.
 */
export const all = async () => (await run(['cards'], 'readonly', (c) => c.getAll())).sort((a, b) => a.at - b.at);
/** The two larger sizes. They are kept as plain bytes: Safari refuses to store a Blob in a private window. */
export async function files(id) {
  const f = await run(['files'], 'readonly', (s) => s.get(id));
  return f && { ...f, big: new Blob([f.big], { type: 'image/jpeg' }) };
}
export const save = (card) => run(['cards'], 'readwrite', (c) => c.put(card));
export const remove = (id) => run(['cards', 'files'], 'readwrite', (c, f) => { c.delete(id); f.delete(id); });
export const clear = () => run(['cards', 'files'], 'readwrite', (c, f) => { c.clear(); f.clear(); });
const put = (card, file) => run(['cards', 'files'], 'readwrite', (c, f) => { c.put(card); f.put(file); });

let last = 0;
/** Add one file. Throws if this browser can't open it. */
export async function add(file, known = null) {
  const bytes = new Uint8Array(await file.slice(0, 4 << 20).arrayBuffer());
  const { big, phone, thumb, ratio } = sizes(await open(file, bytes));
  const at = (last = Math.max(Date.now(), last + 1));
  const card = { id: newId(), y: null, t: '', hint: suggest(file.name, bytes), ...known, thumb, ratio, at };
  await put(card, { id: card.id, big, phone });
  return card;
}

/** A quarter turn to the right, for a scan or a photo that lies on its side. Every size is made again. */
export async function turn(card) {
  const img = await decode((await files(card.id)).big), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = img.naturalHeight; c.height = img.naturalWidth;
  g.setTransform(0, 1, -1, 0, c.width, 0);
  g.drawImage(img, 0, 0);
  const { big, phone, thumb, ratio } = sizes(c);
  c.width = c.height = 0;
  await put(Object.assign(card, { thumb, ratio }), { id: card.id, big, phone });
}

/** Whether a photo is in the game. */
export const plays = (c) => isYear(c.y) && c.on !== false;

/** What a phone may have of a photo. No year and no caption: see the engine. */
export async function picture(id) {
  const [f, c] = await Promise.all([files(id), run(['cards'], 'readonly', (s) => s.get(id))]);
  return f && c ? { data: f.phone, thumb: c.thumb } : null;
}

/** Ask the browser not to tidy the photos away. */
export const settle = () => navigator.storage?.persist?.().catch(() => false);

// ---------------------------------------------------------------- a copy, to keep or to move

const MAGIC = 'TIJDLIJN1';

/**
 * All photos with their years in one file: nine letters, the length of the list,
 * the list, then the photos. The keys of your letterbox go along, or a browser
 * that opens the copy couldn't read what people send in later.
 */
export async function pack(boxes = []) {
  const cards = await all(), blobs = [], list = boxes.map((box) => ({ box, size: 0 }));
  for (const { id, y, t, hint, by, on, fresh } of cards) { const { big } = await files(id); blobs.push(big); list.push({ id, y, t, hint, by, on, fresh, size: big.size }); }
  const head = new TextEncoder().encode(JSON.stringify(list));
  return new Blob([MAGIC, new Uint32Array([head.length]), head, ...blobs], { type: 'application/octet-stream' });
}

export async function unpack(file, onEach, onBox) {
  const from = MAGIC.length;
  if (await file.slice(0, from).text() !== MAGIC) throw new Error('not ours');
  const size = new Uint32Array(await file.slice(from, from + 4).arrayBuffer())[0];
  const list = JSON.parse(await file.slice(from + 4, from + 4 + size).text());
  const here = new Set((await all()).map((c) => c.id));
  let at = from + 4 + size, n = 0;
  for (const c of list) {
    if (c.box) { onBox?.(c.box); n++; continue; }
    // Opening the same copy twice doesn't add everything twice.
    if (!/^f-[0-9a-f]{16}$/.test(c.id) || here.has(c.id)) { at += c.size; n++; onEach?.(n, list.length); continue; }
    const y = isYear(c.y) ? c.y : null, hint = isYear(c.hint?.year) ? { year: c.hint.year, from: String(c.hint.from) } : null;
    await add(file.slice(at, at + c.size, 'image/jpeg'), { id: c.id, y, t: String(c.t ?? '').slice(0, 60), hint, ...(c.by && { by: String(c.by).slice(0, 24) }), ...(c.on === false && { on: false }), ...(c.fresh && { fresh: true }) });
    at += c.size; n++;
    onEach?.(n, list.length);
  }
  return n;
}
