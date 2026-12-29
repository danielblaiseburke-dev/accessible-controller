package app.everplay.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Voice calibration: the player says each word a few times. A word that isn't heard well gets an
 * easier one instead, and the wait before acting is fitted to how fast this voice is recognised.
 * (The measuring comes from the Windows app's voice training, voice_helper/trainer.py.)
 */
public final class VoiceCheck {
    public static final int TAKES = 2;

    /** Words that can stand in for one that is hard to hear, best first. */
    static final Map<String, List<String>> INSTEAD = Map.of(
        "a", List.of("yes", "okay"), "b", List.of("no", "back"), "up", List.of("forward", "north"),
        "down", List.of("backward", "south"), "left", List.of("west"), "right", List.of("east"),
        "start", List.of("menu"), "select", List.of("choose"));

    public static final class Take {
        final List<String> guesses = new ArrayList<>();
        public String heard = "";

        public void partial(String text) { String w = first(text); if (!w.isEmpty()) guesses.add(w); }
        public void done(String text) { heard = clean(text); }
    }

    private static final class Step { final String word, forWord; Step(String w, String f) { word = w; forWord = f; } }

    private final List<Step> steps = new ArrayList<>();
    private final Map<String, String> aliases = new LinkedHashMap<>();
    private final Map<String, Integer> score = new LinkedHashMap<>();      // word -> takes heard right
    private final List<String> hard = new ArrayList<>();
    private int at, take, right, longestWrong;

    public VoiceCheck(List<String> words) { for (String w : words) steps.add(new Step(w, null)); }

    /** Every word this can ask for or answer with, so the recogniser knows them all. */
    public static List<String> alternatives() {
        List<String> out = new ArrayList<>();
        INSTEAD.values().forEach(out::addAll);
        return out;
    }

    public boolean finished() { return at >= steps.size(); }
    public String word() { return finished() ? "" : steps.get(at).word; }
    public String standsFor() { return finished() ? null : steps.get(at).forWord; }
    public int takeNumber() { return take + 1; }
    public int index() { return at; }
    public int size() { return steps.size(); }

    /** @return true if the word was heard right */
    public boolean add(Take t) {
        Step s = steps.get(at);
        boolean ok = List.of(t.heard.split(" ")).contains(s.word);
        if (ok) {
            right++;
            int wrong = 0;
            for (String g : t.guesses) { if (g.equals(s.word)) break; wrong++; }
            if (wrong < t.guesses.size()) longestWrong = Math.max(longestWrong, wrong * Commands.BLOCK_MS);
        }
        if (++take < TAKES) return ok;
        score.put(s.word, right);
        String target = s.forWord != null ? s.forWord : s.word;
        if (right == TAKES) {
            if (s.forWord != null) aliases.put(s.word, s.forWord);
        } else {
            // Try the next stand-in straight after, while the player still has the word in mind.
            List<String> alts = INSTEAD.getOrDefault(target, List.of());
            int next = s.forWord == null ? 0 : alts.indexOf(s.word) + 1;
            if (next < alts.size()) steps.add(at + 1, new Step(alts.get(next), target));
            else hard.add(target);
        }
        at++;
        take = right = 0;
        return ok;
    }

    /** {"confirmMs": 200, "aliases": {"yes": "a"}, "hard": ["b"], "score": {...}} */
    public JSONObject result() {
        // Long enough to outlast the wrong first guesses, never under the 200 ms that played well.
        int confirm = Math.min(600, Math.max(200, longestWrong + 100));
        return new JSONObject().put("confirmMs", confirm).put("aliases", new JSONObject(aliases))
            .put("hard", new JSONArray(hard)).put("score", new JSONObject(score));
    }

    private static String clean(String text) {
        StringBuilder b = new StringBuilder();
        for (String w : text.trim().split("\\s+")) if (!w.isEmpty() && !w.equals(Words.TALK) && !w.equals(Words.UNKNOWN)) b.append(b.length() > 0 ? " " : "").append(w);
        return b.toString();
    }

    private static String first(String text) { String c = clean(text); return c.isEmpty() ? "" : c.split(" ")[0]; }
}
