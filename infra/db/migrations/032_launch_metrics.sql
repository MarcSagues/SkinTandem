-- S26-B: what the launch needs to be measured, without cookies or third parties. Visits are only counts per day and source.
CREATE TABLE daily_visits (
    day date NOT NULL,
    source text NOT NULL CHECK (source ~ '^[a-z0-9_.-]{1,40}$'),
    visitors integer NOT NULL DEFAULT 0 CHECK (visitors >= 0),
    PRIMARY KEY (day, source)
);
-- One row per account and day with activity; deleted after 60 days and with the account.
CREATE TABLE user_days (
    day date NOT NULL,
    user_id text NOT NULL REFERENCES users(id),
    PRIMARY KEY (day, user_id)
);
CREATE INDEX user_days_user_idx ON user_days(user_id);
-- Which link brought someone, asked for in the sign-in request itself.
ALTER TABLE steam_login_challenges ADD COLUMN source text CHECK (source ~ '^[a-z0-9_.-]{1,40}$');
ALTER TABLE users ADD COLUMN arrived_from text CHECK (arrived_from ~ '^[a-z0-9_.-]{1,40}$');
CREATE INDEX users_created_idx ON users(created_at);
-- Jobs outside the API say here when they last finished well.
CREATE TABLE ops_heartbeats (name text PRIMARY KEY CHECK (name ~ '^[a-z_]{1,40}$'), at timestamptz NOT NULL);
