package de.nickeltim.slopeday;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private final Handler later = new Handler(Looper.getMainLooper());
    private boolean away = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhonePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /* A web view that is not on the screen is frozen after five minutes: the group would lose sight of a
       phone in a pocket. During a ski day (the location service runs) it is told that it is still visible. */
    @Override
    public void onStop() {
        super.onStop();
        away = true;
        for (long ms : new long[] { 500, 3000, 15000 }) later.postDelayed(this::keepAwake, ms);
    }

    @Override
    public void onStart() {
        super.onStart();
        away = false;
        later.removeCallbacksAndMessages(null);
    }

    private void keepAwake() {
        if (away && skiing() && getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().dispatchWindowVisibilityChanged(View.VISIBLE);
    }

    @SuppressWarnings("deprecation") // still answers for the app's own services
    private boolean skiing() {
        ActivityManager m = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
        for (ActivityManager.RunningServiceInfo s : m.getRunningServices(50)) if (s.foreground && s.service.getClassName().endsWith("BackgroundGeolocationService")) return true;
        return false;
    }
}
