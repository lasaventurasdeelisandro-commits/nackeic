-- NAKEIC Database Schema - Version 0003 (PostgreSQL)
-- E2EE Public Key Bundles Directory (ECDH P-256 / Signed Pre-Keys / Safety Fingerprint)

CREATE TABLE IF NOT EXISTS e2ee_key_bundles (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    algorithm VARCHAR(64) NOT NULL DEFAULT 'ECDH-P256-HKDF-AES256GCM',
    identity_public_key TEXT NOT NULL,
    signed_pre_key TEXT,
    safety_fingerprint VARCHAR(128) NOT NULL,
    updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_e2ee_updated ON e2ee_key_bundles(updated_at DESC);
