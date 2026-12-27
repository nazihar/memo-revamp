-- ADR-0086: a memo sent to a committee for discussion by a person who shares it (its author, a co-author or an approver),
-- beside the submissions a workflow step opens. The memo does not wait for it, so it has no step. Expand only: null for
-- every submission of a workflow, old and new; an old app version reads a sent one as "for information".
ALTER TABLE forum_submission
    ADD COLUMN sent_by uuid,
    -- What the sender tells the committee's secretary, if anything.
    ADD COLUMN message text CHECK (length(message) BETWEEN 1 AND 2000),
    ADD CONSTRAINT forum_submission_sent_no_step CHECK (sent_by IS NULL OR step_id IS NULL);

-- One open send of a memo per committee: a double press, or two people sending at once, opens one.
CREATE UNIQUE INDEX forum_submission_sent_uk ON forum_submission (tenant_id, forum_id, subject_type, subject_id)
    WHERE sent_by IS NOT NULL AND status IN ('QUEUED', 'ACCEPTED', 'DEFERRED');
