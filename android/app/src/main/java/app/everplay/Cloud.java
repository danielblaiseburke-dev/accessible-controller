package app.everplay;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import app.everplay.core.Updates;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * New versions arrive inside the app (Daniel, 31 Dec), from his own Google Cloud project:
 * - the pages (set-up, Calibrate, Controls, home, settings) as a zip, used from the next launch;
 * - the app itself, installed through Android's installer. The first update asks for a tap; after that,
 *   Android 12 and later let the app update itself without one, because it then installed itself.
 * Off unless the build carries assets/cloud.json. Only the updates server is ever contacted, and only
 * to sign in and to check for and fetch new versions: voice, camera and games still never leave the phone.
 */
final class Cloud {
    interface Tell { void tell(JSONObject state); }

    private final Context c;
    private final Store store;
    private final SharedPreferences p;
    private final Updates updates;
    private final int installed = BuildConfig.VERSION_CODE;
    private String message = "";
    private boolean busy, pagesReady;
    private Updates.Sso sso;      // a Google sign-in under way in the browser

    Cloud(Context c, Store store) {
        this.c = c.getApplicationContext();
        this.store = store;
        p = c.getSharedPreferences("everplay.cloud", Context.MODE_PRIVATE);
        Updates.Settings s = null;
        try (InputStream in = c.getAssets().open("cloud.json")) { s = Updates.Settings.of(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
        catch (IOException ignored) { }
        updates = s == null ? null : new Updates(s, new Net());
    }

    boolean on() { return updates != null; }

    synchronized JSONObject state() {
        JSONObject o = new JSONObject();
        try {
            o.put("on", on()).put("signedIn", p.getString("refresh", null) != null).put("email", p.getString("email", ""))
                .put("sent", p.getBoolean("sent", false)).put("app", installed).put("pages", p.getString("pages", ""))
                .put("checked", p.getLong("checked", 0)).put("busy", busy).put("pagesReady", pagesReady).put("message", message)
                .put("installsAllowed", c.getPackageManager().canRequestPackageInstalls())
                .put("first", p.getString("first", "")).put("last", p.getString("last", ""))
                .put("needName", p.getBoolean("needName", false)).put("role", p.getString("role", "user"))
                .put("newEmail", p.getString("newEmail", "")).put("providers", new org.json.JSONArray(on() ? updates.providers() : java.util.List.of()));
        } catch (JSONException ignored) { }
        return o;
    }

    /** The folder of downloaded pages to show instead of the built-in ones, or null. */
    File pages() {
        String v = p.getString("pages", null);
        if (v == null || p.getInt("pagesMinApp", Integer.MAX_VALUE) > installed) return null;
        File d = new File(c.getFilesDir(), "pages/" + v);
        return new File(d, "everplay/index.html").isFile() ? new File(d, "everplay") : null;
    }

    /** Signing up or in by email (Daniel, 31 Dec: "First, Last, email"). The names are kept until the link comes back. */
    void signUp(String first, String last, String email, Tell t) {
        run(t, () -> {
            String[] n = Updates.names(first, last);
            updates.sendLink(email);
            p.edit().putString("email", email.trim()).putString("first", n[0]).putString("last", n[1]).putBoolean("sent", true).apply();
            say("A sign-in link is on its way to " + email.trim() + ". Open it on this phone.");
        });
    }

    /** The emailed link came back through the updates server's /signin page: everplay://signin?oobCode=… */
    void finish(Uri link, Tell t) {
        String code = link.getQueryParameter("oobCode"), email = p.getString("email", "");
        if (code == null || email.isEmpty()) { say("This sign-in link isn't for this phone. Ask for a new one here."); t.tell(state()); return; }
        run(t, () -> {
            String refresh = updates.signIn(email, code);
            p.edit().putString("refresh", refresh).putBoolean("sent", false).apply();
            store.log("cloud", "signed in by email");
            keepName(p.getString("first", ""), p.getString("last", ""));
        });
    }

    /** Sign-in with Google (Daniel, 31 Dec: "Including Google SSO"): Google's own page opens in the browser. */
    void google(Tell t) {
        run(t, () -> {
            sso = updates.startSso("google.com");
            p.edit().putString("ssoSession", sso.sessionId()).apply();       // the app may be closed while the browser is open
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(sso.authUri())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
            say("");
        });
    }

    /** Google's answer came back through the updates server's /sso page: everplay://sso?… */
    void finishGoogle(Uri link, Tell t) {
        String session = p.getString("ssoSession", null);
        if (sso == null && session != null) sso = new Updates.Sso("google.com", "", session);
        String q = link.getEncodedQuery();
        run(t, () -> {
            Updates.Signed in = updates.finishSso(sso, q);
            sso = null;
            p.edit().remove("ssoSession").putString("refresh", in.refresh()).putString("email", in.email())
                .putString("first", in.first()).putString("last", in.last()).putBoolean("sent", false).apply();
            store.log("cloud", "signed in with Google");
            keepName(in.first(), in.last());
        });
    }

    /** First and last name, asked for when Google didn't give both (Daniel: "We should always have this basic User info"). */
    void name(String first, String last, Tell t) {
        run(t, () -> keepName(first, last));
    }

    private void keepName(String first, String last) throws IOException {
        if (first.isBlank() || last.isBlank()) { p.edit().putBoolean("needName", true).apply(); say(""); return; }
        updates.saveProfile(p.getString("refresh", ""), first, last);
        String[] n = Updates.names(first, last);
        p.edit().putString("first", n[0]).putString("last", n[1]).putBoolean("needName", false).apply();
        me();
        say("Signed in. Welcome, " + n[0] + ".");
        try { look(); } catch (IOException e) { say(e.getMessage()); }
    }

    /** The account as the server keeps it: names, the email Firebase has checked, and the role. */
    private void me() {
        try {
            JSONObject m = updates.me(p.getString("refresh", ""));
            SharedPreferences.Editor e = p.edit().putString("role", "admin".equals(m.optString("role")) ? "admin" : "user");
            String email = m.optString("email");
            if (!email.isEmpty()) { e.putString("email", email); if (email.equalsIgnoreCase(p.getString("newEmail", ""))) e.remove("newEmail"); }
            if (!m.optString("first").isEmpty()) e.putString("first", m.optString("first")).putString("last", m.optString("last"));
            e.apply();
        } catch (IOException ignored) { }      // the role stays as it was; the server checks it on every Admin call anyway
    }

    /** Your account in Settings: first and last name, saved at once (Daniel, 31 Dec: "editable variables"). */
    void saveName(String first, String last, Tell t) {
        run(t, () -> {
            String[] n = Updates.names(first, last);
            updates.saveProfile(p.getString("refresh", ""), n[0], n[1]);
            p.edit().putString("first", n[0]).putString("last", n[1]).apply();
            say("Saved.");
        });
    }

    /** A new email: Firebase sends a check to it, and the email changes only once that is opened. */
    void changeEmail(String email, Tell t) {
        run(t, () -> {
            updates.changeEmail(p.getString("refresh", ""), email);
            p.edit().putString("newEmail", email.trim()).apply();
            say("Open the link we sent to " + email.trim() + ". Then sign in again with it.");
        });
    }

    /** Admin only: one part of the Admin page, answered as tell("admin"). */
    void admin(String part, Tell t, Tell answer) {
        run(t, () -> {
            JSONObject data = updates.admin(p.getString("refresh", ""), part);
            answer.tell(wrap(part, data));
        });
    }

    void invite(String email, String first, Tell t, Tell answer) {
        run(t, () -> answer.tell(wrap("invite", updates.invite(p.getString("refresh", ""), email, first))));
    }

    private static JSONObject wrap(String part, JSONObject data) {
        JSONObject o = new JSONObject();
        try { o.put("part", part).put("data", data); } catch (JSONException ignored) { }
        return o;
    }

    /**
     * How the app is used, for the Admin page: event names with a screen, game or agent name, never anything
     * heard or seen (Daniel, 31 Dec: "General User Analytics in App Behavior", "AI agents: jobs run, success rates").
     * Kept on the phone and sent with the next check, at most 200 waiting.
     */
    synchronized void track(String event, JSONObject props) {
        if (!on() || !event.matches("[a-z_]{2,40}")) return;
        try {
            org.json.JSONArray q = new org.json.JSONArray(p.getString("events", "[]"));
            JSONObject e = new JSONObject().put("event", event).put("timestamp", java.time.Instant.now().toString())
                .put("properties", props == null ? new JSONObject() : props);
            e.getJSONObject("properties").put("app_version", installed);
            q.put(e);
            while (q.length() > 200) q.remove(0);
            p.edit().putString("events", q.toString()).apply();
        } catch (JSONException ignored) { }
    }

    /** From anywhere in the app (a game, AI Assist): the same queue, sent with the next check. */
    static void note(Context c, String event, JSONObject props) { new Cloud(c, new Store(c)).track(event, props); }

    private void sendEvents() {
        String refresh = p.getString("refresh", null);
        String queued;
        synchronized (this) { queued = p.getString("events", "[]"); }
        if (refresh == null || queued.equals("[]")) return;
        try {
            org.json.JSONArray q = new org.json.JSONArray(queued);
            updates.track(Updates.uid(updates.idToken(refresh)), q);
            synchronized (this) {
                org.json.JSONArray now = new org.json.JSONArray(p.getString("events", "[]")), left = new org.json.JSONArray();
                for (int i = q.length(); i < now.length(); i++) left.put(now.get(i));
                p.edit().putString("events", left.toString()).apply();
            }
        } catch (IOException | JSONException ignored) { }      // tried again with the next check
    }

    void signOut(Tell t) { p.edit().remove("refresh").remove("sent").remove("needName").remove("role").apply(); say("Signed out."); t.tell(state()); }

    void check(Tell t) {
        if (p.getString("refresh", null) == null) return;
        run(t, this::look);
    }

    private void look() throws IOException {
        sendEvents();
        me();
        Updates.Offer o;
        try { o = updates.latest(p.getString("refresh", "")); }
        catch (Updates.NeedProfile e) { p.edit().putBoolean("needName", true).apply(); say(""); return; }
        p.edit().putLong("checked", System.currentTimeMillis()).apply();
        Updates.Part pages = Updates.newPages(o, p.getString("pages", ""), installed);
        if (pages != null) {
            File zip = fetch(pages.url(), pages.sha256(), "pages.zip");
            File to = new File(c.getFilesDir(), "pages/" + pages.version());
            unzip(zip, to);
            zip.delete();
            String old = p.getString("pages", null);
            p.edit().putString("pages", pages.version()).putInt("pagesMinApp", pages.minApp()).apply();
            if (old != null && !old.equals(pages.version())) delete(new File(c.getFilesDir(), "pages/" + old));
            pagesReady = true;
            store.log("cloud", "pages " + pages.version());
        }
        Updates.Part app = Updates.newerApp(o, installed);
        if (app != null) {
            if (!c.getPackageManager().canRequestPackageInstalls()) { say("Version " + app.number() + " is ready. Allow Everplay to install updates, then check again."); return; }
            File apk = fetch(app.url(), app.sha256(), "update.apk");
            install(apk);
            say("Installing version " + app.number() + "…");
            store.log("cloud", "installing " + app.number());
        } else say(pagesReady ? "New pages are ready." : "Everplay is up to date.");
    }

    /** Asks Android for the permission to install updates (a switch in its settings). */
    void allowInstalls() {
        c.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    private void install(File apk) throws IOException {
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(c.getPackageName());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(sp);
        try (PackageInstaller.Session s = pi.openSession(id)) {
            try (OutputStream out = s.openWrite("everplay.apk", 0, apk.length()); InputStream in = new FileInputStream(apk)) {
                in.transferTo(out);
                s.fsync(out);
            }
            Intent done = new Intent(c, Installed.class);
            PendingIntent pend = PendingIntent.getBroadcast(c, id, done, PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            s.commit(pend.getIntentSender());
        }
    }

    /** Android's answer to an install: asks the player to confirm when it must (the first update). */
    public static final class Installed extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
                if (confirm != null) c.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } else if (status != PackageInstaller.STATUS_SUCCESS) {
                new Store(c).log("cloud", "install failed: " + status + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            }
        }
    }

    private File fetch(String url, String sha, String name) throws IOException {
        File f = new File(c.getCacheDir(), name);
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(60000);
        try (InputStream in = new BufferedInputStream(h.getInputStream()); OutputStream out = new FileOutputStream(f)) { in.transferTo(out); }
        finally { h.disconnect(); }
        try (InputStream in = new FileInputStream(f)) {
            if (!Updates.matches(in, sha)) { f.delete(); throw new IOException("The download was damaged. Check again later."); }
        }
        return f;
    }

    private static void unzip(File zip, File to) throws IOException {
        delete(to);
        String root = to.getCanonicalPath() + File.separator;
        try (ZipInputStream z = new ZipInputStream(new FileInputStream(zip))) {
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
                File f = new File(to, e.getName());
                if (!f.getCanonicalPath().startsWith(root)) throw new IOException("bad pages file");   // nothing outside the folder
                if (e.isDirectory()) { f.mkdirs(); continue; }
                f.getParentFile().mkdirs();
                try (OutputStream out = new FileOutputStream(f)) { z.transferTo(out); }
            }
        }
    }

    private static void delete(File f) {
        File[] in = f.listFiles();
        if (in != null) for (File x : in) delete(x);
        f.delete();
    }

    private interface Job { void run() throws IOException; }

    private void run(Tell t, Job j) {
        synchronized (this) { if (busy) return; busy = true; }
        t.tell(state());
        new Thread(() -> {
            try { j.run(); }
            catch (IOException | RuntimeException e) {
                String m = e.getMessage() == null ? "Couldn't reach the updates server." : e.getMessage();
                if (m.startsWith("Signed out")) p.edit().remove("refresh").remove("needName").apply();      // e.g. after the email changed: sign in again
                say(m); store.log("cloud", "error " + e);
            }
            finally { synchronized (Cloud.this) { busy = false; } t.tell(state()); }
        }, "cloud").start();
    }

    private synchronized void say(String s) { message = s; }

    /** Plain web calls; nothing else in the app talks to the internet. */
    private static final class Net implements Updates.Web {
        @Override public String post(String url, String body) throws IOException {
            HttpURLConnection h = open(url);
            h.setRequestMethod("POST");
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", body.startsWith("grant_type") ? "application/x-www-form-urlencoded" : "application/json");
            try (OutputStream out = h.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
            return read(h);
        }
        @Override public String post(String url, String body, String bearer) throws IOException {
            HttpURLConnection h = open(url);
            h.setRequestMethod("POST");
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty("Authorization", "Bearer " + bearer);
            try (OutputStream out = h.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
            return read(h);
        }
        @Override public String get(String url, String bearer) throws IOException {
            HttpURLConnection h = open(url);
            h.setRequestProperty("Authorization", "Bearer " + bearer);
            return read(h);
        }
        private static HttpURLConnection open(String url) throws IOException {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(15000);
            h.setReadTimeout(20000);
            return h;
        }
        private static String read(HttpURLConnection h) throws IOException {
            try {
                int code = h.getResponseCode();
                InputStream in = code < 400 ? h.getInputStream() : h.getErrorStream();
                String s = in == null ? "" : new String(in.readAllBytes(), StandardCharsets.UTF_8);
                if (code == 401) throw new IOException("Signed out: sign in again.");
                if (code == 409 || code == 403) return s;                  // the server needs a name, or the email isn't on the list yet
                if (code == 404) return "{}";                              // nothing published yet
                if (code >= 400) throw new IOException("The updates server said no (" + code + ").");
                return s;
            } finally { h.disconnect(); }
        }
    }

    static boolean isLink(Intent i) {
        Uri d = i == null ? null : i.getData();
        return d != null && "everplay".equals(d.getScheme()) && ("signin".equals(d.getHost()) || "sso".equals(d.getHost()));
    }

    void link(Uri d, Tell t) { if ("sso".equals(d.getHost())) finishGoogle(d, t); else finish(d, t); }
}
