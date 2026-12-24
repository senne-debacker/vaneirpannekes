// The rules. No DOM and no network, so it runs the same on the big screen and
// in the tests.
//
// A round is one card, a song or a photo, and everyone places it on their own
// line. The big screen runs the game and doesn't play. A card's year leaves
// this file only once the answer is shown: see view().
//
// A "side" is whatever owns a line and a purse of sparks: each player, or each
// team when teams are on. In a team everyone can guess and point at a gap, and
// one captain per round, taken in turn, locks it in.

import { judge } from './match.js';

export const SCREEN = 'screen';      // the seat of the big screen, which sees everything
export const MAX_SPARKS = 5;
export const DIM_COST = 1;
export const AUTO_COST = 3;
export const MAX_PLAYERS = 16;
export const TEAMS = ['Vinyl', 'Cassette', 'Radio', 'Jukebox'];
export const GOALS = [5, 7, 10, 15];
export const TIMES = [30, 45, 60, 90, 0];
/** How many photos and songs go in every handful. */
export const MIXES = { songs: [1, 2], even: [1, 1], photos: [2, 1] };

// Decade 0 is everything before 1950. Songs start in decade 1.
export const DECADES = [1, 2, 3, 4, 5, 6, 7, 8];
export const decadeOf = (year) => (year < 1950 ? 0 : Math.min(8, Math.floor((year - 1950) / 10) + 1));

// Each song has one of these. No genre picked means all of them.
export const GENRES = [['pop', 'Pop'], ['rock', 'Rock'], ['metal', 'Metal'], ['indie', 'Indie'], ['soul', 'Soul'], ['disco', 'Disco'], ['dance', 'Dance'], ['hiphop', 'Hiphop'], ['latin', 'Latin'], ['country', 'Country'], ['jazz', 'Jazz']];
export const FEWEST = 25;            // songs a choice must leave to play with

export const OLDEST = 1840;
export const isYear = (y, now = new Date().getFullYear()) => Number.isInteger(y) && y >= OLDEST && y <= now;

/** The songs to play with: our own list as it is, or all of them by genre and decade. */
export const LISTS = ['ours', 'all'];
export const pool = (songs, { list = 'all', genres = [], decades = DECADES }) => list === 'ours' ? songs.filter((s) => s.ours) :
  songs.filter((s) => decades.includes(decadeOf(s.y)) && (!genres.length || genres.includes(s.g)));

/** Can a card from `year` sit in gap `gap` of a line already sorted by year? */
export function fits(line, gap, year) {
  return (gap === 0 || line[gap - 1].y <= year) && (gap === line.length || year <= line[gap].y);
}
const place = (line, year) => { let gap = 0; while (!fits(line, gap, year)) gap++; return gap; };

export const cleanName = (name) =>
  String(name ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 16) || 'Speler';

/** A card once its year may be known. */
const face = (c) => (c.photo ? { id: c.id, y: c.y, t: c.t, photo: true } : { id: c.id, y: c.y, t: c.t, a: c.a });

export class Game {
  /** photos: {id, y, t}, where t is the caption. seen: ids of cards played in earlier games. */
  constructor({ songs, photos = [], seen = [], settings = {}, rng = Math.random, now = Date.now }) {
    this.songs = songs;
    this.setPhotos(photos);
    this.seen = new Set(seen);
    this.rng = rng;
    this.now = now;
    this.settings = { goal: 10, seconds: 60, mix: 'even', teams: 0, list: 'all', genres: [], decades: [...DECADES] };
    this.configure({ list: 'ours' });   // unless there is no such list
    this.players = [];
    this.teams = [];
    this.phase = 'lobby';
    this.configure(settings);
    this.#reset();
  }

  #reset() {
    Object.assign(this, { round: 0, count: this.count ?? 0, card: null, deadline: 0, deck: [], film: [], bag: [], winners: [], last: false });
  }

  /** Photos without a year, and those you left out, don't play. */
  setPhotos(photos) { this.photos = photos.filter((p) => isYear(p.y) && p.on !== false).map(({ id, y, t }) => ({ id, y, t: t ?? '', photo: true })); }

  configure(next) {
    const s = this.settings;
    if (GOALS.includes(next.goal)) s.goal = next.goal;
    if (TIMES.includes(next.seconds)) s.seconds = next.seconds;
    if (Object.hasOwn(MIXES, next.mix ?? '')) s.mix = next.mix;
    if ([0, 2, 3, 4].includes(next.teams) && this.phase === 'lobby') { s.teams = next.teams; this.#muster(); }
    // What to play. A choice that leaves too few songs is refused as a whole.
    const want = { list: s.list, genres: s.genres, decades: s.decades };
    if (LISTS.includes(next.list)) want.list = next.list;
    if (Array.isArray(next.genres)) want.genres = GENRES.map(([k]) => k).filter((k) => next.genres.includes(k));
    if (Array.isArray(next.decades)) {
      const picked = DECADES.filter((d) => next.decades.includes(d));
      if (picked.length >= 2) want.decades = picked;
    }
    if (pool(this.songs, want).length >= FEWEST) Object.assign(s, want);
  }

  player(id) { return this.players.find((p) => p.id === id); }

  // ---- Sides --------------------------------------------------------------

  get sides() { return this.settings.teams ? this.teams : this.players; }

  /** The side a player (or a team's own id) belongs to. */
  sideOf(id) {
    if (!this.settings.teams) return this.player(id);
    const p = this.player(id);
    return this.teams.find((t) => (p ? t.k === p.team : t.id === id));
  }

  members(side) { return this.settings.teams ? this.players.filter((p) => p.team === side.k) : [side]; }
  #here(side) { return this.members(side).some((p) => p.online); }

  /** Make the teams the settings ask for, and find a seat for anyone without one. */
  #muster() {
    const n = this.settings.teams;
    this.teams = Array.from({ length: n }, (_, k) => this.teams.find((t) => t.k === k)
      ?? { id: `t${k}`, k, name: `Team ${TEAMS[k]}`, captain: null, at: -1, line: [], sparks: 0, ...this.#blank() });
    for (const p of this.players) if (!(Number.isInteger(p.team) && p.team < n)) p.team = null;
    if (n) for (const p of this.players) p.team ??= this.#smallest();
  }

  #smallest() {
    return [...this.teams].sort((a, b) => this.members(a).length - this.members(b).length || a.k - b.k)[0].k;
  }

  setTeam(id, k) {
    const p = this.player(id);
    if (this.phase !== 'lobby' || !p || !this.teams.some((t) => t.k === k)) return false;
    p.team = k;
    return true;
  }

  shuffleTeams() {
    if (this.phase !== 'lobby' || !this.settings.teams) return false;
    const order = this.#shuffle([...this.players.filter((p) => !p.bot)]).concat(this.players.filter((p) => p.bot));
    order.forEach((p, i) => { p.team = i % this.settings.teams; });
    return true;
  }

  /** The captaincy goes round the people in a team; robots only lead a team of robots. */
  #appoint(team, next) {
    const here = this.members(team).filter((p) => p.online), people = here.filter((p) => !p.bot);
    const able = people.length ? people : here;
    if (next) team.at++;
    else if (able.some((p) => p.id === team.captain)) return;
    team.captain = able.length ? able[Math.max(0, team.at) % able.length].id : null;
  }

  add({ id, name, bot = false, team = null }) {
    if (this.players.length >= MAX_PLAYERS) return null;
    const base = cleanName(name);
    let unique = base;
    for (let n = 2; this.players.some((p) => p.name === unique); n++) unique = `${base.slice(0, 13)} ${n}`;
    const p = { id, name: unique, bot, online: true, team: null, point: null, line: [], sparks: 0, ...this.#blank() };
    this.players.push(p);
    if (this.settings.teams) {
      p.team = this.teams.some((t) => t.k === team) ? team : this.#smallest();
      return p;
    }
    // Someone arriving mid-game starts level with whoever is in last place.
    if (this.phase === 'play' || this.phase === 'reveal') {
      const others = this.players.filter((q) => q !== p).map((q) => q.line.length);
      this.#deal(p, Math.max(1, Math.min(...others, this.settings.goal - 1)));
      p.waiting = this.phase === 'play';
    }
    return p;
  }

  remove(id) {
    const at = this.players.findIndex((p) => p.id === id);
    if (at < 0) return;
    this.players.splice(at, 1);
    this.#relieve();
    this.#maybeReveal();
  }

  setOnline(id, online) {
    const p = this.player(id);
    if (p) { p.online = online; this.#relieve(); this.#maybeReveal(); }
  }

  /** Replace a captain who has dropped out. */
  #relieve() { if (this.settings.teams && this.phase === 'play') for (const t of this.active()) this.#appoint(t, false); }

  #blank() {
    return { locked: false, gap: null, auto: false, dimmed: [], named: { title: false, artist: false }, year: null, result: null, waiting: false };
  }

  // ---- Cards --------------------------------------------------------------

  #shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /** Shuffle cards into a pile that spreads the decades evenly, so one busy era can't dominate. */
  #spread(cards) {
    const piles = new Map();
    for (const x of this.#shuffle(cards)) piles.set(decadeOf(x.y), [...(piles.get(decadeOf(x.y)) ?? []), x]);
    // One from every decade per lap. A decade with only a card or two skips laps,
    // or the same one would open every game.
    return [...piles.values()]
      .flatMap((pile) => pile.map((x, i) => [x, (i + this.rng()) * Math.max(1, 8 / pile.length)]))
      .sort((a, b) => b[1] - a[1]).map(([x]) => x);
  }

  #used() {
    const used = new Set(this.sides.flatMap((p) => p.line.map((s) => s.id)));
    if (this.card) used.add(this.card.id);
    return used;
  }

  #song() {
    if (!this.deck.length) {
      const used = this.#used(), fresh = (wish) => pool(this.songs, wish).filter((x) => !used.has(x.id));
      // A long game can use up a small choice. Then drop the list and the genres, rather than stop.
      const left = fresh(this.settings), cards = left.length ? left : fresh({ ...this.settings, list: 'all', genres: [] });
      // Songs from earlier games go to the bottom of the pile, until all have had their turn.
      if (cards.every((x) => this.seen.has(x.id))) for (const x of cards) this.seen.delete(x.id);
      this.deck = [true, false].flatMap((heard) => this.#spread(cards.filter((x) => this.seen.has(x.id) === heard)));
    }
    return this.deck.pop();
  }

  /** Photos from earlier games stay out until every photo has had its turn. A game never repeats one. */
  #photo() {
    if (!this.film.length && !this.filmed) {
      this.filmed = true;
      let fresh = this.photos.filter((p) => !this.seen.has(p.id));
      if (!fresh.length) { fresh = [...this.photos]; for (const p of fresh) this.seen.delete(p.id); }
      this.film = this.#spread(fresh);
    }
    return this.film.pop();
  }

  /** Photos and songs come mixed, in small handfuls, so neither runs on for long. */
  #draw() {
    if (!this.bag.length) {
      const [photos, songs] = MIXES[this.settings.mix];
      this.bag = this.#shuffle([...Array(photos).fill(true), ...Array(songs).fill(false)]);
    }
    const card = this.bag.pop() ? this.#photo() ?? this.#song() : this.#song() ?? this.#photo();
    if (card) { this.count++; this.seen.add(card.id); }
    return card;
  }

  /** The cards you start with are songs, so no photo is spent on them. */
  #deal(p, count) {
    for (let i = 0; i < count; i++) { const s = this.#song(); if (s) p.line.push(s); }
    p.line.sort((a, b) => a.y - b.y);
  }

  // ---- Rounds -------------------------------------------------------------

  start() {
    if (this.phase !== 'lobby' || !this.players.length) return false;
    if (this.settings.teams) {
      const crewed = this.teams.filter((t) => this.members(t).length);
      if (crewed.length < 2) return false;
      this.teams = crewed;
      for (const t of this.teams) t.at = -1;
    }
    this.#reset();
    this.filmed = false;
    for (const p of this.sides) Object.assign(p, { line: [], sparks: 0 }, this.#blank());
    for (const p of this.sides) this.#deal(p, 1);
    return this.next();
  }

  /** The sides placing a card this round. */
  active() { return this.sides.filter((s) => !s.waiting && this.members(s).length); }

  #clock() { this.deadline = this.settings.seconds ? this.now() + this.settings.seconds * 1000 : 0; }

  next() {
    if (!['lobby', 'reveal'].includes(this.phase)) return false;
    const card = this.#draw();
    if (!card) { this.#finish(); return false; }
    this.card = card;
    this.round++;
    for (const s of this.sides) Object.assign(s, this.#blank());
    for (const p of this.players) p.point = null;
    this.phase = 'play';
    if (this.settings.teams) for (const t of this.active()) this.#appoint(t, true);
    this.#clock();
    return true;
  }

  /** Swap out a card: a song that won't load, or a photo better left out. Nobody is penalised. */
  skip() {
    if (this.phase !== 'play') return false;
    const card = this.#draw();
    if (!card) return false;
    this.card = card;
    for (const s of this.sides) { const { waiting } = s; Object.assign(s, this.#blank(), { waiting }); }
    for (const p of this.players) p.point = null;
    this.#clock();
    return true;
  }

  #playing(id) {
    const s = this.phase === 'play' && this.sideOf(id);
    return s && this.active().includes(s) ? s : null;
  }

  /** In a team only the captain locks in and spends sparks. */
  #leading(id) {
    const s = this.#playing(id);
    return s && (!this.settings.teams || s.captain === id) ? s : null;
  }

  lock(id, gap) {
    const p = this.#leading(id);
    if (!p || p.locked || !Number.isInteger(gap) || gap < 0 || gap > p.line.length) return false;
    p.gap = gap;
    p.locked = true;
    this.#maybeReveal();
    return true;
  }

  /** Show your team where you think the card goes. */
  point(id, gap) {
    const s = this.settings.teams && this.#playing(id);
    if (!s || s.locked || !Number.isInteger(gap) || gap < 0 || gap > s.line.length) return false;
    this.player(id).point = gap;
    return true;
  }

  /** If time runs out, the captain's last pick counts, or else the team's favourite. */
  #fallback(team) {
    const points = this.members(team).filter((p) => p.point != null);
    const lead = points.find((p) => p.id === team.captain);
    if (lead) return lead.point;
    const votes = new Map();
    for (const p of points) votes.set(p.point, (votes.get(p.point) ?? 0) + 1);
    return [...votes].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
  }

  /**
   * Song: what was typed for the title and the artist. Each right one pays a spark, once.
   * Photo: the exact year. It is only noted, and judged at the reveal, or you
   * could try every year until one is right.
   */
  guess(id, said) {
    const p = this.#playing(id);
    if (!p) return null;
    if (this.card.photo) {
      const year = Number(said?.year);
      if (!isYear(year)) return { year: null };
      p.year = year;
      return { year };
    }
    const fresh = {};
    for (const part of ['title', 'artist']) {
      fresh[part] = !p.named[part] && judge(String(said?.[part] ?? '').slice(0, 80), this.card)[part];
      if (fresh[part]) { p.named[part] = true; this.#pay(p); }
    }
    return fresh;
  }

  #pay(p) { p.sparks = Math.min(MAX_SPARKS, p.sparks + 1); }

  /** Spend a spark to rule out half of the wrong gaps. */
  dim(id) {
    const p = this.#leading(id);
    if (!p || p.locked || p.dimmed.length || p.sparks < DIM_COST) return false;
    const wrong = [];
    for (let g = 0; g <= p.line.length; g++) if (!fits(p.line, g, this.card.y)) wrong.push(g);
    if (!wrong.length) return false;
    p.sparks -= DIM_COST;
    p.dimmed = this.#shuffle(wrong).slice(0, Math.ceil(wrong.length / 2)).sort((a, b) => a - b);
    return true;
  }

  /** Spend three sparks and the card finds its own place. */
  auto(id) {
    const p = this.#leading(id);
    if (!p || p.locked || p.sparks < AUTO_COST) return false;
    p.sparks -= AUTO_COST;
    p.auto = true;
    return this.lock(id, place(p.line, this.card.y));
  }

  #maybeReveal() {
    if (this.phase !== 'play') return;
    const live = this.active().filter((s) => this.#here(s));
    if (live.length && live.every((p) => p.locked)) this.reveal();
  }

  /** Time is up, everyone has locked in, or the big screen asked for the answer. */
  reveal() {
    if (this.phase !== 'play') return false;
    const playing = this.active();
    if (this.settings.teams) for (const t of playing) if (!t.locked && (t.gap = this.#fallback(t)) != null) t.locked = true;
    for (const p of playing) {
      const ok = p.locked && fits(p.line, p.gap, this.card.y), right = place(p.line, this.card.y);
      const exact = !!this.card.photo && p.year === this.card.y;
      p.result = { ok, gap: p.gap, right, before: p.line[right - 1]?.y ?? null, after: p.line[right]?.y ?? null, solo: false, exact };
      if (ok) p.line.splice(p.gap, 0, this.card);
      if (exact) this.#pay(p);
    }
    const hits = playing.filter((p) => p.result.ok);
    if (playing.length > 1 && hits.length === 1) { hits[0].result.solo = true; this.#pay(hits[0]); }
    this.phase = 'reveal';
    this.deadline = 0;
    this.last = this.sides.some((p) => p.line.length >= this.settings.goal);
    return true;
  }

  /** Called after the reveal when `last` is set. */
  finish() { if (this.phase === 'reveal' && this.last) { this.#finish(); return true; } return false; }

  #finish() {
    this.phase = 'over';
    this.deadline = 0;
    const rank = [...this.sides].sort((a, b) => b.line.length - a.line.length || b.sparks - a.sparks);
    const top = rank[0];
    this.winners = rank.filter((p) => p.line.length === top.line.length && p.sparks === top.sparks).map((p) => p.id);
  }

  toLobby() {
    this.phase = 'lobby';
    this.#reset();
    this.#muster();
    for (const p of [...this.players, ...this.teams]) Object.assign(p, { line: [], sparks: 0 }, this.#blank());
  }

  // ---- What leaves this file ------------------------------------------------

  /**
   * What one seat may see. Until the reveal a phone is told only that there is a
   * song or a photo, never which song or what year: not hidden, but not sent.
   */
  view(id) {
    const all = id === SCREEN, shown = this.phase === 'reveal' || this.phase === 'over';
    const me = all ? null : this.sideOf(id), teams = !!this.settings.teams, c = this.card;
    const open = (s) => ({
      id: s.id, name: s.name, sparks: s.sparks, years: s.line.map((x) => x.y),
      locked: s.locked, waiting: s.waiting, result: shown && s.result ? { ok: s.result.ok, solo: s.result.solo, exact: s.result.exact } : null,
      ...(all && { line: s.line.map(face) }),
    });
    return {
      phase: this.phase,
      round: this.round,
      last: this.last && this.phase === 'reveal',
      settings: { ...this.settings },
      photos: this.photos.length,
      card: c && { n: this.count, photo: !!c.photo, ...(c.photo && { id: c.id }), ...((all || shown) && face(c)), ...(shown && !c.photo && { art: c.art, url: c.url }) },
      left: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      winners: this.winners,
      you: id,
      mine: me && {
        gap: me.gap, locked: me.locked, dimmed: me.dimmed, waiting: me.waiting, auto: me.auto, year: me.year,
        named: { title: me.named.title && c?.t, artist: me.named.artist && c?.a },
        line: me.line.map(face),
        result: shown ? me.result : null,
        // Only teammates get to see where the others are pointing.
        points: teams ? this.members(me).filter((p) => p.point != null).map((p) => ({ id: p.id, gap: p.point })) : [],
      },
      players: this.players.map((p) => ({ ...open(p), bot: p.bot, online: p.online, team: p.team })),
      teams: teams ? this.teams.map((t) => ({ ...open(t), k: t.k, captain: t.captain, online: this.#here(t), members: this.members(t).map((p) => p.id) })) : null,
    };
  }

  /** Everything needed to carry on after the big screen reloads, small enough to store. */
  save() {
    const ids = (cards) => cards.map((c) => c.id), flat = (s) => ({ ...s, line: ids(s.line) });
    const { settings, phase, round, count, bag, winners, last, filmed } = this;
    return { settings, phase, round, count, bag, winners, last, filmed, left: this.deadline ? this.deadline - this.now() : 0, card: this.card?.id ?? null,
      deck: ids(this.deck), film: ids(this.film), seen: [...this.seen], players: this.players.map(flat), teams: this.teams.map(flat) };
  }

  static load(d, opts) {
    const g = new Game({ ...opts, seen: d.seen });
    const all = new Map([...g.songs, ...g.photos].map((c) => [c.id, c]));
    const cards = (ids) => ids.map((id) => all.get(id)).filter(Boolean), full = (s) => ({ ...s, line: cards(s.line) });
    const { settings, phase, round, count, bag, winners, last, filmed } = d;
    Object.assign(g, { settings, phase, round, count, bag, winners, last, filmed, card: all.get(d.card) ?? null, deck: cards(d.deck), film: cards(d.film),
      players: d.players.map(full), teams: d.teams.map(full), deadline: d.left > 0 ? g.now() + d.left : 0 });
    return g;
  }
}
