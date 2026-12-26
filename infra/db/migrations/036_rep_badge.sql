-- S26-AC (Marc, 2026-12-26): a trader asks for the "+100 on CSGO-Rep" badge; a moderator opens their public page there, by hand,
-- and says yes or no. Only the answer and its date are kept: no rating, no text and no automatic read of that site.
CREATE TABLE rep_badges (
    user_id text PRIMARY KEY REFERENCES users(id),
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'GRANTED', 'DECLINED')),
    requested_at timestamptz NOT NULL DEFAULT now(),
    decided_at timestamptz,
    decided_by text REFERENCES users(id),
    CHECK ((status = 'PENDING') = (decided_at IS NULL)),
    CHECK ((status = 'PENDING') = (decided_by IS NULL)),
    CHECK (decided_by IS NULL OR decided_by <> user_id)
);
CREATE INDEX rep_badges_status_idx ON rep_badges(status, requested_at);
