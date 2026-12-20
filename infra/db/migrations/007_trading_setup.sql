-- Steam trading setup (MVP 0.8). Marc's rule: a trader must configure their Steam Trade URL
-- before listing or trading, so offers can be sent without being Steam friends.
-- The Trade URL token is secret-bearing: stored encrypted (AES-256-GCM, user ID as associated data),
-- never logged, never shown on profiles or in chat, revealed only to the agreed sender of a trade
-- and only when the link is bound to the recipient's verified SteamID.
CREATE TABLE steam_trading_setup (
    user_id text PRIMARY KEY REFERENCES users(id),
    partner_account_id text NOT NULL CHECK (partner_account_id ~ '^[1-9][0-9]{0,9}$'),
    token_ciphertext text NOT NULL CHECK (token_ciphertext ~ '^[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$'),
    key_version smallint NOT NULL CHECK (key_version >= 1),
    -- Set only when the URL's partner matches the user's verified SteamID; NULL for demo or unverified accounts.
    bound_steam_id text CHECK (bound_steam_id IS NULL OR bound_steam_id ~ '^7656119[0-9]{10}$'),
    -- Inventory visibility is a separate Steam privacy setting. Only an authorized inventory sync may set it;
    -- no client endpoint can. UNKNOWN until such a sync exists.
    inventory_visibility text NOT NULL DEFAULT 'UNKNOWN' CHECK (inventory_visibility IN ('UNKNOWN', 'PUBLIC', 'NOT_PUBLIC')),
    inventory_checked_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((inventory_visibility = 'UNKNOWN') = (inventory_checked_at IS NULL))
);
-- One verified SkinTandem account per Steam account.
CREATE UNIQUE INDEX steam_trading_setup_bound_idx ON steam_trading_setup(bound_steam_id) WHERE bound_steam_id IS NOT NULL;
