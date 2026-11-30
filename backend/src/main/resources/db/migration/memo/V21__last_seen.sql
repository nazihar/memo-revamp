-- Redesign E05 T1 (ADR-0073, design E05 §9, §13): last seen and news. One row per person and memo they opened: when they
-- last looked (seen_at), the visit before it (previous_seen_at, what "Since you last looked" compares with) and the
-- visit's id (the idempotency key of POST /memos/{id}/visits, kept on the row so the idempotency store gets no row per
-- page view). A person's own change also moves their seen_at, so it is never news to them. Rows are markers, not
-- records: not audited, never shown to anyone else, kept as long as the memo.
CREATE TABLE memo_last_seen (
    tenant_id        uuid        NOT NULL,
    user_id          uuid        NOT NULL,
    memo_id          uuid        NOT NULL,
    seen_at          timestamptz NOT NULL,
    previous_seen_at timestamptz,
    -- Null until the person's first visit (a row their own change made).
    visit_id         uuid,
    PRIMARY KEY (tenant_id, user_id, memo_id),
    FOREIGN KEY (tenant_id, memo_id) REFERENCES memo (tenant_id, id),
    CHECK (previous_seen_at IS NULL OR previous_seen_at <= seen_at)
) WITH (fillfactor = 80);
-- seen_at is in no index, so a visit is a heap-only update; fillfactor 80 leaves the room on the page for it.
CREATE INDEX memo_last_seen_memo_idx ON memo_last_seen (tenant_id, memo_id);

-- When the memo last had news a reader hears of (the changes the "Since you last looked" card lists). Expand only:
-- nullable and not backfilled, so NULL means "no news since this release" and nothing turns unread on release day.
ALTER TABLE memo ADD COLUMN news_at timestamptz;

REVOKE DELETE, TRUNCATE ON memo_last_seen FROM memo_app;

ALTER TABLE memo_last_seen ENABLE ROW LEVEL SECURITY;
ALTER TABLE memo_last_seen FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON memo_last_seen FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));
