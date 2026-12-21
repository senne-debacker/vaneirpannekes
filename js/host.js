// The big screen: the room with its code, the card everyone is placing, and the
// answer. It never shows a year before the reveal, though it knows it.

import { h, icon } from './dom.js';
import { app, ask, awake, burst, calm, cd, deck, leave, list, nameOf, plural, scene, show, sides, soundControl, teamMark, toast, topbar } from './app.js';
import { Line } from './line.js';
import { yearInk } from './print.js';
import { ERAS, INKS } from './palette.js';
import { FEWEST, GENRES, GOALS, MAX_PLAYERS, TEAMS, decadeOf, pool } from './engine.js';
import { spaced } from './net.js';
import { files } from './photos.js';
import { path } from './qr.js';
import { album } from './album.js';

const send = (msg) => app.session?.send(msg);
export const link = () => `${location.origin}${location.pathname}?kamer=${app.view.code}`;

async function stop() {
  if (!app.view?.players.length || app.view.phase === 'over' || await ask('Stoppen met spelen?', 'De kamer sluit voor iedereen en de tijdlijnen zijn weg.', 'Stoppen', 'Verder spelen', 'exit')) { leave(); app.home(); }
}
const bar = (middle) => topbar(['Stoppen', stop], middle, soundControl());

export function qrCode(text) {
  const { size, d } = path(text), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', `-3 -3 ${size + 6} ${size + 6}`); s.setAttribute('class', 'qr'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'QR-code om mee te doen');
  s.setAttribute('shape-rendering', 'crispEdges');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d); s.append(p);
  return s;
}

// ---------------------------------------------------------------- the lobby

function settingRows(s) {
  const found = (patch) => pool(app.songs, { ...s, ...patch }).length;
  const change = (patch) => { const n = found(patch); if (n < FEWEST) toast(`Daar passen maar ${n} liedjes bij. Kies er een genre of decennium bij.`); else send({ t: 'settings', settings: patch }); };
  const choice = (name, label, key, options, hint) => h('fieldset', {}, h('legend', {}, icon(name), label),
    h('div', { class: 'seg' }, options.map(([v, text, pic]) => h('button', { type: 'button', 'aria-pressed': String(s[key] === v), onclick: () => change({ [key]: v }) }, pic && icon(pic), text))),
    hint && h('p', {}, hint));
  // With nothing picked every genre plays, so one tap is enough to hear only that one.
  const genre = (key, label, on, next) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => change({ genres: next }) }, icon(key), label);
  const n = app.view.photos;
  return [
    h('fieldset', {}, h('legend', {}, icon('photos'), 'Foto’s', h('small', {}, n ? `${n} klaar` : 'nog geen')),
      h('button', { class: 'btn wide', type: 'button', onclick: () => album(['Terug naar de kamer', () => { app.screen?.close?.(); app.screen = null; app.refresh(); }, 'prev']) }, icon(n ? 'photos' : 'plus'), n ? 'Foto’s bekijken of toevoegen' : 'Foto’s toevoegen')),
    n > 0 && choice('mix', 'Wat komt er het meest?', 'mix', [['songs', 'Liedjes', 'note'], ['even', 'Evenveel'], ['photos', 'Foto’s', 'photo']]),
    choice('trophy', 'Kaarten om te winnen', 'goal', GOALS.map((g) => [g, String(g)])),
    choice('timer', 'Tijd per kaart', 'seconds', [[30, '30s'], [45, '45s'], [60, '60s'], [90, '90s'], [0, 'Vrij']], s.seconds ? null : 'Het antwoord komt als iedereen klaar is, of als jij het toont.'),
    choice('shirt', 'Ploegen', 'teams', [[0, 'Geen'], [2, '2'], [3, '3'], [4, '4']], s.teams ? 'Elke ploeg deelt één tijdlijn. Iedereen wijst mee, en elke ronde legt een andere kapitein vast.' : null),
    h('fieldset', {}, h('legend', {}, icon('headphones'), 'Soort muziek', h('small', {}, plural(found({}), 'liedje', 'liedjes'))),
      h('div', { class: 'genres' }, genre('all', 'Alles', !s.genres.length, []),
        GENRES.map(([key, label]) => { const on = s.genres.includes(key); return genre(key, label, on, on ? s.genres.filter((g) => g !== key) : [...s.genres, key]); }))),
    h('fieldset', {}, h('legend', {}, icon('calendar'), 'Liedjes uit de jaren'),
      h('div', { class: 'eras' }, ERAS.slice(1).map((e, k) => {
        const i = k + 1, on = s.decades.includes(i);
        return h('button', { type: 'button', style: { '--c': e.hex }, 'aria-pressed': String(on), 'aria-label': e.label, onclick: () => {
          const next = on ? s.decades.filter((d) => d !== i) : [...s.decades, i];
          if (next.length < 2) toast('Laat minstens twee decennia aan staan.'); else change({ decades: next });
        } }, e.label.slice(-2));
      }))),
  ].filter(Boolean);
}

export function lobby() {
  awake(true);
  const people = h('ul', { class: 'people' }), panel = h('div', { class: 'settings' }), go = h('div', { class: 'lobby-go' });
  const copy = async () => { try { await navigator.clipboard.writeText(link()); toast('Link gekopieerd.'); } catch { prompt('Kopieer deze link:', link()); } };
  const screen = show('lobby', h('main', { class: 'lobby hosting' }, bar(),
    h('section', { class: 'lobby-a' },
      h('div', { class: 'join' }, qrCode(link()), h('div', {}, h('h2', {}, 'Scan en speel mee'),
        h('p', { class: 'kicker' }, 'Of surf naar ', h('b', {}, `${location.host}${location.pathname.replace(/(index\.html)?$/, '').replace(/\/$/, '')}`), ' en typ deze code'),
        h('p', { class: 'code' }, spaced(app.view.code)),
        h('button', { class: 'btn slim', type: 'button', onclick: copy }, icon('link'), 'Link kopiëren'))),
      people),
    h('section', { class: 'lobby-b' }, panel, go)), 'stage', 0.6);

  screen.update = () => {
    const v = app.view, n = v.players.length;
    const person = (p) => h('li', { class: p.online ? '' : 'away' }, h('span', { class: 'nm' }, p.name), p.bot && icon('robot'), h('small'),
      v.teams && h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Verplaats ${p.name} naar ploeg ${TEAMS[(p.team + 1) % v.teams.length]}`, onclick: () => send({ t: 'team', id: p.id, team: (p.team + 1) % v.teams.length }) }, icon('swap')),
      h('button', { class: 'iconbtn', type: 'button', 'aria-label': `Verwijder ${p.name}`, onclick: () => send({ t: 'kick', id: p.id }) }, icon('cross')));
    people.replaceChildren(...[
      ...(v.teams
        ? v.teams.flatMap((t) => [h('li', { class: 'team-head' }, h('b', {}, ...teamMark(t.k))), ...(t.members.length ? v.players.filter((p) => p.team === t.k).map(person) : [h('li', { class: 'empty' }, 'Nog niemand')])])
        : v.players.map(person)),
      !n && h('li', { class: 'empty' }, 'Wie scant, verschijnt hier.'),
      h('li', { class: 'add' }, n < MAX_PLAYERS && h('button', { class: 'btn slim', type: 'button', onclick: () => send({ t: 'bot' }) }, icon('robot'), 'Robot toevoegen'),
        v.teams && n > 2 && h('button', { class: 'btn slim', type: 'button', onclick: () => send({ t: 'shuffle' }) }, icon('swap'), 'Ploegen mengen')),
    ].filter(Boolean));
    panel.replaceChildren(...settingRows(v.settings));
    const crews = v.teams ? v.teams.filter((t) => t.members.length).length : 2;
    go.replaceChildren(h('button', { class: 'btn hot wide big', type: 'button', disabled: !n || crews < 2, onclick: () => { deck.unlock(); send({ t: 'start' }); } }, icon('play'), 'Start het spel'),
      h('p', {}, !n ? 'Wacht tot er iemand meedoet.' : crews < 2 ? 'Zet iemand in een tweede ploeg om te starten.' : ''));
  };
  screen.update();
}

// ---------------------------------------------------------------- the game

const apps = (c, song) => h('div', { class: 'apps' }, [
  ['spotify', 'Spotify', `https://open.spotify.com/search/${encodeURIComponent(`${c.a} ${c.t}`)}`],
  ['apple', 'Apple Music', song.url],
].map(([name, text, href]) => h('a', { class: 'btn ghost', href, target: '_blank', rel: 'noopener', 'aria-label': `Open in ${text}`, onclick: () => { if (deck.state === 'playing') deck.toggle(); } }, icon(name), text)));

export function game() {
  awake(true);
  const ui = {
    round: h('p', { class: 'round' }),
    stage: h('section', { class: 'stage', 'aria-live': 'polite' }),
    ring: h('div', { class: 'ring' }),
    play: h('button', { class: 'playbtn', type: 'button', onclick: () => deck.toggle() }),
    clock: h('p', { class: 'clock' }),
    trouble: h('div', { class: 'trouble' }),
    strip: h('ul', { class: 'strip' }),
    run: h('footer', { class: 'run' }),
  };
  const screen = show('game', h('main', { class: 'game hosting' }, bar(ui.round), ui.stage, ui.strip, ui.run), 'secret', 0.6);
  let key = '', url = null, tick = '';
  const card = () => app.view.card;
  const forget = () => { if (url) URL.revokeObjectURL(url); url = null; };

  /** The photo in its full size, with the small one in its place until it is read. */
  function photo() {
    const c = card(), known = app.book.get(c.id), img = h('img', { class: 'bigphoto', alt: 'De foto', src: known?.thumb ?? '', style: { '--ratio': known?.ratio ?? 1.33 } });
    forget();
    files(c.id).then((f) => { if (f && img.isConnected && card()?.id === c.id) { url = URL.createObjectURL(f.big); img.src = url; } });
    return img;
  }

  function paintPlay() {
    const c = card();
    ui.ring.className = `ring ${c.photo ? 'behind' : ''}`;
    ui.ring.replaceChildren(cd.el, ...(c.photo ? [] : [ui.play]));
    ui.stage.className = `stage listening ${c.photo ? 'looking' : ''}`;
    ui.stage.replaceChildren(...(c.photo ? [h('div', { class: 'sleeve' }, ui.ring, photo())] : [ui.ring]), ui.clock, ui.trouble);
    if (c.photo) deck.stop(); else deck.play(app.byId.get(c.id));
    trouble();
  }

  function trouble() {
    if (app.view?.phase !== 'play' || card().photo) { ui.trouble.replaceChildren(); return; }
    ui.play.replaceChildren(icon(deck.state === 'playing' || deck.state === 'loading' ? 'pause' : 'play'));
    ui.play.setAttribute('aria-label', deck.state === 'playing' ? 'Pauzeer de muziek' : 'Speel de muziek');
    ui.play.hidden = deck.state === 'failed' || deck.state === 'loading';
    ui.trouble.replaceChildren(...(deck.state === 'failed' ? [h('p', {}, 'Dit liedje laadt niet.'), h('button', { class: 'btn slim', type: 'button', onclick: () => send({ t: 'skip' }) }, icon('skip'), 'Ander liedje')] : []));
  }

  function paintReveal() {
    const c = card(), era = decadeOf(c.y), all = sides().filter((s) => s.result);
    const hit = all.filter((s) => s.result.ok), exact = all.filter((s) => s.result.exact), song = c.photo ? null : app.byId.get(c.id);
    ui.stage.className = `stage reveal ${c.photo ? 'looking' : ''} ${hit.length ? 'ok' : 'no'}`;
    ui.stage.style.setProperty('--c', ERAS[era].hex); ui.stage.style.setProperty('--ink-year', `url(${yearInk(era)})`);
    const year = h('p', { class: 'bigyear' }, c.y);
    const old = ui.stage.querySelector('.bigphoto');
    ui.stage.replaceChildren(
      c.photo ? h('div', { class: 'sleeve' }, h('div', { class: 'ring behind' }, cd.el), old ?? photo())
        : h('div', { class: 'disc' }, cd.copy(520), h('img', { class: 'art', alt: '', src: song.art.replace('100x100', '600x600'), width: 300, height: 300 })),
      h('div', { class: 'facts' }, year, (c.t || !c.photo) && h('h2', {}, c.t), c.a && h('p', { class: 'by' }, c.a),
        h('p', { class: 'verdict' }, icon(hit.length ? 'check' : 'cross'), hit.length === all.length && all.length > 1 ? 'Iedereen juist!' : hit.length ? `Juist: ${list(hit.map((s) => s.name))}` : 'Niemand juist'),
        exact.length > 0 && h('p', { class: 'verdict' }, icon('spark'), `Precies het jaar: ${list(exact.map((s) => s.name))}`),
        song && apps(c, song)));
    if (!calm.matches) {
      const from = performance.now(), start = c.y + (Math.random() < 0.5 ? -23 : 23);
      const spin = (t) => { const k = Math.min(1, (t - from) / 700), e = 1 - (1 - k) ** 3; year.textContent = Math.round(start + (c.y - start) * e); if (k < 1 && year.isConnected) requestAnimationFrame(spin); };
      requestAnimationFrame(spin);
    }
    scene.reveal(era, hit.length > 0);
    deck.fx(hit.length ? 'lit' : 'miss');
    if (hit.length) setTimeout(() => burst(ui.stage.querySelector('.disc, .sleeve'), 30, [ERAS[era].hex, ...INKS[era], '#ffffff']), 60);
  }

  function paintStrip() {
    const v = app.view, all = sides();
    ui.strip.classList.toggle('many', all.length > 8);
    ui.strip.replaceChildren(...all.map((p) => {
      const st = v.phase === 'reveal' && p.result ? (p.result.ok ? 'hit' : 'out') : p.locked ? 'done' : '';
      return h('li', { class: [st, !p.online && 'away'].filter(Boolean).join(' ') },
        h('span', { class: 'nm' }, ...(v.teams ? teamMark(p.k) : [p.name])),
        h('span', { class: 'state', 'aria-label': { hit: 'juist', out: 'fout', done: 'klaar' }[st] ?? null }, st === 'hit' || st === 'done' ? icon('check') : st === 'out' ? icon('cross') : null),
        h('span', { class: 'pips', role: 'img', 'aria-label': `${p.years.length} van ${v.settings.goal}` }, Array.from({ length: v.settings.goal }, (_, i) => h('i', p.years[i] ? { class: 'on', style: { '--c': ERAS[decadeOf(p.years[i])].hex } } : {}))),
        h('span', { class: 'sp' }, icon('spark'), p.sparks));
    }));
  }

  function paintRun() {
    const v = app.view;
    if (v.phase === 'play') {
      const left = sides().filter((p) => p.online && !p.waiting && !p.locked);
      ui.run.replaceChildren(
        h('button', { class: 'btn', type: 'button', onclick: () => send({ t: 'skip' }) }, icon('skip'), 'Overslaan'),
        h('p', { class: 'soon' }, !v.players.some((p) => p.online) ? 'Niemand is verbonden. Scan de code opnieuw.' : left.length <= 3 ? `Wacht op ${list(left.map((p) => p.name))}` : `Nog ${left.length} te gaan`),
        h('button', { class: 'btn', type: 'button', onclick: () => send({ t: 'reveal' }) }, icon('eye'), 'Toon het antwoord'));
    } else ui.run.replaceChildren(h('button', { class: 'btn', type: 'button', onclick: invite }, icon('plus'), 'Iemand erbij'), h('span'), h('button', { class: 'btn hot big', type: 'button', onclick: () => send({ t: 'next' }) }, icon(v.last ? 'trophy' : 'arrow'), v.last ? 'Wie wint?' : 'Volgende kaart'));
  }

  /** For whoever comes in late, or whose phone lost the page. */
  function invite() {
    const d = h('dialog', { class: 'ask invite', 'aria-label': 'Meedoen' }, h('h2', {}, 'Scan en speel mee'), qrCode(link()), h('p', { class: 'code' }, spaced(app.view.code)),
      h('p', { class: 'fine' }, 'Wie al meedeed, krijgt de eigen tijdlijn terug.'), h('button', { class: 'btn hot', type: 'button', onclick: () => d.close() }, 'Klaar'));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  const onKey = (e) => {
    if (e.target.matches('input, button, a') || document.querySelector('dialog[open]')) return;
    if (e.key === ' ') { e.preventDefault(); deck.toggle(); }
    if ((e.key === 'Enter' || e.key === 'ArrowRight') && app.view.phase === 'reveal') send({ t: 'next' });
  };
  const guard = (e) => { if (['play', 'reveal'].includes(app.view?.phase)) e.preventDefault(); };
  deck.addEventListener('state', trouble); addEventListener('keydown', onKey); addEventListener('beforeunload', guard);
  screen.close = () => { forget(); deck.stop(); deck.removeEventListener('state', trouble); removeEventListener('keydown', onKey); removeEventListener('beforeunload', guard); };

  screen.update = () => {
    const v = app.view, k = `${v.phase}:${v.card.n}`;
    ui.round.textContent = `Ronde ${v.round}`;
    if (k !== key) { key = k; tick = ''; if (v.phase === 'play') { scene.set('secret'); paintPlay(); } else paintReveal(); }
    paintStrip(); paintRun();
  };
  screen.frame = () => {
    const v = app.view, now = performance.now(), left = app.deadline ? Math.max(0, app.deadline - now) : null, playing = v.phase === 'play';
    Object.assign(cd, { left: left == null || !playing ? null : left / (v.settings.seconds * 1000), busy: playing && !v.card.photo && deck.state === 'loading', playing: deck.state === 'playing', idle: v.card.photo ? 0.18 : 0 });
    const text = left == null || !playing ? '' : String(Math.ceil(left / 1000));
    if (ui.clock.textContent !== text) {
      ui.clock.textContent = text;
      ui.clock.classList.toggle('low', left != null && left < 10000);
      if (left > 0 && left < 5500 && text !== tick) { tick = text; deck.fx('tick'); }
    }
  };
  screen.update();
}

// ---------------------------------------------------------------- the result

export function over() {
  const v = app.view, names = v.winners.map(nameOf), star = sides().find((p) => p.id === v.winners[0]);
  const ranked = [...sides()].sort((a, b) => b.years.length - a.years.length || b.sparks - a.sparks);
  const crew = v.teams && v.winners.length === 1 ? list(star.members.map(nameOf)) : '';
  const box = h('section', { class: 'line', 'aria-label': `De tijdlijn van ${star?.name}` });
  const screen = show('over', h('main', { class: 'over' }, h('div', { class: 'hero' }, cd.el), bar(),
    h('section', { class: 'result' },
      h('h2', {}, names.length > 1 ? `${list(names)} winnen samen` : `${names[0] ?? 'Niemand'} wint`),
      star && h('p', {}, `${crew ? `${crew}: ` : ''}${plural(star.years.length, 'kaart', 'kaarten')}, van ${star.years[0]} tot ${star.years.at(-1)}.`),
      ranks(ranked),
      h('div', { class: 'act' },
        h('button', { class: 'btn hot', type: 'button', onclick: () => { deck.unlock(); send({ t: 'again' }); } }, icon('again'), 'Nog een keer'),
        h('button', { class: 'btn', type: 'button', onclick: () => { leave(); app.home(); } }, icon('home'), 'Naar het begin'))),
    box), 'home', 0.6);
  const line = new Line(box, () => {});
  if (star) line.set({ cards: star.line, thumbs: new Map([...app.book].map(([id, c]) => [id, c.thumb])), ghost: null, pickable: false });
  screen.frame = (dt) => line.draw(dt);
  screen.close = () => line.destroy();
  deck.fx('lit'); setTimeout(() => burst(document.querySelector('.result h2'), 60), 150);
}

export const ranks = (ranked) => h('ol', { class: 'ranks' }, ranked.map((p) => h('li', {}, h('span', { class: 'nm' }, ...(app.view.teams ? teamMark(p.k) : [p.name])),
  h('span', { class: 'pips' }, p.years.map((y) => h('i', { class: 'on', style: { '--c': ERAS[decadeOf(y)].hex } }))), h('b', {}, p.years.length))));
