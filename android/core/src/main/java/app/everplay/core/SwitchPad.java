package app.everplay.core;

import java.util.Map;

/**
 * Everplay's controller as the dongle's 8 bytes (dongle/src/report.h). Everplay names buttons by their
 * place on an Xbox controller, and Nintendo swaps the letters: the right-hand button is Xbox's B and
 * the Switch's A. So "B" here goes out as the Switch's A, and the log says "A".
 */
public final class SwitchPad {
    public static final int LENGTH = 8;
    private static final Map<String, String> NAMES = Map.ofEntries(
        Map.entry("A", "B"), Map.entry("B", "A"), Map.entry("X", "Y"), Map.entry("Y", "X"),
        Map.entry("LEFT_SHOULDER", "L"), Map.entry("RIGHT_SHOULDER", "R"), Map.entry("LEFT_TRIGGER", "ZL"), Map.entry("RIGHT_TRIGGER", "ZR"),
        Map.entry("BACK", "MINUS"), Map.entry("START", "PLUS"), Map.entry("LEFT_THUMB", "LSTICK"), Map.entry("RIGHT_THUMB", "RSTICK"),
        Map.entry("GUIDE", "HOME"), Map.entry("SHARE", "CAPTURE"));
    private static final Map<String, Integer> BITS = Map.ofEntries(
        Map.entry("Y", 1), Map.entry("B", 1 << 1), Map.entry("A", 1 << 2), Map.entry("X", 1 << 3),
        Map.entry("L", 1 << 4), Map.entry("R", 1 << 5), Map.entry("ZL", 1 << 6), Map.entry("ZR", 1 << 7),
        Map.entry("MINUS", 1 << 8), Map.entry("PLUS", 1 << 9), Map.entry("LSTICK", 1 << 10), Map.entry("RSTICK", 1 << 11),
        Map.entry("HOME", 1 << 12), Map.entry("CAPTURE", 1 << 13));
    private static final int[][] HAT = {{7, 0, 1}, {6, 8, 2}, {5, 4, 3}};     // [down+1][right+1]

    private SwitchPad() { }

    /** What the Switch calls this button. */
    public static String name(String button) { return NAMES.getOrDefault(button, button); }

    public static byte[] encode(Pad.State s, int number) {
        int bits = 0;
        for (String b : s.buttons) bits |= BITS.getOrDefault(NAMES.getOrDefault(b, ""), 0);
        int x = (s.buttons.contains("DPAD_RIGHT") ? 1 : 0) - (s.buttons.contains("DPAD_LEFT") ? 1 : 0);
        int y = (s.buttons.contains("DPAD_DOWN") ? 1 : 0) - (s.buttons.contains("DPAD_UP") ? 1 : 0);
        return new byte[] {(byte) bits, (byte) (bits >> 8), (byte) HAT[y + 1][x + 1],
            axis(s.lx), axis(-s.ly), axis(s.rx), axis(-s.ry), (byte) number};   // down is high on the wire
    }

    private static byte axis(float v) { return (byte) Math.round(128 + Math.max(-1, Math.min(1, v)) * 127); }
}
