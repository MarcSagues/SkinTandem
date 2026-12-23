-- S16-D (ADR-016, Marc 2026-12-23): the optional extension reports by itself what the owner's Steam shows for their agreed
-- trades. It uses its own token, valid only for that: never the session, never able to trade. Only a hash is stored.
CREATE TABLE extension_tokens (
    token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    user_id text NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX extension_tokens_user ON extension_tokens(user_id, created_at);
