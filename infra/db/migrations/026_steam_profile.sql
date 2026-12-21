-- S06-G (Marc, 2026-12-21): public Steam name and avatar of verified accounts. Only the picture's hash is kept.
ALTER TABLE users ADD COLUMN avatar_hash text CHECK (avatar_hash ~ '^[0-9a-f]{40}$');
ALTER TABLE users ADD COLUMN profile_checked_at timestamptz;
ALTER TABLE users ADD CONSTRAINT users_deleted_avatar_check CHECK (deleted_at IS NULL OR avatar_hash IS NULL);
