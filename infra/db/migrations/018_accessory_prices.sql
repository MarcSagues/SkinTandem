-- S07-E: reference prices for applied stickers and charms (base item only, refreshed every 24 hours).
-- Market names the price queue and the view share. Steam labels: "Sticker: X" -> "Sticker | X",
-- "Charm: X" -> "Charm | X", "Sticker Slab: X" -> "Sticker Slab | X". An unnamed charm is skipped.
CREATE FUNCTION accessory_market_names(a jsonb) RETURNS TABLE(name text) LANGUAGE sql IMMUTABLE AS $$
 SELECT DISTINCT n FROM (
  SELECT 'Sticker | '||(s->>'name') AS n
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a->'stickers')='array' THEN a->'stickers' ELSE '[]'::jsonb END) s
   WHERE length(s->>'name') BETWEEN 1 AND 180
  UNION ALL
  SELECT CASE WHEN c->>'name' LIKE 'Sticker Slab: %' THEN 'Sticker Slab | '||substr(c->>'name',15) ELSE 'Charm | '||(c->>'name') END
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a->'charms')='array' THEN a->'charms' ELSE '[]'::jsonb END) c
   WHERE length(c->>'name') BETWEEN 1 AND 180 AND c->>'name'<>'Applied charm') x
$$;
-- Same view as 016 with accessory_prices appended: {"Sticker | X": price_minor, ...}.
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
 i.stickers,i.attachments,
 CASE WHEN i.source<>'steam' THEN NULL
      WHEN COALESCE(c.price_minor,p.price_minor) IS NOT NULL THEN 'priced'
      WHEN i.phase IS NULL AND i.steam_market_hash_name ~* '[|] (gamma )?doppler( |$)' THEN 'phase'
      WHEN feed.provider<>'csfloat' OR q.observed_at IS NULL OR q.observed_at<now()-interval '26 hours' THEN 'pending'
      WHEN q.listing_count IS NULL THEN 'error'
      ELSE 'thin' END AS price_state,
 CASE WHEN i.source='steam' AND c.price_minor IS NULL AND q.observed_at>=now()-interval '26 hours' THEN q.listing_count END AS quote_listings,
 (SELECT jsonb_object_agg(a.market_hash_name,a.price_minor) FROM csfloat_quotes a
   WHERE i.source='steam' AND feed.provider='csfloat' AND a.variant='' AND a.price_minor IS NOT NULL
    AND a.observed_at BETWEEN now()-interval '26 hours' AND now()+interval '60 seconds'
    AND a.market_hash_name IN (SELECT name FROM accessory_market_names(i.attachments))) AS accessory_prices
FROM inventory_items i
CROSS JOIN (SELECT COALESCE((SELECT provider FROM pricing_refresh ORDER BY last_attempt_at DESC,provider LIMIT 1),'skinport') AS provider) feed
LEFT JOIN csfloat_quotes q ON i.source='steam' AND feed.provider='csfloat'
 AND q.market_hash_name=i.steam_market_hash_name AND q.variant=COALESCE(i.phase,'')
 AND (q.variant='' OR q.paint_index=i.paint_index)
 AND (i.phase IS NOT NULL OR i.steam_market_hash_name !~* '[|] (gamma )?doppler( |$)')
LEFT JOIN csfloat_quotes c ON c.market_hash_name=q.market_hash_name AND c.variant=q.variant
 AND c.price_minor IS NOT NULL
 AND c.observed_at BETWEEN now()-interval '26 hours' AND now()+interval '60 seconds'
LEFT JOIN skinport_catalog p ON i.source='steam' AND feed.provider='skinport'
 AND i.steam_market_hash_name=p.market_hash_name AND COALESCE(i.phase,'')=p.variant
 AND p.price_minor IS NOT NULL AND p.observed_at >= now()-interval '24 hours'
 AND p.observed_at <= now()+interval '60 seconds'
 AND (i.phase IS NOT NULL OR (i.steam_market_hash_name !~* '[|] (gamma )?doppler( |$)'
  AND NOT EXISTS (SELECT 1 FROM skinport_catalog v WHERE v.market_hash_name=p.market_hash_name AND v.variant<>'')));
