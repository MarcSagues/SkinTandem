-- S24-G (Marc, 2026-12-21): a request can want several skins at once ("two skins of €500 for my €1,000 one").
-- The first wanted skin stays in requests (target_*, wear, phase, max_float); up to four more live here, in order.
CREATE TABLE request_targets (
    request_id text NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position BETWEEN 1 AND 4),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 160),
    phase text CHECK (phase IS NULL OR length(phase) BETWEEN 1 AND 40),
    wear text CHECK (wear IS NULL OR wear IN ('FN','MW','FT','WW','BS')),
    max_float numeric(9,8) NOT NULL DEFAULT 1 CHECK (max_float BETWEEN 0 AND 1),
    PRIMARY KEY (request_id, position)
);
