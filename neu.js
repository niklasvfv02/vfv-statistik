/* Neue Spielansicht. Neu angelegte Spiele beginnen hier; gespeicherte wechseln nur auf ausdrücklichen Wunsch. */
(function () {
  'use strict';
  const L = window.Logik, Z = window.Spielzeit, E = window.Ereignis;
  const { $, el, knopf, melde, dialog, zu, abbrechen } = window.Helfer;

  const PLAETZE = ['TW', 'LA', 'KM', 'RA', 'RL', 'RM', 'RR'];
  const ABWEHRSYSTEME = ['6:0', '5:1', '3:2:1', '4:2', 'Manndeckung'];
  let spiel = null;
  /* spieler: ausgewählt (auch für das nächste Ereignis); platz: leerer Platz, der zuerst angetippt wurde */
  const ui = { spieler: '', platz: '', tausch: null, reiter: 'ereignisse', analyse: 'uebersicht', analyseTeam: 'vfv', zu: false, fenster: null, bild: '' };

  const spielerVon = id => spiel.spieler.find(p => p.id === id);
  const gegnerVon = id => spiel.gegnerkader.find(g => g.id === id);
  const nachNr = liste => [...liste].sort((a, b) => a.nr - b.nr);
  const kurz = p => { const t = String(p.name).trim().split(/\s+/); return t.length > 1 ? t[0][0] + '. ' + t[t.length - 1] : t[0]; };
  const posKlasse = pos => ({ TW: 'p-tw', LA: 'p-aussen', RA: 'p-aussen', KM: 'p-kreis', RL: 'p-rueck', RM: 'p-rueck', RR: 'p-rueck' })[pos] || '';
  const teamName = team => team === 'vfv' ? 'VfV Spandau' : spiel.gegner || 'Gegner';

  function speichern() {
    try { L.speichere(localStorage, spiel, Date.now()); }
    catch (e) { melde('ACHTUNG: Speichern fehlgeschlagen! Bitte sofort eine Zwischensicherung speichern.', true); }
  }
  function geaendert() { speichern(); zeichne(); }

  /* ---------- Plätze ---------- */
  /* Wer auf dem Feld steht, sagt die Aufstellung. Hier wird nur gemerkt, auf welchem Platz. */
  function belegung(z) {
    const feld = z.aktiv ? z.feld : [];
    const alt = spiel.platz || {}, m = {}, vergeben = new Set();
    const setze = (platz, id) => { m[platz] = id; vergeben.add(id); };
    if (z.tw && feld.includes(z.tw)) setze('TW', z.tw);
    PLAETZE.forEach(p => { const id = alt[p]; if (!m[p] && id && feld.includes(id) && !vergeben.has(id)) setze(p, id); });
    const rest = feld.filter(id => !vergeben.has(id));
    rest.forEach(id => { const p = spielerVon(id).pos; if (p !== 'TW' && PLAETZE.includes(p) && !m[p]) setze(p, id); });
    rest.filter(id => !vergeben.has(id)).forEach(id => {
      const frei = PLAETZE.slice(1).find(p => !m[p]) || (m.TW ? '' : 'TW');
      if (frei) setze(frei, id);
    });
    return m;
  }

  /* Spieler auf einen Platz stellen. Von der Bank aus ist das ein Wechsel, auf dem Feld nur ein neuer Platz. */
  function stelle(id, platz) {
    const jetzt = Date.now(), z = Z.zustand(spiel, jetzt), m = belegung(z);
    const dort = m[platz] || '', vonPlatz = PLAETZE.find(p => m[p] === id);
    ui.spieler = ui.platz = '';
    if (!z.feld.includes(id)) {
      if (z.gesperrt.has(id)) { melde('Nr. ' + spielerVon(id).nr + ' ist gesperrt.', true); return zeichne(); }
      if (z.strafe.has(id)) { melde('Nr. ' + spielerVon(id).nr + ' hat noch eine Zeitstrafe.', true); return zeichne(); }
    }
    if (dort === id) return zeichne();
    const neu = Object.assign({}, m);
    if (vonPlatz) delete neu[vonPlatz];
    neu[platz] = id;
    if (vonPlatz && dort) neu[vonPlatz] = dort;
    spiel.platz = neu;
    /* Torwart wird nur, wer im Kader TW ist. Ein Feldspieler auf diesem Platz heißt: leeres Tor. */
    const imTorplatz = neu.TW && (neu.TW === z.tw || spielerVon(neu.TW).pos === 'TW') ? neu.TW : '';
    const tw = platz === 'TW' || vonPlatz === 'TW' ? imTorplatz : (z.tw === dort ? imTorplatz : z.tw);
    const raus = !vonPlatz && dort ? [dort] : [];
    const rein = vonPlatz ? [] : [id];
    if (rein.length || tw !== z.tw) {
      const feld = z.feld.filter(x => !raus.includes(x)).concat(rein);
      if (!z.aktiv || !L.begonnen(spiel)) Z.setzeAufstellung(spiel, feld, tw, jetzt);
      else Z.wechsle(spiel, Object.assign({ raus, rein, tw }, !raus.length && rein.length ? nachStrafe(jetzt) : null), jetzt);
    }
    const danach = Z.zustand(spiel, jetzt);
    if (danach.frei < 0) melde('Achtung: ' + danach.feld.length + ' Spieler auf dem Feld, erlaubt sind ' + danach.erlaubt + '.', true);
    geaendert();
  }

  /* Zeitpunkt, an dem in dieser Halbzeit zuletzt eine Strafe ablief, falls seitdem nicht gewechselt wurde */
  function nachStrafe(jetzt) {
    const hz = spiel.uhr.halbzeit;
    const g = Z.jetztG(spiel, jetzt), anfang = L.gespielt(spiel, hz, (hz - 1) * spiel.halbzeitSekunden);
    const abgelaufen = Z.sperren(spiel).concat(Z.bankstrafen(spiel)).filter(x => x.bis <= g && x.bis >= anfang).sort((a, b) => b.bis - a.bis)[0];
    if (!abgelaufen || spiel.wechsel.some(w => L.gespielt(spiel, w.halbzeit, w.zeit) >= abgelaufen.bis)) return null;
    return { halbzeit: hz, zeit: hz === 1 ? abgelaufen.bis : spiel.halbzeitSekunden + abgelaufen.bis - L.ende1(spiel) };
  }

  /* Torwart wird nur, wer im Kader TW ist oder schon im Tor stand */
  const darfInsTor = (id, z) => !!id && (id === z.tw || spielerVon(id).pos === 'TW');
  function setzeFeld(z, raus, tw, jetzt) {
    const feld = z.feld.filter(x => !raus.includes(x));
    if (!z.aktiv || !L.begonnen(spiel)) Z.setzeAufstellung(spiel, feld, tw, jetzt);
    else Z.wechsle(spiel, { raus, rein: [], tw }, jetzt);
  }
  /* Zwei Plätze auf dem Feld tauschen: keine neue Spielzeit, nur die Rolle kann wechseln */
  function tausche(platz) {
    if (!ui.tausch) { ui.tausch = platz; return zeichne(); }
    const von = ui.tausch, jetzt = Date.now(), z = Z.zustand(spiel, jetzt), m = belegung(z);
    ui.tausch = null;
    if (von === platz) return zeichne();
    const neu = Object.assign({}, m);
    delete neu[von]; delete neu[platz];
    if (m[von]) neu[platz] = m[von];
    if (m[platz]) neu[von] = m[platz];
    spiel.platz = neu;
    if (von === 'TW' || platz === 'TW') {
      const tw = darfInsTor(neu.TW, z) ? neu.TW : '';
      if (tw !== z.tw) setzeFeld(z, [], tw, jetzt);
    }
    geaendert();
  }
  function aufDieBank() {
    const jetzt = Date.now(), z = Z.zustand(spiel, jetzt), id = ui.spieler;
    if (!z.feld.includes(id)) return melde('Tippe zuerst einen Spieler auf dem Feld an.', true);
    ui.spieler = '';
    setzeFeld(z, [id], z.tw === id ? '' : z.tw, jetzt);
    geaendert();
  }

  function tippePlatz(platz) {
    if (ui.tausch !== null) return tausche(platz);
    const z = Z.zustand(spiel, Date.now()), dort = belegung(z)[platz] || '';
    const s = ui.spieler;
    /* Bankspieler gewählt: er kommt auf diesen Platz */
    if (s && !z.feld.includes(s)) return stelle(s, platz);
    if (s && !dort) return stelle(s, platz);
    if (dort) { ui.spieler = ui.spieler === dort ? '' : dort; ui.platz = ''; }
    else ui.platz = ui.platz === platz ? '' : platz;
    zeichne();
  }
  function tippeSpieler(id) {
    if (ui.platz) return stelle(id, ui.platz);
    const z = Z.zustand(spiel, Date.now()), s = ui.spieler;
    if (s && s !== id) {
      const m = belegung(z);
      const platzS = PLAETZE.find(p => m[p] === s), platzId = PLAETZE.find(p => m[p] === id);
      /* Ein Spieler auf dem Feld und einer von der Bank: Wechsel, Reihenfolge egal */
      if (platzS && !platzId) return stelle(id, platzS);
      if (!platzS && platzId) return stelle(s, platzId);
    }
    ui.spieler = s === id ? '' : id;
    zeichne();
  }

  /* ---------- Gerüst (wird einmal je Öffnen gebaut) ---------- */
  function symbol(pfade) {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', pfade); s.append(p);
    return s;
  }
  function geruest() {
    const uhr = el('button', { type: 'button', id: 'n-uhr', title: 'Antippen: Start oder Pause. Lange drücken: Uhr korrigieren.' });
    uhr.append(el('span', {}), el('small', {}));
    let timer = null, lang = false;
    const ende = () => { clearTimeout(timer); timer = null; };
    uhr.addEventListener('pointerdown', () => { lang = false; ende(); timer = setTimeout(() => { lang = true; uhrDialog(); }, 600); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(n => uhr.addEventListener(n, ende));
    uhr.addEventListener('contextmenu', e => e.preventDefault());
    uhr.addEventListener('click', () => {
      if (lang) { lang = false; return; }
      if (L.laeuft(spiel, Date.now())) L.pause(spiel, Date.now()); else L.start(spiel, Date.now());
      geaendert();
    });
    const design = el('button', { type: 'button', class: 'design', title: 'Helles oder dunkles Design', click: () => window.Design.umschalten() });
    const sonne = symbol('M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4');
    const mond = symbol('M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z');
    sonne.setAttribute('class', 'sonne'); mond.setAttribute('class', 'mond');
    design.append(sonne, mond);
    $('neu').replaceChildren(
      el('header', { class: 'n-kopf' },
        knopf('Zurück', () => { schliesse(false); window.Seiten.start(); }, { class: 'n-zurueck' }),
        el('h1', {}, 'VfV Spandau Statistik'),
        design,
        knopf('Rückgängig', rueckgaengig, { id: 'n-rueck' }),
        knopf('Menü', menueDialog)),
      el('div', { class: 'n-links' },
        el('section', { class: 'n-tafel' }, el('div', { id: 'n-stand' }), el('div', { class: 'n-mitte' }, el('div', { id: 'n-heim' }), uhr, el('div', { id: 'n-gast' })), el('div', { id: 'n-strafen' })),
        el('section', { class: 'n-team' }, el('div', { id: 'n-feld' }), el('div', { class: 'n-kader' }, el('div', { id: 'n-liste', 'aria-label': 'Spieler, die nicht auf dem Feld stehen' })))),
      el('div', { class: 'n-rechts' },
        el('section', { class: 'n-bereich' }, el('div', { id: 'n-inhalt' }), el('nav', { id: 'n-reiter' })),
        el('section', { id: 'n-knoepfe' })),
      el('div', { id: 'n-fenster', hidden: true }));
  }

  /* ---------- Anzeigetafel ---------- */
  function seite(team) {
    const angriffe = E.angriffe(spiel, team).slice(-5);
    const punkte = el('div', { class: 'n-punkte', title: 'Die letzten fünf Angriffe' },
      [0, 1, 2, 3, 4].map(i => { const a = angriffe[i]; return el('i', { class: !a ? 'offen' : E.istTor(a) ? 'tor' : 'kein' }); }));
    const wahl = el('select', { title: 'Abwehrsystem ' + teamName(team) }, [['', 'Abwehr –'], ...ABWEHRSYSTEME.map(x => [x, x])].map(([w, t]) => el('option', { value: w }, t)));
    wahl.value = (spiel.abwehrsystem || {})[team] || '';
    wahl.addEventListener('change', () => { spiel.abwehrsystem = Object.assign({}, spiel.abwehrsystem, { [team]: wahl.value }); speichern(); });
    const tempo = E.tempo(spiel, team);
    return [punkte, wahl,
      el('p', {}, 'Tempo ', el('b', {}, tempo ? tempo.tore + '/' + tempo.angriffe : 'nicht erfasst')),
      el('p', {}, 'Letztes Tor ', el('b', { id: 'n-letzt-' + team }))];
  }
  function zeichneTafel() {
    const stand = L.stand(spiel), heim = spiel.heim !== false ? 'vfv' : 'gegner', gast = heim === 'vfv' ? 'gegner' : 'vfv';
    const tore = t => stand[t === 'vfv' ? 0 : 1];
    const logo = t => (spiel.logos || {})[t];
    const name = t => el('span', { class: 'n-name t-' + t + (logo(t) ? ' mit-logo' : '') },
      logo(t) ? el('img', { class: 'n-logo', src: logo(t), alt: '' }) : null, el('span', {}, teamName(t)));
    $('n-stand').replaceChildren(name(heim), el('b', {}, tore(heim) + ' : ' + tore(gast)), name(gast));
    $('n-heim').replaceChildren(...seite(heim));
    $('n-gast').replaceChildren(...seite(gast));
    zeichneZeiten();
  }

  /* Laufende Zeiten nur als Text erneuern, damit kein Tipp verloren geht */
  function zeichneZeiten() {
    const jetzt = Date.now(), an = L.laeuft(spiel, jetzt);
    const uhr = $('n-uhr');
    uhr.className = an ? 'an' : '';
    /* Nur Texte ändern: Das Element unter dem Finger darf nicht ausgetauscht werden */
    uhr.firstChild.textContent = L.zeitText(L.sekunde(spiel, jetzt));
    uhr.lastChild.textContent = spiel.uhr.halbzeit + '. Halbzeit ' + (an ? 'Pause' : 'Start');
    ['vfv', 'gegner'].forEach(t => { const s = E.seitLetztemTor(spiel, t, jetzt); $('n-letzt-' + t).textContent = s === null ? '–' : 'vor ' + L.zeitText(s); });
    const strafen = L.strafen(spiel, jetzt).map(x => {
      const wer = x.vfv ? spielerVon(x.a.spielerId) : gegnerVon(x.a.gegnerId);
      return el('span', { class: 't-' + (x.vfv ? 'vfv' : 'gegner') }, (x.vfv ? 'VfV' : 'Gegner') + (wer ? ' ' + wer.nr : x.a.zusatz && x.a.zusatz.bank ? ' Bank' : '') + ' ' + L.zeitText(x.rest));
    });
    $('n-strafen').replaceChildren(...(strafen.length ? [el('em', {}, '2 Min:'), ...strafen] : []));
    if (!Z.aktiv(spiel)) return;
    const zeiten = Z.sekunden(spiel, jetzt);
    spiel.spieler.forEach(p => { const t = $('n-zeit-' + p.id); if (t) t.textContent = L.zeitText(Math.floor(zeiten[p.id] || 0)); });
  }

  /* ---------- Spielfeld und Kader ---------- */
  function halbfeld() {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 300 300'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true');
    [['M2 2H298V298H2Z', ''], ['M66 2A84 84 0 0 0 150 86A84 84 0 0 0 234 2', ''], ['M10 2A140 140 0 0 0 150 142A140 140 0 0 0 290 2', 'neun'], ['M122 3H178', 'tor']]
      .forEach(([d, k]) => { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('class', k); s.append(p); });
    return s;
  }
  function zeichneTeam() {
    const jetzt = Date.now(), z = Z.zustand(spiel, jetzt), m = belegung(z), zeiten = Z.sekunden(spiel, jetzt);
    if (z.aktiv && JSON.stringify(m) !== JSON.stringify(spiel.platz || {})) { spiel.platz = m; speichern(); }
    $('n-feld').replaceChildren(halbfeld(), ...PLAETZE.map(platz => {
      const id = m[platz], p = id ? spielerVon(id) : null;
      const gewaehlt = ui.tausch === platz || (p ? ui.spieler === id : ui.platz === platz);
      return el('button', { type: 'button', class: 'n-platz pl-' + platz + (p ? '' : ' frei') + (gewaehlt ? ' gewaehlt' : ''), click: () => tippePlatz(platz), title: p ? p.name : 'Platz ' + platz + ' ist frei' },
        p ? [el('small', {}, platz === 'TW' && z.tw !== id && z.aktiv ? 'Tor leer' : platz), el('b', {}, String(p.nr)), el('span', {}, kurz(p)),
          el('em', { id: 'n-zeit-' + p.id }, L.zeitText(Math.floor(zeiten[p.id] || 0)))] : el('b', {}, platz));
    }));
    const liste = $('n-liste'), oben = liste.scrollTop;
    /* Die Liste zeigt nur, wer gerade nicht auf dem Feld steht */
    const aufDemFeld = Object.values(m);
    liste.replaceChildren(...nachNr(spiel.spieler).filter(p => !aufDemFeld.includes(p.id)).map(p => {
      const auf = z.feld.includes(p.id);
      let marke = auf ? 'Feld' : 'Bank';
      if (z.gesperrt.has(p.id)) marke = 'gesperrt';
      else if (z.strafe.has(p.id)) marke = '2 Min';
      return el('button', { type: 'button', title: p.name + ', ' + marke, class: 'n-spieler' + (auf ? ' feld' : '') + (marke === 'gesperrt' || marke === '2 Min' ? ' sperre' : '') + (ui.spieler === p.id ? ' gewaehlt' : ''), click: () => tippeSpieler(p.id) },
        el('b', { class: posKlasse(p.pos) }, String(p.nr), el('small', {}, p.pos || '–')),
        el('span', {}, kurz(p), el('small', {}, el('span', { id: 'n-zeit-' + p.id }, z.aktiv ? L.zeitText(Math.floor(zeiten[p.id] || 0)) : '–'), marke === 'Feld' || marke === 'Bank' ? null : el('em', {}, ' ' + marke))));
    }));
    liste.scrollTop = oben;
  }

  /* ---------- Rechts oben: Ereignisse ---------- */
  const nameVon = (id, team) => {
    if (team === 'vfv') { const p = spielerVon(id); return p ? p.nr + ' ' + kurz(p) : ''; }
    const g = gegnerVon(id);
    return g ? 'Nr. ' + g.nr : '';
  };
  const anders = team => team === 'vfv' ? 'gegner' : 'vfv';
  const text = (liste, wert) => ((liste.find(x => x[0] === wert) || [])[1] || '').replace(/\u00ad/g, '');

  function fehlt(a) {
    const z = a.zusatz;
    if (!z) return [];
    const f = [], wurf = ['tor', 'parade', 'fehlwurf'].includes(z.ereignis);
    const spielerNoetig = wurf || z.ereignis === 'zweimin' || z.ereignis === 'karte' || (z.ereignis === 'freiwurf') || (z.ereignis === 'ballverlust');
    const person = z.team === 'gegner' && (z.ereignis === 'ballverlust' || z.ereignis === 'freiwurf') ? z.abwehr || z.wer : z.wer;
    if (spielerNoetig && !z.bank && !person && !a.spielerId && !a.gegnerId) f.push('Spieler');
    if (wurf && z.wurfart !== '7m' && !E.zoneVon(z.wurfart, z.seite, z.phase)) f.push('Wurfzone');
    if (z.ereignis === 'ballverlust' && !z.art) f.push('Art');
    return f;
  }
  function beschreibe(a) {
    const z = a.zusatz;
    if (!z) {
      const team = L.istVfv(a.aktion) || a.aktion === 'ao' ? 'vfv' : 'gegner';
      return { team, text: [L.NAMEN[a.aktion], a.spielerId ? nameVon(a.spielerId, 'vfv') : nameVon(a.gegnerId, 'gegner'), a.zone].filter(Boolean).join(', ') };
    }
    let titel = E.NAMEN[z.ereignis] || L.NAMEN[a.aktion];
    if (z.ereignis === 'freiwurf') titel = z.entscheidung === '7m' ? '7m' : 'Freiwurf';
    if (z.ereignis === 'karte') titel = text(E.KARTEN, z.art) || 'Karte';
    if (z.ereignis === 'zweimin') titel = z.dauer === 4 ? '2+2 Minuten' : '2 Minuten';
    const wer = z.bank ? 'Trainer / Bank' : nameVon(a.spielerId && ['T', 'S', 'F', 'V', 'R', 'pf', 'h7', 'Z', 'G', 'K', 'e1', 'v1', 'bl'].includes(a.aktion) ? a.spielerId : a.gegnerId || z.wer, z.team);
    const abwehr = ['ballverlust', 'freiwurf'].includes(z.ereignis) && z.abwehr ? 'gegen ' + nameVon(z.abwehr, anders(z.team)) : '';
    const assist = z.ereignis === 'tor' && a.assistId ? 'Assist ' + nameVon(a.assistId, 'vfv') : '';
    return { team: z.team, text: [titel, wer, assist, WURF.includes(z.ereignis) && z.phase === 'welle1' && !z.wurfart ? 'Gegenstoß' : text(E.WURFARTEN, z.wurfart), z.ereignis === 'ballverlust' ? text(E.ARTEN, z.art) : '', a.abwehr || z.gegen ? (z.seite === 'rechts' ? 'DR' : 'DL') + ' gegen ' + (a.abwehr || z.gegen) : text(E.SEITEN, z.seite), abwehr].filter(Boolean).join(', ') };
  }
  function oeffneEintrag(a) {
    if (a.zusatz) return oeffneFenster(a.zusatz.ereignis, a.gruppe);
    /* Einträge der bisherigen Erfassung: der bisherige Dialog, damit nichts umgedeutet wird */
    window.Spielansicht.bearbeite(spiel, a.id, zeichne);
  }
  function zeile(a) {
    const b = beschreibe(a), f = fehlt(a);
    return el('button', { type: 'button', class: 'n-zeile t-' + b.team, click: () => oeffneEintrag(a) },
      el('time', {}, L.zeitText(a.zeit)),
      el('em', {}, b.team === 'vfv' ? 'VfV' : 'GEG'),
      el('span', {}, b.text),
      f.length ? el('i', {}, 'fehlt: ' + f.join(', ')) : null);
  }

  /* ---------- Rechts oben: Analyse ---------- */
  const prozent = (a, b) => b ? Math.round(100 * a / b) + ' %' : '–';
  function uebersicht() {
    const heim = spiel.heim !== false ? 'vfv' : 'gegner', gast = anders(heim);
    const w = { vfv: E.werte(spiel, 'vfv'), gegner: E.werte(spiel, 'gegner') };
    /* Wert als [Anzahl, von] */
    const quote = p => !p ? { text: 'nicht erfasst', anteil: 0, klein: '' } : { text: prozent(p[0], p[1]), anteil: p[1] ? p[0] / p[1] : 0, klein: p[0] + ' von ' + p[1] };
    const phase = p => {
      const q = quote(p && [p.tore, p.angriffe]);
      if (p && p.ohne) q.klein += ', ' + p.ohne + ' ohne Angabe';
      return q;
    };
    const zahl = p => !p ? quote(null) : { text: String(p[0]), anteil: p[1] ? p[0] / p[1] : 0, klein: 'in ' + p[1] + ' Angriffen' };
    const zeilen = [['Wurfquote', x => quote(x.wurf)], ['Tore pro Angriff', x => quote(x.angriff)], ['Positionsangriff', x => phase(x.position)],
      ['Tempospiel', x => phase(x.tempo)], ['Ballverluste', x => zahl(x.verluste)], ['Torwartquote', x => quote(x.torwart)]];
    const balken = (q, team) => el('div', { class: 'n-balken t-' + team }, el('i', { style: 'width:' + Math.round(100 * q.anteil) + '%' }));
    const wert = q => el('div', { class: 'n-wert' }, el('b', {}, q.text), el('small', {}, q.klein));
    const besitz = E.ballbesitz(spiel, Date.now()).sek, ganz = besitz.vfv + besitz.gegner;
    /* Früher erfasste Spiele kennen Fehlwürfe und Verluste des Gegners nicht */
    const alt = E.hatAlte(spiel);
    zeilen.unshift(['Ballbesitz', x => { if (alt) return quote(null); const t = x === w.vfv ? besitz.vfv : besitz.gegner; return { text: prozent(t, ganz), anteil: ganz ? t / ganz : 0, klein: L.zeitText(Math.floor(t)) }; }]);
    return [el('div', { class: 'n-vergleich kopf' }, el('strong', { class: 't-' + heim }, teamName(heim)), el('span', {}), el('strong', { class: 't-' + gast }, teamName(gast))),
      ...zeilen.map(([titel, f]) => {
        const a = f(w[heim]), b = f(w[gast]);
        return el('div', { class: 'n-vergleich' }, wert(a), el('div', {}, el('h4', {}, titel), el('div', { class: 'n-zwei' }, balken(a, heim), balken(b, gast))), wert(b));
      })];
  }
  const teamWahl = () => el('div', { class: 'n-wahl' }, ['vfv', 'gegner'].map(t =>
    knopf(teamName(t), () => { ui.analyseTeam = t; zeichne(); }, { class: ui.analyseTeam === t ? 'gewaehlt' : '' })));
  const tabelle = (kopf, zeilen) => el('table', {}, el('thead', {}, el('tr', {}, kopf.map(k => el('th', {}, k)))), el('tbody', {}, zeilen.map(z => el('tr', {}, z.map(x => el('td', {}, String(x)))))));
  function zonen() {
    const team = ui.analyseTeam, wuerfe = E.wuerfeVon(spiel, team).map(a => Object.assign({ tor: E.istTor(a), zone: a.zone, platz: (a.zusatz || {}).platzierung || 0 }, E.wurfVon(a)));
    const feld = liste => liste.length ? liste.filter(x => x.tor).length + '/' + liste.length : '–';
    const zeilen = E.WURFARTEN.map(([k, name]) => [name, ...E.SEITEN.map(([s]) => feld(wuerfe.filter(x => x.wurfart === k && x.seite === s))), feld(wuerfe.filter(x => x.wurfart === k && !x.seite))]);
    const gegenstoss = E.wuerfeVon(spiel, team).filter(a => a.zone === 'GS');
    const ohne = wuerfe.filter(x => !x.wurfart && x.zone !== 'GS');
    const imTor = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => el('span', {}, feld(wuerfe.filter(x => x.platz === i))));
    return [teamWahl(), el('p', {}, 'Tore / Würfe. Seite aus Sicht der Angreifer.'), tabelle(['Wurfart', 'Links', 'Mitte', 'Rechts', 'ohne Seite'], zeilen),
      gegenstoss.length ? el('p', {}, 'Gegenstoß: ' + gegenstoss.filter(E.istTor).length + '/' + gegenstoss.length) : null,
      ohne.length ? el('p', {}, 'Ohne Wurfzone: ' + feld(ohne)) : null,
      /* Die Platzierung im Tor gibt es nur noch bei früher erfassten Würfen */
      wuerfe.some(x => x.platz) ? [el('h3', {}, 'Ins Tor (Wurfplatzierung)'), el('div', { class: 'n-platzbild' }, imTor),
        el('p', {}, wuerfe.filter(x => !x.platz).length + ' Würfe ohne Angabe zur Platzierung.')] : null].flat();
  }
  function details() {
    const team = ui.analyseTeam;
    if (team === 'gegner') {
      const nummern = nachNr(spiel.gegnerkader).map(g => {
        const e = spiel.aktionen.filter(a => a.gegnerId === g.id || (a.zusatz && !a.zusatz.neben && a.zusatz.team === 'gegner' && a.zusatz.wer === g.id));
        const w = e.filter(a => ['g', 's', 'h', 'q', 'f', 'v'].includes(a.aktion));
        const strafen = spiel.aktionen.filter(a => a.aktion === 'z' && a.gegnerId === g.id).length;
        return e.length ? [g.nr, w.filter(E.istTor).length + '/' + w.length, strafen] : null;
      }).filter(Boolean);
      return [teamWahl(), nummern.length ? tabelle(['Nr.', 'Tore/Würfe', '2 Min'], nummern) : el('p', {}, 'Noch keine Angaben zu Gegnernummern.')];
    }
    const zeiten = Z.sekunden(spiel, Date.now()), spieler = window.Auswertung.spielerwerte(spiel);
    const halter = window.Auswertung.torhueter(spiel).filter(t => t.spieler);
    return [teamWahl(), tabelle(['Nr.', 'Name', 'Tore', 'Assist', 'Verlust', '2 Min', 'Zeit'],
      spieler.map(x => [x.spieler.nr, kurz(x.spieler), x.tore + '/' + (x.tore + x.fehl), x.assists, x.tf + x.pf, x.zweiMin, Z.aktiv(spiel) ? L.zeitText(Math.floor(zeiten[x.spieler.id] || 0)) : '–'])),
      el('h3', {}, 'Torwart'), halter.length ? tabelle(['Nr.', 'Gehalten', 'Gegentore', 'Quote'], halter.map(t => [t.spieler.nr, t.gehalten, t.tore, t.quote])) : el('p', {}, 'Noch keine Würfe aufs Tor.')];
  }
  function aufstellung() {
    const z = Z.zustand(spiel, Date.now()), zeiten = Z.sekunden(spiel, Date.now());
    const gruppe = (titel, liste) => [el('h3', {}, titel), el('p', {}, liste.length ? liste.map(p => p.nr + ' ' + kurz(p) + ' (' + L.zeitText(Math.floor(zeiten[p.id] || 0)) + ')').join(', ') : 'niemand')];
    const alle = nachNr(spiel.spieler), sperre = p => z.gesperrt.has(p.id) || z.strafe.has(p.id);
    return [el('div', { class: 'n-wahl' },
      knopf(ui.tausch === null ? 'Plätze tauschen' : 'Zwei Plätze antippen', () => { ui.tausch = ui.tausch === null ? '' : null; ui.spieler = ui.platz = ''; zeichne(); }, { class: ui.tausch === null ? '' : 'gewaehlt' }),
      knopf('Gewählten auf die Bank', aufDieBank),
      knopf('Wechsel korrigieren', () => window.Spielansicht.wechselListe(spiel, zeichne))),
      gruppe('Auf dem Feld', alle.filter(p => z.feld.includes(p.id))), gruppe('Bank', alle.filter(p => !z.feld.includes(p.id) && !sperre(p))), gruppe('Gesperrt', alle.filter(sperre))];
  }

  function zeichneBereich() {
    const inhalt = $('n-inhalt'), oben = inhalt.scrollTop;
    let teile;
    if (ui.reiter === 'ereignisse') {
      const liste = spiel.aktionen.filter(a => !(a.zusatz && a.zusatz.neben)).sort((a, b) => b.halbzeit - a.halbzeit || b.zeit - a.zeit || (b.folge || 0) - (a.folge || 0));
      teile = liste.length ? liste.map(zeile) : [el('p', {}, 'Noch keine Ereignisse.')];
    } else if (ui.reiter === 'aufstellung') teile = aufstellung();
    else teile = [el('div', { class: 'n-wahl' }, [['uebersicht', 'Übersicht'], ['zonen', 'Zonen'], ['details', 'Details']].map(([k, t]) =>
      knopf(t, () => { ui.analyse = k; zeichne(); }, { class: ui.analyse === k ? 'gewaehlt' : '' }))),
      ({ uebersicht, zonen, details })[ui.analyse]()];
    inhalt.replaceChildren(...teile.flat(Infinity).filter(Boolean));
    inhalt.scrollTop = oben;
    $('n-reiter').replaceChildren(...[['ereignisse', 'Ereignisse'], ['analyse', 'Analyse'], ['aufstellung', 'Aufstellung']].map(([k, t]) =>
      knopf(t, () => { ui.reiter = k; ui.zu = false; ui.tausch = null; zeichne(); }, { class: ui.reiter === k && !ui.zu ? 'gewaehlt' : '' })),
      el('button', { type: 'button', class: 'n-klapp', title: ui.zu ? 'Bereich ausklappen' : 'Bereich einklappen', click: () => { ui.zu = !ui.zu; zeichne(); } }, symbol(ui.zu ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6')));
    $('neu').classList.toggle('eingeklappt', ui.zu);
  }
  function aktionsKnoepfe() {
    const k = (name, beim, klasse) => knopf(name, beim, { class: klasse });
    const f = art => () => oeffneFenster(art, '');
    const karte = (name, art) => k(name, () => oeffneFenster('karte', '', { art }), 'n-' + art);
    $('n-knoepfe').replaceChildren(
      el('div', { class: 'n-gross' }, k('Tor', f('tor'), 'n-tor'), k('Parade', f('parade')), k('Fehlwurf', f('fehlwurf')), k('Ballverlust', f('ballverlust')), k('7m', f('freiwurf'))),
      el('div', { class: 'n-klein' }, k('2 Minuten', f('zweimin')), karte('Gelbe Karte', 'gelb'), karte('Rote Karte', 'rot'), k('Auszeit', f('auszeit')), k('Halbzeit / Ende', halbzeit)));
    $('n-knoepfe').prepend(el('button', { type: 'button', id: 'n-ball', click: wechsleBallbesitz }));
  }

  /* ---------- Ballbesitz ----------
     Nach jedem abgeschlossenen Angriff hat die andere Mannschaft den Ball. Ein Tipp stellt das um;
     das gilt, bis der nächste Angriff gespeichert wird (Rückgängig stellt es wieder her). */
  const ballbesitz = () => E.ballbesitz(spiel, Date.now()).team;
  function wechsleBallbesitz() {
    E.wechsleBallbesitz(spiel, Date.now());
    speichern();
    /* Ein noch angetippter Spieler soll den Ballbesitz nicht überstimmen */
    ui.spieler = ui.platz = '';
    zeichne();
  }
  function zeichneBallbesitz() {
    const team = ballbesitz(), b = $('n-ball');
    b.className = 't-' + team;
    b.title = 'Antippen: Ballbesitz wechseln';
    b.replaceChildren(el('span', {}, 'Ball: ' + teamName(team)), el('small', {}, 'Antippen zum Wechseln'));
  }

  /* ---------- Halbzeit und Ende: nur bestätigen ---------- */
  function halbzeit() {
    const angetippt = Date.now(), hz = spiel.uhr.halbzeit;
    const fertig = () => { zu(); geaendert(); };
    const ja = (name, tun) => knopf(name, () => { tun(); fertig(); }, { class: 'gruen' });
    let titel, satz, knoepfe;
    if (hz === 1) {
      const sek = L.sekunde(spiel, angetippt);
      titel = '1. Halbzeit beenden?';
      satz = 'Halbzeitstand ' + L.stand(spiel, 1).join(' : ') + ' (VfV : Gegner). Die Uhr springt auf ' + L.zeitText(spiel.halbzeitSekunden) + ' und wartet auf Start.'
        + (sek < spiel.halbzeitSekunden ? ' Achtung: Die Uhr steht erst bei ' + L.zeitText(sek) + '. Nur diese Zeit zählt als gespielt.' : '');
      knoepfe = [ja('Beenden', () => L.beendeHalbzeit(spiel, angetippt))];
    } else if (!spiel.beendet) {
      titel = 'Spiel beenden?';
      satz = 'Endstand ' + L.stand(spiel).join(' : ') + ' (VfV : Gegner). Die Uhr hält an.';
      knoepfe = [knopf('Zurück zur 1. Halbzeit', () => { L.zurueckZurErsten(spiel, Date.now()); fertig(); }),
        ja('Spiel beenden', () => { L.pause(spiel, angetippt); spiel.beendet = true; })];
    } else {
      titel = 'Spiel ist beendet';
      satz = 'Wieder öffnen, falls noch etwas gespielt wird.';
      knoepfe = [ja('Wieder öffnen', () => { delete spiel.beendet; })];
    }
    dialog(titel, el('p', {}, satz), el('div', { class: 'reihe' }, abbrechen(), knoepfe));
  }

  function zeichne() {
    zeichneTafel(); zeichneTeam(); zeichneBereich(); zeichneBallbesitz();
    $('n-rueck').disabled = !spiel.verlauf.length;
    ui.bild = abbildung();
  }
  const abbildung = () => { const z = Z.zustand(spiel, Date.now()); return [z.erlaubt, ...z.strafe.keys(), '|', ...z.feld, L.strafen(spiel, Date.now()).length].join(); };

  function rueckgaengig() {
    const r = L.rueckgaengig(spiel);
    if (!r) return;
    ui.spieler = ui.platz = '';
    melde('Rückgängig: ' + (r.aktion ? E.benenne(r.aktion) : 'Wechsel'));
    geaendert();
  }

  /* ---------- Ereignisfenster ---------- */
  const WURF = ['tor', 'parade', 'fehlwurf'];
  /* Reiter über den Spielern. Welche es gibt, hängt von Ereignis und Mannschaft ab. */
  function reiter(w) {
    const gegner = w.team === 'gegner';
    switch (w.ereignis) {
      case 'tor': return gegner ? ['wer'] : ['wer', 'assist'];
      case 'parade': case 'fehlwurf': case 'karte': return ['wer'];
      case 'ballverlust': return gegner ? ['abwehr', 'wer'] : ['wer'];
      case 'freiwurf': return gegner ? ['abwehr', 'wer'] : ['wer'];
      case 'zweimin': return ['wer', 'geholt'];
      default: return [];
    }
  }
  function reiterName(w, r) {
    if (r === 'wer') return { tor: 'Schütze', parade: 'Schütze', fehlwurf: 'Schütze', freiwurf: 'Gefoult', ballverlust: 'Verlierer', zweimin: 'Bestraft' }[w.ereignis] || 'Spieler';
    return { assist: 'Assist', abwehr: 'Abwehr', geholt: 'Geholt' }[r];
  }
  /* Wessen Kader ein Reiter zeigt: Angreifer oder Verteidiger */
  const kaderVon = (w, r) => r === 'wer' || r === 'assist' ? w.team : anders(w.team);
  /* Nach dem Torschützen kommt gleich der Assist */
  const assistDran = w => w.ereignis === 'tor' && w.team === 'vfv' && w.wurfart !== '7m' && !!w.wer;

  function vorschlag(art) {
    const angreifer = ballbesitz();
    const p = ui.spieler ? spielerVon(ui.spieler) : null;
    if (art === 'auszeit') return { team: angreifer };
    /* Strafen trifft meistens die Abwehr, also die Mannschaft ohne Ball */
    if (art === 'zweimin' || art === 'strafkarte') return p ? { team: 'vfv', wer: p.id } : { team: anders(angreifer) };
    if (art === 'karte') return p ? { team: 'vfv', wer: p.id } : { team: angreifer };
    /* Ein ausgewählter Torwart bei einem Wurf heißt: Der Gegner wirft auf ihn */
    if (p && p.pos === 'TW' && ['tor', 'parade', 'fehlwurf'].includes(art)) return { team: 'gegner', torwart: p.id, torwartGewaehlt: true };
    return p ? { team: 'vfv', wer: p.id } : { team: angreifer };
  }

  const istStrafkarte = art => art === 'gelb' || art === 'rot';
  function oeffneFenster(art, id, vor) {
    const angetippt = Date.now();
    let w = id ? E.lese(spiel, id) : null;
    if (id && !w) return;
    if (!w) {
      w = Object.assign({}, E.LEER, {
        id: '', ereignis: art, zeit: L.sekunde(spiel, angetippt), halbzeit: spiel.uhr.halbzeit,
        phase: '',
        art: art === 'karte' ? 'e1' : '', entscheidung: art === 'freiwurf' ? '7m' : ''
      }, vorschlag(vor && ['gelb', 'rot'].includes(vor.art) ? 'strafkarte' : art), vor);
    }
    ui.fenster = { w, rolle: (!id && assistDran(w) ? 'assist' : reiter(w)[0]) || '', angetippt, anfang: JSON.stringify(w) };
    zeichneFenster();
    $('n-fenster').hidden = false;
  }
  function schliesseFenster() { ui.fenster = null; $('n-fenster').hidden = true; $('n-fenster').replaceChildren(); }

  function waehleTeam(team) {
    const w = ui.fenster.w;
    if (w.team === team) return;
    const p = ui.spieler ? spielerVon(ui.spieler) : null;
    Object.assign(w, { team, bank: false, wer: '', assist: '', torwart: '', torwartGewaehlt: false, abwehr: '', geholt: '' });
    if (p && team === 'vfv') w.wer = p.id;
    if (p && team === 'gegner') {
      /* Der ausgewählte eigene Spieler verteidigt dann */
      if (p.pos === 'TW' && ['tor', 'parade', 'fehlwurf'].includes(w.ereignis)) Object.assign(w, { torwart: p.id, torwartGewaehlt: true });
      else if (['ballverlust', 'freiwurf', 'tor', 'parade', 'fehlwurf'].includes(w.ereignis)) w.abwehr = p.id;
      else if (w.ereignis === 'zweimin') w.geholt = p.id;
    }
    ui.fenster.rolle = (assistDran(w) ? 'assist' : reiter(w)[0]) || '';
    zeichneFenster();
  }

  const nummerVon = (id, team) => { const p = team === 'vfv' ? spielerVon(id) : gegnerVon(id); return p ? String(p.nr) : ''; };

  function spielerWahl(w, rolle) {
    const team = kaderVon(w, rolle), jetzt = w[rolle];
    const setze = id => {
      const neu = w[rolle] === id ? '' : id;
      w[rolle] = neu;
      if (neu && rolle === 'wer') w.bank = false;
      if (neu && rolle === 'wer' && w.assist === neu) w.assist = '';
      if (neu && rolle === 'wer' && assistDran(w)) ui.fenster.rolle = 'assist';
      zeichneFenster();
    };
    /* 2 Minuten und Karten können auch den Trainer oder die Bank treffen */
    const bank = rolle === 'wer' && (w.ereignis === 'zweimin' || (w.ereignis === 'karte' && istStrafkarte(w.art)))
      ? [knopf('Trainer / Bank', () => { w.bank = !w.bank; if (w.bank) w.wer = ''; zeichneFenster(); }, { class: 'n-bank' + (w.bank ? ' gewaehlt' : '') })] : [];
    if (team === 'vfv') {
      const z = Z.zustand(spiel, Date.now());
      return bank.concat(nachNr(spiel.spieler).sort((a, b) => z.feld.includes(b.id) - z.feld.includes(a.id)).map(p =>
        el('button', { type: 'button', class: (z.feld.includes(p.id) ? 'feld' : 'bank') + (jetzt === p.id ? ' gewaehlt' : ''), disabled: rolle === 'assist' && w.wer === p.id, click: () => setze(p.id) }, el('b', {}, String(p.nr)), el('span', {}, kurz(p)))));
    }
    return bank.concat(nachNr(spiel.gegnerkader).map(g => el('button', { type: 'button', class: jetzt === g.id ? 'gewaehlt' : '', click: () => setze(g.id) }, el('b', {}, String(g.nr)))))
      .concat(knopf('+ Nr.', () => neueNummer(setze), { class: 'n-neu' }));
  }

  /* Wurfzone antippen: daraus folgen Wurfart, Seite und ob es ein Gegenstoß war */
  const ZONE = { LA: ['aussen', 'links'], RA: ['aussen', 'rechts'], KM: ['kreis', ''], RL: ['rueckraum', 'links'], RM: ['rueckraum', 'mitte'], RR: ['rueckraum', 'rechts'], DL: ['durchbruch', 'links'], DR: ['durchbruch', 'rechts'] };
  const zoneVon = w => E.zoneVon(w.wurfart, w.seite, w.phase);
  const GEGEN = { ML: 'Mitte links', HL: 'Halb links', AL: 'Außen links', VM: 'Vorne Mitte', AR: 'Außen rechts', HR: 'Halb rechts', MR: 'Mitte rechts' };
  function wurfWahl(w, neu) {
    const setze = werte => { Object.assign(w, werte); neu(); };
    const tippe = c => {
      if (zoneVon(w) === c) return setze({ wurfart: '', seite: '', phase: '', gegen: '' });
      if (c === 'GS') return setze({ wurfart: '', seite: '', phase: 'welle1', gegen: '' });
      setze({ wurfart: ZONE[c][0], seite: ZONE[c][1], phase: 'position', gegen: '' });
    };
    /* Neben dem Feld: die Abwehrposition, gegen die bei DL oder DR durchgebrochen wurde. Ein Tipp wählt die Zone gleich mit. */
    const spalte = zone => el('div', { class: 'n-gegen' }, el('p', {}, zone + ' gegen'), L.ABWEHR[zone].map(k => {
      const an = zoneVon(w) === zone && w.gegen === k;
      return el('button', { type: 'button', class: an ? 'gewaehlt' : '', click: () => setze(an ? { gegen: '' } : { wurfart: ZONE[zone][0], seite: ZONE[zone][1], phase: 'position', gegen: k }) },
        el('b', {}, k), el('small', {}, GEGEN[k]));
    }));
    const sieben = w.wurfart === '7m';
    return el('div', { class: 'n-zonen' }, spalte('DL'), window.Spielansicht.zonenfeld(zoneVon(w), true, tippe), spalte('DR'),
      knopf('7m', () => setze(sieben ? { wurfart: '' } : { wurfart: '7m', seite: '', phase: '', gegen: '' }), { class: 'n-sieben' + (sieben ? ' gewaehlt' : '') }));
  }

  function zeichneFenster() {
    const { w } = ui.fenster, alle = reiter(w);
    if (alle.length && !alle.includes(ui.fenster.rolle)) ui.fenster.rolle = alle[0];
    const rolle = ui.fenster.rolle;
    const neu = () => zeichneFenster();
    const setzeWert = (k, wert, leerbar) => { w[k] = leerbar && w[k] === wert ? '' : wert; neu(); };
    const knoepfe = (liste, schluessel, leerbar) => liste.map(([wert, name]) =>
      knopf(name, () => setzeWert(schluessel, wert, leerbar), { class: w[schluessel] === wert ? 'gewaehlt' : '' }));
    const zeileAus = (klasse, ...kinder) => el('div', { class: 'n-wahl ' + klasse }, kinder);

    const oben = [];
    if (alle.length > 1) oben.push(zeileAus('n-rollen', alle.map(r => {
      const klein = r === 'wer' && w.bank ? 'Bank' : nummerVon(w[r], kaderVon(w, r)) || '–';
      return el('button', { type: 'button', class: rolle === r ? 'gewaehlt' : '', click: () => { ui.fenster.rolle = r; neu(); } }, reiterName(w, r), el('small', {}, klein));
    })));
    else if (alle.length) oben.push(el('h3', {}, reiterName(w, alle[0])));
    if (rolle) {
      const liste = spielerWahl(w, rolle);
      oben.push(el('div', { class: 'n-spielerwahl' + (liste.length > 15 ? ' sechs' : '') }, liste));
    }

    const wurf = () => [el('h3', {}, 'Wurfzone (aus Sicht der Angreifer)'), wurfWahl(w, neu)];
    const teile = {
      tor: wurf, parade: wurf, fehlwurf: wurf,
      ballverlust: () => [el('h3', {}, 'Art'), zeileAus('n-fuenf', knoepfe(E.ARTEN, 'art', true)),
        el('h3', {}, 'Feldposition (aus Sicht der Angreifer)'), zeileAus('', knoepfe(E.SEITEN, 'seite', true))],
      freiwurf: () => [],
      zweimin: () => [el('h3', {}, 'Dauer'), zeileAus('', knoepfe([[2, '2 Minuten'], [4, '2 + 2 Minuten']], 'dauer')),
        el('p', {}, '„Geholt“: Wer die Strafe herausgeholt hat.')],
      auszeit: () => [el('p', {}, 'Die Uhr stoppt beim Speichern auf den Zeitpunkt, an dem du „Auszeit“ angetippt hast.')],
      karte: () => [el('div', { class: 'n-karten' }, knoepfe(E.KARTEN.filter(k => istStrafkarte(k[0]) === istStrafkarte(w.art)), 'art'))]
    };
    /* Karten, 1:1 und Block: zuerst die Art, dann der Spieler */
    const mitte = teile[w.ereignis]();
    const felder = w.ereignis === 'karte' ? mitte.concat(oben) : oben.concat(mitte);

    const um = d => knopf(d > 0 ? '+' : '−', () => {
      w.zeit = Math.min(w.halbzeit * spiel.halbzeitSekunden, Math.max((w.halbzeit - 1) * spiel.halbzeitSekunden, w.zeit + d));
      neu();
    }, { title: d > 0 ? 'Eine Sekunde später' : 'Eine Sekunde früher' });
    const box = $('n-fenster'), altInhalt = box.querySelector('.n-felder'), scroll = altInhalt ? altInhalt.scrollTop : 0;
    const name = w.ereignis === 'karte' ? (istStrafkarte(w.art) ? 'Bestrafung' : '1:1 und Block') : w.ereignis === 'zweimin' && w.dauer === 4 ? '2 + 2 Minuten' : w.ereignis === 'freiwurf' && w.entscheidung !== '7m' ? 'Freiwurf' : E.NAMEN[w.ereignis];
    const kasten = el('div', { class: 'n-blatt t-' + w.team, role: 'dialog', 'aria-label': name },
      el('div', { class: 'n-titel' }, el('h2', {}, w.id ? name + ' ändern' : name),
        knopf('✕', verwerfen, { title: 'Ohne Speichern schließen', class: 'n-zu' })),
      el('div', { class: 'n-wahl n-teams' }, (spiel.heim !== false ? ['vfv', 'gegner'] : ['gegner', 'vfv']).map(t =>
        knopf((w.team === t ? '✓ ' : '') + teamName(t), () => waehleTeam(t), { class: 't-' + t + (w.team === t ? ' an' : '') }))),
      el('div', { class: 'n-felder' }, felder),
      el('div', { class: 'n-fuss' },
        el('div', { class: 'n-zeit' }, um(-1), el('b', {}, L.zeitText(w.zeit)), um(1)),
        w.id ? knopf('Löschen', () => { E.loesche(spiel, w.id, Date.now()); schliesseFenster(); melde('Gelöscht. Mit „Rückgängig“ holst du es zurück.'); geaendert(); }, { class: 'n-loeschen' }) : null,
        knopf('Speichern · ' + teamName(w.team), speichereFenster, { class: 'n-speichern' })));
    const schleier = el('div', { class: 'n-schleier', click: () => { if (JSON.stringify(ui.fenster.w) === ui.fenster.anfang) verwerfen(); } });
    box.replaceChildren(schleier, kasten);
    box.querySelector('.n-felder').scrollTop = scroll;
  }
  function verwerfen() { schliesseFenster(); zeichne(); }

  function speichereFenster() {
    const { w, angetippt } = ui.fenster;
    /* Auszeit: Die Uhr hält rückwirkend beim Antippen an */
    if (w.ereignis === 'auszeit' && !w.id && spiel.uhr.laeuftSeit !== null && spiel.uhr.laeuftSeit <= angetippt) L.pause(spiel, angetippt);
    const a = E.speichere(spiel, w, Date.now());
    ui.spieler = ui.platz = '';
    schliesseFenster();
    geaendert();
    const danach = Z.zustand(spiel, Date.now());
    if (w.bank && w.team === 'vfv' && danach.frei < 0) melde('Bankstrafe: Ein Spieler muss vom Feld. Spieler antippen, dann unter Aufstellung auf die Bank.', true);
    if (a.aktion === 'Z' && a.spielerId && L.zeitstrafen(spiel, a.spielerId) >= 3) melde('Achtung: 3. Zeitstrafe für Nr. ' + spielerVon(a.spielerId).nr + ' – gesperrt!', true);
  }

  function neueNummer(setze) {
    let eingabe = '';
    const anzeige = el('div', { class: 'gross' }, '–');
    const tippe = v => { eingabe = v.slice(0, 2); anzeige.textContent = eingabe || '–'; };
    const taste = z => knopf(z, () => tippe(eingabe + z));
    dialog('Neue Gegnernummer', anzeige,
      el('div', { class: 'ziffern' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(taste), knopf('⌫', () => tippe(eingabe.slice(0, -1))), taste('0'),
        knopf('OK', () => {
          if (!eingabe) return;
          const n = Number(eingabe);
          let g = spiel.gegnerkader.find(x => x.nr === n);
          if (!g) { g = { id: L.neueId(), nr: n, name: '', pos: '' }; spiel.gegnerkader.push(g); speichern(); }
          zu(); setze(g.id);
        }, { class: 'gruen' })),
      abbrechen());
  }

  /* ---------- Dialoge ---------- */
  function uhrDialog() {
    const box = el('div', { class: 'liste' });
    let min, sek;
    const feld = (titel, wert, max) => { const i = el('input', { type: 'number', inputMode: 'numeric', min: 0, max, value: wert }); return [i, el('label', {}, titel, i)]; };
    const fuelle = () => {
      const t = L.sekunde(spiel, Date.now()), m = feld('Minute', Math.floor(t / 60), 119), s = feld('Sekunde', t % 60, 59);
      min = m[0]; sek = s[0]; box.replaceChildren(m[1], s[1]);
    };
    const um = d => knopf((d > 0 ? '+' : '−') + Math.abs(d) + ' s', () => { L.stelleUhr(spiel, L.sekunde(spiel, Date.now()) + d, Date.now()); fuelle(); geaendert(); });
    fuelle();
    dialog('Uhr stellen', box,
      knopf('Eingetippte Zeit übernehmen', () => {
        const t = Math.floor(Number(min.value) || 0) * 60 + Math.floor(Number(sek.value) || 0);
        const von = (spiel.uhr.halbzeit - 1) * spiel.halbzeitSekunden, bis = spiel.uhr.halbzeit * spiel.halbzeitSekunden;
        if (t < von || t > bis) return melde('Die Zeit muss zwischen ' + L.zeitText(von) + ' und ' + L.zeitText(bis) + ' liegen.', true);
        L.stelleUhr(spiel, t, Date.now()); zu(); geaendert();
      }, { class: 'gruen' }),
      el('div', { class: 'reihe' }, um(-60), um(-10), um(-1), um(1), um(10), um(60)),
      knopf('Schließen', zu));
  }
  function menueDialog() {
    const gehe = (ziel, behalten = true) => () => { zu(); schliesse(behalten); ziel(spiel); };
    dialog('Menü',
      el('div', { class: 'zwei' },
        knopf('Zusatzangaben exportieren: ' + (spiel.zusatzExport ? 'AN' : 'AUS'), () => { spiel.zusatzExport = !spiel.zusatzExport; speichern(); menueDialog(); }, { class: spiel.zusatzExport ? 'gruen' : '' }),
        knopf('Zur bisherigen Ansicht', () => { zu(); spiel.ansicht = ''; speichern(); schliesse(true); window.Spielansicht.oeffne(spiel); }),
        knopf('Spielzeiten', gehe(s => window.Seiten.spielzeiten(s))),
        knopf('1:1 oder Ball geblockt erfassen', () => { zu(); oeffneFenster('karte', '', { team: 'vfv' }); }),
        knopf('Auswertung, Wurfbild, Verlauf', gehe(s => window.Seiten.auswertung(s, true))),
        knopf('Zwischensicherung speichern', () => { zu(); window.Seiten.sichere(spiel); }, { class: 'gruen' }),
        knopf('Statistik für den Planer exportieren', () => { zu(); window.Seiten.exportiere(spiel); }),
        knopf('Spiel-Einstellungen', gehe(s => window.Seiten.einrichten(s))),
        knopf('Zur Startseite', gehe(() => window.Seiten.start(), false))),
      abbrechen('Schließen'));
  }

  /* ---------- Öffnen, Schließen, Takt ---------- */
  let sperre = null;
  const aktiv = () => document.body.classList.contains('im-neu');
  async function wachHalten() {
    if (!spiel || !aktiv() || !('wakeLock' in navigator) || document.visibilityState !== 'visible' || (sperre && !sperre.released)) return;
    try { sperre = await navigator.wakeLock.request('screen'); } catch (e) { /* nicht unterstützt oder abgelehnt */ }
  }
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
      if (z.aktiv && z.frei > 0 && (Z.sperren(spiel).length || Z.bankstrafen(spiel).length)) melde('Wieder vollzählig: Wer kommt rein?', true);
      zeichne();
    } else zeichneZeiten();
  }, 250);

  function oeffne(neuesSpiel) {
    spiel = L.vervollstaendige(neuesSpiel);
    Object.assign(ui, { spieler: '', platz: '', tausch: null, reiter: 'ereignisse', zu: false, fenster: null });
    document.body.classList.remove('im-spiel');
    document.body.classList.add('im-neu');
    try { localStorage.setItem(L.AKTIV, spiel.id); } catch (e) { /* Speichern meldet den Fehler */ }
    Z.gleicheAb(spiel, Date.now());
    geruest();
    aktionsKnoepfe();
    zeichne();
    speichern();
    wachHalten();
  }
  function schliesse(behalten) {
    schliesseFenster();
    document.body.classList.remove('im-neu');
    if (!behalten) localStorage.removeItem(L.AKTIV);
    if (sperre) sperre.release().catch(() => {});
    sperre = null;
  }
  window.NeueAnsicht = { oeffne };
})();
