package app.everplay.core;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * One shared virtual controller. Voice, face, head and touch each press and let go as their own
 * "source", so one letting go never cancels another. Buttons are named by their place on an Xbox
 * controller, like the rest of Everplay; LSTICK_UP and friends push a stick all the way.
 */
public final class Pad {
    /** What the game sees after every change. Called while the pad is locked, in order. */
    public interface Sink { void changed(State s); }
    /** Runs something a little later (the app's own clock, or the tests'). */
    public interface Later { void after(long ms, Runnable r); }
    /** Told of each button going down or up, after the game was, and which command or source did it. */
    public interface Watch { void button(String why, String button, boolean down); }

    public static final class State {
        public final Set<String> buttons = new TreeSet<>();
        public float lx, ly, rx, ry;        // -1..1, up and right are positive

        @Override public String toString() {
            return String.join("+", buttons) + (lx != 0 || ly != 0 ? String.format(" L(%.2f,%.2f)", lx, ly) : "")
                + (rx != 0 || ry != 0 ? String.format(" R(%.2f,%.2f)", rx, ry) : "");
        }
    }

    public static final Set<String> BUTTONS = Set.of("A", "B", "X", "Y", "START", "BACK", "DPAD_UP", "DPAD_DOWN",
        "DPAD_LEFT", "DPAD_RIGHT", "LEFT_SHOULDER", "RIGHT_SHOULDER", "LEFT_TRIGGER", "RIGHT_TRIGGER", "LEFT_THUMB",
        "RIGHT_THUMB", "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT", "RSTICK_UP", "RSTICK_DOWN",
        "RSTICK_LEFT", "RSTICK_RIGHT", "GUIDE", "SHARE");

    private final Sink sink;
    private final Later later;
    private final Map<String, Map<String, Integer>> held = new HashMap<>();   // button -> source -> which press
    private final Map<String, float[]> sticks = new HashMap<>();              // "L:head" -> x, y
    private final Map<String, Integer> repeats = new HashMap<>();             // "voice:A" -> which repeat
    private final Map<String, Integer> combos = new HashMap<>();              // "voice:combo" -> which combo is playing
    private int count;
    private String last = "";
    private Guest guest;            // AI Assist, while it has the pad
    private Watch watch = (w, b, d) -> { };
    private String why;                                                       // the command being carried out now
    private final Set<String> down = new TreeSet<>();

    public Pad(Sink sink, Later later) { this.sink = sink; this.later = later; }

    public synchronized void watch(Watch w) { watch = w; }

    /** Carries out one command. Everything it does to the buttons, also later on, is told as done by it. */
    public synchronized void because(String command, Runnable r) {
        String was = why;
        why = command;
        try { r.run(); } finally { why = was; }
    }

    private void later(long ms, String source, Runnable r) {
        String w = why != null ? why : source;
        later.after(ms, () -> because(w, r));
    }

    public synchronized void press(String button, String source) {
        if (!BUTTONS.contains(button)) return;
        player(button, source);
        held.computeIfAbsent(button, k -> new HashMap<>()).put(source, ++count);
        push(source);
    }

    public synchronized void release(String button, String source) {
        repeats.remove(source + ":" + button);
        Map<String, Integer> s = held.get(button);
        if (s != null && s.remove(source) != null) push(source);
    }

    /** Presses for a moment. A button already down is let go first, so the game sees a new press. */
    public synchronized void tap(String button, String source, long ms) {
        if (!BUTTONS.contains(button)) return;
        player(button, source);
        Map<String, Integer> s = held.get(button);
        if (s != null && !s.isEmpty()) {
            Map<String, Integer> before = new HashMap<>(s);
            s.clear();
            push(source);
            later(50, source, () -> { restore(button, before); tapNow(button, source, ms); });
        } else tapNow(button, source, ms);
    }

    private synchronized void restore(String button, Map<String, Integer> before) {
        // Only a direction goes on being held after a tap of the same button: walking continues.
        if (button.contains("_UP") || button.contains("_DOWN") || button.contains("_LEFT") || button.contains("_RIGHT")) {
            before.keySet().removeIf(k -> k.contains(":tap") || over(k));
            held.computeIfAbsent(button, k -> new HashMap<>()).putAll(before);
        }
    }

    private synchronized void tapNow(String button, String source, long ms) {
        if (over(source)) return;           // the player took over in the meantime
        String src = source + ":tap";
        int mine = ++count;
        held.computeIfAbsent(button, k -> new HashMap<>()).put(src, mine);
        push(source);
        later(ms, source, () -> untap(button, src, mine));
    }

    private synchronized void untap(String button, String src, int mine) {
        Map<String, Integer> s = held.get(button);
        if (s != null && Integer.valueOf(mine).equals(s.get(src))) { s.remove(src); push(src); }
    }

    /** A combo's steps, one after another: each step's buttons go down together for its time, then up.
     *  Letting go of the source ("stop"), AI Assist or another combo drops the steps still to come. */
    public synchronized void steps(List<Controls.Step> steps, String source) {
        player("", source);
        int mine = ++count;
        String src = source + ":combo";
        combos.put(src, mine);
        long at = 0;
        for (Controls.Step s : steps) {
            long start = at, ms = s.ms();
            if (!s.buttons().isEmpty()) {
                later(start, source, () -> { synchronized (this) {
                    if (!Integer.valueOf(mine).equals(combos.get(src))) return;
                    for (String b : s.buttons()) if (BUTTONS.contains(b)) held.computeIfAbsent(b, k -> new HashMap<>()).put(src, mine);
                    push(source);
                } });
                later(start + ms, source, () -> { synchronized (this) { for (String b : s.buttons()) { Map<String, Integer> h = held.get(b); if (h != null && Integer.valueOf(mine).equals(h.get(src))) h.remove(src); } push(source); } });
            }
            at += ms + (s.buttons().isEmpty() ? 0 : 40);      // a short gap, so the same button twice is two presses
        }
    }

    /** Keeps tapping until the source lets go (or `times` presses; 0 = no end). */
    public synchronized void repeat(String button, String source, long every, int times, long ms) {
        player(button, source);
        int mine = ++count;
        repeats.put(source + ":" + button, mine);
        again(button, source, every, times, ms, mine, 0);
    }

    private synchronized void again(String button, String source, long every, int times, long ms, int mine, int done) {
        if (!Integer.valueOf(mine).equals(repeats.get(source + ":" + button))) return;
        if (times > 0 && done >= times) { repeats.remove(source + ":" + button); return; }
        tapNow(button, source, Math.min(ms, every / 2));
        later(every, source, () -> again(button, source, every, times, ms, mine, done + 1));
    }

    public synchronized void stick(char stick, String source, float x, float y) {
        String key = stick + ":" + source;
        if (x == 0 && y == 0) { if (sticks.remove(key) == null) return; }
        else {
            player("", source);
            float[] was = sticks.put(key, new float[] {x, y});
            if (was != null && was[0] == x && was[1] == y) return;
        }
        push(source);
    }

    public synchronized void releaseSource(String source) {
        repeats.keySet().removeIf(k -> k.startsWith(source + ":"));
        combos.remove(source + ":combo");
        for (Map<String, Integer> s : held.values()) s.keySet().removeIf(k -> k.equals(source) || k.startsWith(source + ":"));
        for (Iterator<String> i = sticks.keySet().iterator(); i.hasNext();) if (i.next().endsWith(":" + source)) i.remove();
        push(source);
    }

    public synchronized void releaseAll() {
        takeOver();
        repeats.clear();
        combos.clear();
        held.clear();
        sticks.clear();
        push("everything let go");
    }

    public synchronized boolean isHeld(String button) {
        Map<String, Integer> s = held.get(button);
        return s != null && !s.isEmpty();
    }

    public synchronized State state() {
        State st = new State();
        Set<String> down = new HashSet<>();
        for (Map.Entry<String, Map<String, Integer>> e : held.entrySet()) if (!e.getValue().isEmpty()) down.add(e.getKey());
        for (float[] v : byStick('L')) { st.lx += v[0]; st.ly += v[1]; }
        for (float[] v : byStick('R')) { st.rx += v[0]; st.ry += v[1]; }
        // A spoken direction wins over the head on that stick: it is said on purpose.
        for (char c : new char[] {'L', 'R'}) {
            String n = c + "STICK_";
            float x = (down.contains(n + "RIGHT") ? 1 : 0) - (down.contains(n + "LEFT") ? 1 : 0);
            float y = (down.contains(n + "UP") ? 1 : 0) - (down.contains(n + "DOWN") ? 1 : 0);
            if (x == 0 && y == 0) continue;
            if (x != 0 && y != 0) { x *= 0.7071f; y *= 0.7071f; }
            if (c == 'L') { st.lx = x; st.ly = y; } else { st.rx = x; st.ry = y; }
        }
        st.lx = clamp(st.lx); st.ly = clamp(st.ly); st.rx = clamp(st.rx); st.ry = clamp(st.ry);
        for (String b : down) if (!b.contains("STICK_")) st.buttons.add(b);
        return st;
    }

    // ---- AI Assist: a guest on the pad, which gives way to the player at once ----

    /**
     * AI Assist's hold on the pad. The first press by anybody else ends it for good, inside the pad and
     * before that press reaches the game, however busy AI Assist itself is at that moment.
     */
    public final class Guest {
        private final String source;
        private final Runnable over;
        private boolean reading;

        private Guest(String source, Runnable over) { this.source = source; this.over = over; }

        public boolean on() { synchronized (Pad.this) { return guest == this; } }
        /** A text is on the screen between two steps: "a" and "b" only turn the page then. */
        public void reading(boolean on) { synchronized (Pad.this) { reading = on; } }

        /** Down until released. Only one direction at a time. */
        public void hold(String button) {
            synchronized (Pad.this) {
                if (guest != this) return;
                if (Controls.DIRECTIONS.contains(button)) dropDirections(button);
                Pad.this.press(button, source);
            }
        }
        public void release(String button) { synchronized (Pad.this) { if (guest == this) Pad.this.release(button, source); } }
        public void tap(String button, long ms) {
            synchronized (Pad.this) {
                if (guest != this) return;
                if (Controls.DIRECTIONS.contains(button)) dropDirections(button);
                Pad.this.tap(button, source, ms);
            }
        }
        /** Several buttons in one go, two directions at once included: "DPAD_UP+B" down, "A" up. */
        public void change(String down, String up) {
            synchronized (Pad.this) {
                if (guest != this) return;
                for (String b : up.split("\\+")) { Map<String, Integer> s = held.get(b); if (s != null) s.remove(source); }
                for (String b : down.split("\\+")) if (BUTTONS.contains(b)) held.computeIfAbsent(b, k -> new HashMap<>()).put(source, ++count);
                push(source);
            }
        }
        private void dropDirections(String but) {
            for (String d : Controls.DIRECTIONS) if (!d.equals(but)) Pad.this.release(d, source);
        }
        /** Finished: lets go of everything, without "you took over". */
        public void leave() { synchronized (Pad.this) { if (guest == this) { guest = null; releaseSource(source); } } }
    }

    /** Hands the pad to AI Assist, with nothing held. `over` runs, once and quickly, when the player takes it back. */
    public synchronized Guest guest(Runnable over) {
        releaseAll();
        return guest = new Guest("assist" + ++count, over);
    }

    /** The player did something: AI Assist lets go. Costs nothing when it isn't in use. */
    public synchronized void takeOver() {
        Guest g = guest;
        if (g == null) return;
        guest = null;
        because(g.source, () -> releaseSource(g.source));        // the log: AI Assist's own buttons go up, not the player's
        g.over.run();
    }

    private void player(String button, String source) {
        if (guest == null || source.startsWith("assist")) return;
        if (guest.reading && (button.equals("A") || button.equals("B"))) return;
        takeOver();
    }

    private boolean over(String source) { return source.startsWith("assist") && (guest == null || !source.startsWith(guest.source)); }

    private Iterable<float[]> byStick(char c) {
        return () -> sticks.entrySet().stream().filter(e -> e.getKey().charAt(0) == c).map(Map.Entry::getValue).iterator();
    }

    private static float clamp(float v) { return Math.max(-1, Math.min(1, v)); }

    private void push(String source) {
        State s = state();
        String key = s.buttons + "|" + s.lx + "|" + s.ly + "|" + s.rx + "|" + s.ry;
        if (!key.equals(last)) {
            last = key;
            sink.changed(s);
        }
        for (String b : BUTTONS) {
            boolean on = isHeld(b);
            if (on ? down.add(b) : down.remove(b)) watch.button(why != null ? why : source, b, on);
        }
    }
}
