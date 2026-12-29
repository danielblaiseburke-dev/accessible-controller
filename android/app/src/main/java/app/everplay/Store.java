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
import org.json.JSONException;
import org.json.JSONObject;

/** The player's files, all inside the app's own folder: calibration, games, saves and logs. */
final class Store {
    private final Context context;

    Store(Context c) { context = c.getApplicationContext(); }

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

    File rom(String id) { return new File(games(), id + ".gba"); }

    /** Is the game's own file here, so it can be played? */
    boolean has(String id) {
        if (!id.equals("oot")) return rom(id).exists();
        File z = zelda();
        return new File(z, "oot.otr").exists() || new File(z, "oot-mq.otr").exists() || new File(z, "OOT.z64").exists();
    }

    static void copy(InputStream in, File to) throws IOException {
        File tmp = new File(to.getPath() + ".new");
        try (OutputStream out = new FileOutputStream(tmp)) { in.transferTo(out); }
        Files.move(tmp.toPath(), to.toPath(), StandardCopyOption.REPLACE_EXISTING);
    }

    // ---- log: one line an event, to find out why something didn't work ----
    private static final SimpleDateFormat TIME = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.US);

    File logFile() { return new File(folder(new File(context.getFilesDir(), "logs")), "everplay.log"); }

    void log(String what, String detail) {
        Log.i("Everplay", what + ": " + detail);
        synchronized (TIME) {
            File f = logFile();
            if (f.length() > 3_000_000) f.renameTo(new File(f.getPath() + ".old"));
            try (OutputStream out = new FileOutputStream(f, true)) {
                out.write((TIME.format(new Date()) + " " + what + " " + detail + "\n").getBytes(StandardCharsets.UTF_8));
            } catch (IOException ignored) { }
        }
    }
}
