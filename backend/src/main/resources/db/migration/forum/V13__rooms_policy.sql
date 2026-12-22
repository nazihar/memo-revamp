-- Phase 5 E09 T3 (ADR-0083, design E09 §1.1, §3.4): a committee type's review-room policy, part of each type version and
-- reviewed with it like the rest (maker-checker): the longest a room stays open, the reminder before it closes, and
-- whether signing off asks for a fresh second factor. Null reads as the defaults. Each room keeps the version it pinned at
-- creation. Expand only: existing versions keep null, and old app versions ignore the column. (V13, after voting's V10,
-- book's V11 and director mode's V12; written as V12 and renumbered when this lane merged phase5/director.)
ALTER TABLE forum_type_version
    ADD COLUMN rooms jsonb CHECK (rooms IS NULL OR (jsonb_typeof(rooms) = 'object' AND octet_length(rooms::text) <= 1024));
