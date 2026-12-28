package fr.nutritionseances;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;

/** Repos entre deux séries : décompte en notification, puis sonnerie, même si l'appli est fermée. */
public class Minuteur extends BroadcastReceiver {
  private static final String SONNE = "sonne", PLUS = "plus", STOP = "stop", COURS = "repos-cours", FINI = "repos-fini";
  private static final int NOTE = 7;

  private static SharedPreferences memoire(Context c) { return c.getSharedPreferences("minuteur", Context.MODE_PRIVATE); }
  /** Heure de fin en millisecondes, 0 si le repos a été arrêté. */
  static long fin(Context c) { return memoire(c).getLong("fin", 0); }

  static void lancer(Context c, long fin, String texte) {
    SharedPreferences.Editor e = memoire(c).edit().putLong("fin", fin);
    if (!texte.isEmpty()) e.putString("texte", texte);
    e.commit();
    AlarmManager a = c.getSystemService(AlarmManager.class);
    if (Build.VERSION.SDK_INT < 31 || a.canScheduleExactAlarms()) a.setAlarmClock(new AlarmManager.AlarmClockInfo(fin, ouvrir(c)), action(c, SONNE));
    else a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fin, action(c, SONNE));
    decompte(c);
  }

  static void arreter(Context c) {
    memoire(c).edit().putLong("fin", 0).putString("texte", "").commit();
    c.getSystemService(AlarmManager.class).cancel(action(c, SONNE));
    c.getSystemService(NotificationManager.class).cancel(NOTE);
  }

  static void decompte(Context c) {
    long fin = fin(c);
    if (fin <= System.currentTimeMillis()) return;
    note(c, base(c, COURS, "Repos").setWhen(fin).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true).setOngoing(true).setOnlyAlertOnce(true).setTimeoutAfter(fin - System.currentTimeMillis() + 60000)
      .addAction(bouton(c, "+30 s", PLUS)).addAction(bouton(c, "Arrêter", STOP)));
  }

  @Override public void onReceive(Context c, Intent i) {
    String a = i.getAction(); long fin = fin(c);
    if (STOP.equals(a)) arreter(c);
    else if (PLUS.equals(a)) lancer(c, Math.max(fin, System.currentTimeMillis()) + 30000, "");
    else if (SONNE.equals(a) && fin > 0) {
      // Ancienne alarme, alors que le repos a été prolongé entre-temps
      if (fin > System.currentTimeMillis() + 2000) return;
      c.getSystemService(NotificationManager.class).cancel(NOTE);
      note(c, base(c, FINI, "Repos terminé, à toi !").setCategory(Notification.CATEGORY_ALARM).setAutoCancel(true).setTimeoutAfter(20000)
        .addAction(bouton(c, "+30 s", PLUS)).addAction(bouton(c, "Arrêter", STOP)));
    }
  }

  private static void note(Context c, Notification.Builder b) { c.getSystemService(NotificationManager.class).notify(NOTE, b.build()); }
  private static Notification.Builder base(Context c, String canal, String titre) {
    NotificationManager n = c.getSystemService(NotificationManager.class);
    NotificationChannel cours = new NotificationChannel(COURS, "Repos en cours", NotificationManager.IMPORTANCE_LOW), fini = new NotificationChannel(FINI, "Fin du repos (sonnerie)", NotificationManager.IMPORTANCE_HIGH);
    fini.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    fini.enableVibration(true); fini.setVibrationPattern(new long[] { 0, 500, 250, 500, 250, 500 });
    n.createNotificationChannel(cours); n.createNotificationChannel(fini);
    return new Notification.Builder(c, canal).setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setColor(c.getColor(R.color.vert)).setContentTitle(titre).setContentText(memoire(c).getString("texte", "")).setContentIntent(ouvrir(c)).setVisibility(Notification.VISIBILITY_PUBLIC);
  }
  private static Notification.Action bouton(Context c, String t, String a) { return new Notification.Action.Builder(null, t, action(c, a)).build(); }
  private static PendingIntent action(Context c, String a) { return PendingIntent.getBroadcast(c, 0, new Intent(c, Minuteur.class).setAction(a), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
  private static PendingIntent ouvrir(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, Principale.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
}
