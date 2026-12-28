package fr.nutritionseances;

import android.content.Context;
import android.util.AtomicFile;
import android.util.Base64;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Photos de plats envoyées au PC de l'utilisateur (relais/relais.js), par la boîte aux lettres ntfy.sh.
 * Tout est chiffré avec le code partagé : ntfy ne voit ni les photos ni les réponses.
 * Une photo sans réponse reste dans le téléphone et repart quand la boîte l'a oubliée (3 h).
 */
final class Relais {
  private static final long HEURE = 3600000L;
  private final File fCode, dossier;
  private final String base;
  private final Runnable avis; // la page doit relire attentes()
  private byte[] cle;
  private volatile boolean visible;
  private Thread veille;
  private volatile HttpURLConnection flux; // liaison ouverte par la veille
  private volatile long signe; // dernier signe de vie de cette liaison

  Relais(Context c, Runnable avis) {
    fCode = new File(c.getNoBackupFilesDir(), "relais-cle");
    dossier = new File(c.getNoBackupFilesDir(), "photos");
    dossier.mkdirs();
    base = c.getString(R.string.base_relais);
    this.avis = avis;
    try { byte[] b = new AtomicFile(fCode).readFully(); if (b.length == 32) cle = b; } catch (IOException e) { /* pas encore relié */ }
  }

  boolean relie() { return cle != null; }
  synchronized void delier() { cle = null; couper(); fCode.delete(); File[] l = dossier.listFiles(); if (l != null) for (File f : l) f.delete(); }

  /** Essaie le code : 1 le PC a répondu, 0 pas de réponse, -1 code mal écrit, -2 pas de connexion. */
  int relier(String code) {
    String c = code.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
    if (!c.matches("[A-HJKMNP-Z2-9]{16}")) return -1;
    HttpURLConnection h = null;
    try {
      byte[] k = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(new PBEKeySpec(c.toCharArray(), "nutrition-seances".getBytes(StandardCharsets.UTF_8), 200000, 256)).getEncoded();
      String id = "e" + System.currentTimeMillis();
      long debut = System.currentTimeMillis();
      poster(k, new JSONObject().put("id", id).put("essai", true).put("t", debut));
      while (System.currentTimeMillis() - debut < 20000) {
        h = ouvrir(boite(k, "reponse") + "/json?poll=1&since=2m");
        try (BufferedReader r = lecteur(h)) { for (String l; (l = r.readLine()) != null; ) { JSONObject o = lire(k, l); if (o != null && id.equals(o.optString("id"))) { garder(k); return 1; } } }
        h.disconnect();
        Thread.sleep(2000);
      }
      return 0;
    } catch (IOException e) { return -2; } catch (Exception e) { return -2; } finally { if (h != null) h.disconnect(); }
  }
  private synchronized void garder(byte[] k) throws IOException { ecrire(fCode, k); cle = k; couper(); }
  /** Ferme la liaison : la veille en ouvre une autre. */
  private void couper() { HttpURLConnection h = flux; if (h != null) new Thread(h::disconnect).start(); }

  /* ---------- Photos en attente ---------- */
  private File fichier(String id) { return new File(dossier, id + ".json"); }
  private synchronized JSONObject photo(File f) { try { return new JSONObject(new String(new AtomicFile(f).readFully(), StandardCharsets.UTF_8)); } catch (IOException | JSONException e) { return null; } }
  private static void ecrire(File f, byte[] b) throws IOException { AtomicFile a = new AtomicFile(f); FileOutputStream s = a.startWrite(); try { s.write(b); a.finishWrite(s); } catch (IOException e) { a.failWrite(s); throw e; } }
  private synchronized List<JSONObject> photos() {
    List<JSONObject> l = new ArrayList<>(); File[] t = dossier.listFiles();
    if (t != null) for (File f : t) if (f.getName().endsWith(".json")) { JSONObject o = photo(f); if (o == null) f.delete(); else l.add(o); }
    l.sort((a, b) -> Long.compare(a.optLong("t"), b.optLong("t")));
    return l;
  }
  private synchronized void changer(String id, Object... kv) {
    if (!fichier(id).exists()) return;
    JSONObject o = photo(fichier(id)); if (o == null) return;
    try { for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); ecrire(fichier(id), o.toString().getBytes(StandardCharsets.UTF_8)); } catch (IOException | JSONException e) { /* repris au tour suivant */ }
  }
  private static boolean attend(JSONObject o) { return !o.has("txt") && !o.has("err"); }

  /** Liste pour la page, sans les images : {id, d, r, nom, envoye, vu, txt, err, detail}. */
  String attentes() {
    JSONArray a = new JSONArray();
    for (JSONObject o : photos()) { o.remove("image"); o.remove("texte"); a.put(o); }
    return a.toString();
  }
  /** o : {id, d (jour), r (repas), nom, texte, image}. */
  boolean envoyer(String json) {
    try {
      JSONObject o = new JSONObject(json); String id = o.getString("id");
      if (cle == null || !id.matches("[a-z0-9]{1,40}") || photos().size() >= 12) return false;
      synchronized (this) { ecrire(fichier(id), o.put("t", System.currentTimeMillis()).toString().getBytes(StandardCharsets.UTF_8)); }
    } catch (IOException | JSONException e) { return false; }
    new Thread(this::expedier).start(); veiller();
    return true;
  }
  synchronized void oublier(String id) { if (id.matches("[a-z0-9]{1,40}")) fichier(id).delete(); }
  void relancer(String id) {
    if (!id.matches("[a-z0-9]{1,40}")) return;
    synchronized (this) { JSONObject o = photo(fichier(id)); if (o == null) return; for (String k : new String[] { "err", "detail", "envoye", "vu" }) o.remove(k); try { ecrire(fichier(id), o.toString().getBytes(StandardCharsets.UTF_8)); } catch (IOException e) { return; } }
    new Thread(this::expedier).start(); veiller();
  }

  void visible(boolean v) { visible = v; if (v) veiller(); }
  private synchronized void veiller() {
    if (cle == null || !visible) return;
    if (veille != null) { if (System.currentTimeMillis() - signe > 50000) couper(); return; } // ntfy fait signe toutes les 45 s
    veille = new Thread(this::boucle); veille.start();
  }

  private final Object envoi = new Object();
  /** Envoie ce qui ne l'est pas encore, ou que la boîte a oublié. */
  private boolean expedier() {
    synchronized (envoi) {
      byte[] k = cle; if (k == null) return false;
      boolean ok = true;
      for (JSONObject o : photos()) {
        long e = o.optLong("envoye"), n = System.currentTimeMillis();
        if (!attend(o) || (e > 0 && n - e < 3 * HEURE)) continue;
        try {
          poster(k, new JSONObject().put("id", o.getString("id")).put("t", n).put("texte", o.getString("texte")).put("image", o.getString("image")));
          changer(o.getString("id"), "envoye", n); avis.run();
        } catch (Exception x) { ok = false; }
      }
      return ok;
    }
  }

  private void boucle() {
    int rates = 0;
    while (true) {
      long depuis = Long.MAX_VALUE;
      for (JSONObject o : photos()) if (attend(o)) depuis = Math.min(depuis, o.optLong("t"));
      byte[] k = cle;
      synchronized (this) { if (depuis == Long.MAX_VALUE || !visible || k == null) { veille = null; return; } }
      expedier();
      HttpURLConnection h = null;
      try {
        signe = System.currentTimeMillis();
        flux = h = ouvrir(boite(k, "reponse") + "/json?since=" + Math.max(depuis, System.currentTimeMillis() - 12 * HEURE) / 1000);
        try (BufferedReader r = lecteur(h)) {
          for (String l; visible && cle == k && (l = r.readLine()) != null; ) {
            rates = 0; signe = System.currentTimeMillis();
            JSONObject o = lire(k, l);
            if (o != null) recevoir(o);
            boolean encore = false, aEnvoyer = false;
            for (JSONObject p : photos()) if (attend(p)) { encore = true; aEnvoyer |= p.optLong("envoye") == 0 || System.currentTimeMillis() - p.optLong("envoye") > 3 * HEURE; }
            if (!encore) break;
            if (aEnvoyer) expedier();
          }
        }
      } catch (Exception e) { rates++; } finally { flux = null; if (h != null) h.disconnect(); }
      if (rates > 0) try { Thread.sleep(Math.min(30000, 3000L * rates)); } catch (InterruptedException e) { /* on continue */ }
    }
  }
  private void recevoir(JSONObject o) {
    String id = o.optString("id"); if (!id.matches("[a-z0-9]{1,40}")) return;
    JSONObject p; synchronized (this) { p = fichier(id).exists() ? photo(fichier(id)) : null; }
    if (p == null || !attend(p)) return;
    if (o.has("txt")) changer(id, "txt", o.optString("txt"), "image", "");
    // Une erreur d'avant un nouvel essai est relue avec les anciennes lettres : elle ne compte plus.
    else if (o.has("err")) { if (o.optLong("recu") < p.optLong("envoye") / 1000 - 5) return; changer(id, "err", o.optString("err"), "detail", o.optString("detail")); }
    else if (o.optBoolean("vu") && !p.optBoolean("vu")) changer(id, "vu", true); else return;
    avis.run();
  }

  /* ---------- Boîte aux lettres et chiffrement (le même calcul est dans relais.js) ---------- */
  private static String boite(byte[] k, String n) throws Exception {
    Mac m = Mac.getInstance("HmacSHA256"); m.init(new SecretKeySpec(k, "HmacSHA256"));
    StringBuilder s = new StringBuilder("ns");
    byte[] b = m.doFinal(n.getBytes(StandardCharsets.UTF_8));
    for (int i = 0; i < 20; i++) s.append(String.format("%02x", b[i]));
    return s.toString();
  }
  private HttpURLConnection ouvrir(String chemin) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(base + chemin).openConnection();
    c.setInstanceFollowRedirects(false); c.setUseCaches(false); c.setConnectTimeout(15000); c.setReadTimeout(100000); c.setRequestProperty("User-Agent", "NutritionSeances (Android)");
    return c;
  }
  private static BufferedReader lecteur(HttpURLConnection h) throws IOException { if (h.getResponseCode() != 200) throw new IOException("http"); return new BufferedReader(new InputStreamReader(h.getInputStream(), StandardCharsets.UTF_8)); }
  private void poster(byte[] k, JSONObject o) throws Exception {
    byte[] iv = new byte[12]; new SecureRandom().nextBytes(iv);
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(k, "AES"), new GCMParameterSpec(128, iv)); c.updateAAD("demande".getBytes(StandardCharsets.UTF_8));
    byte[] b = c.doFinal(o.toString().getBytes(StandardCharsets.UTF_8));
    HttpURLConnection h = ouvrir(boite(k, "demande"));
    try {
      h.setRequestMethod("PUT"); h.setDoOutput(true); h.setFixedLengthStreamingMode(12 + b.length);
      h.setRequestProperty("Filename", "p.bin"); h.setRequestProperty("Firebase", "no");
      try (OutputStream s = h.getOutputStream()) { s.write(iv); s.write(b); }
      if (h.getResponseCode() != 200) throw new IOException("http " + h.getResponseCode());
    } finally { h.disconnect(); }
  }
  private static JSONObject lire(byte[] k, String ligne) {
    try {
      JSONObject m = new JSONObject(ligne);
      if (!"message".equals(m.optString("event"))) return null;
      byte[] b = Base64.decode(m.getString("message"), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(k, "AES"), new GCMParameterSpec(128, b, 0, 12)); c.updateAAD("reponse".getBytes(StandardCharsets.UTF_8));
      return new JSONObject(new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8)).put("recu", m.optLong("time"));
    } catch (Exception e) { return null; }
  }
}
