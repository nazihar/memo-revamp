# E06 Digital signatures (no CA) — design

> Step 3 of `AGENTS.md §5`. The decisions are in ADR-0077 (and its amendments to ADR-0028, 0051 and 0066). This design covers what a builder needs and leaves the rest to the ADR.
>
> **As built (E06 closed in T6, 2026-12-20):** this design describes what was built; each task's changes are marked in place, and ADR-0077 is accepted with its "As built" notes. Operators' side: `docs/runbooks/signatures.md`.
>
> **Out of scope:**
> - a CA, a TSA, OCSP or CRL fetching;
> - B-T and higher, and the `extend` job;
> - signing memos, or the workflow `sign` step;
> - "check a PDF I received" (an upload);
> - an admin screen for certificates;
> - director mode's "my signatures" screen (E08 uses `GET /me/signatures`).

## 1. Domain

### 1.1 Entities and invariants
- **TrustAnchor** (`signature_trust_anchor`): a tenant's root or issuing certificate that validation trusts.
  - Kind `TEST` or `CUSTOMER`. `CUSTOMER` is never created in Phase 5.
  - Retiring an anchor stops new signing against it. Validation keeps trusting it for signatures made before retirement.
  - `root` marks a self-signed anchor (the one "Download the test root" offers; T2).
- **Credential** (`signature_credential`): one user's certificate chain and their wrapped key (ADR-0028 amendment).
  - At most one ACTIVE per user; a new import retires the earlier one.
  - The SAN email equals the user's email at import.
  - The chain ends at an active anchor of the tenant (PKIX at import, revocation not checked); `anchor_id` is the anchor PKIX reached.
  - The certificate carries nonRepudiation, is valid at import, and the key is the certificate's.
  - The chain is stored as a DER PkiPath, the signer's certificate first.
  - The key column is read only by `signature.internal.CredentialStore`, and only `SoftwareCredentials` asks it for a key and unwraps one (ArchUnit, T2).
- **The table names** (T2): `signature_trust_anchor` and `signature_credential`, not `signing_*` as first planned: `RlsMetaTest` requires every table to be prefixed with its module's name.
- **SignatureRequest** (`signature_request`): one document to be signed.
  - The subject: `MINUTES_RECORD` (a `minutes_record` id) or `RESOLUTION_EXTRACT` (a `minutes_extract` id).
  - The source file version and its SHA-256, the committee (`forum_id`), the level (`PADES_B_B`), and the **head**: the newest signed revision's file version, SHA-256 and revision number (0 = the source).
  - **At most one OPEN or COMPLETE request per subject.** A CANCELLED request may be followed by a new one.
- **Signature** (`signature`): one slot of a request.
  - Role `CHAIR`, `SECRETARY` or `ISSUER`; `signer_id` is set when the slot is named, otherwise when it is taken.
  - When signed: the credential and certificate fingerprint, the claimed time (`authorised_at`), ADR-0051's evidence and its hash chained to the previous signature of the request, the revision number, the signature's **field name** in the PDF (what `PadesSigner` returns, T1), and the output's file version and SHA-256.
  - **A SIGNED row never changes** (guard trigger).
  - One person holds at most one slot per request.
  - Revision *n*'s bytes start with revision *n−1*'s bytes (checked by the job and the fixity run).
- **Check** (`signature_check`, append-only): one validation of a request's head. Per signature it stores the status (§1.4) and DSS's indication and sub-indication; it also stores the report's SHA-256, who asked (null for the job) and when.

### 1.2 State machines

```mermaid
stateDiagram-v2
  [*] --> OPEN: record or extract READY with signers configured<br/>or a secretary opens it
  OPEN --> COMPLETE: last slot SIGNED
  OPEN --> SUPERSEDED: a newer record version is READY
  OPEN --> CANCELLED: a secretary cancels (reason) and no slot is APPLYING
  COMPLETE --> [*]
  SUPERSEDED --> [*]
  CANCELLED --> [*]
```

```mermaid
stateDiagram-v2
  [*] --> WAITING
  WAITING --> APPLYING: the signer signs (step-up, valid certificate)
  APPLYING --> SIGNED: the job writes the revision
  APPLYING --> FAILED: the job gives up (code)
  FAILED --> APPLYING: the signer tries again (fresh authorisation)
  WAITING --> VOID: request SUPERSEDED or CANCELLED
  FAILED --> VOID: request SUPERSEDED or CANCELLED
  SIGNED --> [*]
  VOID --> [*]
```

**Forbidden transitions, each with a test:**

| Transition | Answer |
|---|---|
| Any change to a COMPLETE, SUPERSEDED or CANCELLED request | 409 `NOT_OPEN` |
| CANCEL while a slot is APPLYING | 409 `BUSY` |
| Signing a SIGNED slot | 409 `ALREADY_SIGNED` |
| Signing an APPLYING slot | 409 `BUSY` |
| Signing a slot named for someone else | 403 `NOT_A_SIGNER` |
| A second slot for a person who already holds one | 409 `ALREADY_SIGNER` |
| SIGNED → anything | Refused by the trigger |
| Opening a second OPEN or COMPLETE request for a subject | 409 `ALREADY_OPEN` (unique index) |
| Signing a document the signer cannot read in full now (T4) | 403 `CANNOT_READ` |
| Naming the signer of a slot under way or signed, or of one named for someone who still reads the document (T4, T5) | 409 `SLOT_TAKEN` |

T4 checks the slot moves in code too (`SignatureRequestRules.slotMove`, `SignatureSlotStateTest`) before the store writes them; the trigger stays the last word.

**A signer reads the exact document they sign** (the lead's decision on T3's open question, 2026-12-20; built in T4):
- **The chair slot of a full record** goes to the first of the version's approver, the chair in office and the vice-chairs who reads the full record now (an empty redaction set). A chair recused from any minuted item cannot sign it, so the slot goes to the vice-chair, as for extracts. An extract's CHAIR slot is the chair, else the first vice-chair, who reads its item; its ISSUER slot is named only when the issuer still reads it.
- **Nobody eligible left:** the slot opens unnamed (WAITING, no signer). A subject manager names someone with `POST …/slots/{slotId}/signer` (§3): a person of the committee in office who reads the whole document (for an extract: one of its officers, the chair, a vice-chair or a secretary, who reads it; a member who reads the extract through its memo does not sign it). Anyone else is 422 `NOT_ELIGIBLE`; a person who already holds a slot is 409 `ALREADY_SIGNER`. The named signer is told (`SIGNATURE_REQUESTED`), and `signature.slot.named` is audited.
- **Checked again at sign time,** not only at request time: a late declaration (a secretary's correction on a held meeting) can take the reading away. The view then says `mine.reason = CANNOT_READ`, the sign call is 403 `CANNOT_READ`, and the document is 404 for that person. **Re-naming (the lead, with T5):** a secretary may name someone else for a named slot that is still WAITING once its signer can no longer read the document, through the same `POST …/slots/{slotId}/signer` (no contract change). It is audited `signature.slot.named` with the earlier signer as `before` and the new one as `after`. While the named signer still reads it, or once the slot is under way or SIGNED, the answer is 409 `SLOT_TAKEN`; a SIGNED slot never changes. Cancelling and asking again still works too (`SignatureReadingIT`).

### 1.3 Signing (the `signature-apply` job)
1. **The sign call** checks, in one transaction:
   - signing is on;
   - the request is OPEN with the expected version;
   - `expectedHeadSha256` equals the head (the user signs what they saw);
   - the slot is the caller's or open to them (§3);
   - the caller reads the whole document now (403 `CANNOT_READ`, §1.2);
   - the credential is valid now, carries nonRepudiation and chains to an active anchor;
   - the step-up is fresh: proven within the approval window (`SecurityLimit.APPROVAL_STEP_UP_MINUTES`, 30 minutes by default), else 401 `step-up-required`.

   The order of the checks (T4; the certificate before the step-up since the PR #404 review, so nobody confirms it is them for a signature that cannot be made): 404 for anyone who neither reads the document nor holds a slot; `SIGNING_OFF`; 404 for an unknown slot; 412; the slot's refusals; `CANNOT_READ`; `HEAD_CHANGED`; `NO_CERTIFICATE`, `CERTIFICATE_NOT_VALID`; the step-up. One rule (`SigningCertificateCheck`) decides whether a certificate can sign, for the sign call and for the view's `mine.canSign`. It then writes the slot APPLYING with the evidence and audits `signature.sign.authorised`. Finally it schedules `signature-apply` (task instance `<slot id>:<authorised at>`, so a retry after FAILED is a new task) and answers 202.
2. **The job,** outside a transaction except where said (T4: the upload to object storage must not run inside one):
   - a PostgreSQL session advisory lock on the request (`SigningLocks`, on its own connection, held for the whole job) serialises signers: two signers authorised at once are applied one after the other, each over the revision the other left (`SignatureConcurrencyIT`). T4 replaced the planned `SELECT … FOR UPDATE`, which would have held a transaction open across the upload. Since the PR #404 review the lock is tried, never waited for (`pg_try_advisory_lock`): a try that finds it taken, or finds 3 signings already running on the node, is busy, does nothing and runs again 5 s later (the task is a step task: a busy turn is no failure, and db-scheduler starts counting the tries again after it). So at most 3 pooled connections per node are held for the locks, and a waiting try holds none;
   - read the request, the slot (not APPLYING: nothing to do) and the head in one read transaction; a request closed meanwhile fails the slot `NOT_OPEN`;
   - stream the head to a temp file;
   - DSS `getDataToSign` (B-B, SHA-256, RSASSA-PSS, signing date = `authorised_at`, a new invisible field (DSS signs into a named field only when it already exists, so the field gets PDFBox's next free name, `Signature1`, `Signature2`…, which `PadesSigner.sign` returns and the slot keeps; T1), `/Reason` "Signed as <role>", `/Name` the signer);
   - the credential signs, outside any transaction: the credential is read in a short read transaction first, and the `software` provider reads its wrapped key in a short one of its own (PR #404 review: signing inside a transaction held a second pooled connection for the whole of DSS's work);
   - DSS `signDocument`;
   - check that the head's bytes are a prefix of the output;
   - veraPDF 2u (as ADR-0053). T4: `PDFA_BROKEN` only when the source itself passes (`SignableFile.compliant`, the record's or extract's own veraPDF verdict); a source that did not pass cannot be held to it;
   - DSS's verdict on the new signature must be VALID or VALID_TEST, else `SIGNING_ERROR`; the output's SHA-256 is computed;
   - store the output as the system job: revision 1 as a new file of purpose `signature.signed-pdf` owned by the request, later revisions as new versions of that file (record storage; retention in whole years up to the source's lock date, at least one). **Signing needs ClamAV for now** (the lead, T6): the store goes through the upload pipeline, which scans the file, so without clamd it is refused (`SCAN_UNAVAILABLE`) and the slot ends FAILED `STORAGE` after its tries. The dev VM and on-prem installs run ClamAV; `pnpm dev --core` cannot sign. When the lanes merge, the lead moves this store to the book lane's generated-files path (ADR-0029 amendment of E01), which stores system-made files without the scan (done at phase close, E10 T3 C12: no ClamAV needed now);
   - in one transaction: the stored version's SHA-256 must be the output's, the bytes validated (else `STORAGE`, tried again; the stored version is an orphan, PR #404 review); the slot SIGNED with its evidence hash chained (below), the head moved on, DSS's result kept as a `signature_check`, `signature.applied` audited, `DocumentSigned` published; on the last slot the request COMPLETE, `signature.request.completed` audited, `SignatureRequestCompleted` published and the secretaries told (`SIGNATURE_COMPLETED`).
   - **The evidence chain** (T4): at authorisation the slot stores ADR-0051's evidence (the factors and their times, the step-up's time and age, the session hash, the client, the head signed, the certificate) and the SHA-256 of its canonical JSON (keys sorted). At SIGNED, in revision order, the hash becomes SHA-256(canonical evidence + the previous revision's hash) and `previous_evidence_sha256` is set: the order is the revisions', which the lock fixes, not the authorisations' (`SignatureApplyIT` recomputes it).
3. **Retry and idempotency:**
   - 3 tries on the platform's backoff (`Jobs.tenantTaskCounting`: exponential from 10 s; T4 kept it rather than the planned 1, 5 and 15 minutes), then FAILED with a code (`SOURCE_CHANGED`, `PDFA_BROKEN`, `SIGNING_ERROR`, `STORAGE`, `NOT_OPEN`), audited `signature.failed`. A final failure (`SOURCE_CHANGED`, a credential that changed, a broken prefix, a veraPDF failure, a bad verdict) fails at once.
   - A run that finds the slot not APPLYING does nothing; the same task run twice at once writes one revision (the lock).
   - An object stored before the transaction (a request closed, or the head moved, meanwhile) is an orphan in the locked bucket. It is logged, never referenced and never deleted (as the record job); a closed request fails the slot `NOT_OPEN`, a moved head throws back for a retry.
   - A failure anywhere in a try (the lock's connection, the first reads, a step) is thrown back for a retry; on the last try it fails the slot (`SIGNING_ERROR` unless a step named its code), best effort (PR #404 review: a failure before the steps used to leave the slot APPLYING for good). A slot that still stays APPLYING (its failure could not be recorded either) is failed by the `signature-stale` sweep: every 15 minutes, per active tenant, a slot APPLYING an hour after its authorisation whose request's lock is free is FAILED `SIGNING_ERROR`, audited `signature.failed` with `stale`; the signer may sign again.
   - The temp file is deleted in `finally`. The `software` provider zeroes the decrypted PKCS#8 bytes after the one signature; the parsed `PrivateKey` cannot be wiped (the JCA keeps its own copy) and stays on the heap until the garbage collector takes it.

### 1.4 Validation and the status shown
- **DSS `PDFDocumentValidator`:**
  - a `CommonCertificateVerifier` with the tenant's anchors (including retired ones) as the trusted source;
  - no data loaders, no AIA, CRL or OCSP;
  - our policy, `OfflineValidationPolicy`: DSS's own default policy as DSS ships it, with levels changed in code (T1): the revocation checks of the signing, CA and timestamping certificates lowered from FAIL to WARN, and `UndefinedChanges`, `AnnotationChanges` and `PdfVisualDifference` raised from WARN (or absent) to FAIL, so a revision that changes or covers a signed page fails. No copied policy file, so DSS stays unmodified and an upgrade brings its new defaults.
- **The status per signature:**
  - **VALID:** intact, the whole revision covered, no unallowed changes after it, the chain reaches a `CUSTOMER` anchor, and the certificate was valid at the claimed time;
  - **VALID_TEST:** the same, but the anchor is `TEST`;
  - **CHANGED:** not intact, or modified after signing (tampering): DSS's sub-indication HASH_FAILURE, SIG_CRYPTO_FAILURE, FORMAT_FAILURE, SIG_CONSTRAINTS_FAILURE or NO_SIGNING_CERTIFICATE_FOUND (a swapped certificate), or an expected signature (by field name) that the file no longer has;
  - **UNTRUSTED:** the chain does not reach an anchor (NO_CERTIFICATE_CHAIN_FOUND, with or without POE);
  - **CANNOT_CHECK:** anything else, for example a revoked, expired or not yet valid certificate, or a crypto constraint.
- **B-B and the certificate's expiry** (found in T1): with no timestamp, DSS judges a B-B signature at the time of validation, not at the claimed time. Once the signer's certificate has expired (2 years for the test certificates), the signature reads INDETERMINATE (OUT_OF_BOUNDS_NO_POE), so CANNOT_CHECK, unless the file was extended to B-T before. The CA work's `extend` job must run before the first certificates expire.
- The mapping (`SignatureStatusMapping`) is pure and mutation-tested in the nightly run.
- DSS's indication, sub-indication and full report hash are kept for auditors. Revocation is shown as "Not checked: no certificate authority is connected".

### 1.5 The plug-in slot (published by `signature`)
```kotlin
interface SignerCredentials {                 // one bean, chosen by memo.signing.provider
    val provider: SigningProvider             // NONE | TEST (T2; the status endpoint's `provider`)
    val enabled: Boolean get() = provider != SigningProvider.NONE
    fun credentialFor(userId: UUID): SignerCredential?   // inside a tenant transaction
}
interface SignerCredential {
    val id: UUID; val chain: List<X509Certificate>; val test: Boolean
    val algorithm: SigningAlgorithm                      // RSASSA_PSS_SHA256 (T1); ECDSA joins with the CA work if a client's CA issues EC keys
    fun sign(toBeSigned: ByteArray): ByteArray           // the key never leaves the provider; no DSS types in the slot
}
```
- **T1 placed** `SignerCredential`, `SigningAlgorithm`, `SignatureStatus` and `AnchorKind` in the module's API package (`com.memo.signature`); the signing core (`PadesSigner`, `PadesValidator`, `OfflineValidationPolicy`, `SignatureStatusMapping`) is in `signature.internal`, and `TestPki` in `signature.testpki`. `SignerCredentials` comes in T2.
- **`NoCredentials`** is the default: `enabled = false`.
- **`SoftwareCredentials`:** start-up refuses it under the `prod` profile or without `memo.demo.seed`. Any value of `memo.signing.provider` other than `none` or `software` stops the start too (T2: `SigningProviderChoice`, `SigningProviderConfiguration`). A credential's key is read and unwrapped inside `sign` only, which must run in a transaction of the credential's tenant.
- `TestPki` (in `signature.testpki`) is the generator. **T2:** the demo module reaches it through the published facade `SigningSeeding` (as the other modules' `*Seeding` facades, which only `com.memo.demo` may use), not through a named interface. Only `SigningSeeding` reaches `TestPki`, `CredentialImport` and `TrustAnchors.add`/`retire` (ArchUnit, `SignatureArchTest`).
- **`SigningSeeding.ensureTestSigners`** (T2) fills gaps only: when every demo signer holds an ACTIVE credential chaining to an active anchor and valid for 30 more days, it does nothing. Otherwise one `TestPki` run issues a new root, issuing CA and a certificate for **every** demo signer, retires the earlier TEST anchors (validation still trusts them) and imports the new credentials (retiring the earlier ones). The demo keeps one test root to trust in a reader.
- **The demo signers** (T2): `board.member@` (BRC chair), `director@` (MCC chair), `head.credit@` (MCC vice-chair) and `secretary@` (both committees' secretary). BRC has no vice-chair. `director@` chairs the MCC, so it does get a certificate (the test plan first named it as the "no certificate" case); everyone else, for example `head.finance@`, has none. The seeder runs at start-up only when `memo.demo.seed` is on and signing is on (`MEMO_SIGNING_PROVIDER=software`, which `scripts/dev.mjs` now sets for local dev).
- **The demo's signed documents** (T4): at start-up `DemoSigningSeeder` also signs, as `secretary@`, the MCC held meeting's current minutes record (the chair, `director@`, still waiting) and its Meghna Foods extract, as its issuer. The plan named a BRC extract, but the demo makes none (the BRC minutes are circulated, not approved), so the extract is the MCC's. Each signature is authorised by the seeder (no session, so the evidence records no factors and no step-up) and applied at once; a document already signed, or not made yet, is left for the next start.

## 2. Modules and events
- **`signature`** (new code in the existing stub):
  - owns the credentials, anchors, requests, signatures, checks, the jobs, the `signature.signed-pdf` purpose and the API;
  - publishes `SignerCredentials`, `SignatureRequests` (open, supersede, find by subject) and the SPI `SignableDocuments`;
  - publishes the events `SignatureRequestOpened`, `DocumentSigned` and `SignatureRequestCompleted` (each with `tenantId`, ids only);
  - registers a `RecordFixitySource` for signed revisions with the memo module's weekly run, and a `NotificationContextSource` (ADR-0074).
- **`minutes`** implements `SignableDocuments` for `MINUTES_RECORD` and `RESOLUTION_EXTRACT`:
  - `source(subject)`: the made file (`SignableFile`: file version, SHA-256, pages, size, lock-until; null while not made), whether it is `ready` (a record version: READY and the newest READY one), a label without titles ("Minutes record v1, BRC meeting 12", "Extract BRC/2026/003"), the committee, the meeting's date and name, and the link;
  - `slots(subject)`: the roles of the policy pinned on the meeting, each with its named signer or none (T3: a record's CHAIR is the approver of that version, the chair's confirmation or a correction's approver; an extract's ISSUER is its issuer, its CHAIR the chair, or the first vice-chair when the chair is recused from the item);
  - `access(subject)`: read and manage (§3) for the current actor;
  - `eligible(subject, role)`: who may take a slot of that role (T3 built it as a set, not a yes/no per actor: the notices and the views both need it). SECRETARY: the secretaries in office not recused (from any item for a record, from the item for an extract); CHAIR: the correction approver's rule (a record) or the slot's chair (an extract); ISSUER: the issuer. T4: each only among those who read the whole document (§1.2).
  - `readers(subject, candidates)` (T4): which of the candidates read the whole document now (the sign call and the view ask it for the caller); `nameable(subject)` (T4): whom a manager may name for an open slot (§1.2).
  - `SignableFile.compliant` (T4): whether the source passed veraPDF 2u when it was made.
  - It calls `SignatureRequests.open` when a record version or an extract becomes READY (in the same transaction as its READY update, only when `SignerCredentials.enabled` and the policy lists roles), and `supersede` on the newer record version.
  - The dependency runs minutes → signature only.
- **`forum`:** `MinutesPolicy.signing` (§4.4). No migration.
- **`notification`:** the kinds `signature.requested` (`SIGNATURE_REQUESTED`, with an email) (to each named signer, or to the committee's secretaries for an unnamed SECRETARY slot) and `signature.completed` (`SIGNATURE_COMPLETED`, to the secretaries able to sign; in-app only). Ids and codes only (`request`, `document` kind, `role`, `committee`, `date`, `organisation`, `link`); the second line, the meeting's name, is read at read time for a reader of the document or one of its signers. The actor is not told of their own step (a request opened by hand).

## 3. API sketch (`/api/v1`, Problem Details; mutating calls take `Idempotency-Key`; `If-Match` on request versions)

| Endpoint | Who | Answers |
|---|---|---|
| `GET /signatures/status` | any signed-in user | `{enabled, provider: NONE\|TEST, level: "PADES_B_B", anchors:[{id, subject, sha256, notAfter, kind, root}]}` (T2: the active anchors, oldest first, also when signing is off; `root` marks the self-signed one) |
| `GET /signatures/anchors/{id}/certificate` | any signed-in user | PEM (`application/x-pem-file`), `attachment` named `memo-root-<sha256 8>.cer` or `memo-issuing-ca-<…>.cer` (to trust the test root in Acrobat); retired anchors too; 404 for another tenant or an unknown id |
| `GET /signatures/requests?subjectKind&subjectId` | subject readers | Requests for the subject, newest first (history across record versions) |
| `GET /signatures/requests/{id}` | subject readers, the request's signers | `{id, version, state, level, subject{kind, id, label}, head{revision, sha256, pages, bytes}, slots[{id, role, signer{id, name}?, state, signedAt?, certificate{subject, issuer, serial, notAfter, sha256, test}?, status?}], mine{slotId?, canSign, reason?}, lastCheck{at, statuses}, openedAt, closedAt?, cancelReason?, supersededBy?}`. `cancelReason` only for those who read the document (PR #404 review: a signer who can no longer read it sees the request CANCELLED, not why) |
| `POST /signatures/requests/{id}/sign` `{slotId, expectedHeadSha256}` | the slot's eligible signer; step-up | 202 with the view. Errors: 401 `step-up-required`; 403 `NOT_A_SIGNER`, `CANNOT_READ`; 404; 409 `SIGNING_OFF`, `NO_CERTIFICATE`, `CERTIFICATE_NOT_VALID`, `NOT_OPEN`, `BUSY`, `ALREADY_SIGNED`, `ALREADY_SIGNER`, `HEAD_CHANGED`; 412 |
| `POST /signatures/requests/{id}/slots/{slotId}/signer` `{userId}` (T4) | subject managers | 200 with the view. Names the signer of an open slot, or names someone else for a waiting slot whose signer can no longer read the document (§1.2, T5). Errors: 404; 403 `NOT_A_MANAGER`; 409 `NOT_OPEN`, `SLOT_TAKEN`, `ALREADY_SIGNER`; 422 `userId` `NOT_ELIGIBLE` |
| `POST /signatures/requests/{id}/check` | subject readers | 202. 10 a minute per user (Bucket4j, `SIGNATURE_CHECK_PER_USER`; 429), counted before the read check; the `signature-check` job validates the head and keeps the result, which arrives as `lastCheck`. One job per request and head revision (instance `<request>:<revision>`, `scheduleIfNotExists`, PR #404 review): asks while one waits join it |
| `GET` (and `HEAD`) `/signatures/requests/{id}/document` | subject readers | The head revision streamed with ranges (ADR-0029), `inline` PDF, `signature.document.opened` once per session and revision |
| `POST /signatures/requests` `{subjectKind, subjectId}` | subject managers | 201. For a record or extract made before signing was switched on, or after a cancel. Errors: 404 (not a reader); 403 `NOT_A_MANAGER`; 409 `SIGNING_OFF`, `ALREADY_OPEN`, `NOTHING_TO_SIGN` (the policy lists no roles), `NOT_READY` (not made, or an earlier record version) |
| `POST /signatures/requests/{id}/cancel` `{reason 1–500}` | subject managers; `If-Match` | 200. Errors: 404; 403 `NOT_A_MANAGER`; 409 `NOT_OPEN`, `BUSY`; 412; 422 `reason` `LENGTH`. Audited with the reason's SHA-256 |
| `GET /me/signing-certificate` (T6) | self | The signer's own ACTIVE certificate through the slot (`SignerCredentials`): `{subject, issuer, serial, notBefore, notAfter, test, sha256}`, never the key. 404 when they have none or signing is off. Not audited (the user's own data). The sign dialog shows it |
| `GET /me/signatures?state=WAITING&cursor&limit` | self | My slots of open requests: `{requestId, slotId, role, subject{kind, id, label}, meetingId, openedAt}`; keyset on the slot's (`created_at`, `id`), oldest first. T3: the slots named for me only; an open SECRETARY slot is not listed (the notice and the request view offer it) |

**Who is who** (the `minutes` SPI answers):
- **Subject readers:**
  - for a record: those who may read the minutes' record itself, that is, an empty redaction set (ADR-0066);
  - for an extract: its readers.
- **Subject managers:** the committee's secretaries not recused from any minuted item (an extract: from its item), and `forums.manage`.
- **A reader with a redaction set:** 404 on the request, its document and its check. The record's versions (`GET /meetings/{id}/minutes/records`) gain `fullRecordSigned: true|false` for every reader (T3): the only thing a redacted reader learns of the signatures. T5 adds the record version's `id` (additive) to each, the requests' `subjectId`, so the minutes page can find a version's requests.

## 4. Authorisation, audit, data

### 4.1 Authorisation matrix (`p5-e06-signatures.yaml`)
Roles across: Chair (the confirmer), Vice-chair, Secretary, **recused Secretary**, Member, **recused Member**, Reader with `forum.read`, `forums.manage`, other committee's secretary, other tenant.

| Endpoint | Allowed | Refused |
|---|---|---|
| status, anchor certificate | all signed-in | 401 anonymous |
| request view, document, check | Chair, Vice-chair, Secretary, unrecused Member, `forums.manage`, `forum.read` reader of the record | recused Secretary or Member and other committee's secretary 404; other tenant 404 |
| sign | the named signer, or a slot's eligible secretary, who reads the whole document now | everyone else 403 (404 if neither a reader nor a slot holder); a named signer who no longer reads it 403 `CANNOT_READ` |
| name a signer (T4) | unrecused Secretary, `forums.manage` | as open and cancel |
| open, cancel | unrecused Secretary, `forums.manage` | Chair 403, Member 403, recused Secretary 404 |
| `/me/signatures`, `/me/signing-certificate` (T6) | self only | another person's slots or certificate are never given |

### 4.2 Audit events (ids, hashes and codes only; never titles)

| Group | Events |
|---|---|
| Credentials and anchors | `signature.credential.imported` / `.retired`, `signature.anchor.added` / `.retired` |
| Requests | `signature.request.opened` / `.superseded` / `.cancelled` (reason SHA-256) / `.completed` |
| Signing | `signature.slot.named` (slot, role, signer; T4), `signature.sign.authorised` (evidence hash, step-up age, certificate SHA-256), `signature.applied` (revision, output SHA-256), `signature.failed` (code) |
| Checks and reads | `signature.checked` (statuses), `signature.document.opened`, `signature.fixity.verified` / `.mismatch` |

### 4.3 Tables (`db/migration/signature/V1__signatures.sql`, expand only)
- **The tables:** `signature_trust_anchor`, `signature_credential`, `signature_request`, `signature`, `signature_check`. Each:
  - has `tenant_id` first in its primary key and indexes;
  - has RLS **ENABLED and FORCED** with the usual `(select nullif(current_setting('app.tenant_id', true), '')::uuid)` policy;
  - has DELETE and TRUNCATE revoked from the app role.
- **Guards (as built in T2):**
  - `signature_check` is insert-only;
  - UPDATE is granted per column: anchors and credentials only `state`, `retired_at`, `version`; requests only their state, head, closing and `superseded_by`; slots only what signing moves (not request, ordinal, role or creation);
  - `signature_retirable_guard` on anchors and credentials: nothing but the retirement changes, ACTIVE → RETIRED once, version +1;
  - `signature_request_guard`: subject, source, level, pages, lock date and opening never change; only an OPEN request changes; the head changes only with a new revision, exactly one forward; version +1;
  - `signature_guard`: request, ordinal, role and creation never change; `signer_id`, once set, is never cleared and changes only while the slot stays WAITING (re-naming, T5); the moves are WAITING → WAITING (named), APPLYING or VOID; APPLYING → APPLYING (tried again), SIGNED or FAILED; FAILED → APPLYING or VOID; SIGNED and VOID never change; version +1;
  - checks: FAILED ⇔ an error code; APPLYING, SIGNED and FAILED carry the signer, credential, certificate hash, claimed time and evidence; SIGNED ⇔ revision, field name, output file and hash; a request's head at revision 0 is its source; OPEN ⇔ no `closed_at`; CANCELLED ⇔ a reason.
- **Columns T3 and T4 get from T2:** the request keeps `source_file_id`, `pages`, `lock_until` (the source's lock date, for the signed revision), `head_file_id`, `head_size_bytes`, `opened_by`/`closed_by` (null for the system), `cancel_reason` and `superseded_by`; the slot keeps `error`, `previous_evidence_sha256`, `file_id`; the check keeps `revision`, `head_sha256`, `results` (a JSON array: slot, field, status, indication, sub-indication) and `document_timestamps`. A later task adds columns in a `V2` (expand only) if it needs more.
- **Indexes:**
  - `signature_request (tenant_id, subject_kind, subject_id, opened_at)`, plus a unique partial index where the state is OPEN or COMPLETE;
  - `signature (tenant_id, request_id, ordinal)` unique, and `(tenant_id, request_id, signer_id) WHERE signer_id IS NOT NULL` unique (one slot per person);
  - `signature (tenant_id, signer_id, created_at, id) WHERE state = 'WAITING'` for `/me/signatures` (keyset on the slot's creation, which is the request's opening);
  - `signature_credential (tenant_id, user_id) WHERE state = 'ACTIVE'` unique;
  - `signature_trust_anchor (tenant_id, sha256)` unique;
  - every foreign key indexed.
- **Rollout:** no existing table changes. Old app versions ignore the new tables. `MinutesPolicy.signing` lives in the existing `minutes` JSON, and null reads as the defaults.
- **Lanes:** the folder is the module's own, so no other lane collides on `V1`.

### 4.4 Committee type policy
- `MinutesPolicy.signing = { minutes: [CHAIR, SECRETARY], extracts: [ISSUER] }`.
- **Checks:** values from the role sets, no duplicates; `minutes` takes CHAIR and SECRETARY, `extracts` takes ISSUER and CHAIR.
- Shown in the changes view and pinned with the type version, as the rest of the policy (maker-checker).

## 5. Performance budget and jobs

| What | Budget (p95, seeded volumes) | How |
|---|---|---|
| `GET` request view, `/signatures/status` | 150 ms | 3 indexed reads; status cached in Caffeine per tenant (anchors change rarely; ADR-0020 eviction) |
| `POST …/sign` | 300 ms | Checks and one insert; the job does the work |
| `signature-apply`, 40-page record (~2 MB) | 5 s | Head streamed to a temp file; PDFBox file-backed (`PdfMemoryUsageSetting.fileOnly()` on DSS's PDFBox factory, and DSS's output in temp files through `TempFileResourcesHandlerBuilder`; T1). T1 measured a 40-page generated record (27 KB): signing about 0.1 s, validation about 0.05 s; T4 measured a 2.2 MB, 40-page record (32 pages of text and 8 scanned pages of noise) end to end in about 2.0 s on the dev machine (`SigningTimingIT`) |
| `signature-apply`, 500-page record | 30 s | `SigningTimingIT` in the weekly `load` workflow (`SIGNING_TIMING`): too slow for every PR |
| `signature-check` | 5 s per 40 pages | Bounded executor shared with veraPDF's pool |
| Document read | first byte 500 ms | ADR-0029 streaming |
| `/me/signatures` | 150 ms at 10,000 slots | Partial index `signature_waiting_idx` (the plan checked). T4: p95 69 ms, and the request view 71 ms, with 10,000 slots in the tenant (`SigningTimingIT`, in the normal suite) |

**Measured at the close (E10 T2; weekly `load.yml` run 50991480266, `signing-timing`, a hosted runner; `epic-10-close-out/log/T02.md`):** the request view **p95 13 ms** and `/me/signatures` **7 ms** with 10,000 slots (budget 150 ms); `signature-apply` of a **500-page** record **1.8 s** (budget 30 s) and of a 2.2 MB, **40-page** record **0.56 s** (budget 5 s). All met.

- **Jobs:** `signature-check` is a db-scheduler one-time task; `signature-apply` a step task (since the PR #404 review: a busy try reschedules itself, a dead execution is revived); `signature-stale` sweeps slots left APPLYING (§1.3). The payload carries `tenantId` and ids. T4: `signature-apply` runs outside a transaction under the request's advisory lock (§1.3), with its reads and its end each in a tenant transaction; `signature-check` reads in one, downloads and validates outside, and keeps the result in another.
- **Fixity:** signed revisions join the weekly run through `RecordFixitySource`.
- **Volume:** a board signs a few hundred documents a year, so the tables stay small.

## 6. UX (built directly, small, inside the existing pages; English and Arabic; 44 px targets on the meeting pages)

The status endpoint drives every surface: **when signing is off, none of this appears.** The authenticated approval stamps stay as they are.

- **S1 — The chair signs the minutes:**
  1. The notification "Minutes of <committee> are ready for your signature" opens the minutes page (APPROVED).
  2. The new **Signatures** card under the record shows one row per slot: role, name, then "Signed 12 Dec 2026, 14:05" (the claimed time), "Waiting", "Signing…" or "Signing failed".
  3. A test install shows a line: "Signed with test certificates. Not valid outside this demo."
  4. **Sign the minutes** opens a dialog: "You are signing version 1 of the minutes record (24 pages, fingerprint 3fa9 c21b).", then how signing works and, on a test install, the test line. It has a link **Read the record** (it closes the dialog and opens the document viewer) and the buttons **Sign** and **Cancel**. T6 (the lead's decision on T5's question): the dialog shows **Your signing certificate** (subject, issuer, valid until, the start of its fingerprint, and "Test certificate" for a test one) from `GET /me/signing-certificate`; nothing when the signer has none (the card already says why they cannot sign).
  5. Then the step-up dialog if needed, the row turns to "Signing…" (the view is polled every 2 s for up to 60 s), then "Signed".
  6. **Errors:** "You have no signing certificate. Ask your administrator." The document changed: "The record has changed since you opened it. Read it again." A failure: **Try again**.
- **S2 — The secretary:** signs the same way. They also get **Request signatures** (shown when a READY record or extract has no request), and **Cancel signatures** with a reason (a confirmation dialog). An unnamed WAITING slot offers **Name a signer**; a named WAITING slot offers **Change signer** (the server answers `SLOT_TAKEN` while the named signer can still read, design §1.2). The picker lists the committee's members in office (officers only for an extract); the server decides who is eligible (422 `NOT_ELIGIBLE`).
- **S3 — Signature details** (a sheet from a row, or from "Details" on the card):
  - per signature: signer, role, claimed time, the certificate's subject, issuer chain and short fingerprint, the level "PAdES B-B (no timestamp)", revocation "Not checked", and the status in words (VALID_TEST: "Valid, test certificate"; CHANGED: "The document was changed after this signature");
  - **Check signatures**, which shows "Checked just now";
  - **Open the signed PDF** in the existing doc viewer (an extract opens with the viewer's own `extract` use, "Back to the resolution"), and **Download the signed PDF** (a plain download link to `…/document`);
  - "How to check in Adobe Acrobat", a short help text with **Download the test root** when the anchor is TEST.
- **S4 — Extracts:** on the resolution page, each extract row gains its signature state ("Signed by the secretary", "Waiting for your signature") and **Sign**. Details open the S3 sheet.
- **S5 — A reader with a redacted copy** sees under the copy: "The full record is signed. Your copy leaves out items you may not read and is not signed."
- **S6 — The committee type's Minutes tab** gains a **Signatures** fieldset:
  - "Who signs the minutes": Chair, Secretary;
  - "Who signs resolution extracts": The secretary who issues it, Chair;
  - when signing is off: "Signing is switched off on this installation."
