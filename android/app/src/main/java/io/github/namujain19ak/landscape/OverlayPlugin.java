package io.github.namujain19ak.landscape;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The JavaScript side of the full-screen reminder (window.Capacitor plugin "Overlay").
 *   status()        -> { allowed, shownId }  allowed: "Display over other apps" is on
 *   openSettings()  -> opens that setting, resolves with status() when the user comes back
 *   openAppInfo()   -> opens the app's info page (for Android 15+ "Allow restricted settings")
 *   schedule({ id, at, minutes }) -> { exact }
 *   cancel()
 *   event "answer"  -> { answer: "stop" | "keep" | "tap", id } when the overlay or notification opens the app
 */
@CapacitorPlugin(name = "Overlay")
public class OverlayPlugin extends Plugin {

    static final String ACTION_ANSWER = "io.github.namujain19ak.landscape.ANSWER";
    static final String EXTRA_ANSWER = "answer";
    static final String EXTRA_ID = "reminderId";

    private JSObject state() {
        JSObject result = new JSObject();
        result.put("allowed", Settings.canDrawOverlays(getContext()));
        result.put("shownId", TimesUpAlarm.shownId(getContext()));
        return result;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        // Android 11+ ignores the package and opens the list of apps; the user picks Landscape.
        Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
        launch(call, intent);
    }

    @PluginMethod
    public void openAppInfo(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        launch(call, intent);
    }

    private void launch(PluginCall call, Intent intent) {
        try {
            startActivityForResult(call, intent, "settingsClosed");
        } catch (ActivityNotFoundException e) {
            call.resolve(state());
        }
    }

    @ActivityCallback
    private void settingsClosed(PluginCall call, ActivityResult result) {
        if (call != null) {
            call.resolve(state());
        }
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        Integer id = call.getInt("id");
        Object at = call.getData().opt("at");
        int minutes = call.getInt("minutes", 0);
        if (id == null || id == 0 || !(at instanceof Number)) {
            call.reject("Send id, at and minutes.");
            return;
        }
        boolean exact = TimesUpAlarm.schedule(getContext(), id, ((Number) at).longValue(), minutes);
        JSObject result = new JSObject();
        result.put("exact", exact);
        call.resolve(result);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        TimesUpAlarm.cancel(getContext());
        call.resolve();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null || !ACTION_ANSWER.equals(intent.getAction())) {
            return;
        }
        String answer = intent.getStringExtra(EXTRA_ANSWER);
        if (answer == null) {
            return;
        }
        NotificationManagerCompat.from(getContext()).cancel(TimesUpAlarm.NOTIFICATION_ID);
        JSObject data = new JSObject();
        data.put("answer", answer);
        data.put("id", intent.getIntExtra(EXTRA_ID, 0));
        notifyListeners("answer", data, true);
    }
}
