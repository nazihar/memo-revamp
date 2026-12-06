-- Redesign E11 T1 (design E11 §3.1, decision 4): what the close says and who closed, and when the initiator last changed
-- the details or the approvers. Expand only: three nullable columns, no backfill and no default, so old app nodes ignore
-- them. Memos closed before this keep no remark and no closer.
--
-- closing_remark and closed_by are written once, by the guarded APPROVED -> CLOSED update, and never again: a closed
-- memo is read-only for good (memo_closing_guard). closed_by is null when the system closed the memo (auto-close). The
-- remark is business content: it is kept here and in the final record, never in the audit log.
--
-- edited_at is stamped by the paths that change the details (subject, classification, metadata), the route or the
-- declared interests. While the memo is RETURNED, a stamp later than the latest return is "changed since the return".
ALTER TABLE memo
    ADD COLUMN closing_remark text,
    ADD COLUMN closed_by      uuid,
    ADD COLUMN edited_at      timestamptz,
    ADD CONSTRAINT memo_closing_remark_check CHECK (
        closing_remark IS NULL OR (status = 'CLOSED' AND length(closing_remark) BETWEEN 1 AND 2000)
    ),
    ADD CONSTRAINT memo_closed_by_check CHECK (closed_by IS NULL OR status = 'CLOSED');

-- Once closed, what the close recorded never changes (threat model E11, tampering).
CREATE FUNCTION memo_closing_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF OLD.status = 'CLOSED' AND (
        NEW.closing_remark IS DISTINCT FROM OLD.closing_remark
        OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
        OR NEW.closed_at IS DISTINCT FROM OLD.closed_at
    ) THEN
        RAISE EXCEPTION 'memo % is closed; what its close recorded cannot change', OLD.id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION memo_closing_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER memo_closing_guard BEFORE UPDATE ON memo FOR EACH ROW EXECUTE FUNCTION memo_closing_guard();
