-- S26-R (Marc, 2026-12-25): a Skinport price can be the median of real sales instead of asking prices. Off until PRICE_SALES=1 (ADR-020).
ALTER TABLE skinport_catalog ADD COLUMN basis text NOT NULL DEFAULT 'listing' CHECK (basis IN ('listing', 'sale_7', 'sale_30', 'sale_90'));
-- Something sold last week can have nobody asking for it today.
ALTER TABLE skinport_catalog DROP CONSTRAINT skinport_catalog_check1;
ALTER TABLE skinport_catalog ADD CONSTRAINT skinport_catalog_quantity_check1 CHECK (price_minor IS NULL OR quantity > 0 OR basis <> 'listing');

-- Same view as 022; only the text of the source changes.
CREATE OR REPLACE VIEW valued_inventory_items AS
SELECT i.id,i.owner_id,i.catalog_key,i.title,i.category,i.wear,i.float,i.phase,
 CASE WHEN i.source='steam' THEN COALESCE(c.price_minor,p.price_minor,0) ELSE i.price_minor END AS price_minor,
 i.currency,i.tradable,i.listed,i.source,i.sampled_at,
 CASE WHEN i.source='steam' THEN COALESCE(c.price_minor,p.price_minor) IS NOT NULL ELSE i.price_known END AS price_known,
 i.steam_asset_id,i.icon_path,i.removed_at,i.steam_market_hash_name,
 i.paint_seed,i.paint_index,i.inspect_link,i.float_source,i.seed_source,i.finish_source,i.float_observed_at,i.seed_observed_at,i.finish_observed_at,
 CASE WHEN c.price_minor IS NOT NULL THEN 'CSFloat (median of 3 lowest buy-now listings, ECB FX)'
      WHEN i.source='steam' AND p.price_minor IS NOT NULL THEN CASE p.basis WHEN 'sale_7' THEN 'Skinport (median of sales, last 7 days)' WHEN 'sale_30' THEN 'Skinport (median of sales, last 30 days)' WHEN 'sale_90' THEN 'Skinport (median of sales, last 90 days)' ELSE 'Skinport (listing median)' END
       || CASE WHEN feed.provider='csfloat' THEN ' · fallback: CSFloat had no current estimate' ELSE '' END
      WHEN i.source<>'steam' AND i.price_known AND i.price_minor>0 THEN i.source END AS price_source,
 CASE WHEN i.source='steam' THEN CASE WHEN c.price_minor IS NOT NULL THEN c.observed_at ELSE p.observed_at END
      WHEN i.price_known AND i.price_minor>0 THEN i.sampled_at END AS price_observed_at,
 i.stickers,i.attachments,
 CASE WHEN i.source<>'steam' THEN NULL
      WHEN COALESCE(c.price_minor,p.price_minor) IS NOT NULL THEN 'priced'
      WHEN i.phase IS NULL AND i.steam_market_hash_name ~* '[|] (gamma )?doppler( |$)' THEN 'phase'
      WHEN feed.provider<>'csfloat' OR q.observed_at IS NULL OR q.observed_at<now()-interval '26 hours' THEN 'pending'
      WHEN q.listing_count IS NULL THEN 'error'
      ELSE 'thin' END AS price_state,
 CASE WHEN i.source='steam' AND c.price_minor IS NULL AND p.price_minor IS NULL AND q.observed_at>=now()-interval '26 hours' THEN q.listing_count END AS quote_listings,
 (SELECT jsonb_object_agg(n.name,COALESCE(a.price_minor,s.price_minor))
   FROM (SELECT DISTINCT name FROM accessory_market_names(i.attachments)) n
   LEFT JOIN csfloat_quotes a ON feed.provider='csfloat' AND a.market_hash_name=n.name AND a.variant='' AND a.price_minor IS NOT NULL
    AND a.observed_at BETWEEN now()-interval '26 hours' AND now()+interval '60 seconds'
   LEFT JOIN skinport_catalog s ON s.market_hash_name=n.name AND s.variant='' AND s.price_minor IS NOT NULL
    AND s.observed_at BETWEEN now()-interval '24 hours' AND now()+interval '60 seconds'
   WHERE i.source='steam' AND COALESCE(a.price_minor,s.price_minor) IS NOT NULL) AS accessory_prices,
 i.rarity,i.rarity_color,i.collection
FROM inventory_items i
CROSS JOIN (SELECT main_price_feed() AS provider) feed
LEFT JOIN csfloat_quotes q ON i.source='steam' AND feed.provider='csfloat'
 AND q.market_hash_name=i.steam_market_hash_name AND q.variant=COALESCE(i.phase,'')
 AND (q.variant='' OR q.paint_index=i.paint_index)
 AND (i.phase IS NOT NULL OR i.steam_market_hash_name !~* '[|] (gamma )?doppler( |$)')
LEFT JOIN csfloat_quotes c ON c.market_hash_name=q.market_hash_name AND c.variant=q.variant
 AND c.price_minor IS NOT NULL
 AND c.observed_at BETWEEN now()-interval '26 hours' AND now()+interval '60 seconds'
-- Fallback (or main source when CSFloat is off). Same Doppler rule as before: a phase-less Doppler is
-- never priced from another phase's listing median.
LEFT JOIN skinport_catalog p ON i.source='steam'
 AND i.steam_market_hash_name=p.market_hash_name AND COALESCE(i.phase,'')=p.variant
 AND p.price_minor IS NOT NULL AND p.observed_at >= now()-interval '24 hours'
 AND p.observed_at <= now()+interval '60 seconds'
 AND (i.phase IS NOT NULL OR (i.steam_market_hash_name !~* '[|] (gamma )?doppler( |$)'
  AND NOT EXISTS (SELECT 1 FROM skinport_catalog v WHERE v.market_hash_name=p.market_hash_name AND v.variant<>'')));
