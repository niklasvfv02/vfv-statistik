/* Offline-Start und Updates. Ein Update wird nur auf Tipp und nie während eines Spiels eingespielt. */
(function () {
  'use strict';
  const L = window.Logik, P = window.Paket;
  const { el, knopf, melde, dialog, zu, abbrechen } = window.Helfer;
  const geht = 'serviceWorker' in navigator && 'caches' in window;

  if (geht) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const spielLaeuft = () => L.liste(localStorage).spiele.some(s => L.spielLaeuft(s, Date.now()));

  async function installiere(info) {
    if (spielLaeuft()) return melde('Gerade läuft ein Spiel. Update bitte danach.', true);
    zu();
    try { await P.lade(info); location.reload(); }
    catch (e) { melde('Update nicht möglich. Die bisherige Version bleibt.', true); }
  }

  async function zeigeStatus(ziel) {
    if (!geht) { ziel.textContent = 'Dieser Browser kann die App nicht ohne Internet starten.'; return; }
    ziel.textContent = 'Wird für den Betrieb ohne Internet vorbereitet …';
    await navigator.serviceWorker.ready;
    const version = await P.aktiv();
    ziel.textContent = '✓ Bereit für den Betrieb ohne Internet (Version ' + version + ')';
    let info;
    try { info = await P.neueste(); } catch (e) { return; }
    if (info.version === version || !ziel.isConnected) return;
    ziel.after(knopf('Neue Version ' + info.version + ' installieren', () => {
      if (spielLaeuft()) return melde('Gerade läuft ein Spiel. Update bitte danach.', true);
      dialog('Update installieren?', el('p', {}, 'Deine Spiele bleiben erhalten. Die App startet danach neu.'),
        el('div', { class: 'reihe' }, abbrechen(), knopf('Installieren', () => installiere(info), { class: 'gruen' })));
    }));
  }
  window.Offline = { zeigeStatus };
})();
