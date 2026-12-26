package de.nickeltim.slopeday;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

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

    @PluginMethod
    public void clear(PluginCall call) {
        NotificationManager m = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        for (android.service.notification.StatusBarNotification s : m.getActiveNotifications()) if ("group".equals(s.getTag())) m.cancel("group", s.getId());
        call.resolve();
    }
}
