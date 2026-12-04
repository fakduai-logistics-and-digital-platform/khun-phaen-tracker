-- A Discord ID receives DMs only after its owner proves it by entering a code the bot sent there.
CREATE TABLE discord_links (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  channel_id TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  locale TEXT NOT NULL DEFAULT 'th',
  code_hash TEXT,
  code_expires_at INTEGER NOT NULL DEFAULT 0,
  code_attempts INTEGER NOT NULL DEFAULT 0,
  code_sent_at INTEGER NOT NULL DEFAULT 0,
  window_started_at INTEGER NOT NULL DEFAULT 0,
  window_sends INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE discord_jobs (
  id TEXT PRIMARY KEY,
  notification_id TEXT NOT NULL UNIQUE REFERENCES notifications(id) ON DELETE CASCADE,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt INTEGER NOT NULL DEFAULT 0,
  claimed_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX discord_jobs_due ON discord_jobs(next_attempt,claimed_until);
