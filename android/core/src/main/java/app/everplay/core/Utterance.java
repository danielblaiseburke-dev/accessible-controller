package app.everplay.core;

import java.util.ArrayDeque;

/** The sound of what is being said right now, so that an AI Assist sentence can be heard again from its start. */
public final class Utterance {
    private final int block, most;
    private final ArrayDeque<short[]> now = new ArrayDeque<>();
    private short[][] ended = new short[0][];      // what ended with the block before this one

    public Utterance(int block, int most) { this.block = block; this.most = most; }

    public void add(short[] b) {
        if (now.size() == most) now.removeFirst();
        now.add(b.clone());
        if (now.size() > 1) ended = new short[0][];
    }

    /** The recogniser found the end of it. */
    public void end() { ended = now.toArray(new short[0][]); now.clear(); }

    /** Everything so far, and also what only just ended: the assist word may have ended it. */
    public short[] since() {
        short[] out = new short[(ended.length + now.size()) * block];
        int at = 0;
        for (short[] b : ended) { System.arraycopy(b, 0, out, at, block); at += block; }
        for (short[] b : now) { System.arraycopy(b, 0, out, at, block); at += block; }
        ended = new short[0][];
        return out;
    }
}
