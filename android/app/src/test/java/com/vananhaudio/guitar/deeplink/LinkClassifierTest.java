package com.vananhaudio.guitar.deeplink;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Scanner;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** Chạy ĐÚNG bộ ca dùng chung với TypeScript (tests/deeplink/shared/url-cases.json) trên ĐÚNG bộ luật đóng vào app. */
public class LinkClassifierTest {
    private static String resource(String name) {
        InputStream in = LinkClassifierTest.class.getClassLoader().getResourceAsStream(name);
        assertNotNull("thiếu " + name, in);
        try (Scanner s = new Scanner(in, StandardCharsets.UTF_8.name())) {
            return s.useDelimiter("\\A").next();
        }
    }

    private static String optional(JSONObject o, String key) {
        return o.has(key) ? o.optString(key) : null;
    }

    @Test
    public void sharedCases() throws Exception {
        LinkClassifier classifier = new LinkClassifier(resource(LinkClassifier.RULES_FILE));
        JSONArray cases = new JSONObject(resource("url-cases.json")).getJSONArray("cases");
        assertTrue(cases.length() > 50);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            String url = c.getString("url");
            LinkClassifier.Result r = classifier.classify(url);
            assertEquals(url, c.getString("verdict"), r.verdict.name().toLowerCase(Locale.ROOT));
            assertEquals(url, optional(c, "route"), r.route);
            assertEquals(url, optional(c, "param"), r.param);
            assertEquals(url, optional(c, "webUrl"), r.webUrl);
        }
    }
}
