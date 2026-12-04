ALTER TABLE retros ADD COLUMN discord_instance TEXT;
CREATE INDEX retros_discord_instance ON retros(discord_instance, created_at DESC, id DESC)
  WHERE discord_instance IS NOT NULL;
