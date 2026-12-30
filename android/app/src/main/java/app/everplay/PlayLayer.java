package app.everplay;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import app.everplay.core.Action;
import app.everplay.core.Commands;
import app.everplay.core.Controls;
import app.everplay.core.Face;
import app.everplay.core.GameEye;
import app.everplay.core.Pad;
import app.everplay.core.Trace;
import java.util.List;
import org.json.JSONObject;

/**
 * Everplay inside a running game: listens, watches the face, and presses the game's buttons.
 * Also the small line at the top that says what was heard, and the menu that "controller" opens.
 */
final class PlayLayer {
    interface Game {
        void pad(Pad.State s);          // called from several threads, one at a time
        void pause(boolean on);
        void leave();
        /** Games with Everplay's own saves (the handheld's): keep the place now. */
        default boolean saves() { return false; }
        default boolean keep() { return false; }
        default boolean unsaved() { return false; }
        /** Leaves; keep = false leaves without keeping the place since the last save. */
        default void leave(boolean keep) { leave(); }
        /** What the game itself is doing, for the log; null when this game can't be followed. */
        default GameEye eye() { return null; }
        /** For a game that runs outside this phone: carries the log on from the button. */
        default void chain(Trace t) { }
        /** What the log can say about the game when there is no eye(). */
        default String follows() { return "what happens inside this game isn't followed yet"; }
        /** What "Home" in Everplay's menu does here. */
        default String leaving() { return "leave the game. Your place is kept"; }
    }

    // Said on their own while the menu is open. "save and exit" is said as one.
    private static final List<String> MENU = List.of("game", "center", "home");
    private static final List<String> SAVE_MENU = List.of("game", "center", "save", "save and exit", "exit");
    private final List<String> menuWords;
    private boolean exitAsked;          // "exit" with unsaved play: a second "exit" leaves without saving
    private String note = "";

    private final Activity activity;
    private final Game game;
    private final Store store;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final HandlerThread clock = new HandlerThread("pad");
    private final Handler later;
    final Pad pad;
    private final Controls controls;
    private final Trace trace;
    private final GameEye gameEye;
    private final HandlerThread follow = new HandlerThread("follow", android.os.Process.THREAD_PRIORITY_BACKGROUND);
    private final Handler following;
    private final Commands commands;
    private final Face face;
    private final Ear ear;
    private final Eye eye;
    private final boolean useVoice, useFace;

    private final TextView line;
    private final LinearLayout menu;
    private volatile boolean menuOpen, running;
    private String mic = "", cam = "", link = "", last = "";
    private long lastAt, second, looks, lookMs;

    PlayLayer(Activity a, ViewGroup over, String id, Game g) {
        activity = a;
        game = g;
        store = new Store(a);
        clock.start();
        later = new Handler(clock.getLooper());
        pad = new Pad(s -> { store.log("pad", s.toString().isEmpty() ? "-" : s.toString()); game.pad(s); }, (ms, r) -> later.postDelayed(r, ms));
        trace = new Trace(s -> store.log("chain", s), SystemClock::uptimeMillis);
        pad.watch(trace::button);
        g.chain(trace);
        gameEye = g.eye();
        follow.start();
        following = new Handler(follow.getLooper());
        JSONObject profile = store.profile();
        controls = Controls.of(store.game(id), profile.optJSONObject("voice"));
        commands = new Commands(controls);
        face = new Face(controls.face, profile, controls.tapMs, pad, (what, detail) -> {
            if (what.equals("move")) { trace.movement(detail); return; }
            store.log(what, detail);
            if (what.equals("gesture") && detail.contains(" on ")) show(detail.substring(0, detail.indexOf(' ')).replace('_', ' '));
            else if (what.equals("face")) { cam = detail.equals("lost") ? "can’t see your face" : ""; draw(); }
        });
        useVoice = profile.optBoolean("useVoice", true);
        useFace = profile.optBoolean("useFace", true) && face.ready();
        ear = new Ear(a, new Ear.Hears() {
            @Override public void level(float l) { if (running) trace.level(l); }
            @Override public void partial(String t) { heard(t, false); }
            @Override public void done(String t) { heard(t, true); }
            @Override public void status(String s) { mic = s.equals("listening") ? "" : s.startsWith("error") ? "voice is off: " + s.substring(7) : "voice is starting"; draw(); }
        });
        ear.words(controls.vocabulary());
        eye = new Eye(a, new Eye.Sees() {
            @Override public void frame(Face.Frame f, float[] p, float light, long took) {
                if (!running) return;
                if (f == null) face.nothing(SystemClock.uptimeMillis() / 1000.0); else face.frame(f);
                looks++;
                lookMs += took;
                long now = SystemClock.uptimeMillis();
                if (now - second > 5000) {
                    store.log("camera", String.format(java.util.Locale.US, "%.0f pictures a second, %.0f ms each", looks * 1000.0 / (now - second), (double) lookMs / looks));
                    second = now; looks = 0; lookMs = 0;
                }
            }
            @Override public void status(String s) { cam = s.equals("watching") ? "" : s.startsWith("error") ? "face is off: " + s.substring(7) : "camera is starting"; draw(); }
        });

        float d = a.getResources().getDisplayMetrics().density;
        line = new TextView(a);
        line.setTextColor(Color.WHITE);
        line.setTextSize(15);
        line.setPadding((int) (14 * d), (int) (6 * d), (int) (14 * d), (int) (6 * d));
        line.setBackground(round(0xB314243F, 18 * d));
        line.setOnClickListener(v -> open(!menuOpen));
        line.setContentDescription("Everplay menu");
        FrameLayout.LayoutParams top = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        top.topMargin = (int) (8 * d);
        FrameLayout all = new FrameLayout(a);
        all.addView(line, top);
        line.setOnApplyWindowInsetsListener((v, in) -> {
            var cut = in.getInsets(android.view.WindowInsets.Type.displayCutout());
            top.topMargin = cut.top + (int) (8 * d);
            v.setLayoutParams(top);
            return in;
        });

        menu = new LinearLayout(a);
        menu.setOrientation(LinearLayout.VERTICAL);
        menu.setPadding((int) (22 * d), (int) (18 * d), (int) (22 * d), (int) (18 * d));
        menu.setBackground(round(0xF5FFFFFF, 28 * d));
        menuWords = g.saves() ? SAVE_MENU : MENU;
        item("Game", "back to playing");
        if (g.saves()) {
            item("Save", "keep your place now");
            item("Save and exit", "keep your place and leave");
            item("Exit", "leave without saving");
        } else item("Home", g.leaving());
        item("Center", "your head’s place now is its rest");
        menu.setVisibility(View.GONE);
        all.addView(menu, new FrameLayout.LayoutParams((int) (320 * d), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        over.addView(all, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        store.log("play", id + " voice=" + useVoice + " face=" + useFace + " wait=" + controls.confirmMs + " words=" + controls.words);
        store.log("chain", gameEye == null ? g.follows() : gameEye.follows());
        draw();
    }

    private static GradientDrawable round(int color, float r) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(r);
        return g;
    }

    private void item(String word, String does) {
        float d = activity.getResources().getDisplayMetrics().density;
        Button b = new Button(activity);
        b.setAllCaps(false);
        b.setText(word + "\n" + does);
        var t = new android.text.SpannableString(word + "\n" + does);
        t.setSpan(new android.text.style.StyleSpan(Typeface.BOLD), 0, word.length(), 0);
        t.setSpan(new android.text.style.RelativeSizeSpan(1.35f), 0, word.length(), 0);
        b.setText(t);
        b.setTextSize(15);
        b.setTextColor(0xFF14243F);
        b.setMinHeight((int) (68 * d));
        b.setBackground(round(0xFFE4EAFA, 20 * d));
        b.setStateListAnimator(null);
        b.setOnClickListener(v -> choose(word.toLowerCase()));
        b.setContentDescription(word + ". " + does);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = menu.getChildCount() == 0 ? 0 : (int) (10 * d);
        menu.addView(b, p);
    }

    void start() {
        if (running) return;
        running = true;
        second = SystemClock.uptimeMillis();
        if (gameEye != null) following.post(this::follow);
        if (useVoice && activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) ear.start();
        if (useFace && activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) eye.start(null, rotation());
    }

    /** Looks at the game 40 times a second, on a thread of its own, to see what each button did. */
    private void follow() {
        following.removeCallbacksAndMessages(null);
        if (!running) return;
        trace.look(gameEye.look(), gameEye.buttonsRead());
        following.postDelayed(this::follow, 25);
    }

    void stop() {
        running = false;
        ear.stop();
        eye.stop();
        face.letGo();
        commands.reset();
        pad.releaseAll();
    }

    /** What is wrong between the phone and the console, "" when nothing is. */
    void link(String s) { link = s; draw(); }

    void close() { stop(); clock.quitSafely(); follow.quitSafely(); }

    void turned() { eye.turn(rotation()); }

    @SuppressWarnings("deprecation")
    private int rotation() { return activity.getWindowManager().getDefaultDisplay().getRotation(); }

    // ---- voice ----
    private void heard(String text, boolean done) {
        if (!running) return;
        if (!text.isEmpty()) face.talking(SystemClock.uptimeMillis() / 1000.0);
        trace.heard(text, done);
        if (menuOpen) {
            // Said on its own, and only once it is certain: these words leave the game.
            if (done && !text.isEmpty()) trace.menu(text.trim(), menuWords.contains(text.trim()));
            if (done && menuWords.contains(text.trim())) main.post(() -> choose(text.trim()));
            return;
        }
        List<Action> actions = done ? commands.done(text) : commands.partial(text);
        for (Commands.Note n : commands.notes()) {
            String id = trace.mapped(n, done);
            if (n.actions().isEmpty()) continue;
            pad.because(id, () -> { for (Action a : n.actions()) Commands.apply(a, pad, controls); });
            trace.applied(id, n.actions());
            for (Action a : n.actions()) switch (a.kind()) {
                case APP -> main.post(() -> open(true));
                case SLEEP -> { face.pause(true); draw(); }
                case WAKE -> { face.pause(false); draw(); }
                default -> { }
            }
        }
        if (!actions.isEmpty()) {
            String[] w = text.replace("[talk]", "").replace("[unk]", "").trim().split("\\s+");
            show(w[w.length - 1]);
        }
    }

    // ---- the menu ----
    void toggleMenu() { open(!menuOpen); }

    void open(boolean on) {
        if (menuOpen == on) return;
        menuOpen = on;
        pad.releaseAll();
        face.pause(on || commands.asleep());
        commands.reset();
        trace.forget();
        ear.words(on ? List.of(String.join(" ", menuWords).split(" ")) : controls.vocabulary());
        exitAsked = false;
        note = "";
        menu.setVisibility(on ? View.VISIBLE : View.GONE);
        game.pause(on);
        draw();
    }

    private void choose(String word) {
        if (!menuOpen) return;
        switch (word) {
            case "game" -> open(false);
            case "center" -> { face.recenter(); open(false); show("centered"); }
            case "home" -> { open(false); game.leave(); }
            case "save" -> { boolean ok = game.keep(); open(false); show(ok ? "Saved" : "Couldn’t save"); }
            case "save and exit" -> { game.keep(); open(false); game.leave(true); }
            case "exit" -> {
                if (game.unsaved() && !exitAsked) { exitAsked = true; note = "Not saved yet. Exit again to leave without saving"; draw(); return; }
                open(false);
                game.leave(false);
            }
            default -> { }
        }
    }

    // ---- the line at the top ----
    private void show(String s) { last = s; lastAt = SystemClock.uptimeMillis(); draw(); main.postDelayed(this::draw, 1600); }

    private void draw() {
        main.post(() -> {
            String s;
            if (menuOpen) s = note.isEmpty() ? "Say one of these" : note;
            else if (commands.asleep()) s = "Asleep. Say “wake”";
            else if (SystemClock.uptimeMillis() - lastAt < 1500) s = last;
            else if (!link.isEmpty()) s = link;
            else if (!mic.isEmpty()) s = mic;
            else if (!cam.isEmpty()) s = cam;
            else s = "●";
            line.setText(s);
            line.setAlpha(s.equals("●") ? 0.35f : 1f);
        });
    }
}
