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

import android.util.Base64;
import android.widget.ArrayAdapter;
import android.widget.ListView;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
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
        private static final String[] CLASSES = { "dev.jdtech.mpv.MPVLib", "is.xyz.mpv.MPVLib" };
        private static Class<?> cls;
        private static Object inst;
        static String error = "";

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
    private Button playB, backB, fwdB, subB, audB, closeB, introB;
    private boolean barShown;
    private float density;

    // ------------------------------------------------------------------ live tv: zenderlijst, volgende/vorige zender, gids + terugkijken
    private String[] zn, zu, subsB, subsU, subsP;     // zender: naam, adres; abonnement: server, gebruiker, wachtwoord
    private int[] zx, za, zd, zs;                      // zender: Xtream-id (0 = geen gids), terugkijken ja/nee, dagen, index in abonnementen
    private int zi = -1;                               // huidige zender
    private boolean catchup, switched, gaveUp;         // catchup = we kijken terug (geen live)
    private String catchupExt = "m3u8";
    private Button prevB, nextB, listB, epgB, liveB;
    private LinearLayout zapRow;
    private final Map<String, Object[]> epgCache = new HashMap<>();   // sleutel -> { tijd, List<Prog> }

    static final class Prog { String title, desc, startStr; long start, stop; }

    // ------------------------------------------------------------------ "Intro overslaan" (series) — zelfde gedrag als de webspeler
    private boolean introOn, introDone;
    private double introSecs = 85, introEnd;         // standaard sprong; onthouden intro-einde voor deze serie (0 = onbekend)
    private double introTune = -1;                   // doel van de laatste sprong (voor "+10 s meer")
    private long introTuneUntil, introResult = -1;   // introResult = nieuw onthouden intro-einde (s), gaat terug naar de app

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
        catchupExt = in.getStringExtra("catchupExt") == null ? "m3u8" : in.getStringExtra("catchupExt");
        if (live && in.getStringExtra("zapFile") != null) loadZap(in.getStringExtra("zapFile"), in.getIntExtra("zapIndex", 0));
        introOn = in.getBooleanExtra("intro", false) && !live;
        introSecs = Math.max(10, Math.min(300, in.getIntExtra("introSecs", 85)));
        introEnd = Math.max(0, in.getIntExtra("introEnd", 0));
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

    private void initMpv() throws Exception {
        Context c = getApplicationContext();
        try { Mpv.call("create", c); } catch (NoSuchMethodException e) { Mpv.call("create", c, "warn"); }
        created = true;
        Mpv.opt("config", "no");
        // ---- Zelfde basis als mpv for Android (MPVView.initOptions) — MPVNova is daar een fork van, dus tv en telefoon delen deze ----
        Mpv.opt("profile", "fast");
        Mpv.opt("vo", "gpu");
        Mpv.opt("gpu-context", "android");
        Mpv.opt("opengl-es", "yes");
        Mpv.opt("hwdec", "mediacodec,mediacodec-copy");
        Mpv.opt("ao", "audiotrack,opensles");
        if (Build.VERSION.SDK_INT >= 23) {                      // schermfrequentie doorgeven, net als mpv-android
            try {
                float hz = getWindowManager().getDefaultDisplay().getRefreshRate();
                if (hz > 1) Mpv.opt("display-fps-override", String.format(Locale.US, "%.3f", hz));
            } catch (Throwable ignored) { }
        }
        String cacheMb = Build.VERSION.SDK_INT >= 27 ? "64MiB" : "32MiB";   // mpv-android: 64 MB (Android 8.1+), anders 32 MB
        Mpv.opt("demuxer-max-bytes", cacheMb);
        Mpv.opt("demuxer-max-back-bytes", cacheMb);
        // ---- KinoX-eigen: streams (geen CA-bestand meegeleverd), Nederlandse ondertitels, eigen bediening ----
        Mpv.opt("tls-verify", "no");
        Mpv.opt("network-timeout", "30");
        Mpv.opt("cache", "yes");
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
            if (gaveUp) {                                   // zender wilde niet open: wachten tot de gebruiker zapt (of hij alsnog start)
                if (num(Mpv.get("time-pos")) >= 0 && !"yes".equals(Mpv.get("idle-active"))) gaveUp = false;
                else { h.postDelayed(this, 700); return; }
            }
            double p = num(Mpv.get("time-pos")), d = num(Mpv.get("duration"));
            if (p >= 0) pos = p;
            if (d > 0) dur = d;
            boolean idle = "yes".equals(Mpv.get("idle-active"));
            if (loaded && !idle) sawBusy = true;
            if (!started && p >= 0 && loaded && !idle) { started = true; startedAt = now; }

            if (started && !subChecked && now - startedAt > 4000) { subChecked = true; maybeAddSub(); }
            if (started && "yes".equals(Mpv.get("eof-reached"))) {
                if (catchup) { goLive(); h.postDelayed(this, 500); return; }   // terugkijken afgelopen → terug naar de zender
                done(true); return;
            }
            if (loaded && idle && !started && (sawBusy || now - loadedAt > 8000)) {
                if (switched) { giveUp("Kan deze zender/uitzending niet openen"); return; }
                fail("de stream kon niet geopend worden", false); return;
            }
            if (started && idle) { done(dur > 0 && pos >= dur - Math.max(15, dur / 33)); return; }
            if (!started && now - openedAt > 45000) {
                if (switched) { giveUp("Geen beeld — kies een andere zender"); return; }
                fail("geen beeld na 45 s", false); return;
            }

            boolean paused = "yes".equals(Mpv.get("pause"));
            boolean buffering = "yes".equals(Mpv.get("paused-for-cache")) || "yes".equals(Mpv.get("seeking"));
            spinner.setVisibility(!started || buffering ? View.VISIBLE : View.GONE);
            playB.setText(paused ? "▶" : "❚❚");
            if (!live && dur > 0) {
                if (seek.getMax() != (int) dur) seek.setMax((int) dur);
                if (!touchSeeking && !seek.isFocused()) seek.setProgress((int) Math.max(0, pos));
                if (!touchSeeking) timeV.setText(fmt(pos) + " / " + fmt(dur));
            } else timeV.setText(live ? "● LIVE" : fmt(pos));
            updateIntro();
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
        if (introResult > 0) r.putExtra("introEnd", (int) introResult);   // intro-einde onthouden voor deze serie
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

    // ------------------------------------------------------------------ live tv
    private void loadZap(String path, int index) {
        try (InputStream in = new FileInputStream(new File(path))) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] b = new byte[16384]; int n;
            while ((n = in.read(b)) > 0) bo.write(b, 0, n);
            JSONObject o = new JSONObject(bo.toString("UTF-8"));
            JSONArray ch = o.optJSONArray("ch"), subs = o.optJSONArray("subs");
            if (ch == null || ch.length() == 0) return;
            int c = ch.length();
            zn = new String[c]; zu = new String[c]; zx = new int[c]; za = new int[c]; zd = new int[c]; zs = new int[c];
            for (int i = 0; i < c; i++) {
                JSONObject j = ch.getJSONObject(i);
                zn[i] = j.optString("n"); zu[i] = j.optString("u"); zx[i] = j.optInt("x", 0);
                za[i] = j.optInt("a", 0); zd[i] = j.optInt("d", 0); zs[i] = j.optInt("s", -1);
            }
            int sc = subs == null ? 0 : subs.length();
            subsB = new String[sc]; subsU = new String[sc]; subsP = new String[sc];
            for (int i = 0; i < sc; i++) {
                JSONObject j = subs.getJSONObject(i);
                subsB[i] = j.optString("b"); subsU[i] = j.optString("u"); subsP[i] = j.optString("p");
            }
            zi = Math.max(0, Math.min(index, c - 1));
        } catch (Throwable t) { zn = null; zi = -1; }
    }

    private boolean hasZap() { return zn != null && zn.length > 1; }
    private boolean hasEpg() { return zn != null && zi >= 0 && zx[zi] > 0 && zs[zi] >= 0 && zs[zi] < subsB.length; }

    /** Knoppen en tijdlijn passen zich aan: live = geen tijdlijn, terugkijken = tijdlijn + "● Live". */
    private void applyMode() {
        seek.setVisibility(live ? View.INVISIBLE : View.VISIBLE);
        seek.setFocusable(!live);
        backB.setVisibility(live ? View.GONE : View.VISIBLE);
        fwdB.setVisibility(live ? View.GONE : View.VISIBLE);
        prevB.setVisibility(hasZap() ? View.VISIBLE : View.GONE);
        nextB.setVisibility(hasZap() ? View.VISIBLE : View.GONE);
        listB.setVisibility(hasZap() ? View.VISIBLE : View.GONE);
        epgB.setVisibility(hasEpg() ? View.VISIBLE : View.GONE);
        liveB.setVisibility(catchup ? View.VISIBLE : View.GONE);
        zapRow.setVisibility(hasZap() || hasEpg() ? View.VISIBLE : View.GONE);
        titleV.setText(zi >= 0 && hasZap() && !catchup ? (zi + 1) + " · " + title : title == null ? "" : title);
    }

    /** Ander adres in dezelfde speler (zender wisselen, terugkijken, terug naar live). */
    private void switchTo(String u, String t, boolean asLive, boolean asCatchup) {
        if (!created || finished) return;
        url = u; title = t; live = asLive; catchup = asCatchup;
        switched = true; gaveUp = false;
        started = false; sawBusy = false; subChecked = true; subUrl = null;
        pos = -1; dur = -1; introOn = false; introTune = -1;
        long now = SystemClock.uptimeMillis();
        loadedAt = now; openedAt = now; lastInput = now;
        Mpv.prop("demuxer-readahead-secs", live ? "10" : "40");
        Mpv.prop("force-media-title", t == null ? "" : t);
        Mpv.prop("pause", "no");
        Mpv.cmd("loadfile", u);
        applyMode();
        spinner.setVisibility(View.VISIBLE);
        updateIntro();
    }

    private void zapTo(int n) {
        if (!hasZap() || n < 0 || n >= zn.length) return;
        zi = n;
        switchTo(zu[n], zn[n], true, false);
        osd((n + 1) + " · " + zn[n]);
    }

    private void zap(int d) {
        if (!hasZap()) return;
        zapTo(((zi + d) % zn.length + zn.length) % zn.length);
    }

    private void goLive() { if (zi >= 0) zapTo(zi); }

    private void giveUp(String msg) {
        gaveUp = true;
        spinner.setVisibility(View.GONE);
        osd(msg);
        h.postDelayed(tick, 700);
    }

    private interface Pick { boolean on(int i); }   // true = lijst sluiten

    private void showList(String ttl, List<String> labels, int checked, final Pick pick) {
        lastInput = SystemClock.uptimeMillis();
        final ListView lv = new ListView(this);
        lv.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_single_choice, labels));
        lv.setChoiceMode(ListView.CHOICE_MODE_SINGLE);
        if (checked >= 0) { lv.setItemChecked(checked, true); lv.setSelection(Math.max(0, checked - 3)); }
        final AlertDialog d = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(ttl).setView(lv).setOnDismissListener(x -> immersive()).create();
        lv.setOnItemClickListener((a, v, i, id) -> { if (pick.on(i)) d.dismiss(); });
        d.show();
        lv.requestFocus();
    }

    private void showChannelList() {
        if (!hasZap()) return;
        List<String> labels = new ArrayList<>();
        for (int i = 0; i < zn.length; i++) labels.add((i + 1) + " · " + zn[i]);
        showList("Zenders", labels, zi, i -> { zapTo(i); return true; });
    }

    // ---- programmagids (Xtream: get_simple_data_table / get_short_epg)
    private static String httpGet(String u) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(20000);
        c.setRequestProperty("User-Agent", "KinoX");
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] b = new byte[16384]; int n;
            while ((n = in.read(b)) > 0) bo.write(b, 0, n);
            return bo.toString("UTF-8");
        } finally { c.disconnect(); }
    }

    private static String b64(String t) {   // Xtream levert titel/omschrijving meestal base64
        if (t == null || t.isEmpty()) return "";
        if (!t.matches("[A-Za-z0-9+/=]+") || t.length() % 4 != 0) return t;
        try {
            String d = new String(Base64.decode(t, Base64.DEFAULT), "UTF-8");
            for (int i = 0; i < d.length(); i++) { char c = d.charAt(i); if (c < 9 || c == 0xFFFD) return t; }
            return d;
        } catch (Throwable e) { return t; }
    }

    private static long ts(String n, String str) {
        try { long v = Long.parseLong(n.trim()); if (v > 0) return v; } catch (Throwable ignored) { }
        try { return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).parse(str).getTime() / 1000; } catch (Throwable e) { return 0; }
    }

    private List<Prog> epgFetch(int ci) {
        String key = zs[ci] + ":" + zx[ci];
        Object[] c = epgCache.get(key);
        if (c != null && System.currentTimeMillis() - (Long) c[0] < 5 * 60000L) { @SuppressWarnings("unchecked") List<Prog> l = (List<Prog>) c[1]; return l; }
        String api = subsB[zs[ci]] + "/player_api.php?username=" + Uri.encode(subsU[zs[ci]]) + "&password=" + Uri.encode(subsP[zs[ci]]) + "&action=";
        List<Prog> out = new ArrayList<>();
        String[] tries = { "get_simple_data_table&stream_id=" + zx[ci], "get_short_epg&stream_id=" + zx[ci] + "&limit=60" };
        for (String a : tries) {
            try {
                JSONArray rows = new JSONObject(httpGet(api + a)).optJSONArray("epg_listings");
                if (rows == null) continue;
                for (int i = 0; i < rows.length(); i++) {
                    JSONObject r = rows.getJSONObject(i);
                    Prog p = new Prog();
                    p.title = b64(r.optString("title")); p.desc = b64(r.optString("description"));
                    p.startStr = r.optString("start");
                    p.start = ts(r.optString("start_timestamp"), r.optString("start"));
                    p.stop = ts(r.optString("stop_timestamp"), r.optString("end"));
                    if (!p.title.isEmpty() && p.start > 0 && p.stop > p.start) out.add(p);
                }
            } catch (Throwable ignored) { }
            if (!out.isEmpty()) break;
        }
        java.util.Collections.sort(out, (x, y) -> Long.compare(x.start, y.start));
        epgCache.put(key, new Object[]{ System.currentTimeMillis(), out });
        return out;
    }

    private boolean archiveOk(int ci, Prog p) {
        long now = System.currentTimeMillis() / 1000;
        return za[ci] > 0 && p.stop <= now + 60 && (zd[ci] <= 0 || p.start > now - zd[ci] * 86400L - 3600);
    }

    private String catchupUrl(int ci, Prog p) {
        int s = zs[ci];
        String st;
        if (p.startStr != null && p.startStr.matches("^\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d.*"))
            st = p.startStr.substring(0, 10) + ":" + p.startStr.substring(11, 13) + "-" + p.startStr.substring(14, 16);
        else st = new SimpleDateFormat("yyyy-MM-dd:HH-mm", Locale.US).format(new Date(p.start * 1000));
        long mins = Math.max(1, (long) Math.ceil((p.stop - p.start) / 60.0));
        return subsB[s] + "/timeshift/" + Uri.encode(subsU[s]) + "/" + Uri.encode(subsP[s]) + "/" + mins + "/" + st + "/" + zx[ci] + "." + catchupExt;
    }

    private void showEpg() {
        if (!hasEpg()) { osd("Geen programmagids voor deze zender"); return; }
        final int ci = zi;
        osd("Gids laden…");
        new Thread(() -> {
            final List<Prog> l = epgFetch(ci);
            h.post(() -> {
                if (finished || !created) return;
                if (l.isEmpty()) osd("Geen programmagids beschikbaar"); else renderEpg(ci, l);
            });
        }, "kx-epg").start();
    }

    private static String day(long t) { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(t * 1000)); }
    private static String hm(long t) { return new SimpleDateFormat("HH:mm", Locale.US).format(new Date(t * 1000)); }

    private String dayLabel(long t) {
        long now = System.currentTimeMillis() / 1000;
        String k = day(t);
        if (k.equals(day(now))) return "Vandaag";
        if (k.equals(day(now - 86400))) return "Gisteren";
        if (k.equals(day(now + 86400))) return "Morgen";
        return new SimpleDateFormat("EEE d MMM", new Locale("nl", "NL")).format(new Date(t * 1000));
    }

    private void renderEpg(final int ci, List<Prog> list) {
        final long now = System.currentTimeMillis() / 1000;
        final List<String> labels = new ArrayList<>();
        final List<Object[]> acts = new ArrayList<>();      // { soort, Prog }  soort: 0 koptekst, 1 live, 2 vanaf begin, 3 terugkijken, 4 straks
        labels.add("●  Live — " + zn[ci]); acts.add(new Object[]{ 1, null });
        int checked = 0;
        String lastDay = "";
        for (Prog p : list) {
            boolean cur = p.start <= now && p.stop > now, past = p.stop <= now;
            if (past && !archiveOk(ci, p)) continue;        // niet meer terug te kijken: niet tonen
            String dk = day(p.start);
            if (!dk.equals(lastDay)) { lastDay = dk; labels.add("──  " + dayLabel(p.start) + "  ──"); acts.add(new Object[]{ 0, null }); }
            if (cur) {
                checked = labels.size();
                labels.add(hm(p.start) + "  " + p.title + "   ● nu");
                acts.add(new Object[]{ 1, p });
                if (za[ci] > 0) { labels.add("       ⏮ " + p.title + " vanaf het begin"); acts.add(new Object[]{ 2, p }); }
            } else if (past) { labels.add(hm(p.start) + "  " + p.title + "   ⏪"); acts.add(new Object[]{ 3, p }); }
            else { labels.add(hm(p.start) + "  " + p.title); acts.add(new Object[]{ 4, p }); }
        }
        String ttl = "Gids — " + zn[ci] + (za[ci] > 0 ? "" : " (geen terugkijken)");
        showList(ttl, labels, checked, i -> {
            Object[] a = acts.get(i);
            int kind = (Integer) a[0];
            Prog p = (Prog) a[1];
            if (kind == 0) return false;
            if (kind == 4) { osd("Begint om " + hm(p.start)); return false; }
            if (kind == 1) { if (catchup || zi != ci) zapTo(ci); return true; }
            switchTo(catchupUrl(ci, p), zn[ci] + " — " + p.title, false, true);
            osd("⏪ " + p.title);
            return true;
        });
    }

    /** Knop tonen/verbergen: eerste minuten van een aflevering, of 6 s lang na een sprong ("+10 s meer"). */
    private void updateIntro() {
        if (introB == null) return;
        boolean tuning = introTune >= 0 && SystemClock.uptimeMillis() < introTuneUntil;
        boolean show = introOn && started && !finished
                && (tuning || (!introDone && pos > 1 && pos < Math.max(300, introEnd + 5)));
        introB.setText(tuning ? "+10 s meer ⏭" : "Intro overslaan ⏭");
        introB.setVisibility(show ? View.VISIBLE : View.GONE);
    }

    private double introCap(double t) { return dur > 60 ? Math.min(t, dur - 5) : t; }

    private void introPress() {
        if (!introOn || live || !started) return;
        long now = SystemClock.uptimeMillis();
        double target;
        if (introTune >= 0 && now < introTuneUntil) {            // nog eens: 10 s verder + intro-einde onthouden
            introTune = introCap(introTune + 10);
            introTuneUntil = now + 6000;
            target = introTune;
            introEnd = target;
            introResult = Math.round(target);
            osd("Intro-einde onthouden (" + fmt(target) + ")");
        } else {
            target = introCap(introEnd > pos + 3 ? introEnd : pos + introSecs);
            introDone = true;
            introTune = target;
            introTuneUntil = now + 6000;
            osd("Intro overgeslagen");
        }
        Mpv.cmd("seek", String.format(Locale.US, "%.1f", target), "absolute");
        pos = target;
        lastInput = now;
        updateIntro();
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
            case KeyEvent.KEYCODE_CHANNEL_UP: if (hasZap()) { zap(1); return true; } break;
            case KeyEvent.KEYCODE_CHANNEL_DOWN: if (hasZap()) { zap(-1); return true; } break;
            case KeyEvent.KEYCODE_GUIDE: if (hasEpg()) { showEpg(); return true; } break;
            case KeyEvent.KEYCODE_I:
                if (introB != null && introB.getVisibility() == View.VISIBLE) { introPress(); return true; }
                break;
        }
        // TV: zolang de knop in beeld is en de bediening dicht, doet OK = intro overslaan (zoals in de webspeler)
        if (!barShown && introB != null && introB.getVisibility() == View.VISIBLE && e.getRepeatCount() == 0
                && (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER)) {
            introPress(); return true;
        }
        if (!barShown) {
            int rep = e.getRepeatCount(), step = rep > 12 ? 60 : rep > 4 ? 30 : 10;
            if (hasZap() && (live || catchup) && (k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN)) {
                if (rep == 0 || rep % 6 == 0) zap(k == KeyEvent.KEYCODE_DPAD_UP ? 1 : -1);   // ▲ volgende zender, ▼ vorige
                return true;
            }
            switch (k) {
                case KeyEvent.KEYCODE_DPAD_LEFT: if (live) showBar(); else seekBy(-step); return true;
                case KeyEvent.KEYCODE_DPAD_RIGHT: if (live) showBar(); else seekBy(step); return true;
                case KeyEvent.KEYCODE_DPAD_CENTER:
                case KeyEvent.KEYCODE_ENTER:
                case KeyEvent.KEYCODE_NUMPAD_ENTER:
                    if (rep == 0) { if (live) showBar(); else { togglePause(); showBar(); } }   // live: OK = bediening, geen pauze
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

        // live tv: zender-knoppen (alleen zichtbaar bij live / terugkijken)
        zapRow = new LinearLayout(this);
        zapRow.setGravity(Gravity.CENTER_VERTICAL);
        zapRow.setPadding(0, dp(8), 0, 0);
        prevB = btn(zapRow, "⏮ Zender", v -> zap(-1));
        nextB = btn(zapRow, "Zender ⏭", v -> zap(1));
        listB = btn(zapRow, "☰ Zenders", v -> showChannelList());
        epgB = btn(zapRow, "📅 Gids / terugkijken", v -> showEpg());
        liveB = btn(zapRow, "● Live", v -> goLive());
        bar.addView(zapRow);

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

        // "Intro overslaan": zwevende knop rechtsonder, boven de onderbalk
        introB = newBtn("Intro overslaan ⏭", v -> introPress());
        introB.setVisibility(View.GONE);
        introB.setPadding(dp(22), dp(12), dp(22), dp(12));
        FrameLayout.LayoutParams ilp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.END);
        ilp.setMargins(0, 0, dp(32), dp(tv ? 130 : 120));
        root.addView(introB, ilp);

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
        applyMode();
        hideBar();
        osd("Laden…");
    }

    private Button btn(LinearLayout parent, String text, View.OnClickListener l) {
        Button b = newBtn(text, l);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, dp(10), 0);
        parent.addView(b, lp);
        return b;
    }

    private Button newBtn(String text, View.OnClickListener l) {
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
