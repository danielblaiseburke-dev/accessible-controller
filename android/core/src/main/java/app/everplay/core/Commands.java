package app.everplay.core;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Turns recognised words into actions, as soon as they show up and without acting twice.
 * The rules and waits are the ones tuned in the Windows app (voice_helper/commands.py):
 * a first guess must stay the same for a while; directions and "stop" act sooner; a command inside
 * ordinary talk is ignored; the words that pause voice or leave the game must be said on their own.
 */
public final class Commands {
    public static final int BLOCK_MS = 50;      // the recogniser answers once for each piece of sound this long
    static final int DIRECTION_MS = 100, STOP_PARTIALS = 3;

    /** What one word did, or why it did nothing. For the log only: the actions are the ones returned. */
    public record Note(String word, List<Action> actions, String why) {
        /** The same word, held back: only letting go still counts. */
        public Note onlyStops(String because) {
            List<Action> kept = actions.stream().filter(a -> a.kind() == Action.Kind.RELEASE || a.kind() == Action.Kind.RELEASE_ALL).toList();
            return kept.size() == actions.size() ? this : new Note(word, kept, because);
        }
    }

    private List<Note> notes = new ArrayList<>();
    private final Controls c;
    private final int confirm, stop;
    private String pending;                     // "hold", "step", "release" or "repeat" was just said
    private String said;                        // the button named just before, for "a hold"
    private String[] joined;                    // what "a hold" just did: way, button, whether to undo it
    private boolean wasHeld, asleep;
    private final List<String> acted = new ArrayList<>();
    private final Map<Integer, String> early = new HashMap<>();
    private final List<List<String>> recent = new ArrayList<>();

    public Commands(Controls c) {
        this.c = c;
        confirm = 1 + c.confirmMs / BLOCK_MS;
        stop = Math.min(confirm, STOP_PARTIALS);
    }

    public boolean asleep() { return asleep; }

    /** Word by word, what the last partial() or done() did. */
    public List<Note> notes() { return notes; }

    private List<Action> note(String w, List<Action> did, String why) {
        notes.add(new Note(w, did, why));
        return did;
    }

    private List<Action> tell(String w, String why) {
        List<Action> did = feed(w);
        if (did.isEmpty()) why = asleep ? "voice is asleep" : c.ways.containsKey(w) || w.equals(c.stepWord) ? "waits for the button it goes with" : "does nothing in this game";
        return note(w, did, why);
    }

    List<Action> feed(String w) {
        String[] j = joined;
        joined = null;
        String button = c.words.get(w);
        if (j != null && button != null && !asleep) {
            // "a hold b" said in one go means "hold b": a goes back to the single press it was.
            pending = j[0];
            List<Action> out = new ArrayList<>();
            if (j[2] != null && !j[1].equals(button)) out.add(new Action(Action.Kind.RELEASE, j[1]));
            out.addAll(feedOne(w));
            return out;
        }
        return feedOne(w);
    }

    private List<Action> feedOne(String w) {
        if (asleep) {
            if (!w.equals(c.wakeWord)) return List.of();
            asleep = false;
            return List.of(Action.of(Action.Kind.WAKE));
        }
        if (w.equals(c.appWord)) { forget(); return List.of(Action.of(Action.Kind.RELEASE_ALL), Action.of(Action.Kind.APP)); }
        if (w.equals(c.sleepWord)) {
            forget();
            asleep = true;
            return List.of(Action.of(Action.Kind.RELEASE_ALL), Action.of(Action.Kind.SLEEP));
        }
        if (c.stopWords.contains(w)) { forget(); return List.of(Action.of(Action.Kind.RELEASE_ALL)); }
        if (w.equals(c.swapWord)) { forget(); return List.of(Action.of(Action.Kind.RELEASE_ALL), Action.of(Action.Kind.SWAP)); }
        if (c.spokenCombo(w) != null) { forget(); return List.of(new Action(Action.Kind.COMBO, w)); }
        String way = c.ways.get(w);
        if (way != null) {
            if (said != null) {           // "a hold", in one breath
                String b = said;
                joined = new String[] {way, b, !way.equals("release") && !wasHeld ? "undo" : null};
                pending = said = null;
                return List.of(act(way, b));
            }
            pending = way;
            return List.of();
        }
        if (w.equals(c.stepWord)) { pending = "step"; return List.of(); }
        if (w.equals(c.skipWord)) { forget(); return List.of(new Action(Action.Kind.REPEAT, c.skipButton)); }
        String button = c.words.get(w);
        if (button == null) return List.of();
        String how = pending != null ? pending : c.modeFor(button);
        said = pending != null ? null : button;
        pending = null;
        wasHeld = how.equals("hold");
        return List.of(act(how, button));
    }

    private void forget() { pending = said = null; }

    private static Action act(String way, String button) {
        return new Action(switch (way) {
            case "hold" -> Action.Kind.HOLD;
            case "release" -> Action.Kind.RELEASE;
            case "repeat" -> Action.Kind.REPEAT;
            default -> Action.Kind.TAP;
        }, button);
    }

    private record Heard(List<String> words, List<Boolean> inTalk) { }

    private static Heard split(String text) {
        String[] raw = text.trim().isEmpty() ? new String[0] : text.toLowerCase().trim().split("\\s+");
        Heard h = new Heard(new ArrayList<>(), new ArrayList<>());
        for (int i = 0; i < raw.length; i++) {
            if (raw[i].equals(Words.TALK) || raw[i].equals(Words.UNKNOWN)) continue;
            h.words.add(raw[i]);
            h.inTalk.add(i > 0 && raw[i - 1].equals(Words.TALK) || i + 1 < raw.length && raw[i + 1].equals(Words.TALK));
        }
        return h;
    }

    private boolean isMode(String w) { return w.equals(c.sleepWord) || w.equals(c.wakeWord) || w.equals(c.appWord) || c.alone.contains(w); }

    private boolean settled(int i, String w, boolean early) {
        int need = c.stopWords.contains(w) ? stop : confirm;
        if (early) need = Math.min(need, 1 + DIRECTION_MS / BLOCK_MS);
        if (recent.size() < need) return false;
        for (List<String> r : recent.subList(recent.size() - need, recent.size())) if (r.size() <= i || !r.get(i).equals(w)) return false;
        return true;
    }

    private List<Action> feedUnlessTalk(String w, boolean inTalk, String why) {
        return inTalk && !c.stopWords.contains(w) ? note(w, List.of(), "part of ordinary talk") : tell(w, why);
    }

    private List<Action> confirm(int i, String w, boolean inTalk) {
        String e = early.remove(i);
        if (w.equals(e)) return List.of();
        List<Action> out = new ArrayList<>(letGo(e));
        out.addAll(feedUnlessTalk(w, inTalk, e != null ? "first taken for '" + e + "'" : ""));
        return out;
    }

    private List<Action> letGo(String e) {
        return e != null && !asleep ? note(e, List.of(new Action(Action.Kind.RELEASE, c.words.get(e))), "let go: it was a wrong first guess") : List.of();
    }

    /** The recogniser's guess so far for what is being said right now. Call it for every one, repeats too. */
    public List<Action> partial(String text) {
        notes = new ArrayList<>();
        Heard h = split(text);
        recent.add(h.words);
        while (recent.size() > confirm) recent.remove(0);
        List<Action> out = new ArrayList<>();
        for (int i = acted.size(); i < h.words.size(); i++) {
            String w = h.words.get(i);
            if (w.equals(c.assistWord) && !asleep && settled(i, w, false)) {
                reset();
                out.addAll(note(w, List.of(Action.of(Action.Kind.ASSIST)), ""));     // the rest of the sentence isn't for the buttons
                return out;
            }
            if (isMode(w) || !settled(i, w, false)) break;
            acted.add(w);
            out.addAll(confirm(i, w, h.inTalk.get(i)));
        }
        for (int i = acted.size(); i < h.words.size(); i++) {
            String w = h.words.get(i);
            if (!Controls.DIRECTIONS.contains(c.words.getOrDefault(w, "")) || h.inTalk.get(i) || !settled(i, w, true)) break;
            String was = early.put(i, w);
            if (!w.equals(was)) out.addAll(tell(w, was != null ? "first taken for '" + was + "'" : ""));    // a new direction takes over from the last one
        }
        return out;
    }

    /** What the recogniser settled on after a pause. */
    public List<Action> done(String text) {
        notes = new ArrayList<>();
        Heard h = split(text);
        List<Action> out = new ArrayList<>();
        int n = h.words.size();
        for (int i = 0; i < n; i++) {
            String w = h.words.get(i);
            if (w.equals(c.assistWord)) {
                if (asleep) break;
                reset();
                out.addAll(note(w, List.of(Action.of(Action.Kind.ASSIST)), ""));
                return out;
            }
            if (isMode(w)) {
                if (alone(w, h.words, text)) {
                    boolean was = asleep;
                    out.addAll(tell(w, ""));
                    if (was && !asleep) break;      // "wake up" wakes voice; it doesn't also walk up
                } else note(w, List.of(), "only works said on its own");
                continue;
            }
            if (i < acted.size() && !(i == n - 1 && n == acted.size() && !acted.get(i).equals(w))) {
                if (!acted.get(i).equals(w)) note(w, List.of(), "too late: '" + acted.get(i) + "' was already done for it");
                continue;
            }
            out.addAll(confirm(i, w, h.inTalk.get(i)));
        }
        for (int i = n; i < acted.size(); i++) note(acted.get(i), List.of(), "was done, but isn't in the final words");
        String lastWord = n > 0 ? h.words.get(n - 1) : null;
        for (String e : early.values()) if (!e.equals(lastWord)) out.addAll(letGo(e));
        reset();
        return out;
    }

    public void reset() {
        early.clear();
        acted.clear();
        recent.clear();
        pending = said = null;
        joined = null;
    }

    private boolean alone(String w, List<String> words, String text) {
        Set<String> raw = new HashSet<>(List.of(text.split("\\s+")));
        if (raw.contains(Words.TALK)) return false;
        if (w.equals(c.wakeWord)) return true;
        return words.get(words.size() - 1).equals(w) && c.stopWords.containsAll(words.subList(0, words.size() - 1));
    }

    /** Does what the words asked. Sleep, wake and app are the caller's: it shows them on the screen. */
    public static void apply(Action a, Pad pad, Controls c) {
        switch (a.kind()) {
            case TAP -> pad.tap(a.button(), "voice", c.tapMs);
            case HOLD -> {
                String[] parts = a.button().split("_");
                if (Controls.DIRECTIONS.contains(a.button())) {     // a new direction takes over from the last one
                    for (String d : new String[] {"UP", "DOWN", "LEFT", "RIGHT"}) {
                        if (!d.equals(parts[1])) pad.release(parts[0] + "_" + d, "voice");
                    }
                }
                pad.press(a.button(), "voice");
            }
            case REPEAT -> pad.repeat(a.button(), "voice", c.repeatMs, 0, c.tapMs);
            case RELEASE -> pad.release(a.button(), "voice");
            case RELEASE_ALL -> pad.releaseSource("voice");
            case COMBO -> play(c.combos.get(a.button()), pad, "voice");
            default -> { }
        }
    }

    /** Plays a combo: its steps one after another, or, for a held one, its buttons down until "stop". */
    public static void play(Controls.Combo k, Pad pad, String source) {
        if (k == null) return;
        if (k.held()) { for (Controls.Step s : k.steps()) for (String b : s.buttons()) pad.press(b, source); return; }
        pad.steps(k.steps(), source);
    }
}
