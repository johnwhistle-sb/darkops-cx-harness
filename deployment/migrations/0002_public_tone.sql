CREATE TABLE IF NOT EXISTS public_tone_daily (
  day TEXT PRIMARY KEY,
  calls INTEGER NOT NULL CHECK (calls > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS public_tone_cache (
  cache_key TEXT PRIMARY KEY,
  opening TEXT NOT NULL,
  closing TEXT NOT NULL
);
