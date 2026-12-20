-- Sanctions and appeals (MVP 0.6, ADR-006).
-- The moderator decides the sanction case by case; there is no automatic penalty table.
-- Sanctions are moderation records, not reputation: they are never shown on public profiles
-- and never derived from a report or a dispute alone.

CREATE TABLE sanctions (
    id text PRIMARY KEY CHECK (length(id) > 0),
    user_id text NOT NULL REFERENCES users(id),
    kind text NOT NULL CHECK (kind IN ('WARNING', 'LISTING_REMOVED', 'RESTRICTED')),
    listing_id text REFERENCES listings(id),
    report_id text REFERENCES reports(id),
    dispute_id text REFERENCES disputes(id),
    note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 1000),
    issued_by text NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    -- Restrictions are always temporary (1 to 90 days). Longer or permanent bans need a
    -- separately approved policy and legal review.
    ends_at timestamptz,
    revoked_at timestamptz,
    revoked_by text REFERENCES users(id),
    revoke_note text CHECK (revoke_note IS NULL OR length(btrim(revoke_note)) BETWEEN 1 AND 1000),
    CHECK (issued_by <> user_id),
    CHECK ((kind = 'RESTRICTED') = (ends_at IS NOT NULL)),
    CHECK (ends_at IS NULL OR (ends_at > created_at AND ends_at <= created_at + interval '90 days 1 minute')),
    CHECK ((kind = 'LISTING_REMOVED') = (listing_id IS NOT NULL)),
    CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
    CHECK ((revoked_at IS NULL) = (revoke_note IS NULL)),
    CHECK (revoked_at IS NULL OR revoked_at >= created_at),
    CHECK (revoked_by IS NULL OR revoked_by <> user_id)
);
CREATE INDEX sanctions_user_idx ON sanctions(user_id, created_at DESC);
-- Supports the "restricted right now" lookup used by every trading write and the market.
CREATE INDEX sanctions_active_restriction_idx ON sanctions(user_id, ends_at) WHERE kind = 'RESTRICTED' AND revoked_at IS NULL;

CREATE TABLE appeals (
    id text PRIMARY KEY CHECK (length(id) > 0),
    sanction_id text NOT NULL REFERENCES sanctions(id),
    user_id text NOT NULL REFERENCES users(id),
    note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 1000),
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UPHELD', 'REVOKED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by text REFERENCES users(id),
    resolution_note text CHECK (resolution_note IS NULL OR length(btrim(resolution_note)) BETWEEN 1 AND 1000),
    CHECK ((status = 'OPEN') = (resolved_at IS NULL)),
    CHECK ((status = 'OPEN') = (resolved_by IS NULL)),
    CHECK (status = 'OPEN' OR resolution_note IS NOT NULL),
    CHECK (resolved_at IS NULL OR resolved_at >= created_at),
    CHECK (resolved_by IS NULL OR resolved_by <> user_id)
);
-- One appeal per sanction, ever: an upheld appeal is final in the MVP.
CREATE UNIQUE INDEX appeals_one_per_sanction_idx ON appeals(sanction_id);
CREATE INDEX appeals_queue_idx ON appeals(status, created_at, id);

-- The second-reviewer rule (appeal decided by someone other than the issuer) needs the issuer,
-- which lives in another table: enforce it with a trigger as defense in depth.
CREATE FUNCTION appeals_second_reviewer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.resolved_by IS NOT NULL AND EXISTS (SELECT 1 FROM sanctions s WHERE s.id = NEW.sanction_id AND s.issued_by = NEW.resolved_by) THEN
        RAISE EXCEPTION 'An appeal must be decided by a different moderator' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER appeals_second_reviewer_check BEFORE INSERT OR UPDATE ON appeals
    FOR EACH ROW EXECUTE FUNCTION appeals_second_reviewer();

-- Extend the append-only audit log to sanctions and appeals.
ALTER TABLE moderation_actions ADD COLUMN sanction_id text REFERENCES sanctions(id);
ALTER TABLE moderation_actions ADD COLUMN appeal_id text REFERENCES appeals(id);
DO $$
DECLARE c record;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'moderation_actions'::regclass AND contype = 'c'
               AND (pg_get_constraintdef(oid) LIKE '%report_id IS NULL%dispute_id IS NULL%'
                    OR conname = 'moderation_actions_action_check')
    LOOP
        EXECUTE format('ALTER TABLE moderation_actions DROP CONSTRAINT %I', c.conname);
    END LOOP;
END;
$$;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_action_check CHECK (action IN (
    'REPORT_ACTIONED', 'REPORT_DISMISSED', 'MESSAGE_HIDDEN', 'DISPUTE_RESOLVED', 'DISPUTE_DISMISSED',
    'SANCTION_ISSUED', 'SANCTION_REVOKED', 'APPEAL_UPHELD', 'APPEAL_REVOKED'));
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_subject_check CHECK (
    num_nonnulls(report_id, dispute_id, sanction_id) >= 1
    AND (action NOT IN ('SANCTION_ISSUED', 'SANCTION_REVOKED') OR sanction_id IS NOT NULL)
    AND (action NOT IN ('APPEAL_UPHELD', 'APPEAL_REVOKED') OR (appeal_id IS NOT NULL AND sanction_id IS NOT NULL))
    AND (action NOT IN ('REPORT_ACTIONED', 'REPORT_DISMISSED') OR report_id IS NOT NULL)
    AND (action NOT IN ('DISPUTE_RESOLVED', 'DISPUTE_DISMISSED') OR dispute_id IS NOT NULL));
CREATE INDEX moderation_actions_sanction_idx ON moderation_actions(sanction_id) WHERE sanction_id IS NOT NULL;

ALTER TABLE notifications ADD COLUMN sanction_id text REFERENCES sanctions(id);
