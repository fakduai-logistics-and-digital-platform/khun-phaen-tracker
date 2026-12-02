-- Retros are shared by every user, so they live outside the workspace-scoped documents table.
-- Payloads hold no user ids for cards or votes: participants are per-retro HMAC keys (see src/retros.rs).
CREATE TABLE retros (
  id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX retros_created ON retros(created_at, id);
CREATE TABLE retro_cards (
  id TEXT PRIMARY KEY, retro_id TEXT NOT NULL REFERENCES retros(id) ON DELETE CASCADE,
  payload TEXT NOT NULL CHECK(json_valid(payload)), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX retro_cards_retro ON retro_cards(retro_id, created_at, id);
-- A personal ticket may join a shared room (the retro room) instead of the user's own room.
ALTER TABLE personal_tickets ADD COLUMN room TEXT;
