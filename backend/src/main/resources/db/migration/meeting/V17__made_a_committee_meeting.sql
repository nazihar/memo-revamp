-- Making a meeting without a committee formal (ADR-0088). Its organiser asks a committee to hold it: before the invitation
-- went out the meeting itself becomes the committee's (BECOME); after it, a new committee meeting carries on from it
-- (CONTINUE) and the first stays as it is. The committee's secretary accepts or declines; a secretary who organises the
-- meeting answers their own request at once. Only the organiser and that committee's secretaries see a request.
-- Expand only: a new table, no existing row is changed.

CREATE TABLE meeting_committee_request (
    id                uuid        PRIMARY KEY,
    tenant_id         uuid        NOT NULL,
    meeting_id        uuid        NOT NULL,
    forum_id          uuid        NOT NULL,
    kind              text        NOT NULL CHECK (kind IN ('BECOME', 'CONTINUE')),
    -- A word to the secretary.
    message           text        CHECK (length(message) BETWEEN 1 AND 500),
    -- What goes along to the new meeting: items of the first one, none when only its people and its link do.
    item_ids          uuid[]      NOT NULL DEFAULT '{}' CHECK (cardinality(item_ids) <= 200),
    asked_by          uuid        NOT NULL,
    asked_at          timestamptz NOT NULL,
    status            text        NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN')),
    answered_by       uuid,
    answered_at       timestamptz,
    reason            text        CHECK (length(reason) BETWEEN 1 AND 1000),
    -- The committee's meeting: the same one (BECOME), or the new one (CONTINUE).
    result_meeting_id uuid,
    version           bigint      NOT NULL DEFAULT 0,
    CHECK (kind = 'CONTINUE' OR cardinality(item_ids) = 0),
    CHECK ((status = 'PENDING') = (answered_at IS NULL)),
    CHECK ((status IN ('ACCEPTED', 'DECLINED')) <= (answered_by IS NOT NULL)),
    CHECK ((status = 'DECLINED') = (reason IS NOT NULL)),
    CHECK ((status = 'ACCEPTED') = (result_meeting_id IS NOT NULL)),
    CHECK (result_meeting_id IS NULL OR (kind = 'BECOME') = (result_meeting_id = meeting_id)),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES meeting (tenant_id, id),
    FOREIGN KEY (tenant_id, result_meeting_id) REFERENCES meeting (tenant_id, id)
);
-- One question at a time per meeting.
CREATE UNIQUE INDEX meeting_committee_request_pending_uk ON meeting_committee_request (tenant_id, meeting_id) WHERE status = 'PENDING';
CREATE INDEX meeting_committee_request_meeting_idx ON meeting_committee_request (tenant_id, meeting_id, asked_at);
-- What waits for a committee's secretaries, and the meeting a committee's meeting carries on from.
CREATE INDEX meeting_committee_request_forum_idx ON meeting_committee_request (tenant_id, forum_id) WHERE status = 'PENDING';
CREATE INDEX meeting_committee_request_result_idx ON meeting_committee_request (tenant_id, result_meeting_id)
    WHERE result_meeting_id IS NOT NULL;

ALTER TABLE meeting_committee_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_committee_request FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON meeting_committee_request FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- What was asked stays as it was asked; an answer is given once (the store updates PENDING rows only).
REVOKE UPDATE, DELETE, TRUNCATE ON meeting_committee_request FROM memo_app;
GRANT UPDATE (status, answered_by, answered_at, reason, result_meeting_id, version) ON meeting_committee_request TO memo_app;

-- And once given, it stays (the store's guard, held here too).
CREATE FUNCTION meeting_committee_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status <> 'PENDING' THEN
        RAISE EXCEPTION 'committee request % was answered already', OLD.id USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER meeting_committee_request_guard BEFORE UPDATE ON meeting_committee_request
    FOR EACH ROW EXECUTE FUNCTION meeting_committee_request_guard();
