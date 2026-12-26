-- S26-AC (Marc, 2026-12-26): a trader asks for the "Confirmed trader" badge. A moderator looks at their public reputation by hand and
-- decides case by case. Only the answer and its date are kept: not what was looked at, and nothing is read from other sites.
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
