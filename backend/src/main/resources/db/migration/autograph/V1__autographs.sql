-- Saved signatures (ADR-0084, feature updates 11 and 12): the picture a person drew or uploaded, shown where they approve.
-- One current picture per person; changing it adds a row and retires the last one, so a document already signed keeps the
-- picture it was signed with. The picture itself is a file (purpose `autograph.picture`), encrypted and scanned.
CREATE TABLE autograph (
    id              uuid        NOT NULL,
    tenant_id       uuid        NOT NULL,
    user_id         uuid        NOT NULL,
    file_version_id uuid        NOT NULL,
    sha256          text        NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    created_at      timestamptz NOT NULL,
    retired_at      timestamptz CHECK (retired_at >= created_at),
    PRIMARY KEY (tenant_id, id),
    UNIQUE (tenant_id, file_version_id)
);
CREATE UNIQUE INDEX autograph_current_uk ON autograph (tenant_id, user_id) WHERE retired_at IS NULL;

ALTER TABLE autograph ENABLE ROW LEVEL SECURITY;
ALTER TABLE autograph FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON autograph FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- A saved signature never changes hands or picture: the only change is its retirement, and nothing is deleted.
REVOKE UPDATE, DELETE, TRUNCATE ON autograph FROM memo_app;
GRANT UPDATE (retired_at) ON autograph TO memo_app;
