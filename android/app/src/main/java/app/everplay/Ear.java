package app.everplay;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.res.AssetManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.os.Process;
import app.everplay.core.Commands;
import app.everplay.core.Utterance;
import app.everplay.core.Words;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;
import org.vosk.LibVosk;
import org.vosk.LogLevel;
import org.vosk.Model;
import org.vosk.Recognizer;

/** The microphone and the speech recogniser (Vosk, on the phone). Answers every 50 ms. */
final class Ear {
    interface Hears {
        void partial(String text);
        void done(String text);
        default void level(float loudness) { }
        default void status(String s) { }
        /** After sentences(): what was said, as one of the sentences ("" or with [unk] if none) and, if none, word for word. */
        default void sentence(String fixed, String free) { }
    }

    private static final int RATE = 16000, BLOCK = RATE * Commands.BLOCK_MS / 1000;
    private static Model model;                     // stays loaded: starting it takes about a second

    private final Context context;
    private final Hears hears;
    private volatile Thread thread;
    private volatile Set<String> words = Set.of();
    private volatile String rare;                   // one more word, said now and then: the assist word
    private volatile List<String> sentences;        // whole sentences for AI Assist, instead of the words
    private volatile boolean fresh;

    Ear(Context c, Hears h) { context = c.getApplicationContext(); hears = h; }

    /** Listen for these words from now on. */
    void words(Collection<String> w) { words(w, null); }
    void words(Collection<String> w, String rareWord) { words = new HashSet<>(w); rare = rareWord; sentences = null; fresh = true; }
    /** Listen for one of these sentences, starting with what is being said right now. Until words() is called. */
    void sentences(List<String> s) { sentences = s; fresh = true; }
    void forget() { fresh = true; }
    boolean on() { return thread != null; }

    synchronized void start() {
        if (thread != null) return;
        thread = new Thread(this::run, "ear");
        thread.start();
    }

    synchronized void stop() {
        Thread t = thread;
        thread = null;
        if (t == null || t == Thread.currentThread()) return;
        try { t.join(1500); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    private static synchronized Model model(Context c) throws IOException {
        if (model != null) return model;
        LibVosk.setLogLevel(LogLevel.WARNINGS);
        File to = new File(c.getNoBackupFilesDir(), "model"), ready = new File(to, "ready-1");
        if (!ready.exists()) {
            unpack(c.getAssets(), "model", to);
            ready.createNewFile();
        }
        return model = new Model(to.getPath());
    }

    static void unpack(AssetManager a, String from, File to) throws IOException {
        String[] in = a.list(from);
        if (in == null || in.length == 0) {
            try (InputStream s = a.open(from)) { Store.copy(s, to); }
            return;
        }
        to.mkdirs();
        for (String n : in) unpack(a, from + "/" + n, new File(to, n));
    }

    @SuppressLint("MissingPermission")
    private void run() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        AudioRecord mic = null;
        AcousticEchoCanceler echo = null;
        Recognizer rec = null;
        OpenEar open = null;                // only during an AI Assist sentence
        Utterance spoken = new Utterance(BLOCK, 8000 / Commands.BLOCK_MS);
        try {
            hears.status("starting");
            Model m = model(context);
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            mic = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, Math.max(min, BLOCK * 2 * 40));      // two seconds of room, so nothing said is lost while a sentence is replayed
            if (mic.getState() != AudioRecord.STATE_INITIALIZED) throw new IOException("the microphone is busy");
            // Takes the game's own sound out of what the microphone hears, on phones that can.
            if (AcousticEchoCanceler.isAvailable()) {
                echo = AcousticEchoCanceler.create(mic.getAudioSessionId());
                if (echo != null) echo.setEnabled(true);
            }
            mic.startRecording();
            short[] block = new short[BLOCK];
            Set<String> now = null;
            List<String> whole = null;
            boolean said = false;
            while (thread == Thread.currentThread()) {
                short[] again = null;
                if (rec == null || fresh) {
                    fresh = false;
                    whole = sentences;
                    now = new HashSet<>(words);
                    String extra = rare;
                    if (rec != null) rec.close();
                    rec = new Recognizer(m, RATE, whole != null ? Words.sentences(whole) : Words.grammar(now, extra));
                    if (extra != null) now.add(extra);
                    if (open != null) open.drop();
                    open = whole != null ? new OpenEar(m) : null;
                    // The sentence began before we knew that it was one: hear it again from its start.
                    if (whole != null) again = spoken.since();
                    if (!said) { said = true; hears.status("listening"); }
                }
                int got = 0;
                while (got < BLOCK) {
                    int n = mic.read(block, got, BLOCK - got);
                    if (n <= 0) throw new IOException("the microphone stopped (" + n + ")");
                    got += n;
                }
                double sum = 0;
                for (int i = 0; i < BLOCK; i += 4) sum += (double) block[i] * block[i];
                hears.level((float) Math.min(1, Math.sqrt(sum / (BLOCK / 4)) / 6000));
                spoken.add(block);
                if (whole != null) {
                    if (again != null && again.length > 0) { open.feed(again); rec.acceptWaveForm(again, again.length); }
                    open.feed(block.clone());
                    if (rec.acceptWaveForm(block, BLOCK)) {
                        String fixed = text(rec.getResult(), "text");
                        spoken.end();
                        if (whole.contains(fixed)) { open.drop(); hears.sentence(fixed, ""); }
                        else if (fixed.isEmpty()) { open.drop(); hears.sentence("", ""); }
                        else open.finish(free -> hears.sentence(fixed, free));
                        open = new OpenEar(m);
                    } else hears.partial(text(rec.getPartialResult(), "partial"));
                    continue;
                }
                if (rec.acceptWaveForm(block, BLOCK)) {
                    spoken.end();
                    hears.done(Words.markTalk(text(rec.getResult(), "text"), now));
                } else hears.partial(Words.markTalk(text(rec.getPartialResult(), "partial"), now));
            }
        } catch (IOException | RuntimeException e) {
            hears.status("error: " + e.getMessage());
            new Store(context).log("error", "voice: " + e);
        } finally {
            if (open != null) open.drop();
            if (rec != null) rec.close();
            if (echo != null) echo.release();
            if (mic != null) { try { mic.stop(); } catch (IllegalStateException ignored) { } mic.release(); }
            synchronized (this) { if (thread == Thread.currentThread()) thread = null; }
        }
    }

    /** Hears an AI Assist sentence word for word, with every word the model knows. It takes several times
     *  longer than the fixed sentences, so on a thread of its own: "stop" must never wait for it. */
    private static final class OpenEar {
        private static final short[] END = new short[0];
        private final LinkedBlockingQueue<short[]> sound = new LinkedBlockingQueue<>();
        private volatile boolean dropped;
        private volatile Consumer<String> then;

        OpenEar(Model m) { new Thread(() -> work(m), "open-ear").start(); }

        void feed(short[] s) { sound.add(s); }
        void finish(Consumer<String> then) { this.then = then; sound.add(END); }
        void drop() { dropped = true; sound.add(END); }

        private void work(Model m) {
            Process.setThreadPriority(Process.THREAD_PRIORITY_DEFAULT + 4);
            StringBuilder all = new StringBuilder();
            try (Recognizer r = new Recognizer(m, RATE)) {
                for (short[] s; (s = sound.take()).length > 0 && !dropped;) if (r.acceptWaveForm(s, s.length)) all.append(text(r.getResult(), "text")).append(' ');
                if (!dropped) all.append(text(r.getFinalResult(), "text"));
            } catch (InterruptedException | IOException e) { all.setLength(0); }
            if (!dropped && then != null) then.accept(all.toString().trim());
        }
    }

    private static String text(String json, String key) {
        try { return new JSONObject(json).optString(key, ""); } catch (JSONException e) { return ""; }
    }
}
