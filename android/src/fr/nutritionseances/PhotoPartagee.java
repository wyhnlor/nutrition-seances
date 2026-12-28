package fr.nutritionseances;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Donne à l'appli choisie, en lecture seule, la photo du plat que l'utilisateur lui envoie. Rien d'autre n'est accessible. */
public class PhotoPartagee extends ContentProvider {
  static final Uri ADRESSE = Uri.parse("content://fr.nutritionseances.photo/plat.jpg");
  static File fichier(Context c) { return new File(c.getCacheDir(), "plat.jpg"); }

  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri u) { return "image/jpeg"; }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
    if (!"/plat.jpg".equals(u.getPath()) || !"r".equals(mode)) throw new FileNotFoundException();
    return ParcelFileDescriptor.open(fichier(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
  }
  @Override public Cursor query(Uri u, String[] p, String s, String[] a, String t) {
    MatrixCursor c = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
    c.addRow(new Object[] { "plat.jpg", fichier(getContext()).length() });
    return c;
  }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String s, String[] a) { return 0; }
  @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
