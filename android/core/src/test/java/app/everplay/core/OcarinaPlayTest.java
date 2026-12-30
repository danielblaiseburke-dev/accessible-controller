package app.everplay.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;
import org.junit.Test;

/**
 * Ocarina of Time as a player would play it on the phone (Daniel, 30 Dec): the head moves the camera on the right
 * stick, voice and a held pucker walk, the face's moves fight, and the combos and C-buttons work beside the head.
 */
public class OcarinaPlayTest {
    static JSONObject oot() throws Exception { return CoreTest.games().getJSONObject("oot"); }

    static Face face(Pad pad) throws Exception {
        JSONObject v = new JSONObject(CoreTest.resource("face_vectors.json"));
        return new Face(oot().getJSONObject("face"), v.getJSONObject("profile"), 120, pad, (w, d) -> { });
    }

    static Face.Frame at(double t, double yaw, double pitch, Map<String, Float> values) {
        Face.Frame f = new Face.Frame();
        f.t = t; f.yaw = yaw; f.pitch = pitch; f.roll = 1; f.values = values;
        return f;
    }

    @Test public void theHeadTurnsTheCameraButNeverPressesAnItem() throws Exception {
        Pad pad = new Pad(s -> { }, new CoreTest.Clock());
        Face face = face(pad);
        double most = 0;
        for (int i = 0; i < 60; i++) { face.frame(at(i / 30.0, 2 - 45, -3 + 30, Map.of())); most = Math.max(most, Math.abs(pad.state().rx)); }
        assertEquals(0, pad.state().lx, 0.001);           // standing still: the head isn't walking
        assertTrue(Math.abs(pad.state().rx) > 0.8);
        assertTrue("past 90% the game reads a C-button", most <= Face.CAMERA_MAX + 0.001 && Math.abs(pad.state().ry) <= Face.CAMERA_MAX + 0.001);
    }

    @Test public void aSmallHeadMoveDoesNothing() throws Exception {
        Pad pad = new Pad(s -> { }, new CoreTest.Clock());
        Face face = face(pad);
        for (int i = 0; i < 60; i++) face.frame(at(i / 30.0, 2 + 3, -3 - 2, Map.of()));     // 3 degrees: a natural sway
        assertEquals("", pad.state().toString());
    }

    @Test public void aHeldPuckerWalksWithTheHead() throws Exception {
        Pad pad = new Pad(s -> { }, new CoreTest.Clock());
        Face face = face(pad);
        for (int i = 0; i < 40; i++) face.frame(at(i / 30.0, 2, -3 + 25, Map.of("mouthPucker", 0.7f)));
        assertTrue(Math.abs(pad.state().ly) > 0.5);
        assertEquals(0, pad.state().rx, 0.001);
        for (int i = 40; i < 60; i++) face.frame(at(i / 30.0, 2, -3 + 25, Map.of()));
        assertEquals(0, pad.state().ly, 0.001);            // let go: the head is the camera again
        assertTrue(Math.abs(pad.state().ry) > 0.5);
    }

    @Test public void walkingByVoiceAndStopping() throws Exception {
        Controls c = Controls.of(oot(), null);
        Commands k = new Commands(c);
        Pad pad = new Pad(s -> { }, new CoreTest.Clock());
        for (Action a : k.done("walk")) Commands.apply(a, pad, c);
        assertEquals(1, pad.state().ly, 0.001);
        for (Action a : k.done("left")) Commands.apply(a, pad, c);
        assertEquals(-1, pad.state().lx, 0.001);
        assertEquals(0, pad.state().ly, 0.001);          // a new direction takes over
        for (Action a : k.done("stop")) Commands.apply(a, pad, c);
        assertEquals("", pad.state().toString());
    }

    @Test public void aSpokenItemWinsOverTheHead() throws Exception {
        Controls c = Controls.of(oot(), null);
        CoreTest.Clock clock = new CoreTest.Clock();
        Pad pad = new Pad(s -> { }, clock);
        Face face = face(pad);
        for (int i = 0; i < 30; i++) face.frame(at(i / 30.0, 2 + 40, -3, Map.of()));   // the head turns the camera
        float before = pad.state().rx;
        assertTrue(Math.abs(before) > 0.5 && Math.abs(before) < 0.9);
        for (Action a : new Commands(c).done("one")) Commands.apply(a, pad, c);
        assertEquals(-1, pad.state().rx, 0.001);          // C-left all the way: the game sees the button
        clock.run(500);
        assertEquals(before, pad.state().rx, 0.001);     // and the camera is the head's again
    }

    @Test public void theCombos() throws Exception {
        Controls c = Controls.of(oot(), null);
        for (String w : List.of("jump", "flip", "spin")) assertTrue(w, c.vocabulary().contains(w));
        CoreTest.Clock clock = new CoreTest.Clock();
        List<String> seen = new ArrayList<>();
        Pad pad = new Pad(s -> seen.add(s.toString()), clock);
        for (Action a : new Commands(c).done("flip")) Commands.apply(a, pad, c);
        clock.run(1000);
        assertEquals("LEFT_TRIGGER", seen.get(0));
        assertTrue(seen.toString(), seen.stream().anyMatch(s -> s.contains("A") && s.contains("LEFT_TRIGGER") && s.contains("L(0.00,-1.00)")));
        assertEquals("", seen.get(seen.size() - 1));
        seen.clear();
        for (Action a : new Commands(c).done("spin")) Commands.apply(a, pad, c);
        clock.run(1100);
        assertTrue(pad.isHeld("B"));                      // charging
        clock.run(300);
        assertFalse(pad.isHeld("B"));                     // let go: the spin
    }

    @Test public void shieldByVoiceUntilStop() throws Exception {
        Controls c = Controls.of(oot(), null);
        Commands k = new Commands(c);
        CoreTest.Clock clock = new CoreTest.Clock();
        Pad pad = new Pad(s -> { }, clock);
        for (Action a : k.done("shield")) Commands.apply(a, pad, c);
        clock.run(3000);
        assertTrue(pad.isHeld("RIGHT_TRIGGER"));
        for (Action a : k.done("stop")) Commands.apply(a, pad, c);
        assertFalse(pad.isHeld("RIGHT_TRIGGER"));
    }
}
