import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const SECRETS_FILE = path.join(__dirname, '.pulsesub-secrets.json');

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// In-memory alert ring buffer (shared between dashboard and OBS overlay tabs)
let nextAlertId = 1;
const alertEvents = [];
const recentSubscribers = [];
const oauthStates = new Set();

function pushSubscriberAlert({ name, avatarUrl = '', channelId = '', source = 'webhook', message = '' }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return null;

  const event = {
    id: nextAlertId++,
    name: cleanName,
    avatarUrl: String(avatarUrl || ''),
    channelId: String(channelId || ''),
    source,
    message: String(message || ''),
    ts: Date.now(),
  };

  alertEvents.push(event);
  if (alertEvents.length > 100) alertEvents.shift();

  recentSubscribers.unshift(event);
  if (recentSubscribers.length > 25) recentSubscribers.length = 25;

  return event;
}

async function loadSecrets() {
  try {
    const raw = await fs.readFile(SECRETS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {
      clientId: process.env.YOUTUBE_CLIENT_ID || '',
      clientSecret: process.env.YOUTUBE_CLIENT_SECRET || '',
      accessToken: '',
      refreshToken: '',
      expiresAt: 0,
      seenSubscriberIds: [],
    };
  }
}

async function saveSecrets(secrets) {
  await fs.writeFile(SECRETS_FILE, JSON.stringify(secrets, null, 2), 'utf8');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

/**
 * Parses counts like "528M subscribers", "93.8K subscribers", "1,240", "1.8K videos".
 */
export function parseAbbreviatedCount(text) {
  if (typeof text === 'number' && Number.isFinite(text)) return Math.floor(text);
  const str = String(text || '').trim();
  const match = str.match(/([\d.,]+)\s*([KMB])?/i);
  if (!match) return 0;

  const num = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(num)) return 0;

  const suffix = (match[2] || '').toUpperCase();
  const multiplier =
    suffix === 'B' ? 1_000_000_000 : suffix === 'M' ? 1_000_000 : suffix === 'K' ? 1_000 : 1;

  return Math.round(num * multiplier);
}

/**
 * Normalizes a YouTube URL, @handle, UC... channel ID, or plain channel query.
 */
export function normalizeChannelInput(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { type: 'empty', value: '' };

  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes('youtube.com/')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0]?.startsWith('@')) {
        return { type: 'handle', value: parts[0] };
      }
      if (parts[0] === 'channel' && parts[1]) {
        return { type: 'id', value: parts[1] };
      }
      if (parts[0]) {
        return { type: 'query', value: parts[parts.length - 1] };
      }
    }
  } catch {
    // fall through
  }

  if (/^UC[\w-]{20,}$/.test(trimmed)) {
    return { type: 'id', value: trimmed };
  }
  if (trimmed.startsWith('@')) {
    return { type: 'handle', value: trimmed };
  }
  return { type: 'query', value: trimmed };
}

function extractYtInitialData(html) {
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function normalizeImageUrl(url) {
  if (!url) return '';
  return url.startsWith('//') ? `https:${url}` : url;
}

/**
 * Searches public YouTube channels matching a query string.
 */
export async function searchYouTubeChannels({ query }, fetchImpl = fetch) {
  const q = String(query || '').trim();
  if (!q) return { status: 400, body: { error: 'Search query is required.' } };

  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAg%3D%3D`;
  const response = await fetchImpl(searchUrl, { headers: BROWSER_HEADERS });
  if (!response.ok) {
    return { status: 502, body: { error: `YouTube search returned HTTP ${response.status}` } };
  }

  const html = await response.text();
  const data = extractYtInitialData(html);
  const sections =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

  const items = [];
  for (const section of sections) {
    const list = section?.itemSectionRenderer?.contents || [];
    for (const entry of list) {
      if (entry.channelRenderer) items.push(entry.channelRenderer);
    }
  }

  const results = items.slice(0, 8).map((c) => {
    const handleText = c.subscriberCountText?.simpleText || '';
    const subText = c.videoCountText?.simpleText || '';
    const thumbs = c.thumbnail?.thumbnails || [];
    return {
      channelId: c.channelId,
      title: c.title?.simpleText || c.title?.runs?.[0]?.text || c.channelId,
      handle: handleText.startsWith('@') ? handleText : '',
      subscriberText: subText || (handleText.includes('subscriber') ? handleText : ''),
      subscriberCount: parseAbbreviatedCount(subText || handleText),
      avatarUrl: normalizeImageUrl(thumbs[thumbs.length - 1]?.url || ''),
    };
  });

  return { status: 200, body: { results } };
}

/**
 * Fetches live channel statistics from public YouTube channel pages (zero API key required).
 */
export async function fetchYouTubePublicChannel({ channel }, fetchImpl = fetch) {
  const normalized = normalizeChannelInput(channel);
  if (normalized.type === 'empty') {
    return { status: 400, body: { error: 'Channel @handle, ID, or URL is required.' } };
  }

  let targetUrl = '';
  if (normalized.type === 'id') {
    targetUrl = `https://www.youtube.com/channel/${encodeURIComponent(normalized.value)}`;
  } else if (normalized.type === 'handle') {
    targetUrl = `https://www.youtube.com/${encodeURIComponent(normalized.value)}`;
  } else {
    targetUrl = `https://www.youtube.com/@${encodeURIComponent(normalized.value.replace(/\s+/g, ''))}`;
  }

  let response = await fetchImpl(targetUrl, { headers: BROWSER_HEADERS });
  if (!response.ok && normalized.type === 'query') {
    const searchRes = await searchYouTubeChannels({ query: normalized.value }, fetchImpl);
    const top = searchRes?.body?.results?.[0];
    if (!top) {
      return { status: 404, body: { error: `No YouTube channel found for "${channel}".` } };
    }
    response = await fetchImpl(`https://www.youtube.com/channel/${top.channelId}`, {
      headers: BROWSER_HEADERS,
    });
  }

  if (!response.ok) {
    return {
      status: response.status === 404 ? 404 : 502,
      body: { error: `Could not load YouTube channel "${channel}" (HTTP ${response.status}).` },
    };
  }

  const html = await response.text();
  const data = extractYtInitialData(html);
  const meta = data?.metadata?.channelMetadataRenderer;
  if (!meta) {
    return { status: 404, body: { error: `Channel metadata unavailable for "${channel}".` } };
  }

  const headerVm = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
  const rows = headerVm?.metadata?.contentMetadataViewModel?.metadataRows || [];
  const metaTexts = rows
    .flatMap((r) => (r.metadataParts || []).map((p) => p.text?.content || ''))
    .filter(Boolean);

  const legacyHeader = data?.header?.c4TabbedHeaderRenderer;
  const legacySubText = legacyHeader?.subscriberCountText?.simpleText || '';
  const legacyHandle = legacyHeader?.channelHandleText?.runs?.[0]?.text || '';

  const subText = metaTexts.find((t) => /subscriber/i.test(t)) || legacySubText || '';
  const videoText = metaTexts.find((t) => /video/i.test(t)) || '';
  const handleText =
    metaTexts.find((t) => t.startsWith('@')) ||
    legacyHandle ||
    (meta.vanityChannelUrl ? `@${meta.vanityChannelUrl.split('/@')[1] || ''}` : '');

  const avatarUrl = normalizeImageUrl(
    meta.avatar?.thumbnails?.[meta.avatar.thumbnails.length - 1]?.url || ''
  );
  const bannerUrl = normalizeImageUrl(
    headerVm?.banner?.imageBannerViewModel?.image?.sources?.slice(-1)[0]?.url ||
      legacyHeader?.banner?.thumbnails?.slice(-1)[0]?.url ||
      ''
  );

  return {
    status: 200,
    body: {
      channelId: meta.externalId || '',
      title: meta.title || channel,
      handle: handleText,
      avatarUrl,
      bannerUrl,
      subscriberCount: parseAbbreviatedCount(subText),
      subscriberText: subText,
      hiddenSubscriberCount: !subText,
      viewCount: null,
      videoCount: parseAbbreviatedCount(videoText),
      source: 'youtube-public',
      abbreviatedByYouTube: true,
      fetchedAt: Date.now(),
    },
  };
}

/**
 * Fetches live channel statistics from the official YouTube Data API v3.
 */
export async function fetchYouTubeChannel({ channel, apiKey }, fetchImpl = fetch) {
  const normalized = normalizeChannelInput(channel);
  const trimmedKey = String(apiKey || '').trim();

  if (normalized.type === 'empty') {
    return { status: 400, body: { error: 'Channel ID or @handle is required.' } };
  }
  if (!trimmedKey) {
    return fetchYouTubePublicChannel({ channel }, fetchImpl);
  }

  const params = new URLSearchParams({
    part: 'snippet,statistics',
    key: trimmedKey,
  });

  if (normalized.type === 'id') {
    params.set('id', normalized.value);
  } else if (normalized.type === 'handle') {
    params.set('forHandle', normalized.value);
  } else {
    params.set('forHandle', `@${normalized.value.replace(/\s+/g, '')}`);
  }

  const url = `https://www.googleapis.com/youtube/v3/channels?${params.toString()}`;
  const response = await fetchImpl(url);
  const data = await response.json();

  if (!response.ok) {
    const apiMessage = data?.error?.message || `YouTube API returned HTTP ${response.status}`;
    return { status: response.status, body: { error: apiMessage } };
  }

  const item = data?.items?.[0];
  if (!item) {
    return {
      status: 404,
      body: { error: `No YouTube channel found for "${channel}".` },
    };
  }

  const stats = item.statistics || {};
  const snippet = item.snippet || {};
  const thumbs = snippet.thumbnails || {};
  const avatarUrl =
    thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || '';

  return {
    status: 200,
    body: {
      channelId: item.id,
      title: snippet.title || channel,
      handle: snippet.customUrl || '',
      avatarUrl,
      bannerUrl: '',
      subscriberCount: Number(stats.subscriberCount || 0),
      subscriberText: Number(stats.subscriberCount || 0).toLocaleString('en-US'),
      hiddenSubscriberCount: Boolean(stats.hiddenSubscriberCount),
      viewCount: Number(stats.viewCount || 0),
      videoCount: Number(stats.videoCount || 0),
      source: 'youtube-api-v3',
      abbreviatedByYouTube: true,
      fetchedAt: Date.now(),
    },
  };
}

async function ensureFreshAccessToken(secrets) {
  if (!secrets.accessToken) return null;
  if (Date.now() < (secrets.expiresAt || 0) - 60_000) {
    return secrets.accessToken;
  }
  if (!secrets.refreshToken || !secrets.clientId || !secrets.clientSecret) {
    return null;
  }

  const body = new URLSearchParams({
    client_id: secrets.clientId,
    client_secret: secrets.clientSecret,
    refresh_token: secrets.refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) return null;
  const data = await res.json();
  secrets.accessToken = data.access_token;
  secrets.expiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
  await saveSecrets(secrets);
  return secrets.accessToken;
}

/**
 * Polls YouTube OAuth `subscriptions.list?mySubscribers=true` for newly visible public subscribers.
 */
async function pollOAuthSubscribers() {
  const secrets = await loadSecrets();
  const token = await ensureFreshAccessToken(secrets);
  if (!token) return { connected: false, error: null };

  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/subscriptions?part=subscriberSnippet&mySubscribers=true&maxResults=15',
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    return {
      connected: true,
      error: errBody?.error?.message || `YouTube OAuth returned HTTP ${res.status}`,
    };
  }

  const data = await res.json();
  const items = data?.items || [];
  const seen = new Set(secrets.seenSubscriberIds || []);
  let updated = false;

  // On very first seed, populate recentSubscribers without firing alerts for old subs
  const isFirstSeed = seen.size === 0;
  for (const item of items.slice().reverse()) {
    const snip = item.subscriberSnippet || {};
    const subChannelId = snip.channelId || item.id;
    if (!subChannelId || seen.has(subChannelId)) continue;

    seen.add(subChannelId);
    updated = true;

    const record = {
      name: snip.title || 'New Subscriber',
      avatarUrl: snip.thumbnails?.high?.url || snip.thumbnails?.default?.url || '',
      channelId: subChannelId,
      source: 'youtube-oauth',
      message: 'Subscribed on YouTube',
    };

    if (isFirstSeed) {
      recentSubscribers.unshift({ id: 0, ...record, ts: Date.now() });
      if (recentSubscribers.length > 25) recentSubscribers.length = 25;
    } else {
      pushSubscriberAlert(record);
    }
  }

  if (updated) {
    secrets.seenSubscriberIds = Array.from(seen).slice(-500);
    await saveSecrets(secrets);
  }

  return { connected: true, error: null };
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&#064;/g, '@')
    .replace(/&#x2022;/gi, '•')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Fetches live Instagram follower stats via Graph API (if token+id) or public profile metadata.
 */
export async function fetchInstagramProfile({ username, igToken, igUserId }, fetchImpl = fetch) {
  const cleanUser = String(username || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0];

  if (igToken && igUserId) {
    const graphUrl = `https://graph.facebook.com/v20.0/${encodeURIComponent(igUserId)}?fields=followers_count,follows_count,media_count,username,name,profile_picture_url&access_token=${encodeURIComponent(igToken)}`;
    const res = await fetchImpl(graphUrl);
    const data = await res.json();
    if (!res.ok || data.error) {
      return {
        status: res.status || 400,
        body: { error: data?.error?.message || `Instagram Graph API returned HTTP ${res.status}` },
      };
    }
    return {
      status: 200,
      body: {
        platform: 'instagram',
        username: data.username || cleanUser,
        handle: `@${data.username || cleanUser}`,
        title: data.name || `@${data.username || cleanUser}`,
        avatarUrl: data.profile_picture_url || '',
        followerCount: Number(data.followers_count || 0),
        followingCount: Number(data.follows_count || 0),
        postCount: Number(data.media_count || 0),
        source: 'instagram-graph-api',
        fetchedAt: Date.now(),
      },
    };
  }

  if (!cleanUser) {
    return { status: 400, body: { error: 'Instagram @username is required.' } };
  }

  const profileUrl = `https://www.instagram.com/${encodeURIComponent(cleanUser)}/`;
  const res = await fetchImpl(profileUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) {
    return {
      status: res.status === 404 ? 404 : 502,
      body: { error: `Could not load Instagram profile "@${cleanUser}" (HTTP ${res.status}).` },
    };
  }

  const html = await res.text();
  const ogTitle = decodeHtmlEntities(
    html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || ''
  );
  const ogDesc = decodeHtmlEntities(
    html.match(/<meta property="og:description" content="([^"]+)"/)?.[1] || ''
  );
  const ogImage = decodeHtmlEntities(
    html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] || ''
  );

  const followersMatch = ogDesc.match(/([\d.,]+\s*[KMB]?)\s+Followers/i);
  const followingMatch = ogDesc.match(/([\d.,]+\s*[KMB]?)\s+Following/i);
  const postsMatch = ogDesc.match(/([\d.,]+\s*[KMB]?)\s+Posts/i);

  if (!followersMatch) {
    return {
      status: 404,
      body: { error: `Instagram profile "@${cleanUser}" not found or requires login.` },
    };
  }

  const displayName = ogTitle.split('(')[0]?.trim() || `@${cleanUser}`;

  return {
    status: 200,
    body: {
      platform: 'instagram',
      username: cleanUser,
      handle: `@${cleanUser}`,
      title: displayName,
      avatarUrl: ogImage,
      followerCount: parseAbbreviatedCount(followersMatch[1]),
      followingCount: followingMatch ? parseAbbreviatedCount(followingMatch[1]) : 0,
      postCount: postsMatch ? parseAbbreviatedCount(postsMatch[1]) : 0,
      source: 'instagram-public',
      fetchedAt: Date.now(),
    },
  };
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '127.0.0.1:4173';
      const reqUrl = new URL(req.url || '/', `http://${host}`);
      const pathname = reqUrl.pathname;

      if (pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, time: Date.now() });
      }

      if (pathname === '/api/search' && req.method === 'GET') {
        const query = reqUrl.searchParams.get('q') || '';
        try {
          const result = await searchYouTubeChannels({ query });
          return sendJson(res, result.status, result.body);
        } catch (err) {
          return sendJson(res, 502, { error: `Search failed: ${err.message}` });
        }
      }

      if (pathname === '/api/youtube' && req.method === 'GET') {
        const channel = reqUrl.searchParams.get('channel') || '';
        const secrets = await loadSecrets();
        const apiKey =
          reqUrl.searchParams.get('apiKey') ||
          secrets.apiKey ||
          process.env.YOUTUBE_API_KEY ||
          '';
        try {
          const result = await fetchYouTubeChannel({ channel, apiKey });
          return sendJson(res, result.status, result.body);
        } catch (err) {
          return sendJson(res, 502, {
            error: `Failed to reach YouTube: ${err.message}`,
          });
        }
      }

      if (pathname === '/api/instagram' && req.method === 'GET') {
        const username = reqUrl.searchParams.get('username') || '';
        const igToken = reqUrl.searchParams.get('igToken') || '';
        const igUserId = reqUrl.searchParams.get('igUserId') || '';
        try {
          const result = await fetchInstagramProfile({ username, igToken, igUserId });
          return sendJson(res, result.status, result.body);
        } catch (err) {
          return sendJson(res, 502, {
            error: `Failed to reach Instagram: ${err.message}`,
          });
        }
      }

      // Push a named subscriber announcement via webhook or test UI
      if (pathname === '/api/alert' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const event = pushSubscriberAlert({
          name: body.name,
          avatarUrl: body.avatarUrl,
          channelId: body.channelId,
          source: body.source || 'webhook',
          message: body.message || '',
        });
        if (!event) {
          return sendJson(res, 400, { error: 'Subscriber "name" is required.' });
        }
        return sendJson(res, 200, { ok: true, event });
      }

      // Poll recent subscribers + unread alerts
      if (pathname === '/api/subscribers/recent' && req.method === 'GET') {
        const sinceId = Number(reqUrl.searchParams.get('sinceId') || 0);
        const oauthStatus = await pollOAuthSubscribers().catch((err) => ({
          connected: false,
          error: err.message,
        }));
        const alerts = alertEvents.filter((e) => e.id > sinceId);
        return sendJson(res, 200, {
          oauthConnected: oauthStatus.connected,
          oauthError: oauthStatus.error,
          alerts,
          recentSubscribers: recentSubscribers.slice(0, 15),
          latestAlertId: nextAlertId - 1,
        });
      }

      // OAuth status & configuration
      if (pathname === '/api/oauth/status' && req.method === 'GET') {
        const secrets = await loadSecrets();
        return sendJson(res, 200, {
          apiKeyConfigured: Boolean(secrets.apiKey || process.env.YOUTUBE_API_KEY),
          configured: Boolean(secrets.clientId && secrets.clientSecret),
          connected: Boolean(secrets.refreshToken || secrets.accessToken),
          redirectUri: `http://${host}/auth/google/callback`,
        });
      }

      if (pathname === '/api/oauth/config' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const secrets = await loadSecrets();
        secrets.clientId = String(body.clientId || '').trim();
        secrets.clientSecret = String(body.clientSecret || '').trim();
        await saveSecrets(secrets);
        return sendJson(res, 200, {
          ok: true,
          configured: Boolean(secrets.clientId && secrets.clientSecret),
        });
      }

      if (pathname === '/api/oauth/disconnect' && req.method === 'POST') {
        const secrets = await loadSecrets();
        secrets.accessToken = '';
        secrets.refreshToken = '';
        secrets.expiresAt = 0;
        secrets.seenSubscriberIds = [];
        await saveSecrets(secrets);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/oauth/start' && req.method === 'GET') {
        const secrets = await loadSecrets();
        if (!secrets.clientId || !secrets.clientSecret) {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('OAuth Client ID and Client Secret must be saved in Settings first.');
        }
        const stateToken = crypto.randomBytes(16).toString('hex');
        oauthStates.add(stateToken);

        const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authUrl.searchParams.set('client_id', secrets.clientId);
        authUrl.searchParams.set('redirect_uri', `http://${host}/auth/google/callback`);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/youtube.readonly');
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('state', stateToken);

        res.writeHead(302, { Location: authUrl.toString() });
        return res.end();
      }

      if (pathname === '/auth/google/callback' && req.method === 'GET') {
        const code = reqUrl.searchParams.get('code');
        const stateToken = reqUrl.searchParams.get('state');
        if (!code || !stateToken || !oauthStates.has(stateToken)) {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Invalid or expired OAuth state. Please try connecting again.');
        }
        oauthStates.delete(stateToken);

        const secrets = await loadSecrets();
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: secrets.clientId,
            client_secret: secrets.clientSecret,
            redirect_uri: `http://${host}/auth/google/callback`,
            grant_type: 'authorization_code',
          }),
        });

        const tokenData = await tokenRes.json();
        if (!tokenRes.ok) {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end(`Google OAuth error: ${tokenData.error_description || tokenData.error}`);
        }

        secrets.accessToken = tokenData.access_token;
        if (tokenData.refresh_token) secrets.refreshToken = tokenData.refresh_token;
        secrets.expiresAt = Date.now() + Number(tokenData.expires_in || 3600) * 1000;
        await saveSecrets(secrets);
        await pollOAuthSubscribers().catch(() => {});

        res.writeHead(302, { Location: '/?oauth=connected' });
        return res.end();
      }

      // Serve static files from public/
      const safePath = pathname === '/' ? '/index.html' : pathname;
      const resolvedPath = path.resolve(PUBLIC_DIR, `.${safePath}`);
      if (!resolvedPath.startsWith(PUBLIC_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }

      try {
        const stat = await fs.stat(resolvedPath);
        if (!stat.isFile()) {
          throw new Error('Not a file');
        }
        const ext = path.extname(resolvedPath).toLowerCase();
        const content = await fs.readFile(resolvedPath);
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        return res.end(content);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const PORT = Number(process.env.PORT || 4173);
  const server = createServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Mexxz Live Tube running at http://127.0.0.1:${PORT}`);
  });
}
