package app.everplay.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Face and head movements -> the pad, using what face calibration learned about this player.
 * Same rules as the phone test page (webapp/js/gestures.js and app.js), which does the calibrating.
 */
public final class Face {
    /** One picture from the camera: the face model's scores (0..1) and the head's angles in degrees. */
    public static final class Frame {
        public double t, yaw, pitch, roll;                  // t in seconds
        public Map<String, Float> values = Map.of();

        double value(String signal) {
            return switch (signal) {
                case "head_yaw" -> yaw;
                case "head_pitch" -> pitch;
                case "head_roll" -> roll;
                default -> values.getOrDefault(signal, 0f);
            };
        }
    }

    public interface Events { void event(String what, String detail); }

    static final class Gesture {
        String name, signal, button, id;
        boolean hold;
        double minMs, neutral, peak, on, off;
        boolean active;
        double since = -1;

        /** 1 = it started, -1 = it ended, 0 = no change. */
        int update(Frame f) {
            double span = peak - neutral, lv = span == 0 ? 0 : (f.value(signal) - neutral) / span;
            if (!active) {
                if (lv >= on) {
                    if (since < 0) since = f.t;
                    if ((f.t - since) * 1000 >= minMs) { active = true; since = -1; return 1; }
                } else since = -1;
            } else if (lv <= off) { active = false; return -1; }
            return 0;
        }

        boolean reset() { boolean was = active; active = false; since = -1; return was; }
    }

    private static final int TALK_MUTE_MS = 600, LOST_MS = 300;

    private final Pad pad;
    private final Events events;
    private final Map<String, Gesture> gestures = new LinkedHashMap<>();
    private final int tapMs;
    private final String mode;                              // stick, camera, dpad or off
    // The head moves a camera at most this far: Ship of Harkinian also reads the right stick as the C-buttons once
    // it is pushed past 90% (set so by ZeldaActivity), so turning the head never uses an item. A spoken C-button
    // pushes all the way, and the camera still turns at most of its full speed.
    public static final double CAMERA_MAX = 0.85;
    private final boolean rollCamera, invertX, invertY;
    private final double dead, range, smooth, curve, rollDead, rollRange, dpadLevel;
    private final double[] rest, sign;                      // yaw, pitch, roll
    private final boolean headKnown;
    private double x, y, turn;
    private boolean looking, lost = true, paused;
    private double lostSince = -1, talkUntil = -1;
    private String headDpad;
    private Frame lastFrame;
    private int moves;                                      // numbers each movement, to follow it in the log
    private String headId;

    /**
     * @param face    the game's face controls: {"head": {...}, "gestures": {name: {signal, button, mode, minMs}}}
     * @param profile the player's calibration, as saved by the calibration screen
     */
    public Face(JSONObject face, JSONObject profile, int tapMs, Pad pad, Events events) {
        this.pad = pad;
        this.events = events;
        this.tapMs = tapMs;
        JSONObject cals = profile.optJSONObject("gestures");
        JSONObject gs = face.optJSONObject("gestures");
        if (gs != null && cals != null) {
            List<String> names = Controls.keys(gs);
            names.sort(null);
            for (String n : names) {
                // "pucker#2": a second use of a calibrated movement, say for a combo, shares its calibration.
                JSONObject g = gs.getJSONObject(n), cal = cals.optJSONObject(n.split("#")[0]);
                if (cal == null) continue;                  // never guessed: only movements she has shown us
                Gesture d = new Gesture();
                d.name = n;
                d.signal = cal.getString("signal");
                d.button = g.getString("button");
                d.hold = "hold".equals(g.optString("mode"));
                d.minMs = g.optDouble("minMs", 0);
                d.neutral = cal.getDouble("neutral");
                d.peak = cal.getDouble("peak");
                d.on = cal.getDouble("on_level");
                d.off = cal.getDouble("off_level");
                gestures.put(n, d);
            }
        }
        // The game says what the head does; the player's own calibration says how far they move.
        JSONObject h = face.optJSONObject("head") != null ? face.getJSONObject("head") : new JSONObject();
        JSONObject own = profile.optJSONObject("head") != null ? profile.getJSONObject("head") : new JSONObject();
        mode = h.optString("mode", "off");
        rollCamera = "camera".equals(h.optString("roll"));
        invertX = h.optBoolean("invertX");
        invertY = h.optBoolean("invertY");
        dead = own.optDouble("deadzoneDeg", h.optDouble("deadzoneDeg", 5));
        range = own.optDouble("rangeDeg", h.optDouble("rangeDeg", 14));
        rollDead = own.optDouble("rollDeadzoneDeg", h.optDouble("rollDeadzoneDeg", 6));
        rollRange = own.optDouble("rollRangeDeg", h.optDouble("rollRangeDeg", 14));
        smooth = h.optDouble("smoothing", 0.5);
        curve = h.optDouble("curve", 1);
        dpadLevel = h.optDouble("dpadLevel", 0.6);
        JSONArray r = profile.optJSONArray("head_neutral");
        headKnown = r != null && r.length() == 3 && !mode.equals("off");
        rest = headKnown ? new double[] {r.getDouble(0), r.getDouble(1), r.getDouble(2)} : new double[3];
        JSONObject s = profile.optJSONObject("head_signs");
        sign = s == null ? new double[] {1, 1, 1} : new double[] {s.optDouble("x", 1), s.optDouble("y", 1), s.optDouble("r", 1)};
    }

    public boolean ready() { return headKnown || !gestures.isEmpty(); }

    /** The player is talking: mouth movements don't press buttons for a moment. */
    public synchronized void talking(double t) { talkUntil = t + TALK_MUTE_MS / 1000.0; }

    public synchronized void pause(boolean on) { paused = on; if (on) letGo(); }

    public synchronized boolean recenter() {
        if (lastFrame == null) return false;
        rest[0] = lastFrame.yaw; rest[1] = lastFrame.pitch; rest[2] = lastFrame.roll;
        x = y = turn = 0;
        events.event("head", "re-centred");
        return true;
    }

    public synchronized void letGo() {
        for (Gesture g : gestures.values()) g.reset();
        x = y = turn = 0;
        headDpad = null;
        looking = false;
        pad.releaseSource("face");
        pad.releaseSource("head");
    }

    /** No face in this picture. */
    public synchronized void nothing(double t) {
        if (lostSince < 0) lostSince = t;
        if (!lost && (t - lostSince) * 1000 > LOST_MS) {
            lost = true;
            letGo();
            events.event("face", "lost");
        }
    }

    /** The in-game swap: face moves for a now press b, and the other way round. */
    public synchronized void swap(String a, String b) {
        letGo();
        for (Gesture g : gestures.values()) { if (g.button.equals(a)) g.button = b; else if (g.button.equals(b)) g.button = a; }
    }

    public synchronized void frame(Frame f) {
        lostSince = -1;
        if (lost) { lost = false; events.event("face", "found"); }
        lastFrame = f;
        if (paused) return;
        for (Gesture g : gestures.values()) {
            if (f.t < talkUntil && (g.signal.startsWith("mouth") || g.signal.startsWith("jaw") || g.signal.startsWith("cheekPuff"))) {
                if (g.reset()) { if (g.button.equals("HEAD_LOOK")) looking = false; else if (g.hold) pad.release(g.button, "face:" + g.name); }
                continue;
            }
            int ch = g.update(f);
            if (ch == 0) continue;
            events.event("gesture", g.name + (ch > 0 ? " on " : " off ") + g.button);
            if (ch > 0) g.id = move(g.name, g.button.startsWith("COMBO:") ? "combo " + g.button.substring(6) : (g.hold ? "hold " : "tap ") + g.button);
            if (g.button.equals("HEAD_LOOK")) looking = ch > 0;
            else if (g.button.equals("HEAD_CENTER")) { if (ch > 0) recenter(); }
            else pad.because(g.id, () -> {
                if (g.button.startsWith("COMBO:")) { if (ch > 0) events.event("combo", g.button.substring(6)); }
                else if (g.button.equals("STOP")) { if (ch > 0) pad.releaseAll(); }
                else if (g.hold) { if (ch > 0) pad.press(g.button, "face:" + g.name); else pad.release(g.button, "face:" + g.name); }
                else if (ch > 0) pad.tap(g.button, "face:" + g.name, tapMs);
            });
        }
        if (headKnown) head(f);
    }

    private String move(String what, String does) {
        String id = "F" + ++moves;
        events.event("move", id + " " + what + " -> " + does);
        return id;
    }

    private double axis(double delta, double dead, double span) {
        double mag = Math.abs(delta) - dead;
        if (mag <= 0) return 0;
        return Math.copySign(Math.pow(Math.min(1, mag / span), curve), delta);
    }

    private static double still(double v) { return Math.abs(v) < 0.02 ? 0 : v; }

    private void head(Frame f) {
        double tx = axis(f.yaw - rest[0], dead, range) * sign[0] * (invertX ? -1 : 1);
        double ty = axis(f.pitch - rest[1], dead, range) * sign[1] * (invertY ? -1 : 1);
        x = still(smooth * x + (1 - smooth) * tx);
        y = still(smooth * y + (1 - smooth) * ty);
        if (rollCamera) {
            double tr = axis(f.roll - rest[2], rollDead, rollRange) * sign[2] * (invertX ? -1 : 1);
            turn = still(smooth * turn + (1 - smooth) * tr);
        }
        String d = null;
        double lx = 0, ly = 0, rx = turn, ry = 0;
        if (mode.equals("dpad") && !looking) {              // the stronger way wins, once it is clear enough
            if (Math.max(Math.abs(x), Math.abs(y)) >= dpadLevel) {
                d = Math.abs(x) >= Math.abs(y) ? (x > 0 ? "DPAD_RIGHT" : "DPAD_LEFT") : (y > 0 ? "DPAD_UP" : "DPAD_DOWN");
            }
        } else if (mode.equals("camera") != looking) { rx = x * CAMERA_MAX; ry = y * CAMERA_MAX; }
        else { lx = x; ly = y; }
        if (d == null ? headDpad != null : !d.equals(headDpad)) {
            String to = d;
            if (d != null) headId = move("head", "hold " + d);
            pad.because(headId, () -> {
                if (headDpad != null) pad.release(headDpad, "head");
                if (to != null) pad.press(to, "head");
            });
            headDpad = d;
        }
        pad.stick('L', "head", round(lx), round(ly));
        pad.stick('R', "head", round(rx), round(ry));
    }

    private static float round(double v) { return Math.round(v * 100) / 100f; }

    /** The face model's 4x4 head matrix (column by column) -> yaw, pitch, roll in degrees. */
    public static double[] angles(float[] m) {
        double pitch = Math.toDegrees(Math.atan2(m[6], m[10]));
        double yaw = Math.toDegrees(Math.asin(Math.max(-1, Math.min(1, -m[2]))));
        double roll = Math.toDegrees(Math.atan2(m[1], m[0]));
        return new double[] {yaw, pitch, roll};
    }
}
