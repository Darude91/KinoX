package __PKG__;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Ingebouwde mpv-speler (libmpv, net als mpv for Android en MPVNova) — speelt in KinoX zelf af.
 *
 * Telefoon: tikken = bediening, dubbeltik links/rechts = -10/+10 s, midden = pauze.
 * Tv (MPVNova-stijl): OK = pauze + bediening, ◀ ▶ = spoelen (ingedrukt houden = sneller), ▲ ▼ = bediening,
 * Terug = bediening sluiten / stoppen, mediatoetsen werken.
 *
 * Invoer (extras): url, title, position (ms), subUrl, subLang, tv, live.
 * Uitvoer: hetzelfde als mpv-android/MX ("position", "duration" in ms, "end_by"), zodat ExternalPlayerPlugin
 * hervatten/gezien/volgende aflevering ongewijzigd afhandelt; bij een fout "error".
 *
 * libmpv wordt via reflectie aangesproken, zodat een andere versie van de libmpv-AAR de build niet breekt;
 * lukt laden of starten niet, dan meldt de activiteit een fout en valt de app terug op de webspeler/externe mpv.
 */
public class MpvActivity extends Activity implements SurfaceHolder.Callback {

    // ------------------------------------------------------------------ libmpv (reflectie)
    static final class Mpv {
        // tv-variant: libmpv van MPVNova (app.mpvnova.player.MPVLib); telefoon-variant: libmpv van mpv for Android (is.xyz.mpv.MPVLib).
        // Per APK zit er precies één van de twee in (zie native/README.md).
        private static final String[] CLASSES = { "app.mpvnova.player.MPVLib", "is.xyz.mpv.MPVLib" };
        private static Class<?> cls;
        private static Object inst;
        static String error = "";

        /** Draait deze build op de libmpv van mpv for Android (telefoon) in plaats van die van MPVNova (tv)? */
        static boolean isMpvAndroid() { return cls != null && cls.getName().startsWith("is.xyz."); }

        /** Is libmpv aanwezig in de app? (zonder de native bibliotheek al te laden) */
        static boolean present(Context c) {
            for (String n : CLASSES) {
                try { Class.forName(n, false, c.getClassLoader()); return true; } catch (Throwable ignored) { }
            }
            return false;
        }

        static synchronized boolean load() {
            if (cls != null) return true;
            StringBuilder why = new StringBuilder();
            for (String n : CLASSES) {
                try {
                    Class<?> c = Class.forName(n);       // laadt ook libmpv.so (statische initialisatie)
                    try { inst = c.getField("INSTANCE").get(null); } catch (Throwable ignored) { inst = null; }
                    cls = c;
                    return true;
                } catch (Throwable t) {
                    why.append(n).append(": ").append(t.getClass().getSimpleName()).append(' ').append(t.getMessage()).append("; ");
                }
            }
            error = why.toString();
            return false;
        }

        private static Class<?> box(Class<?> p) {
            if (!p.isPrimitive()) return p;
            if (p == int.class) return Integer.class;
            if (p == long.class) return Long.class;
            if (p == boolean.class) return Boolean.class;
            if (p == double.class) return Double.class;
            if (p == float.class) return Float.class;
            return p;
        }

        static Object call(String name, Object... args) throws Exception {
            for (Method m : cls.getMethods()) {
                if (!m.getName().equals(name)) continue;
                Class<?>[] p = m.getParameterTypes();
                if (p.length != args.length) continue;
                boolean ok = true;
                for (int i = 0; i < p.length && ok; i++) ok = args[i] == null || box(p[i]).isInstance(args[i]);
                if (!ok) continue;
                return m.invoke(Modifier.isStatic(m.getModifiers()) ? null : inst, args);
            }
            throw new NoSuchMethodException("MPVLib." + name + "/" + args.length);
        }

        static void opt(String k, String v) { try { call("setOptionString", k, v); } catch (Throwable ignored) { } }
        static void prop(String k, String v) { try { call("setPropertyString", k, v); } catch (Throwable ignored) { } }
        static String get(String k) {
            try { Object o = call("getPropertyString", k); return o == null ? null : String.valueOf(o); } catch (Throwable t) { return null; }
        }
        static void cmd(String... c) { try { call("command", (Object) c); } catch (Throwable ignored) { } }
    }

    // ------------------------------------------------------------------ toestand
    private final Handler h = new Handler(Looper.getMainLooper());
    private String url, title, subUrl, subLang;
    private long startMs;
    private boolean tv, live;
    private volatile Thread subThread;
    private boolean created, loaded, sawBusy, started, finished, subChecked, surfaceAttached, touchSeeking;
    private long openedAt, loadedAt, startedAt, lastInput;
    private double pos = -1, dur = -1;

    // ------------------------------------------------------------------ bediening
    private FrameLayout root;
    private SurfaceView surface;
    private LinearLayout top, bar;
    private TextView titleV, timeV, osdV;
    private ProgressBar spinner;
    private SeekBar seek;
    private Button playB, backB, fwdB, subB, audB, closeB;
    private boolean barShown;
    private float density;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent in = getIntent();
        url = in.getStringExtra("url");
        title = in.getStringExtra("title");
        subUrl = in.getStringExtra("subUrl");
        subLang = in.getStringExtra("subLang");
        startMs = in.getLongExtra("position", 0);
        tv = in.getBooleanExtra("tv", false);
        live = in.getBooleanExtra("live", false);
        density = getResources().getDisplayMetrics().density * (tv ? 1.15f : 1f);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        buildUi();
        immersive();

        if (url == null || url.isEmpty()) { fail("geen adres", false); return; }
        if (!Mpv.load()) { fail("libmpv kon niet geladen worden (" + Mpv.error + ")", true); return; }
        try { initMpv(); } catch (Throwable t) { fail("mpv starten mislukt: " + t, true); return; }
        surface.getHolder().addCallback(this);
        openedAt = SystemClock.uptimeMillis();
        h.post(tick);
    }

    /**
     * Zet de config-map voor libmpv klaar, zoals mpv for Android (Utils.copyAssets) en MPVNova (Utils.kt) dat doen:
     * cacert.pem, fonts.conf voor fontconfig (systeemfonts + eventueel meegeleverde ondertitelfonts) en,
     * alleen in de tv-variant, de meegeleverde fonts (assets/fonts van MPVNova).
     */
    private File prepareRuntime() {
        File dir = new File(getFilesDir(), "mpv");
        dir.mkdirs();
        copyAsset("cacert.pem", new File(dir, "cacert.pem"));
        File fonts = new File(dir, "fonts");
        boolean bundled = false;
        try {
            String[] names = getAssets().list("fonts");
            if (names != null && names.length > 0) {
                fonts.mkdirs();
                for (String n : names) copyAsset("fonts/" + n, new File(fonts, n));
                bundled = true;
            }
        } catch (Throwable ignored) { }
        StringBuilder x = new StringBuilder("<fontconfig>\n");
        x.append("<dir>/system/fonts/</dir>\n<dir>/product/fonts/</dir>\n");
        if (bundled) x.append("<dir>").append(fonts.getPath()).append("</dir>\n");
        x.append("<cachedir>").append(getCacheDir().getPath()).append("</cachedir>\n");
        x.append("<alias><family>serif</family>\n<prefer><family>Noto Serif</family></prefer>\n</alias>\n");
        x.append("<alias><family>sans-serif</family>\n<prefer>\n<family>Roboto</family>\n<family>Noto Sans</family>\n</prefer>\n</alias>\n");
        x.append("<alias><family>monospace</family>\n<prefer><family>Droid Sans Mono</family></prefer>\n</alias>\n");
        x.append("</fontconfig>\n");
        try (FileOutputStream o = new FileOutputStream(new File(dir, "fonts.conf"))) {
            o.write(x.toString().getBytes("UTF-8"));
        } catch (Throwable ignored) { }
        return dir;
    }

    /** Kopieert een asset naar een bestand (overgeslagen als het er al even groot staat). */
    private void copyAsset(String name, File out) {
        try (InputStream in = getAssets().open(name)) {
            if (out.isFile() && out.length() == in.available()) return;
            File tmp = new File(out.getPath() + ".tmp");
            try (FileOutputStream o = new FileOutputStream(tmp)) {
                byte[] buf = new byte[32 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            }
            if (!tmp.renameTo(out)) { out.delete(); tmp.renameTo(out); }
        } catch (Throwable ignored) { }
    }

    private void initMpv() throws Exception {
        Context c = getApplicationContext();
        try { Mpv.call("create", c); } catch (NoSuchMethodException e) { Mpv.call("create", c, "warn"); }
        created = true;
        // Zelfde voorbereiding als mpv for Android / MPVNova: config-map met cacert.pem + fonts.conf (libass/fontconfig), caches in cacheDir
        File cfg = prepareRuntime();
        Mpv.opt("config", "yes");
        Mpv.opt("config-dir", cfg.getPath());
        Mpv.opt("gpu-shader-cache-dir", getCacheDir().getPath());
        Mpv.opt("icc-cache-dir", getCacheDir().getPath());
        Mpv.opt("tls-ca-file", new File(cfg, "cacert.pem").getPath());
        Mpv.opt("audio-set-media-role", "yes");
        if (Mpv.isMpvAndroid()) Mpv.opt("profile", "fast");     // mpv for Android start altijd met de telefoon-defaults
        Mpv.opt("vo", "gpu");
        Mpv.opt("gpu-context", "android");
        Mpv.opt("opengl-es", "yes");
        Mpv.opt("hwdec", "mediacodec,mediacodec-copy");
        Mpv.opt("hwdec-codecs", "h264,hevc,mpeg4,mpeg2video,vp8,vp9,av1");
        Mpv.opt("ao", "audiotrack,opensles");
        Mpv.opt("tls-verify", "no");
        Mpv.opt("network-timeout", "30");
        Mpv.opt("cache", "yes");
        Mpv.opt("demuxer-max-bytes", tv ? "64MiB" : "160MiB");
        Mpv.opt("demuxer-max-back-bytes", tv ? "16MiB" : "48MiB");
        Mpv.opt("demuxer-readahead-secs", live ? "10" : "40");
        Mpv.opt("hls-bitrate", "max");                          // hoogste kwaliteit, net als de rest van KinoX
        Mpv.opt("slang", "nl,nld,dut,nl-NL,nl-BE,en,eng");     // ingebouwd Nederlands spoor, anders Engels
        Mpv.opt("sub-scale-with-window", "yes");
        Mpv.opt("keep-open", "yes");                            // einde = stilstaan op laatste beeld → wij sluiten netjes af
        Mpv.opt("input-default-bindings", "no");
        Mpv.opt("osd-level", "0");
        Mpv.opt("save-position-on-quit", "no");
        Mpv.call("init");
        Mpv.opt("force-window", "no");
        Mpv.opt("idle", "yes");
    }

    private void loadFile() {
        if (loaded) return;
        loaded = true;
        loadedAt = SystemClock.uptimeMillis();
        String target = url.startsWith("file://") ? Uri.parse(url).getPath() : url;
        if (!live && startMs > 1000) Mpv.prop("start", String.format(Locale.US, "%.1f", startMs / 1000.0));
        if (title != null && !title.isEmpty()) Mpv.prop("force-media-title", title);
        Mpv.cmd("loadfile", target);
    }

    // ------------------------------------------------------------------ oppervlak
    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        if (!created) return;
        try {
            Mpv.call("attachSurface", holder.getSurface());
            surfaceAttached = true;
            Mpv.opt("force-window", "yes");
            Mpv.prop("vo", "gpu");
            loadFile();
        } catch (Throwable t) { fail("beeldscherm koppelen mislukt: " + t, true); }
    }

    @Override
    public void surfaceChanged(SurfaceHolder holder, int format, int w, int hgt) {
        if (created) Mpv.prop("android-surface-size", w + "x" + hgt);
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder holder) { detach(); }

    private void detach() {
        if (!created || !surfaceAttached) return;
        surfaceAttached = false;
        Mpv.prop("vo", "null");
        Mpv.prop("force-window", "no");
        try { Mpv.call("detachSurface"); } catch (Throwable ignored) { }
    }

    // ------------------------------------------------------------------ hartslag (positie, einde, fouten)
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (finished) return;
            long now = SystemClock.uptimeMillis();
            double p = num(Mpv.get("time-pos")), d = num(Mpv.get("duration"));
            if (p >= 0) pos = p;
            if (d > 0) dur = d;
            boolean idle = "yes".equals(Mpv.get("idle-active"));
            if (loaded && !idle) sawBusy = true;
            if (!started && p >= 0 && loaded && !idle) { started = true; startedAt = now; }

            if (started && !subChecked && now - startedAt > 4000) { subChecked = true; maybeAddSub(); }
            if (started && "yes".equals(Mpv.get("eof-reached"))) { done(true); return; }
            if (loaded && idle && !started && (sawBusy || now - loadedAt > 8000)) { fail("de stream kon niet geopend worden", false); return; }
            if (started && idle) { done(dur > 0 && pos >= dur - Math.max(15, dur / 33)); return; }
            if (!started && now - openedAt > 45000) { fail("geen beeld na 45 s", false); return; }

            boolean paused = "yes".equals(Mpv.get("pause"));
            boolean buffering = "yes".equals(Mpv.get("paused-for-cache")) || "yes".equals(Mpv.get("seeking"));
            spinner.setVisibility(!started || buffering ? View.VISIBLE : View.GONE);
            playB.setText(paused ? "▶" : "❚❚");
            if (!live && dur > 0) {
                if (seek.getMax() != (int) dur) seek.setMax((int) dur);
                if (!touchSeeking && !seek.isFocused()) seek.setProgress((int) Math.max(0, pos));
                if (!touchSeeking) timeV.setText(fmt(pos) + " / " + fmt(dur));
            } else timeV.setText(live ? "● LIVE" : fmt(pos));
            if (barShown && !paused && now - lastInput > (tv ? 5000 : 4000)) hideBar();
            h.postDelayed(this, 500);
        }
    };

    /** OpenSubtitles-ondertitel toevoegen als de stream geen Nederlands spoor heeft (Engels alleen als er helemaal niets is). */
    private void maybeAddSub() {
        if (subUrl == null || subUrl.isEmpty()) return;
        boolean dutch = subLang == null || subLang.isEmpty() || subLang.equals("nl");
        int n = (int) num(Mpv.get("track-list/count"));
        boolean any = false;
        for (int i = 0; i < n; i++) {
            if (!"sub".equals(Mpv.get("track-list/" + i + "/type"))) continue;
            any = true;
            String s = (nz(Mpv.get("track-list/" + i + "/lang")) + " " + nz(Mpv.get("track-list/" + i + "/title"))).toLowerCase(Locale.ROOT);
            if (s.startsWith("nl") || s.contains("nld") || s.contains("dut") || s.contains("nederland") || s.contains("vlaams") || s.contains("flemish")) return;
        }
        if (any && !dutch) return;
        // sub-add met een http-adres is een blokkerende opdracht (mpv downloadt de ondertitel eerst): nooit op de hoofdthread,
        // anders staat de hele speler tot 30 s vast zodra een ondertitel laadt.
        final String su = subUrl, name = dutch ? "Nederlands (OpenSubtitles)" : "English (OpenSubtitles)", lang = dutch ? "nl" : "en";
        if (finished || !created) return;
        subThread = new Thread(() -> Mpv.cmd("sub-add", su, "select", name, lang), "kx-subadd");
        subThread.start();
    }

    // ------------------------------------------------------------------ afsluiten
    private void done(boolean completed) {
        if (finished) return;
        finished = true;
        Intent r = new Intent();
        long pms = (long) (Math.max(0, pos) * 1000), dms = (long) (Math.max(0, dur) * 1000);
        if (completed && dms > 0) pms = dms;
        if (!live) {
            if (pms > 0) r.putExtra("position", (int) Math.min(pms, Integer.MAX_VALUE));
            if (dms > 0) r.putExtra("duration", (int) Math.min(dms, Integer.MAX_VALUE));
        }
        r.putExtra("end_by", completed ? "playback_completion" : "user");
        setResult(RESULT_OK, r);
        finish();
    }

    /** engine = de speler zelf werkt niet op dit toestel (dan kiest de app voortaan de losse mpv-app). */
    private void fail(String msg, boolean engine) {
        if (finished) return;
        finished = true;
        Intent r = new Intent();
        r.putExtra("error", msg);
        r.putExtra("engineError", engine);
        setResult(RESULT_CANCELED, r);
        finish();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (created && !finished) Mpv.prop("pause", "yes");
    }

    @Override
    protected void onDestroy() {
        h.removeCallbacksAndMessages(null);
        if (surface != null) surface.getHolder().removeCallback(this);
        detach();
        if (created) {
            created = false;
            try { Mpv.cmd("stop"); } catch (Throwable ignored) { }
            // een lopende sub-add-opdracht eerst laten eindigen: libmpv vernietigen terwijl een andere thread hem gebruikt crasht native
            Thread st = subThread; if (st != null && st.isAlive()) { try { st.join(2000); } catch (InterruptedException ignored) { } }
            try { Mpv.call("destroy"); } catch (Throwable ignored) { }
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    // ------------------------------------------------------------------ bedienen
    private void togglePause() {
        Mpv.cmd("cycle", "pause");
        osd("yes".equals(Mpv.get("pause")) ? "▶" : "❚❚");
    }

    private void seekBy(int s) {
        if (live || !started) return;
        Mpv.cmd("seek", String.valueOf(s), "relative");
        double t = Math.max(0, pos + s);
        osd((s > 0 ? "+" : "−") + Math.abs(s) + " s   " + fmt(t) + (dur > 0 ? " / " + fmt(dur) : ""));
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (e.getAction() != KeyEvent.ACTION_DOWN) {
            if (k == KeyEvent.KEYCODE_BACK || (!barShown && isOurKey(k))) return true;   // bij ons al afgehandeld
            return super.dispatchKeyEvent(e);
        }
        lastInput = SystemClock.uptimeMillis();
        switch (k) {
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE:
                if (barShown && tv) hideBar(); else done(false);
                return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_SPACE:
            case KeyEvent.KEYCODE_HEADSETHOOK:
                togglePause(); return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY: Mpv.prop("pause", "no"); return true;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: Mpv.prop("pause", "yes"); return true;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: seekBy(30); return true;
            case KeyEvent.KEYCODE_MEDIA_REWIND: seekBy(-30); return true;
            case KeyEvent.KEYCODE_MEDIA_STOP: done(false); return true;
            case KeyEvent.KEYCODE_CAPTIONS: pickTrack("sub"); return true;
        }
        if (!barShown) {
            int rep = e.getRepeatCount(), step = rep > 12 ? 60 : rep > 4 ? 30 : 10;
            switch (k) {
                case KeyEvent.KEYCODE_DPAD_LEFT: if (live) showBar(); else seekBy(-step); return true;
                case KeyEvent.KEYCODE_DPAD_RIGHT: if (live) showBar(); else seekBy(step); return true;
                case KeyEvent.KEYCODE_DPAD_CENTER:
                case KeyEvent.KEYCODE_ENTER:
                case KeyEvent.KEYCODE_NUMPAD_ENTER:
                    if (rep == 0) { togglePause(); showBar(); }
                    return true;
                case KeyEvent.KEYCODE_DPAD_UP:
                case KeyEvent.KEYCODE_DPAD_DOWN:
                case KeyEvent.KEYCODE_MENU:
                case KeyEvent.KEYCODE_INFO:
                    showBar(); return true;
            }
        }
        return super.dispatchKeyEvent(e);
    }

    private static boolean isOurKey(int k) {
        return k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT || k == KeyEvent.KEYCODE_DPAD_CENTER
                || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { done(false); }

    private void pickTrack(String type) {
        lastInput = SystemClock.uptimeMillis();
        boolean sub = type.equals("sub");
        int n = (int) num(Mpv.get("track-list/count"));
        List<String> labels = new ArrayList<>(), ids = new ArrayList<>();
        int checked = -1;
        if (sub) { labels.add("Uit"); ids.add("no"); }
        for (int i = 0; i < n; i++) {
            String b = "track-list/" + i + "/";
            if (!type.equals(Mpv.get(b + "type"))) continue;
            String lang = nz(Mpv.get(b + "lang")), tt = nz(Mpv.get(b + "title")), codec = nz(Mpv.get(b + "codec"));
            String label = (lang.isEmpty() ? "" : lang.toUpperCase(Locale.ROOT)) + (tt.isEmpty() ? "" : (lang.isEmpty() ? "" : " · ") + tt);
            if (label.isEmpty()) label = (sub ? "Ondertitel " : "Audio ") + (labels.size() + (sub ? 0 : 1));
            if (!codec.isEmpty()) label += "  (" + codec + ")";
            if ("yes".equals(Mpv.get(b + "selected"))) checked = labels.size();
            labels.add(label);
            ids.add(nz(Mpv.get(b + "id")));
        }
        if (sub && checked < 0) checked = 0;
        if (labels.size() <= (sub ? 1 : 0)) { osd(sub ? "Geen ondertitels" : "Geen andere audiosporen"); return; }
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(sub ? "Ondertitels" : "Audio")
                .setSingleChoiceItems(labels.toArray(new String[0]), checked, (d, w) -> {
                    Mpv.prop(sub ? "sid" : "aid", ids.get(w));
                    d.dismiss();
                })
                .setOnDismissListener(d -> immersive())
                .show();
    }

    // ------------------------------------------------------------------ opbouw scherm
    private int dp(float v) { return Math.round(v * density); }

    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        surface = new SurfaceView(this);
        root.addView(surface, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        spinner = new ProgressBar(this);
        spinner.setIndeterminateTintList(ColorStateList.valueOf(0xFFF5A524));
        root.addView(spinner, new FrameLayout.LayoutParams(dp(52), dp(52), Gravity.CENTER));

        osdV = new TextView(this);
        osdV.setTextColor(Color.WHITE);
        osdV.setTextSize(22 * (tv ? 1.2f : 1f));
        osdV.setTypeface(Typeface.DEFAULT_BOLD);
        osdV.setPadding(dp(18), dp(10), dp(18), dp(10));
        osdV.setBackground(round(0xAA000000, 12));
        osdV.setVisibility(View.GONE);
        root.addView(osdV, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        // bovenbalk: titel
        top = new LinearLayout(this);
        top.setPadding(dp(24), dp(18), dp(24), dp(28));
        top.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{ 0xCC000000, 0x00000000 }));
        titleV = new TextView(this);
        titleV.setText(title == null ? "" : title);
        titleV.setTextColor(Color.WHITE);
        titleV.setTextSize(tv ? 22 : 17);
        titleV.setTypeface(Typeface.DEFAULT_BOLD);
        titleV.setSingleLine(true);
        top.addView(titleV);
        root.addView(top, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));

        // onderbalk: tijd + tijdlijn + knoppen
        bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.VERTICAL);
        bar.setPadding(dp(24), dp(36), dp(24), dp(18));
        bar.setBackground(new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, new int[]{ 0xE6000000, 0x00000000 }));

        LinearLayout seekRow = new LinearLayout(this);
        seekRow.setGravity(Gravity.CENTER_VERTICAL);
        seek = new SeekBar(this);
        seek.setFocusable(!live);
        seek.setProgressTintList(ColorStateList.valueOf(0xFFF5A524));
        seek.setThumbTintList(ColorStateList.valueOf(Color.WHITE));
        seek.setKeyProgressIncrement(10);
        seek.setVisibility(live ? View.INVISIBLE : View.VISIBLE);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar s, int p, boolean fromUser) {
                if (!fromUser) return;
                lastInput = SystemClock.uptimeMillis();
                timeV.setText(fmt(p) + " / " + fmt(dur));
                if (!touchSeeking) Mpv.cmd("seek", String.valueOf(p), "absolute");   // afstandsbediening: meteen
            }
            @Override public void onStartTrackingTouch(SeekBar s) { touchSeeking = true; }
            @Override public void onStopTrackingTouch(SeekBar s) { touchSeeking = false; Mpv.cmd("seek", String.valueOf(s.getProgress()), "absolute"); }
        });
        seekRow.addView(seek, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        timeV = new TextView(this);
        timeV.setTextColor(Color.WHITE);
        timeV.setTextSize(tv ? 17 : 14);
        timeV.setPadding(dp(12), 0, 0, 0);
        seekRow.addView(timeV);
        bar.addView(seekRow);

        LinearLayout btns = new LinearLayout(this);
        btns.setGravity(Gravity.CENTER_VERTICAL);
        btns.setPadding(0, dp(8), 0, 0);
        playB = btn(btns, "❚❚", v -> togglePause());
        backB = btn(btns, "↺ 10", v -> seekBy(-10));
        fwdB = btn(btns, "10 ↻", v -> seekBy(10));
        if (live) { backB.setVisibility(View.GONE); fwdB.setVisibility(View.GONE); }
        View gap = new View(this);
        btns.addView(gap, new LinearLayout.LayoutParams(0, 1, 1));
        subB = btn(btns, "Ondertitels", v -> pickTrack("sub"));
        audB = btn(btns, "Audio", v -> pickTrack("audio"));
        closeB = btn(btns, "✕ Sluiten", v -> done(false));
        bar.addView(btns);
        root.addView(bar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        // aanraken: tik = bediening, dubbeltik links/rechts = spoelen, midden = pauze
        GestureDetector g = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent e) { return true; }
            @Override public boolean onSingleTapConfirmed(MotionEvent e) { if (barShown) hideBar(); else showBar(); return true; }
            @Override public boolean onDoubleTap(MotionEvent e) {
                float x = e.getX(), w = root.getWidth();
                if (x < w / 3f) seekBy(-10); else if (x > w * 2f / 3f) seekBy(10); else togglePause();
                return true;
            }
        });
        surface.setOnTouchListener((v, e) -> g.onTouchEvent(e));

        setContentView(root);
        hideBar();
        osd("Laden…");
    }

    private Button btn(LinearLayout parent, String text, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(tv ? 17 : 15);
        b.setTextColor(new ColorStateList(new int[][]{ { android.R.attr.state_focused }, {} }, new int[]{ Color.BLACK, Color.WHITE }));
        StateListDrawable bg = new StateListDrawable();
        bg.addState(new int[]{ android.R.attr.state_focused }, round(Color.WHITE, 22));
        bg.addState(new int[]{ android.R.attr.state_pressed }, round(0x55FFFFFF, 22));
        bg.addState(new int[]{}, round(0x22FFFFFF, 22));
        b.setBackground(bg);
        b.setMinWidth(0); b.setMinimumWidth(0); b.setMinHeight(0); b.setMinimumHeight(0);
        b.setPadding(dp(16), dp(8), dp(16), dp(8));
        b.setFocusable(true);
        b.setOnClickListener(v -> { lastInput = SystemClock.uptimeMillis(); l.onClick(v); });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, dp(10), 0);
        parent.addView(b, lp);
        return b;
    }

    private GradientDrawable round(int color, int radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radiusDp));
        return d;
    }

    private void showBar() {
        lastInput = SystemClock.uptimeMillis();
        barShown = true;
        top.setVisibility(View.VISIBLE);
        bar.setVisibility(View.VISIBLE);
        if (tv && !bar.hasFocus()) playB.requestFocus();
    }

    private void hideBar() {
        barShown = false;
        top.setVisibility(View.GONE);
        bar.setVisibility(View.GONE);
        root.requestFocus();
        immersive();
    }

    private final Runnable osdOff = () -> osdV.setVisibility(View.GONE);

    private void osd(String s) {
        osdV.setText(s);
        osdV.setVisibility(View.VISIBLE);
        h.removeCallbacks(osdOff);
        h.postDelayed(osdOff, 1300);
    }

    @SuppressWarnings("deprecation")
    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.BLACK));
    }

    // ------------------------------------------------------------------ hulpjes
    private static String nz(String s) { return s == null ? "" : s; }

    private static double num(String s) {
        if (s == null || s.isEmpty()) return -1;
        try { return Double.parseDouble(s); } catch (NumberFormatException e) { return -1; }
    }

    private static String fmt(double sec) {
        long s = Math.max(0, Math.round(sec));
        long hh = s / 3600, mm = (s % 3600) / 60, ss = s % 60;
        return hh > 0 ? String.format(Locale.ROOT, "%d:%02d:%02d", hh, mm, ss) : String.format(Locale.ROOT, "%d:%02d", mm, ss);
    }
}
