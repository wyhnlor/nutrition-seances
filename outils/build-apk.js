// Fabrique l'APK sans Gradle. Usage : node outils/build-apk.js   (Android Studio et son SDK doivent être installés)
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { execFileSync } = require('child_process');
const R = path.join(__dirname, '..'), A = path.join(R, 'android'), B = path.join(A, 'build');
const SDK = process.env.ANDROID_HOME || path.join(os.homedir(), 'AppData/Local/Android/Sdk'), BT = path.join(SDK, 'build-tools/35.0.0'), JAR = path.join(SDK, 'platforms/android-35/android.jar');
const J = path.join(process.env.JAVA_HOME || 'C:/Program Files/Android/Android Studio/jbr', 'bin');
const run = (x, a, o = {}) => execFileSync(x, a, { stdio: ['ignore', 'inherit', 'inherit'], ...o });
fs.rmSync(B, { recursive: true, force: true });
for (const d of ['assets', 'gen', 'classes', 'dex']) fs.mkdirSync(path.join(B, d), { recursive: true });

// 1. Pages. « --test <dossier> » : APK d'essai, qui cherche ses mises à jour sur le PC au lieu de GitHub.
const essai = process.argv[2] === '--test' ? process.argv[3] : null, pages = require('./pages.js')();
for (const [f, t] of Object.entries(pages)) fs.writeFileSync(path.join(B, 'assets', f), t);
fs.copyFileSync(path.join(R, 'version.json'), path.join(B, 'assets', 'version.json'));
fs.cpSync(path.join(A, 'res'), path.join(B, 'res'), { recursive: true });
let manifeste = fs.readFileSync(path.join(A, 'AndroidManifest.xml'), 'utf8');
if (essai) {
  const v = path.join(B, 'res/values/valeurs.xml'); fs.writeFileSync(v, fs.readFileSync(v, 'utf8').replace('https://raw.githubusercontent.com/', 'http://10.0.2.2:8124/').replace('https://api.anthropic.com/', 'http://10.0.2.2:8125/').replace('"essai">false', '"essai">true'));
  manifeste = manifeste.replace('<application ', '<application android:usesCleartextTraffic="true" ');
}
fs.writeFileSync(path.join(B, 'AndroidManifest.xml'), manifeste);
// 2. Ressources, code Java, assemblage
const res = path.join(B, 'res.zip'), brut = path.join(B, 'brut.apk'), aligne = path.join(B, 'aligne.apk');
run(path.join(BT, 'aapt2.exe'), ['compile', '--dir', path.join(B, 'res'), '-o', res]);
run(path.join(BT, 'aapt2.exe'), ['link', '-o', brut, '-I', JAR, '--manifest', path.join(B, 'AndroidManifest.xml'), '--java', path.join(B, 'gen'), '-A', path.join(B, 'assets'), res]);
run(path.join(J, 'javac.exe'), ['-encoding', 'UTF-8', '-source', '11', '-target', '11', '-Xlint:-options', '-Xlint:-deprecation', '-classpath', JAR, '-d', path.join(B, 'classes'), ...['Principale', 'MiseAJour', 'PhotoPartagee', 'Claude'].map(c => path.join(A, 'src/fr/nutritionseances', c + '.java')), path.join(B, 'gen/fr/nutritionseances/R.java')]);
const classes = fs.readdirSync(path.join(B, 'classes/fr/nutritionseances')).map(f => path.join(B, 'classes/fr/nutritionseances', f));
run(path.join(J, 'java.exe'), ['-cp', path.join(BT, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', JAR, '--output', path.join(B, 'dex'), ...classes]);
run(path.join(J, 'jar.exe'), ['uf', brut, '-C', path.join(B, 'dex'), 'classes.dex']);
run(path.join(BT, 'zipalign.exe'), ['-f', '4', brut, aligne]);

// 3. Signature. La même clé doit servir à chaque mise à jour : ne pas perdre le dossier android/cle.
const K = path.join(A, 'cle'), ks = path.join(K, 'cle.p12'), mdp = path.join(K, 'mot-de-passe.txt');
if (!fs.existsSync(ks)) {
  fs.mkdirSync(K, { recursive: true }); fs.writeFileSync(mdp, crypto.randomBytes(24).toString('hex'));
  run(path.join(J, 'keytool.exe'), ['-genkeypair', '-keystore', ks, '-storetype', 'PKCS12', '-storepass:file', mdp, '-alias', 'appli', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '20000', '-dname', 'CN=Nutrition et seances']);
}
const apk = path.join(essai || R, 'Nutrition-et-seances.apk');
run(path.join(J, 'java.exe'), ['-jar', path.join(BT, 'lib/apksigner.jar'), 'sign', '--ks', ks, '--ks-pass', 'file:' + mdp, '--ks-key-alias', 'appli', '--out', apk, aligne]);
run(path.join(J, 'java.exe'), ['-jar', path.join(BT, 'lib/apksigner.jar'), 'verify', '--verbose', '--min-sdk-version', '26', apk]);
fs.rmSync(apk + '.idsig', { force: true });
console.log(apk, fs.statSync(apk).size, 'octets');