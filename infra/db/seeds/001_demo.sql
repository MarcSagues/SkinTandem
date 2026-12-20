-- Fictional demo profiles and CS2 item estimates. Do not seed production data.
-- No live Steam IDs, verified identity claims, credentials or external trade URLs.
INSERT INTO users (id, steam_id, display_name, identity_verified) VALUES
    ('alice', NULL, 'Alice', false),
    ('bob', NULL, 'Bob', false),
    ('charlie', NULL, 'Charlie', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO inventory_items (
    id, owner_id, catalog_key, title, category, wear, float, phase,
    price_minor, currency, tradable, listed, source, sampled_at
) VALUES
    ('a-knife', 'alice', 'karambit-tiger-tooth', 'Karambit | Tiger Tooth', 'knife', 'FN', 0.017204, NULL, 121400, 'EUR', true, true, 'demo', '2026-12-19T00:00:00Z'),
    ('a-vulcan', 'alice', 'ak47-vulcan', 'AK-47 | Vulcan', 'rifle', 'FT', 0.198401, NULL, 18650, 'EUR', true, false, 'demo', '2026-12-19T00:00:00Z'),
    ('a-locked-gloves', 'alice', 'sport-gloves-vice', 'Sport Gloves | Vice', 'glove', 'FT', 0.271044, NULL, 118800, 'EUR', false, false, 'demo', '2026-12-19T00:00:00Z'),
    ('b-gloves', 'bob', 'sport-gloves-vice', 'Sport Gloves | Vice', 'glove', 'FT', 0.223814, NULL, 118800, 'EUR', true, true, 'demo', '2026-12-19T00:00:00Z'),
    ('b-knife', 'bob', 'm9-bayonet-doppler', 'M9 Bayonet | Doppler', 'knife', 'FN', 0.021736, 'Phase 2', 113000, 'EUR', true, true, 'demo', '2026-12-19T00:00:00Z'),
    ('b-redline', 'bob', 'ak47-redline', 'AK-47 | Redline', 'rifle', 'FT', 0.184217, NULL, 5260, 'EUR', true, false, 'demo', '2026-12-19T00:00:00Z'),
    ('c-knife', 'charlie', 'butterfly-knife-doppler', 'Butterfly Knife | Doppler', 'knife', 'FN', 0.009412, 'Phase 2', 164200, 'EUR', true, true, 'demo', '2026-12-19T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO listings (
    id, owner_id, asset_id, wanted_kind, wanted_category, wanted_title,
    wanted_min_minor, wanted_max_minor, status, created_at
) VALUES
    ('l-a-knife', 'alice', 'a-knife', 'category', 'glove', NULL, NULL, NULL, 'active', '2026-12-19T00:00:00Z'),
    ('l-b-gloves', 'bob', 'b-gloves', 'category', 'knife', NULL, NULL, NULL, 'active', '2026-12-19T00:00:00Z'),
    ('l-b-knife', 'bob', 'b-knife', 'open', NULL, NULL, NULL, NULL, 'active', '2026-12-19T00:00:00Z'),
    ('l-c-knife', 'charlie', 'c-knife', 'range', NULL, NULL, 147780, 180620, 'active', '2026-12-19T00:00:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO requests(id,owner_id,target_kind,target_category,tolerance) VALUES
 ('r-b-any-knife','bob','category','knife',15) ON CONFLICT(id) DO NOTHING;
INSERT INTO request_assets(request_id,asset_id) VALUES ('r-b-any-knife','b-gloves') ON CONFLICT DO NOTHING;
