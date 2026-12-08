package io.github.namujain19ak.landscape;

import android.content.Context;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.ContextThemeWrapper;
import android.view.Display;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.LayoutInflater;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.widget.TextView;
import androidx.core.view.ViewCompat;

/**
 * The full-screen "Time's up" pop-up, drawn over whatever app is open.
 * It needs the "Display over other apps" permission and stays until the user picks an answer:
 *   Stop it            -> opens the app's "Good choice" screen
 *   I will not stop it -> shows what vertiphubbing does, then "Okay, I'll stop" or "Close"
 */
final class TimesUpOverlay {

    private static View shown;
    private static WindowManager shownIn;

    private TimesUpOverlay() {}

    /** Returns false when the overlay can't be drawn (permission off), so the caller can notify instead. */
    static boolean show(Context context, int id, int minutes) {
        if (shown != null) {
            return true;
        }
        Context app = context.getApplicationContext();
        if (!Settings.canDrawOverlays(app)) {
            return false;
        }
        Context ui = new ContextThemeWrapper(windowContext(app), android.R.style.Theme_Material_Light_NoActionBar);
        WindowManager windows = ui.getSystemService(WindowManager.class);
        View root = LayoutInflater.from(ui).inflate(R.layout.overlay_times_up, null);
        bind(app, root, id, minutes);

        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            PixelFormat.OPAQUE
        );
        params.gravity = Gravity.TOP | Gravity.START;
        params.setTitle("Landscape: Time's up");
        try {
            windows.addView(root, params);
        } catch (RuntimeException e) {
            return false; // permission turned off a moment ago
        }
        shown = root;
        shownIn = windows;
        TimesUpAlarm.markShown(app, id);
        nudge(app);
        root.findViewById(R.id.overlay_circle).sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_FOCUSED);
        return true;
    }

    static void hide() {
        if (shown == null) {
            return;
        }
        try {
            shownIn.removeView(shown);
        } catch (RuntimeException e) {
            // already gone
        }
        shown = null;
        shownIn = null;
    }

    private static void bind(Context app, View root, int id, int minutes) {
        View timesUp = root.findViewById(R.id.overlay_times_up);
        View sad = root.findViewById(R.id.overlay_sad);
        ((TextView) root.findViewById(R.id.overlay_said)).setText(TimesUpAlarm.said(app, minutes));
        ViewCompat.setAccessibilityHeading(root.findViewById(R.id.overlay_circle), true);
        ViewCompat.setAccessibilityHeading(root.findViewById(R.id.overlay_sad_title), true);

        root.findViewById(R.id.overlay_stop).setOnClickListener(v -> answer(app, id, "stop"));
        root.findViewById(R.id.overlay_keep).setOnClickListener(v -> {
            timesUp.setVisibility(View.GONE);
            sad.setVisibility(View.VISIBLE);
            root.setBackgroundColor(0xFF1F232A);
            root.findViewById(R.id.overlay_sad_title).sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_FOCUSED);
        });
        root.findViewById(R.id.overlay_ok_stop).setOnClickListener(v -> answer(app, id, "stop"));
        root.findViewById(R.id.overlay_close).setOnClickListener(v -> hide());
    }

    private static void answer(Context app, int id, String answer) {
        // Open the app while the overlay is still visible (Android lets a visible app start an activity), then remove it.
        try {
            app.startActivity(TimesUpAlarm.openApp(app, id, answer));
        } catch (RuntimeException e) {
            // The app opens on "Time's up" next time instead.
        }
        hide();
    }

    /** Vibrates, plays the notification sound and pauses whatever video or music is playing. */
    private static void nudge(Context app) {
        try {
            Vibrator vibrator = app.getSystemService(Vibrator.class);
            if (vibrator != null && vibrator.hasVibrator()) {
                vibrator.vibrate(VibrationEffect.createWaveform(new long[] { 0, 220, 120, 220, 120, 420 }, -1));
            }
        } catch (RuntimeException e) {
            // no vibration
        }
        try {
            AudioManager audio = app.getSystemService(AudioManager.class);
            if (audio != null && audio.isMusicActive()) {
                audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PAUSE));
                audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PAUSE));
            }
        } catch (RuntimeException e) {
            // the video keeps playing behind the overlay
        }
        try {
            Ringtone tone = RingtoneManager.getRingtone(app, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));
            if (tone != null) {
                tone.setAudioAttributes(
                    new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                );
                tone.play(); // silent when the phone is on silent
            }
        } catch (RuntimeException e) {
            // no sound
        }
    }

    /** Android 11+ wants overlays added through a window context. */
    private static Context windowContext(Context app) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            DisplayManager displays = app.getSystemService(DisplayManager.class);
            Display display = displays == null ? null : displays.getDisplay(Display.DEFAULT_DISPLAY);
            if (display != null) {
                return app.createDisplayContext(display)
                    .createWindowContext(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, null);
            }
        }
        return app;
    }
}
