// The host's side of the letterbox: logging in, and the link to share.

import { h, icon } from './dom.js';
import { labelled, toast } from './app.js';
import { NAME, KEEPER } from './config.js';
import { qrCode } from './qr.js';
import * as inbox from './inbox.js';

export const WHY = {
  password: 'Dat wachtwoord klopt niet.',
  busy: 'Te vaak geprobeerd. Wacht even en probeer het opnieuw.',
  offline: 'Geen verbinding met Firebase. Kijk je internet na.',
  login: 'Je bent uitgelogd. Log opnieuw in om foto’s op te halen.',
  refused: 'Firebase laat dit niet toe. Kijk na of de regels uit firestore.rules erin staan.',
  missing: 'Firebase vindt de database niet. Is Firestore aangezet?',
  broken: 'Firebase geeft een fout. Kijk na of het project juist is ingesteld.',
};
export const why = (e) => WHY[e.kind] ?? 'Er ging iets mis. Probeer het opnieuw.';

const address = (box) => new URL(`insturen/#${box.name}`, `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`).href;

/** onIn: called once you are logged in. */
export function letterbox(onIn) {
  const d = h('dialog', { class: 'ask post', 'aria-labelledby': 'post-title' });
  const title = (text) => h('h2', { id: 'post-title' }, text);

  function login(message = '') {
    const word = h('input', { id: 'pass', type: 'password', autocomplete: 'current-password', placeholder: ' ', 'aria-describedby': 'pass-error', oninput: () => { bad.textContent = ''; word.removeAttribute('aria-invalid'); } });
    const bad = h('p', { class: 'error', id: 'pass-error', role: 'alert' }, message), go = h('button', { class: 'btn hot', type: 'submit' }, icon('key'), 'Inloggen');
    d.replaceChildren(title('Laat anderen foto’s insturen'),
      h('p', {}, 'Je krijgt een link om te delen. Wat mensen insturen, verschijnt hier, en jij kiest wat er meedoet.'),
      h('form', { novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        if (!word.value) { bad.textContent = 'Vul het wachtwoord in dat je bij Firebase koos.'; word.focus(); return; }
        go.disabled = true;
        try { await inbox.signIn(word.value); } catch (x) { console.warn(x.kind, x.detail); go.disabled = false; bad.textContent = why(x); word.setAttribute('aria-invalid', 'true'); word.select(); return; }
        await share(); onIn();
      } },
        h('input', { type: 'text', autocomplete: 'username', value: KEEPER, readonly: true, hidden: true }),
        labelled(word, 'lock', 'Wachtwoord van de spelleider'), bad,
        h('div', { class: 'act' }, h('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'Annuleren'), go)));
    word.focus();
  }

  async function share() {
    d.replaceChildren(title('Even geduld'), h('p', { role: 'status' }, 'De brievenbus gaat open…'));
    let url;
    try { url = address(await inbox.myBox()); }
    catch (e) {
      console.warn(e.kind, e.detail);
      if (e.kind === 'login') { login(why(e)); return; }
      d.replaceChildren(title('Dat lukt nog niet'), h('p', {}, why(e)), h('div', { class: 'act' }, h('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'Sluiten'), h('button', { class: 'btn hot', type: 'button', onclick: share }, icon('again'), 'Opnieuw proberen')));
      return;
    }
    const copy = async () => { try { await navigator.clipboard.writeText(url); toast('Link gekopieerd.'); d.close(); } catch { prompt('Kopieer deze link:', url); } };
    d.replaceChildren(...[title('Deel deze link'), qrCode(url, 'QR-code om foto’s in te sturen'), h('p', { class: 'url' }, url.replace(/^https?:\/\//, '')),
      h('button', { class: 'btn hot wide', type: 'button', autofocus: true, onclick: copy }, icon('link'), 'Link kopiëren'),
      navigator.share && matchMedia('(pointer: coarse)').matches && h('button', { class: 'btn wide', type: 'button', onclick: () => navigator.share({ title: NAME, text: `Stuur je foto’s in voor ${NAME}`, url }).catch(() => {}) }, icon('send'), 'Delen'),
      h('p', { class: 'fine' }, 'Wie de link heeft, kan foto’s insturen maar niets bekijken. Ze wachten versleuteld bij Firebase tot jij dit fotoboek opent. Daarna staan ze alleen nog hier.'),
      h('div', { class: 'act' }, h('button', { class: 'btn', type: 'button', onclick: () => { inbox.signOut(); d.close(); toast('Uitgelogd. Je link blijft werken.'); } }, icon('exit'), 'Uitloggen'), h('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'Sluiten'))].filter(Boolean));
  }

  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  if (inbox.signedIn()) share(); else login();
}
