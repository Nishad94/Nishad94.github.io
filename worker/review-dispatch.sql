-- Additive migration; the existing receipt table and retention trigger are independent.
CREATE TABLE IF NOT EXISTS dispatch_jobs (
  id TEXT PRIMARY KEY,
  pr INTEGER NOT NULL,
  created INTEGER NOT NULL,
  due INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','leased','preview','done','dead')),
  lease INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  revision TEXT NOT NULL DEFAULT '',
  generation INTEGER NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'new',
  progress TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS dispatch_due ON dispatch_jobs(state,due);
CREATE INDEX IF NOT EXISTS dispatch_pr ON dispatch_jobs(pr,state,stage);

CREATE TABLE IF NOT EXISTS dispatch_heads (
  pr INTEGER PRIMARY KEY,
  sha TEXT NOT NULL,
  observed INTEGER NOT NULL,
  fix_base TEXT,
  fix_pr INTEGER
);
CREATE TABLE IF NOT EXISTS dispatch_rounds (
  pr INTEGER NOT NULL,
  head TEXT NOT NULL,
  round INTEGER NOT NULL CHECK(round BETWEEN 1 AND 3),
  PRIMARY KEY(pr,head),
  UNIQUE(pr,round)
);
CREATE TABLE IF NOT EXISTS dispatch_sizes (
  job TEXT PRIMARY KEY,
  lines INTEGER NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dispatch_control (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS dispatch_metrics (
  bucket INTEGER NOT NULL,
  key TEXT NOT NULL,
  value REAL NOT NULL,
  PRIMARY KEY(bucket,key)
);
CREATE INDEX IF NOT EXISTS dispatch_timeseries ON dispatch_metrics(key,bucket);
CREATE TABLE IF NOT EXISTS dispatch_actions (
  at INTEGER NOT NULL,
  action TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS dispatch_action_time ON dispatch_actions(at);
