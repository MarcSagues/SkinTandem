-- Lease and fencing token: an expired or superseded sync cannot write a snapshot.
-- Only verified, current complete reads can consume the token.
ALTER TABLE steam_inventory_sync ADD COLUMN attempt_id text;
ALTER TABLE steam_inventory_sync ADD COLUMN lease_until timestamptz;
ALTER TABLE steam_inventory_sync ADD CONSTRAINT steam_inventory_sync_lease_pair
  CHECK ((attempt_id IS NULL) = (lease_until IS NULL));
