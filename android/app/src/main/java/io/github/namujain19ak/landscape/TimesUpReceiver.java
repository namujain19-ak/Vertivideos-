package io.github.namujain19ak.landscape;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Rings when the minutes are up: covers the screen, or falls back to a notification. */
public class TimesUpReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !TimesUpAlarm.ACTION_TIMES_UP.equals(intent.getAction())) {
            return;
        }
        int id = intent.getIntExtra(TimesUpAlarm.EXTRA_ID, 0);
        int minutes = intent.getIntExtra(TimesUpAlarm.EXTRA_MINUTES, 0);
        // Ring only for the reminder that's still set; a cancelled or replaced one stays quiet.
        if (id == 0 || TimesUpAlarm.pendingId(context) != id) {
            return;
        }
        TimesUpAlarm.clearPending(context);
        if (!TimesUpOverlay.show(context, id, minutes)) {
            // Not marked as shown: the app still asks "Time's up" when it's opened.
            TimesUpAlarm.notifyInstead(context, id, minutes);
        }
    }
}
