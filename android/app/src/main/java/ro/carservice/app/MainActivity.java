package ro.carservice.app;

import android.content.res.Configuration;
import android.os.Bundle;
import android.os.Environment;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(AppWindow.class);
        registerPlugin(TextReader.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        deletePhotos();
    }

    /** The web view asks for the text size only when it is made. Making it again would lose what someone is typing. */
    @Override
    public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        getBridge().getWebView().getSettings().setTextZoom(Math.round(configuration.fontScale * 100));
    }

    /**
     * Capacitor keeps every photo that the camera takes for the page. The page has made its own copy by then, and a new
     * page knows none of them.
     */
    private void deletePhotos() {
        File folder = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File[] photos = folder == null ? null : folder.listFiles();
        if (photos != null) {
            for (File photo : photos) {
                photo.delete();
            }
        }
    }
}
