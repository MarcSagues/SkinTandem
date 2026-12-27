-- S26-AW (Marc, 2026-12-27): whoever has skins on the Market is in Traders unless they say no. NULL is "has not said".
ALTER TABLE user_settings ALTER COLUMN show_in_traders DROP NOT NULL;
ALTER TABLE user_settings ALTER COLUMN show_in_traders SET DEFAULT NULL;
-- Before opening, false was only the default of 034: nobody had been asked.
UPDATE user_settings SET show_in_traders = NULL WHERE NOT show_in_traders;
