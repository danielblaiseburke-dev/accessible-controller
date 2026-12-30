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
import org.json.JSONObject;
import org.junit.Test;

public class SwitchTest {
    static JSONObject games() throws Exception { return new JSONObject(Files.readString(Path.of("../app/src/main/assets/switch_games.json"))); }

    /** A pretend phone, dongle and Switch. */
    static final class Rig {
        final CoreTest.Clock k = new CoreTest.Clock();
        final List<String> log = new ArrayList<>(), says = new ArrayList<>();
        final List<byte[]> air = new ArrayList<>();
        final Trace trace = new Trace(log::add, () -> k.now);
        boolean radio = true;
        final DongleLink link = new DongleLink(r -> { if (radio) air.add(r); return radio; }, trace, says::add, () -> k.now);
        final Pad pad = new Pad(link::changed, k);
        final Controls c;
        final Commands commands;

        Rig() throws Exception {
            c = Controls.of(games().getJSONObject("echoes"), null);
            commands = new Commands(c);
            trace.through(link::number, SwitchPad::name);
            pad.watch(trace::button);
            k.now = 1000;
        }
        void say(String word) {
            trace.heard(word, true);
            commands.done(word);
            for (Commands.Note n : commands.notes()) {
                String id = trace.mapped(n, true);
                pad.because(id, () -> n.actions().forEach(a -> Commands.apply(a, pad, c)));
            }
        }
        byte[] last() { return air.get(air.size() - 1); }
        void has(String l) { assertTrue(l + " not in\n" + String.join("\n", log), log.stream().anyMatch(x -> x.matches(l))); }
    }

    static byte[] status(int got, int took, int flags, int lost) { return new byte[] {(byte) got, (byte) took, (byte) flags, 2, (byte) lost}; }

    @Test public void theWordsPressTheSwitchsOwnButtons() throws Exception {
        Rig r = new Rig();
        r.link.connected(status(0, 0, 1, 0));
        r.link.wrote();
        for (String[] w : new String[][] {{"a", "4", "0"}, {"jump", "2", "0"}, {"bind", "8", "0"}, {"echo", "1", "0"}, {"spin", "32", "0"},
                {"learn", "128", "0"}, {"start", "0", "2"}, {"map", "0", "1"}, {"home", "0", "16"}}) {
            r.say(w[0]);
            assertEquals(w[0], Integer.parseInt(w[1]), r.last()[0] & 255);
            assertEquals(w[0], Integer.parseInt(w[2]), r.last()[1] & 255);
            for (int i = 0; i < 4; i++) { r.k.run(100); r.link.wrote(); }
            assertEquals(0, r.last()[0]);
        }
        r.air.clear();
        r.say("take me home");                      // only works said on its own
        assertTrue(r.air.isEmpty());
        r.say("skip");
        assertEquals(4, r.last()[0]);               // the Switch's A, not the button in A's place on an Xbox pad
    }

    @Test public void sticksAndDpadPointTheRightWay() {
        Pad.State s = new Pad.State();
        assertArrayEquals(new byte[] {0, 0, 8, (byte) 128, (byte) 128, (byte) 128, (byte) 128, 9}, SwitchPad.encode(s, 9));
        s.lx = 1; s.ly = 1; s.rx = -1; s.ry = -1;
        s.buttons.add("DPAD_UP"); s.buttons.add("DPAD_RIGHT");
        assertArrayEquals(new byte[] {0, 0, 1, (byte) 255, 1, 1, (byte) 255, 0}, SwitchPad.encode(s, 256));
        s.buttons.add("DPAD_DOWN");
        assertEquals(2, SwitchPad.encode(s, 0)[2]);
    }

    @Test public void everyPressIsSentAlsoWhenBluetoothIsSlow() throws Exception {
        Rig r = new Rig();
        r.link.connected(status(7, 7, 1, 0));
        r.air.clear();
        r.pad.press("B", "face");                   // the radio is still busy with the first report
        r.pad.release("B", "face");
        for (int i = 1; i <= 10; i++) r.pad.stick('L', "head", i / 10f, 0);
        while (true) { int n = r.air.size(); r.link.wrote(); if (r.air.size() == n) break; }
        assertEquals(2, r.air.size());              // the press; then the release with the newest stick
        assertEquals(4, r.air.get(0)[0]);
        assertEquals(0, r.last()[0]);
        assertEquals((byte) 255, r.last()[3]);
    }

    @Test public void theDongleIsNeverLeftInSilence() throws Exception {
        Rig r = new Rig();
        r.link.connected(status(0, 0, 1, 0));
        r.pad.press("LSTICK_UP", "voice");
        r.air.clear();
        long last = r.k.now;
        for (int i = 0; i < 50; i++) {              // Android forgets to say it is done, twice in a row
            r.k.run(DongleLink.EVERY_MS);
            int n = r.air.size();
            r.link.tick();
            if (i > 10) r.link.wrote();
            if (r.air.size() > n) { assertTrue("" + (r.k.now - last), r.k.now - last <= 500); last = r.k.now; }
            assertTrue(r.air.isEmpty() || r.last()[4] == 1);
        }
        assertTrue(r.air.size() > 35);
        r.radio = false;                            // refused: tried again later, not lost
        r.pad.release("LSTICK_UP", "voice");
        r.link.wrote();
        assertEquals(1, r.last()[4]);
        r.radio = true;
        r.link.tick();
        assertEquals((byte) 128, r.last()[4]);
    }

    @Test public void theLogFollowsAWordToTheSwitch() throws Exception {
        Rig r = new Rig();
        r.link.connected(status(200, 200, 1, 0));
        r.link.wrote();
        r.say("a");
        int n = r.last()[7] & 255;
        r.k.run(18);
        r.link.wrote();
        r.link.answer(status(n, n - 1, 1, 0));
        r.k.run(8);
        r.link.answer(status(n, n, 1, 0));
        r.has("#1\\.1 map 'a' -> tap A .*");
        r.has("#1\\.1 button A down .*");
        r.has("#1\\.1 dongle got A down \\+18ms");
        r.has("#1\\.1 switch read A down \\+26ms");
        r.log.clear();
        r.k.run(100);                               // let go again; the Switch never looks
        r.link.answer(status(n + 1, n, 1, 0));
        for (int i = 0; i < 12; i++) { r.k.run(100); r.link.tick(); r.link.wrote(); }
        r.has("#1\\.1 dongle got A up .*");
        r.has("#1\\.1 switch never read A up .*");
        assertEquals("the Switch isn’t reading the dongle", r.says.get(r.says.size() - 1));
    }

    @Test public void anOldAnswerIsNotTakenForANewOne() throws Exception {
        Rig r = new Rig();
        r.link.connected(status(90, 90, 1, 0));
        r.link.wrote();
        r.say("a");
        r.link.answer(status(90, 90, 1, 0));
        r.link.answer(status(150, 150, 1, 0));      // no such report was sent
        assertFalse(r.log.toString(), r.log.stream().anyMatch(x -> x.contains("dongle got") || x.contains("switch read")));
        r.link.disconnected();
        assertEquals("looking for the dongle", r.says.get(r.says.size() - 1));
        r.k.run(1100);
        r.link.tick();
        r.has("#1\\.1 dongle never got A down .*");
    }

    @Test public void saysWhatIsWrong() throws Exception {
        Rig r = new Rig();
        r.link.connected(status(0, 0, 0, 0));
        assertEquals("the dongle isn’t plugged into the Switch", r.says.get(0));
        r.link.answer(status(1, 1, 1, 0));
        r.link.answer(status(1, 1, 3, 2));
        assertEquals(List.of("the dongle isn’t plugged into the Switch", "", "the Switch is asleep"), r.says);
        r.has("dongle lost 2 button changes.*");
        assertEquals("to the dongle and back 0 ms (slowest 0, of 1), until the Switch had read it 0 ms (slowest 0, of 1)", r.link.times());
        assertNull(r.link.times());
    }

    @Test public void everySwitchGameHasWordsForItsButtons() throws Exception {
        for (String id : games().keySet()) {
            JSONObject g = games().getJSONObject(id);
            Controls c = Controls.of(g, null);
            for (String w : c.words.keySet()) assertFalse(id + ": " + w + " has a second job", c.special().contains(w));
            for (String w : g.getJSONObject("does").keySet()) assertTrue(id + ": " + w, c.words.containsKey(w));
            for (String b : List.of("A", "B", "X", "Y", "START", "BACK", "GUIDE")) assertTrue(id + " " + b, c.words.containsValue(b));
            assertEquals(id, "camera", c.face.getJSONObject("head").getString("mode"));     // the head walks only while HEAD_LOOK is held
            for (String b : g.getJSONObject("modes").keySet()) assertTrue(id + " " + b, Pad.BUTTONS.contains(b));
        }
    }
}
