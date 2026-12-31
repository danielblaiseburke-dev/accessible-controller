package app.everplay;

import android.content.Context;
import android.content.res.AssetManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.Process;
import app.everplay.core.AssistHost;
import app.everplay.core.Controls;
import app.everplay.core.Pad;
import app.everplay.core.Screen;
import com.chaquo.python.PyException;
import com.chaquo.python.PyObject;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import java.io.File;
import java.io.IOException;
import java.util.List;

/**
 * AI Assist in a running game: "assist, talk to the person on the left". The thinking is the Windows app's
 * own Python code (python/phone_assist.py); this starts it, on threads that never get in the way of the
 * button words, and hands it the sentence. It sees the picture on the screen and nothing else (core/Screen).
 */
final class Assist {
    interface Shows {
        void ear(List<String> sentences);       // listen for these now; null: for the button words again
        void line(String text, boolean stays);  // tell the player
        void log(String what, String detail);
    }

    private static final int WAIT_MS = 10_000;          // for a sentence, should everything else fail to end it

    private final Context context;
    private final String game, word;
    private final Shows shows;
    private final AssistHost host;
    private final HandlerThread thread = new HandlerThread("assist", Process.THREAD_PRIORITY_DEFAULT + 4);
    private final Handler work;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile List<String> sentences;            // null until it is ready
    private volatile String broken;
    private PyObject session;                           // on `thread` only
    private volatile int turn;                          // counts sentences and take-overs
    private volatile boolean asked;                     // the assist word was said; Python hasn't answered yet
    private volatile boolean listening;
    private volatile long jobStart;                     // when the sentence came, for the Admin page's AI agents report

    /** game: "assist" in controls.json, the folder its models are in. */
    Assist(Context c, String game, Controls controls, Screen screen, Pad pad, Shows shows) {
        context = c.getApplicationContext();
        this.game = game;
        this.word = controls.assistWord;
        this.shows = shows;
        host = new AssistHost(screen, pad, controls, this::said, shows::log);
        thread.start();
        work = new Handler(thread.getLooper());
        work.post(this::prepare);
    }

    private void prepare() {
        long began = System.nanoTime();
        try {
            File folder = files();
            if (!Python.isStarted()) Python.start(new AndroidPlatform(context));
            PyObject code = Python.getInstance().getModule("phone_assist");
            session = code.callAttr("start", host, folder.getPath(), game, word);
            sentences = List.of(code.callAttr("sentences", game, word).toString().split("\n"));
            shows.log("assist", "ready after " + (System.nanoTime() - began) / 1_000_000 + " ms, " + sentences.size() + " sentences");
        } catch (IOException | RuntimeException e) {
            broken = "AI Assist didn’t start";
            shows.log("error", "assist: " + e);
        }
    }

    /** The models, as files: Python and the model runner want paths. Copied once for each version of the app. */
    private File files() throws IOException {
        File to = new File(context.getNoBackupFilesDir(), "assist"), ready = new File(to, "ready-" + BuildConfig.VERSION_CODE);
        if (!ready.exists()) {
            String[] old = to.list();
            if (old != null) for (String n : old) if (n.startsWith("ready-")) new File(to, n).delete();
            to.mkdirs();
            Ear.unpack(context.getAssets(), "assist", to);
            ready.createNewFile();
        }
        return to;
    }

    // ---- from the player's side: none of these wait for anything ----
    /** The assist word was said. */
    void listen() {
        List<String> all = sentences;
        if (all == null) {
            shows.line(broken != null ? broken : "AI Assist is still starting", false);
            return;
        }
        host.begin(this::over);
        int mine = ++turn;
        asked = listening = true;
        shows.ear(all);
        shows.line("What should I do?", true);
        work.post(() -> { if (mine == turn) call("listen"); });
        main.postDelayed(() -> { if (mine == turn && listening) { over(); shows.line("I didn’t hear what to do", false); } }, WAIT_MS);
    }

    boolean listening() { return listening; }

    /** The guess so far: "stop" counts before the sentence is over. */
    void partial(String text) { int mine = turn; work.post(() -> { if (mine == turn) call("heard", "partial", text); }); }

    /** The sentence: as one of ours, and word for word ("" when that wasn't needed). */
    void sentence(String fixed, String free) {
        int mine = turn;
        shows.log("assist", "sentence \"" + fixed + "\" / \"" + free + "\"");
        jobStart = System.nanoTime();
        work.post(() -> { if (mine == turn) call("sentence", fixed, free); });
    }

    /** The player pressed something: the pad has let go already (core/Pad), now the rest hears of it. */
    private void over() {
        turn++;
        asked = false;
        if (listening) { listening = false; shows.ear(null); }
        work.post(() -> call("cancel"));
    }

    void close() {
        turn++;
        work.post(() -> { call("close"); if (session != null) session.close(); session = null; thread.quitSafely(); });
    }

    private void call(String what, Object... with) {
        if (session == null) return;
        try { session.callAttr(what, with); } catch (PyException e) { shows.log("error", "assist: " + e); }
    }

    // ---- from Python ----
    private void said(String state, String text) {
        shows.log("assist", state + ": " + text);
        if (jobStart != 0 && (state.equals("stopped") || state.equals("failed"))) {
            long ms = (System.nanoTime() - jobStart) / 1_000_000;
            jobStart = 0;
            try {
                // Only whether it worked and how long it took: never the sentence or the screen.
                org.json.JSONObject p = new org.json.JSONObject().put("agent", "ai_assist").put("game", game).put("ok", state.equals("stopped")).put("ms", ms);
                if (state.equals("failed")) p.put("error", text.length() > 80 ? text.substring(0, 80) : text);
                Cloud.note(context, "agent_job", p);
            } catch (org.json.JSONException ignored) { }
        }
        if (state.equals("listening")) asked = false;
        else if (asked) return;                         // about the sentence before
        else if (listening) { listening = false; shows.ear(null); }
        if (!text.isEmpty()) shows.line(text, state.equals("listening") || state.equals("working"));
    }
}
