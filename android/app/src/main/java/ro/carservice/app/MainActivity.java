package ro.carservice.app;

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
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        deletePhotos();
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
