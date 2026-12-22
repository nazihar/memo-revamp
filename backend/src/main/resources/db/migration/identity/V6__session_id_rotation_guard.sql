-- A step-up moves the session to a new id (ASVS V7.2.4). Spring Session JDBC saves a session with
-- `SET SESSION_ID = ? ... WHERE PRIMARY_ID = ?`, the id being the one the request loaded, and every request saves (the last
-- access). So a request that loaded the session before a step-up and saved after it wrote the old id back: the browser
-- held the new cookie and found no session ("Your session ended", PR #409 CI), and a holder of the old cookie got the
-- stepped-up session back. A trigger sees the row as it is now, also when the save waited on the step-up's lock (a
-- query's subquery would read its own older snapshot, PR #409 security review), so the guard lives here: a session
-- remembers the ids it has left and never takes one back.
-- Bounded by the session's absolute timeout (one entry per step-up, each needing a code).

ALTER TABLE identity_http_session ADD COLUMN retired_ids text[] NOT NULL DEFAULT '{}';

CREATE FUNCTION identity_http_session_rotation_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.session_id <> OLD.session_id THEN
        IF NEW.session_id = ANY (OLD.retired_ids) THEN
            NEW.session_id := OLD.session_id;
            NEW.retired_ids := OLD.retired_ids;
        ELSE
            NEW.retired_ids := OLD.retired_ids || OLD.session_id;
        END IF;
    ELSE
        NEW.retired_ids := OLD.retired_ids;
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION identity_http_session_rotation_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER identity_http_session_rotation_guard BEFORE UPDATE ON identity_http_session
    FOR EACH ROW EXECUTE FUNCTION identity_http_session_rotation_guard();
