// A Table runs one game and is the only place the rules are applied. It lives on
// the big screen. The phones (and the big screen's own page) send it moves and
// get back what they are allowed to see.

import { Game, SCREEN, fits } from './engine.js';

const GRACE = 1300;          // lets last-second locks arrive from slow connections
const BOT_NAMES = ['Rudolf', 'Donner', 'Blitzen', 'Komeet', 'Cupido', 'Danser', 'Sneeuwpop', 'Kerstkrans'];

export class Table {
  /**
   * picture  id -> promise of {data, thumb}, the small versions of a photo that phones get
   * saved    what save() gave before the big screen reloaded
   */
  constructor({ songs, photos = [], seen = [], settings, code = null, picture = async () => null, saved = null }) {
    this.game = saved ? Game.load(saved, { songs, photos }) : new Game({ songs, photos, seen, settings });
    this.code = code;
    this.picture = picture;
    this.seats = new Map();   // seat id -> function that delivers a message
    this.timers = new Set();
    if (this.game.phase === 'play') this.#roundBegan();
  }

  /** The big screen: sees everything, plays nothing. */
  watch(deliver) { this.seats.set(SCREEN, deliver); this.push(); }

  sit(id, name, deliver) {
    let p = this.game.player(id);
    if (p) this.game.setOnline(id, true);
    else p = this.game.add({ id, name });
    if (!p) return null;
    this.seats.set(id, deliver);
    this.push();
    this.#album(id);
    return p;
  }

  /** During a game a seat is kept: someone whose phone fell asleep comes back to their own line. */
  stand(id, { forget = false } = {}) {
    this.seats.delete(id);
    if (forget || this.game.phase === 'lobby') this.game.remove(id);
    else this.game.setOnline(id, false);
    this.push();
  }

  // ---- Photos ---------------------------------------------------------------

  async #send(id, photo, full) {
    const pic = await this.picture(photo).catch(() => null);
    if (pic) this.seats.get(id)?.({ t: 'picture', id: photo, thumb: pic.thumb, ...(full && { data: pic.data }) });
  }

  #showing() { const g = this.game; return ['play', 'reveal'].includes(g.phase) && g.card?.photo ? g.card.id : null; }

  /** Someone who comes (back) in gets the photo on the table and the small ones on their line. */
  #album(id) {
    const now = this.#showing();
    if (now) this.#send(id, now, true);
    for (const c of this.game.sideOf(id)?.line ?? []) if (c.photo && c.id !== now) this.#send(id, c.id, false);
  }

  // ---- Clocks ---------------------------------------------------------------

  #later(ms, fn) {
    const { count, phase } = this.game;
    const h = setTimeout(() => {
      this.timers.delete(h);
      if (this.game.count === count && this.game.phase === phase) fn();
    }, ms);
    this.timers.add(h);
  }

  #clear() { this.timers.forEach(clearTimeout); this.timers.clear(); }

  #roundBegan() {
    const g = this.game;
    this.#clear();
    if (g.deadline) this.#later(Math.max(0, g.deadline - g.now()) + GRACE, () => { g.reveal(); this.push(); });
    const photo = this.#showing();
    if (photo) for (const id of this.seats.keys()) if (id !== SCREEN) this.#send(id, photo, true);
    for (const bot of g.players.filter((p) => p.bot)) {
      this.#later(3000 + Math.random() * Math.min(g.settings.seconds || 30, 30) * 500, () => {
        const side = g.sideOf(bot.id);
        if (!side) return;
        let gap = Math.floor(Math.random() * (side.line.length + 1));
        if (Math.random() < 0.6) { gap = 0; while (!fits(side.line, gap, g.card.y)) gap++; }
        this.handle(bot.id, { t: g.settings.teams && side.captain !== bot.id ? 'point' : 'lock', gap });
      });
    }
  }

  // ---- Moves ----------------------------------------------------------------

  handle(id, msg) {
    const g = this.game, host = id === SCREEN;
    switch (msg?.t) {
      case 'lock': g.lock(id, msg.gap); break;
      case 'point': g.point(id, msg.gap); break;
      case 'dim': g.dim(id); break;
      case 'auto': g.auto(id); break;
      case 'guess': { const heard = g.guess(id, msg); if (heard) this.seats.get(id)?.({ t: 'guess', ...heard }); break; }
      case 'team': if (host || (msg.id ?? id) === id) g.setTeam(msg.id ?? id, msg.team); break;
      default: if (!host || !this.#lead(msg)) return;
    }
    if (g.phase !== 'play') this.#clear();
    this.push();
  }

  /** What only the big screen may do. */
  #lead(msg) {
    const g = this.game;
    switch (msg?.t) {
      case 'settings': if (g.phase === 'lobby') g.configure(msg.settings ?? {}); break;
      case 'shuffle': g.shuffleTeams(); break;
      case 'bot': if (g.phase === 'lobby') this.#addBot(); break;
      case 'kick': this.seats.get(msg.id)?.({ t: 'kicked' }); this.stand(msg.id, { forget: true }); break;
      case 'start':
        if (g.phase !== 'lobby') return false;
        g.players.filter((p) => !p.online).forEach((p) => g.remove(p.id));
        if (g.start()) this.#roundBegan();
        break;
      case 'reveal': g.reveal(); break;
      case 'next': if (g.phase === 'reveal' && !g.finish() && g.next()) this.#roundBegan(); break;
      case 'skip': if (g.skip()) this.#roundBegan(); break;
      case 'again': if (g.phase === 'over') g.toLobby(); break;
      default: return false;
    }
    return true;
  }

  #addBot() {
    const free = BOT_NAMES.filter((n) => !this.game.players.some((p) => p.name === n));
    this.game.add({ id: `bot-${Math.random().toString(36).slice(2, 8)}`, name: free[Math.floor(Math.random() * free.length)] ?? 'Robot', bot: true });
  }

  push() { for (const [id, deliver] of this.seats) deliver({ t: 'view', view: { ...this.game.view(id), code: this.code } }); }

  close() { this.#clear(); this.seats.clear(); }
}
