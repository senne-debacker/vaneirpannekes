// A phone (or tablet, or laptop) that plays along: your own line, and the
// photo or the disc above it. The music only comes from the big screen.

import { h, icon } from './dom.js';
import { app, ask, awake, burst, cd, deck, labelled, leave, list, nameOf, plural, scene, show, sideOf, sides, teamMark, topbar } from './app.js';
import { Line } from './line.js';
import { yearInk } from './print.js';
import { ERAS, INKS } from './palette.js';
import { AUTO_COST, DIM_COST, TEAMS, decadeOf } from './engine.js';
import { ranks } from './host.js';

const send = (msg) => app.session?.send(msg);
const me = () => sideOf(app.view.you);
const captain = () => nameOf(me().captain);
const leading = () => !app.view.teams || me().captain === app.view.you;

async function quit() {
  if (app.view?.phase === 'over' || app.view?.phase === 'lobby' || await ask('Stoppen met spelen?', 'Je tijdlijn blijft bewaard zolang het spel loopt. Scan de code om terug te komen.', 'Stoppen', 'Verder spelen', 'exit')) { leave(); app.home(); }
}
const bar = (middle, right) => topbar(['Stoppen', quit], middle, right);

// ---------------------------------------------------------------- before the start

export function lobby() {
  awake(true);
  const body = h('section', { class: 'wait-in' });
  const screen = show('lobby', h('main', { class: 'waiting' }, bar(), h('div', { class: 'hero' }, cd.el), body), 'home', 0.6);
  screen.update = () => {
    const v = app.view, mine = v.players.find((p) => p.id === v.you), others = v.players.filter((p) => p !== mine);
    body.replaceChildren(...[
      h('h2', {}, `Je doet mee, ${mine?.name ?? ''}`),
      h('p', {}, 'Kijk naar het grote scherm. Het spel begint daar.'),
      v.teams && h('div', { class: 'crews' }, v.teams.map((t) => h('button', { class: 'crew', type: 'button', 'aria-pressed': String(t.k === mine?.team), onclick: () => send({ t: 'team', team: t.k }) },
        h('b', {}, ...teamMark(t.k)), h('small', {}, t.members.length ? list(t.members.map(nameOf)) : 'Nog niemand')))),
      !v.teams && others.length > 0 && h('p', { class: 'fine' }, `Ook in de kamer: ${list(others.map((p) => p.name))}.`),
    ].filter(Boolean));
  };
  screen.update();
}

// ---------------------------------------------------------------- the game

export function game() {
  awake(true);
  const ui = {
    round: h('p', { class: 'round' }), purse: h('p', { class: 'purse' }),
    stage: h('section', { class: 'stage', 'aria-live': 'polite' }),
    clock: h('p', { class: 'clock' }),
    line: h('section', { class: 'line', 'aria-label': 'Je tijdlijn' }),
    foot: h('footer', { class: 'controls' }),
  };
  const screen = show('game', h('main', { class: 'game playing' }, bar(ui.round, ui.purse), ui.stage, ui.line, ui.foot), 'secret', innerWidth < 720 ? 0.5 : 0.6);
  const line = new Line(ui.line, choose);
  let pick = null, key = '', tick = '', sent = null, asked = [], miss = '';

  // A field for each spark. Once it is right it shows the full answer and a tick.
  const said = {};
  for (const [part, name, label] of [['title', 'note', 'Liedje'], ['artist', 'mic', 'Artiest'], ['year', 'calendar', 'Welk jaar precies?']]) {
    const input = h('input', { id: `say-${part}`, placeholder: ' ', maxlength: part === 'year' ? '4' : '80', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'send', 'aria-describedby': 'heard', ...(part === 'year' && { inputmode: 'numeric' }),
      oninput: () => { if (part === 'year') input.value = input.value.replace(/\D/g, ''); input.removeAttribute('aria-invalid'); if (miss) { miss = ''; paintHeard(); } } });
    said[part] = { input, box: labelled(input, name, label) };
  }
  const parts = () => (app.view.card.photo ? ['year'] : ['title', 'artist']);
  const open = () => parts().filter((part) => !app.view.mine.named[part]);
  const guessBtn = h('button', { class: 'btn', type: 'submit' }, icon('arrow'), h('span', {}, 'Raad'));
  const form = h('form', { class: 'guess', novalidate: true, onsubmit: say }, said.title.box, said.artist.box, said.year.box, guessBtn);
  const heard = h('p', { class: 'heard', id: 'heard', role: 'status' });
  const power = (name, cost, does, t) => h('button', { class: 'power', type: 'button', onclick: () => send({ t }) }, icon(name), h('span', { class: 'cost' }, icon('spark'), cost), h('span', { class: 'does' }, does));
  const dim = power('half', DIM_COST, 'Streep de helft weg', 'dim'), auto = power('wand', AUTO_COST, 'Leg voor mij', 'auto');
  const lockBtn = h('button', { class: 'btn hot lock', type: 'button', onclick: lockIn });
  ui.foot.append(h('div', { class: 'naming' }, form, heard), h('div', { class: 'powers' }, dim, auto), lockBtn);

  function choose(g) {
    const v = app.view;
    if (v.phase !== 'play' || v.mine.locked || v.mine.waiting) return;
    pick = g; deck.fx('pick');
    if (v.teams) send({ t: 'point', gap: g });
    paintLine('ghost'); paintFoot();
  }
  function lockIn() {
    if (pick == null || app.view.phase !== 'play' || app.view.mine.locked || !leading()) return;
    deck.fx('lock'); navigator.vibrate?.(20);
    document.activeElement?.blur?.();
    send({ t: 'lock', gap: pick });
  }
  function say(e) {
    e.preventDefault();
    asked = open().filter((part) => said[part].input.value.trim());
    if (asked.length) send({ t: 'guess', ...Object.fromEntries(asked.map((part) => [part, said[part].input.value])) });
    else said[open()[0]]?.input.focus();
  }

  function paintHeard() {
    const { named, year } = app.view.mine, who = app.view.teams ? 'Jullie hebben' : 'Je hebt';
    heard.textContent = miss || (app.view.card.photo
      ? (year ? `${app.view.teams ? 'Jullie gokken' : 'Je gokt'} ${year}. Klopt dat precies, dan krijg je een vonk.` : 'Precies juist is een vonk waard.')
      : named.title && named.artist ? `${who} het liedje én de artiest.`
        : named.title ? `${who} het liedje. De artiest is nog een vonk waard.`
          : named.artist ? `${who} de artiest. Het liedje is nog een vonk waard.` : 'Elk juist antwoord is een vonk waard.');
  }

  const thumbs = () => new Map([...app.pictures].map(([id, p]) => [id, p.thumb]));
  function paintLine(focus) {
    const v = app.view, m = v.mine, playing = v.phase === 'play', r = playing ? null : m.result;
    const pins = new Map();
    if (playing && !m.locked) for (const p of m.points) if (p.id !== v.you) pins.set(p.gap, [pins.get(p.gap), nameOf(p.id)].filter(Boolean).join(', '));
    line.set({
      cards: m.line, thumbs: thumbs(), focus, pins,
      ghost: playing && !m.waiting ? (m.locked ? m.gap : pick) : null,
      pickable: playing && !m.locked && !m.waiting,
      dimmed: playing ? m.dimmed : [],
      missed: r && !r.ok ? { gap: r.right, card: v.card } : null,
      fresh: r?.ok ? v.card.id : null,
    });
  }

  function paintFoot() {
    const v = app.view, m = v.mine, s = me(), playing = v.phase === 'play' && !m.waiting;
    ui.purse.replaceChildren(icon('spark'), h('b', {}, s.sparks), h('span', { class: 'does' }, s.sparks === 1 ? 'vonk' : 'vonken'));
    ui.foot.hidden = !playing;
    if (!playing) return;
    for (const [part, { input, box }] of Object.entries(said)) {
      const got = m.named[part];
      box.hidden = !parts().includes(part);
      box.classList.toggle('done', !!got);
      input.readOnly = !!got;
      if (got) { input.value = got; input.removeAttribute('aria-invalid'); }
    }
    guessBtn.hidden = !v.card.photo && !!m.named.title && !!m.named.artist;
    dim.disabled = m.locked || m.dimmed.length > 0 || s.sparks < DIM_COST || m.line.length < 2;
    auto.disabled = m.locked || s.sparks < AUTO_COST;
    dim.hidden = auto.hidden = !leading();
    const left = sides().filter((p) => p.online && !p.waiting && !p.locked).length;
    lockBtn.disabled = m.locked || pick == null || !leading();
    lockBtn.replaceChildren(icon(m.locked ? 'check' : pick == null || !leading() ? 'tap' : 'lock'), m.locked ? (left ? `Vastgelegd. Nog ${left} te gaan` : 'Vastgelegd')
      : !leading() ? (pick == null ? `Wijs ${captain()} een plek aan` : `${captain()} legt het vast`)
        : pick == null ? (v.teams ? 'Jij bent kapitein. Tik een plek aan' : 'Tik een plek aan op je lijn') : 'Leg vast');
    paintHeard();
  }

  // ---- above the line

  const photoOf = (id) => app.pictures.get(id);
  function zoom() {
    const src = photoOf(app.view.card.id)?.data;
    if (!src) return;
    const d = h('dialog', { class: 'zoom', 'aria-label': 'De foto, groot', onclick: () => d.close() }, h('img', { src, alt: 'De foto' }), h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Sluiten' }, icon('cross')));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  function paintStage() {
    const v = app.view, c = v.card, k = `${v.phase}:${c.n}`;
    if (k === key) return;
    key = k;
    if (v.phase === 'play') {
      miss = '';
      document.querySelector('dialog.zoom')?.close();
      for (const { input } of Object.values(said)) { input.value = ''; input.removeAttribute('aria-invalid'); }
      if (c.photo && v.mine.year) said.year.input.value = v.mine.year;
      const late = v.mine.waiting && h('p', { class: 'late' }, 'Je speelt mee vanaf de volgende kaart.');
      ui.stage.className = `stage listening ${c.photo ? 'looking' : ''}`;
      ui.stage.replaceChildren(...[
        c.photo ? h('button', { class: 'snap', type: 'button', 'aria-label': 'Bekijk de foto groot', onclick: zoom }, h('span', { class: 'loading' }), h('img', { alt: 'De foto', src: photoOf(c.id)?.data ?? '', hidden: !photoOf(c.id)?.data, onload: (e) => e.target.parentElement?.style.setProperty('--ratio', e.target.naturalWidth / e.target.naturalHeight) }), icon('zoom')) : h('div', { class: 'ring' }, cd.el),
        ui.clock, late].filter(Boolean));
    } else paintReveal(c);
  }

  function paintReveal(c) {
    const v = app.view, r = v.mine.result, era = decadeOf(c.y);
    const where = !r ? '' : r.before == null ? `Het hoort vóór ${r.after}.` : r.after == null ? `Het hoort na ${r.before}.` : r.before === r.after ? `Het hoort bij ${r.before}.` : `Het hoort tussen ${r.before} en ${r.after}.`;
    const text = !r ? 'Je speelt mee vanaf de volgende kaart.'
      : r.ok ? (r.solo ? `Alleen ${v.teams ? 'jullie hadden' : 'jij had'} het juist. Dat is een extra vonk.` : `Juist! De kaart ligt op ${v.teams ? 'jullie' : 'je'} lijn.`)
        : r.gap == null ? `De tijd is om. ${where}` : `Net niet. ${where}`;
    ui.stage.className = `stage reveal ${r?.ok ? 'ok' : 'no'}`;
    ui.stage.style.setProperty('--c', ERAS[era].hex); ui.stage.style.setProperty('--ink-year', `url(${yearInk(era)})`);
    const pic = c.photo ? photoOf(c.id)?.data : c.art?.replace('100x100', '400x400');
    ui.stage.replaceChildren(
      h('div', { class: 'disc' }, cd.copy(300), h(c.photo ? 'button' : 'div', c.photo ? { type: 'button', 'aria-label': 'Bekijk de foto groot', onclick: zoom } : {}, h('img', { class: 'art', alt: '', src: pic ?? '' }))),
      h('div', { class: 'facts' }, h('p', { class: 'bigyear' }, c.y), (c.t || !c.photo) && h('h2', {}, c.t), c.a && h('p', { class: 'by' }, c.a),
        h('p', { class: 'verdict' }, r && icon(r.ok ? 'check' : 'cross'), text),
        r?.exact && h('p', { class: 'verdict' }, icon('spark'), 'Precies het juiste jaar! Een vonk erbij.')));
    scene.reveal(era, !!r?.ok);
    deck.fx(r?.ok ? 'lit' : 'miss');
    if (r?.ok) setTimeout(() => burst(ui.stage.querySelector('.disc'), 22, [ERAS[era].hex, ...INKS[era], '#ffffff']), 60);
    if (r?.solo || r?.exact) setTimeout(() => burst(ui.purse, 18), 350);
  }

  const onKey = (e) => {
    if (e.target.matches('input') || document.querySelector('dialog[open]')) return;
    const { phase, mine } = app.view;
    if (phase !== 'play' || mine.locked) return;
    if (/^Arrow/.test(e.key)) {
      e.preventDefault();
      const n = mine.line.length, step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      let g = pick == null ? (step > 0 ? -1 : n + 1) : pick;
      do g += step; while (mine.dimmed.includes(g));
      if (g >= 0 && g <= n) choose(g);
    } else if (e.key === 'Enter' && !e.target.matches('button, a')) lockIn();
  };
  addEventListener('keydown', onKey);
  screen.close = () => { line.destroy(); removeEventListener('keydown', onKey); document.querySelector('dialog.zoom')?.close(); };

  let was = '';
  screen.update = () => {
    const v = app.view, now = `${v.phase}:${v.card.n}`, fresh = now !== was;
    if (!v.mine) return;
    was = now;
    if (v.phase === 'play' && fresh) { tick = ''; pick = v.mine.points.find((p) => p.id === v.you)?.gap ?? null; scene.set('secret'); }
    if (pick != null && v.mine.dimmed.includes(pick)) pick = null;
    ui.round.textContent = `Ronde ${v.round}`;
    paintStage();
    paintLine(fresh && v.phase === 'reveal' ? (v.mine.result?.ok ? `c${v.card.id}` : 'missed') : null);
    paintFoot();
  };
  screen.picture = (id) => {
    if (app.view.card?.id === id) {
      const img = ui.stage.querySelector('.snap img, .art'), src = photoOf(id)?.data;
      if (img && src && img.getAttribute('src') !== src) { img.src = src; img.hidden = false; }
    }
    paintLine(null);
  };
  screen.guess = (hit) => {
    if ('year' in hit) {
      miss = hit.year ? '' : 'Dat is geen jaartal. Probeer het opnieuw.';
      if (hit.year) { deck.fx('pick'); said.year.input.blur(); } else said.year.input.setAttribute('aria-invalid', 'true');
      paintHeard();
      return;
    }
    const right = asked.filter((part) => hit[part]), wrong = asked.filter((part) => !hit[part] && !app.view.mine.named[part]);
    const name = { title: 'het liedje', artist: 'de artiest' };
    miss = wrong.length === 2 ? 'Geen van beide is juist. Probeer nog eens.'
      : wrong.length ? `${right.length ? `Je hebt ${name[right[0]]}. ` : ''}Dat is niet ${name[wrong[0]]}. Probeer nog eens.` : '';
    if (right.length) { deck.fx('spark'); burst(ui.purse, 16 * right.length); } else if (wrong.length) deck.fx('nope');
    for (const part of wrong) {
      const { input, box } = said[part];
      input.setAttribute('aria-invalid', 'true');
      box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
    }
    // Carry on typing where there is still a spark to earn.
    const next = wrong[0] ?? open().find((part) => !right.includes(part));
    if (next) { said[next].input.focus(); said[next].input.select(); }
    paintHeard();
  };
  screen.frame = (dt) => {
    line.draw(dt);
    const v = app.view, playing = v.phase === 'play', left = app.deadline ? Math.max(0, app.deadline - performance.now()) : null;
    Object.assign(cd, { left: left == null || !playing ? null : left / (v.settings.seconds * 1000), busy: false, playing: true, idle: 0 });
    const text = left == null || !playing ? '' : String(Math.ceil(left / 1000));
    if (ui.clock.textContent !== text) {
      ui.clock.textContent = text;
      ui.clock.classList.toggle('low', left != null && left < 10000);
      if (left > 0 && left < 5500 && text !== tick) { tick = text; deck.fx('tick'); }
    }
    // Out of time with a gap picked: that pick counts.
    if (playing && left === 0 && pick != null && !v.mine.locked && leading() && sent !== v.card.n) { sent = v.card.n; lockIn(); }
  };
  screen.update();
}

// ---------------------------------------------------------------- the result

export function over() {
  const v = app.view, mine = me(), won = v.winners.includes(mine?.id), names = v.winners.map(nameOf);
  const ranked = [...sides()].sort((a, b) => b.years.length - a.years.length || b.sparks - a.sparks);
  const box = h('section', { class: 'line', 'aria-label': 'Je tijdlijn' });
  const screen = show('over', h('main', { class: 'over' }, h('div', { class: 'hero' }, cd.el), bar(),
    h('section', { class: 'result' },
      h('h2', {}, won ? (names.length > 1 ? 'Gedeelde winst!' : v.teams ? 'Jullie winnen!' : 'Je wint!') : `${list(names)} ${names.length > 1 ? 'winnen' : 'wint'}`),
      mine && h('p', {}, `${v.teams ? 'Jullie lijn' : 'Je lijn'}: ${plural(mine.years.length, 'kaart', 'kaarten')}, van ${mine.years[0]} tot ${mine.years.at(-1)}.`),
      ranks(ranked), h('p', { class: 'fine' }, 'Een nieuw spel begint op het grote scherm.')),
    box), 'home', 0.6);
  const line = new Line(box, () => {}), thumbs = () => new Map([...app.pictures].map(([id, p]) => [id, p.thumb]));
  const set = () => v.mine && line.set({ cards: v.mine.line, thumbs: thumbs(), ghost: null, pickable: false });
  set();
  screen.picture = set;
  screen.frame = (dt) => line.draw(dt);
  screen.close = () => line.destroy();
  if (won) { deck.fx('lit'); setTimeout(() => burst(document.querySelector('.result h2'), 40), 150); }
}
