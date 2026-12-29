// Propose un repas : des plats vegan connus, dont on ajuste les grammes pour finir la journée (calories, macros, puis vitamines et minéraux qui manquent).
(() => {
  const C = window.Calc, I = C.IX, max0 = v => v > 0 ? v : 0;
  // Un ingrédient : [codes au choix, min, max, pas] en grammes, cuits pour les féculents et légumineuses. min 0 = facultatif.
  const VERT = ['20027', '20006', '20219', '20013'], LEG = ['20006', '20329', '20305', '20313', '20027', '20125'], CRU = ['20087', '20009', '20047', '20014', '20270'];
  const RIZ = ['9103', '9104', '9125'], PATES = ['9871', '9811'], GRAIN = ['9341', '9691', '9683'], PATATE = ['4003', '4102'];
  const GRAS = [['17130', '17270'], 0, 20, 5], GRAINES = [['15011', '15028', '15010', '15005', '15000'], 0, 30, 5], LEVURE = [['11009'], 0, 15, 5];
  const FRUIT = [['13021', '13034', '13024', '13005', '13014', '13025'], 0, 200, 50], DESSERT = [['19694'], 0, 250, 125], BRESIL = [['15008'], 0, 5, 5];
  const FIN = [GRAS, GRAINES, LEVURE, FRUIT, DESSERT, BRESIL];
  const plat = (id, n, i, f) => ({ id, n, r: ['dj', 'dn'], i: [...i, ...FIN], f });
  const PLATS = [
    plat('dahl', 'Dahl de lentilles corail et riz', [[['20589'], 100, 400, 25], [RIZ, 80, 400, 20], [VERT, 100, 250, 50], [['20242'], 50, 200, 50], [['18041'], 0, 60, 20]], 'Fais cuire les lentilles avec la tomate, du curry et du gingembre. Ajoute les légumes à la fin, sers avec le riz.'),
    plat('chili', 'Chili aux haricots rouges et riz', [[['20503', 'us-173735'], 100, 350, 25], [RIZ, 80, 400, 20], [['20591'], 0, 120, 20], [['20329', '20313'], 100, 250, 50], [['20242'], 100, 250, 50]], 'Fais revenir le poivron, ajoute tomate, haricots, cumin et paprika, laisse mijoter 20 minutes.'),
    plat('bolo', 'Pâtes bolognaise végétale', [[PATES, 100, 450, 20], [['20591', '20587'], 60, 250, 20], [['20242'], 100, 250, 50], [LEG, 100, 250, 50]], 'Réhydrate les protéines de soja (ou prends les lentilles), fais-les mijoter dans la tomate avec ail et herbes.'),
    plat('wok', 'Wok de tofu, riz et légumes', [[['20904', '20912'], 100, 300, 25], [RIZ, 80, 400, 20], [['20006', '20329', '20305'], 100, 300, 50], [['20125', '20027'], 50, 200, 50], [['11104'], 0, 10, 5]], 'Fais dorer le tofu, saisis les légumes à feu vif, termine avec ail, gingembre et sauce soja.'),
    plat('bowl', 'Bowl de céréales, pois chiches et crudités', [[GRAIN, 80, 400, 20], [['20507'], 80, 300, 20], [CRU, 100, 250, 50], [['20270', '20099', '20218'], 30, 100, 10], [['13004'], 0, 100, 25], [['15203'], 0, 20, 10]], 'Mélange le tout, assaisonne avec citron et tahin ou huile.'),
    plat('curry', 'Curry de pois chiches et épinards', [[['20507'], 100, 350, 25], [RIZ, 80, 400, 20], [['20027'], 100, 250, 50], [['20242'], 50, 200, 50], [['18041'], 0, 60, 20]], 'Fais mijoter pois chiches, tomate et curry 15 minutes, ajoute les légumes verts à la fin.'),
    plat('lent', 'Lentilles, patates et légumes', [[['20587', '20588'], 100, 350, 25], [PATATE, 100, 400, 50], [LEG, 100, 300, 50], [['20035'], 0, 100, 50], [['20337'], 0, 100, 50]], 'Fais mijoter les lentilles avec oignon, thym et laurier, ajoute patates et légumes.'),
    plat('tempeh', 'Tempeh grillé, céréales et légumes verts', [[['20917'], 75, 250, 25], [GRAIN, 80, 400, 20], [VERT, 100, 250, 50], [['20329', '20305'], 50, 200, 50], [['11104'], 0, 10, 5]], 'Fais mariner puis griller le tempeh, sers avec le grain et les légumes, un filet de citron.'),
    plat('coco', 'Pâtes aux haricots blancs et légumes verts', [[PATES, 80, 400, 20], [['20502', '20293'], 100, 300, 25], [VERT, 100, 250, 50], [['20125', '20242'], 50, 200, 50]], 'Fais revenir l\'ail et les légumes, ajoute haricots et pâtes avec un peu d\'eau de cuisson.'),
    plat('couscous', 'Couscous de légumes et pois chiches', [[['9683'], 100, 400, 20], [['20507'], 100, 300, 25], [['20305', '20313'], 100, 250, 50], [['20313', '20329', '20332'], 50, 200, 50], [['25598', '20904'], 0, 150, 25]], 'Fais mijoter les légumes avec ras el-hanout et tomate, ajoute les pois chiches, sers sur la semoule.'),
    plat('seitan', 'Seitan sauté, patates et légumes verts', [[['25598'], 75, 200, 25], [PATATE, 100, 400, 50], [VERT, 100, 250, 50], [['20125', '20329'], 50, 200, 50], [['20037'], 0, 200, 50]], 'Fais dorer le seitan et les patates, ajoute les légumes.'),
    plat('mac', 'Salade de lentilles, céréales et crudités', [[['20587', '20588'], 100, 350, 25], [GRAIN, 80, 350, 20], [CRU, 100, 250, 50], [['20099', '20270'], 30, 100, 10], [['20912'], 0, 150, 25]], 'Mélange, assaisonne avec moutarde, citron et huile de colza.'),
    plat('brouil', 'Tofu brouillé, patates et légumes', [[['20904'], 100, 300, 25], [PATATE, 100, 400, 50], [['20027', '20329', '20125'], 100, 300, 50], [['20047', '20087'], 50, 200, 50]], 'Émiette le tofu, fais-le revenir avec curcuma, ail et légumes.'),
    { id: 'porr', n: 'Porridge aux fruits et graines', r: ['pd', 'co'], i: [[['9311'], 30, 120, 10], [['18901'], 150, 350, 50], [['13005', '13028', '13014', '13021'], 50, 200, 50], [['15034', '15052'], 0, 15, 5], [['15000', '15005', '15028', '15011'], 0, 40, 5], BRESIL], f: 'Fais chauffer les flocons dans la boisson au soja, ajoute le reste dessus.' },
    { id: 'tart', n: 'Tartines, purée d\'amande et fruit', r: ['pd', 'co'], i: [[['7110'], 40, 200, 20], [['us-168588'], 10, 40, 5], [['13021', '13034', '13024', '13005'], 50, 200, 50], [['18901'], 0, 300, 50], DESSERT], f: 'Pain grillé, purée d\'amande, le fruit à côté.' },
    { id: 'bolc', n: 'Bol de dessert soja, flocons et fruits', r: ['pd', 'co'], i: [[['19694'], 125, 375, 125], [['9311'], 20, 100, 10], [['13014', '13021', '13005', '13028'], 50, 200, 50], [['15034', '15052'], 0, 15, 5], [['15005', '15000', '15011', '15028'], 0, 40, 5], [['9660'], 0, 15, 5]], f: 'Mélange et mange tel quel.' },
    { id: 'tsal', n: 'Tartines salées au tofu', r: ['pd', 'dj'], i: [[['7110'], 60, 220, 20], [['20904', '20912'], 75, 250, 25], [['20047', '20087'], 100, 250, 50], [['13004'], 0, 100, 25], [['20270', '20217'], 0, 60, 20], GRAINES, LEVURE, FRUIT], f: 'Tofu émietté et poêlé sur le pain grillé, crudités dessus ou à côté.' },
    { id: 'coll', n: 'Fruit, oléagineux et dessert soja', r: ['co'], i: [[['13005', '13034', '13021', '13024'], 50, 200, 50], [['15000', '15005', '15028', '15011'], 10, 40, 5], DESSERT, [['7110'], 0, 80, 20]], f: 'Rien à préparer.' }
  ];
  const ORDRE = ['pd', 'dj', 'co', 'dn'], PART = { pd: .25, dj: .35, co: .1, dn: .3 }, PLAFOND = { pd: .4, dj: .5, co: .25, dn: .6 };
  // Ce qui ne se règle pas dans l'assiette en vegan : on le signale, on ne le poursuit pas.
  const HORS = ['b12', 'd', 'i', 'epa'], MICRO = C.SUIVI.filter(k => !HORS.includes(k) && !['prot', 'ags', 'na'].includes(k));

  // v : apports du jour (ordre de NUT, compléments compris) ; pris : {repas: vrai s'il est déjà noté} ; bas : nutriments insuffisants sur la semaine
  const cible = (v, T, k, pris, bas = [], force = 0) => {
    const apres = ORDRE.slice(ORDRE.indexOf(k) + 1).filter(r => !pris[r]), part = PART[k] / (PART[k] + apres.reduce((a, r) => a + PART[r], 0));
    const reste = T.kcal.t - v[0], plein = reste * part, kcal = force || Math.min(plein, T.kcal.t * PLAFOND[k]), q = max0(kcal / Math.max(1, reste));
    const de = n => force ? max0(T[n].t - v[I[n]]) * part : max0(T[n].t - v[I[n]]) * Math.min(1, q);
    const besoin = {}; for (const n of MICRO) { const but = Math.min(T[n].t * (bas.includes(n) ? 1.25 : 1), T[n].ul ? T[n].ul * .8 : Infinity); besoin[n] = max0(but - v[I[n]]) * part; }
    return { kcal, prot: de('prot'), gluc: de('gluc'), lip: de('lip'), besoin, reste, part, plafonne: !force && plein > kcal + 1 };
  };

  const note = (s, c, v, T, bas) => {
    const K = c.kcal, ec = (s[0] - K) / K; let p = ec * ec * (ec > 0 ? 900 : 500);
    const dp = (s[I.prot] - c.prot) / Math.max(20, c.prot); p += dp * dp * (dp < 0 ? 45 : 8);
    for (const n of ['gluc', 'lip']) { const d = (s[I[n]] - c[n]) * (n === 'lip' ? 9 : 4) / K; p += d * d * 12; }
    for (const n of MICRO) { const b = c.besoin[n]; if (b > 0) { const m = 1 - Math.min(1, s[I[n]] / b); p += m * m * Math.min(1, b / T[n].t) * (bas.includes(n) ? 6 : 2.5); } if (T[n].ul && v[I[n]] + s[I[n]] > T[n].ul) p += 20; }
    for (const n of ['na', 'ags']) { const d = (v[I[n]] + s[I[n]] - T[n].max) / T[n].max; if (d > 0 && s[I[n]] > 0) p += Math.min(d, s[I[n]] / T[n].max) * 6; }
    return p;
  };

  // prendre(code) -> {id, n, x, k} : k = grammes cuits pour 1 g pesé (1 si on le pèse comme il se mange)
  const OXAL = ['20027', '20270']; // calcium des épinards : très peu absorbé, donc presque ignoré pour choisir
  const regler = (pl, c, v, T, bas, prendre, sans, eus) => {
    const slots = [];
    for (const [codes, min, max, pas] of pl.i) {
      const l = codes.filter(id => !sans.includes(id)).map(id => ({ code: id, a: prendre(id) })).filter(o => o.a).map(o => {
        const k = o.a.k || 1, st = k > 1.2 ? 5 : pas, g = []; if (!min) g.push(0);
        for (let q = min || pas; q <= max + .01; q += pas) { const r = Math.round(q / k / st) * st; if (r && g[g.length - 1] !== r) g.push(r); }
        return { ...o, g, x: o.a.x.map((y, i) => max0(y) / 100 * (i === I.ca && OXAL.includes(o.code) ? .1 : 1)) };
      });
      if (!l.length) { if (min && slots.length < 2) return null; continue; } // sans son ingrédient de base, le plat n'existe plus
      slots.push({ l, min });
    }
    const etat = slots.map(s => ({ o: s.l[0], j: 0 })), N = C.NUT.length, tot = new Float64Array(N);
    const plus = (e, sg) => { const g = e.o.g[e.j] * sg; if (g) for (let i = 0; i < N; i++) tot[i] += e.o.x[i] * g; };
    etat.forEach(e => plus(e, 1));
    const cout = () => { let p = note(tot, c, v, T, bas); const vus = {}; etat.forEach((e, i) => { if (!e.o.g[e.j]) return; if (vus[e.o.code]) p += 5; vus[e.o.code] = 1; if (!slots[i].min) p += .4; if (eus.has(e.o.code)) p -= .06; }); return p; };
    let best = cout();
    for (let tour = 0; tour < 12; tour++) {
      const avant = best;
      slots.forEach((s, i) => { const e = etat[i]; let m = { o: e.o, j: e.j }; for (const o of s.l) for (let j = 0; j < o.g.length; j++) { plus(e, -1); e.o = o; e.j = j; plus(e, 1); const p = cout(); if (p < best - 1e-9) { best = p; m = { o, j }; } } plus(e, -1); e.o = m.o; e.j = m.j; plus(e, 1); });
      // Échanges : un peu moins de l'un, un peu plus de l'autre
      for (let i = 0; i < etat.length; i++) for (let h = 0; h < etat.length; h++) if (i !== h) for (const [a, b] of [[-1, 1], [-2, 1], [-1, 2]]) {
        const e = etat[i], f = etat[h]; if (e.j + a < 0 || f.j + b >= f.o.g.length) continue;
        plus(e, -1); plus(f, -1); e.j += a; f.j += b; plus(e, 1); plus(f, 1); const p = cout();
        if (p < best - 1e-9) best = p; else { plus(e, -1); plus(f, -1); e.j -= a; f.j -= b; plus(e, 1); plus(f, 1); }
      }
      if (avant - best < 1e-6) break;
    }
    return { id: pl.id, n: pl.n, f: pl.f, p: best, s: C.NUT.map((_, i) => etat.reduce((a, e) => a + max0(e.o.a.x[i]) * e.o.g[e.j] / 100, 0)), l: etat.filter(e => e.o.g[e.j]).map(e => ({ code: e.o.code, f: e.o.a.id, n: e.o.a.n, g: e.o.g[e.j], k: e.o.a.k || 1 })) };
  };

  // recents : codes mangés depuis la veille (pour varier) ; eus : aliments habituels (sans doute dans le placard)
  const proposer = ({ v, T, k, pris, bas = [], sans = [], recents = [], eus = [], prendre, force = 0 }) => {
    const c = cible(v, T, k, pris, bas, force); if (c.kcal < (k === 'dj' || k === 'dn' ? 220 : 150)) return { c, l: [] };
    const h = new Set(eus), l = PLATS.filter(p => p.r.includes(k)).map(p => regler(p, c, v, T, bas, prendre, sans, h)).filter(Boolean);
    for (const o of l) o.rang = o.p + (recents.includes(o.l[0]?.code) ? 2 : 0);
    l.sort((a, b) => a.rang - b.rang); const bons = l.filter(o => Math.abs(o.s[0] - c.kcal) <= Math.max(40, c.kcal * .06));
    return { c, l: (bons.length ? bons : l.slice(0, 1)).slice(0, 6) };
  };
  // ---- Compléter un repas commencé ----
  // [groupe, repas, codes, grammes au choix] : un seul ajout par groupe. Grammes cuits pour les féculents et légumineuses.
  const SALE = ['dj', 'dn'], TOUS = ORDRE, AJOUTS = [
    ['vert', SALE, ['20027', '20006', '20219', '20013', '20037'], [100, 150, 200]], ['leg', SALE, ['20329', '20305', '20313', '20125', '20332'], [100, 150, 200]],
    ['cru', SALE, ['20087', '20009', '20047', '20014'], [50, 100, 150]], ['salade', SALE, ['20270', '20099', '20217'], [30, 50, 80]], ['legu', SALE, ['20587', '20589', '20507', '20503', '20502', 'us-173735'], [80, 120, 180]],
    ['soja', SALE, ['20904', '20912', '20917', '20591', '25598'], [75, 100, 150]], ['fec', SALE, ['9103', '9341', '9871', '9691', '4003', '4102'], [100, 150, 200, 300]],
    ['gras', SALE, ['17130', '17270'], [5, 10, 15]], ['levure', SALE, ['11009'], [5, 10]], ['avocat', ['pd', ...SALE], ['13004'], [50, 100]], ['pain', TOUS, ['7110'], [40, 80]],
    ['graines', TOUS, ['15011', '15028', '15010', '15005', '15000', '15055'], [10, 20, 30]], ['lin', ['pd', 'co'], ['15034', '15052'], [5, 10]], ['bresil', TOUS, ['15008'], [5]],
    ['fruit', TOUS, ['13021', '13034', '13024', '13005', '13014', '13025'], [100, 150, 200]], ['dessert', TOUS, ['19694'], [125, 250]], ['boisson', ['pd', 'co'], ['18901'], [200, 300]], ['flocon', ['pd', 'co'], ['9311'], [30, 50]], ['germe', ['pd', 'co'], ['9660'], [10]]
  ];
  // Déjà dans l'assiette : pas de deuxième féculent, de deuxième huile, etc. (un peu plus du même reste possible)
  const PAREIL = { fec: ['9104', '9105', '9124', '9125', '9110', '9111', '9811', '9824', '9875', '9876', '9086', '9683', '9611', '9615', '9322', '9081', '9901', '7110'], legu: ['20588', '20505', '20506', '20540', '20531', '20293', '20532', '20524', '20511', '20510'], gras: ['17180', '17220', '17110'], pain: ['7813', '7815', '7180', '9103', '9811', '9871', '9104', '4003'], graines: ['15203', 'us-168588', 'us-170163', '15054', '15023', 'us-170148'] }, UNIQUE = ['fec', 'legu', 'soja', 'gras', 'levure', 'avocat', 'pain', 'graines', 'lin', 'dessert', 'boisson', 'flocon'];
  // v : apports du jour, repas compris ; repas : [{code, x, g}] déjà dans l'assiette ; maison : [{code, g}] souvent mangés à ce repas
  const completer = ({ v, T, k, pris, bas = [], sans = [], repas, maison = [], prendre }) => {
    const b = C.NUT.map((_, i) => repas.reduce((a, l) => a + max0(l.x[i]) * l.g / 100, 0)), avant = v.map((x, i) => max0(x - b[i])), c0 = cible(avant, T, k, { ...pris, [k]: false }, bas);
    const place = c0.kcal - b[0], K = Math.max(60, place), prot = max0(c0.prot - b[I.prot]), besoin = {}; for (const n of MICRO) besoin[n] = max0(c0.besoin[n] - b[I[n]]);
    const cands = new Map(), met = (groupe, code, gs, tag) => {
      if (sans.includes(code)) return; const a = prendre(code); if (!a) return; const q = a.k || 1;
      const g = [...new Set(gs.map(y => q > 1.2 ? Math.round(y / q / 5) * 5 : y))].filter(y => y > 0), d = cands.get(code);
      if (d) { if (tag) d.tag = tag; return; } cands.set(code, { groupe, code, a, g, tag, x: a.x.map((y, i) => max0(y) / 100 * (i === I.ca && OXAL.includes(code) ? .1 : 1)) });
    };
    const deja = new Set(repas.map(l => l.code)), pris2 = AJOUTS.filter(([gr, , codes]) => UNIQUE.includes(gr) && [...codes, ...(PAREIL[gr] || [])].some(id => deja.has(id))).map(x => x[0]), doublon = id => pris2.some(gr => [...AJOUTS.find(x => x[0] === gr)[2], ...(PAREIL[gr] || [])].includes(id));
    for (const [gr, r, codes, gs] of AJOUTS) if (r.includes(k) && !pris2.includes(gr)) for (const id of codes) met(gr, id, gs);
    const brut = (code, g) => { const q = prendre(code)?.k || 1; return g * (q > 1.2 ? q : 1); };
    for (const m of maison) if (!doublon(m.code)) met('m' + m.code, m.code, [brut(m.code, m.g)], 'maison');
    for (const l of repas) { const u = l.g >= 60 ? 10 : 5, moitie = Math.max(u, Math.round(l.g / 2 / u) * u); cands.delete(l.code); met('p' + l.code, l.code, [brut(l.code, moitie)], 'plus'); }
    const L = [...cands.values()].flatMap(d => d.g.map(g => ({ d, g })));
    const cout = l => {
      const s = new Float64Array(C.NUT.length); let p = 0; for (const { d, g } of l) { for (let i = 0; i < s.length; i++) s[i] += d.x[i] * g; p += d.tag ? .25 : .5; }
      const e = (s[0] - K) / Math.max(K, 200); p += e > 0 ? e * e * 400 : e * e * 5; if (prot > 5) { const m = max0(1 - s[I.prot] / prot); p += m * m * 8 * Math.min(1, prot / 25); }
      for (const n of MICRO) { const w = besoin[n]; if (w > 0) { const m = 1 - Math.min(1, s[I[n]] / w); p += m * m * Math.min(1, w / T[n].t) * (bas.includes(n) ? 6 : 2.5); } if (T[n].ul && v[I[n]] + s[I[n]] > T[n].ul) p += 20; }
      for (const n of ['na', 'ags']) { const d = (v[I[n]] + s[I[n]] - T[n].max) / T[n].max; if (d > 0) p += Math.min(d, s[I[n]] / T[n].max) * 6; }
      const lip = (v[I.lip] + s[I.lip] - T.lip.t) / T.lip.t; if (lip > 0) p += Math.min(lip, s[I.lip] / T.lip.t) * 5; return p;
    };
    const vide = cout([]), libre = (l, o) => !l.some(x => x.d.groupe === o.d.groupe || x.d.code === o.d.code), mieux = l => { let m = null, p = cout(l); for (const o of L) if (libre(l, o)) { const q = cout([...l, o]); if (q < p - .05) { p = q; m = o; } } return m; };
    let l = []; for (let n = 0; n < 5; n++) { const o = mieux(l); if (!o) break; l.push(o); }
    for (let tour = 0; tour < 4; tour++) { let change = false; for (let i = 0; i < l.length; i++) { const r = l.filter((_, j) => j !== i), o = mieux(r); if (!o) { l = r; change = true; break; } if (o !== l[i] && cout([...r, o]) < cout(l) - 1e-6) { l[i] = o; change = true; } } if (!change) break; }
    // Ce que l'aliment apporte de plus utile, en part de ce qui manque
    const utile = o => MICRO.filter(n => besoin[n] > T[n].t * .05).map(n => [n, Math.min(1, o.d.x[I[n]] * o.g / besoin[n]) * Math.min(1, besoin[n] / T[n].t) * (bas.includes(n) ? 1.5 : 1)]).filter(x => x[1] > .06).sort((p, q) => q[1] - p[1]).slice(0, 3).map(x => x[0]);
    const rendre = o => ({ code: o.d.code, f: o.d.a.id, n: o.d.a.n, g: o.g, k: o.d.a.k || 1, tag: o.d.tag, utile: utile(o), kcal: max0(o.d.a.x[0]) * o.g / 100 }), vus = {};
    const autres = [...cands.values()].filter(d => !l.some(o => o.d.code === d.code)).map(d => { let m = null; for (const g of d.g) { const p = cout([{ d, g }]); if (!m || p < m.p) m = { d, g, p }; } return m; }).filter(o => o && o.p < vide - .1).sort((p, q) => p.p - q.p).filter(o => (vus[o.d.groupe] = (vus[o.d.groupe] || 0) + 1) <= 2).slice(0, 8);
    return { place, l: l.map(rendre), autres: autres.map(rendre), s: C.NUT.map((_, i) => l.reduce((a, o) => a + max0(o.d.a.x[i]) * o.g / 100, 0)), base: b };
  };
  window.Repas = { PLATS, HORS, MICRO, ORDRE, AJOUTS, cible, proposer, completer };
})();
