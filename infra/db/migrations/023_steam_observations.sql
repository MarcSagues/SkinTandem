-- S16-B (ADR-014 phase 3, Marc 2026-12-21): what a participant's optional browser extension saw on their own Steam
-- trade offers page for a trade's offer. A participant observation only: never proof, never a trade status change,
-- never reputation. One row per trade and observer (latest sighting wins).
CREATE TABLE steam_offer_observations (
    trade_id text NOT NULL REFERENCES trades(id),
    observer_id text NOT NULL REFERENCES users(id),
    steam_offer_id text NOT NULL CHECK (steam_offer_id ~ '^[1-9][0-9]{0,19}$'),
    state text NOT NULL CHECK (state IN ('ACTIVE','NEEDS_CONFIRMATION','ACCEPTED','DECLINED','CANCELED','COUNTERED','IN_ESCROW','EXPIRED','INVALID')),
    seen_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (trade_id, observer_id)
);
