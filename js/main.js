// The front door: start a game on the big screen, gather photos, or join with a phone.

import { h, icon } from './dom.js';
import { app, cd, deck, drawSparks, labelled, leave, root, scene, show, soundControl, store, toast } from './app.js';
import { NAME, TAGLINE } from './config.js';
import { cleanName, isYear } from './engine.js';
import { CODE, GuestSession, HostSession, cleanCode, forgetRoom, interrupted, spaced } from './net.js';
import * as photos from './photos.js';
import { album } from './album.js';
import * as host from './host.js';
import * as player from './player.js';

document.title = NAME;

const ERRORS = {
  missing: 'Er is geen kamer met die code. Kijk nog eens op het grote scherm.',
  full: 'Die kamer is vol.',
  version: 'Deze pagina is verouderd. Laad ze opnieuw en probeer nog eens.',
  silent: 'De kamer antwoordt niet. Zit je op dezelfde wifi als het grote scherm? Probeer het dan opnieuw.',
  offline: 'Geen verbinding. Kijk je internet na en probeer het opnieuw.',
  taken: 'Die kamer staat nog open in een ander tabblad of venster.',
  closed: 'Het grote scherm heeft de kamer gesloten.',
  kicked: 'Je bent uit de kamer gehaald.',
  moved: 'Je speelt verder in een ander tabblad.',
  gone: 'De verbinding met het grote scherm is weg. Doe opnieuw mee en je krijgt je tijdlijn terug.',
};

// ---------------------------------------------------------------- home

async function home(message) {
  leave();
  const invited = cleanCode(new URLSearchParams(location.search).get('kamer'));
  const code = h('input', { id: 'code', class: 'code-in', maxlength: String(CODE + 1), placeholder: ' ', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', value: invited });
  const name = h('input', { id: 'name', maxlength: '16', autocomplete: 'nickname', placeholder: ' ', value: store.read('name', ''), spellcheck: 'false' });
  // Every field shows its own problem, right where it happened.
  const problem = (input, id) => {
    const p = h('p', { class: 'error', id, role: 'alert' });
    input.setAttribute('aria-describedby', id);
    const say = (text) => { p.textContent = text; if (text) { input.setAttribute('aria-invalid', 'true'); input.focus(); } else input.removeAttribute('aria-invalid'); };
    input.addEventListener('input', () => { if (p.textContent) say(''); });
    return [p, say];
  };
  const [codeError, badCode] = problem(code, 'code-error'), [nameError, badName] = problem(name, 'name-error');
  code.addEventListener('input', () => { code.value = cleanCode(code.value); });
  const join = (e) => {
    e.preventDefault();
    if (code.value.length < CODE) { badCode(`De code heeft ${CODE} tekens. Ze staat op het grote scherm.`); return; }
    if (!name.value.trim()) { badName('Vul je naam in, zodat de anderen weten wie je bent.'); return; }
    deck.unlock();
    store.write('name', cleanName(name.value));
    connect('Even verbinden…', (on) => new GuestSession({ code: code.value, name: cleanName(name.value) }).open(on));
  };
  const known = invited.length === CODE, old = !known && interrupted();
  const total = h('small', { hidden: true });
  const mode = (pic, text, hot, act, extra) => h('button', { class: `mode ${hot ? 'hot' : ''}`, type: 'button', onclick: () => { deck.unlock(); act(); } }, icon(pic), text, extra);

  show('home', h('main', { class: `home ${known ? 'invited' : ''}` },
    h('div', { class: 'hero' }, cd.el),
    h('header', { class: 'corner' }, h('button', { class: 'btn slim', type: 'button', onclick: () => document.getElementById('help').showModal() }, icon('help'), 'Speluitleg'), soundControl()),
    h('div', { class: 'desk' },
      h('div', {}, h('h1', {}, NAME), h('p', { class: 'tag' }, TAGLINE)),
      message && h('p', { class: 'note', role: 'alert' }, message),
      old && h('div', { class: 'note resume' }, h('p', {}, `Er loopt nog een spel in kamer ${spaced(old.code)}.`), h('div', { class: 'act' },
        h('button', { class: 'btn hot', type: 'button', onclick: () => { deck.unlock(); openRoom(old); } }, icon('play'), 'Verder spelen'),
        h('button', { class: 'btn', type: 'button', onclick: () => { forgetRoom(); home(); } }, icon('cross'), 'Niet meer nodig'))),
      h('form', { class: 'field enter', onsubmit: join, novalidate: true },
        h('h2', {}, known ? `Kamer ${spaced(invited)}` : 'Meedoen met je gsm'),
        !known && labelled(code, 'key', 'Code op het grote scherm'), !known && codeError,
        labelled(name, 'solo', 'Je naam'), nameError,
        h('button', { class: `btn wide ${known ? 'hot big' : ''}`, type: 'submit' }, icon('arrow'), 'Meedoen')),
      !known && h('div', { class: 'modes' },
        mode('tv', 'Nieuw spel', !old, () => openRoom()),
        mode('photos', 'Foto’s klaarzetten', false, () => album(['Terug', () => home(), 'prev']), total)))), 'home', 0.6);

  const n = (await photos.all().catch(() => [])).filter((c) => isYear(c.y)).length;
  if (n) { total.hidden = false; total.textContent = n; total.setAttribute('aria-label', `${n} klaar`); }
}
app.home = home;

// ---------------------------------------------------------------- rooms

async function connect(text, make) {
  const attempt = (connect.n = (connect.n ?? 0) + 1);
  show('busy', h('main', { class: 'wait' }, h('div', { class: 'hero' }, cd.el), h('p', { role: 'status' }, text), h('button', { class: 'btn', type: 'button', onclick: () => { connect.n++; home(); } }, icon('cross'), 'Annuleren')), 'home', 0.6);
  Object.assign(cd, { busy: true, idle: 0.6 });
  try {
    const s = await make((m) => { if (attempt === connect.n) receive(m); });
    if (attempt !== connect.n) { s.leave(); return; }
    app.session = s;
    if (app.view) route();
  } catch (e) {
    if (attempt !== connect.n) return;
    console.warn(e);
    home(ERRORS[e.kind] ?? ERRORS.offline);
  }
}

/** The host's photos by id, for the big screen and for the game. */
async function readBook() {
  const cards = await photos.all().catch(() => []);
  app.book = new Map(cards.map((c) => [c.id, c]));
  return cards;
}

async function openRoom(resume = null) {
  const cards = await readBook();
  await connect(resume ? 'Het spel wordt terug opgehaald…' : 'De kamer gaat open…', (on) =>
    new HostSession({ songs: app.songs, photos: cards, seen: store.read('seen', []), picture: photos.picture, settings: store.read('settings', {}), resume }).open(on));
}

/** After the photo book was open from the lobby. */
app.refresh = async () => {
  const cards = await readBook();
  if (!app.session?.host) return;
  app.session.table.game.setPhotos(cards);
  app.session.table.push();
};

// ---------------------------------------------------------------- messages

function route() {
  const v = app.view, want = v.phase === 'lobby' ? 'lobby' : v.phase === 'over' ? 'over' : 'game';
  if (app.screen?.name === 'album') return false;            // busy with the photos; the room waits
  if (app.screen?.name === want) return true;
  (app.session.host ? host : player)[want]();
  return false;
}

function receive(msg) {
  if (msg?.t === 'view') {
    app.view = msg.view;
    app.deadline = msg.view.left != null ? performance.now() + msg.view.left : 0;
    if (!app.session) return;
    if (app.session.host) {
      store.write('settings', msg.view.settings);
      if (msg.view.phase === 'reveal') store.write('seen', [...app.session.table.game.seen]);
    }
    if (route()) app.screen.update?.();
  } else if (msg?.t === 'guess') app.screen?.guess?.(msg);
  else if (msg?.t === 'picture') {
    const fine = (s) => s === undefined || (typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s));
    if (typeof msg.id !== 'string' || !fine(msg.data) || !fine(msg.thumb)) return;
    app.pictures.set(msg.id, { ...app.pictures.get(msg.id), ...(msg.data && { data: msg.data }), ...(msg.thumb && { thumb: msg.thumb }) });
    // Only the photo on the table is needed in full.
    for (const [id, p] of app.pictures) if (id !== msg.id && msg.data) delete p.data;
    app.screen?.picture?.(msg.id);
  } else if (msg?.t === 'retrying') document.body.classList.add('lost');
  else if (msg?.t === 'back') { document.body.classList.remove('lost'); toast('Je bent terug.'); }
  else if (msg?.t === 'lost') { document.body.classList.remove('lost'); home(ERRORS[msg.why] ?? ERRORS.gone); }
}

// ---------------------------------------------------------------- go

for (const e of document.querySelectorAll('[data-icon]')) e.prepend(icon(e.dataset.icon));
const dialog = document.getElementById('help');
dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close(); });

// Where the light comes from: the disc, or whatever took its place on this screen.
function spot() {
  const lamp = cd.el.isConnected ? cd.el : root.querySelector('.snap, .disc, .result');
  const r = lamp?.getBoundingClientRect();
  return r?.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.min(r.width, r.height) } : null;
}

let then = performance.now();
function frame(now) {
  requestAnimationFrame(frame);   // first, so one mistake below can't stop the picture for good
  const dt = Math.min(0.1, (now - then) / 1000);
  then = now;
  const levels = deck.measure();
  if (app.screen?.frame && app.view) app.screen.frame(dt, levels);
  cd.draw(dt, levels);
  scene.draw(dt, levels, spot(), cd.turn);
  drawSparks(dt);
}

addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 40), { passive: true });

try {
  app.songs = await (await fetch('data/songs.json')).json();
  app.byId = new Map(app.songs.map((s) => [s.id, s]));
  home();
} catch (e) {
  console.error(e);
  root.replaceChildren(h('main', { class: 'wait' }, h('p', {}, 'De liedjes laden niet. Laad de pagina opnieuw.')));
}
requestAnimationFrame(frame);
setTimeout(() => cd.paint(), 30);   // after the first screen is up
