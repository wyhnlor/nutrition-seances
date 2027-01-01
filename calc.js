// Calculs purs (sans page) : nutriments, cibles, bilan, progression, volume.
(function (root) {
  // clé, nom, unité, famille (m = macro, v = vitamine, o = minéral/oligo, g = gras), clé en vegan
  const NUT = [
    ['kcal', 'Calories', 'kcal', 'm'], ['prot', 'Protéines', 'g', 'm', 1], ['gluc', 'Glucides', 'g', 'm'], ['lip', 'Lipides', 'g', 'm'],
    ['sucres', 'Sucres', 'g', 'm'], ['fibres', 'Fibres', 'g', 'm'], ['ags', 'Graisses saturées', 'g', 'g'], ['agm', 'Mono-insaturés', 'g', 'g'],
    ['agp', 'Poly-insaturés', 'g', 'g'], ['ala', 'Oméga-3 végétal (ALA)', 'g', 'g', 1], ['la', 'Oméga-6 (LA)', 'g', 'g'], ['epa', 'Oméga-3 EPA + DHA', 'mg', 'g', 1],
    ['sel', 'Sel', 'g', 'm'], ['ca', 'Calcium', 'mg', 'o', 1], ['cu', 'Cuivre', 'mg', 'o'], ['fe', 'Fer', 'mg', 'o', 1], ['i', 'Iode', 'µg', 'o', 1],
    ['mg', 'Magnésium', 'mg', 'o'], ['mn', 'Manganèse', 'mg', 'o'], ['p', 'Phosphore', 'mg', 'o'], ['k', 'Potassium', 'mg', 'o'], ['se', 'Sélénium', 'µg', 'o', 1],
    ['na', 'Sodium', 'mg', 'o'], ['zn', 'Zinc', 'mg', 'o', 1], ['a', 'Vitamine A', 'µg', 'v'], ['d', 'Vitamine D', 'µg', 'v', 1], ['e', 'Vitamine E', 'mg', 'v'],
    ['k1', 'Vitamine K1', 'µg', 'v'], ['c', 'Vitamine C', 'mg', 'v'], ['b1', 'Vitamine B1', 'mg', 'v'], ['b2', 'Vitamine B2', 'mg', 'v', 1], ['b3', 'Vitamine B3', 'mg', 'v'],
    ['b5', 'Vitamine B5', 'mg', 'v'], ['b6', 'Vitamine B6', 'mg', 'v'], ['b9', 'Vitamine B9 (folates)', 'µg', 'v'], ['b12', 'Vitamine B12', 'µg', 'v', 1]
  ].map(([k, n, u, f, veg], i) => ({ k, n, u, f, veg: !!veg, i }));
  const IX = Object.fromEntries(NUT.map(n => [n.k, n.i]));
  // Nutriments suivis dans le bilan (les autres restent visibles en détail)
  const SUIVI = ['b12', 'd', 'i', 'fe', 'zn', 'ca', 'se', 'ala', 'epa', 'prot', 'b2', 'a', 'c', 'e', 'k1', 'b1', 'b3', 'b5', 'b6', 'b9', 'mg', 'k', 'p', 'cu', 'mn', 'la', 'fibres', 'ags', 'na'];
  // Pauvres dans le végétal : une valeur sous le seuil de mesure ne doit pas rassurer.
  const STRICT = new Set(['b12', 'd', 'i', 'epa']);

  const kcalCible = p => {
    if (+p.kcal > 0) return +p.kcal;
    if (!p.sexe || !p.poids || !p.taille || !p.age) return 2200;
    const base = 10 * p.poids + 6.25 * p.taille - 5 * p.age + (p.sexe === 'h' ? 5 : -161);
    return Math.round((base * (+p.act || 1.55) * (1 + (+p.obj || 0) / 100)) / 10) * 10;
  };

  // Références EFSA adultes. t = à atteindre, max = à ne pas dépasser, ul = limite de sécurité.
  const cibles = p => {
    const kcal = kcalCible(p), MJ = kcal * 4.184 / 1000, h = p.sexe !== 'f' && p.sexe !== 'm', phy = +p.phy || 900;
    const zinc = { 300: [9.4, 7.5], 600: [11.7, 9.3], 900: [14, 11], 1200: [16.3, 12.7] }[phy] || [14, 11];
    const poids = +p.poids || 70;
    const prot = Math.round(poids * (+p.prot || 1.6));
    const lip = Math.round(kcal * .3 / 9);
    return {
      kcal: { t: kcal }, prot: { t: prot }, lip: { t: lip }, gluc: { t: Math.max(0, Math.round((kcal - prot * 4 - lip * 9) / 4)) },
      fibres: { t: 25 }, ags: { max: +(kcal * .1 / 9).toFixed(1) }, ala: { t: +(kcal * .005 / 9).toFixed(2) }, la: { t: +(kcal * .04 / 9).toFixed(1) }, epa: { t: 250 },
      ca: { t: +p.age && p.age < 25 ? 1000 : 950, ul: 2500 }, cu: { t: h ? 1.6 : 1.5, ul: 5 }, fe: { t: p.sexe === 'f' ? 16 : 11, ul: 40 }, i: { t: 150, ul: 600 },
      mg: { t: h ? 350 : 300 }, mn: { t: 3 }, p: { t: 550 }, k: { t: 3500 }, se: { t: 70, ul: 255 }, na: { max: 2000 }, zn: { t: zinc[h ? 0 : 1], ul: 25 },
      a: { t: h ? 750 : 650 }, d: { t: 15, ul: 100 }, e: { t: h ? 13 : 11, ul: 300 }, k1: { t: 70 }, c: { t: h ? 110 : 95 }, b1: { t: +(MJ * .1).toFixed(2) },
      b2: { t: 1.6 }, b3: { t: +(MJ * 1.6).toFixed(1) }, b5: { t: 5 }, b6: { t: h ? 1.7 : 1.6, ul: 12 }, b9: { t: 330 }, b12: { t: 4 }
    };
  };

  // ---- Féculents et légumineuses pesés crus, mangés cuits ----
  // [cru, cuit] dans la table. Sans cuit : pertes moyennes des autres. Sans cru : aliment déduit du cuit.
  const CRUS = [['9100', '9104'], ['9101', '9105'], ['9102', '9103'], ['9108', '9111'], ['9109', '9110'], ['9119', '9125'], ['9121'], ['9321', '9322'], ['9340', '9341'], ['9610', '9611'], ['9614', '9615'], ['9681', '9683'], ['9690', '9691'], ['9810', '9811'], ['9870', '9871'], ['9874', '9824'], ['9900', '9901'], ['9902', '9903'], ['9080', '9081'],
    ['20501', '20502'], ['20504', '20505'], ['20515', '20506'], ['20516', '20507'], ['20525', '20503'], ['20530', '20531'], ['20539', '20540'], ['20585', '20587'], ['20586', '20588'], ['20535', '20589'], ['us-173734', 'us-173735'], ['9001'], ['9003'], ['9060'], ['9320'], ['9345'], ['9380'], ['20518'], ['20534'], ['20901'],
    [null, '9124'], [null, '9875'], [null, '9876'], [null, '20293'], [null, '20591']];
  const seche = x => ['prot', 'gluc', 'lip', 'fibres'].reduce((a, k) => a + Math.max(0, x[IX[k]] || 0), 0);
  const MICRO = NUT.filter(n => (n.f === 'v' || n.f === 'o') && n.k !== 'na').map(n => n.i);
  // aliments : Map id -> {id, n, x}. Rend [{id, de (cuit), k (g cuits pour 1 g cru), n, x}] : énergie et protéines du produit sec, vitamines et minéraux de ce qui reste après cuisson.
  const pesesCrus = aliments => {
    const arr = v => v == null ? null : +v.toPrecision(3), ok = CRUS.map(([a, b]) => [aliments.get(a), aliments.get(b)]).filter(([a, b]) => a || b), garde = {};
    for (const i of MICRO) { const l = ok.flatMap(([a, b]) => a?.x[i] > 0 && b?.x[i] > 0 ? [b.x[i] * seche(a.x) / seche(b.x) / a.x[i]] : []).sort((p, q) => p - q); garde[i] = l.length ? Math.min(1, l[l.length >> 1]) : 1; }
    return ok.map(([a, b]) => {
      const k = b ? (a ? seche(a.x) : 87) / seche(b.x) : null; // un produit sec contient environ 87 % de matière sèche
      const x = NUT.map((n, i) => {
        const c = a ? a.x[i] : null, q = b?.x[i] == null ? null : b.x[i] * k; if (!MICRO.includes(i)) return c ?? arr(q);
        if (q == null) return c > 0 ? arr(c * garde[i]) : c;
        return arr(c && n.k !== 'ca' ? Math.sign(q) * Math.min(Math.abs(q), Math.abs(c)) : q); // la cuisson n'ajoute rien, sauf le calcium de l'eau
      });
      const nom = (a || b).n.replace(/,? (bouillie?s?\/)?cuite?s?( à l'eau)?(, non salée?s?)?$/, '').replace(/, (précuite, sèche|précuit, entier, cru|crue?s?|sèches?|sec|réhydratée|graine crue)$/, '').replace(/, nature$/, '');
      return { id: a ? a.id : 'cru-' + b.id, de: b?.id || null, k, n: nom + (b?.id === '20591' ? ' (poids sec)' : ' (poids cru)'), x };
    });
  };

  // lignes : [{x: valeurs/100 g, g: grammes}]. lo = certain, hi = si les "< seuil" valaient le seuil, miss = part des calories sans donnée.
  const somme = lignes => {
    const lo = NUT.map(() => 0), hi = NUT.map(() => 0), mk = NUT.map(() => 0);
    let kc = 0;
    for (const { x, g } of lignes) {
      const q = g / 100, e = (x[0] || 0) * q;
      kc += e;
      for (let i = 0; i < NUT.length; i++) {
        const v = x[i];
        if (v == null) mk[i] += e;
        else if (v < 0) hi[i] -= v * q;
        else { lo[i] += v * q; hi[i] += v * q; }
      }
    }
    return { lo, hi, miss: mk.map(m => kc ? m / kc : 0), kcal: kc };
  };

  // Une grosse dose de B12 est peu absorbée (~1,5 µg par le facteur intrinsèque + ~1 % du reste) :
  // on la ramène à l'équivalent alimentaire (absorbé à 40 %).
  const b12Equiv = d => Math.min(.4 * d, 1.5) / .4 + .01 * Math.max(0, d - 3.75) / .4;
  const apportSupp = (supps, date) => {
    const o = {}, brut = {};
    for (const s of supps) {
      if (s.off || (s.d && s.d > date) || (s.fin && s.fin <= date)) continue;
      for (const [k, v] of Object.entries(s.v || {})) {
        const j = (+s.sem || 7) / 7;
        o[k] = (o[k] || 0) + (k === 'b12' ? b12Equiv(+v) : +v) * j;
        brut[k] = (brut[k] || 0) + +v * j;
      }
    }
    return { o, brut };
  };

  // jours : [{date, lignes}] déjà filtrés (journées complètes)
  const bilan = (jours, supps, profil) => {
    const T = cibles(profil), n = jours.length;
    if (!n) return [];
    const A = NUT.map(() => ({ lo: 0, hi: 0, miss: 0, sup: 0 }));
    for (const j of jours) {
      const s = somme(j.lignes), sp = apportSupp(supps, j.date).o;
      NUT.forEach((nu, i) => { const e = sp[nu.k] || 0; A[i].lo += (s.lo[i] + e) / n; A[i].hi += (s.hi[i] + e) / n; A[i].miss += s.miss[i] / n; A[i].sup += e / n; });
    }
    return SUIVI.map(k => ({ ...NUT[IX[k]], ...A[IX[k]], ...T[k], ...etat(k, A[IX[k]], T[k]) }));
  };
  const etat = (k, a, c) => {
    if (c.max) return { pct: a.lo / c.max, st: a.lo > c.max * 1.05 ? 'haut' : 'ok' };
    const pct = a.lo / c.t;
    if (c.ul && a.lo > c.ul) return { pct, st: 'haut' };
    if (pct >= .9) return { pct, st: 'ok' };
    // Le manque de données peut expliquer l'écart : on ne conclut pas.
    const potentiel = Math.max(a.hi, a.miss < .95 ? a.lo / (1 - a.miss) : a.hi) / c.t;
    if (!STRICT.has(k) && (potentiel >= .9 && potentiel - pct > .1 || a.miss > .5)) return { pct, st: 'flou' };
    return { pct, st: pct >= .7 ? 'juste' : 'bas' };
  };

  // ---- Séances ----
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const jour = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const plus = (s, n) => { const d = jour(s); d.setDate(d.getDate() + n); return iso(d); };
  const lundi = s => plus(s, -((jour(s).getDay() + 6) % 7));
  const charge = (set, type, pc) => (+set.kg || 0) + (type === 'pc' ? +pc || 0 : 0);
  const rm = (kg, r) => r <= 0 ? 0 : r === 1 ? kg : kg * (1 + r / 30); // Epley
  const faites = sets => sets.filter(s => s.ok && +s.r > 0);

  // Un point par séance terminée pour un exercice
  const histo = (seances, ex) => seances.filter(s => !s.on).flatMap(s => {
    const sets = s.x.filter(l => l.e === ex.id).flatMap(l => faites(l.sets));
    if (!sets.length) return [];
    const c = q => charge(q, ex.type, s.pc);
    const mieux = m => Math.max(...sets.map(m));
    return [{ d: s.d, t0: s.t0 || 0, id: s.id, rm: mieux(q => rm(c(q), +q.r)), max: mieux(c), vol: sets.reduce((a, q) => a + c(q) * +q.r, 0), rep: mieux(q => +q.r), sets }];
  }).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.t0 - b.t0);
  const moy = a => a.reduce((x, y) => x + y, 0) / a.length;
  // Compare les 3 dernières séances aux 3 précédentes
  const verdict = (h, cle) => {
    if (h.length < 4) return { v: 'attente', n: 4 - h.length };
    const k = Math.min(3, Math.floor(h.length / 2));
    const b = moy(h.slice(-k).map(p => p[cle])), a = moy(h.slice(-2 * k, -k).map(p => p[cle]));
    const e = a ? (b - a) / a * 100 : 0;
    return { v: e > 2 ? 'hausse' : e < -2 ? 'baisse' : 'plat', e };
  };

  // ---- Surcharge progressive ----
  // Au-delà de 10 répétitions on monte le poids. Un objectif de programme qui exclut 10 (6-8, 12-15) fixe son propre seuil.
  const seuil = obj => { const n = (String(obj || '').match(/\d+/g) || []).map(Number); return n.length && (n[0] > 10 || n.at(-1) < 10) ? n.at(-1) : 10; };
  const palier = (kg, ex) => +ex.pas > 0 ? +ex.pas : kg < 10 ? 1 : kg < 20 || /halt/i.test(ex.n.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ? 2 : kg >= 100 && MUSCLES[0][1].includes(ex.m1[0]) ? 5 : 2.5;
  // Séries faites la dernière fois -> ce qu'il faut viser aujourd'hui : {kg, r, haut (poids augmenté), ech (échauffement)}
  const conseil = (sets, ex, obj, pc) => {
    const s = seuil(obj), kgs = sets.map(q => +q.kg || 0), top = Math.max(0, ...kgs), prem = kgs.indexOf(top);
    return sets.map((q, i) => {
      const kg = kgs[i], r = +q.r;
      if (ex.type === 's') return { kg: 0, r: r + 5 };
      if (i < prem && kg < top * .7) return { kg, r, ech: true };
      if (kg <= 0 || r <= s) return { kg, r: r + 1 };
      const nv = +(kg + palier(kg, ex) * (r >= s + 5 ? 2 : 1)).toFixed(2), c = x => charge({ kg: x }, ex.type, pc);
      return { kg: nv, r: Math.max(Math.min(5, s), Math.min(s, Math.floor(30 * (rm(c(kg), r) / c(nv) - 1) + 1e-9))), haut: true };
    });
  };

  // Série qu'on vient de faire -> objectif de la suivante : {kg, r, sens (1 monte, -1 baisse, 0 garde)}. kgV : poids déjà écrit pour cette série.
  const suivant = (fait, ex, obj, pc, kgV) => {
    const r = +fait.r, kg = +fait.kg || 0, s = seuil(obj), n = (String(obj || '').match(/\d+/g) || []).map(Number), c = x => charge({ kg: x }, ex.type, pc);
    if (ex.type === 's') return { kg: 0, r: Math.max(r, n[0] || 0), sens: 0 };
    const bas = n.length > 1 ? Math.min(n[0], s) : n.length ? Math.max(1, Math.round(n[0] * .8)) : 0, est = k => Math.floor(30 * (rm(c(kg), r) / c(k) - 1) + 1e-9), p = palier(kg, ex);
    if (+kgV > 0 && +kgV !== kg && c(kg) > 0) return { kg: +kgV, r: Math.min(30, Math.max(1, est(+kgV))), sens: Math.sign(kgV - kg), ecrit: true };
    if (kg <= 0) return { kg: 0, r: Math.max(r, bas), sens: 0 };
    if (r > s) { const nv = +(kg + p * (r >= s + 5 ? 2 : 1)).toFixed(2); return { kg: nv, r: Math.max(Math.min(5, s), Math.min(s, est(nv))), sens: 1 }; }
    if (r < bas) { let nv = +(kg - p).toFixed(2); for (let i = 0; i < 3 && nv - p > 0 && est(nv) < bas; i++) nv = +(nv - p).toFixed(2); if (nv > 0) return { kg: nv, r: Math.min(s, Math.max(bas, est(nv))), sens: -1 }; }
    return { kg, r: Math.max(r, bas), sens: 0 };
  };

  // ---- Plat estimé par Claude à partir d'une photo ----
  const PLAT = NUT.filter(n => !['sel', 'agm', 'agp'].includes(n.k));
  const formePlat = () => `Une estimation grossière suffit, ne me pose pas de question. Réponds uniquement par un bloc de code JSON, sans rien autour, avec cette forme :
{"plat": "nom court", "poids_g": nombre, "remarque": "une phrase sur ce qui est le plus incertain", "v": {"kcal": nombre, "prot": nombre}}
Dans "v", mets les quantités pour TOUTE la portion mangée (pas pour 100 g), en nombres simples, avec ces clés : ${PLAT.map(n => `${n.k} (${n.n}, ${n.u})`).join(', ')}. Laisse de côté une clé que tu ne peux vraiment pas estimer.`;
  // Sans photo : l'appli envoie une image blanche, car l'APK et le relais attendent une image
  const demandeTexte = (texte, g, vegan, cru) => `Estime ce que contient ce que j'ai mangé, pour mon carnet de nutrition. Je n'ai pas de photo : l'image jointe est blanche, n'en tiens pas compte et n'en parle pas.
Ce que j'ai mangé, avec mes mots :
«««
${texte}
»»»
${g ? 'Poids total mangé : ' + g + ' g. Utilise ce poids.\n' : ''}Compte tout ce qui est cité et additionne. Respecte les quantités que je donne (grammes, cuillères, nombre, part d'une recette : ne compte alors que ma part). Pour le reste, prends une portion courante en France pour un adulte, avec l'huile ou la sauce habituelles de ce plat.
${cru ? 'Quand je donne des grammes de pâtes, riz, céréales ou légumes secs sans préciser, c\'est le poids cru.\n' : ''}${vegan ? 'Je mange vegan : suppose des ingrédients végétaux, sauf si je dis le contraire.\n' : ''}"poids_g" est le poids de tout ce que j'ai mangé, tel que servi dans l'assiette. Dans "remarque", dis surtout quelles quantités tu as supposées. Si le texte ne parle de rien qui se mange ou se boive, laisse "v" vide.
${formePlat()}`;
  const demandePlat = (texte, g, vegan, main) => `Estime ce que contient le plat de la photo, pour mon carnet de nutrition.
${texte ? 'Ce que c\'est : ' + texte + '\n' : ''}${g ? 'Quantité mangée : ' + g + ' g. Utilise ce poids.\n' : 'Je ne connais pas le poids : estime-le.\n'}${vegan ? 'Je mange vegan : suppose des ingrédients végétaux, sauf si je dis le contraire.\n' : ''}Si une main est visible à côté du plat, c'est la mienne : sers-t'en comme échelle pour juger la taille et le poids. ${main > 0 ? `Elle mesure ${main} cm` : 'Compte environ 18 cm'} du pli du poignet au bout du majeur. Elle ne fait pas partie du plat.
${formePlat()}`;
  // Renvoie {n, g, x (pour 100 g), note} ou {err}
  const lirePlat = t => {
    t = String(t || '');
    if (/pour mon carnet de nutrition/.test(t) && /avec ces clés/.test(t)) return { err: 'C\'est encore ma demande. Copie la réponse de Claude, puis reviens coller.' };
    let o; try { o = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { }
    if (!o?.v || typeof o.v !== 'object') return { err: 'Je ne trouve pas la réponse de Claude. Copie tout son message, puis réessaie.' };
    const val = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null, g = val(o.poids_g), v = k => val(o.v[k]);
    if (!(g > 0 && g <= 5000) || ['kcal', 'prot', 'gluc', 'lip'].some(k => v(k) == null)) return { err: 'Il manque le poids ou les calories dans cette réponse. Demande à Claude de la refaire.' };
    if (v('kcal') > g * 9.1 || v('prot') + v('gluc') + v('lip') > g * 1.05) return { err: 'Ces chiffres sont impossibles pour ce poids. Demande à Claude de les refaire.' };
    const x = NUT.map(n => { const q = n.k === 'sel' ? (v('na') == null ? null : v('na') / 400) : v(n.k); return q == null ? null : +(q * 100 / g).toPrecision(4); });
    return { n: String(o.plat || 'Plat estimé').slice(0, 80), g, x, note: typeof o.remarque === 'string' ? o.remarque.slice(0, 300) : '' };
  };

  // ---- Étiquette lue par Claude sur une photo ----
  const ETQ = ['kcal', 'lip', 'ags', 'gluc', 'sucres', 'fibres', 'prot', 'sel', 'na', 'ca', 'fe', 'b12', 'd', 'i', 'zn', 'b2', 'ala', 'c', 'mg', 'b9', 'b6', 'b1', 'b3', 'e', 'a', 'se', 'k'];
  const demandeEtiq = nom => `Recopie le tableau nutritionnel de l'emballage en photo, pour mon carnet de nutrition.
${nom ? 'Produit : ' + nom + '\n' : ''}Recopie seulement ce qui est écrit : n'estime rien et ne complète pas de mémoire. Laisse de côté une valeur absente, cachée ou illisible.
S'il y a plusieurs colonnes, lis celle pour 100 g ou 100 ml, jamais celle de la portion. S'il n'y a que la portion, lis-la et mets son poids dans "pour_g". Calories en kcal, pas en kJ. Vitamines et minéraux : la quantité, pas le pourcentage des apports. « < 0,5 g » ou « traces » : mets 0.
Réponds uniquement par un bloc de code JSON, sans rien autour, avec cette forme :
{"nom": "nom et marque s'ils sont lisibles, sinon null", "pour_g": 100, "portion_g": nombre ou null, "proche": "aliment courant le plus proche, en 1 à 3 mots simples, sans marque (ex. : tofu nature, boisson soja, pois chiche cuit)", "animal": true si la liste d'ingrédients visible contient un ingrédient d'origine animale, false si elle n'en contient pas, null si elle n'est pas visible, "remarque": "ce qui est mal lisible, sinon chaîne vide", "v": {"kcal": nombre, "lip": nombre}}
Clés de "v" : ${ETQ.map(k => `${k} (${NUT[IX[k]].n}, ${NUT[IX[k]].u})`).join(', ')}.`;
  // Renvoie {n, o (pour 100 g), por, proche, animal, note, alerte} ou {err}
  const lireEtiq = t => {
    t = String(t || ''); let r; try { r = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { }
    if (!r?.v || typeof r.v !== 'object') return { err: 'illisible' };
    const val = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null, txt = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '', pour = r.pour_g == null ? 100 : val(r.pour_g), o = {};
    if (!(pour > 0 && pour <= 1000)) return { err: 'illisible' };
    for (const k of ETQ) { const v = val(r.v[k]); if (v != null) o[k] = +(v * 100 / pour).toPrecision(4); }
    if (o.sel == null && o.na != null) o.sel = +(o.na / 400).toPrecision(3); delete o.na;
    if (!['kcal', 'lip', 'gluc', 'prot'].some(k => o[k] != null)) return { err: 'illisible' };
    // Chiffres qui ne vont pas ensemble : souvent des kJ pris pour des kcal, ou la mauvaise colonne
    const s = (o.lip || 0) + (o.gluc || 0) + (o.prot || 0), e = 9 * o.lip + 4 * o.gluc + 4 * o.prot + 2 * (o.fibres || 0);
    const alerte = o.kcal > 930 || s > 102 || o.ags > o.lip + .2 || o.sucres > o.gluc + .2 || Math.abs(o.kcal - e) > Math.max(30, e * .25);
    const por = val(r.portion_g);
    return { n: txt(r.nom, 80), o, por: por > 0 && por <= 2000 ? por : null, proche: txt(r.proche, 60), animal: r.animal === true, note: txt(r.remarque, 200), alerte };
  };

  // ---- Étiquette d'un complément ----
  const CPL = NUT.filter(n => (n.f === 'v' || n.f === 'o') && n.k !== 'na' || ['epa', 'ala', 'prot'].includes(n.k)).map(n => n.k);
  const demandeCompl = nom => `Recopie l'étiquette du complément alimentaire en photo, pour mon carnet de nutrition.
${nom ? 'Produit : ' + nom + '\n' : ''}Recopie seulement ce qui est écrit : n'estime rien et ne complète pas de mémoire. Laisse de côté une valeur absente, cachée ou illisible.
Garde les quantités et les unités telles qu'elles sont imprimées, sans convertir ni diviser. Fais bien la différence entre µg (ou mcg) et mg.
Pour un minéral, prends la quantité de l'élément (« dont magnésium 100 mg »), pas celle du sel (« bisglycinate 1000 mg »). Pour les oméga-3, additionne EPA et DHA, pas le poids d'huile.
Réponds uniquement par un bloc de code JSON, sans rien autour, avec cette forme :
{"nom": "nom et marque s'ils sont lisibles, sinon null", "unite": "gélule, comprimé, goutte, dose, g…", "valeurs_pour": nombre d'unités pour lequel les quantités sont données, "par_jour": nombre total d'unités conseillé par jour de prise, ou null si ce n'est pas écrit, "jours_semaine": nombre de jours de prise par semaine (7 = tous les jours, 1 = une fois par semaine, 0.25 = une fois par mois), ou null si ce n'est pas écrit, "animal": "oui", "non" ou "doute", "animal_quoi": "ingrédient en cause, sinon chaîne vide", "autres": ["substances actives sans clé ci-dessous, avec leur quantité (ex. : créatine 3 g, vitamine K2 75 µg)"], "remarque": "ce qui est mal lisible, sinon chaîne vide", "v": {"b12": [quantité, "unité", pourcentage des apports de référence ou null]}}
"animal" : "oui" pour un ingrédient animal (gélatine sans précision, huile de poisson, lanoline…), "non" si c'est écrit vegan ou si tout est végétal, "doute" si l'origine n'est pas précisée (vitamine D3 par exemple) ou si la liste n'est pas visible.
Clés de "v" : ${CPL.map(k => `${k} (${NUT[IX[k]].n})`).join(', ')}.`;
  // Apports de référence imprimés sur les étiquettes [Europe, États-Unis] : le pourcentage permet de repérer un mg lu à la place d'un µg
  const VNR = { a: [800, 900], d: [5, 20], e: [12, 15], k1: [75, 120], c: [80, 90], b1: [1.1, 1.2], b2: [1.4, 1.3], b3: [16, 16], b5: [6, 5], b6: [1.4, 1.7], b9: [200, 400], b12: [2.5, 2.4], k: [2000, 4700], ca: [800, 1300], p: [700, 1250], mg: [375, 420], fe: [14, 18], zn: [10, 11], cu: [1, .9], mn: [2, 2.3], se: [55, 55], i: [150, 150] };
  const UI = { d: .025, a: .3, e: .67 }, MASSE = { g: 1e6, mg: 1e3, 'µg': 1 };
  const enUnite = (k, q, u) => {
    u = String(u || '').toLowerCase().replace(/\u03bc/g, 'µ').replace(/^(mcg|ug)\b/, 'µg').trim();
    if (/^(ui|iu)\b/.test(u)) return UI[k] ? q * UI[k] : null;
    const m = u.match(/^(µg|mg|g)(?![a-z])/); return m ? q * MASSE[m[1]] / MASSE[NUT[IX[k]].u] : null;
  };
  // Renvoie {n, v (par jour de prise), u, par, sem, dit (rythme écrit sur l'emballage), animal, quoi, autres, note, douteux (clés à vérifier)} ou {err}
  const lireCompl = t => {
    t = String(t || ''); let r; try { r = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { }
    if (!r || typeof r !== 'object' || !r.v || typeof r.v !== 'object') return { err: 'illisible' };
    const pos = (v, max) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? v : null, txt = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
    const pour = pos(r.valeurs_pour, 1000) || 1, parLu = pos(r.par_jour, 1000), par = parLu || pour, semLu = pos(r.jours_semaine, 7), v = {}, douteux = [];
    for (const k of CPL) {
      const [q, u, pct] = Array.isArray(r.v[k]) ? r.v[k] : [], n = pos(q, 1e7); if (!n) continue;
      const x = enUnite(k, n, u); if (x == null) { douteux.push(k); continue; }
      if (pos(pct, 1e7) && VNR[k] && !VNR[k].some(ref => Math.abs(x / ref * 100 / pct - 1) < .2)) douteux.push(k);
      v[k] = +(x * par / pour).toPrecision(4);
    }
    const autres = (Array.isArray(r.autres) ? r.autres : []).map(a => txt(a, 60)).filter(Boolean).slice(0, 8);
    if (!Object.keys(v).length) return { err: autres.length ? 'vide' : 'illisible' };
    return { n: txt(r.nom, 80), v, u: txt(r.unite, 20).toLowerCase() || 'unité', par, sem: semLu || 7, dit: !!(parLu && semLu), animal: ['oui', 'non'].includes(r.animal) ? r.animal : 'doute', quoi: txt(r.animal_quoi, 80), autres, note: txt(r.remarque, 200), douteux };
  };

  // Enchaînement des programmes : {faits (rangs déjà faits dans ce tour), suiv (rang du prochain), rang(séance)}
  const enchaine = (progs, seances) => {
    const nom = s => String(s || '').trim().toLowerCase(), n = progs.length, rang = s => { const i = progs.findIndex(p => p.id === s.t); return i >= 0 ? i : progs.findIndex(p => nom(p.n) === nom(s.n)); };
    let faits = new Map(), der = -1;
    for (const s of seances.filter(s => !s.on).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.t0 || 0) - (b.t0 || 0))) {
      const i = rang(s); if (i < 0) continue;
      if (faits.has(i) || der === n - 1) faits = new Map(); // nouveau tour
      faits.set(i, s.d); der = i;
    }
    let suiv = n ? (der + 1) % n : -1;
    if (der >= 0 && der < n - 1) for (let k = 1; k < n; k++) { const i = (der + k) % n; if (!faits.has(i)) { suiv = i; break; } }
    return { faits, suiv, rang };
  };

  const MUSCLES = [
    ['Jambes', ['Quadriceps', 'Ischios', 'Fessiers', 'Adducteurs', 'Mollets']], ['Pectoraux', ['Pectoraux']], ['Dos', ['Grand dorsal', 'Haut du dos', 'Lombaires']],
    ['Épaules', ['Épaules']], ['Bras', ['Biceps', 'Triceps', 'Avant-bras']], ['Tronc', ['Abdos']]
  ];
  // Séries par muscle : 1 pour un muscle principal, 0,5 pour un secondaire. Un groupe compte au plus 1 par série.
  const volume = (seances, exo, du, au) => {
    const m = {}, g = {}, ton = {};
    let total = 0, tonnage = 0;
    for (const s of seances) {
      if (s.on || s.d < du || s.d > au) continue;
      for (const l of s.x) {
        const e = exo(l.e); if (!e) continue;
        const ok = faites(l.sets), n = ok.length;
        const kg = e.type === 's' ? 0 : ok.reduce((a, q) => a + charge(q, e.type, s.pc) * +q.r, 0);
        total += n; tonnage += kg;
        const poids = {};
        (e.m2 || []).forEach(x => poids[x] = .5); (e.m1 || []).forEach(x => poids[x] = 1);
        for (const x in poids) m[x] = (m[x] || 0) + n * poids[x];
        for (const [nom, ms] of MUSCLES) {
          const w = Math.max(0, ...ms.map(x => poids[x] || 0));
          if (w) { g[nom] = (g[nom] || 0) + n * w; ton[nom] = (ton[nom] || 0) + kg * w; }
        }
      }
    }
    return { m, g, ton, total, tonnage };
  };

  const X = (id, n, m1, m2 = '', type = 'kg') => ({ id, n, m1: m1.split(','), m2: m2 ? m2.split(',') : [], type });
  const EXOS = [
    X('squat', 'Squat barre', 'Quadriceps,Fessiers', 'Ischios,Adducteurs,Lombaires'), X('front', 'Front squat', 'Quadriceps', 'Fessiers,Abdos'), X('presse', 'Presse à cuisses', 'Quadriceps,Fessiers', 'Ischios'),
    X('hack', 'Hack squat', 'Quadriceps', 'Fessiers'), X('bulgare', 'Squat bulgare', 'Quadriceps,Fessiers', 'Ischios'), X('fentes', 'Fentes', 'Quadriceps,Fessiers', 'Ischios'),
    X('legext', 'Leg extension', 'Quadriceps'), X('legcurl', 'Leg curl', 'Ischios'), X('rdl', 'Soulevé de terre roumain', 'Ischios,Fessiers', 'Lombaires'),
    X('sdt', 'Soulevé de terre', 'Ischios,Fessiers,Lombaires', 'Quadriceps,Haut du dos,Avant-bras'), X('hip', 'Hip thrust', 'Fessiers', 'Ischios'), X('add', 'Adducteurs machine', 'Adducteurs'),
    X('mollet', 'Mollets debout', 'Mollets'), X('molleta', 'Mollets assis', 'Mollets'),
    X('dc', 'Développé couché barre', 'Pectoraux', 'Triceps,Épaules'), X('dch', 'Développé couché haltères', 'Pectoraux', 'Triceps,Épaules'), X('di', 'Développé incliné', 'Pectoraux', 'Épaules,Triceps'),
    X('ecarte', 'Écarté à la poulie', 'Pectoraux'), X('pompes', 'Pompes', 'Pectoraux', 'Triceps,Épaules', 'pc'), X('dips', 'Dips', 'Pectoraux,Triceps', 'Épaules', 'pc'),
    X('traction', 'Tractions', 'Grand dorsal', 'Biceps,Haut du dos', 'pc'), X('tirage', 'Tirage vertical', 'Grand dorsal', 'Biceps,Haut du dos'), X('rowb', 'Rowing barre', 'Haut du dos,Grand dorsal', 'Biceps,Lombaires'),
    X('rowh', 'Rowing haltère', 'Grand dorsal,Haut du dos', 'Biceps'), X('rowp', 'Tirage horizontal poulie', 'Haut du dos,Grand dorsal', 'Biceps'), X('face', 'Face pull', 'Haut du dos,Épaules'),
    X('shrug', 'Shrugs', 'Haut du dos', 'Avant-bras'), X('lomb', 'Extension lombaire', 'Lombaires', 'Fessiers,Ischios', 'pc'),
    X('dm', 'Développé militaire', 'Épaules', 'Triceps'), X('dmh', 'Développé épaules haltères', 'Épaules', 'Triceps'), X('lat', 'Élévations latérales', 'Épaules'), X('ois', 'Oiseau', 'Épaules', 'Haut du dos'),
    X('curl', 'Curl barre', 'Biceps', 'Avant-bras'), X('curlh', 'Curl haltères', 'Biceps', 'Avant-bras'), X('marteau', 'Curl marteau', 'Biceps,Avant-bras'), X('pupitre', 'Curl pupitre', 'Biceps'),
    X('trip', 'Extension triceps poulie', 'Triceps'), X('barfront', 'Barre au front', 'Triceps'), X('tnuque', 'Extension triceps nuque', 'Triceps'), X('dcserre', 'Développé couché serré', 'Triceps', 'Pectoraux,Épaules'),
    X('crunch', 'Crunch poulie', 'Abdos'), X('releve', 'Relevé de jambes', 'Abdos', '', 'pc'), X('gainage', 'Gainage', 'Abdos', '', 's')
  ];

  root.Calc = { NUT, IX, SUIVI, kcalCible, cibles, somme, pesesCrus, bilan, etat, apportSupp, b12Equiv, iso, jour, plus, lundi, charge, rm, faites, histo, verdict, seuil, palier, conseil, suivant, enchaine, demandePlat, demandeTexte, lirePlat, demandeEtiq, lireEtiq, demandeCompl, lireCompl, volume, MUSCLES, EXOS };
})(typeof module === 'undefined' ? window : module.exports);
