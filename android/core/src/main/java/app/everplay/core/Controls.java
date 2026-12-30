package app.everplay.core;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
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
    public final Map<String, String> ways = Map.of(holdWord, "hold", "hold", "hold", releaseWord, "release", repeatWord, "repeat");
    public String sleepWord = "sleep", wakeWord = "wake", appWord = "controller";
    /** What "skip" keeps pressing, and words that only work said on their own (such as one that leaves the game). */
    public String skipButton = "A";
    public final Set<String> alone = new java.util.HashSet<>();
    public JSONObject face = new JSONObject();

    public Controls() { this(Set.of("stop", "halt")); }
    private Controls(Set<String> stop) { stopWords = stop; }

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
        if (voice != null) {
            c.confirmMs = Math.max(150, Math.min(600, voice.optInt("confirmMs", c.confirmMs)));
            JSONObject a = voice.optJSONObject("aliases");
            // An extra word stands for another word, so it presses whatever that word does in this game.
            if (a != null) for (String k : keys(a)) {
                String to = c.words.get(a.getString(k));
                if (to != null && !c.alone.contains(a.getString(k)) && !c.words.containsKey(k) && !c.special().contains(k)) c.words.put(k, to);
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
        return out;
    }

    /** Every word the recogniser should listen for. */
    public List<String> vocabulary() {
        List<String> out = new ArrayList<>(words.keySet());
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
