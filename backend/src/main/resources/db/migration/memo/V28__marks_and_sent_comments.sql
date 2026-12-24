-- Feature updates, Reading and marking group (2026-12-24, item 2): a person's private marks on a memo's document, and the
-- comments they chose to send with a decision or a note. Expand only.

-- A mark is its author's alone. The id is the author's device's, so it is unique per person: someone else's id is neither
-- refused nor revealed. A deleted mark loses its words and geometry at once and keeps an empty row, so a late change
-- cannot bring it back. The newest change wins for the whole mark: by clock, device, then operation id.
CREATE TABLE memo_mark (
    tenant_id       uuid        NOT NULL,
    user_id         uuid        NOT NULL,
    id              uuid        NOT NULL,
    memo_id         uuid        NOT NULL,
    file_version_id uuid        NOT NULL,
    version_number  int         NOT NULL CHECK (version_number >= 1),
    page            int         NOT NULL CHECK (page BETWEEN 1 AND 5000),
    type            text        NOT NULL CHECK (type IN ('HIGHLIGHT', 'NOTE', 'INK')),
    colour          text        NOT NULL CHECK (colour IN ('YELLOW', 'GREEN', 'BLUE', 'PINK', 'RED', 'BLACK')),
    body            jsonb       CHECK (jsonb_typeof(body) = 'object' AND octet_length(body::text) <= 262144),
    created_op      uuid        NOT NULL,
    head_clock      bigint      NOT NULL CHECK (head_clock >= 0),
    head_device     uuid        NOT NULL,
    head_op         uuid        NOT NULL,
    created_at      timestamptz NOT NULL,
    updated_at      timestamptz NOT NULL,
    deleted_at      timestamptz,
    PRIMARY KEY (tenant_id, user_id, id),
    CHECK ((deleted_at IS NULL) = (body IS NOT NULL)),
    FOREIGN KEY (tenant_id, memo_id) REFERENCES memo (tenant_id, id)
);
CREATE INDEX memo_mark_tenant_memo_idx ON memo_mark (tenant_id, memo_id, user_id);
REVOKE DELETE, TRUNCATE ON memo_mark FROM memo_app;

-- A comment as it was sent: a copy of the mark, part of the memo's permanent record, never changed. It belongs to a note
-- or to a decision's action (its sequence in the memo's workflow instance). A mark is sent once as it stands; changed, it
-- may be sent again. No foreign key to the mark: the record does not depend on it.
CREATE TABLE memo_sent_comment (
    id              uuid        PRIMARY KEY,
    tenant_id       uuid        NOT NULL,
    memo_id         uuid        NOT NULL,
    author_id       uuid        NOT NULL,
    note_id         uuid,
    action_seq      bigint,
    position        int         NOT NULL CHECK (position BETWEEN 1 AND 50),
    mark_id         uuid        NOT NULL,
    mark_op         uuid        NOT NULL,
    file_version_id uuid        NOT NULL,
    version_number  int         NOT NULL CHECK (version_number >= 1),
    page            int         NOT NULL CHECK (page BETWEEN 1 AND 5000),
    type            text        NOT NULL CHECK (type IN ('HIGHLIGHT', 'NOTE')),
    colour          text        NOT NULL CHECK (colour IN ('YELLOW', 'GREEN', 'BLUE', 'PINK', 'RED', 'BLACK')),
    geometry        jsonb       NOT NULL CHECK (jsonb_typeof(geometry) = 'object' AND octet_length(geometry::text) <= 65536),
    quote           text        CHECK (length(quote) BETWEEN 1 AND 1000),
    words           text        NOT NULL CHECK (length(words) BETWEEN 1 AND 4000),
    created_at      timestamptz NOT NULL,
    CHECK ((note_id IS NULL) <> (action_seq IS NULL)),
    UNIQUE (tenant_id, author_id, mark_id, mark_op),
    FOREIGN KEY (tenant_id, memo_id) REFERENCES memo (tenant_id, id),
    FOREIGN KEY (tenant_id, note_id) REFERENCES memo_note (tenant_id, id)
);
CREATE INDEX memo_sent_comment_tenant_memo_idx ON memo_sent_comment (tenant_id, memo_id, created_at, position);
CREATE INDEX memo_sent_comment_tenant_note_idx ON memo_sent_comment (tenant_id, note_id) WHERE note_id IS NOT NULL;
REVOKE UPDATE, DELETE, TRUNCATE ON memo_sent_comment FROM memo_app;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['memo_mark', 'memo_sent_comment'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format($p$CREATE POLICY tenant_isolation ON %I FOR ALL
            USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
            WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))$p$, t);
    END LOOP;
END $$;
