import {
  computeGrowthMetrics,
  formatCompactNumber,
  formatDuration,
  getCreatorAwardTier,
  getNextMilestone,
  getPreviousMilestone,
} from '/lib/metrics.js';
import { soundEngine } from '/lib/audio.js';
import { OdometerDisplay } from '/lib/odometer.js';
import { LiveChart } from '/lib/chart.js';

const STORAGE_KEY = 'pulsesub_mexxz_config_v3';

const DEFAULT_WATCHLIST = [
  { channelId: 'UCoUGcEuOdMYfs6BWpnH4ADw', handle: '@mexxz_editz', title: 'Lord is Back 🔥', avatarUrl: '', subscriberText: '' },
  { channelId: 'UCX6OQ3DkcsbYNE6H8uQQuVA', handle: '@MrBeast', title: 'MrBeast', avatarUrl: '', subscriberText: '' },
  { channelId: 'UCBJycsmduvYEL83R_U4JriQ', handle: '@mkbhd', title: 'Marques Brownlee', avatarUrl: '', subscriberText: '' },
  { channelId: 'UCHnyfMqiRRG1u-2MsSQLbXA', handle: '@veritasium', title: 'Veritasium', avatarUrl: '', subscriberText: '' },
];

const DEFAULT_CONFIG = {
  platform: 'youtube', // 'youtube' | 'instagram'
  channel: '@mexxz_editz',
  igUsername: 'instagram',
  ytApiKey: '',
  pollIntervalSec: 15,
  goalMode: 'auto',
  customGoal: 0,
  soundEnabled: true,
  voiceEnabled: true,
  milestoneSoundEnabled: true,
  soundVolume: 0.8,
  voiceTemplate: 'New subscriber! Welcome {name}!',
  obsBg: 'transparent',
  watchlist: DEFAULT_WATCHLIST,
};

function loadConfig() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    saved = {};
  }
  const params = new URLSearchParams(window.location.search);
  const cfg = {
    ...DEFAULT_CONFIG,
    ...saved,
    watchlist: Array.isArray(saved.watchlist) && saved.watchlist.length ? saved.watchlist : DEFAULT_WATCHLIST,
  };

  if (params.get('bg')) cfg.obsBg = params.get('bg');
  if (params.get('channel')) cfg.channel = params.get('channel');
  if (params.get('goal')) {
    const g = Number(params.get('goal'));
    if (Number.isFinite(g) && g > 0) {
      cfg.goalMode = 'custom';
      cfg.customGoal = Math.floor(g);
    }
  }
  return cfg;
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota
  }
}

const el = {
  searchContainer: document.getElementById('searchContainer'),
  channelSearchForm: document.getElementById('channelSearchForm'),
  channelSearchInput: document.getElementById('channelSearchInput'),
  searchDropdown: document.getElementById('searchDropdown'),

  platformYtBtn: document.getElementById('platformYtBtn'),
  platformIgBtn: document.getElementById('platformIgBtn'),
  odometerCaption: document.getElementById('odometerCaption'),

  connectionPill: document.getElementById('connectionPill'),
  connectionPillText: document.getElementById('connectionPillText'),
  syncNowBtn: document.getElementById('syncNowBtn'),
  voiceToggleBtn: document.getElementById('voiceToggleBtn'),
  voiceToggleIcon: document.getElementById('voiceToggleIcon'),
  obsPreviewBtn: document.getElementById('obsPreviewBtn'),
  exitObsBtn: document.getElementById('exitObsBtn'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),

  subAlertBanner: document.getElementById('subAlertBanner'),
  subAlertAvatar: document.getElementById('subAlertAvatar'),
  subAlertInitials: document.getElementById('subAlertInitials'),
  subAlertName: document.getElementById('subAlertName'),
  subAlertSubtext: document.getElementById('subAlertSubtext'),

  heroBanner: document.getElementById('heroBanner'),
  channelAvatar: document.getElementById('channelAvatar'),
  channelAvatarFallback: document.getElementById('channelAvatarFallback'),
  channelTitle: document.getElementById('channelTitle'),
  channelHandle: document.getElementById('channelHandle'),
  sourceBadge: document.getElementById('sourceBadge'),
  pinChannelBtn: document.getElementById('pinChannelBtn'),
  viewsChip: document.getElementById('viewsChip'),
  viewsValue: document.getElementById('viewsValue'),
  videosChip: document.getElementById('videosChip'),
  videosValue: document.getElementById('videosValue'),
  heroDeltaValue: document.getElementById('heroDeltaValue'),

  odometer: document.getElementById('odometer'),
  countdownText: document.getElementById('countdownText'),

  goalTagBadge: document.getElementById('goalTagBadge'),
  goalTitleText: document.getElementById('goalTitleText'),
  goalRemainingText: document.getElementById('goalRemainingText'),
  goalPctText: document.getElementById('goalPctText'),
  goalProgressBar: document.getElementById('goalProgressBar'),
  goalMeterFill: document.getElementById('goalMeterFill'),
  goalStartLabel: document.getElementById('goalStartLabel'),
  goalEndLabel: document.getElementById('goalEndLabel'),
  quickGoalInput: document.getElementById('quickGoalInput'),
  applyQuickGoalBtn: document.getElementById('applyQuickGoalBtn'),
  autoGoalBtn: document.getElementById('autoGoalBtn'),

  kpiSessionGain: document.getElementById('kpiSessionGain'),
  kpiSessionSub: document.getElementById('kpiSessionSub'),
  kpiRatePerMin: document.getElementById('kpiRatePerMin'),
  kpiRatePerHour: document.getElementById('kpiRatePerHour'),
  kpiAwardTier: document.getElementById('kpiAwardTier'),
  kpiAwardSub: document.getElementById('kpiAwardSub'),
  kpiEta: document.getElementById('kpiEta'),
  kpiSyncMeta: document.getElementById('kpiSyncMeta'),

  liveChart: document.getElementById('liveChart'),
  chartTooltip: document.getElementById('chartTooltip'),
  chartSubtitle: document.getElementById('chartSubtitle'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),

  oauthStatusLine: document.getElementById('oauthStatusLine'),
  connectOauthQuickBtn: document.getElementById('connectOauthQuickBtn'),
  recentSubscribersList: document.getElementById('recentSubscribersList'),

  watchlistGrid: document.getElementById('watchlistGrid'),
  activityFeed: document.getElementById('activityFeed'),

  settingsModal: document.getElementById('settingsModal'),
  settingsForm: document.getElementById('settingsForm'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
  ytChannelInput: document.getElementById('ytChannelInput'),
  ytIntervalSelect: document.getElementById('ytIntervalSelect'),
  ytApiKeyInput: document.getElementById('ytApiKeyInput'),
  oauthRedirectOutput: document.getElementById('oauthRedirectOutput'),
  copyRedirectBtn: document.getElementById('copyRedirectBtn'),
  oauthClientIdInput: document.getElementById('oauthClientIdInput'),
  oauthClientSecretInput: document.getElementById('oauthClientSecretInput'),
  saveAndConnectOauthBtn: document.getElementById('saveAndConnectOauthBtn'),
  disconnectOauthBtn: document.getElementById('disconnectOauthBtn'),
  oauthModalBadge: document.getElementById('oauthModalBadge'),

  soundEnabledInput: document.getElementById('soundEnabledInput'),
  voiceEnabledInput: document.getElementById('voiceEnabledInput'),
  milestoneSoundInput: document.getElementById('milestoneSoundInput'),
  soundVolumeInput: document.getElementById('soundVolumeInput'),
  volumePctLabel: document.getElementById('volumePctLabel'),
  voiceTemplateInput: document.getElementById('voiceTemplateInput'),
  testSubNameInput: document.getElementById('testSubNameInput'),
  testSubAlertBtn: document.getElementById('testSubAlertBtn'),

  obsBgSelect: document.getElementById('obsBgSelect'),
  obsUrlOutput: document.getElementById('obsUrlOutput'),
  copyObsUrlBtn: document.getElementById('copyObsUrlBtn'),

  milestoneToast: document.getElementById('milestoneToast'),
  milestoneToastText: document.getElementById('milestoneToastText'),
  confettiCanvas: document.getElementById('confettiCanvas'),
};

const config = loadConfig();
const urlParams = new URLSearchParams(window.location.search);
const launchedAsObs = urlParams.get('obs') === '1';

const state = {
  count: 0,
  baselineStart: 0,
  history: [],
  feed: [],
  obsMode: launchedAsObs,
  lastCelebratedMilestone: null,
  secondsLeft: config.pollIntervalSec,
  tickerId: null,
  alertTickerId: null,
  searchTimerId: null,
  isSyncing: false,
  lastSyncAt: null,
  lastAlertId: 0,
  oauthConnected: false,
  alertQueue: [],
  isShowingAlert: false,
  channelMeta: {
    channelId: '',
    title: 'Lord is Back 🔥',
    handle: config.channel,
    avatarUrl: '',
    bannerUrl: '',
    views: null,
    videos: 0,
    source: 'youtube-public',
  },
};

const odometer = new OdometerDisplay(el.odometer);
const chart = new LiveChart(el.liveChart, el.chartTooltip);

// Confetti particle overlay
let confettiParticles = [];
let confettiAnimId = null;

function launchConfetti() {
  const canvas = el.confettiCanvas;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ['#ff0033', '#f59e0b', '#22c55e', '#38bdf8', '#ffffff'];
  confettiParticles = Array.from({ length: 90 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * 140,
    vx: (Math.random() - 0.5) * 6,
    vy: 3 + Math.random() * 5,
    size: 5 + Math.random() * 6,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.2,
    life: 0,
  }));

  if (confettiAnimId) cancelAnimationFrame(confettiAnimId);

  const step = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    confettiParticles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      p.rot += p.vRot;
      p.life += 1;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, 1 - p.life / 170);
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      ctx.restore();
    });

    confettiParticles = confettiParticles.filter((p) => p.y < canvas.height + 30 && p.life < 170);
    if (confettiParticles.length > 0) {
      confettiAnimId = requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      confettiAnimId = null;
    }
  };
  confettiAnimId = requestAnimationFrame(step);
}

let toastTimer = null;
function showMilestoneToast(text) {
  el.milestoneToastText.textContent = text;
  el.milestoneToast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.milestoneToast.hidden = true;
  }, 5000);
}

// Named Subscriber Announcement Queue
function enqueueSubscriberAlert(alert) {
  state.alertQueue.push(alert);
  if (!state.isShowingAlert) {
    processNextAlert();
  }
}

function processNextAlert() {
  const next = state.alertQueue.shift();
  if (!next) {
    state.isShowingAlert = false;
    el.subAlertBanner.hidden = true;
    return;
  }

  state.isShowingAlert = true;
  el.subAlertName.textContent = `Welcome, ${next.name}!`;
  el.subAlertSubtext.textContent =
    next.message || `Just subscribed to ${state.channelMeta.title}`;

  if (next.avatarUrl) {
    el.subAlertAvatar.src = next.avatarUrl;
    el.subAlertAvatar.hidden = false;
    el.subAlertInitials.hidden = true;
  } else {
    el.subAlertAvatar.hidden = true;
    el.subAlertInitials.hidden = false;
    el.subAlertInitials.textContent = (next.name[0] || '★').toUpperCase();
  }

  el.subAlertBanner.hidden = false;
  launchConfetti();

  if (config.soundEnabled) {
    soundEngine.playSubGain(config.soundVolume, 10);
  }
  if (config.voiceEnabled) {
    const spoken = (config.voiceTemplate || 'New subscriber! Welcome {name}!')
      .replace(/\{name\}/gi, next.name)
      .replace(/\{channel\}/gi, state.channelMeta.title);
    setTimeout(() => {
      soundEngine.speakAnnouncement(spoken, config.soundVolume);
    }, 280);
  }

  addFeedItem(`New sub: ${next.name}`, next.source === 'youtube-oauth' ? 'YOUTUBE' : 'ALERT');

  setTimeout(() => {
    el.subAlertBanner.hidden = true;
    setTimeout(processNextAlert, 350);
  }, 4800);
}

function renderRecentSubscribers(items, oauthConnected, oauthError) {
  state.oauthConnected = Boolean(oauthConnected);

  if (oauthConnected) {
    el.oauthStatusLine.textContent = oauthError
      ? `OAuth note: ${oauthError}`
      : 'YouTube OAuth connected — announcing new public subscribers automatically.';
    el.connectOauthQuickBtn.textContent = 'OAuth Settings';
  } else {
    el.oauthStatusLine.textContent =
      'Connect YouTube OAuth (in API & Alerts) to auto-announce real subscriber names.';
    el.connectOauthQuickBtn.textContent = 'Connect YouTube OAuth';
  }

  el.recentSubscribersList.innerHTML = '';
  if (!items || items.length === 0) {
    const li = document.createElement('li');
    li.className = 'recent-sub-empty';
    li.textContent = oauthConnected
      ? 'Waiting for new public subscribers...'
      : 'No named subscriber events yet.';
    el.recentSubscribersList.appendChild(li);
    return;
  }

  items.slice(0, 8).forEach((sub) => {
    const li = document.createElement('li');
    li.className = 'recent-sub-card';

    const img = document.createElement('img');
    img.className = 'recent-sub-avatar';
    img.alt = sub.name;
    if (sub.avatarUrl) img.src = sub.avatarUrl;
    else img.style.visibility = 'hidden';

    const info = document.createElement('div');
    info.style.minWidth = '0';
    const nameEl = document.createElement('div');
    nameEl.className = 'watch-title';
    nameEl.textContent = sub.name;
    const timeEl = document.createElement('div');
    timeEl.className = 'watch-handle';
    timeEl.textContent = new Date(sub.ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    info.append(nameEl, timeEl);

    li.append(img, info);
    el.recentSubscribersList.appendChild(li);
  });
}

async function pollSubscriberAlerts() {
  try {
    const res = await fetch(`/api/subscribers/recent?sinceId=${state.lastAlertId}`);
    if (!res.ok) return;
    const data = await res.json();

    if (typeof data.latestAlertId === 'number' && data.latestAlertId > state.lastAlertId) {
      state.lastAlertId = data.latestAlertId;
    }
    if (Array.isArray(data.alerts) && data.alerts.length > 0) {
      data.alerts.forEach((a) => enqueueSubscriberAlert(a));
    }
    renderRecentSubscribers(data.recentSubscribers, data.oauthConnected, data.oauthError);
  } catch {
    // ignore transient poll errors
  }
}

function addFeedItem(label, badgeText = '') {
  const timeStr = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  state.feed.unshift({ label, badgeText, timeStr });
  if (state.feed.length > 35) state.feed.length = 35;
  renderFeed();
}

function renderFeed() {
  el.activityFeed.innerHTML = '';
  state.feed.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'feed-item';

    const left = document.createElement('span');
    left.textContent = item.label;

    const right = document.createElement('span');
    right.className = 'feed-item-time';
    right.textContent = item.badgeText ? `${item.badgeText} • ${item.timeStr}` : item.timeStr;

    li.append(left, right);
    el.activityFeed.appendChild(li);
  });
}

function isPinned(channelId, handle) {
  return config.watchlist.some(
    (w) =>
      (channelId && w.channelId === channelId) ||
      (handle && w.handle?.toLowerCase() === handle.toLowerCase())
  );
}

function renderWatchlist() {
  el.watchlistGrid.innerHTML = '';
  config.watchlist.forEach((item) => {
    const active =
      (state.channelMeta.channelId && item.channelId === state.channelMeta.channelId) ||
      (item.handle && item.handle.toLowerCase() === String(config.channel).toLowerCase());

    const row = document.createElement('div');
    row.className = `watch-item${active ? ' is-active' : ''}`;
    row.addEventListener('click', (e) => {
      if (e.target.closest('.watch-remove')) return;
      switchChannel(item.handle || item.channelId);
    });

    const left = document.createElement('div');
    left.className = 'watch-item-main';

    const avatar = document.createElement('img');
    avatar.className = 'watch-avatar';
    avatar.alt = item.title;
    if (item.avatarUrl) avatar.src = item.avatarUrl;
    else avatar.style.visibility = 'hidden';

    const meta = document.createElement('div');
    meta.style.minWidth = '0';
    const titleEl = document.createElement('div');
    titleEl.className = 'watch-title';
    titleEl.textContent = item.title || item.handle;
    const handleEl = document.createElement('div');
    handleEl.className = 'watch-handle';
    handleEl.textContent = item.handle || item.channelId;
    meta.append(titleEl, handleEl);

    left.append(avatar, meta);

    const right = document.createElement('div');
    right.className = 'watch-right';

    if (item.subscriberText) {
      const countEl = document.createElement('span');
      countEl.className = 'watch-count';
      countEl.textContent = item.subscriberText.replace(/\s*subscribers?/i, '');
      right.appendChild(countEl);
    }

    if (config.watchlist.length > 1) {
      const removeBtn = document.createElement('button');
      removeBtn.className = 'watch-remove';
      removeBtn.type = 'button';
      removeBtn.title = 'Remove from watchlist';
      removeBtn.textContent = '✕';
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        config.watchlist = config.watchlist.filter(
          (w) => w.channelId !== item.channelId && w.handle !== item.handle
        );
        saveConfig(config);
        renderWatchlist();
        updateUI(0);
      });
      right.appendChild(removeBtn);
    }

    row.append(left, right);
    el.watchlistGrid.appendChild(row);
  });
}

function getActiveGoal() {
  if (config.goalMode === 'custom' && config.customGoal > 0) {
    return config.customGoal;
  }
  return getNextMilestone(state.count);
}

function getActiveBaseline(goal) {
  if (config.goalMode === 'custom') {
    const autoPrev = getPreviousMilestone(state.baselineStart, goal);
    return Math.min(state.baselineStart, autoPrev < goal ? autoPrev : Math.max(0, goal - 100));
  }
  return getPreviousMilestone(state.count, goal);
}

function setConnectionStatus(cls, text) {
  el.connectionPill.className = `status-pill ${cls}`;
  el.connectionPillText.textContent = text;
}

function updateUI(direction = 0) {
  const goal = getActiveGoal();
  const baseline = getActiveBaseline(goal);
  const metrics = computeGrowthMetrics(state.history, goal, baseline);
  const award = getCreatorAwardTier(state.count);

  odometer.setValue(state.count, direction);

  el.channelTitle.textContent = state.channelMeta.title;
  el.channelHandle.textContent = [state.channelMeta.handle, state.channelMeta.channelId]
    .filter(Boolean)
    .join(' • ');

  const isIg = config.platform === 'instagram';
  el.platformYtBtn.className = `platform-btn${!isIg ? ' is-active' : ''}`;
  el.platformIgBtn.className = `platform-btn${isIg ? ' is-ig-active' : ''}`;
  el.odometerCaption.textContent = isIg ? 'FOLLOWERS' : 'SUBSCRIBERS';
  el.channelSearchInput.placeholder = isIg
    ? 'Enter Instagram @username or profile URL...'
    : 'Search any YouTube channel, @handle, URL, or UC ID...';

  el.sourceBadge.textContent = isIg
    ? state.channelMeta.source === 'instagram-graph-api'
      ? 'Instagram Graph API'
      : 'Instagram Live'
    : state.channelMeta.source === 'youtube-api-v3'
      ? 'YouTube API v3'
      : 'YouTube Live Feed';

  if (state.channelMeta.bannerUrl) {
    el.heroBanner.style.backgroundImage = `url("${state.channelMeta.bannerUrl}")`;
  } else {
    el.heroBanner.style.backgroundImage = 'none';
  }

  if (state.channelMeta.avatarUrl) {
    el.channelAvatar.src = state.channelMeta.avatarUrl;
    el.channelAvatar.hidden = false;
    el.channelAvatarFallback.hidden = true;
  } else {
    el.channelAvatar.hidden = true;
    el.channelAvatarFallback.hidden = false;
    const initials = (state.channelMeta.title || 'YT')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    el.channelAvatarFallback.textContent = initials || 'YT';
  }

  const pinned = isPinned(state.channelMeta.channelId, state.channelMeta.handle);
  el.pinChannelBtn.textContent = pinned ? 'Pinned ✓' : '+ Pin';

  if (isIg) {
    el.viewsChip.hidden = false;
    el.viewsChip.querySelector('.chip-label').textContent = 'Following';
    el.viewsValue.textContent = formatCompactNumber(state.channelMeta.following || 0);
    el.videosChip.querySelector('.chip-label').textContent = 'Posts';
    el.videosValue.textContent = state.channelMeta.posts
      ? state.channelMeta.posts.toLocaleString('en-US')
      : '—';
  } else {
    el.viewsChip.querySelector('.chip-label').textContent = 'Total Views';
    el.videosChip.querySelector('.chip-label').textContent = 'Videos';
    if (state.channelMeta.views !== null && state.channelMeta.views !== undefined) {
      el.viewsChip.hidden = false;
      el.viewsValue.textContent = formatCompactNumber(state.channelMeta.views);
    } else {
      el.viewsChip.hidden = true;
    }

    el.videosValue.textContent = state.channelMeta.videos
      ? state.channelMeta.videos.toLocaleString('en-US')
      : '—';
  }

  const sign = metrics.sessionGain > 0 ? '+' : '';
  const deltaStr = `${sign}${metrics.sessionGain.toLocaleString('en-US')}`;
  el.heroDeltaValue.textContent = deltaStr;
  el.heroDeltaValue.className =
    metrics.sessionGain > 0 ? 'delta-up' : metrics.sessionGain < 0 ? 'delta-down' : 'delta-neutral';

  el.goalTagBadge.textContent = config.goalMode === 'custom' ? 'CUSTOM GOAL' : 'NEXT MILESTONE';
  el.goalTitleText.textContent = `Target: ${goal.toLocaleString('en-US')}`;
  el.goalRemainingText.textContent =
    metrics.remainingToGoal === 0
      ? 'Target Reached'
      : `${metrics.remainingToGoal.toLocaleString('en-US')} remaining`;
  el.goalPctText.textContent = `${metrics.progressPct.toFixed(1)}%`;
  el.goalMeterFill.style.width = `${metrics.progressPct.toFixed(2)}%`;
  el.goalProgressBar.setAttribute('aria-valuenow', String(Math.round(metrics.progressPct)));
  el.goalStartLabel.textContent = `Baseline: ${baseline.toLocaleString('en-US')}`;
  el.goalEndLabel.textContent = `Target: ${goal.toLocaleString('en-US')}`;

  if (document.activeElement !== el.quickGoalInput) {
    el.quickGoalInput.value = String(goal);
  }

  el.kpiSessionGain.textContent = deltaStr;
  el.kpiSessionSub.textContent = `Baseline ${state.baselineStart.toLocaleString('en-US')}`;
  el.kpiRatePerMin.textContent = `${metrics.subsPerMinute.toFixed(1)} / min`;
  el.kpiRatePerHour.textContent = `${Math.round(metrics.subsPerHour).toLocaleString('en-US')} / hr`;
  el.kpiAwardTier.textContent = award.name;
  el.kpiAwardSub.textContent = `${formatCompactNumber(award.threshold)} threshold`;
  el.kpiEta.textContent = formatDuration(metrics.etaSeconds);
  el.kpiSyncMeta.textContent = state.lastSyncAt
    ? `Synced ${new Date(state.lastSyncAt).toLocaleTimeString()}`
    : 'Syncing...';

  el.voiceToggleIcon.textContent = config.soundEnabled || config.voiceEnabled ? '🔊' : '🔇';
  chart.setPoints(state.history);
}

async function pollYouTube({ resetHistory = false } = {}) {
  if (state.isSyncing) return;
  state.isSyncing = true;
  state.secondsLeft = config.pollIntervalSec;
  el.countdownText.textContent = 'Syncing...';
  setConnectionStatus('is-loading', 'SYNCING...');

  try {
    const isIg = config.platform === 'instagram';
    const endpoint = isIg
      ? `/api/instagram?${new URLSearchParams({ username: config.igUsername || 'instagram' }).toString()}`
      : `/api/youtube?${new URLSearchParams({ channel: config.channel, apiKey: config.ytApiKey || '' }).toString()}`;

    const res = await fetch(endpoint);
    const data = await res.json();

    if (!res.ok) {
      setConnectionStatus('is-error', 'SYNC ERROR');
      el.countdownText.textContent = `Retry in ${config.pollIntervalSec}s`;
      addFeedItem(data.error || 'Sync failed', 'ERROR');
      return;
    }

    const liveCount = isIg ? Number(data.followerCount || 0) : Number(data.subscriberCount || 0);
    const prevCount = state.count;
    const isInitial = resetHistory || state.history.length === 0;

    state.channelMeta = {
      channelId: isIg ? data.username : data.channelId,
      title: data.title,
      handle: data.handle || data.channelId || data.username,
      avatarUrl: data.avatarUrl,
      bannerUrl: data.bannerUrl || '',
      views: data.viewCount,
      videos: data.videoCount,
      following: data.followingCount || 0,
      posts: data.postCount || 0,
      source: data.source || (isIg ? 'instagram-public' : 'youtube-public'),
    };
    state.lastSyncAt = Date.now();

    if (!isIg) {
      const watchEntry = config.watchlist.find(
        (w) =>
          (data.channelId && w.channelId === data.channelId) ||
          (data.handle && w.handle?.toLowerCase() === data.handle.toLowerCase())
      );
      if (watchEntry) {
        watchEntry.channelId = data.channelId || watchEntry.channelId;
        watchEntry.title = data.title;
        watchEntry.handle = data.handle || watchEntry.handle;
        watchEntry.avatarUrl = data.avatarUrl || watchEntry.avatarUrl;
        watchEntry.subscriberText = data.subscriberText || formatCompactNumber(liveCount);
        saveConfig(config);
        renderWatchlist();
      }
    }

    if (isInitial) {
      state.baselineStart = liveCount;
      state.count = liveCount;
      state.history = [{ ts: Date.now(), count: liveCount }];
      state.lastCelebratedMilestone = null;
      addFeedItem(`Tracking ${data.title}`, formatCompactNumber(liveCount));
      updateUI(0);
    } else {
      const safeNew = Math.max(0, Math.floor(liveCount));
      const delta = safeNew - prevCount;
      const direction = delta > 0 ? 1 : delta < 0 ? -1 : 0;

      state.count = safeNew;
      state.history.push({ ts: Date.now(), count: safeNew });
      if (state.history.length > 240) state.history.shift();

      if (delta !== 0) {
        const deltaLabel =
          delta > 0 ? `+${delta.toLocaleString('en-US')}` : delta.toLocaleString('en-US');
        addFeedItem(isIg ? 'Follower count updated' : 'Subscriber count updated', deltaLabel);
        if (config.soundEnabled) {
          if (delta > 0) soundEngine.playSubGain(config.soundVolume, delta);
          else soundEngine.playSubLoss(config.soundVolume);
        }
        if (delta > 0 && config.voiceEnabled && !state.oauthConnected) {
          const unit = isIg ? 'followers' : 'subscribers';
          soundEngine.speakAnnouncement(
            `${data.title} reached ${safeNew.toLocaleString('en-US')} ${unit}!`,
            config.soundVolume
          );
        }
      }

      const activeGoal = getActiveGoal();
      if (
        prevCount < activeGoal &&
        safeNew >= activeGoal &&
        state.lastCelebratedMilestone !== activeGoal
      ) {
        state.lastCelebratedMilestone = activeGoal;
        const unitLabel = isIg ? 'Followers' : 'Subscribers';
        showMilestoneToast(`${activeGoal.toLocaleString('en-US')} ${unitLabel} Reached!`);
        addFeedItem(`Milestone reached: ${activeGoal.toLocaleString('en-US')}`, 'MILESTONE');
        launchConfetti();
        if (config.milestoneSoundEnabled && config.soundEnabled) {
          soundEngine.playMilestoneFanfare(config.soundVolume);
        }
      }

      updateUI(direction);
    }

    setConnectionStatus('is-live', `LIVE • ${config.pollIntervalSec}s`);
    el.chartSubtitle.textContent = `${data.title} • Polling every ${config.pollIntervalSec}s`;
  } catch (err) {
    setConnectionStatus('is-error', 'OFFLINE');
    addFeedItem(`Network error: ${err.message}`, 'ERROR');
  } finally {
    state.isSyncing = false;
    state.secondsLeft = config.pollIntervalSec;
    el.countdownText.textContent = `Next sync in ${state.secondsLeft}s`;
  }
}

function startPollingLoop() {
  if (state.tickerId) clearInterval(state.tickerId);
  if (state.alertTickerId) clearInterval(state.alertTickerId);
  state.secondsLeft = config.pollIntervalSec;

  state.tickerId = setInterval(() => {
    if (state.isSyncing) return;
    state.secondsLeft -= 1;
    if (state.secondsLeft <= 0) {
      pollYouTube();
    } else {
      el.countdownText.textContent = `Next sync in ${state.secondsLeft}s`;
    }
  }, 1000);

  // Poll named alerts & OAuth subscribers every 5s
  state.alertTickerId = setInterval(pollSubscriberAlerts, 5000);
}

function switchPlatform(platform) {
  if (config.platform === platform) return;
  config.platform = platform;
  saveConfig(config);
  el.searchDropdown.hidden = true;
  state.history = [];
  state.feed = [];
  state.count = 0;
  pollYouTube({ resetHistory: true });
}

function switchChannel(channelTarget) {
  const next = String(channelTarget || '').trim();
  if (!next) return;
  if (config.platform === 'instagram') {
    config.igUsername = next.replace(/^@/, '');
  } else {
    config.channel = next;
  }
  saveConfig(config);
  el.searchDropdown.hidden = true;
  el.channelSearchInput.value = '';
  state.history = [];
  state.feed = [];
  renderWatchlist();
  pollYouTube({ resetHistory: true });
}

async function runChannelSearch(query) {
  if (config.platform === 'instagram') {
    el.searchDropdown.hidden = true;
    return;
  }
  const q = query.trim();
  if (q.length < 2 || q.includes('youtube.com/')) {
    el.searchDropdown.hidden = true;
    return;
  }

  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    if (!res.ok) return;
    const data = await res.json();
    const results = data.results || [];

    if (!results.length) {
      el.searchDropdown.hidden = true;
      return;
    }

    el.searchDropdown.innerHTML = '';
    results.forEach((ch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-item';
      btn.addEventListener('click', () => {
        switchChannel(ch.handle || ch.channelId);
      });

      const left = document.createElement('div');
      left.className = 'search-item-left';

      const img = document.createElement('img');
      img.className = 'search-item-avatar';
      img.src = ch.avatarUrl;
      img.alt = ch.title;

      const textWrap = document.createElement('div');
      textWrap.style.minWidth = '0';
      const title = document.createElement('div');
      title.className = 'search-item-title';
      title.textContent = ch.title;
      const sub = document.createElement('div');
      sub.className = 'search-item-sub';
      sub.textContent = ch.handle || ch.channelId;
      textWrap.append(title, sub);

      left.append(img, textWrap);

      const subs = document.createElement('span');
      subs.className = 'search-item-subs';
      subs.textContent = ch.subscriberText || '';

      btn.append(left, subs);
      el.searchDropdown.appendChild(btn);
    });

    el.searchDropdown.hidden = false;
  } catch {
    el.searchDropdown.hidden = true;
  }
}

function applyObsMode() {
  document.body.classList.toggle('obs-mode', state.obsMode);
  document.body.classList.remove('obs-bg-transparent', 'obs-bg-dark', 'obs-bg-chroma');
  if (state.obsMode) {
    document.body.classList.add(`obs-bg-${config.obsBg || 'transparent'}`);
  }
  el.exitObsBtn.hidden = !state.obsMode || launchedAsObs;
}

function updateObsUrlPreview() {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('obs', '1');
  url.searchParams.set('bg', el.obsBgSelect.value || config.obsBg);
  url.searchParams.set('channel', el.ytChannelInput.value.trim() || config.channel);
  if (config.goalMode === 'custom' && config.customGoal > 0) {
    url.searchParams.set('goal', String(config.customGoal));
  }
  el.obsUrlOutput.value = url.toString();
}

async function openSettingsModal() {
  el.ytChannelInput.value = config.channel;
  el.ytIntervalSelect.value = String(config.pollIntervalSec);
  el.ytApiKeyInput.value = config.ytApiKey;
  el.soundEnabledInput.checked = config.soundEnabled;
  el.voiceEnabledInput.checked = config.voiceEnabled;
  el.milestoneSoundInput.checked = config.milestoneSoundEnabled;
  el.soundVolumeInput.value = String(Math.round(config.soundVolume * 100));
  el.volumePctLabel.textContent = `${el.soundVolumeInput.value}%`;
  el.voiceTemplateInput.value = config.voiceTemplate;
  el.obsBgSelect.value = config.obsBg;
  updateObsUrlPreview();

  try {
    const res = await fetch('/api/oauth/status');
    const oauth = await res.json();
    el.oauthRedirectOutput.value =
      oauth.redirectUri || `${window.location.origin}/auth/google/callback`;
    el.oauthModalBadge.textContent = oauth.connected
      ? 'OAuth Connected ✓'
      : oauth.configured
        ? 'Credentials Saved'
        : 'Not Connected';
    el.oauthModalBadge.className = `source-badge${oauth.connected ? ' is-connected' : ''}`;
    el.disconnectOauthBtn.hidden = !oauth.connected;
  } catch {
    el.oauthRedirectOutput.value = `${window.location.origin}/auth/google/callback`;
  }

  el.settingsModal.hidden = false;
}

// Event Listeners
el.platformYtBtn.addEventListener('click', () => switchPlatform('youtube'));
el.platformIgBtn.addEventListener('click', () => switchPlatform('instagram'));

el.channelSearchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = el.channelSearchInput.value.trim();
  if (val) switchChannel(val);
});

el.channelSearchInput.addEventListener('input', () => {
  clearTimeout(state.searchTimerId);
  state.searchTimerId = setTimeout(() => {
    runChannelSearch(el.channelSearchInput.value);
  }, 320);
});

document.addEventListener('click', (e) => {
  if (!el.searchContainer.contains(e.target)) {
    el.searchDropdown.hidden = true;
  }
});

el.syncNowBtn.addEventListener('click', () => {
  pollYouTube();
  pollSubscriberAlerts();
});

el.voiceToggleBtn.addEventListener('click', () => {
  const next = !(config.soundEnabled || config.voiceEnabled);
  config.soundEnabled = next;
  config.voiceEnabled = next;
  saveConfig(config);
  updateUI(0);
});

el.obsPreviewBtn.addEventListener('click', () => {
  state.obsMode = true;
  applyObsMode();
});

el.exitObsBtn.addEventListener('click', () => {
  state.obsMode = false;
  applyObsMode();
});

el.pinChannelBtn.addEventListener('click', () => {
  const { channelId, handle, title, avatarUrl } = state.channelMeta;
  if (!channelId && !handle) return;
  if (isPinned(channelId, handle)) {
    if (config.watchlist.length > 1) {
      config.watchlist = config.watchlist.filter(
        (w) => w.channelId !== channelId && w.handle?.toLowerCase() !== handle?.toLowerCase()
      );
    }
  } else {
    config.watchlist.unshift({
      channelId,
      handle: handle || channelId,
      title,
      avatarUrl,
      subscriberText: formatCompactNumber(state.count),
    });
  }
  saveConfig(config);
  renderWatchlist();
  updateUI(0);
});

el.clearHistoryBtn.addEventListener('click', () => {
  state.baselineStart = state.count;
  state.history = [{ ts: Date.now(), count: state.count }];
  state.feed = [];
  addFeedItem('Chart baseline reset', formatCompactNumber(state.count));
  updateUI(0);
});

el.applyQuickGoalBtn.addEventListener('click', () => {
  const val = Math.floor(Number(el.quickGoalInput.value));
  if (Number.isFinite(val) && val > 0) {
    config.goalMode = 'custom';
    config.customGoal = val;
    state.lastCelebratedMilestone = null;
    saveConfig(config);
    updateUI(0);
  }
});

el.autoGoalBtn.addEventListener('click', () => {
  config.goalMode = 'auto';
  state.lastCelebratedMilestone = null;
  saveConfig(config);
  updateUI(0);
});

el.connectOauthQuickBtn.addEventListener('click', openSettingsModal);
el.openSettingsBtn.addEventListener('click', openSettingsModal);
el.closeSettingsBtn.addEventListener('click', () => (el.settingsModal.hidden = true));
el.cancelSettingsBtn.addEventListener('click', () => (el.settingsModal.hidden = true));

el.soundVolumeInput.addEventListener('input', () => {
  el.volumePctLabel.textContent = `${el.soundVolumeInput.value}%`;
});
el.obsBgSelect.addEventListener('change', updateObsUrlPreview);
el.ytChannelInput.addEventListener('input', updateObsUrlPreview);

el.copyRedirectBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el.oauthRedirectOutput.value);
    el.copyRedirectBtn.textContent = 'Copied!';
    setTimeout(() => (el.copyRedirectBtn.textContent = 'Copy URI'), 1500);
  } catch {
    el.oauthRedirectOutput.select();
  }
});

el.saveAndConnectOauthBtn.addEventListener('click', async () => {
  const clientId = el.oauthClientIdInput.value.trim();
  const clientSecret = el.oauthClientSecretInput.value.trim();
  if (clientId && clientSecret) {
    await fetch('/api/oauth/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, clientSecret }),
    });
  }
  window.location.href = '/api/oauth/start';
});

el.disconnectOauthBtn.addEventListener('click', async () => {
  await fetch('/api/oauth/disconnect', { method: 'POST' });
  el.oauthModalBadge.textContent = 'Not Connected';
  el.oauthModalBadge.className = 'source-badge';
  el.disconnectOauthBtn.hidden = true;
  pollSubscriberAlerts();
});

el.testSubAlertBtn.addEventListener('click', async () => {
  const name = el.testSubNameInput.value.trim() || 'Rohan';
  config.soundEnabled = el.soundEnabledInput.checked;
  config.voiceEnabled = el.voiceEnabledInput.checked;
  config.soundVolume = Number(el.soundVolumeInput.value) / 100;
  config.voiceTemplate = el.voiceTemplateInput.value.trim() || DEFAULT_CONFIG.voiceTemplate;
  saveConfig(config);

  await fetch('/api/alert', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      source: 'test',
      message: `Welcome to ${state.channelMeta.title}!`,
    }),
  });
  pollSubscriberAlerts();
});

el.copyObsUrlBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el.obsUrlOutput.value);
    el.copyObsUrlBtn.textContent = 'Copied!';
    setTimeout(() => (el.copyObsUrlBtn.textContent = 'Copy URL'), 1500);
  } catch {
    el.obsUrlOutput.select();
  }
});

el.settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const nextChannel = el.ytChannelInput.value.trim() || config.channel;
  const channelChanged = nextChannel.toLowerCase() !== config.channel.toLowerCase();

  config.channel = nextChannel;
  config.pollIntervalSec = Math.max(5, Number(el.ytIntervalSelect.value) || 15);
  config.ytApiKey = el.ytApiKeyInput.value.trim();
  config.soundEnabled = el.soundEnabledInput.checked;
  config.voiceEnabled = el.voiceEnabledInput.checked;
  config.milestoneSoundEnabled = el.milestoneSoundInput.checked;
  config.soundVolume = Number(el.soundVolumeInput.value) / 100;
  config.voiceTemplate = el.voiceTemplateInput.value.trim() || DEFAULT_CONFIG.voiceTemplate;
  config.obsBg = el.obsBgSelect.value;

  saveConfig(config);
  applyObsMode();
  el.settingsModal.hidden = true;

  if (channelChanged) {
    state.history = [];
    state.feed = [];
  }
  pollYouTube({ resetHistory: channelChanged });
  startPollingLoop();
});

// Initialize
applyObsMode();
renderWatchlist();
pollYouTube({ resetHistory: true });
pollSubscriberAlerts();
startPollingLoop();

if (urlParams.get('oauth') === 'connected') {
  addFeedItem('YouTube OAuth connected!', 'OAUTH');
  window.history.replaceState({}, '', '/');
}
