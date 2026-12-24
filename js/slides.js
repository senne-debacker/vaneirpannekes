// The slideshow: the photos of the game, one by one, over the knitted evening.
// They are read from this browser and shown here; nothing is sent anywhere.
// No years and no captions, because that would give the game away.

import { h, icon } from './dom.js';
import * as photos from './photos.js';

const STAY = 8000;

/** The photos that play, or none in a browser that has no photos. */
const mine = async () => { try { return (await photos.all()).filter(photos.plays).map((c) => c.id); } catch { return []; } };
export const some = async () => (await mine()).length > 0;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
  return a;
}

/** Start it. Gives back how to stop it. */
export function slides(into) {
  let list = [], at = -1, timer, held = false, over = false, turn = 0;
  const stage = h('div', { class: 'slides' });
  const button = (name, label, act) => h('button', { class: 'iconbtn', type: 'button', 'aria-label': label, onclick: act }, icon(name));
  const hold = button('pause', 'Pauze', () => { held = !held; hold.replaceChildren(icon(held ? 'play' : 'pause')); hold.setAttribute('aria-label', held ? 'Verder' : 'Pauze'); stage.classList.toggle('held', held); next(); });
  const bar = h('div', { class: 'slide-bar', role: 'group', 'aria-label': 'Diavoorstelling' }, button('prev', 'Vorige foto', () => go(-1)), hold, button('next', 'Volgende foto', () => go(1)));
  const next = () => { clearTimeout(timer); if (!held && !over) timer = setTimeout(() => go(1), STAY); };

  async function go(d) {
    const mark = ++turn;
    clearTimeout(timer);
    // A new round looks again, so photos that were let in meanwhile come along.
    if (at + d >= list.length) {
      const last = list[at], fresh = shuffle(await mine());
      if (over || mark !== turn) return;
      if (fresh.length > 1 && fresh[0] === last) fresh.push(fresh.shift());
      list = fresh; at = -1; d = 1;
    }
    if (!list.length) return;
    at = (at + d + list.length) % list.length;
    let url;
    try {
      const f = await photos.files(list[at]);
      if (over || mark !== turn) return;
      if (!f) throw new Error('gone');
      const img = h('img', { alt: '', src: url = URL.createObjectURL(f.big) });
      await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; });
      if (over || mark !== turn) { URL.revokeObjectURL(url); return; }
      const old = [...stage.children], slide = h('figure', { class: 'slide', style: { '--w': img.naturalWidth, '--ratio': img.naturalWidth / img.naturalHeight } }, img);
      slide.url = url;
      stage.append(slide);
      slide.getBoundingClientRect();      // so it starts out unseen, and fades in
      slide.classList.add('on');
      for (const o of old) { o.classList.remove('on'); setTimeout(() => { URL.revokeObjectURL(o.url); o.remove(); }, 1400); }
    } catch (e) {
      console.warn('Slide skipped', e);
      if (url) URL.revokeObjectURL(url);
      list.splice(at, 1); at--;
      timer = setTimeout(() => go(1), 500);
      return;
    }
    next();
  }

  const keys = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === ' ' && !e.target.closest?.('a, button')) { e.preventDefault(); hold.click(); }
  };
  addEventListener('keydown', keys);
  into.append(stage, bar);
  go(1);
  return () => {
    over = true; clearTimeout(timer); removeEventListener('keydown', keys);
    for (const s of stage.children) URL.revokeObjectURL(s.url);
    stage.remove(); bar.remove();
  };
}
