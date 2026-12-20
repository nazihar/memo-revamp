# E06 plan — notes (2026-12-20)

The plan was written by the planner session for the **signatures** lane (`phase5/signatures`). The files are `research.md`, `design.md`, `threat-model.md`, `tasks.md` and `test-plan.md`, plus ADR-0077 (proposed) and dated amendments to ADR-0028, ADR-0051 and ADR-0066.

## What was decided (under the delegated gate)
- **DSS 6.5.2 is embedded** in the `signature` module, not run as a service (research §2). It is LGPL-2.1 and manages PDFBox 3.0.8, the build's own version.
  - **Bouncy Castle moves to 1.87 app-wide** (DSS's managed version, a new `bcpkix`).
  - JAXB 3 against the build's 4.0.9 is checked in T1.
- **PAdES B-B, RSASSA-PSS with SHA-256, 3072-bit test keys.** DSS's default policy retires PKCS#1 v1.5 from 2029 (research §3).
  - Signatures are invisible approval signatures, so PDF/A-2u holds.
  - The extension to B-T is proven in a test with an in-test TSA, without signing again.
- **Signing never changes the record.** Each signature is a new locked revision (`signature.signed-pdf`). Redacted copies are not signed.
- **The signers are set in `MinutesPolicy.signing`** (no migration). Defaults: chair (the confirmer) and a secretary on minutes, the issuing secretary on extracts.
- **The workflow `sign` step stays refused** (Q1).
- **The certificate slot is `SignerCredentials`.** `none` is the default (signing off); `software` is for dev and tests only and fails closed under `prod`.
  - Test certificates come from one in-code generator (`TestPki`): no CA keys kept, no keys in git (Q3).
- **Validation runs offline** against the tenant's anchors, with our own policy that lowers the revocation checks while no CA exists. The app shows five statuses (design §1.4).
- **Six tasks:** T1 L, T2 L, T3 L, T4 L, T5 L, T6 M. Backend first; one PR for the lane.

## Open questions for the lead (each with a recommendation)

**Q1 — The workflow `sign` step.**
- Options:
  - (a) keep it refused at publish, reworded to "not available yet";
  - (b) open it for memos, signing the memo's final record;
  - (c) open it for minutes too, by moving minutes onto the workflow engine.
- **Recommendation: (a).**
  - The overview's scope is minutes and resolutions, and those do not run on the workflow engine (ADR-0066 A1).
  - On real installs signing is off until a CA exists, so memo signing would deliver nothing now.
  - The CA work can open it with the memo record as the subject: the SPI already allows another subject kind.

**Q2 — Who signs an extract by default.**
- Options:
  - (a) the secretary who issues it;
  - (b) the chair (the overview's example);
  - (c) both.
- **Recommendation: (a), with the chair as an option on the committee type.**
  - A certified extract is the secretary's act (ADR-0066), and extracts are issued on demand, often long after the meeting. Waiting for the chair on each one would hold them up.
  - A committee that wants the chair ticks "Chair".

**Q3 — The "script" that makes the test certificates.**
- Options:
  - (a) one Bouncy Castle generator in code (`TestPki`), run by the demo seeder on dev and by tests in-process;
  - (b) an `openssl` shell script writing PKCS#12 files that dev imports, plus a second generator for tests.
- **Recommendation: (a).**
  - One generator means no drift.
  - It runs the same on Windows and in CI, with no `openssl` needed in the image.
  - No key file ever exists in git, and the CA keys are dropped after use.
  - The root is downloadable from the app for the Acrobat check.

**Q4 — A visible signature box in the PDF.**
- Options:
  - (a) invisible signatures; readers list them in their signature panel, and the app's card shows them;
  - (b) a visible box on the record's cover.
- **Recommendation: (a)** for Phase 5.
  - It keeps PDF/A-2u simple (no appearance fonts).
  - The cover is made before signing, and the chair's stamp is already on it.
  - A visible box can come with the CA work if a client asks.

**Q5 — Signing on dev.**
- **Recommendation:** set `MEMO_SIGNING_PROVIDER=software` on the dev VM when the lane merges, so the owner can walk signing in E10. This is a deploy change for the lead.

## For the lead (outside this lane's files)
- `AGENTS.md §2`'s signatures row still says "internal CA (step-ca or EJBCA Community — decide by ADR)". The overview §7 expects it to read that the CA is decided when the CA work starts and may be the client's own.
- `docs/dependencies.md` gains the DSS rows and the Bouncy Castle 1.87 change in T1. This file is shared with the other lanes.
- No Flyway collision: the new migration is `db/migration/signature/V1__signatures.sql`, the module's own folder. `MinutesPolicy.signing` needs no forum migration.

## The lead's decisions (2026-12-20, delegated gate)
All five open questions are decided as recommended: Q1 (a) the workflow `sign` step stays refused, with the new message; Q2 (a) the issuing secretary signs extracts by default, the chair as an option on the committee type; Q3 (a) the in-code test-certificate generator; Q4 (a) invisible signatures in Phase 5; Q5 `MEMO_SIGNING_PROVIDER=software` on the dev VM when the lane merges (the lead does it at merge). The lead rewords the `AGENTS.md §2` signatures row in this commit.

T2's two deviations are accepted (the lead, 2026-12-20, with T3's brief): `director@` gets a certificate (it chairs the MCC), and filling a gap re-issues every demo signer under one new root.

T3's open question is decided (the lead, 2026-12-20, with T4's brief): **a signer must be able to read the exact document they sign.** A chair recused from any item cannot sign the full record, so the chair slot goes to the vice-chair, as for extracts. If nobody eligible is left for a slot, it stays open, and the secretary can name an eligible member. The sign endpoint checks readability at sign time, not only at request time, because a late declaration can change it. Built and tested in T4 (design §1.2, `SignatureReadingIT`).

**Re-naming a waiting slot** (the lead, 2026-12-20, with T5's brief): a secretary may name someone else for a **named but unsigned** slot when its signer can no longer read the document (for example after a late declaration). It uses the existing `POST …/slots/{slotId}/signer`, with no contract change, and is audited `signature.slot.named` with the old and the new signer. A SIGNED slot never changes. `signature/V1` is lane-local and not released, so the guard trigger changes in V1 itself, not in a V2. Built and tested in T5 (`SignatureReadingIT`, `SignatureRlsIT`; design §1.2, §4.3).

**T5's questions** (the lead, 2026-12-20, with T6's brief):
1. **The additive `MinutesRecordResponse.id`** (the record version's id, the requests' `subjectId`) is accepted.
2. **`GET /api/v1/me/signing-certificate`** is added: the signer's own active certificate summary (subject, issuer, serial, validity, whether it is a test certificate, SHA-256 fingerprint), never the key; 404 when there is none or signing is off. The sign dialog shows it. Matrix row; not audited (the user's own data); tests. Built in T6 (design §3, §6; `SignatureStatusIT`, `signatures.test.tsx`).
3. **Signing needs ClamAV for now.** The runbook and design say so: on the dev VM and on-prem ClamAV must run, and `pnpm dev --core` cannot sign. The book lane has a generated-files path that skips the scan for system-made files; when the lanes merge, the lead switches `signature-apply` to it. Not built in this lane.
