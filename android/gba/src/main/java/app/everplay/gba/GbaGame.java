package app.everplay.gba;

import android.view.Surface;
import java.io.File;

/** One running Game Boy Advance game. Starts paused. */
public final class GbaGame implements AutoCloseable {
    static { System.loadLibrary("everplay_gba"); }

    public static final int A = 1, B = 2, SELECT = 4, START = 8, RIGHT = 16, LEFT = 32, UP = 64, DOWN = 128, R = 256, L = 512;
    public static final int WIDTH = 240, HEIGHT = 160;

    private volatile long handle;
    private final Object looking = new Object();     // apart from the buttons' lock: looking never holds up a press

    /** @throws IllegalArgumentException when the file isn't a game the player can run */
    public GbaGame(File rom, File save) {
        handle = nOpen(rom.getPath(), save.getPath());
        if (handle == 0) throw new IllegalArgumentException("not a Game Boy Advance game: " + rom.getName());
    }

    public synchronized void surface(Surface s) { if (handle != 0) nSurface(handle, s); }
    public synchronized void keys(int keys) { if (handle != 0) nKeys(handle, keys); }
    public synchronized void pause(boolean on) { if (handle != 0) nPause(handle, on); }
    public synchronized void volume(int percent) { if (handle != 0) nVolume(handle, percent); }
    public synchronized int frames() { return handle != 0 ? nFrames(handle) : 0; }
    public synchronized boolean save(File f) { return handle != 0 && nState(handle, f.getPath(), true); }
    public synchronized boolean load(File f) { return handle != 0 && f.exists() && nState(handle, f.getPath(), false); }
    public synchronized void picture(int[] out) { if (handle != 0) nPicture(handle, out); }

    /** The four letters in the game's own header, such as BPRE. */
    public String code() { int[] v = new int[4]; read(new int[] {0x080000AC, 0x080000AD, 0x080000AE, 0x080000AF}, new int[] {1, 1, 1, 1}, v); return "" + (char) v[0] + (char) v[1] + (char) v[2] + (char) v[3]; }
    /** Looks at the game's memory between two pictures. Changes nothing in the game. Sizes are 1, 2 or 4 bytes. */
    public void read(int[] at, int[] size, int[] out) { synchronized (looking) { if (handle != 0) nRead(handle, at, size, out); } }
    /** Every button that was down when the game itself looked at its buttons, since the last call. */
    public int keysRead() { synchronized (looking) { return handle != 0 ? nKeysRead(handle) : 0; } }

    @Override public synchronized void close() {
        synchronized (looking) {
            if (handle == 0) return;
            nClose(handle);
            handle = 0;
        }
    }

    private static native long nOpen(String rom, String save);
    private static native void nClose(long h);
    private static native void nSurface(long h, Surface s);
    private static native void nKeys(long h, int keys);
    private static native void nPause(long h, boolean on);
    private static native void nVolume(long h, int percent);
    private static native int nFrames(long h);
    private static native boolean nState(long h, String path, boolean save);
    private static native void nRead(long h, int[] at, int[] size, int[] out);
    private static native int nKeysRead(long h);
    private static native void nPicture(long h, int[] out);
}
