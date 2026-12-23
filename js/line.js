// A player's line: one thin line with a dot for every card they have placed, in
// the colour of its decade. A photo sits on the line as a small picture. Left to right on wide screens, top to bottom on phones.

import { ERAS } from './palette.js';
import { decadeOf } from './engine.js';
import { icon } from './dom.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const AXIS = 40, MID = 84;   // where the line runs: from the left on phones, from the top otherwise

/** The same line the stylesheet draws between a phone held upright and everything else. */
const UPRIGHT = matchMedia('(max-width: 559px), (max-width: 719px) and (min-height: 481px)');

export class Line {
  /** room: gives the part of the screen that nothing covers, as [top, bottom]; the whole screen if there is none. */
  constructor(root, onPick, room) {
    this.room = room;
    this.root = root;
    this.onPick = onPick;
    this.nodes = new Map();
    this.gaps = [];
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    this.inner = el('div', 'line-inner');
    // Which way time runs. Screen readers hear it in the names of the gaps.
    this.ends = [['old', 'Ouder'], ['new', 'Nieuwer']].map(([cls, text]) => {
      const e = el('p', `end ${cls}`, text);
      e.setAttribute('aria-hidden', 'true');
      e[cls === 'old' ? 'prepend' : 'append'](icon('next'));
      return e;
    });
    this.inner.append(...this.ends);
    root.replaceChildren(this.inner);
    this.watch = new ResizeObserver(() => { if (this.data) { this.#layout(true); this.draw(0); } });
    this.watch.observe(root);
  }

  destroy() { this.watch.disconnect(); }

  /**
   * cards    the cards on the line, oldest first
   * thumbs   photo id -> small picture
   * ghost    gap holding the card being placed, or null
   * missed   {gap, card} to show where a lost card belonged
   * fresh    id of the card that was just placed
   * pins     gap -> names of the teammates pointing there
   */
  set(data) {
    this.data = data;
    const items = data.cards.map((c) => ({ key: `c${c.id}`, card: c, kind: 'lit', fresh: c.id === data.fresh }));
    if (data.ghost != null) items.splice(data.ghost, 0, { key: 'ghost', kind: 'ghost' });
    if (data.missed) items.splice(data.missed.gap, 0, { key: 'missed', kind: 'missed', card: data.missed.card });
    this.items = items;

    const keep = new Set(items.map((i) => i.key));
    for (const [k, n] of this.nodes) if (!keep.has(k)) { n.el.remove(); this.nodes.delete(k); }
    for (const it of items) {
      let n = this.nodes.get(it.key);
      if (!n) {
        n = { el: this.#node(it), x: null, y: null };
        this.nodes.set(it.key, n);
        this.inner.append(n.el);
      }
      n.el.classList.toggle('fresh', !!it.fresh);
      const pic = it.card?.photo && data.thumbs?.get(it.card.id);   // can arrive after the card does
      if (pic && !n.pic) { n.pic = true; n.el.querySelector('.bead').style.backgroundImage = `url(${pic})`; }
      if (it.kind === 'ghost') {
        const mates = data.pins?.get(data.ghost);
        n.el.querySelector('.what').replaceChildren(el('strong', '', this.#where(data.ghost)), ...(mates ? [el('em', '', `Met ${mates}`)] : []));
      }
      it.node = n;
    }
    this.#gapButtons();
    this.#layout(false);
    if (data.focus) this.#scrollTo(data.focus);
  }

  #node({ kind, card }) {
    const n = el('div', `node ${kind}${card?.photo ? ' photo' : ''}`);
    n.append(el('i', 'bead'));
    const cap = el('div', 'cap');
    if (kind === 'ghost') { n.firstChild.textContent = '?'; cap.append(el('span', 'what')); }
    else {
      n.style.setProperty('--c', ERAS[decadeOf(card.y)].hex);
      const what = el('span', 'what');
      what.append(el('strong', '', card.photo ? card.t || 'Foto' : card.t), ...(card.a ? [el('em', '', card.a)] : []));
      cap.append(el('b', 'year', card.y), what);
    }
    n.append(cap);
    return n;
  }

  /** A gap in words: "Voor 1957". */
  #where(g) {
    const a = this.data.cards[g - 1]?.y, c = this.data.cards[g]?.y;
    return a == null ? `Voor ${c}` : c == null ? `Na ${a}` : a === c ? `In ${a}` : `Tussen ${a} en ${c}`;
  }

  #gapButtons() {
    const { cards, ghost, pickable, dimmed = [], pins = new Map() } = this.data;
    const want = pickable || dimmed.length ? cards.length + 1 : 0;
    while (this.gaps.length > want) this.gaps.pop().remove();
    while (this.gaps.length < want) {
      const g = this.gaps.length, b = el('button', 'gap');
      b.type = 'button';
      b.append(el('i'), el('span', 'pin'));
      b.addEventListener('click', () => this.onPick(g));
      this.gaps.push(b);
      this.inner.append(b);
    }
    this.gaps.forEach((b, g) => {
      const label = this.#where(g), out = dimmed.includes(g);
      b.classList.toggle('at-end', g === 0 || g === cards.length);
      b.disabled = !pickable || out;
      b.classList.toggle('out', out);
      b.hidden = g === ghost;
      const who = pins.get(g);
      b.lastChild.textContent = who ?? ''; b.lastChild.hidden = !who;
      b.setAttribute('aria-label', [label, out && 'weggestreept', who && `gekozen door ${who}`].filter(Boolean).join(', '));
      b.dataset.tip = label;
    });
  }

  get tall() { return UPRIGHT.matches; }

  #layout(jump) {
    const W = this.root.clientWidth, n = this.items.length, tall = this.tall;
    this.root.classList.toggle('tall', tall);
    if (!W) return;
    let w = W, h;
    if (tall) {
      const step = 92, top = 62;
      h = top * 2 + (n - 1) * step;
      this.items.forEach((it, i) => { it.node.tx = AXIS; it.node.ty = top + i * step; });
    } else {
      const step = Math.max(124, Math.min(208, (W - 190) / Math.max(1, n)));
      h = 190;
      w = Math.max(W, (n - 1) * step + 330);
      const x0 = (w - (n - 1) * step) / 2;
      this.items.forEach((it, i) => { it.node.tx = x0 + i * step; it.node.ty = MID; });
    }
    this.w = w; this.h = h;
    this.inner.style.width = `${w}px`; this.inner.style.height = `${h}px`;
    for (const it of this.items) {
      const nd = it.node;
      if (nd.x == null || jump || this.calm.matches) { nd.x = nd.tx; nd.y = nd.ty; }
    }
    this.moving = true;
  }

  draw(dt) {
    if (!this.moving || !this.items?.length || !this.w) return;
    const ease = this.calm.matches || !dt ? 1 : 1 - Math.exp(-dt * 11);
    let far = 0;
    for (const { node: n } of this.items) {
      n.x += (n.tx - n.x) * ease; n.y += (n.ty - n.y) * ease;
      far = Math.max(far, Math.abs(n.tx - n.x), Math.abs(n.ty - n.y));
      n.el.style.transform = `translate(${n.x.toFixed(1)}px,${n.y.toFixed(1)}px)`;
    }
    const tall = this.tall;
    const lit = this.items.filter((i) => i.kind === 'lit').map((i) => i.node);
    const reachOf = (row) => (tall ? 46 : Math.min(116, (this.w - (row.at(-1).x - row[0].x)) / 4 + 30));
    const all = this.items.map((i) => i.node), past = reachOf(all);
    this.ends.forEach((e, i) => {
      const n = i ? all.at(-1) : all[0], d = i ? past : -past;
      e.style.transform = tall ? `translate(74px,${(n.y + d).toFixed(1)}px) translateY(-50%)` : `translate(${(n.x + d).toFixed(1)}px,${MID + 22}px) translateX(-50%)`;
    });
    this.gaps.forEach((b, g) => {
      const a = lit[g - 1], c = lit[g];
      const reach = reachOf(lit);
      const at = a && c ? { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 } : tall ? { x: AXIS, y: a ? a.y + reach : c.y - reach } : { x: a ? a.x + reach : c.x - reach, y: MID };
      b.style.transform = `translate(${tall ? 0 : at.x.toFixed(1)}px,${at.y.toFixed(1)}px)`;
    });
    if (far < 0.15) this.moving = false;
  }

  #scrollTo(key) {
    const n = this.nodes.get(key);
    if (!n) return;
    const smooth = this.calm.matches ? 'auto' : 'smooth';
    if (!this.tall) this.root.scrollTo({ left: n.tx - this.root.clientWidth / 2, behavior: smooth });
    else {
      const box = this.root.getBoundingClientRect(), y = box.top + n.ty;
      const [from, to] = this.room?.() ?? [0, innerHeight], top = from + 70, bottom = Math.max(top, to - 80);   // with its neighbour above and below
      if (y < top || y > bottom) scrollBy({ top: y < top ? y - top : y - bottom, behavior: smooth });
    }
  }
}
