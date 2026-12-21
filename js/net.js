// Rooms without a server of our own. The big screen hosts the game and the phones
// connect straight to it over WebRTC. The free PeerJS broker is only used to
// introduce them; photos and moves never pass through it.

import { Table } from './session.js';
import { cleanName, MAX_PLAYERS, SCREEN } from './engine.js';
import { ROOMS } from './config.js';

const PROTOCOL = 1;
const ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789';
export const CODE = 6;               // long enough that nobody stumbles into a room with family photos
const SILENCE = 12000;

const LIB = {
  src: 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js',
  integrity: 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu',
};

const random = (n, from = ALPHABET) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => from[x % from.length]).join('');
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE);
export const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;
const roomId = (code) => ROOMS + code.toLowerCase();
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

export class RoomError extends Error {
  constructor(kind) { super(kind); this.kind = kind; }
}

// ---------------------------------------------------------------- big messages

const PIECE = 7000, MAX_PIECES = 120;

/** Cut a message up if it is too big for one data-channel packet. */
export function pieces(msg) {
  const text = JSON.stringify(msg);
  if (text.length <= PIECE) return [msg];
  const n = Math.ceil(text.length / PIECE), id = random(6);
  return Array.from({ length: n }, (_, i) => ({ t: 'piece', id, i, n, s: text.slice(i * PIECE, (i + 1) * PIECE) }));
}
const ship = (conn, msg) => { if (conn?.open) for (const p of pieces(msg)) conn.send(p); };

/** Puts pieces back together; whole messages pass straight through. */
export function receiver(handle) {
  let id = null, parts = [];
  return (msg) => {
    if (msg?.t !== 'piece') return handle(msg);
    if (!(msg.n > 0 && msg.n <= MAX_PIECES) || typeof msg.s !== 'string' || msg.s.length > PIECE) return undefined;
    if (msg.id !== id) { id = msg.id; parts = []; }
    if (msg.i !== parts.length) return undefined;
    parts.push(msg.s);
    if (parts.length < msg.n) return undefined;
    const text = parts.join('');
    id = null; parts = [];
    let whole;
    try { whole = JSON.parse(text); } catch { return undefined; }
    return handle(whole);
  };
}

// ---------------------------------------------------------------- the broker

let lib;
function library() {
  lib ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    Object.assign(s, { src: LIB.src, integrity: LIB.integrity, crossOrigin: 'anonymous', onload: ok });
    s.onerror = () => { lib = null; s.remove(); fail(new RoomError('offline')); };
    document.head.append(s);
  });
  return lib;
}

async function openPeer(id) {
  await library();
  return new Promise((ok, fail) => {
    const peer = id ? new window.Peer(id) : new window.Peer();
    const t = setTimeout(() => { peer.destroy(); fail(new RoomError('offline')); }, 12000);
    peer.once('open', () => { clearTimeout(t); ok(peer); });
    peer.on('error', (e) => {
      if (peer.open) return;
      clearTimeout(t); peer.destroy();
      fail(new RoomError(e.type === 'unavailable-id' ? 'taken' : 'offline'));
    });
  });
}

/**
 * Remembers who you are in a room. Scanning the code again, even in a new tab,
 * gives you your own line back.
 */
function seatKey(code) {
  const read = (s) => { try { const v = JSON.parse(s.getItem('tijd-seat')); return v?.code === code ? v.key : null; } catch { return null; } };
  const key = read(sessionStorage) ?? read(localStorage) ?? random(20);
  for (const s of [sessionStorage, localStorage]) s.setItem('tijd-seat', JSON.stringify({ code, key }));
  return key;
}

/** Open a channel, say hello, and wait for the answer. */
function knock(peer, target, hello, ms = 9000) {
  return new Promise((ok, fail) => {
    const conn = peer.connect(target, { reliable: true, serialization: 'json' });
    const done = (fn, v) => { clearTimeout(t); peer.off('error', onError); fn(v); };
    const t = setTimeout(() => { conn.close(); done(fail, new RoomError('silent')); }, ms);
    const onError = (e) => { if (e.type === 'peer-unavailable' && String(e.message).includes(target)) done(fail, new RoomError('missing')); };
    peer.on('error', onError);
    conn.on('open', () => conn.send(hello));
    conn.once('data', (reply) => done(ok, { conn, reply }));
    conn.on('close', () => done(fail, new RoomError('silent')));
  });
}

// ---------------------------------------------------------------- the big screen

const KEEP = 'tijd-room';

/** A game that was still going when this page closed or reloaded, if it is recent. */
export function interrupted() {
  try { const r = JSON.parse(localStorage.getItem(KEEP)); return r && Date.now() - r.at < 3 * 3600e3 ? r : null; } catch { return null; }
}
export const forgetRoom = () => localStorage.removeItem(KEEP);

export class HostSession {
  /** resume: what interrupted() returned */
  constructor({ songs, photos, seen, picture, settings, resume = null }) {
    Object.assign(this, { songs, photos, seen, picture, settings, resume });
    this.host = true;
    this.links = new Map();                        // player id -> connection
    this.ids = new Map(resume?.ids ?? []);         // seat key -> player id
  }

  async open(onMessage) {
    for (let tries = 0; !this.peer; tries++) {
      this.code = this.resume?.code ?? random(CODE);
      try { this.peer = await openPeer(roomId(this.code)); }
      // After a reload the broker may hold on to the old room for a moment.
      catch (e) { if (e.kind !== 'taken' || tries > 7) throw e; if (this.resume) await pause(1500); }
    }
    this.table = new Table({ songs: this.songs, photos: this.photos, seen: this.seen, settings: this.settings, code: this.code, picture: this.picture, saved: this.resume?.game });
    // Until they are back, everyone from before counts as away.
    if (this.resume) for (const p of this.table.game.players) if (!p.bot) p.online = false;
    this.table.watch((m) => { onMessage(m); this.#keep(); });
    this.peer.on('connection', (c) => this.#greet(c));
    this.peer.on('disconnected', () => { if (!this.closed) setTimeout(() => !this.closed && !this.peer.destroyed && this.peer.disconnected && this.peer.reconnect(), 2000); });
    this.peer.on('error', (e) => console.warn('Room:', e.type));
    this.pulse = setInterval(() => this.#beat(), 4000);
    return this;
  }

  #keep() {
    if (this.closed || !this.table) return;
    try { localStorage.setItem(KEEP, JSON.stringify({ at: Date.now(), code: this.code, ids: [...this.ids], game: this.table.game.save() })); } catch { /* full: carry on without */ }
  }

  get full() { const g = this.table.game; return g.players.length >= MAX_PLAYERS; }

  #greet(conn) {
    let id = null, budget = 60;
    conn.heard = Date.now();
    const refill = setInterval(() => { budget = 60; }, 1000);
    const take = receiver((msg) => {
      if (typeof msg !== 'object' || !msg || this.closed) return;
      if (id) { if (msg.t !== 'pong') this.table.handle(id, msg); return; }
      if (msg.t !== 'hello') return;
      if (msg.v !== PROTOCOL) { conn.send({ t: 'refused', why: 'version' }); return; }
      const key = String(msg.key ?? '').slice(0, 40);
      const known = this.ids.get(key), returning = known && this.table.game.player(known);
      if (!returning && this.full) { conn.send({ t: 'refused', why: 'full' }); return; }
      id = returning ? known : `g-${random(6)}`;
      this.ids.set(key, id);
      const old = this.links.get(id);
      this.links.set(id, conn);
      if (old?.open) { old.send({ t: 'moved' }); setTimeout(() => old.close(), 300); }
      conn.send({ t: 'welcome', id });
      this.table.sit(id, cleanName(msg.name), (m) => ship(conn, m));
    });
    conn.on('data', (raw) => { conn.heard = Date.now(); if (--budget >= 0) take(raw); });
    conn.on('close', () => { clearInterval(refill); this.#gone(id, conn); });
  }

  #gone(id, conn) {
    if (!id || this.links.get(id) !== conn || this.closed) return;
    this.links.delete(id);
    this.table.stand(id);
  }

  #beat() {
    for (const [id, conn] of this.links) {
      if (Date.now() - conn.heard > SILENCE) { conn.close(); this.#gone(id, conn); }
      else if (conn.open) conn.send({ t: 'ping' });
    }
  }

  send(msg) {
    const c = msg.t === 'kick' && this.links.get(msg.id);
    this.table.handle(SCREEN, msg);
    if (c) { this.links.delete(msg.id); setTimeout(() => c.close(), 300); }
  }

  /** On purpose. A closed or reloaded page never gets here, so its room can be picked up again. */
  leave() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pulse);
    forgetRoom();
    for (const c of this.links.values()) if (c.open) c.send({ t: 'closed' });
    this.table?.close();
    setTimeout(() => this.peer?.destroy(), 250);
  }
}

// ---------------------------------------------------------------- a phone

const TRIES = 14;

export class GuestSession {
  constructor({ code, name }) { Object.assign(this, { code, name, target: roomId(code) }); }

  async open(onMessage) {
    this.onMessage = onMessage;
    await this.#connect();
    this.watch = setInterval(() => this.#check(SILENCE), 3000);
    // A phone that wakes up has often lost its connection without being told.
    this.wake = () => { if (document.visibilityState === 'visible') setTimeout(() => this.#check(6000), 1200); };
    document.addEventListener('visibilitychange', this.wake);
    this.bye = () => this.conn?.close();
    addEventListener('pagehide', this.bye);
    return this;
  }

  #check(limit) { if (!this.closed && Date.now() - this.heard > limit) this.#dropped(); }

  async #connect() {
    if (!this.peer || this.peer.destroyed || this.peer.disconnected) { this.peer?.destroy(); this.peer = await openPeer(); }
    const { conn, reply } = await knock(this.peer, this.target, { t: 'hello', v: PROTOCOL, key: seatKey(this.code), name: this.name });
    if (reply.t !== 'welcome') { conn.close(); throw new RoomError(reply.why ?? 'silent'); }
    if (this.closed) { conn.close(); return; }
    this.conn = conn;
    this.me = String(reply.id);
    this.heard = Date.now();
    const take = receiver((msg) => {
      if (msg?.t === 'ping') conn.send({ t: 'pong' });
      else if (['closed', 'kicked', 'moved'].includes(msg?.t)) { this.leave(); this.onMessage({ t: 'lost', why: msg.t }); }
      else this.onMessage(msg);
    });
    conn.on('data', (raw) => { this.heard = Date.now(); take(raw); });
    conn.on('close', () => { if (conn === this.conn) this.#dropped(); });
  }

  /** Keep trying for about a minute: the big screen may be reloading, or the wifi may be down. */
  async #dropped() {
    if (this.closed || this.retrying) return;
    this.retrying = true;
    const old = this.conn;
    this.conn = null;
    old?.close();
    this.onMessage({ t: 'retrying' });
    for (let i = 0; i < TRIES && !this.closed; i++) {
      try { await this.#connect(); this.retrying = false; if (!this.closed) this.onMessage({ t: 'back' }); return; }
      catch (e) { if (e.kind === 'full' || e.kind === 'version') break; await pause(Math.min(4000, 800 * (i + 1))); }
    }
    if (!this.closed) { this.leave(); this.onMessage({ t: 'lost', why: 'gone' }); }
  }

  send(msg) { ship(this.conn, msg); }

  leave() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.watch);
    document.removeEventListener('visibilitychange', this.wake);
    removeEventListener('pagehide', this.bye);
    this.conn?.close();
    setTimeout(() => this.peer?.destroy(), 250);
  }
}
