-- NAKEIC Migration 0004: Pulso Diario (Streaks, XP & Missions) + LIVE Polls & Coin Drops
-- =================================================================================

CREATE TABLE IF NOT EXISTS user_engagement (
  user_id VARCHAR(64) PRIMARY KEY,
  streak_days INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_check_in_date VARCHAR(16),
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  tier VARCHAR(32) NOT NULL DEFAULT 'Explorador',
  total_check_ins INTEGER NOT NULL DEFAULT 0,
  missions_date VARCHAR(16) NOT NULL,
  missions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_engagement_xp ON user_engagement(xp DESC, streak_days DESC);

CREATE TABLE IF NOT EXISTS live_polls (
  id VARCHAR(64) PRIMARY KEY,
  room_id VARCHAR(64) NOT NULL,
  host_id VARCHAR(64) NOT NULL,
  question VARCHAR(240) NOT NULL,
  options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  created_at BIGINT NOT NULL,
  closes_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_live_polls_room ON live_polls(room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS live_coin_drops (
  id VARCHAR(64) PRIMARY KEY,
  room_id VARCHAR(64) NOT NULL,
  sponsor_user_id VARCHAR(64) NOT NULL,
  sponsor_name VARCHAR(120) NOT NULL,
  total_coins INTEGER NOT NULL,
  remaining_coins INTEGER NOT NULL,
  total_slots INTEGER NOT NULL,
  claimed_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_live_coin_drops_room ON live_coin_drops(room_id, created_at DESC);
