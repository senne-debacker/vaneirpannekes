import test from 'node:test';
import assert from 'node:assert/strict';
import { SCREEN, fits } from '../js/engine.js';
import { Table } from '../js/session.js';
import { cleanCode, pieces, receiver } from '../js/net.js';

const songs = Array.from({ length: 160 }, (_, i) => ({ id: i + 1, t: `Song ${i}`, a: `Artist ${i}`, y: 1950 + (i % 76), g: 'pop' }));
const photos = Array.from({ length: 30 }, (_, i) => ({ id: `f-${i}`, y: 1940 + i * 2, t: `Foto ${i}` }));
const picture = async (id) => ({ data: `big ${id}`, thumb: `small ${id}` });
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function seat(table, id) {
  const s = { view: null, pictures: new Map(), guesses: [], msgs: [] };
  const take = (m) => {
    s.msgs.push(m);
    if (m.t === 'view') s.view = m.view;
    if (m.t === 'picture') s.pictures.set(m.id, m);
    if (m.t === 'guess') s.guesses.push(m);
  };
  if (id === SCREEN) table.watch(take); else table.sit(id, id, take);
  return s;
}
const open = (settings, more = {}) => { const table = new Table({ songs, photos, picture, settings, ...more }); return { table, screen: seat(table, SCREEN), do: (msg) => table.handle(SCREEN, msg) }; };
const clock = (t) => t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

test('only the big screen runs the game', () => {
  const { table, screen, do: run } = open({});
  const a = seat(table, 'a');
  for (const t of ['start', 'bot', 'shuffle', 'settings', 'kick']) table.handle('a', { t, id: 'a', settings: { goal: 5 } });
  assert.equal(a.view.phase, 'lobby');
  assert.equal(a.view.players.length, 1);
  assert.equal(a.view.settings.goal, 10);
  run({ t: 'start' });
  assert.equal(a.view.phase, 'play');
  for (const t of ['reveal', 'skip', 'next']) table.handle('a', { t });
  assert.equal(screen.view.card.n, 1);
  assert.equal(a.view.phase, 'play');
  table.handle('a', null); table.handle('a', { t: 'constructor' });
  table.close();
});

test('the clock ends a round, and then the game waits for the big screen', (t) => {
  clock(t);
  const { table, screen, do: run } = open({ seconds: 30 });
  const a = seat(table, 'a'); seat(table, 'b');
  run({ t: 'start' });
  t.mock.timers.tick(31000);
  assert.equal(a.view.phase, 'play', 'a moment of grace');
  t.mock.timers.tick(1000);
  assert.equal(a.view.phase, 'reveal');
  t.mock.timers.tick(600000);
  assert.equal(a.view.phase, 'reveal', 'take your time to talk about the photo');
  run({ t: 'next' });
  assert.equal(screen.view.round, 2);
  table.close();
});

test('skipping a card starts its clock again', (t) => {
  clock(t);
  const { table, screen, do: run } = open({ seconds: 30 });
  seat(table, 'a');
  run({ t: 'start' });
  t.mock.timers.tick(25000);
  run({ t: 'skip' });
  t.mock.timers.tick(25000);
  assert.equal(screen.view.phase, 'play');
  t.mock.timers.tick(7000);
  assert.equal(screen.view.phase, 'reveal');
  table.close();
});

test('photos reach every phone at the start of their round, without the year', async () => {
  const { table, screen, do: run } = open({ mix: 'photos', seconds: 0 });
  const a = seat(table, 'a'), b = seat(table, 'b');
  run({ t: 'start' });
  while (!screen.view.card.photo) run({ t: 'skip' });
  await settle();
  const { id } = screen.view.card;
  for (const s of [a, b]) assert.deepEqual(s.pictures.get(id), { t: 'picture', id, data: `big ${id}`, thumb: `small ${id}` });
  assert.equal(screen.pictures.size, 0, 'the big screen has them already');
  table.close();
});

test('coming back brings your line, its photos and the photo on the table', async () => {
  const { table, screen, do: run } = open({ mix: 'photos', seconds: 0, goal: 15 });
  let a = seat(table, 'a'); seat(table, 'b');
  run({ t: 'start' });
  const mine = () => table.game.player('a').line;
  for (let i = 0; i < 60 && !(mine().filter((c) => c.photo).length >= 2 && screen.view.card.photo && screen.view.phase === 'play'); i++) {
    if (screen.view.phase === 'reveal') { run({ t: 'next' }); continue; }
    let gap = 0; while (!fits(mine(), gap, table.game.card.y)) gap++;
    table.handle('a', { t: 'lock', gap });
    run({ t: 'reveal' });
  }
  const before = mine().length, on = mine().filter((c) => c.photo).map((c) => c.id), now = screen.view.card.id;
  table.stand('a');
  assert.equal(screen.view.players[0].online, false);
  assert.equal(screen.view.players.length, 2, 'the seat stays');
  a = seat(table, 'a');
  await settle();
  assert.equal(a.view.mine.line.length, before);
  assert.deepEqual([...a.pictures.keys()].toSorted(), [...on, now].toSorted());
  assert.equal(a.pictures.get(now).data, `big ${now}`);
  assert.ok(!a.pictures.get(on[0]).data, 'small ones for the line');
  table.close();
});

test('robots answer in time, so a person and a robot can finish a game and play again', (t) => {
  clock(t);
  const { table, screen, do: run } = open({ seconds: 30, goal: 5 });
  seat(table, 'a');
  run({ t: 'bot' });
  run({ t: 'start' });
  for (let i = 0; i < 400 && screen.view.phase !== 'over'; i++) {
    if (screen.view.phase === 'play') table.handle('a', { t: 'lock', gap: 0 }); else run({ t: 'next' });
    t.mock.timers.tick(8000);
  }
  assert.equal(screen.view.phase, 'over');
  run({ t: 'again' });
  assert.equal(screen.view.phase, 'lobby');
  assert.equal(screen.view.players.length, 2);
  table.close();
});

test('robots do not answer a card that has been skipped', (t) => {
  clock(t);
  const { table, screen, do: run } = open({ seconds: 0 });
  seat(table, 'a');
  run({ t: 'bot' }); run({ t: 'start' });
  t.mock.timers.tick(2900);
  run({ t: 'skip' });
  t.mock.timers.tick(2900);
  assert.equal(screen.view.players[1].locked, false);
  t.mock.timers.tick(20000);
  assert.equal(screen.view.players[1].locked, true);
  table.close();
});

test('guesses are answered to whoever made them', () => {
  const { table, screen, do: run } = open({ seconds: 0 });
  const a = seat(table, 'a'), b = seat(table, 'b');
  run({ t: 'start' });
  while (screen.view.card.photo) run({ t: 'skip' });
  table.handle('a', { t: 'guess', title: screen.view.card.t });
  assert.deepEqual(a.guesses, [{ t: 'guess', title: true, artist: false }]);
  assert.equal(b.guesses.length, 0);
  table.close();
});

test('the big screen can send someone away, and in the lobby leaving frees the seat', () => {
  const { table, screen, do: run } = open({});
  const a = seat(table, 'a'); seat(table, 'b');
  run({ t: 'kick', id: 'a' });
  assert.equal(a.msgs.at(-1).t, 'kicked');
  table.stand('b');
  assert.equal(screen.view.players.length, 0);
  table.close();
});

test('a saved round still ends on its clock after a reload', (t) => {
  clock(t);
  const { table, do: run } = open({ seconds: 30 });
  seat(table, 'a');
  run({ t: 'start' });
  t.mock.timers.tick(10000);
  const saved = JSON.parse(JSON.stringify(table.game.save()));
  table.close();
  const next = open({}, { saved });
  assert.equal(next.screen.view.phase, 'play');
  t.mock.timers.tick(20000);
  assert.equal(next.screen.view.phase, 'play');
  t.mock.timers.tick(2000);
  assert.equal(next.screen.view.phase, 'reveal');
  next.table.close();
});

test('big messages are cut up for the connection and arrive whole', () => {
  const msg = { t: 'picture', id: 'f-1', data: 'x'.repeat(400000), thumb: 'é"\\'.repeat(2000) }, got = [];
  const take = receiver((m) => got.push(m)), cut = pieces(msg);
  assert.ok(cut.length > 1);
  // PeerJS refuses JSON messages over 16,300 bytes.
  for (const p of cut) assert.ok(Buffer.byteLength(JSON.stringify(p)) < 16300);
  cut.forEach((p) => take(JSON.parse(JSON.stringify(p))));
  assert.deepEqual(got, [msg]);
  assert.deepEqual(pieces({ t: 'ping' }), [{ t: 'ping' }]);
  take({ t: 'piece', id: 'x', i: 0, n: 1, s: '{broken' }); take({ t: 'piece', n: 9999 });
  assert.equal(got.length, 1);
});

test('room codes are read the way people type them', () => {
  assert.equal(cleanCode(' bcd-fgh '), 'BCDFGH');
  assert.equal(cleanCode(null), '');
});
