import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxIn, nameOfBox, newBox, seal, toBytes, toText, unseal } from '../js/inbox.js';
import { KEEPER } from '../js/config.js';
import { Game } from '../js/engine.js';

const jpeg = (n = 5000) => { const b = crypto.getRandomValues(new Uint8Array(n)); b[0] = 0xff; b[1] = 0xd8; return b; };

test('a sealed photo opens again with the key of its box, and only with that one', async () => {
  const [box, other] = await Promise.all([newBox(), newBox()]), photo = jpeg();
  const letter = await seal(toBytes(box.pub), { y: 1974, t: 'Oma aan zee', by: 'Lea', hint: null }, photo);
  const back = await unseal(box, letter);
  assert.deepEqual({ ...back, photo: null }, { y: 1974, t: 'Oma aan zee', by: 'Lea', hint: null, photo: null });
  assert.deepEqual(back.photo, photo);
  await assert.rejects(unseal(other, letter));
  await assert.rejects(unseal({ ...other, name: box.name, pub: box.pub }, letter));
  const bent = { ...letter, d: letter.d.slice() }; bent.d[40] ^= 1;
  await assert.rejects(unseal(box, bent), undefined, 'changed on the way');
});

test('nothing of the photo, the year or the names can be read from the letter', async () => {
  const box = await newBox(), letter = await seal(toBytes(box.pub), { y: 1974, t: 'Oma aan zee', by: 'Lea' }, jpeg());
  const seen = Buffer.from(letter.d).toString('latin1');
  for (const s of ['1974', 'Oma', 'Lea', '\xff\xd8']) if (s.length > 2) assert.ok(!seen.includes(s), s);
  assert.equal(letter.e.length, 65, 'what firestore.rules asks for');
  assert.match(letter.id, /^[0-9a-f]{16}$/);
  const twice = await seal(toBytes(box.pub), { y: 1974 }, jpeg());
  assert.notDeepEqual(twice.e, letter.e);
});

test('what strangers put in a letter is cut down to what the game expects', async () => {
  const box = await newBox(), open = async (info, photo = jpeg()) => unseal(box, await seal(toBytes(box.pub), info, photo));
  const odd = await open({ y: 3050, t: { x: 1 }, by: 'a\n\u202e' + 'b'.repeat(99), hint: { year: 'nu' }, on: true, id: 'x' });
  assert.deepEqual(Object.keys(odd).sort(), ['by', 'hint', 'photo', 't', 'y']);
  assert.equal(odd.y, null); assert.equal(odd.t, ''); assert.equal(odd.hint, null);
  assert.equal(odd.by.length, 24); assert.ok(!/[\n\u202e]/.test(odd.by));
  assert.deepEqual((await open({ hint: { year: 2019, from: '<b>' } })).hint, { year: 2019, from: 'bestand' });
  await assert.rejects(open({ y: 1974 }, new TextEncoder().encode('<svg onload=alert(1)>')));
});

test('a box is named after its key, so a swapped key shows', async () => {
  const box = await newBox();
  assert.equal(await nameOfBox(toBytes(box.pub)), box.name);
  assert.notEqual(await nameOfBox(toBytes((await newBox()).pub)), box.name);
  assert.equal(boxIn(`#${box.name}`), box.name);
  for (const s of ['', '#', '#kort', `#${box.name}x`, '#../../etc/passwd/aaaaaaaaa', null]) assert.equal(boxIn(s), null);
});

test('bytes survive the trip as text', () => {
  const b = crypto.getRandomValues(new Uint8Array(30001));
  assert.deepEqual(toBytes(toText(b)), b);
});

test('the rules and the code agree on who the host is', () => {
  assert.ok(readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').includes(`'${KEEPER}'`));
});

test('only photos that were let in are played', () => {
  const g = new Game({ songs: [], photos: [{ id: 'a', y: 1970 }, { id: 'b', y: 1971, on: false, fresh: true }, { id: 'c', y: null }, { id: 'd', y: 1972, on: true }] });
  assert.deepEqual(g.photos.map((p) => p.id), ['a', 'd']);
  assert.ok(g.photos.every((p) => !('by' in p)), 'the sender’s name stays out of the game');
});
