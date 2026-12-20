-- Mutable Steam decoration metadata, independent of price and ownership.
-- NULL means no usable sticker information, including pre-migration snapshots.
ALTER TABLE inventory_items ADD COLUMN stickers jsonb
 CHECK (stickers IS NULL OR (jsonb_typeof(stickers)='array' AND jsonb_array_length(stickers) BETWEEN 1 AND 5));
ALTER TABLE revision_assets ADD COLUMN snapshot_stickers jsonb
 CHECK (snapshot_stickers IS NULL OR (jsonb_typeof(snapshot_stickers)='array' AND jsonb_array_length(snapshot_stickers) BETWEEN 1 AND 5));

-- Keep existing column order and quote rules; append stickers to the read model.
CREATE OR REPLACE VIEW valued_inventory_items AS
SELECT i.id,i.owner_id,i.catalog_key,i.title,i.category,i.wear,i.float,i.phase,
 CASE WHEN i.source='steam' THEN COALESCE(p.price_minor,0) ELSE i.price_minor END AS price_minor,
 i.currency,i.tradable,i.listed,i.source,i.sampled_at,
 CASE WHEN i.source='steam' THEN p.price_minor IS NOT NULL ELSE i.price_known END AS price_known,
 i.steam_asset_id,i.icon_path,i.removed_at,i.steam_market_hash_name,
 i.paint_seed,i.paint_index,i.inspect_link,i.float_source,i.seed_source,i.finish_source,i.float_observed_at,i.seed_observed_at,i.finish_observed_at,
 CASE WHEN i.source='steam' AND p.price_minor IS NOT NULL THEN 'Skinport (listing median)'
      WHEN i.source<>'steam' AND i.price_known AND i.price_minor>0 THEN i.source END AS price_source,
 CASE WHEN i.source='steam' THEN p.observed_at
      WHEN i.price_known AND i.price_minor>0 THEN i.sampled_at END AS price_observed_at,
 i.stickers
FROM inventory_items i
LEFT JOIN skinport_catalog p ON i.source='steam'
 AND i.steam_market_hash_name=p.market_hash_name AND COALESCE(i.phase,'')=p.variant
 AND p.price_minor IS NOT NULL AND p.observed_at >= now()-interval '24 hours'
 AND p.observed_at <= now()+interval '60 seconds'
 AND (i.phase IS NOT NULL OR (i.steam_market_hash_name !~* '[|] (gamma )?doppler( |$)'
  AND NOT EXISTS (SELECT 1 FROM skinport_catalog v WHERE v.market_hash_name=p.market_hash_name AND v.variant<>'')));
