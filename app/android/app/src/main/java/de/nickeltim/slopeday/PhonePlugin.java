package de.nickeltim.slopeday;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.PowerManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/** Shows a message of the group right away. (The notifications plugin schedules an alarm for it, which arrives late
 *  and sends people to a settings page.) */
@CapacitorPlugin(name = "Phone")
public class PhonePlugin extends Plugin {

    @PluginMethod
    public void notify(PluginCall call) {
        Context c = getContext();
        boolean help = "help".equals(call.getString("channel"));
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (open != null) open.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        String text = call.getString("body", "");
        Notification n = new NotificationCompat.Builder(c, call.getString("channel", "group"))
            .setSmallIcon(R.drawable.ic_stat_slopeday).setContentTitle(call.getString("title", "Slopeday")).setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text)).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(help ? NotificationCompat.PRIORITY_MAX : NotificationCompat.PRIORITY_HIGH).setCategory(help ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_MESSAGE)
            .setContentIntent(open == null ? null : PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build();
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify("group", call.getInt("id", 1), n);
        call.resolve();
    }

    private TextToSpeech voice;
    private boolean voiceReady = false;
    private Runnable pending;

    /** Says where to go, quietly over the music, also with the screen off. */
    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        Locale lang = "en".equals(call.getString("lang")) ? Locale.ENGLISH : Locale.GERMAN;
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        AudioAttributes how = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        AudioFocusRequest focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(how).build();
        pending = () -> {
            voice.setLanguage(lang);
            voice.setAudioAttributes(how);
            voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { am.abandonAudioFocusRequest(focus); }
                @Override public void onError(String id) { am.abandonAudioFocusRequest(focus); }
            });
            am.requestAudioFocus(focus);
            voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "way");
        };
        if (voice == null) voice = new TextToSpeech(getContext(), status -> { voiceReady = status == TextToSpeech.SUCCESS; if (voiceReady && pending != null) pending.run(); });
        else if (voiceReady) pending.run();
        call.resolve();
    }

    private SensorEventListener feeling;
    private PowerManager.WakeLock awake;
    private long lastBlow = 0, lastStir = 0;

    /** Fall detection (js/fall.js): reports hard blows and whether the phone is being moved, also with the screen off. */
    /* Keeps the display on while a video is made (js/replay.js) */
    @PluginMethod
    public void awake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void motionStart(PluginCall call) {
        SensorManager m = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        Sensor s = m.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        if (s == null) { call.reject("No accelerometer."); return; }
        if (feeling == null) {
            feeling = new SensorEventListener() {
                @Override
                public void onSensorChanged(SensorEvent e) {
                    double g = Math.sqrt(e.values[0] * e.values[0] + e.values[1] * e.values[1] + e.values[2] * e.values[2]) / 9.81;
                    long t = System.currentTimeMillis();
                    boolean blow = g > 3 && t - lastBlow > 200, stir = Math.abs(g - 1) > .35 && t - lastStir > 1500;
                    if (blow) lastBlow = t; else if (stir) lastStir = t; else return;
                    notifyListeners("motion", new JSObject().put("g", g));
                }
                @Override
                public void onAccuracyChanged(Sensor s, int a) {}
            };
            m.registerListener(feeling, s, SensorManager.SENSOR_DELAY_GAME);
            // with the screen off the processor sleeps between two positions and would miss the blow
            awake = ((PowerManager) getContext().getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "slopeday:fall");
            awake.acquire(12 * 3600 * 1000L);
        }
        call.resolve();
    }

    @PluginMethod
    public void motionStop(PluginCall call) { stopFeeling(); call.resolve(); }

    private void stopFeeling() {
        if (feeling != null) ((SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE)).unregisterListener(feeling);
        feeling = null;
        if (awake != null && awake.isHeld()) awake.release();
        awake = null;
    }

    @Override
    protected void handleOnDestroy() {
        stopFeeling();
        if (voice != null) voice.shutdown();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        NotificationManager m = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        for (android.service.notification.StatusBarNotification s : m.getActiveNotifications()) if ("group".equals(s.getTag())) m.cancel("group", s.getId());
        call.resolve();
    }
}
