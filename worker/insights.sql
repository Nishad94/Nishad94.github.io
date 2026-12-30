-- nishad-insights daily rollups (D1 database nishad-insights-rollups, binding ROLLUPS).
-- Aggregates only: no session ids, visitor ids, IP addresses or user agents are ever copied here.
-- The daily cron recomputes days by zeroing their counters and upserting fresh aggregates; it never
-- deletes rows, which keeps history beyond the 90-day Analytics Engine retention. Readers skip all-zero
-- rows. rollup_meta.complete_through is the last contiguous rolled-up day: each run resumes after it
-- (backfilling a cron outage) and the all-time report reads D1 up to it plus a live tail after it.
-- The Worker runs the same statements idempotently.
--
-- daily_dims rows (k1/k2/k3 default to ''):
--   page            k1 page path                   events pageviews, visits sessions, seconds engaged
--   section         k1 section                     events page/section views, visits, seconds engaged
--   source          k1 source                      visits
--   referrer        k1 referrer domain             visits
--   country         k1 country (ISO, T1 or XX)     visits
--   device          k1 device, k2 os family        visits
--   inapp           k1 in-app browser              visits
--   cta             k1 cta id                      events clicks, visits
--   terminal        k1 command name                events, visits
--   game            k1 game                        events starts, visits sessions with a start
--   game_resumed    k1 game                        events resumed starts
--   game_mode       k1 game, k2 mode               events starts, visits
--   game_milestone  k1 game, k2 milestone id       events, visits sessions emitting it
--   game_end        k1 game, k2 reason             events (quit includes abandoned plays: a start with
--                                                  no end whose session's last game row is an exit)
--   game_quit       k1 game, k2 last funnel step   events (game_end with reason quit or fail, and abandoned plays)
--   game_play       k1 game                        visits played sessions, seconds play time
--   exit            k1 page, k2 section, k3 'item|last' of each session's last exit; visits sessions
--   read_depth      k1 page, k2 depth (25..100)    visits sessions emitting that depth
CREATE TABLE IF NOT EXISTS daily_totals (
  day TEXT PRIMARY KEY,
  visitors INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0,
  pageviews INTEGER NOT NULL DEFAULT 0,
  engaged_seconds REAL NOT NULL DEFAULT 0,
  bounces INTEGER NOT NULL DEFAULT 0,
  new_visitors INTEGER NOT NULL DEFAULT 0,
  identified_visitors INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_dims (
  day TEXT NOT NULL,
  dim TEXT NOT NULL,
  k1 TEXT NOT NULL DEFAULT '',
  k2 TEXT NOT NULL DEFAULT '',
  k3 TEXT NOT NULL DEFAULT '',
  events INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0,
  seconds REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (day, dim, k1, k2, k3)
);

CREATE TABLE IF NOT EXISTS rollup_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
