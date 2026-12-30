package ro.carservice.app;

import android.view.WindowManager;
import androidx.appcompat.app.AppCompatDelegate;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** What the page decides about the window around it. */
@CapacitorPlugin(name = "AppWindow")
public class AppWindow extends Plugin {

    /** The bars, dialogs and the keyboard follow the theme that is chosen in the app, not only that of the phone. */
    @PluginMethod
    public void setTheme(PluginCall call) {
        int mode = switch (call.getString("theme", "system")) {
            case "light" -> AppCompatDelegate.MODE_NIGHT_NO;
            case "dark" -> AppCompatDelegate.MODE_NIGHT_YES;
            default -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM;
        };
        getActivity().runOnUiThread(() -> {
            AppCompatDelegate.setDefaultNightMode(mode);
            call.resolve();
        });
    }

    /** Leaves the picture in the app switcher blank. Android ties screenshots to it, so they are off as well (ADR 0016). */
    @PluginMethod
    public void setSecret(PluginCall call) {
        boolean secret = Boolean.TRUE.equals(call.getBoolean("secret", false));
        getActivity().runOnUiThread(() -> {
            if (secret) {
                getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
            call.resolve();
        });
    }

    /** Nothing to do: the web view of Android shows no other page by itself. */
    @PluginMethod
    public void setOpen(PluginCall call) {
        call.resolve();
    }
}
