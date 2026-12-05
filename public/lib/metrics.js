/**
 * Pure calculation utilities for subscriber growth, milestones, Creator Awards, and formatting.
 */

export function getNextMilestone(count) {
  const safe = Math.max(0, Math.floor(Number(count) || 0));
  if (safe < 100) return 100;
  if (safe < 500) return 500;
  if (safe < 1000) return 1000;

  const magnitude = Math.pow(10, Math.floor(Math.log10(safe)));
  const leading = safe / magnitude;

  if (leading < 2.5) return Math.round(2.5 * magnitude);
  if (leading < 5) return 5 * magnitude;
  return 10 * magnitude;
}

export function getPreviousMilestone(count, nextMilestone) {
  const safe = Math.max(0, Math.floor(Number(count) || 0));
  if (safe < 100) return 0;
  if (nextMilestone <= 500) return 100;
  if (nextMilestone <= 1000) return 500;

  const magnitude = Math.pow(10, Math.floor(Math.log10(safe)));
  const leading = safe / magnitude;
  if (leading < 2.5) return magnitude;
  if (leading < 5) return Math.round(2.5 * magnitude);
  return 5 * magnitude;
}

export function getCreatorAwardTier(count) {
  const safe = Math.max(0, Math.floor(Number(count) || 0));
  const tiers = [
    { threshold: 100_000, name: 'Silver Play Button' },
    { threshold: 1_000_000, name: 'Gold Play Button' },
    { threshold: 10_000_000, name: 'Diamond Play Button' },
    { threshold: 50_000_000, name: 'Custom Play Button' },
    { threshold: 100_000_000, name: 'Red Diamond Play Button' },
  ];
  const next = tiers.find((t) => safe < t.threshold);
  if (next) return next;
  return {
    threshold: getNextMilestone(safe),
    name: `${formatCompactNumber(getNextMilestone(safe))} Milestone`,
  };
}

/**
 * Computes live growth velocity, session gain, progress %, and ETA to goal.
 * @param {Array<{ts: number, count: number}>} history
 * @param {number} goal
 * @param {number} baselineStart
 */
export function computeGrowthMetrics(history, goal, baselineStart = 0) {
  if (!Array.isArray(history) || history.length === 0) {
    return {
      current: 0,
      sessionGain: 0,
      subsPerMinute: 0,
      subsPerHour: 0,
      etaSeconds: null,
      progressPct: 0,
      remainingToGoal: Math.max(0, Number(goal) || 0),
    };
  }

  const first = history[0];
  const latest = history[history.length - 1];
  const current = latest.count;
  const sessionGain = current - first.count;

  const windowCutoff = latest.ts - 5 * 60 * 1000;
  const windowStart = history.find((pt) => pt.ts >= windowCutoff) || first;

  const elapsedMs = Math.max(0, latest.ts - windowStart.ts);
  const deltaInWindow = latest.count - windowStart.count;

  let subsPerMinute = 0;
  if (elapsedMs >= 1000) {
    subsPerMinute = (deltaInWindow / elapsedMs) * 60_000;
  }
  const subsPerHour = subsPerMinute * 60;

  const safeGoal = Math.max(1, Number(goal) || getNextMilestone(current));
  const safeBaseline = Math.min(Math.max(0, Number(baselineStart) || 0), safeGoal - 1);
  const span = Math.max(1, safeGoal - safeBaseline);
  const rawPct = ((current - safeBaseline) / span) * 100;
  const progressPct = Math.max(0, Math.min(100, rawPct));
  const remainingToGoal = Math.max(0, safeGoal - current);

  let etaSeconds = null;
  if (remainingToGoal === 0) {
    etaSeconds = 0;
  } else if (subsPerMinute > 0.01) {
    etaSeconds = Math.round((remainingToGoal / subsPerMinute) * 60);
  }

  return {
    current,
    sessionGain,
    subsPerMinute,
    subsPerHour,
    etaSeconds,
    progressPct,
    remainingToGoal,
  };
}

export function formatCompactNumber(num) {
  const n = Number(num) || 0;
  if (Math.abs(n) >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('en-US');
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  if (seconds <= 0) return 'Reached!';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ${seconds % 60}s`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}
