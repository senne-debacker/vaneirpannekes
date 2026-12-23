// The page for everyone else: pick photos, say what year they are from, send.
// It stands apart from the game and only knows where the letterbox is. What was
// sent can't be looked at again here, by anyone.

import { h, icon } from './dom.js';
import { ask, awake, burst, cd, labelled, plural, root, show, start, store, toast, whole } from './app.js';
import { NAME } from './config.js';
import { OLDEST, isYear } from './engine.js';
import { letter } from './photos.js';
import { knitted } from './knit.js';
import { addressOf, available, boxIn, post, seal } from './inbox.js';

document.title = `Foto’s insturen voor ${NAME}`;

const TROUBLE = {
  offline: 'Geen verbinding. Kijk je internet na en probeer het opnieuw.',
  busy: 'Het is even te druk. Probeer het over een paar minuten opnieuw.',
  refused: 'De brievenbus is dicht. Vraag het na bij wie je de link stuurde.',
};
const HINTS = { naam: 'Voorstel uit de bestandsnaam. Klopt het?', bestand: 'Voorstel uit het bestand. Klopt het?' };

let box = null, pub = null;
/** {photo, peek, year, what, note, el, hint, sure, sealed} per photo still to be sent */
const stack = [];
let reading = null, sending = false, gone = 0;

const file = h('input', { type: 'file', accept: 'image/*,.heic,.heif', multiple: true, hidden: true, onchange: () => { const f = [...file.files]; file.value = ''; bring(f); } });
const pick = () => file.click();
document.body.append(file);

// ---------------------------------------------------------------- the front

function front() {
  show('give', h('main', { class: 'home give' },
    h('div', { class: 'hero' }, cd.el),
    h('div', { class: 'desk' },
      h('div', {}, knitted(h('h1'), 'Stuur je foto’s in'), h('p', { class: 'tag' }, `Ze doen misschien mee in het spel ${NAME} Oude foto’s zijn extra welkom.`)),
      h('button', { class: 'btn hot big wide', type: 'button', onclick: pick }, icon('photos'), 'Foto’s kiezen'),
      h('p', { class: 'safe' }, icon('lock'), 'Alleen de spelleider kan je foto’s zien. Ze vertrekken versleuteld, en zonder de plaats en de datum uit het bestand.'))), 'home');
}

function stuck(title, text, retry) {
  show('give', h('main', { class: 'home give' }, h('div', { class: 'hero' }, cd.el),
    h('div', { class: 'desk' }, h('div', {}, knitted(h('h1'), title), h('p', { class: 'tag' }, text)),
      retry && h('button', { class: 'btn hot big wide', type: 'button', onclick: retry }, icon('again'), 'Opnieuw proberen'))), 'home');
}

// ---------------------------------------------------------------- the photos to send

const ui = {};
function table() {
  ui.name = h('input', { id: 'sender', maxlength: '24', autocomplete: 'name', placeholder: ' ', value: store.read('sender', ''), oninput: () => store.write('sender', ui.name.value.trim()) });
  ui.list = h('ul', { class: 'letters' }, stack.map((s) => s.el));
  ui.go = h('footer', { class: 'send-bar' });
  show('letters', h('main', { class: 'give letters-page' },
    h('header', {}, h('h2', {}, 'Van welk jaar zijn ze?'), h('p', { class: 'kicker' }, 'Weet je het niet precies? Typ het jaar dat je denkt. Geen idee? Laat het leeg.')),
    h('div', { class: 'who' }, labelled(ui.name, 'solo', 'Je naam (mag leeg)')),
    ui.list, ui.go), 'stage');
  foot();
}

function foot() {
  const n = stack.length, failed = stack.some((s) => s.failed);
  const busy = reading ? `Foto ${reading.n} van ${reading.of} wordt klaargezet…` : sending ? `Foto ${gone + 1} van ${gone + n} wordt verstuurd…` : '';
  ui.go.replaceChildren(
    h('p', { class: 'busy', role: 'status' }, busy),
    h('button', { class: 'btn big', type: 'button', disabled: sending || !!reading, onclick: pick }, icon('plus'), 'Meer foto’s'),
    h('button', { class: 'btn hot big', type: 'button', disabled: sending || !!reading || !n, onclick: send }, icon(failed ? 'again' : 'send'), failed ? 'Opnieuw proberen' : `Insturen${n ? ` (${n})` : ''}`));
}

function item(s) {
  const n = item.n = (item.n ?? 0) + 1;
  s.year = h('input', { id: `y${n}`, class: 'yr', inputmode: 'numeric', enterkeyhint: 'next', maxlength: '4', placeholder: ' ', autocomplete: 'off', value: s.hint?.year ?? '', 'aria-describedby': `n${n}`,
    oninput: () => { s.sure = true; s.year.value = s.year.value.replace(/\D/g, ''); say(s, ''); },
    onkeydown: (e) => { if (e.key !== 'Enter') return; e.preventDefault(); s.sure = true; const next = stack[stack.indexOf(s) + 1]; if (next) { next.year.focus(); next.el.scrollIntoView({ block: 'center' }); } else s.year.blur(); } });
  whole(s.year);
  s.what = h('input', { id: `w${n}`, maxlength: '60', placeholder: ' ', autocomplete: 'off' });
  s.note = h('p', { class: 'fine', id: `n${n}`, role: 'status' }, s.hint ? HINTS[s.hint.from] : '');
  s.drop = h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Foto ${n} niet insturen`, onclick: () => { stack.splice(stack.indexOf(s), 1); s.el.remove(); if (stack.length || reading) foot(); else front(); } }, icon('cross'));
  s.el = h('li', {}, h('figure', {}, h('img', { src: s.peek, alt: `Foto ${n}` })), h('div', { class: 'about' }, labelled(s.year, 'calendar', 'Jaartal'), s.note, labelled(s.what, 'text', 'Wie of wat? (mag leeg)')), s.drop);
  return s;
}
function say(s, text, bad = false) {
  s.note.textContent = text; s.note.className = bad ? 'error' : 'fine';
  if (bad && text) s.year.setAttribute('aria-invalid', 'true'); else s.year.removeAttribute('aria-invalid');
}

async function bring(chosen) {
  const list = chosen.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp|hei[cf])$/i.test(f.name));
  if (reading || sending || !chosen.length) return;
  if (!list.length) { toast('Dat zijn geen foto’s.'); return; }
  const failed = [];
  reading = { n: 0, of: list.length };
  if (document.body.dataset.screen !== 'letters') table();
  for (const f of list) {
    reading.n++; foot();
    try { const s = item(await letter(f)); stack.push(s); ui.list.append(s.el); }
    catch (e) { console.warn('Photo failed', e); failed.push(f.name); }
    await new Promise((ok) => setTimeout(ok));      // let the page breathe between photos
  }
  reading = null;
  if (stack.length) foot(); else front();
  if (failed.length) ask(`${plural(failed.length, 'foto', 'foto’s')} niet toegevoegd`, `Dit toestel kan ${failed.length === 1 ? 'dit bestand' : 'deze bestanden'} niet openen: ${failed.slice(0, 6).join(', ')}${failed.length > 6 ? ' en andere' : ''}.`, 'Begrepen', null);
}

// ---------------------------------------------------------------- sending

async function send() {
  for (const s of stack) if (s.year.value && !isYear(Number(s.year.value))) { say(s, `Kies een jaar tussen ${OLDEST} en ${new Date().getFullYear()}.`, true); s.el.scrollIntoView({ block: 'center' }); s.year.focus(); return; }
  const blank = stack.filter((s) => !s.year.value);
  if (blank.length && !await ask(`${plural(blank.length, 'foto', 'foto’s')} zonder jaartal`, 'De spelleider moet dat jaar dan zelf invullen. Een gok helpt al.', 'Toch insturen', 'Jaartal invullen', 'send')) { blank[0].el.scrollIntoView({ block: 'center' }); blank[0].year.focus(); return; }
  sending = true; gone = 0; awake(true);
  for (const s of stack) { s.failed = false; if (!s.year.hasAttribute('aria-invalid')) s.note.textContent = ''; }
  ui.list.inert = true; ui.name.disabled = true; document.body.classList.add('sending');
  const by = ui.name.value.trim();
  let why = null;
  for (const s of [...stack]) {
    foot(); s.el.classList.add('now'); s.el.scrollIntoView({ block: 'nearest' });
    try {
      const y = Number(s.year.value) || null;
      // A suggestion nobody looked at stays a suggestion, for the host to judge.
      const info = { y: s.sure || !s.hint ? y : null, t: s.what.value.trim(), by, hint: s.sure || !s.hint ? null : s.hint };
      const text = JSON.stringify(info);
      if (s.sealed?.text !== text) s.sealed = Object.assign(await seal(pub, info, s.photo), { text });
      await post(box, s.sealed);
      stack.splice(stack.indexOf(s), 1); s.el.remove(); gone++;
    } catch (e) {
      console.warn('Not sent', e.kind ?? e, e.detail ?? '');
      why = e.kind; s.failed = true; s.el.classList.remove('now');
      say(s, 'Nog niet verstuurd.', false); s.note.className = 'error';
      if (e.kind === 'offline' || e.kind === 'refused' || e.kind === 'busy') break;      // the others would go the same way
    }
  }
  sending = false; awake(false); document.body.classList.remove('sending');
  if (!stack.length) { thanks(); return; }
  ui.list.inert = false; ui.name.disabled = false; foot();
  ask(gone ? `${gone} verstuurd, ${stack.length} nog niet` : 'Nog niet verstuurd', TROUBLE[why] ?? 'Er ging iets mis. Probeer het opnieuw.', 'Begrepen', null);
}

function thanks() {
  show('give', h('main', { class: 'home give' }, h('div', { class: 'hero' }, cd.el),
    h('div', { class: 'desk' }, h('div', { role: 'status' }, knitted(h('h1'), 'Dankjewel!'), h('p', { class: 'tag' }, `${plural(gone, 'foto is', 'foto’s zijn')} ingestuurd. Welke er meedoen, blijft een verrassing.`)),
      h('button', { class: 'btn big wide', type: 'button', onclick: pick }, icon('plus'), 'Nog foto’s insturen'))), 'home');
  setTimeout(() => burst(root.querySelector('h1'), 60), 150);
}

addEventListener('beforeunload', (e) => { if (stack.length) e.preventDefault(); });

// ---------------------------------------------------------------- go

async function open() {
  box = boxIn(location.hash);
  if (!globalThis.isSecureContext) { stuck('Deze link werkt zo niet', 'Open de link die met https begint. Alleen dan kunnen je foto’s versleuteld vertrekken.'); return; }
  if (!box || !available()) { stuck('Er mist iets', 'Deze link is niet volledig. Vraag de juiste link aan wie je hem stuurde.'); return; }
  try { pub = await addressOf(box); front(); }
  catch (e) {
    console.warn(e);
    if (e.kind === 'offline' || e.kind === 'busy' || e.kind === 'broken') stuck('Even geen verbinding', TROUBLE[e.kind] ?? TROUBLE.offline, open);
    else stuck('Er mist iets', 'Deze link klopt niet of werkt niet meer. Vraag de juiste link aan wie je hem stuurde.');
  }
}
addEventListener('hashchange', () => { if (!stack.length) open(); });
open();
start();
