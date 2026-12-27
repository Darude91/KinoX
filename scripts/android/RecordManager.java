package __PKG__;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Opnamen van live tv: de lijst (gepland / bezig / klaar / mislukt) en de wekkers die een geplande opname starten.
 * Het opnemen zelf doet {@link RecordService} (loopt door als de app dicht is).
 *
 * Een item: id, title, url, start/end (epoch-seconden, inclusief marge; end 0 = tot je stopt), ps/pe (programma-begin/-einde,
 * alleen voor weergave en om dubbel plannen te voorkomen), status (planned|recording|done|error|missed), file, size, msg.
 */
public final class RecordManager {
    private static final String PREFS = "kx_rec", KEY = "list";
    static final String ACTION_ALARM = "__PKG__.REC_ALARM";
    private static final Object LOCK = new Object();

    private RecordManager() { }

    // ------------------------------------------------------------------ opslag
    private static SharedPreferences sp(Context c) { return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static JSONArray load(Context c) {
        synchronized (LOCK) {
            try { return new JSONArray(sp(c).getString(KEY, "[]")); } catch (Throwable t) { return new JSONArray(); }
        }
    }

    private static void save(Context c, JSONArray a) {
        synchronized (LOCK) { sp(c).edit().putString(KEY, a.toString()).apply(); }
    }

    static JSONObject get(Context c, String id) {
        if (id == null) return null;
        synchronized (LOCK) {
            JSONArray a = load(c);
            for (int i = 0; i < a.length(); i++) { JSONObject o = a.optJSONObject(i); if (o != null && id.equals(o.optString("id"))) return o; }
        }
        return null;
    }

    /** Zoekt een geplande/lopende opname van dit programma op deze zender (tegen dubbel plannen). */
    static JSONObject find(Context c, String url, long programStart) {
        if (url == null) return null;
        synchronized (LOCK) {
            JSONArray a = load(c);
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o == null || !url.equals(o.optString("url")) || o.optLong("ps", -1) != programStart) continue;
                String s = o.optString("status");
                if ("planned".equals(s) || "recording".equals(s)) return o;
            }
        }
        return null;
    }

    private static void upsert(Context c, JSONObject n) {
        synchronized (LOCK) {
            JSONArray a = load(c), out = new JSONArray();
            boolean done = false;
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o == null) continue;
                if (n.optString("id").equals(o.optString("id"))) { out.put(n); done = true; } else out.put(o);
            }
            if (!done) out.put(n);
            save(c, out);
        }
    }

    static void update(Context c, String id, String status, String file, long size, String msg) {
        synchronized (LOCK) {
            JSONObject o = get(c, id);
            if (o == null) return;
            try {
                if (status != null) o.put("status", status);
                if (file != null) o.put("file", file);
                if (size >= 0) o.put("size", size);
                if (msg != null) o.put("msg", msg);
            } catch (Throwable ignored) { }
            upsert(c, o);
        }
    }

    static void remove(Context c, String id, boolean deleteFile) {
        synchronized (LOCK) {
            JSONObject o = get(c, id);
            cancelAlarm(c, id);
            if (o != null && deleteFile) { try { String f = o.optString("file"); if (!f.isEmpty()) new File(f).delete(); } catch (Throwable ignored) { } }
            JSONArray a = load(c), out = new JSONArray();
            for (int i = 0; i < a.length(); i++) { JSONObject x = a.optJSONObject(i); if (x != null && !id.equals(x.optString("id"))) out.put(x); }
            save(c, out);
        }
    }

    // ------------------------------------------------------------------ plannen
    private static String newId() { return "r" + System.currentTimeMillis() + Integer.toString((int) (Math.random() * 1296), 36); }

    /** Plant een opname. start/end = wanneer de opname begint/eindigt (incl. marge); ps/pe = het programma zelf (0 = onbekend). */
    static JSONObject add(Context c, String title, String url, long start, long end, long ps, long pe) {
        synchronized (LOCK) {
            JSONObject have = find(c, url, ps);
            if (ps > 0 && have != null) return have;
            JSONObject o = new JSONObject();
            try {
                o.put("id", newId()); o.put("title", title == null || title.isEmpty() ? "Opname" : title); o.put("url", url);
                o.put("start", start); o.put("end", end); o.put("ps", ps); o.put("pe", pe);
                o.put("status", "planned"); o.put("file", ""); o.put("size", 0); o.put("msg", ""); o.put("created", System.currentTimeMillis() / 1000);
            } catch (Throwable ignored) { }
            upsert(c, o);
            schedule(c, o);
            return o;
        }
    }

    /** Neemt nu op (tot je stopt, of tot end als dat is opgegeven). */
    static JSONObject startNow(Context c, String title, String url, long end) {
        long now = System.currentTimeMillis() / 1000;
        return add(c, title, url, now, end, 0, 0);      // begintijd = nu: add() start de opname meteen
    }

    private static PendingIntent pending(Context c, String id) {
        Intent i = new Intent(c, RecordReceiver.class).setAction(ACTION_ALARM).setData(Uri.parse("kxrec://" + id)).putExtra("id", id);
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        return PendingIntent.getBroadcast(c.getApplicationContext(), 0, i, fl);
    }

    static boolean canExact(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    static void schedule(Context c, JSONObject o) {
        String id = o.optString("id");
        long start = o.optLong("start") * 1000L, now = System.currentTimeMillis();
        if (start <= now + 2000) { RecordService.begin(c, id); return; }        // begintijd is al geweest (of nu): meteen starten
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pending(c, id);
        try {
            if (Build.VERSION.SDK_INT >= 23 && canExact(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, start, pi);
            else if (Build.VERSION.SDK_INT >= 21) alarmClock(c, am, start, pi);       // zonder toestemming voor exacte alarmen: als wekker (mag ook op de achtergrond een opname starten)
            else am.set(AlarmManager.RTC_WAKEUP, start, pi);
        } catch (SecurityException e) {
            try { if (Build.VERSION.SDK_INT >= 21) alarmClock(c, am, start, pi); else am.set(AlarmManager.RTC_WAKEUP, start, pi); } catch (Throwable ignored) { }
        }
    }

    private static void alarmClock(Context c, AlarmManager am, long at, PendingIntent pi) {
        Intent li = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        PendingIntent show = PendingIntent.getActivity(c.getApplicationContext(), 1, li != null ? li : new Intent(),
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), pi);
    }

    static void cancelAlarm(Context c, String id) {
        try { AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE); if (am != null) am.cancel(pending(c, id)); } catch (Throwable ignored) { }
    }

    /** Na herstart van het toestel (of een app-update): wekkers opnieuw zetten, gemiste opnames markeren. */
    static void rescheduleAll(Context c) {
        long now = System.currentTimeMillis() / 1000;
        JSONArray a = load(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null || !"planned".equals(o.optString("status"))) continue;
            long end = o.optLong("end");
            if (end > 0 && end <= now) update(c, o.optString("id"), "missed", null, -1, "Gemist: het toestel stond uit of de app was niet beschikbaar");
            else schedule(c, o);
        }
    }

    /** Opnames die als \"bezig\" staan maar waar niets meer aan werkt (proces gestopt) netjes afsluiten; verlopen geplande markeren als gemist. */
    static void sweep(Context c) {
        long now = System.currentTimeMillis() / 1000;
        JSONArray a = load(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) continue;
            String id = o.optString("id"), st = o.optString("status");
            if ("recording".equals(st) && !RecordService.isRunning(id)) {
                String f = o.optString("file"); long len = f.isEmpty() ? 0 : new File(f).length();
                if (len > 0) update(c, id, "done", null, len, "Onderbroken (de app werd gestopt)"); else update(c, id, "error", null, 0, "Opname onderbroken");
            } else if ("planned".equals(st) && o.optLong("end") > 0 && o.optLong("end") <= now && !RecordService.isRunning(id)) {
                update(c, id, "missed", null, -1, "Gemist");
            }
        }
    }

    // ------------------------------------------------------------------ bestanden
    static File dir(Context c) {
        File base = c.getExternalFilesDir(Environment.DIRECTORY_MOVIES);
        if (base == null) base = new File(c.getFilesDir(), "opnames");
        File d = new File(base, "KinoX opnames");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    static File newFile(Context c, String title) {
        String safe = (title == null ? "opname" : title).replaceAll("[\\\\/:*?\"<>|]+", " ").replaceAll("\\s+", " ").trim();
        if (safe.isEmpty()) safe = "opname";
        if (safe.length() > 60) safe = safe.substring(0, 60).trim();
        String stamp = new SimpleDateFormat("yyyy-MM-dd HH.mm", Locale.ROOT).format(new Date());
        File d = dir(c), f = new File(d, safe + " " + stamp + ".ts");
        for (int n = 2; f.exists(); n++) f = new File(d, safe + " " + stamp + " (" + n + ").ts");
        return f;
    }

    /** Xtream-live: de directe .ts-stream (zelfde als de speler gebruikt); HLS (.m3u8) blijft HLS. */
    static String directUrl(String u) {
        return u == null ? "" : u.replaceFirst("(?i)^(https?://.+?/live/[^/]+/[^/]+/[^/.?]+)\\.m3u8$", "$1.ts");
    }
}
