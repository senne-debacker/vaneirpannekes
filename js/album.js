// The photo book: where one person gathers the photos and gives each a year.
// Made for many photos at once: type a year, press Enter, on to the next. Photos
// that others send in land here too, and wait until you let them in.

import { h, icon } from './dom.js';
import { app, ask, labelled, plural, show, toast, topbar, whole } from './app.js';
import { ERAS } from './palette.js';
import { decadeOf, isYear, OLDEST } from './engine.js';
import * as photos from './photos.js';
import * as inbox from './inbox.js';
import { letterbox, why } from './letterbox.js';

const FROM = { naam: 'Voorstel uit de bestandsnaam.', bestand: 'Voorstel uit het bestand. Bij een scan klopt dat vaak niet.' };

/** back: [label, function, icon] for the button at the top left */
export async function album(back) {
  let cards = [], at = null, url = null, adding = null, stop = false, only = 'all', fetching = false, turning = false, turns = Promise.resolve();
  const file = h('input', { type: 'file', accept: 'image/*,.heic,.heif', multiple: true, hidden: true, onchange: () => { bring([...file.files]); file.value = ''; } });
  const copy = h('input', { type: 'file', accept: '.tijdlijn', hidden: true, onchange: () => { if (copy.files[0]) restore(copy.files[0]); copy.value = ''; } });
  const count = h('p', { class: 'round' }), body = h('div', { class: 'album-body' });
  const screen = show('album', h('main', { class: 'album' }, topbar([back[0], () => { stop = true; back[1](); }, back[2]], count), body, file, copy), 'stage');
  const here = () => app.screen === screen;

  // ---- adding

  const pick = () => file.click();
  async function bring(chosen) {
    const list = chosen.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp|hei[cf])$/i.test(f.name));
    if (!list.length || adding) { if (!adding && chosen.length) toast('Dat zijn geen foto’s.'); return; }
    photos.settle();
    const failed = [];
    adding = { n: 0, of: list.length };
    for (const f of list) {
      if (stop) break;
      adding.n++;
      if (here() && at == null) grid(); else head();
      try { cards.push(await photos.add(f)); }
      catch (e) {
        console.warn('Photo failed', e);
        if (e?.name === 'QuotaExceededError') { adding = null; grid(); ask('Er is geen plaats meer', 'De browser kan geen foto’s meer bewaren op dit toestel. De foto’s die je al had, zijn er nog.', 'Begrepen', null); return; }
        failed.push(f.name);
      }
    }
    adding = null;
    if (!here()) return;
    if (at == null) grid(); else head();
    if (failed.length) ask(`${plural(failed.length, 'foto', 'foto’s')} niet toegevoegd`, `Deze browser kan ${failed.length === 1 ? 'dit bestand' : 'deze bestanden'} niet openen: ${failed.slice(0, 6).join(', ')}${failed.length > 6 ? ' en andere' : ''}. Bewaar ze eerst als JPEG en probeer opnieuw.`, 'Begrepen', null);
  }

  async function keep() {
    const blob = await photos.pack(inbox.myBoxes());
    const a = h('a', { href: URL.createObjectURL(blob), download: `fotos-${new Date().toISOString().slice(0, 10)}.tijdlijn` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('Kopie bewaard bij je downloads. Er zitten familiefoto’s in, dus deel ze niet zomaar.');
  }
  async function restore(f) {
    if (adding) return;
    adding = { n: 0, of: 0 };
    try { await photos.unpack(f, (n, of) => { adding = { n, of }; if (here()) grid(); }, inbox.adopt); toast('De foto’s uit de kopie zijn toegevoegd.'); }
    catch (e) { console.warn(e); toast('Dat bestand is geen kopie van dit spel, of het is beschadigd.'); }
    adding = null; cards = await photos.all();
    if (here()) grid();
  }

  // ---- what others sent in

  /** Nothing is asked and nothing gets in the way: they appear, marked as new. */
  async function fetchNew(loud = false) {
    if (fetching || adding || stop || !inbox.available() || !inbox.signedIn() || document.visibilityState !== 'visible') return;
    fetching = true;
    let drawn = 0;
    try {
      const { n, bad } = await inbox.collect(async (id, { photo, ...info }) => {
        const card = `f-${id}`;
        if (!cards.some((c) => c.id === card)) {
          try { cards.push(await photos.add(new Blob([photo], { type: 'image/jpeg' }), { id: card, ...info, on: false, fresh: true })); }
          catch (e) { if (e?.name === 'QuotaExceededError') throw e; console.warn('Letter can’t be shown', id, e); return false; }
        }
        if (here() && performance.now() - drawn > 900) { if (at == null) grid(); else head(); drawn = performance.now(); }
        return true;
      });
      if (n) { photos.settle(); toast(`${plural(n, 'nieuwe foto', 'nieuwe foto’s')} binnengekregen.`); }
      else if (loud) toast(bad ? `${plural(bad, 'inzending', 'inzendingen')} kan ik niet openen.` : 'Er zijn nog geen nieuwe foto’s.');
    } catch (e) {
      console.warn('Letterbox', e.kind ?? e, e.detail ?? '');
      if (e?.name === 'QuotaExceededError') toast('Er is geen plaats meer in deze browser. De rest blijft wachten.');
      else if (loud || e.kind === 'login') toast(why(e));
    }
    fetching = false;
    if (here()) { if (at == null) grid(); else head(); }
  }

  // ---- all photos

  const out = (c) => c.on === false, fresh = () => cards.filter((c) => c.fresh);
  const todo = () => cards.filter((c) => !isYear(c.y) && !out(c));
  const hinted = () => todo().filter((c) => c.hint);
  function head() {
    const open = todo().length;
    count.textContent = adding ? `Foto ${adding.n} van ${adding.of || '…'} wordt toegevoegd` : at != null ? `Foto ${at + 1} van ${cards.length}` : cards.length ? `${plural(cards.filter(photos.plays).length, 'foto doet', 'foto’s doen')} mee${open ? `, ${open} zonder jaartal` : ''}` : 'Foto’s';
  }

  const tile = (c) => { const i = cards.indexOf(c), what = `${c.t || `Foto ${i + 1}`}, ${isYear(c.y) ? c.y : c.hint ? `misschien ${c.hint.year}` : 'nog geen jaartal'}`; return h('div', { class: `tile ${isYear(c.y) ? '' : 'open'} ${out(c) ? 'out' : ''}` },
    h('button', { class: 'look', type: 'button', 'data-id': c.id, onclick: () => (turning ? turn(c) : edit(i)), 'aria-label': `${turning ? 'Draai ' : ''}${what}${c.by ? `, van ${c.by}` : ''}` },
      h('img', { src: c.thumb, alt: '', loading: 'lazy' }),
      h('span', { class: 'tag-year', style: isYear(c.y) ? { '--c': ERAS[decadeOf(c.y)].hex } : {} }, isYear(c.y) ? [h('i'), c.y] : c.hint ? `${c.hint.year}?` : '?')),
    turning ? h('span', { class: 'pick turn' }, h('i', {}, icon('again'))) : h('button', { class: 'pick', type: 'button', 'aria-pressed': String(!out(c)), 'aria-label': `${what}: laat meedoen`, onclick: () => choose(c, i) }, h('i', {}, icon('check')))); };

  /** Turned one after the other, so quick taps all count. */
  function turn(c) {
    turns = turns.then(() => photos.turn(c)).then(() => { const img = here() && body.querySelector(`[data-id="${c.id}"] img`); if (img) img.src = c.thumb; })
      .catch((e) => { console.warn('Turn failed', e); toast('Deze foto draaien lukt niet.'); });
    return turns;
  }
  const turnMode = (on) => { turning = on; grid(); scrollTo(0, 0); };

  async function choose(c, i) {
    Object.assign(c, { on: out(c), fresh: false });
    await photos.save(c);
    if (!here() || at != null) return;
    grid();
    body.querySelectorAll('.pick')[only === 'all' ? i : 0]?.focus({ preventScroll: true });
  }
  async function welcome() {
    for (const c of fresh()) { Object.assign(c, { on: true, fresh: false }); await photos.save(c); }
    only = 'all';
    if (here()) grid();
  }

  /** Which photos to show. Only worth asking once there is something to choose between. */
  const VIEWS = [['all', 'Alle', () => true], ['fresh', 'Nieuw', (c) => c.fresh], ['in', 'Doet mee', (c) => !out(c)], ['out', 'Niet mee', (c) => out(c) && !c.fresh]];
  function filter() {
    if (!cards.some(out)) { only = 'all'; return false; }
    return h('div', { class: 'seg sift', role: 'group', 'aria-label': 'Welke foto’s je ziet' }, VIEWS.map(([key, label, is]) => { const n = cards.filter(is).length; return h('button', { type: 'button', 'aria-pressed': String(only === key), disabled: !n && only !== key, onclick: () => { only = key; grid(); } }, label, h('small', {}, n)); }));
  }

  function grid() {
    at = null; forget(); head();
    body.className = 'album-body';
    if (!cards.length) {
      body.replaceChildren(h('div', { class: 'none' }, icon('photos'), h('h2', {}, adding ? 'Even geduld' : 'Nog geen foto’s'),
        h('p', {}, 'Kies er zoveel je wilt in één keer. Daarna geef je elke foto een jaartal.'),
        h('div', { class: 'act' }, h('button', { class: 'btn hot big', type: 'button', disabled: !!adding, onclick: pick }, icon('plus'), 'Foto’s toevoegen'), h('button', { class: 'btn big', type: 'button', disabled: !!adding, onclick: () => copy.click() }, icon('open'), 'Kopie openen'), sharer('big')),
        h('p', { class: 'fine' }, 'De foto’s blijven op dit toestel, in deze browser. Ze komen niet op de website. Tijdens het spel stuurt dit toestel ze rechtstreeks naar de gsm’s die meespelen.')));
      return;
    }
    const open = todo().length, sure = hinted().length, n = fresh().length, sift = filter(), shown = cards.filter(VIEWS.find(([key]) => key === only)[2]);
    body.replaceChildren(...[
      turning ? h('div', { class: 'tools turning' }, h('p', {}, icon('again'), 'Tik op een foto en ze draait.'), h('button', { class: 'btn hot', type: 'button', onclick: () => turnMode(false) }, icon('check'), 'Klaar')) : h('div', { class: 'tools' },
        n > 0 && h('button', { class: 'btn hot', type: 'button', onclick: () => edit(cards.findIndex((c) => c.fresh)) }, icon('eye'), `${plural(n, 'nieuwe foto', 'nieuwe foto’s')} bekijken`),
        n > 1 && only === 'fresh' && h('button', { class: 'btn', type: 'button', onclick: welcome }, icon('check'), `Alle ${n} laten meedoen`),
        open > 0 && h('button', { class: `btn ${n ? '' : 'hot'}`, type: 'button', onclick: () => edit(cards.indexOf(todo()[0])) }, icon('calendar'), 'Jaartallen invullen'),
        h('button', { class: `btn ${open || n ? '' : 'hot'}`, type: 'button', disabled: !!adding, onclick: pick }, icon('plus'), 'Foto’s toevoegen'),
        sure > 1 && h('button', { class: 'btn', type: 'button', onclick: accept }, icon('check'), `${sure} voorstellen overnemen`),
        sharer(),
        h('button', { class: 'btn', type: 'button', disabled: !!adding, onclick: () => turnMode(true) }, icon('again'), 'Foto’s draaien'),
        !adding && cards.some(photos.plays) && h('a', { class: 'btn', href: 'tv/#fotos' }, icon('tv'), 'Diavoorstelling')),
      sift,
      shown.length ? h('div', { class: 'tiles' }, shown.map(tile)) : h('p', { class: 'kicker' }, 'Hier staat nu niets.'),
      !turning && h('div', { class: 'tools after' },
        h('button', { class: 'btn', type: 'button', disabled: !!adding, onclick: keep }, icon('save'), 'Kopie bewaren'),
        h('button', { class: 'btn', type: 'button', disabled: !!adding, onclick: () => copy.click() }, icon('open'), 'Kopie openen'),
        h('button', { class: 'btn', type: 'button', disabled: !!adding, onclick: wipe }, icon('bin'), 'Alles wissen')),
      h('p', { class: 'fine' }, 'De foto’s blijven op dit toestel, in deze browser. Een kopie is handig als reserve, of om ze op een ander toestel te openen.')].filter(Boolean));
  }
  const sharer = (size = '') => inbox.available() && h('button', { class: `btn ${size}`, type: 'button', onclick: () => letterbox(() => fetchNew()) }, icon('send'), 'Laat insturen');

  async function accept() {
    const some = hinted();
    if (!await ask(`${some.length} voorstellen overnemen?`, 'De jaartallen komen uit het bestand of de bestandsnaam. Bij ingescande foto’s kloppen ze vaak niet, dus kijk ze daarna nog eens na.', 'Overnemen')) return;
    for (const c of some) { c.y = c.hint.year; await photos.save(c); }
    if (here()) grid();
  }
  async function wipe() {
    if (!await ask('Alle foto’s wissen?', `${plural(cards.length, 'foto verdwijnt', 'foto’s verdwijnen')} van dit toestel, met de jaartallen erbij. Dat kun je niet ongedaan maken.`, 'Alles wissen', 'Annuleren', 'bin')) return;
    await photos.clear(); cards = [];
    grid();
  }

  // ---- one photo

  const forget = () => { if (url) URL.revokeObjectURL(url); url = null; };
  async function edit(i) {
    if (!cards[i]) { grid(); return; }
    at = i; forget(); head();
    const c = cards[i], blank = !isYear(c.y);
    const img = h('img', { src: c.thumb, alt: c.t || 'De foto' });
    const year = h('input', { id: 'year', inputmode: 'numeric', maxlength: '4', placeholder: ' ', autocomplete: 'off', value: blank ? c.hint?.year ?? '' : c.y, 'aria-describedby': 'year-note', oninput: () => { year.value = year.value.replace(/\D/g, ''); note.textContent = ''; note.className = 'fine'; year.removeAttribute('aria-invalid'); } });
    whole(year);
    const what = h('input', { id: 'what', maxlength: '60', placeholder: ' ', autocomplete: 'off', value: c.t });
    const note = h('p', { class: 'fine', id: 'year-note', role: 'status' }, blank && c.hint ? FROM[c.hint.from] : '');
    const wrong = (text) => { note.textContent = text; note.className = 'error'; year.setAttribute('aria-invalid', 'true'); year.focus(); year.select(); };
    /** Keep what was typed. An empty year is fine: that photo just isn't played yet. */
    const save = async (must, more = {}) => {
      const y = year.value ? Number(year.value) : null;
      if (y == null ? must : !isYear(y)) { wrong(y == null ? 'Vul een jaartal in, of sla de foto over.' : `Kies een jaar tussen ${OLDEST} en ${new Date().getFullYear()}.`); return false; }
      // A suggestion only counts once someone says so with the main button.
      const next = !must && blank && y === c.hint?.year ? null : y, t = what.value.trim();
      if (next !== c.y || t !== c.t || Object.keys(more).length) { Object.assign(c, { y: next, t }, more); await photos.save(c); }
      return true;
    };
    const go = async (to, must = false, more) => { if (await save(must, more)) { if (to == null) grid(); else edit(to); } };
    // First everything that still waits for your verdict, then what only lacks a year.
    const nextOpen = () => { const n = cards.length, after = (is) => { for (let k = 1; k < n; k++) if (is(cards[(i + k) % n])) return (i + k) % n; return null; }; return after((x) => x.fresh) ?? after((x) => !isYear(x.y) && !out(x)); };
    const full = async () => { const f = await photos.files(c.id); if (at === i && f && here() && body.contains(img)) { forget(); url = URL.createObjectURL(f.big); img.src = url; } };
    const turnBtn = h('button', { class: 'btn wide turn', type: 'button', onclick: async () => { turnBtn.disabled = true; await turn(c); await full(); turnBtn.disabled = false; } }, icon('again'), 'Draaien');
    const step = (d, name, label) => h('button', { class: 'iconbtn', type: 'button', 'aria-label': label, disabled: !cards[i + d], onclick: () => go(i + d) }, icon(name));
    body.className = 'album-body one';
    body.replaceChildren(
      h('figure', {}, img),
      h('form', { class: 'card', novalidate: true, onsubmit: (e) => { e.preventDefault(); go(nextOpen(), !out(c) || c.fresh, c.fresh ? { on: true, fresh: false } : {}); } },
        h('div', { class: 'steps' }, step(-1, 'prev', 'Vorige foto'), h('button', { class: 'btn slim', type: 'button', onclick: () => go(null) }, icon('all'), 'Alle foto’s'), step(1, 'next', 'Volgende foto')),
        c.by && h('p', { class: 'from' }, icon('solo'), `Van ${c.by}`),
        labelled(year, 'calendar', 'Jaartal'), note,
        labelled(what, 'text', 'Wie of wat? (mag leeg)'),
        h('p', { class: 'fine' }, 'Dit tekstje verschijnt pas samen met het antwoord.'),
        h('button', { class: 'btn hot wide', type: 'submit' }, icon('check'), c.fresh ? 'Laat meedoen' : nextOpen() == null ? 'Klaar' : 'Bewaren en volgende'),
        turnBtn,
        h('button', { class: 'btn wide', type: 'button', onclick: () => (out(c) && !c.fresh ? go(i, false, { on: true }) : go(c.fresh ? nextOpen() : i, false, { on: false, fresh: false })) }, icon(out(c) && !c.fresh ? 'check' : 'cross'), out(c) && !c.fresh ? 'Toch laten meedoen' : 'Niet laten meedoen'),
        h('button', { class: 'btn wide', type: 'button', onclick: async () => {
          if (!await ask('Deze foto wissen?', 'Ze verdwijnt alleen uit dit spel. Het bestand op je toestel blijft staan.', 'Wissen', 'Annuleren', 'bin')) return;
          await photos.remove(c.id); cards.splice(i, 1);
          if (cards.length) edit(Math.min(i, cards.length - 1)); else grid();
        } }, icon('bin'), 'Foto wissen')));
    if (matchMedia('(pointer: fine)').matches) { year.focus(); year.select(); }
    await full();
  }

  // Dropping photos anywhere on the page works too.
  const over = (e) => { e.preventDefault(); document.body.classList.toggle('dropping', e.type === 'dragover'); if (e.type === 'drop') bring([...e.dataTransfer.files]); };
  for (const t of ['dragover', 'dragleave', 'drop']) addEventListener(t, over);
  const round = setInterval(fetchNew, 30000);
  screen.close = () => { stop = true; clearInterval(round); forget(); document.body.classList.remove('dropping'); for (const t of ['dragover', 'dragleave', 'drop']) removeEventListener(t, over); };

  try { cards = await photos.all(); } catch (e) { console.warn(e); toast('Deze browser kan hier geen foto’s bewaren. Een privévenster is vaak de oorzaak.'); }
  if (here()) { grid(); fetchNew(); }
}
