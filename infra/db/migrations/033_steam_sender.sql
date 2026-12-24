-- S26-I (Marc, 2026-12-24): either trader can send the agreed offer on Steam. Empty: nobody took it yet and it is still up to whoever
-- made the offer. Whoever opens it on Steam becomes the sender, with the time it happened.
ALTER TABLE trades ADD COLUMN steam_sender_id text REFERENCES users(id);
ALTER TABLE trades ADD COLUMN steam_sender_at timestamptz;
ALTER TABLE trades ADD CONSTRAINT trades_steam_sender_check CHECK (steam_sender_id IS NULL OR steam_sender_id IN (initiator_id,recipient_id));
ALTER TABLE trades ADD CONSTRAINT trades_steam_sender_at_check CHECK ((steam_sender_id IS NULL)=(steam_sender_at IS NULL));
