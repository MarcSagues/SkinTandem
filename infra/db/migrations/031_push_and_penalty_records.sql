-- S25-C (Marc, 2026-12-24). ADR-018: browser notifications. The push service only gets an empty wake-up; the text is read
-- from SkinTandem by the person's own browser. `pushed_at` marks what already woke a browser.
ALTER TABLE notifications ADD COLUMN pushed_at timestamptz;
CREATE INDEX notifications_recent_idx ON notifications(created_at) WHERE pushed_at IS NULL AND read_at IS NULL;
CREATE TABLE push_subscriptions (
    endpoint text PRIMARY KEY CHECK (length(endpoint) BETWEEN 20 AND 1000 AND endpoint LIKE 'https://%'),
    user_id text NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions(user_id, created_at DESC);
-- ADR-017: automatic penalties outlive a deleted account for the 90 days they count. Only a keyed hash of the SteamID, never the ID.
CREATE TABLE penalty_records (
    sanction_id text PRIMARY KEY,
    identity_hash text NOT NULL CHECK (identity_hash ~ '^[0-9a-f]{64}$'),
    created_at timestamptz NOT NULL
);
CREATE INDEX penalty_records_identity_idx ON penalty_records(identity_hash, created_at);
-- Each trader can hide the link to their Steam profile. Shown unless they turn it off.
ALTER TABLE user_settings ADD COLUMN show_steam_profile boolean NOT NULL DEFAULT true;
-- Marc: "an option to list every new skin by itself". Off unless turned on; only skins first seen after that moment.
ALTER TABLE user_settings ADD COLUMN auto_list_since timestamptz;
ALTER TABLE user_settings ADD COLUMN auto_list_min_minor integer NOT NULL DEFAULT 0 CHECK (auto_list_min_minor BETWEEN 0 AND 100000000);
ALTER TABLE inventory_items ADD COLUMN first_seen_at timestamptz NOT NULL DEFAULT now();
