-- S20-B: a trader can block another one. A block works in both directions; only the person who set it can lift it.
CREATE TABLE user_blocks (
  blocker_id text NOT NULL REFERENCES users(id),
  blocked_id text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX user_blocks_blocked_idx ON user_blocks(blocked_id);
