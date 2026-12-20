-- Explicit platform-only exit from unverified agreements. A user claim is not Steam evidence.
ALTER TABLE trades ADD COLUMN closure_requested_by text REFERENCES users(id);
ALTER TABLE trades ADD COLUMN closure_requested_at timestamptz;
ALTER TABLE trades ADD CONSTRAINT trade_closure_request_pair CHECK (
 (closure_requested_by IS NULL) = (closure_requested_at IS NULL)
 AND (closure_requested_by IS NULL OR (
   closure_requested_by IN (initiator_id,recipient_id)
   AND status IN ('AGREED','PENDING_ON_STEAM')
   AND steam_verification IS DISTINCT FROM 'VERIFIED'
  ))
);
ALTER TABLE trades ADD CONSTRAINT trade_closed_unverified_no_verified_outcome CHECK
 (status <> 'CLOSED_UNVERIFIED' OR (steam_verification IS DISTINCT FROM 'VERIFIED' AND steam_outcome IS NULL));

-- Refresh invalidation is distinguishable from network failure. Keep the existing cooldown.
ALTER TABLE steam_inventory_sync DROP CONSTRAINT steam_inventory_sync_last_result_check;
ALTER TABLE steam_inventory_sync ADD CONSTRAINT steam_inventory_sync_last_result_check
 CHECK (last_result IS NULL OR last_result IN ('OK','PRIVATE','RATE_LIMITED','UNAVAILABLE','REFRESH_REQUIRED'));
