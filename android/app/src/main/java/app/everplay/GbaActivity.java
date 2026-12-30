package app.everplay;

import android.app.Activity;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.Toast;
import app.everplay.core.GameEye;
import app.everplay.core.Pad;
import app.everplay.core.Screen;
import app.everplay.gba.GbaGame;
import java.io.File;
import java.util.Map;

/** Plays a Game Boy Advance game: FireRed or The Minish Cap. */
public final class GbaActivity extends Activity implements PlayLayer.Game, SurfaceHolder.Callback {
    private static final Map<String, Integer> KEYS = Map.ofEntries(
        Map.entry("A", GbaGame.A), Map.entry("B", GbaGame.B), Map.entry("START", GbaGame.START), Map.entry("BACK", GbaGame.SELECT),
        Map.entry("DPAD_UP", GbaGame.UP), Map.entry("DPAD_DOWN", GbaGame.DOWN), Map.entry("DPAD_LEFT", GbaGame.LEFT), Map.entry("DPAD_RIGHT", GbaGame.RIGHT),
        Map.entry("LEFT_SHOULDER", GbaGame.L), Map.entry("RIGHT_SHOULDER", GbaGame.R));
    static final Map<Integer, String> GAMEPAD = Map.ofEntries(
        Map.entry(KeyEvent.KEYCODE_BUTTON_A, "A"), Map.entry(KeyEvent.KEYCODE_BUTTON_B, "B"), Map.entry(KeyEvent.KEYCODE_BUTTON_X, "B"),
        Map.entry(KeyEvent.KEYCODE_BUTTON_START, "START"), Map.entry(KeyEvent.KEYCODE_BUTTON_SELECT, "BACK"),
        Map.entry(KeyEvent.KEYCODE_BUTTON_L1, "LEFT_SHOULDER"), Map.entry(KeyEvent.KEYCODE_BUTTON_R1, "RIGHT_SHOULDER"),
        Map.entry(KeyEvent.KEYCODE_DPAD_UP, "DPAD_UP"), Map.entry(KeyEvent.KEYCODE_DPAD_DOWN, "DPAD_DOWN"),
        Map.entry(KeyEvent.KEYCODE_DPAD_LEFT, "DPAD_LEFT"), Map.entry(KeyEvent.KEYCODE_DPAD_RIGHT, "DPAD_RIGHT"));

    private GbaGame game;
    private PlayLayer layer;
    private SurfaceView screen;
    private TouchPad touch;
    private FrameLayout root;
    private File place;             // where the player left off
    private boolean menu;
    private boolean dropPlace;      // "Exit" without saving: the place isn't kept on the way out
    private int keptAt;             // the picture count at the last save
    private Store store;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        store = new Store(this);
        String id = getIntent().getStringExtra("game");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try {
            game = new GbaGame(store.rom(id), new File(store.saves(), id + ".sav"));
        } catch (IllegalArgumentException e) {
            store.log("error", e.getMessage());
            Toast.makeText(this, "This file isn’t a game Everplay can play.", Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        place = new File(store.saves(), id + ".place");
        if (place.exists() && !game.load(place)) store.log("error", "couldn't go back to the last place in " + id);

        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF05080F);
        screen = new SurfaceView(this);
        screen.getHolder().addCallback(this);
        root.addView(screen);
        setContentView(root);
        layer = new PlayLayer(this, root, id, this);
        touch = new TouchPad(this, layer.pad, () -> layer.toggleMenu());
        root.addView(touch, 1);
        root.addOnLayoutChangeListener((v, l, t, r, bo, ol, ot, or, ob) -> { if (r - l != or - ol || bo - t != ob - ot) root.post(this::place); });
        root.setOnApplyWindowInsetsListener((v, in) -> { root.post(this::place); return in; });
        getWindow().getDecorView().post(this::fullScreen);
    }

    private void fullScreen() {
        var c = getWindow().getInsetsController();
        if (c != null) {
            c.hide(WindowInsets.Type.systemBars());
            c.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }

    /** Upright: the game on top, buttons below, so a half-folded Flip stands by itself. Sideways: buttons at both sides. */
    private void place() {
        int w = root.getWidth(), h = root.getHeight(), top = 0;
        if (w == 0 || h == 0 || screen == null) return;
        WindowInsets in = root.getRootWindowInsets();
        if (in != null) top = in.getInsets(WindowInsets.Type.displayCutout()).top;
        boolean upright = h > w;
        if (upright) {
            // As on the handheld: the screen near the top in a dark glass bezel that fits it, and the
            // keys in all the room below (Daniel, 30 Dec: the bigger shell around the screen looked odd).
            int edge = Math.round(w * 0.075f);                 // the shell and the bezel at each side
            int gw = w - 2 * edge, gh = gw * 2 / 3;
            int gx = edge, gy = top + Math.round(w * 0.075f);
            int keysTop = gy + gh + Math.round(w * 0.1f);
            FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(gw, gh, Gravity.TOP | Gravity.LEFT);
            p.topMargin = gy; p.leftMargin = gx;
            screen.setLayoutParams(p);
            touch.setLayoutParams(new FrameLayout.LayoutParams(w, h, Gravity.TOP));
            touch.upright(true);
            touch.frame(new android.graphics.RectF(gx, gy, gx + gw, gy + gh), keysTop);
            return;
        }
        // Sideways, as the handheld is held: the screen in the middle at full height, the keys at both sides.
        int gh = h, gw = gh * 3 / 2;                          // the whole height (Daniel: "as large as possible")
        if (gw > w * 0.74f) { gw = Math.round(w * 0.74f); gh = gw * 2 / 3; }
        int gx = (w - gw) / 2, gy = (h - gh) / 2;
        FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(gw, gh, Gravity.TOP | Gravity.LEFT);
        p.topMargin = gy; p.leftMargin = gx;
        screen.setLayoutParams(p);
        touch.setLayoutParams(new FrameLayout.LayoutParams(w, h, Gravity.TOP));
        touch.upright(false);
        touch.frame(new android.graphics.RectF(gx, gy, gx + gw, gy + gh), 0);
    }

    @Override protected void onResume() { super.onResume(); if (game != null) { fullScreen(); layer.start(); game.pause(menu); } }

    @Override protected void onPause() {
        super.onPause();
        if (game == null) return;
        layer.stop();
        game.pause(true);
        // Kept every time the player leaves, also when a call comes in or the battery runs low,
        // unless they chose Exit without saving.
        if (dropPlace) return;
        if (!game.save(place)) store.log("error", "the place in the game wasn't kept");
    }

    @Override protected void onDestroy() {
        super.onDestroy();
        if (game == null) return;
        layer.close();
        store.log("play", "closed after " + game.frames() + " pictures");
        game.close();
    }

    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (layer != null) layer.turned(); }

    @Override public void surfaceCreated(SurfaceHolder h) { }
    @Override public void surfaceChanged(SurfaceHolder h, int f, int w, int he) {
        Surface s = h.getSurface();
        game.surface(s);
    }
    @Override public void surfaceDestroyed(SurfaceHolder h) { game.surface(null); }

    // ---- PlayLayer.Game ----
    @Override public void pad(Pad.State s) {
        int k = 0;
        for (String b : s.buttons) k |= KEYS.getOrDefault(b, 0);
        game.keys(k);
        if (touch != null) touch.show(k);
    }
    @Override public GameEye eye() { return new GameEye(game.code(), game::read, () -> names(game.keysRead())); }
    private static java.util.Set<String> names(int keys) {
        java.util.Set<String> out = new java.util.HashSet<>();
        for (Map.Entry<String, Integer> k : KEYS.entrySet()) if ((keys & k.getValue()) != 0) out.add(k.getKey());
        return out;
    }
    @Override public void pause(boolean on) { menu = on; game.pause(on); }
    @Override public void leave() { finish(); }
    @Override public Screen screen() { return out -> { game.picture(out); return true; }; }
    @Override public boolean saves() { return true; }
    @Override public boolean keep() {
        boolean ok = game.save(place);
        if (ok) keptAt = game.frames(); else store.log("error", "save: the place in the game wasn't kept");
        store.log("play", "saved " + ok);
        return ok;
    }
    @Override public boolean unsaved() { return game.frames() - keptAt > 180; }      // three seconds of play
    @Override public void leave(boolean keep) {
        dropPlace = !keep;
        store.log("play", keep ? "save and exit" : "exit without saving");
        finish();
    }

    // ---- a real controller ----
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        String b = GAMEPAD.get(e.getKeyCode());
        if (b == null || layer == null) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN) { if (e.getRepeatCount() == 0) layer.pad.press(b, "gamepad"); }
        else layer.pad.release(b, "gamepad");
        return true;
    }

    @Override public boolean onGenericMotionEvent(MotionEvent e) {
        if (layer == null || !e.isFromSource(InputDevice.SOURCE_JOYSTICK) || e.getAction() != MotionEvent.ACTION_MOVE) return super.onGenericMotionEvent(e);
        float x = e.getAxisValue(MotionEvent.AXIS_HAT_X) + e.getAxisValue(MotionEvent.AXIS_X);
        float y = e.getAxisValue(MotionEvent.AXIS_HAT_Y) + e.getAxisValue(MotionEvent.AXIS_Y);
        hold("DPAD_LEFT", x < -0.5f); hold("DPAD_RIGHT", x > 0.5f); hold("DPAD_UP", y < -0.5f); hold("DPAD_DOWN", y > 0.5f);
        return true;
    }

    private void hold(String b, boolean on) { if (on) layer.pad.press(b, "joystick"); else layer.pad.release(b, "joystick"); }
}
