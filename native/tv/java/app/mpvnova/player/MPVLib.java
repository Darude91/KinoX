package app.mpvnova.player;

import android.content.Context;
import android.graphics.Bitmap;
import android.view.Surface;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * JNI-brug naar de mpvNova-libmpv (tv-variant van KinoX).
 *
 * De native methoden, de bibliotheken (libmpv, libplayer, FFmpeg, OpenSSL, ...) en de terugroep-methodes zijn
 * 1-op-1 die van mpvNova (tag 2026-12-09-hotfix2, zie native/README.md). JNI-namen zijn aan pakket + klasse
 * gebonden ("Java_app_mpvnova_player_MPVLib_*" in libplayer.so), daarom blijft dit pakket en deze klasse zo heten.
 *
 * Enige verschil met upstream: mpvNova stuurt events via Kotlin-bruggen (MpvEventBridgeKt/MpvLogBridgeKt) naar
 * zijn eigen speler-UI. KinoX heeft die UI niet; hier zijn het gewone observer-lijsten (zelfde methodes als
 * mpv-android), zodat de app geen Kotlin nodig heeft.
 */
@SuppressWarnings("unused")
public final class MPVLib {
    static {
        System.loadLibrary("mpv");
        System.loadLibrary("player");
    }

    private MPVLib() {
    }

    public static void ensureLoaded() {
    }

    // ---- native (libplayer.so)
    public static native void create(Context appctx);
    public static native void init();
    public static native void destroy();
    public static native void attachSurface(Surface surface);
    public static native void detachSurface();

    public static native void command(String[] cmd);
    public static native int commandAsync(long requestId, String[] cmd);
    public static native long loadFile(String path);

    public static native int setOptionString(String name, String value);

    public static native Bitmap grabThumbnail(int dimension);

    public static native Integer getPropertyInt(String property);
    public static native void setPropertyInt(String property, int value);
    public static native Double getPropertyDouble(String property);
    public static native void setPropertyDouble(String property, double value);
    public static native Boolean getPropertyBoolean(String property);
    public static native void setPropertyBoolean(String property, boolean value);
    public static native String getPropertyString(String property);
    public static native void setPropertyString(String property, String value);

    public static native void observeProperty(String property, int format);

    // ---- observers (vervangt de Kotlin-bruggen van mpvNova)
    public interface EventObserver {
        void eventProperty(String property);
        void eventProperty(String property, long value);
        void eventProperty(String property, boolean value);
        void eventProperty(String property, String value);
        void eventProperty(String property, double value);
        void event(int eventId);
    }

    public interface LogObserver {
        void logMessage(String prefix, int level, String text);
    }

    private static final List<EventObserver> OBSERVERS = new CopyOnWriteArrayList<>();
    private static final List<LogObserver> LOG_OBSERVERS = new CopyOnWriteArrayList<>();

    public static void addObserver(EventObserver o) { OBSERVERS.add(o); }
    public static void removeObserver(EventObserver o) { OBSERVERS.remove(o); }
    public static void addLogObserver(LogObserver o) { LOG_OBSERVERS.add(o); }
    public static void removeLogObserver(LogObserver o) { LOG_OBSERVERS.remove(o); }

    // ---- terugroepen vanuit libplayer.so (handtekeningen vastgelegd in jni_utils.cpp van mpvNova)
    public static void eventProperty(String property) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property);
    }

    public static void eventProperty(String property, long value) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property, value);
    }

    public static void eventProperty(String property, boolean value) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property, value);
    }

    public static void eventProperty(String property, String value) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property, value);
    }

    public static void eventProperty(String property, double value) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property, value);
    }

    public static void event(int eventId) {
        for (EventObserver o : OBSERVERS) o.event(eventId);
    }

    public static void logMessage(String prefix, int level, String text) {
        for (LogObserver o : LOG_OBSERVERS) o.logMessage(prefix, level, text);
    }

    public static String stringFromUtf8(byte[] value) {
        return new String(value, StandardCharsets.UTF_8);
    }

    public static byte[] bytesFromString(String value) {
        return value.getBytes(StandardCharsets.UTF_8);
    }
}
