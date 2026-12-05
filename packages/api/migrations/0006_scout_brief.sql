-- Retirement brief, one text column beside the tape overlay.
-- The desktop job writes it. The Worker only reads it.
-- Household amounts, quantities, and lot dates stay off this row.
ALTER TABLE scout_tape_scores ADD COLUMN brief TEXT;
