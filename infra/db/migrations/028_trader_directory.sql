-- S20-C: the Traders page lists accounts by the estimated value of their skins. Each trader can leave the list.
ALTER TABLE user_settings ADD COLUMN show_in_traders boolean NOT NULL DEFAULT true;
