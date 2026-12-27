-- ADR-0086: the approver who asked a committee to decide before they do, beside the question in `message`. Expand only:
-- null for every submission a workflow step or a route opened, and for one sent for discussion (sent_by).
ALTER TABLE forum_submission
    ADD COLUMN asked_by uuid,
    ADD CONSTRAINT forum_submission_asked_waits CHECK (asked_by IS NULL OR (step_id IS NOT NULL AND sent_by IS NULL));
