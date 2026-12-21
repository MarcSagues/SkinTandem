-- S09-A: asking price = estimate × (1 + margin %); optional maximum discount below that asking price.
-- Marc's decision (2026-12-21): the minimum never blocks an offer; the web warns both sides instead.
ALTER TABLE listings
 ADD COLUMN ask_margin_pct numeric(6,2) NOT NULL DEFAULT 8 CHECK (ask_margin_pct BETWEEN -90 AND 500),
 ADD COLUMN max_discount_pct numeric(5,2) CHECK (max_discount_pct BETWEEN 0 AND 95);
