/* Nach Schließen, Absturz oder Neustart geht ein geöffnetes Spiel genau dort weiter. */
(function () {
  'use strict';
  const spiel = window.Logik.lade(localStorage, localStorage.getItem(window.Logik.AKTIV));
  if (spiel) window.Spielansicht.oeffne(spiel);
  else window.Seiten.start();
})();
