/* Aufstellung, Wechsel und Spielzeit. Gespeichert werden nur die Startaufstellung und die Wechsel;
   alles andere (wer steht auf dem Feld, wer im Tor, Zeiten) wird daraus und aus den Aktionen berechnet. */
(function (root) {
  'use strict';
  const L = root.Logik;
  const PLAETZE = 7;
  const TOR_WIR = ['T', 'S'], TOR_GEGNER = ['g', 's'];

  const aktiv = s => !!s.aufstellung;
  const jetztG = (s, jetzt) => L.gespielt(s, s.uhr.halbzeit, L.sekunde(s, jetzt));

  /* Reihenfolge: gespielte Sekunden, dann Halbzeit, dann Eingabereihenfolge. */
  const vergleiche = (a, b) => a.g - b.g || a.halbzeit - b.halbzeit || a.folge - b.folge;
  const schluessel = (s, x) => ({ g: L.gespielt(s, x.halbzeit, x.zeit), halbzeit: x.halbzeit, folge: x.folge || 0 });

  /* Zeitstrafen und Rote Karten unserer Spieler, mit Ende in gespielten Sekunden. */
  function sperren(s) {
    const zaehler = {};
    return s.aktionen.filter(a => (a.aktion === 'Z' || a.aktion === 'K') && a.spielerId)
      .map(a => Object.assign({ a }, schluessel(s, a)))
      .sort(vergleiche)
      .map(x => {
        const id = x.a.spielerId;
        if (x.a.aktion === 'Z') zaehler[id] = (zaehler[id] || 0) + 1;
        return { spielerId: id, halbzeit: x.halbzeit, folge: x.folge, g: x.g, bis: x.g + L.strafDauer(x.a), dauerhaft: x.a.aktion === 'K' || zaehler[id] >= 3 };
      });
  }

  /* Strafen gegen Trainer oder Bank: Die Mannschaft spielt einen weniger, ohne dass feststeht, wer geht.
     Bei 2+2 sind es zwei Aktionen, aber nur ein Platz weniger. */
  function bankstrafen(s) {
    const je = new Map();
    s.aktionen.filter(a => (a.aktion === 'Z' || a.aktion === 'K') && !a.spielerId && a.zusatz && a.zusatz.bank).forEach(a => {
      const x = schluessel(s, a);
      je.set(a.gruppe, Object.assign(x, { bis: x.g + L.strafDauer(a) }));
    });
    return [...je.values()];
  }

  /* Spielt alle Ereignisse der Reihe nach durch.
     bis: gespielte Sekunde „jetzt“. grenze: nur Ereignisse davor (für „wer stand in diesem Moment auf dem Feld?“). */
  function lauf(s, bis, grenze) {
    const feld = new Map(), einsaetze = [], bilanz = new Map();
    let tw = '', halbzeit = 1;
    if (!aktiv(s)) return { feld, tw, einsaetze, bilanz };
    const ende1 = L.ende1(s);
    const zeitVon = (g, hz) => hz === 1 ? g : s.halbzeitSekunden + g - ende1;
    const posVon = id => (s.spieler.find(p => p.id === id) || {}).pos;

    const betritt = (id, g, torwart) => feld.set(id, { g, torwart });
    function verlasse(id, g) {
      const e = feld.get(id);
      if (!e) return;
      feld.delete(id);
      if (g > e.g) einsaetze.push({ spielerId: id, torwart: e.torwart, halbzeit, von: zeitVon(e.g, halbzeit), bis: zeitVon(g, halbzeit), gVon: e.g, gBis: g });
    }
    function rolle(g) {
      feld.forEach((e, id) => {
        const soll = id === tw;
        if (e.torwart !== soll) { verlasse(id, g); betritt(id, g, soll); }
      });
    }
    function neueHalbzeit() {
      const drin = [...feld.keys()];
      drin.forEach(id => verlasse(id, ende1));
      halbzeit = 2;
      drin.forEach(id => betritt(id, ende1, id === tw));
    }

    const klemme = x => Object.assign({}, x, { g: Math.min(x.g, bis) });
    const ereignisse = [
      Object.assign({ art: 'start', w: s.aufstellung }, klemme(schluessel(s, s.aufstellung))),
      ...s.wechsel.map(w => Object.assign({ art: 'wechsel', w }, klemme(schluessel(s, w)))),
      ...sperren(s).map(x => Object.assign({ art: 'sperre' }, klemme(x))),
      ...s.aktionen.filter(a => TOR_WIR.includes(a.aktion) || TOR_GEGNER.includes(a.aktion))
        .map(a => Object.assign({ art: 'tor', wir: TOR_WIR.includes(a.aktion) }, klemme(schluessel(s, a))))
    ].sort(vergleiche);

    let begonnen = false;
    for (const e of ereignisse) {
      if (grenze && vergleiche(e, grenze) >= 0) break;
      if (e.halbzeit === 2 && halbzeit === 1) neueHalbzeit();
      if (e.art === 'start') {
        begonnen = true;
        tw = e.w.feld.includes(e.w.tw) ? e.w.tw : '';
        e.w.feld.forEach(id => betritt(id, e.g, id === tw));
      } else if (!begonnen) {
        continue;
      } else if (e.art === 'wechsel') {
        e.w.raus.forEach(id => verlasse(id, e.g));
        e.w.rein.forEach(id => { if (!feld.has(id)) betritt(id, e.g, false); });
        if (e.w.tw !== undefined && e.w.tw !== null) tw = feld.has(e.w.tw) ? e.w.tw : '';
        else if (!feld.has(tw)) tw = e.w.rein.find(id => posVon(id) === 'TW') || '';
        rolle(e.g);
      } else if (e.art === 'sperre') {
        verlasse(e.spielerId, e.g);
        if (tw === e.spielerId) tw = '';
      } else {
        feld.forEach((x, id) => {
          const b = bilanz.get(id) || [0, 0];
          b[e.wir ? 0 : 1]++;
          bilanz.set(id, b);
        });
      }
    }
    if (!grenze) {
      if (s.uhr.halbzeit === 2 && halbzeit === 1) neueHalbzeit();
      const drin = [...feld.entries()];
      drin.forEach(([id]) => verlasse(id, Math.max(bis, feld.get(id).g)));
      drin.forEach(([id, e]) => feld.set(id, e));
    }
    return { feld, tw, einsaetze, bilanz };
  }

  /* Wer ist gerade wo? */
  function zustand(s, jetzt) {
    const bis = jetztG(s, jetzt);
    const r = lauf(s, bis);
    const strafe = new Map(), gesperrt = new Set();
    sperren(s).forEach(x => {
      if (x.dauerhaft) gesperrt.add(x.spielerId);
      const rest = Math.ceil(x.bis - Math.max(x.g, bis));
      if (x.bis > bis) strafe.set(x.spielerId, Math.max(rest, strafe.get(x.spielerId) || 0));
    });
    const erlaubt = PLAETZE - strafe.size - bankstrafen(s).filter(x => x.bis > bis).length;
    return { aktiv: aktiv(s), feld: [...r.feld.keys()], tw: r.tw, strafe, gesperrt, erlaubt, frei: aktiv(s) ? erlaubt - r.feld.size : 0 };
  }

  /* Wer stand unmittelbar vor diesem Ereignis auf dem Feld? */
  const vor = (s, x) => lauf(s, Infinity, schluessel(s, x));

  /* Nach jeder Änderung: aktiver Torwart und Torwart in den Gegner-Würfen passen zur Aufstellung. */
  function gleicheAb(s, jetzt) {
    if (!aktiv(s)) return;
    const start = schluessel(s, s.aufstellung);
    s.aktionen.forEach(a => {
      if (L.felder(a.aktion).torwart && !a.twFest && vergleiche(schluessel(s, a), start) > 0) a.torwartId = vor(s, a).tw;
    });
    s.torwartId = lauf(s, jetztG(s, jetzt)).tw;
  }

  /* ---------- Ändern (jeweils ein Rückgängig-Schritt) ---------- */
  const abbild = s => JSON.parse(JSON.stringify({ aufstellung: s.aufstellung, wechsel: s.wechsel, torwartId: s.torwartId }));
  const merke = s => s.verlauf.push({ typ: 'aufstellung', vorher: abbild(s) });
  const zeitpunkt = (s, jetzt) => ({ halbzeit: s.uhr.halbzeit, zeit: L.sekunde(s, jetzt) });

  /* Startaufstellung: vor dem Anpfiff oder später; gezählt wird ab dann. */
  function setzeAufstellung(s, feld, tw, jetzt, wann) {
    if (L.begonnen(s)) merke(s);
    /* Beim Ändern bleibt der Platz in der Reihenfolge, sonst gingen Wechsel derselben Sekunde verloren. */
    const folge = s.aufstellung ? s.aufstellung.folge : ++s.folge;
    s.aufstellung = Object.assign(zeitpunkt(s, jetzt), wann, { folge, feld: [...feld], tw: tw || '' });
    gleicheAb(s, jetzt);
  }
  function wechsle(s, werte, jetzt) {
    if (!aktiv(s)) return null;
    const w = Object.assign({ id: L.neueId() }, zeitpunkt(s, jetzt), { folge: ++s.folge, raus: [], rein: [] }, werte);
    s.wechsel.push(w);
    s.verlauf.push({ typ: 'wechselNeu', id: w.id });
    gleicheAb(s, jetzt);
    return w;
  }
  function aendereWechsel(s, id, werte, jetzt) {
    const w = s.wechsel.find(x => x.id === id);
    if (!w) return;
    merke(s);
    Object.assign(w, werte);
    if (w.tw === null) delete w.tw;
    gleicheAb(s, jetzt);
  }
  function loescheWechsel(s, id, jetzt) {
    if (!s.wechsel.some(x => x.id === id)) return;
    merke(s);
    s.wechsel = s.wechsel.filter(x => x.id !== id);
    gleicheAb(s, jetzt);
  }

  /* ---------- Auswertung ---------- */
  function werte(s, jetzt) {
    const bis = jetztG(s, jetzt);
    const r = lauf(s, bis);
    return s.spieler.map(p => {
      const eigene = r.einsaetze.filter(e => e.spielerId === p.id).sort((a, b) => a.gVon - b.gVon);
      /* Wechselt nur die Rolle (Torwart/Feld), ist das kein neuer Einsatz. Die Halbzeit trennt. */
      const am = [];
      eigene.forEach(e => {
        const letzter = am[am.length - 1];
        if (letzter && letzter.halbzeit === e.halbzeit && letzter.gBis === e.gVon) letzter.gBis = e.gBis;
        else am.push({ halbzeit: e.halbzeit, gVon: e.gVon, gBis: e.gBis });
      });
      const dauer = l => l.reduce((n, e) => n + e.gBis - e.gVon, 0);
      const gesamt = dauer(am);
      return {
        spieler: p, gesamt, halbzeit1: dauer(am.filter(e => e.halbzeit === 1)), halbzeit2: dauer(am.filter(e => e.halbzeit === 2)),
        anteil: bis ? Math.round(100 * gesamt / bis) : 0, einsaetze: am.length,
        laengster: am.reduce((n, e) => Math.max(n, e.gBis - e.gVon), 0), segmente: am, bilanz: r.bilanz.get(p.id) || [0, 0]
      };
    });
  }
  /* Eine Zahl je Spieler, für die kleinen Zeiten auf den Knöpfen. */
  function sekunden(s, jetzt) {
    const je = {};
    lauf(s, jetztG(s, jetzt)).einsaetze.forEach(e => { je[e.spielerId] = (je[e.spielerId] || 0) + e.gBis - e.gVon; });
    return je;
  }
  /* Für die Statistik-Datei. */
  const spielzeiten = (s, jetzt) => lauf(s, jetztG(s, jetzt)).einsaetze
    .sort((a, b) => a.gVon - b.gVon)
    .map(e => ({ spielerId: e.spielerId, torwart: e.torwart, von: e.von, bis: e.bis }));

  root.Spielzeit = { PLAETZE, aktiv, jetztG, sperren, bankstrafen, zustand, vor, gleicheAb, setzeAufstellung, wechsle, aendereWechsel, loescheWechsel, werte, sekunden, spielzeiten };
})(typeof globalThis !== 'undefined' ? globalThis : this);
