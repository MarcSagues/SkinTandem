-- Steam inventory sync (MVP 0.10). Source approved by Marc on 2026-12-19 (ADR-001, option A):
-- Steam Community's public CS2 inventory endpoint. It needs a Public inventory, gives no float
-- and no price, and is rate limited, so syncs are on demand, per user, with a cooldown.
-- Synced items: source = 'steam', float NULL (unknown), price_known = false with price_minor 0
-- until a price source is approved. Items that leave the Steam inventory are never deleted
-- (trade history and reservations reference them): they get removed_at and stop being tradable.
ALTER TABLE inventory_items ALTER COLUMN float DROP NOT NULL;
ALTER TABLE inventory_items ADD COLUMN price_known boolean NOT NULL DEFAULT true;
ALTER TABLE inventory_items ADD COLUMN steam_asset_id text CHECK (steam_asset_id IS NULL OR steam_asset_id ~ '^[1-9][0-9]{0,19}$');
ALTER TABLE inventory_items ADD COLUMN icon_path text CHECK (icon_path IS NULL OR (icon_path ~ '^[A-Za-z0-9_-]+$' AND length(icon_path) <= 2048));
ALTER TABLE inventory_items ADD COLUMN removed_at timestamptz;
ALTER TABLE inventory_items ADD CONSTRAINT inventory_items_unknown_price_check CHECK (price_known OR price_minor = 0);
ALTER TABLE inventory_items ADD CONSTRAINT inventory_items_float_known_check CHECK (float IS NOT NULL OR source = 'steam');
ALTER TABLE inventory_items ADD CONSTRAINT inventory_items_steam_check CHECK ((source = 'steam') = (steam_asset_id IS NOT NULL));
ALTER TABLE inventory_items ADD CONSTRAINT inventory_items_removed_check CHECK (removed_at IS NULL OR (NOT tradable AND NOT listed));
CREATE UNIQUE INDEX inventory_items_steam_asset_idx ON inventory_items(owner_id, steam_asset_id) WHERE steam_asset_id IS NOT NULL;

-- One row per user: throttles syncs (atomic cooldown on last_attempt_at) and records the last outcome.
CREATE TABLE steam_inventory_sync (
    user_id text PRIMARY KEY REFERENCES users(id),
    last_attempt_at timestamptz NOT NULL,
    last_result text CHECK (last_result IS NULL OR last_result IN ('OK', 'PRIVATE', 'RATE_LIMITED', 'UNAVAILABLE')),
    last_success_at timestamptz,
    item_count integer CHECK (item_count IS NULL OR item_count >= 0),
    CHECK ((last_success_at IS NULL) = (item_count IS NULL))
);
