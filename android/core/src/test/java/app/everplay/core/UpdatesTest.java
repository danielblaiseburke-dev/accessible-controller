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
    static final Updates.Settings S = Updates.Settings.of("{\"api\":\"https://everplay-updates-x.run.app/\",\"apiKey\":\"k1\",\"project\":\"p\",\"providers\":[\"google.com\",\"facebook.com\"],\"posthogKey\":\"phc_abc\"}");

    static class FakeWeb implements Updates.Web {
        final List<String> calls = new ArrayList<>();
        String latest = "{\"app\":{\"version\":21,\"sha256\":\"ab\",\"size\":5,\"url\":\"https://signed/a\"},"
            + "\"pages\":{\"version\":\"p9\",\"minApp\":21,\"sha256\":\"cd\",\"url\":\"https://signed/p\"}}";
        @Override public String post(String url, String body) {
            calls.add("POST " + url + " " + body);
            if (url.contains("signInWithEmailLink")) return body.contains("good") ? "{\"refreshToken\":\"r1\",\"idToken\":\"i0\"}" : "{}";
            if (url.contains("securetoken")) return body.contains("r1") ? "{\"id_token\":\"i1\"}" : "{}";
            if (url.contains("createAuthUri")) return "{\"authUri\":\"https://accounts.google.com/o/oauth2/auth?x\",\"sessionId\":\"s9\"}";
            if (url.contains("signInWithIdp")) return body.contains("code=c1") ? "{\"refreshToken\":\"r1\",\"email\":\"me@gmail.com\",\"firstName\":\"Dan\"}" : "{}";
            return "{\"email\":\"x\"}";
        }
        @Override public String post(String url, String body, String bearer) {
            calls.add("POST " + url + " " + body + " " + bearer);
            return "{}";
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

    @Test public void googleSignInComesBackThroughTheServer() throws Exception {
        assertEquals(List.of("google.com"), S.providers());
        FakeWeb w = new FakeWeb();
        Updates u = new Updates(S, w);
        Updates.Sso sso = u.startSso("google.com");
        assertEquals("s9", sso.sessionId());
        JSONObject b = new JSONObject(w.calls.get(0).substring(w.calls.get(0).indexOf('{')));
        assertEquals("https://everplay-updates-x.run.app/sso", b.getString("continueUri"));
        Updates.Signed in = u.finishSso(sso, "state=a&code=c1");
        assertEquals("r1", in.refresh()); assertEquals("me@gmail.com", in.email());
        assertEquals("Dan", in.first()); assertEquals("", in.last());      // the app asks for the missing last name
        JSONObject f = new JSONObject(w.calls.get(1).substring(w.calls.get(1).indexOf('{')));
        assertEquals("https://everplay-updates-x.run.app/sso?state=a&code=c1", f.getString("requestUri"));
        assertEquals("s9", f.getString("sessionId"));
        try { u.finishSso(sso, "error=access_denied"); fail(); } catch (IOException expected) { }
        try { u.startSso("facebook.com"); fail(); } catch (IOException expected) { }
    }

    @Test public void everyAccountKeepsFirstLastAndEmail() throws Exception {
        try { Updates.names("Dan", " "); fail(); } catch (IOException expected) { }
        FakeWeb w = new FakeWeb();
        new Updates(S, w).saveProfile("r1", " Daniel ", "Burke");
        String c = w.calls.get(w.calls.size() - 1);
        assertTrue(c, c.startsWith("POST https://everplay-updates-x.run.app/me {"));
        assertTrue(c, c.endsWith(" i1"));
        JSONObject b = new JSONObject(c.substring(c.indexOf('{'), c.lastIndexOf('}') + 1));
        assertEquals("Daniel", b.getString("first")); assertEquals("Burke", b.getString("last"));
        w.latest = "{\"need\":\"profile\"}";
        try { new Updates(S, w).latest("r1"); fail(); } catch (Updates.NeedProfile expected) { }
    }

    @Test public void changingEmailNeedsTheNewAddressChecked() throws Exception {
        FakeWeb w = new FakeWeb();
        new Updates(S, w).changeEmail("r1", "new@example.com");
        String c = w.calls.get(w.calls.size() - 1);
        assertTrue(c, c.contains("accounts:sendOobCode"));
        JSONObject b = new JSONObject(c.substring(c.indexOf('{')));
        assertEquals("VERIFY_AND_CHANGE_EMAIL", b.getString("requestType"));
        assertEquals("i1", b.getString("idToken")); assertEquals("new@example.com", b.getString("newEmail"));
        try { new Updates(S, w).changeEmail("r1", "nope"); fail(); } catch (IOException expected) { }
    }

    @Test public void adminPartsAndInvites() throws Exception {
        FakeWeb w = new FakeWeb();
        Updates u = new Updates(S, w);
        u.admin("r1", "errors");
        assertEquals("GET https://everplay-updates-x.run.app/admin/errors i1", w.calls.get(w.calls.size() - 1));
        try { u.admin("r1", "../latest"); fail(); } catch (IOException expected) { }
        u.invite("r1", " sam@example.com ", "Sam");
        String c = w.calls.get(w.calls.size() - 1);
        assertTrue(c, c.startsWith("POST https://everplay-updates-x.run.app/admin/invite {") && c.endsWith(" i1"));
    }

    @Test public void trackingSendsOnlyTheEventsToPosthog() throws Exception {
        FakeWeb w = new FakeWeb();
        org.json.JSONArray ev = new org.json.JSONArray().put(new JSONObject().put("event", "screen").put("properties", new JSONObject().put("screen", "home")));
        new Updates(S, w).track("u7", ev);
        String c = w.calls.get(0);
        assertTrue(c, c.startsWith("POST https://us.i.posthog.com/batch/ "));
        JSONObject b = new JSONObject(c.substring(c.indexOf('{')));
        assertEquals("phc_abc", b.getString("api_key"));
        assertEquals("u7", b.getJSONArray("batch").getJSONObject(0).getJSONObject("properties").getString("distinct_id"));
        String jwt = "x." + java.util.Base64.getUrlEncoder().withoutPadding().encodeToString("{\"user_id\":\"abc\"}".getBytes()) + ".y";
        assertEquals("abc", Updates.uid(jwt));
        assertEquals("", Updates.uid("bad"));
    }
}
