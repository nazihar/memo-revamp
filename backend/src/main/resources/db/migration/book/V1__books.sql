-- Phase 5 E01 T2 (ADR-0075, design E01 §1.3, §1.4, §4.3): the board books of a meeting, one per distinct view of its latest
-- revision. Expand only: new tables, no change to existing ones (per-module Flyway, ADR-0007). Meetings, revisions, items,
-- papers, levels and files are referred to by id and checked by the services (ADR-0006).

-- One row per meeting that has been planned: the plan sequence (bumped by each plan that changed a book; the compile job's
-- instance carries it), the compile run's lease (T3), when it was last planned, and why the last plan was refused
-- ([plan_error]: more distinct views than the limit, or a plan larger than a book row holds). Never deleted.
CREATE TABLE book_meeting (
    tenant_id    uuid        NOT NULL,
    meeting_id   uuid        NOT NULL,
    plan_seq     int         NOT NULL DEFAULT 0 CHECK (plan_seq >= 0),
    lease_until  timestamptz,
    lease_holder text        CHECK (char_length(lease_holder) BETWEEN 1 AND 100),
    planned_at   timestamptz,
    plan_error   text        CHECK (plan_error IN ('TOO_MANY_VIEWS', 'PLAN_TOO_LARGE')),
    CHECK ((lease_until IS NULL) = (lease_holder IS NULL)),
    PRIMARY KEY (tenant_id, meeting_id)
);

-- A book: the compiled file of one plan for one meeting (design E01 §1.1). [content_key] is the SHA-256 of the plan's
-- canonical form, unique per meeting; [plan] holds it (at most 512 KiB), [plan_version] its format. [built_for_revision]
-- is the revision it is first built for (the cover names it): set when planned, and again when a SKIPPED book is wanted
-- anew. [classification_id] is the highest level among the meeting and the plan's items and papers. [pages_total] comes
-- from the plan (an estimate until built), [pages_done] is the compile's progress. A READY book never changes; see the
-- guard below for the states (design E01 §1.3).
CREATE TABLE book (
    id                   uuid        NOT NULL,
    tenant_id            uuid        NOT NULL,
    meeting_id           uuid        NOT NULL,
    content_key          text        NOT NULL CHECK (content_key ~ '^[0-9a-f]{64}$'),
    plan                 jsonb       NOT NULL CHECK (jsonb_typeof(plan) = 'object' AND octet_length(plan::text) <= 524288),
    plan_version         int         NOT NULL CHECK (plan_version >= 1),
    built_for_revision   int         NOT NULL CHECK (built_for_revision >= 1),
    state                text        NOT NULL DEFAULT 'PENDING'
                                     CHECK (state IN ('PENDING', 'WAITING', 'COMPILING', 'READY', 'FAILED', 'SKIPPED')),
    pages_total          int         NOT NULL CHECK (pages_total >= 0),
    pages_done           int         NOT NULL DEFAULT 0 CHECK (pages_done >= 0),
    attempts             int         NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    error                text        CHECK (error ~ '^[A-Z_]{1,40}$'),
    unavailable_papers   int         CHECK (unavailable_papers >= 0),
    classification_id    uuid        NOT NULL,
    file_id              uuid,
    file_version_id      uuid,
    sha256               text        CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    bytes                bigint      CHECK (bytes >= 0),
    text_file_version_id uuid,
    planned_at           timestamptz NOT NULL,
    started_at           timestamptz,
    built_at             timestamptz,
    version              bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    CHECK ((state = 'READY') = (file_version_id IS NOT NULL AND sha256 IS NOT NULL AND built_at IS NOT NULL)),
    CHECK ((state = 'FAILED') = (error IS NOT NULL)),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES book_meeting (tenant_id, meeting_id)
);
-- One book per plan and meeting (and the meeting's foreign key).
CREATE UNIQUE INDEX book_key_uk ON book (tenant_id, meeting_id, content_key);
-- The meeting's books by state: the planner's and the compile run's reads.
CREATE INDEX book_state_idx ON book (tenant_id, meeting_id, state);

-- A built book's parts in order (T3): each part's kind, what it stands for, and its first page (from 1) and page count.
-- Written once with the book's READY; never changed.
CREATE TABLE book_entry (
    tenant_id       uuid NOT NULL,
    book_id         uuid NOT NULL,
    position        int  NOT NULL CHECK (position >= 0),
    kind            text NOT NULL CHECK (kind IN ('COVER', 'CONTENTS', 'SECTION', 'PAPER', 'PLACEHOLDER', 'UNAVAILABLE')),
    section_id      uuid,
    item_id         uuid,
    paper_id        uuid,
    file_version_id uuid,
    first_page      int  NOT NULL CHECK (first_page >= 1),
    pages           int  NOT NULL CHECK (pages >= 1),
    CHECK ((kind IN ('PAPER', 'UNAVAILABLE')) = (paper_id IS NOT NULL AND file_version_id IS NOT NULL)),
    PRIMARY KEY (tenant_id, book_id, position),
    FOREIGN KEY (tenant_id, book_id) REFERENCES book (tenant_id, id)
);

ALTER TABLE book_meeting ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_meeting FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_meeting FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE book ENABLE ROW LEVEL SECURITY;
ALTER TABLE book FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE book_entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_entry FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_entry FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- A book keeps its meeting, plan and level; it moves only along design E01 §1.3 (and stays in a state to record progress,
-- attempts or a new plan time); a READY book never changes; its revision changes only when a SKIPPED book is wanted anew;
-- the version moves by one.
CREATE FUNCTION book_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.meeting_id <> OLD.meeting_id
        OR NEW.content_key <> OLD.content_key OR NEW.plan <> OLD.plan OR NEW.plan_version <> OLD.plan_version
        OR NEW.classification_id <> OLD.classification_id THEN
        RAISE EXCEPTION 'book %: its meeting, plan and level never change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.state = 'READY' THEN
        RAISE EXCEPTION 'book %: a READY book never changes', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.state <> OLD.state AND (OLD.state, NEW.state) NOT IN (
        ('PENDING', 'WAITING'), ('WAITING', 'PENDING'), ('PENDING', 'COMPILING'), ('COMPILING', 'READY'),
        ('COMPILING', 'PENDING'), ('COMPILING', 'FAILED'), ('FAILED', 'PENDING'), ('PENDING', 'SKIPPED'),
        ('WAITING', 'SKIPPED'), ('FAILED', 'SKIPPED'), ('SKIPPED', 'PENDING')) THEN
        RAISE EXCEPTION 'book %: % cannot become %', OLD.id, OLD.state, NEW.state USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.built_for_revision <> OLD.built_for_revision AND NOT (OLD.state = 'SKIPPED' AND NEW.state = 'PENDING') THEN
        RAISE EXCEPTION 'book %: its revision changes only when it is wanted anew', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'book %: the version moves by one', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION book_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER book_guard BEFORE UPDATE ON book FOR EACH ROW EXECUTE FUNCTION book_guard();

-- Nothing is deleted; a book changes only its state, progress and build; its parts are written once.
REVOKE UPDATE, DELETE, TRUNCATE ON book_meeting, book, book_entry FROM memo_app;
GRANT UPDATE (plan_seq, lease_until, lease_holder, planned_at, plan_error) ON book_meeting TO memo_app;
GRANT UPDATE (state, built_for_revision, pages_total, pages_done, attempts, error, unavailable_papers, file_id, file_version_id,
              sha256, bytes, text_file_version_id, planned_at, started_at, built_at, version)
    ON book TO memo_app;
