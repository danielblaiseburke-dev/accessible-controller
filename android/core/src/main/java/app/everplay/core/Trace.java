package app.everplay.core;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.IntSupplier;
import java.util.function.LongSupplier;
import java.util.function.UnaryOperator;

/**
 * Follows every command from the sound to what it did in the game, one short line a link:
 * <pre>
 * #12 sound, loudness 0.31, room 0.02
 * #12 guess 'left' +300ms
 * #12.1 map 'left' -> hold DPAD_LEFT, on a first guess +300ms
 * #12.1 button DPAD_LEFT down +301ms
 * #12.1 game read DPAD_LEFT +325ms
 * #12.1 action moved left +350ms
 * #12 word 'left' +900ms
 * </pre>
 * With a Switch, the button goes through the dongle, and what the game then does stays on the Switch:
 * <pre>
 * #13.1 button A down +301ms
 * #13.1 dongle got A down +318ms
 * #13.1 switch read A down +326ms
 * </pre>
 * #12 is the 12th sound, .1 its first command, F3 the 3rd face or head movement. Times count from the
 * start of the sound or movement. It never holds up a command: the buttons go to the game first.
 */
public final class Trace {
    static final long WINDOW_MS = 1000;         // how long after a press the game is watched
    private static final int REPEATS = 4;       // "skip" presses until "stop": only the first ones are written

    private static final class Follow {
        String id, button, way;
        long at;
        GameEye.Look before;
        boolean read;
        final Set<String> seen = new HashSet<>();
    }

    private final Consumer<String> out;
    private final LongSupplier clock;
    private final Map<String, Long> starts = new LinkedHashMap<>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Long> e) { return size() > 100; }
    };
    private final Map<String, Integer> events = new LinkedHashMap<>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Integer> e) { return size() > 100; }
    };
    private final List<Follow> follows = new ArrayList<>();
    private GameEye.Look last;
    private boolean canFollow;

    /** A button on its way to a Switch: seq is the report that carries it. */
    private record Ride(String id, String what, int seq, long at, boolean[] got) { }
    private final List<Ride> rides = new ArrayList<>();
    private IntSupplier newest;                 // null when the game runs in this phone
    private UnaryOperator<String> names = b -> b;

    // the sound being heard now
    private int sounds, commands, loudBlocks, quietBlocks;
    private boolean open, words, quietSince = true;
    private double room = -1, loudest;
    private String guess = "";

    public Trace(Consumer<String> out, LongSupplier clock) { this.out = out; this.clock = clock; }

    /** The buttons leave the phone: newest is the number of the report sent last, names what the console calls each button. */
    public synchronized void through(IntSupplier newest, UnaryOperator<String> names) { this.newest = newest; this.names = names; }

    /** Something about the game or the way to it that belongs to no command. */
    public void note(String s) { out.accept(s); }

    private void line(String id, String s) {
        int dot = id.indexOf('.');
        Long t = starts.get(dot < 0 ? id : id.substring(0, dot));
        out.accept(id + " " + s + (t != null ? " +" + (clock.getAsLong() - t) + "ms" : ""));
    }

    // ---- 1: the sound ----
    private String sound() { return "#" + sounds; }

    private void begin(long at) {
        sounds++;
        commands = 0;
        open = true;
        words = false;
        guess = "";
        loudest = 0;
        starts.put(sound(), at);
    }

    /** How loud each 50 ms of sound is, 0..1. Finds sounds that never become a word. */
    public synchronized void level(double l) {
        if (room < 0) room = l;
        boolean loud = l > Math.max(0.02, room * 3), quiet = l < Math.max(0.015, room * 2);
        room += (l - room) * (l < room ? 0.3 : 0.01);           // the room's own noise: quick to fall, slow to rise
        loudBlocks = loud ? loudBlocks + 1 : 0;
        quietBlocks = quiet ? quietBlocks + 1 : 0;
        if (quietBlocks >= 3) quietSince = true;
        if (!open && quietSince && loudBlocks >= 2) {
            begin(clock.getAsLong() - loudBlocks * Commands.BLOCK_MS);
            quietSince = false;
            out.accept(String.format(java.util.Locale.US, "%s sound, loudness %.2f, room %.2f", sound(), l, room));
        }
        if (!open) return;
        loudest = Math.max(loudest, l);
        // The recogniser is a little behind, so a sound gets a second of quiet to become a word.
        if (!words && quietBlocks * Commands.BLOCK_MS >= 1000) {
            line(sound(), String.format(java.util.Locale.US, "no word: a sound nothing was made of, loudest %.2f", loudest));
            open = false;
        }
    }

    // ---- 2: the word ----
    public synchronized void heard(String text, boolean done) {
        if (!text.isEmpty() && !open) begin(clock.getAsLong());
        if (!text.isEmpty()) words = true;
        if (!done) {
            if (!text.equals(guess) && open) line(sound(), text.isEmpty() ? "guess taken back" : "guess '" + text + "'");
            guess = text;
            return;
        }
        if (!open || !words) return;                            // nothing said, or a sound still waiting to become a word
        boolean any = false;
        for (String w : text.split("\\s+")) any |= !w.isEmpty() && !w.equals(Words.TALK) && !w.equals(Words.UNKNOWN);
        line(sound(), any ? "word '" + text + "'" : text.isEmpty() ? "no word: the guess came to nothing" : "no word: talk, or a sound that isn't in the word list");
        guess = "";
        open = false;
        quietSince = false;
    }

    /** The microphone starts on a new list of words. */
    public synchronized void forget() { open = false; guess = ""; }

    // ---- 3: what the word stands for ----
    /** @return the command's number, for Pad.because */
    public synchronized String mapped(Commands.Note n, boolean done) {
        if (n.actions().isEmpty()) {
            line(sound(), "ignored '" + n.word() + "': " + n.why());
            return sound();
        }
        String id = sound() + "." + ++commands;
        List<String> did = new ArrayList<>();
        for (Action a : n.actions()) did.add(new Action(a.kind(), names.apply(a.button())).toString());
        line(id, "map '" + n.word() + "' -> " + String.join(", ", did) + (done ? "" : ", on a first guess") + (n.why().isEmpty() ? "" : ", " + n.why()));
        return id;
    }

    public synchronized void menu(String word, boolean known) {
        line(sound(), known ? "map '" + word + "' -> Everplay's menu" : "ignored '" + word + "': not said on its own, or not in the menu");
    }

    /** Said while two buttons are being swapped. */
    public synchronized void swap(String word) { line(sound(), "map '" + word + "' -> the button swap"); }

    /** A face or head movement: "F3 smile_left -> tap A". */
    public synchronized void movement(String detail) {
        int s = detail.indexOf(' ');
        starts.put(detail.substring(0, s), clock.getAsLong());
        out.accept(detail.substring(0, s) + " movement" + detail.substring(s));
    }

    // ---- 4: the button ----
    /** For Pad.watch: the button has already been sent to the game. */
    public synchronized void button(String id, String button, boolean down) {
        boolean numbered = id.startsWith("#") || id.startsWith("F");
        if (!numbered && down) starts.put(id, clock.getAsLong());
        events.put(id, 1);
        int n = events.merge(id + " " + button, 1, Integer::sum);
        if (numbered && n > REPEATS) {
            if (n == REPEATS + 1) line(id, "button " + button + " goes on repeating");
            return;
        }
        String what = names.apply(button) + (down ? " down" : " up");
        line(id, "button " + what);
        // The report left before this line was written: the controller goes first, then the log.
        if (newest != null) rides.add(new Ride(id, what, newest.getAsInt(), clock.getAsLong(), new boolean[1]));
        if (!down || !canFollow) return;
        Follow f = new Follow();
        f.id = id;
        f.button = button;
        f.way = button.startsWith("DPAD_") ? button.substring(5).toLowerCase() : null;
        f.at = clock.getAsLong();
        f.before = last;
        follows.add(f);
    }

    /** After a spoken command was carried out: says so when it changed no button. */
    public synchronized void applied(String id, List<Action> actions) {
        // A combo's steps come a moment later.
        if (events.containsKey(id) || actions.stream().anyMatch(a -> a.kind() == Action.Kind.COMBO)) return;
        boolean presses = actions.stream().anyMatch(a -> a.kind() == Action.Kind.HOLD || a.kind() == Action.Kind.TAP || a.kind() == Action.Kind.REPEAT);
        if (!presses && actions.stream().noneMatch(x -> x.kind() == Action.Kind.RELEASE || x.kind() == Action.Kind.RELEASE_ALL)) return;
        line(id, presses ? "button already down, nothing new sent" : "button nothing was held");
    }

    // ---- 5: the way to a Switch ----
    /** The dongle got every report up to number got, and the Switch has read every one up to took. */
    public synchronized void dongle(int got, int took) {
        long t = clock.getAsLong();
        for (Iterator<Ride> i = rides.iterator(); i.hasNext();) {
            Ride r = i.next();
            boolean there = (byte) (got - r.seq) >= 0, read = (byte) (took - r.seq) >= 0;
            if (there && !r.got[0]) { r.got[0] = true; line(r.id, "dongle got " + r.what); }
            if (there && read) line(r.id, "switch read " + r.what);
            else if (t - r.at < WINDOW_MS) continue;
            else line(r.id, there ? "switch never read " + r.what : "dongle never got " + r.what);
            i.remove();
        }
    }

    // ---- 5: a game in this phone ----
    /**
     * What the game is doing now (null if only its buttons are known) and the buttons it noticed since
     * the last look. A change is told when it comes within a second and fits the button. In a busy
     * moment something else may still have caused it.
     */
    public synchronized void look(GameEye.Look now, Set<String> read) {
        canFollow = true;
        long t = clock.getAsLong();
        for (Iterator<Follow> i = follows.iterator(); i.hasNext();) {
            Follow f = i.next();
            if (!f.read && read.contains(f.button)) { f.read = true; line(f.id, "game read " + f.button); }
            boolean finished = f.read && (now == null || f.before == null);
            if (now != null && f.before != null) for (String s : changes(f, now)) {
                if (f.seen.add(s)) line(f.id, "action " + s);
                finished |= !s.startsWith("turned");            // a turn may still become a step
            }
            if (!finished && t - f.at < WINDOW_MS) continue;
            if (!finished) {
                if (!f.read) line(f.id, "game never read " + f.button);
                else if (f.seen.isEmpty()) line(f.id, "action none seen" + where(now));
            }
            i.remove();
        }
        last = now;
    }

    private static String where(GameEye.Look l) {
        return l.text() ? " (text or a menu was open)" : l.act().isEmpty() ? "" : " (the player " + l.act() + ")";
    }

    private static List<String> changes(Follow f, GameEye.Look b) {
        GameEye.Look a = f.before;
        List<String> out = new ArrayList<>();
        if (f.way != null) {
            if (b.facing().equals(f.way) && !a.facing().equals(f.way)) out.add("turned " + f.way);
            int dx = b.x() - a.x(), dy = b.y() - a.y();
            if (a.place() != b.place()) out.add("went to another place");
            else if (switch (f.way) { case "left" -> dx < 0; case "right" -> dx > 0; case "up" -> dy < 0; default -> dy > 0; }) out.add("moved " + f.way);
            else if (a.cursor() != b.cursor()) out.add("moved in a menu");
            return out;
        }
        if (!b.act().isEmpty() && !b.act().equals(a.act())) out.add("the player " + b.act());
        if (a.text() != b.text()) out.add(b.text() ? "text or a menu opened" : "text or a menu closed");
        if (a.screen() != b.screen()) out.add("the screen changed");
        return out;
    }
}
