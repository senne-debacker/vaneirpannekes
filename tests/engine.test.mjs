import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FEWEST, GENRES, Game, MAX_PLAYERS, MAX_SPARKS, SCREEN, decadeOf, fits, pool } from '../js/engine.js';
import { ERAS } from '../js/palette.js';
import { judge } from '../js/match.js';

const songs = Array.from({ length: 160 }, (_, i) => ({ id: i + 1, t: `Song ${i}`, a: `Artist ${i}`, y: 1950 + (i % 76), g: 'pop', art: 'art', url: 'url' }));
const photos = Array.from({ length: 40 }, (_, i) => ({ id: `f-${i}`, y: 1931 + i * 2, t: `Foto ${i}` }));
const seeded = (n = 7) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const make = (names, settings, more = {}) => {
  const g = new Game({ songs, photos, settings, rng: seeded(more.seed), ...more });
  names.forEach((n) => g.add({ id: n, name: n }));
  return g;
};
const right = (g, id) => { const l = g.sideOf(id).line; let i = 0; while (!fits(l, i, g.card.y)) i++; return i; };
const wrong = (g, id) => { const l = g.sideOf(id).line; for (let i = 0; i <= l.length; i++) if (!fits(l, i, g.card.y)) return i; return null; };
/** Go on to the next round of a kind, everyone missing if they can. */
const until = (g, photo) => { for (let i = 0; i < 30 && !!g.card.photo !== photo; i++) g.skip(); assert.equal(!!g.card.photo, photo); };
const sorted = (l) => l.every((c, i) => !i || l[i - 1].y <= c.y);

test('fits accepts ties on either side', () => {
  const line = [{ y: 1970 }, { y: 1980 }];
  assert.ok(fits(line, 0, 1970) && fits(line, 1, 1970) && fits(line, 1, 1980) && fits(line, 2, 1980));
  assert.ok(!fits(line, 0, 1975) && !fits(line, 2, 1975));
});

test('every year has a decade with a colour, also from before the first song', () => {
  assert.deepEqual([1890, 1949, 1950, 1999, 2000, 2026, 2031].map(decadeOf), [0, 0, 1, 5, 6, 8, 8]);
  assert.equal(ERAS.length, 9);
});

test('songs and photos come mixed, in the share that was picked', () => {
  for (const [mix, share] of [['songs', 1 / 3], ['even', 1 / 2], ['photos', 2 / 3]]) {
    const g = make(['a'], { mix });
    g.start();
    const kinds = [!!g.card.photo];
    for (let i = 1; i < 48; i++) { g.skip(); kinds.push(!!g.card.photo); }
    assert.ok(Math.abs(kinds.filter(Boolean).length / 48 - share) < 0.02, mix);
    assert.ok(!/(1{5}|0{5})/.test(kinds.map(Number).join('')), `${mix}: no long runs`);
  }
});

test('without photos it is a game with songs only, and photos without a year stay out', () => {
  const g = make(['a'], {}, { photos: [{ id: 'f-x', y: null, t: '' }, { id: 'f-y', y: 3000, t: '' }] });
  g.start();
  for (let i = 0; i < 20; i++) { assert.ok(!g.card.photo); g.skip(); }
});

test('a photo is never repeated in a game, and only comes back once all have been played', () => {
  const few = photos.slice(0, 12), g = make(['a'], { mix: 'photos', goal: 5 }, { photos: few });
  g.start();
  const seen = [];
  for (let i = 0; i < 9; i++) { if (g.card.photo) seen.push(g.card.id); g.skip(); }
  if (g.card.photo) seen.push(g.card.id);
  assert.equal(new Set(seen).size, seen.length);
  assert.ok(seen.length < 12);
  g.reveal(); g.phase = 'over'; g.toLobby(); g.start();
  const later = [];
  for (let i = 0; i < 40; i++) { if (g.card.photo) later.push(g.card.id); g.skip(); }
  assert.equal(new Set(later).size, later.length);
  assert.deepEqual([...seen, ...later].toSorted(), few.map((p) => p.id).toSorted(), 'the second game plays the rest');
  g.reveal(); g.phase = 'over'; g.toLobby(); g.start();
  for (let i = 0; i < 6 && !g.card.photo; i++) g.skip();
  assert.ok(g.card.photo, 'the third starts over');
});

test('everyone gets the same card and the round ends when all lock', () => {
  const g = make(['a', 'b']);
  g.start();
  assert.ok(!g.player('a').line[0].photo, 'the card you start with is a song');
  g.lock('a', right(g, 'a'));
  assert.equal(g.phase, 'play');
  const bad = wrong(g, 'b');
  g.lock('b', bad ?? 0);
  assert.equal(g.phase, 'reveal');
  assert.equal(g.player('a').line.length, 2);
  if (bad !== null) {
    assert.equal(g.player('b').line.length, 1);
    assert.equal(g.player('a').result.solo, true);
    assert.equal(g.player('a').sparks, 1);
  }
});

test('phones are never sent the answer before it is shown', () => {
  const g = make(['a', 'b'], { goal: 15 });
  g.start();
  for (let i = 0; i < 25; i++) {
    const { card } = g, on = g.view('a');
    assert.deepEqual(Object.keys(on.card).toSorted(), card.photo ? ['id', 'n', 'photo'] : ['n', 'photo'], 'only what kind of card it is');
    g.lock('b', wrong(g, 'b') ?? 0);
    const v = g.view('a'), b = v.players[1];
    assert.equal(b.locked, true);
    assert.equal(b.result, null);
    assert.ok(!('gap' in b) && !('line' in b), 'nor where the others put it');
    const text = JSON.stringify({ ...v, players: 0, settings: 0, mine: { ...v.mine, line: 0 } });
    assert.ok(!text.includes(String(card.y)) && !text.includes(card.t), 'the year and the title are nowhere in the message');
    assert.equal(g.view(SCREEN).card.y, card.y, 'the big screen knows');
    g.reveal();
    assert.equal(g.view('a').card.y, card.y);
    assert.equal(g.view('a').card.t, card.t);
    if (g.last) break;
    g.next();
  }
});

test('lines stay sorted through a full game, and it ends at the goal', () => {
  const g = make(['a', 'b', 'c'], { goal: 5 });
  g.start();
  for (let i = 0; i < 60 && g.phase !== 'over'; i++) {
    g.lock('a', right(g, 'a')); g.lock('b', 0); g.lock('c', g.player('c').line.length);
    for (const p of g.players) assert.ok(sorted(p.line));
    if (!g.finish()) g.next();
  }
  assert.equal(g.phase, 'over');
  assert.ok(g.winners.includes('a'));
  assert.equal(g.player('a').line.length, 5);
  assert.ok(g.player('a').line.some((c) => c.photo) && g.player('a').line.some((c) => !c.photo));
});

test('running out of time counts as a miss, and there can be no limit at all', () => {
  let t = 0;
  const g = make(['a', 'b'], { seconds: 30 }, { now: () => t });
  g.start();
  assert.equal(g.view('a').left, 30000);
  t = 30000; g.reveal();
  assert.equal(g.player('a').result.ok, false);
  assert.equal(g.player('a').line.length, 1);
  g.settings.seconds = 0;
  g.next();
  assert.equal(g.view('a').left, null);
});

test('sparks for a song: named once each, capped, and spent on hints', () => {
  const g = make(['a', 'b']);
  g.start(); until(g, false);
  assert.deepEqual(g.guess('a', { title: g.card.a, artist: g.card.t }), { title: false, artist: false }, 'each field only counts for itself');
  assert.deepEqual(g.guess('a', { title: g.card.t }), { title: true, artist: false });
  assert.equal(g.view('a').mine.named.title, g.card.t, 'you see what you got right');
  assert.equal(g.view('b').mine.named.title, false, 'and nobody else does');
  assert.deepEqual(g.guess('a', { title: g.card.t, artist: 'nobody at all' }), { title: false, artist: false });
  assert.deepEqual(g.guess('b', null), { title: false, artist: false });
  g.guess('a', { artist: g.card.a });
  assert.equal(g.player('a').sparks, 2);
  assert.equal(g.auto('a'), false);
  g.player('a').line = [1951, 1961, 1971, 1981, 1991, 2001, 2011].map((y, i) => ({ id: 900 + i, y }));
  assert.equal(g.dim('a'), true);
  assert.ok(!g.player('a').dimmed.some((x) => fits(g.player('a').line, x, g.card.y)));
  assert.equal(g.dim('a'), false);
  g.player('a').sparks = MAX_SPARKS;
  assert.equal(g.auto('a'), true);
  g.lock('b', 0);
  assert.equal(g.player('a').result.ok, true);
});

test('sparks for a photo: the exact year pays at the reveal, and trying years tells you nothing', () => {
  const g = make(['a', 'b', 'c']);
  g.start(); until(g, true);
  const { y } = g.card;
  assert.deepEqual(g.guess('a', { year: y - 1 }), { year: y - 1 });
  assert.deepEqual(g.guess('a', { year: String(y) }), { year: y }, 'right or wrong, the reply is the same');
  assert.deepEqual(g.guess('b', { year: y }), { year: y });
  assert.deepEqual(g.guess('b', { year: y + 1 }), { year: y + 1 }, 'the last one counts');
  for (const bad of ['x', 99, 3000, null, 1980.5]) assert.deepEqual(g.guess('c', { year: bad }), { year: null });
  assert.equal(g.player('a').sparks, 0);
  assert.equal(g.view('b').mine.year, y + 1);
  g.reveal();
  assert.equal(g.player('a').sparks, 1);
  assert.equal(g.player('a').result.exact, true);
  assert.equal(g.player('a').result.ok, false, 'you still have to place it');
  assert.equal(g.player('b').sparks, 0);
});

test('someone dropping out does not stall the round, and keeps their line', () => {
  const g = make(['a', 'b']);
  g.start();
  g.lock('a', 0);
  g.setOnline('b', false);
  assert.equal(g.phase, 'reveal');
  assert.equal(g.player('b').line.length, 1);
  g.setOnline('b', true); g.next();
  assert.equal(g.lock('b', 0), true);
});

test('late arrivals start level with last place and join next round', () => {
  const g = make(['a', 'b']);
  g.start();
  g.add({ id: 'c', name: 'a' });
  assert.equal(g.player('c').name, 'a 2');
  assert.equal(g.player('c').line.length, 1);
  assert.equal(g.lock('c', 0), false);
  g.skip();
  assert.equal(g.lock('c', 0), false, 'skipping a card is not a new round');
  g.lock('a', 0); g.lock('b', 0);
  assert.equal(g.player('c').result, null);
  g.next();
  assert.equal(g.lock('c', 0), true);
});

test('skipping a card costs nobody anything', () => {
  const g = make(['a', 'b']);
  g.start();
  const { id } = g.card;
  g.lock('a', 0);
  g.skip();
  assert.notEqual(g.card.id, id);
  assert.equal(g.player('a').locked, false);
  assert.equal(g.round, 1);
  g.reveal();
  assert.equal(g.skip(), false);
});

test('there is room for the whole family, and no more', () => {
  const g = make(Array.from({ length: MAX_PLAYERS }, (_, i) => `p${i}`));
  assert.equal(g.add({ id: 'x', name: 'x' }), null);
  assert.equal(g.players.length, MAX_PLAYERS);
});

test('settings: nonsense is ignored, and a choice needs enough songs', () => {
  const g = make(['a']);
  g.configure({ goal: 3, seconds: 7, mix: 'toString', teams: 9, decades: [2], genres: ['nope'] });
  assert.deepEqual([g.settings.goal, g.settings.seconds, g.settings.mix, g.settings.teams, g.settings.decades.length, g.settings.genres.length], [10, 60, 'even', 0, 8, 0]);
  g.configure({ decades: [2, 3], mix: 'photos', seconds: 0 });
  assert.deepEqual([g.settings.decades, g.settings.mix, g.settings.seconds], [[2, 3], 'photos', 0]);
  g.start();
  for (let i = 0; i < 20; i++) { if (!g.card.photo) assert.ok([2, 3].includes(decadeOf(g.card.y))); g.skip(); }
});

test('our own list: it plays by itself, whatever the genres say, and gives way to all songs when it runs out', () => {
  const marked = songs.map((s, i) => (i % 4 ? s : { ...s, ours: 1 })), mine = new Set(marked.filter((s) => s.ours).map((s) => s.id));
  const g = make(['a'], { decades: [2, 3], genres: ['pop'] }, { songs: marked, photos: [] });
  assert.equal(g.settings.list, 'ours');
  g.start();
  for (let i = 0; i < mine.size - 2; i++) { assert.ok(mine.has(g.card.id)); assert.equal(g.skip(), true); }
  g.configure({ list: 'all' });
  assert.equal(g.settings.list, 'all');
  g.configure({ list: 'nope' });
  assert.equal(g.settings.list, 'all');
  assert.equal(make(['a']).settings.list, 'all', 'no list of our own: all songs');
  const few = marked.filter((s) => s.ours).slice(0, 26).concat(marked.filter((s) => !s.ours));
  const h = make(['a'], { goal: 15 }, { songs: few, photos: [] });
  h.start();
  const own = h.player('a').line;
  own.splice(0, own.length, ...few.slice(0, 26));
  h.deck = [];
  h.skip();
  assert.ok(h.card && !h.card.ours);
});

test('songs from earlier games come back only when the others have had their turn', () => {
  const marked = songs.slice(0, 40).map((s) => ({ ...s, ours: 1 })), heard = new Set();
  let seen = [];
  for (let game = 0; game < 4; game++) {
    const g = make(['a', 'b', 'c', 'd'], {}, { songs: marked, photos: [], seen });
    g.start();
    for (let i = 0; i < 9; i++) { assert.ok(!heard.has(g.card.id), `game ${game}`); heard.add(g.card.id); if (i < 8) g.skip(); }
    seen = JSON.parse(JSON.stringify([...g.seen]));
  }
  const g = make(['a', 'b', 'c', 'd'], {}, { songs: marked, photos: [], seen: marked.map((s) => s.id) });
  assert.equal(g.start(), true);
  assert.deepEqual([...g.seen], [g.card.id], 'all heard: everything may come back');
});

test('teams: one line together, everyone points, the captain locks, and that job goes round', () => {
  const g = make(['a', 'b', 'c', 'd'], { teams: 2 });
  assert.deepEqual(g.players.map((p) => p.team), [0, 1, 0, 1]);
  g.setTeam('c', 1); g.setTeam('b', 0);
  g.start();
  const t = g.sideOf('a'), first = t.captain, other = first === 'a' ? 'b' : 'a';
  assert.equal(g.lock(other, 0), false);
  assert.equal(g.point(other, 1), true);
  assert.deepEqual(g.view(first).mine.points, [{ id: other, gap: 1 }]);
  assert.deepEqual(g.view('c').mine.points, []);
  g.reveal();
  assert.equal(t.result.gap, 1, 'out of time: the team’s pick counts');
  g.next();
  assert.equal(t.captain, other);
});

test('teams: a captain who drops out is replaced, and an empty team cannot play', () => {
  const g = make(['a', 'b', 'c'], { teams: 2 });
  g.start();
  const t = g.sideOf('a'), cap = t.captain;
  g.setOnline(cap, false);
  assert.notEqual(t.captain, cap);
  const h = make(['a', 'b'], { teams: 2 });
  h.setTeam('b', 0);
  assert.equal(h.start(), false);
});

test('a reload of the big screen picks the game up where it was', () => {
  let t = 1000;
  const g = make(['a', 'b'], { goal: 15, teams: 2 }, { now: () => t });
  g.start();
  for (let i = 0; i < 6; i++) { g.lock('a', right(g, 'a')); g.lock('b', 0); g.next(); }
  g.guess('a', { year: 1960 }); g.point('b', 0);
  t += 5000;
  const kept = JSON.parse(JSON.stringify(g.save()));
  const h = Game.load(kept, { songs, photos, rng: seeded(), now: () => t });
  for (const id of ['a', 'b', SCREEN]) assert.deepEqual(h.view(id), g.view(id));
  assert.equal(h.lock('a', right(h, 'a')), true);
  h.reveal();
  assert.equal(h.next(), true);
  assert.ok(!g.players.some((p) => p.line.some((c) => c.id === h.card.id)), 'and does not repeat a card');
});

test('the song list is sound', async () => {
  const list = JSON.parse(await readFile(new URL('../data/songs.json', import.meta.url)));
  assert.ok(list.length > 600);
  assert.equal(new Set(list.map((s) => s.id)).size, list.length);
  const keys = GENRES.map(([k]) => k);
  for (const s of list) assert.ok(s.t && s.a && s.y >= 1950 && s.y <= 2026 && s.p.startsWith('https://') && keys.includes(s.g), s.t);
  for (const k of keys) assert.ok(pool(list, { genres: [k] }).length >= 25, k);
  assert.ok(pool(list, { list: 'ours' }).length >= FEWEST);
});

test('naming a song forgives spelling, accents and brackets', () => {
  const song = { t: 'Je t’aime (moi non plus)', a: 'Jane Birkin & Serge Gainsbourg' };
  assert.ok(judge('je taime', song).title);
  assert.ok(judge('serge gainsbourgh', song).artist);
  assert.ok(!judge('something else', song).title);
});
