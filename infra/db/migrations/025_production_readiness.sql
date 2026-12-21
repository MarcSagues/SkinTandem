-- S23-E (Marc, 2026-12-21): production readiness.
-- Account deletion: the row stays (immutable trade history references it) without any link to a person.
ALTER TABLE users ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE users ADD COLUMN deleted_at timestamptz;
ALTER TABLE users ADD CONSTRAINT users_deleted_check CHECK (deleted_at IS NULL OR (steam_id IS NULL AND NOT identity_verified));

-- Foreign keys and lookups without an index: every one of these was a full scan.
CREATE INDEX steam_offer_observations_observer_idx ON steam_offer_observations(observer_id);
CREATE INDEX messages_sender_idx ON messages(sender_id);
CREATE INDEX notifications_event_idx ON notifications(event_id) WHERE event_id IS NOT NULL;
CREATE INDEX notifications_created_idx ON notifications(created_at);
CREATE INDEX trade_events_sightings_idx ON trade_events(trade_id, actor_id) WHERE kind LIKE 'STEAM_SEEN_%';
CREATE INDEX inventory_items_title_idx ON inventory_items(lower(title));
