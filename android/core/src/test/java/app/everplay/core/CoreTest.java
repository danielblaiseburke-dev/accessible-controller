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
}
