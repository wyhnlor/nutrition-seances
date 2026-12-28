package fr.nutritionseances;

import android.content.Context;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Appels à l'API Claude avec la clé de l'utilisateur. La clé reste dans un fichier privé, hors sauvegarde Android :
 * elle n'est jamais donnée aux pages, ni exportée, ni envoyée ailleurs qu'à Anthropic.
 */
final class Claude {
  private static final Pattern CLE = Pattern.compile("sk-ant-(?!admin)[A-Za-z0-9_-]{20,300}");
  private static final int MAX = 2 * 1024 * 1024;
  private final File fichier;
  private final String base;

  Claude(Context c) { fichier = new File(c.getNoBackupFilesDir(), "cle-claude"); base = c.getString(R.string.base_api); }

  static final class Reponse {
    final int code; final String texte;
    Reponse(int c, String t) { code = c; texte = t; }
  }

  boolean aCle() { return fichier.length() > 0; }
  void oter() { fichier.delete(); }

  /** Cherche une clé dans le texte copié, la fait vérifier (demande gratuite), puis la garde. */
  Reponse garder(String texte) {
    Matcher m = CLE.matcher(texte);
    if (!m.find()) return new Reponse(-1, "");
    Reponse r = appel("v1/models?limit=1", null, m.group());
    if (r.code != 200) return r;
    try (FileOutputStream s = new FileOutputStream(fichier)) { s.write(m.group().getBytes(StandardCharsets.UTF_8)); } catch (IOException e) { oter(); return new Reponse(0, ""); }
    return new Reponse(200, "");
  }

  Reponse analyser(String corps) {
    String cle;
    try (InputStream e = new FileInputStream(fichier)) { cle = new String(MiseAJour.tout(e, 1000), StandardCharsets.UTF_8); } catch (IOException e) { return new Reponse(401, ""); }
    return appel("v1/messages", corps.getBytes(StandardCharsets.UTF_8), cle);
  }

  /** Code 0 : pas de réponse. Deux nouveaux essais au plus, et seulement si Claude a répondu qu'il était surchargé. */
  private Reponse appel(String chemin, byte[] corps, String cle) {
    for (int essai = 0; ; essai++) {
      HttpURLConnection c = null;
      try {
        c = (HttpURLConnection) new URL(base + chemin).openConnection();
        c.setInstanceFollowRedirects(false); c.setUseCaches(false); c.setConnectTimeout(15000); c.setReadTimeout(120000);
        c.setRequestProperty("x-api-key", cle);
        c.setRequestProperty("anthropic-version", "2026-10-21");
        c.setRequestProperty("User-Agent", "NutritionSeances (Android)");
        if (corps != null) {
          c.setRequestProperty("content-type", "application/json");
          c.setDoOutput(true); c.setFixedLengthStreamingMode(corps.length);
          try (OutputStream s = c.getOutputStream()) { s.write(corps); }
        }
        int code = c.getResponseCode();
        InputStream e = code < 400 ? c.getInputStream() : c.getErrorStream();
        String t = e == null ? "" : new String(MiseAJour.tout(e, MAX), StandardCharsets.UTF_8);
        String avis = c.getHeaderField("x-should-retry");
        boolean encore = avis != null ? "true".equals(avis) : code == 408 || code == 409 || code == 429 || code >= 500;
        long attente = c.getHeaderFieldLong("retry-after", essai + 1);
        if (!encore || essai >= 2 || attente > 10) return new Reponse(code, t);
        Thread.sleep(Math.max(1, attente) * 1000);
      } catch (IOException e) { return new Reponse(0, ""); }
      catch (InterruptedException e) { return new Reponse(0, ""); }
      finally { if (c != null) c.disconnect(); }
    }
  }
}
