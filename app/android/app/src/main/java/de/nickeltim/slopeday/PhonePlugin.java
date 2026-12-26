package de.nickeltim.slopeday;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.core.app.NotificationCompat;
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

    @Override
    protected void handleOnDestroy() {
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
