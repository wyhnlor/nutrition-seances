// Prépare les pages pour l'appli Android : pas de police en ligne, couleurs claires/sombres compatibles avec les WebView plus anciennes.
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..');
module.exports = () => {
  const lire = f => fs.readFileSync(path.join(R, f), 'utf8'), paires = [];
  const sansLD = s => s.replace(/light-dark\(([^(),]+),([^(),]+)\)/g, (m, c, d) => { let i = paires.findIndex(p => p[0] === c && p[1] === d); if (i < 0) i = paires.push([c, d]) - 1; return `var(--ld${i})`; });
  const js = sansLD(lire('app.js')), css = sansLD(lire('app.css')), vars = i => paires.map((p, n) => `--ld${n}:${p[i]}`).join(';');
  const o = {
    'index.html': lire('index.html').replace(/<link rel="stylesheet" href="https:[^>]*>\s*/, ''), 'app.js': js, 'calc.js': lire('calc.js'), 'coach.js': lire('coach.js'), 'repas.js': lire('repas.js'), 'scan.js': lire('scan.js'), 'foods.json': lire('foods.json'),
    'app.css': `:root{${vars(0)}}@media(prefers-color-scheme:dark){:root{${vars(1)}}}\n` + css
  };
  if (/light-dark\(/.test(js + css) || /https:\/\/fonts/.test(o['index.html'])) throw Error('couleur ou police non convertie');
  for (const f of ['app.js', 'calc.js', 'coach.js', 'repas.js', 'scan.js']) new (require('vm').Script)(o[f], { filename: f }); // refuse une page qui ne se lit pas
  JSON.parse(o['foods.json']);
  return o;
};