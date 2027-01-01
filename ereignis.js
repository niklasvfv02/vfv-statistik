/* Ereignisse der neuen Ansicht.
   Ein Ereignis wird in eine oder mehrere normale Aktionen übersetzt (gleiche „gruppe“). Stand, Strafen,
   Spielzeit und Export rechnen damit wie bisher. Gibt es kein Kürzel des Planers, entsteht die
   App-interne Aktion „x“. Alle Angaben stehen in a.zusatz der ersten Aktion. */
(function (root) {
  'use strict';
  const L = root.Logik;

  const NAMEN = { tor: 'Tor', parade: 'Parade', fehlwurf: 'Fehlwurf', ballverlust: 'Ballverlust', freiwurf: '7m', zweimin: '2 Minuten', auszeit: 'Auszeit', karte: 'Weitere' };
  const WURFARTEN = [['aussen', 'Außen'], ['kreis', 'Kreis'], ['rueckraum', 'Rückraum'], ['durchbruch', 'Durchbruch'], ['7m', '7m']];
  const SEITEN = [['links', 'Links'], ['mitte', 'Mitte'], ['rechts', 'Rechts']];
  const PHASEN = [['position', 'Positions\u00adangriff'], ['welle1', '1. Welle'], ['welle2', '2. Welle']];
  const ARTEN = [['kreisab', 'Kreis ab'], ['stuermerfoul', 'Stürmer\u00adfoul'], ['fehlpass', 'Fehlpass'], ['technisch', 'Techn. Fehler'], ['sonstiges', 'Sonstiges']];
  const POSITIONEN = [['aussen', 'Außen'], ['kreis', 'Kreis'], ['durchbruch', 'Durchbruch'], ['aufbau', 'Aufbau']];
  const KARTEN = [['gelb', 'Gelbe Karte'], ['rot', 'Rote Karte'], ['e1', '1:1 gewonnen'], ['v1', '1:1 verloren'], ['bl', 'Ball geblockt']];
  const FELDER = ['wer', 'assist', 'torwart', 'abwehr', 'geholt', 'phase', 'wurfart', 'seite', 'platzierung', 'folge', 'art', 'position', 'entscheidung', 'dauer', 'siebenGegenSechs', 'leeresTor', 'abwehrfehler', 'bank', 'gegen'];
  const LEER = { wer: '', assist: '', torwart: '', abwehr: '', geholt: '', phase: '', wurfart: '', seite: '', platzierung: 0, folge: '', art: '', position: '', entscheidung: '', dauer: 2, siebenGegenSechs: false, leeresTor: false, abwehrfehler: false, bank: false, gegen: '' };
  const WURF = ['tor', 'parade', 'fehlwurf'];

  /* Zone für den Planer. Passt nichts eindeutig, bleibt sie leer. */
  function zoneVon(wurfart, seite, phase) {
    if (wurfart === '7m') return '';
    if (phase === 'welle1') return 'GS';
    if (wurfart === 'kreis') return 'KM';
    if (wurfart === 'aussen') return { links: 'LA', rechts: 'RA' }[seite] || '';
    if (wurfart === 'rueckraum') return { links: 'RL', mitte: 'RM', rechts: 'RR' }[seite] || '';
    if (wurfart === 'durchbruch') return { links: 'DL', rechts: 'DR' }[seite] || '';
    return '';
  }

  /* Welche Aktionen ein Ereignis ergibt. Die erste trägt immer die Angaben. */
  function uebersetze(w) {
    const wir = w.team === 'vfv', sieben = w.wurfart === '7m';
    const akt = (rolle, aktion, mehr) => Object.assign({ rolle, aktion, spielerId: '', gegnerId: '', assistId: '' }, mehr);
    const intern = [akt('haupt', 'x')];
    const wer = code => akt('haupt', code, wir ? { spielerId: w.wer || '' } : { gegnerId: w.wer || '' });
    switch (w.ereignis) {
      case 'tor': {
        const a = wer(wir ? (sieben ? 'S' : 'T') : (sieben ? 's' : 'g'));
        if (a.aktion === 'T' && w.assist !== w.wer) a.assistId = w.assist || '';
        return [a];
      }
      case 'parade': return [wir ? wer(sieben ? 'V' : 'F') : akt('haupt', sieben ? 'q' : 'h')];
      case 'fehlwurf': return [wir ? wer(sieben ? 'V' : 'F') : akt('haupt', sieben ? 'v' : 'f')];
      case 'ballverlust':
        if (wir) return [wer(w.art === 'fehlpass' ? 'pf' : 'R')];
        if (w.abwehr && w.art === 'fehlpass') return [akt('haupt', 'st', { spielerId: w.abwehr })];
        if (w.abwehr && (w.art === 'stuermerfoul' || w.art === 'technisch')) return [akt('haupt', 'tp', { spielerId: w.abwehr })];
        return intern;
      case 'freiwurf':
        if (w.entscheidung === '7m' && wir && w.wer) return [akt('haupt', 'h7', { spielerId: w.wer })];
        if (w.entscheidung === '7m' && !wir && w.abwehr) return [akt('haupt', 'm7', { spielerId: w.abwehr })];
        return intern;
      case 'zweimin': {
        const liste = [wer(wir ? 'Z' : 'z')];
        if (w.dauer === 4) liste.push(Object.assign(wer(wir ? 'Z' : 'z'), { rolle: 'zwei' }));
        if (!wir && w.geholt) liste.push(akt('h2', 'h2', { spielerId: w.geholt }));
        return liste;
      }
      case 'auszeit': return [akt('haupt', wir ? 'ao' : 'ag')];
      case 'karte':
        if (w.art === 'rot') return [wer(wir ? 'K' : 'rk')];
        if (wir && w.art === 'gelb') return [wer('G')];
        if (wir && ['e1', 'v1', 'bl'].includes(w.art)) return [wer(w.art)];
        return intern;
      default: return intern;
    }
  }

  /* Lesbarer Name, auch für Ereignisse ohne Planer-Kürzel */
  function benenne(a) {
    const z = a.zusatz;
    if (!z) return L.NAMEN[a.aktion];
    if (z.ereignis === 'karte') return (KARTEN.find(k => k[0] === z.art) || [])[1] || 'Karte';
    if (z.ereignis === 'freiwurf' && z.entscheidung !== '7m') return 'Freiwurf';
    return NAMEN[z.ereignis] || L.NAMEN[a.aktion];
  }

  const gruppeVon = (s, id) => s.aktionen.map((a, index) => ({ a, index })).filter(x => x.a.gruppe === id);
  const kopie = a => Object.assign({}, a);

  /* Neu oder geändert: immer genau ein Rückgängig-Schritt. Zeit und Halbzeit stammen vom Antippen. */
  function speichere(s, w, jetzt) {
    w = Object.assign({}, LEER, w);
    const gruppe = w.id || L.neueId();
    const alt = gruppeVon(s, gruppe);
    const altVon = rolle => (alt.find(x => x.a.rolle === rolle) || {}).a;
    const vorher = altVon('haupt'), z0 = vorher ? vorher.zusatz : null;
    const zusatz = { ereignis: w.ereignis, team: w.team };
    FELDER.forEach(k => { zusatz[k] = w[k]; });
    if (w.assist === w.wer && w.wer) zusatz.assist = '';
    if (w.leeresTor && w.team === 'vfv') zusatz.torwart = '';
    const neu = uebersetze(w).map(t => {
      const a0 = altVon(t.rolle), haupt = t.rolle === 'haupt';
      const a = {
        id: a0 ? a0.id : L.neueId(), zeit: w.zeit, halbzeit: w.halbzeit, aktion: t.aktion,
        spielerId: t.spielerId, assistId: t.assistId, torwartId: '', zone: '', abwehr: '', gegnerId: t.gegnerId,
        folge: a0 ? a0.folge : (s.folge = (s.folge || 0) + 1), gruppe, rolle: t.rolle,
        zusatz: haupt ? zusatz : Object.assign({ ereignis: w.ereignis, team: w.team, neben: true }, w.bank ? { bank: true } : {})
      };
      const f = L.felder(t.aktion);
      if (f.zone) {
        /* Eine früher erfasste Zone bleibt, solange Wurf und Phase gleich bleiben */
        const gleich = a0 && z0 && z0.wurfart === w.wurfart && z0.seite === w.seite && z0.phase === w.phase && z0.team === w.team;
        a.zone = gleich ? a0.zone : zoneVon(w.wurfart, w.seite, w.phase);
        /* Gegen welche Abwehrposition durchgebrochen wurde (nur DL und DR) */
        a.abwehr = (L.ABWEHR[a.zone] || []).includes(w.gegen) ? w.gegen : '';
      }
      if (f.torwart) {
        if (w.leeresTor && w.team === 'gegner') { a.twFest = true; }
        else if (w.torwartGewaehlt) { a.torwartId = w.torwart; a.twFest = !!w.torwart; }
        else if (a0 && z0.team === w.team && a0.twFest && a0.torwartId) { a.torwartId = a0.torwartId; a.twFest = true; }
        else a.torwartId = a0 && z0.team === w.team && !s.aufstellung ? a0.torwartId : s.torwartId;
      }
      /* Bei 2+2 laufen beide Strafen hintereinander: vier Minuten ab demselben Zeitpunkt */
      if (w.ereignis === 'zweimin' && w.dauer === 4 && (t.aktion === 'Z' || t.aktion === 'z')) a.zusatz = Object.assign({}, a.zusatz, { strafSek: 240 });
      return a;
    });
    s.verlauf.push({ typ: 'gruppe', alt: alt.map(x => ({ index: x.index, a: kopie(x.a) })), neu: neu.map(a => a.id) });
    const stelle = alt.length ? alt[0].index : s.aktionen.length;
    s.aktionen = s.aktionen.filter(a => a.gruppe !== gruppe);
    s.aktionen.splice(stelle, 0, ...neu);
    root.Spielzeit.gleicheAb(s, jetzt);
    return neu[0];
  }

  function loesche(s, gruppe, jetzt) {
    const alt = gruppeVon(s, gruppe);
    if (!alt.length) return;
    s.verlauf.push({ typ: 'gruppe', alt: alt.map(x => ({ index: x.index, a: kopie(x.a) })), neu: [] });
    s.aktionen = s.aktionen.filter(a => a.gruppe !== gruppe);
    root.Spielzeit.gleicheAb(s, jetzt);
  }

  /* Angaben eines gespeicherten Ereignisses für das Fenster. Was die Aktion selbst weiß, gilt vor. */
  function lese(s, gruppe) {
    const teile = gruppeVon(s, gruppe).map(x => x.a);
    const a = teile.find(x => x.rolle === 'haupt');
    if (!a || !a.zusatz) return null;
    const w = Object.assign({}, LEER, a.zusatz, { id: gruppe, zeit: a.zeit, halbzeit: a.halbzeit });
    if (a.spielerId) w[['st', 'tp', 'm7'].includes(a.aktion) ? 'abwehr' : 'wer'] = a.spielerId;
    if (a.gegnerId) w.wer = a.gegnerId;
    /* Auch in der bisherigen Ansicht nachgetragene Positionen bleiben */
    if (L.felder(a.aktion).zone) w.gegen = a.abwehr || '';
    if (a.assistId) w.assist = a.assistId;
    if (L.felder(a.aktion).torwart) w.torwart = a.torwartId;
    return w;
  }

  /* ---------- Werte für Anzeigetafel und Analyse ---------- */
  const ENDE = { vfv: ['T', 'S', 'F', 'V', 'R', 'pf'], gegner: ['g', 's', 'h', 'q', 'f', 'v', 'st', 'tp'] };
  const SCHUESSE = { vfv: ['T', 'S', 'F', 'V'], gegner: ['g', 's', 'h', 'q', 'f', 'v'] };
  const TORE = ['T', 'S', 'g', 's'];
  const ordnung = (s, a) => L.gespielt(s, a.halbzeit, a.zeit) * 100000 + (a.folge || 0);
  const istTor = a => TORE.includes(a.aktion);

  /* Wessen Angriff diese Aktion beendet, oder null. Bleibt der Abpraller beim Angriff, läuft er weiter. */
  function angriffVon(a) {
    const z = a.zusatz || {};
    if (z.neben) return null;
    if (WURF.includes(z.ereignis) && z.folge === 'angriff') return null;
    if (a.aktion === 'x') return z.ereignis === 'ballverlust' ? z.team : null;
    return ENDE.vfv.includes(a.aktion) ? 'vfv' : ENDE.gegner.includes(a.aktion) ? 'gegner' : null;
  }
  const angriffe = (s, team) => s.aktionen.filter(a => angriffVon(a) === team).sort((x, y) => ordnung(s, x) - ordnung(s, y));
  const letzterAngriff = s => s.aktionen.filter(angriffVon).sort((x, y) => ordnung(s, y) - ordnung(s, x))[0] || null;

  /* Wer hat den Ball, und wie viele Spielsekunden hatte ihn jede Mannschaft?
     Ein abgeschlossener Angriff gehört bis zu seinem Ende der angreifenden Mannschaft, danach hat die andere den Ball.
     Tipps auf den Ball-Balken stehen unter dem Angriff, nach dem sie kamen. Nur die laufende Uhr zählt. */
  function ballbesitz(s, jetzt) {
    const ende = L.gespielt(s, s.uhr.halbzeit, L.sekunde(s, jetzt));
    const andere = t => t === 'vfv' ? 'gegner' : 'vfv';
    const sek = { vfv: 0, gegner: 0 };
    let team = 'vfv', t = 0;
    const bis = (wem, g) => { g = Math.min(g, ende); if (g > t) { sek[wem] += g - t; t = g; } };
    const tipps = key => { const l = (s.ballbesitz || {})[key]; if (Array.isArray(l)) l.forEach(x => { bis(team, L.gespielt(s, x.halbzeit, x.zeit)); team = x.team; }); };
    tipps('');
    s.aktionen.filter(angriffVon).sort((x, y) => ordnung(s, x) - ordnung(s, y)).forEach(a => {
      const wer = angriffVon(a);
      bis(wer, L.gespielt(s, a.halbzeit, a.zeit));
      team = andere(wer);
      tipps(a.id);
    });
    bis(team, ende);
    return { team, sek };
  }
  function wechsleBallbesitz(s, jetzt) {
    const key = (letzterAngriff(s) || {}).id || '';
    const alle = Object.assign({}, s.ballbesitz);
    alle[key] = (Array.isArray(alle[key]) ? alle[key] : []).concat({ team: ballbesitz(s, jetzt).team === 'vfv' ? 'gegner' : 'vfv', halbzeit: s.uhr.halbzeit, zeit: L.sekunde(s, jetzt) });
    s.ballbesitz = alle;
  }

  /* Enthält das Spiel Einträge der bisherigen Ansicht? Dann fehlt manches für den Gegner. */
  const hatAlte = s => s.aktionen.some(a => !a.zusatz && (ENDE.vfv.includes(a.aktion) || ENDE.gegner.includes(a.aktion)));
  function phaseVon(a) {
    if (a.zusatz && a.zusatz.phase) return a.zusatz.phase;
    return a.zone === 'GS' ? 'welle1' : '';
  }
  /* Tore und Angriffe in bestimmten Phasen. null = gar nicht erfasst (nicht 0). */
  function nachPhase(s, team, phasen) {
    const alle = angriffe(s, team), mit = alle.filter(a => phaseVon(a));
    if (alle.length && !mit.length) return null;
    const passend = mit.filter(a => phasen.includes(phaseVon(a)));
    return { tore: passend.filter(istTor).length, angriffe: passend.length, ohne: alle.length - mit.length };
  }
  const tempo = (s, team) => nachPhase(s, team, ['welle1', 'welle2']);

  /* Alle Werte einer Mannschaft. null = nicht erfasst. */
  function werte(s, team) {
    const alt = hatAlte(s), gegen = team === 'vfv' ? 'gegner' : 'vfv';
    const alle = angriffe(s, team), wuerfe = s.aktionen.filter(a => SCHUESSE[team].includes(a.aktion));
    const tore = wuerfe.filter(istTor).length;
    const verluste = alle.filter(a => ['R', 'pf', 'st', 'tp'].includes(a.aktion) || a.aktion === 'x').length;
    const unsicher = alt && team === 'gegner';
    /* Torwart dieser Mannschaft: Würfe der anderen, ohne Würfe ins leere Tor */
    const aufsTor = s.aktionen.filter(a => SCHUESSE[gegen].includes(a.aktion) && !(a.zusatz && a.zusatz.leeresTor));
    const gehalten = aufsTor.filter(a => (a.zusatz && a.zusatz.ereignis === 'parade') || a.aktion === 'h' || a.aktion === 'q').length;
    const kassiert = aufsTor.filter(istTor).length;
    return {
      wurf: [tore, wuerfe.length],
      angriff: unsicher ? null : [alle.filter(istTor).length, alle.length],
      position: unsicher ? null : nachPhase(s, team, ['position']),
      tempo: unsicher ? null : tempo(s, team),
      verluste: unsicher ? null : [verluste, alle.length],
      /* Beim Gegner weiß nur die neue Erfassung, ob ein Fehlwurf gehalten wurde */
      torwart: alt && team === 'gegner' ? null : [gehalten, gehalten + kassiert]
    };
  }

  function seitLetztemTor(s, team, jetzt) {
    const tore = s.aktionen.filter(a => (team === 'vfv' ? ['T', 'S'] : ['g', 's']).includes(a.aktion)).sort((x, y) => ordnung(s, x) - ordnung(s, y));
    if (!tore.length) return null;
    const a = tore[tore.length - 1];
    return Math.max(0, Math.floor(L.gespielt(s, s.uhr.halbzeit, L.sekunde(s, jetzt)) - L.gespielt(s, a.halbzeit, a.zeit)));
  }

  /* Wurfart und Seite, bei alten Einträgen aus der Zone */
  const AUS_ZONE = { LA: ['aussen', 'links'], RA: ['aussen', 'rechts'], KM: ['kreis', ''], RL: ['rueckraum', 'links'], RM: ['rueckraum', 'mitte'], RR: ['rueckraum', 'rechts'], DL: ['durchbruch', 'links'], DR: ['durchbruch', 'rechts'] };
  function wurfVon(a) {
    const z = a.zusatz || {};
    if (['S', 'V', 's', 'q', 'v'].includes(a.aktion)) return { wurfart: '7m', seite: z.seite || '' };
    const ausZone = AUS_ZONE[a.zone] || ['', ''];
    return { wurfart: z.wurfart || ausZone[0], seite: z.seite || ausZone[1] };
  }
  const wuerfeVon = (s, team) => s.aktionen.filter(a => SCHUESSE[team].includes(a.aktion));

  root.Ereignis = { NAMEN, WURFARTEN, SEITEN, PHASEN, ARTEN, POSITIONEN, KARTEN, FELDER, LEER, zoneVon, benenne, uebersetze, speichere, loesche, lese,
    ballbesitz, wechsleBallbesitz, angriffVon, angriffe, letzterAngriff, hatAlte, istTor, tempo, werte, seitLetztemTor, wurfVon, wuerfeVon };
})(typeof globalThis !== 'undefined' ? globalThis : this);
