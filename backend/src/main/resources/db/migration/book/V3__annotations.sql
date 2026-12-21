-- Phase 5 E04 T2 (ADR-0081, design E04 §1.1, §1.4): members' own annotations on their board book copies, kept as
-- append-only operations per author and meeting with the folded state beside them. Expand only: four new tables, no change
-- to E01–E03's (per-module Flyway, ADR-0007). Users, items, papers and file versions are referred to by id and checked by
-- the services (ADR-0006). Only `book.annotate` reads or writes these tables; nothing here is ever shown to anyone but the
-- author (and, from T3, the people they share a note with).

-- One row per author and meeting: [op_seq] is the author's feed position, taken with FOR UPDATE so the feed is gapless
-- (6b's cursor never skips an operation); [annotations] counts their live annotations (at most 5,000).
CREATE TABLE book_annotation_log (
    tenant_id   uuid   NOT NULL,
    meeting_id  uuid   NOT NULL,
    user_id     uuid   NOT NULL,
    op_seq      bigint NOT NULL DEFAULT 0 CHECK (op_seq >= 0),
    annotations int    NOT NULL DEFAULT 0 CHECK (annotations BETWEEN 0 AND 5000),
    PRIMARY KEY (tenant_id, meeting_id, user_id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES book_meeting (tenant_id, meeting_id)
);

-- An annotation's folded state (design §1.1): written by the fold only. Its type and anchor come from its CREATE and never
-- change. A PAPER anchor is (item, paper, file version, page in the paper); a BOOK_PAGE anchor is the page of the book it
-- was made on (cover, contents, divider, placeholder, "could not be included"). Both keep the book and page it was made on.
-- [body] holds the geometry (integers 0–10,000 in the page as shown), the text and the quote; it is null once deleted
-- (lead's Q2). [clock], [device] and [op_id] are the last operation in fold order, so an operation that sorts after it
-- folds on the row and any other folds the history again. [created_clock] is the CREATE's clock: every later operation
-- must be clocked after it (else refused `CLOCK`), so the CREATE is always first in fold order.
CREATE TABLE book_annotation (
    tenant_id       uuid        NOT NULL,
    id              uuid        NOT NULL,
    meeting_id      uuid        NOT NULL,
    user_id         uuid        NOT NULL,
    type            text        NOT NULL CHECK (type IN ('HIGHLIGHT', 'NOTE', 'INK')),
    anchor_kind     text        NOT NULL CHECK (anchor_kind IN ('PAPER', 'BOOK_PAGE')),
    made_on_book_id uuid        NOT NULL,
    made_on_page    int         NOT NULL CHECK (made_on_page >= 1),
    item_id         uuid,
    paper_id        uuid,
    file_version_id uuid,
    paper_page      int         CHECK (paper_page >= 1),
    colour          text        NOT NULL CHECK (colour IN ('YELLOW', 'GREEN', 'BLUE', 'PINK', 'RED', 'BLACK')),
    body            jsonb       CHECK (jsonb_typeof(body) = 'object' AND octet_length(body::text) <= 131072),
    share_secretary boolean     NOT NULL DEFAULT false,
    shared          boolean     NOT NULL DEFAULT false,
    deleted_at      timestamptz,
    created_clock   bigint      NOT NULL CHECK (created_clock >= 0),
    clock           bigint      NOT NULL CHECK (clock >= created_clock),
    device          uuid        NOT NULL,
    op_id           uuid        NOT NULL,
    created_at      timestamptz NOT NULL,
    updated_at      timestamptz NOT NULL,
    version         bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    CHECK ((anchor_kind = 'PAPER') = (item_id IS NOT NULL AND paper_id IS NOT NULL AND file_version_id IS NOT NULL
                                      AND paper_page IS NOT NULL)),
    CHECK (anchor_kind = 'PAPER' OR (item_id IS NULL AND paper_id IS NULL AND file_version_id IS NULL AND paper_page IS NULL)),
    CHECK ((deleted_at IS NULL) = (body IS NOT NULL)),
    CHECK (deleted_at IS NULL OR NOT (shared OR share_secretary)),
    CHECK (NOT share_secretary OR shared),
    CHECK (anchor_kind = 'PAPER' OR NOT shared),
    CHECK (type <> 'HIGHLIGHT' OR colour <> 'BLACK'),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id, user_id) REFERENCES book_annotation_log (tenant_id, meeting_id, user_id),
    FOREIGN KEY (tenant_id, made_on_book_id) REFERENCES book (tenant_id, id)
);
-- The author's annotations of a meeting (their list, their feed's filter, and the log's foreign key).
CREATE INDEX book_annotation_author_idx ON book_annotation (tenant_id, meeting_id, user_id);
-- Shared annotations by the file version they sit on (T3's shared list).
CREATE INDEX book_annotation_shared_idx ON book_annotation (tenant_id, meeting_id, file_version_id) WHERE shared;
-- By the book they were made on (BOOK_PAGE placement, retention with the book; and the book's foreign key).
CREATE INDEX book_annotation_book_idx ON book_annotation (tenant_id, made_on_book_id);

-- An operation (design §1.1): CREATE, UPDATE, SHARE or DELETE of one annotation, with the client's id (the idempotency
-- key), Lamport clock and device. INSERT only; [seq] is the author's feed position. [body_sha256] is the hash of what was
-- sent, for the duplicate check, kept when [payload] is cleared (the payload is cleared once its annotation is deleted).
CREATE TABLE book_annotation_op (
    tenant_id     uuid        NOT NULL,
    id            uuid        NOT NULL,
    annotation_id uuid        NOT NULL,
    meeting_id    uuid        NOT NULL,
    user_id       uuid        NOT NULL,
    seq           bigint      NOT NULL CHECK (seq >= 1),
    kind          text        NOT NULL CHECK (kind IN ('CREATE', 'UPDATE', 'SHARE', 'DELETE')),
    clock         bigint      NOT NULL CHECK (clock >= 0),
    device        uuid        NOT NULL,
    payload       jsonb       CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 131072),
    body_sha256   text        NOT NULL CHECK (body_sha256 ~ '^[0-9a-f]{64}$'),
    received_at   timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, annotation_id) REFERENCES book_annotation (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id, user_id) REFERENCES book_annotation_log (tenant_id, meeting_id, user_id)
);
-- The author's feed, gapless by [seq] (and the log's foreign key).
CREATE UNIQUE INDEX book_annotation_op_seq_uk ON book_annotation_op (tenant_id, meeting_id, user_id, seq);
-- An annotation's history (the fold again, the payloads cleared on delete, its operation count; the foreign key).
CREATE INDEX book_annotation_op_annotation_idx ON book_annotation_op (tenant_id, annotation_id);

-- The named members an annotation is shared with (T3): derived from the last SHARE in fold order, rewritten by it. The one
-- table with DELETE, because the operations are the history.
CREATE TABLE book_annotation_recipient (
    tenant_id     uuid        NOT NULL,
    annotation_id uuid        NOT NULL,
    user_id       uuid        NOT NULL,
    since         timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, annotation_id, user_id),
    FOREIGN KEY (tenant_id, annotation_id) REFERENCES book_annotation (tenant_id, id)
);
-- A recipient's shared annotations.
CREATE INDEX book_annotation_recipient_user_idx ON book_annotation_recipient (tenant_id, user_id, annotation_id);

ALTER TABLE book_annotation_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_annotation_log FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_annotation_log FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE book_annotation ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_annotation FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_annotation FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE book_annotation_op ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_annotation_op FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_annotation_op FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE book_annotation_recipient ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_annotation_recipient FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_annotation_recipient FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- An annotation keeps its author, meeting, type and anchor; nothing changes once it is deleted; the version moves by one.
CREATE FUNCTION book_annotation_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF (NEW.id, NEW.tenant_id, NEW.meeting_id, NEW.user_id, NEW.type, NEW.anchor_kind, NEW.made_on_book_id, NEW.made_on_page,
        NEW.item_id, NEW.paper_id, NEW.file_version_id, NEW.paper_page, NEW.created_at, NEW.created_clock)
        IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.meeting_id, OLD.user_id, OLD.type, OLD.anchor_kind, OLD.made_on_book_id, OLD.made_on_page,
        OLD.item_id, OLD.paper_id, OLD.file_version_id, OLD.paper_page, OLD.created_at, OLD.created_clock) THEN
        RAISE EXCEPTION 'annotation %: its author, type and anchor never change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'annotation %: nothing changes once it is deleted', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'annotation %: the version moves by one', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION book_annotation_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER book_annotation_guard BEFORE UPDATE ON book_annotation FOR EACH ROW EXECUTE FUNCTION book_annotation_guard();

-- An operation never changes, but for its payload cleared once, after its annotation is deleted (lead's Q2): the ids, clocks
-- and order stay for 6b's merge.
CREATE FUNCTION book_annotation_op_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF (NEW.id, NEW.tenant_id, NEW.annotation_id, NEW.meeting_id, NEW.user_id, NEW.seq, NEW.kind, NEW.clock, NEW.device,
        NEW.body_sha256, NEW.received_at)
        IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.annotation_id, OLD.meeting_id, OLD.user_id, OLD.seq, OLD.kind, OLD.clock, OLD.device,
        OLD.body_sha256, OLD.received_at)
        OR OLD.payload IS NULL OR NEW.payload IS NOT NULL THEN
        RAISE EXCEPTION 'annotation operation %: it never changes but for its payload cleared', OLD.id
            USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM book_annotation a
                   WHERE a.tenant_id = OLD.tenant_id AND a.id = OLD.annotation_id AND a.deleted_at IS NOT NULL) THEN
        RAISE EXCEPTION 'annotation operation %: its payload is cleared only once its annotation is deleted', OLD.id
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION book_annotation_op_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER book_annotation_op_guard BEFORE UPDATE ON book_annotation_op FOR EACH ROW EXECUTE FUNCTION book_annotation_op_guard();

-- Nothing is deleted but recipient rows; the log moves its sequence and count; the fold updates the state; an operation's
-- payload is cleared on delete.
REVOKE UPDATE, DELETE, TRUNCATE ON book_annotation_log, book_annotation, book_annotation_op FROM memo_app;
REVOKE UPDATE, TRUNCATE ON book_annotation_recipient FROM memo_app;
GRANT UPDATE (op_seq, annotations) ON book_annotation_log TO memo_app;
GRANT UPDATE (colour, body, share_secretary, shared, deleted_at, clock, device, op_id, updated_at, version) ON book_annotation TO memo_app;
GRANT UPDATE (payload) ON book_annotation_op TO memo_app;
