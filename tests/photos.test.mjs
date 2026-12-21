import test from 'node:test';
import assert from 'node:assert/strict';
import { exifYear, nameYear, suggest } from '../js/photos.js';

/** The smallest EXIF block with a DateTimeOriginal in it. */
function exif(date, little = true, before = 40) {
  const b = new Uint8Array(before + 120), v = new DataView(b.buffer, before + 6);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); };
  text(before, 'Exif\0\0'); text(before + 6, little ? 'II*\0' : 'MM\0*');
  const entry = (at, tag, type, n, value) => { v.setUint16(at, tag, little); v.setUint16(at + 2, type, little); v.setUint32(at + 4, n, little); v.setUint32(at + 8, value, little); };
  v.setUint32(4, 8, little); v.setUint16(8, 1, little); entry(10, 0x8769, 4, 1, 30);
  v.setUint16(30, 1, little); entry(32, date ? 0x9003 : 0x9004, 2, 20, 60);
  text(before + 6 + 60, date ?? '');
  return b;
}

test('reads the year a camera wrote, in both byte orders', () => {
  assert.equal(exifYear(exif('2014:07:21 12:00:00')), 2014);
  assert.equal(exifYear(exif('1999:12:31 23:59:59', false, 3)), 1999);
  assert.equal(exifYear(exif(null)), null);
  assert.equal(exifYear(new Uint8Array(500)), null);
  assert.equal(exifYear(exif('2014:07:21 12:00:00').subarray(0, 62)), null, 'a file cut short');
});

test('reads a year from a file name, but not from a photo counter', () => {
  assert.equal(nameYear('Oma aan zee 1974.jpg').typed, 1974);
  assert.equal(nameYear('1962-communie.png').typed, 1962);
  for (const n of ['IMG_1987.HEIC', 'DSC_2014.JPG', 'DSCN1999.jpg', 'foto.jpg', 'van 1970 tot 1980.jpg', 'scan 3021.jpg', '19741.jpg']) assert.equal(nameYear(n).typed, null, n);
  assert.equal(nameYear('IMG-20191224-WA0003.jpg').stamped, 2019);
  assert.equal(nameYear('20031301.jpg').stamped, null);
});

test('what a person typed beats the camera, and the camera beats a phone’s file name', () => {
  const camera = exif('2021:01:01 00:00:00'), none = new Uint8Array(100);
  assert.deepEqual(suggest('oma 1974.jpg', camera), { year: 1974, from: 'naam' });
  assert.deepEqual(suggest('20191224_1200.jpg', camera), { year: 2021, from: 'bestand' });
  assert.deepEqual(suggest('IMG-20191224-WA0003.jpg', none), { year: 2019, from: 'naam' });
  assert.equal(suggest('scan.jpg', none), null);
});
