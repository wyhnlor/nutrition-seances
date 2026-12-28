package fr.nutritionseances;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.util.AtomicFile;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Affiche l'appli (dossier assets) et garde ses données dans un fichier privé. Réseau : Open Food Facts, mises à jour, et photos chiffrées vers le PC (Relais). */
public class Principale extends Activity {
  private static final String HOTE = "appli.nutrition.invalid";
  private static final int EXPORT = 1, IMPORT = 2, CAMERA = 3, GALERIE = 4, NOTES = 5;
  private static final int MAX_IMPORT = 50 * 1024 * 1024;
  private WebView vue;
  private String aExporter;
  private ValueCallback<Uri[]> imageDemandee;
  private MiseAJour maj;
  private Relais relais;
  private PermissionRequest demandeCamera;
  private long derniereVerif;

  @Override protected void onCreate(Bundle etat) {
    super.onCreate(etat);
    maj = new MiseAJour(this);
    relais = new Relais(this, () -> runOnUiThread(() -> { if (!isDestroyed()) vue.evaluateJavascript("window.appli && window.appli.relais && window.appli.relais()", null); }));
    maj.choisir();
    WebView.setWebContentsDebuggingEnabled(getResources().getBoolean(R.bool.essai));
    vue = new WebView(this);
    vue.setBackgroundColor(getColor(R.color.vert));
    vue.getSettings().setJavaScriptEnabled(true);
    vue.getSettings().setUserAgentString("NutritionSeances/1.1 (Android)");
    vue.getSettings().setMediaPlaybackRequiresUserGesture(false);
    vue.getSettings().setAllowFileAccess(false);
    vue.getSettings().setAllowContentAccess(false);
    vue.addJavascriptInterface(new Pont(), "Natif");
    vue.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        String chemin = r.getUrl().getPath();
        if ("world.openfoodfacts.org".equals(r.getUrl().getHost()) && "https".equals(r.getUrl().getScheme())) return null; // laisse passer
        if ("search.openfoodfacts.org".equals(r.getUrl().getHost()) && "https".equals(r.getUrl().getScheme())) {
          // Ce service n'autorise pas la lecture depuis une page : l'appli fait la demande elle-même.
          try {
            return new WebResourceResponse("application/json", "utf-8", 200, "OK", java.util.Collections.singletonMap("Access-Control-Allow-Origin", "https://" + HOTE), new ByteArrayInputStream(MiseAJour.telecharger(r.getUrl().toString(), 5 * 1024 * 1024)));
          } catch (IOException e) { /* erreur ci-dessous */ }
        }
        if (HOTE.equals(r.getUrl().getHost()) && chemin != null && chemin.matches("/[a-z]+\\.(html|css|js|json)")) {
          try { return new WebResourceResponse(type(chemin), "utf-8", maj.ouvrir(chemin.substring(1))); } catch (IOException e) { /* 404 ci-dessous */ }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Absent", null, new ByteArrayInputStream(new byte[0]));
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOTE.equals(r.getUrl().getHost()); }
    });
    vue.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(PermissionRequest d) {
        boolean video = d.getResources().length == 1 && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(d.getResources()[0]);
        if (!video || !HOTE.equals(d.getOrigin().getHost())) { d.deny(); return; }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { d.grant(d.getResources()); return; }
        demandeCamera = d;
        requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA);
      }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> r, FileChooserParams p) {
        if (imageDemandee != null) imageDemandee.onReceiveValue(null);
        imageDemandee = r;
        try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), GALERIE); return true; }
        catch (ActivityNotFoundException e) { imageDemandee = null; return false; }
      }
      @Override public void onPermissionRequestCanceled(PermissionRequest d) { if (d == demandeCamera) demandeCamera = null; }
    });
    setContentView(vue);
    vue.loadUrl("https://" + HOTE + "/index.html");
  }

  @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
    if (code == NOTES) { if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) Minuteur.decompte(this); else message("Sans les notifications, le repos ne peut pas sonner."); return; }
    if (code != CAMERA || demandeCamera == null) return;
    if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) demandeCamera.grant(demandeCamera.getResources()); else demandeCamera.deny();
    demandeCamera = null;
  }

  @Override protected void onResume() {
    super.onResume();
    relais.visible(true);
    if (System.currentTimeMillis() - derniereVerif > 5 * 60000) verifier(false);
  }

  @Override protected void onPause() { relais.visible(false); super.onPause(); }

  private void verifier(boolean dire) {
    derniereVerif = System.currentTimeMillis();
    new Thread(() -> {
      int r = maj.verifier();
      runOnUiThread(() -> {
        if (isDestroyed()) return;
        if (r == 1) vue.evaluateJavascript("window.appli && window.appli.majPrete && window.appli.majPrete()", null);
        else if (r == -2) message("Une nouvelle version demande de réinstaller l'APK.");
        else if (dire) message(r == 0 ? "L'appli est à jour." : "Dépôt introuvable ou connexion coupée.");
      });
    }).start();
  }

  private static String type(String c) {
    return c.endsWith(".html") ? "text/html" : c.endsWith(".css") ? "text/css" : c.endsWith(".js") ? "text/javascript" : "application/json";
  }

  @Override public void onBackPressed() {
    vue.evaluateJavascript("!!(window.appli && window.appli.retour())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
  }

  @Override protected void onDestroy() { vue.destroy(); super.onDestroy(); }

  private void message(String t) { vue.evaluateJavascript("window.appli && window.appli.message(" + JSONObject.quote(t) + ")", null); }

  @Override protected void onActivityResult(int code, int resultat, Intent d) {
    if (code == GALERIE) {
      if (imageDemandee != null) imageDemandee.onReceiveValue(resultat == RESULT_OK && d != null && d.getData() != null ? new Uri[] { d.getData() } : null);
      imageDemandee = null;
      return;
    }
    if (resultat != RESULT_OK || d == null || d.getData() == null) { aExporter = null; return; }
    Uri u = d.getData();
    if (code == EXPORT) {
      if (aExporter == null) { message("L'export a été interrompu, recommence."); return; }
      try (OutputStream s = getContentResolver().openOutputStream(u, "wt")) {
        s.write(aExporter.getBytes(StandardCharsets.UTF_8));
        message("Sauvegarde exportée");
      } catch (Exception e) { message("L'export n'a pas marché."); }
      aExporter = null;
    } else if (code == IMPORT) {
      try (InputStream e = getContentResolver().openInputStream(u)) {
        String t = new String(MiseAJour.tout(e, MAX_IMPORT), StandardCharsets.UTF_8);
        vue.evaluateJavascript("window.appli.recu(" + JSONObject.quote(t) + ")", null);
      } catch (Exception e) { message("Ce fichier n'a pas pu être lu."); }
    }
  }

  private final class Pont {
    private final AtomicFile fichier = new AtomicFile(new File(getFilesDir(), "donnees.json"));

    @JavascriptInterface public synchronized String lire() {
      if (!fichier.getBaseFile().exists() && !new File(fichier.getBaseFile().getPath() + ".bak").exists()) return "";
      try { return new String(fichier.readFully(), StandardCharsets.UTF_8); } catch (IOException e) { return "illisible"; }
    }

    @JavascriptInterface public synchronized boolean ecrire(String t) {
      FileOutputStream s = null;
      try { s = fichier.startWrite(); s.write(t.getBytes(StandardCharsets.UTF_8)); fichier.finishWrite(s); return true; }
      catch (IOException e) { if (s != null) fichier.failWrite(s); return false; }
    }

    @JavascriptInterface public void exporter(String nom, String t) {
      runOnUiThread(() -> { aExporter = t; ouvrir(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, nom), EXPORT); });
    }

    @JavascriptInterface public void pret() { maj.demarre(); }
    @JavascriptInterface public String version() { return String.valueOf(maj.version()); }
    @JavascriptInterface public String lireDepot() { return maj.depot(); }
    @JavascriptInterface public boolean depot(String d) {
      if (!d.isEmpty() && !d.matches(MiseAJour.DEPOT)) return false;
      maj.depot(d);
      if (!d.isEmpty()) runOnUiThread(() -> verifier(true));
      return true;
    }
    @JavascriptInterface public void appliquer() { runOnUiThread(() -> { maj.choisir(); vue.clearCache(true); vue.reload(); }); }

    /** Ouvre l'appli Claude avec la photo et la demande. La demande est aussi copiée, au cas où Claude ne la reprendrait pas. */
    @JavascriptInterface public void partager(String jpeg, String texte) {
      runOnUiThread(() -> {
        try (FileOutputStream s = new FileOutputStream(PhotoPartagee.fichier(Principale.this))) { s.write(Base64.decode(jpeg, Base64.DEFAULT)); }
        catch (IOException | IllegalArgumentException e) { message("La photo n'a pas pu être préparée."); return; }
        presse().setPrimaryClip(ClipData.newPlainText("Demande", texte));
        Intent i = new Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, PhotoPartagee.ADRESSE).putExtra(Intent.EXTRA_TEXT, texte).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri("", PhotoPartagee.ADRESSE));
        try { startActivity(new Intent(i).setPackage("com.anthropic.claude")); }
        catch (ActivityNotFoundException | SecurityException e) { startActivity(Intent.createChooser(i, "Envoyer à Claude")); }
      });
    }
    @JavascriptInterface public void coller() { runOnUiThread(() -> vue.evaluateJavascript("window.appli.colle(" + JSONObject.quote(copie()) + ")", null)); }
    private String copie() {
      ClipData c = presse().getPrimaryClip();
      CharSequence t = c == null || c.getItemCount() == 0 ? "" : c.getItemAt(0).coerceToText(Principale.this);
      return t == null ? "" : t.length() > 20000 ? t.toString().substring(0, 20000) : t.toString();
    }

    /** Repos : sonne à « fin » (millisecondes), appli ouverte ou non. */
    @JavascriptInterface public void repos(double fin, String texte) {
      Minuteur.lancer(Principale.this, (long) fin, texte);
      if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) runOnUiThread(() -> requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, NOTES));
    }
    @JavascriptInterface public void reposStop() { Minuteur.arreter(Principale.this); }
    @JavascriptInterface public double finRepos() { return Minuteur.fin(Principale.this); }
    /** Minuteur de l'appli Horloge du téléphone, lancé sans quitter la séance. */
    @JavascriptInterface public void minuteurTel(int secondes, String nom) {
      runOnUiThread(() -> {
        try { startActivity(new Intent(android.provider.AlarmClock.ACTION_SET_TIMER).putExtra(android.provider.AlarmClock.EXTRA_LENGTH, secondes).putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, nom).putExtra(android.provider.AlarmClock.EXTRA_SKIP_UI, true)); message("Minuteur du téléphone lancé"); }
        catch (ActivityNotFoundException | SecurityException e) { message("Ce téléphone n'accepte pas de lancer son minuteur."); }
      });
    }

    @JavascriptInterface public boolean relie() { return relais.relie(); }
    @JavascriptInterface public void delier() { relais.delier(); }
    @JavascriptInterface public void relier(String code) {
      new Thread(() -> { int r = relais.relier(code); runOnUiThread(() -> { if (!isDestroyed()) vue.evaluateJavascript("window.appli.relie(" + r + ")", null); }); }).start();
    }
    @JavascriptInterface public boolean envoyer(String photo) { return relais.envoyer(photo); }
    @JavascriptInterface public String attentes() { return relais.attentes(); }
    @JavascriptInterface public void oublier(String id) { relais.oublier(id); }
    @JavascriptInterface public void relancer(String id) { relais.relancer(id); }
    private ClipboardManager presse() { return (ClipboardManager) getSystemService(CLIPBOARD_SERVICE); }

    @JavascriptInterface public void importer() {
      runOnUiThread(() -> ouvrir(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), IMPORT));
    }

    private void ouvrir(Intent i, int code) {
      try { startActivityForResult(i, code); } catch (ActivityNotFoundException e) { message("Aucun gestionnaire de fichiers sur ce téléphone."); }
    }
  }
}