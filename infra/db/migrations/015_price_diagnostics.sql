-- Record only the dependency and HTTP status. No secrets, identifiers, URLs or response bodies.
ALTER TABLE pricing_refresh
 ADD COLUMN failure_stage text CHECK (failure_stage IN ('ecb','csfloat')),
 ADD COLUMN failure_http integer CHECK (failure_http BETWEEN 100 AND 599),
 ADD COLUMN key_missing boolean;
-- Older denials were ambiguous. Obtain one new diagnosis without resetting any rate limit.
UPDATE pricing_refresh SET next_attempt_at=now()
 WHERE provider='csfloat' AND last_result='ACCESS_DENIED' AND attempt_id IS NULL;
