// The letterbox: photos other people send in, waiting for the host to fetch them.
//
// A photo is sealed on the sender's own device with the box's public key. The
// matching private key only exists in the host's browser, so what lies waiting at
// Firebase is unreadable to everyone else, Google included. A box is named after
// a fingerprint of its public key, and that name is the link: whoever has the
// link can check that they got the right key, and nobody can guess a box.

import { INBOX, KEEPER } from './config.js';
import { isYear } from './engine.js';

const subtle = globalThis.crypto?.subtle, CURVE = { name: 'ECDH', namedCurve: 'P-256' };
export const NAME_LENGTH = 22, SEALED_MAX = 1_000_000;

export class InboxError extends Error {
  constructor(kind) { super(kind); this.kind = kind; }
}

/** Sealing needs a secure page: https, or this computer itself. */
export const available = () => !!(INBOX.project && INBOX.key && subtle);

// ---------------------------------------------------------------- bytes and text

export function toText(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
export function toBytes(text) {
  const s = atob(text), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------- sealing

export async function nameOfBox(pub) {
  return toText(new Uint8Array(await subtle.digest('SHA-256', pub))).replace(/\+/g, '-').replace(/\//g, '_').slice(0, NAME_LENGTH);
}
export const boxIn = (hash) => { const m = /^#?([A-Za-z0-9_-]{22})$/.exec(String(hash ?? '')); return m ? m[1] : null; };

/** A new box: its name, its public key as bytes, and the private key to keep. */
export async function newBox() {
  const pair = await subtle.generateKey(CURVE, true, ['deriveBits']);
  const pub = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  return { name: await nameOfBox(pub), pub: toText(pub), jwk: await subtle.exportKey('jwk', pair.privateKey) };
}

/** One key per photo: from the sender's throwaway key and the box's key. */
async function lock(priv, pub, e, box, use) {
  const shared = await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const base = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: e, info: box }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}
const readPub = (raw) => subtle.importKey('raw', raw, CURVE, true, []);

/** pub: the box's public key. info: {y, t, by, hint}. photo: JPEG bytes. */
export async function seal(pub, info, photo) {
  const pair = await subtle.generateKey(CURVE, false, ['deriveBits']);
  const e = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const head = new TextEncoder().encode(JSON.stringify(info)), plain = new Uint8Array(4 + head.length + photo.length);
  new DataView(plain.buffer).setUint32(0, head.length);
  plain.set(head, 4); plain.set(photo, 4 + head.length);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await lock(pair.privateKey, await readPub(pub), e, pub, 'encrypt'), plain));
  const d = new Uint8Array(12 + body.length);
  d.set(iv); d.set(body, 12);
  return { id: hex(8), e, d };
}

/** Whoever has the link can send anything, so nothing in here is taken on trust. */
export async function unseal(box, { e, d }) {
  const priv = await subtle.importKey('jwk', box.jwk, CURVE, false, ['deriveBits']);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, await lock(priv, await readPub(e), e, toBytes(box.pub), 'decrypt'), d.subarray(12)));
  const size = new DataView(plain.buffer).getUint32(0), info = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + size))), photo = plain.subarray(4 + size);
  if (photo[0] !== 0xff || photo[1] !== 0xd8) throw new Error('not a JPEG');
  const text = (s, n) => (typeof s === 'string' ? s.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, n) : '');
  const hint = isYear(info?.hint?.year) ? { year: info.hint.year, from: info.hint.from === 'naam' ? 'naam' : 'bestand' } : null;
  return { y: isYear(info?.y) ? info.y : null, t: text(info?.t, 60), by: text(info?.by, 24), hint, photo };
}

// ---------------------------------------------------------------- Firebase, over plain requests

const DESK = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword';
const RENEW = 'https://securetoken.googleapis.com/v1/token';
const boxes = () => `https://firestore.googleapis.com/v1/projects/${INBOX.project}/databases/(default)/documents/dozen`;
const KINDS = { 401: 'login', 403: 'refused', 404: 'missing', 409: 'exists', 429: 'busy' };

async function call(url, { method = 'GET', body, token } = {}) {
  let r;
  try {
    r = await fetch(`${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(INBOX.key)}`, {
      method, cache: 'no-store', referrerPolicy: 'origin',
      headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
  } catch { throw new InboxError('offline'); }
  const reply = await r.json().catch(() => ({}));
  if (r.ok) return reply;
  const e = new InboxError(KINDS[r.status] ?? 'broken');
  e.detail = String(reply?.error?.message ?? r.status);
  throw e;
}

// ---- sending in: no account, only the link

/** The public key of a box, checked against the link. */
export async function addressOf(box) {
  const d = await call(`${boxes()}/${box}`), pub = toBytes(d.fields?.k?.bytesValue ?? '');
  if (await nameOfBox(pub) !== box) throw new InboxError('swapped');
  return pub;
}

/**
 * Trying again is safe. An answer can get lost after the photo has arrived, and
 * browsers repeat a request by themselves; the rules let the same letter in twice
 * under the same name, and it stays one letter.
 */
export const post = (box, letter) => call(`${boxes()}/${box}/fotos/${letter.id}`, { method: 'PATCH', body: { fields: { e: { bytesValue: toText(letter.e) }, d: { bytesValue: toText(letter.d) } } } });

// ---- fetching: the host only

const kept = (key) => { try { return JSON.parse(localStorage.getItem(`tijd-${key}`)); } catch { return null; } };
const keep = (key, v) => (v == null ? localStorage.removeItem(`tijd-${key}`) : localStorage.setItem(`tijd-${key}`, JSON.stringify(v)));

let pass = null;     // the token of this hour
export const signedIn = () => !!kept('login');
export function signOut() { pass = null; keep('login', null); }

export async function signIn(password) {
  let r;
  try { r = await call(DESK, { method: 'POST', body: { email: KEEPER, password, returnSecureToken: true } }); }
  catch (e) {
    if (/PASSWORD|CREDENTIALS|EMAIL_NOT_FOUND/.test(e.detail)) e.kind = 'password';
    else if (/TOO_MANY/.test(e.detail)) e.kind = 'busy';
    throw e;
  }
  pass = { token: r.idToken, until: Date.now() + (Number(r.expiresIn) - 120) * 1000 };
  keep('login', r.refreshToken);
}

async function token() {
  if (pass && Date.now() < pass.until) return pass.token;
  const refresh = kept('login');
  if (!refresh) throw new InboxError('login');
  let r;
  try { r = await call(RENEW, { method: 'POST', body: { grant_type: 'refresh_token', refresh_token: refresh } }); }
  catch (e) { if (e.kind === 'offline' || e.kind === 'busy') throw e; signOut(); throw new InboxError('login'); }
  pass = { token: r.id_token, until: Date.now() + (Number(r.expires_in) - 120) * 1000 };
  keep('login', r.refresh_token);
  return pass.token;
}

/** The boxes this browser holds the key of. The first is the one whose link gets shared. */
export const myBoxes = () => kept('dozen') ?? [];
/** A box from a copy that was made in another browser. */
export function adopt(box) {
  const mine = myBoxes();
  if (typeof box?.pub === 'string' && box.jwk?.d && boxIn(box.name) && !mine.some((b) => b.name === box.name)) keep('dozen', [...mine, { name: box.name, pub: box.pub, jwk: box.jwk, open: !!box.open }]);
}

/** The box to share, made the first time it is asked for. The key is kept before anyone can send to it. */
export async function myBox() {
  let mine = myBoxes();
  if (!mine.length) { mine = [{ ...await newBox(), open: false }]; keep('dozen', mine); }
  const box = mine[0];
  if (!box.open) {
    try { await call(`${boxes()}?documentId=${box.name}`, { method: 'POST', token: await token(), body: { fields: { k: { bytesValue: box.pub } } } }); }
    catch (e) { if (e.kind !== 'exists') throw e; }
    box.open = true; keep('dozen', mine);
  }
  return box;
}

async function waiting(box) {
  const names = [];
  let next = '';
  do {
    const r = await call(`${boxes()}/${box.name}/fotos?pageSize=300&mask.fieldPaths=e${next && `&pageToken=${encodeURIComponent(next)}`}`, { token: await token() });
    for (const d of r.documents ?? []) names.push({ id: d.name.split('/').pop(), at: d.createTime });
    next = r.nextPageToken ?? '';
  } while (next);
  return names.sort((a, b) => (a.at < b.at ? -1 : 1));
}

/**
 * Fetch everything that is waiting. `take(id, letter)` puts one away; only when
 * that has worked is it removed from the box. Returns how many came in, and how
 * many can't be opened and were left where they are.
 */
export async function collect(take, onCount) {
  let n = 0, bad = 0;
  for (const box of myBoxes()) {
    const list = await waiting(box);
    onCount?.(n, n + list.length);
    for (const { id } of list) {
      const url = `${boxes()}/${box.name}/fotos/${id}`;
      let letter;
      try {
        const d = await call(url, { token: await token() });
        letter = await unseal(box, { e: toBytes(d.fields.e.bytesValue), d: toBytes(d.fields.d.bytesValue) });
      } catch (e) {
        if (e.kind === 'missing') continue;
        if (e instanceof InboxError) throw e;
        console.warn('Letter can’t be opened', id, e); bad++; continue;
      }
      if (await take(id, letter) === false) { bad++; continue; }
      await call(url, { method: 'DELETE', token: await token() });
      onCount?.(++n, null);
    }
  }
  return { n, bad };
}
