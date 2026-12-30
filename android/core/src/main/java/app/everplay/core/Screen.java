package app.everplay.core;

/**
 * What the player sees of a game, and the only thing AI Assist ever gets to know about it: no memory,
 * no game file, no command log. Today it is the picture of a game played on the phone. A camera or a
 * capture card in front of a real console can be another one.
 */
public interface Screen {
    /** Fills in the picture as the console draws it, one int a pixel (red in the lowest byte), row by row. False: there is none now. */
    boolean picture(int[] out);

    /** The Game Boy Advance's. */
    int WIDTH = 240, HEIGHT = 160;
}
