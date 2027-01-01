/* Startseite, Einrichtung, Auswertung und Dateien. */
(function () {
  'use strict';
  const L = window.Logik, X = window.Austausch, W = window.Auswertung, Z = window.Spielzeit;
  const { $, el, knopf, melde, dialog, zu, abbrechen } = window.Helfer;

  const datumText = d => d ? d.split('-').reverse().join('.') : 'ohne Datum';
  const titel = s => 'VfV ' + s.team + (s.heim ? ' – ' : ' bei ') + (s.gegner || 'Gegner');
  const nachNr = liste => [...liste].sort((a, b) => a.nr - b.nr);

  function zeige(...inhalt) {
    document.body.classList.remove('im-spiel', 'im-neu');
    $('seite').replaceChildren(el('div', { class: 'blatt' }, inhalt));
    $('seite').scrollTop = 0;
  }
  function speichere(s) {
    try { L.speichere(localStorage, s, Date.now()); return true; }
    catch (e) { melde('ACHTUNG: Speichern fehlgeschlagen! Der Speicher ist voll oder gesperrt.', true); return false; }
  }
  const spielOeffnen = s => { if (L.begonnen(s)) window.Spielansicht.oeffne(s); else einrichten(s); };

  /* ---------- Dateien speichern: Teilen-Menü, sonst Download ---------- */
  async function gibAus(name, inhalt) {
    const text = JSON.stringify(inhalt, null, 2);
    for (const type of ['application/json', 'text/plain']) {
      const dateien = [new File([text], name, { type })];
      if (!navigator.canShare || !navigator.canShare({ files: dateien })) continue;
      try { await navigator.share({ files: dateien }); return 'geteilt'; }
      catch (e) { if (e.name === 'AbortError') return 'abgebrochen'; break; }
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = el('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return 'geladen';
  }
  const UNBEKANNT = 'Der Planer kennt diesen Spieler nicht und kann seine Aktionen nicht zuordnen. Besser im Planer ergänzen und die Datei neu laden, bevor das Spiel beginnt.';
  async function exportiere(s, danach, bestaetigt) {
    const benutzt = L.benutzteIds(s);
    const fremd = L.unbekannteSpieler(s).filter(x => benutzt.has(x.id));
    if (fremd.length && !bestaetigt) {
      return dialog('Achtung beim Export',
        el('p', { class: 'warnung' }, 'Im Planer unbekannt: ' + fremd.map(x => '#' + x.nr + ' ' + x.name).join(', ')), el('p', {}, UNBEKANNT),
        el('div', { class: 'reihe' }, abbrechen(), knopf('Trotzdem exportieren', () => { zu(); exportiere(s, danach, true); }, { class: 'gruen' })));
    }
    const signatur = X.signatur(s);
    const wie = await gibAus(X.dateiname('Statistik', s, Date.now()), X.statistik(s, new Date().toISOString()));
    if (wie === 'abgebrochen') return melde('Nicht gespeichert.', true);
    s.exportiert = signatur;
    speichere(s);
    melde(wie === 'geteilt' ? 'Statistik übergeben.' : 'Statistik wurde heruntergeladen.');
    if (danach) danach();
  }
  async function sichere(s) {
    const wie = await gibAus(X.dateiname('Sicherung', s, Date.now()), X.sicherung(s, Date.now()));
    melde(wie === 'abgebrochen' ? 'Nicht gespeichert.' : wie === 'geteilt' ? 'Zwischensicherung übergeben.' : 'Zwischensicherung wurde heruntergeladen.', wie === 'abgebrochen');
  }

  /* ---------- Dateien laden ---------- */
  function dateiKnopf(text, klasse) {
    const eingabe = el('input', { type: 'file', accept: '.json,application/json,text/plain', hidden: true });
    eingabe.addEventListener('change', async () => {
      const datei = eingabe.files[0];
      eingabe.value = '';
      if (!datei) return;
      let inhalt;
      try { inhalt = await datei.text(); }
      catch (e) { return melde('Die Datei konnte nicht gelesen werden.', true); }
      uebernimm(X.lese(inhalt));
    });
    return el('span', { class: 'dateiknopf' }, knopf(text, () => eingabe.click(), { class: klasse || '' }), eingabe);
  }

  function uebernimm(r) {
    if (r.fehler) {
      return dialog('Datei nicht geladen', el('p', {}, 'Es wurde nichts geändert.'),
        el('ul', {}, r.fehler.slice(0, 8).map(f => el('li', {}, f))),
        r.fehler.length > 8 ? el('p', {}, '… und ' + (r.fehler.length - 8) + ' weitere Fehler.') : null, abbrechen('Schließen'));
    }
    const neu = r.spiel;
    const { spiele } = L.liste(localStorage);
    const vorhanden = spiele.find(s => r.art === 'planer' ? s.spielId === neu.spielId : s.id === neu.id);
    const weiter = () => {
      zu();
      if (!speichere(neu)) return;
      const doppelt = neu.gegnerkader.length !== new Set(neu.gegnerkader.map(g => g.nr)).size;
      if (doppelt) melde('Achtung: Eine Gegnernummer kommt doppelt vor.', true);
      spielOeffnen(neu);
    };
    if (!vorhanden) return weiter();
    const alsKopie = knopf('Zusätzlich als neues Spiel anlegen', () => { neu.id = L.neueId(); weiter(); });
    const oeffnen = knopf('Vorhandenes Spiel öffnen', () => {
      zu();
      /* Neue Logos aus dem Planer kommen dazu, sonst bleibt das Spiel unverändert */
      if (r.art === 'planer' && neu.logos) { vorhanden.logos = Object.assign({}, vorhanden.logos, neu.logos); speichere(vorhanden); }
      spielOeffnen(vorhanden);
    }, { class: 'gruen' });
    const ersetzen = r.art === 'sicherung' && knopf('Vorhandenes durch die Sicherung ersetzen', () => {
      dialog('Wirklich ersetzen?', el('p', {}, 'Auf dem iPad: ' + vorhanden.aktionen.length + ' Aktionen. In der Sicherung: ' + neu.aktionen.length + ' Aktionen. Der Stand auf dem iPad geht verloren.'),
        el('div', { class: 'reihe' }, abbrechen(), knopf('Ja, ersetzen', weiter)));
    });
    dialog('Dieses Spiel gibt es schon', el('p', {}, titel(vorhanden) + ', ' + datumText(vorhanden.datum) + ', ' + vorhanden.aktionen.length + ' Aktionen.'),
      oeffnen, alsKopie, ersetzen || null, abbrechen());
  }

  /* ---------- Startseite ---------- */
  function designWahl() {
    const reihe = el('div', { class: 'reihe designwahl', role: 'group' });
    const zeichne = () => reihe.replaceChildren(...window.DesignBau.WAHLEN.map(([wert, text]) => {
      const an = window.Design.wahl() === wert;
      return knopf((an ? '✓ ' : '') + text, () => { window.Design.setze(wert); zeichne(); }, { class: an ? 'gruen' : '', ariaPressed: String(an) });
    }));
    zeichne();
    return reihe;
  }
  function start() {
    localStorage.removeItem(L.AKTIV);
    const { spiele, kaputt } = L.liste(localStorage);
    const offline = el('p', { id: 'offline', class: 'klein' }, '');
    zeige(
      el('h1', {}, 'VfV Spandau Statistik'),
      el('div', { class: 'reihe' },
        dateiKnopf('Spiel aus Planer laden', 'gruen'),
        knopf('Neues Spiel anlegen', () => einrichten(L.neuesSpiel({ datum: heute() }), true), { class: 'gruen' }),
        dateiKnopf('Zwischensicherung laden')),
      el('h2', {}, 'Gespeicherte Spiele'),
      spiele.length ? spiele.map(karte) : el('p', {}, 'Noch keine Spiele gespeichert.'),
      kaputt.length ? el('p', { class: 'warnung' }, kaputt.length + ' gespeicherte(s) Spiel(e) sind beschädigt und werden nicht angezeigt. Sie wurden nicht gelöscht.') : null,
      knopf('Testspiel mit erfundenen Spielern', () => { const s = window.Demo(); if (speichere(s)) window.Spielansicht.oeffne(s); }),
      el('h2', {}, 'Design'),
      designWahl(),
      offline);
    window.Offline.zeigeStatus(offline);
  }
  const heute = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  function karte(s) {
    const exportiert = X.istExportiert(s);
    return el('div', { class: 'karte' },
      el('div', {},
        el('b', {}, titel(s) + '  ' + L.stand(s).join(' : ')),
        el('p', {}, datumText(s.datum) + (s.anwurf ? ', ' + s.anwurf + ' Uhr' : '') + ', ' + s.aktionen.length + ' Aktionen, ' + (exportiert ? '✓ exportiert' : 'nicht exportiert'))),
      el('div', { class: 'reihe' },
        knopf('Öffnen', () => spielOeffnen(s), { class: 'gruen' }),
        knopf('Auswertung', () => auswertung(s)),
        knopf('Exportieren', () => exportiere(s, start)),
        knopf('Löschen', () => loeschen(s))));
  }
  function loeschen(s) {
    dialog('Spiel löschen?',
      el('p', {}, titel(s) + ', ' + datumText(s.datum) + ', ' + s.aktionen.length + ' Aktionen. Das kann nicht rückgängig gemacht werden.'),
      X.istExportiert(s) ? null : el('p', { class: 'warnung' }, 'Achtung: Dieses Spiel wurde noch nicht (oder seit der letzten Änderung nicht mehr) exportiert!'),
      X.istExportiert(s) ? null : knopf('Erst exportieren', () => { zu(); exportiere(s, start); }, { class: 'gruen' }),
      el('div', { class: 'reihe' }, abbrechen(), knopf('Endgültig löschen', () => { L.entferne(localStorage, s.id); zu(); start(); })));
  }

  /* ---------- Einrichtung vor dem Spiel ---------- */
  function einrichten(s, istNeu) {
    const e = JSON.parse(JSON.stringify(s));
    const gestartet = L.begonnen(s);
    const benutzt = L.benutzteIds(s);
    let nummern = nachNr(e.gegnerkader).map(g => g.nr).join(', ');
    if (!e.spieler.length) e.spieler = Array.from({ length: 12 }, () => ({ id: L.neueId(), nr: '', name: '', pos: '' }));

    function feld(beschriftung, objekt, schluessel, extra, beim) {
      const i = el('input', Object.assign({ value: String(objekt[schluessel] ?? '') }, extra));
      i.addEventListener('input', () => { objekt[schluessel] = i.value; if (beim) beim(); });
      return beschriftung ? el('label', {}, beschriftung, i) : i;
    }
    function auswahl(beschriftung, wert, optionen, beim, extra) {
      const a = el('select', extra || {}, optionen.map(([v, t]) => el('option', { value: v }, t)));
      a.value = wert;
      a.addEventListener('change', () => beim(a.value));
      return beschriftung ? el('label', {}, beschriftung, a) : a;
    }
    const torwartBox = el('div', {});
    const beides = () => { zeichneTorwart(); zeichneAufstellung(); };
    function zeichneTorwart() {
      const liste = e.spieler.filter(p => p.nr !== '' || p.name);
      if (!liste.some(p => p.id === e.torwartId)) e.torwartId = (liste.find(p => p.pos === 'TW') || {}).id || '';
      torwartBox.replaceChildren(auswahl('Torwart', e.torwartId,
        [['', 'bitte wählen']].concat(liste.map(p => [p.id, '#' + p.nr + ' ' + p.name])), v => { e.torwartId = v; zeichneAufstellung(); },
        { disabled: gestartet && !!e.aufstellung }));
    }
    const spielerBox = el('div', { class: 'liste' });
    function zeichneSpieler() {
      spielerBox.replaceChildren(...e.spieler.map(p => {
        const positionen = ['', 'TW', 'LA', 'RL', 'RM', 'RR', 'RA', 'KM'];
        if (!positionen.includes(p.pos)) positionen.push(p.pos);
        return el('div', { class: 'spielerzeile' },
          feld('', p, 'nr', { type: 'number', inputMode: 'numeric', placeholder: 'Nr.', min: 0, max: 999 }, beides),
          feld('', p, 'name', { placeholder: 'Name', autocomplete: 'off' }, beides),
          auswahl('', p.pos, positionen.map(x => [x, x || 'Position']), v => { p.pos = v; beides(); }),
          knopf('✕', () => { e.spieler = e.spieler.filter(x => x !== p); zeichneSpieler(); beides(); },
            { disabled: benutzt.has(p.id), title: 'Spieler entfernen' }));
      }), knopf('+ Spieler hinzufügen', () => {
        e.spieler.push({ id: L.neueId(), nr: '', name: '', pos: '' });
        zeichneSpieler();
        if (e.spielId) dialog('Neuer Spieler', el('p', { class: 'warnung' }, UNBEKANNT), abbrechen('Verstanden'));
      }));
    }
    /* Startaufstellung: Torwart (oben gewählt) und sechs Feldspieler. Nach dem Anpfiff wird in der Spielansicht gewechselt. */
    const jetztDrin = e.aufstellung ? Z.zustand(e, Date.now()) : null;
    let start6 = jetztDrin ? jetztDrin.feld.filter(id => id !== jetztDrin.tw) : [];
    const aufstellungBox = el('div', { class: 'liste' });
    function zeichneAufstellung() {
      if (gestartet) return aufstellungBox.replaceChildren(el('p', {}, 'Das Spiel läuft schon: Aufstellung und Wechsel änderst du in der Spielansicht (Knopf „Wechsel“ bzw. „Aufstellung“).'));
      const liste = nachNr(e.spieler.filter(p => (p.nr !== '' || p.name) && p.id !== e.torwartId));
      start6 = start6.filter(id => liste.some(p => p.id === id));
      aufstellungBox.replaceChildren(
        el('p', {}, start6.length + ' von 6 Feldspielern gewählt. Der Torwart wird oben ausgewählt. Ohne Aufstellung kannst du trotzdem tracken, dann wird keine Spielzeit gezählt.'),
        el('div', { class: 'auswahl' }, liste.map(p => knopf('#' + p.nr + ' ' + p.name.split(' ')[0], () => {
          if (start6.includes(p.id)) start6 = start6.filter(x => x !== p.id);
          else if (start6.length < 6) start6.push(p.id);
          else return melde('Es sind schon 6 Feldspieler gewählt.', true);
          zeichneAufstellung();
        }, { class: start6.includes(p.id) ? 'gewaehlt' : '' }))));
    }
    zeichneSpieler();
    zeichneTorwart();
    zeichneAufstellung();

    const halbzeit = { min: e.halbzeitSekunden / 60 };
    const nummernFeld = el('input', { value: nummern, placeholder: 'z. B. 2, 4, 7, 10', inputMode: 'text', autocomplete: 'off' });
    nummernFeld.addEventListener('input', () => { nummern = nummernFeld.value; });

    function pruefe() {
      if (!e.datum) return 'Bitte ein Datum eintragen.';
      const spieler = e.spieler.filter(p => p.nr !== '' || p.name.trim());
      if (!spieler.length) return 'Bitte mindestens einen Spieler eintragen.';
      if (spieler.some(p => p.nr === '' || !Number.isInteger(Number(p.nr)) || Number(p.nr) < 0 || Number(p.nr) > 999)) return 'Jeder Spieler braucht eine Nummer.';
      spieler.forEach(p => { p.nr = Number(p.nr); p.name = p.name.trim(); });
      const doppelt = spieler.find((p, i) => spieler.findIndex(q => q.nr === p.nr) !== i);
      if (doppelt) return 'Die Nummer ' + doppelt.nr + ' haben zwei eigene Spieler.';
      const min = Number(halbzeit.min);
      if (!Number.isInteger(min) || min < 1 || min > 60) return 'Die Halbzeitlänge muss zwischen 1 und 60 Minuten liegen.';
      const teile = nummern.split(/[^0-9]+/).filter(Boolean).map(Number);
      const gdoppelt = teile.find((n, i) => teile.indexOf(n) !== i);
      if (gdoppelt !== undefined) return 'Achtung: Die Gegnernummer ' + gdoppelt + ' steht doppelt da.';
      if (teile.some(n => n > 999)) return 'Eine Gegnernummer ist zu groß. Trenne die Nummern mit Komma.';
      e.gegnerkader = L.neuerGegnerkader(e, teile);
      e.spieler = spieler;
      e.halbzeitSekunden = min * 60;
      return '';
    }
    function fertig() {
      const fehler = pruefe();
      if (fehler) return melde(fehler, true);
      if (!e.torwartId && !gestartet) melde('Hinweis: Es ist kein Torwart gewählt.', true);
      if (!gestartet) {
        /* Vor dem Anpfiff wird die Aufstellung neu gesetzt; frühere Wechsel gehen darin auf. */
        e.aufstellung = null;
        e.wechsel = [];
        e.plaetze = null;
        e.verlauf = e.verlauf.filter(v => v.typ !== 'aufstellung' && v.typ !== 'wechselNeu');
        if (start6.length) {
          Z.setzeAufstellung(e, (e.torwartId ? [e.torwartId] : []).concat(start6), e.torwartId, Date.now(), { halbzeit: 1, zeit: 0 });
          if (start6.length < 6 || !e.torwartId) melde('Hinweis: Die Aufstellung ist nicht vollständig.', true);
        }
      }
      if (!speichere(e)) return;
      const nrn = e.gegnerkader.map(g => g.nr);
      if (nrn.length !== new Set(nrn).size) melde('Achtung: Eine Gegnernummer gibt es zweimal, beide haben schon Aktionen.', true);
      window.Spielansicht.oeffne(e);
    }

    zeige(
      el('h1', {}, istNeu ? 'Neues Spiel' : titel(s)),
      auswahl('Mannschaft', e.team, [['mb', 'mB'], ['mc', 'mC']], v => { e.team = v; }),
      feld('Gegner', e, 'gegner', { autocomplete: 'off' }),
      feld('Datum', e, 'datum', { type: 'date' }),
      feld('Anwurf', e, 'anwurf', { type: 'time' }),
      auswahl('Spielort', e.heim ? '1' : '0', [['1', 'Heimspiel'], ['0', 'Auswärtsspiel']], v => { e.heim = v === '1'; }),
      feld('Halbzeit (Minuten)', halbzeit, 'min', { type: 'number', inputMode: 'numeric', min: 1, max: 60, disabled: gestartet }),
      el('label', {}, 'Gegnernummern', nummernFeld),
      feld('Notiz', e, 'notiz', { autocomplete: 'off' }),
      torwartBox,
      el('h2', {}, 'Startaufstellung'),
      aufstellungBox,
      el('h2', {}, 'Unsere Spieler'),
      spielerBox,
      el('div', { class: 'reihe unten' },
        knopf('Abbrechen', () => { if (gestartet) window.Spielansicht.oeffne(s); else start(); }),
        knopf(gestartet ? 'Speichern und zurück zum Spiel' : 'Zum Spiel', fertig, { class: 'gruen' })));
  }

  /* ---------- Auswertung ---------- */
  function tabelle(kopf, zeilen) {
    return el('div', { class: 'tabelle' }, el('table', {},
      el('thead', {}, el('tr', {}, kopf.map(k => el('th', {}, k)))),
      el('tbody', {}, zeilen.map(z => el('tr', {}, z.map(x => el('td', {}, String(x))))))));
  }
  function wurfbild(s, wer) {
    const b = W.wurfbild(s, wer);
    const feld = el('div', { class: 'wurfbild' }, el('div', { class: 'tor' }, 'TOR'), L.ZONEN.map(z => {
      const w = b.zonen[z];
      const abwehr = Object.entries(w.abwehr).map(([k, n]) => k + ' ' + n).join(', ');
      const d = el('div', { class: 'zone' }, el('b', {}, z), el('span', {}, w.wuerfe ? w.tore + '/' + w.wuerfe + '\u2003' + w.quote : '–'), el('small', {}, abwehr));
      d.style.gridArea = z;
      if (w.tore) d.style.background = 'rgba(var(--waerme), calc(var(--waerme-max) * ' + (0.25 + 0.75 * w.tore / w.wuerfe).toFixed(3) + '))';
      return d;
    }));
    return el('div', {}, el('h3', {}, wer === 'vfv' ? 'VfV' : s.gegner || 'Gegner'), feld,
      el('p', { class: 'klein' }, 'Tore/Würfe. 7m: ' + b.sieben.tore + '/' + b.sieben.wuerfe + '. Ohne Wurfzone: ' + b.ohneZone.tore + '/' + b.ohneZone.wuerfe + '.'));
  }
  function grafik(s, verlauf) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = (tag, attr) => { const e = document.createElementNS(ns, tag); Object.entries(attr).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
    const dauer = Math.max(2 * s.halbzeitSekunden, ...verlauf.map(v => v.aktion.zeit));
    const hoch = Math.max(5, ...verlauf.map(v => Math.max(v.vfv, v.geg)));
    const x = t => 30 + 560 * t / dauer, y = n => 180 - 165 * n / hoch;
    const bild = svg('svg', { viewBox: '0 0 600 200', class: 'grafik', role: 'img', 'aria-label': 'Torverlauf' });
    bild.append(svg('line', { x1: 30, y1: 180, x2: 590, y2: 180, class: 'achse' }),
      svg('line', { x1: x(s.halbzeitSekunden), y1: 10, x2: x(s.halbzeitSekunden), y2: 180, class: 'halbzeit' }));
    [0, hoch].forEach(n => { const t = svg('text', { x: 4, y: y(n) + 4, 'font-size': 13 }); t.textContent = n; bild.append(t); });
    ['vfv', 'geg'].forEach(k => {
      let pfad = 'M' + x(0) + ' ' + y(0);
      verlauf.forEach(v => { pfad += ' H' + x(v.aktion.zeit) + ' V' + y(v[k]); });
      bild.append(svg('path', { d: pfad, class: k }));
    });
    return bild;
  }

  function spielzeitTeil(s, sortierung) {
    if (!Z.aktiv(s)) return el('p', { class: 'warnung' }, 'Keine Aufstellung erfasst: Für dieses Spiel gibt es keine Spielzeiten.');
    const jetzt = Date.now(), bis = Math.max(1, Z.jetztG(s, jetzt));
    const werte = Z.werte(s, jetzt).sort((a, b) => (sortierung === 'zeit' ? b.gesamt - a.gesamt : 0) || a.spieler.nr - b.spieler.nr);
    const sw = W.spielerwerte(s);
    const zeit = sek => L.zeitText(Math.floor(sek));
    const je50 = (n, sek) => sek >= 600 ? (n * 3000 / sek).toFixed(1).replace('.', ',') : '–';
    const stand = ([a, b]) => a + ':' + b + ' (' + (a - b > 0 ? '+' : a - b < 0 ? '−' : '±') + Math.abs(a - b) + ')';
    const balken = w => {
      const d = el('div', { class: 'zeitbalken' }, w.segmente.map(e => {
        const i = el('i', { title: zeit(e.gVon) + '–' + zeit(e.gBis) });
        i.style.left = 100 * e.gVon / bis + '%'; i.style.width = 100 * (e.gBis - e.gVon) / bis + '%';
        return i;
      }));
      if (s.uhr.halbzeit === 2) { const u = el('u', {}); u.style.left = 100 * L.gespielt(s, 2, s.halbzeitSekunden) / bis + '%'; d.append(u); }
      return d;
    };
    return el('div', { class: 'liste' },
      el('div', { class: 'reihe' },
        knopf('Nach Nummer', () => spielzeiten(s, 'nr'), { class: sortierung !== 'zeit' ? 'gruen' : '' }),
        knopf('Nach Spielzeit', () => spielzeiten(s, 'zeit'), { class: sortierung === 'zeit' ? 'gruen' : '' })),
      tabelle(['Spieler', 'Gesamt', '1. HZ', '2. HZ', 'Anteil', 'Einsätze', 'Längster', 'Stand auf dem Feld', 'Tore/50', 'Assists/50'],
        werte.map(w => {
          const x = sw.find(v => v.spieler.id === w.spieler.id);
          return ['#' + w.spieler.nr + ' ' + w.spieler.name, zeit(w.gesamt), zeit(w.halbzeit1), zeit(w.halbzeit2), w.anteil + ' %', w.einsaetze,
            zeit(w.laengster), w.gesamt ? stand(w.bilanz) : '–', je50(x.tore, w.gesamt), je50(x.assists, w.gesamt)];
        })),
      el('p', { class: 'klein' }, 'Tore und Assists pro 50 Minuten erst ab 10 Minuten Spielzeit. Ein Einsatz über die Halbzeit zählt zweimal.'),
      el('h3', {}, 'Wann auf dem Feld (grün), wann auf der Bank (grau)'),
      werte.map(w => el('div', { class: 'balkenzeile' }, el('span', {}, '#' + w.spieler.nr + ' ' + w.spieler.name.split(' ')[0]), balken(w))));
  }
  /* Eigene Ansicht nur für die Spielzeiten */
  function spielzeiten(s, sortierung) {
    const zurueck = () => knopf('Zurück zum Spiel', () => window.Spielansicht.oeffne(s), { class: 'seite-zurueck' });
    zeige(zurueck(), el('h1', {}, 'Spielzeiten'), el('p', {}, titel(s) + ', Stand der Uhr ' + L.zeitText(L.sekunde(s, Date.now()))), spielzeitTeil(s, sortierung), zurueck());
  }

  function auswertung(s, ausSpiel) {
    const name = id => { const p = s.spieler.find(x => x.id === id); return p ? '#' + p.nr + ' ' + p.name : 'ohne Torwart'; };
    const werte = W.spielerwerte(s);
    const summe = k => werte.reduce((n, w) => n + w[k], 0);
    const verlauf = W.spielverlauf(s);
    const stand = L.stand(s), halb = L.stand(s, 1);
    const notiz = el('input', { value: s.notiz || '', autocomplete: 'off' });
    notiz.addEventListener('change', () => { s.notiz = notiz.value; speichere(s); });
    const zurueck = () => knopf(ausSpiel ? 'Zurück zum Spiel' : 'Zur Startseite', () => ausSpiel ? window.Spielansicht.oeffne(s) : start(), { class: 'seite-zurueck' });
    const gegner = W.gegenspieler(s);

    zeige(
      zurueck(),
      el('h1', {}, titel(s)),
      el('p', { class: 'gross' }, stand.join(' : ')),
      el('p', { class: 'mitte' }, 'Halbzeitstand ' + halb.join(' : ') + ', ' + datumText(s.datum) + ', Anzeige immer VfV : Gegner'),
      el('h2', {}, 'Spieler'),
      tabelle(['Spieler', 'Tore', 'Fehlwürfe', 'Quote', '7m', 'Assists', 'Techn. Fehler', 'Pass/Fang', '2 Min', 'Gelb', 'Rot'],
        werte.map(w => ['#' + w.spieler.nr + ' ' + w.spieler.name, w.tore, w.fehl, w.quote, w.siebenWuerfe ? w.siebenTore + '/' + w.siebenWuerfe : '–', w.assists, w.tf, w.pf, w.zweiMin, w.gelb, w.rot])
          .concat([['Summe', summe('tore'), summe('fehl'), W.quote(summe('tore'), summe('tore') + summe('fehl')), summe('siebenWuerfe') ? summe('siebenTore') + '/' + summe('siebenWuerfe') : '–', summe('assists'), summe('tf'), summe('pf'), summe('zweiMin'), summe('gelb'), summe('rot')]])),
      el('p', { class: 'klein' }, 'Tore und Fehlwürfe enthalten die 7m.'),
      Z.aktiv(s) ? [el('h2', {}, 'Spielzeiten'), knopf('Spielzeiten mit Zeitleiste ansehen', () => spielzeiten(s, 'nr'))] : null,
      el('h2', {}, 'Weitere Aktionen'),
      tabelle(['Spieler', '7m rausgeholt', '1:1 gewonnen', '2 Min rausgeholt', 'Ball abgefangen', 'TF provoziert', 'Ball geblockt', '7m verursacht', '1:1 verloren'],
        werte.map(w => ['#' + w.spieler.nr + ' ' + w.spieler.name, w.h7, w.e1, w.h2, w.st, w.tp, w.bl, w.m7, w.v1])),
      el('h2', {}, 'Torwartquote'),
      tabelle(['Torwart', 'Gehalten', 'Gegentore', 'Quote', '7m gehalten'],
        W.torhueter(s).map(t => [name(t.spieler && t.spieler.id), t.gehalten, t.tore, t.quote, t.sieben])),
      el('p', { class: 'klein' }, 'Quote = gehalten / (gehalten + Gegentore), mit 7m. Würfe vorbei zählen nicht.'),
      el('h2', {}, 'Wurfbild'),
      el('div', { class: 'reihe oben' }, wurfbild(s, 'vfv'), wurfbild(s, 'gegner')),
      el('p', { class: 'klein' }, 'Links und rechts immer aus Sicht der angreifenden Mannschaft.'),
      el('h2', {}, 'Gefährlichste Gegenspieler'),
      gegner.length ? tabelle(['Nummer', 'Tore', 'davon 7m'], gegner.map(g => [g.gegner ? '#' + g.gegner.nr + ' ' + g.gegner.name : 'ohne Nummer', g.tore, g.sieben])) : el('p', {}, 'Noch keine Gegentore.'),
      el('h2', {}, 'Spielverlauf'),
      grafik(s, verlauf),
      el('p', { class: 'klein' }, 'Dicke grüne Linie: VfV. Dünne rote Linie: Gegner. Gestrichelt: Halbzeit.'),
      tabelle(['Zeit', 'Stand', 'Tor durch'], verlauf.map(v => {
        const a = v.aktion, g = s.gegnerkader.find(x => x.id === a.gegnerId);
        return [L.zeitText(a.zeit), v.vfv + ' : ' + v.geg, a.spielerId ? name(a.spielerId) : L.istVfv(a.aktion) ? 'VfV (ohne Schütze)' : 'Gegner' + (g ? ' #' + g.nr : '')];
      })),
      el('label', {}, 'Notiz', notiz),
      el('div', { class: 'reihe unten' },
        knopf('Statistik exportieren', () => { s.notiz = notiz.value; exportiere(s); }, { class: 'gruen' }),
        knopf('Zwischensicherung speichern', () => sichere(s))),
      zurueck());
  }

  window.Seiten = { start, einrichten, auswertung, spielzeiten, exportiere, sichere };
})();
