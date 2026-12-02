package com.vananhaudio.guitar.deeplink;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Phân loại URL của cổng Deep Linking — bản Java của src/deeplink/classifyLink.ts (cùng thuật toán).
 * LUẬT không nằm ở đây: đọc từ src/deeplink/rules/deeplink-rules.json (đóng vào assets). Thêm đường dẫn mới không sửa file này.
 * Sửa thuật toán phải sửa cả hai bản; cả hai cùng chạy tests/deeplink/shared/url-cases.json.
 */
public final class LinkClassifier {
    public static final String RULES_FILE = "deeplink-rules.json";

    public enum Verdict { REJECT, EMBED, OPEN, INVALID, UNSUPPORTED }

    public static final class Result {
        public final Verdict verdict;
        public final String route;
        public final String param;
        /** Dựng lại trên tên miền chính thức; null khi REJECT. */
        public final String webUrl;

        private Result(Verdict verdict, String route, String param, String webUrl) {
            this.verdict = verdict;
            this.route = route;
            this.param = param;
            this.webUrl = webUrl;
        }
    }

    private static final class Route {
        String id;
        String pathPrefix;
        Pattern param;
        int maxLength;
    }

    private static final Pattern FORBIDDEN = Pattern.compile("[\\x00-\\x20\\x7f-\\x9f\\u2028\\u2029\\\\]");
    private static final Pattern SHAPE = Pattern.compile("^([A-Za-z][A-Za-z0-9+.-]*)://([^/?#]*)([^?#]*)(\\?[^#]*)?(#.*)?$", Pattern.DOTALL);
    private static final Pattern PERCENT = Pattern.compile("%([0-7][0-9A-Fa-f])");

    private final String host;
    private final String schemePrefix;
    private final int maxLength;
    private final String embedParam;
    private final List<Route> routes = new ArrayList<>();

    public LinkClassifier(String rulesJson) throws JSONException {
        JSONObject rules = new JSONObject(rulesJson);
        host = rules.getString("host");
        schemePrefix = rules.getString("appScheme") + "://" + rules.getString("appSchemeHost") + "/";
        maxLength = rules.getInt("maxLength");
        embedParam = rules.getString("embedParam");
        JSONArray list = rules.getJSONArray("routes");
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.getJSONObject(i);
            Route r = new Route();
            r.id = o.getString("id");
            r.pathPrefix = o.getString("pathPrefix");
            r.param = Pattern.compile(o.getString("paramPattern"));
            r.maxLength = o.getInt("paramMaxLength");
            routes.add(r);
        }
    }

    private static Result reject() {
        return new Result(Verdict.REJECT, null, null, null);
    }

    public Result classify(String raw) {
        if (raw == null || raw.isEmpty() || raw.length() > maxLength || FORBIDDEN.matcher(raw).find()) return reject();
        String origin = "https://" + host;
        String text = raw.startsWith(schemePrefix) ? origin + "/" + raw.substring(schemePrefix.length()) : raw;
        Matcher m = SHAPE.matcher(text);
        if (!m.matches()) return reject();
        String authority = asciiLower(m.group(2));
        if (!asciiLower(m.group(1)).equals("https") || !(authority.equals(host) || authority.equals(host + ":443"))) return reject();
        String path = m.group(3).isEmpty() ? "/" : m.group(3);
        String query = m.group(4) == null ? "" : m.group(4);
        for (String segment : path.split("/", -1)) {
            String d = segment.replace("%2e", ".").replace("%2E", ".");
            if (d.equals(".") || d.equals("..")) return reject();
        }
        String webUrl = origin + path + query + (m.group(5) == null ? "" : m.group(5));
        if (!query.isEmpty()) {
            for (String pair : query.substring(1).split("&", -1)) {
                int eq = pair.indexOf('=');
                if (percentAscii(eq < 0 ? pair : pair.substring(0, eq)).equals(embedParam)) {
                    return new Result(Verdict.EMBED, null, null, webUrl);
                }
            }
        }
        for (Route r : routes) {
            if (!path.startsWith(r.pathPrefix)) continue;
            String param = path.substring(r.pathPrefix.length());
            if (param.endsWith("/")) param = param.substring(0, param.length() - 1);
            boolean ok = !param.isEmpty() && param.length() <= r.maxLength && r.param.matcher(param).matches();
            return ok ? new Result(Verdict.OPEN, r.id, param, webUrl) : new Result(Verdict.INVALID, r.id, null, webUrl);
        }
        return new Result(Verdict.UNSUPPORTED, null, null, webUrl);
    }

    private static String asciiLower(String s) {
        // Chỉ hạ chữ ASCII (giống bản TypeScript) — không để ký tự lạ "hạ" thành ký tự ASCII.
        char[] c = s.toCharArray();
        for (int i = 0; i < c.length; i++) if (c[i] >= 'A' && c[i] <= 'Z') c[i] = (char) (c[i] + 32);
        return new String(c);
    }

    private static String percentAscii(String s) {
        Matcher m = PERCENT.matcher(s);
        StringBuffer out = new StringBuffer();
        while (m.find()) {
            m.appendReplacement(out, Matcher.quoteReplacement(String.valueOf((char) Integer.parseInt(m.group(1), 16))));
        }
        m.appendTail(out);
        return out.toString();
    }
}
