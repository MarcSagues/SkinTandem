-- S26-Q (Marc, 2026-12-25): tell people when a skin they look for is listed, and let them save listings.
-- 1. Alerts for requests. Only what is listed after the request was made, edited or turned on again.
ALTER TABLE requests ADD COLUMN alerts_from timestamptz NOT NULL DEFAULT now();
ALTER TABLE user_settings ADD COLUMN skin_alerts boolean NOT NULL DEFAULT true;
CREATE TABLE request_alerts (
    request_id text NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
    listing_id text NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (request_id, listing_id)
);
CREATE INDEX request_alerts_listing_idx ON request_alerts(listing_id);
CREATE INDEX request_alerts_created_idx ON request_alerts(created_at);
ALTER TABLE notifications ADD COLUMN request_id text REFERENCES requests(id) ON DELETE CASCADE;
CREATE INDEX notifications_request_idx ON notifications(request_id) WHERE request_id IS NOT NULL;

-- 2. Saved listings. ask_minor is what the person was last told it asks for.
CREATE TABLE favourites (
    user_id text NOT NULL REFERENCES users(id),
    listing_id text NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    ask_minor integer CHECK (ask_minor IS NULL OR ask_minor > 0),
    gone_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX favourites_listing_idx ON favourites(listing_id);
