-- Phase 5 E03 T2 (design E03 §1.1, §5; ADR-0056 amendment): a committee type's book policy, part of each type version and
-- reviewed with it like the rest (maker-checker): what members may do with their own board book copy (READ_ONLY, PRINT
-- or PRINT_AND_DOWNLOAD) and the minutes without use after which the viewer closes the book (5 to 60). Null reads as the
-- defaults (PRINT, 15). A meeting follows the version it pinned. Expand only: existing versions keep null, and old app
-- versions ignore the column.
ALTER TABLE forum_type_version
    ADD COLUMN book jsonb CHECK (book IS NULL OR (jsonb_typeof(book) = 'object' AND octet_length(book::text) <= 1024));
