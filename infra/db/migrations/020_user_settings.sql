-- S06-A: per-account defaults for new listings (S09-A single listing, S10-E bulk listing).
-- Appearance (theme, accent) is a per-device preference kept in the browser, not here.
CREATE TABLE user_settings (
 user_id text PRIMARY KEY REFERENCES users(id),
 default_margin_pct numeric(6,2) NOT NULL DEFAULT 8 CHECK (default_margin_pct BETWEEN -90 AND 500),
 default_max_discount_pct numeric(5,2) CHECK (default_max_discount_pct BETWEEN 0 AND 95),
 updated_at timestamptz NOT NULL DEFAULT now()
);
