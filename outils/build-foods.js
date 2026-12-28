// Convertit la table Ciqual 2020 (TSV) en foods.json. Usage : node build-foods.js ciqual.tsv foods.json
const fs = require('fs');
const [, , src, out] = process.argv;
const rows = fs.readFileSync(src, 'utf8').split(/\r?\n/).filter(Boolean).map(l => l.split('\t')).slice(1);

// null = inconnu ; valeur négative = "inférieur à |x|" (sous le seuil de mesure)
const num = s => {
  s = (s || '').trim();
  if (!s || s === '-') return null;
  if (/^traces/i.test(s)) return 0;
  const m = s.match(/^(<)?\s*([\d.,]+)$/);
  if (!m) return null;
  const v = parseFloat(m[2].replace(',', '.'));
  return m[1] ? (v ? -v : 0) : v;
};
const pos = v => v == null ? null : Math.max(0, v);
const r = v => v == null ? null : +v.toPrecision(3);

const ANIMAL = /viande|poisson|thon\b|saumon|b(œ|oe)uf|poulet|volaille|\bporc|jambon|lardon|bacon|dinde\b|canard|agneau|\bveau|lapin|crevette|crabe|surimi|fruits de mer|anchois|sardine|hareng|morue|\b(œ|oe)ufs?\b|fromage|mozzarella|chèvre|emmental|parmesan|ricotta|\bfeta|roquefort|comté|raclette|gruyère|\blait\b|laitier|laitière|laitage|lactée?\b|\bcrème|\bbeurre|yaourt|\bmiel|saucisse|merguez|chorizo|gélatine|\bfoie|charcuterie|carbonara|bolognaise|lyonnaise|croque-|quiche|lorraine|tripes|escargot|kebab|chipolata|mayonnaise|brioch|\bflan|meringu|cholest|Jacques|cappuccino|nuoc|gelée royale|pollen/i;
const PLANTOK = /lait de coco|lait d'amande|crème de (marron|coco|tartre|cassis|menthe)|beurre de (cacahu|cacao|coco|karit)|haricot beurre|type "crème de soja"|pied-de-mouton|pied de mouton/gi;
const VEG = /végétal|soja|convient aux véganes|coco, riz|amande, avoine/i;
const VEGNO = /ne convient pas|mélangée|au fromage|et fromage|, fromage|fromage et|cordon bleu|sauce soja.*poulet/i;
const S1 = new Set('31005 11008 11073 11100 11104 11108 11109 11110 11112 11216 11301 25620 25621 25624 11215 11107 11170 11177 11178 11207 25605 25616 25608 25629 26257 26258 25967 20194 25018 25196 25220 25571 25590 25150 25217 20262 20273 20274 20498 20917 25227 25229 25593 30181 9230 9231 38105 31074 31085 31014 31021 31023 31027 31007 31054 31059 39526 39524 32140 32014 32128 32130'.split(' '));
const S2 = new Set('11157 11163 11132 11202 11160 11179 11210 25606 25614 25615 20240 25199 25208 25556 25231 25234 25589 25591 25592 25596 25225 20914 25187 25192 9082 9083 25419 25108 25420 24010 24009 24000 24001 31030 31069 31070 31120 31032 31003 39525 39528 31013 39530 23402 37001 96778 23410 23480 23200 23300 7811 7812'.split(' '));
const SURE = /^(020[1-5]|0301|0302|0305|0411|060[123]|0701|0704|0902|100[245679])$/;
const MAYBE = /^(0102|0303|0707|0708|0903)$/;
const vegan = r0 => {
  const g = r0[1], c = r0[6], n = r0[7].replace(PLANTOK, '').replace(/coeur de b(oe|œ)uf|melon miel|sans lait/i, '');
  if (c === '18152' || /^Chicorée/.test(n) && !/lait/i.test(n)) return 1;
  if (VEG.test(n) && !VEGNO.test(n)) return /^(020[1-5]|0305|0301|0411|0502|0503|0504|060|0902|1009)/.test(g) || S1.has(c) || /convient aux vég/.test(n) ? 1 : 2;
    if (VEGNO.test(n) || ANIMAL.test(n)) return 0;
  if (S1.has(c)) return 1;
  if (S2.has(c)) return 2;
  if (/gnocchi|blini|brick/i.test(n)) return 2;
  if (SURE.test(g)) return 1;
  if (MAYBE.test(g)) return 2;
  return 0;
};
const RAY = { '01': 'Plats', '02': 'Végétaux', '03': 'Céréales', '04': 'Protéines', '05': 'Laitages et équivalents', '06': 'Boissons', '07': 'Sucré', '08': 'Glaces', '09': 'Matières grasses', '10': 'Condiments', '11': 'Bébé', '00': 'Divers' };
const seen = new Set(), foods = [];
for (const c of rows) {
  if (!c[7] || c[0] === '11' || seen.has(c[6])) continue;
  seen.add(c[6]);
  const v = vegan(c), n = i => num(c[i]);
  const P = n(14) ?? n(15), G = n(16), L = n(17), F = n(26);
  let kcal = n(10) ?? n(12);
  if (kcal == null && P != null && G != null && L != null) kcal = 4 * pos(P) + 4 * pos(G) + 9 * pos(L) + 2 * (pos(F) || 0) + 7 * (pos(n(29)) || 0);
  if (kcal == null) continue;
  // Un végétal non enrichi n'apporte ni rétinol, ni B12, ni EPA/DHA : une case vide y vaut 0.
  const z = x => x == null && v ? 0 : x;
  const ret = z(n(62)), car = n(63);
  const A = ret == null && car == null ? null : car == null && pos(ret) === 0 ? null : (pos(ret) || 0) + (pos(car) || 0) / 6;
  const nia = n(71), B3 = nia == null ? null : pos(nia) + (pos(P) || 0) * .18; // équivalents niacine (tryptophane)
  const epa = z(n(46)), dha = z(n(47)), ed = epa == null && dha == null ? null : ((pos(epa) || 0) + (pos(dha) || 0)) * 1000;
  let b12 = z(n(75)); if (c[1] === '1007') b12 = 0; // B12 des algues : non fiable chez l'humain
  let D = n(64); if (D == null && /^(020[1-5]|0301|0305|0601|1005|1006|0902)$/.test(c[1])) D = 0;
  const x = [kcal, P, G, L, n(18), F, n(31), n(32), n(33), n(44), n(43), ed, n(49), n(50), n(52), n(53), n(54), n(55), n(56), n(57), n(58), n(59), n(60), n(61), A, D, n(65), n(66), n(68), n(69), n(70), B3, n(72), n(73), n(74), b12].map(r);
  const name = c[7].replace(/, préemballée?s?/, '').replace(/\s+/g, ' ').trim();
  foods.push([c[6], name, RAY[c[0]] || 'Divers', v, x]);
}
fs.writeFileSync(out, '[\n' + foods.map(f => JSON.stringify(f)).join(',\n') + '\n]\n');
console.log(foods.length, 'aliments', [0, 1, 2].map(v => v + ':' + foods.filter(f => f[3] === v).length).join(' '), fs.statSync(out).size, 'octets');
