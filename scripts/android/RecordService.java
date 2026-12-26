package __PKG__;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Neemt live streams op in een voorgrond-service (met melding), ook als Kino-X zelf dicht is.
 * Direct (.ts) en HLS (.m3u8, zonder versleuteling) worden naar één .ts-bestand geschreven.
 * Valt de verbinding weg dan wordt opnieuw verbonden tot het einde van de opname.
 */
public class RecordService extends Service {
    static final String EXTRA_ID = "id", ACTION_STOP_ALL = "__PKG__.REC_STOP_ALL";
    private static final String CHANNEL = "kx_rec", UA = "Kino-X";
    private static final long MAX_OPEN_MS = 6L * 3600 * 1000;           // zonder einde: nooit langer dan 6 uur
    private static final Map<String, Worker> RUN = new ConcurrentHashMap<>();
    private static volatile RecordService inst;
    private final Handler main = new Handler(Looper.getMainLooper());

    static boolean isRunning(String id) { return id != null && RUN.containsKey(id); }

    static void begin(Context c, String id) {
        if (id == null || RUN.containsKey(id)) return;
        Intent i = new Intent(c.getApplicationContext(), RecordService.class).putExtra(EXTRA_ID, id);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.getApplicationContext().startForegroundService(i); else c.getApplicationContext().startService(i);
        } catch (Throwable t) {
            RecordManager.update(c, id, "error", null, -1, "Opname kon niet starten: " + t.getMessage());
        }
    }

    static void stop(String id) { Worker w = id == null ? null : RUN.get(id); if (w != null) w.stopNow(); }

    static void stopAll() { for (Worker w : RUN.values()) w.stopNow(); }

    // ------------------------------------------------------------------ service
    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() { super.onCreate(); inst = this; }

    @Override public void onDestroy() { if (inst == this) inst = null; super.onDestroy(); }

    @Override
    public int onStartCommand(Intent in, int flags, int startId) {
        goForeground();
        String id = in == null ? null : in.getStringExtra(EXTRA_ID);
        if (id != null && !RUN.containsKey(id)) {
            JSONObject o = RecordManager.get(this, id);
            if (o != null && ("planned".equals(o.optString("status")) || "recording".equals(o.optString("status")))) {
                Worker w = new Worker(getApplicationContext(), o);
                RUN.put(id, w);
                w.start();
            }
        }
        refreshNote();
        if (RUN.isEmpty()) { stopForeground(true); stopSelf(); }
        return START_NOT_STICKY;
    }

    /** Android 15 stopt een dataSync-service na een tijdje: dan netjes afsluiten (wat er is blijft bewaard). */
    public void onTimeout(int startId, int fgsType) { stopAll(); }

    private void goForeground() {
        Notification n = note("Opname voorbereiden…");
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(4711, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(4711, n);
        } catch (Throwable t) { try { startForeground(4711, n); } catch (Throwable ignored) { } }
    }

    private Notification note(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Opnames", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Toont dat Kino-X een zender opneemt");
            nm.createNotificationChannel(ch);
        }
        Intent stop = new Intent(this, RecordReceiver.class).setAction(ACTION_STOP_ALL).setData(Uri.parse("kxrec://stop"));
        PendingIntent sp = PendingIntent.getBroadcast(this, 1, stop, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.presence_video_busy).setContentTitle("Kino-X neemt op").setContentText(text).setOngoing(true)
         .addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel), "Stoppen", sp).build());
        return b.build();
    }

    private void refreshNote() {
        if (RUN.isEmpty()) return;
        StringBuilder sb = new StringBuilder();
        for (Worker w : RUN.values()) { if (sb.length() > 0) sb.append(", "); sb.append(w.title); }
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(4711, note(sb.toString()));
        } catch (Throwable ignored) { }
    }

    private void workerEnded(String id) {
        RUN.remove(id);
        main.post(() -> {
            if (RUN.isEmpty()) { stopForeground(true); stopSelf(); } else refreshNote();
        });
    }

    // ------------------------------------------------------------------ opnemen
    private final class Worker extends Thread {
        final Context c; final String id, title, url; final long end;
        volatile boolean stop; volatile HttpURLConnection conn;
        File file; FileOutputStream out; long got;
        long t0;

        Worker(Context c, JSONObject o) {
            super("kx-rec-" + o.optString("id"));
            this.c = c; this.id = o.optString("id"); this.title = o.optString("title", "Opname"); this.url = o.optString("url");
            this.end = o.optLong("end");
        }

        void stopNow() { stop = true; HttpURLConnection h = conn; if (h != null) { try { h.disconnect(); } catch (Throwable ignored) { } } }

        boolean timeUp() {
            long now = System.currentTimeMillis();
            if (end > 0) return now >= end * 1000L;
            return now - t0 >= MAX_OPEN_MS;
        }

        boolean over() { return stop || timeUp(); }

        @Override public void run() {
            t0 = System.currentTimeMillis();
            String msg = "";
            PowerManager.WakeLock wl = null;
            try {
                PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
                if (pm != null) { wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kinox:rec"); wl.acquire(7L * 3600 * 1000); }
            } catch (Throwable ignored) { wl = null; }
            try {
                file = RecordManager.newFile(c, title);
                out = new FileOutputStream(file, true);
                RecordManager.update(c, id, "recording", file.getAbsolutePath(), 0, "");
                String target = RecordManager.directUrl(url);
                boolean hls = target.matches("(?i)^[^?#]*\\.m3u8([?#].*)?$");
                int fails = 0;
                while (!over()) {
                    long before = got;
                    try {
                        if (hls) copyHls(target); else copyDirect(target);
                    } catch (Throwable e) {
                        if (over()) break;
                        msg = e.getMessage() == null ? e.toString() : e.getMessage();
                        if (e instanceof UnsupportedOperationException) break;     // versleuteld / fMP4: opnieuw proberen heeft geen zin
                    }
                    if (over()) break;
                    if (got > before) { fails = 0; msg = ""; } else if (++fails >= 6) break;
                    sleepMs(got > before ? 1500 : 4000);
                }
            } catch (Throwable e) {
                msg = e.getMessage() == null ? e.toString() : e.getMessage();
            } finally {
                try { if (wl != null && wl.isHeld()) wl.release(); } catch (Throwable ignored) { }
                try { if (out != null) out.close(); } catch (Throwable ignored) { }
                long len = file == null ? 0 : file.length();
                if (len > 0) RecordManager.update(c, id, "done", null, len, got > 0 && !msg.isEmpty() ? "Gedeeltelijk: " + msg : "");
                else { if (file != null) { try { file.delete(); } catch (Throwable ignored) { } } RecordManager.update(c, id, "error", "", 0, msg.isEmpty() ? "Geen beeld ontvangen" : msg); }
                workerEnded(id);
            }
        }

        private void sleepMs(long ms) {
            for (long t = 0; t < ms && !over(); t += 250) { try { Thread.sleep(250); } catch (InterruptedException e) { return; } }
        }

        private HttpURLConnection open(String u) throws IOException {
            HttpURLConnection h = (HttpURLConnection) new URL(u).openConnection();
            h.setConnectTimeout(15000); h.setReadTimeout(20000);
            h.setRequestProperty("User-Agent", UA);
            h.setInstanceFollowRedirects(true);
            conn = h;
            int code = h.getResponseCode();
            if (code >= 400) { h.disconnect(); throw new IOException("HTTP " + code + (code == 403 || code == 401 || code == 458 || code == 509 ? " (te veel verbindingen of geen toegang?)" : "")); }
            return h;
        }

        private void pump(InputStream in) throws IOException {
            byte[] buf = new byte[65536]; int n;
            while (!over() && (n = in.read(buf)) > 0) { out.write(buf, 0, n); got += n; }
        }

        private void copyDirect(String u) throws IOException {
            HttpURLConnection h = open(u);
            try (InputStream in = h.getInputStream()) { pump(in); } finally { h.disconnect(); }
        }

        private String text(String u) throws IOException {
            HttpURLConnection h = open(u);
            try (InputStream in = h.getInputStream()) {
                java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                byte[] b = new byte[8192]; int n;
                while ((n = in.read(b)) > 0) { bo.write(b, 0, n); if (bo.size() > 4_000_000) break; }
                return bo.toString("UTF-8");
            } finally { h.disconnect(); }
        }

        private String resolve(String base, String ref) {
            try { return URI.create(base).resolve(ref.trim()).toString(); } catch (Throwable e) { return ref; }
        }

        /** HLS: de afspeellijst steeds opnieuw ophalen en elk nieuw segment achter elkaar in het bestand zetten. */
        private void copyHls(String list) throws IOException {
            String pl = list, body = text(pl);
            if (body.contains("#EXT-X-STREAM-INF")) {          // hoofdlijst: de variant met de hoogste bandbreedte
                String best = null; long bw = -1; String[] ls = body.split("\\r?\\n");
                for (int i = 0; i < ls.length; i++) {
                    if (!ls[i].startsWith("#EXT-X-STREAM-INF")) continue;
                    long b = 0; java.util.regex.Matcher m = java.util.regex.Pattern.compile("BANDWIDTH=(\\d+)").matcher(ls[i]);
                    if (m.find()) { try { b = Long.parseLong(m.group(1)); } catch (Throwable ignored) { } }
                    for (int j = i + 1; j < ls.length; j++) { String l = ls[j].trim(); if (l.isEmpty() || l.startsWith("#")) continue; if (b > bw) { bw = b; best = l; } break; }
                }
                if (best == null) throw new IOException("lege HLS-lijst");
                pl = resolve(pl, best); body = text(pl);
            }
            Set<String> seen = new HashSet<>();
            long lastNew = System.currentTimeMillis();
            while (!over()) {
                if (body.contains("#EXT-X-KEY") && body.matches("(?s).*#EXT-X-KEY:[^\\n]*METHOD=AES.*")) throw new UnsupportedOperationException("versleutelde HLS-zender kan niet opgenomen worden");
                if (body.contains("#EXT-X-MAP")) throw new UnsupportedOperationException("deze HLS-zender (fMP4) kan niet opgenomen worden");
                double target = 6; java.util.regex.Matcher tm = java.util.regex.Pattern.compile("#EXT-X-TARGETDURATION:(\\d+)").matcher(body);
                if (tm.find()) { try { target = Double.parseDouble(tm.group(1)); } catch (Throwable ignored) { } }
                int fresh = 0;
                for (String line : body.split("\\r?\\n")) {
                    String l = line.trim();
                    if (l.isEmpty() || l.startsWith("#")) continue;
                    String seg = resolve(pl, l);
                    if (!seen.add(seg)) continue;
                    fresh++;
                    HttpURLConnection h = open(seg);
                    try (InputStream in = h.getInputStream()) { pump(in); } finally { h.disconnect(); }
                    if (over()) return;
                }
                if (body.contains("#EXT-X-ENDLIST")) return;
                if (fresh > 0) lastNew = System.currentTimeMillis();
                else if (System.currentTimeMillis() - lastNew > 60000) throw new IOException("geen nieuwe beelden meer van de zender");
                sleepMs((long) (target * 500));
                if (over()) return;
                body = text(pl);
                if (seen.size() > 5000) seen.clear();
            }
        }
    }
}
