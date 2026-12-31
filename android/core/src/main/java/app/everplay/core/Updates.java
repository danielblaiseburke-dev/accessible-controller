package app.everplay.core;

import java.io.IOException;
import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * New versions without downloading the app by hand (Daniel, 31 Dec): sign-in by emailed link (Firebase),
 * then the updates server's answer says whether a newer app or newer pages are waiting.
 * The phone keeps only Firebase's refresh token; the server checks every request and signs one-file links.
 * Off until the app carries the project's settings (assets/cloud.json, written at build time from a secret).
 */
public final class Updates {
    /** The few web calls this needs, so a test can answer them. */
    public interface Web {
        /** POSTs JSON, or a form when the body starts with "grant_type", and answers the reply's text. */
        String post(String url, String body) throws IOException;
        String get(String url, String bearer) throws IOException;
    }

    public record Settings(String api, String apiKey) {
        public static Settings of(String json) {
            if (json == null || json.isBlank()) return null;
            try {
                JSONObject o = new JSONObject(json);
                String api = o.optString("api"), key = o.optString("apiKey");
                return api.startsWith("https://") && !key.isEmpty() ? new Settings(api.replaceAll("/+$", ""), key) : null;
            } catch (JSONException e) { return null; }
        }
    }

    /** What the server offers: either part may be missing. */
    public record Offer(Part app, Part pages) { }
    public record Part(String version, int number, int minApp, String sha256, long size, String url) { }

    private static final String SEND = "https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=";
    private static final String LINK = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=";
    private static final String TOKEN = "https://securetoken.googleapis.com/v1/token?key=";

    private final Settings s;
    private final Web web;

    public Updates(Settings s, Web web) { this.s = s; this.web = web; }

    /** Emails a sign-in link to this address. Firebase sends it; the link comes back through the server's /signin page. */
    public void sendLink(String email) throws IOException {
        if (!email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw new IOException("That doesn't look like an email address.");
        JSONObject b = new JSONObject();
        put(b, "requestType", "EMAIL_SIGNIN"); put(b, "email", email.trim());
        put(b, "continueUrl", s.api() + "/signin"); put(b, "canHandleCodeInApp", true);
        web.post(SEND + s.apiKey(), b.toString());
    }

    /** Swaps the link's one-time code for a lasting sign-in. Answers the refresh token to keep. */
    public String signIn(String email, String oobCode) throws IOException {
        JSONObject b = new JSONObject();
        put(b, "email", email.trim()); put(b, "oobCode", oobCode);
        JSONObject r = json(web.post(LINK + s.apiKey(), b.toString()));
        String t = r.optString("refreshToken");
        if (t.isEmpty()) throw new IOException("The sign-in link didn't work. Ask for a new one.");
        return t;
    }

    /** A short-lived sign-in for one call, from the kept refresh token. */
    public String idToken(String refresh) throws IOException {
        String body = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, StandardCharsets.UTF_8);
        String t = json(web.post(TOKEN + s.apiKey(), body)).optString("id_token");
        if (t.isEmpty()) throw new IOException("Signed out: sign in again.");
        return t;
    }

    public Offer latest(String refresh) throws IOException {
        JSONObject r = json(web.get(s.api() + "/latest", idToken(refresh)));
        return new Offer(part(r.optJSONObject("app"), true), part(r.optJSONObject("pages"), false));
    }

    /** A newer app than this one, or null. */
    public static Part newerApp(Offer o, int installed) {
        return o.app() != null && o.app().number() > installed ? o.app() : null;
    }

    /** Pages to fetch: different from those kept, and made for an app no newer than this one. */
    public static Part newPages(Offer o, String kept, int installed) {
        Part p = o.pages();
        return p != null && !p.version().equals(kept) && p.minApp() <= installed ? p : null;
    }

    /** True when the file is exactly what the server said it would be. */
    public static boolean matches(InputStream in, String sha256) throws IOException {
        try {
            MessageDigest d = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[1 << 16];
            for (int n; (n = in.read(buf)) > 0; ) d.update(buf, 0, n);
            StringBuilder h = new StringBuilder();
            for (byte b : d.digest()) h.append(String.format("%02x", b));      // HexFormat needs Android 14
            return h.toString().equalsIgnoreCase(sha256);
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private static Part part(JSONObject p, boolean app) {
        if (p == null || p.optString("url").isEmpty() || !p.optString("url").startsWith("https://")) return null;
        String v = String.valueOf(p.opt("version"));
        return new Part(v, app ? p.optInt("version") : 0, p.optInt("minApp"), p.optString("sha256"), p.optLong("size"), p.optString("url"));
    }

    private static JSONObject json(String s) throws IOException {
        try { return new JSONObject(s); } catch (JSONException e) { throw new IOException("The updates server gave an odd answer."); }
    }

    private static void put(JSONObject o, String k, Object v) {
        try { o.put(k, v); } catch (JSONException e) { throw new IllegalStateException(e); }
    }
}
