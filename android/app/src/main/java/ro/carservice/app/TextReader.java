package ro.carservice.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.concurrent.ExecutionException;

/** Reads the text in a photo on the phone itself. The photo never leaves it (ADR 0018). */
@CapacitorPlugin(name = "TextReader")
public class TextReader extends Plugin {

    /**
     * A plate that is seen from the side is narrow, and its line slopes while its letters stand. ML Kit hardly reads that,
     * so it also gets the photo stretched and sheared.
     */
    private static final float STRETCH = 1.35f;
    private static final float[] SHEARS = { 0, 0.12f, -0.12f, 0.35f, -0.35f };

    @PluginMethod
    public void read(PluginCall call) {
        byte[] data = Base64.decode(call.getString("image", ""), Base64.DEFAULT);
        CameraPhotos.delete(getContext());
        Bitmap photo = BitmapFactory.decodeByteArray(data, 0, data.length);
        if (photo == null) {
            call.reject("No image");
            return;
        }
        try (TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)) {
            JSArray passes = new JSArray();
            passes.put(linesIn(reader, photo));
            for (float shear : SHEARS) {
                Matrix view = new Matrix();
                view.setSkew(0, shear);
                view.postScale(STRETCH, 1);
                Bitmap changed = Bitmap.createBitmap(photo, 0, 0, photo.getWidth(), photo.getHeight(), view, true);
                passes.put(linesIn(reader, changed));
                changed.recycle();
            }
            call.resolve(new JSObject().put("passes", passes));
        } catch (ExecutionException e) {
            call.reject("Not read");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            call.reject("Not read");
        } finally {
            photo.recycle();
        }
    }

    /**
     * Whether the person lets the app use the camera. Android does not say whether anyone was asked, but it answers at once
     * for someone who never wants to be asked again.
     */
    @PluginMethod
    public void camera(PluginCall call) {
        boolean allowed =
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
        call.resolve(new JSObject().put("state", allowed ? "allowed" : "unknown"));
    }

    private static JSArray linesIn(TextRecognizer reader, Bitmap photo) throws ExecutionException, InterruptedException {
        JSArray lines = new JSArray();
        for (Text.TextBlock block : Tasks.await(reader.process(InputImage.fromBitmap(photo, 0))).getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                lines.put(line.getText());
            }
        }
        return lines;
    }
}
