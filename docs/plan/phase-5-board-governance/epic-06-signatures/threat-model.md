# E06 Digital signatures (no CA) — threat model

> Step 4 of `AGENTS.md §5`. STRIDE over the new flows (design §1.3–§3). The ASVS 5.0 references are at section level, the repo's usual granularity.

## Data flows
1. A signer opens the request view, then the head document, then authorises with a step-up. The `signature-apply` job then signs with the signer's software-held key and stores a locked revision.
2. A reader opens the signed document and asks for a check (DSS, offline). The weekly fixity run re-hashes every revision.
3. At start-up, the provider is chosen. On dev only, the demo seeder runs `TestPki` and imports the test keys and anchors.

## STRIDE

| # | Threat | Mitigation | ASVS |
|---|---|---|---|
| S1 | Someone signs as another user (a stolen session, or a slot taken by the wrong person) | The step-up is fresh within the approval window and cannot be switched off. Named slots are bound to `signer_id`. A credential belongs to one user and its SAN email matches the user at import. ADR-0051's evidence (session hash, client) is recorded | V6.3, V8.2 |
| S2 | A test certificate passes for a real one, or test keys run in production | `software` refuses to start under `prod` or without demo. Anchors are `TEST`, roots are named "NOT FOR PRODUCTION", and the status VALID_TEST appears on the panel. Import is reachable only from the demo seeder and tests (ArchUnit) | V13.1, V15.2 |
| T1 | The signed PDF is changed after signing (in storage or in transit, an appended revision, a shadow attack) | Object-locked record storage. The fixity run re-hashes every revision. Each new revision must begin with the previous revision's bytes. DSS integrity plus modification detection give CHANGED, tested with byte flips, an appended content-changing revision, a removed signature and a swapped certificate | V11.6, V16.2 |
| T2 | The signer is shown one document and signs another (TOCTOU) | `expectedHeadSha256` in the sign call, and `If-Match`. The job signs the head under the request's row lock and re-checks the source hash (`SOURCE_CHANGED`) | V2.3 |
| T3 | Signing alters the approved record | The source file is never written. Signed revisions are separate files, and veraPDF 2u runs on every revision | V16.2 |
| R1 | A signer denies signing | The evidence is hash-chained per request. `signature.sign.authorised` and `.applied` go into the tenant's hash-chained audit. The certificate's fingerprint and the claimed time are in the PDF and the row | V16.1, V16.2 |
| R2 | The claimed time is wrong (B-B has no trusted time) | The server's UTC clock at authorisation. The panel and runbook say "claimed time, no timestamp". B-T comes later with the TSA (ADR-0077) | V16.1 |
| I1 | A recused or restricted reader gets the full minutes through the signed document, the view, a check, a notification or `/me/signatures` | One rule through the SPI (the record's reader rule, ADR-0066). 404 for readers with a redaction set. Labels carry no titles, and the PDF's `/Reason` holds the role only. The new surfaces join ADR-0062's leak suite with canaries | V8.2, V8.3 |
| I2 | A private key leaks (database dump, logs, memory) | Wrapped by the KEK with associated data bound to the tenant and credential (ADR-0028 amendment). Unwrapped only in the job, for one signature; the decrypted PKCS#8 bytes are zeroed after use (the parsed `PrivateKey` cannot be wiped and stays on the heap until garbage collection); never logged or returned. Test keys only in Phase 5; HSM in Phase 7 | V11.2, V11.6, V13.3 |
| I3 | Validation reaches out over the network (SSRF via AIA, CRL or OCSP URLs in a certificate) | No data loaders are configured, the validator is offline, and DSS 6.5.2 refuses `file:`, FTP and LDAP even by default. A test with a certificate carrying an AIA URL to a local listener sees no call | V1.3, V15.3 |
| D1 | Repeated sign or check calls, or a large record, starve the job pool | Idempotency keys. One APPLYING per slot. Check limited to 10 a minute per user. Bounded executors. PDFBox file-backed. Record sizes already bounded by the record pipeline | V2.4, V15.1 |
| D2 | A hostile cancel blocks signing | Only unrecused secretaries and `forums.manage` may cancel, with a reason, audited. Not while a slot is APPLYING. A new request can be opened | V8.2, V16.2 |
| E1 | A member reaches the manage endpoints, or another tenant's request | Deny by default through the SPI. RLS is forced on all five tables. Cross-tenant tests and matrix rows | V8.2, V8.4 |
| E2 | A dependency is compromised, or its licence is wrong (DSS and its jars) | Pinned through `dss-bom` 6.5.2. Bouncy Castle 1.87. SBOM, licence scan and register rows; no release candidates | V15.2 |

## Residual risks (accepted for Phase 5)
- Keys are held in software and used server-side; a server compromise would expose them. These are test certificates only, and signing is off on real installs (overview A3).
- B-B signatures carry no trusted time and no revocation proof. Extension is planned with the CA work, and must happen before the certificates expire.

## As built (T6, 2026-12-20)
- **T2:** the job serialises signers with a PostgreSQL advisory lock per request, not a row lock (the upload must not hold a transaction open); it still re-checks the head's hash (`SOURCE_CHANGED`) and the prefix.
- **S1 and I1:** a signer must read the whole document they sign, checked again at sign time (403 `CANNOT_READ`); a secretary re-names a waiting slot whose signer can no longer read it, audited with both signers.
- **I2:** the signer's own certificate is readable by them alone (`GET /me/signing-certificate`, certificate fields only, never the key; not audited as it is their own data).
- **D1:** signing depends on ClamAV for now, since the signed revision is stored through the scanning upload pipeline: without clamd the slot fails `STORAGE` after its tries (availability, not integrity). The lead moves the store to the generated-files path when the lanes merge.
- The ASVS references above are ASVS 5.0 sections; the rows are in `docs/security/asvs-checklist.md` (V2, V6, V8, V11 ×2, V13, V15, V16).

## Reviewed at phase close (2026-12-22, E10 T5)
- The threats and mitigations above hold as built.
- **D1 (C12, E10 T3):** the signed revision is stored through the generated-files path, not the scanning upload, so signing no longer depends on ClamAV. The bytes are made by the job from a record already scanned. Tests: the signing tests (`SignatureApplyIT`, `PadesSigningIT`).
- The residual risks above are unchanged: test certificates, keys in software, B-B with no trusted time. No CA and no TSA in Phase 5. Known and accepted in `docs/security/pen-test-scope.md` (Phase 5).
- The reader check in Acrobat and Edge is the owner's, on walk 2 (E10 T6).
