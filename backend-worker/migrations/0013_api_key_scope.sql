-- What a key may do: 'full' acts as its owner, 'runner' only reads test runs and cases and reports results.
ALTER TABLE api_keys ADD COLUMN scope TEXT NOT NULL DEFAULT 'full';
