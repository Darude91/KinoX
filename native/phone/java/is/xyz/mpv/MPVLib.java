package is.xyz.mpv;

import android.content.Context;
import android.graphics.Bitmap;
import android.view.Surface;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * JNI-brug naar de libmpv van mpv for Android (telefoon-variant van KinoX).
 *
 * Java-versie van app/src/main/java/is/xyz/mpv/MPVLib.kt uit mpv-android (tag 2026-09-17): dezelfde native
 * methoden, dezelfde terugroep-methodes, hetzelfde pakket en dezelfde klasse (JNI-namen in libplayer.so zijn
 * "Java_is_xyz_mpv_MPVLib_*"). Alleen de taal verschilt, zodat de Capacitor-app geen Kotlin hoeft te compileren.
 */
@SuppressWarnings("unused")
public final class MPVLib {
    static {
        System.loadLibrary("mpv");
        System.loadLibrary("player");
    }

    private MPVLib() {
    }

    // ---- native (libplayer.so)
    public static native void create(Context appctx);
    public static native void init();
    public static native void destroy();
    public static native void attachSurface(Surface surface);
    public static native void detachSurface();

    public static native void command(String[] cmd);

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

    // ---- observers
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

    // ---- terugroepen vanuit libplayer.so (handtekeningen vastgelegd in jni_utils.cpp van mpv-android)
    public static void eventProperty(String property) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property);
    }

    public static void eventProperty(String property, long value) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property, value);
    }

    public static void eventProperty(String property, boolean value) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property, value);
    }

    public static void eventProperty(String property, double value) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property, value);
    }

    public static void eventProperty(String property, String value) {
        for (EventObserver o : OBSERVERS) o.eventProperty(property, value);
    }

    public static void event(int eventId) {
        for (EventObserver o : OBSERVERS) o.event(eventId);
    }

    public static void logMessage(String prefix, int level, String text) {
        for (LogObserver o : LOG_OBSERVERS) o.logMessage(prefix, level, text);
    }
}
