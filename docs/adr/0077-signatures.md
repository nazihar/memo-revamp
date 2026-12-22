---
status: accepted
date: 2026-12-20
deciders: Claude (agent) under the delegated gate (Phase 5 Q1); product owner aradnazihar (CA and TSA deferred, 2026-12-20); accepted at the close of E06 (T6), as built below
---

# 0077 — Digital signatures: PAdES B-B with embedded EU DSS, one certificate slot, test certificates only, off until a CA is connected

## Context and problem statement
`AGENTS.md §2` locks EU DSS and PAdES for signatures. Phase 5's exit criteria ask for a signed resolution, and for signed PDFs that validate in DSS and in common readers (overview §5). On 2026-12-20 the owner deferred the certificate authority (CA) and the timestamp service (TSA) to a later phase, probably Phase 7, when the first client is known (overview §9 A2). That client probably runs Microsoft AD CS.

Today's approvals are authenticated approvals (ADR-0051). Minutes are kept as a PDF/A-2u record (ADR-0066), and resolution extracts as certified PDF/A files. The workflow schema has a `sign` step that is refused at publish. Research: `phase-5-board-governance/epic-06-signatures/research.md`.

## Decision drivers
- Fewer moving parts on-prem (`AGENTS.md §7`).
- The record is sacred: signing must never change the approved record (`AGENTS.md §3.3`).
- No real-world signatures without a real CA (overview risk R4). A client's CA must plug in without new signing code.
- Signatures made now can be extended later, without signing again.
- Licences: LGPL-2.1, unmodified, in-process.

## Considered options
- **A. Where DSS runs:**
  - A1, an embedded library (chosen);
  - A2, an internal REST service built from DSS's modules.
- **B. Level now:**
  - B1, PAdES-BASELINE-B (chosen);
  - B2, B-T with an in-app test TSA.
- **C. Who is configured to sign:**
  - C1, a `signing` part of the committee type's minutes policy (chosen);
  - C2, the workflow `sign` step, as the overview suggested.
- **D. Where keys come from:**
  - D1, one plug-in slot, filled in Phase 5 by software-held keys imported from script-made test certificates (chosen);
  - D2, an in-app test CA that issues on demand.

## Decision outcome

### What is signed
- **The approved minutes' record:** each READY `minutes_record` version (ADR-0066).
- **Each resolution extract:** each READY `minutes_extract`.
- The source file is never changed. Each signature makes a **new signed revision**, an incremental update over the previous one, stored as a new object-locked file of purpose `signature.signed-pdf`. Its lock lasts as long as the source's.
- The record and extract tables, their hashes and fixity are untouched. The first signed revision begins with the record's exact bytes.
- Redacted copies (`minutes.approved-copy`) are not signed. Their readers are told that the full record is signed.
- Memo records are not signed in Phase 5.

### How
- **Signing:** DSS 6.5.2 embedded in the `signature` module (`dss-pades-pdfbox`, `dss-cms-object`, `dss-validation`, `dss-policy-jaxb`), on PDFBox 3.0.8 and Bouncy Castle 1.87.
  - Level `PAdES_BASELINE_B`, SHA-256, RSASSA-PSS (MGF1 SHA-256, 32-byte salt). ECDSA joins with the CA work if a client's CA issues EC keys (amended in T1).
  - An **invisible approval signature** (no appearance, no DocMDP certification), so the PDF/A-2u conformance holds (checked by veraPDF).
  - The claimed signing time is the moment the signer authorised it.
  - The signature dictionary names the signer and their role ("Signed as Chair"), never an item's title or text.
  - The field is new and invisible. DSS names it (PDFBox's next free name, `Signature1`, `Signature2`…), and the app keeps that name per signature (T1: DSS signs into a named field only when the field already exists).
- **Order:** the signers of one document sign in any order, one revision each. The job serialises them per request (as built: a PostgreSQL advisory lock, not the row lock first planned; see "As built").
- **Validation:**
  - DSS validates offline. No AIA, CRL or OCSP fetching; the trust anchors are the tenant's.
  - Our validation policy is DSS's default policy as DSS ships it, with levels changed in code (`OfflineValidationPolicy`; amended in T1, which first planned a copied `validation-policy.xml`: a modified copy of an LGPL file is avoided, and a DSS upgrade brings its new defaults):
    - the revocation checks lowered to a warning while no CA exists;
    - changes after signing that are not signatures, timestamps or validation data, annotations added after signing, and visual differences on a signed page raised to FAIL, so they read CHANGED (DSS's default only warns).
  - Without a timestamp, DSS judges a B-B signature at the time of validation: once the signer's certificate has expired, it reads "cannot check" unless the file was extended before (found in T1).
  - The result is stored at signing and on every "Check" (design §1.4).

### Who signs (C1)
- The committee type's `MinutesPolicy.signing` (in the existing `minutes` JSON, so no migration and null reads as the defaults):
  - `minutes`: roles from {CHAIR, SECRETARY}, default both;
  - `extracts`: roles from {ISSUER, CHAIR}, default ISSUER.
  - An empty list means not signed.
- **CHAIR on minutes** is the person who confirmed the approval being recorded: the chair's confirmation, or the correction's approver. Nobody signs on their behalf (ADR-0066).
- **SECRETARY** is any committee secretary who is not recused from any minuted item.
- **ISSUER** is the secretary who issued the extract.
- **CHAIR on an extract** is the chair in office, or the vice-chair when the chair is recused from the item.
- One person fills at most one slot per document.
- **The workflow `sign` step stays refused at publish.** Minutes and extracts are not workflow subjects (ADR-0066 A1). Signing memo records waits for the CA work, which may open it. The validator's message stops naming Phase 5.

### Certificates and keys (D1)
- **The plug-in slot:** `SignerCredentials`, a published interface of the `signature` module. It answers a signer's credential: the certificate chain and a `sign(toBeSigned)` that never exposes the key.
- **Two providers in Phase 5, chosen per install with `memo.signing.provider`:**
  - **`none`** is the default. Signing is off: no requests are opened, the sign endpoints answer 409 `SIGNING_OFF`, the screens show nothing, and minutes and extracts keep their authenticated approval (ADR-0051).
  - **`software`** uses keys imported into `signature_credential`. Each PKCS#8 key is wrapped by the KEK of ADR-0028's `KeyProvider`, with associated data `memo/signing-key/v1/<tenantId>/<credentialId>`.
    - Phase 5 imports only test certificates. The import is reachable only from the demo seeder and from tests.
    - **Start-up fails closed** when `software` is set without `memo.demo.seed` (dev) or under the `prod` profile.
- **Test certificates** come from one generator, `TestPki` (Bouncy Castle). It is the "script": run by the demo seeder on dev and by tests in-process, so no key is ever committed. It makes:
  - a test root ("memo Test Root CA — NOT FOR PRODUCTION", RSA 4096, 20 years);
  - an issuing CA (RSA 3072, 10 years, path length 0);
  - one certificate per demo signer, mirroring a duplicated AD CS "User Signature Only" template:
    - RSA 3072;
    - 2 years;
    - key usage nonRepudiation + digitalSignature, critical;
    - EKU Microsoft Document Signing, Adobe Authentic Documents and RFC 9336 documentSigning;
    - SAN with the user's email and a UPN;
    - a test certificate-policy OID under 2.999;
    - the AD CS template-information extension.
- **The CA keys are thrown away** once the certificates are made, so no CA runs in the app. The root and the issuing CA become the tenant's `TEST` trust anchors. Every signature that chains to a test anchor is shown as "Test certificate".
- **A credential belongs to one user.** The import checks that the certificate's SAN email is the user's. At signing, the certificate must be valid now, carry nonRepudiation and chain to a tenant anchor.

### Step-up and evidence
- Signing always needs a fresh step-up within the approval window (`security.stepup.approval.minutes`, ADR-0036). No setting turns it off.
- The authorisation writes ADR-0051's evidence fields: authentication context, client, the head revision's SHA-256 and the certificate's fingerprint. They are hash-chained per request and audited.

### Later (the CA work)
- A provider for the client's CA fills the same slot: keys in KMS or HSM (Phase 7), PKCS#11, or a remote signing service.
- An `extend` job takes completed signatures to B-T, B-LT or B-LTA with `SignedDocumentExtender`, adding a new revision without signing again. This must happen before the certificates expire, and before 2029 for the algorithms.
- Once a TSA exists, new signatures are made at B-T or higher directly.
- The `level` column records each document's level.

### As built (E06, 2026-12-20)
The decision stands. What the build settled or changed (details in E06's `design.md` and the task logs):
- **Build:** DSS 6.5.2 through `dss-bom` as a platform, with a component metadata rule that keeps only the BOM's own DSS constraints (its parent's management would otherwise have moved Mockito, veraPDF, SLF4J and others). Bouncy Castle 1.87 (`bcprov`, `bcpkix`, `bcutil`) for the whole app; commons-lang3 3.22.0. One JAXB (4.0.x), PDFBox 3.0.8. About +6 MiB in the boot jar; nothing of DSS runs at start.
- **Validation policy:** no copied `validation-policy.xml` (T1): `OfflineValidationPolicy` loads DSS's shipped default and changes levels in code, as "Validation" above says.
- **Field names:** DSS signs into a named field only when it exists, so each signature gets PDFBox's next free name (`Signature1`, `Signature2`…), which the slot keeps and validation expects; a missing expected field reads CHANGED.
- **Tables:** `signature_trust_anchor`, `signature_credential`, `signature_request`, `signature`, `signature_check` (the module prefix `RlsMetaTest` requires; first planned as `signing_*`), in the module's own migration folder, RLS forced, guard triggers for every state move.
- **Who signs (the lead, T3 and T5):** a signer must be able to read the exact document they sign, checked again at sign time. A chair recused from any minuted item cannot sign the full record, so the CHAIR slot goes to the first vice-chair who reads it; with nobody eligible the slot opens unnamed and a secretary names someone; a secretary may re-name a waiting slot whose signer can no longer read the document (audited `signature.slot.named` with both signers). A signed slot never changes.
- **The job:** `signature-apply` runs outside a transaction (the upload must not hold one) under a PostgreSQL session advisory lock per request; the evidence hash is chained at SIGNED in revision order; three tries on the platform's backoff (exponential from 10 s), then FAILED with `SOURCE_CHANGED`, `PDFA_BROKEN` (only when the source itself passed veraPDF), `SIGNING_ERROR`, `STORAGE` or `NOT_OPEN`; the signer's **Try again** is a fresh authorisation.
- **Signing needs ClamAV for now** (the lead, T6): the signed revision is stored through the upload pipeline, which scans it, so without clamd it fails `STORAGE`. The dev VM and on-prem run ClamAV; `pnpm dev --core` cannot sign. When the lanes merge, `signature-apply` moves to the generated-files path (ADR-0029 amendment of E01) that stores system-made files without the scan.
- **As built at phase close (E10 T3, C12, 2026-12-22):** `signature-apply` stores through `GeneratedFiles` (`store` for revision 1, the new `storeVersion` for later ones); `signature.signed-pdf` is a generated purpose (record storage kept, so the Object Lock retention is unchanged). Signing no longer needs ClamAV. The architecture test lets the `book` and `signature` modules alone call `GeneratedFiles`.
- **Demo:** `TestPki` is reached only through the `SigningSeeding` facade (`com.memo.demo` and tests); filling a gap re-issues every demo signer under one new root and retires the earlier test anchors (validation still trusts them). `director@` (the MCC chair) has a certificate. The seeder signs the MCC minutes record and its Meghna Foods extract as `secretary@` (no BRC extract exists in the demo).
- **API additions:** `POST …/slots/{slotId}/signer` (name or re-name a signer); the record version's `id` on `MinutesRecordResponse` (the requests' subject); `GET /me/signing-certificate`, the signer's own active certificate (subject, issuer, serial, validity, test, fingerprint; never the key; 404 when none or signing is off; not audited), shown in the sign dialog.
- **The workflow `sign` step** stays refused with "Signing steps are not available yet".
- **Measured:** a 2.2 MB, 40-page record signed end to end in about 2 s (budget 5 s); the request view and `/me/signatures` p95 about 70 ms at 10,000 slots (budget 150 ms); the 500-page case runs in the weekly `load` workflow.
- **The reader check** (Acrobat and Edge, with and without the test root trusted) is recorded in E06's `log/T06.md`; what a machine here could not show is carried to the owner's E10 walkthrough.

### Consequences
- Good: signing works end to end on dev and in CI with readers' checks, while real installs stay unchanged until a CA exists (risk R4).
- Good: the record and its fixity are untouched. Signed revisions are separate, locked and append-only, and every earlier revision stays readable.
- Good: no new service. A client's CA needs only a new slot provider.
- Bad: about 15 new jars (all LGPL-2.1, Apache, MIT or EDL). Bouncy Castle moves to 1.87 for the whole app.
- Bad: B-B has no trusted time. The claimed signing time is the server's clock, so the panel and the runbook say so plainly.
- Bad: keys are held in software and used server-side on the signer's step-up. Compromising the server would compromise the keys, which is acceptable for test certificates only (threat model).
- Neutral: readers show a private root as "unknown" until it is trusted. The panel in the app is the main check.

### Confirmation
- `PadesSigningIT`: sign, validate, tamper and extend (B-T with the test PKI; B-T, B-LT and B-LTA in a row with an in-test CA that issues a CRL), on DSS with the test PKI.
- veraPDF 2u on signed revisions.
- `SignatureApplyIT`: concurrency and idempotency.
- Authorisation matrix `p5-e06-signatures.yaml`; the recusal leak suite over the new surfaces.
- A start-up test that `software` is refused under `prod`.
- `SignatureRequestsIT`, `SignatureReadingIT`, `SignatureConcurrencyIT`, `SignatureRlsIT`, `SignatureCrossTenantIT`, `SignatureLeakIT`, `SoftwareCredentialsIT`, `SignatureStatusIT`, `OfflineValidationIT` (no network call), `SigningTimingIT`, `SignatureArchTest`; the web's `signatures.test.tsx` and the e2e `sign-minutes.spec.ts`.
- A recorded check in Adobe Acrobat Reader and Edge (E06 `log/T06.md`; what remains is in the owner's E10 walkthrough).

## Pros and cons of the options
- **A1** + one process, keys never leave it, nothing to install; − jars on the app classpath. **A2** + isolation; − a new service per install, two round trips, matching parameters; the parsing risk it isolates is low because only our own PDFs are parsed.
- **B1** + no new service, the extension path stays open; − no trusted time. **B2** + proves the extension now; − a TSA inside the app is the deferred work in disguise. The extension is proven in a test with an in-test TSA instead.
- **C1** + fits minutes' fixed path; no migration; − not the workflow builder. **C2** + one place for all steps; − minutes and extracts are not workflow subjects; it would rebuild ADR-0066.
- **D1** + one generator for dev and tests, no CA in the app, no key in git; − new demo signers need a new test PKI (a new root, the old one kept as an anchor). **D2** + any user can get a certificate; − a CA in the product, which the owner deferred.

## More information
- Research §1–§6 (sources accessed 2026-12-20).
- Related: ADR-0028 (key provider), ADR-0036 (step-up), ADR-0051 (authenticated approvals), ADR-0053 (PDF/A records), ADR-0062 (recusal), ADR-0066 (minutes record and extracts).
- Amended by this ADR: ADR-0028, ADR-0051, ADR-0066 (dated sections, accepted with it).
- Runbook: `docs/runbooks/signatures.md`.
- `AGENTS.md §2`'s signatures row now says the CA is decided when the CA work starts and may be the client's own (the lead, with the plan).
