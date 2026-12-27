-- A memo on the agenda of a meeting without a committee (ADR-0086). Its papers open only to people who take part in the
-- memo, or for whom its author, a co-author or an approver agreed. An answer covers the people it named, so they are rows,
-- in place of the one confirmation V15 had room for (never written, and not released).

ALTER TABLE meeting_item DROP CONSTRAINT meeting_item_memo_confirmed_check;
ALTER TABLE meeting_item
    DROP COLUMN memo_confirmed_by,
    DROP COLUMN memo_confirmed_at,
    DROP COLUMN memo_confirmed_for;

-- What the agenda follows of the memo: the files it knows with the version of each as last submitted (a file among them
-- that is no paper of the item was left out by the organiser), and what happened to the memo after the agenda went out.
CREATE TABLE meeting_item_memo (
    tenant_id        uuid        NOT NULL,
    item_id          uuid        NOT NULL,
    meeting_id       uuid        NOT NULL,
    memo_id          uuid        NOT NULL,
    files            uuid[]      NOT NULL,
    versions         uuid[]      NOT NULL,
    -- The memo's subject when it was added: the item keeps it as its title until the organiser gives it another.
    subject          text        NOT NULL,
    changed_at       timestamptz,
    changed_by       uuid,
    -- The revision that carries the change.
    changed_revision int         CHECK (changed_revision > 1),
    -- When the organiser told the people about the last change.
    told_at          timestamptz,
    withdrawn_at     timestamptz,
    withdrawn_by     uuid,
    reminded_at      timestamptz,
    PRIMARY KEY (tenant_id, item_id),
    CHECK (cardinality(files) = cardinality(versions)),
    CHECK ((changed_at IS NULL) = (changed_revision IS NULL)),
    CHECK (told_at IS NULL OR changed_at IS NOT NULL),
    FOREIGN KEY (tenant_id, item_id) REFERENCES meeting_item (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES meeting (tenant_id, id)
);
CREATE INDEX meeting_item_memo_meeting_idx ON meeting_item_memo (tenant_id, meeting_id);

-- The people who could not read the memo when it was added or when they were invited: asked for, then allowed or refused by
-- the first of those who may share the memo to answer. Kept when someone leaves the meeting, as the record of the answer.
CREATE TABLE meeting_item_memo_person (
    tenant_id  uuid        NOT NULL,
    item_id    uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    state      text        NOT NULL CHECK (state IN ('ASKED', 'ALLOWED', 'REFUSED')),
    asked_by   uuid,
    asked_at   timestamptz NOT NULL,
    decided_by uuid,
    decided_at timestamptz,
    PRIMARY KEY (tenant_id, item_id, user_id),
    CHECK ((state = 'ASKED') = (decided_by IS NULL) AND (decided_by IS NULL) = (decided_at IS NULL)),
    FOREIGN KEY (tenant_id, item_id) REFERENCES meeting_item_memo (tenant_id, item_id)
);

ALTER TABLE meeting_item_memo ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_item_memo FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON meeting_item_memo FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE meeting_item_memo_person ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_item_memo_person FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON meeting_item_memo_person FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

REVOKE DELETE, TRUNCATE ON meeting_item_memo, meeting_item_memo_person FROM memo_app;

-- A changed memo gives the agenda a revision by itself, with no note and nobody told (the organiser tells them).
ALTER TABLE meeting_revision DROP CONSTRAINT meeting_revision_check;
ALTER TABLE meeting_revision ADD CONSTRAINT meeting_revision_noted_check CHECK (number = 1 OR note IS NOT NULL OR NOT notified);
