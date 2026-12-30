package ro.carservice.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Environment;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/** What only the system can do for the page. */
@CapacitorPlugin(name = "PhoneSystem")
public class PhoneSystem extends Plugin {

    /** Capacitor keeps every photo that the camera takes for the page, and never deletes one. */
    @PluginMethod
    public void deletePhotos(PluginCall call) {
        File folder = getContext().getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File[] photos = folder == null ? null : folder.listFiles();
        if (photos != null) {
            for (File photo : photos) {
                photo.delete();
            }
        }
        call.resolve();
    }

    /** Pictures from the storage, in memory and on the disk. What the page itself keeps, such as the language, stays. */
    @PluginMethod
    public void clearCaches(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getBridge().getWebView().clearCache(true);
            call.resolve();
        });
    }

    /** False if somebody has switched our notifications off in the settings, all of them or this kind. */
    @PluginMethod
    public void areMessagesShown(PluginCall call) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(getContext());
        NotificationChannel channel = manager.getNotificationChannel(call.getString("channel", ""));
        boolean isBlocked = channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE;
        call.resolve(new JSObject().put("shown", manager.areNotificationsEnabled() && !isBlocked));
    }

    /**
     * Without this receiver nothing from Firebase gets into the app. Deleting its address needs a signal, and Firebase shows
     * messages by itself while the app is closed.
     */
    @PluginMethod
    public void letMessagesIn(PluginCall call) {
        int state = Boolean.TRUE.equals(call.getBoolean("on", false))
            ? PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
            : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        ComponentName receiver = new ComponentName(getContext(), "com.google.firebase.iid.FirebaseInstanceIdReceiver");
        getContext().getPackageManager().setComponentEnabledSetting(receiver, state, PackageManager.DONT_KILL_APP);
        call.resolve();
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        getActivity().startActivity(
            new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
        );
        call.resolve();
    }
}
