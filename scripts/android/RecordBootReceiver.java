package __PKG__;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Na herstart van het toestel, een app-update of een wijziging van tijd/tijdzone: geplande opnames opnieuw inplannen. */
public class RecordBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (i == null || i.getAction() == null) return;
        try { RecordManager.rescheduleAll(c); } catch (Throwable ignored) { }
    }
}
