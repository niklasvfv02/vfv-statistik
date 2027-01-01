/* Dateiaustausch: Formate siehe SCHNITTSTELLE.md. Jede Datei wird komplett geprüft, bevor etwas gespeichert wird. */
(function (root) {
  'use strict';
  const L = root.Logik;

  /* ---------- Export ---------- */
  const EREIGNIS = { zweimin: '2min' };
  const WURF = { tor: 1, parade: 1, fehlwurf: 1 };
  function zusatzangaben(s) {
    return s.aktionen.filter(a => a.zusatz && !a.zusatz.neben).map(a => {
      const z = a.zusatz;
      return Object.assign(z.bank ? { bank: true } : {}, {
        id: a.gruppe, aktionIds: s.aktionen.filter(x => x.gruppe === a.gruppe && x.aktion !== 'x').map(x => x.id),
        zeit: a.zeit, halbzeit: a.halbzeit, team: z.team, ereignis: EREIGNIS[z.ereignis] || z.ereignis,
        phase: z.phase || '', wurfart: z.wurfart || '', seite: z.seite || '', platzierung: z.platzierung || 0,
        folge: WURF[z.ereignis] ? z.folge || '' : '', art: z.ereignis === 'freiwurf' ? z.entscheidung || '' : z.art || '',
        siebenGegenSechs: !!z.siebenGegenSechs, leeresTor: !!z.leeresTor, abwehrfehler: !!z.abwehrfehler
      });
    });
  }

  function statistik(s, erstellt) {
    const d = {
      format: 'vfv-statistik', version: 1, spielId: s.spielId, team: s.team, gegner: s.gegner, datum: s.datum, erstellt,
      halbzeitSekunden: s.halbzeitSekunden, stand: L.stand(s), torwartId: s.torwartId, notiz: s.notiz || '',
      gegnerkader: s.gegnerkader.map(g => ({ id: g.id, nr: g.nr, name: g.name, pos: g.pos })),
      /* „x“ hat kein Kürzel und bleibt in der App */
      aktionen: s.aktionen.filter(a => a.aktion !== 'x').map(a => ({
        id: a.id, zeit: a.zeit, halbzeit: a.halbzeit, aktion: a.aktion, spielerId: a.spielerId, assistId: a.assistId,
        torwartId: a.torwartId, zone: a.zone, abwehr: a.abwehr, gegnerId: a.gegnerId
      }))
    };
    /* freiwilliges Feld, nur wenn eine Aufstellung erfasst wurde */
    const zeiten = s.aufstellung ? root.Spielzeit.spielzeiten(s, Date.now()) : [];
    if (zeiten.length) d.spielzeiten = zeiten;
    /* nur wenn im Menü eingeschaltet */
    if (s.zusatzExport) d.zusatz = zusatzangaben(s);
    if (!s.spielId) d.spieler = s.spieler.map(p => ({ id: p.id, nr: p.nr, name: p.name, pos: p.pos }));
    return d;
  }
  const signatur = s => JSON.stringify(statistik(s, ''));
  const istExportiert = s => s.exportiert === signatur(s);

  function sicherung(s, jetzt) {
    const spiel = JSON.parse(JSON.stringify(s));
    /* Die Uhr wird angehalten gesichert, damit sie nach dem Laden nicht weiterläuft. */
    L.pause(spiel, jetzt);
    return { format: 'vfv-sicherung', version: 1, erstellt: new Date(jetzt).toISOString(), spiel };
  }

  function dateiname(art, s, jetzt) {
    const teil = (s.datum || 'ohne-Datum') + '_' + s.team;
    if (art === 'Statistik') return 'Statistik_' + teil + '.json';
    const d = new Date(jetzt), zwei = n => String(n).padStart(2, '0');
    return 'Sicherung_' + teil + '_' + zwei(d.getHours()) + zwei(d.getMinutes()) + '.json';
  }

  /* ---------- Prüfen ---------- */
  const istObjekt = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const istText = x => typeof x === 'string';
  const istZahl = (x, von, bis) => Number.isInteger(x) && x >= von && x <= bis;
  const istDatum = x => istText(x) && /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(Date.parse(x)) && new Date(x).toISOString().startsWith(x);
  const istUhrzeit = x => istText(x) && (x === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(x));

  function pruefeKader(liste, name, fehler) {
    if (!Array.isArray(liste)) { fehler.push('„' + name + '“ fehlt oder ist keine Liste.'); return; }
    const ids = new Set();
    liste.forEach((p, i) => {
      const wo = name + ', Eintrag ' + (i + 1) + ': ';
      if (!istObjekt(p)) { fehler.push(wo + 'ungültig.'); return; }
      if (!istText(p.id) || !p.id) fehler.push(wo + '„id“ fehlt.');
      else if (ids.has(p.id)) fehler.push(wo + '„id“ kommt doppelt vor.');
      else ids.add(p.id);
      if (!istZahl(p.nr, 0, 999)) fehler.push(wo + '„nr“ ist keine Zahl.');
      if (!istText(p.name)) fehler.push(wo + '„name“ fehlt.');
      if (!istText(p.pos)) fehler.push(wo + '„pos“ fehlt.');
    });
  }

  function pruefeKopf(d, fehler) {
    if (d.team !== 'mb' && d.team !== 'mc') fehler.push('„team“ muss mb oder mc sein.');
    if (!istText(d.gegner)) fehler.push('„gegner“ fehlt.');
    if (!istDatum(d.datum)) fehler.push('„datum“ muss ein Datum wie 2027-01-31 sein.');
    if (!istUhrzeit(d.anwurf)) fehler.push('„anwurf“ muss eine Uhrzeit wie 14:30 sein.');
    if (typeof d.heim !== 'boolean') fehler.push('„heim“ muss true oder false sein.');
  }

  function pruefePlaner(d) {
    const fehler = [];
    if (d.version !== 1) fehler.push('Unbekannte Version.');
    if (!istText(d.spielId) || !d.spielId) fehler.push('„spielId“ fehlt.');
    pruefeKopf(d, fehler);
    pruefeKader(d.spieler, 'spieler', fehler);
    pruefeKader(d.gegnerkader, 'gegnerkader', fehler);
    if (Array.isArray(d.spieler) && !d.spieler.length) fehler.push('Die Datei enthält keine Spieler.');
    return fehler;
  }

  const kopie = p => ({ id: p.id, nr: p.nr, name: p.name, pos: p.pos });
  /* Logos sind Beiwerk: Ein unbrauchbares wird weggelassen, das Spiel wird trotzdem geladen.
     Nur eingebettete Pixelbilder, nie eine Adresse im Netz und kein SVG. */
  const BILD = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
  function logosAus(x) {
    const l = {};
    if (istObjekt(x)) ['vfv', 'gegner'].forEach(k => { if (istText(x[k]) && x[k].length <= 100000 && BILD.test(x[k])) l[k] = x[k]; });
    return Object.keys(l).length ? l : null;
  }
  function mitLogos(s, x) {
    const l = logosAus(x);
    if (l) s.logos = l; else delete s.logos;
    return s;
  }
  function spielAusPlaner(d) {
    return mitLogos(L.neuesSpiel({
      spielId: d.spielId, team: d.team, gegner: d.gegner, datum: d.datum, anwurf: d.anwurf, heim: d.heim,
      planerIds: d.spieler.map(p => p.id), spieler: d.spieler.map(kopie), gegnerkader: d.gegnerkader.map(kopie)
    }), d.logos);
  }

  function pruefeAktion(a, wo, fehler) {
    if (!istObjekt(a)) { fehler.push(wo + 'ungültig.'); return; }
    if (!Object.prototype.hasOwnProperty.call(L.NAMEN, a.aktion)) fehler.push(wo + 'unbekannte Aktion.');
    if (!istZahl(a.zeit, 0, 100000)) fehler.push(wo + 'Zeit ungültig.');
    if (a.halbzeit !== 1 && a.halbzeit !== 2) fehler.push(wo + 'Halbzeit ungültig.');
    ['id', 'spielerId', 'assistId', 'torwartId', 'zone', 'abwehr', 'gegnerId'].forEach(k => { if (!istText(a[k])) fehler.push(wo + '„' + k + '“ fehlt.'); });
    if (istText(a.zone) && a.zone && !L.ZONEN.includes(a.zone)) fehler.push(wo + 'unbekannte Wurfzone.');
  }

  function pruefeSicherung(d) {
    const fehler = [];
    const s = d.spiel;
    if (d.version !== 1) fehler.push('Unbekannte Version.');
    if (!istObjekt(s)) return fehler.concat('Das Spiel fehlt in der Datei.');
    pruefeKopf(s, fehler);
    ['id', 'spielId', 'torwartId', 'notiz', 'exportiert'].forEach(k => { if (!istText(s[k])) fehler.push('„' + k + '“ fehlt.'); });
    if (!Array.isArray(s.planerIds) || !s.planerIds.every(istText)) fehler.push('„planerIds“ fehlt.');
    if (!istZahl(s.halbzeitSekunden, 60, 3600)) fehler.push('Halbzeitlänge ungültig.');
    if (!istZahl(s.geaendertAm, 0, Number.MAX_SAFE_INTEGER)) fehler.push('Änderungszeit ungültig.');
    pruefeKader(s.spieler, 'spieler', fehler);
    pruefeKader(s.gegnerkader, 'gegnerkader', fehler);
    const u = s.uhr;
    if (!istObjekt(u) || (u.halbzeit !== 1 && u.halbzeit !== 2) || !(typeof u.ms === 'number' && u.ms >= 0) || u.laeuftSeit !== null) fehler.push('Uhr ungültig.');
    if (!Array.isArray(s.aktionen)) fehler.push('Aktionen fehlen.');
    else s.aktionen.forEach((a, i) => pruefeAktion(a, 'Aktion ' + (i + 1) + ': ', fehler));
    const istIds = x => Array.isArray(x) && x.every(istText);
    const istPunkt = w => istObjekt(w) && (w.halbzeit === 1 || w.halbzeit === 2) && istZahl(w.zeit, 0, 100000) && typeof w.folge === 'number';
    const istStart = a => a === null || a === undefined || (istPunkt(a) && istIds(a.feld) && istText(a.tw));
    const istWechsel = l => l === undefined || (Array.isArray(l) && l.every(w => istPunkt(w) && istText(w.id) && istIds(w.raus) && istIds(w.rein)));
    if (!istStart(s.aufstellung)) fehler.push('Aufstellung ungültig.');
    if (!istWechsel(s.wechsel)) fehler.push('Wechsel ungültig.');
    if (s.ende1 !== undefined && s.ende1 !== null && !istZahl(s.ende1, 0, 3600)) fehler.push('Ende der 1. Halbzeit ungültig.');
    if (s.folge !== undefined && !(typeof s.folge === 'number' && s.folge >= 0)) fehler.push('Reihenfolge ungültig.');
    if (!Array.isArray(s.verlauf)) fehler.push('Rückgängig-Verlauf fehlt.');
    else s.verlauf.forEach((v, i) => {
      const wo = 'Verlauf ' + (i + 1) + ': ';
      if (istObjekt(v) && (v.typ === 'neu' || v.typ === 'wechselNeu') && istText(v.id)) return;
      if (istObjekt(v) && v.typ === 'aufstellung' && istObjekt(v.vorher) && istStart(v.vorher.aufstellung) && istWechsel(v.vorher.wechsel) && istText(v.vorher.torwartId)) return;
      if (istObjekt(v) && v.typ === 'gruppe' && Array.isArray(v.neu) && v.neu.every(istText) && Array.isArray(v.alt) && v.alt.every(x => istObjekt(x) && istZahl(x.index, 0, 100000))) return v.alt.forEach(x => pruefeAktion(x.a, wo, fehler));
      if (istObjekt(v) && v.typ === 'geaendert') return pruefeAktion(v.vorher, wo, fehler);
      if (istObjekt(v) && v.typ === 'geloescht' && istZahl(v.index, 0, 100000)) return pruefeAktion(v.vorher, wo, fehler);
      fehler.push(wo + 'ungültig.');
    });
    return fehler;
  }

  /* Liest den Text einer Datei. Ergebnis: { art: 'planer' | 'sicherung', spiel } oder { fehler: [...] }. */
  function lese(text) {
    let d;
    try { d = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch (e) { return { fehler: ['Das ist keine gültige JSON-Datei.'] }; }
    if (!istObjekt(d)) return { fehler: ['Unbekannter Inhalt.'] };
    if (d.format === 'vfv-spiel') {
      const fehler = pruefePlaner(d);
      return fehler.length ? { fehler } : { art: 'planer', spiel: spielAusPlaner(d) };
    }
    if (d.format === 'vfv-sicherung') {
      const fehler = pruefeSicherung(d);
      return fehler.length ? { fehler } : { art: 'sicherung', spiel: mitLogos(L.vervollstaendige(d.spiel), d.spiel.logos) };
    }
    if (d.format === 'vfv-statistik') return { fehler: ['Das ist eine Statistik-Datei für den Planer. Zum Wiederherstellen brauchst du eine Datei, die mit „Sicherung_“ beginnt.'] };
    return { fehler: ['Die Datei gehört nicht zu dieser App.'] };
  }

  root.Austausch = { statistik, signatur, istExportiert, sicherung, dateiname, lese };
})(typeof globalThis !== 'undefined' ? globalThis : this);
