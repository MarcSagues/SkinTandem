-- Fictional demo moderator. Local demo only; no inventory, no Steam identity.
INSERT INTO users (id, steam_id, display_name, identity_verified) VALUES
    ('mod', NULL, 'Morgan (moderator)', false)
ON CONFLICT (id) DO NOTHING;
INSERT INTO staff_roles (user_id, role) VALUES ('mod', 'moderator')
ON CONFLICT (user_id) DO NOTHING;
