-- Keep application authentication modes separate. Existing sessions are demo
-- sessions; no real Steam credential/session is ever stored here.
ALTER TABLE app_sessions ADD COLUMN auth_mode text NOT NULL DEFAULT 'DEMO'
    CHECK (auth_mode IN ('DEMO', 'STEAM'));

-- Server-generated login challenges. Only hashes of the random state and
-- browser binding are stored. Full return_to (which includes state) is not
-- persisted. A challenge is bound to the exact registered realm/callback and
-- onboarding mode that created it.
CREATE TABLE steam_login_challenges (
    state_hash text PRIMARY KEY CHECK (state_hash ~ '^[0-9a-f]{64}$'),
    browser_hash text NOT NULL CHECK (browser_hash ~ '^[0-9a-f]{64}$'),
    realm text NOT NULL CHECK (length(realm) BETWEEN 1 AND 2048),
    callback_base text NOT NULL CHECK (length(callback_base) BETWEEN 1 AND 2048),
    mode text NOT NULL CHECK (mode IN ('test', 'approved')),
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    consumed_at timestamptz,
    CHECK (consumed_at IS NULL OR (consumed_at >= created_at AND consumed_at < expires_at))
);
CREATE INDEX steam_login_challenges_expiry_idx ON steam_login_challenges(expires_at);

-- A provider nonce may be accepted once irrespective of which challenge
-- yielded it. Preserve its hash separately from browser state; do not retain
-- original OpenID assertions. This row and challenge consumption commit in
-- the same transaction as account resolution/provisioning.
CREATE TABLE steam_login_nonces (
    nonce_hash text PRIMARY KEY CHECK (nonce_hash ~ '^[0-9a-f]{64}$'),
    challenge_hash text NOT NULL UNIQUE REFERENCES steam_login_challenges(state_hash),
    accepted_at timestamptz NOT NULL
);
