-- One configured provider at a time. Never silently substitute a different price basis.
ALTER TABLE pricing_refresh DROP CONSTRAINT pricing_refresh_provider_check;
ALTER TABLE pricing_refresh ADD CHECK (provider IN ('skinport','csfloat'));
ALTER TABLE pricing_refresh DROP CONSTRAINT pricing_refresh_last_result_check;
ALTER TABLE pricing_refresh ADD CHECK (last_result IN ('OK','UNAVAILABLE','RATE_LIMITED','ACCESS_DENIED'));
ALTER TABLE inventory_items DROP CONSTRAINT inventory_items_finish_source_check;
ALTER TABLE inventory_items ADD CHECK (finish_source IN ('cs2-space','steam'));
ALTER TABLE inventory_items ADD COLUMN attachments jsonb CHECK (jsonb_typeof(attachments)='object');
ALTER TABLE revision_assets ADD COLUMN snapshot_attachments jsonb CHECK (jsonb_typeof(snapshot_attachments)='object');

CREATE TABLE csfloat_quotes (
 market_hash_name text NOT NULL CHECK (length(market_hash_name) BETWEEN 1 AND 200),
 variant text NOT NULL,
 paint_index integer,
 price_minor integer CHECK (price_minor>0),
 usd_minor integer CHECK (usd_minor>0),
 usd_per_eur numeric NOT NULL CHECK (usd_per_eur>0),
 fx_date date NOT NULL,
 observed_at timestamptz NOT NULL,
 PRIMARY KEY (market_hash_name,variant),
 CHECK ((price_minor IS NULL)=(usd_minor IS NULL)),
 CHECK ((variant='')=(paint_index IS NULL))
);
CREATE OR REPLACE VIEW valued_inventory_items AS
SELECT i.id,i.owner_id,i.catalog_key,i.title,i.category,i.wear,i.float,i.phase,
 CASE WHEN i.source='steam' THEN COALESCE(c.price_minor,p.price_minor,0) ELSE i.price_minor END AS price_minor,
 i.currency,i.tradable,i.listed,i.source,i.sampled_at,
 CASE WHEN i.source='steam' THEN COALESCE(c.price_minor,p.price_minor) IS NOT NULL ELSE i.price_known END AS price_known,
 i.steam_asset_id,i.icon_path,i.removed_at,i.steam_market_hash_name,
 i.paint_seed,i.paint_index,i.inspect_link,i.float_source,i.seed_source,i.finish_source,i.float_observed_at,i.seed_observed_at,i.finish_observed_at,
 CASE WHEN c.price_minor IS NOT NULL THEN 'CSFloat (median of 3 lowest buy-now listings, ECB FX)'
      WHEN i.source='steam' AND p.price_minor IS NOT NULL THEN 'Skinport (listing median)'
      WHEN i.source<>'steam' AND i.price_known AND i.price_minor>0 THEN i.source END AS price_source,
 CASE WHEN i.source='steam' THEN COALESCE(c.observed_at,p.observed_at)
      WHEN i.price_known AND i.price_minor>0 THEN i.sampled_at END AS price_observed_at,
 i.stickers,i.attachments
FROM inventory_items i
CROSS JOIN (SELECT COALESCE((SELECT provider FROM pricing_refresh ORDER BY last_attempt_at DESC,provider LIMIT 1),'skinport') AS provider) feed
LEFT JOIN csfloat_quotes c ON i.source='steam' AND feed.provider='csfloat'
 AND c.market_hash_name=i.steam_market_hash_name AND c.variant=COALESCE(i.phase,'')
 AND (c.variant='' OR c.paint_index=i.paint_index)
 AND (i.phase IS NOT NULL OR i.steam_market_hash_name !~* '[|] (gamma )?doppler( |$)')
 AND c.observed_at BETWEEN now()-interval '15 minutes' AND now()+interval '60 seconds'
LEFT JOIN skinport_catalog p ON i.source='steam' AND feed.provider='skinport'
 AND i.steam_market_hash_name=p.market_hash_name AND COALESCE(i.phase,'')=p.variant
 AND p.price_minor IS NOT NULL AND p.observed_at >= now()-interval '24 hours'
 AND p.observed_at <= now()+interval '60 seconds'
 AND (i.phase IS NOT NULL OR (i.steam_market_hash_name !~* '[|] (gamma )?doppler( |$)'
  AND NOT EXISTS (SELECT 1 FROM skinport_catalog v WHERE v.market_hash_name=p.market_hash_name AND v.variant<>'')));
