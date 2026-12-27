package __PKG__;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Wekker (geplande opname starten) en de Stop-knop van de melding. Niet exported: alleen Kino-X zelf kan dit aanroepen. */
public class RecordReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i == null ? null : i.getAction();
        if (a == null) return;
        if (RecordManager.ACTION_ALARM.equals(a)) {
            String id = i.getStringExtra("id");
            if (id != null) RecordService.begin(c, id);
        } else if (RecordService.ACTION_STOP_ALL.equals(a)) {
            RecordService.stopAll();
        }
    }
}
