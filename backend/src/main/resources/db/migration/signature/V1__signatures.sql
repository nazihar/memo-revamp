-- Phase 5 E06 T2 (ADR-0077, ADR-0028 amendment, design E06 §1.1, §4.3): digital signatures without a CA. Five new tables,
-- expand only: no existing table changes, so old app versions ignore them. The module's own folder, so no other lane
-- collides on V1. Tables are named after the module (`signature_*`), as RlsMetaTest requires.

-- A tenant's root or issuing certificate that validation trusts (design §1.1). TEST anchors come from the test PKI
-- (`TestPki`, through the demo seeder); CUSTOMER anchors (the client's own CA) are never created in Phase 5. A RETIRED
-- anchor stops new credentials chaining to it; validation keeps trusting it for the signatures made before.
CREATE TABLE signature_trust_anchor (
    id          uuid        NOT NULL,
    tenant_id   uuid        NOT NULL,
    kind        text        NOT NULL CHECK (kind IN ('TEST', 'CUSTOMER')),
    -- Self-signed (a root), as against an issuing CA: the web offers the root to download for a reader to trust.
    root        boolean     NOT NULL,
    subject     text        NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 1000),
    sha256      text        NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    -- DER.
    certificate bytea       NOT NULL CHECK (octet_length(certificate) BETWEEN 1 AND 16384),
    not_before  timestamptz NOT NULL,
    not_after   timestamptz NOT NULL CHECK (not_after > not_before),
    state       text        NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE', 'RETIRED')),
    created_at  timestamptz NOT NULL,
    retired_at  timestamptz,
    version     bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    CHECK ((state = 'RETIRED') = (retired_at IS NOT NULL)),
    PRIMARY KEY (tenant_id, id)
);
-- One row per certificate.
CREATE UNIQUE INDEX signature_trust_anchor_sha256_uk ON signature_trust_anchor (tenant_id, sha256);

-- One user's certificate chain and wrapped private key (ADR-0077's `software` provider, ADR-0028 amendment): the PKCS#8
-- key encrypted with the KEK's AEAD under associated data `memo/signing-key/v1/<tenantId>/<credentialId>`, with the
-- KEK's id. Read only by `signature.internal` (ArchUnit). At most one ACTIVE per user; a new import retires the earlier.
-- [email] is the certificate's SAN email, checked against the user's at import; [anchor_id] the anchor its chain reaches.
CREATE TABLE signature_credential (
    id             uuid        NOT NULL,
    tenant_id      uuid        NOT NULL,
    user_id        uuid        NOT NULL,
    anchor_id      uuid        NOT NULL,
    subject        text        NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 1000),
    issuer         text        NOT NULL CHECK (char_length(issuer) BETWEEN 1 AND 1000),
    serial         text        NOT NULL CHECK (serial ~ '^[0-9a-f]{1,64}$'),
    email          text        NOT NULL CHECK (char_length(email) BETWEEN 3 AND 320),
    sha256         text        NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    -- The chain, the signer's certificate first, as a PkiPath (DER).
    chain          bytea       NOT NULL CHECK (octet_length(chain) BETWEEN 1 AND 65536),
    not_before     timestamptz NOT NULL,
    not_after      timestamptz NOT NULL CHECK (not_after > not_before),
    key_ciphertext bytea       NOT NULL CHECK (octet_length(key_ciphertext) BETWEEN 1 AND 16384),
    kek_id         text        NOT NULL CHECK (char_length(kek_id) BETWEEN 1 AND 200),
    state          text        NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE', 'RETIRED')),
    created_at     timestamptz NOT NULL,
    retired_at     timestamptz,
    version        bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    CHECK ((state = 'RETIRED') = (retired_at IS NOT NULL)),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, anchor_id) REFERENCES signature_trust_anchor (tenant_id, id)
);
-- At most one ACTIVE credential per user (design §1.1), and the signer's lookup.
CREATE UNIQUE INDEX signature_credential_active_uk ON signature_credential (tenant_id, user_id) WHERE state = 'ACTIVE';
-- A user's credentials, retired ones included.
CREATE INDEX signature_credential_user_idx ON signature_credential (tenant_id, user_id);
-- The anchor's foreign key.
CREATE INDEX signature_credential_anchor_idx ON signature_credential (tenant_id, anchor_id);

-- One document to be signed (design §1.1, §1.2): a minutes record version or a resolution extract, its source file version
-- and SHA-256, and the head (the newest signed revision; revision 0 is the source). At most one OPEN or COMPLETE request
-- per subject; a CANCELLED or SUPERSEDED one may be followed by a new one.
CREATE TABLE signature_request (
    id                uuid        NOT NULL,
    tenant_id         uuid        NOT NULL,
    subject_kind      text        NOT NULL CHECK (subject_kind IN ('MINUTES_RECORD', 'RESOLUTION_EXTRACT')),
    subject_id        uuid        NOT NULL,
    forum_id          uuid        NOT NULL,
    level             text        NOT NULL DEFAULT 'PADES_B_B' CHECK (level IN ('PADES_B_B')),
    source_file_id    uuid        NOT NULL,
    source_version_id uuid        NOT NULL,
    source_sha256     text        NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
    pages             int         NOT NULL CHECK (pages >= 0),
    -- The source's object-lock date: a signed revision is locked as long.
    lock_until        timestamptz,
    state             text        NOT NULL DEFAULT 'OPEN' CHECK (state IN ('OPEN', 'COMPLETE', 'SUPERSEDED', 'CANCELLED')),
    head_revision     int         NOT NULL DEFAULT 0 CHECK (head_revision >= 0),
    head_file_id      uuid        NOT NULL,
    head_version_id   uuid        NOT NULL,
    head_sha256       text        NOT NULL CHECK (head_sha256 ~ '^[0-9a-f]{64}$'),
    head_size_bytes   bigint      NOT NULL CHECK (head_size_bytes >= 0),
    -- Null when opened by the system (a record or extract becoming READY).
    opened_by         uuid,
    opened_at         timestamptz NOT NULL,
    closed_at         timestamptz,
    -- Null when closed by the system (the last signature, a newer record version).
    closed_by         uuid,
    cancel_reason     text        CHECK (char_length(cancel_reason) BETWEEN 1 AND 500),
    -- The request for the newer record version that superseded this one.
    superseded_by     uuid,
    version           bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    CHECK ((state = 'OPEN') = (closed_at IS NULL)),
    CHECK ((state = 'CANCELLED') = (cancel_reason IS NOT NULL)),
    CHECK (state = 'SUPERSEDED' OR superseded_by IS NULL),
    CHECK (head_revision > 0 OR (head_version_id = source_version_id AND head_sha256 = source_sha256)),
    PRIMARY KEY (tenant_id, id)
);
-- At most one OPEN or COMPLETE request per subject (409 `ALREADY_OPEN`).
CREATE UNIQUE INDEX signature_request_live_uk ON signature_request (tenant_id, subject_kind, subject_id)
    WHERE state IN ('OPEN', 'COMPLETE');
-- A subject's requests, newest first (the history across cancels).
CREATE INDEX signature_request_subject_idx ON signature_request (tenant_id, subject_kind, subject_id, opened_at);

-- One slot of a request (design §1.1, §1.2): its role, the signer (set when named, otherwise when taken) and, once signed,
-- the credential and certificate, the claimed time ([authorised_at]), ADR-0051's evidence chained per request, the revision,
-- the signature's field name in the PDF (PDFBox picks it, T1) and the output's file version and SHA-256. A SIGNED slot
-- never changes; one person holds at most one slot of a request.
CREATE TABLE signature (
    id                       uuid        NOT NULL,
    tenant_id                uuid        NOT NULL,
    request_id               uuid        NOT NULL,
    ordinal                  int         NOT NULL CHECK (ordinal >= 1),
    role                     text        NOT NULL CHECK (role IN ('CHAIR', 'SECRETARY', 'ISSUER')),
    signer_id                uuid,
    state                    text        NOT NULL DEFAULT 'WAITING' CHECK (state IN ('WAITING', 'APPLYING', 'SIGNED', 'FAILED', 'VOID')),
    error                    text        CHECK (error ~ '^[A-Z][A-Z_]{0,49}$'),
    credential_id            uuid,
    certificate_sha256       text        CHECK (certificate_sha256 ~ '^[0-9a-f]{64}$'),
    authorised_at            timestamptz,
    evidence                 jsonb       CHECK (evidence IS NULL OR (jsonb_typeof(evidence) = 'object' AND octet_length(evidence::text) <= 16384)),
    evidence_sha256          text        CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
    previous_evidence_sha256 text        CHECK (previous_evidence_sha256 ~ '^[0-9a-f]{64}$'),
    revision                 int         CHECK (revision >= 1),
    field_name               text        CHECK (char_length(field_name) BETWEEN 1 AND 200),
    file_id                  uuid,
    file_version_id          uuid,
    sha256                   text        CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    size_bytes               bigint      CHECK (size_bytes >= 0),
    signed_at                timestamptz,
    created_at               timestamptz NOT NULL,
    version                  bigint      NOT NULL DEFAULT 0 CHECK (version >= 0),
    CHECK ((state = 'FAILED') = (error IS NOT NULL)),
    CHECK (state NOT IN ('APPLYING', 'SIGNED', 'FAILED')
        OR (signer_id IS NOT NULL AND credential_id IS NOT NULL AND certificate_sha256 IS NOT NULL
            AND authorised_at IS NOT NULL AND evidence IS NOT NULL AND evidence_sha256 IS NOT NULL)),
    CHECK ((state = 'SIGNED') = (revision IS NOT NULL AND field_name IS NOT NULL AND file_id IS NOT NULL
        AND file_version_id IS NOT NULL AND sha256 IS NOT NULL AND size_bytes IS NOT NULL AND signed_at IS NOT NULL)),
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, request_id) REFERENCES signature_request (tenant_id, id),
    FOREIGN KEY (tenant_id, credential_id) REFERENCES signature_credential (tenant_id, id)
);
-- A request's slots in order (and the request's foreign key).
CREATE UNIQUE INDEX signature_request_ordinal_uk ON signature (tenant_id, request_id, ordinal);
-- One person, one slot per request (409 `ALREADY_SIGNER`).
CREATE UNIQUE INDEX signature_signer_uk ON signature (tenant_id, request_id, signer_id) WHERE signer_id IS NOT NULL;
-- "My signatures" (`/me/signatures`): a signer's waiting slots, keyset on (created_at, id).
CREATE INDEX signature_waiting_idx ON signature (tenant_id, signer_id, created_at, id) WHERE state = 'WAITING';
-- The credential's foreign key.
CREATE INDEX signature_credential_idx ON signature (tenant_id, credential_id);

-- One validation of a request's head (design §1.1, §1.4), append-only: per signature ([results]: slot, field, status,
-- DSS's indication and sub-indication) and the detailed report's SHA-256; who asked (null for the job) and when.
CREATE TABLE signature_check (
    id                  uuid        NOT NULL,
    tenant_id           uuid        NOT NULL,
    request_id          uuid        NOT NULL,
    revision            int         NOT NULL CHECK (revision >= 0),
    head_sha256         text        NOT NULL CHECK (head_sha256 ~ '^[0-9a-f]{64}$'),
    results             jsonb       NOT NULL CHECK (jsonb_typeof(results) = 'array' AND octet_length(results::text) <= 65536),
    document_timestamps int         NOT NULL DEFAULT 0 CHECK (document_timestamps >= 0),
    report_sha256       text        NOT NULL CHECK (report_sha256 ~ '^[0-9a-f]{64}$'),
    requested_by        uuid,
    checked_at          timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, id),
    FOREIGN KEY (tenant_id, request_id) REFERENCES signature_request (tenant_id, id)
);
-- A request's checks, the latest last (and the request's foreign key).
CREATE INDEX signature_check_request_idx ON signature_check (tenant_id, request_id, checked_at);

ALTER TABLE signature_trust_anchor ENABLE ROW LEVEL SECURITY;
ALTER TABLE signature_trust_anchor FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON signature_trust_anchor FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));
ALTER TABLE signature_credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE signature_credential FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON signature_credential FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));
ALTER TABLE signature_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE signature_request FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON signature_request FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));
ALTER TABLE signature ENABLE ROW LEVEL SECURITY;
ALTER TABLE signature FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON signature FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));
ALTER TABLE signature_check ENABLE ROW LEVEL SECURITY;
ALTER TABLE signature_check FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON signature_check FOR ALL
    USING      (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
    WITH CHECK (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));

-- An anchor or a credential keeps everything but its retirement: ACTIVE → RETIRED once; the version moves by one.
CREATE FUNCTION signature_retirable_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF to_jsonb(NEW) - 'state' - 'retired_at' - 'version' <> to_jsonb(OLD) - 'state' - 'retired_at' - 'version' THEN
        RAISE EXCEPTION '% %: only its retirement changes', TG_TABLE_NAME, OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.state <> 'ACTIVE' OR NEW.state <> 'RETIRED' THEN
        RAISE EXCEPTION '% %: % cannot become %', TG_TABLE_NAME, OLD.id, OLD.state, NEW.state USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION '% %: the version moves by one', TG_TABLE_NAME, OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION signature_retirable_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER signature_trust_anchor_guard BEFORE UPDATE ON signature_trust_anchor
    FOR EACH ROW EXECUTE FUNCTION signature_retirable_guard();
CREATE TRIGGER signature_credential_guard BEFORE UPDATE ON signature_credential
    FOR EACH ROW EXECUTE FUNCTION signature_retirable_guard();

-- A request keeps its subject, source, level and opening; only an OPEN one changes (409 `NOT_OPEN` above it); the head
-- moves forward one revision at a time, never back; the version moves by one.
CREATE FUNCTION signature_request_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.subject_kind <> OLD.subject_kind OR NEW.subject_id <> OLD.subject_id
        OR NEW.forum_id <> OLD.forum_id OR NEW.level <> OLD.level OR NEW.source_file_id <> OLD.source_file_id
        OR NEW.source_version_id <> OLD.source_version_id OR NEW.source_sha256 <> OLD.source_sha256 OR NEW.pages <> OLD.pages
        OR NEW.lock_until IS DISTINCT FROM OLD.lock_until OR NEW.opened_by IS DISTINCT FROM OLD.opened_by
        OR NEW.opened_at <> OLD.opened_at THEN
        RAISE EXCEPTION 'signature request %: its subject, source, level and opening never change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.state <> 'OPEN' THEN
        RAISE EXCEPTION 'signature request %: a % request never changes', OLD.id, OLD.state USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.head_revision = OLD.head_revision THEN
        IF NEW.head_file_id <> OLD.head_file_id OR NEW.head_version_id <> OLD.head_version_id OR NEW.head_sha256 <> OLD.head_sha256
            OR NEW.head_size_bytes <> OLD.head_size_bytes THEN
            RAISE EXCEPTION 'signature request %: the head changes only with a new revision', OLD.id USING ERRCODE = 'check_violation';
        END IF;
    ELSIF NEW.head_revision <> OLD.head_revision + 1 THEN
        RAISE EXCEPTION 'signature request %: the head moves forward one revision at a time', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'signature request %: the version moves by one', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION signature_request_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER signature_request_guard BEFORE UPDATE ON signature_request FOR EACH ROW EXECUTE FUNCTION signature_request_guard();

-- A slot keeps its request, place, role and creation; once named it keeps a signer, who changes only while the slot waits
-- (a secretary names someone else when the signer can no longer read the document; E06 T5); it moves only as design §1.2 draws
-- (WAITING → APPLYING or VOID, APPLYING → SIGNED or FAILED, FAILED → APPLYING or VOID; WAITING and APPLYING may stay, to be
-- named or tried again); a SIGNED or VOID slot never changes; the version moves by one.
CREATE FUNCTION signature_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
AS $$
BEGIN
    IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.request_id <> OLD.request_id OR NEW.ordinal <> OLD.ordinal
        OR NEW.role <> OLD.role OR NEW.created_at <> OLD.created_at THEN
        RAISE EXCEPTION 'signature %: its request, place and role never change', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.signer_id IS NOT NULL AND NEW.signer_id IS DISTINCT FROM OLD.signer_id
        AND NOT (OLD.state = 'WAITING' AND NEW.state = 'WAITING' AND NEW.signer_id IS NOT NULL) THEN
        RAISE EXCEPTION 'signature %: its signer changes only while it waits', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NOT ((OLD.state = 'WAITING' AND NEW.state IN ('WAITING', 'APPLYING', 'VOID'))
        OR (OLD.state = 'APPLYING' AND NEW.state IN ('APPLYING', 'SIGNED', 'FAILED'))
        OR (OLD.state = 'FAILED' AND NEW.state IN ('APPLYING', 'VOID'))) THEN
        RAISE EXCEPTION 'signature %: % cannot become %', OLD.id, OLD.state, NEW.state USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'signature %: the version moves by one', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION signature_guard() FROM PUBLIC, memo_app;
CREATE TRIGGER signature_guard BEFORE UPDATE ON signature FOR EACH ROW EXECUTE FUNCTION signature_guard();

-- Nothing is deleted (AGENTS.md §3.3); a check is never changed; the rest changes only the columns its life moves.
REVOKE UPDATE, DELETE, TRUNCATE ON signature_trust_anchor, signature_credential, signature_request, signature, signature_check
    FROM memo_app;
GRANT UPDATE (state, retired_at, version) ON signature_trust_anchor TO memo_app;
GRANT UPDATE (state, retired_at, version) ON signature_credential TO memo_app;
GRANT UPDATE (state, head_revision, head_file_id, head_version_id, head_sha256, head_size_bytes, closed_at, closed_by, cancel_reason,
              superseded_by, version)
    ON signature_request TO memo_app;
GRANT UPDATE (signer_id, state, error, credential_id, certificate_sha256, authorised_at, evidence, evidence_sha256,
              previous_evidence_sha256, revision, field_name, file_id, file_version_id, sha256, size_bytes, signed_at, version)
    ON signature TO memo_app;
