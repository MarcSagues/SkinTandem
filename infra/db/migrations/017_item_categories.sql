-- S07-F: real item types instead of one 'other' bucket. Existing rows keep their category; the next
-- Steam sync refines 'other' into the specific type (inventory-sync allows only that refinement).
ALTER TABLE inventory_items DROP CONSTRAINT inventory_items_category_check;
ALTER TABLE inventory_items ADD CONSTRAINT inventory_items_category_check CHECK (category IN (
 'knife','glove','rifle','pistol','sniper','smg',
 'shotgun','machinegun','equipment',
 'sticker','agent','charm','container','graffiti','musickit','patch','collectible','tool','other'));
