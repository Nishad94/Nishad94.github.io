// Synthetic Insights fixtures shared by the Worker unit tests and the offline
// /insights/ dashboard test. They pin the nishad.insights-report.v1 and
// nishad.insights-public.v1 response shapes. Synthetic data only.
import { GAMES, PUBLIC_SCHEMA, REPORT_SCHEMA } from '../assets/insights-catalog.js';

export const RANGES = Object.freeze(['1d', '7d', '30d', '90d', 'all']);

function game(id, populated) {
  const entry = GAMES[id];
  if (!populated) {
    return {
      game: id, starts: 0, sessions: 0, resumed: 0, modes: [], completions: 0, completion_rate: null,
      median_seconds: null, avg_seconds: null, played_sessions: 0,
      funnel: entry.funnel.map(step => ({ step, sessions: 0 })), features: [], quits: [], ends: []
    };
  }
  return {
    game: id, starts: 40, sessions: 32, resumed: 6,
    modes: [{ mode: entry.modes[0], starts: 30 }, { mode: 'default', starts: 10 }],
    completions: 8, completion_rate: 0.2, median_seconds: 312, avg_seconds: 401.5, played_sessions: 30,
    funnel: entry.funnel.map((step, index) => ({ step, sessions: Math.max(1, 32 - index * 9) })),
    features: [{ feature: 'synthetic-feature', sessions: 11 }],
    quits: [{ last: entry.funnel[0], count: 14 }, { last: '', count: 3 }],
    ends: [{ reason: 'quit', count: 17 }, { reason: 'complete', count: 8 }, { reason: 'fail', count: 2 }]
  };
}

export function syntheticReport(range = '7d', { empty = false } = {}) {
  const all = range === 'all';
  const day = '2026-12-28';
  if (empty) {
    return {
      schema: REPORT_SCHEMA, range, generated_at: '2026-12-29T10:00:00.000Z', from: all ? null : day, to: '2026-12-29',
      source: all ? 'rollup' : 'live', visitors_are_daily: all, pages_verified: true, partial: false,
      totals: { visitors: 0, visits: 0, pageviews: 0, engaged_seconds: 0, bounces: 0, bounce_rate: null, new_visitors: 0, returning_visitors: 0, identified_visitors: 0, returning_rate: null },
      all_time: { since: null, days: 0, visits: 0, pageviews: 0, visitor_days: 0 },
      daily: [], pages: [], sections: [], sources: [], referrers: [], countries: [], devices: [],
      phone_os: { ios: 0, android: 0, other: 0 }, in_app: [], ctas: [], terminal: [], blog: [], exits: [],
      games: Object.keys(GAMES).map(id => game(id, false))
    };
  }
  return {
    schema: REPORT_SCHEMA, range, generated_at: '2026-12-29T10:00:00.000Z',
    from: all ? '2026-10-01' : '2026-12-22', to: '2026-12-29', source: all ? 'rollup' : 'live', visitors_are_daily: all, pages_verified: true, partial: false,
    totals: {
      visitors: 120, visits: 180, pageviews: 420, engaged_seconds: 36000, bounces: 45, bounce_rate: 0.25,
      new_visitors: 90, returning_visitors: 20, identified_visitors: 110, returning_rate: 0.1818
    },
    all_time: { since: '2026-10-01', days: 89, visits: 2400, pageviews: 6100, visitor_days: 1900 },
    daily: [
      { day: '2026-12-27', visitors: 40, visits: 55, pageviews: 130 },
      { day, visitors: 50, visits: 75, pageviews: 170 },
      { day: '2026-12-29', visitors: 30, visits: 50, pageviews: 120 }
    ],
    pages: [
      { page: '/', pageviews: 220, visits: 150, engaged_seconds: 15000 },
      { page: '/fogsplit/', pageviews: 80, visits: 60, engaged_seconds: 14000 },
      { page: '/blog/synthetic-post/', pageviews: 40, visits: 35, engaged_seconds: 4000 }
    ],
    sections: [
      { section: 'home', visits: 150, views: 160, engaged_seconds: 6000 },
      { section: 'shell', visits: 50, views: 70, engaged_seconds: 5000 },
      { section: 'game', visits: 60, views: 80, engaged_seconds: 14000 }
    ],
    sources: [
      { source: 'instagram', visits: 70 }, { source: 'direct', visits: 50 }, { source: 'x', visits: 30 }, { source: 'search', visits: 20 }
    ],
    referrers: [{ domain: 'l.instagram.com', visits: 60 }, { domain: 't.co', visits: 30 }, { domain: '<b>not-html</b>.example', visits: 2 }],
    countries: [{ country: 'IN', visits: 90 }, { country: 'US', visits: 60 }, { country: 'XX', visits: 5 }],
    devices: [
      { device: 'phone', os: 'ios', visits: 70 }, { device: 'phone', os: 'android', visits: 50 },
      { device: 'desktop', os: 'macos', visits: 40 }, { device: 'tablet', os: 'ipados', visits: 5 }
    ],
    phone_os: { ios: 70, android: 50, other: 2 },
    in_app: [{ app: 'instagram', visits: 55 }, { app: 'none', visits: 120 }],
    ctas: [{ id: 'nav-game', clicks: 40 }, { id: 'hero-blog', clicks: 12 }],
    terminal: [{ command: 'help', count: 30 }, { command: 'ai_prompt', count: 25 }],
    blog: [{ page: '/blog/synthetic-post/', reads: 40, readers: 35, engaged_seconds: 4000, depth: { 25: 30, 50: 20, 75: 12, 100: 6 } }],
    exits: [
      { page: '/', section: 'home', item: '', last: '', sessions: 60 },
      { page: '/fogsplit/', section: 'game', item: 'fogsplit', last: GAMES.fogsplit.funnel[0], sessions: 25 }
    ],
    games: Object.keys(GAMES).map((id, index) => game(id, index === 0))
  };
}

export function syntheticPublic() {
  const daily = [];
  for (let offset = 29; offset >= 0; offset--) {
    const date = new Date(Date.UTC(2026, 11, 29 - offset));
    daily.push({ day: date.toISOString().slice(0, 10), pageviews: offset % 3 ? 4 : 9, visitors: offset % 3 ? 2 : 5 });
  }
  return {
    schema: PUBLIC_SCHEMA, generated_at: '2026-12-29T10:00:00.000Z',
    today: { day: '2026-12-29', pageviews: 9, visitors: 5 },
    last_30d: { pageviews: 170, visitors: 64, visits: 88 },
    daily
  };
}
