/* Kleine Helfer für alle Bildschirme. Texte werden nie als HTML ausgewertet. */
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  function el(tag, eigenschaften, ...kinder) {
    const e = document.createElement(tag);
    Object.entries(eigenschaften || {}).forEach(([k, v]) => {
      if (k === 'click') e.addEventListener('click', v);
      else if (k === 'class') e.className = v;
      else e[k] = v;
    });
    kinder.flat(Infinity).forEach(k => { if (k !== null && k !== false && k !== undefined) e.append(k); });
    return e;
  }
  const knopf = (text, click, extra) => el('button', Object.assign({ type: 'button', click }, extra), text);
  let timer;
  /* Safari auf dem iPad zeigt den gedrückten Zustand sonst nicht */
  document.addEventListener('touchstart', () => {}, { passive: true });
  function melde(text, warnung) {
    const m = $('meldung');
    m.textContent = text;
    m.className = 'sichtbar' + (warnung ? ' warnung' : '');
    clearTimeout(timer);
    timer = setTimeout(() => { m.className = ''; }, warnung ? 4000 : 2500);
  }
  function dialog(titel, ...inhalt) {
    $('dialog').replaceChildren(el('div', { class: 'kasten' }, el('h2', {}, titel), inhalt));
    $('dialog').hidden = false;
  }
  const zu = () => { $('dialog').hidden = true; };
  const abbrechen = text => knopf(text || 'Abbrechen', zu);
  root.Helfer = { $, el, knopf, melde, dialog, zu, abbrechen };
})(globalThis);
