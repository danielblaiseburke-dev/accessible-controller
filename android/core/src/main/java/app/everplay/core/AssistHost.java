package app.everplay.core;

import java.util.function.BiConsumer;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Everything AI Assist's Python code can reach on the phone: the picture on the screen, the game's
 * buttons, its models, and the line that tells the player what it is doing. There is deliberately no
 * way from here to the game itself (see Screen).
 */
public final class AssistHost {
    private final Screen screen;
    private final Pad pad;
    private final Controls controls;
    private final BiConsumer<String, String> says, log;
    private volatile Pad.Guest guest;

    /**
     * @param says  state ("listening", "working", "done", "failed", "stopped") and text, for the player
     * @param log   what and detail, for the log
     */
    public AssistHost(Screen screen, Pad pad, Controls controls, BiConsumer<String, String> says, BiConsumer<String, String> log) {
        this.screen = screen;
        this.pad = pad;
        this.controls = controls;
        this.says = says;
        this.log = log;
    }

    /** A new sentence begins: nothing is pressed any more, and AI Assist may press from now on, until `over`. */
    public void begin(Runnable over) { guest = pad.guest(over); }

    // ---- called from Python ----
    /** Red, green and blue of every pixel, row by row; null when there is no picture. */
    public byte[] picture() {
        int[] dots = new int[Screen.WIDTH * Screen.HEIGHT];
        if (!screen.picture(dots)) return null;
        byte[] out = new byte[dots.length * 3];
        for (int i = 0, k = 0; i < dots.length; i++) {
            int d = dots[i];
            out[k++] = (byte) d;
            out[k++] = (byte) (d >> 8);
            out[k++] = (byte) (d >> 16);
        }
        return out;
    }

    /** The pad for the sentence that began last. Its presses do nothing once the player has taken over. */
    public Pad.Guest guest() { return guest; }
    public long tapMs() { return controls.tapMs; }
    /** The player's combos in their order, for "combo 1": [{"hold": false, "steps": [[["B"], 120]]}]. */
    public String combos() {
        JSONArray out = new JSONArray();
        for (Controls.Combo k : controls.combos.values()) {
            JSONArray steps = new JSONArray();
            for (Controls.Step s : k.steps()) steps.put(new JSONArray().put(new JSONArray(s.buttons())).put(s.ms()));
            out.put(new JSONObject().put("hold", k.held()).put("steps", steps));
        }
        return out.toString();
    }
    public Models.Model open(String path, int threads) throws ai.onnxruntime.OrtException { return Models.open(path, threads); }
    public void say(String state, String text) { says.accept(state, text); }
    public void log(String what, String detail) { log.accept(what, detail); }
}
