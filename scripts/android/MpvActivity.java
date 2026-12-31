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
import android.util.Base64;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.HorizontalScrollView;
import android.widget.ListView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Ingebouwde mpv-speler (libmpv, net als mpv for Android en MPVNova) — speelt in Kino-X zelf af.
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
        /** true zolang er een levende libmpv-instantie is; na teardown() worden alle aanroepen genegeerd (voorkomt native crashes). */
        static volatile boolean up;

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

        static void opt(String k, String v) { if (!up) return; try { call("setOptionString", k, v); } catch (Throwable ignored) { } }
        static void prop(String k, String v) { if (!up) return; try { call("setPropertyString", k, v); } catch (Throwable ignored) { } }
        static String get(String k) {
            if (!up) return null;
            try { Object o = call("getPropertyString", k); return o == null ? null : String.valueOf(o); } catch (Throwable t) { return null; }
        }
        static void cmd(String... c) { if (!up) return; try { call("command", (Object) c); } catch (Throwable ignored) { } }
    }

    // ------------------------------------------------------------------ toestand
    /** De huidige speler-activiteit: libmpv is een singleton, dus een nieuwe start eerst de oude helemaal af. */
    private static MpvActivity active;
    private final Handler h = new Handler(Looper.getMainLooper());
    /** Koptelefoon eruit / bluetooth weg: pauzeren in plaats van door de speaker (telefoon). */
    private final android.content.BroadcastReceiver noisy = new android.content.BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { if (created && !finished && !live) Mpv.prop("pause", "yes"); }
    };
    private boolean noisyReg;
    private String url, title, subUrl, subLang;
    private String subSize = "m", subPos = "low", subStyle = "white", aspectMode = "fit";
    private boolean noSub;          // NL volgens titel of categorie: niets downloaden, alleen een Nederlands spoor uit de stream zelf tonen
    private boolean nlPicked;
    private long startMs;
    private boolean tv, live;
    private volatile Thread subThread;
    /** Film/serie met ondertitel: de eerste seconden gepauzeerd blijven tot de ondertitel is toegevoegd (libass/fontconfig starten dan vóór het beeld loopt, niet erdoorheen). */
    private boolean subGate;
    private long gateAt;
    private boolean created, loaded, sawBusy, started, finished, subChecked, surfaceAttached, touchSeeking;
    private long openedAt, loadedAt, startedAt, lastInput;
    private double pos = -1, dur = -1;

    // live: zenderlijst, gids, terugkijken, timeshift  +  intro overslaan
    static final class Ch { String t, u; int x = -1, p = -1, a; }
    static final class Prov { String base, user, pass; }
    static final class Prog { String title, desc, startStr; long start, stop; }
    private final List<Ch> chans = new ArrayList<>();
    private final List<Prov> provs = new ArrayList<>();
    private final Map<String, Object[]> epgCache = new HashMap<>();
    private int cur;
    private String catchupExt = "m3u8", curUrl, curTitle;
    private boolean catchup, usedFast, triedOrig, streamDead, everStarted, panelShown, firstLoad = true;
    private double firstPos = -1, timeOff = Double.NaN;
    private long lastReload;
    private int introSecs, introEnd, introEndBase, tsMB, newIntroEnd;
    // intro-einde leren: waar de kijker na de intro verderkijkt
    private double lastPos = Double.NaN, learnLand = Double.NaN;
    private long lastPosAt, btnAt;
    private boolean learnDone, chapterEnd, chaptersChecked, wasBuf;
    // video-decoder: auto (mediacodec direct), copy (mediacodec-copy), sw (software); wordt per toestel onthouden
    private String hwdecPref = "auto";
    private boolean videoChecked, voDetached, hwdecKeyChecked;
    private String curVo = "gpu";                 // "gpu" of "mediacodec_embed" (decoder "direct")
    private TextView subOv;                       // eigen ondertitel-tekst voor de decoder "direct" (mpv tekent dan geen ondertitels)
    private String subOvText = "";
    private long subCodecAt;
    private boolean fpsDone, diDone, diOn;       // tv-beeld: verversing aanpassen / ontvlechten (live) per stream
    private int modeId = -1;
    private boolean fitted;
    private String fitKey = "";
    private boolean introDone, behindSeen;
    private String backMax;
    private long tuneUntil;
    private double tuneTarget;
    private String digitBuf = "";
    private Ch cuCh; private Prog cuProg; private int cuTry; private String cuAlt = "", cuUrlAlt = "";   // cuUrlAlt: terugkijken gestart vanuit het menu van de app (zonder zenderlijst): ander formaat als vangnet
    private final List<Prog> epgRows = new ArrayList<>();
    private boolean panelIsEpg;

    // opnemen van live tv (de opname loopt in RecordService en gaat door als je zapt of de speler sluit)
    private Button recB;
    private String recId = "";
    private long recT0, recWait;
    private volatile String curProg = "";
    private int recPre = 1, recPost = 5;                  // marge (minuten) vóór/na een geplande opname

    // afleveringen (series): vorige/volgende, lijst, outro-knop, afspeelsnelheid
    private final List<String> epLabels = new ArrayList<>();
    private int epIndex = -1, navTo = -1;
    private String navReq;
    private boolean outroKnown;      // uit TheIntroDB of hoofdstukken, niet de gok "laatste 40 s"
    private double outroAt = Double.NaN;
    private boolean panelEps;
    private float speed = 1f;
    private Button epPrevB, epNextB, epListB, outroB, cdNowB;
    private LinearLayout cdBox;
    private TextView cdV;
    private boolean cdActive, cdCancelled;   // aftelling (5 s) voor de volgende aflevering
    private int cdLeft;
    private double subDelay = 0;

    // ------------------------------------------------------------------ bediening
    private FrameLayout root;
    private SurfaceView surface;
    private LinearLayout top, bar;
    private TextView titleV, timeV, osdV;
    private ProgressBar spinner;
    private SeekBar seek;
    private Button playB, subB, audB, closeB, prevB, nextB, listB, epgB, liveB, introB;
    private Button restartB, favB;
    private long restartUntil;       // zolang staat "Vanaf begin" in beeld
    private boolean restartOffer;
    private final java.util.Set<Integer> favs = new java.util.HashSet<>(), favsAtStart = new java.util.HashSet<>();
    private TextView epgV, panelTitle;
    private LinearLayout panel;
    private ListView panelList;
    private RowAdapter adapter;
    private boolean barShown;
    private float density;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Android maakt deze activiteit opnieuw aan met de oude intent (na proces-kill of herstel van de taak): dat zou
        // zomaar de laatst bekeken aflevering starten. Een speler-sessie wordt nooit hersteld; de app opent altijd opnieuw.
        if (savedInstanceState != null) { finished = true; setResult(RESULT_CANCELED); finish(); return; }
        MpvActivity prev = active;
        if (prev != null && prev != this) prev.teardown();   // vorige speler (bv. vorige aflevering) eerst volledig vrijgeven
        active = this;
        Intent in = getIntent();
        url = in.getStringExtra("url");
        title = in.getStringExtra("title");
        subUrl = in.getStringExtra("subUrl");
        subLang = in.getStringExtra("subLang");
        noSub = in.getBooleanExtra("noSub", false);
        subSize = nz(in.getStringExtra("subSize"), "m"); subPos = nz(in.getStringExtra("subPos"), "low");
        subStyle = nz(in.getStringExtra("subStyle"), "white"); aspectMode = nz(in.getStringExtra("aspect"), "fit");
        startMs = in.getLongExtra("position", 0);
        restartOffer = startMs > 60000;
        for (String v : nz(in.getStringExtra("favIdx"), "").split(",")) if (v.matches("\\d+")) favsAtStart.add(Integer.parseInt(v));
        favs.addAll(favsAtStart);
        tv = in.getBooleanExtra("tv", false);
        live = in.getBooleanExtra("live", false);
        try {
            JSONObject m = new JSONObject(in.getStringExtra("introMap"));
            introImdb = m.getString("imdb"); introEps = m.getJSONObject("eps");
        } catch (Exception ignored) { introImdb = ""; introEps = null; }
        introSecs = in.getIntExtra("introSecs", 0);
        introEnd = in.getIntExtra("introEnd", 0); introEndBase = introEnd;
        if (in.getBooleanExtra("catchup", false) && !live) { catchup = true; cuUrlAlt = nz(in.getStringExtra("urlAlt")); }
        try {
            String el = in.getStringExtra("epLabels");
            epIndex = in.getIntExtra("epIndex", -1);
            if (el != null && !el.isEmpty()) { JSONArray a = new JSONArray(el); for (int i = 0; i < a.length(); i++) epLabels.add(a.optString(i)); }
        } catch (Throwable ignored) { epLabels.clear(); }
        if (epLabels.size() < 2 || epIndex < 0 || epIndex >= epLabels.size()) { epLabels.clear(); epIndex = -1; }
        tsMB = in.getIntExtra("tsMB", 0);
        recPre = Math.max(0, in.getIntExtra("recPre", 1)); recPost = Math.max(0, in.getIntExtra("recPost", 5));
        catchupExt = "ts";   // terugkijken: .ts als eerste keus (werkt bij providers waar .m3u8 niet start); .m3u8 is het vangnet
        curUrl = url; curTitle = title;
        String zf = in.getStringExtra("zapFile");
        if (zf != null && live) loadZap(zf, in.getIntExtra("zapIndex", 0));
        density = getResources().getDisplayMetrics().density * (tv ? 1.15f : 1f);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        getWindow().setFormat(android.graphics.PixelFormat.RGBA_8888);        // zoals mpvNova: anders blijft het beeld op sommige tv's (o.a. Philips) zwart
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.BLACK));
        buildUi();
        immersive();

        if (url == null || url.isEmpty()) { fail("geen adres", false); return; }
        if (!Mpv.load()) { fail("libmpv kon niet geladen worden (" + Mpv.error + ")", true); return; }
        try { initMpv(); } catch (Throwable t) { fail("mpv starten mislukt: " + t, true); return; }
        surface.getHolder().addCallback(this);
        openedAt = SystemClock.uptimeMillis();
        h.post(tick);
        refreshEpgLine();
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
        File fcc = new File(getFilesDir(), "fccache"); fcc.mkdirs();   // niet in cacheDir: Android (vooral tv) wist die map, dan bouwt fontconfig bij elke "eerste sessie" het fontcache opnieuw op
        x.append("<cachedir>").append(fcc.getPath()).append("</cachedir>\n");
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
        Mpv.up = true;
        try { registerReceiver(noisy, new android.content.IntentFilter(android.media.AudioManager.ACTION_AUDIO_BECOMING_NOISY)); noisyReg = true; } catch (Throwable ignored) { }
        // Zelfde voorbereiding als mpv for Android / MPVNova: config-map met cacert.pem + fonts.conf (libass/fontconfig), caches in cacheDir
        File cfg = prepareRuntime();
        Mpv.opt("config", "yes");
        Mpv.opt("config-dir", cfg.getPath());
        File gpuc = new File(getFilesDir(), "gpucache"); gpuc.mkdirs();       // blijvend (niet in cacheDir): gecompileerde shaders blijven bewaard
        Mpv.opt("gpu-shader-cache-dir", gpuc.getPath());
        Mpv.opt("icc-cache-dir", gpuc.getPath());
        Mpv.opt("tls-ca-file", new File(cfg, "cacert.pem").getPath());
        Mpv.opt("audio-set-media-role", "yes");
        if (!live) {   // diagnose-log voor films/series: Android/data/<app>/files/kinox-mpv.log (wordt elke sessie overschreven)
            try {
                File ld = getExternalFilesDir(null);
                if (ld != null) { Mpv.opt("log-file", new File(ld, "kinox-mpv.log").getPath()); Mpv.opt("msg-level", "all=v,ffmpeg=warn"); }
            } catch (Throwable ignored) { }
        }
        // Zowel mpv for Android als MPVNova starten ALTIJD met profile=fast (lichte shaders: bilinear, geen dither, geen HDR-piekberekening).
        // Zonder dit profiel gebruikt libmpv zware GPU-paden (dither met float-textures, compute-shaders voor HDR); de GPU van de Philips-oled
        // kan die niet renderen -> zwart beeld mét geluid, onafhankelijk van de gekozen decoder. De Changhong redt het wel.
        Mpv.opt("profile", "fast");
        Mpv.opt("vo", "gpu");
        Mpv.opt("gpu-context", "android");
        Mpv.opt("opengl-es", "yes");
        hwdecPref = loadHwdecPref();
        deintPref = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("deint", false);
        Mpv.opt("hwdec", hwdecValue(hwdecPref));
        Mpv.opt("hwdec-codecs", "h264,hevc,mpeg4,mpeg2video,vp8,vp9,av1");   // zelfde lijst als MPVNova (daar alleen op de Shield zonder mpeg2/mpeg4)
        Mpv.opt("ao", "audiotrack,opensles");
        passthrough = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("spdif", false);
        night = !passthrough && getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("night", false);
        if (passthrough) Mpv.opt("audio-spdif", SPDIF);
        if (night) Mpv.opt("af", NIGHT);
        Mpv.opt("tls-verify", "no");
        Mpv.opt("network-timeout", "30");
        Mpv.opt("cache", "yes");
        Mpv.opt("demuxer-max-bytes", tv ? "64MiB" : "160MiB");
        Mpv.opt("demuxer-max-back-bytes", tv ? "16MiB" : "48MiB");
        Mpv.opt("demuxer-readahead-secs", live ? "10" : "40");
        if (live) {
            // live: groot terugkijk-/pauzeer-buffer in het geheugen (timeshift) en snellere start
            // Maximaal: telefoon 1024 MB, tv 512 MB (de helft is terugspoelen, de andere helft vooruit lezen tijdens pauze).
            // Er wordt niets vooraf gereserveerd: libmpv vult de buffer pas naarmate je kijkt/pauzeert en geeft hem vrij bij zappen, sluiten
            // en bij terugkeren naar live (zie flushBackBuffer).
            int ts = Math.max(32, Math.min(tsMB > 0 ? tsMB : 32, tv ? 512 : 1024));
            backMax = (ts / 2) + "MiB";
            Mpv.opt("demuxer-max-bytes", (ts / 2) + "MiB");
            Mpv.opt("demuxer-max-back-bytes", backMax);
            Mpv.opt("demuxer-readahead-secs", "3600");            // blijf doorlezen tijdens pauze, tot de buffer vol is
            Mpv.opt("force-seekable", "yes");                      // terugspoelen binnen de buffer ook bij live streams
            Mpv.opt("cache-pause-initial", "no");                  // meteen beginnen met afspelen
            Mpv.opt("demuxer-lavf-analyzeduration", "1.5");        // minder lang proberen voor de eerste beelden
            Mpv.opt("demuxer-lavf-probesize", "1500000");
            Mpv.opt("stream-lavf-o", "reconnect=1,reconnect_streamed=1,reconnect_delay_max=5");
        }
        if (tv) applyMpvNovaDefaults();
        Mpv.opt("hls-bitrate", "max");                          // hoogste kwaliteit, net als de rest van Kino-X
        applyLook();
        if (noSub) Mpv.opt("sid", "no");                        // NL in de titel: geen anderstalig spoor; een Nederlands spoor kiest pickStreamDutch()
        else Mpv.opt("slang", "nl,nld,dut,nl-NL,nl-BE,en,eng"); // ingebouwd Nederlands spoor, anders Engels
        Mpv.opt("sub-scale-with-window", "yes");
        Mpv.opt("keep-open", "yes");                            // einde = stilstaan op laatste beeld → wij sluiten netjes af
        Mpv.opt("input-default-bindings", "no");
        Mpv.opt("osd-level", "0");
        Mpv.opt("save-position-on-quit", "no");
        Mpv.call("init");
        Mpv.opt("force-window", "no");
        Mpv.opt("idle", "yes");
    }

    /**
     * De standaardopties van MPVNova voor de tv (MPVView.initOptions / applyStandardDecoderTuning), zodat Kino-X zich op de tv hetzelfde gedraagt.
     * Bewust anders gelaten: tls-verify=no en input-default-bindings=no (IPTV-servers / eigen toetsafhandeling), en de cache-/startinstellingen
     * voor live tv en streams (readahead, probesize, timeshift).
     */
    private void applyMpvNovaDefaults() {
        try {   // beeldscherm-verversing doorgeven, zoals MPVNova (applyDisplayRefreshRate)
            float hz = getWindowManager().getDefaultDisplay().getMode().getRefreshRate();
            if (hz > 0) Mpv.opt("display-fps-override", String.format(Locale.US, "%.3f", hz));
        } catch (Throwable ignored) { }
        Mpv.opt("video-sync", "audio");
        Mpv.opt("interpolation", "no");
        Mpv.opt("deband", "no");
        Mpv.opt("vd-lavc-fast", "no");
        Mpv.opt("vd-lavc-skiploopfilter", "default");
        Mpv.opt("vd-lavc-threads", "0");
        Mpv.opt("framedrop", "vo");
        Mpv.opt("osd-on-seek", "no");
        Mpv.opt("osd-bar", "no");
        Mpv.opt("demuxer-mkv-subtitle-preroll", "yes");
        if (!live) Mpv.opt("demuxer-max-back-bytes", "64MiB");   // MPVNova: 64 MiB voor- én achteruit
    }

    private void loadFile() {
        if (loaded) return;
        loaded = true;
        startStream(url, title);
        firstLoad = false;
    }

    /** Xtream-live: ".ts" start veel sneller dan ".m3u8" (geen playlist + segmenten ophalen); bij mislukken vallen we terug op het origineel. */
    private static String fastLive(String u) {
        return u.replaceFirst("(?i)^(https?://.+?/live/[^/]+/[^/]+/[^/.?]+)\\.m3u8$", "$1.ts");
    }

    private void resetPlayback() {
        long now = SystemClock.uptimeMillis();
        loaded = true; started = false; sawBusy = false; subChecked = true; streamDead = false; subGate = false;
        loadedAt = now; openedAt = now; pos = -1; dur = -1; firstPos = -1; timeOff = Double.NaN;
        nlPicked = false;
        if (noSub) Mpv.prop("sid", "no");   // een eerder gekozen spoornummer niet meenemen naar de volgende stream
        introDone = false; tuneUntil = 0; outroAt = Double.NaN; outroKnown = false; behindSeen = false;
        videoChecked = false; hwdecKeyChecked = false; stallSince = 0; stallDropAt = 0;
        fpsDone = false; diDone = false;
        if (diOn) { diOn = false; Mpv.cmd("vf", "remove", "@kxdi"); }
        if (!"auto".equals(hwdecPref)) applyDecoder("auto");   // elke nieuwe stream begint weer automatisch (ook weer met de gewone video-uitvoer)
        introEnd = introEndBase; lastPos = Double.NaN; learnLand = Double.NaN; learnDone = false; chapterEnd = false; chaptersChecked = false; wasBuf = false; lastPosAt = 0;
    }

    private void startStream(String orig, String ttl) {
        curUrl = orig; curTitle = ttl;
        String target = orig.startsWith("file://") ? Uri.parse(orig).getPath() : orig;
        usedFast = false; triedOrig = false;
        if (live && !catchup) {
            String f = fastLive(target);
            if (!f.equals(target)) { usedFast = true; target = f; }
        }
        resetPlayback();
        introFrom = 0; introTo = 0;
        fetchIntro(orig);
        loadedAt = SystemClock.uptimeMillis();
        subChecked = !(firstLoad && !live && !catchup);   // alleen bij films/series een ondertitel zoeken
        // Ondertitel toevoegen start libass + fontconfig (lettertypen inlezen) in de kern van libmpv en houdt het beeld daar enkele
        // seconden tegen: bij de eerste serie na het opstarten (live tv heeft nooit een ondertitel) liep het beeld daardoor "heel traag".
        // Daarom: gepauzeerd starten, ondertitel direct toevoegen, pas daarna beginnen met afspelen (de spinner blijft zolang zichtbaar).
        subGate = !subChecked && subUrl != null && !subUrl.isEmpty();
        if (subGate) { Mpv.prop("pause", "yes"); gateAt = SystemClock.uptimeMillis(); }
        if (ttl != null && !ttl.isEmpty()) Mpv.prop("force-media-title", ttl);
        Mpv.prop("start", (!live && !catchup && firstLoad && startMs > 1000) ? String.format(Locale.US, "%.1f", startMs / 1000.0) : "none");
        Mpv.cmd("loadfile", target);
    }

    private void retryOriginal() {
        triedOrig = true; usedFast = false;
        String t = curUrl.startsWith("file://") ? Uri.parse(curUrl).getPath() : curUrl;
        resetPlayback();
        Mpv.cmd("loadfile", t);
    }

    // ------------------------------------------------------------------ oppervlak
    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        if (!created) return;
        try {
            Mpv.call("attachSurface", holder.getSurface());
            surfaceAttached = true;
            Mpv.opt("force-window", "yes");
            if (voDetached) { Mpv.prop("vo", curVo); voDetached = false; }   // alleen na een eerdere ontkoppeling; de eerste keer staat vo al goed (dubbel zetten start de weergave twee keer op)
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
        surfaceAttached = false; voDetached = true;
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
            if (!started && p >= 0 && loaded && !idle) { started = true; everStarted = true; startedAt = now; firstPos = p; if (catchup && cuTry == 1 && !cuAlt.isEmpty()) catchupExt = cuAlt; }
            if (started && Double.isNaN(timeOff) && live) {          // klok van de buffer afstemmen op de afspeelklok (live-rand = nu)
                double end = num(Mpv.get("demuxer-cache-time"));
                if (end > 0 && pos >= 0) timeOff = end - pos;
            }

            if (started && !live && !catchup && !"yes".equals(Mpv.get("pause")) && hasNextEp() && !cdActive && !cdCancelled
                    && outroStart() > 0 && outroKnown && dur > 0 && pos >= outroStart() && pos > dur * 0.5) startCountdown();
            if (started && restartOffer && !live && !catchup) { restartOffer = false; restartUntil = now + 10000; restartB.setVisibility(View.VISIBLE); }
            if (restartB.getVisibility() == View.VISIBLE && now > restartUntil) restartB.setVisibility(View.GONE);
            if (started && noSub && !nlPicked) { nlPicked = true; pickStreamDutch(); }
            if (started && !subChecked && (subGate || now - startedAt > 4000)) { subChecked = true; maybeAddSub(); }
            if (subGate) {
                Thread st = subThread;
                boolean busy = st != null && st.isAlive();
                if ((started && subChecked && (!busy || now - startedAt > 8000)) || now - gateAt > 20000) {
                    subGate = false;
                    Mpv.cmd("print-text", "KX: ondertitel klaar na " + (now - gateAt) + " ms, afspelen start");
                    Mpv.prop("pause", "no");
                }
            }
            if (started && "yes".equals(Mpv.get("eof-reached"))) { if (onEnd(now, true)) return; }
            else if (started && idle) { if (onEnd(now, false)) return; }
            else if (!streamDead) {
                if (loaded && idle && !started && (sawBusy || now - loadedAt > 8000)) { if (streamFailed("de stream kon niet geopend worden")) return; }
                else if (!started && usedFast && !triedOrig && now - loadedAt > 12000) retryOriginal();
                else if (!started && catchup && cuTry < 1 && now - loadedAt > 12000) catchupFallback();
                else if (!started && catchup && cuTry >= 1 && now - loadedAt > 15000) {
                    if (cuCh == null) { fail("terugkijken lukt niet bij deze provider", false); return; }   // vanuit het menu gestart: de app valt terug op de webspeler
                    osd("Terugkijken lukt niet bij deze provider — terug naar live"); goLive();
                }
                else if (!started && now - openedAt > 45000) { if (streamFailed("geen beeld na 45 s")) return; }
            }

            boolean paused = "yes".equals(Mpv.get("pause"));
            boolean buffering = "yes".equals(Mpv.get("paused-for-cache")) || "yes".equals(Mpv.get("seeking"));
            spinner.setVisibility((!started && !streamDead) || buffering || subGate ? View.VISIBLE : View.GONE);
            if (tv && iconId("kx_pause") != 0) setIcon(playB, paused ? "kx_play" : "kx_pause");
            else setTxt(playB, paused ? "▶" : "❚❚");
            if (live) {
                double b = behindLive();
                // weer op de live-rand na terugspoelen/pauzeren: het teruggespoelde geheugen meteen weer vrijgeven
                if (b > 3) behindSeen = true;
                else if (behindSeen && b < 2 && !paused) { behindSeen = false; flushBackBuffer(); }
                setTxt(timeV, b > 3 ? "⏪ −" + fmt(b) : "● LIVE");
                updateRecButton();
                liveB.setVisibility(b > 3 ? View.VISIBLE : View.GONE);
            } else if (dur > 0) {
                if (seek.getMax() != (int) dur) seek.setMax((int) dur);
                if (!touchSeeking && !seek.isFocused()) seek.setProgress((int) Math.max(0, pos));
                if (!touchSeeking) setTxt(timeV, fmt(pos) + " / " + fmt(dur));
            } else setTxt(timeV, fmt(pos));
            updateIntro(now);
            readChapters();
            checkVideo(now, paused, buffering);
            applyRememberedHwdec(now);
            tvPicture(now);
            deinterlaceCheck(now);
            checkStall(now, paused, buffering);
            updateOutro();
            if (barShown && !paused && !panelShown && now - lastInput > (tv ? 5000 : 4000)) hideBar();
            h.postDelayed(this, 500);
        }
    };

    /** Einde van de stream. true = activiteit is afgesloten. */
    private boolean onEnd(long now, boolean eof) {
        if (catchup && cuCh != null) { goLive(); return false; }   // terugkijken vanuit de speler: na afloop terug naar live
        if (live) {
            if (now - lastReload < 8000) { stopDead("Zender is gestopt"); return false; }
            lastReload = now;
            osd("Opnieuw verbinden…");
            reloadCurrent();
            return false;
        }
        boolean completed = eof || (dur > 0 && pos >= dur - Math.max(15, dur / 33));
        if (completed && hasNextEp()) {                  // Netflix-stijl: 5 s wachten met "nu" en "annuleren"
            if (!cdActive && !cdCancelled) startCountdown();
            return false;
        }
        done(completed);
        return true;
    }

    private boolean streamFailed(String msg) {
        if (catchup) {
            if (catchupFallback()) return false;
            if (cuCh == null) { fail(msg, false); return true; }
            osd("Terugkijken lukt niet bij deze provider — terug naar live");
            goLive();
            return false;
        }
        if (usedFast && !triedOrig) { retryOriginal(); return false; }
        if (everStarted) { stopDead("Zender niet te openen — kies een andere"); return false; }
        fail(msg, false);
        return true;
    }

    private void stopDead(String msg) { streamDead = true; spinner.setVisibility(View.GONE); osd(msg); showBar(); }

    private void reloadCurrent() { startStream(curUrl, curTitle); }

    /** Gooit de terugspoel-buffer weg (geheugen vrij) en laat hem daarna weer vanaf nul groeien. */
    private void flushBackBuffer() {
        if (!live || backMax == null) return;
        Mpv.prop("demuxer-max-back-bytes", "1MiB");
        h.postDelayed(() -> { if (!finished && created) Mpv.prop("demuxer-max-back-bytes", backMax); }, 2000);
    }

    /** Hoeveel seconden we achter de live-rand zitten (alleen live). */
    private double behindLive() {
        if (!started || pos < 0) return 0;
        double end = num(Mpv.get("demuxer-cache-time"));
        if (end > 0 && !Double.isNaN(timeOff)) return Math.max(0, end - timeOff - pos);
        return Math.max(0, (SystemClock.uptimeMillis() - startedAt) / 1000.0 - (pos - firstPos));
    }

    /** Hoeveel seconden er nog terug te spoelen is binnen de buffer; -1 = onbekend. */
    private double rewindable() {
        double st = num(Mpv.get("demuxer-cache-state/seekable-ranges/0/start"));
        if (st < 0 || Double.isNaN(timeOff)) return -1;
        return Math.max(0, pos - (st - timeOff));
    }

    /** OpenSubtitles-ondertitel toevoegen als de stream geen Nederlands spoor heeft (Engels alleen als er helemaal niets is). */
    private static boolean isDutchTrack(String lang, String title) {
        String s = (lang + " " + title).toLowerCase(Locale.ROOT);
        return s.startsWith("nl") || s.contains("nld") || s.contains("dut") || s.contains("nederland") || s.contains("vlaams") || s.contains("flemish");
    }

    /** NL-titel: zet het Nederlandse spoor uit de stream aan (liefst een volledig spoor, anders het geforceerde). */
    private void pickStreamDutch() {
        int n = (int) num(Mpv.get("track-list/count"));
        String full = null, forced = null;
        for (int i = 0; i < n; i++) {
            String k = "track-list/" + i + "/";
            if (!"sub".equals(Mpv.get(k + "type")) || !isDutchTrack(nz(Mpv.get(k + "lang")), nz(Mpv.get(k + "title")))) continue;
            if ("yes".equals(Mpv.get(k + "forced"))) { if (forced == null) forced = Mpv.get(k + "id"); }
            else if (full == null) full = Mpv.get(k + "id");
        }
        String id = full != null ? full : forced;
        if (id != null) Mpv.prop("sid", id);
    }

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
        if (!live && !catchup) {
            if (pms > 0) r.putExtra("position", (int) Math.min(pms, Integer.MAX_VALUE));
            if (dms > 0) r.putExtra("duration", (int) Math.min(dms, Integer.MAX_VALUE));
        }
        if (newIntroEnd > 0) r.putExtra("introEnd", newIntroEnd);
        if (cdCancelled && navReq == null) { navReq = "stop"; navTo = -1; }   // aftelling geannuleerd: de app mag niet zelf doorgaan met de volgende
        if (navReq != null) { r.putExtra("nav", navReq); r.putExtra("navTo", navTo); }
        if (!chans.isEmpty()) r.putExtra("zapIndex", cur);
        StringBuilder changes = new StringBuilder();   // "+3,-7": welke zenders in de speler wel/niet favoriet zijn gemaakt
        for (int i : favs) if (!favsAtStart.contains(i)) changes.append('+').append(i).append(',');
        for (int i : favsAtStart) if (!favs.contains(i)) changes.append('-').append(i).append(',');
        if (changes.length() > 0) r.putExtra("favChanges", changes.toString());
        r.putExtra("end_by", completed ? "playback_completion" : "user");
        setResult(RESULT_OK, r);
        // libmpv NU vrijgeven, niet pas in onDestroy: de app start meteen de volgende aflevering en onDestroy van deze
        // activiteit komt vaak ná onCreate van de volgende. Twee libmpv's tegelijk (singleton) = native crash.
        teardown();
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
        teardown();
        finish();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (created && !finished) Mpv.prop("pause", "yes");
    }

    /** Verlaat de gebruiker de speler (home, ander programma, scherm uit), dan stopt de sessie: niet blijven hangen in de taak. */
    @Override
    protected void onStop() {
        super.onStop();
        if (!finished && !isFinishing() && !isChangingConfigurations()) done(false);
    }

    /** Geeft libmpv vrij (één keer, alleen op de hoofdthread). */
    private void teardown() {
        h.removeCallbacksAndMessages(null);
        if (surface != null) surface.getHolder().removeCallback(this);
        detach();
        if (created) {
            created = false;
            try { Mpv.cmd("stop"); } catch (Throwable ignored) { }
            // een lopende sub-add-opdracht eerst laten eindigen: libmpv vernietigen terwijl een andere thread hem gebruikt crasht native
            Thread st = subThread; if (st != null && st.isAlive()) { try { st.join(2000); } catch (InterruptedException ignored) { } }
            Mpv.up = false;
            try { Mpv.call("destroy"); } catch (Throwable ignored) { }
        }
        if (noisyReg) { noisyReg = false; try { unregisterReceiver(noisy); } catch (Throwable ignored) { } }
        if (active == this) active = null;
    }

    @Override
    protected void onDestroy() {
        teardown();
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    // ------------------------------------------------------------------ bedienen
    private void togglePause() {
        if (subGate) { subGate = false; Mpv.prop("pause", "no"); osd("❚❚"); return; }   // wacht-pauze voor de ondertitel: gewoon beginnen
        Mpv.cmd("cycle", "pause");
        osd("yes".equals(Mpv.get("pause")) ? "▶" : "❚❚");
    }

    private void seekBy(int s) {
        if (!started) return;
        if (live) {                                   // timeshift: terug/vooruit binnen de buffer
            if (s > 0) {
                double b = behindLive();
                if (b < 2) { osd("● LIVE"); return; }
                s = (int) Math.min(s, Math.max(1, b - 1));
            } else {
                double r = rewindable();
                if (r >= 0 && r < 2) { osd("Verder terug kan niet"); return; }
                if (r >= 0) s = -(int) Math.min(-s, Math.max(1, r - 1));
            }
            Mpv.cmd("seek", String.valueOf(s), "relative");
            h.postDelayed(() -> { double b = behindLive(); osd(b > 3 ? "⏪ −" + fmt(b) : "● LIVE"); }, 300);
            return;
        }
        Mpv.cmd("seek", String.valueOf(s), "relative");
        double t = Math.max(0, pos + s);
        osd((s > 0 ? "+" : "−") + Math.abs(s) + " s   " + fmt(t) + (dur > 0 ? " / " + fmt(dur) : ""));
    }

    /** Terug naar de live-uitzending (na pauzeren/terugspoelen of terugkijken). */
    private void goLive() {
        if (catchup) {
            catchup = false; live = true; applyMode();
            if (!chans.isEmpty()) { switchTo(cur); return; }
            reloadCurrent(); return;
        }
        double end = num(Mpv.get("demuxer-cache-time"));
        if (end > 0) Mpv.cmd("seek", String.valueOf(end - 0.8), "absolute"); else { reloadCurrent(); return; }
        Mpv.prop("pause", "no");
        h.postDelayed(() -> { if (!finished && live && behindLive() > 8) reloadCurrent(); }, 3000);
    }

    // ------------------------------------------------------------------ intro overslaan (series)
    /** Tekst alleen vervangen als hij echt anders is: setText start anders ook bij dezelfde tekst een nieuwe layout-ronde. */
    private static void setTxt(android.widget.TextView t, CharSequence s) {
        if (t != null && !s.toString().contentEquals(t.getText())) t.setText(s);
    }

    private String introImdb = "";
    private JSONObject introEps;
    private double introFrom, introTo;   // seconden; introTo 0 = geen intro bekend, dus geen knop

    /** Vraagt begin en einde van de intro op bij TheIntroDB (op de achtergrond; antwoord voor een vorige aflevering telt niet). */
    private void fetchIntro(final String url) {
        final String ep = introEps == null ? "" : introEps.optString(url, "");
        final int c = ep.indexOf(':');
        if (c < 0 || introImdb.isEmpty()) return;
        final String req = "https://api.theintrodb.org/v4/media?imdb_id=" + introImdb + "&season=" + ep.substring(0, c) + "&episode=" + ep.substring(c + 1);
        new Thread(() -> {
            HttpURLConnection h = null;
            try {
                h = (HttpURLConnection) new URL(req).openConnection();
                h.setConnectTimeout(8000); h.setReadTimeout(8000);
                if (h.getResponseCode() != 200) return;
                java.io.ByteArrayOutputStream body = new java.io.ByteArrayOutputStream();
                try (InputStream is = h.getInputStream()) {
                    byte[] buf = new byte[8192];
                    for (int n; (n = is.read(buf)) > 0; ) body.write(buf, 0, n);
                }
                JSONObject all = new JSONObject(body.toString("UTF-8"));
                org.json.JSONArray in = all.optJSONArray("intro"), cr = all.optJSONArray("credits");
                final JSONObject i0 = in == null ? null : in.optJSONObject(0), c0 = cr == null ? null : cr.optJSONObject(0);
                final double from = i0 == null ? 0 : i0.optLong("start_ms", 0) / 1000.0, to = i0 == null ? 0 : i0.optLong("end_ms", 0) / 1000.0;
                final double credits = c0 == null ? 0 : c0.optLong("start_ms", 0) / 1000.0;
                runOnUiThread(() -> {
                    if (!url.equals(curUrl)) return;
                    if (to > from + 3) { introFrom = from; introTo = to; }
                    if (credits > 60) { outroAt = credits; outroKnown = true; }
                });
            } catch (Exception ignored) {
            } finally { if (h != null) h.disconnect(); }
        }).start();
    }

    private void updateIntro(long now) {
        boolean can = !live && !catchup && started;
        if (can && introTo > 0 && pos >= introFrom && pos < introTo - 2)   // alleen tijdens de intro zelf
            { setTxt(introB, "Intro overslaan ⏭"); introB.setVisibility(View.VISIBLE); }
        else introB.setVisibility(View.GONE);
    }


    // ------------------------------------------------------------------ afleveringen: vorige / volgende / lijst / outro
    private boolean hasEps() { return !epLabels.isEmpty() && !live && !catchup; }
    private boolean hasNextEp() { return hasEps() && epIndex < epLabels.size() - 1; }
    private boolean hasPrevEp() { return hasEps() && epIndex > 0; }

    /** Naar een andere aflevering: de speler sluit netjes en de app start die aflevering (zie openExternal in app.js). */
    private void navigate(int to) {
        if (finished || !hasEps() || to < 0 || to >= epLabels.size() || to == epIndex) return;
        navReq = to == epIndex + 1 ? "next" : to == epIndex - 1 ? "prev" : "goto";
        navTo = to;
        done(to == epIndex + 1 && inOutro());       // vanaf de outro naar de volgende telt als uitgekeken
    }

    /** Begin van de aftiteling: een hoofdstuk "Outro/Credits/…" als het bestand dat heeft, anders de laatste 40 s. -1 = onbekend/geen. */
    private double outroStart() {
        if (!Double.isNaN(outroAt)) return outroAt;
        if (!started || dur <= 0) return -1;
        double best = -1;
        int n = (int) num(Mpv.get("chapter-list/count"));
        for (int i = 0; i < n; i++) {
            String t = nz(Mpv.get("chapter-list/" + i + "/title")).toLowerCase(Locale.ROOT);
            if (!t.matches(".*(outro|credits|aftiteling|generiek|ending|end card|closing).*")) continue;
            double at = num(Mpv.get("chapter-list/" + i + "/time"));
            if (at > dur * 0.5 && (best < 0 || at < best)) best = at;
        }
        if (best >= 0) outroKnown = true;
        if (best < 0 && dur > 300) best = dur - 40;
        outroAt = best;
        return best;
    }

    private boolean inOutro() {
        if (!hasEps() || !started || dur <= 0 || pos < 0) return false;
        double o = outroStart();
        return o > 0 && pos >= o;
    }

    private final Runnable cdRun = new Runnable() {
        @Override public void run() {
            if (!cdActive || finished) return;
            if (--cdLeft <= 0) { cdActive = false; startNext(); return; }
            cdUpdate();
            h.postDelayed(this, 1000);
        }
    };

    private void cdUpdate() {
        cdV.setText("Volgende aflevering over " + cdLeft + " s\n" + (epIndex + 1 < epLabels.size() ? epLabels.get(epIndex + 1) : ""));
    }

    private void startCountdown() {
        cdActive = true; cdLeft = outroKnown ? 10 : 5;
        hideBar();
        outroB.setVisibility(View.GONE);
        cdUpdate();
        cdBox.setVisibility(View.VISIBLE);
        if (tv) cdNowB.requestFocus();
        h.postDelayed(cdRun, 1000);
    }

    private void cancelCountdown() {
        cdActive = false; cdCancelled = true;
        h.removeCallbacks(cdRun);
        cdBox.setVisibility(View.GONE);
        showBar();
    }

    /** Volgende aflevering na het einde van deze (telt als uitgekeken). */
    private void startNext() {
        if (finished || !hasNextEp()) return;
        navReq = "next"; navTo = epIndex + 1;
        done(true);
    }

    /** "Volgende aflevering"-knop: alleen in beeld tijdens de outro. */
    private void updateOutro() {
        if (outroB == null) return;
        boolean show = hasNextEp() && inOutro() && !finished && !cdActive;
        int vis = show ? View.VISIBLE : View.GONE;
        if (outroB.getVisibility() != vis) { outroB.setVisibility(vis); if (show && tv && barShown) outroB.requestFocus(); }
    }

    private static String delayLabel(double d) {
        return (d > 0.001 ? "+" : d < -0.001 ? "−" : "") + String.format(Locale.US, "%.1f", Math.abs(d)).replace('.', ',') + " s";
    }

    /** Ondertitels vertragen (+) of vervroegen (−), in stappen van 0,1 / 0,5 s. */
    private void subSync() {
        lastInput = SystemClock.uptimeMillis();
        final TextView val = new TextView(this);
        val.setTextSize(tv ? 22 : 20); val.setGravity(Gravity.CENTER); val.setTypeface(Typeface.DEFAULT_BOLD);
        val.setText(delayLabel(subDelay));
        final TextView hint = new TextView(this);
        hint.setText("Ondertitel te laat? Kies −.  Te vroeg? Kies +.");
        hint.setTextSize(tv ? 15 : 13); hint.setGravity(Gravity.CENTER); hint.setAlpha(0.7f);
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        double[] steps = { -0.5, -0.1, 0, 0.1, 0.5 };
        String[] names = { "−0,5", "−0,1", "Reset", "+0,1", "+0,5" };
        for (int i = 0; i < steps.length; i++) {
            final double st = steps[i];
            Button b = new Button(this);
            b.setAllCaps(false); b.setText(names[i]); b.setMinWidth(0); b.setMinimumWidth(0);
            b.setOnClickListener(x -> {
                subDelay = st == 0 ? 0 : Math.round((subDelay + st) * 10) / 10.0;
                subDelay = Math.max(-60, Math.min(60, subDelay));
                Mpv.prop("sub-delay", String.format(Locale.US, "%.1f", subDelay));
                val.setText(delayLabel(subDelay));
                lastInput = SystemClock.uptimeMillis();
            });
            row.addView(b, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(12), dp(20), dp(4));
        box.addView(val); box.addView(row); box.addView(hint);
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Ondertitel-synchronisatie")
                .setView(box)
                .setPositiveButton("Klaar", null)
                .setOnDismissListener(d -> immersive())
                .show();
    }

    private static String nz(String s, String d) { return s == null || s.isEmpty() ? d : s; }

    /** Ondertitelgrootte/-positie/-stijl en beeldverhouding uit de app-instellingen (vóór het starten van mpv). */
    private void applyLook() {
        double k = subSize.equals("s") ? 0.8 : subSize.equals("l") ? 1.3 : subSize.equals("xl") ? 1.7 : 1.0;
        int pos = subPos.equals("high") ? 82 : subPos.equals("mid") ? 92 : 100;
        boolean yellow = subStyle.startsWith("yellow"), box = subStyle.endsWith("box");
        if (k != 1.0) Mpv.opt("sub-scale", String.format(Locale.US, "%.2f", k));
        if (pos != 100) Mpv.opt("sub-pos", String.valueOf(pos));
        if (yellow) Mpv.opt("sub-color", "#FFFFE600");
        if (box) { Mpv.opt("sub-border-style", "opaque-box"); Mpv.opt("sub-back-color", "#B8000000"); }
        // ingebouwde (ASS-)ondertitels volgen de keuze alleen als we dat afdwingen
        if (yellow || box) Mpv.opt("sub-ass-override", "force"); else if (k != 1.0 || pos != 100) Mpv.opt("sub-ass-override", "scale");
        applyAspect(false);   // altijd expliciet zetten, ook bij "Aanpassen" (zoals MPVNova)
    }

    /** Beeldverhouding precies zoals MPVNova (aspectRatioMpvOptions): aanpassen = container-verhouding, geen override, geen panscan. */
    private void applyAspect(boolean live) {
        boolean fit = aspectMode.equals("fit"), fill = aspectMode.equals("fill");
        String[][] o = {
            { "video-aspect-method", (fit || fill) ? "container" : "hybrid" },
            { "video-aspect-override", fit || fill ? "no" : aspectMode.equals("169") ? "16:9" : "4:3" },
            { "panscan", fill ? "1" : "0" },
        };
        for (String[] kv : o) { if (live) Mpv.prop(kv[0], kv[1]); else Mpv.opt(kv[0], kv[1]); }
    }

    // ------------------------------------------------------------------ video-decoder (zwart beeld met geluid)
    private static final String PREFS = "kinox_player";

    private String loadHwdecPref() {
        String p = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("hwdec", "");
        if (!p.isEmpty()) return p;
        // Altijd automatisch (snelste pad, zoals MPVNova). Een eerder bewaarde globale keuze negeren we: wie per stream een andere decoder
        // nodig heeft, krijgt die per stream onthouden (zie rememberHwdec); één lastige stream zet niet meer alles op "kopie".
        return "auto";
    }

    private static String hwdecValue(String p) {
        return "sw".equals(p) ? "no" : "copy".equals(p) ? "mediacodec-copy" : "direct".equals(p) ? "mediacodec" : "mediacodec,mediacodec-copy";
    }

    private static String hwdecLabel(String p) {
        return "sw".equals(p) ? "software" : "copy".equals(p) ? "hardware (kopie)" : "direct".equals(p) ? "direct naar scherm (zonder GPU)" : "automatisch (hardware)";
    }

    /** Zet de decoder voor DEZE stream (niet meer globaal). remember: onthoud de keuze voor streams met dezelfde codec/profiel/resolutie. */
    private void setHwdec(String p, boolean remember) {
        if (remember) rememberHwdec(p);
        applyDecoder(p);
        Mpv.cmd("seek", String.format(Locale.US, "%.1f", Math.max(0, pos)), "absolute+exact");   // decoder opnieuw opstarten op dezelfde plek
        if ("direct".equals(p)) h.postDelayed(verifyEmbed, 2000);
    }

    /** Zet decoder (hwdec) en video-uitvoer (vo) voor de gekozen modus. "direct" = vo mediacodec_embed: de decoder schrijft zonder GPU rechtstreeks naar het scherm. */
    private void applyDecoder(String p) {
        hwdecPref = p;
        if (diOn && !("copy".equals(p) || "sw".equals(p))) applyDeint(false);
        String vo = "direct".equals(p) ? "mediacodec_embed" : "gpu";
        Mpv.prop("hwdec", hwdecValue(p));
        if (!vo.equals(curVo)) { Mpv.prop("vo", vo); curVo = vo; }
        if ("direct".equals(p)) startSubOverlay(); else stopSubOverlay();
    }

    /** Werkt "direct" echt (zit mediacodec_embed in deze libmpv en start hij)? Zo niet: terug naar kopie en dat onthouden. */
    private final Runnable verifyEmbed = new Runnable() {
        @Override public void run() {
            if (finished || !"direct".equals(hwdecPref)) return;
            if ("mediacodec_embed".equals(Mpv.get("current-vo"))) return;
            setHwdec("copy", true);
            osd("Direct naar scherm werkt hier niet: terug naar hardware (kopie)");
        }
    };

    // ------------------------------------------------------------------ eigen ondertitels (alleen bij decoder "direct")
    private final Runnable subPoll = new Runnable() {
        @Override public void run() {
            if (finished || !Mpv.up || !"direct".equals(hwdecPref) || subOv == null) return;
            long now = SystemClock.uptimeMillis();
            String t = Mpv.get("sub-text");
            t = t == null ? "" : t.replace("\r", "").trim();
            if (!t.equals(subOvText)) {
                subOvText = t;
                subOv.setText(t);
                subOv.setVisibility(t.isEmpty() ? View.GONE : View.VISIBLE);
            }
            if (now - subCodecAt > 1000) {   // beeld-ondertitels (PGS/DVD/DVB) hebben geen tekst: dan de gewone decoder gebruiken
                subCodecAt = now;
                String c = Mpv.get("current-tracks/sub/codec");
                if (c != null && !c.isEmpty()) {
                    c = c.toLowerCase(Locale.US);
                    if (c.contains("pgs") || c.contains("dvd_sub") || c.contains("dvb_sub") || c.contains("dvbsub") || c.contains("xsub") || c.equals("dvdsub")) {
                        setHwdec("copy", true);
                        osd("Beeld-ondertitel: gewone decoder gebruikt");
                        return;
                    }
                }
            }
            h.postDelayed(this, 150);
        }
    };

    private void startSubOverlay() { h.removeCallbacks(subPoll); subCodecAt = 0; h.post(subPoll); }

    private void stopSubOverlay() {
        h.removeCallbacks(subPoll);
        subOvText = "";
        if (subOv != null) { subOv.setText(""); subOv.setVisibility(View.GONE); }
    }

    /** Herkenning van "dezelfde soort stream": codec + profiel + afmetingen + pixelformaat van de bron. Leeg zolang dat nog niet bekend is. */
    private String streamKey() {
        String codec = Mpv.get("current-tracks/video/codec"), w = Mpv.get("current-tracks/video/demux-w"), hh = Mpv.get("current-tracks/video/demux-h");
        if (codec == null || codec.isEmpty() || w == null || w.isEmpty() || hh == null || hh.isEmpty()) return "";
        String prof = Mpv.get("current-tracks/video/codec-profile"), pf = Mpv.get("video-dec-params/hw-pixelformat");
        if (pf == null || pf.isEmpty()) pf = Mpv.get("video-dec-params/pixelformat");
        return codec + "|" + (prof == null ? "" : prof) + "|" + w + "x" + hh + "|" + (pf == null ? "" : pf);
    }

    private void rememberHwdec(String p) {
        String k = streamKey(); if (k.isEmpty()) return;
        android.content.SharedPreferences.Editor e = getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        if ("auto".equals(p)) e.remove("hw:" + k); else e.putString("hw:" + k, p);
        e.apply();
    }

    /** Kort na de start: kennen we deze soort stream al als "automatisch geeft problemen"? Dan meteen de onthouden decoder gebruiken. */
    private void applyRememberedHwdec(long now) {
        if (hwdecKeyChecked || !started || now - startedAt < 300) return;
        String k = streamKey(); if (k.isEmpty()) { if (now - startedAt > 4000) hwdecKeyChecked = true; return; }
        hwdecKeyChecked = true;
        String saved = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("hw:" + k, "");
        if (!saved.isEmpty() && !saved.equals(hwdecPref)) { setHwdec(saved, false); osd("Decoder: " + hwdecLabel(saved) + " (onthouden voor deze stream)"); }
    }

    /** Geavanceerd: decoder, ontvlechten (alleen als dat kan) en ondertitel-synchronisatie. */
    private void advancedMenu() {
        lastInput = SystemClock.uptimeMillis();
        final List<String> items = new ArrayList<>();
        final List<Runnable> actions = new ArrayList<>();
        items.add("⛶ Beeld: " + ASPECT_LABELS[aspectIndex()]); actions.add(this::pickAspect);
        if (!live && !catchup) { items.add("⚡ Snelheid: " + speedLabel(speed)); actions.add(this::pickSpeed); }
        items.add("🌙 Nachtmodus: " + (night ? "aan" : "uit")); actions.add(() -> setAudio(!night, false));
        items.add("🔊 Audio-passthrough: " + (passthrough ? "aan" : "uit")); actions.add(() -> setAudio(false, !passthrough));
        items.add("🎞 Decoder: " + hwdecLabel(hwdecPref)); actions.add(this::pickHwdec);
        if (deintOk()) { items.add("▤ Ontvlechten: " + (deintPref ? "aan" : "uit")); actions.add(this::toggleDeint); }
        if (!live && !catchup) { items.add("⏱ Ondertitel-sync: " + delayLabel(subDelay)); actions.add(this::subSync); }
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Geavanceerd")
                .setItems(items.toArray(new String[0]), (d, w) -> actions.get(w).run())
                .setOnDismissListener(d -> immersive())
                .show();
    }

    private static final String SPDIF = "ac3,eac3,dts", NIGHT = "lavfi=[dynaudnorm=f=250:g=15:p=0.9]";
    private boolean night, passthrough;

    private void setAudio(boolean nightOn, boolean passOn) {
        night = nightOn; passthrough = passOn;
        getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("night", night).putBoolean("spdif", passthrough).apply();
        Mpv.prop("audio-spdif", passthrough ? SPDIF : "");
        Mpv.prop("af", night ? NIGHT : "");
        osd(passthrough ? "Passthrough aan: geen geluid? Zet hem weer uit" : night ? "Nachtmodus aan" : "Gewoon geluid");
    }

    private void pickHwdec() {
        final String[] values = { "auto", "copy", "sw", "direct" };
        String[] labels = new String[values.length];
        int checked = 0;
        for (int i = 0; i < values.length; i++) {
            labels[i] = hwdecLabel(values[i]);
            if (values[i].equals(hwdecPref)) checked = i;
        }
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Decoder")
                .setSingleChoiceItems(labels, checked, (d, w) -> {
                    d.dismiss();
                    if (values[w].equals(hwdecPref)) return;
                    setHwdec(values[w], true);
                    osd("Decoder: " + hwdecLabel(hwdecPref) + ("auto".equals(hwdecPref) ? "" : " (onthouden voor deze soort stream)"));
                })
                .setOnDismissListener(d -> immersive())
                .show();
    }

    /** Beeld ontbreekt terwijl het geluid loopt (decoder levert geen beelden)? Dan automatisch de volgende decoder proberen en onthouden. */
    private void checkVideo(long now, boolean paused, boolean buffering) {
        if (videoChecked || !started || paused || buffering || pos < 3 || now - startedAt < 6000 || "direct".equals(hwdecPref)) return;
        videoChecked = true;
        String vid = Mpv.get("vid");
        if (vid == null || vid.isEmpty() || "no".equals(vid)) return;                       // radio / alleen geluid
        if ("yes".equals(Mpv.get("current-tracks/video/albumart"))) return;                  // hoesafbeelding
        String w = Mpv.get("video-params/w");
        if (w != null && !w.isEmpty() && num(Mpv.get("estimated-vf-fps")) > 0) return;      // beeld komt gewoon binnen
        if ("sw".equals(hwdecPref)) return;                                                  // dit is al de laatste mogelijkheid
        setHwdec("auto".equals(hwdecPref) ? "copy" : "sw", true);
        osd("Geen beeld: decoder gewisseld naar " + hwdecLabel(hwdecPref));
        videoChecked = false; startedAt = now;                                               // en daarna nog eens controleren
    }

    private long stallSince, stallDropAt; private double stallDrops;

    /**
     * Beeld loopt vast of valt weg terwijl het geluid doorloopt (typisch voor de snelle decoder "automatisch" op sommige tv's)?
     * Dan schakelen we vanzelf naar de robuuste decoder (kopie) en onthouden dat. Twee signalen:
     * - de beeldsnelheid (estimated-vf-fps) blijft 5 seconden onder 2 terwijl de klok loopt, of
     * - er worden in 4 seconden meer dan 40 beelden weggegooid door de decoder.
     * Een groene balk of half zwart beeld is niet te meten; daarom is "kopie" op tv ook de standaard.
     */
    private void checkStall(long now, boolean paused, boolean buffering) {
        if (!"auto".equals(hwdecPref) || !started || paused || buffering || pos < 2 || now - startedAt < 4000) { stallSince = 0; return; }
        if (!"no".equals(Mpv.get("core-idle"))) { stallSince = 0; return; }                   // wacht op cache / zoekt: geen vastloper
        String vid = Mpv.get("vid");
        if (vid == null || vid.isEmpty() || "no".equals(vid) || "yes".equals(Mpv.get("current-tracks/video/albumart"))) { stallSince = 0; return; }
        boolean bad = false;
        double fps = num(Mpv.get("estimated-vf-fps"));
        if (fps >= 0 && fps < 2) {
            if (stallSince == 0) stallSince = now;
            if (now - stallSince > 5000) bad = true;
        } else stallSince = 0;
        double drops = Math.max(0, num(Mpv.get("decoder-frame-drop-count")));
        if (stallDropAt == 0 || now - stallDropAt > 4000) {
            if (stallDropAt != 0 && drops - stallDrops > 40) bad = true;
            stallDropAt = now; stallDrops = drops;
        }
        if (!bad) return;
        stallSince = 0; stallDropAt = 0;
        setHwdec("copy", true);
        osd("Beeld haperde: decoder gewisseld naar " + hwdecLabel(hwdecPref));
        startedAt = now;
    }

    // ------------------------------------------------------------------ tv-beeld: verversing, schalen door de tv, ontvlechten
    private static double snapFps(double v) {
        double[] std = { 23.976, 24, 25, 29.97, 30, 50, 59.94, 60 };
        for (double x : std) if (Math.abs(v - x) < 1.2) return x;
        return 0;
    }

    private void tvPicture(long now) {
        if (!started || finished || !tv) return;
        if (!fpsDone) {   // 1) schermverversing laten aansluiten bij de beeldsnelheid van de stream (24p film, 25/50 Hz tv, ...)
            double f = num(Mpv.get("container-fps"));
            if (f <= 0) f = num(Mpv.get("current-tracks/video/demux-fps"));
            if (f <= 0 && now - startedAt > 6000) f = snapFps(num(Mpv.get("estimated-vf-fps")));
            if (f >= 10 && f <= 125) { fpsDone = true; matchRefresh(f); }
            else if (now - startedAt > 15000) fpsDone = true;
        }
        fitSurface();
    }

    /** Vraagt de tv om een beeldmodus met (een veelvoud van) de beeldsnelheid van de stream: geen gestotter meer bij 24p-films op een OLED. */
    private void matchRefresh(double fps) {
        if (Build.VERSION.SDK_INT < 23) return;
        try {
            android.view.Display d = getWindowManager().getDefaultDisplay();
            android.view.Display.Mode cur = d.getMode(), best = null;
            double bs = 1e9;
            for (android.view.Display.Mode m : d.getSupportedModes()) {
                if (m.getPhysicalWidth() != cur.getPhysicalWidth() || m.getPhysicalHeight() != cur.getPhysicalHeight()) continue;
                double r = m.getRefreshRate();
                for (int k = 1; k <= 5; k++) {
                    double diff = Math.abs(r / k - fps);
                    if (diff < 0.12) { double sc = k * 10 + diff; if (sc < bs) { bs = sc; best = m; } break; }
                }
            }
            if (best == null || best.getModeId() == cur.getModeId() || best.getModeId() == modeId) return;
            modeId = best.getModeId();
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.preferredDisplayModeId = best.getModeId();
            getWindow().setAttributes(lp);
            Mpv.prop("display-fps-override", String.format(Locale.US, "%.3f", best.getRefreshRate()));
            if (Build.VERSION.SDK_INT >= 30 && surface != null) {
                try { surface.getHolder().getSurface().setFrameRate((float) fps, android.view.Surface.FRAME_RATE_COMPATIBILITY_FIXED_SOURCE); } catch (Throwable ignored) { }
            }
        } catch (Throwable ignored) { }
    }

    /**
     * Staat het venster op 4K en is de video kleiner, dan laten we mpv op (minstens 1080p) van de video renderen en schaalt de tv-chip het
     * naar het scherm: mooier dan de GPU en minder werk voor de GPU. Op tv's met een 1080p-venster (veel Android TV's) verandert er niets.
     */
    private void fitSurface() {
        if (surface == null || root == null) return;
        int sw = root.getWidth(), sh = root.getHeight();
        double dw = num(Mpv.get("video-params/dw")), dh = num(Mpv.get("video-params/dh")), vh = num(Mpv.get("video-params/h"));
        boolean off = "direct".equals(hwdecPref) || sh <= 1100 || sw <= 0 || dw <= 0 || dh <= 0 || vh <= 0;
        double a = aspectMode.equals("169") ? 16.0 / 9 : aspectMode.equals("43") ? 4.0 / 3 : dw / Math.max(1, dh), sa = (double) sw / Math.max(1, sh);
        boolean fill = aspectMode.equals("fill"), widthLimited = fill ? a < sa : a > sa;
        int w = off ? 0 : (int) Math.round(widthLimited ? sw : sh * a), hh = off ? 0 : (int) Math.round(widthLimited ? sw / a : sh);
        int bh = off ? 0 : (int) Math.max(1080, Math.round(vh)), bw = (int) Math.round(bh * a);
        if (!off && bh >= hh * 0.95) off = true;   // geen winst: gewoon op schermformaat
        String key = off ? "off" : w + "x" + hh + ">" + bw + "x" + bh;
        if (key.equals(fitKey)) return;
        if (off && !fitted) { fitKey = key; return; }   // nog nooit aangepast: niets doen
        fitKey = key; fitted = !off;
        try {
            if (off) {
                surface.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                surface.getHolder().setSizeFromLayout();
            } else {
                surface.setLayoutParams(new FrameLayout.LayoutParams(w, hh, Gravity.CENTER));
                surface.getHolder().setFixedSize(bw, bh);
            }
        } catch (Throwable ignored) { }
    }

    // ------------------------------------------------------------------ ontvlechten (optie bij live tv met decoder "kopie"/software)
    private boolean deintPref;

    /** Het ontvlechtfilter heeft beelden in het werkgeheugen nodig: alleen bij live/terugkijken en decoder kopie of software. */
    private boolean deintOk() { return (live || catchup) && ("copy".equals(hwdecPref) || "sw".equals(hwdecPref)); }

    private void applyDeint(boolean on) {
        if (on == diOn) return;
        if (on) {
            double vh = num(Mpv.get("video-params/h"));
            Mpv.cmd("vf", "add", "@kxdi:yadif=mode=" + (vh > 0 && vh <= 576 ? 1 : 0) + ":deint=all");   // SD: 50 halve beelden/s, HD: 25 hele beelden/s
        } else Mpv.cmd("vf", "remove", "@kxdi");
        diOn = on;
    }

    private void toggleDeint() {
        deintPref = !deintPref;
        getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("deint", deintPref).apply();   // blijft voor alle zenders aan/uit staan
        applyDeint(deintPref && deintOk());
        osd("Ontvlechten: " + (deintPref ? "aan" : "uit"));
    }

    /** Staat ontvlechten aan en kan het, dan wordt het filter bij elke nieuwe stream (zender) vanzelf weer gezet zodra het beeld bekend is. */
    private void deinterlaceCheck(long now) {
        if (!deintPref || diOn || !deintOk() || !started || now - startedAt < 1500) return;
        if (num(Mpv.get("video-params/h")) <= 0) return;
        applyDeint(true);
    }

    private static final String[] ASPECTS = { "fit", "fill", "169", "43" };
    private static final String[] ASPECT_LABELS = { "Aanpassen", "Vullen (bijsnijden)", "16:9 uitgerekt", "4:3" };
    private static final float[] SPEEDS = { 0.75f, 1f, 1.25f, 1.5f, 2f };

    private int aspectIndex() {
        for (int k = 0; k < ASPECTS.length; k++) if (ASPECTS[k].equals(aspectMode)) return k;
        return 0;
    }

    private static String speedLabel(float v) { return String.valueOf(v).replace(".0", "") + "×"; }

    private void pickAspect() {
        choose("Beeld", ASPECT_LABELS, aspectIndex(), i -> {
            aspectMode = ASPECTS[i];
            applyAspect(true);
            fitKey = "";   // oppervlak opnieuw uitrekenen
            osd("Beeld: " + ASPECT_LABELS[i]);
        });
    }

    private void pickSpeed() {
        String[] labels = new String[SPEEDS.length];
        int checked = 1;
        for (int k = 0; k < SPEEDS.length; k++) { labels[k] = speedLabel(SPEEDS[k]); if (SPEEDS[k] == speed) checked = k; }
        choose("Snelheid", labels, checked, i -> {
            speed = SPEEDS[i];
            Mpv.prop("speed", String.format(Locale.US, "%.2f", speed));
            osd("Snelheid " + speedLabel(speed));
        });
    }

    private interface Picked { void at(int i); }   // eigen type: werkt ook op oudere Android-tv's

    private void choose(String title, String[] labels, int checked, Picked pick) {
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(title)
                .setSingleChoiceItems(labels, checked, (d, w) -> { d.dismiss(); pick.at(w); })
                .setOnDismissListener(d -> immersive())
                .show();
    }

    private void openEpisodes() {
        if (!hasEps()) return;
        epgRows.clear();
        List<String> t = new ArrayList<>(); List<Integer> k = new ArrayList<>();
        for (int i = 0; i < epLabels.size(); i++) { t.add((i == epIndex ? "▶  " : "") + epLabels.get(i)); k.add(i == epIndex ? 2 : 0); }
        panelTitle.setText("☰ Afleveringen");
        adapter.set(t, k);
        openPanel(false);
        panelEps = true;
        panelList.setSelection(Math.max(0, epIndex - 3));
    }

    private void introPress() {
        if (live || catchup || !started || introTo <= 0 || pos >= introTo) return;
        Mpv.cmd("seek", String.format(Locale.US, "%.1f", dur > 60 ? Math.min(introTo, dur - 5) : introTo), "absolute");
        Mpv.prop("pause", "no");
        osd("Intro overgeslagen");
        introB.setVisibility(View.GONE);
        lastInput = SystemClock.uptimeMillis();
    }

    /** Waar eindigt de intro? Hoofdstukmarkeringen van het bestand, als TheIntroDB niets weet. */
    private void detectChapters() {
        try {
            int n = (int) num(Mpv.get("chapter-list/count"));
            for (int i = 0; i < n - 1; i++) {
                String t = String.valueOf(Mpv.get("chapter-list/" + i + "/title")).toLowerCase(Locale.ROOT);
                if (t.contains("intro") || t.contains("opening") || t.contains("titelmuziek") || t.matches("^op\\d*$")) {
                    double end = num(Mpv.get("chapter-list/" + (i + 1) + "/time"));
                    if (end > 5 && introTo <= 0) { introFrom = Math.max(0, num(Mpv.get("chapter-list/" + i + "/time"))); introTo = end; }
                    return;
                }
            }
        } catch (Exception ignored) { }
    }

    private void readChapters() {
        if (live || catchup || !started || chaptersChecked || pos < 0) return;
        chaptersChecked = true;
        detectChapters();
    }

    // ------------------------------------------------------------------ zenders, gids, terugkijken
    private void loadZap(String file, int idx) {
        try (java.io.FileInputStream in = new java.io.FileInputStream(file)) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
            byte[] b = new byte[16384]; int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            JSONObject j = new JSONObject(o.toString("UTF-8"));
            JSONArray pa = j.optJSONArray("prov"), ca = j.optJSONArray("ch");
            if (pa != null) for (int i = 0; i < pa.length(); i++) {
                JSONObject x = pa.getJSONObject(i); Prov pv = new Prov();
                pv.base = x.optString("base", "").replaceAll("/+$", ""); pv.user = x.optString("user", ""); pv.pass = x.optString("pass", "");
                provs.add(pv);
            }
            if (ca != null) for (int i = 0; i < ca.length(); i++) {
                JSONObject x = ca.getJSONObject(i); Ch c = new Ch();
                c.t = x.optString("t", ""); c.u = x.optString("u", ""); c.x = x.optInt("x", -1); c.p = x.optInt("p", -1); c.a = x.optInt("a", 0);
                if (!c.u.isEmpty()) chans.add(c);
            }
            cur = Math.max(0, Math.min(idx, chans.size() - 1));
        } catch (Throwable ignored) { chans.clear(); }
    }

    private boolean zapMode() { return chans.size() > 1; }

    private boolean epgAvail() {
        if (chans.isEmpty()) return false;
        Ch c = chans.get(cur);
        return c.x >= 0 && c.p >= 0 && c.p < provs.size();
    }

    private void zap(int d) { if (zapMode()) switchTo(cur + d); }

    private int prevCh = -1;
    private Button lastB;
    private LinearLayout zapBox;
    private TextView zapTitle, zapNow;
    private ProgressBar zapBar;
    private final Runnable zapHide = () -> { if (zapBox != null) zapBox.setVisibility(View.GONE); };

    private void lastChannel() {
        if (zapMode() && prevCh >= 0 && prevCh != cur) switchTo(prevCh);
        else osd("Nog geen vorige zender");
    }

    /** Informatiebalk bij zappen: nummer en zender, nu en straks, voortgang van het programma. */
    private void restart() {
        Mpv.cmd("seek", "0", "absolute");
        Mpv.prop("pause", "no");
        restartB.setVisibility(View.GONE);
        osd("Vanaf het begin");
    }

    private void updateFavButton() { setTxt(favB, favs.contains(cur) ? "★ Favoriet" : "☆ Favoriet"); }

    private void toggleFavChannel() {
        if (!favs.remove(cur)) favs.add(cur);
        updateFavButton();
        osd(favs.contains(cur) ? "Toegevoegd aan favoriete zenders" : "Verwijderd uit favorieten");
    }

    private void showZap(String title) {
        if (barShown) return;
        if (zapBox == null) {
            zapBox = new LinearLayout(this);
            zapBox.setOrientation(LinearLayout.VERTICAL);
            zapBox.setPadding(dp(24), dp(14), dp(24), dp(16));
            zapBox.setBackground(round(0xEE151921, 20));
            zapTitle = new TextView(this); zapTitle.setTextColor(Color.WHITE); zapTitle.setTextSize(tv ? 24 : 18); zapTitle.setSingleLine(true);
            zapNow = new TextView(this); zapNow.setTextColor(0xCCFFFFFF); zapNow.setTextSize(tv ? 16 : 13); zapNow.setMaxLines(2);
            zapBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
            zapBar.setMax(1000); zapBar.setProgressTintList(ColorStateList.valueOf(Color.WHITE));
            zapBox.addView(zapTitle); zapBox.addView(zapNow); zapBox.addView(zapBar);
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
            lp.setMargins(dp(32), 0, dp(32), dp(24));
            addContentView(zapBox, lp);
        }
        zapTitle.setText(title); zapNow.setText(""); zapBar.setVisibility(View.GONE);
        zapBox.setVisibility(View.VISIBLE);
        h.removeCallbacks(zapHide); h.postDelayed(zapHide, 5000);
    }

    private void switchTo(int idx) {
        if (chans.isEmpty()) return;
        int n = chans.size();
        final int next = ((idx % n) + n) % n;
        if (next != cur && live) prevCh = cur;
        cur = next;
        updateFavButton();
        Ch c = chans.get(cur);
        catchup = false; live = true;
        applyMode();
        titleV.setText(c.t);
        epgV.setText(""); curProg = "";
        showZap((cur + 1) + " · " + c.t);
        startStream(c.u, c.t);
        refreshEpgLine();
    }

    private static String enc(String v) {
        try { return URLEncoder.encode(v, "UTF-8").replace("+", "%20"); } catch (Exception e) { return v; }
    }

    private static String httpGet(String u, int timeout) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(timeout); c.setReadTimeout(timeout);
        c.setRequestProperty("User-Agent", "KinoX");
        c.setInstanceFollowRedirects(true);
        try (InputStream in = c.getInputStream()) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
            byte[] b = new byte[16384]; int n; long tot = 0;
            while ((n = in.read(b)) > 0) { o.write(b, 0, n); tot += n; if (tot > 8_000_000) break; }
            return o.toString("UTF-8");
        } finally { c.disconnect(); }
    }

    private static String b64(String t) {
        if (t == null || t.isEmpty()) return "";
        if (!t.matches("[A-Za-z0-9+/=]+") || t.length() % 4 != 0) return t;
        try {
            String d = new String(Base64.decode(t, Base64.DEFAULT), "UTF-8");
            for (int i = 0; i < d.length(); i++) { char ch = d.charAt(i); if (ch < 9 || ch == '\uFFFD') return t; }
            return d;
        } catch (Throwable e) { return t; }
    }

    private static List<Prog> parseEpg(String body) throws Exception {
        List<Prog> out = new ArrayList<>();
        JSONArray a = new JSONObject(body).optJSONArray("epg_listings");
        if (a == null) return out;
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT);
        for (int i = 0; i < a.length(); i++) {
            JSONObject r = a.optJSONObject(i); if (r == null) continue;
            Prog p = new Prog();
            p.title = b64(r.optString("title", "")); p.desc = b64(r.optString("description", ""));
            p.startStr = r.optString("start", "");
            p.start = r.optLong("start_timestamp", 0); p.stop = r.optLong("stop_timestamp", 0);
            try { if (p.start <= 0 && !p.startStr.isEmpty()) p.start = f.parse(p.startStr).getTime() / 1000; } catch (Throwable ignored) { }
            try { if (p.stop <= 0) p.stop = f.parse(r.optString("end", "")).getTime() / 1000; } catch (Throwable ignored) { }
            if (!p.title.isEmpty() && p.start > 0 && p.stop > p.start) out.add(p);
        }
        Collections.sort(out, new Comparator<Prog>() { @Override public int compare(Prog x, Prog y) { return Long.compare(x.start, y.start); } });
        return out;
    }

    /** Programma's van een zender; short = alleen nu/straks (snel), anders de hele gids incl. archief. */
    private List<Prog> epgFor(Ch c, boolean shortOnly) {
        if (c.x < 0 || c.p < 0 || c.p >= provs.size()) return new ArrayList<>();
        Prov pv = provs.get(c.p);
        String key = (shortOnly ? "s" : "f") + c.p + ":" + c.x;
        synchronized (epgCache) {
            Object[] e = epgCache.get(key);
            if (e != null && System.currentTimeMillis() - (Long) e[0] < 5 * 60000L) { @SuppressWarnings("unchecked") List<Prog> l = (List<Prog>) e[1]; return l; }
        }
        String api = pv.base + "/player_api.php?username=" + enc(pv.user) + "&password=" + enc(pv.pass);
        List<Prog> out = new ArrayList<>();
        if (!shortOnly) { try { out = parseEpg(httpGet(api + "&action=get_simple_data_table&stream_id=" + c.x, 25000)); } catch (Throwable ignored) { } }
        if (out.isEmpty()) { try { out = parseEpg(httpGet(api + "&action=get_short_epg&stream_id=" + c.x + "&limit=" + (shortOnly ? 4 : 60), 20000)); } catch (Throwable ignored) { } }
        synchronized (epgCache) { epgCache.put(key, new Object[]{ System.currentTimeMillis(), out }); }
        return out;
    }

    private static String hhmm(long t) { return new SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date(t * 1000)); }

    private void refreshEpgLine() {
        if (!epgAvail()) return;
        final Ch c = chans.get(cur); final int idx = cur;
        new Thread(() -> {
            List<Prog> l = epgFor(c, true);
            long now = System.currentTimeMillis() / 1000;
            Prog nu = null, nx = null;
            for (Prog p : l) { if (p.start <= now && p.stop > now) nu = p; else if (p.start > now && nx == null) nx = p; }
            curProg = nu != null ? nu.title : "";
            final String line = (nu != null ? "Nu: " + nu.title + " (" + hhmm(nu.start) + "–" + hhmm(nu.stop) + ")" : "") + (nx != null ? (nu != null ? "  ·  " : "") + "Straks: " + nx.title + " (" + hhmm(nx.start) + ")" : "");
            final long from = nu != null ? nu.start : 0, to = nu != null ? nu.stop : 0;
            runOnUiThread(() -> {
                if (finished || idx != cur || !live) return;
                epgV.setText(line);
                if (zapBox == null) return;
                zapNow.setText(line);
                if (to > from) {
                    zapBar.setProgress((int) Math.max(0, Math.min(1000, (System.currentTimeMillis() / 1000 - from) * 1000 / (to - from))));
                    zapBar.setVisibility(View.VISIBLE);
                }
            });
        }, "kx-epg").start();
    }

    private String catchupUrl(Ch c, Prog p) { return catchupUrl(c, p, catchupExt); }

    private String catchupUrl(Ch c, Prog p, String ext) {
        Prov pv = provs.get(c.p);
        String st = p.startStr != null && p.startStr.matches("^\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d.*")
                ? p.startStr.substring(0, 10) + ":" + p.startStr.substring(11, 13) + "-" + p.startStr.substring(14, 16)
                : new SimpleDateFormat("yyyy-MM-dd:HH-mm", Locale.ROOT).format(new Date(p.start * 1000));
        long mins = Math.max(1, (long) Math.ceil((p.stop - p.start) / 60.0));
        return pv.base + "/timeshift/" + enc(pv.user) + "/" + enc(pv.pass) + "/" + mins + "/" + st + "/" + c.x + "." + ext;
    }

    private void playCatchup(Ch c, Prog p) {
        catchup = true; live = false; applyMode();
        String ttl = c.t + " — " + p.title;
        titleV.setText(ttl); epgV.setText("⏪ Terugkijken · " + hhmm(p.start) + "–" + hhmm(p.stop));
        seek.setMax(1); seek.setProgress(0);
        osd("⏪ " + p.title);
        cuCh = c; cuProg = p; cuTry = 0; cuAlt = "";
        startStream(catchupUrl(c, p), ttl);
    }

    /** Terugkijken startte niet: eenmalig het andere formaat (.ts / .m3u8) proberen. */
    private boolean catchupFallback() {
        if (cuTry >= 1) return false;
        if (cuCh == null || cuProg == null) {          // gestart vanuit het menu: alleen het meegegeven andere formaat
            cuTry = 1;
            if (cuUrlAlt.isEmpty()) return false;
            osd("Terugkijken: ander formaat proberen…");
            startStream(cuUrlAlt, curTitle);
            return true;
        }
        cuTry++;
        cuAlt = catchupExt.equals("ts") ? "m3u8" : "ts";
        osd("Terugkijken: formaat ." + cuAlt + " proberen…");
        startStream(catchupUrl(cuCh, cuProg, cuAlt), curTitle);
        return true;
    }

    /** Past de knoppen aan op live / terugkijken / film. */
    private void applyMode() {
        seek.setVisibility(live ? View.INVISIBLE : View.VISIBLE);
        seek.setFocusable(!live);
        int zv = zapMode() ? View.VISIBLE : View.GONE;
        prevB.setVisibility(zv); nextB.setVisibility(zv); lastB.setVisibility(zv); favB.setVisibility(zv); if (zv == View.VISIBLE) updateFavButton(); listB.setVisibility(zv);
        epgB.setVisibility(epgAvail() ? View.VISIBLE : View.GONE);
        liveB.setVisibility(catchup && !chans.isEmpty() ? View.VISIBLE : View.GONE);
        if (!live) liveB.setText("● Naar live"); else liveB.setText("⏭ Live");
        if (recB != null) recB.setVisibility(live ? View.VISIBLE : View.GONE);
        if (live || catchup) { introB.setVisibility(View.GONE); outroB.setVisibility(View.GONE); }
        epPrevB.setVisibility(hasPrevEp() ? View.VISIBLE : View.GONE);
        epNextB.setVisibility(hasNextEp() ? View.VISIBLE : View.GONE);
        epListB.setVisibility(hasEps() ? View.VISIBLE : View.GONE);
    }

    // ------------------------------------------------------------------ zijpaneel: zenderlijst + gids
    private final class RowAdapter extends BaseAdapter {
        final List<String> text = new ArrayList<>(); final List<Integer> kind = new ArrayList<>();   // 0 gewoon, 1 kop, 2 nu/huidige, 3 gedimd
        void set(List<String> t, List<Integer> k) { text.clear(); kind.clear(); text.addAll(t); kind.addAll(k); notifyDataSetChanged(); }
        @Override public int getCount() { return text.size(); }
        @Override public Object getItem(int i) { return text.get(i); }
        @Override public long getItemId(int i) { return i; }
        @Override public boolean areAllItemsEnabled() { return false; }
        @Override public boolean isEnabled(int i) { return kind.get(i) != 1; }
        @Override public View getView(int i, View v, ViewGroup parent) {
            TextView t = v instanceof TextView ? (TextView) v : new TextView(MpvActivity.this);
            int k = kind.get(i);
            t.setText(text.get(i));
            t.setTextSize(tv ? 18 : 15);
            t.setPadding(dp(16), dp(k == 1 ? 14 : 10), dp(12), dp(k == 1 ? 4 : 10));
            t.setTypeface(k == 2 || k == 1 ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
            t.setTextColor(k == 1 ? 0xFFF5A524 : k == 2 ? Color.WHITE : k == 3 ? 0x88FFFFFF : 0xFFE6E6E6);
            t.setSingleLine(true);
            t.setEllipsize(android.text.TextUtils.TruncateAt.END);
            return t;
        }
    }

    private void openPanel(boolean epg) {
        panelIsEpg = epg; panelEps = false; panelShown = true;
        hideBar();
        panel.setVisibility(View.VISIBLE);
        panelList.requestFocus();
    }

    private void closePanel() {
        panelShown = false;
        panel.setVisibility(View.GONE);
        root.requestFocus();
        immersive();
    }

    private void openChannelList() {
        if (!zapMode()) return;
        epgRows.clear();
        List<String> t = new ArrayList<>(); List<Integer> k = new ArrayList<>();
        for (int i = 0; i < chans.size(); i++) { t.add((i + 1) + "  " + chans.get(i).t); k.add(i == cur ? 2 : 0); }
        panelTitle.setText("☰ Zenders");
        adapter.set(t, k);
        openPanel(false);
        panelList.setSelection(Math.max(0, cur - 3));
        panelList.setItemChecked(cur, false);
    }

    private void openEpg() {
        if (!epgAvail()) { showBar(); return; }
        final Ch c = chans.get(cur); final int idx = cur;
        epgRows.clear();
        panelTitle.setText("📅 " + c.t);
        List<String> t = new ArrayList<>(); List<Integer> k = new ArrayList<>();
        t.add("Gids laden…"); k.add(3);
        adapter.set(t, k);
        openPanel(true);
        new Thread(() -> {
            final List<Prog> l = epgFor(c, false);
            runOnUiThread(() -> { if (!finished && panelShown && panelIsEpg && idx == cur) fillEpg(c, l); });
        }, "kx-epg-full").start();
    }

    private boolean archiveOk(Ch c, Prog p) {
        long now = System.currentTimeMillis() / 1000;
        return c.a > 0 && p.stop <= now + 60 && p.start > now - c.a * 86400L - 3600;
    }

    private void fillEpg(Ch c, List<Prog> l) {
        epgRows.clear();
        List<String> t = new ArrayList<>(); List<Integer> k = new ArrayList<>();
        if (l.isEmpty()) { t.add("Geen programmagids beschikbaar voor deze zender."); k.add(3); epgRows.add(null); adapter.set(t, k); return; }
        long now = System.currentTimeMillis() / 1000;
        SimpleDateFormat df = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT), nl = new SimpleDateFormat("EEEE d MMMM", new Locale("nl", "NL"));
        String last = ""; int nowPos = -1;
        for (Prog p : l) {
            String day = df.format(new Date(p.start * 1000));
            if (!day.equals(last)) {
                last = day;
                String today = df.format(new Date(now * 1000)), yest = df.format(new Date((now - 86400) * 1000)), tom = df.format(new Date((now + 86400) * 1000));
                t.add(day.equals(today) ? "Vandaag" : day.equals(yest) ? "Gisteren" : day.equals(tom) ? "Morgen" : nl.format(new Date(p.start * 1000)));
                k.add(1); epgRows.add(null);
            }
            boolean isNow = p.start <= now && p.stop > now, past = p.stop <= now, ok = archiveOk(c, p);
            if (isNow) nowPos = t.size();
            t.add(rowText(c, p, now));
            k.add(isNow ? 2 : (past && ok) ? 0 : p.start > now ? 0 : 3);
            epgRows.add(p);
        }
        adapter.set(t, k);
        if (nowPos >= 0) panelList.setSelection(Math.max(0, nowPos - 2));
    }

    /** Tekst van één gidsregel; toekomstige programma's tonen of ze al gepland zijn om op te nemen. */
    private String rowText(Ch c, Prog p, long now) {
        boolean isNow = p.start <= now && p.stop > now, past = p.stop <= now, ok = archiveOk(c, p);
        String mark = isNow ? "   ● nu" : past && ok ? "   ⏪" : "";
        if (p.start > now) mark = RecordManager.find(this, c.u, p.start) != null ? "   ⏺ gepland ✔" : "   ⏺";
        return hhmm(p.start) + "   " + p.title + mark;
    }

    /** Tik op een programma dat nog moet beginnen: opname plannen (nog eens tikken = annuleren). */
    private void toggleSchedule(Ch c, Prog p, int pos) {
        JSONObject have = RecordManager.find(this, c.u, p.start);
        if (have != null) {
            RecordService.stop(have.optString("id"));
            RecordManager.remove(this, have.optString("id"), false);
            osd("Opname geannuleerd");
        } else {
            askNotifications();
            RecordManager.add(this, c.t + " — " + p.title, c.u, p.start - recPre * 60L, p.stop + recPost * 60L, p.start, p.stop);
            osd("⏺ Opname gepland: " + p.title + " (" + hhmm(p.start) + ")" + (RecordManager.canExact(this) ? "" : "\n(Staat er een wekker-icoon in de statusbalk? Zet in de Android-instellingen \"Alarmen en herinneringen\" aan voor Kino-X)"));
        }
        if (pos >= 0 && pos < adapter.text.size()) { adapter.text.set(pos, rowText(c, p, System.currentTimeMillis() / 1000)); adapter.notifyDataSetChanged(); }
    }

    private void askNotifications() {
        try {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[]{ "android.permission.POST_NOTIFICATIONS" }, 4711);
        } catch (Throwable ignored) { }
    }

    /** ⏺ in de bediening: de zender nu opnemen (loopt door in de achtergrond) of de lopende opname stoppen. */
    private void toggleRecord() {
        if (!live) return;
        if (!recId.isEmpty()) {
            if (recActive()) { RecordService.stop(recId); recId = ""; osd("⏹ Opname bewaard — te vinden bij ⏺ Opnames in Kino-X"); updateRecButton(); return; }
            recId = "";
        }
        String ttl = curTitle != null && !curTitle.isEmpty() ? curTitle : title;
        String prog = curProg;
        if (prog != null && !prog.isEmpty() && ttl != null && !ttl.contains(prog)) ttl = ttl + " — " + prog;
        askNotifications();
        JSONObject o = RecordManager.startNow(this, ttl, curUrl, 0);
        recId = o.optString("id"); recT0 = SystemClock.uptimeMillis(); recWait = recT0 + 6000;
        osd("⏺ Opname gestart — loopt door als je zapt of de speler sluit. Stoppen: ⏹");
        updateRecButton();
    }

    private boolean recActive() {
        if (recId.isEmpty()) return false;
        JSONObject o = RecordManager.get(this, recId);
        String st = o == null ? "" : o.optString("status");
        return "planned".equals(st) || "recording".equals(st);
    }

    private void updateRecButton() {
        if (recB == null) return;
        if (!recId.isEmpty()) {
            if (recActive()) { recB.setText("⏹ " + fmt((SystemClock.uptimeMillis() - recT0) / 1000.0)); return; }
            JSONObject o = RecordManager.get(this, recId);
            if (o != null && "error".equals(o.optString("status"))) osd("Opnemen mislukt: " + o.optString("msg"));
            recId = "";
        }
        recB.setText("⏺ Opnemen");
    }

    private void onPanelClick(int pos) {
        lastInput = SystemClock.uptimeMillis();
        if (panelEps) { closePanel(); if (pos != epIndex) navigate(pos); return; }
        if (!panelIsEpg) { closePanel(); if (pos != cur || catchup) switchTo(pos); return; }
        if (pos < 0 || pos >= epgRows.size() || epgRows.get(pos) == null || chans.isEmpty()) return;
        Prog p = epgRows.get(pos); Ch c = chans.get(cur);
        long now = System.currentTimeMillis() / 1000;
        if (p.start <= now && p.stop > now) { closePanel(); if (catchup) goLive(); else osd("Je kijkt al live"); }
        else if (p.stop <= now && archiveOk(c, p)) { closePanel(); playCatchup(c, p); }
        else if (p.start > now) toggleSchedule(c, p, pos);
        else osd("Terugkijken niet beschikbaar");
    }

    private final Runnable digitGo = () -> {
        int n = -1;
        try { n = Integer.parseInt(digitBuf) - 1; } catch (Exception ignored) { }
        digitBuf = ""; osdV.setVisibility(View.GONE);
        if (n >= 0 && n < chans.size()) switchTo(n); else osd("Geen zender");
    };

    private void digit(int d) {
        digitBuf += d;
        if (digitBuf.length() > 4) digitBuf = digitBuf.substring(digitBuf.length() - 4);
        osdV.setText(digitBuf); osdV.setVisibility(View.VISIBLE);
        h.removeCallbacks(osdOff); h.removeCallbacks(digitGo); h.postDelayed(digitGo, 1400);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (e.getAction() != KeyEvent.ACTION_DOWN) {
            if (k == KeyEvent.KEYCODE_BACK) return true;
            if (cdActive) return super.dispatchKeyEvent(e);
            if (panelShown) return super.dispatchKeyEvent(e);
            if (!barShown && isOurKey(k)) return true;   // bij ons al afgehandeld
            return super.dispatchKeyEvent(e);
        }
        lastInput = SystemClock.uptimeMillis();
        if (cdActive) {                                   // aftelling: terug = annuleren, rest gaat naar de knoppen
            if (k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_ESCAPE) { cancelCountdown(); return true; }
            return super.dispatchKeyEvent(e);
        }
        if (panelShown) {                                 // zenderlijst / gids open: lijst krijgt de toetsen
            if (k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_ESCAPE || k == KeyEvent.KEYCODE_MENU || k == KeyEvent.KEYCODE_GUIDE || k == KeyEvent.KEYCODE_INFO) { closePanel(); return true; }
            return super.dispatchKeyEvent(e);
        }
        if (k >= KeyEvent.KEYCODE_0 && k <= KeyEvent.KEYCODE_9 && zapMode()) { digit(k - KeyEvent.KEYCODE_0); return true; }
        if (k >= KeyEvent.KEYCODE_NUMPAD_0 && k <= KeyEvent.KEYCODE_NUMPAD_9 && zapMode()) { digit(k - KeyEvent.KEYCODE_NUMPAD_0); return true; }
        switch (k) {
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE:
                if (barShown && tv) hideBar(); else done(false);
                return true;
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_PAGE_UP:
            case KeyEvent.KEYCODE_MEDIA_NEXT:
                if (zapMode()) { zap(1); return true; }
                if (hasNextEp()) { navigate(epIndex + 1); return true; }
                break;
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_PAGE_DOWN:
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                if (zapMode()) { zap(-1); return true; }
                if (hasPrevEp()) { navigate(epIndex - 1); return true; }
                break;
            case KeyEvent.KEYCODE_LAST_CHANNEL:
                if (zapMode()) { lastChannel(); return true; }
                break;
            case KeyEvent.KEYCODE_GUIDE:
                if (epgAvail()) { openEpg(); return true; }
                break;
            case KeyEvent.KEYCODE_TV:
                if (zapMode()) { openChannelList(); return true; }
                break;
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
            case KeyEvent.KEYCODE_MEDIA_RECORD: if (live) { toggleRecord(); return true; } break;
        }
        if (!barShown && k == KeyEvent.KEYCODE_DPAD_UP && restartB.getVisibility() == View.VISIBLE) { restart(); return true; }
        if (!barShown) {
            int rep = e.getRepeatCount(), step = rep > 12 ? 60 : rep > 4 ? 30 : 10;
            switch (k) {
                case KeyEvent.KEYCODE_DPAD_LEFT: seekBy(-step); return true;
                case KeyEvent.KEYCODE_DPAD_RIGHT: seekBy(step); return true;
                case KeyEvent.KEYCODE_DPAD_CENTER:
                case KeyEvent.KEYCODE_ENTER:
                case KeyEvent.KEYCODE_NUMPAD_ENTER:
                    if (rep == 0) {
                        // zoals Netflix op tv: staat er een "Intro overslaan"/"Volgende aflevering"-knop in beeld, dan doet OK dat direct
                        if (outroB.getVisibility() == View.VISIBLE) navigate(epIndex + 1);
                        else if (tv && introB.getVisibility() == View.VISIBLE) introPress();
                        else { togglePause(); showBar(); }
                    }
                    return true;
                case KeyEvent.KEYCODE_DPAD_UP:
                case KeyEvent.KEYCODE_DPAD_DOWN:
                    if (zapMode()) { zap(k == KeyEvent.KEYCODE_DPAD_UP ? 1 : -1); return true; }   // live: ▲ volgende, ▼ vorige zender
                    showBar(); return true;
                case KeyEvent.KEYCODE_MENU:
                case KeyEvent.KEYCODE_INFO:
                    if (epgAvail()) { openEpg(); return true; }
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
    public void onBackPressed() { if (cdActive) cancelCountdown(); else if (panelShown) closePanel(); else done(false); }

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
        surface = new SurfaceView(this);
        root.addView(surface, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // ondertitels voor de decoder "direct" (mpv tekent die dan niet): positie/grootte/kleur volgen de instellingen
        subOv = new TextView(this);
        double sk = subSize.equals("s") ? 0.8 : subSize.equals("l") ? 1.3 : subSize.equals("xl") ? 1.7 : 1.0;
        float lowPct = subPos.equals("high") ? 0.18f : subPos.equals("mid") ? 0.08f : 0f;
        subOv.setTextSize((float) (24 * (tv ? 1.25 : 1.0) * sk));
        subOv.setTextColor(subStyle.startsWith("yellow") ? 0xFFFFE600 : Color.WHITE);
        subOv.setGravity(Gravity.CENTER);
        subOv.setTypeface(Typeface.DEFAULT_BOLD);
        if (subStyle.endsWith("box")) { subOv.setBackground(round(0xB8000000, 8)); subOv.setPadding(dp(14), dp(4), dp(14), dp(4)); }
        else subOv.setShadowLayer(dp(4), 0, dp(1), Color.BLACK);
        subOv.setVisibility(View.GONE);
        FrameLayout.LayoutParams sl = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        sl.bottomMargin = Math.round(getResources().getDisplayMetrics().heightPixels * (0.06f + lowPct));
        sl.leftMargin = sl.rightMargin = dp(64);
        root.addView(subOv, sl);

        spinner = new ProgressBar(this);
        spinner.setIndeterminateTintList(ColorStateList.valueOf(tv ? Color.WHITE : 0xFFF5A524));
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
        top.setOrientation(LinearLayout.VERTICAL);
        top.setPadding(dp(24), dp(18), dp(24), dp(28));
        top.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{ 0xCC000000, 0x00000000 }));
        titleV = new TextView(this);
        titleV.setText(title == null ? "" : title);
        titleV.setTextColor(Color.WHITE);
        titleV.setTextSize(tv ? 22 : 17);
        titleV.setTypeface(Typeface.DEFAULT_BOLD);
        titleV.setSingleLine(true);
        if (!tv) top.addView(titleV);
        epgV = new TextView(this);
        epgV.setTextColor(0xCCFFFFFF);
        epgV.setTextSize(tv ? 16 : 13);
        epgV.setSingleLine(true);
        if (!tv) top.addView(epgV);
        else {
            android.widget.TextClock clock = new android.widget.TextClock(this);
            clock.setTextColor(Color.WHITE); clock.setTextSize(20); clock.setGravity(Gravity.END);
            clock.setShadowLayer(dp(4), 0, dp(1), Color.BLACK);
            top.addView(clock, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        root.addView(top, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));

        // onderbalk: tijd + tijdlijn + knoppen
        bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.VERTICAL);
        bar.setPadding(dp(24), dp(36), dp(24), dp(18));
        bar.setBackground(new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, new int[]{ 0xE6000000, 0x00000000 }));

        if (tv) {   // zwevend, afgerond paneel met titel linksboven, zoals MPVNova
            bar.setPadding(dp(28), dp(18), dp(28), dp(16));
            GradientDrawable pane = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{ 0xE812151B, 0xF2151921 });
            pane.setCornerRadius(dp(28)); pane.setStroke(dp(1), 0x2EFFFFFF);
            bar.setBackground(pane);
            bar.addView(titleV); bar.addView(epgV);
        }

        LinearLayout seekRow = new LinearLayout(this);
        seekRow.setGravity(Gravity.CENTER_VERTICAL);
        seek = new SeekBar(this);
        seek.setFocusable(!live);
        seek.setProgressTintList(ColorStateList.valueOf(tv ? Color.WHITE : 0xFFF5A524));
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
        if (!tv) seekRow.addView(timeV);   // op tv rechts naast de knoppen
        bar.addView(seekRow);

        LinearLayout btns = new LinearLayout(this);
        btns.setGravity(Gravity.CENTER_VERTICAL);
        btns.setPadding(0, dp(8), 0, 0);
        playB = btn(btns, "❚❚", v -> togglePause());
        prevB = btn(btns, "⏮", v -> zap(-1));
        nextB = btn(btns, "⏭", v -> zap(1));
        lastB = btn(btns, "⇄ Vorige", v -> lastChannel());
        favB = btn(btns, "☆ Favoriet", v -> toggleFavChannel());
        epPrevB = btn(btns, "⏮ Vorige afl.", v -> navigate(epIndex - 1));
        epNextB = btn(btns, "Volgende afl. ⏭", v -> navigate(epIndex + 1));
        liveB = btn(btns, "⏭ Live", v -> goLive());
        recB = btn(btns, "⏺ Opnemen", v -> toggleRecord());
        View gap = new View(this);
        btns.addView(gap, new LinearLayout.LayoutParams(0, 1, 1));
        listB = btn(btns, "☰ Zenders", v -> openChannelList());
        epListB = btn(btns, "☰ Afleveringen", v -> openEpisodes());
        epgB = btn(btns, "📅 Gids", v -> openEpg());
        subB = btn(btns, "Ondertitels", v -> pickTrack("sub"));
        audB = btn(btns, "Audio", v -> pickTrack("audio"));
        advB = btn(btns, "⚙ Geavanceerd", v -> advancedMenu());
        closeB = btn(btns, "✕ Sluiten", v -> done(false));
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        hs.setFillViewport(true);
        hs.addView(btns, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        FrameLayout.LayoutParams barLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        if (tv) {
            barLp.setMargins(dp(32), 0, dp(32), dp(24));
            hintV = new TextView(this);   // naam van de knop met focus (de knoppen zelf tonen een icoon)
            hintV.setTextColor(0xFFBCBCBC); hintV.setTextSize(14); hintV.setSingleLine(true);
            bar.addView(hintV);
            LinearLayout row = new LinearLayout(this);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.addView(hs, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            row.addView(timeV);
            bar.addView(row);
            icon(prevB, "kx_prev", "Vorige zender"); icon(nextB, "kx_next", "Volgende zender");
            icon(playB, "kx_pause", "Afspelen / pauze"); icon(subB, "kx_subs", "Ondertitels");
            icon(audB, "kx_audio", "Audio");
            icon(advB, "kx_settings", "Geavanceerd");
        } else bar.addView(hs);
        root.addView(bar, barLp);

        // intro overslaan (series): zweeft rechtsonder, ook zichtbaar zonder bediening
        introB = btn(new LinearLayout(this), "Intro overslaan ⏭", v -> introPress());
        ((ViewGroup) introB.getParent()).removeView(introB);
        introB.setBackground(round(0xCC000000, 22));
        introB.setVisibility(View.GONE);
        FrameLayout.LayoutParams ilp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.END);
        ilp.setMargins(0, 0, dp(28), dp(tv ? 210 : 128));
        root.addView(introB, ilp);

        restartB = btn(new LinearLayout(this), tv ? "▲ Vanaf begin" : "↺ Vanaf begin", v -> restart());
        ((ViewGroup) restartB.getParent()).removeView(restartB);
        restartB.setBackground(round(0xCC000000, 22));
        restartB.setVisibility(View.GONE);
        FrameLayout.LayoutParams rlp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.START);
        rlp.setMargins(dp(28), 0, 0, dp(tv ? 210 : 128));
        root.addView(restartB, rlp);

        // volgende aflevering (series): zweeft op dezelfde plek, alleen tijdens de outro
        outroB = btn(new LinearLayout(this), "Volgende aflevering ⏭", v -> { if (hasNextEp()) navigate(epIndex + 1); });
        ((ViewGroup) outroB.getParent()).removeView(outroB);
        outroB.setBackground(round(0xE6F5A524, 22));
        outroB.setTextColor(Color.BLACK);
        outroB.setVisibility(View.GONE);
        FrameLayout.LayoutParams olp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.END);
        olp.setMargins(0, 0, dp(28), dp(tv ? 210 : 128));
        root.addView(outroB, olp);

        // aftelling naar de volgende aflevering (midden onder)
        cdBox = new LinearLayout(this);
        cdBox.setOrientation(LinearLayout.VERTICAL);
        cdBox.setGravity(Gravity.CENTER_HORIZONTAL);
        cdBox.setPadding(dp(22), dp(14), dp(22), dp(14));
        cdBox.setBackground(round(0xE6000000, 16));
        cdV = new TextView(this);
        cdV.setTextColor(Color.WHITE); cdV.setTextSize(tv ? 20 : 16); cdV.setGravity(Gravity.CENTER); cdV.setTypeface(Typeface.DEFAULT_BOLD);
        cdBox.addView(cdV);
        LinearLayout cdRow = new LinearLayout(this);
        cdRow.setGravity(Gravity.CENTER); cdRow.setPadding(0, dp(10), 0, 0);
        cdNowB = btn(cdRow, "▶ Nu afspelen", v -> { if (cdActive) { cdActive = false; h.removeCallbacks(cdRun); startNext(); } });
        btn(cdRow, "✕ Annuleren", v -> cancelCountdown());
        cdBox.addView(cdRow);
        cdBox.setVisibility(View.GONE);
        FrameLayout.LayoutParams clp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        clp.setMargins(dp(16), 0, dp(16), dp(tv ? 210 : 70));
        root.addView(cdBox, clp);

        // zijpaneel: zenderlijst / programmagids
        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackgroundColor(0xEE101010);
        panelTitle = new TextView(this);
        panelTitle.setTextColor(Color.WHITE);
        panelTitle.setTextSize(tv ? 20 : 17);
        panelTitle.setTypeface(Typeface.DEFAULT_BOLD);
        panelTitle.setSingleLine(true);
        panelTitle.setPadding(dp(16), dp(16), dp(16), dp(8));
        panel.addView(panelTitle);
        panelList = new ListView(this);
        adapter = new RowAdapter();
        panelList.setAdapter(adapter);
        panelList.setDivider(null);
        panelList.setSelector(round(0x55F5A524, 8));
        panelList.setFocusable(true);
        panelList.setOnItemClickListener((a, v, position, id) -> onPanelClick(position));
        panel.addView(panelList, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        panel.setVisibility(View.GONE);
        int pw = Math.min(getResources().getDisplayMetrics().widthPixels * 6 / 10, dp(tv ? 520 : 400));
        root.addView(panel, new FrameLayout.LayoutParams(pw, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.END));

        // aanraken: tik = bediening, dubbeltik links/rechts = spoelen, midden = pauze
        GestureDetector g = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent e) { return true; }
            @Override public boolean onSingleTapConfirmed(MotionEvent e) { if (panelShown) { closePanel(); return true; } if (barShown) hideBar(); else showBar(); return true; }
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

    private Button advB;
    private TextView hintV;

    private int iconId(String name) { return getResources().getIdentifier(name, "drawable", getPackageName()); }

    private void setIcon(Button b, String name) {
        if (name.equals(b.getTag())) return;
        android.graphics.drawable.Drawable d = getDrawable(iconId(name)).mutate();
        d.setTintList(new ColorStateList(new int[][]{ { android.R.attr.state_focused }, {} }, new int[]{ Color.BLACK, Color.WHITE }));
        d.setBounds(0, 0, dp(26), dp(26));
        d.setState(b.getDrawableState());
        b.setCompoundDrawables(d, null, null, null);
        b.setTag(name);
    }

    /** Rond icoon in plaats van tekst; ontbreekt het icoon in de build, dan blijft de tekst staan. */
    private void icon(Button b, String name, String label) {
        if (iconId(name) == 0) return;
        b.setText("");
        b.setContentDescription(label);
        b.setPadding(dp(11), dp(9), dp(11), dp(9));
        setIcon(b, name);
        b.setOnFocusChangeListener((v, has) -> hintV.setText(has ? label : ""));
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
        zapHide.run();
        lastInput = SystemClock.uptimeMillis();
        barShown = true;
        top.setVisibility(View.VISIBLE);
        bar.setVisibility(View.VISIBLE);
        if (tv && !bar.hasFocus()) { if (outroB.getVisibility() == View.VISIBLE) outroB.requestFocus(); else if (introB.getVisibility() == View.VISIBLE) introB.requestFocus(); else playB.requestFocus(); }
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
