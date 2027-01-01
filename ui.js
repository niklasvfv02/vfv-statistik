/* Spielansicht, im Aufbau wie die Seite „Statistik“ im Handball-Planer. Jede Änderung wird sofort gespeichert.
   Regel für das Aussehen: Nichts springt. Jeder Knopf behält seinen Platz, auch wenn er gerade nicht aktiv ist. */
(function () {
  'use strict';
  const L = window.Logik, Z = window.Spielzeit;
  const { $, el, knopf, melde, dialog, zu, abbrechen } = window.Helfer;

  let spiel = null;
  /* gewaehlt: Spieler zuerst getippt. wartend: Aktion zuerst getippt. offen: letzte Aktion, der noch Angaben fehlen dürfen.
     wechsel: Wechsel-Modus. frage: Aktion eines Bankspielers. */
  const ui = { gewaehlt: '', wartend: '', offen: '', wechsel: null, frage: '', bestaetigt: '', bild: '', vor: {} };

  /* Gruppen, Reihenfolge, Bezeichnungen und „gut/schlecht“ wie im Planer */
  const GRUPPEN = [['Angriff', ['T', 'F', 'S', 'V', 'as', 'R', 'pf', 'h7', 'e1', 'h2']], ['Abwehr und Karten', ['st', 'tp', 'bl', 'Z', 'm7', 'v1', 'G', 'K']]];
  const GUT = ['T', 'S', 'as', 'h7', 'e1', 'h2', 'st', 'tp', 'bl', 'h', 'q', 'v', 'z', 'rk'];
  const SCHLECHT = ['F', 'V', 'R', 'pf', 'Z', 'm7', 'v1', 'K', 'g', 's'];
  const ART = k => GUT.includes(k) ? 'gut' : SCHLECHT.includes(k) ? 'schlecht' : '';
  const ABWEHRNAME = { ML: 'Mitte links', HL: 'Halb links', AL: 'Außen links', VM: 'Vorne Mitte', AR: 'Außen rechts', HR: 'Halb rechts', MR: 'Mitte rechts' };
  /* Wurfzonen: eine Angriffshälfte, Tor oben, wie im Planer */
  const FELD = [['RL', 'M0 16H123V240H0Z', 55, 196], ['RM', 'M123 16H237V240H123Z', 180, 208], ['RR', 'M237 16H360V240H237Z', 305, 196], ['GS', 'M0 240H360V298H0Z', 180, 274],
    ['LA', 'M153 16H0V69.2A162 162 0 0 0 28.9 120.1Z', 24, 52], ['DL', 'M153 16L28.9 120.1A162 162 0 0 0 127.7 176Z', 84, 134],
    ['KM', 'M153 16L127.7 176A162 162 0 0 0 153 178H207A162 162 0 0 0 232.3 176L207 16Z', 180, 160],
    ['DR', 'M207 16L232.3 176A162 162 0 0 0 331.1 120.1Z', 276, 134], ['RA', 'M207 16L331.1 120.1A162 162 0 0 0 360 69.2V16Z', 336, 52]];

  const spielerVon = id => spiel.spieler.find(p => p.id === id);
  const gegnerVon = id => spiel.gegnerkader.find(g => g.id === id);
  const nachNr = liste => [...liste].sort((a, b) => a.nr - b.nr);
  const kurz = p => { const t = String(p.name).trim().split(/\s+/); return t.length > 1 ? t[0] + ' ' + t[t.length - 1][0] + '.' : t[0]; };
  const nr = id => { const p = spielerVon(id); return p ? 'Nr. ' + p.nr : ''; };
  const offeneAktion = () => spiel.aktionen.find(a => a.id === ui.offen);
  function beschreibe(a) {
    const wer = a.spielerId ? nr(a.spielerId) : (gegnerVon(a.gegnerId) ? 'Gegner ' + gegnerVon(a.gegnerId).nr : '');
    return (a.aktion === 'x' ? window.Ereignis.benenne(a) : L.NAMEN[a.aktion]) + (wer ? ' ' + wer : '') + (a.zone ? ' · ' + a.zone : '') + (a.abwehr ? ' gegen ' + a.abwehr : '') + (a.assistId ? ' · Assist ' + nr(a.assistId) : '');
  }
  const wechselText = w => [w.raus.length ? 'raus ' + w.raus.map(nr).join(', ') : '', w.rein.length ? 'rein ' + w.rein.map(nr).join(', ') : ''].filter(Boolean).join(' · ') || 'Torwart geändert';

  function speichern() {
    try { L.speichere(localStorage, spiel, Date.now()); }
    catch (e) { melde('ACHTUNG: Speichern fehlgeschlagen! Bitte sofort eine Zwischensicherung speichern.', true); }
  }
  /* Nutzt die neue Ansicht einen Dialog von hier, zeichnet sie selbst neu */
  let fremd = null;
  function geaendert() { speichern(); if (fremd) fremd(); else zeichne(); }

  /* ---------- Erfassen ---------- */
  /* Die Reihenfolge ist egal: Was vor Spieler oder Aktion angetippt wird, ist in ui.vor vorgemerkt. */
  const vorgemerkt = () => Object.values(ui.vor).some(Boolean);
  const neuesEreignis = () => !!(ui.gewaehlt || ui.wartend || vorgemerkt());
  /* Fehlt der letzten Aktion genau diese Angabe gehört sie dazu.
     Ist die Angabe dort schon gesetzt, beginnt mit dem Tipp das nächste Ereignis. */
  function angabe(werte) {
    const a = offeneAktion();
    if (a && !neuesEreignis()) {
      const f = L.felder(a.aktion);
      if ('abwehr' in werte) {
        if (f.zone && (!a.zone || a.zone === werte.zone)) {
          if (!a.abwehr) return ergaenze(werte);
        }
      } else if ('zone' in werte) {
        if (f.zone && !a.zone) return ergaenze(werte);
      } else if ('assistId' in werte) {
        if (f.assist && werte.assistId !== a.spielerId) {
          if (!a.assistId) return ergaenze(werte);
        }
      } else if (f.gegnerNr) {
        if (!a.gegnerId) return ergaenze(werte);
      }
    }
    /* sonst beginnt damit das nächste Ereignis */
    const v = ui.vor;
    if ('abwehr' in werte) {
      const nochmal = v.zone === werte.zone && v.abwehr === werte.abwehr;
      v.zone = werte.zone; v.abwehr = nochmal ? '' : werte.abwehr;
    } else {
      const k = Object.keys(werte)[0];
      v[k] = v[k] === werte[k] ? '' : werte[k];
      if (k === 'zone') v.abwehr = '';
    }
    ui.offen = ui.frage = '';
    zeichne();
  }
  function vergiss() { ui.gewaehlt = ui.wartend = ''; ui.vor = {}; }
  function vorText() {
    const v = ui.vor;
    const teile = [ui.gewaehlt ? nr(ui.gewaehlt) : '', ui.wartend ? L.NAMEN[ui.wartend] : '',
      v.zone ? v.zone + (v.abwehr ? ' gegen ' + v.abwehr : '') : '', v.assistId ? 'Assist ' + nr(v.assistId) : '',
      v.gegnerId && gegnerVon(v.gegnerId) ? 'Gegner ' + gegnerVon(v.gegnerId).nr : ''].filter(Boolean);
    const fehlt = ui.gewaehlt ? 'Aktion' : ui.wartend ? 'Spieler' : 'Spieler und Aktion';
    const nurGegner = v.gegnerId && !ui.gewaehlt && !ui.wartend;
    return teile.join(' · ') + ': ' + (nurGegner ? 'Gegneraktion' : fehlt) + ' antippen';
  }
  function erfasse(k, spielerId) {
    const a = L.fuegeHinzu(spiel, k, spielerId, Date.now());
    const f = L.felder(k);
    /* Vorgemerktes übernehmen; was nicht zur Aktion passt, fällt weg */
    if (vorgemerkt()) L.ergaenze(spiel, a.id, ui.vor);
    ui.offen = (f.zone || f.assist || f.gegnerNr) ? a.id : '';
    vergiss();
    ui.frage = '';
    ui.bestaetigt = '✓ ' + beschreibe(a);
    if (spielerId && Z.aktiv(spiel)) {
      const davor = Z.vor(spiel, a);
      const gesperrt = Z.sperren(spiel).some(x => x.spielerId === spielerId && x.folge < a.folge && (x.dauerhaft || x.bis > L.gespielt(spiel, a.halbzeit, a.zeit)));
      if (!davor.feld.has(spielerId) && !gesperrt) ui.frage = a.id;
    }
    if (k === 'Z' && L.zeitstrafen(spiel, spielerId) >= 3) melde('Achtung: 3. Zeitstrafe für ' + nr(spielerId) + ' – gesperrt!', true);
    geaendert();
  }
  function tippeAktion(k) {
    if (!L.felder(k).spieler) return erfasse(k, '');
    if (ui.gewaehlt) return erfasse(k, ui.gewaehlt);
    ui.wartend = ui.wartend === k ? '' : k;
    zeichne();
  }
  function tippeSpieler(id) {
    if (ui.wechsel) return waehleWechsel(id);
    if (ui.wartend) return erfasse(ui.wartend, id);
    ui.gewaehlt = ui.gewaehlt === id ? '' : id;
    zeichne();
  }
  function ergaenze(werte) {
    const a = L.ergaenze(spiel, ui.offen, werte);
    if (a) ui.bestaetigt = '✓ ' + beschreibe(a);
    geaendert();
  }
  const tippeGegnerNr = id => angabe({ gegnerId: id });
  function rueckgaengig() {
    /* Erst nur das Vorgemerkte verwerfen, damit nicht die letzte Aktion verschwindet */
    if (!ui.wechsel && neuesEreignis()) { vergiss(); return zeichne(); }
    const r = L.rueckgaengig(spiel);
    if (!r) return;
    ui.wechsel = null;
    vergiss();
    ui.offen = ui.frage = '';
    ui.bestaetigt = '↶ Rückgängig: ' + (r.aktion ? beschreibe(r.aktion) : 'Wechsel');
    geaendert();
  }

  /* ---------- Wechsel ---------- */
  /* wann: nur beim Nachtragen (Zeitpunkt in der Vergangenheit) */
  function beginneWechsel(wann, basis, rein) {
    const z = Z.zustand(spiel, Date.now());
    ui.wechsel = { raus: [], rein: rein ? [...rein] : [], tw: null, wann: wann || null, basis: basis || { feld: z.feld, tw: z.tw } };
    vergiss();
    ui.offen = ui.frage = '';
    zeichne();
  }
  function endeWechsel() { ui.wechsel = null; zeichne(); }
  const feldDanach = () => ui.wechsel.basis.feld.filter(id => !ui.wechsel.raus.includes(id)).concat(ui.wechsel.rein);
  function twDanach() {
    const w = ui.wechsel, feld = feldDanach();
    if (w.tw !== null) return feld.includes(w.tw) ? w.tw : '';
    if (feld.includes(w.basis.tw)) return w.basis.tw;
    return w.rein.find(id => spielerVon(id).pos === 'TW') || '';
  }
  function waehleWechsel(id) {
    const w = ui.wechsel;
    const um = liste => liste.includes(id) ? liste.filter(x => x !== id) : liste.concat(id);
    if (w.basis.feld.includes(id)) w.raus = um(w.raus);
    else {
      if (!w.rein.includes(id)) {
        const z = Z.zustand(spiel, Date.now());
        if (!w.wann && (z.gesperrt.has(id) || z.strafe.has(id))) return melde(nr(id) + (z.gesperrt.has(id) ? ' ist gesperrt.' : ' hat noch eine Zeitstrafe.'), true);
      }
      w.rein = um(w.rein);
    }
    if (wechselVollstaendig()) bestaetigeWechsel(); else zeichne();
  }
  /* Ein Wechsel gilt ohne Bestätigen, sobald genauso viele rein wie raus angetippt sind
     oder alle freien Plätze besetzt sind. Die erste Aufstellung wird bestätigt. */
  function wechselVollstaendig() {
    const w = ui.wechsel;
    if (!Z.aktiv(spiel) || !w.rein.length) return false;
    if (w.raus.length) return w.rein.length === w.raus.length;
    return !w.wann && w.rein.length === Z.zustand(spiel, Date.now()).frei;
  }
  /* Nur den Torwart umstellen gilt ebenfalls sofort */
  function waehleTor(id) {
    const w = ui.wechsel;
    w.tw = id;
    if (Z.aktiv(spiel) && !w.raus.length && !w.rein.length) bestaetigeWechsel(); else zeichne();
  }
  function bestaetigeWechsel() {
    const w = ui.wechsel, jetzt = Date.now(), tw = twDanach();
    if (!Z.aktiv(spiel)) {
      if (!w.rein.length) return endeWechsel();
      Z.setzeAufstellung(spiel, w.rein, tw, jetzt);
      ui.bestaetigt = '✓ Aufstellung gesetzt';
    } else if (w.raus.length || w.rein.length || tw !== w.basis.tw) {
      const werte = { raus: w.raus, rein: w.rein };
      if (w.tw !== null) werte.tw = tw;
      let wann = w.wann;
      /* Wird nach Ablauf einer Strafe nur aufgefüllt, zählt die Zeit ab Ablauf der Strafe. */
      if (!wann && !w.raus.length && w.rein.length) wann = nachStrafe(jetzt);
      ui.bestaetigt = '✓ Wechsel: ' + wechselText(werte);
      Z.wechsle(spiel, Object.assign(werte, wann || {}), jetzt);
    }
    ui.wechsel = null;
    const z = Z.zustand(spiel, jetzt);
    if (z.aktiv && z.feld.length !== z.erlaubt) melde('Achtung: ' + z.feld.length + ' Spieler auf dem Feld, erlaubt sind ' + z.erlaubt + '.', true);
    geaendert();
  }
  /* Zeitpunkt, an dem in dieser Halbzeit zuletzt eine Strafe ablief, falls seitdem nicht gewechselt wurde */
  function nachStrafe(jetzt) {
    const hz = spiel.uhr.halbzeit;
    const g = Z.jetztG(spiel, jetzt), anfang = L.gespielt(spiel, hz, (hz - 1) * spiel.halbzeitSekunden);
    const abgelaufen = Z.sperren(spiel).filter(x => x.bis <= g && x.bis >= anfang).sort((a, b) => b.bis - a.bis)[0];
    if (!abgelaufen || spiel.wechsel.some(w => L.gespielt(spiel, w.halbzeit, w.zeit) >= abgelaufen.bis)) return null;
    return { halbzeit: hz, zeit: hz === 1 ? abgelaufen.bis : spiel.halbzeitSekunden + abgelaufen.bis - L.ende1(spiel) };
  }

  /* Schaltet nur die Farben um: kein Neuzeichnen, nichts am Spiel wird geändert. */
  function designKnopf() {
    const ns = 'http://www.w3.org/2000/svg';
    const bild = (klasse, pfad) => {
      const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
      s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', klasse); s.setAttribute('aria-hidden', 'true');
      p.setAttribute('d', pfad); s.append(p);
      return s;
    };
    return el('button', { type: 'button', class: 'design', title: 'Helles oder dunkles Design', click: () => window.Design.umschalten() },
      bild('sonne', 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4'),
      bild('mond', 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'));
  }

  /* ---------- Kopf: Anzeigetafel, Info-Zeile, Hinweiszeile ---------- */
  function zeichneKopf() {
    const s = L.stand(spiel), hz = spiel.uhr.halbzeit, an = L.laeuft(spiel, Date.now());
    const um = d => knopf((d > 0 ? '+' : '−') + Math.abs(d) + ' s', () => { L.stelleUhr(spiel, L.sekunde(spiel, Date.now()) + d, Date.now()); geaendert(); }, { class: 'zehn' });
    const gegner = text => el('span', { class: 'geg' }, text);
    const az = (k, wer) => {
      const alle = spiel.aktionen.filter(a => a.aktion === k);
      return el('button', { type: 'button', class: 'auszeit' + (k === 'ag' ? ' az-geg' : ''), click: () => { L.pause(spiel, Date.now()); erfasse(k, ''); }, disabled: !!ui.wechsel },
        'Auszeit ' + wer, el('small', {}, 'Halbzeit ' + alle.filter(a => a.halbzeit === hz).length + ' · Spiel ' + alle.length));
    };
    $('kopf').replaceChildren(
      el('div', { id: 'stand' }, el('span', {}, 'VfV : ', gegner(spiel.gegner || 'Gegner')), el('b', {}, s[0] + ' : ', gegner(String(s[1]))), $('info')),
      el('div', { class: 'oben' }, knopf('', uhrDialog, { id: 'uhr', title: 'Uhr stellen' }),
      knopf(an ? 'Pause' : 'Start', () => { if (an) L.pause(spiel, Date.now()); else L.start(spiel, Date.now()); geaendert(); }, { id: 'start', class: an ? '' : 'an' }),
      um(-10), um(10), designKnopf()),
      el('div', { class: 'unten' },
      knopf(hz === 1 ? '1. Halbzeit beenden' : '2. Halbzeit · zurück', halbzeitDialog, { class: 'halb' }),
      az('ao', 'VfV'), az('ag', 'Gegner'),
      knopf('☰', menueDialog, { class: 'menue', title: 'Menü: Ansichten, Sichern, Export' })));
  }

  function zeichneInfo() {
    const z = Z.zustand(spiel, Date.now());
    const teile = [];
    if (spiel.uhr.halbzeit === 2) teile.push(el('span', {}, 'Halbzeitstand ' + L.stand(spiel, 1).join(' : ')));
    if (!z.aktiv) teile.push(el('span', { class: 'rot' }, 'Achtung: keine Aufstellung: keine Spielzeit'));
    else if (z.frei < 0) teile.push(el('span', { class: 'rot' }, 'Achtung: zu viele, ' + z.feld.length + ' auf dem Feld, erlaubt ' + z.erlaubt));
    else if (z.frei > 0) teile.push(el('span', { class: 'rot' }, 'Achtung: nur ' + z.feld.length + ' von ' + z.erlaubt + ' auf dem Feld'));
    if (z.aktiv && !z.tw) teile.push(el('span', { class: 'rot' }, 'Tor ist leer'));
    const strafen = L.strafen(spiel, Date.now()).map(x => {
      const wer = x.vfv ? spielerVon(x.a.spielerId) : gegnerVon(x.a.gegnerId);
      return (x.vfv ? '' : 'Gegner ') + (wer ? 'Nr. ' + wer.nr : (x.vfv ? 'VfV' : '')) + ' noch ' + L.zeitText(x.rest);
    });
    if (strafen.length) teile.push(el('span', { class: 'rot' }, 'Zeitstrafen: ' + strafen.join(' · ')));
    $('info').replaceChildren(...teile);
  }

  function zeichneHinweis() {
    const z = Z.zustand(spiel, Date.now());
    const a = offeneAktion();
    const w = ui.wechsel;
    const frage = ui.frage && spiel.aktionen.find(x => x.id === ui.frage);
    let text, art = '';
    const knoepfe = [];
    if (w) {
      art = 'offen';
      if (!z.aktiv) text = 'Aufstellung: 7 Spieler antippen (' + w.rein.length + ' gewählt), Torwart prüfen';
      else if (w.wann) text = 'Wechsel bei ' + L.zeitText(w.wann.zeit) + ' nachtragen: Wer ging raus?';
      else if (!w.raus.length && !w.rein.length) text = 'Wechsel: erst wer rausgeht, dann wer reinkommt';
      else text = 'Wechsel: ' + wechselText(w);
      /* „Fertig“ braucht es nur, wenn nicht gleich viele rein wie raus gehen */
      knoepfe.push(knopf('Abbrechen', endeWechsel, { class: 'imtor' }),
        knopf(z.aktiv ? '✓ Fertig' : '✓ Bestätigen', bestaetigeWechsel, { class: 'an wechsel', disabled: !w.raus.length && !w.rein.length }));
    } else {
      if (frage) {
        const p = spielerVon(frage.spielerId);
        art = 'frage';
        text = 'Steht ' + kurz(p) + ' (Nr. ' + p.nr + ') auf dem Feld?';
        knoepfe.push(knopf('Nein', () => { ui.frage = ''; zeichne(); }, { class: 'imtor' }), knopf('Ja, nachtragen', () => {
          const davor = Z.vor(spiel, frage);
          beginneWechsel({ halbzeit: frage.halbzeit, zeit: frage.zeit, folge: frage.folge - 0.5 }, { feld: [...davor.feld.keys()], tw: davor.tw }, [frage.spielerId]);
        }, { class: 'an wechsel' }));
      } else if (neuesEreignis()) {
        art = 'offen';
        text = vorText();
        knoepfe.push(knopf('Verwerfen', () => { vergiss(); zeichne(); }));
      }
      else if (a) {
        const f = L.felder(a.aktion), fehlt = [];
        if (f.zone && !a.zone) fehlt.push('Zone');
        if (L.ABWEHR[a.zone] && !a.abwehr) fehlt.push('Abwehrspieler');
        if (f.assist && !a.assistId) fehlt.push('Assist');
        if (f.gegnerNr && !a.gegnerId) fehlt.push('Nummer');
        art = fehlt.length ? 'offen' : '';
        text = fehlt.length ? beschreibe(a) + ': ' + fehlt.join(' / ') + ' antippen' : '✓ ' + beschreibe(a);
        if (fehlt.length) knoepfe.push(knopf('Fertig', () => { ui.offen = ''; zeichne(); }));
      } else if (z.aktiv && z.frei > 0 && Z.sperren(spiel).length) { art = 'frage'; text = 'Wieder vollzählig: „Wechsel“ antippen, wer kommt rein?'; }
      else text = ui.bestaetigt || 'Spieler oder Aktion antippen';
      if (!frage) {
        const tw = spielerVon(z.aktiv ? z.tw : spiel.torwartId);
        knoepfe.push(
          el('button', { type: 'button', class: 'imtor', click: () => z.aktiv ? beginneWechsel() : torwartDialog() }, 'Im Tor: ' + (tw ? 'Nr. ' + tw.nr : 'leer')),
          knopf(z.aktiv ? '⇄ Wechsel' : 'Aufstellung', () => beginneWechsel(), { class: 'wechsel' + (z.frei > 0 ? ' an' : '') }));
      }
    }
    /* Nach dem Speichern steht auch der nächste Schritt da */
    if (!art && /^[✓↶]/.test(text)) text += ' · weiter antippen';
    /* „Letzte rückgängig“ steht immer ganz rechts */
    knoepfe.push(knopf('Letzte rückgängig', rueckgaengig, { id: 'zurueck', disabled: !spiel.verlauf.length }));
    $('hinweis').className = art;
    $('hinweis').replaceChildren(el('p', { role: 'status', class: text + spiel.aktionen.length === ui.letzterText ? '' : 'neu' }, text), ...knoepfe);
    ui.letzterText = text + spiel.aktionen.length;
  }

  /* ---------- Linke Hälfte: Spieler, „Assist von?“, Gegner ---------- */
  /* Platz für alle, die bei zwei Zeitstrafen auf der Bank sitzen: die Reihenzahl bleibt gleich */
  const bankPlaetze = () => Math.max(0, spiel.spieler.length - 5);
  /* Feste Plätze: Wer reinkommt, übernimmt den Platz dessen, der rausgeht. */
  function plaetze(feld) {
    const alle = nachNr(spiel.spieler).map(p => p.id);
    const alt = spiel.plaetze || { feld: [], bank: [] };
    const oben = alt.feld.map(id => feld.includes(id) ? id : '');
    const neu = alle.filter(id => feld.includes(id) && !oben.includes(id));
    while (oben.length < Z.PLAETZE) oben.push('');
    neu.forEach(id => {
      const frei = oben.indexOf('');
      if (frei >= 0) oben[frei] = id; else oben.push(id);
    });
    while (oben.length > Z.PLAETZE && oben[oben.length - 1] === '') oben.pop();
    const bank = alt.bank.map(id => alle.includes(id) && !oben.includes(id) ? id : '');
    const raus = alt.feld.filter(id => id && alle.includes(id) && !oben.includes(id));
    raus.concat(alle.filter(id => !oben.includes(id) && !bank.includes(id) && !raus.includes(id))).forEach(id => {
      const frei = bank.indexOf('');
      if (frei >= 0) bank[frei] = id; else bank.push(id);
    });
    /* Lücken bleiben stehen, damit kein Knopf nachrückt */
    while (bank.length < bankPlaetze()) bank.push('');
    while (bank.length > bankPlaetze() && bank[bank.length - 1] === '') bank.pop();
    spiel.plaetze = { feld: oben, bank };
    return spiel.plaetze;
  }

  function spielerKnopf(id, z, zeiten) {
    const p = spielerVon(id), w = ui.wechsel;
    const strafen = L.zeitstrafen(spiel, id);
    const imTor = id === (z.aktiv ? z.tw : spiel.torwartId);
    let klasse = z.feld.includes(id) ? 'feld' : '', marke = '';
    if (z.gesperrt.has(id)) { klasse += ' gesperrt'; marke = 'Rot'; }
    else if (z.strafe.has(id)) { klasse += ' strafe'; marke = '2′ ' + L.zeitText(z.strafe.get(id)); }
    else if (strafen) marke = '2′'.repeat(strafen);
    if (w && w.raus.includes(id)) { klasse += ' raus'; marke = '▼ raus'; }
    if (w && w.rein.includes(id)) { klasse += ' rein'; marke = '▲ rein'; }
    if (!w && ui.gewaehlt === id) klasse += ' gewaehlt';
    return el('button', { type: 'button', class: klasse, click: () => tippeSpieler(id), title: p.name },
      el('b', {}, String(p.nr)), el('span', {}, kurz(p)),
      el('small', { class: 'zeit', id: 'zeit-' + id }, z.aktiv ? L.zeitText(Math.floor(zeiten[id] || 0)) : ''),
      imTor ? el('i', { class: 'tormarke' }, 'TW') : null,
      marke ? el('i', { class: 'marke' }, marke) : null);
  }

  /* Reihe „Assist von?“ bzw. im Wechsel-Modus „Wer steht im Tor?“ */
  function assistReihe(z, reihenfolge) {
    const a = offeneAktion(), w = ui.wechsel;
    const zelle = (id, aktivJetzt, an, beim) => el('button', { type: 'button', class: an ? 'gewaehlt' : '', disabled: !aktivJetzt, click: beim, title: spielerVon(id).name },
      el('b', {}, String(spielerVon(id).nr)), el('span', {}, kurz(spielerVon(id))));
    let titel, zellen, an = false;
    if (w) {
      const tw = twDanach();
      an = true;
      titel = 'Wer steht im Tor?';
      zellen = feldDanach().slice(0, 7).map(id => zelle(id, true, tw === id, () => waehleTor(id)));
      zellen.push(el('button', { type: 'button', class: 'andere' + (tw ? '' : ' gewaehlt'), click: () => waehleTor('') }, 'leeres Tor'));
    } else {
      const tor = a && a.aktion === 'T' ? a : null;
      an = !!tor;
      const schuetze = tor ? tor.spielerId : ui.gewaehlt, gewaehlt = tor ? tor.assistId : ui.vor.assistId;
      titel = an ? 'Assist von? · Tor ' + nr(tor.spielerId) : 'Assist von? · vor oder nach dem Tor';
      const ids = z.aktiv ? reihenfolge.feld.slice(0, 7) : nachNr(spiel.spieler).map(p => p.id);
      zellen = ids.map(id => id ? zelle(id, id !== schuetze, gewaehlt === id, () => angabe({ assistId: id }))
        : el('button', { type: 'button', disabled: true }, ''));
      if (z.aktiv) {
        const anderer = !!gewaehlt && !ids.includes(gewaehlt);
        zellen.push(el('button', { type: 'button', class: 'andere' + (anderer ? ' gewaehlt' : ''), click: andereAssistDialog },
          anderer ? nr(gewaehlt) : 'andere …'));
      }
    }
    return el('div', { class: 'assist' + (an ? ' an' : '') }, el('h3', {}, titel), el('div', { class: 'reihe8' }, zellen));
  }

  function zeichneLinks() {
    const jetzt = Date.now(), z = Z.zustand(spiel, jetzt), zeiten = Z.sekunden(spiel, jetzt);
    const a = offeneAktion();
    const vorher = JSON.stringify(spiel.plaetze || null);
    const p = z.aktiv ? plaetze(z.feld) : { feld: [], bank: nachNr(spiel.spieler).map(x => x.id) };
    if (z.aktiv && vorher !== JSON.stringify(spiel.plaetze)) speichern();
    const oben = z.aktiv ? el('div', { class: 'spieler auffeld' }, p.feld.map(id => id ? spielerKnopf(id, z, zeiten) : el('div', { class: 'leer' }, 'frei'))) : null;
    const bank = el('div', { class: 'spieler bank' }, p.bank.map(id => id ? spielerKnopf(id, z, zeiten) : el('div', {})));
    const spalten = Math.max(7, Math.ceil((z.aktiv ? Math.max(bankPlaetze(), p.bank.length) : p.bank.length) / 2));
    bank.style.gridTemplateColumns = 'repeat(' + spalten + ', minmax(0, 1fr))';
    if (oben) oben.style.gridTemplateColumns = 'repeat(' + Math.max(7, p.feld.length) + ', minmax(0, 1fr))';

    const offenNr = !!(a && L.felder(a.aktion).gegnerNr && !a.gegnerId);
    const markiert = a ? a.gegnerId : ui.vor.gegnerId;
    const kader = nachNr(spiel.gegnerkader);
    const passt = kader.length <= 17;
    const nummern = el('div', { class: 'nummern' + (offenNr || markiert ? ' offen' : '') },
      (passt ? kader : kader.slice(0, 16)).map(g => knopf(String(g.nr), () => tippeGegnerNr(g.id), { class: markiert === g.id ? 'gewaehlt' : '', disabled: !!ui.wechsel })),
      passt ? null : knopf('…', alleNummernDialog, { disabled: !!ui.wechsel }),
      knopf('+', neueNummerDialog, { class: 'plus', title: 'Gegnernummer hinzufügen', disabled: !!ui.wechsel }));

    $('links').replaceChildren(el('div', { class: 'block' }, el('div', { class: 'spielerblock' }, oben, bank), assistReihe(z, p)),
      el('div', { class: 'gegner' + (ui.wechsel ? ' aus' : '') },
        el('h3', {}, 'Gegner'),
        el('div', { class: 'vier' }, L.GEGNER.map(([k, name]) => knopf(name, () => erfasse(k, ''), { class: ART(k), disabled: !!ui.wechsel }))),
        nummern));
  }

  /* ---------- Rechte Hälfte: Aktion ---------- */
  function spielfeld(a) {
    const an = !ui.wechsel, zone = a ? a.zone : ui.vor.zone;
    return zonenfeld(an ? zone : '', an, c => angabe({ zone: c }));
  }
  /* Das Zonenfeld, auch für die Fenster der neuen Ansicht */
  function zonenfeld(zone, an, beim) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = (tag, attr, text) => { const e = document.createElementNS(ns, tag); Object.entries(attr).forEach(([k, v]) => e.setAttribute(k, v)); if (text) e.textContent = text; return e; };
    const bild = svg('svg', { viewBox: '0 0 360 300', class: 'spielfeld' + (an ? ' an' : ''), role: 'group', 'aria-label': 'Wurfzonen' });
    FELD.forEach(([c, pfad]) => {
      const p = svg('path', { d: pfad, class: 'zone' + (an && zone === c ? ' gewaehlt' : ''), 'data-zone': c, role: 'button', 'aria-label': 'Zone ' + c, 'aria-disabled': String(!an) });
      p.addEventListener('click', () => { if (an) beim(c); });
      bild.append(p);
    });
    const linien = svg('g', { class: 'linien' });
    linien.append(svg('path', { d: 'M45 16A108 108 0 0 0 153 124H207A108 108 0 0 0 315 16Z' }), svg('path', { class: 'neun', d: 'M0 69.2A162 162 0 0 0 153 178H207A162 162 0 0 0 360 69.2' }),
      svg('path', { d: 'M171 142H189' }), svg('rect', { class: 'tor', x: 153, y: 2, width: 54, height: 14 }));
    bild.append(linien);
    FELD.forEach(([c, , x, y]) => bild.append(svg('text', { x, y: y + 6, class: an && zone === c ? 'hell' : '' }, c === 'GS' ? 'Gegenstoß' : c)));
    return bild;
  }

  function zeichneRechts() {
    const a = offeneAktion();
    const spalte = seite => {
      const stand = a || ui.vor;
      return el('div', { class: 'abwehr' }, el('p', {}, seite + ' gegen'), L.ABWEHR[seite].map(k =>
        el('button', { type: 'button', disabled: !!ui.wechsel, class: stand.zone === seite && stand.abwehr === k ? 'gewaehlt' : '', click: () => angabe({ zone: seite, abwehr: k }) },
          el('b', {}, k), el('small', {}, ABWEHRNAME[k]))));
    };
    $('rechts').replaceChildren(
      el('div', { class: 'wurf' }, spalte('DL'), spielfeld(a), spalte('DR')),
      el('div', { class: 'aktionen' + (ui.wechsel ? ' aus' : '') }, GRUPPEN.map(([titel, codes]) => [
        el('h3', {}, titel),
        el('div', { class: 'vier' }, codes.map(k => knopf(k === 'pf' ? 'Pass-/ Fangfehler' : L.NAMEN[k], () => tippeAktion(k),
          { class: ART(k) + (ui.wartend === k ? ' gewaehlt' : ''), disabled: !!ui.wechsel })))])));
  }

  function zeichne() {
    zeichneKopf(); zeichneInfo(); zeichneHinweis(); zeichneLinks(); zeichneRechts();
    ui.bild = abbildung();
    zeichneUhr();
  }
  /* Was sich ohne Tipp ändern kann (Strafe läuft ab) */
  function abbildung() {
    const z = Z.zustand(spiel, Date.now());
    return [z.frei, z.erlaubt, ...z.strafe.keys(), '|', ...z.feld].join();
  }
  /* Laufende Zeiten nur als Text erneuern, damit kein Tipp verloren geht */
  function zeichneUhr() {
    const jetzt = Date.now();
    $('uhr').textContent = L.zeitText(L.sekunde(spiel, jetzt));
    zeichneInfo();
    if (!Z.aktiv(spiel)) return;
    const z = Z.zustand(spiel, jetzt), zeiten = Z.sekunden(spiel, jetzt);
    spiel.spieler.forEach(p => {
      const t = $('zeit-' + p.id);
      if (!t) return;
      t.textContent = L.zeitText(Math.floor(zeiten[p.id] || 0));
      const marke = z.strafe.has(p.id) && !z.gesperrt.has(p.id) && !ui.wechsel && t.parentNode.querySelector('.marke');
      if (marke) marke.textContent = '2′ ' + L.zeitText(z.strafe.get(p.id));
    });
  }

  /* ---------- Dialoge ---------- */
  function uhrDialog() {
    const box = el('div', { class: 'liste' });
    let w;
    const neu = () => {
      w = { halbzeit: spiel.uhr.halbzeit, zeit: L.sekunde(spiel, Date.now()) };
      box.replaceChildren(...zeitFelder(w));
    };
    const um = d => knopf((d > 0 ? '+' : '−') + Math.abs(d) + ' s', () => {
      L.stelleUhr(spiel, L.sekunde(spiel, Date.now()) + d, Date.now()); neu(); geaendert();
    });
    neu();
    dialog('Uhr stellen', box,
      knopf('Eingetippte Zeit übernehmen', () => {
        const fehler = zeitFehler(w);
        if (fehler) return melde(fehler, true);
        L.stelleUhr(spiel, w.zeit, Date.now()); zu(); geaendert();
      }, { class: 'gruen' }),
      el('div', { class: 'reihe' }, um(-60), um(-10), um(-1), um(1), um(10), um(60)),
      knopf('Schließen', zu));
  }
  function halbzeitDialog() {
    const hz = spiel.uhr.halbzeit;
    const weiter = mitWechsel => () => {
      if (hz === 1) L.beendeHalbzeit(spiel, Date.now()); else L.zurueckZurErsten(spiel, Date.now());
      zu(); vergiss(); ui.wechsel = null; ui.offen = ui.frage = '';
      ui.bestaetigt = hz === 1 ? '2. Halbzeit: Aufstellung prüfen, dann „Start“' : '';
      geaendert();
      if (mitWechsel) beginneWechsel();
    };
    const sek = L.sekunde(spiel, Date.now());
    dialog(hz === 1 ? '1. Halbzeit beenden?' : 'Zurück zur 1. Halbzeit?',
      el('p', {}, hz === 1
        ? 'Halbzeitstand ' + L.stand(spiel, 1).join(' : ') + '. Die Uhr springt auf ' + L.zeitText(spiel.halbzeitSekunden) + ' und wartet auf Start.'
          + (sek < spiel.halbzeitSekunden ? ' Achtung: Die Uhr steht erst bei ' + L.zeitText(sek) + '. Nur diese Zeit zählt als gespielt.' : '')
        : 'Nur zum Korrigieren. Die Uhr springt auf das Ende der 1. Halbzeit.'),
      el('div', { class: 'reihe' }, abbrechen(),
        hz === 1 && Z.aktiv(spiel) ? knopf('Beenden und Aufstellung ändern', weiter(true)) : null,
        knopf(hz === 1 ? (Z.aktiv(spiel) ? 'Beenden, Aufstellung bleibt' : 'Beenden') : 'Ja', weiter(false), { class: 'gruen' })));
  }
  function menueDialog() {
    /* Bei Auswertung und Einstellungen bleibt das Spiel vorgemerkt: Nach einem Neustart geht es dort weiter. */
    const gehe = (ziel, behalten = true) => () => { zu(); ui.wechsel = null; schliesse(behalten); ziel(spiel); };
    dialog('Menü',
      el('div', { class: 'zwei' },
        knopf('Letzte Aktionen', alleAktionenDialog),
        knopf('Wechsel: Liste und Korrektur', wechselListe),
        knopf('Spielzeiten', gehe(s => window.Seiten.spielzeiten(s))),
        knopf('Auswertung, Wurfbild, Verlauf', gehe(s => window.Seiten.auswertung(s, true))),
        knopf('Zwischensicherung speichern', () => { zu(); window.Seiten.sichere(spiel); }, { class: 'gruen' }),
        knopf('Statistik für den Planer exportieren', () => { zu(); window.Seiten.exportiere(spiel); }),
        knopf('Spiel-Einstellungen', gehe(s => window.Seiten.einrichten(s))),
        knopf('Zur Startseite', gehe(() => window.Seiten.start(), false)),
        knopf('Neue Ansicht ausprobieren', () => { zu(); ui.wechsel = null; spiel.ansicht = 'neu'; speichern(); schliesse(true); window.NeueAnsicht.oeffne(spiel); })),
      abbrechen('Schließen'));
  }
  function torwartDialog() {
    dialog('Wer steht im Tor?', el('div', { class: 'ziffern' }, nachNr(spiel.spieler).map(p =>
      knopf(nr(p.id) + ' ' + kurz(p), () => { spiel.torwartId = p.id; zu(); geaendert(); }, { class: p.id === spiel.torwartId ? 'gruen' : '' }))),
      el('div', { class: 'reihe' }, knopf('Niemand', () => { spiel.torwartId = ''; zu(); geaendert(); }), abbrechen()));
  }
  function andereAssistDialog() {
    const a = offeneAktion(), tor = a && a.aktion === 'T' ? a : null;
    const schuetze = tor ? tor.spielerId : ui.gewaehlt, jetzt = tor ? tor.assistId : ui.vor.assistId;
    dialog('Assist von?', el('div', { class: 'ziffern' }, nachNr(spiel.spieler).filter(p => p.id !== schuetze).map(p =>
      knopf(nr(p.id) + ' ' + kurz(p), () => { zu(); angabe({ assistId: p.id }); }, { class: p.id === jetzt ? 'gruen' : '' }))),
      el('div', { class: 'reihe' }, knopf('Ohne Assist', () => { zu(); if (tor) ergaenze({ assistId: '' }); else { ui.vor.assistId = ''; zeichne(); } }), abbrechen()));
  }
  function alleNummernDialog() {
    dialog('Gegnernummern', el('div', { class: 'ziffern' },
      nachNr(spiel.gegnerkader).map(g => knopf(String(g.nr), () => { zu(); tippeGegnerNr(g.id); }))), abbrechen());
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
          const n = Number(eingabe);
          if (L.doppelteNummer(spiel, n)) return melde('Die Nummer ' + n + ' gibt es schon.', true);
          const g = { id: L.neueId(), nr: n, name: '', pos: '' };
          spiel.gegnerkader.push(g);
          zu();
          speichern();
          angabe({ gegnerId: g.id });
        }, { class: 'gruen' })),
      abbrechen());
  }

  /* ---------- Aktionen ansehen und ändern ---------- */
  function alleAktionenDialog() {
    dialog('Letzte Aktionen', el('div', { class: 'liste' },
      [...spiel.aktionen].reverse().map(a => knopf(L.zeitText(a.zeit) + ' · ' + a.halbzeit + '. HZ · ' + beschreibe(a), () => bearbeiteDialog(a.id))),
      spiel.aktionen.length ? null : el('p', {}, 'Noch keine Aktionen.')), abbrechen('Schließen'));
  }
  function wahl(w, titel, schluessel, optionen, leer, beim) {
    const s = el('select', {}, (leer === null ? [] : [['', leer]]).concat(optionen).map(([wert, text]) => el('option', { value: wert }, text)));
    s.value = String(w[schluessel]);
    s.addEventListener('change', () => { w[schluessel] = schluessel === 'halbzeit' ? Number(s.value) : s.value; if (beim) beim(); });
    return el('label', {}, titel, s);
  }
  function zahl(titel, wert, max, setze) {
    const i = el('input', { type: 'number', inputMode: 'numeric', min: 0, max, value: wert });
    i.addEventListener('input', () => setze(Math.max(0, Math.min(max, Math.floor(Number(i.value) || 0)))));
    return el('label', {}, titel, i);
  }
  const zeitFelder = w => [
    zahl('Minute', Math.floor(w.zeit / 60), 119, m => { w.zeit = m * 60 + w.zeit % 60; }),
    zahl('Sekunde', w.zeit % 60, 59, s => { w.zeit = Math.floor(w.zeit / 60) * 60 + s; })];
  function zeitFehler(w) {
    const von = (w.halbzeit - 1) * spiel.halbzeitSekunden, bis = w.halbzeit * spiel.halbzeitSekunden;
    return w.zeit < von || w.zeit > bis ? 'In der ' + w.halbzeit + '. Halbzeit muss die Zeit zwischen ' + L.zeitText(von) + ' und ' + L.zeitText(bis) + ' liegen.' : '';
  }

  function bearbeiteDialog(id) {
    const original = spiel.aktionen.find(a => a.id === id);
    if (!original) return;
    if (original.gruppe) return melde('Dieses Ereignis änderst du in der neuen Ansicht (Menü → „Neue Ansicht ausprobieren“).', true);
    const w = Object.assign({}, original);
    const box = el('div', { class: 'liste' });
    function baue() {
      const f = L.felder(w.aktion);
      const spieler = nachNr(spiel.spieler).map(p => [p.id, nr(p.id) + ' ' + kurz(p)]);
      const ww = (titel, k, optionen, leer) => wahl(w, titel, k, optionen, leer, baue);
      box.replaceChildren(...[
        ww('Aktion', 'aktion', [...L.VFV, ...L.GEGNER, ...L.AUSZEIT], null),
        f.spieler && ww('Spieler', 'spielerId', spieler, 'bitte wählen'),
        f.assist && ww('Assist', 'assistId', spieler.filter(p => p[0] !== w.spielerId), 'keiner'),
        f.torwart && ww('Torwart', 'torwartId', spieler, Z.aktiv(spiel) ? 'laut Aufstellung' : 'aktiver Torwart'),
        f.zone && ww('Wurfzone', 'zone', L.ZONEN.map(z => [z, z]), 'offen'),
        f.zone && L.ABWEHR[w.zone] && ww('Abwehrspieler', 'abwehr', L.ABWEHR[w.zone].map(z => [z, z + ' · ' + ABWEHRNAME[z]]), 'offen'),
        f.gegnerNr && ww('Gegnernummer', 'gegnerId', nachNr(spiel.gegnerkader).map(g => [g.id, String(g.nr)]), 'offen'),
        ww('Halbzeit', 'halbzeit', [['1', '1. Halbzeit'], ['2', '2. Halbzeit']], null),
        ...zeitFelder(w)
      ].filter(Boolean));
    }
    baue();
    dialog('Aktion ändern', box, el('div', { class: 'reihe' },
      knopf('Löschen', () => { L.loesche(spiel, id); if (ui.offen === id) ui.offen = ''; if (ui.frage === id) ui.frage = ''; zu(); melde('Gelöscht – mit „Letzte rückgängig“ zurückholen.'); geaendert(); }),
      abbrechen(),
      knopf('Speichern', () => {
        if (L.felder(w.aktion).spieler && !w.spielerId) return melde('Bitte einen Spieler wählen.', true);
        const fehler = zeitFehler(w);
        if (fehler) return melde(fehler, true);
        const neu = L.aendere(spiel, id, w); zu(); geaendert();
        if (neu.aktion === 'Z' && L.zeitstrafen(spiel, neu.spielerId) >= 3) melde('Achtung: 3. Zeitstrafe für ' + nr(neu.spielerId) + ' – gesperrt!', true);
      }, { class: 'gruen' })));
  }

  /* ---------- Wechselliste und Korrektur ---------- */
  function wechselListe() {
    if (!Z.aktiv(spiel)) return dialog('Wechsel', el('p', {}, 'Noch keine Aufstellung. Tippe in der Spielansicht auf „Aufstellung“.'), abbrechen('Schließen'));
    const a = spiel.aufstellung;
    const ordnung = w => L.gespielt(spiel, w.halbzeit, w.zeit) * 10000 + w.folge;
    dialog('Wechsel', el('div', { class: 'liste' },
      knopf(L.zeitText(a.zeit) + ' · Aufstellung: ' + a.feld.map(nr).join(', '), () => wechselDialog('start')),
      [...spiel.wechsel].sort((x, y) => ordnung(x) - ordnung(y)).map(w => knopf(L.zeitText(w.zeit) + ' · ' + w.halbzeit + '. HZ · ' + wechselText(w), () => wechselDialog(w.id)))),
      el('div', { class: 'reihe' }, knopf('+ Wechsel nachtragen', () => wechselDialog(''), { class: 'gruen' }), abbrechen('Schließen')));
  }
  /* id: 'start' = Aufstellung, '' = neuer Wechsel */
  function wechselDialog(id) {
    const istStart = id === 'start', a = spiel.aufstellung;
    const vorlage = istStart ? a : spiel.wechsel.find(w => w.id === id);
    const w = vorlage
      ? { halbzeit: vorlage.halbzeit, zeit: vorlage.zeit, raus: [...(vorlage.raus || [])], rein: [...(istStart ? vorlage.feld : vorlage.rein)], tw: vorlage.tw === undefined ? 'auto' : vorlage.tw || '' }
      : { halbzeit: spiel.uhr.halbzeit, zeit: L.sekunde(spiel, Date.now()), raus: [], rein: [], tw: 'auto' };
    const box = el('div', { class: 'liste' });
    function haken(liste) {
      return el('div', { class: 'auswahl' }, nachNr(spiel.spieler).map(p => knopf(p.nr + ' ' + kurz(p), () => {
        const i = w[liste].indexOf(p.id);
        if (i < 0) w[liste].push(p.id); else w[liste].splice(i, 1);
        baue();
      }, { class: w[liste].includes(p.id) ? 'gewaehlt' : '' })));
    }
    function baue() {
      const optionen = [['leer', 'niemand (leeres Tor)'], ...nachNr(spiel.spieler).map(p => [p.id, nr(p.id) + ' ' + kurz(p)])];
      if (!istStart) optionen.unshift(['auto', 'automatisch']);
      const tor = { tw: w.tw || 'leer' };
      box.replaceChildren(...[
        wahl(w, 'Halbzeit', 'halbzeit', [['1', '1. Halbzeit'], ['2', '2. Halbzeit']], null),
        ...zeitFelder(w),
        istStart ? null : el('p', {}, el('strong', {}, 'Raus:')), istStart ? null : haken('raus'),
        el('p', {}, el('strong', {}, istStart ? 'Auf dem Feld (mit Torwart):' : 'Rein:')), haken('rein'),
        wahl(tor, 'Im Tor', 'tw', optionen, null, () => { w.tw = tor.tw === 'leer' ? '' : tor.tw; })
      ].filter(Boolean));
    }
    baue();
    const uebernimm = () => {
      const fehler = zeitFehler(w);
      if (fehler) return melde(fehler, true);
      if (L.gespielt(spiel, w.halbzeit, w.zeit) > Z.jetztG(spiel, Date.now()) || w.halbzeit > spiel.uhr.halbzeit) return melde('So weit ist die Spieluhr noch nicht (' + L.zeitText(L.sekunde(spiel, Date.now())) + ').', true);
      if (!istStart && L.gespielt(spiel, w.halbzeit, w.zeit) < L.gespielt(spiel, a.halbzeit, a.zeit)) return melde('Der Wechsel liegt vor der Aufstellung (' + L.zeitText(a.zeit) + ').', true);
      if (istStart) Z.setzeAufstellung(spiel, w.rein, w.tw, Date.now(), { halbzeit: w.halbzeit, zeit: w.zeit });
      else {
        const werte = { halbzeit: w.halbzeit, zeit: w.zeit, raus: w.raus, rein: w.rein, tw: w.tw === 'auto' ? null : w.tw };
        if (id) Z.aendereWechsel(spiel, id, werte, Date.now());
        else { if (werte.tw === null) delete werte.tw; Z.wechsle(spiel, werte, Date.now()); }
      }
      zu(); geaendert();
      melde('Gespeichert. Alle Spielzeiten sind neu berechnet.');
    };
    dialog(istStart ? 'Aufstellung ändern' : id ? 'Wechsel ändern' : 'Wechsel nachtragen', box, el('div', { class: 'reihe' },
      id && !istStart ? knopf('Löschen', () => { Z.loescheWechsel(spiel, id, Date.now()); zu(); melde('Gelöscht – mit „Letzte rückgängig“ zurückholen.'); geaendert(); }) : null,
      abbrechen(), knopf('Speichern', uebernimm, { class: 'gruen' })));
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
    } else if (abbildung() !== ui.bild) {
      const z = Z.zustand(spiel, jetzt);
      if (z.aktiv && z.frei > 0) melde('Wieder vollzählig: Wer kommt rein?', true);
      zeichne();
    } else zeichneUhr();
  }, 250);

  function oeffne(neuesSpiel) {
    /* Nur Spiele, bei denen die neue Ansicht ausdrücklich gewählt wurde */
    if (neuesSpiel.ansicht === 'neu') return window.NeueAnsicht.oeffne(neuesSpiel);
    spiel = L.vervollstaendige(neuesSpiel);
    fremd = null;
    Object.assign(ui, { gewaehlt: '', wartend: '', offen: '', wechsel: null, frage: '', bestaetigt: '', vor: {} });
    document.body.classList.add('im-spiel');
    try { localStorage.setItem(L.AKTIV, spiel.id); } catch (e) { /* Speichern meldet den Fehler */ }
    Z.gleicheAb(spiel, Date.now());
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
  /* Für die neue Ansicht: Einträge der bisherigen Erfassung und Wechsel korrigieren */
  function leihe(s, neuZeichnen) { spiel = s; fremd = neuZeichnen; ui.offen = ui.frage = ''; ui.wechsel = null; }
  window.Spielansicht = { zonenfeld,
    oeffne,
    bearbeite: (s, id, neuZeichnen) => { leihe(s, neuZeichnen); bearbeiteDialog(id); },
    wechselListe: (s, neuZeichnen) => { leihe(s, neuZeichnen); wechselListe(); }
  };
})();
