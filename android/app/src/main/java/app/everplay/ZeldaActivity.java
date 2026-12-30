package app.everplay;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import app.everplay.core.Pad;
import com.dishii.soh.AssetCopyUtil;
import com.dishii.soh.ControllerButtons;
import com.dishii.soh.MainActivity;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.LinkedHashMap;
import java.util.Map;

/** Ship of Harkinian (Ocarina of Time) with Everplay's voice and face inside it. */
public final class ZeldaActivity extends MainActivity implements PlayLayer.Game {
    private static final String PIECES = "sohcs-android-support-3";      // the engine's SUPPORT_FILES_VERSION

    /** Buttons of the game's own touch controller; a negative number is a trigger. */
    private static final Map<String, Integer> BUTTONS = new LinkedHashMap<>();
    static {
        BUTTONS.put("A", ControllerButtons.BUTTON_A);
        BUTTONS.put("B", ControllerButtons.BUTTON_B);
        BUTTONS.put("X", ControllerButtons.BUTTON_X);
        BUTTONS.put("Y", ControllerButtons.BUTTON_Y);
        BUTTONS.put("START", ControllerButtons.BUTTON_START);
        BUTTONS.put("BACK", ControllerButtons.BUTTON_BACK);
        BUTTONS.put("LEFT_SHOULDER", ControllerButtons.BUTTON_LB);
        BUTTONS.put("LEFT_TRIGGER", -4);         // Z: aim
        BUTTONS.put("RIGHT_TRIGGER", -5);        // R: shield
        BUTTONS.put("DPAD_UP", ControllerButtons.BUTTON_DPAD_UP);
        BUTTONS.put("DPAD_DOWN", ControllerButtons.BUTTON_DPAD_DOWN);
        BUTTONS.put("DPAD_LEFT", ControllerButtons.BUTTON_DPAD_LEFT);
        BUTTONS.put("DPAD_RIGHT", ControllerButtons.BUTTON_DPAD_RIGHT);
    }

    private PlayLayer layer;
    private Pad.State was = new Pad.State();

    /** Puts the engine's own pieces in its folder, so it starts without asking. Takes a few seconds, once. */
    static void prepare(Context c, Store store) throws IOException {
        SharedPreferences p = c.getSharedPreferences("everplay.zelda", MODE_PRIVATE);
        File to = store.zelda(), pieces = new File(to, "soh.o2r"), assets = new File(to, "assets"), mark = new File(to, ".android_support_files_version");
        // How it looks the first time: cel shading (on by itself) with the Wind Waker sky, 60 pictures a second.
        // Written once, so what the player changes in the game's own menu stays.
        File settings = new File(to, "shipofharkinian.json");
        if (!settings.exists()) try (InputStream in = c.getAssets().open("zelda/settings.json")) { Store.copy(in, settings); }
        // The head moves the camera (Daniel, 30 Dec): free look on, and the right stick counts as a C-button only when
        // pushed past 90%, which the head never does (Face.CAMERA_MAX). Set once, also in a copy made by an older build,
        // so turning free look off in the game's own menu stays off.
        if (p.getInt("camera", 0) < 1) {
            try {
                org.json.JSONObject all = new org.json.JSONObject(new String(Files.readAllBytes(settings.toPath()), StandardCharsets.UTF_8));
                org.json.JSONObject gs = branch(branch(all, "CVars"), "gSettings");
                branch(gs, "FreeLook").put("Enabled", 1);
                branch(branch(gs, "Controllers"), "GlobalSDLDeviceSettings").put("StickAxisThresholdPercentage", 90);
                Files.write(settings.toPath(), all.toString(4).getBytes(StandardCharsets.UTF_8));
                p.edit().putInt("camera", 1).commit();
            } catch (org.json.JSONException | IOException e) { android.util.Log.w("everplay", "camera settings", e); }
        }
        if (p.getInt("pieces", 0) == BuildConfig.VERSION_CODE && mark.exists() && pieces.exists() && assets.isDirectory()) return;
        assets.mkdirs();
        AssetCopyUtil.copyAssetsToExternal(c, "assets", assets.getPath());
        try (InputStream in = c.getAssets().open("soh.o2r")) { Store.copy(in, pieces); }
        new File(to, "mods").mkdirs();
        Files.write(mark.toPath(), PIECES.getBytes(StandardCharsets.UTF_8));
        p.edit().putInt("pieces", BuildConfig.VERSION_CODE).commit();
    }

    private static org.json.JSONObject branch(org.json.JSONObject o, String k) throws org.json.JSONException {
        org.json.JSONObject b = o.optJSONObject(k);
        if (b == null) { b = new org.json.JSONObject(); o.put(k, b); }
        return b;
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        // The touch controller's triggers start half pressed otherwise.
        setButton(-4, false);
        setButton(-5, false);
        FrameLayout over = new FrameLayout(this);
        addContentView(over, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        layer = new PlayLayer(this, over, "oot", this);
    }

    @Override protected void onResume() { super.onResume(); if (layer != null) layer.start(); }
    @Override protected void onPause() { if (layer != null) layer.stop(); super.onPause(); }

    @Override protected void onDestroy() {
        if (layer != null) layer.close();
        super.onDestroy();
        new Store(this).finishLog();
        Process.killProcess(Process.myPid());       // the engine can't start twice in one process
    }

    // ---- PlayLayer.Game ----
    @Override public void pad(Pad.State s) {
        for (Map.Entry<String, Integer> b : BUTTONS.entrySet()) {
            boolean on = s.buttons.contains(b.getKey());
            if (on != was.buttons.contains(b.getKey())) setButton(b.getValue(), on);
        }
        axis(ControllerButtons.AXIS_LX, s.lx, was.lx);
        axis(ControllerButtons.AXIS_LY, -s.ly, -was.ly);     // down is positive in the engine
        axis(ControllerButtons.AXIS_RX, s.rx, was.rx);
        axis(ControllerButtons.AXIS_RY, -s.ry, -was.ry);
        was = s;
    }

    private void axis(int axis, float now, float before) { if (now != before) setAxis(axis, (short) Math.round(now * Short.MAX_VALUE)); }

    @Override public String leaving() { return "leave the game. Save in the game first"; }
    @Override public void pause(boolean on) { }             // the engine goes on; the menu says to save first
    @Override public void leave() {
        moveTaskToBack(true);
        startActivity(new android.content.Intent(this, HomeActivity.class));
        new Handler(Looper.getMainLooper()).postDelayed(this::finishAndRemoveTask, 300);
    }
}
