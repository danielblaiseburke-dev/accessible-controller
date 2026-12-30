package app.everplay.core;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

/**
 * Keeps the dongle, and through it the Switch, up to date with the controller, and knows how far each
 * change has come. Every change of a button is sent, in order; of a moving stick only the newest
 * position. Nothing here is from Android, so it is tested on any computer.
 */
public final class DongleLink {
    /** The Bluetooth side. Sends without waiting; wrote() is called when it can take the next one. */
    public interface Radio { boolean send(byte[] report); }

    public static final int EVERY_MS = 100;             // call tick() this often; the dongle lets go after 500 ms of silence
    private static final int STUCK_MS = 250, SLOW_MS = 1000;
    private static final int PLUGGED = 1, ASLEEP = 2;

    private final Radio radio;
    private final LongSupplier clock;
    private final Trace trace;
    private final Consumer<String> says;                // what is wrong, "" when all is well

    private final ArrayDeque<byte[]> waiting = new ArrayDeque<>();
    private final long[] sentAt = new long[256];
    private final List<Long> there = new ArrayList<>(), read = new ArrayList<>();   // how long reports took, for the log
    private Pad.State state = new Pad.State();
    private volatile int number;                        // of the newest report; read without the lock by the log
    private int first, got, took, lost;                 // numbers count 0..255 and around
    private boolean on, busy;
    private long busySince, lastSent, tookAt;
    private int flags;
    private String said;

    public DongleLink(Radio radio, Trace trace, Consumer<String> says, LongSupplier clock) {
        this.radio = radio;
        this.trace = trace;
        this.says = says;
        this.clock = clock;
    }

    /** The number of the newest report, for the log. */
    public int number() { return number; }

    /** @param status what the dongle says before anything is sent */
    public synchronized void connected(byte[] status) {
        waiting.clear();
        busy = false;
        on = true;
        // Go on counting from what the Switch read last, so an old answer is never taken for a new one.
        got = took = number = status.length > 1 ? status[1] & 255 : 0;
        first = number + 1 & 255;
        flags = status.length > 2 ? status[2] : PLUGGED;
        lost = status.length > 4 ? status[4] & 255 : 0;
        tookAt = clock.getAsLong();
        there.clear();
        read.clear();
        add();
        tell();
    }

    public synchronized void disconnected() {
        on = busy = false;
        waiting.clear();
        tell();
    }

    /** For Pad's sink. */
    public synchronized void changed(Pad.State s) {
        state = s;
        if (on) add();
    }

    private void add() {
        number = number + 1 & 255;
        byte[] r = SwitchPad.encode(state, number);
        byte[] last = waiting.peekLast();
        if (last != null && Arrays.equals(last, 0, 3, r, 0, 3)) waiting.pollLast();     // only a stick moved
        waiting.add(r);
        send();
    }

    private void send() {
        if (!on || busy || waiting.isEmpty()) return;
        byte[] r = waiting.peek();
        if (!radio.send(r)) return;                     // tick() tries again
        waiting.poll();
        busy = true;
        busySince = lastSent = clock.getAsLong();
        sentAt[r[7] & 255] = lastSent;
    }

    public synchronized void wrote() { busy = false; send(); }

    public synchronized void tick() {
        long t = clock.getAsLong();
        if (on) {
            if (busy && t - busySince > STUCK_MS) busy = false;     // Android never said it was done
            if (waiting.isEmpty() && t - lastSent >= EVERY_MS - 10) add(); else send();
        }
        tell();
        trace.dongle(got, took);
    }

    /** What the dongle answered: see dongle/src/report.h. */
    public synchronized void answer(byte[] a) {
        if (!on || a.length == 0) return;
        long t = clock.getAsLong();
        got = reached(got, a[0] & 255, there, t);
        if (a.length >= 5) {
            int before = took;
            took = reached(took, a[1] & 255, read, t);
            if (took != before) tookAt = t;
            flags = a[2];
            int l = a[4] & 255;
            if (l != lost) trace.note("dongle lost " + (l - lost & 255) + " button changes: too many at once");
            lost = l;
        } else { flags = PLUGGED; tookAt = t; }         // firmware 0.1 can't tell what the Switch does
        tell();
        trace.dongle(got, took);
    }

    /** Moves on to number n, unless that isn't one of this connection's or is an older one. */
    private int reached(int was, int n, List<Long> took, long t) {
        int step = n - was & 255;
        if (step == 0 || step > (number - was & 255)) return was;
        if (sentAt[n] > 0) { took.add(t - sentAt[n]); if (took.size() > 500) took.remove(0); }
        return n;
    }

    private void tell() {
        String s = !on ? "looking for the dongle"
            : (flags & PLUGGED) == 0 ? "the dongle isn’t plugged into the Switch"
            : (flags & ASLEEP) != 0 ? "the Switch is asleep"
            : clock.getAsLong() - tookAt > SLOW_MS ? "the Switch isn’t reading the dongle" : "";
        if (s.equals(said)) return;
        said = s;
        says.accept(s);
    }

    /** How long reports took since the last call, or null without any. */
    public synchronized String times() {
        if (there.isEmpty()) return null;
        String s = "to the dongle and back " + spread(there) + (read.isEmpty() ? "" : ", until the Switch had read it " + spread(read));
        there.clear();
        read.clear();
        return s;
    }

    private static String spread(List<Long> l) {
        Collections.sort(l);
        return String.format(Locale.US, "%d ms (slowest %d, of %d)", l.get(l.size() / 2), l.get(l.size() - 1), l.size());
    }
}
