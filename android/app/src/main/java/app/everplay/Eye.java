package app.everplay;

import android.content.Context;
import android.graphics.Bitmap;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Size;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.core.resolutionselector.ResolutionSelector;
import androidx.camera.core.resolutionselector.ResolutionStrategy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.lifecycle.Lifecycle;
import androidx.lifecycle.LifecycleOwner;
import androidx.lifecycle.LifecycleRegistry;
import app.everplay.core.Face;
import com.google.mediapipe.framework.image.BitmapImageBuilder;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.tasks.components.containers.Category;
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.core.Delegate;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker;
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarkerResult;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The front camera and the face model (MediaPipe, on the phone): one Frame for each picture. */
final class Eye implements LifecycleOwner {
    interface Sees {
        /** f is null when no face is in the picture. points: x, y of each face point, 0..1. */
        void frame(Face.Frame f, float[] points, float light, long tookMs);
        default void status(String s) { }
    }

    private final Context context;
    private final Sees sees;
    private final LifecycleRegistry life = new LifecycleRegistry(this);
    private final Handler main = new Handler(Looper.getMainLooper());
    private ExecutorService work;
    private ProcessCameraProvider camera;
    private FaceLandmarker model;           // only used on the work thread
    private volatile boolean on;
    private ImageAnalysis analysis;

    Eye(Context c, Sees s) { context = c; sees = s; life.setCurrentState(Lifecycle.State.CREATED); }

    @Override public Lifecycle getLifecycle() { return life; }

    /** Main thread. preview may be null: in a game nothing is shown. */
    void start(PreviewView preview, int rotation) {
        if (on) { if (analysis != null) analysis.setTargetRotation(rotation); return; }
        on = true;
        sees.status("starting");
        work = Executors.newSingleThreadExecutor();
        work.execute(this::load);
        var ready = ProcessCameraProvider.getInstance(context);
        ready.addListener(() -> {
            if (!on) return;
            try {
                camera = ready.get();
                var size = new ResolutionSelector.Builder().setResolutionStrategy(
                    new ResolutionStrategy(new Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build();
                analysis = new ImageAnalysis.Builder().setResolutionSelector(size).setTargetRotation(rotation)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888).setOutputImageRotationEnabled(true).build();
                analysis.setAnalyzer(work, this::look);
                camera.unbindAll();
                if (preview != null) {
                    Preview p = new Preview.Builder().setResolutionSelector(size).setTargetRotation(rotation).build();
                    p.setSurfaceProvider(preview.getSurfaceProvider());
                    camera.bindToLifecycle(this, CameraSelector.DEFAULT_FRONT_CAMERA, p, analysis);
                } else camera.bindToLifecycle(this, CameraSelector.DEFAULT_FRONT_CAMERA, analysis);
                life.setCurrentState(Lifecycle.State.RESUMED);
                sees.status("watching");
            } catch (Exception e) {
                sees.status("error: " + e.getMessage());
                new Store(context).log("error", "camera: " + e);
            }
        }, main::post);
    }

    void turn(int rotation) { if (analysis != null) analysis.setTargetRotation(rotation); }

    /** Main thread. */
    void stop() {
        if (!on) return;
        on = false;
        if (camera != null) camera.unbindAll();
        life.setCurrentState(Lifecycle.State.CREATED);
        work.execute(() -> { if (model != null) model.close(); model = null; });
        work.shutdown();
        analysis = null;
    }

    private void load() {
        for (Delegate d : new Delegate[] {Delegate.GPU, Delegate.CPU}) {
            try {
                model = FaceLandmarker.createFromOptions(context, FaceLandmarker.FaceLandmarkerOptions.builder()
                    .setBaseOptions(BaseOptions.builder().setModelAssetPath("face_landmarker.task").setDelegate(d).build())
                    .setRunningMode(RunningMode.VIDEO).setNumFaces(1)
                    .setOutputFaceBlendshapes(true).setOutputFacialTransformationMatrixes(true).build());
                new Store(context).log("face", "model on " + d);
                return;
            } catch (RuntimeException | LinkageError e) { new Store(context).log("face", "model can't use " + d + ": " + e.getMessage()); }
        }
        sees.status("error: the face model didn't start");
    }

    private Bitmap picture;
    private int lightEvery;
    private float light = 128;

    private void look(ImageProxy image) {
        try (image) {
            if (!on || model == null) return;
            long t = SystemClock.uptimeMillis();
            int w = image.getWidth(), h = image.getHeight();
            ImageProxy.PlaneProxy plane = image.getPlanes()[0];
            int wide = plane.getRowStride() / 4;
            if (picture == null || picture.getWidth() != wide || picture.getHeight() != h) picture = Bitmap.createBitmap(wide, h, Bitmap.Config.ARGB_8888);
            plane.getBuffer().rewind();
            picture.copyPixelsFromBuffer(plane.getBuffer());
            see(wide == w ? picture : Bitmap.createBitmap(picture, 0, 0, w, h), t);
        } catch (RuntimeException e) { new Store(context).log("error", "face: " + e); }
    }

    private void see(Bitmap b, long t) {
        if (lightEvery++ % 10 == 0) light = brightness(b);
        MPImage mp = new BitmapImageBuilder(b).build();
        FaceLandmarkerResult r = model.detectForVideo(mp, t);
        long took = SystemClock.uptimeMillis() - t;
        if (r.faceLandmarks().isEmpty() || !r.faceBlendshapes().isPresent() || !r.facialTransformationMatrixes().isPresent()) {
            sees.frame(null, null, light, took);
            return;
        }
        Face.Frame f = new Face.Frame();
        f.t = t / 1000.0;
        double[] a = Face.angles(r.facialTransformationMatrixes().get().get(0));
        f.yaw = a[0]; f.pitch = a[1]; f.roll = a[2];
        Map<String, Float> v = new HashMap<>();
        for (Category c : r.faceBlendshapes().get().get(0)) v.put(c.categoryName(), c.score());
        f.values = v;
        List<NormalizedLandmark> pts = r.faceLandmarks().get(0);
        float[] p = new float[pts.size() * 3];          // x, y (0..1 of the picture) and depth, for each point
        for (int i = 0; i < pts.size(); i++) { p[3 * i] = pts.get(i).x(); p[3 * i + 1] = pts.get(i).y(); p[3 * i + 2] = pts.get(i).z(); }
        aspect = b.getHeight() == 0 ? 1 : (float) b.getWidth() / b.getHeight();
        sees.frame(f, p, light, took);
    }

    private volatile float aspect = 0.75f;
    /** The camera picture's width over its height, as the face points are measured in it. */
    float aspect() { return aspect; }

    private static float brightness(Bitmap b) {
        long sum = 0;
        int n = 0;
        for (int y = b.getHeight() / 32; y < b.getHeight(); y += b.getHeight() / 16) {
            for (int x = b.getWidth() / 32; x < b.getWidth(); x += b.getWidth() / 16) {
                int c = b.getPixel(x, y);
                sum += (299L * (c >> 16 & 255) + 587L * (c >> 8 & 255) + 114L * (c & 255)) / 1000;
                n++;
            }
        }
        return n == 0 ? 128 : (float) sum / n;
    }
}
