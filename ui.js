/* Spielansicht. Jede Änderung wird sofort gespeichert. */
(function () {
  'use strict';
  const L = window.Logik;
  const { $, el, knopf, melde, dialog, zu, abbrechen } = window.Helfer;

  let spiel = null;
  const ui = { gewaehlt: '', wartend: '', offen: '', weg: {}, seite: 'vfv', bestaetigt: '' };

  const spielerVon = id => spiel.spieler.find(p => p.id === id);
  const gegnerVon = id => spiel.gegnerkader.find(g => g.id === id);
  const kurzName = p => p ? '#' + p.nr + ' ' + p.name.split(' ')[0] : '';
  const offeneAktion = () => spiel.aktionen.find(a => a.id === ui.offen);
  function beschreibe(a) {
    const wer = a.spielerId ? kurzName(spielerVon(a.spielerId)) : (gegnerVon(a.gegnerId) ? 'Gegner ' + gegnerVon(a.gegnerId).nr : '');
    return L.NAMEN[a.aktion] + (wer ? ' ' + wer : '') + (a.zone ? ' ' + a.zone : '');
  }

  /* Welche Zusatzangabe wird als Nächstes erfragt? Jede lässt sich überspringen. */
  function schritt(a) {
    const f = L.felder(a.aktion);
    if (f.zone && !a.zone && !ui.weg.zone) return 'zone';
    if (L.ABWEHR[a.zone] && !a.abwehr && !ui.weg.abwehr) return 'abwehr';
    if (f.assist && !a.assistId && !ui.weg.assist) return 'assist';
    return '';
  }
  function speichern() {
    try { L.speichere(localStorage, spiel, Date.now()); }
    catch (e) { melde('ACHTUNG: Speichern fehlgeschlagen! Bitte sofort eine Zwischensicherung speichern.', true); }
  }
  function geaendert() { speichern(); zeichne(); }

  /* ---------- Erfassen ---------- */
  function erfasse(k, spielerId) {
    const a = L.fuegeHinzu(spiel, k, spielerId, Date.now());
    const f = L.felder(k);
    ui.offen = (f.zone || f.assist || f.gegnerNr) ? a.id : '';
    ui.weg = {};
    ui.gewaehlt = ui.wartend = '';
    ui.bestaetigt = '✓ ' + beschreibe(a);
    if (k === 'Z' && L.zeitstrafen(spiel, spielerId) >= 3) melde('Achtung: 3. Zeitstrafe für ' + kurzName(spielerVon(spielerId)) + ' – Disqualifikation!', true);
    geaendert();
  }
  function tippeAktion(k) {
    if (!L.felder(k).spieler) return erfasse(k, '');
    if (ui.gewaehlt) return erfasse(k, ui.gewaehlt);
    ui.wartend = ui.wartend === k ? '' : k;
    zeichne();
  }
  function tippeSpieler(id) {
    if (ui.wartend) return erfasse(ui.wartend, id);
    ui.gewaehlt = ui.gewaehlt === id ? '' : id;
    ui.seite = 'vfv';
    zeichne();
  }
  function ergaenze(werte) {
    const a = L.ergaenze(spiel, ui.offen, werte);
    /* Ist nichts mehr offen, schließt sich die Nachfrage. */
    if (a && !schritt(a) && (!L.felder(a.aktion).gegnerNr || a.gegnerId)) ui.offen = '';
    geaendert();
  }
  function tippeGegnerNr(id) {
    const a = offeneAktion();
    if (!a || !L.felder(a.aktion).gegnerNr) return melde('Erst Gegentor, 7m oder Strafe erfassen, dann die Nummer.');
    ergaenze({ gegnerId: id });
  }
  function rueckgaengig() {
    const r = L.rueckgaengig(spiel);
    if (!r) return;
    ui.offen = ui.gewaehlt = ui.wartend = '';
    ui.bestaetigt = '↶ Rückgängig: ' + beschreibe(r.aktion);
    geaendert();
  }

  /* ---------- Kopfzeile ---------- */
  function zeichneKopf() {
    const s = L.stand(spiel);
    const hz = spiel.uhr.halbzeit;
    const an = L.laeuft(spiel, Date.now());
    $('kopf').replaceChildren(
      el('div', { id: 'stand' }, el('b', {}, s[0] + ' : ' + s[1]), el('span', {}, 'VfV – ' + spiel.gegner)),
      knopf('', uhrDialog, { id: 'uhr', title: 'Uhr korrigieren' }),
      knopf(an ? 'Pause' : 'Start', () => {
        if (an) L.pause(spiel, Date.now()); else L.start(spiel, Date.now());
        geaendert();
      }, { class: 'schmal' + (an ? ' gewaehlt' : ' gruen'), id: 'start' }),
      knopf(hz + '. Halbzeit', halbzeitDialog, { class: 'schmal' }),
      knopf('Auszeit VfV (' + L.auszeiten(spiel, 'ao') + ')', () => auszeit('ao'), { class: 'schmal' }),
      knopf('Auszeit Gegner (' + L.auszeiten(spiel, 'ag') + ')', () => auszeit('ag'), { class: 'schmal' }),
      el('div', { id: 'strafen' }),
      knopf('⋯', menueDialog, { class: 'menue', title: 'Menü' })
    );
    zeichneUhr();
  }
  function auszeit(k) { L.pause(spiel, Date.now()); erfasse(k, ''); }
  function zeichneUhr() {
    const jetzt = Date.now();
    $('uhr').textContent = L.zeitText(L.sekunde(spiel, jetzt));
    $('strafen').replaceChildren(...L.strafen(spiel, jetzt).map(x => {
      const wer = x.vfv ? spielerVon(x.a.spielerId) : gegnerVon(x.a.gegnerId);
      return el('span', { class: 'strafe' + (x.vfv ? '' : ' gegner') },
        (wer ? '#' + wer.nr : (x.vfv ? 'VfV' : 'Geg')) + ' ' + L.zeitText(x.rest));
    }));
  }

  /* ---------- Spieler, Feld, Aktionen ---------- */
  function zeichneLinks() {
    const liste = [...spiel.spieler].sort((a, b) => a.nr - b.nr);
    const tw = liste.filter(p => p.pos === 'TW' || p.id === spiel.torwartId);
    const raster = el('div', { class: 'spieler' }, liste.map(p =>
      el('button', { type: 'button', class: ui.gewaehlt === p.id ? 'gewaehlt' : '', click: () => tippeSpieler(p.id) },
        el('b', {}, String(p.nr)), el('span', {}, p.name.split(' ')[0]))));
    raster.style.gridTemplateColumns = 'repeat(' + (liste.length > 18 ? 4 : liste.length > 12 ? 3 : 2) + ', minmax(0, 1fr))';
    $('links').replaceChildren(
      el('div', { class: 'torwaerter' },
        tw.map(p => el('button', { type: 'button', class: p.id === spiel.torwartId ? 'aktiv' : '', click: () => { spiel.torwartId = p.id; geaendert(); } },
          el('small', {}, p.id === spiel.torwartId ? 'IM TOR' : 'Bank'), el('br'), kurzName(p))),
        knopf('TW …', torwartDialog, { title: 'Anderen Torwart wählen' })),
      raster);
  }

  function zeichneMitte() {
    const a = offeneAktion();
    const f = a ? L.felder(a.aktion) : {};
    let text = ui.bestaetigt || 'Spieler oder Aktion antippen';
    if (a) text = beschreibe(a);
    if (ui.gewaehlt) text = kurzName(spielerVon(ui.gewaehlt)) + ': jetzt Aktion antippen';
    if (ui.wartend) text = L.NAMEN[ui.wartend] + ': jetzt Spieler antippen';
    const auswahl = ui.gewaehlt || ui.wartend;
    const was = a && !auswahl ? schritt(a) : '';
    let schliessen = null;
    if (auswahl) schliessen = knopf('Abbrechen', () => { ui.gewaehlt = ui.wartend = ''; zeichne(); });
    else if (was) schliessen = knopf('Überspringen', () => { ui.weg[was] = true; ergaenze({}); }, { class: 'gruen' });
    else if (a) schliessen = knopf('Fertig', () => { ui.offen = ''; zeichne(); }, { class: 'gruen' });

    const feld = el('div', { class: 'spielfeld' }, el('div', { class: 'tor' }, 'TOR'), L.ZONEN.map(z => {
      const b = knopf(z, () => ergaenze({ zone: z }), { disabled: !f.zone, class: a && a.zone === z ? 'gewaehlt' : '' });
      b.style.gridArea = z;
      return b;
    }));
    const rahmen = el('div', { class: 'feldrahmen' }, feld);
    if (was === 'abwehr') {
      rahmen.append(el('div', { class: 'schritt abwehr' },
        el('p', {}, a.zone + ': Wer wurde überspielt?'),
        L.ABWEHR[a.zone].map(x => knopf(x, () => ergaenze({ abwehr: x })))));
    }
    if (was === 'assist') {
      rahmen.append(el('div', { class: 'schritt assist' },
        el('p', {}, 'Assist von:'),
        [...spiel.spieler].sort((x, y) => x.nr - y.nr).filter(p => p.id !== a.spielerId)
          .map(p => knopf(kurzName(p), () => ergaenze({ assistId: p.id })))));
    }
    const hinweis = f.gegnerNr && el('p', { class: 'hinweis' },
      a.gegnerId ? 'Gegner #' + gegnerVon(a.gegnerId).nr : '↓ Unten die Gegnernummer antippen (optional)');

    $('mitte').replaceChildren(...[el('div', { class: 'titel' }, el('p', {}, text), schliessen), rahmen, hinweis].filter(Boolean));
  }

  function zeichneRechts() {
    const vfv = ui.seite === 'vfv';
    const reiter = (seite, text) => knopf(text, () => { ui.seite = seite; ui.gewaehlt = ui.wartend = ''; zeichne(); },
      { class: ui.seite === seite ? 'an' : '' });
    $('rechts').replaceChildren(
      el('div', { class: 'reiter' }, reiter('vfv', 'VfV'), reiter('gegner', 'Gegner')),
      el('div', { class: 'aktionen' + (vfv ? '' : ' gegner') }, (vfv ? L.VFV : L.GEGNER).map(([k, name]) =>
        el('button', { type: 'button', lang: 'de', click: () => tippeAktion(k),
          class: ui.wartend === k ? 'gewaehlt' : (k === 'T' || k === 'h' || k === 'q' ? 'gruen' : '') },
          name, el('small', {}, '(' + k + ')')))));
  }

  /* ---------- Fußzeile ---------- */
  function zeichneFuss() {
    const a = offeneAktion();
    const liste = [...spiel.gegnerkader].sort((x, y) => x.nr - y.nr);
    const passt = liste.length <= 13;
    const nummern = el('div', { class: 'nummern' + (a && L.felder(a.aktion).gegnerNr ? ' offen' : '') },
      (passt ? liste : liste.slice(0, 12)).map(g => knopf(String(g.nr), () => tippeGegnerNr(g.id))),
      passt ? null : knopf('…', alleNummernDialog, { title: 'Alle Gegnernummern' }),
      knopf('+', neueNummerDialog, { title: 'Gegnernummer hinzufügen' }));
    const letzte = spiel.aktionen.slice(-5).reverse();
    $('fuss').replaceChildren(
      nummern,
      el('div', { class: 'letzte' }, el('div', { class: 'chips' },
        letzte.map(x => el('button', { type: 'button', click: () => bearbeiteDialog(x.id) }, el('small', {}, [L.zeitText(x.zeit), x.spielerId ? kurzName(spielerVon(x.spielerId)) : (gegnerVon(x.gegnerId) ? 'Gegner ' + gegnerVon(x.gegnerId).nr : ''), x.zone].filter(Boolean).join(' · ')), el('br'), L.NAMEN[x.aktion])),
        knopf('Alle Aktionen (' + spiel.aktionen.length + ')', alleAktionenDialog, { class: 'gruen' }))),
      knopf('↶ Rückgängig', rueckgaengig, { id: 'zurueck', disabled: !spiel.verlauf.length }));
  }

  function zeichne() { zeichneKopf(); zeichneLinks(); zeichneMitte(); zeichneRechts(); zeichneFuss(); }

  /* ---------- Dialoge ---------- */
  function uhrDialog() {
    const anzeige = el('div', { class: 'gross' });
    const neu = () => { anzeige.textContent = L.zeitText(L.sekunde(spiel, Date.now())); };
    const um = d => knopf((d > 0 ? '+' : '−') + Math.abs(d) + ' s', () => {
      L.stelleUhr(spiel, L.sekunde(spiel, Date.now()) + d, Date.now()); neu(); geaendert();
    });
    neu();
    dialog('Uhr korrigieren', anzeige,
      el('div', { class: 'reihe' }, um(-60), um(-10), um(-1), um(1), um(10), um(60)),
      knopf('Fertig', zu, { class: 'gruen' }));
  }
  function halbzeitDialog() {
    const hz = spiel.uhr.halbzeit;
    const ziel = hz === 1 ? 2 : 1;
    dialog(hz === 1 ? '2. Halbzeit beginnen?' : 'Zurück zur 1. Halbzeit?',
      el('p', {}, hz === 1
        ? 'Halbzeitstand ' + L.stand(spiel, 1).join(' : ') + '. Die Uhr springt auf ' + L.zeitText(spiel.halbzeitSekunden) + ' und wartet auf Start.'
        : 'Nur zum Korrigieren. Die Uhr springt auf das Ende der 1. Halbzeit.'),
      el('div', { class: 'reihe' }, abbrechen(), knopf('Ja', () => {
        L.setzeHalbzeit(spiel, ziel);
        if (ziel === 1) L.stelleUhr(spiel, spiel.halbzeitSekunden, Date.now());
        zu(); geaendert();
      }, { class: 'gruen' })));
  }
  function menueDialog() {
    /* Bei Auswertung und Einstellungen bleibt das Spiel vorgemerkt: Nach einem Neustart geht es dort weiter. */
    const gehe = (ziel, behalten = true) => () => { zu(); schliesse(behalten); ziel(spiel); };
    dialog('Menü',
      knopf('Zwischensicherung speichern', () => { zu(); window.Seiten.sichere(spiel); }, { class: 'gruen' }),
      knopf('Auswertung', gehe(s => window.Seiten.auswertung(s, true))),
      knopf('Statistik für den Planer exportieren', () => { zu(); window.Seiten.exportiere(spiel); }),
      knopf('Spiel-Einstellungen (Spieler, Torwart, Gegnernummern)', gehe(s => window.Seiten.einrichten(s))),
      knopf('Zur Startseite', gehe(() => window.Seiten.start(), false)),
      abbrechen('Schließen'));
  }
  function torwartDialog() {
    dialog('Wer steht im Tor?', el('div', { class: 'ziffern' }, spiel.spieler.map(p =>
      knopf(kurzName(p), () => { spiel.torwartId = p.id; zu(); geaendert(); }, { class: p.id === spiel.torwartId ? 'gruen' : '' }))), abbrechen());
  }
  function alleNummernDialog() {
    dialog('Gegnernummern', el('div', { class: 'ziffern' },
      [...spiel.gegnerkader].sort((x, y) => x.nr - y.nr).map(g => knopf(String(g.nr), () => { zu(); tippeGegnerNr(g.id); }))), abbrechen());
  }
  function neueNummerDialog() {
    let eingabe = '';
    const anzeige = el('div', { class: 'gross' }, '–');
    const setze = v => { eingabe = v.slice(0, 2); anzeige.textContent = eingabe || '–'; };
    const taste = z => knopf(z, () => setze(eingabe + z));
    dialog('Neue Gegnernummer', anzeige,
      el('div', { class: 'ziffern' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(taste), knopf('⌫', () => setze(eingabe.slice(0, -1))), taste('0'),
        knopf('OK', () => {
          if (!eingabe) return;
          const nr = Number(eingabe);
          if (L.doppelteNummer(spiel, nr)) return melde('Die Nummer ' + nr + ' gibt es schon.', true);
          const g = { id: L.neueId(), nr, name: '', pos: '' };
          spiel.gegnerkader.push(g);
          zu();
          const a = offeneAktion();
          if (a && L.felder(a.aktion).gegnerNr) ergaenze({ gegnerId: g.id }); else geaendert();
        }, { class: 'gruen' })),
      abbrechen());
  }
  function alleAktionenDialog() {
    dialog('Alle Aktionen', el('div', { class: 'liste' },
      [...spiel.aktionen].reverse().map(a => knopf(L.zeitText(a.zeit) + ' · ' + a.halbzeit + '. HZ · ' + beschreibe(a), () => bearbeiteDialog(a.id))),
      spiel.aktionen.length ? null : el('p', {}, 'Noch keine Aktionen.')), abbrechen('Schließen'));
  }

  function bearbeiteDialog(id) {
    const original = spiel.aktionen.find(a => a.id === id);
    if (!original) return;
    const w = Object.assign({}, original);
    const felderBox = el('div', { class: 'liste' });
    function wahl(titel, schluessel, optionen, leer) {
      const s = el('select', {}, (leer === null ? [] : [['', leer]]).concat(optionen).map(([wert, text]) => el('option', { value: wert }, text)));
      s.value = String(w[schluessel]);
      s.addEventListener('change', () => { w[schluessel] = schluessel === 'halbzeit' ? Number(s.value) : s.value; baue(); });
      return el('label', {}, titel, s);
    }
    function zahl(titel, wert, max, setze) {
      const i = el('input', { type: 'number', inputMode: 'numeric', min: 0, max, value: wert });
      i.addEventListener('input', () => setze(Math.max(0, Math.min(max, Math.floor(Number(i.value) || 0)))));
      return el('label', {}, titel, i);
    }
    function baue() {
      const f = L.felder(w.aktion);
      const spieler = [...spiel.spieler].sort((x, y) => x.nr - y.nr).map(p => [p.id, kurzName(p)]);
      felderBox.replaceChildren(...[
        wahl('Aktion', 'aktion', [...L.VFV, ...L.GEGNER, ...L.AUSZEIT], null),
        f.spieler && wahl('Spieler', 'spielerId', spieler, 'bitte wählen'),
        f.assist && wahl('Assist', 'assistId', spieler.filter(p => p[0] !== w.spielerId), 'keiner'),
        f.torwart && wahl('Torwart', 'torwartId', spieler, 'aktiver Torwart'),
        f.zone && wahl('Wurfzone', 'zone', L.ZONEN.map(z => [z, z]), 'offen'),
        f.zone && L.ABWEHR[w.zone] && wahl('Überspielt', 'abwehr', L.ABWEHR[w.zone].map(z => [z, z]), 'offen'),
        f.gegnerNr && wahl('Gegnernummer', 'gegnerId', [...spiel.gegnerkader].sort((x, y) => x.nr - y.nr).map(g => [g.id, String(g.nr)]), 'offen'),
        wahl('Halbzeit', 'halbzeit', [['1', '1. Halbzeit'], ['2', '2. Halbzeit']], null),
        zahl('Minute', Math.floor(w.zeit / 60), 99, m => { w.zeit = m * 60 + w.zeit % 60; }),
        zahl('Sekunde', w.zeit % 60, 59, s => { w.zeit = Math.floor(w.zeit / 60) * 60 + s; })
      ].filter(Boolean));
    }
    baue();
    dialog('Aktion ändern', felderBox, el('div', { class: 'reihe' },
      knopf('Löschen', () => { L.loesche(spiel, id); if (ui.offen === id) ui.offen = ''; zu(); melde('Gelöscht – mit „Rückgängig“ zurückholen.'); geaendert(); }),
      abbrechen(),
      knopf('Speichern', () => {
        if (L.felder(w.aktion).spieler && !w.spielerId) return melde('Bitte einen Spieler wählen.', true);
        const von = (w.halbzeit - 1) * spiel.halbzeitSekunden, bis = w.halbzeit * spiel.halbzeitSekunden;
        if (w.zeit < von || w.zeit > bis) return melde('In der ' + w.halbzeit + '. Halbzeit muss die Zeit zwischen ' + L.zeitText(von) + ' und ' + L.zeitText(bis) + ' liegen.', true);
        const neu = L.aendere(spiel, id, w); zu(); geaendert();
        if (neu.aktion === 'Z' && L.zeitstrafen(spiel, neu.spielerId) >= 3) melde('Achtung: 3. Zeitstrafe für ' + kurzName(spielerVon(neu.spielerId)) + ' – Disqualifikation!', true);
      }, { class: 'gruen' })));
  }

  /* ---------- Bildschirm wach halten, Uhr anzeigen ---------- */
  let sperre = null;
  async function wachHalten() {
    if (!spiel || !aktiv() || !('wakeLock' in navigator) || document.visibilityState !== 'visible' || (sperre && !sperre.released)) return;
    try { sperre = await navigator.wakeLock.request('screen'); } catch (e) { /* nicht unterstützt oder abgelehnt */ }
  }
  const aktiv = () => document.body.classList.contains('im-spiel');
  document.addEventListener('visibilitychange', () => { wachHalten(); if (aktiv()) zeichne(); });
  document.addEventListener('click', wachHalten);

  setInterval(() => {
    if (!aktiv()) return;
    const jetzt = Date.now();
    if (spiel.uhr.laeuftSeit !== null && !L.laeuft(spiel, jetzt)) {
      L.pause(spiel, jetzt);
      melde('Ende der ' + spiel.uhr.halbzeit + '. Halbzeit.', true);
      geaendert();
    } else zeichneUhr();
  }, 250);

  function oeffne(neuesSpiel) {
    spiel = neuesSpiel;
    Object.assign(ui, { gewaehlt: '', wartend: '', offen: '', weg: {}, seite: 'vfv', bestaetigt: '' });
    document.body.classList.add('im-spiel');
    try { localStorage.setItem(L.AKTIV, spiel.id); } catch (e) { /* Speichern meldet den Fehler */ }
    zeichne();
    speichern();
    wachHalten();
  }
  function schliesse(behalten) {
    document.body.classList.remove('im-spiel');
    if (!behalten) localStorage.removeItem(L.AKTIV);
    if (sperre) sperre.release().catch(() => {});
    sperre = null;
  }
  window.Spielansicht = { oeffne };
})();
