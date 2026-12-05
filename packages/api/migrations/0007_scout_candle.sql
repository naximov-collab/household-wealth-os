-- Weekly-candle scan. One text column beside the tape overlay and the brief.
-- The desktop job writes it. The Worker only reads it.
ALTER TABLE scout_tape_scores ADD COLUMN candle TEXT;
