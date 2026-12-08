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
}
