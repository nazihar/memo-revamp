-- Redesign E11 T1b (decision 9, ADR-0053 as amended): closing a memo makes a new version of its final record, one that
-- holds the close (who closed, when, and the remark). Expand only: one more trigger value and one column with a constant
-- default, so old app nodes ignore both.
--
-- CLOSED is the trigger of the version the close asks for. At most one version is made at a time
-- (memo_rendition_one_open_idx), so when the close finds a version still pending or being built, it does not cancel it:
-- it marks that version close_queued, and the build that finishes it (READY or FAILED for good) asks for the CLOSED
-- version in the same transaction. The close's version is therefore always the newest.
ALTER TABLE memo_rendition DROP CONSTRAINT memo_rendition_trigger_check;
ALTER TABLE memo_rendition
    ADD CONSTRAINT memo_rendition_trigger_check
        CHECK (trigger IN ('APPROVED', 'BACKFILL', 'REGENERATE', 'RETRY', 'CLOSED')),
    ADD COLUMN close_queued boolean NOT NULL DEFAULT false;

-- Set by the close, only on a version that is still open (the application's guarded update); read when it finishes.
GRANT UPDATE (close_queued) ON memo_rendition TO memo_app;
