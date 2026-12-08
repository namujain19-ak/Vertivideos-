package io.github.namujain19ak.landscape;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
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
import androidx.core.content.ContextCompat;
import androidx.core.view.ViewCompat;

/**
 * The full-screen "Time's up" pop-up, drawn over whatever app is open.
 * It needs the "Display over other apps" permission and stays until the user picks an answer:
 *   Stop it            -> opens the app's "Good choice" screen
 *   I will not stop it -> shows what vertiphubbing does, then "Okay, I'll stop" or "Close"
 * The screen also dims when time's up. It stays dim after "Close" (they kept watching) and goes back
 * to normal on "Stop it", when the phone is locked, or when Landscape is opened.
 */
final class TimesUpOverlay {

    /**
     * How dark the dimming layer is. Android 12+ blocks taps through another app's overlay that is
     * more than 80% opaque, so this stays below that: the video underneath still works, just dim.
     */
    private static final float DIM = 0.6f;

    private static View shown;
    private static WindowManager shownIn;
    private static View dim;
    private static WindowManager dimIn;
    private static BroadcastReceiver screenOff;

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
        dimScreen(app, ui, windows); // first, so it sits under the pop-up and is already there after "Close"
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
            undim(app);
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
        undim(app); // they're stopping: brightness back to normal
    }

    /** Fades in a black, touch-through layer over the whole screen. */
    private static void dimScreen(Context app, Context ui, WindowManager windows) {
        if (dim != null) {
            return;
        }
        View layer = new View(ui);
        layer.setBackgroundColor(Color.BLACK);
        layer.setAlpha(0f);
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE |
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE |
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN |
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        );
        params.alpha = DIM; // the window's own alpha is what Android checks before letting taps through
        params.gravity = Gravity.TOP | Gravity.START;
        params.setTitle("Landscape: dim");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            params.setFitInsetsTypes(0); // reach behind the status and navigation bars too
        }
        try {
            windows.addView(layer, params);
        } catch (RuntimeException e) {
            return;
        }
        layer.animate().alpha(1f).setDuration(1500).start();
        dim = layer;
        dimIn = windows;
        // Locking the phone counts as putting it down: brightness back to normal once the pop-up is answered.
        screenOff = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (shown == null) {
                    undim(context.getApplicationContext());
                }
            }
        };
        ContextCompat.registerReceiver(app, screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    /** Removes the dimming layer, if there is one. */
    static void undim(Context app) {
        if (screenOff != null) {
            try {
                app.getApplicationContext().unregisterReceiver(screenOff);
            } catch (IllegalArgumentException e) {
                // not registered
            }
            screenOff = null;
        }
        if (dim == null) {
            return;
        }
        try {
            dimIn.removeView(dim);
        } catch (RuntimeException e) {
            // already gone
        }
        dim = null;
        dimIn = null;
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
