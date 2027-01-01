/* Auswertung: alles wird aus den Aktionen berechnet. */
(function (root) {
  'use strict';
  const L = root.Logik;
  const quote = (teil, ganz) => ganz ? Math.round(100 * teil / ganz) + ' %' : '–';
  const zaehle = (liste, ...arten) => liste.filter(a => arten.includes(a.aktion)).length;

  function spielerwerte(s) {
    return [...s.spieler].sort((a, b) => a.nr - b.nr).map(p => {
      const e = s.aktionen.filter(a => a.spielerId === p.id);
      const n = (...k) => zaehle(e, ...k);
      const tore = n('T', 'S'), fehl = n('F', 'V');
      return {
        spieler: p, tore, fehl, quote: quote(tore, tore + fehl), siebenTore: n('S'), siebenWuerfe: n('S', 'V'),
        assists: n('as') + s.aktionen.filter(a => a.aktion === 'T' && a.assistId === p.id).length,
        tf: n('R'), pf: n('pf'), zweiMin: n('Z'), gelb: n('G'), rot: n('K'),
        h7: n('h7'), e1: n('e1'), h2: n('h2'), st: n('st'), tp: n('tp'), bl: n('bl'), m7: n('m7'), v1: n('v1')
      };
    });
  }

  function torhueter(s) {
    const ids = [...new Set(s.aktionen.filter(a => L.felder(a.aktion).torwart).map(a => a.torwartId))];
    return ids.map(id => {
      const e = s.aktionen.filter(a => a.torwartId === id);
      const gehalten = zaehle(e, 'h', 'q'), tore = zaehle(e, 'g', 's');
      return {
        spieler: s.spieler.find(p => p.id === id) || null, gehalten, tore, quote: quote(gehalten, gehalten + tore),
        sieben: zaehle(e, 'q') + ' von ' + zaehle(e, 'q', 's')
      };
    });
  }

  /* Wurfbild je Zone. wer: 'vfv' oder 'gegner'. */
  function wurfbild(s, wer) {
    const [tor, alle] = wer === 'vfv' ? ['T', ['T', 'F']] : ['g', ['g', 'h', 'f']];
    const wuerfe = s.aktionen.filter(a => alle.includes(a.aktion));
    const zonen = {};
    L.ZONEN.forEach(z => {
      const e = wuerfe.filter(a => a.zone === z);
      const tore = zaehle(e, tor);
      zonen[z] = { tore, wuerfe: e.length, quote: quote(tore, e.length), abwehr: {} };
      e.filter(a => a.abwehr).forEach(a => { zonen[z].abwehr[a.abwehr] = (zonen[z].abwehr[a.abwehr] || 0) + 1; });
    });
    const ohne = wuerfe.filter(a => !a.zone);
    const sieben = wer === 'vfv' ? [zaehle(s.aktionen, 'S'), zaehle(s.aktionen, 'S', 'V')] : [zaehle(s.aktionen, 's'), zaehle(s.aktionen, 's', 'q', 'v')];
    return { zonen, ohneZone: { tore: zaehle(ohne, tor), wuerfe: ohne.length }, sieben: { tore: sieben[0], wuerfe: sieben[1] } };
  }

  function gegenspieler(s) {
    const tore = s.aktionen.filter(a => a.aktion === 'g' || a.aktion === 's');
    const je = new Map();
    tore.forEach(a => {
      const e = je.get(a.gegnerId) || { tore: 0, sieben: 0 };
      e.tore++; if (a.aktion === 's') e.sieben++;
      je.set(a.gegnerId, e);
    });
    return [...je].map(([id, e]) => Object.assign({ gegner: s.gegnerkader.find(g => g.id === id) || null }, e))
      .sort((a, b) => (!a.gegner - !b.gegner) || b.tore - a.tore);
  }

  function spielverlauf(s) {
    let vfv = 0, geg = 0;
    return s.aktionen.filter(a => ['T', 'S', 'g', 's'].includes(a.aktion))
      .sort((a, b) => a.halbzeit - b.halbzeit || a.zeit - b.zeit)
      .map(a => {
        if (a.aktion === 'T' || a.aktion === 'S') vfv++; else geg++;
        return { aktion: a, vfv, geg };
      });
  }

  root.Auswertung = { quote, spielerwerte, torhueter, wurfbild, gegenspieler, spielverlauf };
})(typeof globalThis !== 'undefined' ? globalThis : this);
