# E06 Digital signatures (no CA) — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13`. Phase-5 special test (`§12`, overview §5): **signature validation (DSS and common readers) and tamper detection.**
>
> **CI stages:**
> - PR: unit, property, integration, matrix, leak suite, smoke e2e;
> - nightly: PIT on the status mapping and the state machines, browsers, visual.
>
> The local working rule (overview §2) applies: the changed tests while building, and the lane's full suite before the PR.

## Risks covered
- A signature that DSS or Acrobat would not accept.
- Tampering that is not detected.
- A record changed by signing.
- Signing as someone else, or without a step-up.
- A double signature or a lost revision under concurrency.
- Test keys usable in production.
- The full minutes leaking to a recused reader through the new surfaces.
- Validation calling out over the network.

## Seed data
- **Demo tenant:** `DemoSigningSeeder` gives the chairs, vice-chairs and secretaries of BRC and MCC test certificates: `board.member@`, `director@` (the MCC chair), `head.credit@` and `secretary@`. Everyone else has none, for example `head.finance@` (T2: the plan first named `director@` for the "no certificate" case, but `director@` chairs the MCC and signs its minutes in T4 and T5). Tests of `NO_CERTIFICATE` use a user of their own tenant.
- **Signed documents:**
  - the MCC minutes record v1 signed by `secretary@`, the chair waiting;
  - one BRC extract signed by its issuer;
  - the BRC minutes (circulated, not approved) open no request.
- **Canaries:** the E06 Phase 4 canaries (`CANARY-DISC-…` in item 5 of the BRC minutes) are checked in the request views, `/me/signatures`, notifications, the audit details, and the signed document for a recused reader (404).
- **Fixtures:** `TestPki` in-process for every IT; never a key file in git. The AIA listener is a local `HttpServer` on a random port.

## Tests per task

| Task | Layer | Tests |
|---|---|---|
| T1 | Unit | `TestPkiTest`: the template (key usage critical with nonRepudiation and digitalSignature; the three EKUs; SAN email and UPN; path length; validity; the "NOT FOR PRODUCTION" names); the CA keys are not reachable after `generate` |
| T1 | Document (special test) | **`PadesSigningIT`:**<br>• sign and validate (VALID_TEST);<br>• two signers;<br>• veraPDF 2u holds;<br>• the source is a prefix of the output;<br>• **tamper set:** a byte flip inside a range, an appended revision changing a page's content stream, an appended revision adding an annotation over the text (a shadow attack), the signature dictionary removed, the certificate swapped, the `/ByteRange` widened → each CHANGED or UNTRUSTED as design §1.4;<br>• an unknown root gives UNTRUSTED;<br>• an expired certificate at the claimed time gives CANNOT_CHECK;<br>• **extension:** B-B → B-T with the in-test TSA, no re-signing, both signatures valid |
| T1 | Unit + PIT | `SignatureStatusMappingTest` over DSS indications and sub-indications → our five statuses (table-driven; PIT nightly ≥ 80 %) |
| T1 | Security | `OfflineValidationIT`: a signer certificate with an AIA and a CRL distribution point pointing to the local listener; validation makes no call |
| T2 | Persistence and RLS | `SignatureRlsIT` (five tables, forced, policy form; `RlsMetaTest` picks them up); `SignatureCrossTenantIT` (read, update and delete across tenants, including joins); guard triggers (a SIGNED row unchanged, the head only forward, checks insert-only) |
| T2 | Integration | `SoftwareCredentialsIT`: wrap and unwrap; another tenant's associated data fails; import refuses a wrong SAN email, a missing nonRepudiation, a foreign chain; one ACTIVE per user. `SigningProviderStartupTest`: `software` refused under `prod` and without demo; `none` by default. `DemoSigningSeederIT`: idempotent |
| T2 | Architecture | ArchUnit: `TestPki` and the import reached only from `com.memo.demo` and tests; `key_ciphertext` read only in `signature.internal`; `ApplicationModules.verify()` with minutes → signature only |
| T2 | API | `SignatureStatusIT`: status when off and when on; anchor PEM; another tenant's anchor 404 |
| T3 | Unit | `SigningPolicyChecksTest` (role sets, duplicates, defaults when null) |
| T3 | State machine | `SignatureRequestStateTest`: OPEN → COMPLETE, SUPERSEDED, CANCELLED; every forbidden move (design §1.2 table) |
| T3 | Integration | `SignatureRequestsIT`:<br>• opened on a READY record version and on a READY extract;<br>• none when off or when the policy lists no roles;<br>• superseded by version 2;<br>• opened by hand (`ALREADY_OPEN`, `NOT_READY`, `NOTHING_TO_SIGN`);<br>• cancelled (`BUSY`);<br>• named slots (the confirmer, the issuer, the vice-chair when the chair is recused from the extract's item);<br>• `ALREADY_SIGNER`;<br>• notifications with ids only |
| T3 | Authorisation | Matrix `p5-e06-signatures.yaml`, every endpoint × the roles of design §4.1 |
| T3 | Leak suite | ADR-0062's suite gains the surfaces "signature request view", "requests by subject", `/me/signatures` and the "signature notification context"; the recused secretary and recused member see 404 and no canary |
| T4 | State machine | `SignatureSlotStateTest`: WAITING → APPLYING → SIGNED, APPLYING → FAILED → APPLYING, VOID; every forbidden move |
| T4 | Integration | `SignatureApplyIT`:<br>• sign with a step-up; without one 401; outside the window 401;<br>• `NO_CERTIFICATE`, `CERTIFICATE_NOT_VALID`, `HEAD_CHANGED`, `SIGNING_OFF`;<br>• the evidence chain recomputed;<br>• a retry after a forced storage failure;<br>• FAILED after three tries;<br>• an orphan object logged;<br>• the check job and its rate limit (429);<br>• the document served with ranges and audited once per session and revision;<br>• the fixity run: a stored revision altered as the owner gives `signature.fixity.mismatch` |
| T4 | Concurrency | `SignatureConcurrencyIT`: two signers at once give revisions 1 and 2 with both signatures valid and the request COMPLETE once; the same idempotency key twice gives one revision; two nodes' schedulers run each task once |
| T4 | Leak suite | The signed document and the check for recused and restricted readers (404); a reader with a redaction set gets `fullRecordSigned` only |
| T4 | Integration | `SignatureReadingIT` (the lead's rule, design §1.2): a chair recused from an item leaves the record's chair slot to the vice-chair who confirmed it; a late declaration gives the named chair `CANNOT_READ` on the view and the sign call and 404 on the document, and (T5) the secretary re-names the slot for the vice-chair (`SLOT_TAKEN` while the chair still reads it and once the slot is SIGNED; audited with both signers); with the chair and vice-chair recused the slot stays open, a secretary names a second secretary (422 for the recused and for a member, 403 for a member who reads it, `ALREADY_SIGNER`, `SLOT_TAKEN`), who signs |
| T4 | Performance | `SigningTimingIT` (T4: 40 pages and 10,000 slots in the normal suite with the suite's `Latency` budgets; 500 pages in the weekly `load` workflow, `SIGNING_TIMING`, as the repository has no `perf` tag): 40 pages (~2 MB) within 5 s and 500 pages within 30 s on the stack's PostgreSQL and SeaweedFS; the request view and `/me/signatures` at 10,000 slots within 150 ms, with `EXPLAIN` checked |
| T4 | Contract | OpenAPI regenerated; drift check; the web client compiles |
| T5 | Web component | `signatures.test.tsx`: the card per state; hidden when off; the dialog's content; the step-up cancelled sends nothing; polling stops at SIGNED or FAILED or after 60 s; the details sheet's statuses in words; the extract row; the policy fieldset; ar render; axe |
| T5 | E2E (own spec) | `web/e2e/smoke/signatures/sign-minutes.spec.ts`: the MCC chair signs the seeded minutes through the step-up; the card shows both signed; the details say "Valid, test certificate"; the signed PDF opens in the viewer. One worker; a fresh seed |
| T6 | Manual | The reader check in Acrobat Reader and Edge (before and after trusting the root), with screenshots in `log/T06.md`; a keyboard and screen-reader pass over S1 and S3. **As run (T6):** a signed sample was made and checked by DSS and veraPDF; the readers need the desktop (Edge's PDF viewer does not render headless), so the reader check and the screen-reader pass are carried to the owner's E10 walkthrough with steps and expected results in `log/T06.md` |
| T6 | Regression | `DefinitionValidatorTest` still refuses `sign` with the new message ("Signing steps are not available yet", asserted) |
| T6 | API | `SignatureStatusIT`: `GET /me/signing-certificate` gives the signer's own active certificate (subject, issuer, serial, validity, test, fingerprint; no key field), writes no audit entry, and is 404 when signing is off, for a user without one, for another tenant's user and after the credential is retired; anonymous 401. Matrix row in `p5-e06-signatures.yaml`; `PaperSurfaceRegistry` names it |
| T6 | Web component | `signatures.test.tsx`: the sign dialog shows "Your signing certificate" (subject, issuer, valid until, short fingerprint, "Test certificate") under axe, and nothing when the signer has none |
