/* Reine Spiellogik ohne Bildschirm: Spielstand, Uhr, Aktionen, Rückgängig, Speichern. */
(function (root) {
  'use strict';

  const VFV = [
    ['T', 'Tor'], ['F', 'Fehlwurf'], ['S', '7m Tor'], ['V', '7m vergeben'], ['as', 'Assist'], ['R', 'Techn. Fehler'],
    ['pf', 'Pass-/Fangfehler'], ['h7', '7m rausgeholt'], ['e1', '1:1 gewonnen'], ['h2', '2 Min rausgeholt'], ['st', 'Ball abgefangen'], ['tp', 'TF provoziert'],
    ['bl', 'Ball geblockt'], ['Z', '2 Min erhalten'], ['m7', '7m verursacht'], ['v1', '1:1 verloren'], ['G', 'Gelbe Karte'], ['K', 'Rote Karte']
  ];
  const GEGNER = [
    ['g', 'Gegentor'], ['h', 'Gehalten'], ['s', '7m Gegentor'], ['q', '7m gehalten'],
    ['f', 'Wurf vorbei'], ['v', '7m vorbei'], ['z', '2 Min Gegner'], ['rk', 'Rote Karte Gegner']
  ];
  const AUSZEIT = [['ao', 'Auszeit VfV'], ['ag', 'Auszeit Gegner']];
  /* „x“: nur in der App erfasst, ohne Kürzel für den Planer (siehe ereignis.js) */
  const NAMEN = Object.fromEntries([...VFV, ...GEGNER, ...AUSZEIT, ['x', 'Nur in der App']]);
  const ZONEN = ['LA', 'RL', 'RM', 'RR', 'RA', 'KM', 'DL', 'DR', 'GS'];
  const ABWEHR = { DL: ['ML', 'HL', 'AL', 'VM'], DR: ['AR', 'HR', 'MR', 'VM'] };
  const STRAFE_SEK = 120;

  const istVfv = k => VFV.some(a => a[0] === k);
  const felder = k => ({
    spieler: istVfv(k),
    zone: ['T', 'F', 'g', 'h', 'f'].includes(k),
    assist: k === 'T',
    torwart: ['g', 'h', 's', 'q'].includes(k),
    gegnerNr: ['g', 's', 'z', 'rk'].includes(k)
  });

  let zaehler = 0;
  const neueId = () => Date.now().toString(36) + '-' + (++zaehler).toString(36) + Math.random().toString(36).slice(2, 6);

  function neuesSpiel(daten) {
    const tw = (daten.spieler || []).find(p => p.pos === 'TW');
    return Object.assign({
      id: neueId(), spielId: '', team: 'mc', gegner: '', datum: '', anwurf: '', heim: true, notiz: '',
      exportiert: '', geaendertAm: 0, planerIds: [],
      ansicht: 'neu', halbzeitSekunden: 1500, spieler: [], gegnerkader: [],
      torwartId: tw ? tw.id : '', aktionen: [], verlauf: [],
      uhr: { halbzeit: 1, ms: 0, laeuftSeit: null },
      aufstellung: null, wechsel: [], ende1: null, folge: 0
    }, daten);
  }
  /* Ältere gespeicherte Spiele bekommen die neuen Felder. */
  function vervollstaendige(s) {
    if (!s.aufstellung) s.aufstellung = null;
    if (!Array.isArray(s.wechsel)) s.wechsel = [];
    if (s.ende1 === undefined) s.ende1 = null;
    if (!s.folge) s.folge = 0;
    return s;
  }
  /* Tatsächlich gespielte Sekunden: wurde die 1. Halbzeit früher beendet, zählt die Lücke nicht. */
  /* null = nicht früher beendet; 0 ist eine echte Zeit */
  const ende1 = s => s.ende1 === null || s.ende1 === undefined ? s.halbzeitSekunden : s.ende1;
  const gespielt = (s, halbzeit, zeit) => halbzeit === 1 ? Math.min(zeit, ende1(s)) : ende1(s) + Math.max(0, zeit - s.halbzeitSekunden);
  const zeitApi = () => root.Spielzeit;
  const gleicheAb = (s, jetzt) => { if (zeitApi()) zeitApi().gleicheAb(s, jetzt === undefined ? Date.now() : jetzt); };

  /* ---------- Uhr ---------- */
  const halbStart = s => (s.uhr.halbzeit - 1) * s.halbzeitSekunden * 1000;
  const halbEnde = s => s.uhr.halbzeit * s.halbzeitSekunden * 1000;
  function uhrMs(s, jetzt) {
    const lauf = s.uhr.laeuftSeit === null ? 0 : Math.max(0, jetzt - s.uhr.laeuftSeit);
    return Math.min(halbEnde(s), s.uhr.ms + lauf);
  }
  const sekunde = (s, jetzt) => Math.floor(uhrMs(s, jetzt) / 1000);
  const laeuft = (s, jetzt) => s.uhr.laeuftSeit !== null && uhrMs(s, jetzt) < halbEnde(s);
  function start(s, jetzt) {
    if (laeuft(s, jetzt) || uhrMs(s, jetzt) >= halbEnde(s)) return;
    s.uhr.ms = uhrMs(s, jetzt);
    s.uhr.laeuftSeit = jetzt;
    delete s.beendet;
    rueckeNach(s);
  }
  /* Läuft die Uhr von einer früheren Zeit weiter, rücken spätere Wechsel und Strafen auf diese Zeit:
     nichts wird negativ, und keine Strafe verschwindet. Bei angehaltener Uhr bleibt alles, wie es ist. */
  function rueckeNach(s) {
    const sek = Math.floor(s.uhr.ms / 1000);
    const strafen = s.aktionen.filter(a => ['Z', 'K', 'z', 'rk'].includes(a.aktion));
    /* Was zum selben Ereignis gehört, rückt gemeinsam */
    const gruppen = new Set(strafen.map(a => a.gruppe).filter(Boolean));
    const dazu = s.aktionen.filter(a => gruppen.has(a.gruppe) && !strafen.includes(a));
    [s.aufstellung, ...(s.wechsel || []), ...strafen, ...dazu].forEach(w => { if (w && w.halbzeit === s.uhr.halbzeit && w.zeit > sek) w.zeit = sek; });
  }
  function pause(s, jetzt) {
    s.uhr.ms = uhrMs(s, jetzt);
    s.uhr.laeuftSeit = null;
  }
  function stelleUhr(s, sek, jetzt) {
    const ms = Math.min(halbEnde(s), Math.max(halbStart(s), sek * 1000));
    const lief = laeuft(s, jetzt);
    s.uhr.ms = ms;
    s.uhr.laeuftSeit = lief && ms < halbEnde(s) ? jetzt : null;
    if (s.uhr.laeuftSeit !== null) rueckeNach(s);
  }
  function setzeHalbzeit(s, halbzeit) {
    s.uhr = { halbzeit, ms: (halbzeit - 1) * s.halbzeitSekunden * 1000, laeuftSeit: null };
  }
  /* Halbzeit wirklich beenden (auch früher als geplant) bzw. zum Korrigieren zurück. */
  function beendeHalbzeit(s, jetzt) {
    if (s.uhr.halbzeit !== 1) return;
    const sek = sekunde(s, jetzt);
    s.ende1 = sek < s.halbzeitSekunden ? sek : null;
    setzeHalbzeit(s, 2);
    gleicheAb(s, jetzt);
  }
  function zurueckZurErsten(s, jetzt) {
    const sek = ende1(s);
    setzeHalbzeit(s, 1);
    s.ende1 = null;
    stelleUhr(s, sek, jetzt);
    gleicheAb(s, jetzt);
  }
  const zeitText = sek => String(Math.floor(sek / 60)).padStart(2, '0') + ':' + String(sek % 60).padStart(2, '0');

  /* ---------- Aktionen ---------- */
  function fuegeHinzu(s, aktion, spielerId, jetzt) {
    const f = felder(aktion);
    const a = {
      id: neueId(), zeit: sekunde(s, jetzt), halbzeit: s.uhr.halbzeit, aktion,
      spielerId: f.spieler ? spielerId || '' : '', assistId: '',
      torwartId: f.torwart ? s.torwartId : '', zone: '', abwehr: '', gegnerId: '', folge: s.folge = (s.folge || 0) + 1
    };
    s.aktionen.push(a);
    s.verlauf.push({ typ: 'neu', id: a.id });
    gleicheAb(s, jetzt);
    return a;
  }

  /* Entfernt Angaben, die zur Aktionsart nicht passen. */
  function bereinige(a) {
    const f = felder(a.aktion);
    if (!f.spieler) a.spielerId = '';
    if (!f.assist || a.assistId === a.spielerId) a.assistId = '';
    if (!f.torwart) a.torwartId = '';
    if (!f.zone) a.zone = '';
    if (!ABWEHR[a.zone] || !ABWEHR[a.zone].includes(a.abwehr)) a.abwehr = '';
    if (!f.gegnerNr) a.gegnerId = '';
  }

  /* Zusatzangabe direkt nach dem Erfassen: gehört zur selben Aktion, kein eigener Rückgängig-Schritt. */
  function ergaenze(s, id, werte) {
    const a = s.aktionen.find(x => x.id === id);
    if (!a) return null;
    Object.assign(a, werte);
    bereinige(a);
    return a;
  }

  /* Nachträgliche Änderung: kann rückgängig gemacht werden. */
  function aendere(s, id, werte) {
    const a = s.aktionen.find(x => x.id === id);
    if (!a) return null;
    s.verlauf.push({ typ: 'geaendert', vorher: Object.assign({}, a) });
    /* Ein von Hand gewählter Torwart bleibt, auch wenn später Wechsel nachgetragen werden. */
    if (werte.torwartId !== undefined && werte.torwartId !== a.torwartId) a.twFest = !!werte.torwartId;
    const twFest = a.twFest;
    Object.assign(a, werte);
    if (twFest !== undefined) a.twFest = twFest;
    if (felder(a.aktion).torwart && !a.torwartId && !s.aufstellung) a.torwartId = s.torwartId;
    bereinige(a);
    gleicheAb(s);
    return a;
  }

  function loesche(s, id) {
    const i = s.aktionen.findIndex(x => x.id === id);
    if (i < 0) return;
    s.verlauf.push({ typ: 'geloescht', index: i, vorher: s.aktionen[i] });
    s.aktionen.splice(i, 1);
    gleicheAb(s);
  }

  function rueckgaengig(s) {
    const v = s.verlauf.pop();
    if (!v) return null;
    if (v.typ === 'gruppe') {
      const weg = s.aktionen.filter(a => v.neu.includes(a.id));
      s.aktionen = s.aktionen.filter(a => !v.neu.includes(a.id));
      v.alt.forEach(x => s.aktionen.splice(x.index, 0, x.a));
      gleicheAb(s);
      return { typ: v.typ, aktion: v.alt.length ? v.alt[0].a : weg[0] };
    }
    if (v.typ === 'wechselNeu') {
      s.wechsel = s.wechsel.filter(w => w.id !== v.id);
      gleicheAb(s);
      return { typ: v.typ };
    }
    if (v.typ === 'aufstellung') {
      Object.assign(s, JSON.parse(JSON.stringify(v.vorher)));
      gleicheAb(s);
      return { typ: v.typ };
    }
    if (v.typ === 'neu') {
      const i = s.aktionen.findIndex(x => x.id === v.id);
      const aktion = s.aktionen.splice(i, 1)[0];
      gleicheAb(s);
      return { typ: v.typ, aktion };
    }
    if (v.typ === 'geloescht') {
      s.aktionen.splice(v.index, 0, v.vorher);
    } else {
      const i = s.aktionen.findIndex(x => x.id === v.vorher.id);
      s.aktionen[i] = v.vorher;
    }
    gleicheAb(s);
    return { typ: v.typ, aktion: v.vorher };
  }

  /* Alle IDs, auf die Aktionen zeigen, auch solche, die „Rückgängig“ zurückholen kann. */
  function benutzteIds(s) {
    const vorher = s.verlauf.filter(v => v.typ !== 'aufstellung').flatMap(v => v.typ === 'gruppe' ? v.alt.map(x => x.a) : [v.vorher]).filter(Boolean);
    const staende = [s, ...s.verlauf.filter(v => v.typ === 'aufstellung').map(v => v.vorher)];
    const ids = s.aktionen.concat(vorher).flatMap(a => { const x = a.zusatz || {}; return [a.spielerId, a.assistId, a.torwartId, a.gegnerId, x.wer, x.assist, x.torwart, x.abwehr, x.geholt]; });
    staende.forEach(x => {
      if (x.aufstellung) ids.push(...x.aufstellung.feld);
      (x.wechsel || []).forEach(w => ids.push(...w.raus, ...w.rein));
    });
    return new Set(ids.filter(Boolean));
  }
  /* Eingegebene Gegnernummern übernehmen: je Nummer ein Eintrag, benutzte Einträge bleiben immer. */
  function neuerGegnerkader(s, nummern) {
    const benutzt = benutzteIds(s);
    const liste = s.gegnerkader.filter(g => benutzt.has(g.id));
    new Set(nummern).forEach(nr => {
      if (liste.some(g => g.nr === nr)) return;
      liste.push(s.gegnerkader.find(g => g.nr === nr) || { id: neueId(), nr, name: '', pos: '' });
    });
    return liste;
  }
  /* Spieler eines Planer-Spiels, die erst in der App angelegt wurden. */
  const unbekannteSpieler = s => s.spielId ? s.spieler.filter(p => !s.planerIds.includes(p.id)) : [];

  /* ---------- Auswertung aus den Aktionen ---------- */
  function stand(s, nurHalbzeit) {
    const liste = nurHalbzeit ? s.aktionen.filter(a => a.halbzeit === nurHalbzeit) : s.aktionen;
    return [
      liste.filter(a => a.aktion === 'T' || a.aktion === 'S').length,
      liste.filter(a => a.aktion === 'g' || a.aktion === 's').length
    ];
  }

  /* 2 Minuten; bei 2+2 vier */
  const strafDauer = a => (a.zusatz && a.zusatz.strafSek) || STRAFE_SEK;
  function strafen(s, jetzt) {
    const t = gespielt(s, s.uhr.halbzeit, uhrMs(s, jetzt) / 1000);
    return s.aktionen
      .filter(a => ['Z', 'K', 'z', 'rk'].includes(a.aktion))
      .map(a => ({ a, vfv: a.aktion === 'Z' || a.aktion === 'K', rest: Math.min(strafDauer(a), Math.ceil(gespielt(s, a.halbzeit, a.zeit) + strafDauer(a) - t)) }))
      .filter(x => x.rest > 0)
      /* 2 Minuten und Rot für denselben Spieler: nur einmal anzeigen, mit der längsten Restzeit */
      .sort((x, y) => y.rest - x.rest)
      .filter((x, i, l) => l.findIndex(y => x.a.spielerId || x.a.gegnerId ? y.vfv === x.vfv && y.a.spielerId === x.a.spielerId && y.a.gegnerId === x.a.gegnerId : y.a === x.a || (!!x.a.gruppe && y.a.gruppe === x.a.gruppe)) === i)
      .sort((x, y) => x.rest - y.rest);
  }

  const zeitstrafen = (s, spielerId) => s.aktionen.filter(a => a.aktion === 'Z' && a.spielerId === spielerId).length;
  const auszeiten = (s, k) => s.aktionen.filter(a => a.aktion === k).length;
  const doppelteNummer = (s, nr) => s.gegnerkader.some(g => g.nr === nr);

  /* ---------- Speichern: ein Eintrag je Spiel ---------- */
  const PRAEFIX = 'vfv.spiel.';
  const AKTIV = 'vfv.aktiv';
  function speichere(speicher, s, jetzt) {
    if (jetzt) s.geaendertAm = jetzt;
    speicher.setItem(PRAEFIX + s.id, JSON.stringify(s));
  }
  function lade(speicher, id) {
    try {
      const s = JSON.parse(speicher.getItem(PRAEFIX + id));
      return s && s.id && Array.isArray(s.aktionen) && Array.isArray(s.spieler) && s.uhr ? vervollstaendige(s) : null;
    } catch (e) { return null; }
  }
  /* Beschädigte Einträge werden gemeldet, aber nie überschrieben oder gelöscht. */
  function liste(speicher) {
    const spiele = [], kaputt = [];
    for (let i = 0; i < speicher.length; i++) {
      const k = speicher.key(i);
      if (!k.startsWith(PRAEFIX)) continue;
      const s = lade(speicher, k.slice(PRAEFIX.length));
      if (s) spiele.push(s); else kaputt.push(k);
    }
    spiele.sort((a, b) => (b.datum + b.anwurf).localeCompare(a.datum + a.anwurf) || b.geaendertAm - a.geaendertAm);
    return { spiele, kaputt };
  }
  const entferne = (speicher, id) => speicher.removeItem(PRAEFIX + id);

  const begonnen = s => s.aktionen.length > 0 || s.uhr.ms > 0 || s.uhr.laeuftSeit !== null;
  /* Läuft das Spiel noch? Dann darf kein Update eingespielt werden. */
  function spielLaeuft(s, jetzt) {
    if (s.uhr.laeuftSeit !== null && laeuft(s, jetzt)) return true;
    const fertig = !!s.beendet || (s.uhr.halbzeit === 2 && uhrMs(s, jetzt) >= halbEnde(s));
    return begonnen(s) && !fertig && jetzt - s.geaendertAm < 6 * 3600 * 1000;
  }

  root.Logik = {
    VFV, GEGNER, AUSZEIT, NAMEN, ZONEN, ABWEHR, PRAEFIX, AKTIV,
    STRAFE_SEK, strafDauer, felder, istVfv, neueId, neuesSpiel, vervollstaendige, ende1, gespielt, beendeHalbzeit, zurueckZurErsten,
    uhrMs, sekunde, laeuft, start, pause, stelleUhr, setzeHalbzeit, zeitText,
    fuegeHinzu, ergaenze, aendere, loesche, rueckgaengig,
    stand, strafen, benutzteIds, neuerGegnerkader, unbekannteSpieler, zeitstrafen, auszeiten, doppelteNummer, speichere, lade, liste, entferne, begonnen, spielLaeuft
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
