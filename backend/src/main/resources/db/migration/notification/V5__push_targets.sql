-- Where a connected phone gets its push messages (phase 6 E04, ADR-0093): one address per device. The device itself is the
-- identity module's; it says when a device ends, and the address then stays only until the last message went.
CREATE TABLE notification_push_target (
    device_id     uuid        PRIMARY KEY,
    tenant_id     uuid        NOT NULL,
    user_id       uuid        NOT NULL,
    platform      text        NOT NULL CHECK (platform IN ('IOS', 'ANDROID')),
    -- Firebase installation id or APNs device token: opaque, and part of a request path.
    address       text        NOT NULL CHECK (length(address) <= 512 AND address ~ '^[A-Za-z0-9_:.-]+$'),
    registered_at timestamptz NOT NULL,
    -- When the phone was last told of new items, and how many it was told of.
    news_at       timestamptz,
    news_count    int,
    ended_at      timestamptz
);
CREATE UNIQUE INDEX notification_push_target_address_uk ON notification_push_target (tenant_id, address);
CREATE INDEX notification_push_target_user_idx ON notification_push_target (tenant_id, user_id) WHERE ended_at IS NULL;

ALTER TABLE notification_push_target ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_push_target FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON notification_push_target FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));
