// Prépare une mise à jour pour les téléphones : node outils/publier.js, puis envoyer le dossier publication/ sur la branche main.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), R = path.join(__dirname, '..');
const D = process.argv[2] || path.join(R, 'publication'), vf = path.join(R, 'version.json'), ver = JSON.parse(fs.readFileSync(vf, 'utf8')), fichiers = require('./pages.js')();
ver.v++;
const b = Buffer.from(JSON.stringify({ v: ver.v, fichiers }));
fs.mkdirSync(D, { recursive: true });
for (const f of fs.readdirSync(D)) if (/^pages-\d+\.json$/.test(f) && +f.match(/\d+/)[0] < ver.v - 1) fs.unlinkSync(path.join(D, f)); // garde la précédente
fs.writeFileSync(path.join(D, `pages-${ver.v}.json`), b);
fs.writeFileSync(path.join(D, 'version.json'), JSON.stringify({ v: ver.v, min: ver.min, sha256: crypto.createHash('sha256').update(b).digest('hex') }) + '\n');
if (!process.argv[2]) fs.writeFileSync(vf, `{ "v": ${ver.v}, "min": ${ver.min} }\n`);
console.log('version', ver.v, b.length, 'octets');