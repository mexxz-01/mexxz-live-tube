package com.mexxz.pulsesub;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class YouTubeClient {
    private static final String USER_AGENT =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

    private YouTubeClient() {}

    public static final class ChannelStats {
        public String channelId = "";
        public String title = "";
        public String handle = "";
        public String avatarUrl = "";
        public long subscriberCount = 0L;
        public long viewCount = -1L;
        public long videoCount = 0L;
        public long followingCount = 0L;
        public long postCount = 0L;
        public String source = "youtube-public";
    }

    public static final class SubAlert {
        public long id;
        public String name;
        public String message;
        public String source;
    }

    public static final class AlertPollResult {
        public long latestAlertId;
        public boolean oauthConnected;
        public final List<SubAlert> alerts = new ArrayList<>();
    }

    public static ChannelStats fetchChannel(String rawChannel, String apiKey) throws Exception {
        String channel = normalizeInput(rawChannel);
        if (channel.isEmpty()) {
            throw new IllegalArgumentException("Channel @handle or ID is required.");
        }

        if (apiKey != null && !apiKey.trim().isEmpty()) {
            try {
                return fetchViaApiV3(channel, apiKey.trim());
            } catch (Exception ignored) {
                // Fall back to public channel page if API quota/handle resolution fails
            }
        }
        return fetchViaPublicPage(channel);
    }

    private static ChannelStats fetchViaApiV3(String channel, String apiKey) throws Exception {
        StringBuilder urlSb = new StringBuilder("https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics");
        urlSb.append("&key=").append(URLEncoder.encode(apiKey, "UTF-8"));
        if (channel.matches("^UC[\\w-]{20,}$")) {
            urlSb.append("&id=").append(URLEncoder.encode(channel, "UTF-8"));
        } else {
            String handle = channel.startsWith("@") ? channel : "@" + channel.replaceAll("\\s+", "");
            urlSb.append("&forHandle=").append(URLEncoder.encode(handle, "UTF-8"));
        }

        String body = httpGet(urlSb.toString(), false);
        JSONObject json = new JSONObject(body);
        JSONArray items = json.optJSONArray("items");
        if (items == null || items.length() == 0) {
            throw new IllegalStateException("Channel not found via API v3");
        }

        JSONObject item = items.getJSONObject(0);
        JSONObject snippet = item.optJSONObject("snippet");
        JSONObject stats = item.optJSONObject("statistics");

        ChannelStats out = new ChannelStats();
        out.channelId = item.optString("id", "");
        out.title = snippet != null ? snippet.optString("title", channel) : channel;
        out.handle = snippet != null ? snippet.optString("customUrl", "") : "";
        out.source = "youtube-api-v3";

        if (snippet != null && snippet.has("thumbnails")) {
            JSONObject thumbs = snippet.getJSONObject("thumbnails");
            if (thumbs.has("high")) out.avatarUrl = thumbs.getJSONObject("high").optString("url", "");
            else if (thumbs.has("medium")) out.avatarUrl = thumbs.getJSONObject("medium").optString("url", "");
            else if (thumbs.has("default")) out.avatarUrl = thumbs.getJSONObject("default").optString("url", "");
        }

        if (stats != null) {
            out.subscriberCount = stats.optLong("subscriberCount", 0L);
            out.viewCount = stats.has("viewCount") ? stats.optLong("viewCount", -1L) : -1L;
            out.videoCount = stats.optLong("videoCount", 0L);
        }
        return out;
    }

    private static ChannelStats fetchViaPublicPage(String channel) throws Exception {
        String url;
        boolean isPlainQuery = false;
        if (channel.matches("^UC[\\w-]{20,}$")) {
            url = "https://www.youtube.com/channel/" + URLEncoder.encode(channel, "UTF-8");
        } else if (channel.startsWith("@")) {
            url = "https://www.youtube.com/" + URLEncoder.encode(channel, "UTF-8");
        } else {
            isPlainQuery = true;
            url = "https://www.youtube.com/@" + URLEncoder.encode(channel.replaceAll("\\s+", ""), "UTF-8");
        }

        String html;
        try {
            html = httpGet(url, true);
        } catch (Exception e) {
            if (!isPlainQuery) throw e;
            String foundId = searchFirstChannelId(channel);
            if (foundId == null) throw e;
            html = httpGet("https://www.youtube.com/channel/" + URLEncoder.encode(foundId, "UTF-8"), true);
        }

        JSONObject data = extractYtInitialData(html);
        if (data == null) throw new IllegalStateException("Could not parse YouTube channel data.");

        JSONObject meta = data.optJSONObject("metadata") != null
                ? data.getJSONObject("metadata").optJSONObject("channelMetadataRenderer")
                : null;
        if (meta == null) throw new IllegalStateException("Channel metadata unavailable.");

        ChannelStats out = new ChannelStats();
        out.channelId = meta.optString("externalId", "");
        out.title = meta.optString("title", channel);
        out.source = "youtube-public";

        JSONObject avatarObj = meta.optJSONObject("avatar");
        if (avatarObj != null && avatarObj.has("thumbnails")) {
            JSONArray t = avatarObj.getJSONArray("thumbnails");
            if (t.length() > 0) {
                out.avatarUrl = normalizeImageUrl(t.getJSONObject(t.length() - 1).optString("url", ""));
            }
        }

        List<String> metaTexts = new ArrayList<>();
        JSONObject header = data.optJSONObject("header");
        if (header != null && header.has("pageHeaderRenderer")) {
            JSONObject vm = header.getJSONObject("pageHeaderRenderer")
                    .optJSONObject("content")
                    .optJSONObject("pageHeaderViewModel");
            if (vm != null && vm.has("metadata")) {
                JSONArray rows = vm.getJSONObject("metadata")
                        .optJSONObject("contentMetadataViewModel")
                        .optJSONArray("metadataRows");
                if (rows != null) {
                    for (int i = 0; i < rows.length(); i++) {
                        JSONArray parts = rows.getJSONObject(i).optJSONArray("metadataParts");
                        if (parts == null) continue;
                        for (int j = 0; j < parts.length(); j++) {
                            JSONObject textObj = parts.getJSONObject(j).optJSONObject("text");
                            if (textObj != null) {
                                String c = textObj.optString("content", "");
                                if (!c.isEmpty()) metaTexts.add(c);
                            }
                        }
                    }
                }
            }
        }

        for (String t : metaTexts) {
            String lower = t.toLowerCase(Locale.US);
            if (t.startsWith("@") && out.handle.isEmpty()) out.handle = t;
            else if (lower.contains("subscriber")) out.subscriberCount = parseAbbreviated(t);
            else if (lower.contains("video")) out.videoCount = parseAbbreviated(t);
        }

        if (out.handle.isEmpty()) {
            String vanity = meta.optString("vanityChannelUrl", "");
            int idx = vanity.indexOf("/@");
            if (idx >= 0) out.handle = vanity.substring(idx + 1);
        }
        return out;
    }

    private static String searchFirstChannelId(String query) throws Exception {
        String searchUrl = "https://www.youtube.com/results?search_query="
                + URLEncoder.encode(query, "UTF-8") + "&sp=EgIQAg%3D%3D";
        String html = httpGet(searchUrl, true);
        JSONObject data = extractYtInitialData(html);
        if (data == null) return null;

        JSONArray sections = data.optJSONObject("contents")
                .optJSONObject("twoColumnSearchResultsRenderer")
                .optJSONObject("primaryContents")
                .optJSONObject("sectionListRenderer")
                .optJSONArray("contents");
        if (sections == null) return null;

        for (int i = 0; i < sections.length(); i++) {
            JSONObject itemSec = sections.getJSONObject(i).optJSONObject("itemSectionRenderer");
            if (itemSec == null) continue;
            JSONArray list = itemSec.optJSONArray("contents");
            if (list == null) continue;
            for (int j = 0; j < list.length(); j++) {
                JSONObject cr = list.getJSONObject(j).optJSONObject("channelRenderer");
                if (cr != null) return cr.optString("channelId", null);
            }
        }
        return null;
    }

    public static ChannelStats fetchInstagram(String rawUsername) throws Exception {
        String clean = rawUsername == null ? "" : rawUsername.trim();
        if (clean.contains("instagram.com/")) {
            clean = clean.replaceFirst("^https?://(www\\.)?instagram\\.com/", "");
        }
        if (clean.startsWith("@")) clean = clean.substring(1);
        int cut = clean.indexOf('/');
        if (cut >= 0) clean = clean.substring(0, cut);
        if (clean.isEmpty()) throw new IllegalArgumentException("Instagram @username is required.");

        String url = "https://www.instagram.com/" + URLEncoder.encode(clean, "UTF-8") + "/";
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(8000);
        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)");
        conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");

        int code = conn.getResponseCode();
        InputStream stream = code >= 200 && code < 400 ? conn.getInputStream() : conn.getErrorStream();
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) sb.append(line).append('\n');
        } finally {
            conn.disconnect();
        }
        if (code < 200 || code >= 400) throw new IllegalStateException("Instagram HTTP " + code);

        String html = sb.toString();
        String ogTitle = decodeHtml(extractMeta(html, "og:title"));
        String ogDesc = decodeHtml(extractMeta(html, "og:description"));
        String ogImage = decodeHtml(extractMeta(html, "og:image"));

        Matcher fMatch = Pattern.compile("([\\d.,]+\\s*[KMB]?)\\s+Followers", Pattern.CASE_INSENSITIVE).matcher(ogDesc);
        if (!fMatch.find()) {
            throw new IllegalStateException("Instagram profile @" + clean + " unavailable.");
        }

        ChannelStats out = new ChannelStats();
        out.channelId = clean;
        out.handle = "@" + clean;
        int paren = ogTitle.indexOf('(');
        out.title = paren > 0 ? ogTitle.substring(0, paren).trim() : "@" + clean;
        out.avatarUrl = ogImage;
        out.subscriberCount = parseAbbreviated(fMatch.group(1));
        out.source = "instagram-public";

        Matcher flwMatch = Pattern.compile("([\\d.,]+\\s*[KMB]?)\\s+Following", Pattern.CASE_INSENSITIVE).matcher(ogDesc);
        if (flwMatch.find()) out.followingCount = parseAbbreviated(flwMatch.group(1));

        Matcher pMatch = Pattern.compile("([\\d.,]+\\s*[KMB]?)\\s+Posts", Pattern.CASE_INSENSITIVE).matcher(ogDesc);
        if (pMatch.find()) out.postCount = parseAbbreviated(pMatch.group(1));

        return out;
    }

    private static String extractMeta(String html, String property) {
        Matcher m = Pattern.compile("<meta\\s+property=\"" + Pattern.quote(property) + "\"\\s+content=\"([^\"]+)\"").matcher(html);
        return m.find() ? m.group(1) : "";
    }

    private static String decodeHtml(String s) {
        if (s == null) return "";
        return s.replace("&amp;", "&")
                .replace("&#064;", "@")
                .replace("&#x2022;", "•")
                .replace("&quot;", "\"")
                .replace("&#39;", "'");
    }

    public static AlertPollResult pollServerAlerts(String serverUrl, long sinceId) throws Exception {
        String base = serverUrl.endsWith("/") ? serverUrl.substring(0, serverUrl.length() - 1) : serverUrl;
        String body = httpGet(base + "/api/subscribers/recent?sinceId=" + sinceId, false);
        JSONObject json = new JSONObject(body);
        AlertPollResult result = new AlertPollResult();
        result.latestAlertId = json.optLong("latestAlertId", sinceId);
        result.oauthConnected = json.optBoolean("oauthConnected", false);
        JSONArray arr = json.optJSONArray("alerts");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.getJSONObject(i);
                SubAlert alert = new SubAlert();
                alert.id = obj.optLong("id", 0L);
                alert.name = obj.optString("name", "");
                alert.message = obj.optString("message", "");
                alert.source = obj.optString("source", "alert");
                if (!alert.name.isEmpty()) result.alerts.add(alert);
            }
        }
        return result;
    }

    public static Bitmap fetchBitmap(String imageUrl) {
        if (imageUrl == null || imageUrl.isEmpty()) return null;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(imageUrl).openConnection();
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(6000);
            try (InputStream is = conn.getInputStream()) {
                return BitmapFactory.decodeStream(is);
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String normalizeInput(String raw) {
        if (raw == null) return "";
        String t = raw.trim();
        if (t.contains("youtube.com/")) {
            int atIdx = t.indexOf("/@");
            if (atIdx >= 0) {
                String rest = t.substring(atIdx + 1);
                int slash = rest.indexOf('/');
                return slash >= 0 ? rest.substring(0, slash) : rest;
            }
            int chIdx = t.indexOf("/channel/");
            if (chIdx >= 0) {
                String rest = t.substring(chIdx + 9);
                int slash = rest.indexOf('/');
                return slash >= 0 ? rest.substring(0, slash) : rest;
            }
        }
        return t;
    }

    private static long parseAbbreviated(String text) {
        Matcher m = Pattern.compile("([\\d.,]+)\\s*([KMB])?", Pattern.CASE_INSENSITIVE).matcher(text);
        if (!m.find()) return 0L;
        double val = Double.parseDouble(m.group(1).replace(",", ""));
        String suffix = m.group(2) != null ? m.group(2).toUpperCase(Locale.US) : "";
        long mult = "B".equals(suffix) ? 1_000_000_000L
                : "M".equals(suffix) ? 1_000_000L
                : "K".equals(suffix) ? 1_000L : 1L;
        return Math.round(val * mult);
    }

    private static JSONObject extractYtInitialData(String html) {
        int start = html.indexOf("var ytInitialData = ");
        if (start < 0) return null;
        start += "var ytInitialData = ".length();
        int end = html.indexOf(";</script>", start);
        if (end < 0) return null;
        try {
            return new JSONObject(html.substring(start, end));
        } catch (Exception e) {
            return null;
        }
    }

    private static String normalizeImageUrl(String u) {
        if (u == null) return "";
        return u.startsWith("//") ? "https:" + u : u;
    }

    private static String httpGet(String urlStr, boolean browserHeaders) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(8000);
        if (browserHeaders) {
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
        }
        int code = conn.getResponseCode();
        InputStream stream = code >= 200 && code < 400 ? conn.getInputStream() : conn.getErrorStream();
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) sb.append(line).append('\n');
        } finally {
            conn.disconnect();
        }
        if (code < 200 || code >= 400) {
            throw new IllegalStateException("HTTP " + code);
        }
        return sb.toString();
    }
}
