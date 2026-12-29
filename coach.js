// Coach : compare les programmes aux études et propose des modifications chiffrées. Calcul pur, sans page ni réseau.
(function (root) {
  const C = typeof module === 'undefined' ? window.Calc : require('./calc.js').Calc;
  // Résumés relus sur PubMed. Ne rien ajouter ici sans avoir lu le résumé de l'étude.
  const ETUDES = {
    acsm: ['Currier et al., 2026', 'Position officielle de l\'American College of Sports Medicine, Med Sci Sports Exerc', '137 revues, plus de 30 000 personnes : le muscle grossit mieux à partir de 10 séries par semaine ; la force progresse mieux avec des charges lourdes (80 % du max ou plus), en début de séance, au moins 2 fois par semaine.', 41843416],
    volume: ['Pelland et al., 2026', 'Sports Medicine', '67 études, 2 058 personnes : plus de séries par semaine donne plus de muscle et de force, mais chaque série ajoutée rapporte de moins en moins. Un muscle secondaire compte pour une demi-série. La fréquence joue sur la force, presque pas sur le muscle.', 41343037],
    seance: ['Remmert et al., 2026', 'Sports Medicine', 'Au-delà d\'environ 11 séries pour un même muscle dans une seule séance, le gain de muscle supplémentaire n\'est plus détectable. Les auteurs demandent de lire ce seuil avec prudence.', 43155272],
    haut: ['Baz-Valle et al., 2022', 'Journal of Human Kinetics', 'Chez des hommes jeunes et entraînés, dépasser 20 séries par semaine ne fait pas mieux que 12 à 20 pour les quadriceps et les biceps ; pour les triceps, si.', 35291645],
    recup: ['Morán-Navarro et al., 2017', 'European Journal of Applied Physiology', '10 hommes entraînés : aller à l\'échec à chaque série ralentit la récupération, jusqu\'à 24 à 48 h après la séance.', 28965198],
    suite: ['Yang et al., 2018', 'Frontiers in Physiology', '30 hommes, 12 semaines : 3 jours d\'affilée ou 3 jours espacés donnent des progrès semblables. S\'entraîner deux jours de suite n\'est donc pas interdit, c\'est surtout ta forme du lendemain qui est en jeu.', 29967584],
    echec: ['Refalo et al., 2023', 'Sports Medicine', '15 études : aller jusqu\'à l\'échec complet ne fait pas prendre plus de muscle que s\'arrêter un peu avant.', 36334240],
    freq: ['Schoenfeld et al., 2019', 'Journal of Sports Sciences', '25 études : à nombre de séries égal, la fréquence ne change pas la prise de muscle.', 30558493],
    ordre: ['Nunes et al., 2021', 'European Journal of Sport Science', '11 études : on gagne le plus de force sur les exercices faits en début de séance. Pour le muscle, l\'ordre ne change rien.', 32077380],
    charge: ['Lopez et al., 2021', 'Med Sci Sports Exerc', '28 études, 747 personnes : près de l\'échec, léger ou lourd font grossir pareil, mais 8 répétitions ou moins développent plus la force que plus de 15.', 33433148],
    repos: ['Singer et al., 2024', 'Frontiers in Sports and Active Living', '9 études : petit avantage à se reposer plus de 60 secondes entre les séries, sans gain visible au-delà de 90 secondes.', 39205815],
    pause: ['Coleman et al., 2024', 'PeerJ', '39 personnes, 9 semaines : une semaine d\'arrêt complet n\'a pas fait prendre plus de muscle et a un peu freiné la force.', 38274324]
  };
  const SUIVIS = ['Quadriceps', 'Ischios', 'Fessiers', 'Mollets', 'Pectoraux', 'Grand dorsal', 'Haut du dos', 'Épaules', 'Biceps', 'Triceps', 'Abdos'];
  const RECUP = SUIVIS.filter(m => m !== 'Mollets' && m !== 'Abdos');
  const BAS = 10, HAUT = 20, SEANCE = 11, arr = v => Math.round(v * 10) / 10, series = x => Math.max(0, Math.round(+x.s || 0));
  const poly = e => e && (e.m1.length + (e.m2 || []).length) >= 3, nus = p => /^\s*(jour|day|j)\s*\d+\s*$/i.test(p.n);

  // Séries par muscle dans une séance (secondaire = une demi-série)
  const charge = (x, exo) => { const o = {}; for (const l of x) { const e = exo(l.e); if (!e) continue; const m = {}; (e.m2 || []).forEach(k => m[k] = .5); e.m1.forEach(k => m[k] = 1); for (const k in m) o[k] = (o[k] || 0) + series(l) * m[k]; } return o; };
  // jours : numéros de jours (0 = dimanche). Le programme tourne d'une semaine sur l'autre, comme dans le calendrier.
  const semaine = (P, jours, exo) => {
    const n = jours.length, N = P.length, ch = P.map(p => charge(p.x, exo)), k = n / N, vol = {}, freq = {}, paires = new Map();
    for (const o of ch) for (const m in o) { vol[m] = (vol[m] || 0) + o[m] * k; if (o[m] >= 1) freq[m] = (freq[m] || 0) + k; }
    const js = jours.map(j => (j + 6) % 7).sort((a, b) => a - b); // lundi = 0
    for (let i = 0; i < n * N; i++) { const d = (i + 1) % n ? js[(i + 1) % n] - js[i % n] : js[0] + 7 - js[n - 1]; if (d === 1) { const c = i % N + '>' + (i + 1) % N; paires.set(c, (paires.get(c) || 0) + 1 / N); } }
    const suites = [...paires].map(([c, part]) => {
      const [a, b] = c.split('>').map(Number), mus = RECUP.filter(m => Math.min(ch[a][m] || 0, ch[b][m] || 0) >= 3), memes = [...new Set(P[a].x.map(l => l.e))].filter(e => P[b].x.some(l => l.e === e));
      return { a, b, part, mus, memes, gene: (mus.reduce((s, m) => s + Math.min(ch[a][m], ch[b][m]) * .35, 0) + memes.length * 1.5) * part };
    });
    return { ch, vol, freq, suites, k };
  };
  const note = (P, jours, exo) => {
    const s = semaine(P, jours, exo); let t = 0;
    for (const m of SUIVIS) { const v = s.vol[m] || 0; t += Math.max(0, BAS - v) + (m === 'Triceps' ? 0 : Math.max(0, v - HAUT) * .5) + ((s.freq[m] || 0) < 1.5 && v > 0 ? .5 : 0); }
    for (const o of s.ch) for (const m in o) t += Math.max(0, o[m] - SEANCE);
    for (const p of P) t += Math.max(0, p.x.reduce((a, l) => a + series(l), 0) - 18) * .5;
    return { t: t + s.suites.reduce((a, x) => a + x.gene, 0), s };
  };

  const copie = P => P.map(p => ({ ...p, x: p.x.map(l => ({ ...l })) }));
  // Applique une modification et rend le nouvel état {P, jours, repos}
  const appliquer = (etat, m) => {
    const P = copie(etat.P), o = { ...etat, P }, x = P[m.p]?.x;
    if (m.t === 'sets') x[m.i].s = m.s;
    if (m.t === 'reps') x[m.i].r = m.r;
    if (m.t === 'ajout') x.push({ e: m.e, s: m.s, r: m.r });
    if (m.t === 'remplace') x[m.i] = { e: m.e, s: m.s, r: m.r };
    if (m.t === 'depl') P[m.q].x.push(...x.splice(m.i, 1));
    if (m.t === 'tri') P[m.p].x = m.o.map(i => x[i]);
    if (m.t === 'echange') { if (m.contenu) [P[m.p].x, P[m.q].x] = [P[m.q].x, P[m.p].x]; else [P[m.p], P[m.q]] = [P[m.q], P[m.p]]; }
    if (m.t === 'jours') o.jours = m.j;
    if (m.t === 'repos') o.repos = m.s;
    return o;
  };

  const combis = n => { const r = []; for (let b = 0; b < 128; b++) { const l = [...Array(7).keys()].filter(i => b >> i & 1); if (l.length === n) r.push(l); } return r; };
  /* etat : {P: programmes, jours, choisis (jours réellement réglés), repos (s ou null)} ; exo : id -> exercice ; tous : exercices proposables ;
     baisses : [{id, e, d}] exercices en recul (e en %, d : dernière séance). Rend une liste d'avis, le plus utile d'abord : {cle, sujet, etudes, modifs: [{m, avant, apres}], ...} */
  const analyser = (etat, exo, tous, baisses = []) => {
    const P = etat.P.filter(p => p.x.length); if (!P.length || !etat.jours.length) return { avis: [], s: null };
    tous = tous.filter(e => !e.m1.includes('Lombaires') || P.some(p => p.x.some(l => l.e === e.id))); // le soulevé de terre ne s'improvise pas
    etat = { ...etat, P }; const base = note(P, etat.jours, exo), s = base.s, avis = [];
    // Un ajout va de préférence dans une séance qui travaille déjà ce coin du corps, et plutôt avec un exercice simple
    const voisins = m => (C.MUSCLES.find(g => g[1].includes(m)) || [0, [m]])[1];
    const loin = (p, e) => (voisins(e.m1[0]).some(k => (s.ch[p][k] || 0) >= 1) ? 0 : 3) + (poly(e) ? .8 : 0) + (e.m1.includes('Lombaires') ? 2.5 : 0), rep = e => e.type === 's' ? '45' : ['Mollets', 'Abdos'].includes(e.m1[0]) ? '10-15' : '8-12';
    const cout = m => m.t === 'ajout' ? .3 + m.s * .15 + loin(m.p, exo(m.e)) : m.t === 'remplace' ? .6 + loin(m.p, exo(m.e)) / 2 : m.t === 'sets' ? .15 * Math.abs(m.s - series(P[m.p].x[m.i])) : m.t === 'jours' ? .3 + m.j.filter(j => !etat.jours.includes(j)).length : .3;
    // Garde les modifications qui règlent le problème sans en créer un pire ailleurs
    const trier = (modifs, mesure, cle = m => m.t + m.p + (m.e ?? '') + (m.i ?? '') + (m.q ?? '')) => {
      const a = mesure(etat, base.s), vus = new Set();
      return modifs.map(m => { const e = appliquer(etat, m), n = note(e.P, e.jours, exo), b = mesure(e, n.s); return { m, avant: a, apres: b, note: n.t + cout(m) }; })
        .filter(r => r.apres.g < a.g - .01 && r.note < base.t - .05).sort((x, y) => x.note - y.note).filter(r => { const c = cle(r.m); return !vus.has(c) && vus.add(c); }).slice(0, 5);
    };
    const lignes = f => P.flatMap((p, pi) => p.x.flatMap((l, i) => exo(l.e) && f(exo(l.e), l, pi) ? [{ p: pi, i, l }] : []));
    const deplacer = l => l.flatMap(({ p, i, l }) => P[p].x.length < 2 ? [] : P.flatMap((_, q) => q === p || P[q].x.some(z => z.e === l.e) ? [] : [{ t: 'depl', p, i, q }]));
    const retirer = l => l.flatMap(({ p, i, l }) => [1, 2, 3].filter(d => series(l) - d >= 2).map(d => ({ t: 'sets', p, i, s: series(l) - d })));

    // 1. Mêmes muscles deux jours de suite
    for (const x of s.suites) {
      if (!x.mus.length && !x.memes.length) continue;
      const ia = P[x.a].id, ib = P[x.b].id, gene = (e, r) => ({ g: r.suites.reduce((t, y) => t + y.gene, 0) });
      const echanges = []; for (let p = 0; p < P.length; p++) for (let q = p + 1; q < P.length; q++) echanges.push({ t: 'echange', p, q, contenu: P.every(nus) });
      const jours = etat.choisis && etat.jours.length < 7 ? combis(etat.jours.length).map(j => ({ t: 'jours', j })) : [];
      const conc = lignes((e, l, pi) => (pi === x.a || pi === x.b) && (x.memes.includes(l.e) || e.m1.some(m => x.mus.includes(m))));
      const autre = conc.flatMap(({ p, i, l }) => tous.filter(e => !x.mus.includes(e.m1[0]) && !P[p].x.some(z => z.e === e.id) && !(exo(l.e).m1.includes(e.m1[0]))).map(e => ({ t: 'remplace', p, i, e: e.id, s: series(l) || 3, r: rep(e) })));
      const tr = (l, c) => trier(l, gene, c), r = [...tr(autre, m => m.e).slice(0, 3), ...tr(jours).slice(0, 2), ...tr(echanges).slice(0, 2), ...tr(deplacer(conc)).slice(0, 2)].sort((a, b) => a.note - b.note);
      avis.push({ cle: 'rec:' + [ia, ib].join('.'), sujet: 'recup', a: x.a, b: x.b, mus: x.mus, memes: x.memes, poids: 6 + x.gene * 2 + x.memes.length, modifs: r, etudes: ['recup', 'suite', 'echec'] });
    }
    // 2. Trop de séries d'un muscle dans une séance
    s.ch.forEach((o, p) => SUIVIS.forEach(m => {
      if (!(o[m] > SEANCE)) return; const id = P[p].id, conc = lignes((e, l, pi) => pi === p && e.m1.includes(m));
      avis.push({ cle: 'seance:' + id + ':' + m, sujet: 'seance', p, m, v: o[m], poids: 5 + (o[m] - SEANCE) * 1.5, etudes: ['seance', 'volume'], modifs: trier([...deplacer(conc), ...retirer(conc)], (e, r) => { const v = r.ch[e.P.findIndex(z => z.id === id)][m] || 0; return { g: Math.max(0, v - SEANCE), v }; }) });
    }));
    for (const m of SUIVIS) {
      const v = s.vol[m] || 0, mes = sens => (e, r) => ({ g: sens * (r.vol[m] || 0), v: r.vol[m] || 0 });
      // 3. Pas assez de séries par semaine
      if (v < BAS - .5) {
        const plus = lignes(e => e.m1.includes(m)).flatMap(({ p, i, l }) => [1, 2, 3].filter(d => series(l) + d <= 5).map(d => ({ t: 'sets', p, i, s: series(l) + d })));
        const nv = tous.filter(e => e.m1[0] === m).flatMap(e => P.flatMap((q, p) => q.x.some(l => l.e === e.id) ? [] : [2, 3, 4].map(n => ({ t: 'ajout', p, e: e.id, s: n, r: rep(e) }))));
        const cle = x => x.t === 'ajout' ? 'a' + x.e : 's' + x.p + '.' + x.i;
        avis.push({ cle: 'vol:' + m, sujet: 'bas', m, v, poids: (BAS - v) * (['Mollets', 'Abdos'].includes(m) ? .5 : .8), etudes: ['acsm', 'volume'], modifs: trier([...plus, ...nv], mes(-1), cle) });
      }
      // 4. Beaucoup de séries par semaine
      if (v > HAUT + 2 && m !== 'Triceps') avis.push({ cle: 'max:' + m, sujet: 'haut', m, v, poids: 2 + (v - HAUT) * .4, etudes: ['haut', 'volume'], modifs: trier(retirer(lignes(e => e.m1.includes(m))), mes(1)) });
    }
    // 5. Muscle vu une seule fois par semaine : compte pour la force
    const seuls = RECUP.filter(m => (s.freq[m] || 0) < 1.5 && (s.vol[m] || 0) >= 6).sort((a, b) => s.vol[b] - s.vol[a])[0];
    if (seuls && etat.jours.length > 1 && P.length > 1 && !avis.some(a => a.sujet === 'seance' && a.m === seuls)) avis.push({ cle: 'freq:' + seuls, sujet: 'freq', m: seuls, poids: 1.5, etudes: ['acsm', 'freq'], modifs: trier(deplacer(lignes(e => e.m1.includes(seuls))), (e, r) => ({ g: -(r.freq[seuls] || 0), v: r.freq[seuls] || 0 })) });
    // 6. Petit exercice avant le gros du même muscle
    P.forEach((p, pi) => {
      const x = p.x.map(l => exo(l.e)), j = x.findIndex((e, i) => poly(e) && x.slice(0, i).some(a => a && !poly(a) && a.m1.length === 1 && e.m1.includes(a.m1[0]))); if (j < 0) return;
      const i = x.findIndex((a, i) => i < j && a && !poly(a) && a.m1.length === 1 && x[j].m1.includes(a.m1[0])), o = p.x.map((_, k) => k); o.splice(j, 1); o.splice(i, 0, j);
      avis.push({ cle: 'ordre:' + p.id + ':' + p.x[j].e, sujet: 'ordre', p: pi, gros: p.x[j].e, petit: p.x[i].e, poids: 1.2, etudes: ['ordre', 'acsm'], modifs: [{ m: { t: 'tri', p: pi, o } }] });
    });
    // 7. Rien de lourd
    const gros = lignes(e => poly(e) && e.type !== 's'), max = l => { const n = (String(l.r || '').match(/\d+/g) || []).map(Number); return n.length ? n.at(-1) : 12; };
    if (gros.length && !gros.some(g => max(g.l) <= 8)) { const vus = new Set(); avis.push({ cle: 'reps', sujet: 'reps', poids: 1, etudes: ['charge', 'acsm'], modifs: gros.filter(g => !vus.has(g.l.e) && vus.add(g.l.e)).sort((a, b) => a.i - b.i).slice(0, 5).map(g => ({ m: { t: 'reps', p: g.p, i: g.i, r: '5-8' } })) }); }
    // 8. Repos trop court
    if (etat.repos && etat.repos <= 60) avis.push({ cle: 'repos', sujet: 'repos', v: etat.repos, poids: 5.5, etudes: ['repos'], modifs: [90, 120].map(n => ({ m: { t: 'repos', s: n } })) });
    // 9. Exercices en recul
    if (baisses.length) avis.push({ cle: 'baisse:' + baisses.map(b => b.id).sort().join('.') + ':' + baisses.map(b => b.d.slice(0, 7)).sort().at(-1), sujet: 'baisse', l: baisses, poids: 4, etudes: ['echec', 'recup', 'pause'], modifs: [] });
    // Un conseil sans modification possible n'aide pas, sauf récupération et recul. Deux alertes de récupération au plus : les autres changent dès que tu acceptes.
    let rec = 0; return { avis: avis.sort((a, b) => b.poids - a.poids).filter(a => a.sujet === 'recup' ? ++rec <= 2 : a.modifs.length || a.sujet === 'baisse'), s };
  };
  root.Coach = { ETUDES, SUIVIS, BAS, HAUT, SEANCE, semaine, note, appliquer, analyser, arr, series };
})(typeof module === 'undefined' ? window : module.exports);
