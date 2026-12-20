-- Reports, trade disputes and moderation (MVP 0.5).
-- A report or dispute is a user claim for human review. It never changes a trade's state,
-- Steam verification or any reputation figure, and it is never presented as Steam evidence.

-- Staff permissions live apart from identity: a SteamID or verified flag never implies a role.
CREATE TABLE staff_roles (
    user_id text PRIMARY KEY REFERENCES users(id),
    role text NOT NULL CHECK (role IN ('moderator')),
    granted_at timestamptz NOT NULL DEFAULT now()
);

-- Hiding keeps the row for review and audit; clients receive no body for hidden messages.
ALTER TABLE messages ADD COLUMN moderation_status text NOT NULL DEFAULT 'VISIBLE'
    CHECK (moderation_status IN ('VISIBLE', 'HIDDEN'));
ALTER TABLE messages ADD CONSTRAINT messages_id_trade_key UNIQUE (id, trade_id);

CREATE TABLE reports (
    id text PRIMARY KEY CHECK (length(id) > 0),
    reporter_id text NOT NULL REFERENCES users(id),
    -- The user the report is about, resolved by the server; never taken from the client.
    subject_user_id text NOT NULL REFERENCES users(id),
    target_kind text NOT NULL CHECK (target_kind IN ('USER', 'MESSAGE', 'LISTING')),
    target_id text NOT NULL CHECK (length(target_id) > 0),
    trade_id text REFERENCES trades(id),
    message_id text,
    reason text NOT NULL CHECK (reason IN ('SCAM_ATTEMPT', 'PHISHING_LINK', 'IMPERSONATION', 'HARASSMENT', 'SPAM', 'MISLEADING_LISTING', 'OTHER')),
    note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 1000),
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACTIONED', 'DISMISSED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by text REFERENCES users(id),
    resolution_note text CHECK (resolution_note IS NULL OR length(btrim(resolution_note)) BETWEEN 1 AND 1000),
    FOREIGN KEY (message_id, trade_id) REFERENCES messages(id, trade_id),
    CHECK (reporter_id <> subject_user_id),
    CHECK ((target_kind = 'MESSAGE') = (message_id IS NOT NULL)),
    CHECK (target_kind <> 'MESSAGE' OR (message_id = target_id AND trade_id IS NOT NULL)),
    CHECK (target_kind <> 'USER' OR target_id = subject_user_id),
    CHECK (target_kind = 'MESSAGE' OR trade_id IS NULL),
    CHECK ((status = 'OPEN') = (resolved_at IS NULL)),
    CHECK ((status = 'OPEN') = (resolved_by IS NULL)),
    CHECK (status = 'OPEN' OR resolution_note IS NOT NULL),
    CHECK (resolved_at IS NULL OR resolved_at >= created_at),
    -- Nobody reviews a case about themselves or one they filed.
    CHECK (resolved_by IS NULL OR (resolved_by <> reporter_id AND resolved_by <> subject_user_id))
);
CREATE UNIQUE INDEX reports_one_open_idx ON reports(reporter_id, target_kind, target_id) WHERE status = 'OPEN';
CREATE INDEX reports_queue_idx ON reports(status, created_at, id);
CREATE INDEX reports_reporter_idx ON reports(reporter_id, created_at DESC);

CREATE TABLE disputes (
    id text PRIMARY KEY CHECK (length(id) > 0),
    trade_id text NOT NULL REFERENCES trades(id),
    opened_by text NOT NULL REFERENCES users(id),
    reason text NOT NULL CHECK (reason IN ('ITEMS_NOT_RECEIVED', 'WRONG_ITEMS', 'TRADE_REVERSED', 'COUNTERPARTY_UNRESPONSIVE', 'OTHER')),
    note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 1000),
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED')),
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by text REFERENCES users(id),
    resolution_note text CHECK (resolution_note IS NULL OR length(btrim(resolution_note)) BETWEEN 1 AND 1000),
    CHECK ((status = 'OPEN') = (resolved_at IS NULL)),
    CHECK ((status = 'OPEN') = (resolved_by IS NULL)),
    CHECK (status = 'OPEN' OR resolution_note IS NOT NULL),
    CHECK (resolved_at IS NULL OR resolved_at >= created_at),
    CHECK (resolved_by IS NULL OR resolved_by <> opened_by)
);
CREATE UNIQUE INDEX disputes_one_open_idx ON disputes(trade_id, opened_by) WHERE status = 'OPEN';
CREATE INDEX disputes_queue_idx ON disputes(status, created_at, id);

-- Every moderator decision is recorded once and never edited.
CREATE TABLE moderation_actions (
    id text PRIMARY KEY CHECK (length(id) > 0),
    moderator_id text NOT NULL REFERENCES users(id),
    action text NOT NULL CHECK (action IN ('REPORT_ACTIONED', 'REPORT_DISMISSED', 'MESSAGE_HIDDEN', 'DISPUTE_RESOLVED', 'DISPUTE_DISMISSED')),
    report_id text REFERENCES reports(id),
    dispute_id text REFERENCES disputes(id),
    message_id text REFERENCES messages(id),
    note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 1000),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((report_id IS NULL) <> (dispute_id IS NULL)),
    CHECK ((action = 'MESSAGE_HIDDEN') = (message_id IS NOT NULL))
);
CREATE INDEX moderation_actions_report_idx ON moderation_actions(report_id) WHERE report_id IS NOT NULL;
CREATE INDEX moderation_actions_dispute_idx ON moderation_actions(dispute_id) WHERE dispute_id IS NOT NULL;
CREATE TRIGGER moderation_actions_immutable BEFORE UPDATE OR DELETE ON moderation_actions
    FOR EACH ROW EXECUTE FUNCTION forbid_immutable_change();

-- Notifications about a report or dispute carry no trade event; link them for navigation.
ALTER TABLE notifications ADD COLUMN dispute_id text REFERENCES disputes(id);
