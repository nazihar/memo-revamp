-- Phase 5 E04 T4 (design E04 §3, §4; lead's Q1): a member's current copy with their notes in it as PDF annotations, made
-- by a background job (`book-annotated-copy`) and kept only for that member until they download it or for an hour, whichever
-- comes first; then its stored file is purged (the object deleted, ADR-0055). One row per preparation, ids, counts and
-- times only: never a note's words. Expand only: one new table (per-module Flyway, ADR-0007). Only `book.annotate` reads or
-- writes it.
--
-- PREPARING → READY (the file stored, [expires_at] an hour after [ready_at]) → DELETED (DOWNLOADED or EXPIRED, then
-- [purged_at] once the object is gone); PREPARING → FAILED ([error]: the copy no longer served or current, the policy, the
-- time limit, anything else). At most one PREPARING or READY row per copy and owner, so a second click gets the same one.
CREATE TABLE book_annotated_copy (
    tenant_id       uuid        NOT NULL,
    id              uuid        NOT NULL,
    meeting_id      uuid        NOT NULL,
    copy_id         uuid        NOT NULL,
    user_id         uuid        NOT NULL,
    state           text        NOT NULL DEFAULT 'PREPARING' CHECK (state IN ('PREPARING', 'READY', 'FAILED', 'DELETED')),
    error           text        CHECK (error ~ '^[A-Z_]{1,40}$'),
    deleted_because text        CHECK (deleted_because IN ('DOWNLOADED', 'EXPIRED')),
    file_version_id uuid,
    annotations     int         CHECK (annotations >= 0),
    bytes           bigint      CHECK (bytes >= 0),
    created_at      timestamptz NOT NULL,
    ready_at        timestamptz,
    expires_at      timestamptz,
    deleted_at      timestamptz,
    purged_at       timestamptz,
    version         bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    CHECK ((state = 'FAILED') = (error IS NOT NULL)),
    CHECK ((state = 'DELETED') = (deleted_because IS NOT NULL AND deleted_at IS NOT NULL)),
    CHECK (state NOT IN ('READY', 'DELETED')
           OR (file_version_id IS NOT NULL AND annotations IS NOT NULL AND bytes IS NOT NULL AND ready_at IS NOT NULL
               AND expires_at IS NOT NULL)),
    CHECK (purged_at IS NULL OR file_version_id IS NOT NULL),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, meeting_id) REFERENCES book_meeting (tenant_id, meeting_id),
    FOREIGN KEY (tenant_id, copy_id) REFERENCES book_copy (tenant_id, id)
);
-- An owner's preparations of a copy, newest last (the status, and the copy's foreign key).
CREATE INDEX book_annotated_copy_copy_idx ON book_annotated_copy (tenant_id, copy_id, user_id, created_at);
-- The meeting's foreign key (retention with the meeting's book, E04 Q3).
CREATE INDEX book_annotated_copy_meeting_idx ON book_annotated_copy (tenant_id, meeting_id);
-- One live preparation per copy and owner: a double click, or two tabs, get the same one.
CREATE UNIQUE INDEX book_annotated_copy_live_idx ON book_annotated_copy (tenant_id, copy_id, user_id)
    WHERE state IN ('PREPARING', 'READY');

ALTER TABLE book_annotated_copy ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_annotated_copy FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON book_annotated_copy FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- Rows are never deleted (they go with the meeting's book, E04 Q3); a preparation moves through its states only.
REVOKE UPDATE, DELETE, TRUNCATE ON book_annotated_copy FROM memo_app;
GRANT UPDATE (state, error, deleted_because, file_version_id, annotations, bytes, ready_at, expires_at, deleted_at, purged_at, version)
    ON book_annotated_copy TO memo_app;
