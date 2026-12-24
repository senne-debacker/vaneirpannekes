// A phone (or tablet, or laptop) that plays along: your own line, and the
// photo above it. The music only comes from the big screen.

import { h, icon } from './dom.js';
import { app, ask, awake, burst, deck, labelled, leave, list, nameOf, plural, scene, show, sideOf, sides, teamMark, timer, topbar } from './app.js';
import { Line } from './line.js';
import { year as yearPiece } from './knit.js';
import { CONFETTI, ERAS } from './palette.js';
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
  const screen = show('lobby', h('main', { class: 'waiting' }, bar(), body), 'home');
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
    line: h('section', { class: 'line', 'aria-label': 'Je tijdlijn' }),
    foot: h('footer', { class: 'controls' }),
  };
  const time = timer(), screen = show('game', h('main', { class: 'game playing' }, h('div', { class: 'top' }, bar(h('div', { class: 'now' }, ui.round, time.num), ui.purse), time.cord, ui.stage), ui.line, ui.foot), 'secret');
  // Between the clock and the buttons, which stay where they are while the line scrolls.
  const line = new Line(ui.line, choose, () => (app.view.phase === 'play' && !ui.foot.hidden ? [ui.line.previousElementSibling.getBoundingClientRect().bottom, ui.foot.getBoundingClientRect().top] : [0, innerHeight]));
  let pick = null, key = '', sent = null, miss = '';

  // With a photo you can also name the exact year, for a spark.
  const year = h('input', { id: 'say-year', placeholder: ' ', maxlength: '4', autocomplete: 'off', inputmode: 'numeric', enterkeyhint: 'send', 'aria-describedby': 'heard',
    oninput: () => { year.value = year.value.replace(/\D/g, ''); year.removeAttribute('aria-invalid'); if (miss) { miss = ''; paintHeard(); } } });
  const form = h('form', { class: 'guess', novalidate: true, onsubmit: say }, labelled(year, 'calendar', 'Welk jaar?'), h('button', { class: 'btn', type: 'submit' }, icon('arrow'), h('span', {}, 'Raad')));
  const heard = h('p', { class: 'heard', id: 'heard', role: 'status' });
  const power = (name, cost, does, t) => h('button', { class: 'power', type: 'button', onclick: () => send({ t }) }, icon(name), h('span', { class: 'cost' }, icon('spark'), cost), h('span', { class: 'does' }, does));
  const dim = power('half', DIM_COST, 'Helft weg', 'dim'), auto = power('wand', AUTO_COST, 'Leg voor mij', 'auto');
  const lockBtn = h('button', { class: 'btn hot lock', type: 'button', onclick: lockIn });
  const naming = h('div', { class: 'naming' }, form, heard);
  ui.foot.append(naming, h('div', { class: 'powers' }, dim, auto), lockBtn);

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
    if (year.value) send({ t: 'guess', year: year.value }); else year.focus();
  }

  function paintHeard() {
    const said = app.view.mine.year;
    heard.classList.toggle('idle', !miss && !said);
    heard.textContent = miss || (said ? `${app.view.teams ? 'Jullie gokken' : 'Je gokt'} ${said}. Klopt dat precies, dan krijg je een vonk.` : 'Precies juist is een vonk waard.');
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
    naming.hidden = !v.card.photo;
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
      year.value = v.mine.year ?? '';
      year.removeAttribute('aria-invalid');
      const late = v.mine.waiting && h('p', { class: 'late' }, 'Je speelt mee vanaf de volgende kaart.');
      ui.stage.className = `stage listening ${c.photo ? 'looking' : ''}`;
      ui.stage.replaceChildren(...[
        c.photo && h('button', { class: 'snap', type: 'button', 'aria-label': 'Bekijk de foto groot', onclick: zoom }, h('span', { class: 'loading' }), h('img', { alt: 'De foto', src: photoOf(c.id)?.data ?? '', hidden: !photoOf(c.id)?.data, onload: (e) => e.target.parentElement?.style.setProperty('--ratio', e.target.naturalWidth / e.target.naturalHeight) }), icon('zoom')), late].filter(Boolean));
    } else paintReveal(c);
  }

  function paintReveal(c) {
    const v = app.view, r = v.mine.result, era = decadeOf(c.y);
    const where = !r ? '' : r.before == null ? `Het hoort vóór ${r.after}.` : r.after == null ? `Het hoort na ${r.before}.` : r.before === r.after ? `Het hoort bij ${r.before}.` : `Het hoort tussen ${r.before} en ${r.after}.`;
    const text = !r ? 'Je speelt mee vanaf de volgende kaart.'
      : r.ok ? (r.solo ? `Alleen ${v.teams ? 'jullie hadden' : 'jij had'} het juist. Dat is een extra vonk.` : `Juist! De kaart ligt op ${v.teams ? 'jullie' : 'je'} lijn.`)
        : r.gap == null ? `De tijd is om. ${where}` : `Net niet. ${where}`;
    ui.stage.className = `stage reveal ${r?.ok ? 'ok' : 'no'}`;
    ui.stage.style.setProperty('--c', ERAS[era].hex);
    const big = h('p', { class: 'bigyear' });
    yearPiece(big, c.y, ERAS[era].hex);
    const pic = c.photo ? photoOf(c.id)?.data : c.art?.replace('100x100', '400x400');
    ui.stage.replaceChildren(
      h('div', { class: 'cover' }, h(c.photo ? 'button' : 'div', c.photo ? { type: 'button', 'aria-label': 'Bekijk de foto groot', onclick: zoom } : {}, h('img', { class: 'art', alt: '', src: pic ?? '' }))),
      h('div', { class: 'facts' }, big, (c.t || !c.photo) && h('h2', {}, c.t), c.a && h('p', { class: 'by' }, c.a),
        h('p', { class: 'verdict' }, r && icon(r.ok ? 'check' : 'cross'), text),
        r?.exact && h('p', { class: 'verdict' }, icon('spark'), 'Precies het juiste jaar! Een vonk erbij.')));
    scene.reveal(era, !!r?.ok);
    deck.fx(r?.ok ? 'lit' : 'miss');
    if (r?.ok) setTimeout(() => burst(ui.stage.querySelector('.cover'), 22, [ERAS[era].hex, ...CONFETTI]), 60);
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
    if (v.phase === 'play' && fresh) { pick = v.mine.points.find((p) => p.id === v.you)?.gap ?? null; scene.set('secret'); }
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
  screen.guess = (said) => {
    miss = said.year ? '' : 'Dat is geen jaartal. Probeer het opnieuw.';
    if (said.year) { deck.fx('pick'); year.blur(); } else year.setAttribute('aria-invalid', 'true');
    paintHeard();
  };
  screen.frame = (dt) => {
    line.draw(dt);
    const v = app.view, left = time.tick();
    // Out of time with a gap picked: that pick counts.
    if (left === 0 && pick != null && !v.mine.locked && leading() && sent !== v.card.n) { sent = v.card.n; lockIn(); }
  };
  screen.update();
}

// ---------------------------------------------------------------- the result

export function over() {
  const v = app.view, mine = me(), won = v.winners.includes(mine?.id), names = v.winners.map(nameOf);
  const ranked = [...sides()].sort((a, b) => b.years.length - a.years.length || b.sparks - a.sparks);
  const box = h('section', { class: 'line', 'aria-label': 'Je tijdlijn' });
  const screen = show('over', h('main', { class: 'over' }, bar(),
    h('section', { class: 'result' },
      h('h2', {}, won ? (names.length > 1 ? 'Gedeelde winst!' : v.teams ? 'Jullie winnen!' : 'Je wint!') : `${list(names)} ${names.length > 1 ? 'winnen' : 'wint'}`),
      mine && h('p', {}, `${v.teams ? 'Jullie lijn' : 'Je lijn'}: ${plural(mine.years.length, 'kaart', 'kaarten')}, van ${mine.years[0]} tot ${mine.years.at(-1)}.`),
      ranks(ranked), h('p', { class: 'fine' }, 'Een nieuw spel begint op het grote scherm.')),
    box), 'home');
  const line = new Line(box, () => {}), thumbs = () => new Map([...app.pictures].map(([id, p]) => [id, p.thumb]));
  const set = () => v.mine && line.set({ cards: v.mine.line, thumbs: thumbs(), ghost: null, pickable: false });
  set();
  screen.picture = set;
  screen.frame = (dt) => line.draw(dt);
  screen.close = () => line.destroy();
  if (won) { deck.fx('lit'); setTimeout(() => burst(document.querySelector('.result h2'), 40), 150); }
}
