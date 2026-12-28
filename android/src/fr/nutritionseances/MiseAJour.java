package fr.nutritionseances;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.AtomicFile;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/**
 * Les pages de l'appli viennent de l'APK, ou d'une version plus récente publiée dans le dépôt GitHub choisi.
 * Une version téléchargée qui ne démarre pas deux fois de suite est abandonnée. Les données ne sont jamais touchées.
 */
final class MiseAJour {
  static final String DEPOT = "[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}";
  private static final int MAX = 20 * 1024 * 1024;
  private final Context ctx;
  private final SharedPreferences p;
  private final AtomicFile paquet;
  private final int integree, apk;
  private Map<String, byte[]> pages; // null = pages de l'APK
  private int active;
  private boolean enCours;

  MiseAJour(Context c) {
    ctx = c;
    p = c.getSharedPreferences("maj", Context.MODE_PRIVATE);
    paquet = new AtomicFile(new File(c.getFilesDir(), "pages.json"));
    int v = 0, a = 0;
    try { v = new JSONObject(texte(c.getAssets().open("version.json"))).getInt("v"); a = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode; } catch (Exception e) { /* reste à 0 */ }
    integree = v; apk = a;
  }

  /** À appeler avant chaque chargement de la page. */
  synchronized void choisir() {
    pages = null; active = integree;
    int v = p.getInt("v", 0);
    if (v <= integree || v == p.getInt("mauvaise", 0)) return;
    int essais = p.getInt("essais", 0);
    if (essais >= 2) { p.edit().putInt("mauvaise", v).putInt("essais", 0).commit(); return; }
    try {
      pages = lirePaquet(paquet.readFully(), v); active = v;
      p.edit().putInt("essais", essais + 1).commit();
    } catch (Exception e) { pages = null; p.edit().putInt("v", 0).commit(); }
  }

  synchronized void demarre() { if (pages != null) p.edit().putInt("essais", 0).apply(); }
  synchronized int version() { return active; }
  synchronized InputStream ouvrir(String nom) throws IOException {
    if (pages == null) return ctx.getAssets().open(nom);
    byte[] b = pages.get(nom);
    if (b == null) throw new IOException("absent");
    return new ByteArrayInputStream(b);
  }

  String depot() { return p.getString("depot", "wyhnlor/nutrition-seances"); }
  void depot(String d) { p.edit().putString("depot", d).putInt("mauvaise", 0).commit(); }

  /** Résultat : 1 mise à jour prête, 0 déjà à jour, -1 échec, -2 il faut un nouvel APK. */
  int verifier() {
    synchronized (this) { if (enCours || depot().isEmpty()) return 0; enCours = true; }
    try {
      String base = ctx.getString(R.string.base_maj) + depot() + "/main/publication/";
      JSONObject i = new JSONObject(new String(telecharger(base + "version.json?t=" + System.currentTimeMillis() / 60000, 10000), StandardCharsets.UTF_8));
      int v = i.getInt("v");
      if (v <= version() || v == p.getInt("mauvaise", 0)) return 0;
      if (i.optInt("min", 0) > apk) return -2;
      if (v == p.getInt("v", 0)) return 1;
      byte[] b = telecharger(base + "pages-" + v + ".json", MAX);
      StringBuilder h = new StringBuilder();
      for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) h.append(String.format("%02x", x));
      if (!h.toString().equals(i.getString("sha256"))) return -1;
      lirePaquet(b, v);
      FileOutputStream s = paquet.startWrite();
      try { s.write(b); paquet.finishWrite(s); } catch (IOException e) { paquet.failWrite(s); throw e; }
      p.edit().putInt("v", v).putInt("essais", 0).commit();
      return 1;
    } catch (Exception e) { return -1; } finally { synchronized (this) { enCours = false; } }
  }

  private static Map<String, byte[]> lirePaquet(byte[] b, int v) throws Exception {
    JSONObject o = new JSONObject(new String(b, StandardCharsets.UTF_8));
    if (o.getInt("v") != v) throw new IOException("version");
    JSONObject f = o.getJSONObject("fichiers");
    Map<String, byte[]> m = new HashMap<>();
    for (java.util.Iterator<String> k = f.keys(); k.hasNext(); ) { String n = k.next(); m.put(n, f.getString(n).getBytes(StandardCharsets.UTF_8)); }
    if (!m.containsKey("index.html") || !m.containsKey("app.js")) throw new IOException("incomplet");
    return m;
  }

  static byte[] telecharger(String u, int max) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
    c.setConnectTimeout(10000); c.setReadTimeout(20000); c.setUseCaches(false); c.setRequestProperty("User-Agent", "NutritionSeances/1.1 (Android)");
    try (InputStream e = c.getInputStream()) {
      if (c.getResponseCode() != 200) throw new IOException("http");
      return tout(e, max);
    } finally { c.disconnect(); }
  }

  static byte[] tout(InputStream e, int max) throws IOException {
    ByteArrayOutputStream s = new ByteArrayOutputStream();
    byte[] b = new byte[16384];
    for (int n; (n = e.read(b)) > 0; ) { s.write(b, 0, n); if (s.size() > max) throw new IOException("trop gros"); }
    return s.toByteArray();
  }

  private static String texte(InputStream e) throws IOException { try (InputStream x = e) { return new String(tout(x, 10000), StandardCharsets.UTF_8); } }
}