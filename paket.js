/* Lädt eine komplette App-Version in den Speicher. Wird von der Seite und vom Service Worker benutzt.
   Gelöscht werden hier nur alte Programmdateien, nie Spiele. */
(function (root) {
  'use strict';
  const META = 'vfv-meta', PRAEFIX = 'vfv-app-';

  async function aktiv() {
    const r = await (await caches.open(META)).match('aktiv');
    return r ? r.text() : '';
  }
  async function neueste() {
    const r = await fetch('version.json?pruefen=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('Version nicht erreichbar');
    return r.json();
  }
  /* Erst wenn jede Datei da ist, wird auf die neue Version umgeschaltet. */
  async function lade(info) {
    const speicher = await caches.open(PRAEFIX + info.version);
    for (const datei of info.dateien) {
      const r = await fetch(datei + '?v=' + encodeURIComponent(info.version), { cache: 'reload' });
      if (!r.ok) throw new Error('Datei fehlt: ' + datei);
      await speicher.put(datei, r);
    }
    await (await caches.open(META)).put('aktiv', new Response(info.version));
    for (const name of await caches.keys()) {
      if (name.startsWith(PRAEFIX) && name !== PRAEFIX + info.version) await caches.delete(name);
    }
  }
  root.Paket = { PRAEFIX, aktiv, neueste, lade };
})(typeof globalThis !== 'undefined' ? globalThis : this);
