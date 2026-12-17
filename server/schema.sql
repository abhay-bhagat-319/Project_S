-- Stores only a one-way SHA-256 hash of the app-scoped Android ID and the UTC date.
-- No IP addresses, usernames, roll numbers, or device metadata are stored.
CREATE TABLE IF NOT EXISTS lifetime_installs (
  install_hash TEXT PRIMARY KEY,
  first_seen_date TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lifetime_installs_date
  ON lifetime_installs(first_seen_date);
