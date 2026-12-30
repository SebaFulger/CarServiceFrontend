package ro.carservice.app;

import android.content.Context;
import android.os.Environment;
import java.io.File;

/**
 * Capacitor keeps every photo that the camera takes for the page. The page makes its own copy as soon as it gets one, so
 * they can go at every start and after every scan.
 */
final class CameraPhotos {

    private CameraPhotos() {}

    static void delete(Context context) {
        File folder = context.getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File[] photos = folder == null ? null : folder.listFiles();
        if (photos != null) {
            for (File photo : photos) {
                photo.delete();
            }
        }
    }
}
