// Relais photo : reçoit les photos chiffrées du téléphone (par ntfy.sh), les fait lire par Claude Code, renvoie l'estimation chiffrée.
// Usage : node relais/relais.js            (le code à taper dans l'appli est dans relais/etat/code.txt)
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto'), { spawn } = require('child_process');
const E = process.env.RELAIS_ETAT || path.join(__dirname, 'etat'), NTFY = process.env.RELAIS_NTFY || 'https://ntfy.sh';
const VIDE = path.join(E, 'vide'), JOUR = 86400000;
fs.mkdirSync(VIDE, { recursive: true });
const LOG = path.join(E, 'journal.txt');
const dit = t => { const l = new Date().toISOString() + ' ' + t; console.log(l); try { if (fs.existsSync(LOG) && fs.statSync(LOG).size > 200000) fs.rmSync(LOG); fs.appendFileSync(LOG, l + '\n'); } catch { } };
const attend = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Code partagé et chiffrement (le même calcul est dans Relais.java) ---------- */
const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', FC = path.join(E, 'code.txt');
if (!fs.existsSync(FC)) fs.writeFileSync(FC, Array.from({ length: 16 }, () => LETTRES[crypto.randomInt(LETTRES.length)]).join('').match(/.{4}/g).join('-'));
const code = fs.readFileSync(FC, 'utf8').toUpperCase().replace(/[^A-Z0-9]/g, '');
const cle = crypto.pbkdf2Sync(code, 'nutrition-seances', 200000, 32, 'sha256');
const boite = n => 'ns' + crypto.createHmac('sha256', cle).update(n).digest('hex').slice(0, 40), DEMANDE = boite('demande'), REPONSE = boite('reponse');
const chiffre = (o, sens) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', cle, iv); c.setAAD(Buffer.from(sens)); return Buffer.concat([iv, c.update(JSON.stringify(o), 'utf8'), c.final(), c.getAuthTag()]); };
const dechiffre = (b, sens) => { const d = crypto.createDecipheriv('aes-256-gcm', cle, b.subarray(0, 12)); d.setAAD(Buffer.from(sens)); d.setAuthTag(b.subarray(-16)); return JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8')); };

/* ---------- État : dernière lettre lue, réponses déjà données ---------- */
const FE = path.join(E, 'etat.json');
let etat = { lu: 0, faits: {} }; try { etat = JSON.parse(fs.readFileSync(FE, 'utf8')); } catch { }
const garde = () => { for (const [k, v] of Object.entries(etat.faits)) if (Date.now() - v.t > 4 * JOUR) delete etat.faits[k]; fs.writeFileSync(FE + '.tmp', JSON.stringify(etat)); fs.renameSync(FE + '.tmp', FE); };

/* ---------- Claude Code, avec le compte de l'utilisateur, sans outil ni accès aux fichiers ---------- */
const CLAUDE = process.env.RELAIS_CLAUDE ? JSON.parse(process.env.RELAIS_CLAUDE) : ['claude.exe'];
// Aucune clé d'API ne doit servir ici, même s'il y en a une sur ce PC : ce serait payant.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC_|CLAUDE|AWS_|GOOGLE_|RELAIS_)/i.test(k)));
const lance = (args, entree, ms) => new Promise(r => {
  const p = spawn(CLAUDE[0], [...CLAUDE.slice(1), ...args], { cwd: VIDE, env, windowsHide: true }); let s = '';
  const t = setTimeout(() => p.kill(), ms);
  p.stdout.on('data', d => s += d); p.stderr.resume(); p.stdin.on('error', () => { });
  p.on('error', () => { clearTimeout(t); r({ absent: true, s: '' }); }); p.on('close', c => { clearTimeout(t); r({ c, s }); });
  p.stdin.end(entree || '');
});
const ATTENTE = +process.env.RELAIS_ATTENTE || 30000;
const analyse = async (image, texte, pret) => {
  // Claude Code pas connecté : la photo attend ici, et part dès que l'utilisateur s'est connecté.
  let co; for (let dite = false; ; await attend(ATTENTE)) {
    const a = await lance(['auth', 'status'], '', 30000); if (a.absent) return { err: 'claude' };
    try { co = JSON.parse(a.s); } catch { co = null; }
    if (co?.loggedIn) break;
    if (!dite) { dite = true; dit('Claude Code n\'est pas connecté : la photo attend'); }
  }
  if (co.authMethod !== 'claude.ai') return { err: 'compte' };
  pret();
  const r = await lance(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', 'sonnet', '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence',
    '--system-prompt', 'Tu estimes la composition nutritionnelle d\'un plat d\'après une photo. Tu réponds seulement par le bloc JSON demandé.'],
    JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } }, { type: 'text', text: texte }] } }) + '\n', 150000);
  const f = r.s.split('\n').flatMap(l => { try { const o = JSON.parse(l); return o.type === 'result' ? [o] : []; } catch { return []; } }).pop();
  if (!f) return { err: 'echec' };
  if (f.is_error) { dit('Claude : ' + String(f.result || f.subtype).slice(0, 200)); return { err: /limit/i.test(f.result) ? 'limite' : /log ?in|authenti|oauth/i.test(f.result) ? 'connexion' : 'echec', detail: String(f.result || '').slice(0, 200) }; }
  return { txt: String(f.result).slice(0, 2500) };
};

/* ---------- Boîte aux lettres ---------- */
const repond = async o => {
  const corps = chiffre(o, 'reponse').toString('base64url');
  for (let i = 0; i < 6; i++) {
    try { const r = await fetch(`${NTFY}/${REPONSE}`, { method: 'POST', body: corps, headers: { Firebase: 'no' }, signal: AbortSignal.timeout(20000) }); if (r.ok) return; if (r.status < 429) return dit('Réponse refusée : ' + r.status); } catch { }
    await attend(3000 * (i + 1));
  }
  dit('Réponse impossible à envoyer');
};
const enCours = new Set(); let file = Promise.resolve();
const traite = async m => {
  if (!m.attachment?.url?.startsWith(NTFY + '/file/') || !(m.attachment.size < 4e6) || m.attachment.expires * 1000 < Date.now()) return;
  let d; try { const r = await fetch(m.attachment.url, { signal: AbortSignal.timeout(60000) }); if (!r.ok) return dit('Photo absente : ' + r.status); d = dechiffre(Buffer.from(await r.arrayBuffer()), 'demande'); } catch { return dit('Lettre illisible, ignorée'); }
  if (typeof d.id !== 'string' || !/^[\w-]{1,40}$/.test(d.id)) return;
  if (d.essai) return Date.now() - d.t < 120000 ? repond({ id: d.id, vu: true }) : null;
  if (enCours.has(d.id)) return;
  if (Object.hasOwn(etat.faits, d.id)) return repond({ id: d.id, txt: etat.faits[d.id].txt });
  if (typeof d.image !== 'string' || typeof d.texte !== 'string') return;
  enCours.add(d.id);
  file = file.then(async () => {
    const t = Date.now(), r = await analyse(d.image, d.texte, () => repond({ id: d.id, vu: true })); dit(`Photo ${d.id} : ${r.err || 'OK'} en ${Math.round((Date.now() - t) / 1000)} s`);
    if (r.txt) { etat.faits[d.id] = { t: Date.now(), txt: r.txt }; garde(); }
    await repond({ id: d.id, ...r });
  }).catch(e => dit('Erreur : ' + e.message)).finally(() => enCours.delete(d.id));
};
const ecoute = async () => {
  for (let pause = 2000; ; pause = Math.min(pause * 2, 60000)) {
    // Sans nouvelle pendant 100 s (ntfy fait signe toutes les 45 s) : la liaison est morte, par exemple après une mise en veille.
    const a = new AbortController(); let chien; const vie = () => { clearTimeout(chien); chien = setTimeout(() => a.abort(), 100000); };
    try {
      vie(); const r = await fetch(`${NTFY}/${DEMANDE}/json?since=${etat.lu || Math.floor(Date.now() / 1000) - 3 * 3600}`, { signal: a.signal });
      if (!r.ok) throw Error('ntfy ' + r.status);
      let reste = '';
      for await (const x of r.body.pipeThrough(new TextDecoderStream())) {
        vie(); const l = (reste + x).split('\n'); reste = l.pop();
        for (const s of l) {
          let m; try { m = JSON.parse(s); } catch { continue; }
          if (m.event === 'open') { pause = 2000; dit('À l\'écoute'); }
          if (m.event === 'message') { await traite(m); etat.lu = m.id; garde(); }
        }
      }
    } catch (e) { dit('Liaison coupée (' + (e.name === 'AbortError' ? 'silence' : e.message) + ')'); if (/ntfy 400/.test(e.message)) etat.lu = 0; } finally { clearTimeout(chien); }
    await attend(pause);
  }
};
// Un seul relais à la fois
net.createServer().on('error', () => { console.log('Le relais tourne déjà.'); process.exit(0); }).listen('\\\\.\\pipe\\nutrition-seances-relais' + (process.env.RELAIS_ETAT ? '-essai' : ''), ecoute);
