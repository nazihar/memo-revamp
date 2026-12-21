-- Director mode (Phase 5 E08, ADR-0082, design §1.1 and §4.3): how memo looks for a person, chosen by that person. No row
-- means AUTO; choosing AUTO again writes AUTO, so rows are never deleted. Read by the forum module only, and never for
-- access. Expand only: no existing table changes, and old app versions never read it.
-- (The number follows master's forum migrations; the lead renumbers it when the voting and book lanes merge.)
CREATE TABLE forum_director_mode (
    tenant_id  uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    choice     text        NOT NULL CHECK (choice IN ('AUTO', 'ON', 'OFF')),
    changed_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, user_id)
);

ALTER TABLE forum_director_mode ENABLE ROW LEVEL SECURITY;
ALTER TABLE forum_director_mode FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON forum_director_mode FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- SELECT, INSERT and UPDATE only; the person's own row is chosen by the application from the session.
REVOKE DELETE, TRUNCATE ON forum_director_mode FROM memo_app;
