-- PR #409 review fixes (design E04 §1.4, §3; ADR-0081 as built). Expand only: two columns on each of two existing tables.
--
-- [payload_bytes]: the bytes of an author's stored operation payloads on a meeting (as PostgreSQL prints the jsonb), kept by
-- each batch; a batch that adds payload past the quota (5 MiB) is refused 422 `QUOTA` (security review M6). Clearing a
-- deleted annotation's payloads gives its bytes back.
ALTER TABLE book_annotation_log
    ADD COLUMN payload_bytes bigint NOT NULL DEFAULT 0 CHECK (payload_bytes >= 0);

-- [view_epoch]: bumped by a plan that finds a reader's view of the meeting changed ([views_sha256], the SHA-256 of every
-- reader's book key, changed): a declaration made or withdrawn, an item restricted, a paper added or removed, a reader
-- come or gone. The annotation feed answers `resync` to a client that names an older epoch, so it loads the full list
-- again instead of missing operations it skipped while they were hidden (code review B-S7).
ALTER TABLE book_meeting
    ADD COLUMN view_epoch   bigint NOT NULL DEFAULT 0 CHECK (view_epoch >= 0),
    ADD COLUMN views_sha256 text   CHECK (views_sha256 ~ '^[0-9a-f]{64}$');

GRANT UPDATE (payload_bytes) ON book_annotation_log TO memo_app;
GRANT UPDATE (view_epoch, views_sha256) ON book_meeting TO memo_app;
