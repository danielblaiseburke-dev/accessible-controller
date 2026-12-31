package app.everplay.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;
import org.junit.Test;

/** Updates from the GCP project (Daniel, 31 Dec): sign-in by emailed link, then newer app and pages. */
public class UpdatesTest {
    static final Updates.Settings S = Updates.Settings.of("{\"api\":\"https://everplay-updates-x.run.app/\",\"apiKey\":\"k1\",\"project\":\"p\"}");

    static class FakeWeb implements Updates.Web {
        final List<String> calls = new ArrayList<>();
        String latest = "{\"app\":{\"version\":21,\"sha256\":\"ab\",\"size\":5,\"url\":\"https://signed/a\"},"
            + "\"pages\":{\"version\":\"p9\",\"minApp\":21,\"sha256\":\"cd\",\"url\":\"https://signed/p\"}}";
        @Override public String post(String url, String body) {
            calls.add("POST " + url + " " + body);
            if (url.contains("signInWithEmailLink")) return body.contains("good") ? "{\"refreshToken\":\"r1\",\"idToken\":\"i0\"}" : "{}";
            if (url.contains("securetoken")) return body.contains("r1") ? "{\"id_token\":\"i1\"}" : "{}";
            return "{\"email\":\"x\"}";
        }
        @Override public String get(String url, String bearer) {
            calls.add("GET " + url + " " + bearer);
            return latest;
        }
    }

    @Test public void settingsNeedAServerAndAKey() {
        assertEquals("https://everplay-updates-x.run.app", S.api());
        assertNull(Updates.Settings.of(null));
        assertNull(Updates.Settings.of("{\"api\":\"http://plain\",\"apiKey\":\"k\"}"));
        assertNull(Updates.Settings.of("{\"api\":\"https://x\"}"));
        assertNull(Updates.Settings.of("not json"));
    }

    @Test public void theLinkComesBackThroughTheServer() throws Exception {
        FakeWeb w = new FakeWeb();
        new Updates(S, w).sendLink("me@example.com");
        String c = w.calls.get(0);
        assertTrue(c, c.startsWith("POST https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=k1 "));
        JSONObject b = new JSONObject(c.substring(c.indexOf('{')));
        assertEquals("EMAIL_SIGNIN", b.getString("requestType"));
        assertEquals("https://everplay-updates-x.run.app/signin", b.getString("continueUrl"));
        assertTrue(b.getBoolean("canHandleCodeInApp"));
        try { new Updates(S, w).sendLink("not an address"); fail(); } catch (IOException expected) { }
    }

    @Test public void signInKeepsOnlyTheRefreshToken() throws Exception {
        FakeWeb w = new FakeWeb();
        Updates u = new Updates(S, w);
        assertEquals("r1", u.signIn("me@example.com", "good"));
        try { u.signIn("me@example.com", "used"); fail(); } catch (IOException expected) { }
    }

    @Test public void newerAppAndPages() throws Exception {
        FakeWeb w = new FakeWeb();
        Updates.Offer o = new Updates(S, w).latest("r1");
        assertTrue(w.calls.get(w.calls.size() - 1).equals("GET https://everplay-updates-x.run.app/latest i1"));
        assertEquals(21, Updates.newerApp(o, 20).number());
        assertNull(Updates.newerApp(o, 21));
        assertNull("pages for a newer app wait for that app", Updates.newPages(o, "p8", 20));
        assertEquals("p9", Updates.newPages(o, "p8", 21).version());
        assertNull("already kept", Updates.newPages(o, "p9", 21));
    }

    @Test public void signedOutSaysSo() {
        try { new Updates(S, new FakeWeb()).latest("old"); fail(); } catch (IOException e) { assertTrue(e.getMessage().contains("sign in")); }
    }

    @Test public void onlyHttpsLinks() throws Exception {
        FakeWeb w = new FakeWeb();
        w.latest = "{\"app\":{\"version\":22,\"url\":\"http://plain/a\"}}";
        Updates.Offer o = new Updates(S, w).latest("r1");
        assertNull(o.app());
        assertNull(o.pages());
    }

    @Test public void fileMustMatchItsChecksum() throws Exception {
        byte[] data = "everplay".getBytes(StandardCharsets.UTF_8);
        String good = "1fa3d2b4e1c5a1f4f1e0f5d9c3f8e7c1b8f2a6d0e9c4b7a3f2e1d0c9b8a7f6e5";   // not it
        assertFalse(Updates.matches(new ByteArrayInputStream(data), good));
        String real = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(data));
        assertTrue(Updates.matches(new ByteArrayInputStream(data), real.toUpperCase()));
    }
}
