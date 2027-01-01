package app.everplay.core;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** One game's controls for one player: the spoken words, and how the face and head steer. */
public final class Controls {
    public static final Set<String> DIRECTIONS = Set.of("DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
        "LSTICK_UP", "LSTICK_DOWN", "LSTICK_LEFT", "LSTICK_RIGHT");

    public final Map<String, String> words = new LinkedHashMap<>();     // spoken word -> button
    public final Map<String, String> modes = new HashMap<>();           // button -> tap, hold or repeat
    public final Set<String> stopWords;
    public int tapMs = 120, confirmMs = 200, repeatMs = 300;
    public String holdWord = "go", stepWord = "step", skipWord = "skip", releaseWord = "release", repeatWord = "repeat";
    /** Words that go before or after a button's word: "hold a" or "a hold". */
    public Map<String, String> ways = ways();
    public String sleepWord = "sleep", wakeWord = "wake", appWord = "controller";
    /** What "skip" keeps pressing, and words that only work said on their own (such as one that leaves the game). */
    public String skipButton = "A";
    public final Set<String> alone = new java.util.HashSet<>();
    /** Opens AI Assist: what follows is a sentence for it. Only in games it has learned to see; null in the others. */
    public String assistWord;
    public JSONObject face = new JSONObject();
    /** Combos: a word (or a face move) plays several presses. */
    public final Map<String, Combo> combos = new LinkedHashMap<>();
    /** The in-game swap of two buttons: its three words, or null when it is off. */
    public String swapWord, confirmWord, cancelWord;
    /** Voice + Lip Assist, the default: the lips must move with a spoken word, or it is someone else talking. */
    public boolean lips = true;

    public record Step(List<String> buttons, int ms) { }
    /** steps: played one after another. held: its buttons stay down until "stop". face: played by a face move only. */
    public record Combo(String name, List<Step> steps, boolean held, boolean face) { }

    public Controls() { this(new LinkedHashSet<>(List.of("stop", "halt"))); }
    private Controls(Set<String> stop) { stopWords = stop; }

    private Map<String, String> ways() {
        Map<String, String> w = new HashMap<>(Map.of("hold", "hold", releaseWord, "release"));
        w.put(holdWord, "hold");
        w.put(repeatWord, "repeat");
        return w;
    }

    /**
     * @param game   the game's own controls from controls.json: {"words": {...}, "modes": {...}, "face": {...}}
     * @param voice  what voice calibration learned: {"aliases": {"yes": "a"}, "confirmMs": 200}, or null
     */
    public static Controls of(JSONObject game, JSONObject voice) {
        Controls c = new Controls();
        JSONObject w = game.getJSONObject("words");
        for (String k : keys(w)) {
            String b = w.getString(k);
            if (!Pad.BUTTONS.contains(b)) throw new IllegalArgumentException("'" + k + "' presses an unknown button: " + b);
            c.words.put(k.toLowerCase(), b);
        }
        JSONObject m = game.optJSONObject("modes");
        if (m != null) for (String k : keys(m)) c.modes.put(k, m.getString(k));
        c.skipButton = game.optString("skip", c.skipButton);
        if (!Pad.BUTTONS.contains(c.skipButton)) throw new IllegalArgumentException("skip presses an unknown button: " + c.skipButton);
        c.alone.addAll(strings(game.optJSONArray("alone")));
        if (game.optJSONObject("face") != null) c.face = game.getJSONObject("face");
        // The player's own words for every button, from the Controls page.
        if (!game.optString("hold_word").isEmpty()) c.holdWord = game.getString("hold_word").toLowerCase();
        if (!game.optString("repeat_word").isEmpty()) c.repeatWord = game.getString("repeat_word").toLowerCase();
        JSONArray stops = game.optJSONArray("stop_words");
        if (stops != null && stops.length() > 0) { c.stopWords.clear(); for (String s : strings(stops)) c.stopWords.add(s.toLowerCase()); }
        c.ways = c.ways();
        JSONObject cs = game.optJSONObject("combos");
        if (cs != null) for (String k : keys(cs)) {
            JSONObject o = cs.getJSONObject(k);
            List<Step> steps = new ArrayList<>();
            JSONArray st = o.optJSONArray("steps");
            if (st != null && st.length() > 0) {
                for (int i = 0; i < st.length(); i++) {
                    JSONObject s = st.getJSONObject(i);
                    List<String> bs = new ArrayList<>();
                    for (String b : strings(s.optJSONArray("buttons"))) if (Pad.BUTTONS.contains(b)) bs.add(b);
                    steps.add(new Step(bs, Math.max(30, Math.min(2000, s.optInt("ms", 120)))));
                }
            } else {
                List<String> bs = new ArrayList<>();
                for (String b : strings(o.optJSONArray("buttons"))) if (Pad.BUTTONS.contains(b)) bs.add(b);
                if (!bs.isEmpty()) steps.add(new Step(bs, c.tapMs));
            }
            if (steps.stream().allMatch(s -> s.buttons().isEmpty())) continue;
            String name = k.toLowerCase();
            c.combos.put(name, new Combo(name, steps, "hold".equals(o.optString("mode")), "face".equals(o.optString("trigger"))));
        }
        JSONObject sw = game.optJSONObject("swap");
        if (sw != null && sw.optBoolean("on")) {
            c.swapWord = sw.optString("word", "swap").toLowerCase();
            c.confirmWord = sw.optString("confirm", "confirm").toLowerCase();
            c.cancelWord = sw.optString("cancel", "cancel").toLowerCase();
        }
        c.lips = game.optBoolean("lips", true);
        // Last, so that a word or combo of the player's own with that name wins.
        if (game.has("assist") && !c.words.containsKey("assist") && !c.combos.containsKey("assist") && !c.special().contains("assist")) c.assistWord = "assist";
        if (voice != null) {
            c.confirmMs = Math.max(150, Math.min(600, voice.optInt("confirmMs", c.confirmMs)));
            JSONObject a = voice.optJSONObject("aliases");
            // An extra word stands for another word, so it presses whatever that word does in this game.
            if (a != null) for (String k : keys(a)) {
                String to = c.words.get(a.getString(k));
                if (to != null && !c.alone.contains(a.getString(k)) && !c.words.containsKey(k) && !c.special().contains(k) && !k.equals(c.assistWord)) c.words.put(k, to);
            }
        }
        return c;
    }

    public String modeFor(String button) {
        String m = modes.get(button);
        return m != null ? m : DIRECTIONS.contains(button) ? "hold" : "tap";
    }

    public Collection<String> special() {
        List<String> out = new ArrayList<>(stopWords);
        out.addAll(List.of(holdWord, "hold", stepWord, skipWord, releaseWord, repeatWord, sleepWord, wakeWord, appWord));
        if (swapWord != null) out.add(swapWord);
        return out;
    }

    /** The combo a word plays, unless it is played by a face move only. */
    public Combo spokenCombo(String w) { Combo k = combos.get(w); return k != null && !k.face() ? k : null; }

    /** Swaps what two buttons are pressed by: every word for a now presses b, and the other way round. */
    public void swap(String a, String b) {
        for (Map.Entry<String, String> e : words.entrySet()) {
            if (e.getValue().equals(a)) e.setValue(b); else if (e.getValue().equals(b)) e.setValue(a);
        }
        String ma = modes.remove(a), mb = modes.remove(b);
        if (ma != null) modes.put(b, ma);
        if (mb != null) modes.put(a, mb);
    }

    /** Every word the recogniser should listen for, but for the assist word (it is listed on its own, see Words.grammar). */
    public List<String> vocabulary() {
        List<String> out = new ArrayList<>(words.keySet());
        for (Combo k : combos.values()) if (!k.face() && !out.contains(k.name())) out.add(k.name());
        for (String s : special()) if (!out.contains(s)) out.add(s);
        return out;
    }

    /** Android's own JSON has no keySet(). */
    static List<String> keys(JSONObject o) {
        List<String> out = new ArrayList<>();
        for (java.util.Iterator<String> i = o.keys(); i.hasNext();) out.add(i.next());
        return out;
    }

    static List<String> strings(JSONArray a) {
        List<String> out = new ArrayList<>();
        for (int i = 0; a != null && i < a.length(); i++) out.add(a.getString(i));
        return out;
    }
}
