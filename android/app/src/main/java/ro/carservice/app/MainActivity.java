package ro.carservice.app;

import android.content.res.Configuration;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(AppWindow.class);
        registerPlugin(PhoneSystem.class);
        registerPlugin(TextReader.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** The web view asks for the text size only when it is made. Making it again would lose what someone is typing. */
    @Override
    public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        getBridge().getWebView().getSettings().setTextZoom(Math.round(configuration.fontScale * 100));
    }
}
