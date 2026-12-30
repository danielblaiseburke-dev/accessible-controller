package app.everplay.core;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

/**
 * Looks at what a running game is doing, so the log can say what a button did in it. It only looks.
 * Where each game keeps these things comes from its public decompilation: pret/pokefirered (the same
 * places in both English versions) and zeldaret/tmc (the same in the American and European ones).
 */
public final class GameEye {
    /** Fills out[i] with size[i] bytes (1, 2 or 4) from at[i]. */
    public interface Memory { void read(int[] at, int[] size, int[] out); }

    /**
     * One look. x and y grow to the right and down, in the game's own steps; facing is up, down, left,
     * right or "". act is what the hero is doing when that is more than standing or walking.
     */
    public record Look(int x, int y, String facing, int place, boolean text, int screen, int cursor, String act) { }

    private static final Map<Integer, String> LINK = new HashMap<>();
    static {
        String[] names = {"", "", "swings the sword", "uses the Gust Jar", "holds something", "throws", "", "swims", "glides", "rolls",
            "falls", "jumps", "", "", "uses a portal", "", "is trapped", "", "dies", "talks to Ezlo", "uses the cape", "gets an item",
            "sinks", "falls in a hole", "climbs", "pushes", "pulls", "sinks", "takes the stairs"};
        for (int i = 0; i < names.length; i++) LINK.put(i, names[i]);
    }

    private final String code;
    private final Memory memory;
    private final Supplier<Set<String>> read;
    private int hero;                           // FireRed: which of the people on the map is the player

    public GameEye(String code, Memory memory, Supplier<Set<String>> read) { this.code = code; this.memory = memory; this.read = read; }

    private boolean fireRed() { return code.equals("BPRE"); }
    private boolean minish() { return code.equals("BZME") || code.equals("BZMP"); }

    public String follows() {
        return "game " + code.replaceAll("[^A-Z0-9]", "?") + ": " + (fireRed() || minish() ? "buttons read and in-game actions are followed" : "only the buttons it reads are followed");
    }

    /** The buttons the game itself noticed since the last call. */
    public Set<String> buttonsRead() { return read.get(); }

    /** What the game is doing now, or null for a game whose memory we don't know. */
    public Look look() { return fireRed() ? lookFireRed() : minish() ? lookMinish() : null; }

    private int[] get(int... atAndSize) {
        int n = atAndSize.length / 2;
        int[] at = new int[n], size = new int[n], out = new int[n];
        for (int i = 0; i < n; i++) { at[i] = atAndSize[2 * i]; size[i] = atAndSize[2 * i + 1]; }
        memory.read(at, size, out);
        return out;
    }

    private Look lookFireRed() {
        int now = get(0x0203707D, 1)[0];                        // gPlayerAvatar.objectEventId
        if (now >= 0 && now < 16) hero = now;
        int o = 0x02036E38 + hero * 0x24;                       // gObjectEvents
        int[] v = get(o + 0x10, 2, o + 0x12, 2, o + 0x18, 1, o + 0x09, 2,
            0x03000F9C, 1,                                      // sLockFieldControls: a talk, a sign or the menu
            0x030030F4, 4, 0x03003529, 1,                       // gMain.callback2, gMain.inBattle
            0x0203ADE6, 1, 0x020370F4, 1, 0x02023FF8, 1, 0x02023FFC, 1);   // cursors: lists, start menu, battle, moves
        String[] ways = {"", "down", "up", "left", "right"};
        int f = v[2] & 15;
        boolean battle = (v[6] & 2) != 0;
        return new Look((short) v[0], (short) v[1], f < ways.length ? ways[f] : "", v[3], v[4] != 0, v[5],
            v[7] | v[8] << 8 | v[9] << 16 | v[10] << 24, battle ? "is in a battle" : "");
    }

    private Look lookMinish() {
        int[] v = get(0x0300118E, 2, 0x03001192, 2, 0x03001174, 1,         // gPlayerEntity: x, y, animationState
            0x03000BF4, 2,                                      // gRoomControls: area, room
            0x02000050, 1,                                      // gMessage.state
            0x03001002, 1, 0x03001004, 1,                       // gMain: task, substate (7 = a menu over the game)
            0x03004028, 1, 0x03004029, 1);                      // gPlayerState: framestate, framestate_last
        String[] ways = {"up", "right", "down", "left"};
        String act = LINK.getOrDefault(v[7] != 0 ? v[7] : v[8], "");
        return new Look((short) v[0], (short) v[1], ways[v[2] >> 1 & 3], v[3], (v[4] & 0x7F) != 0, v[5] << 8 | (v[6] == 7 ? 1 : 0), 0, act);
    }
}
