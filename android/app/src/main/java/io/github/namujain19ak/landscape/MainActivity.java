package io.github.namujain19ak.landscape;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(OverlayPlugin.class); // the full-screen "Time's up" reminder
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        // Opening Landscape brings the brightness back if the screen was dimmed after "Close".
        TimesUpOverlay.undim(this);
    }
}
