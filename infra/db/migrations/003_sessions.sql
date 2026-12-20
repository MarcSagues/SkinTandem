-- Opaque application sessions, not Steam credentials or Steam authorization.
-- Session and CSRF tokens are never persisted in plaintext.
CREATE TABLE app_sessions (
    session_hash text PRIMARY KEY CHECK (session_hash ~ '^[0-9a-f]{64}$'),
    csrf_hash text NOT NULL CHECK (csrf_hash ~ '^[0-9a-f]{64}$'),
    actor_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    revoked_at timestamptz CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX app_sessions_actor_idx ON app_sessions(actor_id, expires_at) WHERE revoked_at IS NULL;
CREATE INDEX app_sessions_expiry_idx ON app_sessions(expires_at);
