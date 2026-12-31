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
        /** POSTs JSON to the updates server with the sign-in. */
        String post(String url, String body, String bearer) throws IOException;
        String get(String url, String bearer) throws IOException;
    }

    /** providers: the single sign-on choices the project has set up, for now google.com. */
    public record Settings(String api, String apiKey, java.util.List<String> providers, String posthogKey) {
        public static final java.util.List<String> KNOWN = java.util.List.of("google.com");
        public static Settings of(String json) {
            if (json == null || json.isBlank()) return null;
            try {
                JSONObject o = new JSONObject(json);
                String api = o.optString("api"), key = o.optString("apiKey");
                java.util.List<String> ps = new java.util.ArrayList<>();
                org.json.JSONArray a = o.optJSONArray("providers");
                for (int i = 0; a != null && i < a.length(); i++) if (KNOWN.contains(a.optString(i)) && !ps.contains(a.optString(i))) ps.add(a.optString(i));
                String ph = o.optString("posthogKey");
                return api.startsWith("https://") && !key.isEmpty() ? new Settings(api.replaceAll("/+$", ""), key, java.util.List.copyOf(ps), ph.startsWith("phc_") ? ph : "") : null;
            } catch (JSONException e) { return null; }
        }
    }

    /** A sign-in under way with Google: open authUri in the browser, keep sessionId for the way back. */
    public record Sso(String provider, String authUri, String sessionId) { }
    /** A finished sign-in: the refresh token to keep and the account's email. */
    public record Signed(String refresh, String email, String first, String last) { }

    /** What the server offers: either part may be missing. */
    public record Offer(Part app, Part pages) { }
    public record Part(String version, int number, int minApp, String sha256, long size, String url) { }

    private static final String SEND = "https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=";
    private static final String LINK = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=";
    private static final String AUTH_URI = "https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=";
    private static final String IDP = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=";
    private static final String TOKEN = "https://securetoken.googleapis.com/v1/token?key=";

    private final Settings s;
    private final Web web;

    public Updates(Settings s, Web web) { this.s = s; this.web = web; }

    public java.util.List<String> providers() { return s.providers(); }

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

    /**
     * Single sign-on (Daniel, 31 Dec: "Sign-in with SSO options from the beginning", "Including Google SSO").
     * Firebase gives the provider's sign-in page; the provider sends the browser back to the server's /sso page,
     * which hands the answer to the app, and the app finishes with the session only it holds.
     */
    public Sso startSso(String provider) throws IOException {
        if (!s.providers().contains(provider)) throw new IOException("That sign-in isn't set up yet.");
        JSONObject b = new JSONObject();
        put(b, "providerId", provider); put(b, "continueUri", s.api() + "/sso");
        if (provider.equals("google.com")) put(b, "customParameter", customParam("prompt", "select_account"));
        JSONObject r = json(web.post(AUTH_URI + s.apiKey(), b.toString()));
        String uri = r.optString("authUri"), session = r.optString("sessionId");
        if (!uri.startsWith("https://") || session.isEmpty()) throw new IOException("Sign-in isn't available right now.");
        return new Sso(provider, uri, session);
    }

    /** query: what the provider sent back to /sso, passed on to the app unchanged. */
    public Signed finishSso(Sso sso, String query) throws IOException {
        if (sso == null || query == null || query.isBlank()) throw new IOException("Sign-in didn't finish. Try again.");
        if (query.contains("error=")) throw new IOException("Sign-in was cancelled.");
        JSONObject b = new JSONObject();
        put(b, "requestUri", s.api() + "/sso?" + query); put(b, "sessionId", sso.sessionId());
        put(b, "returnSecureToken", true); put(b, "returnIdpCredential", true);
        JSONObject r = json(web.post(IDP + s.apiKey(), b.toString()));
        String t = r.optString("refreshToken");
        if (t.isEmpty()) throw new IOException("Sign-in didn't finish. Try again.");
        // Google gives the name with the sign-in; whatever is missing, the app asks for before going on.
        return new Signed(t, r.optString("email"), r.optString("firstName"), r.optString("lastName"));
    }

    /** Signing up by email (Daniel, 31 Dec: "First, Last, email"): the name goes on the account once the link is opened. */
    public static String[] names(String first, String last) throws IOException {
        String f = first == null ? "" : first.trim(), l = last == null ? "" : last.trim();
        if (f.isEmpty() || l.isEmpty()) throw new IOException("Add your first and last name.");
        if (f.length() > 60 || l.length() > 60) throw new IOException("That name is too long.");
        return new String[] { f, l };
    }

    /**
     * Every account keeps first name, last name and email (Daniel, 31 Dec: "We should always have this basic User info").
     * The server takes the email from the sign-in itself and keeps the record with the updates.
     */
    public void saveProfile(String refresh, String first, String last) throws IOException {
        String[] n = names(first, last);
        JSONObject b = new JSONObject();
        put(b, "first", n[0]); put(b, "last", n[1]);
        web.post(s.api() + "/me", b.toString(), idToken(refresh));
    }

    private static JSONObject customParam(String k, String v) { JSONObject o = new JSONObject(); put(o, k, v); return o; }

    /** The account as the server keeps it: names, email and role ("admin" or "user"). */
    public JSONObject me(String refresh) throws IOException { return json(web.get(s.api() + "/me", idToken(refresh))); }

    /**
     * A new email counts only once its owner opens the check Firebase sends to it (Daniel, 31 Dec:
     * "there must be email verification to switch emails"). Until then the old one stays.
     */
    public void changeEmail(String refresh, String newEmail) throws IOException {
        if (newEmail == null || !newEmail.trim().matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) throw new IOException("That doesn't look like an email address.");
        JSONObject b = new JSONObject();
        put(b, "requestType", "VERIFY_AND_CHANGE_EMAIL"); put(b, "idToken", idToken(refresh)); put(b, "newEmail", newEmail.trim());
        web.post(SEND + s.apiKey(), b.toString());
    }

    /** Admin only: one part of the Admin page (analytics, errors, agents, invites). The server checks the role. */
    public JSONObject admin(String refresh, String part) throws IOException {
        if (!part.matches("analytics|errors|agents|invites")) throw new IOException("Unknown part.");
        return json(web.get(s.api() + "/admin/" + part, idToken(refresh)));
    }

    /** Admin only: an invite link for a new person, to share. */
    public JSONObject invite(String refresh, String email, String first) throws IOException {
        JSONObject b = new JSONObject();
        put(b, "email", email == null ? "" : email.trim()); put(b, "first", first == null ? "" : first.trim());
        return json(web.post(s.api() + "/admin/invite", b.toString(), idToken(refresh)));
    }

    /**
     * How the app is used, for the Admin page (PostHog, US cloud): event names and plain details like a screen
     * or game name, never anything heard or seen. events: [{event, properties, timestamp}].
     */
    public void track(String distinctId, org.json.JSONArray events) throws IOException {
        if (s.posthogKey().isEmpty() || events.length() == 0) return;
        for (int i = 0; i < events.length(); i++) {
            JSONObject e = events.optJSONObject(i);
            JSONObject props = e.optJSONObject("properties");
            if (props == null) { props = new JSONObject(); put(e, "properties", props); }
            put(props, "distinct_id", distinctId); put(props, "$lib", "everplay-android");
        }
        JSONObject b = new JSONObject();
        put(b, "api_key", s.posthogKey()); put(b, "batch", events);
        web.post("https://us.i.posthog.com/batch/", b.toString());
    }

    /** The Firebase account id inside a sign-in, used as the person's id in PostHog. */
    public static String uid(String idToken) {
        String[] parts = idToken == null ? new String[0] : idToken.split("\\.");
        if (parts.length < 2) return "";
        try {
            String pl = new String(java.util.Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);
            return new JSONObject(pl).optString("user_id");
        } catch (IllegalArgumentException | JSONException e) { return ""; }
    }

    /** A short-lived sign-in for one call, from the kept refresh token. */
    public String idToken(String refresh) throws IOException {
        String body = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, StandardCharsets.UTF_8);
        String t = json(web.post(TOKEN + s.apiKey(), body)).optString("id_token");
        if (t.isEmpty()) throw new IOException("Signed out: sign in again.");
        return t;
    }

    public Offer latest(String refresh) throws IOException {
        String a = web.get(s.api() + "/latest", idToken(refresh));
        if (a != null && a.contains("\"need\":\"profile\"")) throw new NeedProfile();
        if (a != null && a.contains("\"need\":\"invite\"")) throw new IOException("You're signed up. New versions come once your email is on the list.");
        JSONObject r = json(a);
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

    /** The server has no first and last name for this account yet. */
    public static final class NeedProfile extends IOException { public NeedProfile() { super("Add your first and last name."); } }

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
