// Lecture des codes-barres EAN-13, EAN-8 et UPC-A dans une image, sans bibliothèque.
(() => {
  const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(s => [...s].map(Number));
  const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const cle = s => { const d = [...s].map(Number), c = d.pop(); let t = 0; d.reverse().forEach((x, i) => t += x * (i % 2 ? 1 : 3)); return (10 - t % 10) % 10 === c; };
  // Chiffre dont les 4 largeurs ressemblent le plus au motif ; G = motif L lu à l'envers
  const chiffre = (r, i, avecG) => {
    const t = r[i] + r[i + 1] + r[i + 2] + r[i + 3]; let best = null, m = 1.1;
    for (let d = 0; d < 10; d++) for (const g of avecG ? [0, 1] : [0]) {
      let e = 0; for (let k = 0; k < 4; k++) e += Math.abs(r[i + k] * 7 / t - L[d][g ? 3 - k : k]);
      if (e < m) { m = e; best = { d, g, t }; }
    }
    return best;
  };
  const essai = (r, i, n) => { // r[i] = première barre ; n = chiffres par moitié
    const u = (r[i] + r[i + 1] + r[i + 2]) / 3, pres = (x, a) => Math.abs(x - a) < a * .6;
    if (![0, 1, 2].every(k => pres(r[i + k], u)) || r[i - 1] < u * 4) return null;
    let p = i + 3, s = '', par = '';
    const moitie = g => { for (let k = 0; k < n; k++, p += 4) { const c = chiffre(r, p, g); if (!c || !pres(c.t, 7 * u)) return false; s += c.d; if (g) par += c.g ? 'G' : 'L'; } return true; };
    if (!moitie(n === 6)) return null;
    for (let k = 0; k < 5; k++) if (!pres(r[p + k], u)) return null;
    p += 5; if (!moitie(false)) return null;
    for (let k = 0; k < 3; k++) if (!pres(r[p + k], u)) return null;
    if (r[p + 3] < u * 4) return null;
    if (n === 6) { const a = PAR.indexOf(par); if (a < 0) return null; s = a + s; }
    return cle(s) ? s : null;
  };
  const ligne = v => { // v = luminosités le long d'une ligne
    const n = v.length, w = Math.max(8, n >> 4), cum = new Float64Array(n + 1);
    let mn = 255, mx = 0; for (let i = 0; i < n; i++) { cum[i + 1] = cum[i] + v[i]; if (v[i] < mn) mn = v[i]; if (v[i] > mx) mx = v[i]; }
    if (mx - mn < 40) return null;
    const r = []; let noir = false, deb = 0, pv = v[0], ps = v[0];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - w), b = Math.min(n, i + w + 1), s = Math.min((cum[b] - cum[a]) / (b - a), (mn + mx) / 2 + (mx - mn) * .2) - 4, x = v[i] < s;
      if (x !== noir) { const d0 = pv - ps, d1 = v[i] - s, pos = i && d0 !== d1 ? i - 1 + Math.min(1, Math.max(0, d0 / (d0 - d1))) : i; r.push(pos - deb); deb = pos; noir = x; }
      pv = v[i]; ps = s;
    }
    r.push(n - deb); if (noir) r.push(0);
    for (const q of [r, r.slice().reverse()]) for (let i = 1; i + 43 < q.length + 1; i += 2) { const c = (i + 59 < q.length + 1 && essai(q, i, 6)) || essai(q, i, 4); if (c) return c; }
    return null;
  };
  window.Scan = {
    ligne, cle,
    image: ({ data, width: w, height: h }) => {
      const lum = (x, y) => { const i = (y * w + x) * 4; return data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11; };
      for (let k = 0; k < 15; k++) {
        const d = (k % 2 ? 1 : -1) * Math.ceil(k / 2) / 17, y = Math.round(h * (.5 + d)), x = Math.round(w * (.5 + d));
        const c = ligne(Float32Array.from({ length: w }, (_, i) => (lum(i, y) + lum(i, Math.min(h - 1, y + 1))) / 2)) || (k < 7 && ligne(Float32Array.from({ length: h }, (_, i) => lum(x, i))));
        if (c) return c;
      }
      return null;
    }
  };
})();