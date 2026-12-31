package app.everplay;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Outline;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.camera.view.PreviewView;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import app.everplay.core.Controls;
import app.everplay.core.Face;
import app.everplay.core.VoiceCheck;
import app.everplay.core.Words;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Everplay's home: the same pages as the Windows app (voice_helper/web, built for the phone into
 * assets/everplay by app/build.gradle), with the first-launch set-up, the Calibrate page and the
 * games. This class gives the page the camera, the microphone, the player's files and the games.
 */
public final class HomeActivity extends Activity {
    private static final int ASK = 1, PICK = 2;
    private static final String PAGE = "https://appassets.androidplatform.net/assets/everplay/index.html";

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private Store store;
    private WebView web;
    private PreviewView preview;
    private Eye eye;
    private Ear ear;
    private boolean wantEye, wantEar, resumed;
    private String picking;
    private volatile VoiceCheck check;
    private volatile VoiceCheck.Take take;
    private volatile int takeBlocks;
    private volatile boolean takeOpen;
    private volatile String once;
    private volatile boolean wantPoints;    // the set-up page draws the face from its real points           // the set-up's single word being listened for, one take at a time
    private int frameEvery;
    private Cloud cloud;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        store = new Store(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(0xFF14243F);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);                    // the page keeps its settings and the set-up's results
        web.getSettings().setTextZoom(100);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);     // the calibration beeps
        cloud = new Cloud(this, store);
        startNewRelic();
        // Pages fetched from Daniel's GCP project, when there are some for this app; the built-in ones otherwise.
        WebViewAssetLoader.Builder fb = new WebViewAssetLoader.Builder();
        java.io.File newer = cloud.pages();
        if (newer != null) fb.addPathHandler("/assets/everplay/", new WebViewAssetLoader.InternalStoragePathHandler(this, newer));
        WebViewAssetLoader files = fb.addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClientCompat() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return files.shouldInterceptRequest(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith(PAGE); }
        });
        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                store.log("page", m.messageLevel() + " " + m.message() + " " + m.lineNumber());
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Native");
        root.addView(web);
        preview = new PreviewView(this);
        preview.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);   // can have round corners
        preview.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        preview.setVisibility(View.GONE);
        preview.setClickable(false);
        preview.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        preview.setOutlineProvider(new ViewOutlineProvider() {
            // A circle: the set-up screens show the camera as a small round mirror (Daniel, 30 Dec: less clutter).
            @Override public void getOutline(View v, Outline o) { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), Math.min(v.getWidth(), v.getHeight()) / 2f); }
        });
        preview.setClipToOutline(true);
        root.addView(preview, new FrameLayout.LayoutParams(1, 1, Gravity.TOP | Gravity.LEFT));
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            var bars = in.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
            float d = getResources().getDisplayMetrics().density;
            tell("insets", obj("top", bars.top / d, "bottom", bars.bottom / d, "left", bars.left / d, "right", bars.right / d));
            return in;
        });
        eye = new Eye(this, new Eye.Sees() {
            @Override public void frame(Face.Frame f, float[] p, float light, long took) { sendFrame(f, p, light, took); }
            @Override public void status(String s) { tell("camera", obj("status", s)); }
        });
        ear = new Ear(this, new Ear.Hears() {
            @Override public void partial(String t) { hear(t, false); }
            @Override public void done(String t) { hear(t, true); }
            @Override public void level(float l) { if ((check != null || once != null) && frameEvery++ % 2 == 0) tell("level", obj("v", Math.round(l * 100) / 100.0)); }
            @Override public void status(String s) { store.log("voice", s); tell("mic", obj("status", s)); }
        });
        // The simulated phone's test asks for still pictures: its 3D is far too slow to test with.
        web.loadUrl(getIntent().getBooleanExtra("still", false) ? PAGE + "#still" : PAGE);
        // For the simulated phone's test: open a game straight away (only one whose file is in).
        String play = getIntent().getStringExtra("play");
        if (play != null) main.postDelayed(() -> start(play), 4000);
        if (Cloud.isLink(getIntent())) cloud.link(getIntent().getData(), this::cloudTell);
        else if (cloud.on()) main.postDelayed(() -> cloud.check(this::cloudTell), 3000);    // once a launch
        cloud.track("app_open", null);
    }

    @Override protected void onNewIntent(android.content.Intent i) {
        super.onNewIntent(i);
        if (Cloud.isLink(i)) cloud.link(i.getData(), this::cloudTell);
    }

    /** New Relic's agent, in a build that has its token (the Admin page's crash and error reports). */
    private void startNewRelic() {
        if (BuildConfig.NEW_RELIC_TOKEN.isEmpty()) return;
        try {
            Class<?> nr = Class.forName("com.newrelic.agent.android.NewRelic");
            Object b = nr.getMethod("withApplicationToken", String.class).invoke(null, BuildConfig.NEW_RELIC_TOKEN);
            b.getClass().getMethod("start", android.content.Context.class).invoke(b, getApplicationContext());
        } catch (ReflectiveOperationException | RuntimeException e) { store.log("error", "new relic: " + e); }
    }

    private void cloudTell(JSONObject state) { tell("cloud", state); }

    @Override protected void onResume() { super.onResume(); resumed = true; follow(); tell("resume", new JSONObject()); }
    @Override protected void onPause() { resumed = false; follow(); super.onPause(); }
    @Override protected void onDestroy() { check = null; work.shutdownNow(); web.destroy(); super.onDestroy(); }
    @Override public void onBackPressed() { tell("back", new JSONObject()); }

    /** The camera and the microphone run only while a screen that needs them is open. */
    @SuppressWarnings("deprecation")
    private void follow() {
        if (resumed && wantEye && has(Manifest.permission.CAMERA)) { eye.start(preview, getWindowManager().getDefaultDisplay().getRotation()); }
        else { eye.stop(); preview.setVisibility(View.GONE); }
        if (resumed && wantEar && has(Manifest.permission.RECORD_AUDIO)) ear.start(); else ear.stop();
    }

    @Override public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        eye.turn(getDisplayRotation());
    }

    @SuppressWarnings("deprecation")
    private int getDisplayRotation() { return getWindowManager().getDefaultDisplay().getRotation(); }

    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    /** The game's own controls with these on top, as the game will read them. */
    private JSONObject merged(String id, JSONObject c) throws JSONException {
        JSONObject g = new JSONObject(store.allGames().getJSONObject(id).toString());
        for (String k : Store.OWN) if (c.has(k)) g.put(k, c.get(k));
        return g;
    }

    private static JSONObject obj(Object... kv) {
        JSONObject o = new JSONObject();
        try { for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); } catch (JSONException e) { throw new IllegalArgumentException(e); }
        return o;
    }

    private void tell(String what, JSONObject data) {
        String js = "window.everplay && window.everplay.on(" + JSONObject.quote(what) + "," + data + ")";
        main.post(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); });
    }

    private void sendFrame(Face.Frame f, float[] p, float light, long took) {
        if (f == null) { tell("frame", obj("none", true, "light", Math.round(light))); return; }
        try {
            JSONObject o = obj("t", f.t, "yaw", f.yaw, "pitch", f.pitch, "roll", f.roll, "light", Math.round(light), "ms", took);
            JSONObject v = new JSONObject();
            f.values.forEach((k, x) -> { try { v.put(k, Math.round(x * 10000) / 10000.0); } catch (JSONException ignored) { } });
            o.put("values", v);
            float x0 = 1, y0 = 1, x1 = 0, y1 = 0;
            for (int i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
            o.put("box", obj("x", x0, "y", y0, "w", Math.max(0, x1 - x0), "h", Math.max(0, y1 - y0)));
            if (wantPoints) {
                // The face mesh's own 468 points, so the page's scanner takes the player's real face.
                StringBuilder b = new StringBuilder("[");
                int n = Math.min(p.length, 468 * 3);
                for (int i = 0; i < n; i++) { if (i > 0) b.append(','); b.append(Math.round(p[i] * 10000) / 10000f); }
                o.put("pts", new JSONArray(b.append(']').toString()));
                o.put("aspect", eye.aspect());
            }
            tell("frame", o);
        } catch (JSONException ignored) { }
    }

    // ---- voice: steering these screens, and voice calibration ----
    private void hear(String text, boolean done) {
        String w1 = once;
        if (w1 != null) { hearOnce(w1, text, done); return; }
        VoiceCheck c = check;
        if (c == null) { if (done && !text.isEmpty()) tell("heard", obj("text", text)); return; }
        VoiceCheck.Take t = take;
        if (t == null || !takeOpen) return;
        String said = text.replace(Words.TALK, "").replace(Words.UNKNOWN, "").trim();
        boolean late = ++takeBlocks > 120;                      // six seconds without a word
        if (!done && !late) { t.partial(text); return; }
        if (said.isEmpty() && !late) return;
        t.done(said);
        takeOpen = false;
        String word = c.word();
        boolean ok = c.add(t);
        store.log("voicecheck", word + " heard '" + t.heard + "' " + ok);
        tell("take", obj("word", word, "heard", t.heard, "ok", ok));
        boolean same = c.word().equals(word);
        main.postDelayed(() -> ask(c, !same), same ? 500 : 900);
    }

    /** One take of one word for the set-up page: what was heard, and whether it was the word. */
    private void hearOnce(String word, String text, boolean done) {
        VoiceCheck.Take t = take;
        if (t == null || !takeOpen) return;
        String said = text.replace(Words.TALK, "").replace(Words.UNKNOWN, "").trim();
        boolean late = ++takeBlocks > 120;                      // six seconds without a word
        if (!done && !late) { t.partial(text); return; }
        if (said.isEmpty() && !late) return;
        t.done(said);
        takeOpen = false;
        once = null;
        VoiceCheck one = new VoiceCheck(List.of(word));         // measures how long the wrong first guesses last
        boolean ok = one.add(t);
        int confirm = one.result().optInt("confirmMs", 200);
        store.log("voicetake", word + " heard '" + t.heard + "' " + ok);
        tell("voiceTake", obj("word", word, "heard", t.heard, "ok", ok, "confirmMs", confirm, "talk", said.isEmpty() && (text.contains(Words.TALK) || text.contains(Words.UNKNOWN))));
    }

    private void ask(VoiceCheck c, boolean isNew) {
        if (check != c) return;
        if (c.finished()) {
            check = null;
            JSONObject r = c.result();
            JSONObject p = store.profile();
            try { p.put("voice", r); } catch (JSONException ignored) { }
            store.saveProfile(p);
            store.log("voicecheck", "result " + r);
            tell("voiceDone", r);
            return;
        }
        String f = c.standsFor();
        tell("say", obj("word", c.word(), "for", f == null ? "" : f, "take", c.takeNumber(), "of", VoiceCheck.TAKES, "at", c.index(), "size", c.size(), "ready", !isNew));
        main.postDelayed(() -> {
            if (check != c) return;
            take = new VoiceCheck.Take();
            takeBlocks = 0;
            ear.forget();
            takeOpen = true;
            if (isNew) tell("say", obj("word", c.word(), "for", f == null ? "" : f, "take", c.takeNumber(), "of", VoiceCheck.TAKES, "at", c.index(), "size", c.size(), "ready", true));
        }, isNew ? 1500 : 200);
    }

    // ---- games ----
    private void start(String id) {
        if (store.switchGames().has(id)) { startActivity(new Intent(this, SwitchActivity.class).putExtra("game", id)); return; }
        if (!store.has(id)) return;
        if (!id.equals("oot")) { startActivity(new Intent(this, GbaActivity.class).putExtra("game", id)); return; }
        tell("busy", obj("text", "Getting Ocarina of Time ready…"));
        work.execute(() -> {
            try {
                ZeldaActivity.prepare(this, store);
                main.post(() -> startActivity(new Intent(this, ZeldaActivity.class)));
            } catch (IOException e) {
                store.log("error", "zelda: " + e);
                tell("problem", obj("text", "Ocarina of Time couldn’t be set up: " + e.getMessage()));
            }
            tell("busy", obj("text", ""));
        });
    }

    /** The player's own game file, copied into the app. Checked first, so a wrong file is told at once. */
    private void add(String id, Uri uri) {
        tell("busy", obj("text", "Copying your game…"));
        work.execute(() -> {
            String problem = null;
            File tmp = new File(store.games(), "incoming");
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in == null) throw new IOException("the file can't be opened");
                Store.copy(in, tmp);
                byte[] head = new byte[0xC0];
                try (InputStream t = new FileInputStream(tmp)) { t.readNBytes(head, 0, head.length); }
                boolean save = id.endsWith(":save");
                String game = save ? id.substring(0, id.length() - 5) : id;
                if (save) {
                    // Checked on the usual sizes of a Game Boy Advance save, with a clock's few extra bytes.
                    long n = tmp.length();
                    if (n < 512 || n > 131072 + 64) problem = "That isn’t a Game Boy Advance save file.";
                    else {
                        File to = new File(store.saves(), game + ".sav");
                        if (to.exists()) { try (InputStream t = new FileInputStream(to)) { Store.copy(t, new File(to.getPath() + ".before")); } }
                        try (InputStream t = new FileInputStream(tmp)) { Store.copy(t, to); }
                        File place = new File(store.saves(), game + ".place");
                        if (place.exists()) place.renameTo(new File(place.getPath() + ".before"));
                    }
                } else if (id.equals("oot")) {
                    // The versions Ship of Harkinian can read, from its own list.
                    File ready = new File(store.zelda(), "incoming");
                    String sha;
                    try (InputStream t = new FileInputStream(tmp); java.io.OutputStream o = new java.io.BufferedOutputStream(new java.io.FileOutputStream(ready))) { sha = app.everplay.core.N64File.copy(t, o); }
                    String version = null;
                    try (InputStream l = getAssets().open("zelda/supportedHashes.json")) {
                        JSONArray known = new JSONArray(new String(l.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8));
                        for (int i = 0; i < known.length(); i++) if (known.getJSONObject(i).getString("sha1").equals(sha)) version = known.getJSONObject(i).getString("name");
                    }
                    store.log("add", "zelda " + sha + " " + version);
                    if (head[0] == 'P' && head[1] == 'K') problem = "That file is zipped. Unzip it first.";
                    else if (sha == null) problem = "That isn’t a Nintendo 64 game file.";
                    else if (version == null) problem = "This isn’t a version of Ocarina of Time that Ship of Harkinian can read. It needs an unchanged Nintendo 64 or GameCube version.";
                    else if (!ready.renameTo(new File(store.zelda(), "OOT.z64"))) problem = "The file couldn’t be kept.";
                    ready.delete();
                } else {
                    String code = new String(head, 0xAC, 4, java.nio.charset.StandardCharsets.US_ASCII);
                    List<String> fits = new ArrayList<>();
                    JSONArray a = store.allGames().getJSONObject(id).getJSONArray("codes");
                    for (int i = 0; i < a.length(); i++) fits.add(a.getString(i));
                    if (head[0] == 'P' && head[1] == 'K') problem = "That file is zipped. Unzip it first.";
                    else if ((head[0xB2] & 255) != 0x96) problem = "That isn’t a Game Boy Advance game file.";
                    else if (!fits.contains(code)) problem = "That’s a different game (" + code.replaceAll("[^A-Z0-9]", "?") + ").";
                    else try (InputStream t = new FileInputStream(tmp)) { Store.copy(t, store.rom(id)); }
                }
            } catch (IOException | JSONException | SecurityException e) { problem = "The file couldn’t be copied: " + e.getMessage(); }
            tmp.delete();
            store.log("add", id + (problem == null ? " ok" : " " + problem));
            tell("busy", obj("text", ""));
            tell(problem == null ? "added" : "problem", obj("id", id, "text", problem == null ? "" : problem));
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK && result == RESULT_OK && data != null && data.getData() != null && picking != null) add(picking, data.getData());
        picking = null;
    }

    @Override public void onRequestPermissionsResult(int request, String[] p, int[] granted) {
        super.onRequestPermissionsResult(request, p, granted);
        follow();
        tell("allowed", obj("camera", has(Manifest.permission.CAMERA), "mic", has(Manifest.permission.RECORD_AUDIO)));
    }

    /** What the page can ask for. Called on the page's own thread. */
    private final class Bridge {
        @JavascriptInterface public String state() {
            JSONObject games = store.allGames(), have = new JSONObject();
            try { for (String id : (Iterable<String>) games::keys) have.put(id, store.has(id)); } catch (JSONException ignored) { }
            return obj("profile", store.profile(), "games", games, "have", have, "version", BuildConfig.VERSION_NAME,
                "camera", has(Manifest.permission.CAMERA), "mic", has(Manifest.permission.RECORD_AUDIO)).toString();
        }
        @JavascriptInterface public void save(String profile) {
            try { store.saveProfile(new JSONObject(profile)); } catch (JSONException e) { store.log("error", "profile: " + e); }
        }
        /** A game's controls from the Controls page: its words, face moves, combos and every-button words. */
        @JavascriptInterface public void saveControls(String id, String controls) {
            try {
                if (!store.allGames().has(id)) return;
                JSONObject c = new JSONObject(controls);
                app.everplay.core.Controls.of(merged(id, c), null);      // refused here if it names a button the game can't press
                store.saveControls(id, c);
            } catch (JSONException | IllegalArgumentException e) { store.log("error", "controls for " + id + ": " + e); }
        }
        // Updates from the GCP project (Daniel, 31 Dec): on only when the build carries its settings.
        @JavascriptInterface public String cloudState() { return cloud.state().toString(); }
        @JavascriptInterface public void cloudSignUp(String first, String last, String email) { if (cloud.on()) cloud.signUp(first, last, email, HomeActivity.this::cloudTell); }
        @JavascriptInterface public void cloudSaveName(String first, String last) { if (cloud.on()) cloud.saveName(first, last, HomeActivity.this::cloudTell); }
        @JavascriptInterface public void cloudChangeEmail(String email) { if (cloud.on()) cloud.changeEmail(email, HomeActivity.this::cloudTell); }
        @JavascriptInterface public void cloudAdmin(String part) { if (cloud.on()) cloud.admin(part, HomeActivity.this::cloudTell, d -> tell("admin", d)); }
        @JavascriptInterface public void cloudInvite(String email, String first) { if (cloud.on()) cloud.invite(email, first, HomeActivity.this::cloudTell, d -> tell("admin", d)); }
        @JavascriptInterface public void track(String event, String props) {
            JSONObject o = null;
            try { o = props == null || props.isEmpty() ? null : new JSONObject(props); } catch (org.json.JSONException ignored) { }
            cloud.track(event, o);
        }
        @JavascriptInterface public void share(String text) {
            main.post(() -> startActivity(android.content.Intent.createChooser(new android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT, text), "Share the invite")));
        }
        @JavascriptInterface public void cloudGoogle() { if (cloud.on()) cloud.google(HomeActivity.this::cloudTell); }
        @JavascriptInterface public void cloudName(String first, String last) { if (cloud.on()) cloud.name(first, last, HomeActivity.this::cloudTell); }
        @JavascriptInterface public void cloudCheck() { if (cloud.on()) cloud.check(HomeActivity.this::cloudTell); }
        @JavascriptInterface public void cloudSignOut() { if (cloud.on()) cloud.signOut(HomeActivity.this::cloudTell); }
        @JavascriptInterface public void cloudAllowInstalls() { main.post(cloud::allowInstalls); }
        @JavascriptInterface public void reload() { main.post(() -> recreate()); }
        @JavascriptInterface public void allow() {
            main.post(() -> requestPermissions(new String[] {Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO}, ASK));
        }
        @JavascriptInterface public void settings() {
            main.post(() -> startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
        }
        /** Shows the camera in this part of the page (page units), or stops it when w is 0. */
        @JavascriptInterface public void camera(float x, float y, float w, float h) {
            main.post(() -> {
                float d = web.getScale();
                wantEye = w > 0;
                if (wantEye) {
                    FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(Math.round(w * d), Math.round(h * d), Gravity.TOP | Gravity.LEFT);
                    p.leftMargin = Math.round(x * d);
                    p.topMargin = Math.round(y * d);
                    preview.setLayoutParams(p);
                    preview.setVisibility(View.VISIBLE);
                }
                follow();
            });
        }
        @JavascriptInterface public void listen(String words) {
            main.post(() -> {
                try {
                    JSONArray a = new JSONArray(words);
                    List<String> w = new ArrayList<>();
                    for (int i = 0; i < a.length(); i++) w.add(a.getString(i));
                    check = null;
                    once = null;
                    takeOpen = false;
                    wantEar = !w.isEmpty();
                    if (wantEar) ear.words(w);
                    follow();
                } catch (JSONException e) { store.log("error", "listen: " + e); }
            });
        }
        /** Voice calibration. The words come back one by one as "say" and "take". */
        @JavascriptInterface public void voiceCheck(String words) {
            main.post(() -> {
                try {
                    JSONArray a = new JSONArray(words);
                    List<String> w = new ArrayList<>();
                    for (int i = 0; i < a.length(); i++) w.add(a.getString(i));
                    // Listens for every word a game can use, as when playing, or the test would be too easy.
                    Set<String> all = new LinkedHashSet<>(w);
                    JSONObject games = store.allGames();
                    for (String id : (Iterable<String>) games::keys) all.addAll(Controls.of(games.getJSONObject(id), null).vocabulary());
                    all.addAll(VoiceCheck.alternatives());
                    ear.words(all);
                    wantEar = true;
                    check = new VoiceCheck(w);
                    follow();
                    ask(check, true);
                } catch (JSONException e) { store.log("error", "voice check: " + e); }
            });
        }
        /** One take of one word (the set-up page asks for each word itself). The answer comes as "voiceTake". */
        @JavascriptInterface public void voiceTake(String word, String words) {
            main.post(() -> {
                try {
                    JSONArray a = new JSONArray(words);
                    // Listens for every word a game can use, as when playing, or the test would be too easy.
                    Set<String> all = new LinkedHashSet<>();
                    for (int i = 0; i < a.length(); i++) all.add(a.getString(i));
                    all.add(word);
                    JSONObject games = store.allGames();
                    for (String id : (Iterable<String>) games::keys) all.addAll(Controls.of(games.getJSONObject(id), null).vocabulary());
                    check = null;
                    ear.words(all);
                    wantEar = true;
                    follow();
                    take = new VoiceCheck.Take();
                    takeBlocks = 0;
                    ear.forget();
                    once = word;
                    takeOpen = true;
                } catch (JSONException e) { store.log("error", "voice take: " + e); }
            });
        }
        /** Sends the face's points with each picture, while the set-up page draws them. */
        @JavascriptInterface public void points(boolean on) { wantPoints = on; }
        @JavascriptInterface public void play(String id) {
            try { cloud.track("game_start", new JSONObject().put("game", id)); } catch (org.json.JSONException ignored) { }
            main.post(() -> start(id));
        }
        @JavascriptInterface public void pick(String id) {
            main.post(() -> {
                picking = id;
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK);
            });
        }
        @JavascriptInterface public void log(String what, String detail) { store.log(what, detail); }
        @JavascriptInterface public void sendLog() {
            main.post(() -> {
                store.finishLog();
                Uri u = androidx.core.content.FileProvider.getUriForFile(HomeActivity.this, getPackageName() + ".files", store.logFile());
                startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_STREAM, u)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Send the log"));
            });
        }
        @JavascriptInterface public void close() { main.post(HomeActivity.this::finish); }
    }
}
