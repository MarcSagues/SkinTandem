-- S26-K (ADR-019, Marc 2026-12-24): what the terms and the privacy policy of the launch promise.

-- 1. A broken agreement opens a case. A moderator who is not part of the trade decides; nothing is applied by itself.
CREATE TABLE agreement_cases (
    id text PRIMARY KEY CHECK (length(id) > 0),
    trade_id text NOT NULL UNIQUE REFERENCES trades(id),
    user_id text NOT NULL REFERENCES users(id),
    reason text NOT NULL CHECK (reason IN ('CANCELED', 'NOT_SENT', 'WITHDRAWN', 'FALSE_CLAIM', 'CLOSED_ALONE')),
    statement text CHECK (statement IS NULL OR length(btrim(statement)) BETWEEN 1 AND 1000),
    statement_at timestamptz,
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CONFIRMED', 'DISMISSED', 'EXPIRED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by text REFERENCES users(id),
    resolution_note text CHECK (resolution_note IS NULL OR length(btrim(resolution_note)) BETWEEN 1 AND 1000),
    sanction_id text REFERENCES sanctions(id),
    CHECK ((statement IS NULL) = (statement_at IS NULL)),
    CHECK ((status = 'OPEN') = (resolved_at IS NULL)),
    CHECK ((status IN ('CONFIRMED', 'DISMISSED')) = (resolved_by IS NOT NULL)),
    CHECK ((resolved_by IS NULL) = (resolution_note IS NULL)),
    CHECK ((status = 'CONFIRMED') = (sanction_id IS NOT NULL)),
    CHECK (resolved_at IS NULL OR resolved_at >= created_at)
);
CREATE INDEX agreement_cases_queue_idx ON agreement_cases(status, created_at, id);
CREATE INDEX agreement_cases_user_idx ON agreement_cases(user_id, created_at DESC);
CREATE INDEX agreement_cases_sanction_idx ON agreement_cases(sanction_id) WHERE sanction_id IS NOT NULL;

-- The service checks it too. Here it holds even if a future change forgets.
CREATE FUNCTION agreement_cases_outside_moderator() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.resolved_by IS NOT NULL AND EXISTS (SELECT 1 FROM trades t WHERE t.id = NEW.trade_id AND NEW.resolved_by IN (t.initiator_id, t.recipient_id)) THEN
        RAISE EXCEPTION 'A moderator outside the trade must decide' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER agreement_cases_outside_moderator_check BEFORE INSERT OR UPDATE ON agreement_cases
    FOR EACH ROW EXECUTE FUNCTION agreement_cases_outside_moderator();

ALTER TABLE moderation_actions ADD COLUMN agreement_case_id text REFERENCES agreement_cases(id);
ALTER TABLE moderation_actions DROP CONSTRAINT moderation_actions_action_check;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_action_check CHECK (action IN (
    'REPORT_ACTIONED', 'REPORT_DISMISSED', 'MESSAGE_HIDDEN', 'DISPUTE_RESOLVED', 'DISPUTE_DISMISSED',
    'SANCTION_ISSUED', 'SANCTION_REVOKED', 'APPEAL_UPHELD', 'APPEAL_REVOKED',
    'AGREEMENT_CASE_CONFIRMED', 'AGREEMENT_CASE_DISMISSED'));
ALTER TABLE moderation_actions DROP CONSTRAINT moderation_actions_subject_check;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_subject_check CHECK (
    num_nonnulls(report_id, dispute_id, sanction_id, agreement_case_id) >= 1
    AND (action NOT IN ('SANCTION_ISSUED', 'SANCTION_REVOKED') OR sanction_id IS NOT NULL)
    AND (action NOT IN ('APPEAL_UPHELD', 'APPEAL_REVOKED') OR (appeal_id IS NOT NULL AND sanction_id IS NOT NULL))
    AND (action NOT IN ('REPORT_ACTIONED', 'REPORT_DISMISSED') OR report_id IS NOT NULL)
    AND (action NOT IN ('DISPUTE_RESOLVED', 'DISPUTE_DISMISSED') OR dispute_id IS NOT NULL)
    AND (action NOT IN ('AGREEMENT_CASE_CONFIRMED', 'AGREEMENT_CASE_DISMISSED') OR agreement_case_id IS NOT NULL)
    AND (action <> 'AGREEMENT_CASE_CONFIRMED' OR sanction_id IS NOT NULL));

-- `trade_id` is what marks a sanction as a broken agreement, whoever issued it. At most one per trade.
CREATE UNIQUE INDEX sanctions_one_per_agreement_idx ON sanctions(trade_id) WHERE trade_id IS NOT NULL;

-- One moderator is enough, and a reserve covers only what involves that one (Marc, 2026-12-25).
-- A reserve has no access to anything else: apps/api/src/staff.ts.
ALTER TABLE staff_roles DROP CONSTRAINT staff_roles_role_check;
ALTER TABLE staff_roles ADD CONSTRAINT staff_roles_role_check CHECK (role IN ('moderator', 'reserve'));

-- True when there are moderators and every one of them is part of the case.
CREATE FUNCTION needs_reserve(parties text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM staff_roles WHERE role = 'moderator')
       AND NOT EXISTS (SELECT 1 FROM staff_roles WHERE role = 'moderator' AND user_id <> ALL(parties));
$$;
-- Who is part of what a sanction is about: the trader, whoever reported them, and both sides of the trade.
CREATE FUNCTION sanction_parties(sanction text) RETURNS text[] LANGUAGE sql STABLE AS $$
    SELECT array_remove(ARRAY[s.user_id, r.reporter_id, t.initiator_id, t.recipient_id], NULL)
      FROM sanctions s LEFT JOIN reports r ON r.id = s.report_id LEFT JOIN disputes d ON d.id = s.dispute_id
      LEFT JOIN trades t ON t.id = COALESCE(s.trade_id, d.trade_id)
     WHERE s.id = sanction;
$$;

-- An appeal goes to a different moderator whenever there is one who is neither the issuer nor part of the case. If there is
-- none, the issuer decides it again: without this, an appeal would stay open for ever.
CREATE OR REPLACE FUNCTION appeals_second_reviewer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.resolved_by = ANY (sanction_parties(NEW.sanction_id)) THEN
        RAISE EXCEPTION 'Nobody decides an appeal about a case of their own' USING ERRCODE = '23514';
    END IF;
    IF NEW.resolved_by IS NOT NULL AND EXISTS (
        SELECT 1 FROM sanctions s JOIN staff_roles r ON r.role = 'moderator' AND r.user_id <> s.issued_by AND r.user_id <> ALL (sanction_parties(s.id))
         WHERE s.id = NEW.sanction_id AND s.issued_by = NEW.resolved_by) THEN
        RAISE EXCEPTION 'An appeal must be decided by a different moderator' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

-- Sanctions applied by themselves since migration 030 and never looked at by a person become cases. An appeal is the trader's
-- explanation. Those a moderator already lifted or upheld stay as they are.
CREATE TEMP TABLE unreviewed ON COMMIT DROP AS
    SELECT s.id, s.trade_id, s.user_id, s.note FROM sanctions s
    WHERE s.issued_by IS NULL AND s.revoked_at IS NULL AND NOT EXISTS (SELECT 1 FROM moderation_actions m WHERE m.sanction_id = s.id);
INSERT INTO agreement_cases(id, trade_id, user_id, reason, statement, statement_at)
    SELECT gen_random_uuid()::text, x.trade_id, x.user_id, CASE WHEN x.note LIKE '%did not send%' THEN 'NOT_SENT' ELSE 'CANCELED' END, a.note, a.created_at
    FROM unreviewed x JOIN users u ON u.id = x.user_id AND u.deleted_at IS NULL LEFT JOIN appeals a ON a.sanction_id = x.id;
DELETE FROM penalty_records WHERE sanction_id IN (SELECT id FROM unreviewed);
DELETE FROM notifications WHERE sanction_id IN (SELECT id FROM unreviewed);
DELETE FROM appeals WHERE sanction_id IN (SELECT id FROM unreviewed);
DELETE FROM sanctions WHERE id IN (SELECT id FROM unreviewed);
INSERT INTO notifications(id, user_id, trade_id, kind, message)
    SELECT gen_random_uuid()::text, c.user_id, NULL, 'AGREEMENT_CASE_OPENED', 'We removed an automatic penalty from your account. A moderator will review the trade first. You can explain what happened.'
    FROM agreement_cases c;

-- 2. Being 18 and accepting the terms: which version, and when. Asked again when the version changes.
ALTER TABLE users ADD COLUMN terms_version text CHECK (terms_version IS NULL OR length(terms_version) BETWEEN 1 AND 40);
ALTER TABLE users ADD COLUMN terms_accepted_at timestamptz;
ALTER TABLE users ADD CONSTRAINT users_terms_check CHECK ((terms_version IS NULL) = (terms_accepted_at IS NULL));

-- 3. "Remember me on this device" is ticked before going to Steam and has to survive the way back.
ALTER TABLE steam_login_challenges ADD COLUMN remember boolean NOT NULL DEFAULT false;

-- 4. The Traders page shows the value of an inventory: only whoever turns it on. Nobody had chosen it before, so everybody starts off.
ALTER TABLE user_settings ALTER COLUMN show_in_traders SET DEFAULT false;
UPDATE user_settings SET show_in_traders = false WHERE show_in_traders;

-- 5. Closed cases are deleted 90 days later (maintenance.ts). The log of moderator decisions still cannot be edited, and only that
-- pass, which says so inside its own transaction, can delete from it.
CREATE FUNCTION moderation_actions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('skintandem.retention', true) = 'on' THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Immutable moderation record cannot be changed' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER moderation_actions_immutable ON moderation_actions;
CREATE TRIGGER moderation_actions_immutable BEFORE UPDATE OR DELETE ON moderation_actions
    FOR EACH ROW EXECUTE FUNCTION moderation_actions_guard();
