-- 0.13: item metadata from the approved Steam inventory and separately opt-in provider.
DROP VIEW valued_inventory_items;
ALTER TABLE inventory_items ALTER COLUMN float TYPE double precision USING float::double precision;
ALTER TABLE inventory_items ADD COLUMN paint_seed integer CHECK (paint_seed BETWEEN 0 AND 1000);
ALTER TABLE inventory_items ADD COLUMN paint_index integer CHECK (paint_index >= 0);
ALTER TABLE inventory_items ADD COLUMN inspect_link text CHECK (inspect_link IS NULL OR (source='steam' AND length(inspect_link)<=4200 AND inspect_link ~ '^steam://run/730//[+]csgo_econ_action_preview%20[0-9A-F]+$'));
ALTER TABLE inventory_items ADD COLUMN float_source text CHECK (float_source IN ('steam','cs2-space'));
ALTER TABLE inventory_items ADD COLUMN seed_source text CHECK (seed_source IN ('steam','cs2-space'));
ALTER TABLE inventory_items ADD COLUMN finish_source text CHECK (finish_source='cs2-space');
ALTER TABLE inventory_items ADD COLUMN float_observed_at timestamptz;
ALTER TABLE inventory_items ADD COLUMN seed_observed_at timestamptz;
ALTER TABLE inventory_items ADD COLUMN finish_observed_at timestamptz;
ALTER TABLE inventory_items ADD CONSTRAINT inventory_metadata_provenance CHECK (
 (float_source IS NULL)=(float_observed_at IS NULL) AND (seed_source IS NULL)=(seed_observed_at IS NULL) AND (finish_source IS NULL)=(finish_observed_at IS NULL)
 AND (float_source IS NULL OR (source='steam' AND float IS NOT NULL))
 AND (seed_source IS NULL OR (source='steam' AND paint_seed IS NOT NULL))
 AND (finish_source IS NULL OR (source='steam' AND paint_index IS NOT NULL)));
-- Only ordinary real Steam records with known provenance are emitted by our sync path.
-- Demo phase/float remain explicitly synthetic.

CREATE TABLE inspection_provider_gate (
 provider text PRIMARY KEY CHECK(provider='cs2-space'),
 attempt_id text,
 lease_until timestamptz,
 next_attempt_at timestamptz NOT NULL,
 CHECK ((attempt_id IS NULL)=(lease_until IS NULL))
);

CREATE VIEW valued_inventory_items AS
SELECT i.id,i.owner_id,i.catalog_key,i.title,i.category,i.wear,i.float,i.phase,
 CASE WHEN i.source='steam' THEN COALESCE(p.price_minor,0) ELSE i.price_minor END AS price_minor,
 i.currency,i.tradable,i.listed,i.source,i.sampled_at,
 CASE WHEN i.source='steam' THEN p.price_minor IS NOT NULL ELSE i.price_known END AS price_known,
 i.steam_asset_id,i.icon_path,i.removed_at,i.steam_market_hash_name,
 i.paint_seed,i.paint_index,i.inspect_link,i.float_source,i.seed_source,i.finish_source,i.float_observed_at,i.seed_observed_at,i.finish_observed_at,
 CASE WHEN i.source='steam' AND p.price_minor IS NOT NULL THEN 'Skinport (listing median)'
      WHEN i.source<>'steam' AND i.price_known AND i.price_minor>0 THEN i.source END AS price_source,
 CASE WHEN i.source='steam' THEN p.observed_at
      WHEN i.price_known AND i.price_minor>0 THEN i.sampled_at END AS price_observed_at
FROM inventory_items i
LEFT JOIN skinport_catalog p ON i.source='steam'
 AND i.steam_market_hash_name=p.market_hash_name AND COALESCE(i.phase,'')=p.variant
 AND p.price_minor IS NOT NULL AND p.observed_at >= now()-interval '24 hours'
 AND p.observed_at <= now()+interval '60 seconds'
 AND (i.phase IS NOT NULL OR (i.steam_market_hash_name !~* '[|] (gamma )?doppler( |$)'
  AND NOT EXISTS (SELECT 1 FROM skinport_catalog v WHERE v.market_hash_name=p.market_hash_name AND v.variant<>'')));

ALTER TABLE revision_assets ADD COLUMN snapshot_wear text;
ALTER TABLE revision_assets ADD COLUMN snapshot_float double precision CHECK (snapshot_float BETWEEN 0 AND 1);
ALTER TABLE revision_assets ADD COLUMN snapshot_phase text;
ALTER TABLE revision_assets ADD COLUMN snapshot_paint_seed integer CHECK (snapshot_paint_seed BETWEEN 0 AND 1000);
ALTER TABLE revision_assets ADD COLUMN snapshot_paint_index integer CHECK (snapshot_paint_index >= 0);
ALTER TABLE revision_assets ADD COLUMN snapshot_float_source text;
ALTER TABLE revision_assets ADD COLUMN snapshot_seed_source text;
ALTER TABLE revision_assets ADD COLUMN snapshot_finish_source text;
