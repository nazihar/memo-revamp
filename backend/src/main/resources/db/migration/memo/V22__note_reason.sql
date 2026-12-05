-- Redesign E05 (after T16): a correction's reason as a field of its own, no longer a last paragraph of its body. Expand
-- only: nullable and not backfilled (corrections made before this have their reason in the body). The application
-- requires it on every new correction; only a correction carries one. The entry stays append-only: UPDATE is revoked from
-- the app role on memo_note (V15), so the reason is written once with the entry and never changed.
ALTER TABLE memo_note
    ADD COLUMN reason text,
    ADD CONSTRAINT memo_note_reason_check CHECK (reason IS NULL OR (kind = 'CORRECTION' AND length(reason) BETWEEN 1 AND 500));
