-- SkinTandem first vertical slice: PostgreSQL 16+, also executable in PGlite.
-- All prices are estimates stored in whole euro cents. Internal identifiers and
-- external Steam IDs stay text so 64-bit identifiers never lose precision.
CREATE TABLE users (
    id text PRIMARY KEY CHECK (length(id) > 0),
    steam_id text UNIQUE CHECK (steam_id IS NULL OR steam_id ~ '^[0-9]{1,20}$'),
    display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 100),
    identity_verified boolean NOT NULL DEFAULT false,
    CHECK (NOT identity_verified OR steam_id IS NOT NULL)
);

CREATE TABLE inventory_items (
    id text PRIMARY KEY CHECK (length(id) > 0),
    owner_id text NOT NULL REFERENCES users(id),
    catalog_key text NOT NULL CHECK (length(btrim(catalog_key)) > 0),
    title text NOT NULL CHECK (length(btrim(title)) > 0),
    category text NOT NULL CHECK (category IN ('knife', 'glove', 'rifle', 'pistol', 'sniper', 'smg', 'shotgun', 'machinegun', 'other')),
    wear text NOT NULL CHECK (length(btrim(wear)) > 0),
    float numeric(9,8) NOT NULL CHECK (float BETWEEN 0 AND 1),
    phase text,
    price_minor integer NOT NULL CHECK (price_minor >= 0),
    currency text NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
    tradable boolean NOT NULL DEFAULT false,
    listed boolean NOT NULL DEFAULT false,
    source text NOT NULL CHECK (length(btrim(source)) > 0),
    sampled_at timestamptz NOT NULL,
    UNIQUE (id, owner_id)
);
CREATE INDEX inventory_items_owner_idx ON inventory_items(owner_id);
CREATE INDEX inventory_items_catalog_idx ON inventory_items(catalog_key);
CREATE INDEX inventory_items_market_idx ON inventory_items(category, price_minor) WHERE listed AND tradable;

CREATE TABLE listings (
    id text PRIMARY KEY CHECK (length(id) > 0),
    owner_id text NOT NULL REFERENCES users(id),
    asset_id text NOT NULL UNIQUE,
    wanted_kind text NOT NULL CHECK (wanted_kind IN ('open', 'category', 'item', 'range')),
    wanted_category text,
    wanted_title text,
    wanted_min_minor integer,
    wanted_max_minor integer,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (asset_id, owner_id) REFERENCES inventory_items(id, owner_id),
    CHECK (
        (wanted_kind = 'open' AND wanted_category IS NULL AND wanted_title IS NULL
            AND wanted_min_minor IS NULL AND wanted_max_minor IS NULL)
        OR (wanted_kind = 'category' AND wanted_category IS NOT NULL
            AND length(btrim(wanted_category)) > 0 AND wanted_title IS NULL
            AND wanted_min_minor IS NULL AND wanted_max_minor IS NULL)
        OR (wanted_kind = 'item' AND wanted_title IS NOT NULL
            AND length(btrim(wanted_title)) > 0 AND wanted_category IS NULL
            AND wanted_min_minor IS NULL AND wanted_max_minor IS NULL)
        OR (wanted_kind = 'range' AND wanted_category IS NULL AND wanted_title IS NULL
            AND wanted_min_minor IS NOT NULL AND wanted_max_minor IS NOT NULL
            AND wanted_min_minor >= 0 AND wanted_max_minor >= wanted_min_minor)
    )
);
CREATE INDEX listings_active_idx ON listings(created_at DESC, id) WHERE status = 'active';
CREATE INDEX listings_owner_idx ON listings(owner_id, status);

CREATE TABLE requests (
    id text PRIMARY KEY CHECK (length(id) > 0),
    owner_id text NOT NULL REFERENCES users(id),
    target_kind text NOT NULL CHECK (target_kind IN ('any', 'category', 'skin')),
    target_category text,
    target_title text,
    wear text,
    phase text,
    max_float numeric(9,8) NOT NULL DEFAULT 1 CHECK (max_float BETWEEN 0 AND 1),
    tolerance integer NOT NULL DEFAULT 10 CHECK (tolerance BETWEEN 0 AND 100),
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (
        (target_kind = 'any' AND target_category IS NULL AND target_title IS NULL AND phase IS NULL)
        OR (target_kind = 'category' AND target_category IS NOT NULL
            AND length(btrim(target_category)) > 0 AND target_title IS NULL AND phase IS NULL)
        OR (target_kind = 'skin' AND target_title IS NOT NULL
            AND length(btrim(target_title)) > 0 AND target_category IS NULL)
    )
);
CREATE INDEX requests_owner_idx ON requests(owner_id, active, created_at DESC);
CREATE INDEX requests_community_idx ON requests(created_at DESC, id) WHERE active;
CREATE TABLE request_assets (
    request_id text NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
    asset_id text NOT NULL REFERENCES inventory_items(id),
    PRIMARY KEY (request_id, asset_id)
);
CREATE INDEX request_assets_asset_idx ON request_assets(asset_id);

-- A saved trade exists only after Send. A draft belongs in the client or a
-- separate draft aggregate; it must not inflate active trade counters.
CREATE TABLE trades (
    id text PRIMARY KEY CHECK (length(id) > 0),
    initiator_id text NOT NULL REFERENCES users(id),
    recipient_id text NOT NULL REFERENCES users(id),
    status text NOT NULL CHECK (status IN (
        'SENT', 'COUNTERED', 'AGREED', 'PENDING_ON_STEAM', 'TRADE_PROTECTION',
        'FINAL', 'WITHDRAWN', 'DECLINED', 'EXPIRED', 'REVERSED', 'MISMATCH', 'CLOSED_UNVERIFIED'
    )),
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    current_revision integer NOT NULL DEFAULT 1 CHECK (current_revision >= 1),
    accepted_revision integer CHECK (accepted_revision IS NULL OR accepted_revision >= 1),
    steam_offer_id text UNIQUE CHECK (steam_offer_id IS NULL OR length(btrim(steam_offer_id)) > 0),
    protected_until timestamptz,
    steam_verification text CHECK (steam_verification IS NULL OR steam_verification IN ('REPORTED', 'VERIFIED')),
    last_steam_observation_at timestamptz,
    steam_outcome text CHECK (steam_outcome IS NULL OR steam_outcome IN ('PENDING','DECLINED','CANCELED','EXPIRED','ACCEPTED','FINALIZED','REVERSED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (initiator_id <> recipient_id),
    CHECK (accepted_revision IS NULL OR accepted_revision = current_revision),
    CHECK (status NOT IN ('AGREED', 'PENDING_ON_STEAM', 'TRADE_PROTECTION', 'FINAL', 'REVERSED', 'MISMATCH') OR accepted_revision IS NOT NULL),
    CHECK (status NOT IN ('SENT', 'COUNTERED') OR accepted_revision IS NULL),
    CHECK (status NOT IN ('TRADE_PROTECTION', 'FINAL', 'REVERSED') OR protected_until IS NOT NULL),
    CHECK (status NOT IN ('TRADE_PROTECTION', 'FINAL', 'REVERSED', 'MISMATCH') OR steam_verification IS NOT DISTINCT FROM 'VERIFIED'),
    CHECK (steam_verification IS NULL OR steam_offer_id IS NOT NULL),
    CHECK (steam_verification IS DISTINCT FROM 'VERIFIED' OR last_steam_observation_at IS NOT NULL),
    CHECK (steam_outcome IS NULL OR steam_verification IS NOT DISTINCT FROM 'VERIFIED')
);
CREATE INDEX trades_initiator_idx ON trades(initiator_id, status, updated_at DESC);
CREATE INDEX trades_recipient_idx ON trades(recipient_id, status, updated_at DESC);
CREATE INDEX trades_steam_pending_idx ON trades(updated_at) WHERE status IN ('PENDING_ON_STEAM', 'TRADE_PROTECTION');

CREATE TABLE trade_revisions (
    trade_id text NOT NULL REFERENCES trades(id),
    revision integer NOT NULL CHECK (revision >= 1),
    proposer_id text NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (trade_id, revision)
);
-- Deferred references allow the trade row and its first immutable revision to be
-- inserted in either order within a single transaction. They must agree at commit.
ALTER TABLE trades ADD CONSTRAINT trades_current_revision_fk
    FOREIGN KEY (id, current_revision) REFERENCES trade_revisions(trade_id, revision)
    DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE trades ADD CONSTRAINT trades_accepted_revision_fk
    FOREIGN KEY (id, accepted_revision) REFERENCES trade_revisions(trade_id, revision)
    DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE revision_assets (
    trade_id text NOT NULL,
    revision integer NOT NULL,
    asset_id text NOT NULL REFERENCES inventory_items(id),
    -- Side is from the INITIATOR perspective for every revision. A counteroffer
    -- cannot silently reverse which player owns the asset.
    side text NOT NULL CHECK (side IN ('offered', 'requested')),
    snapshot_owner_id text NOT NULL REFERENCES users(id),
    snapshot_title text NOT NULL CHECK (length(btrim(snapshot_title)) > 0),
    snapshot_price_minor integer NOT NULL CHECK (snapshot_price_minor >= 0),
    PRIMARY KEY (trade_id, revision, asset_id),
    FOREIGN KEY (trade_id, revision) REFERENCES trade_revisions(trade_id, revision)
);
CREATE INDEX revision_assets_asset_idx ON revision_assets(asset_id);

CREATE TABLE trade_events (
    id text PRIMARY KEY CHECK (length(id) > 0),
    trade_id text NOT NULL REFERENCES trades(id),
    actor_id text REFERENCES users(id),
    status text NOT NULL CHECK (status IN (
        'SENT', 'COUNTERED', 'AGREED', 'PENDING_ON_STEAM', 'TRADE_PROTECTION',
        'FINAL', 'WITHDRAWN', 'DECLINED', 'EXPIRED', 'REVERSED', 'MISMATCH', 'CLOSED_UNVERIFIED'
    )),
    kind text NOT NULL CHECK (length(btrim(kind)) > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
    UNIQUE (id, trade_id)
);
CREATE INDEX trade_events_trade_idx ON trade_events(trade_id, created_at, id);

CREATE TABLE notifications (
    id text PRIMARY KEY CHECK (length(id) > 0),
    user_id text NOT NULL REFERENCES users(id),
    trade_id text REFERENCES trades(id),
    event_id text REFERENCES trade_events(id),
    kind text NOT NULL CHECK (length(btrim(kind)) > 0),
    message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 1000),
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz,
    FOREIGN KEY (event_id, trade_id) REFERENCES trade_events(id, trade_id),
    UNIQUE (user_id, event_id, kind),
    CHECK (event_id IS NULL OR trade_id IS NOT NULL),
    CHECK (read_at IS NULL OR read_at >= created_at)
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC, id);
CREATE INDEX notifications_unread_idx ON notifications(user_id, created_at DESC) WHERE read_at IS NULL;

-- The primary key is the atomic uniqueness constraint: only one agreement may
-- reserve the same asset in SkinTandem, independent of concurrent HTTP requests.
-- This never locks or holds the actual Steam item. Release by deleting the row
-- transactionally with the terminal/reopened trade update and event.
CREATE TABLE trade_reservations (
    asset_id text PRIMARY KEY REFERENCES inventory_items(id),
    trade_id text NOT NULL REFERENCES trades(id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trade_reservations_trade_idx ON trade_reservations(trade_id);

CREATE TABLE messages (
    id text PRIMARY KEY CHECK (length(id) > 0),
    trade_id text NOT NULL REFERENCES trades(id),
    sender_id text NOT NULL REFERENCES users(id),
    body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 500),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_trade_idx ON messages(trade_id, created_at, id);

-- Proposal revisions, item snapshots and events are append-only for ordinary
-- application operations. Any future lawful deletion/redaction must be designed
-- as an explicit privileged maintenance operation, never a regular API update.
CREATE FUNCTION forbid_immutable_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Immutable trade record cannot be changed' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER trade_revisions_immutable BEFORE UPDATE OR DELETE ON trade_revisions
    FOR EACH ROW EXECUTE FUNCTION forbid_immutable_change();
CREATE TRIGGER revision_assets_immutable BEFORE UPDATE OR DELETE ON revision_assets
    FOR EACH ROW EXECUTE FUNCTION forbid_immutable_change();
CREATE TRIGGER trade_events_immutable BEFORE UPDATE OR DELETE ON trade_events
    FOR EACH ROW EXECUTE FUNCTION forbid_immutable_change();
