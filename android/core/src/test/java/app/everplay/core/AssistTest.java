package app.everplay.core;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

/** AI Assist beside the player's own controls: opened by one word, and gone at the first press. */
public class AssistTest {
    private final CoreTest.Clock clock = new CoreTest.Clock();
    private final List<String> pad = new ArrayList<>();
    private final Pad p = new Pad(s -> pad.add(s.toString()), clock);
    private int over;

    private Pad.Guest guest() { return p.guest(() -> over++); }

    @Test public void theAssistWordEndsTheButtonWords() throws Exception {
        for (String game : List.of("firered", "leafgreen", "minish")) {
            Commands c = new Commands(Controls.of(CoreTest.games().getJSONObject(game), null));
            List<String> got = new ArrayList<>();
            for (String t : List.of("up", "up", "up", "up", "up", "up assist", "up assist", "up assist", "up assist", "up assist")) c.partial(t).forEach(a -> got.add(a.toString()));
            assertEquals(List.of("hold DPAD_UP", "assist"), got);
            assertEquals("[assist]", c.done("assist up a b").toString());
            c.done("sleep");
            assertEquals("asleep", "[]", c.done("assist").toString());
        }
        assertNull(Controls.of(CoreTest.games().getJSONObject("oot"), null).assistWord);
    }

    @Test public void theFirstPressByThePlayerEndsItBeforeThatPressCounts() {
        Pad.Guest g = guest();
        pad.clear();
        g.hold("DPAD_UP");
        assertEquals("DPAD_UP", p.state().toString());
        p.tap("B", "voice", 120);
        assertEquals("AI Assist let go first", List.of("DPAD_UP", "", "B"), pad);
        assertEquals(1, over);
        g.hold("DPAD_LEFT"); g.tap("A", 100); g.change("DPAD_DOWN+B", "");
        clock.run(1000);
        assertEquals("", p.state().toString());
        assertFalse(g.on());
        p.press("A", "touch");
        assertEquals("told once", 1, over);
    }

    @Test public void everyWayOfPlayingTakesOver() {
        List<Runnable> ways = List.of(() -> p.press("DPAD_LEFT", "head"), () -> p.press("A", "gamepad"), () -> p.tap("A", "face", 100),
            () -> p.repeat("B", "voice", 300, 1, 100), () -> p.steps(List.of(new Controls.Step(List.of("B"), 100)), "face"), () -> p.stick('L', "head", 0.5f, 0), p::takeOver, p::releaseAll);
        for (Runnable way : ways) {
            over = 0;
            Pad.Guest g = guest();
            g.hold("DPAD_UP");
            way.run();
            assertEquals(1, over);
            assertFalse(g.on());
            assertFalse(p.isHeld("DPAD_UP"));
            clock.run(2000);
        }
    }

    @Test public void aTapOnItsWayDiesWithTheTakeOver() {
        Pad.Guest g = guest();
        g.hold("A");
        g.tap("A", 100);            // let go, and pressed again a moment later
        p.takeOver();
        clock.run(500);
        assertEquals("", p.state().toString());
        Pad.Guest old = guest();
        old.tap("B", 100);
        Pad.Guest next = guest();   // another sentence: the old one's tap is let go, its presses are worth nothing
        assertEquals("", p.state().toString());
        old.hold("DPAD_UP");
        assertEquals("", p.state().toString());
        next.hold("DPAD_DOWN");
        next.hold("DPAD_RIGHT");
        assertEquals("one direction at a time", "DPAD_RIGHT", p.state().toString());
        next.change("DPAD_UP+B", "");
        assertEquals("B+DPAD_RIGHT+DPAD_UP", p.state().toString());
        next.change("", "DPAD_UP+DPAD_RIGHT+B");
        assertEquals("", p.state().toString());
    }

    @Test public void aComboEndsWithStopAndNeverPlaysIntoAiAssist() {
        List<Controls.Step> two = List.of(new Controls.Step(List.of("A"), 100), new Controls.Step(List.of("B"), 100));
        for (Runnable end : List.<Runnable>of(() -> p.releaseSource("voice"), this::guest)) {
            p.steps(two, "voice");
            clock.run(50);
            assertEquals("A", p.state().toString());
            end.run();
            pad.clear();
            clock.run(1000);
            assertEquals(List.of(), pad);
        }
        p.steps(two, "voice");
        pad.clear();
        clock.run(1000);
        assertEquals(List.of("A", "", "B", ""), pad);
    }

    @Test public void theirOwnCombosGoAlong() throws Exception {
        org.json.JSONObject g = CoreTest.games().getJSONObject("minish");
        g.put("combos", new org.json.JSONObject("{\"spin\": {\"steps\": [{\"buttons\": [\"B\"], \"ms\": 900}]}}"));
        AssistHost h = new AssistHost(out -> false, p, Controls.of(g, null), (a, b) -> { }, (a, b) -> { });
        assertTrue(h.combos(), new org.json.JSONArray("[{\"hold\":false,\"steps\":[[[\"B\"],900]]}]").similar(new org.json.JSONArray(h.combos())));
        g.put("combos", new org.json.JSONObject("{\"assist\": {\"buttons\": [\"B\"]}}"));
        assertNull("the player's own word wins", Controls.of(g, null).assistWord);
    }

    @Test public void turningThePageOfATextIsNoTakeOver() {
        Pad.Guest g = guest();
        g.reading(true);
        p.tap("A", "voice", 100);
        clock.run(500);
        assertTrue(g.on());
        p.press("DPAD_UP", "voice");
        assertFalse(g.on());
    }

    @Test public void thePictureIsRedGreenBlue() {
        AssistHost h = new AssistHost(out -> { out[0] = 0xFF030201; return true; }, p, new Controls(), (a, b) -> { }, (a, b) -> { });
        byte[] b = h.picture();
        assertEquals(240 * 160 * 3, b.length);
        assertArrayEquals(new byte[] {1, 2, 3, 0}, java.util.Arrays.copyOf(b, 4));
        assertNull(new AssistHost(out -> false, p, new Controls(), (x, y) -> { }, (x, y) -> { }).picture());
    }

    @Test public void theLogTellsAiAssistAndThePlayerApart() throws Exception {
        List<String> log = new ArrayList<>();
        p.watch((why, b, down) -> log.add(why.replaceAll("\\d+$", "") + " " + b + (down ? " down" : " up")));
        Pad.Guest g = guest();
        g.hold("DPAD_LEFT");
        p.because("#7.", () -> p.tap("A", "voice", 100));
        clock.run(200);
        assertEquals(List.of("assist DPAD_LEFT down", "assist DPAD_LEFT up", "#7. A down", "#7. A up"), log);

        Commands c = new Commands(Controls.of(CoreTest.games().getJSONObject("minish"), null));
        List<Action> did = c.done("assist");
        assertEquals(Action.Kind.ASSIST, did.get(did.size() - 1).kind());
        List<Action> told = new ArrayList<>();
        for (Commands.Note n : c.notes()) told.addAll(n.actions());
        assertEquals("every action is carried out from the notes", did, told);
    }

    /** Daniel, 30 December 2026: "I want this to never be based on memory, but only actual in-game play, just like we will have for real consoles." */
    @Test public void itOnlyEverSeesThePicture() throws Exception {
        List<Path> files = new ArrayList<>(List.of(Path.of("src/main/java/app/everplay/core/AssistHost.java"), Path.of("src/main/java/app/everplay/core/Models.java"),
            Path.of("src/main/java/app/everplay/core/Screen.java"), Path.of("../app/src/main/java/app/everplay/Assist.java")));
        for (String dir : List.of("../app/src/main/python", "../../voice_helper/assist"))
            try (var in = Files.walk(Path.of(dir))) { in.filter(f -> f.toString().endsWith(".py")).forEach(files::add); }
        for (Path f : files) for (String line : Files.readAllLines(f)) {
            String code = line.replaceAll("//.*|^\\s*\\*.*|^\\s*/\\*.*", "");
            for (String no : List.of("GameEye", "Trace", "gameEye", "GbaGame", "peek", "readMemory", "read_memory", "store.rom", "logFile", "0x0200", "0x0300"))
                assertFalse(f + " must not use " + no + ": " + line, code.contains(no));
        }
    }
}
