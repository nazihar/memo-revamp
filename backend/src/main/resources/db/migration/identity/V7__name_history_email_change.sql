-- Correcting a person's name and email address (feature update 23).

-- A corrected name shows from that day on, but what was approved before keeps the name it was approved with: each row is a
-- name [user_id] no longer has, and the moment it stopped being theirs. Written once, never changed.
CREATE TABLE identity_name_history (
    id           uuid        PRIMARY KEY,
    tenant_id    uuid        NOT NULL,
    user_id      uuid        NOT NULL,
    display_name text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 200),
    valid_until  timestamptz NOT NULL,
    FOREIGN KEY (tenant_id, user_id) REFERENCES identity_user (tenant_id, id)
);
CREATE INDEX identity_name_history_user_idx ON identity_name_history (tenant_id, user_id, valid_until);

-- A new address waits here until the link sent to it is used; until then the old one signs in. At most one per person.
CREATE TABLE identity_email_change (
    user_id      uuid        PRIMARY KEY,
    tenant_id    uuid        NOT NULL,
    email        text        NOT NULL CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 320),
    requested_at timestamptz NOT NULL,
    expires_at   timestamptz NOT NULL,
    FOREIGN KEY (tenant_id, user_id) REFERENCES identity_user (tenant_id, id)
);
CREATE INDEX identity_email_change_tenant_user_idx ON identity_email_change (tenant_id, user_id);

ALTER TABLE identity_action_token DROP CONSTRAINT identity_action_token_purpose_check;
ALTER TABLE identity_action_token ADD CONSTRAINT identity_action_token_purpose_check
    CHECK (purpose IN ('INVITATION', 'PASSWORD_RESET', 'EMAIL_CHANGE'));

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['identity_name_history', 'identity_email_change'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format($p$CREATE POLICY tenant_isolation ON %I FOR ALL
            USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
            WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))$p$, t);
    END LOOP;
END $$;

REVOKE UPDATE, DELETE, TRUNCATE ON identity_name_history FROM memo_app;
