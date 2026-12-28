// Lecture des codes-barres EAN-13, EAN-8 et UPC-A dans une image, sans bibliothèque. Conçu pour des images de téléphone un peu floues.
(() => {
  const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(s => [...s].map(Number));
  const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const cle = s => { const d = [...s].map(Number), c = d.pop(); let t = 0; d.reverse().forEach((x, i) => t += x * (i % 2 ? 1 : 3)); return (10 - t % 10) % 10 === c; };
  // Le flou élargit ou rétrécit les barres, mais peu la distance entre deux bords de même sens : elle compte donc plus que les largeurs.
  const chiffre = (r, i, avecG) => {
    const t = r[i] + r[i + 1] + r[i + 2] + r[i + 3], a = r[i] * 7 / t, b = r[i + 1] * 7 / t, c = r[i + 2] * 7 / t, d4 = r[i + 3] * 7 / t; let best = null, m = 1.7;
    for (let d = 0; d < 10; d++) for (let g = 0; g <= (avecG ? 1 : 0); g++) {
      const q = L[d], A = q[g ? 3 : 0], B = q[g ? 2 : 1], K = q[g ? 1 : 2], D = q[g ? 0 : 3];
      const e = Math.abs(a + b - A - B) + Math.abs(b + c - B - K) + .45 * (Math.abs(a - A) + Math.abs(b - B) + Math.abs(c - K) + Math.abs(d4 - D));
      if (e < m) { m = e; best = { d, g, t, e }; }
    }
    return best;
  };
  const essai = (r, i, n) => { // r[i] = première barre ; n = chiffres par moitié
    const z = 12 + 8 * n - 1, fin = i + z; if (fin >= r.length) return null;
    const garde = r[i] + r[i + 1] + r[i + 2]; if (r[i - 1] < garde * 1.1) return null;
    let tot = 0; for (let k = i; k < fin; k++) tot += r[k];
    const u = tot / (14 * n + 11), pres = (x, a, tol) => Math.abs(x - a * u) < a * u * tol;
    if (!pres(garde, 3, .4) || r[fin] < u * 3.5 || !pres(r[fin - 1] + r[fin - 2] + r[fin - 3], 3, .4)) return null;
    let p = i + 3, s = '', par = '', err = 0;
    for (let k = 0; k < n; k++, p += 4) { const c = chiffre(r, p, n === 6); if (!c || !pres(c.t, 7, .2)) return null; s += c.d; par += c.g ? 'G' : 'L'; err += c.e; }
    if (!pres(r[p] + r[p + 1] + r[p + 2] + r[p + 3] + r[p + 4], 5, .35)) return null;
    p += 5;
    for (let k = 0; k < n; k++, p += 4) { const c = chiffre(r, p, false); if (!c || !pres(c.t, 7, .2)) return null; s += c.d; err += c.e; }
    if (err / (2 * n) > .95) return null;
    if (n === 6) { const a = PAR.indexOf(par); if (a < 0) return null; s = a + s; }
    return cle(s) ? s : null;
  };
  // Bords = passages à mi-hauteur entre un creux et une bosse voisins, même si le flou empêche les barres fines d'être vraiment noires
  const largeurs = (v, seuil) => {
    const n = v.length, ext = []; let hi = 0, lo = 0, sens = 0;
    for (let i = 1; i < n; i++) {
      if (v[i] > v[hi]) hi = i; if (v[i] < v[lo]) lo = i;
      if (sens >= 0 && v[hi] - v[i] > seuil) { ext.push(hi); sens = -1; lo = i; } else if (sens <= 0 && v[i] - v[lo] > seuil) { ext.push(lo); sens = 1; hi = i; }
    }
    ext.push(sens < 0 ? lo : hi); if (ext.length < 30) return null;
    const r = []; let deb = 0, blanc = v[ext[0]] > v[ext[1]]; if (!blanc) r.push(0);
    for (let k = 0; k + 1 < ext.length; k++) {
      const a = ext[k], b = ext[k + 1], m = (v[a] + v[b]) / 2; let i = a, bd = a;
      // passage le plus raide : les zones claires contiennent un long plat avant la barre
      let best = -1; for (i = a; i < b; i++) if ((v[i] - m) * (v[i + 1] - m) <= 0) { const p = Math.abs(v[i + 1] - v[i]); if (p > best) { best = p; bd = i + (p ? Math.abs(v[i] - m) / p : 0); } }
      r.push(bd - deb); deb = bd;
    }
    r.push(n - deb); return r;
  };
  const decode = r => {
    if (!r) return null;
    for (const q of [r, r.slice().reverse()]) for (let i = q === r ? 1 : (r.length % 2 ? 1 : 0) || 2; i < q.length - 43; i += 2) { const c = essai(q, i, 6) || essai(q, i, 4); if (c) return c; }
    return null;
  };
  const net = (v, d, f) => v.map((x, i) => x + f * (2 * x - v[Math.max(0, i - d)] - v[Math.min(v.length - 1, i + d)])); // renforce les bords
  const ligne = v => {
    let mn = 255, mx = 0; for (const x of v) { if (x < mn) mn = x; if (x > mx) mx = x; }
    const e = mx - mn; if (e < 25) return null;
    return decode(largeurs(v, e * .1)) || decode(largeurs(v, e * .2)) || decode(largeurs(net(v, 3, .7), e * .16)) || decode(largeurs(net(v, 5, 1), e * .22)) || decode(largeurs(net(v, 2, 1.2), e * .3));
  };
  let tourne = 0;
  window.Scan = {
    ligne, cle,
    // Chaque appel essaie d'autres lignes : droites, penchées, puis verticales
    image: ({ data, width: w, height: h }, max = 60) => {
      const t0 = performance.now(), gris = new Float32Array(w * h); for (let i = 0, j = 0; i < gris.length; i++, j += 4) gris[i] = data[j] * .3 + data[j + 1] * .59 + data[j + 2] * .11;
      const trace = (cx, cy, a) => { // moyenne de 5 lignes parallèles pour effacer le bruit
        const co = Math.cos(a), si = Math.sin(a), n = Math.floor(Math.min(Math.abs(co) > .01 ? w / Math.abs(co) : 1e9, Math.abs(si) > .01 ? h / Math.abs(si) : 1e9)), v = new Float32Array(n);
        for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -2; k <= 2; k++) { const x = cx + (i - n / 2) * co - k * si * 1.5, y = cy + (i - n / 2) * si + k * co * 1.5, X = x | 0, Y = y | 0; if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) continue; const fx = x - X, fy = y - Y, o = Y * w + X; s += (gris[o] * (1 - fx) + gris[o + 1] * fx) * (1 - fy) + (gris[o + w] * (1 - fx) + gris[o + w + 1] * fx) * fy; c++; } v[i] = c ? s / c : (i ? v[i - 1] : 255); }
        return v;
      };
      const ang = [0, .1, -.1, .2, -.2, .32, -.32, Math.PI / 2], pos = [0, .12, -.12, .24, -.24, .34, -.34], dec = tourne++ % 3 * .04;
      for (const a of ang) for (const d of pos) {
        const vert = a > 1, c = ligne(trace(w * (.5 + (vert ? d + dec : 0)), h * (.5 + (vert ? 0 : d + dec)), a)); if (c) return c;
        if (performance.now() - t0 > max && a !== 0) return null;
      }
      return null;
    }
  };
})();