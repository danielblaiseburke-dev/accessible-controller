package app.everplay;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;
import app.everplay.core.Pad;
import app.everplay.core.SwitchPad;
import app.everplay.core.Trace;

/**
 * Plays a game that runs on the Switch. The player looks at the television; the phone stands in front of
 * them, listens and watches their face, and sends the buttons to the dongle in the dock.
 * A plain screen for now: how it looks is waiting for Daniel's say.
 */
public final class SwitchActivity extends Activity implements PlayLayer.Game {
    private static final String[] NEEDS = {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT};

    private Store store;
    private PlayLayer layer;
    private Dongle dongle;
    private TextView words;
    private String name;
    private boolean asked;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        store = new Store(this);
        String id = getIntent().getStringExtra("game");
        if (id == null || !store.switchGames().has(id)) { finish(); return; }
        name = store.game(id).optString("name");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF14243F);
        words = new TextView(this);
        words.setTextColor(0xFFFFFFFF);
        words.setTextSize(28);
        words.setGravity(Gravity.CENTER);
        int pad = Math.round(28 * getResources().getDisplayMetrics().density);
        words.setPadding(pad, pad, pad, pad);
        root.addView(words, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        layer = new PlayLayer(this, root, id, this);    // makes the dongle, in chain()
        says("looking for the dongle");
    }

    private void says(String s) {
        store.log("dongle", s.isEmpty() ? "ready: the Switch is reading it" : s);
        runOnUiThread(() -> {
            words.setText(name + "\n\n" + (s.isEmpty() ? "Playing on the Switch" : s.substring(0, 1).toUpperCase() + s.substring(1)));
            if (layer != null) layer.link(s);
        });
    }

    private boolean allowed() {
        for (String p : NEEDS) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }

    @Override protected void onStart() {
        super.onStart();
        if (dongle == null) return;
        if (allowed()) dongle.start();
        else if (!asked) { asked = true; requestPermissions(NEEDS, 1); }
        else says("Everplay needs Nearby devices, in the phone’s settings, to find the dongle");
    }

    @Override public void onRequestPermissionsResult(int request, String[] p, int[] granted) {
        super.onRequestPermissionsResult(request, p, granted);
        if (allowed()) dongle.start(); else says("Everplay needs Nearby devices, in the phone’s settings, to find the dongle");
    }

    @Override protected void onResume() { super.onResume(); if (layer != null) layer.start(); }
    @Override protected void onPause() { if (layer != null) layer.stop(); super.onPause(); }     // lets go of every button
    @Override protected void onStop() { if (dongle != null) dongle.stop(); super.onStop(); }
    @Override protected void onDestroy() {
        if (layer != null) layer.close();
        if (dongle != null) dongle.close();
        super.onDestroy();
    }

    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (layer != null) layer.turned(); }

    // ---- PlayLayer.Game ----
    @Override public void chain(Trace t) { dongle = new Dongle(this, store, t, this::says, () -> { if (layer != null) layer.pad.releaseAll(); }); }
    @Override public void pad(Pad.State s) { if (dongle != null) dongle.changed(s); }
    @Override public void pause(boolean on) { }         // the Switch goes on; the menu lets go of every button
    @Override public boolean pauses() { return false; }
    @Override public String called(String b) {
        String s = SwitchPad.name(b);
        return s.equals(b) ? null : switch (s) { case "PLUS" -> "+"; case "MINUS" -> "−"; case "HOME" -> "Home"; default -> s; };
    }
    @Override public void leave() { finish(); }
    @Override public String leaving() { return "back to Everplay. The Switch’s game goes on"; }
    @Override public String follows() { return "a game on the Switch: each button is followed until the Switch has read it. What the game then does stays on the Switch"; }
}
