package app.everplay.core;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;

/**
 * The word list given to the recogniser: the player's words plus everyday words to ignore.
 * It can only answer with words it was given, so with a short list ordinary talk gets squeezed
 * into the nearest command. Same words and weights as the Windows app (voice_helper/wordlist.py).
 */
public final class Words {
    public static final String TALK = "[talk]", UNKNOWN = "[unk]";
    static final int COMMAND_WEIGHT = 60;
    /** Of a word said now and then (the assist word). At 60 "stop" is sometimes lost to "assist"; at 1 its start is sometimes "up". */
    static final int RARE_WEIGHT = 8;

    static final List<String> EVERYDAY = List.of(("about actually after again always and anything as because been "
        + "before being big by came car come coffee could day did dinner do does door even everyone feel food from give "
        + "great guess had have here him his house if into it just kids kitchen last leave little long look love make "
        + "man many maybe mean might money morning much mum dad must my need never nothing only other our over people "
        + "please probably put really room said say see should some something sorry still take talking thanks that "
        + "their them then there they thing think this time to too very wait want was water week were what when where "
        + "which who why will with woman work would year you your").split(" "));

    private Words() { }

    static boolean near(String a, String b) {
        if (Math.abs(a.length() - b.length()) > 1) return false;
        if (a.length() == b.length()) {
            int d = 0;
            for (int i = 0; i < a.length(); i++) if (a.charAt(i) != b.charAt(i)) d++;
            return d <= 1;
        }
        String s = a.length() < b.length() ? a : b, l = a.length() < b.length() ? b : a;
        for (int i = 0; i < l.length(); i++) if ((l.substring(0, i) + l.substring(i + 1)).equals(s)) return true;
        return false;
    }

    public static List<String> everyday(Collection<String> commands) {
        List<String> out = new ArrayList<>();
        for (String w : EVERYDAY) if (commands.stream().noneMatch(c -> near(w, c))) out.add(w);
        return out;
    }

    public static String grammar(Collection<String> commands) { return grammar(commands, null); }

    /** rare: one more word, said now and then, or null. */
    public static String grammar(Collection<String> commands, String rare) {
        JSONArray a = new JSONArray();
        for (int i = 0; i < COMMAND_WEIGHT; i++) for (String c : commands) a.put(c);
        List<String> all = new ArrayList<>(commands);
        if (rare != null) {
            for (int i = 0; i < RARE_WEIGHT; i++) a.put(rare);
            all.add(rare);
        }
        for (String w : everyday(all)) a.put(w);
        return a.put(UNKNOWN).toString();
    }

    /** Whole sentences to listen for, after the assist word. */
    public static String sentences(Collection<String> sentences) {
        JSONArray a = new JSONArray();
        for (String s : sentences) a.put(s);
        return a.put(UNKNOWN).toString();
    }

    /** Every everyday word becomes "[talk]", so nothing after this can take it for a command. */
    public static String markTalk(String text, Set<String> commands) {
        StringBuilder b = new StringBuilder();
        for (String w : text.trim().split("\\s+")) {
            if (w.isEmpty()) continue;
            if (b.length() > 0) b.append(' ');
            b.append(commands.contains(w) || w.equals(UNKNOWN) ? w : TALK);
        }
        return b.toString();
    }
}
