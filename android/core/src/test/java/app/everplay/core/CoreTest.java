package app.everplay.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

public class CoreTest {
    static String resource(String n) throws Exception {
        return new String(CoreTest.class.getResourceAsStream("/" + n).readAllBytes(), StandardCharsets.UTF_8);
    }

    static JSONObject games() throws Exception {
        return new JSONObject(Files.readString(Path.of("../app/src/main/assets/controls.json")));
    }

    /** A clock the test moves by hand. */
    static final class Clock implements Pad.Later {
        private record Job(long at, int n, Runnable r) { }
        final List<Job> jobs = new ArrayList<>();
        long now;
        int n;
        @Override public void after(long ms, Runnable r) { jobs.add(new Job(now + ms, n++, r)); }
        void run(long ms) {
            long end = now + ms;
            while (true) {
                Job next = jobs.stream().filter(j -> j.at <= end).min((a, b) -> a.at != b.at ? Long.compare(a.at, b.at) : a.n - b.n).orElse(null);
                if (next == null) break;
                jobs.remove(next);
                now = next.at;
                next.r.run();
            }
            now = end;
        }
    }

    @Test public void voiceRulesMatchTheTunedWindowsOnes() throws Exception {
        Controls c = Controls.of(games().getJSONObject("firered"), null);
        JSONArray cases = new JSONArray(resource("voice_vectors.json"));
        for (int i = 0; i < cases.length(); i++) {
            Commands t = new Commands(c);
            JSONArray steps = cases.getJSONArray(i);
            for (int k = 0; k < steps.length(); k++) {
                JSONArray s = steps.getJSONArray(k);
                List<Action> got = s.getString(0).equals("p") ? t.partial(s.getString(1)) : t.done(s.getString(1));
                assertEquals("conversation " + i + " step " + k + ": " + s, Controls.strings(s.getJSONArray(2)), got.stream().map(Action::toString).toList());
                assertEquals("the log tells every action, in order", got, t.notes().stream().flatMap(n -> n.actions().stream()).toList());
            }
        }
    }

    @Test public void faceRulesMatchTheCalibrationPage() throws Exception {
        JSONObject v = new JSONObject(resource("face_vectors.json"));
        JSONArray frames = v.getJSONArray("frames");
        for (String id : games().keySet()) {
            List<String> ev = new ArrayList<>();
            Pad pad = new Pad(s -> { }, new Clock());
            Face face = new Face(games().getJSONObject(id).getJSONObject("face"), v.getJSONObject("profile"), 120, pad,
                (w, d) -> { if (w.equals("gesture")) ev.add(d.substring(0, d.lastIndexOf(' '))); });
            JSONArray want = v.getJSONObject("games").getJSONArray(id);
            for (int i = 0; i < frames.length(); i++) {
                JSONObject f = frames.getJSONObject(i), w = want.getJSONObject(i);
                Face.Frame fr = new Face.Frame();
                fr.t = f.getDouble("t"); fr.yaw = f.getDouble("yaw"); fr.pitch = f.getDouble("pitch"); fr.roll = f.getDouble("roll");
                Map<String, Float> m = new HashMap<>();
                for (String k : f.getJSONObject("values").keySet()) m.put(k, (float) f.getJSONObject("values").getDouble(k));
                fr.values = m;
                ev.clear();
                face.frame(fr);
                String at = id + " frame " + i;
                assertEquals(at, Controls.strings(w.getJSONArray("ev")), ev);
                String dpad = null;
                for (String b : pad.state().buttons) if (b.startsWith("DPAD")) dpad = b;
                assertEquals(at, w.isNull("dpad") ? null : w.getString("dpad"), dpad);
                assertEquals(at, w.getJSONArray("l").getDouble(0), pad.state().lx, 0.011);
                assertEquals(at, w.getJSONArray("l").getDouble(1), pad.state().ly, 0.011);
            }
        }
        JSONObject mx = v.getJSONObject("matrix");
        float[] m = new float[16];
        for (int i = 0; i < 16; i++) m[i] = (float) mx.getJSONArray("m").getDouble(i);
        for (int i = 0; i < 3; i++) assertEquals(mx.getJSONArray("angles").getDouble(i), Face.angles(m)[i], 0.01);
    }

    @Test public void aFaceMovementIsFollowedToItsButton() throws Exception {
        JSONObject v = new JSONObject(resource("face_vectors.json"));
        List<String> log = new ArrayList<>();
        Clock k = new Clock();
        Trace trace = new Trace(log::add, () -> k.now);
        Pad pad = new Pad(s -> { }, k);
        pad.watch(trace::button);
        Face face = new Face(games().getJSONObject("oot").getJSONObject("face"), v.getJSONObject("profile"), 120, pad, (w, d) -> { if (w.equals("move")) trace.movement(d); });
        Face.Frame f = new Face.Frame();
        f.values = Map.of("browInnerUp", 0.7f);
        for (int i = 0; i < 20; i++) { f.t = i / 30.0; face.frame(f); }
        assertEquals(List.of("F1 movement brows_up -> hold LEFT_TRIGGER", "F1 button LEFT_TRIGGER down +0ms"), log);
    }

    @Test public void losingTheFaceLetsGo() throws Exception {
        JSONObject v = new JSONObject(resource("face_vectors.json"));
        Pad pad = new Pad(s -> { }, new Clock());
        Face face = new Face(games().getJSONObject("oot").getJSONObject("face"), v.getJSONObject("profile"), 120, pad, (w, d) -> { });
        Face.Frame f = new Face.Frame();
        f.yaw = -30; f.pitch = -3; f.values = Map.of("browInnerUp", 0.7f);
        for (int i = 0; i < 20; i++) { f.t = i / 30.0; face.frame(f); }
        assertTrue(pad.state().rx > 0.8);           // Ocarina of Time: the head moves the camera
        assertTrue(pad.state().buttons.contains("LEFT_TRIGGER"));
        face.nothing(0.7);
        assertTrue(pad.state().rx > 0.8);           // a single missed picture changes nothing
        face.nothing(1.1);
        assertEquals("", pad.state().toString());
    }

    @Test public void everyGameHasWordsForItsButtons() throws Exception {
        for (String id : games().keySet()) {
            JSONObject g = games().getJSONObject(id);
            Controls c = Controls.of(g, null);
            for (String w : c.words.keySet()) assertFalse(id + ": " + w + " has a second job", c.special().contains(w));
            for (String w : g.getJSONObject("does").keySet()) assertTrue(id + ": " + w, c.words.containsKey(w));
            for (String b : List.of("A", "B", "START")) assertTrue(id + " " + b, c.words.containsValue(b));
        }
    }

    @Test public void tapsHoldsAndSourcesStayApart() {
        Clock k = new Clock();
        List<String> seen = new ArrayList<>();
        Pad p = new Pad(s -> seen.add(s.toString()), k);
        p.tap("A", "voice", 120);
        k.run(119);
        assertTrue(p.isHeld("A"));
        k.run(2);
        assertFalse(p.isHeld("A"));
        p.press("B", "voice");
        p.press("B", "face:x");
        p.releaseSource("voice");
        assertTrue(p.isHeld("B"));
        seen.clear();
        p.tap("B", "voice", 100);                   // already down: the game must see a new press
        k.run(500);
        assertEquals(List.of("", "B", ""), seen);
        p.press("DPAD_UP", "voice");
        p.tap("DPAD_UP", "voice", 100);
        k.run(500);
        assertTrue(p.isHeld("DPAD_UP"));            // walking goes on after a step
        p.releaseAll();
        assertEquals("", p.state().toString());
    }

    @Test public void skipKeepsPressingUntilStop() throws Exception {
        Clock k = new Clock();
        int[] presses = {0};
        Pad p = new Pad(s -> { if (s.buttons.contains("A")) presses[0]++; }, k);
        Controls c = Controls.of(games().getJSONObject("firered"), null);
        Commands t = new Commands(c);
        t.done("skip").forEach(a -> Commands.apply(a, p, c));
        k.run(1000);
        assertEquals(4, presses[0]);
        t.done("stop").forEach(a -> Commands.apply(a, p, c));
        k.run(1000);
        assertEquals(4, presses[0]);
        assertFalse(p.isHeld("A"));
    }

    @Test public void aNewDirectionTakesOver() throws Exception {
        Controls c = Controls.of(games().getJSONObject("oot"), null);
        Pad p = new Pad(s -> { }, new Clock());
        p.stick('L', "head", 0.2f, 0.3f);
        for (String w : List.of("up", "left")) new Commands(c).done(w).forEach(a -> Commands.apply(a, p, c));
        assertEquals(-1f, p.state().lx, 0);
        assertEquals(0f, p.state().ly, 0);
        new Commands(c).done("stop").forEach(a -> Commands.apply(a, p, c));
        assertEquals(0.3f, p.state().ly, 0);        // the head goes on walking
    }

    private static VoiceCheck.Take take(String heard, String... guesses) {
        VoiceCheck.Take t = new VoiceCheck.Take();
        for (String g : guesses) t.partial(g);
        t.done(heard);
        return t;
    }

    @Test public void voiceCheckFindsAnEasierWord() throws Exception {
        VoiceCheck v = new VoiceCheck(List.of("up", "b", "left"));
        v.add(take("up", "a", "a", "a", "a", "a", "up"));       // 250 ms of wrong guesses
        v.add(take("up", "up"));
        v.add(take("up")); v.add(take("[talk]"));               // "b" isn't heard
        assertEquals("no", v.word());
        assertEquals("b", v.standsFor());
        v.add(take("no")); v.add(take("[talk] no"));
        v.add(take("")); v.add(take("left"));
        assertEquals("west", v.word());
        v.add(take("")); v.add(take(""));
        assertTrue(v.finished());
        JSONObject r = v.result();
        assertEquals("b", r.getJSONObject("aliases").getString("no"));
        assertEquals("left", r.getJSONArray("hard").getString(0));
        assertEquals(350, r.getInt("confirmMs"));
        Controls c = Controls.of(games().getJSONObject("oot"), r);
        assertEquals("B", c.words.get("no"));
        assertEquals(350, c.confirmMs);
    }

    @Test public void wordListKnowsTalkFromCommands() throws Exception {
        Controls c = Controls.of(games().getJSONObject("minish"), null);
        assertFalse(Words.everyday(c.vocabulary()).contains("word"));
        assertFalse(Words.everyday(List.of("sword")).contains("word"));
        assertEquals("[talk] up", Words.markTalk("went up", java.util.Set.of("up")));
    }

    @Test public void sameGameInEveryByteOrder() throws Exception {
        byte[] z = new byte[200000];
        new java.util.Random(1).nextBytes(z);
        z[0] = (byte) 0x80; z[1] = 0x37; z[2] = 0x12; z[3] = 0x40;
        java.security.MessageDigest d = java.security.MessageDigest.getInstance("SHA-1");
        String want = String.format("%040x", new java.math.BigInteger(1, d.digest(z)));
        for (int flip : new int[] {0, 1, 3}) {
            byte[] f = new byte[z.length];
            for (int i = 0; i < z.length; i++) f[i ^ flip] = z[i];
            var out = new java.io.ByteArrayOutputStream();
            assertEquals(want, N64File.copy(new java.io.ByteArrayInputStream(f), out));
            assertArrayEquals(z, out.toByteArray());
        }
        assertNull(N64File.copy(new java.io.ByteArrayInputStream(new byte[100]), new java.io.ByteArrayOutputStream()));
    }

    /** A pretend phone: voice, pad, log and a game that can be moved by hand. */
    static final class Phone {
        final Clock k = new Clock();
        final List<String> log = new ArrayList<>();
        final Trace trace = new Trace(log::add, () -> k.now);
        final Pad pad = new Pad(s -> { }, k);
        final Controls c;
        final Commands commands;
        GameEye.Look game = new GameEye.Look(5, 5, "down", 1, false, 1, 0, "");
        boolean plays = true;           // the game reads its buttons

        Phone(String id) throws Exception {
            c = Controls.of(games().getJSONObject(id), null);
            commands = new Commands(c);
            pad.watch(trace::button);
            look();
        }
        void look() { trace.look(game, plays ? pad.state().buttons : java.util.Set.of()); }
        void block(double loud, String text, boolean done) {
            k.run(50);
            trace.level(loud);
            trace.heard(text, done);
            if (done) commands.done(text); else commands.partial(text);
            for (Commands.Note n : commands.notes()) {
                String id = trace.mapped(n, done);
                if (n.actions().isEmpty()) continue;
                pad.because(id, () -> n.actions().forEach(a -> Commands.apply(a, pad, c)));
                trace.applied(id, n.actions());
            }
            look();
        }
        void quiet(int blocks) { for (int i = 0; i < blocks; i++) block(0.005, "", false); }
        void wants(String... lines) {
            for (String l : lines) assertTrue(l + " not in\n" + String.join("\n", log), log.stream().anyMatch(x -> x.matches(l)));
        }
        void wantsNo(String l) { assertTrue(String.join("\n", log), log.stream().noneMatch(x -> x.matches(l))); }
    }

    @Test public void theLogFollowsAWordIntoTheGame() throws Exception {
        Phone p = new Phone("firered");
        p.quiet(4);
        p.block(0.3, "", false); p.block(0.3, "", false);
        for (int i = 0; i < 4; i++) p.block(0.3, "left", false);
        p.game = new GameEye.Look(5, 5, "left", 1, false, 1, 0, "");
        p.quiet(1);
        p.game = new GameEye.Look(4, 5, "left", 1, false, 1, 0, "");
        p.block(0.005, "left", true);
        p.wants("#1 sound, loudness 0.30, room 0.0\\d", "#1 guess 'left' \\+150ms", "#1\\.1 map 'left' -> hold DPAD_LEFT, on a first guess \\+250ms",
            "#1\\.1 button DPAD_LEFT down \\+250ms", "#1\\.1 game read DPAD_LEFT .*", "#1\\.1 action turned left .*", "#1\\.1 action moved left .*", "#1 word 'left' .*");
        p.log.clear();
        p.block(0.3, "stop", true);
        p.wants("#2\\.1 map 'stop' -> release_all .*", "#2\\.1 button DPAD_LEFT up .*");
    }

    @Test public void theLogShowsWhereAWordWasLost() throws Exception {
        Phone p = new Phone("firered");
        p.quiet(4);
        for (int i = 0; i < 6; i++) p.block(0.3, "", false);
        p.quiet(25);
        p.wants("#1 no word: a sound nothing was made of, loudest 0.30 .*");
        p.block(0.3, "[unk]", true);
        p.wants("#2 no word: talk, or a sound that isn't in the word list .*");
        p.block(0.3, "[talk] up [talk]", true);
        p.wants("#3 ignored 'up': part of ordinary talk .*");
        p.wantsNo(".*button.*");
        p.block(0.3, "sleep", true);
        p.block(0.3, "a", true);
        p.wants("#5 ignored 'a': voice is asleep .*");
        p.block(0.3, "wake", true);
        p.plays = false;                                        // the press goes out, but the game doesn't look
        p.block(0.3, "a", true);
        p.quiet(25);
        p.wants("#7\\.1 button A down .*", "#7\\.1 game never read A .*");
        p.plays = true;
        p.block(0.3, "a", true);
        p.quiet(25);
        p.wants("#8\\.1 game read A .*", "#8\\.1 action none seen .*");
        p.log.clear();
        for (int i = 0; i < 4; i++) p.block(0.3, "up", false);   // acts on the first guess ...
        p.block(0.3, "down", true);                             // ... which was wrong
        p.wants("#9\\.\\d map 'up' -> release DPAD_UP, let go: it was a wrong first guess .*|#9\\.\\d map 'down' -> hold DPAD_DOWN.*");
    }

    @Test public void theLogKeepsCommandsApart() throws Exception {
        Phone p = new Phone("minish");
        p.block(0.3, "up", true);
        p.game = new GameEye.Look(5, 3, "up", 1, false, 1, 0, "");
        p.quiet(2);
        p.block(0.3, "sword", true);
        p.game = new GameEye.Look(5, 1, "up", 1, false, 1, 0, "");
        p.quiet(1);
        p.wantsNo("#2\\.1 action.*");                           // still walking: not the sword's doing
        p.game = new GameEye.Look(5, 1, "up", 1, false, 1, 0, "swings the sword");
        p.quiet(3);
        p.wants("#1\\.1 action moved up .*", "#2\\.1 action the player swings the sword .*", "#2\\.1 button B up .*");
        p.log.clear();
        p.block(0.3, "up", true);
        p.wants("#3\\.1 button already down, nothing new sent .*");
        p.block(0.3, "skip", true);
        p.quiet(60);
        assertTrue(p.log.toString(), p.log.stream().filter(x -> x.startsWith("#4.1 button")).count() == 5);
    }

    @Test public void theGameIsReadWhereItKeepsThings() {
        Map<Integer, Integer> ram = new HashMap<>();
        GameEye.Memory m = (at, size, out) -> { for (int i = 0; i < at.length; i++) out[i] = ram.getOrDefault(at[i], 0); };
        ram.put(0x0203707D, 2);                                 // the player is the third person on the map
        ram.put(0x02036E80 + 0x10, 12); ram.put(0x02036E80 + 0x12, 0xFFFF); ram.put(0x02036E80 + 0x18, 0x33);
        ram.put(0x03000F9C, 1); ram.put(0x03003529, 2);
        GameEye.Look l = new GameEye("BPRE", m, java.util.Set::of).look();
        assertEquals(12, l.x()); assertEquals(-1, l.y()); assertEquals("left", l.facing());
        assertTrue(l.text()); assertEquals("is in a battle", l.act());
        ram.clear();
        ram.put(0x0300118E, 300); ram.put(0x03001174, 2); ram.put(0x03004029, 9);
        l = new GameEye("BZMP", m, java.util.Set::of).look();
        assertEquals(300, l.x()); assertEquals("right", l.facing()); assertEquals("rolls", l.act());
        assertNull(new GameEye("ABCD", m, java.util.Set::of).look());
    }

    @Test public void theLogFollowsACombosSteps() throws Exception {
        Controls c = Controls.of(PageControlsTest.game(), null);
        List<String> log = new ArrayList<>();
        Clock k = new Clock();
        Trace trace = new Trace(log::add, () -> k.now);
        Pad pad = new Pad(s -> { }, k);
        pad.watch(trace::button);
        Commands commands = new Commands(c);
        trace.heard("leap", true);
        commands.done("leap");
        String id = trace.mapped(commands.notes().get(0), true);
        pad.because(id, () -> Commands.apply(commands.notes().get(0).actions().get(0), pad, c));
        trace.applied(id, commands.notes().get(0).actions());
        k.run(1000);
        assertEquals(List.of("#1 word 'leap' +0ms", "#1.1 map 'leap' -> combo leap +0ms", "#1.1 button DPAD_RIGHT down +0ms", "#1.1 button DPAD_RIGHT up +100ms",
            "#1.1 button A down +140ms", "#1.1 button A up +240ms"), log);

        // the same from a face move: the page's "COMBO:" button
        log.clear();
        JSONObject face = new JSONObject("{'gestures':{'brows_up':{'button':'COMBO:spin','mode':'tap'}}}");
        JSONObject cal = new JSONObject("{'gestures':{'brows_up':{'signal':'browInnerUp','neutral':0,'peak':0.5,'on_level':0.5,'off_level':0.2}}}");
        Face f = new Face(face, cal, 120, pad, (w, d) -> { if (w.equals("move")) trace.movement(d); if (w.equals("combo")) Commands.play(c.combos.get(d), pad, "face"); });
        Face.Frame fr = new Face.Frame();
        fr.values = Map.of("browInnerUp", 0.7f);
        f.frame(fr);
        k.run(500);
        assertEquals(List.of("F1 movement brows_up -> combo spin", "F1 button B down +0ms", "F1 button B up +80ms"), log);
    }

    @Test public void stillLipsOnlyLetGo() {
        Commands.Note n = new Commands.Note("swap", List.of(new Action(Action.Kind.RELEASE_ALL, ""), new Action(Action.Kind.SWAP, "")), "");
        assertEquals(List.of(new Action(Action.Kind.RELEASE_ALL, "")), n.onlyStops("still").actions());
        assertEquals("still", new Commands.Note("a", List.of(new Action(Action.Kind.TAP, "A")), "").onlyStops("still").why());
    }
}
