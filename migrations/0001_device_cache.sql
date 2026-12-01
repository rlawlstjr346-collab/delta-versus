CREATE TABLE IF NOT EXISTS device_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_device_cache_updated_at ON device_cache(updated_at);
