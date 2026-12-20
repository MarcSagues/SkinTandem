-- Second fictional demo moderator, so appeals can be decided by someone other than the issuer.
INSERT INTO users (id, steam_id, display_name, identity_verified) VALUES
    ('mod2', NULL, 'Riley (moderator)', false)
ON CONFLICT (id) DO NOTHING;
INSERT INTO staff_roles (user_id, role) VALUES ('mod2', 'moderator')
ON CONFLICT (user_id) DO NOTHING;
