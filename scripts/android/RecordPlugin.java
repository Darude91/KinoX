package __PKG__;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

/** Brug tussen de web-app en de opnamen op Android: lijst, plannen, annuleren, stoppen. */
@CapacitorPlugin(name = "KdRecorder")
public class RecordPlugin extends Plugin {

    private JSObject listResult() {
        RecordManager.sweep(getContext());
        JSArray items = new JSArray();
        JSONArray a = RecordManager.load(getContext());
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) continue;
            try {
                if ("recording".equals(o.optString("status"))) { String f = o.optString("file"); if (!f.isEmpty()) o.put("size", new File(f).length()); }
                if ("done".equals(o.optString("status")) && !o.optString("file").isEmpty() && !new File(o.optString("file")).exists()) o.put("gone", true);
            } catch (Throwable ignored) { }
            items.put(o);
        }
        JSObject r = new JSObject();
        r.put("items", items);
        r.put("exact", RecordManager.canExact(getContext()));
        return r;
    }

    @PluginMethod
    public void list(PluginCall call) { call.resolve(listResult()); }

    /** Plant een opname: url, title, start, end (epoch s, incl. marge), ps, pe (het programma zelf). */
    @PluginMethod
    public void add(PluginCall call) {
        String url = call.getString("url"), title = call.getString("title", "Opname");
        long start = call.getData().optLong("start", 0), end = call.getData().optLong("end", 0);
        long ps = call.getData().optLong("ps", 0), pe = call.getData().optLong("pe", 0);
        if (url == null || url.isEmpty() || start <= 0 || end <= start) { call.reject("onvolledige opname"); return; }
        askNotifications();
        JSONObject o = RecordManager.add(getContext(), title, url, start, end, ps, pe);
        JSObject r = new JSObject();
        r.put("id", o.optString("id"));
        r.put("exact", RecordManager.canExact(getContext()));
        call.resolve(r);
    }

    /** Neemt nu op: url, title, end (optioneel; 0 = tot je stopt). */
    @PluginMethod
    public void startNow(PluginCall call) {
        String url = call.getString("url"), title = call.getString("title", "Opname");
        if (url == null || url.isEmpty()) { call.reject("url ontbreekt"); return; }
        askNotifications();
        JSONObject o = RecordManager.startNow(getContext(), title, url, call.getData().optLong("end", 0));
        JSObject r = new JSObject();
        r.put("id", o.optString("id"));
        call.resolve(r);
    }

    @PluginMethod
    public void stop(PluginCall call) { RecordService.stop(call.getString("id")); call.resolve(); }

    /** Verwijdert een opname uit de lijst (stopt hem eerst als hij loopt). deleteFile = ook het bestand wissen. */
    @PluginMethod
    public void remove(PluginCall call) {
        String id = call.getString("id");
        if (id == null) { call.reject("id ontbreekt"); return; }
        RecordService.stop(id);
        RecordManager.remove(getContext(), id, Boolean.TRUE.equals(call.getBoolean("deleteFile", false)));
        call.resolve();
    }

    /** Android 12/13: de gebruiker moet \"alarmen en herinneringen\" toestaan voor opnames op de minuut nauwkeurig. */
    @PluginMethod
    public void exactSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= 31 && !RecordManager.canExact(getContext())) {
                Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            }
        } catch (Throwable ignored) { }
        call.resolve();
    }

    private void askNotifications() {
        try {
            Activity a = getActivity();
            if (Build.VERSION.SDK_INT >= 33 && a != null
                    && ContextCompat.checkSelfPermission(a, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(a, new String[]{ Manifest.permission.POST_NOTIFICATIONS }, 4711);
            }
        } catch (Throwable ignored) { }
    }
}
