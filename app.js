{
const C = window.Calc, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const f = (v, d) => (v ?? 0).toLocaleString('fr-FR', { maximumFractionDigits: d ?? (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2) });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const auj = () => C.iso(new Date());
const dateFr = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => C.jour(d).toLocaleDateString('fr-FR', o);
const court = d => dateFr(d, { day: 'numeric', month: 'short' });
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe');
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- Données ---------- */
const docs = {};          // id -> document
const attente = new Map(); // id -> dernière version à écrire
let col = null, local = false, pret = false, enCours = false;
const CLE = 'nutrition-seances-v1';
const NATIF = window.Natif || null; // présent seulement dans l'appli Android

const note = t => { $('#note').hidden = !t; $('#note').textContent = t || ''; };
let tt; const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2600); };

const ecrire = async () => {
  if (enCours) return; enCours = true;
  while (attente.size) {
    const [id, v] = attente.entries().next().value;
    try {
      for (let essai = 0; ; essai++) {
        try { v ? await col.doc(id).set(v) : await col.doc(id).delete(); break; }
        catch (e) { if (essai >= 2 || !['unavailable', 'resource_exhausted'].includes(e?.code)) throw e; await new Promise(r => setTimeout(r, 1500 * (essai + 1))); }
      }
      if (attente.get(id) === v) attente.delete(id);
      note('');
    } catch (e) {
      note(e?.code === 'quota_exceeded' ? 'Espace de sauvegarde plein : la dernière modification n\'est pas enregistrée.' : 'La dernière modification n\'est pas encore enregistrée. Vérifie ta connexion : je réessaie à la prochaine saisie.');
      break;
    }
  }
  enCours = false;
};
const put = (id, v) => {
  if (!pret) { toast('Tes données ne sont pas encore chargées, réessaie dans un instant.'); return false; }
  if (v) docs[id] = v; else delete docs[id];
  if (NATIF) { if (!NATIF.ecrire(JSON.stringify(docs))) note('Le téléphone n\'a pas pu enregistrer la dernière modification. Vérifie l\'espace libre.'); }
  else if (local) { try { localStorage.setItem(CLE, JSON.stringify(docs)); } catch { note('Ce navigateur refuse la sauvegarde.'); } }
  else { attente.set(id, v ? clone(v) : null); ecrire(); }
  return true;
};
const tous = k => Object.values(docs).filter(d => d.k === k);

const ouvrirStock = async () => {
  if (NATIF) {
    // Fichier illisible : on n'ouvre pas l'écriture, pour ne pas écraser ce qui existe.
    try { Object.assign(docs, JSON.parse(NATIF.lire() || '{}')); pret = true; } catch { note('Tes données n\'ont pas pu être lues. Ferme et rouvre l\'appli, rien n\'a été effacé.'); }
    return rendre();
  }
  const enLocal = msg => {
    local = pret = true;
    try { Object.assign(docs, JSON.parse(localStorage.getItem(CLE) || '{}')); } catch { }
    note(msg); rendre();
  };
  if (!window.claude?.use) return enLocal('Mode local : tes données restent dans ce navigateur.');
  const lent = setTimeout(() => note('La sauvegarde ne répond pas encore. Patiente ou vérifie ta connexion.'), 10000);
  try {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    const id = db && user ? await user.id() : null;
    if (!id) { clearTimeout(lent); return enLocal('Sauvegarde en ligne indisponible : tes données restent dans ce navigateur.'); }
    col = db.collection('data/users/' + id);
    col.onSnapshot(s => {
      const vus = new Set();
      for (const d of s.docs) { vus.add(d.id); if (!attente.has(d.id) && !(brouillon && brouillon.id === d.id)) docs[d.id] = clone(d.data()); }
      if (!s.metadata.fromCache) {
        for (const id of Object.keys(docs)) if (!vus.has(id) && !attente.has(id) && !(brouillon && brouillon.id === id)) delete docs[id];
        if (!pret) { pret = true; clearTimeout(lent); note(''); }
      }
      rafraichir();
    }, () => { clearTimeout(lent); pret = false; note('Connexion à la sauvegarde perdue. Recharge la page pour continuer.'); });
  } catch { clearTimeout(lent); enLocal('Sauvegarde en ligne indisponible : tes données restent dans ce navigateur.'); }
};

/* ---------- Aliments ---------- */
let base = [], parCode = new Map();
const chargerAliments = async () => {
  const r = await (await fetch('foods.json')).json();
  base = r.map(([id, n, ray, v, x]) => { n = n.replace(/, pulpe(?=,)/, ''); return { id, n, ray, v, x, q: norm(n) }; });
  parCode = new Map(base.map(a => [a.id, a]));
  // Les versions crues gardent leur identifiant : les repas déjà notés profitent de la correction
  for (const c of C.pesesCrus(parCode)) {
    const b = parCode.get(c.de); let a = parCode.get(c.id); if (!a) { a = { id: c.id, ray: b.ray, v: b.v, q: '' }; base.push(a); parCode.set(c.id, a); }
    Object.assign(a, { n: c.n, x: c.x, q: norm(c.n) + (a.q ? ' ' + a.q : '') + ' sec', cru: true, cuit: c.de, k: c.k }); if (b) b.crue ||= c.id;
  }
};
const aliment = id => parCode.get(id) || (docs[id] ? { ...docs[id], id, v: 1, perso: true } : null);
const lignesDe = j => Object.values(j?.m || {}).flat().map(l => ({ l, x: aliment(l.f)?.x, g: l.g })).filter(l => l.x);
const PORTIONS = [
  [/\(poids (cru|sec)\)$/, [['1 petite portion', 60], ['1 portion', 80], ['1 grosse portion', 120]]],
  [/^huile/, [['1 c. à café', 5], ['1 c. à soupe', 10]]], [/^sel /, [['1 pincée', .5], ['1 c. à café', 5]]], [/levure alim|germe de ble|sesame, gr|lin, |chia|cacao/, [['1 c. à café', 4], ['1 c. à soupe', 10]]],
  [/spiruline|sechee ou desh/, [['1 c. à café', 3], ['1 feuille', 2.5]]], [/beurre de caca|tahin|confiture|sirop d|houmous|guacamole|margarine|ketchup|sauce|moutarde|harissa/, [['1 c. à café', 8], ['1 c. à soupe', 18]]],
  [/noix du bresil/, [['1 noix', 5]]], [/^(amande|noix|noisette|cacahuete|pistache|tournesol|pignon)/, [['1 poignée', 30]]], [/^boisson|^jus|^eau|^the|^cafe|biere|^vin|nectar/, [['1 verre', 200], ['1 bol', 300], ['1 bouteille', 500]]],
  [/pain de mie|biscotte|tartine/, [['1 tranche', 30], ['2 tranches', 60]]], [/^pain/, [['1 tranche', 40], ['1/4 de baguette', 63]]], [/flocon|muesli|petales|cereales/, [['1 bol', 50]]],
  [/tofu soyeux|dessert/, [['1 pot', 100], ['1 grand pot', 200]]], [/tofu|tempeh|seitan/, [['1 portion', 100], ['1 bloc', 200]]], [/steak|galette|nuggets|hache|boulette|escalope|saucisse/, [['1 pièce', 90], ['2 pièces', 180]]],
  [/(riz|pates|quinoa|boulgour|couscous|semoule|lentille|haricot (rouge|blanc)|pois chiche).*cuit/, [['1 petite assiette', 150], ['1 assiette', 250]]],
  [/chocolat/, [['1 carré', 10], ['1 rangée', 30]]], [/pomme de terre|patate/, [['1 moyenne', 150], ['1 assiette', 250]]], [/, seche$|, sec$/, [['1 poignée', 30], ['1 portion', 70]]], [/^(banane|pomme|orange|poire|peche|nectarine)/, [['1 fruit', 130]]], [/kiwi|clementine|abricot|prune|figue/, [['1 fruit', 75]]], [/datte/, [['1 datte', 8]]], [/avocat/, [['1/2 avocat', 80], ['1 avocat', 160]]],
  [/soupe/, [['1 bol', 300]]], [/pizza/, [['1/2 pizza', 200], ['1 pizza', 400]]], [/, (cru|crue|crus|crues)$/, [['1 portion', 150], ['1 petite portion', 80]]]
];
const portions = a => a.por ? [[a.porN || '1 portion', a.por]] : (PORTIONS.find(([r]) => r.test(norm(a.n)))?.[1] || [['1 portion', 150]]);
const REPAS = [['pd', 'Petit-déjeuner'], ['dj', 'Déjeuner'], ['dn', 'Dîner'], ['co', 'Encas / goûter']];
const profil = () => docs.profil || {}, peseCru = () => profil().cru !== false;
const supps = () => tous('c');

/* Aliments végétaux proposés pour combler un manque : [code, grammes, portion] */
const IDEES = [['20589', 200, 'une assiette'], ['20587', 200, 'une assiette'], ['20507', 150], ['20503', 150], ['20502', 150], ['20904', 125, 'un demi-bloc'], ['20917', 100], ['20591', 100], ['9341', 180], ['9311', 50, 'un bol'], ['9103', 180], ['7110', 80, 'deux tranches'],
  ['15000', 30, 'une poignée'], ['15005', 30, 'une poignée'], ['15008', 5, 'une noix'], ['15055', 30, 'une poignée'], ['15011', 30, 'une poignée'], ['15203', 20, 'une c. à soupe'], ['15034', 10, 'une c. à soupe, moulues'], ['15047', 15, 'une c. à soupe'], ['15202', 20],
  ['20027', 150], ['20219', 150], ['20006', 150], ['20221', 150], ['4102', 200], ['20009', 100], ['20087', 100], ['13021', 80, 'un fruit'], ['13034', 150, 'un fruit'], ['13005', 120, 'un fruit'], ['13004', 80, 'un demi'], ['20125', 100], ['17130', 10, 'une c. à soupe'],
  ['17180', 5, 'une c. à café'], ['17110', 10, 'une c. à soupe'], ['9660', 10, 'une c. à soupe'], ['11009', 10, 'une c. à soupe'], ['18901', 250, 'un grand verre'], ['20037', 150], ['13013', 40], ['11014', 10], ['18100', 10], ['31074', 20, 'deux carrés']];
const idees = k => {
  const i = C.IX[k];
  return IDEES.map(([id, g, p]) => { const a = aliment(id), c = peseCru() && a?.crue && aliment(a.crue); return c ? { a: c, g: Math.round(g / c.k / 5) * 5, c: g } : { a, g, p }; }).filter(o => o.a?.x[i] > 0).map(o => ({ ...o, q: o.a.x[i] * o.g / 100 })).sort((a, b) => b.q - a.q).slice(0, 4);
};
const CONSEIL = {
  b12: 'Sert aux globules rouges et au système nerveux. Aucun aliment végétal n\'en apporte de façon fiable (ni les algues, ni la spiruline) : en vegan, un complément ou des produits enrichis sont indispensables, tous les jours ou à forte dose une fois par semaine.',
  d: 'Sert aux os, aux muscles et à l\'immunité. Le soleil en produit l\'été, mais très peu en France d\'octobre à mars, et l\'appli ne compte pas cette part. Champignons et produits enrichis aident un peu ; un complément (D2 ou D3 de lichen) est souvent utile l\'hiver.',
  i: 'Indispensable à la thyroïde. Le plus simple est de saler avec du sel iodé, sans augmenter la dose. Les algues en contiennent des quantités très variables, le kombu parfois beaucoup trop : évite d\'en manger tous les jours.',
  fe: 'Transporte l\'oxygène, donc joue sur ton endurance et ta récupération. Le fer végétal s\'absorbe moins bien : ajoute de la vitamine C au même repas (citron, kiwi, poivron) et garde thé et café à distance des repas. Pas de complément sans prise de sang.',
  zn: 'Immunité, cicatrisation, synthèse des protéines. Les phytates des céréales et légumineuses freinent son absorption, d\'où une cible plus haute. Trempage, germination, pain au levain et tempeh l\'améliorent.',
  ca: 'Os et contraction musculaire. Compte surtout sur les boissons végétales enrichies (à secouer), le tofu au calcium, le chou frisé, les amandes et certaines eaux. Les épinards en contiennent, mais tu l\'absorbes mal.',
  se: 'Antioxydant, utile à la thyroïde. Les sols européens en sont pauvres. Une noix du Brésil suffit souvent ; pas plus de deux ou trois par jour, car l\'excès est toxique.',
  ala: 'Oméga-3 essentiel. Une cuillère de lin moulu, de chia ou d\'huile de colza par jour couvre le besoin.',
  epa: 'Les végétaux terrestres n\'en contiennent pas et le corps en fabrique peu à partir de l\'ALA. L\'huile de microalgues est la source vegan ; à considérer surtout si tu manges peu d\'ALA.',
  prot: 'Entretien et construction musculaire. Répartis-les sur la journée et varie légumineuses, soja et céréales. La cible dépend de ton poids et se règle dans le profil.',
  b2: 'Production d\'énergie. Souvent basse sans laitages : levure alimentaire, amandes, champignons et boissons enrichies aident.',
  a: 'Vision, peau, immunité. Les légumes orange et vert foncé en fournissent sous forme de bêta-carotène, mieux absorbé avec un peu de gras.',
  c: 'Antioxydant, aide à absorber le fer. Mange chaque jour un fruit ou un légume cru.', e: 'Protège les graisses des cellules. Huiles de germe de blé ou de tournesol, amandes, graines de tournesol.',
  k1: 'Coagulation. Une portion de légumes verts suffit. Demande un avis médical avant de changer tes apports si tu prends un anticoagulant de type AVK.', b1: 'Transforme les glucides en énergie. Céréales complètes et légumineuses.', b3: 'Énergie. Une partie vient des protéines : l\'appli en ajoute une estimation.',
  b5: 'Énergie et hormones. Avocat, champignons, légumineuses.', b6: 'Métabolisme des protéines. Banane, pois chiches, pommes de terre.', b9: 'Renouvellement des cellules. Légumineuses et légumes verts.',
  mg: 'Muscles et système nerveux. Graines, oléagineux, cacao, céréales complètes, légumineuses.', k: 'Contraction musculaire et tension artérielle. Fruits, légumes, pommes de terre, légumineuses.', p: 'Os et énergie, rarement insuffisant.',
  cu: 'Aide à utiliser le fer. Oléagineux, légumineuses, cacao.', mn: 'Antioxydant, très présent dans les céréales complètes.', la: 'Oméga-6 essentiel, présent dans les huiles de tournesol et de soja.',
  fibres: 'Transit et microbiote. Augmente progressivement, en buvant assez.', ags: 'À limiter : huile de coco, huile de palme, viennoiseries, simili-fromages.', na: 'À limiter. Les simili-carnés, sauces, pain et bouillons en contiennent beaucoup. Après une séance avec forte transpiration, le besoin monte.'
};
const ETATS = { bas: 'Insuffisant', juste: 'Un peu juste', flou: 'Donnée incertaine', ok: 'Couvert', haut: 'Trop élevé' };

/* ---------- État de l'écran ---------- */
let ui = { tab: 'nutrition', n: 'journal', s: 'seances', d: auj(), per: 1, filtre: 'tous', sem: C.lundi(auj()), exo: null, pvue: 'tous', pper: 90, ptri: '', psel: null, ppt: null, mes: 'rm', grp: 'Jambes', vegan: true, mois: auj().slice(0, 8) + '01' };
let brouillon = null; // séance ou programme ouvert dans l'éditeur
let vivant = null;    // ResizeObserver du graphique
const SOUS = { nutrition: [['journal', 'Journal'], ['bilan', 'Bilan vitamines'], ['supp', 'Compléments'], ['produits', 'Mes produits']], seances: [['seances', 'Séances'], ['progres', 'Progression'], ['volume', 'Volume'], ['exos', 'Exercices']] };
window.claude?.hot?.snapshot?.(() => ({ ui }));

let sale = false;
const occupe = () => $('#dlg').open || (document.activeElement && $('#vue').contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName));
const rafraichir = () => { if (occupe()) sale = true; else { sale = false; rendre(); } };
document.addEventListener('focusout', () => setTimeout(() => { if (sale && !occupe()) { sale = false; rendre(); } }, 0));

const rendre = () => {
  cacheExos = null;
  const cle = ui.tab === 'nutrition' ? 'n' : 's';
  for (const k of ['nutrition', 'seances']) ui.tab === k ? $('#nav-' + k).setAttribute('aria-current', 'page') : $('#nav-' + k).removeAttribute('aria-current');
  $('#sub').innerHTML = SOUS[ui.tab].map(([k, n]) => `<button data-a="sous:${k}" ${ui[cle] === k ? 'aria-current="page"' : ''}>${n}</button>`).join('');
  if (vivant) { vivant.disconnect(); vivant = null; }
  if (!pret && !Object.keys(docs).length) return;
  if (ui.tab === 'nutrition' && !base.length) { $('#vue').innerHTML = '<p class="vide">Chargement de la table des aliments…</p>'; return; }
  const ouverts = $$('details[open][id]').map(d => d.id);
  $('#vue').innerHTML = (ui.tab === 'nutrition' ? { journal: vJournal, bilan: vBilan, supp: vSupp, produits: vProduits }[ui.n] : brouillon ? (brouillon.k === 's' ? vSeance : vProg) : { seances: vSeances, progres: vProgres, volume: vVolume, exos: vExos }[ui.s])();
  ouverts.forEach(id => { const d = document.getElementById(id); if (d) d.open = true; });
  if (ui.tab === 'seances' && !brouillon && ui.s === 'progres') tracerProgres();
  if (ui.tab === 'seances' && !brouillon && ui.s === 'volume') tracerVolume();
};

/* ---------- Nutrition : journal ---------- */
const jourDoc = d => docs['j-' + d] || { k: 'j', d, m: {} };
const total = d => {
  const s = C.somme(lignesDe(jourDoc(d))), sp = C.apportSupp(supps(), d).o;
  return C.NUT.map((n, i) => s.lo[i] + (sp[n.k] || 0));
};
const barre = (nom, v, t, u, cl = '') => `<div class="${cl}"><div class="row sp"><span>${nom}</span><span class="sm">${f(v, v < 10 ? 1 : 0)} / ${f(t, 0)} ${u}</span></div><div class="bar"><i style="width:${Math.min(100, t ? v / t * 100 : 0)}%"></i></div></div>`;
const protDe = l => (l || []).reduce((a, x) => a + Math.max(0, aliment(x.f)?.x[C.IX.prot] || 0) * x.g / 100, 0);
const vProteines = (j, cible) => {
  const l = REPAS.map(([k, n]) => {
    const h = []; for (let i = 1; i <= 7; i++) { const r = jourDoc(C.plus(ui.d, -i)).m[k]; if (r?.length) h.push(protDe(r)); }
    return { n, v: protDe(j.m[k]), moy: h.length ? h.reduce((a, b) => a + b, 0) / h.length : null };
  }), tot = l.reduce((a, x) => a + x.v, 0), max = Math.max(cible / 4, ...l.map(x => Math.max(x.v, x.moy || 0)));
  return `<section class="bloc" id="prot"><div class="row sp"><h2>Protéines par repas</h2><b>${f(tot, 0)} / ${f(cible, 0)} g</b></div>
  <div class="prots">${l.map(x => `<div><div class="row sp"><span>${x.n}</span><b>${f(x.v, 0)} g</b></div><div class="jp"><i style="width:${x.v / max * 100}%"></i>${x.moy ? `<u style="left:${Math.min(99.5, x.moy / max * 100)}%"></u>` : ''}</div>${x.moy == null ? '' : `<span class="sm mut">En moyenne ${f(x.moy, 0)} g</span>`}</div>`).join('')}</div>
  <p class="sm mut" style="margin-top:14px">${l.some(x => x.moy) ? 'Le trait marque ta moyenne sur les 7 jours d\'avant. ' : ''}Répartie en quatre, ta cible ferait ${f(cible / 4, 0)} g par repas.</p></section>`;
};
const nomJour = d => d === auj() ? 'Aujourd\'hui' : d === C.plus(auj(), -1) ? 'Hier' : dateFr(d, { weekday: 'short', day: 'numeric', month: 'short' });
const vJournal = () => {
  const j = jourDoc(ui.d), v = total(ui.d), T = C.cibles(profil()), I = C.IX, kc = v[0], reste = T.kcal.t - kc, tour = 2 * Math.PI * 86;
  const lbl = nomJour(ui.d);
  const hier = REPAS.filter(([k]) => jourDoc(C.plus(ui.d, -1)).m[k]?.length).map(([k]) => k);
  return `<section class="band"><div class="in">
    <div class="row date"><button class="ico" data-a="date:-1" aria-label="Jour précédent">‹</button><b>${lbl}</b><button class="ico" data-a="date:1" aria-label="Jour suivant">›</button>${ui.d !== auj() ? '<button class="sec" data-a="date:0">Aujourd\'hui</button>' : ''}</div>
    <div class="jour"><div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="86" fill="none" stroke="var(--band2)" stroke-width="16"/><circle cx="100" cy="100" r="86" fill="none" stroke="var(--acc)" stroke-width="16" stroke-linecap="round" stroke-dasharray="${Math.min(1, kc / T.kcal.t) * tour} ${tour}" transform="rotate(-90 100 100)" ${kc ? '' : 'opacity="0"'}/></svg><div><b>${f(Math.abs(reste), 0)}</b><span>kcal ${reste >= 0 ? 'restantes' : 'en plus'}</span><span class="sm mut">${f(kc, 0)} / ${f(T.kcal.t, 0)}</span></div></div>
    <div class="macros">${barre('Protéines', v[I.prot], T.prot.t, 'g')}${barre('Glucides', v[I.gluc], T.gluc.t, 'g')}${barre('Lipides', v[I.lip], T.lip.t, 'g')}${barre('Fibres', v[I.fibres], T.fibres.t, 'g')}</div></div></div></section>
  ${docs.profil && 'sexe' in docs.profil ? '' : '<section class="bloc" style="padding-bottom:16px"><div class="carte row sp"><p>Renseigne ton profil pour avoir des cibles à ta mesure. En attendant, l\'appli prend 2 200 kcal et 70 kg.</p><button class="pri" data-a="profil">Remplir mon profil</button></div></section>'}
  ${vAttentes()}<section class="bloc"><div class="repas">${REPAS.map(([k, n]) => {
    const l = j.m[k] || [], kcal = C.somme(l.map(x => ({ x: aliment(x.f)?.x, g: x.g })).filter(x => x.x)).kcal;
    return `<article class="carte"><div class="row sp"><h2>${n}</h2><span class="mut">${f(kcal, 0)} kcal${l.length ? ` · ${f(protDe(l), 0)} g prot.` : ''}</span></div>
      <ul>${l.map((x, i) => { const a = aliment(x.f); return `<li class="${a && ui.d < auj() ? 'repr' : ''}"><button class="li" data-a="ligne:${k}:${i}"><span>${esc(a?.n || x.n || 'Aliment supprimé')}<small>${f(x.g, 1)} g</small></span><span>${a ? f(Math.max(0, a.x[0]) * x.g / 100, 0) : '–'}</span></button>${a && ui.d < auj() ? `<button class="ico sec" data-a="revoir:${k}:${i}" aria-label="Ajouter ${esc(a.n)} à aujourd'hui">+</button>` : ''}</li>`; }).join('')}</ul>${ui.d < auj() && k === REPAS.find(([q]) => j.m[q]?.length)?.[0] ? '<p class="sm mut">Touche + pour remettre un aliment dans ton repas d\'aujourd\'hui.</p>' : ''}
      <div class="row" style="margin-top:8px"><button class="pri" data-a="ajout:${k}">Ajouter</button>${l.length ? `<button class="sec" data-a="comp:${k}">Compléter ce repas</button>` : `<button class="sec" data-a="menu:${k}">Proposer un repas</button>`}${!l.length && hier.includes(k) ? `<button class="sec" data-a="copie:${k}">Reprendre celui d'hier</button>` : ''}${l.length > 1 ? `<button class="sec" data-a="modele:${k}">Garder ce repas</button>` : ''}</div></article>`;
  }).join('')}</div></section>
  ${vProteines(j, T.prot.t)}
  <section class="bloc"><div class="row sp" style="margin-bottom:16px"><h2>Vitamines et minéraux du jour</h2><button class="sec" data-a="sous:bilan">Voir l'analyse</button></div>
  <div class="nut">${C.SUIVI.filter(k => !['prot', 'fibres', 'ags', 'la', 'na'].includes(k)).map(k => { const n = C.NUT[I[k]], x = v[n.i], t = T[k].t; return `<div><div class="row sp"><b>${n.n}</b><span class="sm mut">${f(x / t * 100, 0)} %</span></div><div class="bar"><i style="width:${Math.min(100, x / t * 100)}%"></i></div><span class="sm mut">${f(x)} / ${f(t)} ${n.u}</span></div>`; }).join('')}</div>
  <p class="sm mut" style="margin-top:16px">Compléments inclus. Une journée isolée varie beaucoup : fie-toi plutôt au bilan sur 7 jours ou plus.</p></section>`;
};

/* ---------- Idée de repas (repas.js) ---------- */
let menu = null; // {k, i, force, r, v, T, bas}
const NOMR = { pd: 'le petit-déjeuner', dj: 'le déjeuner', co: 'l\'encas', dn: 'le dîner' };
const codeCuit = id => aliment(id)?.cuit || id, aCuisiner = id => { const a = aliment(id), c = peseCru() && a?.crue && aliment(a.crue); return c || (a && { ...a, k: 1 }); };
const faireMenu = (k, force = 0) => {
  const j = jourDoc(ui.d), v = total(ui.d), T = C.cibles(profil()), pris = Object.fromEntries(REPAS.map(([r]) => [r, !!j.m[r]?.length]));
  const bas = C.bilan(joursPleins(8).out.filter(x => x.date !== ui.d), supps(), profil()).filter(x => x.st === 'bas' || x.st === 'juste').map(x => x.k);
  const deja = [ui.d, C.plus(ui.d, -1)].flatMap(d => Object.values(jourDoc(d).m).flat().map(l => codeCuit(l.f)));
  menu = { k, i: 0, force, v, T, bas, pris, r: Repas.proposer({ v, T, k, pris, bas, force, sans: [...(profil().sans || []), ...absents()], recents: deja, eus: recents().map(a => codeCuit(a.id)), prendre: aCuisiner }) };
};
const nomN = n => C.NUT[C.IX[n]].n, barresJour = (v, s, T) => ['kcal', 'prot', 'gluc', 'lip'].map(n => barre(nomN(n), v[C.IX[n]] + s[C.IX[n]], T[n].t, C.NUT[C.IX[n]].u)).join('');
// Avant → après, pour ce qui manque encore ; s : ce qu'on ajoute
const blocCorr = (v, s, T, bas) => {
  const I = C.IX, nom = nomN, ap = n => v[I[n]] + s[I[n]], pc = (n, x) => Math.round(x / T[n].t * 100);
  const vus = Repas.MICRO.filter(n => T[n].t && (v[I[n]] < T[n].t * .9)).sort((a, b) => bas.includes(b) - bas.includes(a) || C.NUT[I[b]].veg - C.NUT[I[a]].veg || v[I[a]] / T[a].t - v[I[b]] / T[b].t);
  const reste = vus.filter(n => pc(n, ap(n)) < 80), hors = Repas.HORS.filter(n => v[I[n]] < T[n].t * .9);
  return `  ${vus.length ? `<h3>Ce que ça corrige</h3><div class="corr">${vus.map(n => `<div><div class="row sp sm"><span>${nom(n)}${bas.includes(n) ? ' *' : ''}</span><b>${pc(n, v[I[n]])} % → ${pc(n, ap(n)) >= 100 ? 'couvert' : pc(n, ap(n)) + ' %'}</b></div><div class="bar"><i style="width:${Math.min(100, pc(n, ap(n)))}%"></i></div></div>`).join('')}</div><p class="sm mut">En % de ton besoin du jour.${vus.some(n => bas.includes(n)) ? ' * Trop bas aussi en moyenne sur les derniers jours : je vise un peu plus que le besoin.' : ''}</p>` : '<p>Tes vitamines et minéraux du jour sont déjà couverts.</p>'}
  ${reste.length ? `<p class="sm">Restera un peu bas aujourd'hui : ${reste.map(n => nom(n).replace(/^Vitamine/, 'vitamine')).join(', ')}.</p>` : ''}
  ${hors.length ? `<p class="sm">Ce repas ne règle pas : <b>${hors.map(nom).join(', ')}</b>. En vegan, ça passe par un complément, des produits enrichis ou du sel iodé.</p>` : ''}`;
};
const dlgMenu = () => {
  const { k, i, v, T, bas, pris, r, force } = menu, m = r.l[i], c = r.c, sans = profil().sans || [], I = C.IX;
  const oubli = Repas.ORDRE.slice(0, Repas.ORDRE.indexOf(k)).filter(x => x !== 'co' && !pris[x]);
  const tete = `<div class="row sp"><h2 id="dlg-t">Une idée pour ${NOMR[k]}</h2><button class="sec" data-a="fermer">Fermer</button></div>
  ${oubli.length ? `<p class="carte sm">Rien n'est noté pour ${oubli.map(x => NOMR[x]).join(' ni ')}. Si tu as mangé, note-le d'abord : sinon le repas proposé sera trop gros.</p>` : ''}`;
  const retires = sans.length ? `<details><summary>Aliments que tu as retirés (${sans.length})</summary><div class="chips" style="margin-top:10px">${sans.map(id => `<button data-a="menuremet:${id}">${esc(aliment(id)?.n || id)} · remettre</button>`).join('')}</div></details>` : '';
  if (!m) return ouvrir(`<div>${tete}<p>${c.reste < 150 ? `Ton quota de calories est ${c.reste < 0 ? `dépassé de ${f(-c.reste, 0)} kcal` : `presque atteint : il reste ${f(c.reste, 0)} kcal`}.` : c.kcal < 220 ? `Il reste ${f(c.kcal, 0)} kcal pour ce repas : trop peu pour un plat complet.` : 'Trop d\'aliments sont retirés pour composer un repas.'}</p>${c.kcal < 220 ? '<p class="sm mut">Si tu as faim, mange : un petit dépassement un jour ne change rien. Le repas léger fait environ 350 kcal et vise les vitamines qui te manquent.</p><button class="pri" data-a="menuleger">Proposer un repas léger</button>' : ''}${retires}</div>`);
  const s = m.s, ecart = s[0] - c.reste;
  ouvrir(`<div>${tete}
  <div class="row sp"><h3>${esc(m.n)}</h3>${r.l.length > 1 ? `<button class="sec" data-a="menusuiv">Autre idée (${i + 1}/${r.l.length})</button>` : ''}</div>
  <div class="kpi"><div><b>${f(s[0], 0)}</b>kcal</div><div><b>${f(s[I.prot], 0)}</b>g protéines</div><div><b>${f(s[I.gluc], 0)}</b>g glucides</div><div><b>${f(s[I.lip], 0)}</b>g lipides</div></div>
  <ul class="liste menu">${m.l.map(x => `<li><span>${esc(x.n)}${x.k > 1.2 ? `<small>environ ${f(Math.round(x.g * x.k / 10) * 10, 0)} g une fois ${x.code === '20591' ? 'réhydraté' : 'cuit'}</small>` : ''}</span><b>${f(x.g, 0)} g</b><button class="ico" data-a="menusans:${x.code}" aria-label="Retirer ${esc(x.n)}">×</button></li>`).join('')}</ul>
  <p class="sm mut">Touche × si tu n'en as pas ou si tu n'aimes pas : je recalcule sans. Tu n'as presque rien de tout ça ? Note plutôt ce que tu as dans le repas, puis touche « Compléter ce repas ».</p>
  <p>${esc(m.f)}</p>
  <div class="row"><button class="pri" data-a="menuok">Ajouter au journal</button></div>
  <h3>Ta journée avec ce repas</h3>${barresJour(v, s, T)}
  <p class="sm mut">${force && ecart > 0 ? `Ce repas dépasse ton quota de ${f(ecart, 0)} kcal. ` : ''}${c.plafonne && c.reste - s[0] > 60 ? `Repas limité à une taille raisonnable : il te restera ${f(c.reste - s[0], 0)} kcal. ` : ''}${!force && c.part < .99 ? 'Le reste est gardé pour les repas pas encore notés.' : ''}</p>
  ${blocCorr(v, s, T, bas)}
  ${retires}</div>`);
};
// Compléter un repas commencé avec ce qu'on a. « Pas aujourd'hui » ne vaut que pour la journée : profil.abs {d, l}
let comp = null;
const absents = () => profil().abs?.d === auj() ? profil().abs.l : [];
const souvent = k => { const n = {}; for (let i = 1; i < 45; i++) for (const l of jourDoc(C.plus(ui.d, -i)).m[k] || []) { const a = aliment(l.f); if (!a || a.off || a.v !== 1) continue; const o = n[codeCuit(l.f)] ||= { code: codeCuit(l.f), n: 0, g: a.cuit && !peseCru() ? Math.round(l.g * a.k / 10) * 10 : a.crue && peseCru() ? Math.round(l.g / aliment(a.crue).k / 5) * 5 : l.g }; o.n++; } return Object.values(n).filter(o => o.n > 1 && o.g > 0).sort((a, b) => b.n - a.n).slice(0, 12); };
const dlgComp = k => {
  const l = jourDoc(ui.d).m[k] || [], v = total(ui.d), T = C.cibles(profil()), pris = Object.fromEntries(REPAS.map(([r]) => [r, !!jourDoc(ui.d).m[r]?.length]));
  const bas = C.bilan(joursPleins(8).out.filter(x => x.date !== ui.d), supps(), profil()).filter(x => x.st === 'bas' || x.st === 'juste').map(x => x.k), abs = absents(), nom = n => nomN(n).replace(/^Vitamine/, 'vitamine').replace(/ \(.*/, '');
  // Ce qui est déjà dans l'assiette garde sa façon d'être pesé
  const repas = l.map(x => ({ code: codeCuit(x.f), f: x.f, x: aliment(x.f)?.x, g: x.g })).filter(x => x.x), ici = Object.fromEntries(repas.map(x => [x.code, x.f]));
  const prendre = id => ici[id] ? { ...aliment(ici[id]), k: aliment(ici[id]).cru ? aliment(ici[id]).k || 1 : 1 } : aCuisiner(id);
  const r = Repas.completer({ v, T, k, pris, bas, repas, maison: souvent(k), sans: [...(profil().sans || []), ...abs], prendre }); comp = { k, r };
  const li = (x, t, i) => `<li><span>${esc(x.n)}<small>${[x.tag === 'plus' ? 'tu en as déjà : un peu plus' : x.tag === 'maison' ? 'tu en manges souvent' : '', x.k > 1.2 ? `environ ${f(Math.round(x.g * x.k / 10) * 10, 0)} g une fois ${x.code === '20591' ? 'réhydraté' : 'cuit'}` : '', x.utile.length ? 'pour : ' + x.utile.map(nom).join(', ') : ''].filter(Boolean).join(' · ')}</small></span><span class="act"><b>+ ${f(x.g, 0)} g · ${f(x.kcal, 0)} kcal</b><button class="sec" data-a="compun:${t}:${i}" aria-label="Ajouter ${esc(x.n)}">Ajouter</button><button class="ico" data-a="compabs:${x.code}" aria-label="Pas aujourd'hui : ${esc(x.n)}">×</button></span></li>`;
  const p = Math.round(r.place), autres = REPAS.filter(([q]) => q !== k && !pris[q] && Repas.ORDRE.indexOf(q) > Repas.ORDRE.indexOf(k));
  ouvrir(`<div><div class="row sp"><h2 id="dlg-t">Compléter ${NOMR[k]}</h2><button class="sec" data-a="fermer">Fermer</button></div>
  <p><b>Tu as :</b> ${l.map(x => `${esc((aliment(x.f)?.n || x.n).split(',')[0])} ${f(x.g, 0)} g`).join(', ')}. ${p > 60 ? `Il reste environ ${f(p, 0)} kcal pour ce repas${autres.length ? ', en gardant de la place pour les suivants' : ''}.` : 'Tu es à peu près à ton quota de calories pour ce repas : je ne propose que du léger.'}</p>
  ${r.l.length ? `<h3>Ajoute par exemple</h3><ul class="liste menu comp">${r.l.map((x, i) => li(x, 'l', i)).join('')}</ul>${r.l.length > 1 ? '<div class="row"><button class="pri" data-a="comptout">Tout ajouter</button></div>' : ''}` : '<p class="carte">Rien d\'utile à ajouter : ce repas est déjà bien complet pour ton quota.</p>'}
  ${r.autres.length ? `<h3>Ou choisis selon ce que tu as</h3><ul class="liste menu comp">${r.autres.map((x, i) => li(x, 'autres', i)).join('')}</ul>` : ''}
  <p class="sm mut">Je recalcule après chaque ajout. Touche × si tu n'en as pas aujourd'hui : il reviendra demain.${abs.length ? ` <button class="lien" data-a="compremet">Remettre les ${abs.length} retirés</button>` : ''}</p>
  <h3>Ta journée ${r.l.length ? 'avec le premier choix' : ''}</h3>${barresJour(v, r.s, T)}
  ${blocCorr(v, r.s, T, bas)}
  <div class="row"><button class="sec" data-a="menu:${k}">Proposer plutôt un plat entier</button></div></div>`);
};
const compAjoute = l => {
  const { k } = comp; if (!majJour(m => { m[k] ||= []; for (const x of l) { const d = m[k].find(y => y.f === x.f); if (d) d.g = +(d.g + x.g).toFixed(1); else m[k].push({ f: x.f, g: x.g, n: x.n }); } })) return;
  toast(l.length > 1 ? 'Ajoutés au repas' : 'Ajouté au repas'); dlgComp(k);
};
const compAbs = l => { const p = { ...clone(profil()), k: 'profil' }; if (l.length) p.abs = { d: auj(), l }; else delete p.abs; if (put('profil', p)) dlgComp(comp.k); };
const sansAlim = fn => { const p = { ...clone(profil()), k: 'profil' }, l = fn(p.sans || []); if (l.length) p.sans = l; else delete p.sans; const id = menu.r.l[menu.i]?.id; if (put('profil', p)) { faireMenu(menu.k, menu.force); menu.i = Math.max(0, menu.r.l.findIndex(m => m.id === id)); dlgMenu(); } };

/* ---------- Bilan ---------- */
const joursPleins = per => {
  const min = C.kcalCible(profil()) * .5, out = []; let notes = 0;
  for (let i = 0; i < per; i++) { const d = C.plus(auj(), -i), l = lignesDe(docs['j-' + d]); if (!l.length) continue; notes++; if (C.somme(l).kcal >= min) out.push({ date: d, lignes: l }); }
  return { out, notes };
};
const vBilan = () => {
  const un = ui.per === 1, cours = un && ui.d === auj(), lj = un ? lignesDe(jourDoc(ui.d)) : [];
  const { out, notes } = un ? { out: lj.length ? [{ date: ui.d, lignes: lj }] : [], notes: lj.length ? 1 : 0 } : joursPleins(ui.per), b = C.bilan(out, supps(), profil());
  const manque = b.filter(x => x.st === 'bas' || x.st === 'juste'), bas = b.filter(x => x.st === 'bas');
  const ordre = { bas: 0, juste: 1, haut: 2, flou: 3, ok: 4 };
  const vu = b.filter(x => ui.filtre === 'tous' || (ui.filtre === 'vegan' ? x.veg : x.f === ui.filtre)).sort((x, y) => ordre[x.st] - ordre[y.st] || x.pct - y.pct);
  const chips = `<div class="chips">${[1, 7, 14, 30].map(p => `<button data-a="per:${p}" aria-pressed="${ui.per === p}">${p === 1 ? 'Jour' : p + ' jours'}</button>`).join('')}</div>`;
  const nav = un ? `<div class="row date" style="margin-top:14px"><button class="ico" data-a="date:-1" aria-label="Jour précédent">‹</button><b>${nomJour(ui.d)}</b><button class="ico" data-a="date:1" aria-label="Jour suivant" ${ui.d >= auj() ? 'disabled' : ''}>›</button>${cours ? '' : '<button class="sec" data-a="date:0">Aujourd\'hui</button>'}</div>` : '';
  if (un && !out.length) return `<section class="bloc"><h1>Tes apports en vitamines et minéraux</h1><div style="margin-top:16px">${chips}</div>${nav}<p style="margin:12px 0 20px">Rien n'est noté ce jour-là.</p><button class="pri" data-a="sous:journal">Aller au journal</button></section>`;
  if (!out.length) return `<section class="bloc"><h1>Tes apports en vitamines et minéraux</h1><p style="margin:12px 0 20px;max-width:60ch">${notes ? 'Tes journées notées sont encore trop incomplètes : il en faut au moins une qui atteigne la moitié de ta cible de calories.' : 'Note au moins une journée complète dans le journal. Le bilan devient vraiment parlant après 5 à 7 jours.'}</p><div class="row"><button class="pri" data-a="sous:journal">Aller au journal</button>${chips}</div></section>`;
  const ok = b.filter(x => !x.max && x.st === 'ok').length, suivis = b.filter(x => !x.max).length;
  const titre = un ? `${ok} apport${ok > 1 ? 's' : ''} couvert${ok > 1 ? 's' : ''} sur ${suivis}` : !manque.length ? 'Aucun manque net sur la période' : bas.length ? `${bas.length} apport${bas.length > 1 ? 's' : ''} insuffisant${bas.length > 1 ? 's' : ''} sur ${b.length} suivis` : `${manque.length} apport${manque.length > 1 ? 's' : ''} un peu juste${manque.length > 1 ? 's' : ''}`;
  return `<section class="bloc"><h1>${titre}</h1>
  ${un ? `<p style="margin:12px 0 18px;max-width:65ch">${bas.length ? `${cours ? 'Pour l\'instant, il' : 'Il'} ${cours ? 'te manque' : 't\'a manqué'} surtout : <b>${bas.slice(0, 5).map(x => x.n[0].toLowerCase() + x.n.slice(1)).join(', ')}</b>. ` : ''}${f(C.somme(lj).kcal, 0)} kcal notées sur ${f(C.kcalCible(profil()), 0)}.${cours ? ' La journée n\'est pas finie : ces chiffres montent à chaque repas noté.' : ''} Un seul jour bas n'est pas grave, c'est la moyenne sur 7 jours qui compte.</p>` : `<p style="margin:12px 0 18px;max-width:65ch">${bas.length ? `En moyenne, il te manque surtout : <b>${bas.slice(0, 5).map(x => x.n[0].toLowerCase() + x.n.slice(1)).join(', ')}</b>. ` : ''}Moyenne sur ${out.length} journée${out.length > 1 ? 's' : ''} complète${out.length > 1 ? 's' : ''}${notes > out.length ? ` (${notes - out.length} trop peu remplie${notes - out.length > 1 ? 's' : ''}, ignorée${notes - out.length > 1 ? 's' : ''})` : ''}.${out.length < 5 ? ' C\'est encore peu : attends 5 jours avant d\'en tirer des conclusions.' : ''}</p>`}
  <div class="row sp">${chips}<div class="chips">${[['tous', 'Tout'], ['vegan', 'Clés en vegan'], ['v', 'Vitamines'], ['o', 'Minéraux']].map(([k, n]) => `<button data-a="filtre:${k}" aria-pressed="${ui.filtre === k}">${n}</button>`).join('')}</div></div>${nav}
  <p class="sm mut" style="margin:16px 0 6px">Le trait vertical marque 100 % de la cible. Touche une ligne pour voir quoi faire.</p>
  ${vu.map(x => ligneBilan(x, out)).join('')}</section>`;
};
const ligneBilan = (x, jours) => `<details class="n ${x.st}" id="n-${x.k}"><summary><span><b>${x.n}</b><span class="sm mut">${f(x.lo)} ${x.max ? 'sur max' : '/'} ${f(x.t ?? x.max)} ${x.u}</span></span><span class="jauge" title="${f(x.pct * 100, 0)} %"><i style="width:${Math.min(100, x.pct * 66.6)}%"></i></span><span class="st">${x.st === 'bas' && ui.per === 1 && ui.d === auj() ? 'À compléter' : ETATS[x.st]}</span></summary><div class="corps">
  ${!x.max && x.lo < x.t ? `<p><b>Il ${ui.per === 1 ? ui.d === auj() ? 'te manque encore' : 't\'a manqué' : 'te manque en moyenne'} ${f(x.t - x.lo)} ${x.u}${ui.per === 1 ? '' : ' par jour'}.</b></p>` : ''}
  <p>${CONSEIL[x.k] || ''}</p>
  ${x.st === 'flou' ? `<p class="mut">${x.miss > .05 ? `La valeur manque dans la table pour des aliments qui font ${f(x.miss * 100, 0)} % de tes calories. ` : ''}${x.hi > x.lo * 1.1 ? `Certains aliments sont sous le seuil de mesure : ton apport réel est entre ${f(x.lo)} et ${f(x.hi)} ${x.u}. ` : ''}Impossible de conclure à un manque.</p>` : ''}
  ${x.st === 'haut' && x.ul ? `<p>La limite de sécurité est de ${f(x.ul)} ${x.u} par jour. Vérifie tes compléments.</p>` : ''}
  ${x.sup ? `<p class="mut">Dont ${f(x.sup)} ${x.u} venant de tes compléments${x.k === 'b12' ? ' (équivalent réellement absorbable)' : ''}.</p>` : ''}
  ${(s => s.length ? `<p><b>Tes principales sources :</b> ${s.map(([n, q]) => `${esc(n)} (${f(q)} ${x.u}${ui.per === 1 ? '' : '/j'})`).join(', ')}.</p>` : '')(sources(x.i, jours))}
  ${!x.max && !['b12', 'd', 'i', 'epa'].includes(x.k) && x.st !== 'haut' && (ui.per > 1 || ui.d === auj()) ? `<div><b>Pour en ajouter</b><ul class="liste">${idees(x.k).map(o => `<li><button class="li" data-a="idee:${o.a.id}:${o.g}"><span>${esc(o.a.n)}<small>${o.p ? o.p + ', ' : ''}${o.g} g${o.c ? ` (${o.c} g cuit)` : ''} · +${f(o.q)} ${x.u}</small></span><span class="plus">Ajouter</span></button></li>`).join('')}</ul></div>` : ''}
  ${['b12', 'd', 'i', 'epa'].includes(x.k) && x.st !== 'ok' ? '<div><button class="sec" data-a="sous:supp">Noter un complément</button></div>' : ''}</div></details>`;
const sources = (i, jours) => {
  const m = {}; jours.forEach(j => j.lignes.forEach(({ l, x, g }) => { if (x[i] > 0) m[l.f] = (m[l.f] || 0) + x[i] * g / 100 / jours.length; }));
  return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, q]) => [aliment(id).n, q]);
};

/* ---------- Compléments et produits ---------- */
const PRESETS = [['B12 quotidienne', { b12: 25 }, 7], ['B12 hebdomadaire', { b12: 2000 }, 1], ['Vitamine D', { d: 25 }, 7], ['Iode', { i: 150 }, 7], ['Oméga-3 de microalgues', { epa: 250 }, 7]];
const doses = v => Object.entries(v || {}).map(([k, q]) => `${C.NUT[C.IX[k]].n} ${f(q)} ${C.NUT[C.IX[k]].u}`).join(', ');
const vSupp = () => {
  const l = supps().filter(s => !s.fin);
  return `${vAttentes()}<section class="bloc"><h1>Compléments</h1><p style="margin:12px 0 18px;max-width:65ch">Note-les une fois : ils comptent ensuite chaque jour dans le bilan, sans rien ressaisir.</p>
  ${l.length ? `<ul class="liste">${l.map(s => `<li><button class="li" data-a="supp:${s.id}"><span>${esc(s.n)}<small>${doses(s.v)}</small></span><span>${+s.sem === 7 ? 'tous les jours' : s.sem + ' fois/semaine'}</span></button></li>`).join('')}</ul>` : '<p class="mut">Aucun complément noté.</p>'}
  <h2 style="margin:28px 0 12px">Ajouter</h2>${AUTO ? '<p style="margin:0 0 12px;max-width:65ch">Photographie l\'étiquette de ta boîte : le complément se remplit tout seul.</p><button class="pri" data-a="compl:" style="margin-bottom:14px">Photographier l\'étiquette</button>' : ''}<div class="chips"><button data-a="supp:">Saisir à la main</button>${PRESETS.map((p, i) => `<button data-a="preset:${i}">${p[0]}</button>`).join('')}</div>
  <p class="sm mut" style="margin-top:16px;max-width:65ch">Les raccourcis sont des dosages courants, pas une prescription : recopie ceux de ton étiquette. Pour la B12, une forte dose est peu absorbée ; l'appli la convertit en équivalent alimentaire.</p></section>`;
};
let luSupp = null, parSupp = 1; // photo dont vient cette fiche ; nombre de gélules auquel correspondent les quantités affichées
const infoSupp = l => {
  const T = C.cibles(profil()), nom = k => C.NUT[C.IX[k]].n.toLowerCase(), haut = Object.keys(l.v).filter(k => T[k]?.ul && l.v[k] * l.sem / 7 > T[k].ul);
  return `${l.animal === 'oui' ? `<p class="sm"><b>Attention, pas vegan : ${esc(l.quoi || 'ingrédient d\'origine animale')}.</b></p>` : l.animal === 'doute' ? `<p class="sm"><b>Vegan : pas sûr${l.quoi ? ' (' + esc(l.quoi) + ')' : ''}.</b> Vérifie sur la boîte.</p>` : ''}
  ${l.douteux.length ? `<p class="sm"><b>À comparer à la boîte, l'unité est peut-être mal lue : ${l.douteux.map(nom).join(', ')}.</b></p>` : ''}${haut.length ? `<p class="sm"><b>Au-dessus de la limite de sécurité par jour : ${haut.map(nom).join(', ')}.</b> Vérifie la dose et le rythme.</p>` : ''}
  <p class="sm">Rempli d'après ta photo : jette un œil avant d'enregistrer. ${l.dit ? 'La dose et le rythme sont ceux de l\'emballage : change-les si tu en prends moins ou plus.' : '<b>La dose ou le rythme n\'est pas écrit sur la photo : indique ce que tu prends.</b>'}${l.autres.length ? ' Non suivi par l\'appli : ' + esc(l.autres.join(', ')) + '.' : ''}${l.note ? ' ' + esc(l.note) : ''}</p>`;
};
const dlgCompl = p => {
  envoi = null; const l = p.compl, d = docs[p.pid], v = d && !d.fin ? d : null;
  dlgSupp({ ...(v ? { id: v.id, d: v.d } : {}), n: p.nom || v?.n || l.n, v: l.v, sem: l.sem, lu: { ...l, id: p.id } });
};
const dlgSupp = s => {
  s = s || { n: '', v: {}, sem: 7 }; luSupp = s.lu?.id || null; parSupp = s.lu?.par || 1;
  const lignes = [...Object.entries(s.v), ['', '']].concat(Object.keys(s.v).length ? [] : [['', '']]);
  ouvrir(`<form data-f="supp:${s.id || ''}"><h2 id="dlg-t">${s.id ? 'Modifier le complément' : 'Nouveau complément'}</h2>${AUTO ? `<button type="button" class="sec" data-a="compl:${s.id || ''}">${s.lu ? 'Refaire la photo' : 'Photographier l\'étiquette'}</button>` : ''}${s.lu ? infoSupp(s.lu) : ''}<label>Nom<input id="su-n" value="${esc(s.n)}" required></label>
  <div class="g2"><label>Prises par semaine<input id="su-s" inputmode="decimal" value="${String(s.sem).replace('.', ',')}" required></label><label>Pris à cette dose depuis le<input id="su-d" type="date" max="${auj()}" value="${s.d || auj()}" required></label></div>
  ${s.lu ? `<label>Quantité à chaque prise (${esc(s.lu.u)})<input id="su-u" inputmode="decimal" value="${String(s.lu.par).replace('.', ',')}"></label><p class="sm mut">Si tu changes ce nombre, les quantités ci-dessous suivent.</p>` : ''}
  <div id="su-l" style="display:grid;gap:10px">${lignes.map(([k, q]) => ligneSupp(k, q)).join('')}</div><button type="button" class="sec" data-a="supplus">Ajouter un nutriment</button>
  ${pied(s.id && `suppr:${s.id}`, 'Enregistrer', 'Arrêter')}</form>`);
};
const ligneSupp = (k = '', q = '') => `<div class="g2 su"><label>Nutriment<select><option value="">Choisir</option>${C.NUT.filter(n => n.f === 'v' || n.f === 'o' || ['epa', 'ala', 'prot'].includes(n.k)).map(n => `<option value="${n.k}" ${n.k === k ? 'selected' : ''}>${n.n} (${n.u})</option>`).join('')}</select></label><label>Quantité par prise<input inputmode="decimal" value="${esc(q)}"></label></div>`;

const vProduits = () => {
  const l = tous('p').filter(p => !p.off).sort((a, b) => a.n.localeCompare(b.n, 'fr')), r = tous('r');
  return `${vAttentes()}<section class="bloc"><div class="row sp"><h1>Mes produits</h1><span class="row">${NATIF ? '<button class="sec" data-a="scan">Scanner</button>' : ''}<button class="pri" data-a="produit:">Nouveau produit</button></span></div>
  <p style="margin:12px 0 18px;max-width:65ch">Pour un produit de marque (Intermarché ou autre), ${AUTO ? 'photographie l\'étiquette : la fiche se remplit toute seule. Un aliment proche' : 'recopie l\'étiquette et choisis un aliment proche : il'} complète les vitamines et minéraux que l'emballage n'indique pas.</p>
  ${l.length ? `<ul class="liste">${l.map(p => `<li><button class="li" data-a="produit:${p.id}"><span>${esc(p.n)}<small>${p.base ? 'Micronutriments estimés d\'après : ' + esc(aliment(p.base)?.n) : 'Étiquette seule'}</small></span><span>${f(p.x[0], 0)} kcal</span></button></li>`).join('')}</ul>` : '<p class="mut">Aucun produit pour l\'instant.</p>'}
  <h2 style="margin:32px 0 8px">Plats estimés par Claude</h2>${(h => h.length ? `<p class="sm mut" style="margin-bottom:6px">Touche un plat pour le remettre dans un repas d'aujourd'hui.</p><ul class="liste">${h.map(p => `<li class="repr"><button class="li" data-a="reprplat:${p.id}"><span>${esc(p.n)}<small>${infoPlat(p)}</small></span><span>${kcalPlat(p)}</span></button><button class="dang" data-a="cacheplat:${p.id}">Retirer</button></li>`).join('')}</ul>` : '<p class="mut">Les plats que tu prends en photo ou que tu décris se gardent ici, pour les remettre un autre jour.</p>')(platsPhoto())}
  <h2 style="margin:32px 0 8px">Repas gardés</h2>${r.length ? `<ul class="liste">${r.map(x => `<li class="row sp"><span>${esc(x.n)} <span class="mut sm">${x.l.length} aliments</span></span><button class="dang" data-a="supprrepas:${x.id}">Supprimer</button></li>`).join('')}</ul>` : '<p class="mut">Dans le journal, « Garder ce repas » permet de le réutiliser en un geste.</p>'}</section>`;
};
const ETIQ = [['kcal', 1], ['lip', 1], ['ags'], ['gluc', 1], ['sucres'], ['fibres'], ['prot', 1], ['sel']], PLUSN = ['ca', 'fe', 'b12', 'd', 'i', 'zn', 'b2', 'ala', 'c', 'mg', 'b9', 'b6', 'b1', 'b3', 'e', 'a', 'se', 'k'];
let baseProd = null, eanProd = null, photoOk = null, lueProd = null; // lueProd : photo d'étiquette dont vient cette fiche
const champ = (k, v, req) => { const n = C.NUT[C.IX[k]]; return `<label>${n.n} (${n.u})<input id="pr-${k}" inputmode="decimal" value="${v == null ? '' : String(v).replace('.', ',')}" ${req ? 'required' : ''}></label>`; };
const dlgProduit = p => {
  p = p || { n: '', o: {} }; baseProd = p.base || null; eanProd = p.ean || null; lueProd = p.lu?.id || null;
  ouvrir(`<form data-f="produit:${p.id || ''}"><h2 id="dlg-t">${p.id ? 'Modifier le produit' : 'Nouveau produit'}</h2>
  <label id="pr-photo" ${photoOk ? '' : 'hidden'}>Lire l'étiquette sur une photo (Claude remplit, tu vérifies)<input type="file" accept="image/*" id="pr-img"></label><p id="pr-etat" class="sm mut" role="status"></p>
  ${AUTO ? `<button type="button" class="${p.lu || p.o.kcal != null ? 'sec' : 'pri'}" data-a="etiq:${p.ean || ''}:${p.id || ''}">${p.lu ? 'Refaire la photo' : 'Photographier l\'étiquette'}</button>` : ''}
  ${p.lu ? `<p class="sm">${p.lu.animal ? '<b>Attention : la liste d\'ingrédients contient un ingrédient d\'origine animale.</b> ' : ''}${p.lu.alerte ? '<b>Certaines valeurs ne vont pas ensemble : compare-les bien à l\'emballage.</b> ' : ''}${p.lu.manque ? `<b>Pas lu sur la photo : ${p.lu.manque}.</b> ` : ''}Rempli d'après ta photo. Jette un œil aux chiffres avant d'enregistrer.${p.lu.note ? ' ' + esc(p.lu.note) : ''}</p>` : ''}
  ${p.ean && !p.id && !p.lu ? `<p class="sm mut">${p.animal ? '<b>Attention : ce produit contient un ingrédient d\'origine animale.</b> ' : ''}${p.n ? 'Valeurs venant d\'Open Food Facts, une base remplie par des bénévoles : compare-les à l\'emballage.' : 'Code ' + esc(p.ean) + ' : recopie l\'étiquette.'}</p>` : ''}
  <label>Nom du produit<input id="pr-n" value="${esc(p.n)}" required></label>
  <h3>Pour 100 g ou 100 ml</h3><div class="champs">${ETIQ.map(([k, r]) => champ(k, p.o[k], r)).join('')}</div>
  <details ${PLUSN.some(k => p.o[k] != null) ? 'open' : ''}><summary>Vitamines et minéraux indiqués sur l'emballage</summary><div class="champs" style="margin-top:12px">${PLUSN.map(k => champ(k, p.o[k])).join('')}</div></details>
  <div class="champs"><label>Poids d'une portion (g)<input id="pr-por" inputmode="decimal" value="${p.por || ''}"></label></div>
  <label>Aliment proche, pour estimer le reste<input id="pr-b" placeholder="Ex. : tofu nature, boisson au soja" autocomplete="off"></label><p id="pr-bv" class="sm"></p><ul class="liste" id="pr-br"></ul>
  ${pied(p.id && `supprprod:${p.id}`)}</form>`);
  montrerBase();
};
const montrerBase = () => { const e = $('#pr-bv'); if (e) e.innerHTML = baseProd ? `Choisi : <b>${esc(aliment(baseProd)?.n)}</b> <button type="button" class="dang" data-a="base:">Retirer</button>` : '<span class="mut">Sans aliment proche, les vitamines absentes de l\'étiquette resteront « incertaines ».</span>'; };
const lirePhoto = async file => {
  const e = $('#pr-etat'); e.textContent = 'Lecture de l\'étiquette…';
  try {
    const s = await claude.use('sample'), bmp = await createImageBitmap(file), k = Math.min(1, 1500 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
    cv.width = bmp.width * k; cv.height = bmp.height * k; cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .85)), cles = [...ETIQ.map(x => x[0]), ...PLUSN];
    const r = await s.json(`Lis le tableau nutritionnel de cette étiquette. Réponds uniquement en JSON : {"nom": string|null, "portion_g": number|null, "v": {clé: nombre}}. Valeurs POUR 100 g ou 100 ml seulement. Omets toute valeur absente ou illisible, n'estime rien. Clés et unités : ${cles.map(c => c + ' = ' + C.NUT[C.IX[c]].n + ' en ' + C.NUT[C.IX[c]].u).join(' ; ')}.`, { images: [blob] });
    if (!$('#pr-n')) return;
    let n = 0; for (const c of cles) { const v = num(r?.v?.[c]); if (v != null && v >= 0) { $('#pr-' + c).value = String(v).replace('.', ','); n++; } }
    if (r?.nom && !$('#pr-n').value) $('#pr-n').value = String(r.nom).slice(0, 80);
    if (num(r?.portion_g)) $('#pr-por').value = num(r.portion_g);
    e.textContent = n ? `${n} valeurs lues. Compare-les à l'emballage avant d'enregistrer.` : 'Aucune valeur lisible. Essaie une photo plus nette, ou saisis à la main.';
  } catch { if ($('#pr-etat')) $('#pr-etat').textContent = 'La lecture n\'a pas marché. Saisis les valeurs à la main.'; }
};

/* ---------- Produits de magasin (Open Food Facts) ---------- */
const OFF = 'https://world.openfoodfacts.org/', OFFCH = 'code,product_name,product_name_fr,brands,quantity,serving_quantity,categories_properties,ingredients_analysis_tags,nutriments';
const OFFN = { ags: 'saturated-fat', lip: 'fat', gluc: 'carbohydrates', sucres: 'sugars', fibres: 'fiber', prot: 'proteins', sel: 'salt', ca: 'calcium', fe: 'iron', b12: 'vitamin-b12', d: 'vitamin-d', i: 'iodine', zn: 'zinc', b2: 'vitamin-b2', ala: 'alpha-linolenic-acid', c: 'vitamin-c', mg: 'magnesium', b9: 'vitamin-b9', b6: 'vitamin-b6', b1: 'vitamin-b1', b3: 'vitamin-pp', e: 'vitamin-e', a: 'vitamin-a', se: 'selenium', k: 'potassium' };
const MULT = { g: 1, mg: 1e3, 'µg': 1e6 }, ONT = new Map(); // code-barres -> produit déjà reçu
const duMagasin = q => {
  const v = q.nutriments || {}, o = {}, kc = num(v['energy-kcal_100g']) ?? (num(v['energy-kj_100g'] ?? v.energy_100g) != null ? num(v['energy-kj_100g'] ?? v.energy_100g) / 4.184 : null);
  if (kc != null && kc >= 0 && kc <= 950) o.kcal = +kc.toFixed(0);
  for (const [k, n] of Object.entries(OFFN)) { const x = num(v[n + '_100g']); if (x != null && x >= 0 && x <= 100) o[k] = +(x * MULT[C.NUT[C.IX[k]].u]).toPrecision(4); }
  const marque = String(q.brands || '').split(',')[0].replace(/^xx:/, '').replace(/-/g, ' ').trim(), nom = String(q.product_name_fr || q.product_name || '').trim(), c = q.categories_properties?.['ciqual_food_code:en'], an = q.ingredients_analysis_tags || [];
  return { ean: q.code, n: (nom + (marque && !norm(nom).includes(norm(marque)) ? ' ' + marque : '')).slice(0, 80), o, base: parCode.has(c) ? c : null, por: num(q.serving_quantity), animal: an.includes('en:non-vegan') };
};
const lireNet = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (r.status === 404) return {}; if (!r.ok) throw Error(r.status); return r.json(); };
const parEan = async ean => {
  const deja = tous('p').find(p => p.ean === ean && !p.off);
  if (deja) return ui.n === 'journal' && repasCible ? dlgQte(deja.id, repasCible) : dlgProduit(deja);
  if (ONT.has(ean)) return dlgProduit(ONT.get(ean));
  ouvrir(`<div><h2 id="dlg-t">Recherche du produit</h2><p role="status">Code ${esc(ean)}…</p><button class="sec" data-a="fermer">Annuler</button></div>`);
  const jeton = dlg.firstChild; let p = null, err = false;
  try { const q = (await lireNet(OFF + 'api/v2/product/' + ean + '.json?fields=' + OFFCH)).product; if (q) p = duMagasin({ ...q, code: ean }); } catch { err = true; }
  if (dlg.firstChild !== jeton) return; // fermé entre-temps
  if (p?.n || p && Object.keys(p.o).length) { ONT.set(ean, p); return dlgProduit(p); }
  ouvrir(`<div><h2 id="dlg-t">${err ? 'Pas de réponse' : 'Produit inconnu'}</h2><p>${err ? 'Open Food Facts ne répond pas. Vérifie ta connexion, puis réessaie.' : `Ce produit n'est pas dans Open Food Facts. ${AUTO ? 'Photographie' : 'Recopie'} son étiquette une fois : le prochain scan le retrouvera.`}</p><div class="row">${err ? `<button class="pri" data-a="ean:${ean}">Réessayer</button>` : ''}${AUTO ? `<button class="${err ? 'sec' : 'pri'}" data-a="etiq:${ean}:">Photographier l'étiquette</button><button class="sec" data-a="compl:">C'est un complément</button>` : ''}<button class="${err || AUTO ? 'sec' : 'pri'}" data-a="neufean:${ean}">Saisir à la main</button><button class="sec" data-a="fermer">Annuler</button></div></div>`);
};
const magasin = async () => {
  const z = $('#mag'), q = $('#rech').value.trim(); z.innerHTML = '<p class="mut" role="status">Recherche dans Open Food Facts…</p>';
  try {
    const r = await lireNet('https://search.openfoodfacts.org/search?page_size=30&langs=fr&fields=' + OFFCH + '&q=' + encodeURIComponent(q.replace(/[^\p{L}\p{N}' -]/gu, ' ') + ' countries:"en:france"'));
    if (!z.isConnected) return;
    const l = (r.hits || []).filter(x => /^\d{8,14}$/.test(x.code)).map(duMagasin).filter(x => x.n && !(ui.vegan && x.animal));
    z.innerHTML = l.length ? `<h3>En magasin</h3><ul class="liste">${l.map(x => `<li><button type="button" class="li" data-a="ean:${x.ean}"><span>${esc(x.n)}<small>Open Food Facts${x.animal ? ' · origine animale' : ''}</small></span><span>${x.o.kcal != null ? f(x.o.kcal, 0) + ' kcal' : 'Voir'}</span></button></li>`).join('')}</ul>` : '<p class="mut">Aucun produit de magasin à ce nom. Essaie sans la marque. Le scan du code-barres est plus fiable.</p>';
  } catch { if (z.isConnected) z.innerHTML = '<p class="mut">Open Food Facts ne répond pas. Le scan du code-barres peut quand même marcher.</p><button class="sec" data-a="magasin">Réessayer</button>'; }
};
/* Scan : l'image reste dans le téléphone, seul le numéro lu est envoyé. */
let flux = null;
const finScan = () => { flux?.getTracks().forEach(t => t.stop()); flux = null; };
const scanner = async () => {
  ouvrir(`<form data-f="scan"><h2 id="dlg-t">Scanner un code-barres</h2><div class="viseur"><video id="sc-v" playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video><i></i></div><p id="sc-e" class="sm mut" role="status">Ouverture de l'appareil photo…</p>
  <label>Ou tape les chiffres sous le code<input id="sc-n" inputmode="numeric" autocomplete="off" maxlength="14"></label><div class="row"><button class="pri">Chercher</button><button type="button" class="sec" id="sc-l" data-a="lampe" aria-pressed="false" hidden>Lampe</button><button type="button" class="sec" data-a="fermer">Annuler</button></div></form>`);
  const v = $('#sc-v'), dit = t => { const e = $('#sc-e'); if (e) e.textContent = t; };
  let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
  catch (e) { return dit(e?.name === 'NotAllowedError' ? 'L\'appli n\'a pas accès à l\'appareil photo. Autorise-la dans les réglages du téléphone, ou tape les chiffres.' : 'L\'appareil photo ne s\'ouvre pas. Tape les chiffres du code.'); }
  if (!v.isConnected) return s.getTracks().forEach(t => t.stop());
  finScan(); flux = s; v.srcObject = s; await v.play().catch(() => { });
  const piste = s.getVideoTracks()[0], cap = piste.getCapabilities?.() || {}, regle = o => piste.applyConstraints({ advanced: [o] }).catch(() => { });
  // Zoom x2 : on vise de plus loin, là où la mise au point est nette
  if (cap.focusMode?.includes('continuous')) await regle({ focusMode: 'continuous' });
  const zoom = cap.zoom?.max >= 1.5 ? Math.min(2, cap.zoom.max) : 1; if (zoom > 1) await regle({ zoom });
  if (cap.torch && $('#sc-l')) $('#sc-l').hidden = false;
  dit('Tiens le paquet à environ 20 cm, code dans le cadre.');
  // Le lecteur d'Android, s'il existe, travaille en parallèle : il peut être long à démarrer
  let natif = null, duNatif = null; window.BarcodeDetector?.getSupportedFormats().then(l => { if (l.includes('ean_13')) natif = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }); }).catch(() => { });
  let occupeN = false; const demande = async () => { occupeN = true; try { duNatif = (await natif.detect(await createImageBitmap(cv))).map(x => x.rawValue.length === 12 ? '0' + x.rawValue : x.rawValue).find(x => /^(\d{8}|\d{13})$/.test(x) && window.Scan.cle(x)) || null; } catch { natif = null; } occupeN = false; };
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }), lus = {}, deb = Date.now(); let aide = false;
  const tour = () => {
    if (!v.isConnected || flux !== s) { s.getTracks().forEach(t => t.stop()); return; }
    if (v.videoWidth && !document.hidden) {
      // Seulement la partie visible à l'écran, en pleine résolution
      const vw = v.videoWidth, vh = v.videoHeight, l = Math.min(vw, vh * 4 / 3), h = l * 3 / 4, k = Math.min(1, 1280 / l);
      cv.width = l * k; cv.height = h * k; cx.drawImage(v, (vw - l) / 2, (vh - h) / 2, l, h, 0, 0, cv.width, cv.height);
      let c = window.Scan.image(cx.getImageData(0, 0, cv.width, cv.height));
      if (!c && duNatif) c = duNatif; duNatif = null;
      if (natif && !occupeN) demande();
      if (c && (lus[c] = (lus[c] || 0) + 1) >= 2) { finScan(); navigator.vibrate?.(60); return parEan(c); } // même code lu deux fois
      if (!aide && Date.now() - deb > 7000) { aide = true; dit('Rien lu pour l\'instant. Recule un peu jusqu\'à voir les barres nettes, évite les reflets' + (cap.torch ? ', ou allume la lampe' : '') + `. (Image ${vw} × ${vh}, zoom ${zoom}${natif ? ', lecteur Android' : ''})`); }
    }
    setTimeout(tour, 60);
  };
  tour();
};

/* ---------- Photo d'un plat, estimée par Claude sur le PC (relais) ---------- */
const PHOTO = !!NATIF?.partager; // à partir de l'APK 1.3
const AUTO = !!NATIF?.relie; // à partir de l'APK 1.5 : la photo part au PC et la réponse revient toute seule
let image = null, plat = null, envoi = null, etq = null, suite = null; // envoi : photo dont cette fenêtre attend la réponse ; etq : {ean, pid, n} si c'est une étiquette, avec c si c'est un complément ; suite : à ouvrir une fois relié au PC
const dlgPhoto = async (e = null) => {
  if (AUTO && !NATIF.relie()) { dlgRelais(); suite = () => dlgPhoto(e); return; }
  etq = e;
  image = null; envoi = null;
  ouvrir(`<form data-f="photo"><h2 id="dlg-t">${e ? 'Photo de l\'étiquette' : 'Photo du plat'}</h2><div class="viseur"><video id="ph-v" playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video><img id="ph-i" alt="Photo du plat" hidden></div><p id="ph-e" class="sm mut" role="status"></p><p class="sm mut">${e?.c ? 'Cadre le tableau des vitamines et le conseil d\'utilisation (« 1 gélule par jour »), net et sans reflet. Boîte ronde : tourne-la pour que le tableau soit bien en face.' : e ? 'Cadre le tableau des valeurs nutritionnelles, bien droit, net et sans reflet. Si la liste d\'ingrédients tient aussi dans l\'image, c\'est encore mieux.' : 'Pose ta main à plat à côté de l\'assiette, à la même hauteur : elle sert d\'échelle.'}</p>
  <div class="row"><button type="button" class="pri" id="ph-p" data-a="prise">Prendre la photo</button><button type="button" class="sec" id="ph-r" data-a="${e?.c ? 'compl:' + e.pid : e ? `etiq:${e.ean}:${e.pid}` : 'photo'}" hidden>Refaire</button><button type="button" class="sec" data-a="galerie">Choisir une image</button><input type="file" accept="image/*" id="ph-f" hidden></div>
  ${e ? `<label>Nom du ${e.c ? 'complément' : 'produit'} (facultatif)<input id="ph-t" maxlength="80" autocomplete="off" value="${esc(e.n)}" placeholder="${e.c ? 'Ex. : B12 en gélules' : 'Ex. : tofu fumé Intermarché'}"></label>` : `<label>Ce que c'est<input id="ph-t" maxlength="300" autocomplete="off" placeholder="Ex. : curry de pois chiches, riz, lait de coco"></label>
  <label>Poids mangé en grammes (si tu le connais)<input id="ph-g" inputmode="decimal" autocomplete="off"></label>`}
  ${AUTO ? `<p id="ph-a" class="sm" role="status"></p><button class="pri" id="ph-ok">${e ? 'Lire l\'étiquette' : 'Analyser'}</button>` : `<button class="pri">Envoyer à Claude</button><p class="sm mut">Ton appli Claude s'ouvre avec la photo et le texte : envoie, copie la réponse, puis reviens ici.</p><button type="button" class="pri" data-a="coller">Coller la réponse</button>`}
  <button type="button" class="sec" id="ph-x" data-a="fermer">Annuler</button></form>`);
  const v = $('#ph-v'), dit = t => { const e = $('#ph-e'); if (e) e.textContent = t; };
  let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: e ? 2560 : 1920 }, height: { ideal: e ? 1440 : 1080 } } }); }
  catch { if (v.isConnected && !image) { $('#ph-p').hidden = true; dit('L\'appareil photo ne s\'ouvre pas. Choisis une image à la place.'); } return; }
  if (!v.isConnected || image) return s.getTracks().forEach(t => t.stop());
  finScan(); flux = s; v.srcObject = s; await v.play().catch(() => { });
  const p = s.getVideoTracks()[0]; if (e && p.getCapabilities?.().focusMode?.includes('continuous')) p.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => { });
};
const versClaude = () => image ? NATIF.partager(image.split(',')[1], C.demandePlat($('#ph-t').value.trim(), num($('#ph-g').value), ui.vegan, profil().main)) : toast('Prends d\'abord une photo.');
const garderImage = (src, w, h) => {
  const k = Math.min(1, (etq ? 1600 : 1280) / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  image = c.toDataURL('image/jpeg', .85); finScan();
  $('#ph-i').src = image; $('#ph-i').hidden = false; $('#ph-v').hidden = $('#ph-p').hidden = true; $('#ph-r').hidden = false; $('#ph-e').textContent = '';
};
// Plat décrit avec des mots, sans photo : même chemin qu'une photo (type 'txt')
const dlgTexte = () => {
  if (!NATIF.relie()) { dlgRelais(); suite = dlgTexte; return; }
  etq = image = envoi = null;
  ouvrir(`<form data-f="texte"><h2 id="dlg-t">Décrire un plat</h2><p class="sm mut">Écris ou dicte ce que tu as mangé. Plus tu donnes de quantités, plus c'est juste.</p>
  <label>Ce que tu as mangé<textarea id="ph-t" rows="4" maxlength="1000" placeholder="Ex. : un grand bol de chili aux haricots rouges, 80 g de riz, un demi-avocat et une pomme"></textarea></label>
  <label>Poids total en grammes (si tu le connais)<input id="ph-g" inputmode="decimal" autocomplete="off"></label>
  <p id="ph-a" class="sm" role="status"></p><button class="pri" id="ph-ok">Estimer</button><button type="button" class="sec" id="ph-x" data-a="fermer">Annuler</button></form>`);
  $('#ph-t').focus();
};
const envoyerTexte = () => {
  const t = $('#ph-t').value.trim(); if (t.length < 3) return toast('Écris d\'abord ce que tu as mangé.');
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 200; x.fillStyle = '#fff'; x.fillRect(0, 0, 200, 200);
  const id = uid(), nom = t.length > 60 ? t.slice(0, 59).trim() + '…' : t;
  if (!NATIF.envoyer(JSON.stringify({ id, d: ui.d, nom, type: 'txt', r: repasCible || 'dj', texte: C.demandeTexte(t, num($('#ph-g').value), ui.vegan, peseCru()), image: c.toDataURL('image/jpeg').split(',')[1] }))) return toast('Trop de demandes en attente. Supprimes-en une dans le journal.');
  envoi = id; $('#ph-ok').hidden = true; $('#ph-x').textContent = 'Continuer sans attendre'; $('#ph-a').textContent = 'Envoi en cours…';
};
const dlgRelais = () => {
  const r = NATIF.relie(); suite = null;
  ouvrir(`<form data-f="relais"><h2 id="dlg-t">Relier l'appli à ton PC</h2><p>${r ? 'Ce téléphone est relié à ton PC.' : 'Tes photos et tes textes sont lus par Claude sur ton PC, avec ton compte Claude. Le PC doit être allumé ; sinon ils attendent.'}</p>
  <label>Code affiché sur le PC<input id="re-c" required maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH-JKLM-NPQR"></label>
  <p id="re-e" class="sm" role="status"></p><button class="pri" id="re-ok">Relier</button>
  <div class="row"><button type="button" class="sec" data-a="fermer">Fermer</button>${r ? '<button type="button" class="dang" style="margin-left:auto" data-a="delier">Ne plus relier</button>' : ''}</div></form>`);
};
const ERR = { claude: 'Claude Code est introuvable sur ton PC.', connexion: 'Claude Code n\'est plus connecté à ton compte sur le PC. Reconnecte-le, puis réessaie.', compte: 'Claude Code utilise un compte payant à l\'usage sur le PC. Je n\'ai rien envoyé.', limite: 'Tu as atteint la limite de ton compte Claude. Réessaie plus tard.', echec: 'Claude n\'a pas pu faire l\'estimation.', lecture: 'La réponse de Claude est inutilisable. Réessaie, ou précise ce que c\'est.', etiquette: 'Je n\'ai pas pu lire le tableau. Refais la photo de plus près, bien droite et sans reflet.', vide: 'Ce complément ne contient rien que l\'appli suit (vitamines, minéraux, oméga-3, protéines).' };
const LIRE = { etq: ['fiche', C.lireEtiq], cpl: ['compl', C.lireCompl] }, SANSREESSAI = ['lecture', 'etiquette', 'vide'];
const attentes = () => { if (!AUTO) return []; try { return JSON.parse(NATIF.attentes()).map(p => { if (p.txt == null) return p; const e = LIRE[p.type], l = (e ? e[1] : C.lirePlat)(p.txt); return l.err ? { ...p, err: l.err === 'vide' ? 'vide' : e ? 'etiquette' : 'lecture' } : { ...p, [e ? e[0] : 'plat']: l }; }); } catch { return []; } };
const ouEn = p => p.err ? ERR[p.err] || ERR.echec : p.plat ? 'Estimation prête' : p.fiche || p.compl ? 'Fiche prête à vérifier' : p.vu ? p.type === 'txt' ? 'Claude lit ton texte…' : 'Claude regarde ta photo…' : p.envoye ? 'Envoi réussi. En attente de ton PC.' : 'Envoi en cours…';
const vAttentes = () => { const l = attentes(); return l.length ? `<section class="bloc" style="padding-bottom:16px"><div class="carte"><h2>Envoyé à Claude</h2><ul>${l.map(p => `<li class="attente"><div><b>${esc(p.plat?.n || p.nom || p.fiche?.n || p.compl?.n || (p.type === 'cpl' ? 'Complément en photo' : p.type === 'etq' ? 'Étiquette en photo' : p.type === 'txt' ? 'Plat décrit' : 'Plat en photo'))}</b><p class="sm mut">${p.type === 'cpl' ? 'Complément' : p.type === 'etq' ? 'Étiquette de produit' : `${dateFr(p.d, { weekday: 'short', day: 'numeric', month: 'short' })}, ${esc((REPAS.find(r => r[0] === p.r) || REPAS[1])[1].toLowerCase())}`}. ${esc(ouEn(p))}</p></div><div class="row">${p.plat || p.fiche || p.compl ? `<button class="pri" data-a="voir:${esc(p.id)}">Voir</button>` : p.err && !SANSREESSAI.includes(p.err) ? `<button class="sec" data-a="relancer:${esc(p.id)}">Réessayer</button>` : ''}<button class="sec" data-a="oublier:${esc(p.id)}">Supprimer</button></div></li>`).join('')}</ul></div></section>` : ''; };
const analyser = () => {
  const id = uid(), nom = $('#ph-t').value.trim();
  if (!NATIF.envoyer(JSON.stringify({ id, d: ui.d, nom, ...(etq?.c ? { type: 'cpl', pid: etq.pid, texte: C.demandeCompl(nom) } : etq ? { type: 'etq', r: ui.n === 'journal' && repasCible || '', ean: etq.ean, pid: etq.pid, texte: C.demandeEtiq(nom) } : { r: repasCible || 'dj', texte: C.demandePlat(nom, num($('#ph-g').value), ui.vegan, profil().main) }), image: image.split(',')[1] }))) return toast('Trop de photos en attente. Supprimes-en une dans le journal.');
  envoi = id; $('#ph-ok').hidden = $('#ph-r').hidden = true; $('#ph-x').textContent = 'Continuer sans attendre'; $('#ph-a').textContent = 'Envoi en cours…';
};
// L'aliment proche complète les vitamines : il doit porter le bon nom et avoir à peu près les mêmes calories et protéines
const procheDe = l => { const pres = (a, b, m) => a == null || b == null || Math.abs(a - b) <= Math.max(m, a * .35); for (const m = l.proche.split(/\s+/).filter(Boolean); m.length; m.pop()) { const a = chercher(m.join(' '), 8, false).find(a => pres(l.o.kcal, a.x[0], 35) && pres(l.o.prot, a.x[C.IX.prot], 4)); if (a) return a.id; } return null; };
const dlgFiche = p => {
  envoi = null; ui.d = p.d; repasCible = p.r || null; const l = p.fiche, d = docs[p.pid], v = d && !d.off ? d : null, m = v ? null : ONT.get(p.ean), o = { ...v?.o, ...l.o };
  dlgProduit({ ...(v ? { id: v.id } : {}), ean: p.ean || v?.ean, n: p.nom || v?.n || m?.n || l.n, o, por: l.por ?? v?.por ?? m?.por, base: v?.base || m?.base || procheDe(l), lu: { id: p.id, animal: l.animal || m?.animal, alerte: l.alerte, note: l.note, manque: ETIQ.filter(([k, r]) => r && o[k] == null).map(([k]) => C.NUT[C.IX[k]].n.toLowerCase()).join(', ') } });
};
const dlgPlat = p => {
  envoi = null; plat = p; const c = repasCible || 'dj';
  ouvrir(`<form data-f="plat"><h2 id="dlg-t">${esc(p.n)}</h2><p class="sm mut">Estimation de Claude d'après ${p.txt ? 'ton texte' : 'ta photo'} : un ordre de grandeur, pas une mesure.${p.note ? ' ' + esc(p.note) : ''}</p>
  <div class="g2"><label>Repas<select id="pl-r">${REPAS.map(([k, n]) => `<option value="${k}" ${k === c ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Quantité mangée (g)<input id="pl-g" inputmode="decimal" value="${String(+p.g.toFixed(1)).replace('.', ',')}" required></label></div>
  <div id="apercu"></div>${pied(null, 'Ajouter')}</form>`);
  apercuDe(p, p.g);
};

/* ---------- Dialogues nutrition ---------- */
const dlg = $('#dlg');
const ouvrir = h => { finScan(); dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
const apresFermeture = () => { if (dlg.open || !dlg.innerHTML) return; finScan(); dlg.innerHTML = ''; sale = false; rendre(); };
const fermer = () => { if (dlg.open) dlg.close(); apresFermeture(); };
dlg.addEventListener('close', apresFermeture); // touche Échap
dlg.addEventListener('click', e => { if (e.target === dlg) fermer(); });
const pied = (sup, ok = 'Enregistrer', mot = 'Supprimer') => `<div class="row"><button class="pri">${ok}</button><button type="button" class="sec" data-a="fermer">Annuler</button>${sup ? `<button type="button" class="dang" style="margin-left:auto" data-a="${sup}">${mot}</button>` : ''}</div>`;

const ALIAS = [[/\bpates (completes?|integrales?)/, 'pates seches ble complet'], [/^pates cuites?$/, 'pates seches cuites'], [/\b(boites?|conserves?|bocal)\b/, 'appertise'], [/\blaits? (de |d')?(soja|amande|avoine|riz|chataigne)/, 'boisson $2'], [/\b(yaourt|yogourt)s?( vegetal| vegan)?( au| de)? soja/, 'dessert soja fermente'], [/\b(yaourt|yogourt)s? (vegetal|vegan|coco)/, 'dessert vegetal fermente'], [/\bpst\b|soja texture/, 'proteine soja'], [/\bpatates?\b(?! douce)/, 'pomme de terre'], [/\b(steak|burger) (vegetal|vegan|soja)/, 'soja galette'], [/\bfromage (vegetal|vegan)/, 'vegetale type fromage'], [/\bcreme (de )?soja/, 'preparation soja creme'], [/\bpuree de cacahuetes?/, 'beurre cacahuete'], [/\blevure (maltee|nutritionnelle)/, 'levure alimentaire'],
  [/\b(chou )?kale\b/, 'chou frise'], [/\b(graines?|pepins?) (de )?(courges?|potiron|citrouille)/, 'cucurbitacees graine'], [/\bporridge\b/, 'flocon avoine'], [/\bgranola\b/, 'muesli croustillant'], [/\bwraps?\b/, 'tortilla souple'], [/\bcoca( cola)?\b/, 'cola'], [/^(spaghettis?|pennes?|coquillettes?|macaronis?|fusillis?|tagliatelles?|farfalles?|linguines?)\b/, 'pates seches'], [/\bproteines? (en poudre|vegan|vegetales?)\b/, 'proteine poudre'], [/\bfeves? de soja\b/, 'edamame'], [/^pates( alimentaires)?$/, 'pates seches']];
const VIDES = new Set('de d du des la le les l un une a au aux en et avec'.split(' ')), FIXES = new Set('noix mais ananas radis pois anis cassis riz houmous couscous'.split(' '));
const racine = m => FIXES.has(m) ? m : m.length > 3 ? m.replace(/[sx]$/, '') : m;
const mots = s => s.split(/[^a-z0-9%]+/).filter(m => m && !VIDES.has(m)).map(racine);
let masques = 0; // résultats d'origine animale cachés par « Vegan seulement »
const chercher = (q, max = 40, persos = true) => {
  const brut = norm(q).trim(), phr = ALIAS.reduce((a, [r, x]) => a.replace(r, x), brut), m = mots(phr), mb = mots(brut); if (!m.length) return [];
  const l = [...(persos ? [...tous('p').filter(p => !p.off), ...platsPhoto()].map(p => ({ ...p, v: 1, perso: true, q: norm(p.n) })) : []), ...base];
  for (const a of l) a.w ||= mots(a.q);
  const debut = (a, m) => m.every(x => a.w.some(w => w.startsWith(x))), dedans = (a, m) => m.every(x => a.q.includes(x));
  let r = l.filter(a => debut(a, m) || debut(a, mb)); if (!r.length) r = l.filter(a => dedans(a, m));
  const tout = r.length; if (ui.vegan) r = r.filter(a => a.v); masques = tout - r.length;
  // D'abord les mots entiers, en tête du nom, puis l'aliment simple tel qu'on le mange
  const note = a => (a.perso ? -100 : 0) - m.filter(x => a.w.includes(x)).length / m.length * 40 - (a.w[0] === m[0] ? 40 : 0) - (a.w.slice(0, m.length).join() === m.join() ? 15 : 0)
    - (a.cru ? peseCru() ? 36 : -10 : a.crue && peseCru() ? 0 : /\bcuit/.test(a.q) ? 6 : /\b(crue?s?|frais|fraiche)\b/.test(a.q) ? (a.ray === 'Céréales' ? 4 : 7) : 0) + (/appertise|surgele|preleve|sirop|poudre|preparee?|rechauffer/.test(a.q) && !m.some(x => /surgel|sirop|poudre/.test(x)) ? 8 : 0) + (/^(riz blanc|pates seches standard)/.test(a.q) ? -8 : 0) + a.q.length / 4;
  return r.map(a => ({ a, s: note(a) })).sort((x, y) => x.s - y.s).slice(0, max).map(x => x.a);
};
// Plats estimés par Claude (ia ; txt si décrit sans photo) : gardés pour toujours, date = jour où le plat a été noté la première fois ; cache = retiré de l'historique
const platsPhoto = () => {
  const vus = {}; for (const j of tous('j')) for (const l of Object.values(j.m).flat()) if (docs[l.f]?.ia && !(vus[l.f] <= j.d)) vus[l.f] = j.d;
  return tous('p').filter(p => p.ia && !p.cache).map(p => ({ ...p, perso: true, v: 1, vu: p.vu || vus[p.id] || '' })).sort((a, b) => a.vu < b.vu ? 1 : a.vu > b.vu ? -1 : 0);
};
const infoPlat = p => `${p.txt ? 'Plat décrit' : 'Plat en photo'}${p.vu ? ', ' + court(p.vu) : ''} · ${f(p.por, 0)} g`, kcalPlat = p => f(Math.max(0, p.x[0]) * p.por / 100, 0) + ' kcal';
const recents = () => { const n = {}; for (let i = 0; i < 45; i++) lignesDe(docs['j-' + C.plus(auj(), -i)]).forEach(({ l }) => n[l.f] = (n[l.f] || 0) + 1); return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => aliment(id)).filter(a => a && !a.off); };
const liAlim = (a, act) => `<li><button type="button" class="li" data-a="${act}:${a.id}"><span>${esc(a.n)}<small>${a.ia ? infoPlat(a) : a.perso ? 'Mon produit' : a.ray}${a.cru ? ' · vitamines après cuisson' : ''}${a.v === 2 ? ' · recette à vérifier (vegan ?)' : a.v === 0 ? ' · origine animale' : ''}</small></span><span>${a.ia ? kcalPlat(a) : f(a.x[0], 0) + ' kcal'}</span></button></li>`;
let repasCible = null;
const dlgAjout = k => {
  repasCible = k; ui.plats = false;
  ouvrir(`<div><div class="row sp"><h2 id="dlg-t">${REPAS.find(r => r[0] === k)[1]}</h2><button class="sec" data-a="fermer">Terminé</button></div>
  <input id="rech" type="search" placeholder="Chercher un aliment" aria-label="Chercher un aliment" autocomplete="off">
  <div class="chips"><button data-a="vegan" aria-pressed="${ui.vegan}">Vegan seulement</button>${NATIF ? '<button data-a="scan">Scanner un code-barres</button>' : ''}${PHOTO ? '<button data-a="photo">Photo du plat</button>' : ''}${AUTO ? '<button data-a="texte">Décrire un plat</button>' : ''}${AUTO ? '<button data-a="etiq::">Photo d\'une étiquette</button>' : ''}<button data-a="produit:">Créer un produit</button></div><div id="res"></div></div>`);
  resultats(); $('#rech').focus();
};
const resultats = () => {
  const q = $('#rech').value, r = q.trim() ? chercher(q) : null, rp = tous('r');
  $('#res').innerHTML = r ? (r.length ? `<ul class="liste">${r.map(a => liAlim(a, 'choix')).join('')}</ul>` : `<p class="vide">${masques ? `Rien de vegan à ce nom, mais ${masques} résultat${masques > 1 ? 's' : ''} d'origine animale. Touche « Vegan seulement » pour les voir.` : 'Rien trouvé dans la table. Essaie un mot plus simple (« lentille », « tofu »), ou crée le produit.'}</p>`) + (NATIF && q.trim().length > 2 ? '<div id="mag" style="margin-top:14px"><button class="sec" data-a="magasin">Chercher dans les produits de magasin</button></div>' : '')
    : `${rp.length ? `<h3>Repas gardés</h3><ul class="liste">${rp.map(x => `<li><button class="li" data-a="mettre:${x.id}"><span>${esc(x.n)}<small>${x.l.length} aliments</small></span><span>Ajouter</span></button></li>`).join('')}</ul>` : ''}${(l => l.length ? `<h3 style="margin-top:14px">Plats estimés par Claude</h3><ul class="liste">${(ui.plats ? l : l.slice(0, 3)).map(a => liAlim(a, 'choix')).join('')}</ul>${l.length > 3 && !ui.plats ? `<button type="button" class="sec" data-a="plusplats">Voir les ${l.length} plats</button>` : ''}` : '')(platsPhoto())}${(l => l.length ? `<h3 style="margin-top:14px">Habituels</h3><ul class="liste">${l.map(a => liAlim(a, 'choix')).join('')}</ul>` : '<p class="vide">Tape un nom : tofu, lentille corail, flocon d\'avoine…</p>')(recents())}`;
};
const dlgQte = (id, k, i, g) => {
  const a = aliment(id), l = i != null ? jourDoc(ui.d).m[k][i] : null, por = a ? portions(a) : [];
  if (!a) { ouvrir(`<div><h2 id="dlg-t">Aliment supprimé</h2><div class="row"><button class="dang" data-a="oter:${k}:${i}">Retirer du repas</button><button class="sec" data-a="fermer">Annuler</button></div></div>`); return; }
  ouvrir(`<form data-f="qte:${id}:${k}:${i ?? ''}"><h2 id="dlg-t">${esc(a.n)}</h2><label>Quantité en grammes (ou ml)<input id="qte" inputmode="decimal" value="${String(g ?? l?.g ?? por[0][1]).replace('.', ',')}" required></label>
  ${a.crue || a.cuit ? `<div class="chips"><button type="button" data-a="${a.crue ? 'pese:' + a.crue : 'fixe'}" aria-pressed="${!a.crue}">Pesé ${/poids sec/.test(a.n + aliment(a.crue)?.n) ? 'sec' : 'cru'}</button><button type="button" data-a="${a.cuit ? 'pese:' + a.cuit : 'fixe'}" aria-pressed="${!a.cuit}">Pesé ${[a.id, a.cuit].includes('20591') ? 'réhydraté' : 'cuit'}</button></div>` : ''}
  <div class="chips">${[...por, ['100 g', 100]].map(([n, g]) => `<button type="button" data-a="gr:${g}">${n}${n === '100 g' ? '' : ` · ${f(g, 1)} g`}</button>`).join('')}</div><div id="apercu"></div>
  ${l && ui.d < auj() ? `<button type="button" class="sec" data-a="revoir:${k}:${i}">Ajouter à aujourd'hui</button>` : ''}
  <div class="row"><button class="pri">${l ? 'Enregistrer' : 'Ajouter'}</button><button type="button" class="sec" data-a="${l ? 'fermer' : 'ajout:' + k}">${l ? 'Annuler' : 'Retour'}</button>${l ? `<button type="button" class="dang" style="margin-left:auto" data-a="oter:${k}:${i}">Retirer</button>` : ''}</div></form>`);
  apercu(); $('#qte').select();
};
const apercu = () => {
  const [, id] = dlg.querySelector('form').dataset.f.split(':'); const a = aliment(id), g = num($('#qte').value) || 0; apercuDe(a, g);
  const k = a.perso ? 0 : a.k || aliment(a.crue)?.k; // chez un produit perso, k est le type de fiche if (k && g) $('#apercu').insertAdjacentHTML('beforeend', `<p class="sm mut" style="margin-top:10px">${a.cru ? `Environ ${f(Math.round(g * k / 5) * 5, 0)} g une fois ${a.cuit === '20591' ? 'réhydraté' : 'cuit'}. Vitamines et minéraux comptés après cuisson.` : `Environ ${f(Math.round(g / k / 5) * 5, 0)} g avant cuisson.`}</p>`);
};
const apercuDe = (a, g) => {
  const T = C.cibles(profil());
  const v = k => Math.max(0, a.x[C.IX[k]] || 0) * g / 100;
  const forts = C.SUIVI.filter(k => T[k].t && !['prot', 'fibres', 'la'].includes(k)).map(k => [k, v(k) / T[k].t]).filter(x => x[1] >= .1).sort((x, y) => y[1] - x[1]).slice(0, 6);
  $('#apercu').innerHTML = `<div class="kpi"><div><b>${f(v('kcal'), 0)}</b>kcal</div><div><b>${f(v('prot'), 1)}</b>g protéines</div><div><b>${f(v('gluc'), 1)}</b>g glucides</div><div><b>${f(v('lip'), 1)}</b>g lipides</div></div>${forts.length ? `<p class="sm" style="margin-top:10px">Part de tes besoins du jour : ${forts.map(([k, p]) => `${C.NUT[C.IX[k]].n} ${f(p * 100, 0)} %`).join(', ')}.</p>` : ''}`;
};
// Repas en cours d'après l'heure
const repasActuel = () => { const d = new Date(), h = d.getHours() + d.getMinutes() / 60; return h < 10.5 ? 'pd' : h < 15 ? 'dj' : h < 18 ? 'co' : 'dn'; };
// reste : après l'ajout, on garde le jour affiché pour en reprendre d'autres
const dlgIdee = (id, g, repas = 'co', reste) => {
  const a = aliment(id), l = [...portions(a), ['100 g', 100]];
  ouvrir(`<form data-f="idee:${id}:${reste ? 1 : ''}"><h2 id="dlg-t">${esc(a.n)}</h2><div class="g2"><label>Ajouter aujourd'hui dans<select id="id-r">${REPAS.map(([k, n]) => `<option value="${k}" ${k === repas ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Quantité (g)<input id="qte" inputmode="decimal" value="${String(g).replace('.', ',')}" required></label></div>
  <div class="chips">${l.map(([n, q]) => `<button type="button" data-a="gr:${q}">${n}${n === '100 g' ? '' : ` · ${f(q, 1)} g`}</button>`).join('')}</div><div id="apercu"></div>${pied('', 'Ajouter')}</form>`);
  apercu();
};
const majJour = fn => { const j = clone(jourDoc(ui.d)); fn(j.m); return put('j-' + ui.d, j); };
const dlgProfil = () => {
  const p = profil(), sel = (id, l, v) => `<select id="${id}">${l.map(([k, n]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  ouvrir(`<form data-f="profil"><h2 id="dlg-t">Profil et cibles</h2><p class="sm mut">Le sexe et les règles changent les besoins en fer, zinc et calories.</p>
  <label>Sexe (pour les références)${sel('pf-sexe', [['', 'Choisir'], ['h', 'Homme'], ['f', 'Femme, avec règles'], ['m', 'Femme, sans règles']], p.sexe)}</label>
  <div class="champs"><label>Âge<input id="pf-age" inputmode="numeric" value="${p.age || ''}"></label><label>Taille (cm)<input id="pf-taille" inputmode="decimal" value="${p.taille || ''}"></label><label>Poids (kg)<input id="pf-poids" inputmode="decimal" value="${p.poids || ''}"></label><label>Longueur de ta main (cm)<input id="pf-main" inputmode="decimal" placeholder="environ 18" value="${p.main ? String(p.main).replace('.', ',') : ''}"></label></div><p class="sm mut">Ta main se mesure du pli du poignet au bout du majeur. Elle sert d'échelle sur tes photos de plats.</p>
  <label>Activité${sel('pf-act', [[1.4, 'Sédentaire, peu de sport'], [1.55, '3 à 4 séances par semaine'], [1.7, '5 à 6 séances par semaine'], [1.9, 'Travail physique et sport quotidien']], p.act || 1.55)}</label>
  <label>Objectif${sel('pf-obj', [[-15, 'Perdre du gras'], [0, 'Maintenir'], [10, 'Prendre du muscle']], p.obj ?? 0)}</label>
  <div class="champs"><label>Protéines (g par kg)<input id="pf-prot" inputmode="decimal" value="${p.prot || 1.6}"></label><label>Calories imposées<input id="pf-kcal" inputmode="numeric" placeholder="calcul auto" value="${p.kcal || ''}"></label></div>
  <label>Céréales complètes et légumineuses (règle la cible de zinc)${sel('pf-phy', [[600, 'Peu'], [900, 'Chaque jour'], [1200, 'À presque chaque repas']], p.phy || 900)}</label><label>Pâtes, riz, lentilles… : je les pèse${sel('pf-cru', [[1, 'Crus (secs)'], [0, 'Cuits']], peseCru() ? 1 : 0)}</label>${pied()}${NATIF ? '<h3>Sauvegarde</h3><p class="sm mut">Tes données sont dans ce téléphone. Exporte-les de temps en temps, et avant de changer d\'appareil.</p><div class="row"><button type="button" class="sec" data-a="exporter">Exporter mes données</button><button type="button" class="sec" data-a="importer">Importer un fichier</button></div>' + (AUTO ? '<h3>Analyse des photos</h3><p class="sm mut">' + (NATIF.relie() ? 'Reliée à ton PC.' : 'Pas encore reliée à ton PC.') + '</p><button type="button" class="sec" data-a="relais">Relier à mon PC</button>' : '') + '<h3>Mises à jour</h3><p class="sm mut">Version ' + esc(NATIF.version()) + '. L\'appli récupère seule les modifications publiées dans ce dépôt GitHub.</p><label>Dépôt (compte/depot)<input id="maj-r" autocapitalize="off" autocomplete="off" spellcheck="false" value="' + esc(NATIF.lireDepot()) + '"></label><button type="button" class="sec" data-a="majver">Enregistrer et vérifier</button>' : ''}</form>`);
};

/* ---------- Séances ---------- */
const exos = () => { const m = new Map(C.EXOS.map(e => [e.id, e])); tous('e').forEach(e => m.set(e.id, e)); return m; };
let cacheExos = null;
const exo = id => (cacheExos ||= exos()).get(id);
const seances = () => tous('s').sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : (b.t0 || 0) - (a.t0 || 0));
const nbSets = s => s.x.reduce((a, l) => a + C.faites(l.sets).length, 0);
const tonnage = s => s.x.reduce((a, l) => { const e = exo(l.e); return a + (!e || e.type === 's' ? 0 : C.faites(l.sets).reduce((b, q) => b + C.charge(q, e.type, s.pc) * +q.r, 0)); }, 0);
const programmes = () => tous('t').sort((a, b) => (a.o ?? 1e6) - (b.o ?? 1e6) || a.n.localeCompare(b.n, 'fr', { numeric: true }));
const etiq = p => { const m = p.n.match(/^(?:jour|day|j)\s*(\d+)/i); return m ? 'J' + m[1] : p.n.slice(0, 5); };
const chaine = () => { const P = programmes().filter(p => !p.hors); return { P, ...C.enchaine(P, tous('s')) }; };
// Date -> rang du programme prévu, à partir d'aujourd'hui (ou demain si une séance est déjà faite)
const planning = ({ P, suiv }, fin) => {
  const m = new Map(), js = profil().jours || []; if (!P.length) return m;
  let d = tous('s').some(s => !s.on && s.d === auj()) ? C.plus(auj(), 1) : auj(), k = suiv; if (!js.length) return m.set(d, k);
  for (; d <= fin; d = C.plus(d, 1)) if (js.includes(C.jour(d).getDay())) { m.set(d, k); k = (k + 1) % P.length; } return m;
};
const JS = [[1, 'L', 'lundi'], [2, 'M', 'mardi'], [3, 'M', 'mercredi'], [4, 'J', 'jeudi'], [5, 'V', 'vendredi'], [6, 'S', 'samedi'], [0, 'D', 'dimanche']];
/* ---------- Exercices reportés (profil.rep) : {e, r, s (séries), d et n (jour et nom de la séance manquée), de (séance où on l'a reporté)} ---------- */
const reports = () => (profil().rep || []).filter(r => exo(r.e)), rangerReports = l => { const p = { ...clone(profil()), k: 'profil', rep: l }; if (!l.length) delete p.rep; return put('profil', p); };
const ajoutReport = (l, r) => { const a = l.find(x => x.e === r.e && x.de === r.de); if (a) a.s += r.s; else l.push(r); return l; };
const nSer = n => `${n} série${n > 1 ? 's' : ''}`;
// Les reportés passent en premier ; un exercice déjà prévu ce jour-là reçoit les séries en plus
const avecReports = (x, rep) => {
  const neufs = []; for (const r of rep) { const l = x.find(l => l.e === r.e) || neufs.find(l => l.e === r.e), info = { d: r.d, n: r.n, s: r.s + (l?.rep?.s || 0) }, v = Array.from({ length: r.s }, () => ({})); if (l) { l.sets.push(...v); l.rep = info; } else neufs.push({ e: r.e, r: r.r, sets: v, rep: info }); }
  return [...neufs, ...x];
};
const vReports = () => { const l = reports(), on = seances().find(s => s.on); return l.length ? `<section class="bloc"><div class="alerte rp"><h2>${l.length > 1 ? 'Exercices reportés' : 'Exercice reporté'}</h2><p>${on ? 'Pour la séance d\'après.' : `Ajouté${l.length > 1 ? 's' : ''} en premier dans ta prochaine séance.`}</p><ul>${l.map((r, i) => `<li class="row sp"><span><b>${esc(exo(r.e).n)}</b><br>${nSer(r.s)}, depuis « ${esc(r.n)} » du ${court(r.d)}</span><button data-a="repoter:${i}">Ne plus reporter</button></li>`).join('')}</ul></div></section>` : ''; };

/* ---------- Repos entre les muscles : mêmes muscles deux jours de suite ---------- */
// Jour où tombent les exercices reportés : la séance suivante, donc pas celle en cours
const jourReports = plan => [...plan.keys()][seances().some(s => s.on) ? 1 : 0];
const accepte = (a, b) => !!refus()['rec:' + a + '.' + b];
const prevuX = p => p.x.map(l => ({ e: l.e, s: K.series(l) })), faitX = s => s.x.map(l => ({ e: l.e, s: (s.on ? l.sets : C.faites(l.sets)).length }));
// Séance réellement faite la veille de d : {n, t, x}
const veilleDe = (d, c) => { const l = tous('s').filter(s => !s.on && s.d === C.plus(d, -1)); return l.length ? { n: l.map(s => s.n).join(' + '), t: c.P[c.rang(l.at(-1))]?.id, x: l.flatMap(faitX) } : null; };
const gene = z => z.mus.length || z.memes.length;
// Jours prévus où un muscle n'a pas eu de jour de repos : date -> {mus, memes, ex, apres}
const reposPrevus = (c, plan) => {
  const m = new Map(), premier = [...plan.keys()][0], jr = jourReports(plan);
  for (const [d, k] of plan) {
    const p = c.P[k], h = C.plus(d, -1), q = plan.has(h) ? c.P[plan.get(h)] : null, a = q ? { n: q.n, t: q.id, x: [...prevuX(q), ...(h === jr ? reports() : [])] } : d === premier ? veilleDe(d, c) : null; if (!a || accepte(a.t, p.id)) continue;
    const z = K.choc(a.x, [...prevuX(p), ...(d === jr ? reports() : [])], exo); if (gene(z)) m.set(d, { ...z, apres: a.n });
  }
  return m;
};
// Paires de programmes qui se suivent à un jour d'écart dans la semaine ; il faut connaître les jours d'entraînement
const reposProg = () => { const c = faireCoach(), P = c.etat.P; return c.etat.choisis && c.s ? c.s.suites.filter(x => gene(x) && !accepte(P[x.a].id, P[x.b].id)).map(x => ({ ...x, pa: P[x.a], pb: P[x.b] })) : []; };
const rougesDe = id => new Set(reposProg().filter(x => x.pb.id === id).flatMap(x => x.ex));
const pourquoi = z => [z.mus.length ? z.mus.join(', ').toLowerCase() : '', z.memes.length ? 'même exercice : ' + z.memes.map(nomE).join(', ') : ''].filter(Boolean).join(' ; ');
const vRepos = (c, prevus) => {
  const l = reposProg(), [d, z] = [...prevus][0] || [], premier = [...planning(c, auj()).keys()][0], proche = z && d === premier && !l.some(x => x.pb.id === c.P[c.suiv]?.id) ? z : null;
  const choix = !(profil().jours || []).length && c.P.length > 1 ? 'Choisis tes jours d\'entraînement dans le calendrier, juste en dessous : l\'appli te montrera en rouge les séances où un muscle n\'a pas assez de repos, et comment corriger.' : '';
  if (!l.length && !proche) return choix && `<section class="bloc"><p class="carte">${choix}</p></section>`;
  return `<section class="bloc"><div class="alerte rg"><h2>Pas assez de repos</h2>${proche ? `<p><b>Prochaine séance</b>, le lendemain de ${esc(proche.apres)} : ${pourquoi(proche)}.</p>` : ''}${l.length ? `<ul>${l.map(x => `<li><b>${esc(x.pb.n)}</b>, le lendemain de ${esc(x.pa.n)}<br>${x.ex.map(nomE).join(', ')}<small>${pourquoi(x)}</small></li>`).join('')}</ul><div class="row"><button data-a="recup">Corriger sans perdre de séries</button></div>` : choix && `<p>${choix}</p>`}</div></section>`;
};
let plans = [], planFait = null;
const texteEtape = ({ m, avant: E }) => {
  const P = E.P; if (m.t === 'ordre') return m.contenu ? m.o.map((k, i) => k === i ? '' : `<b>${esc(P[i].n)}</b> prend les exercices de ${esc(P[k].n)}`).filter(Boolean).join('<br>') : `Nouvel ordre : <b>${m.o.map(k => esc(P[k].n)).join(' → ')}</b>`;
  return m.t === 'troc' ? `Échange <b>${nomE(P[m.p].x[m.i].e)}</b> (${esc(P[m.p].n)}) et <b>${nomE(P[m.q].x[m.j].e)}</b> (${esc(P[m.q].n)})` : texteModif(m, E);
};
const dlgRecup = () => {
  const c = faireCoach(), E = c.etat, l = reposProg(), nb = E.P.reduce((t, p) => t + p.x.reduce((a, x) => a + K.series(x), 0), 0); plans = l.length ? K.corriger(E, exo) : [];
  ouvrir(`<div><div class="row sp"><h2 id="dlg-t">Repos entre les muscles</h2><button class="sec" data-a="fermer">Fermer</button></div>
  ${planFait ? '<div class="monte row sp"><span>Modification enregistrée.</span><button class="sec" data-a="recupannule">Annuler la modification</button></div>' : ''}
  ${l.length ? `<div class="alerte rg"><ul>${l.map(x => `<li><b>${esc(x.pa.n)}</b>, puis <b>${esc(x.pb.n)}</b> le lendemain<br>${x.ex.map(nomE).join(', ')}<small>${pourquoi(x)}</small></li>`).join('')}</ul></div>` : '<p><b>Chaque muscle a au moins un jour de repos entre deux séances.</b></p>'}
  ${plans.length ? `<p>${plans.length > 1 ? 'Choisis une solution. Elles gardent' : 'Cette solution garde'} tous tes exercices et tes ${nb} séries : seule leur place change.</p>` + plans.map((p, i) => { const r = p.suites.filter(x => gene(x) && !accepte(p.etat.P[x.a].id, p.etat.P[x.b].id)); return `<article class="carte avis"><h3>Solution ${i + 1}</h3><div class="monte">${p.etapes.map(e => `<p>${texteEtape(e)}</p>`).join('')}</div><p class="sm">${r.length ? '<b>Améliore, sans tout régler.</b> Il reste : ' + r.map(x => `${esc(p.etat.P[x.b].n)} après ${esc(p.etat.P[x.a].n)} (${pourquoi(x)})`).join(', ') + '.' : '<b>Règle tout.</b> Plus aucun muscle chargé deux jours de suite.'}</p><div class="row"><button class="pri" data-a="recupok:${i}">Appliquer</button></div></article>`; }).join('') : l.length ? '<p>Je ne trouve pas mieux sans enlever de séries, avec ces jours d\'entraînement. Le premier jour, arrête-toi 1 à 3 répétitions avant l\'échec : tu récupéreras plus vite.</p>' : ''}
  ${l.length ? `<div class="row"><button class="sec" data-a="recupnon">Laisser comme ça</button></div><p class="sm mut">Le rouge disparaît ; tu pourras revoir ces alertes dans Coach.</p>` : ''}
  ${plans.length ? '<p class="sm mut">Calculé à partir de ta prochaine séance et de tes jours d\'entraînement. Si tu sautes un jour, la suite se décale et je recalcule.</p>' : ''}
  <p class="sm mut">S'entraîner deux jours de suite sur un muscle n'empêche pas de progresser, mais tu risques d'être moins fort le deuxième jour. Je compte un muscle à partir de 3 séries chaque jour, sans les mollets ni les abdos.</p>
  <details><summary>Ce que disent les études</summary>${['recup', 'suite', 'freq'].map(k => K.ETUDES[k]).map(([q, rv, dit, id]) => `<p class="sm" style="margin-top:10px"><b>${q}</b>, ${rv}. ${dit} <span class="mut">PubMed ${id}</span></p>`).join('')}</details></div>`);
};
const appliquerPlan = i => {
  const av = faireCoach().etat, ap = plans[i]?.etat; if (!ap) return; const avant = {}, ecrit = (id, v) => { if (!(id in avant)) avant[id] = clone(docs[id] || null); return put(id, v); };
  for (const p of ap.P) { const q = av.P.find(q => q.id === p.id); if (JSON.stringify(q.x) !== JSON.stringify(p.x)) ecrit(p.id, { ...clone(docs[p.id]), x: clone(p.x) }); }
  if (ap.P.some((p, k) => p.id !== av.P[k].id)) { const ids = new Set(ap.P.map(p => p.id)), file = ap.P.map(p => p.id); programmes().map(p => ids.has(p.id) ? file.shift() : p.id).forEach((id, o) => { if (docs[id].o !== o) ecrit(id, { ...clone(docs[id]), o }); }); }
  if (JSON.stringify(ap.jours) !== JSON.stringify(av.jours)) ecrit('profil', { ...clone(profil()), k: 'profil', jours: ap.jours });
  planFait = avant; dlgRecup(); toast('Programme modifié');
};
const vCalendrier = (c, prevus) => {
  const m = ui.mois, x = C.jour(m), fin = C.iso(new Date(x.getFullYear(), x.getMonth() + 1, 0, 12)), plan = planning(c, C.plus(C.lundi(fin), 6)), js = profil().jours || [], parJour = {};
  tous('s').forEach(s => { if (!s.on) (parJour[s.d] ||= []).push(s); }); const premier = [...plan.keys()][0]; let h = '';
  for (let d = C.lundi(m); d <= C.plus(C.lundi(fin), 6); d = C.plus(d, 1)) {
    const l = parJour[d], p = l ? null : c.P[plan.get(d)], r = l ? c.P[c.rang(l.at(-1))] : null, dit = l ? 'fait : ' + l.map(s => s.n).join(', ') : p ? 'à faire : ' + p.n + (prevus.has(d) ? ', pas assez de repos : ' + prevus.get(d).mus.join(', ') : '') : '';
    h += `<button class="cj ${l ? 'fait' : p ? (prevus.has(d) ? 'court ' : '') + (d === premier ? 'suiv' : 'prevu') : ''} ${d === jourReports(plan) && reports().length ? 'rep' : ''} ${d === auj() ? 'auj' : ''} ${d.slice(0, 7) === m.slice(0, 7) ? '' : 'hm'}" data-a="jourcal:${d}" ${dit ? '' : 'disabled'} aria-label="${esc(dateFr(d) + (dit ? ', ' + dit : ''))}"><b>${+d.slice(8)}</b><small>${l ? r ? esc(etiq(r)) : '✓' : p ? esc(etiq(p)) : ''}</small></button>`;
  }
  return `<section class="bloc"><div class="row sp"><h2>Calendrier</h2><div class="row" style="gap:2px"><button class="ico" data-a="mois:-1" aria-label="Mois précédent">‹</button><b>${dateFr(m, { month: 'long', year: 'numeric' })}</b><button class="ico" data-a="mois:1" aria-label="Mois suivant">›</button></div></div>
  <div class="cal">${JS.map(([k, t, n]) => `<button class="cs" data-a="jsem:${k}" aria-pressed="${js.includes(k)}" aria-label="Je m'entraîne le ${n}">${t}</button>`).join('')}${h}</div>
  <p class="sm mut" style="margin-top:10px"><span class="pt fait"></span> fait &nbsp; <span class="pt suiv"></span> à faire${prevus.size ? ' &nbsp; <span class="pt court"></span> pas assez de repos' : ''}${reports().length ? ' &nbsp; <span class="pt rep"></span> exercice reporté' : ''}. ${js.length ? 'Si tu sautes un jour, la suite se décale toute seule.' : 'Touche les lettres des jours où tu t\'entraînes : la suite de tes séances se placera dans le calendrier.'}</p></section>`;
};
const vChaine = (c, on, prevus, mal = new Set(reposProg().map(x => x.pb.id)), proche = prevus.has([...planning(c, auj()).keys()][0])) => c.P.length ? `<section class="bloc"><h2>Mon enchaînement</h2><div class="chaine">${c.P.map((p, i) => { const enc = on && c.rang(on) === i, e = enc ? 'suiv' : i === c.suiv && !(on && c.rang(on) >= 0) ? 'suiv' : c.faits.has(i) ? 'fait' : ''; const rg = e !== 'fait' && (mal.has(p.id) || !enc && i === c.suiv && proche), rp = !on && i === c.suiv && reports().length; return `<button class="${rg ? 'court ' : ''}${e}" data-a="${enc ? 'reprendre:' + on.id : 'voirprog:' + p.id}"><b>${esc(p.n)}</b><small>${enc ? 'En cours' : e === 'suiv' ? 'À faire' : e ? '✓ Fait le ' + court(c.faits.get(i)) : 'Ensuite'}</small>${rg ? '<small><b>Peu de repos</b></small>' : ''}${rp ? `<small class="rep">+ ${rp} reporté${rp > 1 ? 's' : ''}</small>` : ''}</button>`; }).join('')}</div></section>` : '';
/* ---------- Coach : conseils tirés d'études, à accepter ou refuser ---------- */
const K = window.Coach, JOURS = Object.fromEntries(JS.map(([k, , n]) => [k, n]));
let coach = null, cleCoach = '', idee = {}, annule = null; // idee : proposition affichée pour chaque conseil ; annule : documents d'avant la dernière modification acceptée
const refus = () => profil().coach?.non || {};
const faireCoach = () => {
  const P = programmes().filter(p => !p.hors && p.x.length), l = seances().filter(s => !s.on), js = profil().jours || [], du = C.plus(auj(), -28), rec = l.filter(s => s.d > du);
  // Où on en est dans l'enchaînement : les repos dépendent du jour où tombe chaque programme
  const ch = chaine(), d0 = C.plus(auj(), +tous('s').some(s => !s.on && s.d === auj())), k0 = P.findIndex(p => p.id === ch.P[ch.suiv]?.id), debut = js.length ? { j: (C.jour(d0).getDay() + 6) % 7, k: Math.max(0, k0) } : undefined;
  const cle = JSON.stringify([P, js, debut, profil().repos, profil().rm, l.length, l[0]?.d, l[0]?.id]); if (coach && cle === cleCoach) return coach;
  // Sans jours choisis : le rythme des 4 dernières semaines, sinon une fois chaque programme par semaine
  const reel = rec.length >= 4 && l.at(-1).d <= du ? Math.round(rec.length / 4) : 0, n = Math.min(7, Math.max(1, js.length || reel || P.length));
  const jours = js.length ? js : { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 0] }[n];
  const ids = new Set(P.flatMap(p => p.x.map(x => x.e))), baisses = suivis().filter(o => ids.has(o.e.id)).map(o => ({ id: o.e.id, d: o.h.at(-1).d, ...C.verdict(o.h, cleRef(o.e, o.h)) })).filter(b => b.v === 'baisse' && b.d > du);
  const etat = { P, jours, debut, choisis: !!js.length, repos: profil().rm === 'non' ? null : dureeRepos() };
  cleCoach = cle; idee = {}; return coach = { etat, n, reel, ...K.analyser(etat, exo, [...exos().values()].filter(e => !e.off && e.m1?.length), baisses) };
};
const aVoir = c => c.avis.filter(a => !refus()[a.cle]);
const nomE = id => esc(exo(id)?.n || '?'), sr = n => f(K.arr(n), 1) + ' série' + (n >= 2 ? 's' : '');
const texteModif = (m, E) => {
  const P = E.P, p = esc(P[m.p]?.n), l = P[m.p]?.x[m.i], rep = (s, r, e) => `${s} × ${esc(r)}${exo(e)?.type === 's' ? ' s' : ''}`;
  return { sets: () => `<b>${p}</b> : ${nomE(l.e)}, passe de ${K.series(l)} à <b>${m.s} séries</b>`, reps: () => `<b>${p}</b> : ${nomE(l.e)}, passe de ${esc(l.r || '8-12')} à <b>${esc(m.r)} répétitions</b>, en montant le poids`,
    ajout: () => `<b>${p}</b> : ajoute <b>${nomE(m.e)}</b>, ${rep(m.s, m.r, m.e)}`, remplace: () => `<b>${p}</b> : remplace ${nomE(l.e)} par <b>${nomE(m.e)}</b>, ${rep(m.s, m.r, m.e)}`,
    depl: () => `Déplace <b>${nomE(l.e)}</b> de ${p} vers <b>${esc(P[m.q].n)}</b>`, echange: () => m.contenu ? `Échange le contenu de <b>${p}</b> et de <b>${esc(P[m.q].n)}</b>` : `Inverse <b>${p}</b> et <b>${esc(P[m.q].n)}</b> dans ton enchaînement`,
    tri: () => `<b>${p}</b> : fais ${nomE(P[m.p].x[m.o.find((k, i) => k !== i)].e)} plus tôt`, jours: () => `Entraîne-toi le <b>${JS.filter(j => m.j.includes(j[0])).map(j => j[2]).join(', ')}</b>`, repos: () => `Minuteur de repos : passe à <b>${minSec(m.s)}</b>` }[m.t]();
};
const texteAvis = (a, E) => {
  const m = a.m?.toLowerCase(), P = E.P;
  return { recup: () => [a.a === a.b ? `${esc(P[a.a].n)} deux jours de suite` : `Peu de repos entre ${esc(P[a.a].n)} et ${esc(P[a.b].n)}`, `${a.memes.length ? 'Tu refais ' + a.memes.slice(0, 3).map(nomE).join(', ') + ' le lendemain. ' : ''}${a.mus.length ? `Muscles bien chargés les deux jours : ${a.mus.join(', ').toLowerCase()}. ` : ''}Ça n'empêche pas de progresser, mais tu risques d'être moins fort le deuxième jour, surtout si tu vas à l'échec. Dans tous les cas, garde une petite marge avant l'échec le premier jour.`],
    seance: () => [`${a.m} : ${sr(a.v)} dans ${esc(P[a.p].n)}`, `Au-delà d'environ ${K.SEANCE} séries pour un muscle dans la même séance, les suivantes ne rapportent presque plus rien. Mieux vaut les faire un autre jour.`],
    bas: () => [`${a.m} : ${sr(a.v)} par semaine`, `Le repère est d'au moins ${K.BAS} séries par semaine pour bien développer un muscle. Les exercices où il aide seulement comptent pour une demi-série.`],
    haut: () => [`${a.m} : ${sr(a.v)} par semaine`, 'Au-dessus de 20 séries, le gain devient faible et la fatigue continue de monter. Si tu progresses et récupères bien, tu peux garder ce volume.'],
    freq: () => [`${a.m} : une seule séance par semaine`, 'Pour le volume du muscle, ça ne change presque rien. Pour la force, deux séances par semaine marchent mieux.'],
    ordre: () => [`${nomE(a.gros)} passe après ${nomE(a.petit)}`, `Dans ${esc(P[a.p].n)}, ${nomE(a.petit)} fatigue déjà le muscle. Pour gagner en force sur ${nomE(a.gros)}, fais-le en premier. Si tu vises seulement le muscle, l'ordre n'a pas d'importance.`],
    reps: () => ['Aucun exercice lourd', 'Tous tes gros exercices visent plus de 8 répétitions. C\'est très bien pour le muscle. Si tu veux aussi gagner en force, passes-en un en plus lourd.'],
    repos: () => [`Repos court : ${minSec(a.v)} entre les séries`, 'Un peu plus de repos aide à garder tes répétitions d\'une série à l\'autre.'],
    baisse: () => ['Exercices en baisse', a.l.map(b => `${nomE(b.id)} (−${f(Math.abs(b.e), 1)} %)`).join(', ') + '. Vérifie d\'abord ton sommeil et tes calories, et arrête-toi un peu avant l\'échec pendant une ou deux semaines. Une semaine d\'arrêt complet n\'est pas une solution prouvée.'] }[a.sujet]();
};
const carteAvis = (a, E) => {
  const [t, p] = texteAvis(a, E), n = a.modifs.length, i = (idee[a.cle] || 0) % (n || 1), r = a.modifs[i], v = r?.apres?.v;
  return `<article class="carte avis"><h3>${t}</h3><p>${p}</p>
  ${r ? `<div class="monte">${texteModif(r.m, E)}.${v != null ? `<br><span class="sm">${a.sujet === 'freq' ? `${a.m} : ${f(v, 1)} fois par semaine` : `${a.m} : ${f(K.arr(a.v), 1)} → ${sr(v)} ${a.sujet === 'seance' ? 'dans cette séance' : 'par semaine'}`}</span>` : ''}</div>` : ''}
  <div class="row">${a.sujet === 'recup' ? '<button class="pri" data-a="recup">Corriger sans perdre de séries</button>' : ''}${r ? `<button class="pri" data-a="coachoui:${esc(a.cle.replaceAll(':', '|'))}">Accepter</button>` : ''}${n > 1 ? `<button class="sec" data-a="coachidee:${esc(a.cle.replaceAll(':', '|'))}">Autre idée (${i + 1}/${n})</button>` : ''}<button class="sec" data-a="coachnon:${esc(a.cle.replaceAll(':', '|'))}">${r ? 'Refuser' : a.sujet === 'recup' ? 'Laisser comme ça' : 'Compris'}</button></div>
  <details><summary>Ce que disent les études</summary>${a.etudes.map(k => K.ETUDES[k]).map(([q, rv, dit, id]) => `<p class="sm"><b>${q}</b>, ${rv}. ${dit} <span class="mut">PubMed ${id}</span></p>`).join('')}</details></article>`;
};
const MAXAVIS = 5;
const dlgCoach = (haut = 0) => {
  const c = faireCoach(), E = c.etat, l = aVoir(c), nr = Object.keys(refus()).length, js = profil().jours || [], ech = 25;
  ouvrir(`<div><div class="row sp"><h2 id="dlg-t">Analyse de mes programmes</h2><button class="sec" data-a="fermer">Fermer</button></div>
  ${annule ? '<div class="monte row sp"><span>Modification enregistrée.</span><button class="sec" data-a="coachannule">Annuler la modification</button></div>' : ''}
  <p class="sm mut">${js.length ? `Calculé sur tes ${c.n} jour${c.n > 1 ? 's' : ''} d'entraînement par semaine.` : `<b>Choisis tes jours d'entraînement pour une analyse plus juste.</b> En attendant, je compte ${c.n} séance${c.n > 1 ? 's' : ''} par semaine${c.reel ? ', ton rythme des 4 dernières semaines' : ''}, et les jours de repos sont supposés.`}</p>
  <div class="cal">${JS.map(([k, t, n]) => `<button class="cs" data-a="coachjour:${k}" aria-pressed="${js.includes(k)}" aria-label="Je m'entraîne le ${n}">${t}</button>`).join('')}</div>
  ${l.some(a => a.sujet === 'bas') ? '<p class="sm">Si tu ajoutes des séries, vas-y par étapes : une ou deux modifications par semaine, pas tout d\'un coup.</p>' : ''}
  ${l.length ? l.slice(0, MAXAVIS).map(a => carteAvis(a, E)).join('') + (l.length > MAXAVIS ? `<p class="sm mut">Et ${l.length - MAXAVIS} autre${l.length > MAXAVIS + 1 ? 's' : ''} ensuite, du plus au moins utile.</p>` : '') : '<p><b>Rien à changer.</b> Tes programmes suivent les repères des études. Le plus important maintenant : être régulier et augmenter les poids petit à petit.</p>'}
  <details><summary>Mes séries prévues par semaine</summary><div style="margin-top:8px">${K.SUIVIS.map(m => { const v = c.s?.vol[m] || 0; return `<div class="vb"><span>${m}</span><span class="p"><i style="width:${Math.min(100, v / ech * 100)}%"></i></span><b>${f(K.arr(v), 1)}</b></div>`; }).join('')}</div><p class="sm mut">La zone verte va de 10 à 20 séries.</p></details>
  ${nr ? `<button class="sec" data-a="coachrevoir">Revoir les conseils refusés (${nr})</button>` : ''}
  <p class="sm mut">Ce sont des repères moyens, pas une prescription : ta forme et tes progrès passent avant. En cas de douleur, demande à un professionnel de santé.</p></div>`);
  dlg.scrollTop = haut;
};
const trouve = k => { const c = faireCoach(), a = c.avis.find(a => a.cle === k.replaceAll('|', ':')); return { c, a, r: a?.modifs[(idee[a.cle] || 0) % (a.modifs.length || 1)] }; };
const accepter = k => {
  const { c, r } = trouve(k); if (!r) return; const av = c.etat, ap = K.appliquer(av, r.m), avant = {}, ecrit = (id, v) => { avant[id] ??= clone(docs[id] || null); return put(id, v); };
  for (const p of ap.P) { const vieux = av.P.find(q => q.id === p.id); if (JSON.stringify(vieux.x) !== JSON.stringify(p.x)) ecrit(p.id, { ...clone(docs[p.id]), x: clone(p.x) }); }
  if (r.m.t === 'echange' && !r.m.contenu) { const l = programmes().map(p => p.id), i = l.indexOf(av.P[r.m.p].id), j = l.indexOf(av.P[r.m.q].id); [l[i], l[j]] = [l[j], l[i]]; l.forEach((id, o) => { if (docs[id].o !== o) ecrit(id, { ...clone(docs[id]), o }); }); }
  if (r.m.t === 'jours') ecrit('profil', { ...clone(profil()), k: 'profil', jours: r.m.j }); if (r.m.t === 'repos') ecrit('profil', { ...clone(profil()), k: 'profil', repos: r.m.s });
  annule = avant; dlgCoach(); toast('Programme modifié');
};
const vCoach = t => { if (!t.some(p => !p.hors && p.x.length)) return ''; const n = aVoir(faireCoach()).length; return `<div class="carte avis" style="margin-top:14px"><h3>Coach</h3><p>${n ? `${n} amélioration${n > 1 ? 's' : ''} possible${n > 1 ? 's' : ''} d'après les études : repos, nombre de séries, équilibre.` : 'Tes programmes suivent les repères des études.'}</p><div class="row"><button class="${n ? 'pri' : 'sec'}" data-a="coach">${n ? 'Voir les conseils' : 'Voir l\'analyse'}</button></div></div>`; };
const vSeances = () => {
  const l = seances(), on = l.find(s => s.on), t = programmes(), c = chaine(), suiv = c.P[c.suiv], fin = l.filter(s => !s.on), x = C.jour(ui.mois), prevus = reposPrevus(c, planning(c, C.plus(C.lundi(C.iso(new Date(x.getFullYear(), x.getMonth() + 1, 0, 12))), 6)));
  return `<section class="band"><div class="in" style="padding-top:20px"><h1>${on ? 'Séance en cours' : suiv ? 'Prochaine séance : ' + esc(suiv.n) : 'Prêt pour ta séance ?'}</h1><div class="row" style="margin-top:16px">${on ? `<button class="pri" style="background:var(--acc);color:#1d0d02" data-a="reprendre:${on.id}">Reprendre « ${esc(on.n)} »</button>` : ''}${!on && suiv ? `<button class="pri" style="background:var(--acc);color:#1d0d02" data-a="lancer:${suiv.id}">Commencer</button>` : ''}<button class="${on || suiv ? 'sec' : 'pri'}" ${on || suiv ? '' : 'style="background:var(--acc);color:#1d0d02"'} data-a="libre">Séance libre</button></div></div></section>
  ${vReports()}${vChaine(c, on, prevus)}${vRepos(c, prevus)}${vCalendrier(c, prevus)}
  <section class="bloc"><div class="row sp"><h2>Mes programmes</h2><button class="sec" data-a="prog:">Nouveau programme</button></div>${vCoach(t)}
  ${t.length ? `<div class="g2" style="margin-top:14px">${t.map(p => `<article class="carte"><div class="row sp"><h3>${esc(p.n)}</h3><div class="row" style="gap:2px">${p === t[0] ? '' : `<button class="ico" data-a="tmonte:${p.id}" aria-label="Avancer ${esc(p.n)} dans l'enchaînement">↑</button>`}<button class="sec" data-a="prog:${p.id}">Modifier</button></div></div>${p.hors ? '<p class="sm mut">Hors de l\'enchaînement</p>' : ''}<p class="mut sm" style="margin-top:6px">${(R => p.x.map(x => { const t = `${esc(exo(x.e)?.n || '?')} ${x.s} × ${esc(x.r || '–')}`; return R.has(x.e) ? `<b class="tr">${t}</b>` : t; }).join(' · '))(rougesDe(p.id))}</p></article>`).join('')}</div>` : '<p class="mut" style="margin-top:8px">Un programme, c\'est ta séance type (Push, Jambes…) avec ses exercices et leur nombre de séries. Crée-en un par jour (Jour 1, Jour 2…) : ils s\'enchaînent ensuite tout seuls.</p>'}</section>
  <section class="bloc"><h2>Historique</h2>${fin.length ? `<p class="mut" style="margin-top:8px">Touche une séance pour la corriger : titre, exercices, répétitions.</p><ul class="liste">${fin.slice(0, 60).map(s => `<li><button class="li" data-a="reprendre:${s.id}"><span>${esc(s.n)}<small>${dateFr(s.d)} · ${s.x.map(x => esc(exo(x.e)?.n || '?')).slice(0, 4).join(', ')}${s.x.length > 4 ? '…' : ''}</small></span><span>${nbSets(s)} série${nbSets(s) > 1 ? 's' : ''}<small>${f(tonnage(s), 0)} kg</small></span></button></li>`).join('')}</ul>` : '<p class="mut" style="margin-top:8px">Tes séances terminées apparaîtront ici.</p>'}</section>`;
};
const precedente = (eid, s) => seances().find(o => !o.on && o.id !== s.id && o.d <= s.d && o.x.some(l => l.e === eid && C.faites(l.sets).length));
const setsPrec = (eid, s) => { const p = precedente(eid, s); return p ? p.x.filter(l => l.e === eid).flatMap(l => C.faites(l.sets)) : []; };
const conseils = (l, s) => C.conseil(setsPrec(l.e, s), exo(l.e) || { n: '', type: 'kg', m1: [] }, l.r, s.pc);
// Phrase affichée sous l'exercice : augmenter, ou gagner une répétition
const phraseConseil = (c, e, obj) => {
  if (!c.length) return ''; const h = c.filter(x => x.haut), s = C.seuil(obj);
  if (h.length) return `<p class="monte"><b>↑ Augmente le poids : ${[...new Set(h.map(x => (e.type === 'pc' ? '+' : '') + f(x.kg, 2) + ' kg'))].join(' puis ')}</b>${h.length < c.length ? `, série${h.length > 1 ? 's' : ''} ${c.flatMap((x, i) => x.haut ? [i + 1] : []).join(', ')}` : ''}. Tu as dépassé ${s} répétitions la dernière fois.</p>`;
  return `<p class="sm mut" style="margin-top:6px">${e.type === 's' ? 'Vise 5 secondes de plus par série.' : c.some(x => x.kg > 0) ? `Garde le même poids et vise une répétition de plus. Au-dessus de ${s}, tu augmentes.` : 'Vise une répétition de plus par série.'}</p>`;
};
const reglage = o => put('profil', { ...clone(profil()), k: 'profil', ...o }), direct = s => !!s.on && profil().dyn !== false;
const derniere = (l, j) => { while (--j >= 0) if (l.sets[j].ok && +l.sets[j].r > 0) return j; return -1; };
// Objectif d'une série : d'après la série qu'on vient de finir si « Objectif en direct » est actif, sinon d'après la dernière séance
const cibleDe = (l, s, j, cs) => { const a = cs[Math.min(j, cs.length - 1)], k = direct(s) ? derniere(l, j) : -1; if (k < 0 || cs[k]?.ech) return a; const n = C.suivant(l.sets[k], exo(l.e) || { n: '', type: 'kg', m1: [] }, l.r, s.pc, l.sets[j].kg); return { ...n, haut: n.sens > 0, de: l.sets[k] }; };
const phraseDe = (l, s, e, cs) => {
  const k = direct(s) ? derniere(l, l.sets.length) : -1; if (k < 0) return phraseConseil(cs, e, l.r);
  const j = l.sets.findIndex((q, i) => i > k && !q.ok); if (j < 0) return '<p class="sm mut" style="margin-top:6px">Toutes tes séries sont faites.</p>';
  const c = cibleDe(l, s, j, cs); if (!c) return ''; const r = +c.de?.r;
  return `<p class="monte"><b>${c.haut ? '↑ ' : c.sens < 0 ? '↓ ' : ''}Série ${j + 1} : ${e.type === 'kg' && !c.kg ? c.r + ' rép.' : txtSet(c, e.type).replace(' × ', ' kg × ')}</b>. ${!c.de ? 'Tu finis ton échauffement.' : c.ecrit ? 'Calculé pour le poids que tu as écrit.' : c.sens > 0 ? `Tu viens d'en faire ${r} : monte le poids.` : c.sens < 0 ? `Tu viens d'en faire ${r}, sous ton objectif : baisse un peu.` : 'Garde le même poids.'}</p>`;
};
// Met à jour les objectifs d'un exercice sans redessiner la page (le clavier reste ouvert)
const majCibles = i => { const l = brouillon.x[i], cs = conseils(l, brouillon), e = exo(l.e); if (!e) return; const p = $(`[data-ph="${i}"]`); if (p) p.innerHTML = phraseDe(l, brouillon, e, cs);
  l.sets.forEach((_, j) => { const a = cibleDe(l, brouillon, j, cs), kg = $(`#kg-${i}-${j}`), r = $(`#r-${i}-${j}`); if (r) r.placeholder = a ? a.r : ''; if (kg) { kg.placeholder = a && +a.kg ? f(+a.kg, 2) : e.type === 'pc' ? '0' : ''; kg.classList.toggle('haut', !!a?.haut); } }); };
const minSec = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const txtSet = (q, type) => type === 's' ? f(+q.r, 0) + ' s' : type === 'pc' ? `${+q.kg ? '+' + f(+q.kg, 2) + ' × ' : ''}${q.r} rép.` : `${f(+q.kg || 0, 2)} × ${q.r}`;
const vSeance = () => {
  const s = brouillon, ch = s.on ? chaine() : null, hier = ch && veilleDe(s.d, ch), z = hier && !accepte(hier.t, s.t) ? K.choc(hier.x, faitX(s), exo) : null, rouge = new Set(z?.ex), ici = s.on ? reports().filter(r => r.de === s.id) : [];
  const noteRepos = e => { const m = z.mus.filter(m => e.m1.includes(m) || e.m2?.includes(m)); return `<p class="bande rg"><b>Peu de repos.</b> ${z.memes.includes(e.id) ? 'Tu as déjà fait cet exercice hier' : `Déjà travaillé hier : ${m.join(', ').toLowerCase()}`} (${esc(hier.n)}). Garde 2 répétitions en réserve, ou reporte-le.</p>`; };
  return `<section class="bloc"><div class="row sp"><button class="sec" data-a="quitter">‹ Retour</button>${s.on ? '<button class="pri" data-a="finir">Terminer la séance</button>' : '<span class="mut">Modifications enregistrées au fil de la saisie</span>'}</div>
  <div class="g2" style="margin-top:16px"><label>Titre de la séance<input id="se-n" data-i="n" value="${esc(s.n)}"></label><label>Date<input id="se-d" data-i="d" type="date" value="${s.d}"></label></div>${s.on ? `<div class="chips" style="margin-top:14px"><button data-a="dyn" aria-pressed="${profil().dyn !== false}">Objectif en direct</button><button data-a="reglerepos">Repos : ${profil().rm === 'non' ? 'aucun' : minSec(dureeRepos())}</button></div>` : ''}
  ${s.x.map((l, i) => {
    const e = exo(l.e) || { n: 'Exercice supprimé', type: 'kg', m1: [] }, p = setsPrec(l.e, s), d = precedente(l.e, s), sec = e.type === 's', cs = conseils(l, s);
    return `<article class="exo ${s.on && l.rep ? 'rp' : rouge.has(l.e) ? 'rg' : ''}">${l.rep ? `<p class="bande rp"><b>Reporté</b> : ${l.rep.s < l.sets.length ? nSer(l.rep.s) + ' en plus, ' : ''}depuis « ${esc(l.rep.n)} » du ${court(l.rep.d)}</p>` : ''}${rouge.has(l.e) ? noteRepos(e) : ''}<div class="row sp"><div><h3>${esc(e.n)}</h3><p class="sm mut">${e.m1.join(', ')}${l.r ? ' · objectif ' + esc(l.r) + (sec ? ' s' : ' rép.') : ''}${d ? ' · dernière fois le ' + court(d.d) : ''}</p></div>
    <div class="row" style="gap:2px"><button class="ico" data-a="xhaut:${i}" aria-label="Monter" ${i ? '' : 'disabled style="opacity:.3"'}>↑</button><button class="sec" data-a="xmodif:${i}">Modifier</button><button class="ico" data-a="xoter:${i}" aria-label="Retirer l'exercice">✕</button></div></div><div data-ph="${i}">${phraseDe(l, s, e, cs)}</div>
    <div class="sets"><div class="set ${sec ? 'pc0' : ''}"><span class="tete">N°</span><span class="tete">Avant</span>${sec ? '' : `<span class="tete">${e.type === 'pc' ? 'Lest kg' : 'Kg'}</span>`}<span class="tete">${sec ? 'Secondes' : 'Rép.'}</span><span class="tete">Fait</span><span></span></div>
    ${l.sets.map((q, j) => { const a = cibleDe(l, s, j, cs); return `<div class="set ${sec ? 'pc0' : ''} ${q.ok ? 'fait' : ''}" data-s="${i}:${j}"><span class="tete">${j + 1}</span><span class="tete">${p[j] ? txtSet(p[j], e.type) : '–'}</span>${sec ? '' : `<input id="kg-${i}-${j}" data-c="kg" ${a?.haut ? 'class="haut"' : ''} inputmode="decimal" aria-label="Poids série ${j + 1}" placeholder="${a && +a.kg ? f(+a.kg, 2) : e.type === 'pc' ? '0' : ''}" value="${q.kg ?? ''}">`}<input id="r-${i}-${j}" data-c="r" inputmode="numeric" aria-label="Répétitions série ${j + 1}" placeholder="${a ? a.r : ''}" value="${q.r ?? ''}"><button class="chk" data-a="chk:${i}:${j}" aria-label="Série ${j + 1} faite" aria-pressed="${!!q.ok}">✓</button><button class="x" data-a="soter:${i}:${j}" aria-label="Supprimer la série ${j + 1}">✕</button></div>`; }).join('')}</div>
    <div class="row" style="margin-top:10px"><button class="sec" data-a="splus:${i}">Ajouter une série</button>${s.on && l.sets.some(q => !q.ok) ? `<button class="sec trp" data-a="reporter:${i}">Pas le temps : reporter</button>` : ''}</div></article>`;
  }).join('')}
  ${ici.length ? `<div class="alerte rp" style="margin-top:14px"><h3>Reporté à la séance d'après</h3><ul>${ici.map(r => `<li class="row sp"><span><b>${esc(exo(r.e).n)}</b><br>${nSer(r.s)}</span><button data-a="remettre:${r.e}">Remettre ici</button></li>`).join('')}</ul></div>` : ''}
  <div class="row" style="margin-top:18px"><button class="pri" data-a="xplus">Ajouter un exercice</button>${s.x.length ? '<button class="sec" data-a="enprog">Garder comme programme</button>' : ''}<button class="dang" data-a="ssuppr" style="margin-left:auto">Supprimer la séance</button></div>
  <p class="sm mut" style="margin-top:14px">« Avant » montre ta dernière séance. Les chiffres dans les cases sont l'objectif du jour, en orange quand le poids monte. Touche ✓ si tu l'as atteint, sinon écris ce que tu as vraiment fait, poids compris. Seules les séries cochées comptent.</p></section>`;
};
const vProg = () => {
  const t = brouillon;
  return `<section class="bloc"><div class="row sp"><button class="sec" data-a="quitter">‹ Retour</button><button class="pri" data-a="progok">Enregistrer</button></div><label style="margin-top:16px">Nom du programme<input id="pg-n" data-i="n" value="${esc(t.n)}" placeholder="Ex. : Jour 1, Push, Jambes"></label><div class="chips" style="margin-top:12px"><button data-a="hors" aria-pressed="${!t.hors}">${t.hors ? 'Hors de l\'enchaînement' : '✓ Dans mon enchaînement'}</button></div>
  ${t.x.map((x, i) => `<article class="exo"><div class="row sp"><h3>${esc(exo(x.e)?.n || '?')}</h3><div class="row" style="gap:2px"><button class="ico" data-a="xhaut:${i}" aria-label="Monter" ${i ? '' : 'disabled style="opacity:.3"'}>↑</button><button class="sec" data-a="xmodif:${i}">Modifier</button><button class="ico" data-a="xoter:${i}" aria-label="Retirer">✕</button></div></div>
  <div class="champs" style="margin-top:10px"><label>Séries<input id="ps-${i}" data-p="${i}:s" inputmode="numeric" value="${x.s}"></label><label>${exo(x.e)?.type === 's' ? 'Secondes visées' : 'Répétitions visées'}<input id="pr-${i}" data-p="${i}:r" value="${esc(x.r || '')}" placeholder="8-12"></label></div></article>`).join('') || '<p class="vide">Ajoute le premier exercice de ce programme.</p>'}
  <div class="row" style="margin-top:18px"><button class="pri" data-a="xplus">Ajouter un exercice</button>${docs[t.id] ? '<button class="dang" data-a="progsuppr" style="margin-left:auto">Supprimer</button>' : ''}</div></section>`;
};
let tSauve = null;
const sauver = tout => { if (brouillon?.k !== 's') return; const enAttente = tSauve; clearTimeout(tSauve); tSauve = null; const go = () => { tSauve = null; if (brouillon) put(brouillon.id, clone(brouillon)); }; if (!tout) tSauve = setTimeout(go, 600); else if (enAttente) go(); };
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') sauver(true); });

let surChoix = null, filtreM = '';
const dlgExo = fn => {
  surChoix = fn; filtreM = '';
  ouvrir(`<div><div class="row sp"><h2 id="dlg-t">Choisir un exercice</h2><button class="sec" data-a="fermer">Annuler</button></div><input id="rexo" type="search" placeholder="Chercher un exercice" aria-label="Chercher un exercice" autocomplete="off"><div class="chips" id="gexo"></div><ul class="liste" id="lexo"></ul><button class="sec" data-a="exo:">Créer un exercice</button></div>`);
  listeExos();
};
const muscles = g => C.MUSCLES.find(m => m[0] === g)?.[1] || [];
const listeExos = () => {
  const q = norm($('#rexo').value);
  $('#gexo').innerHTML = C.MUSCLES.map(([g]) => `<button data-a="gexo:${g}" aria-pressed="${filtreM === g}">${g}</button>`).join('');
  $('#lexo').innerHTML = [...exos().values()].filter(e => !e.off && norm(e.n).includes(q) && (!filtreM || e.m1.some(m => muscles(filtreM).includes(m)))).sort((a, b) => a.n.localeCompare(b.n, 'fr')).map(e => `<li><button class="li" data-a="prendre:${e.id}"><span>${esc(e.n)}<small>${e.m1.join(', ')}</small></span><span>Choisir</span></button></li>`).join('') || '<li class="vide">Aucun exercice trouvé.</li>';
};
const dlgEditExo = (e, retour) => {
  const t = C.MUSCLES.flatMap(m => m[1]), cur = e || { n: '', m1: [], m2: [], type: 'kg' };
  ouvrir(`<form data-f="exo:${e?.id || ''}:${retour ? 1 : ''}"><h2 id="dlg-t">${e ? 'Modifier l\'exercice' : 'Nouvel exercice'}</h2><label>Nom<input id="ex-n" value="${esc(cur.n)}" required></label>
  <label>Mesure<select id="ex-t">${[['kg', 'Poids et répétitions'], ['pc', 'Poids du corps (lest possible)'], ['s', 'Durée en secondes']].map(([k, n]) => `<option value="${k}" ${cur.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <label>Palier quand tu augmentes (kg)<input id="ex-pas" inputmode="decimal" placeholder="automatique : 1 à 5 kg selon la charge" value="${cur.pas ? String(cur.pas).replace('.', ',') : ''}"></label>
  <fieldset style="border:0;padding:0;margin:0"><legend>Muscles travaillés</legend><p class="sm mut">Touche une fois pour principal (1 série), deux fois pour secondaire (une demi-série).</p><div class="chips" style="margin-top:10px">${t.map(m => { const n = cur.m1.includes(m) ? 1 : cur.m2.includes(m) ? 2 : 0; return `<button type="button" data-a="mus" data-m="${m}" data-n="${n}" aria-pressed="${n > 0}">${m}${['', ' · principal', ' · secondaire'][n]}</button>`; }).join('')}</div></fieldset>${pied(e && `exosuppr:${e.id}`)}</form>`);
};
const dlgLigne = i => {
  const l = brouillon.x[i], e = exo(l.e), [a, b] = String(l.r || '').match(/\d+/g) || [], t = brouillon.k === 's' && docs[brouillon.t], sec = e?.type === 's';
  ouvrir(`<form data-f="ligne:${i}"><h2 id="dlg-t">Modifier l'exercice</h2>${e ? `<label>Nom de l'exercice<input id="li-n" value="${esc(e.n)}" required></label><p class="sm mut">Le nouveau nom s'affiche partout, y compris dans tes anciennes séances.</p>` : ''}
  <div class="g2"><label>${sec ? 'Secondes' : 'Répétitions'}, de<input id="li-a" inputmode="numeric" value="${a || ''}"></label><label>à<input id="li-b" inputmode="numeric" value="${b || a || ''}"></label></div>
  ${t && t.x.some(x => x.e === l.e) ? `<label class="coche"><input type="checkbox" id="li-t" checked><span>Changer aussi dans mon programme « ${esc(t.n)} »</span></label>` : ''}
  <button type="button" class="sec" data-a="xchange:${i}">Remplacer par un autre exercice</button>${e ? `<button type="button" class="sec" data-a="exo:${e.id}">Muscles, mesure et palier de poids</button>` : ''}${pied()}</form>`);
};
const vExos = () => `<section class="bloc"><div class="row sp"><h1>Exercices</h1><button class="pri" data-a="exo:">Nouvel exercice</button></div>${C.MUSCLES.map(([g, ms]) => { const l = [...exos().values()].filter(e => !e.off && ms.includes(e.m1[0])).sort((a, b) => a.n.localeCompare(b.n, 'fr')); return l.length ? `<h2 style="margin-top:28px">${g}</h2><ul class="liste">${l.map(e => `<li><button class="li" data-a="exo:${e.id}"><span>${esc(e.n)}<small>${e.m1.join(', ')}${e.m2?.length ? ' + ' + e.m2.join(', ') : ''}</small></span><span class="mut">Modifier</span></button></li>`).join('')}</ul>` : ''; }).join('')}</section>`;

/* ---------- Progression ---------- */
const MES = { rm: ['Force estimée (1RM)', 'kg'], max: ['Charge max', 'kg'], vol: ['Volume par séance', 'kg'], rep: ['Répétitions max', 'rép.'] };
const mesures = e => e.type === 's' ? { rep: ['Durée max', 's'] } : MES;
const cleRef = (e, h) => e.type === 's' || !h.some(p => p.max > 0) ? 'rep' : 'rm';
const VERD = { hausse: ['ok', 'Tu progresses'], plat: ['juste', 'Tu stagnes'], baisse: ['bas', 'En baisse'], attente: ['flou', 'Trop tôt'] };
const suivis = () => { const s = seances(), ids = [...new Set(s.filter(x => !x.on).flatMap(x => x.x.map(l => l.e)))]; return ids.map(id => exo(id)).filter(Boolean).map(e => ({ e, h: C.histo(s, e) })).filter(o => o.h.length); };
// Vue d'ensemble : une ligne par exercice, en % depuis sa première séance de la période
const COUL = { hausse: 'var(--ok)', plat: 'var(--juste)', baisse: 'var(--bas)', attente: 'var(--flou)' };
const signe = (x, d = 1) => (Math.abs(x) < .05 ? '' : x > 0 ? '+' : '−') + f(Math.abs(x), d) + ' %';
const lignesTous = () => suivis().map(({ e, h }) => {
  const c = cleRef(e, h), de = ui.pper ? C.plus(auj(), -ui.pper) : '', p = h.filter(q => q.d >= de && q[c] > 0), b = p[0]?.[c];
  return { e, c, n: h.length, v: C.verdict(h, c), p: p.map(q => ({ d: q.d, t: C.jour(q.d).getTime(), x: q[c], y: (q[c] / b - 1) * 100 })) };
});
const montreTous = l => l.filter(o => o.p.length > 1 && (!ui.ptri || o.v.v === ui.ptri));
const vTous = onglets => {
  const l = lignesTous(), nb = k => l.filter(o => o.v.v === k).length, juges = l.length - nb('attente'), vus = montreTous(l), sel = vus.find(o => o.e.id === ui.psel), seuls = l.filter(o => o.p.length === 1).length;
  const u = o => o.c === 'rm' ? 'kg' : mesures(o.e)[o.c][1], txt = (o, x) => f(x, o.c === 'rm' ? 1 : 0) + ' ' + u(o), pt = sel && (sel.p[ui.ppt] || sel.p.at(-1));
  const carte = !vus.length ? '' : sel ? `<div class="carte" id="psel"><div class="row sp"><h3>${esc(sel.e.n)}</h3><button class="ico" data-a="psel:" aria-label="Ne plus sélectionner">×</button></div>
    <p><span class="st ${VERD[sel.v.v][0]}">${VERD[sel.v.v][1]}</span></p>
    <p style="margin-top:8px"><b>${signe(sel.p.at(-1).y)}</b> sur la période : ${txt(sel, sel.p[0].x)} le ${court(sel.p[0].d)}, ${txt(sel, sel.p.at(-1).x)} le ${court(sel.p.at(-1).d)}${sel.c === 'rm' ? ' (1RM estimé)' : ''}.</p>
    ${pt !== sel.p.at(-1) && pt !== sel.p[0] ? `<p class="mut">Point touché : ${txt(sel, pt.x)} le ${court(pt.d)} (${signe(pt.y)}).</p>` : ''}
    <div class="row" style="margin-top:12px"><button class="sec" data-a="voirexo:${sel.e.id}">Voir cet exercice en détail</button></div></div>` : '<p class="carte" id="psel">Touche une ligne pour voir de quel exercice il s\'agit.</p>';
  const ordre = { baisse: 0, plat: 1, hausse: 2, attente: 3 };
  return `<section class="bloc">${onglets}<h1 style="margin-top:20px">${juges ? `${nb('hausse')} exercice${nb('hausse') > 1 ? 's' : ''} en hausse sur ${juges}` : 'Encore trop tôt pour juger la tendance'}</h1>
  <p class="mut" style="margin:8px 0 16px">${juges ? 'Tendance récente : tes dernières séances comparées aux précédentes.' : 'Il faut 4 séances sur un même exercice.'}</p>
  <div class="chips">${[[30, '1 mois'], [90, '3 mois'], [180, '6 mois'], [0, 'Tout']].map(([k, n]) => `<button data-a="pper:${k}" aria-pressed="${ui.pper === k}">${n}</button>`).join('')}</div>
  <div class="chips" style="margin-top:8px"><button data-a="ptri:" aria-pressed="${!ui.ptri}">Tous · ${l.length}</button>${[['hausse', 'En hausse'], ['plat', 'Stables'], ['baisse', 'En baisse'], ['attente', 'Trop tôt']].filter(([k]) => nb(k)).map(([k, n]) => `<button data-a="ptri:${k}" aria-pressed="${ui.ptri === k}"><i class="ptx" style="background:${COUL[k]}"></i>${n} · ${nb(k)}</button>`).join('')}</div>
  ${vus.length ? '<div class="chart tous" id="gtous"></div>' : `<p class="vide">${l.some(o => o.p.length > 1) ? 'Aucun exercice de ce type sur la période.' : 'Il faut au moins deux séances du même exercice sur la période pour tracer une ligne.'}</p>`}
  ${carte}
  <p class="sm mut" style="margin-top:12px">Chaque ligne part de 0 % à la première séance de la période. Au-dessus, tu es plus fort qu'au départ ; en dessous, moins.${seuls ? ` ${seuls} exercice${seuls > 1 ? 's' : ''} avec une seule séance : pas encore de ligne.` : ''}</p></section>
  <section class="bloc"><h2>Tous tes exercices</h2><ul class="liste">${l.filter(o => !ui.ptri || o.v.v === ui.ptri).sort((a, b) => ordre[a.v.v] - ordre[b.v.v] || (a.v.e || 0) - (b.v.e || 0)).map(o => `<li><button class="li" data-a="${o.p.length > 1 ? 'psel' : 'voirexo'}:${o.e.id}" ${o === sel ? 'aria-current="true"' : ''}><span>${esc(o.e.n)}<small>${o.p.length > 1 ? signe(o.p.at(-1).y) + ' sur la période' : o.p.length ? 'une séance sur la période' : 'aucune séance sur la période'}</small></span><span class="st ${VERD[o.v.v][0]}">${VERD[o.v.v][1]}</span></button></li>`).join('')}</ul></section>`;
};
const tracerTous = box => {
  const l = montreTous(lignesTous()); if (!l.length) return;
  const dessin = () => {
    const W = box.clientWidth, H = box.clientHeight; if (!W) return;
    const tt = l.flatMap(o => o.p.map(p => p.t)), yy = l.flatMap(o => o.p.map(p => p.y)), t0 = Math.min(...tt), t1 = Math.max(...tt), hi = Math.max(5, ...yy), lo = Math.min(-5, ...yy), st = [5, 10, 20, 25, 50, 100, 200, 500].find(s => (hi - lo) / s <= 6) || 1000;
    const y0 = Math.floor(lo / st) * st, y1 = Math.ceil(hi / st) * st, g = 52, d = 14, ht = 14, bs = 28, X = t => t1 === t0 ? (g + W - d) / 2 : g + 6 + (t - t0) / (t1 - t0) * (W - g - d - 12), Y = v => H - bs - (v - y0) / (y1 - y0) * (H - bs - ht);
    let s = ''; for (let v = y0; v <= y1; v += st) s += `<line x1="${g}" x2="${W - d}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--${v ? 'line' : 'mut'})"/><text x="${g - 8}" y="${Y(v) + 4}" text-anchor="end">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} %</text>`;
    const nx = t1 === t0 ? 1 : Math.min(4, Math.floor((W - g) / 84)), jours = [...new Set(Array.from({ length: nx }, (_, i) => C.iso(new Date(nx === 1 ? t0 : t0 + (t1 - t0) * i / (nx - 1)))))];
    jours.forEach((j, i) => s += `<text x="${X(Math.min(t1, Math.max(t0, C.jour(j).getTime())))}" y="${H - 6}" text-anchor="${jours.length === 1 ? 'middle' : i === 0 ? 'start' : i === jours.length - 1 ? 'end' : 'middle'}">${esc(court(j))}</text>`);
    const sel = l.find(o => o.e.id === ui.psel), tr = o => `<polyline points="${o.p.map(p => X(p.t).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}" fill="none" stroke="${COUL[o.v.v]}" stroke-width="${o === sel ? 4 : 2}" stroke-linejoin="round" stroke-linecap="round" opacity="${!sel || o === sel ? 1 : .25}"/>`;
    l.filter(o => o !== sel).forEach(o => { const p = o.p.at(-1); s += tr(o) + `<circle cx="${X(p.t)}" cy="${Y(p.y)}" r="4" fill="${COUL[o.v.v]}" stroke="var(--bg)" stroke-width="2" opacity="${sel ? .25 : 1}"/>`; });
    if (sel) s += tr(sel) + sel.p.map((p, i) => `<circle cx="${X(p.t)}" cy="${Y(p.y)}" r="${i === ui.ppt ? 8 : 5}" fill="${COUL[sel.v.v]}" stroke="var(--bg)" stroke-width="2"/>`).join('');
    box.innerHTML = `<svg role="img" aria-label="Évolution de ${l.length} exercices en pourcentage${sel ? ', sélection : ' + esc(sel.e.n) : ''}. La liste sous le graphique donne les mêmes chiffres.">${s}</svg>`;
    // Toucher : la ligne la plus proche ; retoucher au même endroit passe à la suivante si plusieurs se croisent
    box.onclick = ev => {
      const r = box.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      const dist = o => Math.min(...o.p.slice(1).map((q, i) => { const a = o.p[i], ax = X(a.t), ay = Y(a.y), dx = X(q.t) - ax, dy = Y(q.y) - ay, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(ax + k * dx - x, ay + k * dy - y); }));
      const pres = l.map(o => ({ o, z: dist(o) })).sort((a, b) => a.z - b.z), tas = pres.filter(q => q.z <= Math.max(12, pres[0].z + 6)), i = tas.findIndex(q => q.o.e.id === ui.psel), meme = box.der && Math.hypot(box.der[0] - x, box.der[1] - y) < 14;
      if (pres[0].z > 48) { ui.psel = ui.ppt = null; } else {
        const o = i < 0 ? pres[0].o : meme || tas.length === 1 ? tas[(i + 1) % tas.length].o : pres[0].o; let k = 0; o.p.forEach((p, n) => { if (Math.hypot(X(p.t) - x, Y(p.y) - y) < Math.hypot(X(o.p[k].t) - x, Y(o.p[k].y) - y)) k = n; });
        ui.psel = o.e.id; ui.ppt = k;
      }
      const yy = scrollY; rendre(); scrollTo(0, yy); const n = $('#gtous'); if (n) n.der = [x, y];
    };
  };
  vivant = new ResizeObserver(dessin); vivant.observe(box); dessin();
};
const vProgres = () => {
  const l = suivis(); if (!l.length) return '<section class="bloc"><h1>Ta progression, exercice par exercice</h1><p style="margin:12px 0 20px;max-width:60ch">Termine une première séance pour voir tes courbes. À partir de quatre séances sur un même exercice, l\'appli te dit si tu progresses ou si tu stagnes.</p><button class="pri" data-a="sous:seances">Commencer une séance</button></section>';
  const onglets = `<div class="chips">${[['tous', 'Tous les exercices'], ['un', 'Un exercice']].map(([k, n]) => `<button data-a="pvue:${k}" aria-pressed="${ui.pvue === k}">${n}</button>`).join('')}</div>`;
  if (ui.pvue === 'tous') return vTous(onglets);
  const cur = l.find(o => o.e.id === ui.exo) || l[0]; ui.exo = cur.e.id;
  const { e, h } = cur, M = mesures(e); if (!M[ui.mes]) ui.mes = Object.keys(M)[0];
  const v = C.verdict(h, cleRef(e, h)), best = k => h.reduce((a, p) => p[k] > a[k] ? p : a), b = best(cleRef(e, h)), m = best('max');
  const phrase = v.v === 'attente' ? `Encore ${v.n} séance${v.n > 1 ? 's' : ''} pour juger la tendance` : VERD[v.v][1] + (Math.abs(v.e) < .05 ? '' : ` : ${v.e >= 0 ? '+' : '−'}${f(Math.abs(v.e), 1)} %`);
  return `<section class="bloc">${onglets}<label style="margin-top:16px">Exercice<select id="px">${l.map(o => `<option value="${o.e.id}" ${o.e.id === e.id ? 'selected' : ''}>${esc(o.e.n)}</option>`).join('')}</select></label>
  <h1 style="margin-top:20px">${phrase}</h1><p class="mut" style="margin:8px 0 18px">${v.v === 'attente' ? '' : 'Moyenne de tes dernières séances comparée aux précédentes. '}${v.v === 'plat' ? 'Pistes : ajoute une répétition avant d\'ajouter du poids, une série par semaine, ou vérifie sommeil et calories.' : v.v === 'baisse' ? 'Fatigue ou manque de calories ? Une semaine allégée peut relancer.' : ''}</p>
  <div class="kpi">${cleRef(e, h) === 'rm' ? `<div><b>${f(b.rm, 1)} kg</b>meilleur 1RM estimé, ${court(b.d)}</div><div><b>${f(m.max, 2)} kg</b>charge max, ${court(m.d)}</div>` : `<div><b>${f(b.rep, 0)}</b>${M.rep[0].toLowerCase()}, ${court(b.d)}</div>`}<div><b>${h.length}</b>séance${h.length > 1 ? 's' : ''}</div></div>
  <div class="chips" style="margin-top:20px">${Object.entries(M).map(([k, [n]]) => `<button data-a="mes:${k}" aria-pressed="${ui.mes === k}">${n}</button>`).join('')}</div>
  <div class="chart" id="graph"></div>
  ${(c => c.length ? `<p style="margin-top:12px"><b>Prochaine fois :</b> ${c.map(x => txtSet(x, e.type) + (x.haut ? ' ↑' : '')).join(' · ')}</p>` : '')(C.conseil(h.at(-1).sets, e, seances().find(s => s.id === h.at(-1).id)?.x.find(l => l.e === e.id)?.r, seances().find(s => s.id === h.at(-1).id)?.pc))}
  <details style="margin-top:12px" id="dt-p"><summary>Voir le détail des séances</summary><div class="scroll"><table><thead><tr><th>Date</th><th>Séries</th></tr></thead><tbody>${[...h].reverse().map(p => `<tr><td>${court(p.d)}</td><td>${p.sets.map(q => txtSet(q, e.type)).join(' · ')}</td></tr>`).join('')}</tbody></table></div></details></section>
  <section class="bloc"><h2>Tous tes exercices</h2><ul class="liste">${l.map(o => { const w = C.verdict(o.h, cleRef(o.e, o.h)), [c, t] = VERD[w.v]; return `<li><button class="li" data-a="voirexo:${o.e.id}"><span>${esc(o.e.n)}<small>${o.h.length} séance${o.h.length > 1 ? 's' : ''}, dernière le ${court(o.h.at(-1).d)}</small></span><span class="st ${c}">${t}${w.e != null ? ` ${w.e >= 0 ? '+' : '−'}${f(Math.abs(w.e), 1)} %` : ''}</span></button></li>`; }).join('')}</ul></section>`;
};
const pas = max => { const p = 10 ** Math.floor(Math.log10(max || 1)), m = max / p; return (m <= 2 ? .5 : m <= 5 ? 1 : 2) * p; };
const tracer = (box, pts, u, colonnes) => {
  const dessin = () => {
    const W = box.clientWidth, H = box.clientHeight; if (!W) return;
    const vs = pts.map(p => p.v), hi = Math.max(...vs, 1), lo = colonnes ? 0 : Math.min(...vs), et = hi - lo || hi * .2 || 1, st = pas(colonnes ? hi : et * 1.2);
    const y0 = colonnes ? 0 : Math.max(0, Math.floor((lo - et * .1) / st) * st), y1 = Math.max(y0 + st, Math.ceil(hi / st) * st);
    const g = 48, d = 18, ht = 14, bs = 28, n = pts.length, t = pts.map(p => p.t), t0 = Math.min(...t), t1 = Math.max(...t), lar = (W - g - d) / n;
    const X = i => colonnes ? g + lar * (i + .5) : t1 === t0 ? (g + W - d) / 2 : g + 6 + (t[i] - t0) / (t1 - t0) * (W - g - d - 12), Y = v => H - bs - (v - y0) / (y1 - y0) * (H - bs - ht);
    let s = ''; for (let v = y0; v <= y1 + st / 1e6; v += st) s += `<line x1="${g}" x2="${W - d}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${g - 8}" y="${Y(v) + 4}" text-anchor="end">${f(v, st < 1 ? 1 : 0)}</text>`;
    const pasX = Math.ceil(n / Math.max(2, Math.floor((W - g) / 72))); let dernX = 1e9;
    for (let i = n - 1; i >= 0; i--) if (colonnes ? (n - 1 - i) % pasX === 0 : dernX - X(i) > 64) { dernX = X(i); s += `<text x="${Math.min(X(i), W - 22)}" y="${H - 6}" text-anchor="middle">${esc(pts[i].l)}</text>`; }
    if (colonnes) pts.forEach((p, i) => { const w = Math.min(24, lar * .6), h = Y(0) - Y(p.v), r = Math.min(4, h); if (h > 0) s += `<path d="M${X(i) - w / 2} ${Y(0)}V${Y(p.v) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${Y(0)}z" fill="var(--serie)"/>`; });
    else { s += `<polyline points="${pts.map((p, i) => X(i) + ',' + Y(p.v)).join(' ')}" fill="none" stroke="var(--serie)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`; if (n <= 30) pts.forEach((p, i) => s += `<circle cx="${X(i)}" cy="${Y(p.v)}" r="5" fill="var(--serie)" stroke="var(--bg)" stroke-width="2"/>`); }
    box.innerHTML = `<svg role="img" aria-label="Évolution, dernière valeur ${f(vs.at(-1), 1)} ${u}">${s}</svg><div class="tip" hidden></div>`;
    box.onpointermove = box.onpointerdown = ev => { const x = ev.clientX - box.getBoundingClientRect().left; let k = 0; for (let i = 1; i < n; i++) if (Math.abs(X(i) - x) < Math.abs(X(k) - x)) k = i; const e = $('.tip', box); e.hidden = false; e.textContent = `${pts[k].l} : ${f(pts[k].v, 1)} ${u}`; e.style.left = Math.min(W - 70, Math.max(70, X(k))) + 'px'; e.style.top = Math.max(46, Y(pts[k].v)) + 'px'; };
    box.onpointerleave = () => $('.tip', box).hidden = true;
  };
  vivant = new ResizeObserver(dessin); vivant.observe(box);
};
const tracerProgres = () => { const g = $('#gtous'); if (g) return tracerTous(g); const b = $('#graph'); if (!b) return; const e = exo(ui.exo), h = C.histo(seances(), e); tracer(b, h.map(p => ({ v: p[ui.mes], t: C.jour(p.d).getTime(), l: court(p.d) })), mesures(e)[ui.mes][1]); };

/* ---------- Volume ---------- */
const volSem = l => C.volume(seances(), exo, l, C.plus(l, 6));
const vVolume = () => {
  const v = volSem(ui.sem), a = volSem(C.plus(ui.sem, -7)), cette = ui.sem === C.lundi(auj());
  const ech = 25, w = n => Math.min(100, n / ech * 100), ligne = (n, x, y, c) => `<div class="vb ${c}" title="${n} : ${f(x, 1)} séries, ${f(y, 1)} la semaine d'avant"><span>${n}</span><span class="p"><i style="width:${w(x)}%"></i>${y ? `<u style="left:${w(y)}%"></u>` : ''}</span><b>${f(x, 1)}</b></div>`;
  return `<section class="bloc"><div class="row sp"><h1>${f(v.total, 0)} série${v.total > 1 ? 's' : ''} ${cette ? 'cette semaine' : 'cette semaine-là'}</h1><div class="row" style="gap:2px"><button class="ico" data-a="sem:-7" aria-label="Semaine précédente">‹</button><b>${court(ui.sem)} – ${court(C.plus(ui.sem, 6))}</b><button class="ico" data-a="sem:7" aria-label="Semaine suivante">›</button></div></div>
  <p class="mut" style="margin:8px 0 18px">${f(v.tonnage, 0)} kg soulevés au total${a.tonnage ? `, contre ${f(a.tonnage, 0)} kg la semaine d'avant` : ''}.</p>
  ${C.MUSCLES.map(([g, ms]) => ligne(g, v.g[g] || 0, a.g[g] || 0, '') + (ms.length > 1 ? ms.filter(m => v.m[m] || a.m[m]).map(m => ligne(m, v.m[m] || 0, a.m[m] || 0, 's')).join('') : '')).join('')}
  <p class="sm mut" style="margin-top:14px;max-width:70ch">Nombre de séries par muscle. La zone verte va de 10 à 20 séries par semaine, un repère courant pour prendre du muscle. Le trait vertical marque la semaine d'avant. Un muscle secondaire compte pour une demi-série.</p></section>
  <section class="bloc"><h2>Séries sur 8 semaines</h2><div class="chips" style="margin-top:12px">${C.MUSCLES.map(([g]) => `<button data-a="grp:${g}" aria-pressed="${ui.grp === g}">${g}</button>`).join('')}</div><div class="chart" id="graph"></div></section>`;
};
const tracerVolume = () => { const b = $('#graph'); if (b) tracer(b, Array.from({ length: 8 }, (_, i) => C.plus(ui.sem, (i - 7) * 7)).map(l => ({ v: volSem(l).g[ui.grp] || 0, t: 0, l: court(l) })), 'séries', true); };

/* ---------- Repos ---------- */
const SONNE = !!NATIF?.repos; // à partir de l'APK 1.6 : décompte et sonnerie d'Android, même appli fermée
const dureeRepos = () => +profil().repos || 120;
let finRepos = 0, tRepos, prevenu = false;
const pilule = () => {
  clearInterval(tRepos); prevenu = false; const e = $('#repos');
  e.innerHTML = '<span aria-label="Repos restant"></span><button data-a="repos30">+30 s</button><button data-a="reposfin" aria-label="Arrêter le repos">✕</button>'; e.hidden = false;
  const tic = () => {
    if (SONNE) finRepos = NATIF.finRepos(); // peut changer depuis la notification
    const r = Math.ceil((finRepos - Date.now()) / 1000);
    if (!finRepos || r < -20) { clearInterval(tRepos); e.hidden = true; return; }
    if (r <= 0 && !prevenu) { prevenu = true; toast('Repos terminé, à toi !'); if (!SONNE) navigator.vibrate?.([500, 250, 500]); }
    if (r > 0) prevenu = false;
    e.firstChild.textContent = r > 0 ? 'Repos ' + minSec(r) : 'À toi !';
  };
  tRepos = setInterval(tic, 250); tic();
};
// Ce qui vient après le repos, pour la notification
const apresRepos = () => { const s = brouillon; for (const l of s?.x || []) { const j = l.sets.findIndex(q => !q.ok); if (j < 0 || (derniere(l, l.sets.length) < 0 && s.x.some(m => derniere(m, m.sets.length) >= 0 && m.sets.some(q => !q.ok)))) continue; const e = exo(l.e), c = cibleDe(l, s, j, conseils(l, s)); return `${e?.n || 'Exercice'}, série ${j + 1}` + (c && e ? ' : ' + txtSet(c, e.type).replace(' × ', ' kg × ') : ''); } return 'Séance presque finie'; };
const repos = (s = dureeRepos()) => {
  const m = profil().rm; if (m === 'non') return;
  if (m === 'tel' && NATIF?.minuteurTel) return NATIF.minuteurTel(s, 'Repos');
  finRepos = Date.now() + s * 1000; if (SONNE) NATIF.repos(finRepos, apresRepos()); pilule();
};
const reprendreRepos = () => { if (SONNE && NATIF.finRepos() > Date.now()) pilule(); };
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reprendreRepos(); });
const dlgRepos = () => { const m = profil().rm || 'appli', d = dureeRepos(); ouvrir(`<form data-f="repos"><h2 id="dlg-t">Repos entre les séries</h2><div class="g2"><label>Minutes<input id="rp-m" inputmode="numeric" value="${Math.floor(d / 60)}"></label><label>Secondes<input id="rp-s" inputmode="numeric" value="${d % 60}"></label></div>
  <label>Quand je coche une série<select id="rp-q">${[['appli', 'Lancer le minuteur de l\'appli'], ...(NATIF?.minuteurTel ? [['tel', 'Lancer le minuteur du téléphone']] : []), ['non', 'Ne rien lancer']].map(([k, n]) => `<option value="${k}" ${k === m ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <p class="sm mut">${SONNE ? 'Le minuteur de l\'appli sonne même si elle est fermée, avec le volume des alarmes.' : NATIF ? 'Pour que ça sonne quand l\'appli est fermée, installe l\'APK 1.6.' : 'La sonnerie existe dans l\'appli Android.'}</p>
  ${NATIF?.minuteurTel ? '<button type="button" class="sec" data-a="minuteurtel">Lancer le minuteur du téléphone maintenant</button>' : ''}${pied()}</form>`); };

/* ---------- Actions ---------- */
// repris : reports placés dans cette séance, rendus si on la supprime avant la fin
const nouvelle = (n, x, t) => { const rep = clone(reports()); x = avecReports(x, rep); const s = { k: 's', id: 's-' + uid(), n, d: auj(), t0: Date.now(), on: true, pc: +profil().poids || 70, x, ...(t ? { t } : {}), ...(rep.length ? { repris: rep } : {}) }; if (put(s.id, s)) { if (rep.length) rangerReports([]); brouillon = clone(s); rendre(); scrollTo(0, 0); } };
const rempl = (i, j) => { const l = brouillon.x[i], p = setsPrec(l.e, brouillon), c = conseils(l, brouillon), n = Math.min(j, p.length - 1), q = l.sets[j], a = cibleDe(l, brouillon, j, c); if (a?.de) { if (q.r == null || q.r === '') q.r = a.r; if ((q.kg == null || q.kg === '') && a.kg) q.kg = a.kg; } else if (a) { const libre = q.kg == null || q.kg === ''; if (q.r == null || q.r === '') q.r = libre || +q.kg === a.kg ? a.r : +p[n].r; if (libre && a.kg) q.kg = a.kg; } return q; };
const confirme = (t, act, mot) => ouvrir(`<div><h2 id="dlg-t">${t}</h2><div class="row"><button class="pri" style="background:var(--bas);color:light-dark(#fff,#1a0505)" data-a="${act}">${mot}</button><button class="sec" data-a="fermer">Annuler</button></div></div>`);
let aImporter = null;
window.appli = {
  // Bouton retour d'Android : true si l'appli l'a utilisé.
  retour: () => { if (dlg.open) { fermer(); return true; } if (brouillon) { A.quitter(); return true; } const c = ui.tab === 'nutrition' ? 'n' : 's', d = SOUS[ui.tab][0][0]; if (ui[c] !== d) { A.sous(d); return true; } if (ui.tab !== 'nutrition') { A.tab('nutrition'); return true; } return false; },
  message: t => toast(t),
  majPrete: () => { $('#maj').hidden = false; },
  // L'état d'une photo envoyée a changé
  relais: () => {
    const p = envoi && $('#ph-a') && attentes().find(x => x.id === envoi);
    if (!p) { if (!dlg.open && ui.tab === 'nutrition' && ['journal', 'produits', 'supp'].includes(ui.n)) rafraichir(); return; }
    if (p.fiche) return dlgFiche(p);
    if (p.compl) return dlgCompl(p);
    if (p.plat) return dlgPlat({ ...p.plat, id: p.id, txt: p.type === 'txt' });
    $('#ph-a').textContent = ouEn(p) + (p.err || p.vu ? '' : ` S'il est éteint, tu peux fermer : ${p.type === 'txt' ? 'ton texte' : 'la photo'} attendra.`);
    if (p.err) { NATIF.oublier(p.id); envoi = null; $('#ph-ok').hidden = false; if ($('#ph-r')) $('#ph-r').hidden = false; $('#ph-ok').textContent = 'Réessayer'; $('#ph-x').textContent = 'Annuler'; }
  },
  relie: r => { if (!$('#re-ok')) return; if (r === 1) { toast('Téléphone relié à ton PC'); return suite ? suite() : fermer(); } $('#re-ok').disabled = false; $('#re-e').textContent = r === -1 ? 'Ce code n\'est pas complet : 16 lettres et chiffres.' : r === 0 ? 'Ton PC ne répond pas. Vérifie le code, et que le PC est allumé.' : 'Pas de connexion à Internet.'; },
  colle: t => { if (!$('#ph-t')) return; const p = C.lirePlat(t); p.err ? toast(p.err) : dlgPlat(p); },
  recu: txt => {
    let d; try { d = JSON.parse(txt); } catch { }
    const o = d?.appli === CLE ? d.docs : null;
    if (!o || typeof o !== 'object' || Array.isArray(o) || Object.entries(o).some(([id, v]) => !(/^(profil|[jprcets]-[\w-]+)$/.test(id) || C.EXOS.some(e => e.id === id)) || !v || typeof v !== 'object' || typeof v.k !== 'string')) return toast('Ce fichier n\'est pas une sauvegarde de l\'appli.');
    aImporter = o; const n = k => Object.values(o).filter(v => v.k === k).length;
    confirme(`Remplacer les données de ce téléphone par cette sauvegarde (${n('j')} jours, ${n('s')} séances) ?`, 'importer2', 'Remplacer');
  }
};
const A = {
  exporter: () => NATIF.exporter('nutrition-seances-' + auj() + '.json', JSON.stringify({ appli: CLE, date: auj(), docs })), importer: () => NATIF.importer(),
  importer2: () => { if (!aImporter) return; if (NATIF.ecrire(JSON.stringify(aImporter))) { for (const k of Object.keys(docs)) delete docs[k]; Object.assign(docs, aImporter); brouillon = null; pret = true; note(''); toast('Données importées'); } else toast('L\'import n\'a pas pu être enregistré.'); aImporter = null; fermer(); rendre(); },
  tab: t => { sauver(true); ui.tab = t; rendre(); }, sous: k => { sauver(true); brouillon = null; ui[ui.tab === 'nutrition' ? 'n' : 's'] = k; rendre(); scrollTo(0, 0); },
  profil: dlgProfil, fermer, date: n => { ui.d = +n ? C.plus(ui.d, +n) : auj(); rendre(); }, per: p => { ui.per = +p; rendre(); }, filtre: k => { ui.filtre = k; rendre(); },
  comp: k => dlgComp(k), compun: (t, i) => compAjoute([comp.r[t][i]]), comptout: () => compAjoute(comp.r.l), compabs: id => compAbs([...new Set([...absents(), id])]), compremet: () => compAbs([]),
  menu: k => { faireMenu(k); dlgMenu(); }, menuleger: () => { faireMenu(menu.k, 350); dlgMenu(); }, menusuiv: () => { menu.i = (menu.i + 1) % menu.r.l.length; dlgMenu(); },
  menusans: id => sansAlim(l => [...new Set([...l, id])]), menuremet: id => sansAlim(l => l.filter(x => x !== id)),
  menuok: () => { const { k, r, i } = menu; if (majJour(m => { m[k] = [...(m[k] || []), ...r.l[i].l.map(x => ({ f: x.f, g: x.g, n: x.n }))]; })) { fermer(); toast('Repas ajouté'); } },
  idee: (id, g) => dlgIdee(id, +g), revoir: (k, i) => { const l = jourDoc(ui.d).m[k]?.[+i]; if (l && aliment(l.f)) dlgIdee(l.f, l.g, repasActuel(), true); }, reprplat: id => dlgIdee(id, docs[id].por || 100, repasActuel(), true),
  cacheplat: id => { if (put(id, { ...clone(docs[id]), cache: true })) { rendre(); toast('Retiré de l\'historique. Tes journées ne changent pas.'); } }, plusplats: () => { ui.plats = true; resultats(); }, ajout: dlgAjout, choix: id => dlgQte(id, repasCible), ligne: (k, i) => dlgQte(jourDoc(ui.d).m[k][i].f, k, +i), gr: g => { $('#qte').value = g.replace('.', ','); apercu(); },
  // Même repas, autre façon de peser : les grammes tapés restent
  fixe: () => { }, pese: id => { const [, de, k, i] = dlg.querySelector('form').dataset.f.split(':'), g = num($('#qte').value); dlgQte(id, k, i === '' ? undefined : i, i === '' && g === portions(aliment(de))[0][1] ? undefined : g ?? undefined); },
  oter: (k, i) => { majJour(m => m[k].splice(+i, 1)); fermer(); },
  copie: k => { majJour(m => m[k] = clone(jourDoc(C.plus(ui.d, -1)).m[k])); rendre(); },
  modele: k => ouvrir(`<form data-f="modele:${k}"><h2 id="dlg-t">Garder ce repas</h2><label>Nom du repas<input id="mo-n" required placeholder="Ex. : porridge du matin"></label>${pied()}</form>`),
  mettre: id => { if (majJour(m => m[repasCible] = [...(m[repasCible] || []), ...clone(docs[id].l)])) toast('Repas ajouté'); fermer(); },
  supprrepas: id => { put(id, null); rendre(); }, vegan: () => { ui.vegan = !ui.vegan; const q = $('#rech').value; dlgAjout(repasCible); $('#rech').value = q; resultats(); },
  supp: id => dlgSupp(id ? docs[id] : null), preset: i => { const [n, v, sem] = PRESETS[i]; dlgSupp({ n, v, sem }); }, supplus: () => $('#su-l').insertAdjacentHTML('beforeend', ligneSupp()),
  suppr: id => { put(id, { ...docs[id], fin: auj() }); fermer(); },
  produit: id => dlgProduit(id ? docs[id] : null), base: id => { baseProd = id || null; $('#pr-br').innerHTML = ''; $('#pr-b').value = ''; montrerBase(); }, supprprod: id => { put(id, { ...docs[id], off: true }); fermer(); },
  compl: pid => dlgPhoto({ c: true, ean: '', pid, n: ($('#su-n') || $('#ph-t'))?.value.trim() || '' }),
  photo: () => dlgPhoto(), texte: dlgTexte, etiq: (ean, pid) => dlgPhoto({ ean, pid, n: ($('#pr-n') || $('#ph-t'))?.value.trim() || '' }), prise: () => { const v = $('#ph-v'); v.videoWidth ? garderImage(v, v.videoWidth, v.videoHeight) : toast('L\'image arrive, réessaie dans un instant.'); }, galerie: () => $('#ph-f').click(), coller: () => NATIF.coller(),
  relais: () => { repasCible = null; dlgRelais(); }, delier: () => { NATIF.delier(); toast('Téléphone détaché du PC'); fermer(); },
  voir: id => { const p = attentes().find(x => x.id === id); if (p?.fiche) return dlgFiche(p); if (p?.compl) return dlgCompl(p); if (!p?.plat) return; ui.d = p.d; repasCible = p.r; dlgPlat({ ...p.plat, id, txt: p.type === 'txt' }); }, relancer: id => { NATIF.relancer(id); rendre(); }, oublier: id => { NATIF.oublier(id); rendre(); },
  scan: scanner, lampe: async () => { const b = $('#sc-l'), on = b.getAttribute('aria-pressed') !== 'true'; try { await flux.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); b.setAttribute('aria-pressed', on); b.textContent = on ? 'Éteindre' : 'Lampe'; } catch { toast('La lampe ne répond pas.'); } }, magasin, ean: parEan, neufean: e => dlgProduit({ n: '', o: {}, ean: e }), majok: () => { sauver(true); NATIF.appliquer(); }, majver: () => { const r = $('#maj-r').value.trim(); if (!NATIF.depot(r)) return toast('Écris-le sous la forme compte/depot.'); toast(r ? 'Recherche de mise à jour…' : 'Mises à jour coupées'); },
  libre: () => nouvelle('Séance du ' + dateFr(auj(), { weekday: 'long' }), []),
  reporter: i => {
    const s = brouillon, l = s.x[+i], ok = C.faites(l.sets), n = l.sets.length - ok.length; if (!n) return toast('Toutes les séries sont faites.');
    if (!rangerReports(ajoutReport(clone(reports()), { e: l.e, r: l.r || '', s: n, d: l.rep?.d || s.d, n: l.rep?.n || s.n, de: s.id, ...(l.rep ? { v: 1 } : {}) }))) return;
    if (ok.length) l.sets = ok; else s.x.splice(+i, 1); put(s.id, clone(s)); rendre(); toast(`${exo(l.e).n} : ${nSer(n)} à la prochaine séance`);
  },
  remettre: e => {
    const s = brouillon, r = reports().find(r => r.e === e && r.de === s.id); if (!r || !rangerReports(reports().filter(x => x !== r))) return; const l = s.x.find(l => l.e === e), v = Array.from({ length: r.s }, () => ({}));
    if (l) l.sets.push(...v); else s.x.push({ e, r: r.r, sets: v, ...(r.v ? { rep: { d: r.d, n: r.n, s: r.s } } : {}) }); put(s.id, clone(s)); rendre();
  },
  repoter: i => { const r = reports(); rangerReports(r.filter((_, k) => k !== +i)); rendre(); toast(exo(r[+i].e).n + ' : plus reporté'); },
  finirrep: () => { for (let i = 0; i < brouillon.x.length;) { const n = brouillon.x.length; if (!C.faites(brouillon.x[i].sets).length && brouillon.x[i].sets.length && exo(brouillon.x[i].e)) A.reporter(i); if (brouillon.x.length === n) i++; } fermer(); A.finir(true); }, finirsans: () => { fermer(); A.finir(true); },
  recup: () => { planFait = null; dlgRecup(); }, recupok: i => appliquerPlan(+i), recupannule: () => { for (const [id, v] of Object.entries(planFait || {})) put(id, v); planFait = null; dlgRecup(); toast('Modification annulée'); },
  recupnon: () => { const non = { ...refus() }; for (const x of reposProg()) non['rec:' + x.pa.id + '.' + x.pb.id] = auj(); reglage({ coach: { ...profil().coach, non } }); planFait = null; fermer(); }, lancer: id => { const t = docs[id]; if (dlg.open) fermer(); nouvelle(t.n, t.x.map(x => ({ e: x.e, r: x.r, sets: Array.from({ length: Math.max(1, +x.s || 1) }, () => ({})) })), id); },
  reprendre: id => { if (dlg.open) fermer(); brouillon = clone(docs[id]); rendre(); scrollTo(0, 0); }, quitter: () => { sauver(true); brouillon = null; rendre(); },
  finir: sur => {
    const s = brouillon, x = s.x.map(l => ({ ...l, sets: C.faites(l.sets) })).filter(l => l.sets.length); if (!x.length) return toast('Coche au moins une série avant de terminer.');
    const reste = s.x.filter(l => l.sets.length && !C.faites(l.sets).length && exo(l.e));
    if (reste.length && sur !== true) return ouvrir(`<div><h2 id="dlg-t">${reste.length > 1 ? reste.length + ' exercices pas faits' : '1 exercice pas fait'}</h2><div class="alerte rp"><ul>${reste.map(l => `<li><b>${esc(exo(l.e).n)}</b><br>${nSer(l.sets.length)}</li>`).join('')}</ul></div><button class="pri" data-a="finirrep">Reporter à la prochaine séance</button><button class="sec" data-a="finirsans">Terminer sans reporter</button><button class="sec" data-a="fermer">Continuer ma séance</button></div>`);
    clearTimeout(tSauve); tSauve = null; s.x = x; delete s.on; delete s.repris; put(s.id, clone(s)); brouillon = null; A.reposfin(); rendre(); scrollTo(0, 0); toast(`Séance enregistrée : ${nbSets(s)} série${nbSets(s) > 1 ? 's' : ''}, ${f(tonnage(s), 0)} kg`);
    ui.mois = auj().slice(0, 8) + '01'; rendre();
  },
  ssuppr: () => confirme('Supprimer cette séance ? C\'est définitif.', 'ssuppr2', 'Supprimer'), ssuppr2: () => { clearTimeout(tSauve); tSauve = null; if (brouillon.on) { const r = reports(), l = [...(brouillon.repris || []), ...r.filter(x => x.de !== brouillon.id)]; if (r.length || l.length) rangerReports(l); } put(brouillon.id, null); brouillon = null; fermer(); },
  splus: i => { const s = brouillon.x[i].sets, d = s.at(-1); s.push(d && d.kg != null && !(direct(brouillon) && d.ok) ? { kg: d.kg } : {}); sauver(); rendre(); }, soter: (i, j) => { brouillon.x[i].sets.splice(+j, 1); sauver(); rendre(); },
  chk: (i, j) => { const q = brouillon.x[i].sets[j]; if (q.ok) q.ok = false; else { rempl(+i, +j); if (!(+q.r > 0)) return toast('Indique d\'abord les répétitions.'); q.ok = true; if (brouillon.on) repos(); } sauver(); rendre(); },
  xhaut: i => { const x = brouillon.x; i = +i; [x[i - 1], x[i]] = [x[i], x[i - 1]]; sauver(); rendre(); }, xoter: i => { brouillon.x.splice(+i, 1); sauver(); rendre(); },
  xplus: () => dlgExo(id => brouillon.x.push(brouillon.k === 's' ? { e: id, sets: (setsPrec(id, brouillon).length ? setsPrec(id, brouillon) : [1, 1, 1]).map(() => ({})) } : { e: id, s: 3, r: exo(id).type === 's' ? '45' : '8-12' })),
  xchange: i => dlgExo(id => { const l = brouillon.x[i]; l.e = id; if (l.sets && brouillon.on) l.sets = l.sets.map(() => ({})); }),
  prendre: id => { surChoix?.(id); surChoix = null; sauver(); fermer(); }, gexo: g => { filtreM = filtreM === g ? '' : g; listeExos(); },
  voirprog: id => { const p = docs[id], c = chaine(), suiv = c.P[c.suiv]?.id, pr = [...planning(c, auj()).keys()][0], R = new Set([...rougesDe(id), ...(id === suiv ? reposPrevus(c, planning(c, auj())).get(pr)?.ex || [] : [])]); ouvrir(`<div><h2 id="dlg-t">${esc(p.n)}</h2><ul class="liste">${id === suiv && !seances().some(s => s.on) ? reports().map(r => `<li class="li"><span class="tp"><b>${esc(exo(r.e).n)}</b><small>Reporté depuis « ${esc(r.n)} »</small></span><span>+ ${nSer(r.s)}</span></li>`).join('') : ''}${p.x.map(x => `<li class="li"><span ${R.has(x.e) ? 'class="tr"' : ''}>${R.has(x.e) ? `<b>${nomE(x.e)}</b><small>Pas assez de repos</small>` : nomE(x.e)}</span><span>${x.s} × ${esc(x.r || '–')}</span></li>`).join('')}</ul><div class="row"><button class="pri" data-a="lancer:${id}">Commencer</button><button class="sec" data-a="prog:${id}">Modifier</button><button class="sec" data-a="fermer">Fermer</button></div></div>`); },
  jourcal: d => {
    const l = seances().filter(s => !s.on && s.d === d); if (l.length === 1) return A.reprendre(l[0].id);
    if (l.length) return ouvrir(`<div><h2 id="dlg-t">${dateFr(d)}</h2><ul class="liste">${l.map(s => `<li><button class="li" data-a="reprendre:${s.id}"><span>${esc(s.n)}</span><span>${nbSets(s)} séries</span></button></li>`).join('')}</ul><button class="sec" data-a="fermer">Fermer</button></div>`);
    const c = chaine(), p = c.P[planning(c, d).get(d)]; if (p) A.voirprog(p.id);
  },
  coach: () => { annule = null; dlgCoach(); }, coachoui: accepter, coachidee: k => { const { a } = trouve(k); idee[a.cle] = (idee[a.cle] || 0) + 1; dlgCoach(dlg.scrollTop); },
  coachnon: k => { const h = dlg.scrollTop; reglage({ coach: { ...profil().coach, non: { ...refus(), [k.replaceAll('|', ':')]: auj() } } }); annule = null; dlgCoach(h); }, coachrevoir: () => { reglage({ coach: { ...profil().coach, non: {} } }); dlgCoach(); },
  coachjour: k => { const j = profil().jours || []; reglage({ jours: j.includes(+k) ? j.filter(x => x !== +k) : [...j, +k] }); annule = null; dlgCoach(); },
  coachannule: () => { for (const [id, v] of Object.entries(annule || {})) put(id, v); annule = null; dlgCoach(); toast('Modification annulée'); },
  mois: n => { const x = C.jour(ui.mois); ui.mois = C.iso(new Date(x.getFullYear(), x.getMonth() + +n, 1, 12)); rendre(); },
  jsem: k => { const j = profil().jours || []; reglage({ jours: j.includes(+k) ? j.filter(x => x !== +k) : [...j, +k] }); rendre(); },
  tmonte: id => { const l = programmes().map(p => p.id), i = l.indexOf(id); if (i < 1) return; [l[i - 1], l[i]] = [l[i], l[i - 1]]; l.forEach((k, o) => { if (docs[k].o !== o) put(k, { ...clone(docs[k]), o }); }); rendre(); },
  hors: () => { brouillon.hors ? delete brouillon.hors : brouillon.hors = true; rendre(); },
  prog: id => { if (dlg.open) fermer(); brouillon = id ? clone(docs[id]) : { k: 't', id: 't-' + uid(), n: '', x: [] }; rendre(); scrollTo(0, 0); },
  progok: () => { if (!brouillon.n.trim()) return toast('Donne un nom au programme.'); if (!brouillon.x.length) return toast('Ajoute au moins un exercice.'); if (put(brouillon.id, clone(brouillon))) { brouillon = null; rendre(); } },
  progsuppr: () => confirme('Supprimer ce programme ? Tes séances passées restent.', 'progsuppr2', 'Supprimer'), progsuppr2: () => { put(brouillon.id, null); brouillon = null; fermer(); },
  enprog: () => { const s = brouillon, t = { k: 't', id: 't-' + uid(), n: s.n, x: s.x.map(l => ({ e: l.e, s: l.sets.length || 1, r: l.r || '8-12' })) }; if (put(t.id, t)) { if (!docs[s.t]) { s.t = t.id; sauver(); } toast('Programme gardé : tu peux le renommer depuis Séances.'); } },
  exo: id => dlgEditExo(id ? exo(id) : null, !!surChoix && dlg.open), exosuppr: id => { cacheExos = null; put(id, { ...clone(exo(id)), k: 'e', off: true }); cacheExos = null; fermer(); },
  mus: (_, b) => { const n = (+b.dataset.n + 1) % 3; b.dataset.n = n; b.setAttribute('aria-pressed', n > 0); b.textContent = b.dataset.m + ['', ' · principal', ' · secondaire'][n]; },
  mes: k => { ui.mes = k; rendre(); }, pvue: k => { ui.pvue = k; rendre(); }, pper: n => { ui.pper = +n; ui.ppt = null; rendre(); }, ptri: k => { ui.ptri = k; ui.ppt = null; rendre(); }, psel: id => { ui.psel = id || null; ui.ppt = null; rendre(); if (id) $('#gtous')?.scrollIntoView({ block: 'center' }); }, voirexo: id => { ui.pvue = 'un'; ui.exo = id; rendre(); scrollTo(0, 0); }, sem: n => { ui.sem = C.plus(ui.sem, +n); rendre(); }, grp: g => { ui.grp = g; rendre(); },
  xmodif: i => dlgLigne(+i), dyn: () => { reglage({ dyn: profil().dyn === false }); rendre(); toast(profil().dyn === false ? 'Objectif en direct coupé' : 'Objectif en direct activé'); },
  reglerepos: dlgRepos, minuteurtel: () => { const s = (num($('#rp-m').value) || 0) * 60 + (num($('#rp-s').value) || 0); if (s > 0) NATIF.minuteurTel(Math.round(s), 'Repos'); },
  repos30: () => { finRepos = Math.max(finRepos, Date.now()) + 30000; if (SONNE) NATIF.repos(finRepos, ''); }, reposfin: () => { clearInterval(tRepos); finRepos = 0; if (SONNE) NATIF.reposStop(); $('#repos').hidden = true; }
};
const F = {
  ligne: i => {
    const l = brouillon.x[+i], e = exo(l.e), n = $('#li-n')?.value.trim(), a = Math.round(num($('#li-a').value) || 0), b = Math.round(num($('#li-b').value) || 0), t = $('#li-t')?.checked && clone(docs[brouillon.t]);
    if (a < 0 || b < 0) return toast('Indique des nombres positifs.');
    const r = a && b ? (a === b ? '' + a : Math.min(a, b) + '-' + Math.max(a, b)) : a || b ? '' + (a || b) : /\d/.test(l.r || '') ? '' : l.r || '';
    if (e && n && n !== e.n && !put(e.id, { ...clone(e), k: 'e', id: e.id, n })) return;
    if (r !== (l.r || '')) { l.r = r; sauver(); sauver(true); if (t) { for (const x of t.x) if (x.e === l.e) x.r = r; put(t.id, t); } }
    cacheExos = null; fermer(); toast('Exercice modifié');
  },
  repos: () => { const s = Math.round((num($('#rp-m').value) || 0) * 60 + (num($('#rp-s').value) || 0)); if (!(s >= 5 && s <= 3600)) return toast('Choisis un repos entre 5 secondes et 1 heure.'); if (reglage({ repos: s, rm: $('#rp-q').value })) fermer(); },
  relais: () => { $('#re-ok').disabled = true; $('#re-e').textContent = 'Je cherche ton PC…'; NATIF.relier($('#re-c').value); },
  photo: () => { if (!AUTO) return versClaude(); if (!image) return toast('Prends d\'abord une photo.'); if (!envoi) analyser(); },
  texte: () => { if (!envoi) envoyerTexte(); },
  plat: () => {
    const g = num($('#pl-g').value), k = $('#pl-r').value, id = 'p-' + uid(); if (!(g > 0)) return toast('Indique une quantité.');
    // Hors de « Mes produits » (off), mais gardé dans l'historique des plats en photo (platsPhoto)
    if (!put(id, { k: 'p', id, n: plat.n, o: {}, x: plat.x, base: null, por: plat.g, off: true, ia: true, ...(plat.txt ? { txt: true } : {}), vu: ui.d })) return;
    if (!majJour(m => { (m[k] ||= []).push({ f: id, g, n: plat.n }); })) return; if (plat.id) NATIF.oublier(plat.id); fermer(); toast('Ajouté');
  },
  scan: () => { const c = $('#sc-n').value.replace(/\D/g, ''), e = c.length === 12 ? '0' + c : c; if (![8, 13].includes(e.length) || !window.Scan.cle(e)) return toast('Ce numéro n\'est pas un code-barres valide.'); parEan(e); },
  qte: (id, k, i) => { const g = num($('#qte').value); if (!(g > 0)) return toast('Indique une quantité.'); const l = { f: id, g, n: aliment(id).n }; if (!majJour(m => { m[k] ||= []; i === '' ? m[k].push(l) : m[k][i] = l; })) return; if (i === '') { toast('Ajouté'); dlgAjout(k); } else fermer(); },
  idee: (id, reste) => { const g = num($('#qte').value), k = $('#id-r').value; if (!(g > 0)) return toast('Indique une quantité.'); const vu = ui.d; ui.d = auj(); const ok = majJour(m => { (m[k] ||= []).push({ f: id, g, n: aliment(id).n }); }); if (reste) ui.d = vu; if (!ok) return; fermer(); if (reste) rendre(); toast('Ajouté à « ' + REPAS.find(r => r[0] === k)[1] + ' » aujourd\'hui'); },
  modele: k => { const n = $('#mo-n').value.trim(); if (!n) return; const id = 'r-' + uid(); put(id, { k: 'r', id, n, l: clone(jourDoc(ui.d).m[k]) }); fermer(); toast('Repas gardé'); },
  profil: () => { const p = { ...clone(profil()), k: 'profil' }; for (const c of ['age', 'taille', 'poids', 'main', 'act', 'obj', 'prot', 'kcal', 'phy']) { const v = num($('#pf-' + c).value); if (v != null) p[c] = v; else delete p[c]; } p.sexe = $('#pf-sexe').value; if ($('#pf-cru').value === '0') p.cru = false; else delete p.cru; if (put('profil', p)) fermer(); },
  supp: id => {
    const v = {}; $$('.su').forEach(l => { const k = $('select', l).value, q = num($('input', l).value); if (k && q > 0) v[k] = q; }); const sem = num($('#su-s').value);
    if (!Object.keys(v).length) return toast('Indique au moins un nutriment et sa quantité.'); if (!(sem > 0)) return toast('Indique le nombre de prises par semaine.');
    const c = { n: $('#su-n').value.trim(), v, sem, d: $('#su-d').value || auj() }, vieux = docs[id];
    // Nouvelle date de début : l'ancienne dose reste comptée avant.
    if (vieux && vieux.d < c.d) { put(id, { ...vieux, fin: c.d }); id = ''; }
    id ||= 'c-' + uid(); if (!put(id, { k: 'c', id, ...c })) return; if (luSupp) NATIF.oublier(luSupp); fermer(); toast('Complément enregistré');
  },
  produit: id => {
    const o = {}; for (const k of [...ETIQ.map(e => e[0]), ...PLUSN]) { const v = num($('#pr-' + k).value); if (v != null && v >= 0) o[k] = v; }
    if (ETIQ.some(([k, r]) => r && o[k] == null)) return toast('Complète calories, lipides, glucides et protéines.');
    const b = baseProd ? aliment(baseProd).x : null, x = C.NUT.map((n, i) => o[n.k] ?? (b ? b[i] : null));
    if (o.sel != null && o.na == null) x[C.IX.na] = o.sel * 400;
    if (o.b12 == null && b == null) x[C.IX.b12] = 0; // non indiquée = non enrichi
    const neuf = !id; id ||= 'p-' + uid();
    if (!put(id, { k: 'p', id, n: $('#pr-n').value.trim(), o, x, base: baseProd, por: num($('#pr-por').value) || null, ...(eanProd ? { ean: eanProd } : {}) })) return;
    if (lueProd) NATIF.oublier(lueProd);
    if (neuf && repasCible && ui.n === 'journal') dlgQte(id, repasCible); else fermer();
  },
  exo: (id, retour) => {
    const m = n => $$('[data-m]').filter(b => b.dataset.n === String(n)).map(b => b.dataset.m); if (!m(1).length) return toast('Choisis au moins un muscle principal.');
    id ||= 'e-' + uid(); const e = { k: 'e', id, n: $('#ex-n').value.trim(), type: $('#ex-t').value, m1: m(1), m2: m(2), ...(num($('#ex-pas').value) > 0 ? { pas: num($('#ex-pas').value) } : {}) }; if (!put(id, e)) return; cacheExos = null; if (retour && surChoix) A.prendre(id); else fermer();
  }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const [n, ...a] = b.dataset.a.split(':'); if (n !== 'mus' && n !== 'exo') cacheExos = null; A[n](...a, ...(n === 'mus' ? [null, b] : [])); });
document.addEventListener('change', e => {
  if (e.target.id !== 'su-u') return; const n = num(e.target.value); if (!(n > 0)) { e.target.value = String(parSupp).replace('.', ','); return; }
  $$('.su input').forEach(i => { const q = num(i.value); if (q > 0) i.value = +(q * n / parSupp).toPrecision(6); }); parSupp = n;
});
document.addEventListener('submit', e => { e.preventDefault(); const [n, ...a] = e.target.dataset.f.split(':'); cacheExos = null; F[n](...a); });
let tr; document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'rech') { clearTimeout(tr); tr = setTimeout(() => $('#rech') && resultats(), 120); }
  else if (t.id === 'rexo') listeExos();
  else if (t.id === 'qte') apercu(); else if (t.id === 'pl-g') apercuDe(plat, num(t.value) || 0);
  else if (t.id === 'pr-b') $('#pr-br').innerHTML = chercher(t.value, 6, false).map(a => liAlim(a, 'base')).join('');
  else if (t.dataset.i && brouillon) { if (t.dataset.i !== 'd' || t.value) brouillon[t.dataset.i] = t.value; sauver(); }
  else if (t.dataset.p && brouillon) { const [i, k] = t.dataset.p.split(':'); brouillon.x[i][k] = k === 's' ? Math.min(20, num(t.value) || 1) : t.value; }
  else if (t.dataset.c && brouillon) {
    const li = t.closest('.set'), [i, j] = li.dataset.s.split(':'), q = brouillon.x[i].sets[j], v = num(t.value); if (v == null) delete q[t.dataset.c]; else q[t.dataset.c] = t.dataset.c === 'r' ? Math.round(v) : v;
    if (!(+q.r > 0) && q.ok) { q.ok = false; li.classList.remove('fait'); } sauver();
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'px') { ui.exo = t.value; t.blur(); rendre(); } else if (t.id === 'pr-img' && t.files[0]) lirePhoto(t.files[0]);
  else if (t.id === 'ph-f' && t.files[0]) createImageBitmap(t.files[0]).then(b => $('#ph-i') && garderImage(b, b.width, b.height), () => toast('Cette image n\'a pas pu être lue.'));
  else if (t.dataset.c === 'kg' && brouillon) majCibles(+t.closest('.set').dataset.s.split(':')[0]);
  else if (t.dataset.c === 'r' && brouillon) { // répétitions saisies = série faite
    const li = t.closest('.set'), [i, j] = li.dataset.s.split(':'), q = brouillon.x[i].sets[j];
    if (+q.r > 0 && !q.ok) { rempl(+i, +j); q.ok = true; li.classList.add('fait'); const kg = $('[data-c=kg]', li); if (kg && q.kg != null) kg.value = q.kg; $('.chk', li).setAttribute('aria-pressed', 'true'); if (brouillon.on) repos(); sauver(); }
    majCibles(+i);
  }
});

/* ---------- Démarrage ---------- */
const demarrer = d => {
  if (d?.ui) ui = { ...ui, ...d.ui };
  rendre();
  chargerAliments().then(rafraichir, () => note('La table des aliments n\'a pas pu être chargée. Recharge la page.'));
  ouvrirStock();
  reprendreRepos();
  NATIF?.pret(); // cette version démarre bien : pas de retour en arrière
  window.claude?.use?.('sample').then(async s => { photoOk = !!(s && (await s.limits()).images); const p = $('#pr-photo'); if (p) p.hidden = !photoOk; }).catch(() => { });
};
window.claude?.hot?.ready ? window.claude.hot.ready(demarrer) : demarrer(window.claude?.hot?.data);
}
