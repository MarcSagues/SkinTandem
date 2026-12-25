-- S26-Y (Marc, 2026-12-25): rare patterns, floats and stickers sell far above the estimate. The owner can set the price
-- directly, in EUR cents. NULL: asking price = estimate × (1 + margin %), as before (migration 019).
ALTER TABLE listings ADD COLUMN ask_minor integer CHECK (ask_minor BETWEEN 1 AND 100000000);
