package app.everplay.core;

import java.util.ArrayDeque;
import java.util.Map;

/**
 * Soundless (Daniel, 28 and 30 Dec): the camera checks that the player's own lips moved while a word was
 * heard. Talk from anyone else nearby (a TV, people in the room) moves no lips here, so it presses nothing.
 * It only ever holds a word back: with the face out of view, voice works as it always did.
 */
public final class Lips {
    // The mouth's own movements in MediaPipe's face model: how open, rounded, stretched or pressed it is.
    static final String[] MOUTH = {"jawOpen", "mouthFunnel", "mouthPucker", "mouthClose", "mouthLowerDownLeft", "mouthLowerDownRight",
        "mouthUpperUpLeft", "mouthUpperUpRight", "mouthStretchLeft", "mouthStretchRight", "mouthPressLeft", "mouthPressRight", "mouthRollLower", "mouthRollUpper"};
    static final double SEEN_S = 1.0, WINDOW_S = 1.4, MOVED = 0.12;

    private record Look(double t, double[] v) { }
    private final ArrayDeque<Look> looks = new ArrayDeque<>();
    private double lastSeen = -99;

    /** One picture of the face: t in seconds, the face model's values. */
    public synchronized void see(double t, Map<String, Float> values) {
        double[] v = new double[MOUTH.length];
        for (int i = 0; i < MOUTH.length; i++) { Float x = values.get(MOUTH[i]); v[i] = x == null ? 0 : x; }
        looks.addLast(new Look(t, v));
        lastSeen = t;
        while (!looks.isEmpty() && looks.peekFirst().t() < t - WINDOW_S - 1) looks.removeFirst();
    }

    /** No face in this picture. */
    public synchronized void none(double t) { }

    /** Can the lips be checked at all right now (the face was seen a moment ago)? */
    public synchronized boolean watching(double t) { return t - lastSeen <= SEEN_S && looks.size() >= 4; }

    /**
     * Did the lips move in the moment before t, as speaking does? The mouth's widest change over the last
     * WINDOW_S seconds, in any of its movements, must pass MOVED (a still or resting mouth stays far under it).
     */
    public synchronized boolean moved(double t) {
        double[] lo = null, hi = null;
        for (Look k : looks) {
            if (k.t() < t - WINDOW_S || k.t() > t + 0.2) continue;
            if (lo == null) { lo = k.v().clone(); hi = k.v().clone(); continue; }
            for (int i = 0; i < lo.length; i++) { lo[i] = Math.min(lo[i], k.v()[i]); hi[i] = Math.max(hi[i], k.v()[i]); }
        }
        if (lo == null) return false;
        double most = 0;
        for (int i = 0; i < lo.length; i++) most = Math.max(most, hi[i] - lo[i]);
        return most >= MOVED;
    }

    /** Should a word heard at t act? Yes when the lips moved, or when they can't be seen. */
    public synchronized boolean allows(double t) { return !watching(t) || moved(t); }
}
