package com.mexxz.pulsesub;

import java.text.NumberFormat;
import java.util.List;
import java.util.Locale;

public final class Metrics {
    private Metrics() {}

    public static final class Point {
        public final long ts;
        public final long count;

        public Point(long ts, long count) {
            this.ts = ts;
            this.count = count;
        }
    }

    public static final class AwardTier {
        public final long threshold;
        public final String name;

        public AwardTier(long threshold, String name) {
            this.threshold = threshold;
            this.name = name;
        }
    }

    public static long getNextMilestone(long count) {
        long safe = Math.max(0L, count);
        if (safe < 100L) return 100L;
        if (safe < 500L) return 500L;
        if (safe < 1000L) return 1000L;

        long magnitude = (long) Math.pow(10, Math.floor(Math.log10(safe)));
        double leading = (double) safe / magnitude;
        if (leading < 2.5) return Math.round(2.5 * magnitude);
        if (leading < 5.0) return 5L * magnitude;
        return 10L * magnitude;
    }

    public static long getPreviousMilestone(long count, long nextMilestone) {
        long safe = Math.max(0L, count);
        if (safe < 100L) return 0L;
        if (nextMilestone <= 500L) return 100L;
        if (nextMilestone <= 1000L) return 500L;

        long magnitude = (long) Math.pow(10, Math.floor(Math.log10(safe)));
        double leading = (double) safe / magnitude;
        if (leading < 2.5) return magnitude;
        if (leading < 5.0) return Math.round(2.5 * magnitude);
        return 5L * magnitude;
    }

    public static AwardTier getCreatorAwardTier(long count) {
        long safe = Math.max(0L, count);
        if (safe < 100_000L) return new AwardTier(100_000L, "Silver Button");
        if (safe < 1_000_000L) return new AwardTier(1_000_000L, "Gold Button");
        if (safe < 10_000_000L) return new AwardTier(10_000_000L, "Diamond Button");
        if (safe < 50_000_000L) return new AwardTier(50_000_000L, "Custom 50M");
        if (safe < 100_000_000L) return new AwardTier(100_000_000L, "Red Diamond");
        long next = getNextMilestone(safe);
        return new AwardTier(next, formatCompact(next));
    }

    public static double computeSubsPerMinute(List<Point> history) {
        if (history == null || history.size() < 2) return 0.0;
        Point latest = history.get(history.size() - 1);
        long cutoff = latest.ts - 5L * 60_000L;
        Point start = history.get(0);
        for (Point p : history) {
            if (p.ts >= cutoff) {
                start = p;
                break;
            }
        }
        long elapsedMs = Math.max(0L, latest.ts - start.ts);
        if (elapsedMs < 1000L) return 0.0;
        return ((double) (latest.count - start.count) / elapsedMs) * 60_000.0;
    }

    public static String formatNumber(long n) {
        return NumberFormat.getIntegerInstance(Locale.US).format(n);
    }

    public static String formatCompact(long n) {
        if (Math.abs(n) >= 1_000_000_000L) return String.format(Locale.US, "%.2fB", n / 1_000_000_000.0);
        if (Math.abs(n) >= 1_000_000L) return String.format(Locale.US, "%.2fM", n / 1_000_000.0);
        if (Math.abs(n) >= 1_000L) return String.format(Locale.US, "%.1fK", n / 1_000.0);
        return formatNumber(n);
    }

    public static String formatDuration(long seconds) {
        if (seconds < 0L) return "—";
        if (seconds == 0L) return "Reached!";
        if (seconds < 60L) return seconds + "s";
        long mins = seconds / 60L;
        if (mins < 60L) return mins + "m " + (seconds % 60L) + "s";
        long hours = mins / 60L;
        if (hours < 24L) return hours + "h " + (mins % 60L) + "m";
        long days = hours / 24L;
        return days + "d " + (hours % 24L) + "h";
    }
}
