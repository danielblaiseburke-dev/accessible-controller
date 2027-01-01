package app.everplay.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;
import org.junit.Test;

/** The controls the player sets on the Controls page, as the phone games play them (Daniel, 30 Dec). */
public class PageControlsTest {
    static JSONObject game() {
        return new JSONObject("""
            {"words": {"up": "DPAD_UP", "a": "A", "b": "B", "start": "START"},
             "hold_word": "keep", "stop_words": ["freeze"],
             "combos": {"leap": {"mode": "sequence", "steps": [{"buttons": ["DPAD_RIGHT"], "ms": 100}, {"buttons": ["A"], "ms": 100}]},
                        "spin": {"mode": "sequence", "trigger": "face", "steps": [{"buttons": ["B"], "ms": 80}]},
                        "guard": {"mode": "hold", "buttons": ["LEFT_TRIGGER"]}},
             "swap": {"on": true, "word": "swap", "confirm": "confirm", "cancel": "cancel"},
             "lips": true}""");
    }

    @Test public void theirOwnWordsForEveryButton() {
        Controls c = Controls.of(game(), null);
        assertTrue(c.stopWords.contains("freeze"));
        assertFalse(c.stopWords.contains("stop"));
        assertEquals("hold", c.ways.get("keep"));
        assertTrue(c.vocabulary().contains("leap"));
        assertFalse("a face-played combo isn't listened for", c.vocabulary().contains("spin"));
        assertTrue(c.vocabulary().contains("swap"));
        assertTrue(c.lips);
    }

    @Test public void aComboWordPlaysItsSteps() {
        Controls c = Controls.of(game(), null);
        Commands k = new Commands(c);
        List<Action> out = k.done("leap");
        assertEquals(List.of(new Action(Action.Kind.COMBO, "leap")), out);
        CoreTest.Clock clock = new CoreTest.Clock();
        List<String> seen = new ArrayList<>();
        Pad p = new Pad(s -> seen.add(s.toString()), clock);
        Commands.apply(out.get(0), p, c);
        clock.run(1000);
        assertEquals(List.of("DPAD_RIGHT", "", "A", ""), seen);
    }

    @Test public void aHeldComboStaysDownUntilStop() {
        Controls c = Controls.of(game(), null);
        Commands k = new Commands(c);
        CoreTest.Clock clock = new CoreTest.Clock();
        Pad p = new Pad(s -> { }, clock);
        for (Action a : k.done("guard")) Commands.apply(a, p, c);
        clock.run(2000);
        assertTrue(p.isHeld("LEFT_TRIGGER"));
        for (Action a : k.done("freeze")) Commands.apply(a, p, c);
        assertFalse(p.isHeld("LEFT_TRIGGER"));
    }

    @Test public void swappingTwoButtons() {
        Controls c = Controls.of(game(), null);
        Commands k = new Commands(c);
        assertEquals(Action.Kind.SWAP, k.done("swap").get(1).kind());
        c.swap("A", "B");
        assertEquals("B", c.words.get("a"));
        assertEquals("A", c.words.get("b"));
        assertEquals("DPAD_UP", c.words.get("up"));
    }

    @Test public void soundlessKeepsOthersTalkOut() {
        Lips l = new Lips();
        Map<String, Float> still = new HashMap<>(Map.of("jawOpen", 0.05f)), open = new HashMap<>(Map.of("jawOpen", 0.45f));
        assertTrue("no face seen: voice works as before", l.allows(1.0));
        for (int i = 0; i < 20; i++) l.see(1 + i * 0.066, still);
        assertTrue(l.watching(2.3));
        assertFalse("someone else talking: the lips stayed still", l.allows(2.3));
        for (int i = 0; i < 6; i++) l.see(2.4 + i * 0.066, i % 2 == 0 ? open : still);
        assertTrue("the player said it", l.allows(2.8));
        assertTrue("the face went out of view", l.allows(5.0));
    }

    @Test public void noOverridesKeepTheGamesOwn() throws Exception {
        Controls c = Controls.of(CoreTest.games().getJSONObject("firered"), null);
        assertTrue(c.stopWords.contains("stop"));
        assertNull(c.swapWord);
        assertTrue("Lip Assist is the default", c.lips);
        assertFalse(Controls.of(new JSONObject(CoreTest.games().getJSONObject("firered").toString()).put("lips", false), null).lips);
        assertTrue(c.combos.isEmpty());
    }

    /** What the Controls page really saves for FireRed and Ocarina of Time (captured from the page), merged as the app does. */
    @Test public void whatThePageSavesIsPlayable() throws Exception {
        for (String id : new String[] {"firered", "oot"}) {
            JSONObject g = new JSONObject(CoreTest.games().getJSONObject(id).toString()), own = new JSONObject(CoreTest.resource("page_" + id + ".json"));
            for (String k : new String[] {"words", "modes", "face", "combos", "hold_word", "repeat_word", "stop_words", "swap", "lips"}) if (own.has(k)) g.put(k, own.get(k));
            Controls c = Controls.of(g, null);
            assertEquals("A", c.words.get("jump"));
            assertTrue(c.combos.get("leap").face());
            assertFalse(c.vocabulary().contains("leap"));
            assertEquals("swap", c.swapWord);
            assertTrue(c.lips);
            JSONObject cal = new JSONObject();
            for (String n : new String[] {"smile_left", "smile_right", "brows_up", "pucker"})
                cal.put(n, new JSONObject().put("signal", "x").put("neutral", 0).put("peak", 1).put("on_level", .5).put("off_level", .3));
            Face f = new Face(c.face, new JSONObject().put("gestures", cal), c.tapMs, new Pad(s -> { }, new CoreTest.Clock()), (w, d) -> { });
            assertTrue(f.ready());
        }
    }
}
