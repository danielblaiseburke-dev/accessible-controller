package app.everplay;

import android.content.Context;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.json.JSONException;
import org.json.JSONObject;

/** The player's files, all inside the app's own folder: calibration, games, saves and logs. */
final class Store {
    private final Context context;
    private final File logFile;

    Store(Context c) { context = c.getApplicationContext(); logFile = logFile(); }

    static File folder(File f) { f.mkdirs(); return f; }
    File games() { return folder(new File(context.getFilesDir(), "games")); }
    File saves() { return folder(new File(context.getFilesDir(), "saves")); }
    /** Where Ship of Harkinian keeps everything: its own game data, settings and saves. */
    File zelda() { return folder(context.getExternalFilesDir(null)); }

    JSONObject profile() { return read(new File(context.getFilesDir(), "player.json")); }

    synchronized void saveProfile(JSONObject p) {
        File f = new File(context.getFilesDir(), "player.json"), tmp = new File(f.getPath() + ".new");
        try {
            Files.write(tmp.toPath(), p.toString().getBytes(StandardCharsets.UTF_8));
            Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) { log("error", "profile not saved: " + e); }
    }

    private JSONObject read(File f) {
        try { return new JSONObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8)); }
        catch (IOException | JSONException e) { return new JSONObject(); }
    }

    JSONObject allGames() {
        try (InputStream in = context.getAssets().open("controls.json")) {
            return new JSONObject(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException e) { throw new IllegalStateException(e); }
    }

    /** Games on the Switch, played through the dongle. Apart from the others, so the pages' game lists stay as they are. */
    JSONObject switchGames() {
        try (InputStream in = context.getAssets().open("switch_games.json")) {
            return new JSONObject(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException e) { throw new IllegalStateException(e); }
    }

    /** One game's controls, wherever it runs. */
    JSONObject game(String id) {
        JSONObject g = allGames().optJSONObject(id);
        return g != null ? g : switchGames().optJSONObject(id);
    }

    File rom(String id) { return new File(games(), id + ".gba"); }

    /** Is the game's own file here, so it can be played? */
    boolean has(String id) {
        if (!id.equals("oot")) return rom(id).exists();
        File z = zelda();
        return new File(z, "oot.o2r").exists() || new File(z, "oot-mq.o2r").exists() || new File(z, "OOT.z64").exists();
    }

    static void copy(InputStream in, File to) throws IOException {
        File tmp = new File(to.getPath() + ".new");
        try (OutputStream out = new FileOutputStream(tmp)) { in.transferTo(out); }
        Files.move(tmp.toPath(), to.toPath(), StandardCopyOption.REPLACE_EXISTING);
    }

    // ---- log: one line an event, to find out why something didn't work ----
    private static final SimpleDateFormat TIME = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.US);

    File logFile() { return new File(folder(new File(context.getFilesDir(), "logs")), "everplay.log"); }

    // Written by a thread of its own, so a spoken word or a button never waits for the phone's storage.
    private record Line(File to, long at, String what, String detail, CountDownLatch written) { }
    private static final LinkedBlockingQueue<Line> LINES = new LinkedBlockingQueue<>();
    static {
        Thread t = new Thread(Store::write, "log");
        t.setDaemon(true);
        t.start();
    }

    void log(String what, String detail) { LINES.add(new Line(logFile, System.currentTimeMillis(), what, detail, null)); }

    /** Waits until everything logged so far is in the file. */
    void finishLog() {
        CountDownLatch done = new CountDownLatch(1);
        LINES.add(new Line(logFile, 0, "", "", done));
        try { done.await(1, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    private static void write() {
        while (true) {
            Line l;
            try { l = LINES.take(); } catch (InterruptedException e) { return; }
            if (l.to.length() > 3_000_000) l.to.renameTo(new File(l.to.getPath() + ".old"));
            try (OutputStream out = new FileOutputStream(l.to, true)) {
                for (; l != null; l = LINES.poll()) {
                    if (l.written != null) { l.written.countDown(); continue; }
                    Log.i("Everplay", l.what + ": " + l.detail);
                    out.write((TIME.format(new Date(l.at)) + " " + l.what + " " + l.detail + "\n").getBytes(StandardCharsets.UTF_8));
                }
            } catch (IOException ignored) { if (l != null && l.written != null) l.written.countDown(); }
        }
    }
}
