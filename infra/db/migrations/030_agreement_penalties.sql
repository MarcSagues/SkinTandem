-- S25-A (ADR-017, Marc 2026-12-24): whoever breaks an agreement gets an automatic sanction. issued_by NULL = automatic; it
-- always points to the trade, at most one per trade, and it can be appealed and lifted by a moderator like any other.
ALTER TABLE sanctions ALTER COLUMN issued_by DROP NOT NULL;
ALTER TABLE sanctions ADD COLUMN trade_id text REFERENCES trades(id);
ALTER TABLE sanctions ADD CONSTRAINT sanctions_automatic_needs_trade CHECK (issued_by IS NOT NULL OR trade_id IS NOT NULL);
CREATE UNIQUE INDEX sanctions_one_automatic_per_trade ON sanctions(trade_id) WHERE issued_by IS NULL;
