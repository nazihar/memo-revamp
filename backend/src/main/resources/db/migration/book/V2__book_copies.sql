-- Phase 5 E02 T2 (ADR-0078, design E02 §1.3, §1.4, §4.4): each reader's watermarked copy of their READY book, and what
-- changed between a reader's previous book and their new one. Expand only: two new tables and three new columns on
-- book_meeting (per-module Flyway, ADR-0007). Users are referred to by id and checked by the services (ADR-0006).

-- The copy run's sequence (bumped by each issue that changed a copy; the `book-copy` job's instance carries it) and its
-- lease, apart from the compile's so copies and compiles of one meeting run side by side.
ALTER TABLE book_meeting
    ADD COLUMN copy_seq          int  NOT NULL DEFAULT 0 CHECK (copy_seq >= 0),
    ADD COLUMN copy_lease_until  timestamptz,
    ADD COLUMN copy_lease_holder text CHECK (char_length(copy_lease_holder) BETWEEN 1 AND 100),
    ADD CONSTRAINT book_meeting_copy_lease_ck CHECK ((copy_lease_until IS NULL) = (copy_lease_holder IS NULL));

-- What changed from book [from_book_id] (a reader's previous copy's book) to book [to_book_id] (design E02 §1.4, §3.3):
-- computed once per pair and shared by everyone who made that move. [summary] is `BookChange.json()`: item ids, numbers,
-- flags and counts, never a title (invariant 5); [items_changed] the number of changed lines. Written once.
CREATE TABLE book_change (
    id            uuid        NOT NULL,
    tenant_id     uuid        NOT NULL,
    meeting_id    uuid        NOT NULL,
    from_book_id  uuid,
    to_book_id    uuid        NOT NULL,
    summary       jsonb       NOT NULL CHECK (jsonb_typeof(summary) = 'object' AND octet_length(summary::text) <= 524288),
    items_changed int         NOT NULL CHECK (items_changed >= 0),
    created_at    timestamptz NOT NULL,
    CHECK (from_book_id IS DISTINCT FROM to_book_id),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES book_meeting (tenant_id, meeting_id),
    FOREIGN KEY (tenant_id, from_book_id) REFERENCES book (tenant_id, id),
    FOREIGN KEY (tenant_id, to_book_id) REFERENCES book (tenant_id, id)
);
CREATE UNIQUE INDEX book_change_pair_uk ON book_change (tenant_id, meeting_id, from_book_id, to_book_id) NULLS NOT DISTINCT;
CREATE INDEX book_change_from_idx ON book_change (tenant_id, from_book_id);
CREATE INDEX book_change_to_idx ON book_change (tenant_id, to_book_id);

-- A reader's copy of a READY book (design E02 §1.1): made once in the background, then never changed. [change_id] is
-- null for a first copy; [issued_for_revision] is the meeting's latest revision when it was issued. [code] is the
-- 8-character Crockford code printed on every page, drawn when the copy is first made and kept by later attempts.
-- [started_at] is the last attempt's start (the retries' backoff counts from it). No name is stored (invariant 7).
CREATE TABLE book_copy (
    id                  uuid        NOT NULL,
    tenant_id           uuid        NOT NULL,
    meeting_id          uuid        NOT NULL,
    book_id             uuid        NOT NULL,
    user_id             uuid        NOT NULL,
    change_id           uuid,
    issued_for_revision int         NOT NULL CHECK (issued_for_revision >= 1),
    state               text        NOT NULL DEFAULT 'PENDING'
                                    CHECK (state IN ('PENDING', 'MAKING', 'READY', 'FAILED', 'SKIPPED')),
    attempts            int         NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    error               text        CHECK (error ~ '^[A-Z_]{1,40}$'),
    code                text        CHECK (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
    file_id             uuid,
    file_version_id     uuid,
    sha256              text        CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    bytes               bigint      CHECK (bytes >= 0),
    issued_at           timestamptz NOT NULL,
    started_at          timestamptz,
    made_at             timestamptz,
    notified_at         timestamptz,
    version             bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    CHECK ((state = 'READY') = (file_version_id IS NOT NULL AND sha256 IS NOT NULL AND made_at IS NOT NULL)),
    CHECK (state <> 'READY' OR (code IS NOT NULL AND file_id IS NOT NULL AND bytes IS NOT NULL)),
    CHECK ((state = 'FAILED') = (error IS NOT NULL)),
    CHECK (notified_at IS NULL OR state = 'READY'),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES book_meeting (tenant_id, meeting_id),
    FOREIGN KEY (tenant_id, book_id) REFERENCES book (tenant_id, id),
    FOREIGN KEY (tenant_id, change_id) REFERENCES book_change (tenant_id, id)
);
-- One copy per reader and book (invariant 3).
CREATE UNIQUE INDEX book_copy_reader_uk ON book_copy (tenant_id, user_id, book_id);
-- A copy found by its printed code (a leaked page).
CREATE UNIQUE INDEX book_copy_code_uk ON book_copy (tenant_id, code);
-- The meeting's copies by state: the issue's, the run's and the status' reads (and the meeting's foreign key).
CREATE INDEX book_copy_state_idx ON book_copy (tenant_id, meeting_id, state);
CREATE INDEX book_copy_book_idx ON book_copy (tenant_id, book_id);
CREATE INDEX book_copy_change_idx ON book_copy (tenant_id, change_id);

ALTER TABLE book_change ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_change FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_change FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER TABLE book_copy ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_copy FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_copy FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- A copy keeps its meeting, book and reader; it moves only along design E02 §1.3 (and stays in a state to record an
-- attempt or its code); its change, revision and issue time change only when a SKIPPED copy is wanted anew; a READY copy
-- never changes but for its notice time, set once; the version moves by one.
CREATE FUNCTION book_copy_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.meeting_id <> OLD.meeting_id
        OR NEW.book_id <> OLD.book_id OR NEW.user_id <> OLD.user_id THEN
        RAISE EXCEPTION 'book copy %: its meeting, book and reader never change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'book copy %: the version moves by one', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.state = 'READY' THEN
        IF OLD.notified_at IS NULL AND NEW.notified_at IS NOT NULL
            AND (NEW.state, NEW.attempts, NEW.error, NEW.code, NEW.file_id, NEW.file_version_id, NEW.sha256, NEW.bytes,
                 NEW.started_at, NEW.made_at, NEW.change_id, NEW.issued_for_revision, NEW.issued_at)
                IS NOT DISTINCT FROM
                (OLD.state, OLD.attempts, OLD.error, OLD.code, OLD.file_id, OLD.file_version_id, OLD.sha256, OLD.bytes,
                 OLD.started_at, OLD.made_at, OLD.change_id, OLD.issued_for_revision, OLD.issued_at) THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'book copy %: a READY copy never changes', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.state <> OLD.state AND (OLD.state, NEW.state) NOT IN (
        ('PENDING', 'MAKING'), ('MAKING', 'READY'), ('MAKING', 'PENDING'), ('MAKING', 'FAILED'), ('FAILED', 'PENDING'),
        ('PENDING', 'SKIPPED'), ('FAILED', 'SKIPPED'), ('SKIPPED', 'PENDING')) THEN
        RAISE EXCEPTION 'book copy %: % cannot become %', OLD.id, OLD.state, NEW.state USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.change_id IS DISTINCT FROM OLD.change_id OR NEW.issued_for_revision <> OLD.issued_for_revision
        OR NEW.issued_at <> OLD.issued_at) AND NOT (OLD.state = 'SKIPPED' AND NEW.state = 'PENDING') THEN
        RAISE EXCEPTION 'book copy %: its change changes only when it is wanted anew', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.code IS NOT NULL AND NEW.code IS DISTINCT FROM OLD.code THEN
        RAISE EXCEPTION 'book copy %: its code never changes once drawn', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION book_copy_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER book_copy_guard BEFORE UPDATE ON book_copy FOR EACH ROW EXECUTE FUNCTION book_copy_guard();

-- Nothing is deleted; a change is written once; a copy changes only its state, attempt, code, file and notice.
REVOKE UPDATE, DELETE, TRUNCATE ON book_change, book_copy FROM memo_app;
GRANT UPDATE (copy_seq, copy_lease_until, copy_lease_holder) ON book_meeting TO memo_app;
GRANT UPDATE (state, attempts, error, code, file_id, file_version_id, sha256, bytes, started_at, made_at, notified_at, version,
              change_id, issued_for_revision, issued_at)
    ON book_copy TO memo_app;
