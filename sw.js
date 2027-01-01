/* Liefert die App aus dem Speicher, damit sie ohne Internet startet.
   Diese Datei möglichst nie ändern: Neue Versionen werden über version.json eingespielt. */
importScripts('paket.js');

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (!(await Paket.aktiv())) await Paket.lade(await Paket.neueste());
  })());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const anfrage = event.request, url = new URL(anfrage.url);
  /* Adressen mit ?… sind Update-Anfragen und gehen immer ins Internet. */
  if (anfrage.method !== 'GET' || url.origin !== location.origin || (url.search && anfrage.mode !== 'navigate')) return;
  event.respondWith((async () => {
    const speicher = await caches.open(Paket.PRAEFIX + (await Paket.aktiv()));
    const treffer = await speicher.match(anfrage.mode === 'navigate' ? 'index.html' : anfrage);
    return treffer || fetch(anfrage);
  })());
});
