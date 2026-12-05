package com.mexxz.pulsesub;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.view.KeyEvent;
import android.view.LayoutInflater;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Queue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity implements TextToSpeech.OnInitListener {
    private static final String PREFS_NAME = "pulsesub_prefs";
    private static final String[] QUICK_YT_CHANNELS = {
            "@mexxz_editz", "@MrBeast", "@mkbhd", "@veritasium"
    };
    private static final String[] QUICK_IG_ACCOUNTS = {
            "@instagram", "@cristiano", "@mrbeast", "@virat.kohli"
    };

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final List<Metrics.Point> history = new ArrayList<>();
    private final List<String> logs = new ArrayList<>();
    private final Queue<YouTubeClient.SubAlert> alertQueue = new ArrayDeque<>();

    private SharedPreferences prefs;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private ToneGenerator toneGen;

    // UI elements
    private TextView statusSubtitle;
    private TextView livePill;
    private Button btnVoiceToggle;
    private Button btnPlatformYt;
    private Button btnPlatformIg;
    private EditText searchInput;
    private LinearLayout watchlistRow;
    private ImageView channelAvatar;
    private TextView channelTitle;
    private TextView channelHandle;
    private OdometerView odometerView;
    private TextView odometerCaption;
    private TextView countdownLabel;
    private TextView goalTitleText;
    private TextView goalRemainingText;
    private TextView goalPctText;
    private ProgressBar goalProgressBar;
    private EditText customGoalInput;
    private TextView kpiSessionGain;
    private TextView kpiViewsText;
    private TextView kpiVelocity;
    private TextView kpiVideosText;
    private TextView kpiAwardTier;
    private TextView kpiAwardSub;
    private TextView kpiEta;
    private TextView kpiLastSync;
    private TrajectoryChartView chartView;
    private TextView logFeedText;
    private LinearLayout subAlertBanner;
    private TextView subAlertBadge;
    private TextView subAlertName;
    private TextView subAlertSubtext;

    // State
    private String platform = "youtube"; // "youtube" | "instagram"
    private String currentChannel = "@mexxz_editz";
    private String currentIgUser = "@instagram";
    private String apiKey = "";
    private int pollIntervalSec = 15;
    private boolean soundEnabled = true;
    private boolean voiceEnabled = true;
    private String voiceTemplate = "New subscriber! Welcome {name}!";
    private String serverUrl = "http://127.0.0.1:4173";
    private boolean customGoalActive = false;
    private long customGoal = 0L;

    private long currentCount = 0L;
    private long baselineStart = 0L;
    private long lastCelebratedMilestone = -1L;
    private long lastAlertId = 0L;
    private int secondsLeft = 15;
    private boolean isSyncing = false;
    private boolean isShowingAlert = false;
    private String currentTitle = "Lord is Back 🔥";
    private String loadedAvatarUrl = "";

    private final Runnable tickRunnable = this::onTick;
    private final Runnable alertPollRunnable = this::onAlertTick;

    private void onTick() {
        if (!isSyncing) {
            secondsLeft--;
            if (secondsLeft <= 0) {
                syncNow(false);
            } else {
                countdownLabel.setText("• Next sync " + secondsLeft + "s");
            }
        }
        mainHandler.postDelayed(tickRunnable, 1000);
    }

    private void onAlertTick() {
        pollServerAlerts();
        mainHandler.postDelayed(alertPollRunnable, 5000);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        loadInitialConfig();
        bindViews();
        initQuickWatchlist();

        tts = new TextToSpeech(this, this);
        try {
            toneGen = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, 85);
        } catch (Exception ignored) {}

        syncNow(true);
        mainHandler.postDelayed(tickRunnable, 1000);
        mainHandler.postDelayed(alertPollRunnable, 3000);
    }

    private void loadInitialConfig() {
        if (!prefs.contains("initialized")) {
            String assetKey = "";
            String assetChannel = "@mexxz_editz";
            String assetServer = "http://127.0.0.1:4173";
            try (InputStream is = getAssets().open("local_config.json")) {
                byte[] buf = new byte[is.available()];
                int read = is.read(buf);
                if (read > 0) {
                    JSONObject obj = new JSONObject(new String(buf, 0, read, StandardCharsets.UTF_8));
                    assetKey = obj.optString("apiKey", "");
                    assetChannel = obj.optString("defaultChannel", assetChannel);
                    assetServer = obj.optString("serverUrl", assetServer);
                }
            } catch (Exception ignored) {}

            prefs.edit()
                    .putBoolean("initialized", true)
                    .putString("channel", assetChannel)
                    .putString("apiKey", assetKey)
                    .putString("serverUrl", assetServer)
                    .putInt("pollIntervalSec", 15)
                    .putBoolean("soundEnabled", true)
                    .putBoolean("voiceEnabled", true)
                    .putString("voiceTemplate", "New subscriber! Welcome {name}!")
                    .apply();
        }

        platform = prefs.getString("platform", "youtube");
        currentChannel = prefs.getString("channel", "@mexxz_editz");
        currentIgUser = prefs.getString("igUser", "@instagram");
        apiKey = prefs.getString("apiKey", "");
        pollIntervalSec = Math.max(5, prefs.getInt("pollIntervalSec", 15));
        soundEnabled = prefs.getBoolean("soundEnabled", true);
        voiceEnabled = prefs.getBoolean("voiceEnabled", true);
        voiceTemplate = prefs.getString("voiceTemplate", "New subscriber! Welcome {name}!");
        serverUrl = prefs.getString("serverUrl", "http://127.0.0.1:4173");
        customGoalActive = prefs.getBoolean("customGoalActive", false);
        customGoal = prefs.getLong("customGoal", 0L);
    }

    private void bindViews() {
        statusSubtitle = findViewById(R.id.statusSubtitle);
        livePill = findViewById(R.id.livePill);
        btnVoiceToggle = findViewById(R.id.btnVoiceToggle);
        btnPlatformYt = findViewById(R.id.btnPlatformYt);
        btnPlatformIg = findViewById(R.id.btnPlatformIg);
        Button btnSettings = findViewById(R.id.btnSettings);
        searchInput = findViewById(R.id.searchInput);
        Button btnTrack = findViewById(R.id.btnTrack);
        watchlistRow = findViewById(R.id.watchlistRow);
        channelAvatar = findViewById(R.id.channelAvatar);
        channelTitle = findViewById(R.id.channelTitle);
        channelHandle = findViewById(R.id.channelHandle);
        Button btnSyncNow = findViewById(R.id.btnSyncNow);
        odometerView = findViewById(R.id.odometerView);
        odometerCaption = findViewById(R.id.odometerCaption);
        countdownLabel = findViewById(R.id.countdownLabel);
        goalTitleText = findViewById(R.id.goalTitleText);
        goalRemainingText = findViewById(R.id.goalRemainingText);
        goalPctText = findViewById(R.id.goalPctText);
        goalProgressBar = findViewById(R.id.goalProgressBar);
        customGoalInput = findViewById(R.id.customGoalInput);
        Button btnSetGoal = findViewById(R.id.btnSetGoal);
        Button btnAutoGoal = findViewById(R.id.btnAutoGoal);
        kpiSessionGain = findViewById(R.id.kpiSessionGain);
        kpiViewsText = findViewById(R.id.kpiViewsText);
        kpiVelocity = findViewById(R.id.kpiVelocity);
        kpiVideosText = findViewById(R.id.kpiVideosText);
        kpiAwardTier = findViewById(R.id.kpiAwardTier);
        kpiAwardSub = findViewById(R.id.kpiAwardSub);
        kpiEta = findViewById(R.id.kpiEta);
        kpiLastSync = findViewById(R.id.kpiLastSync);
        chartView = findViewById(R.id.chartView);
        Button btnResetChart = findViewById(R.id.btnResetChart);
        Button btnQuickTestAlert = findViewById(R.id.btnQuickTestAlert);
        logFeedText = findViewById(R.id.logFeedText);
        subAlertBanner = findViewById(R.id.subAlertBanner);
        subAlertBadge = findViewById(R.id.subAlertBadge);
        subAlertName = findViewById(R.id.subAlertName);
        subAlertSubtext = findViewById(R.id.subAlertSubtext);

        updateVoiceIcon();
        updatePlatformButtons();

        btnPlatformYt.setOnClickListener(v -> switchPlatform("youtube"));
        btnPlatformIg.setOnClickListener(v -> switchPlatform("instagram"));

        btnVoiceToggle.setOnClickListener(v -> {
            boolean next = !(soundEnabled || voiceEnabled);
            soundEnabled = next;
            voiceEnabled = next;
            prefs.edit().putBoolean("soundEnabled", soundEnabled).putBoolean("voiceEnabled", voiceEnabled).apply();
            updateVoiceIcon();
        });

        btnSyncNow.setOnClickListener(v -> syncNow(false));
        btnSettings.setOnClickListener(v -> openSettingsDialog());

        btnTrack.setOnClickListener(v -> submitSearch());
        searchInput.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_SEARCH ||
                    (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER)) {
                submitSearch();
                return true;
            }
            return false;
        });

        btnSetGoal.setOnClickListener(v -> {
            String raw = customGoalInput.getText().toString().trim();
            try {
                long g = Long.parseLong(raw);
                if (g > 0) {
                    customGoalActive = true;
                    customGoal = g;
                    lastCelebratedMilestone = -1L;
                    prefs.edit().putBoolean("customGoalActive", true).putLong("customGoal", g).apply();
                    updateTelemetryUI(0);
                }
            } catch (NumberFormatException ignored) {}
        });

        btnAutoGoal.setOnClickListener(v -> {
            customGoalActive = false;
            lastCelebratedMilestone = -1L;
            prefs.edit().putBoolean("customGoalActive", false).apply();
            updateTelemetryUI(0);
        });

        btnResetChart.setOnClickListener(v -> {
            baselineStart = currentCount;
            history.clear();
            history.add(new Metrics.Point(System.currentTimeMillis(), currentCount));
            addLog("Chart reset at " + Metrics.formatNumber(currentCount));
            updateTelemetryUI(0);
        });

        btnQuickTestAlert.setOnClickListener(v -> {
            YouTubeClient.SubAlert test = new YouTubeClient.SubAlert();
            test.name = "Rohan";
            test.message = "Welcome to " + currentTitle + "!";
            test.source = "test";
            enqueueAlert(test);
        });
    }

    private void updatePlatformButtons() {
        boolean isIg = "instagram".equals(platform);
        btnPlatformYt.setBackgroundResource(!isIg ? R.drawable.bg_btn_primary : R.drawable.bg_btn_ghost);
        btnPlatformYt.setTextColor(!isIg ? Color.WHITE : Color.parseColor("#94A3B8"));
        btnPlatformIg.setBackgroundResource(isIg ? R.drawable.bg_btn_primary : R.drawable.bg_btn_ghost);
        btnPlatformIg.setTextColor(isIg ? Color.WHITE : Color.parseColor("#94A3B8"));
        odometerCaption.setText(isIg ? "FOLLOWERS" : "SUBSCRIBERS");
        searchInput.setHint(isIg
                ? "Instagram @username or profile URL..."
                : "YouTube @handle, name, or UC ID...");
    }

    private void switchPlatform(String nextPlatform) {
        if (platform.equals(nextPlatform)) return;
        platform = nextPlatform;
        prefs.edit().putString("platform", platform).apply();
        history.clear();
        loadedAvatarUrl = "";
        channelAvatar.setImageBitmap(null);
        updatePlatformButtons();
        initQuickWatchlist();
        syncNow(true);
    }

    private void initQuickWatchlist() {
        watchlistRow.removeAllViews();
        float density = getResources().getDisplayMetrics().density;
        boolean isIg = "instagram".equals(platform);
        String[] list = isIg ? QUICK_IG_ACCOUNTS : QUICK_YT_CHANNELS;
        String activeTarget = isIg ? currentIgUser : currentChannel;
        for (String ch : list) {
            Button pill = new Button(this);
            pill.setText(ch);
            pill.setAllCaps(false);
            pill.setTextSize(12f);
            boolean active = ch.equalsIgnoreCase(activeTarget);
            pill.setBackgroundResource(active ? R.drawable.bg_btn_primary : R.drawable.bg_btn_ghost);
            pill.setTextColor(active ? Color.WHITE : Color.parseColor("#CBD5E1"));
            int padH = Math.round(14 * density);
            pill.setPadding(padH, 0, padH, 0);

            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    Math.round(32 * density)
            );
            lp.setMarginEnd(Math.round(8 * density));
            pill.setLayoutParams(lp);
            pill.setOnClickListener(v -> switchChannel(ch));
            watchlistRow.addView(pill);
        }
    }

    private void submitSearch() {
        String q = searchInput.getText().toString().trim();
        if (!q.isEmpty()) {
            searchInput.setText("");
            switchChannel(q);
        }
    }

    private void switchChannel(String target) {
        if ("instagram".equals(platform)) {
            currentIgUser = target.startsWith("@") ? target : "@" + target;
            prefs.edit().putString("igUser", currentIgUser).apply();
        } else {
            currentChannel = target;
            prefs.edit().putString("channel", target).apply();
        }
        history.clear();
        loadedAvatarUrl = "";
        channelAvatar.setImageBitmap(null);
        initQuickWatchlist();
        syncNow(true);
    }

    private void syncNow(boolean resetHistory) {
        if (isSyncing) return;
        isSyncing = true;
        secondsLeft = pollIntervalSec;
        countdownLabel.setText("• Syncing...");
        livePill.setText("SYNCING");

        final boolean isIg = "instagram".equals(platform);
        final String target = isIg ? currentIgUser : currentChannel;
        final String key = apiKey;

        executor.execute(() -> {
            try {
                YouTubeClient.ChannelStats stats = isIg
                        ? YouTubeClient.fetchInstagram(target)
                        : YouTubeClient.fetchChannel(target, key);
                Bitmap avatarBmp = (!stats.avatarUrl.isEmpty() && !stats.avatarUrl.equals(loadedAvatarUrl))
                        ? YouTubeClient.fetchBitmap(stats.avatarUrl)
                        : null;

                mainHandler.post(() -> {
                    isSyncing = false;
                    secondsLeft = pollIntervalSec;
                    livePill.setText("LIVE • " + pollIntervalSec + "s");
                    if (isIg) {
                        statusSubtitle.setText("Instagram Live Feed");
                    } else {
                        statusSubtitle.setText("youtube-api-v3".equals(stats.source)
                                ? "YouTube Data API v3"
                                : "YouTube Live Feed");
                    }

                    currentTitle = stats.title;
                    channelTitle.setText(stats.title);
                    String subLine = (stats.handle.isEmpty() ? stats.channelId : stats.handle)
                            + (!isIg && !stats.channelId.isEmpty() ? " • " + stats.channelId : "");
                    channelHandle.setText(subLine);

                    if (avatarBmp != null) {
                        loadedAvatarUrl = stats.avatarUrl;
                        channelAvatar.setImageBitmap(avatarBmp);
                    }

                    if (isIg) {
                        kpiViewsText.setText("Following: " + Metrics.formatCompact(stats.followingCount));
                        kpiVideosText.setText("Posts: " + Metrics.formatNumber(stats.postCount));
                    } else {
                        kpiViewsText.setText(stats.viewCount >= 0
                                ? "Views: " + Metrics.formatCompact(stats.viewCount)
                                : "Views: API key optional");
                        kpiVideosText.setText("Videos: " + Metrics.formatNumber(stats.videoCount));
                    }

                    long prev = currentCount;
                    boolean initial = resetHistory || history.isEmpty();
                    int direction = 0;

                    if (initial) {
                        baselineStart = stats.subscriberCount;
                        currentCount = stats.subscriberCount;
                        history.clear();
                        history.add(new Metrics.Point(System.currentTimeMillis(), currentCount));
                        lastCelebratedMilestone = -1L;
                        addLog("Tracking " + stats.title + " (" + Metrics.formatNumber(currentCount) + ")");
                    } else {
                        long delta = stats.subscriberCount - prev;
                        direction = delta > 0 ? 1 : (delta < 0 ? -1 : 0);
                        currentCount = stats.subscriberCount;
                        history.add(new Metrics.Point(System.currentTimeMillis(), currentCount));
                        if (history.size() > 240) history.remove(0);

                        if (delta != 0) {
                            String sign = delta > 0 ? "+" : "";
                            String unit = isIg ? "followers" : "subscribers";
                            addLog((isIg ? "Follower" : "Subscriber") + " count updated: " + sign + Metrics.formatNumber(delta));
                            playChime();
                            if (delta > 0 && voiceEnabled) {
                                speak(stats.title + " reached " + Metrics.formatNumber(currentCount) + " " + unit + "!");
                            }
                        }

                        long goal = getActiveGoal();
                        if (prev < goal && currentCount >= goal && lastCelebratedMilestone != goal) {
                            lastCelebratedMilestone = goal;
                            addLog("MILESTONE REACHED: " + Metrics.formatNumber(goal));
                            YouTubeClient.SubAlert mAlert = new YouTubeClient.SubAlert();
                            mAlert.name = Metrics.formatNumber(goal) + (isIg ? " Followers!" : " Subscribers!");
                            mAlert.message = stats.title + " milestone reached!";
                            enqueueAlert(mAlert);
                        }
                    }

                    String syncTime = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
                    kpiLastSync.setText("Synced: " + syncTime);
                    countdownLabel.setText("• Next sync " + secondsLeft + "s");
                    updateTelemetryUI(direction);
                });
            } catch (Exception err) {
                mainHandler.post(() -> {
                    isSyncing = false;
                    secondsLeft = pollIntervalSec;
                    livePill.setText("RETRY • " + pollIntervalSec + "s");
                    countdownLabel.setText("• Retry in " + secondsLeft + "s");
                    addLog("Sync error: " + err.getMessage());
                });
            }
        });
    }

    private void pollServerAlerts() {
        if (serverUrl == null || serverUrl.trim().isEmpty()) return;
        final String url = serverUrl.trim();
        final long since = lastAlertId;
        executor.execute(() -> {
            try {
                YouTubeClient.AlertPollResult res = YouTubeClient.pollServerAlerts(url, since);
                mainHandler.post(() -> {
                    if (res.latestAlertId > lastAlertId) lastAlertId = res.latestAlertId;
                    for (YouTubeClient.SubAlert a : res.alerts) {
                        enqueueAlert(a);
                    }
                });
            } catch (Exception ignored) {
                // Silent when phone is not bridged to PC PulseSub server
            }
        });
    }

    private long getActiveGoal() {
        if (customGoalActive && customGoal > 0) return customGoal;
        return Metrics.getNextMilestone(currentCount);
    }

    private void updateTelemetryUI(int direction) {
        odometerView.setValue(currentCount, direction);

        long goal = getActiveGoal();
        long baseline = customGoalActive
                ? Math.min(baselineStart, Math.max(0L, goal - 100L))
                : Metrics.getPreviousMilestone(currentCount, goal);
        long span = Math.max(1L, goal - baseline);
        double pct = Math.max(0.0, Math.min(100.0, ((double) (currentCount - baseline) / span) * 100.0));
        long remaining = Math.max(0L, goal - currentCount);

        goalTitleText.setText("Target: " + Metrics.formatNumber(goal));
        goalRemainingText.setText(remaining == 0 ? "Goal reached!" : Metrics.formatNumber(remaining) + " left");
        goalPctText.setText(String.format(Locale.US, "%.1f%%", pct));
        goalProgressBar.setProgress((int) Math.round(pct * 10));

        long sessionGain = currentCount - baselineStart;
        String sign = sessionGain > 0 ? "+" : "";
        kpiSessionGain.setText(sign + Metrics.formatNumber(sessionGain));
        kpiSessionGain.setTextColor(sessionGain > 0 ? Color.parseColor("#4ADE80")
                : (sessionGain < 0 ? Color.parseColor("#F87171") : Color.parseColor("#F8FAFC")));

        double perMin = Metrics.computeSubsPerMinute(history);
        kpiVelocity.setText(String.format(Locale.US, "%.1f / min", perMin));

        Metrics.AwardTier award = Metrics.getCreatorAwardTier(currentCount);
        kpiAwardTier.setText(award.name);
        kpiAwardSub.setText(Metrics.formatCompact(award.threshold) + " threshold");

        if (remaining == 0) {
            kpiEta.setText("Reached!");
        } else if (perMin > 0.01) {
            long etaSec = Math.round((remaining / perMin) * 60.0);
            kpiEta.setText(Metrics.formatDuration(etaSec));
        } else {
            kpiEta.setText("—");
        }

        chartView.setPoints(history);
    }

    private void enqueueAlert(YouTubeClient.SubAlert alert) {
        alertQueue.add(alert);
        if (!isShowingAlert) showNextAlert();
    }

    private void showNextAlert() {
        YouTubeClient.SubAlert next = alertQueue.poll();
        if (next == null) {
            isShowingAlert = false;
            subAlertBanner.setVisibility(View.GONE);
            return;
        }
        isShowingAlert = true;
        subAlertBadge.setText(next.name.substring(0, 1).toUpperCase(Locale.US));
        subAlertName.setText("Welcome, " + next.name + "!");
        subAlertSubtext.setText(next.message != null && !next.message.isEmpty()
                ? next.message
                : "Subscribed to " + currentTitle);
        subAlertBanner.setVisibility(View.VISIBLE);

        addLog("Announced subscriber: " + next.name);
        playChime();
        if (voiceEnabled) {
            String spoken = voiceTemplate
                    .replace("{name}", next.name)
                    .replace("{channel}", currentTitle);
            mainHandler.postDelayed(() -> speak(spoken), 250);
        }

        mainHandler.postDelayed(() -> {
            subAlertBanner.setVisibility(View.GONE);
            mainHandler.postDelayed(this::showNextAlert, 350);
        }, 4600);
    }

    private void openSettingsDialog() {
        View view = LayoutInflater.from(this).inflate(R.layout.dialog_settings, null);
        EditText dlgChannel = view.findViewById(R.id.dlgChannelInput);
        EditText dlgApiKey = view.findViewById(R.id.dlgApiKeyInput);
        EditText dlgInterval = view.findViewById(R.id.dlgIntervalInput);
        EditText dlgVoiceTpl = view.findViewById(R.id.dlgVoiceTemplateInput);
        EditText dlgServerUrl = view.findViewById(R.id.dlgServerUrlInput);
        CheckBox dlgSound = view.findViewById(R.id.dlgSoundCheck);
        CheckBox dlgVoice = view.findViewById(R.id.dlgVoiceCheck);
        EditText dlgTestName = view.findViewById(R.id.dlgTestNameInput);
        Button dlgBtnTest = view.findViewById(R.id.dlgBtnTestAlert);

        dlgChannel.setText(currentChannel);
        dlgApiKey.setText(apiKey);
        dlgInterval.setText(String.valueOf(pollIntervalSec));
        dlgVoiceTpl.setText(voiceTemplate);
        dlgServerUrl.setText(serverUrl);
        dlgSound.setChecked(soundEnabled);
        dlgVoice.setChecked(voiceEnabled);

        dlgBtnTest.setOnClickListener(v -> {
            String n = dlgTestName.getText().toString().trim();
            if (n.isEmpty()) n = "Rohan";
            voiceTemplate = dlgVoiceTpl.getText().toString().trim();
            if (voiceTemplate.isEmpty()) voiceTemplate = "New subscriber! Welcome {name}!";
            soundEnabled = dlgSound.isChecked();
            voiceEnabled = dlgVoice.isChecked();
            YouTubeClient.SubAlert test = new YouTubeClient.SubAlert();
            test.name = n;
            test.message = "Welcome to " + currentTitle + "!";
            enqueueAlert(test);
        });

        new AlertDialog.Builder(this)
                .setTitle("PulseSub Settings")
                .setView(view)
                .setPositiveButton("Save & Sync", (d, w) -> {
                    String nextCh = dlgChannel.getText().toString().trim();
                    if (nextCh.isEmpty()) nextCh = currentChannel;
                    boolean changed = !nextCh.equalsIgnoreCase(currentChannel);

                    currentChannel = nextCh;
                    apiKey = dlgApiKey.getText().toString().trim();
                    try {
                        pollIntervalSec = Math.max(5, Integer.parseInt(dlgInterval.getText().toString().trim()));
                    } catch (NumberFormatException ignored) {}
                    voiceTemplate = dlgVoiceTpl.getText().toString().trim();
                    if (voiceTemplate.isEmpty()) voiceTemplate = "New subscriber! Welcome {name}!";
                    serverUrl = dlgServerUrl.getText().toString().trim();
                    soundEnabled = dlgSound.isChecked();
                    voiceEnabled = dlgVoice.isChecked();

                    prefs.edit()
                            .putString("channel", currentChannel)
                            .putString("apiKey", apiKey)
                            .putInt("pollIntervalSec", pollIntervalSec)
                            .putString("voiceTemplate", voiceTemplate)
                            .putString("serverUrl", serverUrl)
                            .putBoolean("soundEnabled", soundEnabled)
                            .putBoolean("voiceEnabled", voiceEnabled)
                            .apply();

                    updateVoiceIcon();
                    initQuickWatchlist();
                    if (changed) history.clear();
                    syncNow(changed);
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void addLog(String msg) {
        String ts = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        logs.add(0, "[" + ts + "] " + msg);
        if (logs.size() > 10) logs.remove(logs.size() - 1);
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < logs.size(); i++) {
            if (i > 0) sb.append('\n');
            sb.append(logs.get(i));
        }
        logFeedText.setText(sb.toString());
    }

    private void updateVoiceIcon() {
        btnVoiceToggle.setText((soundEnabled || voiceEnabled) ? "🔊" : "🔇");
    }

    private void playChime() {
        if (soundEnabled && toneGen != null) {
            try {
                toneGen.startTone(ToneGenerator.TONE_PROP_BEEP2, 180);
            } catch (Exception ignored) {}
        }
    }

    private void speak(String text) {
        if (ttsReady && tts != null && text != null && !text.isEmpty()) {
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pulsesub_alert");
        }
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS) {
            int res = tts.setLanguage(Locale.US);
            ttsReady = (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED);
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        mainHandler.removeCallbacksAndMessages(null);
        executor.shutdownNow();
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        if (toneGen != null) toneGen.release();
    }
}
