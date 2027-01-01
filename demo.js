/* Nur erfundene Testdaten. Echte Spieler gehören nie in den Programmcode. */
(function (root) {
  'use strict';
  root.Demo = function () {
    const spieler = [
      [1, 'Toni Test', 'TW'], [12, 'Kim Muster', 'TW'], [3, 'Alex Wolke', 'LA'], [4, 'Sam Fichte', 'RL'],
      [5, 'Robin Stein', 'RM'], [6, 'Luca Feld', 'RR'], [7, 'Mika Sommer', 'RM'], [8, 'Noa Birke', 'RA'],
      [9, 'Jona Bach', 'KM'], [10, 'Charlie Berg', 'RL'], [11, 'Finn Nebel', 'LA'], [13, 'Emil Wiese', 'KM'],
      [14, 'Nico Regen', 'RR'], [15, 'Jannis Kiesel', 'RA']
    ].map(([nr, name, pos]) => ({ id: 'demo-' + nr, nr, name, pos }));
    const gegnerkader = [2, 4, 7, 9, 10, 11, 14, 17, 21, 23]
      .map(nr => ({ id: 'gegner-' + nr, nr, name: '', pos: '' }));
    const s = root.Logik.neuesSpiel({ team: 'mc', gegner: 'Testverein Nord', datum: '2027-01-09', spieler, gegnerkader });
    root.Spielzeit.setzeAufstellung(s, [1, 3, 4, 5, 6, 8, 9].map(nr => 'demo-' + nr), 'demo-1', Date.now(), { halbzeit: 1, zeit: 0 });
    return s;
  };
})(globalThis);
