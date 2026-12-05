import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGrowthMetrics,
  formatCompactNumber,
  formatDuration,
  getCreatorAwardTier,
  getNextMilestone,
  getPreviousMilestone,
} from '../public/lib/metrics.js';
import {
  createServer,
  fetchYouTubeChannel,
  fetchYouTubePublicChannel,
  normalizeChannelInput,
  parseAbbreviatedCount,
} from '../server.mjs';

test('parseAbbreviatedCount parses K, M, B and plain integers', () => {
  assert.equal(parseAbbreviatedCount('528M subscribers'), 528_000_000);
  assert.equal(parseAbbreviatedCount('93.8K subscribers'), 93_800);
  assert.equal(parseAbbreviatedCount('1.02B subscribers'), 1_020_000_000);
  assert.equal(parseAbbreviatedCount('1,240 subscribers'), 1_240);
});

test('normalizeChannelInput handles URLs, handles, UC IDs, and queries', () => {
  assert.deepEqual(normalizeChannelInput('https://www.youtube.com/@mkbhd/videos'), {
    type: 'handle',
    value: '@mkbhd',
  });
  assert.deepEqual(normalizeChannelInput('https://youtube.com/channel/UCX6OQ3DkcsbYNE6H8uQQuVA'), {
    type: 'id',
    value: 'UCX6OQ3DkcsbYNE6H8uQQuVA',
  });
  assert.deepEqual(normalizeChannelInput('@veritasium'), {
    type: 'handle',
    value: '@veritasium',
  });
  assert.deepEqual(normalizeChannelInput('Veritasium'), {
    type: 'query',
    value: 'Veritasium',
  });
});

test('getCreatorAwardTier maps subscriber thresholds to Play Button tiers', () => {
  assert.equal(getCreatorAwardTier(50_000).name, 'Silver Play Button');
  assert.equal(getCreatorAwardTier(250_000).name, 'Gold Play Button');
  assert.equal(getCreatorAwardTier(5_000_000).name, 'Diamond Play Button');
  assert.equal(getCreatorAwardTier(21_500_000).name, 'Custom Play Button');
  assert.equal(getCreatorAwardTier(75_000_000).name, 'Red Diamond Play Button');
});

test('getNextMilestone and getPreviousMilestone compute milestone bounds', () => {
  assert.equal(getNextMilestone(99940), 100000);
  assert.equal(getPreviousMilestone(99940, 100000), 50000);
});

test('computeGrowthMetrics calculates gain, rate, progress, and ETA', () => {
  const now = 1_700_000_000_000;
  const history = [
    { ts: now, count: 990 },
    { ts: now + 30_000, count: 995 },
    { ts: now + 60_000, count: 1000 },
  ];

  const m = computeGrowthMetrics(history, 1050, 950);
  assert.equal(m.current, 1000);
  assert.equal(m.sessionGain, 10);
  assert.equal(Math.round(m.subsPerMinute), 10);
  assert.equal(Math.round(m.subsPerHour), 600);
  assert.equal(m.progressPct, 50);
  assert.equal(m.remainingToGoal, 50);
  assert.equal(m.etaSeconds, 300);
});

test('formatCompactNumber and formatDuration format cleanly', () => {
  assert.equal(formatCompactNumber(1_250_000), '1.25M');
  assert.equal(formatDuration(125), '2m 5s');
});

test('fetchYouTubeChannel uses public feed when no API key is given and API v3 when key is provided', async () => {
  const mockApiFetch = async (url) => {
    assert.match(url, /forHandle=%40MrBeast/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: 'UCX6OQ3DkcsbYNE6H8uQQuVA',
            snippet: {
              title: 'MrBeast',
              customUrl: '@mrbeast',
              thumbnails: { high: { url: 'https://example.com/avatar.jpg' } },
            },
            statistics: {
              subscriberCount: '330000000',
              hiddenSubscriberCount: false,
              viewCount: '60000000000',
              videoCount: '820',
            },
          },
        ],
      }),
    };
  };

  const apiResult = await fetchYouTubeChannel(
    { channel: '@MrBeast', apiKey: 'test-key' },
    mockApiFetch
  );
  assert.equal(apiResult.status, 200);
  assert.equal(apiResult.body.source, 'youtube-api-v3');
  assert.equal(apiResult.body.subscriberCount, 330000000);

  const mockPublicFetch = async () => ({
    ok: true,
    status: 200,
    text: async () =>
      `<script>var ytInitialData = ${JSON.stringify({
        metadata: {
          channelMetadataRenderer: {
            externalId: 'UCBJycsmduvYEL83R_U4JriQ',
            title: 'Marques Brownlee',
            vanityChannelUrl: 'http://www.youtube.com/@mkbhd',
            avatar: { thumbnails: [{ url: 'https://example.com/mkbhd.jpg' }] },
          },
        },
        header: {
          pageHeaderRenderer: {
            content: {
              pageHeaderViewModel: {
                metadata: {
                  contentMetadataViewModel: {
                    metadataRows: [
                      { metadataParts: [{ text: { content: '@mkbhd' } }] },
                      {
                        metadataParts: [
                          { text: { content: '21.5M subscribers' } },
                          { text: { content: '1.8K videos' } },
                        ],
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      })};</script>`,
  });

  const publicResult = await fetchYouTubePublicChannel({ channel: '@mkbhd' }, mockPublicFetch);
  assert.equal(publicResult.status, 200);
  assert.equal(publicResult.body.source, 'youtube-public');
  assert.equal(publicResult.body.title, 'Marques Brownlee');
  assert.equal(publicResult.body.subscriberCount, 21_500_000);
  assert.equal(publicResult.body.videoCount, 1_800);
});

test('POST /api/alert pushes named subscriber event and GET /api/subscribers/recent returns it', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const postRes = await fetch(`http://127.0.0.1:${port}/api/alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rohan', message: 'Welcome!' }),
    });
    assert.equal(postRes.status, 200);
    const postBody = await postRes.json();
    assert.equal(postBody.event.name, 'Rohan');

    const pollRes = await fetch(`http://127.0.0.1:${port}/api/subscribers/recent?sinceId=0`);
    assert.equal(pollRes.status, 200);
    const pollBody = await pollRes.json();
    assert.equal(pollBody.alerts.some((a) => a.name === 'Rohan'), true);
    assert.equal(pollBody.recentSubscribers.some((s) => s.name === 'Rohan'), true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
