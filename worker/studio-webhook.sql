CREATE TABLE IF NOT EXISTS github_receipts (
  delivery_id TEXT PRIMARY KEY NOT NULL,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Prune in the same transaction as the insert, in arrival order even on timestamp ties.
CREATE TRIGGER IF NOT EXISTS limit_github_receipts
AFTER INSERT ON github_receipts
BEGIN
  DELETE FROM github_receipts WHERE rowid <= NEW.rowid - 1000;
END;
