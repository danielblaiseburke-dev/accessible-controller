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
import app.everplay.core.Words;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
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
    }

    private static final int RATE = 16000, BLOCK = RATE * Commands.BLOCK_MS / 1000;
    private static Model model;                     // stays loaded: starting it takes about a second

    private final Context context;
    private final Hears hears;
    private volatile Thread thread;
    private volatile Set<String> words = Set.of();
    private volatile boolean fresh;

    Ear(Context c, Hears h) { context = c.getApplicationContext(); hears = h; }

    /** Listen for these words from now on. */
    void words(Collection<String> w) { words = new HashSet<>(w); fresh = true; }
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

    private static void unpack(AssetManager a, String from, File to) throws IOException {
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
        try {
            hears.status("starting");
            Model m = model(context);
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            mic = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, Math.max(min, BLOCK * 8));
            if (mic.getState() != AudioRecord.STATE_INITIALIZED) throw new IOException("the microphone is busy");
            // Takes the game's own sound out of what the microphone hears, on phones that can.
            if (AcousticEchoCanceler.isAvailable()) {
                echo = AcousticEchoCanceler.create(mic.getAudioSessionId());
                if (echo != null) echo.setEnabled(true);
            }
            mic.startRecording();
            short[] block = new short[BLOCK];
            Set<String> now = null;
            boolean said = false;
            while (thread == Thread.currentThread()) {
                if (rec == null || fresh) {
                    fresh = false;
                    now = words;
                    if (rec != null) rec.close();
                    rec = new Recognizer(m, RATE, Words.grammar(now));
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
                if (rec.acceptWaveForm(block, BLOCK)) hears.done(Words.markTalk(text(rec.getResult(), "text"), now));
                else hears.partial(Words.markTalk(text(rec.getPartialResult(), "partial"), now));
            }
        } catch (IOException | RuntimeException e) {
            hears.status("error: " + e.getMessage());
            new Store(context).log("error", "voice: " + e);
        } finally {
            if (rec != null) rec.close();
            if (echo != null) echo.release();
            if (mic != null) { try { mic.stop(); } catch (IllegalStateException ignored) { } mic.release(); }
            synchronized (this) { if (thread == Thread.currentThread()) thread = null; }
        }
    }

    private static String text(String json, String key) {
        try { return new JSONObject(json).optString(key, ""); } catch (JSONException e) { return ""; }
    }
}
