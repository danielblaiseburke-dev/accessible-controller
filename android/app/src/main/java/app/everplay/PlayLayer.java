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
import app.everplay.core.Lips;
import app.everplay.core.Pad;
import app.everplay.core.Screen;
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
        /** The game's picture, for AI Assist: all it ever knows about the game. Null: it can't be seen. */
        default Screen screen() { return null; }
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
        /** What this console calls a button, or null for Everplay's own name. */
        default String called(String button) { return null; }
        /** Does pause() really stop the game? */
        default boolean pauses() { return true; }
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
    private final Assist assist;            // null in games it hasn't learned to see
    private final Eye eye;
    private final boolean useVoice, useFace;
    private final Lips lips = new Lips();
    // The in-game swap: paused, waiting for two buttons, then for the confirm or cancel word.
    private volatile boolean swapping;
    private String swapA, swapB;
    private final LinearLayout swapBox;
    private final TextView swapTitle, swapPair, swapSay;

    private final TextView line;
    private final LinearLayout menu;
    private volatile boolean menuOpen, running;
    private String guess = "";
    private String mic = "", cam = "", link = "", last = "";
    private volatile String doing = "";     // what AI Assist is at
    private long lastAt, lastFor, second, looks, lookMs;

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
            if (what.equals("combo")) { if (!swapping && !menuOpen) { Commands.play(controls.combos.get(detail), pad, "face"); show(detail); } return; }
            if (what.equals("gesture") && detail.contains(" on ")) show(detail.substring(0, detail.indexOf(' ')).split("#")[0].replace('_', ' '));
            else if (what.equals("face")) { cam = detail.equals("lost") ? "can’t see your face" : ""; draw(); }
        });
        useVoice = profile.optBoolean("useVoice", true);
        useFace = profile.optBoolean("useFace", true) && face.ready();
        ear = new Ear(a, new Ear.Hears() {
            @Override public void level(float l) { if (running) trace.level(l); }
            @Override public void partial(String t) { heard(t, false); }
            @Override public void done(String t) { heard(t, true); }
            @Override public void sentence(String fixed, String free) { if (running && assist != null && assist.listening()) assist.sentence(fixed, free); }
            @Override public void status(String s) { mic = s.equals("listening") ? "" : s.startsWith("error") ? "voice is off: " + s.substring(7) : "voice is starting"; draw(); }
        });
        Screen screen = g.screen();
        String sees = store.game(id).optString("assist");
        assist = !useVoice || controls.assistWord == null || screen == null ? null
            : new Assist(a, sees, controls, screen, pad, new Assist.Shows() {
                @Override public void ear(List<String> sentences) { trace.forget(); if (sentences != null) ear.sentences(sentences); else words(); }
                @Override public void line(String text, boolean stays) { doing = stays ? text : ""; if (stays) draw(); else show(text, 3500); }
                @Override public void log(String what, String detail) { store.log(what, detail); }
            });
        words();
        eye = new Eye(a, new Eye.Sees() {
            @Override public void frame(Face.Frame f, float[] p, float light, long took) {
                if (!running) return;
                if (f == null) face.nothing(SystemClock.uptimeMillis() / 1000.0); else { if (useFace) face.frame(f); lips.see(SystemClock.uptimeMillis() / 1000.0, f.values); }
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
        // The in-game swap's panel: what is being swapped, and what to say.
        swapBox = new LinearLayout(a);
        swapBox.setOrientation(LinearLayout.VERTICAL);
        swapBox.setGravity(Gravity.CENTER_HORIZONTAL);
        swapBox.setPadding((int) (22 * d), (int) (18 * d), (int) (22 * d), (int) (18 * d));
        swapBox.setBackground(round(0xF5FFFFFF, 28 * d));
        swapTitle = text(a, 22, true);
        swapPair = text(a, 30, true);
        swapPair.setTextColor(0xFFE07B12);
        swapSay = text(a, 15, false);
        swapBox.addView(text(a, 13, true, g.pauses() ? "Game paused" : "All buttons let go. The game goes on"));
        swapBox.addView(swapTitle);
        swapBox.addView(swapPair);
        swapBox.addView(swapSay);
        swapBox.setVisibility(View.GONE);
        all.addView(swapBox, new FrameLayout.LayoutParams((int) (360 * d), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        all.addView(menu, new FrameLayout.LayoutParams((int) (320 * d), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        over.addView(all, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        store.log("play", id + " voice=" + useVoice + " face=" + useFace + " lips=" + controls.lips + " wait=" + controls.confirmMs + " words=" + controls.words);
        store.log("chain", gameEye == null ? g.follows() : gameEye.follows());
        draw();
    }

    private static GradientDrawable round(int color, float r) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(r);
        return g;
    }

    private static TextView text(Activity a, int size, boolean bold, String... s) {
        TextView t = new TextView(a);
        t.setTextSize(size);
        t.setTextColor(0xFF14243F);
        t.setGravity(Gravity.CENTER);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        if (s.length > 0) t.setText(s[0]);
        t.setPadding(0, (int) (4 * a.getResources().getDisplayMetrics().density), 0, 0);
        return t;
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
        // Lip Assist needs the camera too, also when the face presses nothing.
        if ((useFace || controls.lips && useVoice) && activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) eye.start(null, rotation());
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

    void close() { stop(); if (assist != null) assist.close(); clock.quitSafely(); follow.quitSafely(); }

    void turned() { eye.turn(rotation()); }

    @SuppressWarnings("deprecation")
    private int rotation() { return activity.getWindowManager().getDefaultDisplay().getRotation(); }

    // ---- voice ----
    private void words() { ear.words(menuOpen ? List.of(String.join(" ", menuWords).split(" ")) : controls.vocabulary(), menuOpen || assist == null ? null : controls.assistWord); }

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
        if (assist != null && assist.listening()) {     // this is a sentence for AI Assist, not button words
            if (!done && !text.equals(guess)) assist.partial(guess = text);
            return;
        }
        if (swapping) { if (done) { if (!text.isEmpty()) trace.swap(text.trim()); main.post(() -> swapHeard(text)); } return; }
        List<Action> actions = done ? commands.done(text) : commands.partial(text);
        // Lip Assist: a word acts only if the player's lips moved with it. Stopping always works.
        boolean still = controls.lips && !actions.isEmpty() && !lips.allows(SystemClock.uptimeMillis() / 1000.0);
        if (still) actions = new java.util.ArrayList<>();
        for (Commands.Note heard : commands.notes()) {
            Commands.Note n = still ? heard.onlyStops("the lips were still, so not the player") : heard;
            if (still) {
                actions.addAll(n.actions());
                if (done && n.actions().size() < heard.actions().size()) show("Not you (lips still)");
            }
            String id = trace.mapped(n, done);
            if (n.actions().isEmpty()) continue;
            pad.because(id, () -> { for (Action a : n.actions()) {
                // The player's own words always win. A press ends AI Assist by itself (core/Pad); the others do it here.
                if (a.kind() != Action.Kind.TAP && a.kind() != Action.Kind.ASSIST) pad.takeOver();
                Commands.apply(a, pad, controls);
            } });
            trace.applied(id, n.actions());
            for (Action a : n.actions()) switch (a.kind()) {
                case ASSIST -> { if (assist != null) assist.listen(); return; }
                case APP -> main.post(() -> open(true));
                case SWAP -> main.post(this::swapStart);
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

    // ---- the in-game swap (Daniel, 30 Dec) ----
    // The swap word pauses the game. Two buttons are named, the new pairing shows, and the confirm word
    // keeps it (for this game, until it is closed) or the cancel word goes back.
    private void swapStart() {
        if (swapping || menuOpen) return;
        swapping = true;
        swapA = swapB = null;
        pad.releaseAll();
        face.pause(true);
        commands.reset();
        List<String> heard = new java.util.ArrayList<>(controls.words.keySet());
        heard.add(controls.confirmWord);
        heard.add(controls.cancelWord);
        trace.forget();
        ear.words(heard);
        game.pause(true);
        swapPaint();
        swapBox.setVisibility(View.VISIBLE);
        draw();
    }

    private void swapPaint() {
        String a = swapA == null ? "" : name(swapA), b = swapB == null ? "" : name(swapB);
        swapTitle.setText(swapA == null ? "Swap two buttons" : swapB == null ? "Now the second button" : a + " and " + b + " swap");
        swapPair.setText(swapA == null ? "" : swapB == null ? a + " ⇄ ?" : a + " ⇄ " + b);
        swapSay.setText(swapB == null ? "Say a button, or “" + controls.cancelWord + "” to go back"
            : "Say “" + controls.confirmWord + "” to keep it, or “" + controls.cancelWord + "” to go back");
    }

    /** A button's name on the swap panel: A, Start, D-pad up. */
    private String name(String b) {
        String own = game.called(b);
        if (own != null) return own;
        return switch (b) {
            case "A", "B", "X", "Y" -> b;
            case "START" -> "Start";
            case "BACK" -> "Select";
            case "LEFT_SHOULDER" -> "L";
            case "RIGHT_SHOULDER" -> "R";
            case "LEFT_TRIGGER" -> "Left trigger";
            case "RIGHT_TRIGGER" -> "Right trigger";
            default -> {
                String s = b.replace("DPAD_", "D-pad ").replace("LSTICK_", "Left stick ").replace("RSTICK_", "Right stick ").replace('_', ' ');
                yield s.substring(0, s.lastIndexOf(' ') + 1) + s.substring(s.lastIndexOf(' ') + 1).toLowerCase();
            }
        };
    }

    private void swapHeard(String text) {
        if (!swapping) return;
        String w = text.replace("[talk]", "").replace("[unk]", "").trim();
        if (w.isEmpty()) return;
        if (w.equals(controls.cancelWord)) { swapEnd(false); return; }
        if (w.equals(controls.confirmWord)) { if (swapB != null) swapEnd(true); return; }
        String b = controls.words.get(w);
        if (b == null) return;
        if (swapA == null) swapA = b;
        else if (swapB == null && !b.equals(swapA)) swapB = b;
        swapPaint();
    }

    private void swapEnd(boolean keep) {
        if (keep && swapA != null && swapB != null) {
            controls.swap(swapA, swapB);
            face.swap(swapA, swapB);
            store.log("swap", swapA + " <-> " + swapB);
        }
        String said = keep ? name(swapA) + " and " + name(swapB) + " swapped" : "Nothing swapped";
        swapping = false;
        swapBox.setVisibility(View.GONE);
        commands.reset();
        trace.forget();
        words();
        face.pause(commands.asleep());
        game.pause(false);
        show(said);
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
        words();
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
    private void show(String s) { show(s, 1500); }
    private void show(String s, long ms) { last = s; lastFor = ms; lastAt = SystemClock.uptimeMillis(); draw(); main.postDelayed(this::draw, ms + 100); }

    private void draw() {
        main.post(() -> {
            String s;
            if (menuOpen) s = note.isEmpty() ? "Say one of these" : note;
            else if (commands.asleep()) s = "Asleep. Say “wake”";
            else if (SystemClock.uptimeMillis() - lastAt < lastFor) s = last;
            else if (!link.isEmpty()) s = link;
            else if (!doing.isEmpty()) s = doing;
            else if (!mic.isEmpty()) s = mic;
            else if (!cam.isEmpty()) s = cam;
            else s = "●";
            line.setText(s);
            line.setAlpha(s.equals("●") ? 0.35f : 1f);
        });
    }
}
