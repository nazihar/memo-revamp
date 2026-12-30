-- Phones and tablets connected to an account (phase 6 E01, ADR-0089, ADR-0090). Codes, tokens and challenges are 256
-- random bits; only their SHA-256 is stored.

CREATE TABLE identity_app_device (
    id             uuid        PRIMARY KEY,
    tenant_id      uuid        NOT NULL,
    user_id        uuid        NOT NULL,
    name           text        NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
    platform       text        NOT NULL CHECK (platform IN ('IOS', 'ANDROID')),
    -- RFC 7638 thumbprint of the key every request of this device is signed with.
    key_thumbprint text        NOT NULL CHECK (length(key_thumbprint) = 43),
    -- P-256 public key (SubjectPublicKeyInfo) that the phone releases only after a biometric check; null when off.
    biometric_key  bytea       CHECK (length(biometric_key) <= 200),
    -- What was proven and when, as in a session: [{"type": "TOTP", "issuedAt": "..."}].
    factors        jsonb       NOT NULL,
    mfa_required   boolean     NOT NULL,
    connected_at   timestamptz NOT NULL,
    last_used_at   timestamptz NOT NULL,
    ended_at       timestamptz,
    ended_reason   text        CHECK (length(ended_reason) <= 40),
    CHECK ((ended_at IS NULL) = (ended_reason IS NULL)),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES identity_user (tenant_id, id)
);
CREATE INDEX identity_app_device_user_idx ON identity_app_device (tenant_id, user_id) WHERE ended_at IS NULL;

-- A connection the person allowed in the browser, until the phone fetches its tokens.
CREATE TABLE identity_app_code (
    id             uuid        PRIMARY KEY,
    tenant_id      uuid        NOT NULL,
    user_id        uuid        NOT NULL,
    code_hash      bytea       NOT NULL CHECK (length(code_hash) = 32),
    code_challenge text        NOT NULL CHECK (length(code_challenge) = 43),
    key_thumbprint text        NOT NULL CHECK (length(key_thumbprint) = 43),
    name           text        NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
    platform       text        NOT NULL CHECK (platform IN ('IOS', 'ANDROID')),
    factors        jsonb       NOT NULL,
    mfa_required   boolean     NOT NULL,
    created_at     timestamptz NOT NULL,
    expires_at     timestamptz NOT NULL,
    -- The device it became; a code that comes back after that ends the device.
    device_id      uuid,
    FOREIGN KEY (tenant_id, user_id) REFERENCES identity_user (tenant_id, id),
    FOREIGN KEY (tenant_id, device_id) REFERENCES identity_app_device (tenant_id, id)
);
CREATE UNIQUE INDEX identity_app_code_hash_uk ON identity_app_code (tenant_id, code_hash);
CREATE INDEX identity_app_code_user_idx ON identity_app_code (tenant_id, user_id);
CREATE INDEX identity_app_code_device_idx ON identity_app_code (tenant_id, device_id);

CREATE TABLE identity_app_token (
    id         uuid        PRIMARY KEY,
    tenant_id  uuid        NOT NULL,
    device_id  uuid        NOT NULL,
    kind       text        NOT NULL CHECK (kind IN ('ACCESS', 'REFRESH')),
    token_hash bytea       NOT NULL CHECK (length(token_hash) = 32),
    issued_at  timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    -- When a refresh token was exchanged; kept until it expires, so one that comes back is noticed.
    used_at    timestamptz,
    FOREIGN KEY (tenant_id, device_id) REFERENCES identity_app_device (tenant_id, id)
);
CREATE UNIQUE INDEX identity_app_token_hash_uk ON identity_app_token (tenant_id, token_hash);
CREATE INDEX identity_app_token_device_idx ON identity_app_token (tenant_id, device_id);

CREATE TABLE identity_app_challenge (
    id             uuid        PRIMARY KEY,
    tenant_id      uuid        NOT NULL,
    device_id      uuid        NOT NULL,
    challenge_hash bytea       NOT NULL CHECK (length(challenge_hash) = 32),
    expires_at     timestamptz NOT NULL,
    FOREIGN KEY (tenant_id, device_id) REFERENCES identity_app_device (tenant_id, id)
);
CREATE INDEX identity_app_challenge_device_idx ON identity_app_challenge (tenant_id, device_id);

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['identity_app_device', 'identity_app_code', 'identity_app_token', 'identity_app_challenge'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format($p$CREATE POLICY tenant_isolation ON %I FOR ALL
            USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
            WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))$p$, t);
    END LOOP;
END $$;
