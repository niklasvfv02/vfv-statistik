/* Helles und dunkles Design. Wird im Kopf der Seite vor dem Stylesheet geladen, damit nichts aufblitzt.
   Gespeichert wird nur die Wahl; gespeicherte Spiele werden nie angefasst. */
(function (root) {
  'use strict';
  const SCHLUESSEL = 'vfv.design';
  const WAHLEN = [['hell', 'Hell'], ['dunkel', 'Dunkel'], ['auto', 'Automatisch']];
  const LEISTE = { hell: '#ffffff', dunkel: '#12232e' };
  /* Ohne gespeicherte Wahl bleibt es beim bisherigen dunklen Design. */
  function lese(speicher) {
    try { const w = speicher.getItem(SCHLUESSEL); return WAHLEN.some(x => x[0] === w) ? w : 'dunkel'; }
    catch (e) { return 'dunkel'; }
  }
  const ermittle = (wahl, iPadDunkel) => wahl === 'auto' ? (iPadDunkel ? 'dunkel' : 'hell') : wahl;

  function erzeuge(speicher, doc, media) {
    let wahl = lese(speicher);
    const aktiv = () => ermittle(wahl, !!(media && media.matches));
    function wende() {
      doc.documentElement.setAttribute('data-design', aktiv());
      const m = doc.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute('content', LEISTE[aktiv()]);
    }
    function setze(neu) {
      wahl = neu;
      wende();
      try { speicher.setItem(SCHLUESSEL, neu); } catch (e) { /* gilt dann nur bis zum Schließen */ }
    }
    if (media && media.addEventListener) media.addEventListener('change', wende);
    if (doc.addEventListener) doc.addEventListener('visibilitychange', wende);
    wende();
    return { wahl: () => wahl, aktiv, setze, umschalten: () => setze(aktiv() === 'hell' ? 'dunkel' : 'hell') };
  }

  root.DesignBau = { SCHLUESSEL, WAHLEN, lese, ermittle, erzeuge };
  if (root.document) {
    let speicher = null;
    try { speicher = root.localStorage; } catch (e) { /* ohne Speicher gilt dunkel */ }
    root.Design = erzeuge(speicher, root.document, root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)'));
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
