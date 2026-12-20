-- Exact source identity from Steam. Legacy assets stay unpriced until re-synced.
ALTER TABLE inventory_items ADD COLUMN steam_market_hash_name text
  CHECK (steam_market_hash_name IS NULL OR (source='steam' AND length(steam_market_hash_name) BETWEEN 1 AND 200));
CREATE INDEX inventory_items_market_hash_idx ON inventory_items(steam_market_hash_name) WHERE source='steam';

-- Shared feed cache: quote is nullable (unknown/out of stock), exact variant key.
CREATE TABLE skinport_catalog (
  market_hash_name text NOT NULL CHECK (length(market_hash_name) BETWEEN 1 AND 200),
  variant text NOT NULL CHECK (variant IN ('','Phase 1','Phase 2','Phase 3','Phase 4','Ruby','Sapphire','Black Pearl','Emerald')),
  price_minor integer CHECK (price_minor > 0),
  observed_at timestamptz,
  quantity integer NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (market_hash_name,variant),
  CHECK ((price_minor IS NULL) = (observed_at IS NULL)),
  CHECK (price_minor IS NULL OR quantity > 0)
);

-- Global cooldown/lease across all workers connected to this database.
CREATE TABLE pricing_refresh (
  provider text PRIMARY KEY CHECK (provider='skinport'),
  attempt_id text,
  lease_until timestamptz,
  next_attempt_at timestamptz NOT NULL,
  last_attempt_at timestamptz NOT NULL,
  last_success_at timestamptz,
  last_result text CHECK (last_result IN ('OK','UNAVAILABLE','RATE_LIMITED')),
  quote_count integer CHECK (quote_count >= 0),
  CHECK ((attempt_id IS NULL) = (lease_until IS NULL))
);

-- No price write into Steam ownership rows. Evaluate freshness on every read;
-- immutable revisions preserve the original estimate. Avoid matching ambiguous
-- phases even if the supplier publishes a generic/null-variant Doppler row.
CREATE VIEW valued_inventory_items AS
SELECT i.id,i.owner_id,i.catalog_key,i.title,i.category,i.wear,i.float,i.phase,
 CASE WHEN i.source='steam' THEN COALESCE(p.price_minor,0) ELSE i.price_minor END AS price_minor,
 i.currency,i.tradable,i.listed,i.source,i.sampled_at,
 CASE WHEN i.source='steam' THEN p.price_minor IS NOT NULL ELSE i.price_known END AS price_known,
 i.steam_asset_id,i.icon_path,i.removed_at,i.steam_market_hash_name,
 CASE WHEN i.source='steam' AND p.price_minor IS NOT NULL THEN 'Skinport (listing median)'
      WHEN i.source<>'steam' AND i.price_known AND i.price_minor>0 THEN i.source END AS price_source,
 CASE WHEN i.source='steam' THEN p.observed_at
      WHEN i.price_known AND i.price_minor>0 THEN i.sampled_at END AS price_observed_at
FROM inventory_items i
LEFT JOIN skinport_catalog p ON i.source='steam'
 AND i.steam_market_hash_name=p.market_hash_name AND COALESCE(i.phase,'')=p.variant
 AND p.price_minor IS NOT NULL AND p.observed_at >= now()-interval '24 hours'
 AND p.observed_at <= now()+interval '60 seconds'
 AND (i.phase IS NOT NULL OR (i.steam_market_hash_name !~* '\\| (gamma )?doppler( |$)'
  AND NOT EXISTS (SELECT 1 FROM skinport_catalog v WHERE v.market_hash_name=p.market_hash_name AND v.variant<>'')));

ALTER TABLE revision_assets ADD COLUMN snapshot_price_source text;
ALTER TABLE revision_assets ADD COLUMN snapshot_price_observed_at timestamptz;
ALTER TABLE revision_assets ADD CONSTRAINT revision_price_provenance_pair
 CHECK ((snapshot_price_source IS NULL) = (snapshot_price_observed_at IS NULL));
