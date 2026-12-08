package io.github.namujain19ak.landscape;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;

/**
 * The reminder's alarm. One reminder at a time: a new one replaces the old one.
 * When it rings, TimesUpReceiver shows the full-screen overlay (or a notification if the
 * "Display over other apps" permission was turned off after the reminder was set).
 */
final class TimesUpAlarm {

    static final String ACTION_TIMES_UP = "io.github.namujain19ak.landscape.TIMES_UP";
    static final String EXTRA_ID = "id";
    static final String EXTRA_MINUTES = "minutes";
    static final int NOTIFICATION_ID = 7000;
    static final String CHANNEL_ID = "times-up";

    private static final int ALARM_REQUEST = 7001;
    private static final String PREFS = "landscape_times_up";

    private TimesUpAlarm() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static Intent alarmIntent(Context context) {
        return new Intent(context, TimesUpReceiver.class).setAction(ACTION_TIMES_UP);
    }

    /** Sets the alarm. Returns true when it will ring at the exact minute. */
    static boolean schedule(Context context, int id, long at, int minutes) {
        prefs(context).edit().putInt("id", id).putLong("at", at).putInt("minutes", minutes).apply();
        Intent intent = alarmIntent(context).putExtra(EXTRA_ID, id).putExtra(EXTRA_MINUTES, minutes);
        PendingIntent pending = PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms();
        if (exact) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
                return true;
            } catch (SecurityException e) {
                // Exact alarms were switched off a moment ago: fall through to an inexact one.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
        return false;
    }

    static void cancel(Context context) {
        PendingIntent pending = PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST,
            alarmIntent(context),
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pending != null) {
            context.getSystemService(AlarmManager.class).cancel(pending);
            pending.cancel();
        }
        clearPending(context);
    }

    static int pendingId(Context context) {
        return prefs(context).getInt("id", 0);
    }

    static void clearPending(Context context) {
        prefs(context).edit().remove("id").remove("at").remove("minutes").apply();
    }

    /** Remembers that this reminder already reached the user, so the app doesn't ask again. */
    static void markShown(Context context, int id) {
        prefs(context).edit().putInt("shownId", id).apply();
    }

    static int shownId(Context context) {
        return prefs(context).getInt("shownId", 0);
    }

    static String said(Context context, int minutes) {
        return minutes == 1
            ? context.getString(R.string.overlay_said_one)
            : context.getString(R.string.overlay_said_many, minutes);
    }

    /** Opens the app on the screen that matches the answer: "stop", "keep" or "tap". */
    static Intent openApp(Context context, int id, String answer) {
        return new Intent(context, MainActivity.class)
            .setAction(OverlayPlugin.ACTION_ANSWER)
            .putExtra(OverlayPlugin.EXTRA_ANSWER, answer)
            .putExtra(OverlayPlugin.EXTRA_ID, id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    }

    private static PendingIntent openAppLater(Context context, int id, String answer, int request) {
        return PendingIntent.getActivity(
            context,
            request,
            openApp(context, id, answer),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    /** Fallback when the overlay can't be drawn: a high-priority notification with the same two choices. */
    static void notifyInstead(Context context, int id, int minutes) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.channel_name),
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.enableVibration(true);
        manager.createNotificationChannel(channel); // no change if the app already made it
        String text = said(context, minutes) + " " + context.getString(R.string.overlay_look_up);
        Notification notification = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_landscape)
            .setColor(0xFFE53935)
            .setContentTitle(context.getString(R.string.notif_title))
            .setContentText(text)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openAppLater(context, id, "tap", 7101))
            .addAction(0, context.getString(R.string.overlay_stop), openAppLater(context, id, "stop", 7102))
            .addAction(0, context.getString(R.string.overlay_keep), openAppLater(context, id, "keep", 7103))
            .build();
        try {
            manager.notify(NOTIFICATION_ID, notification);
        } catch (SecurityException e) {
            // Notifications not allowed: the app shows "Time's up" the next time it's opened.
        }
    }
}
