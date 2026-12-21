# E06 Digital signatures (no CA) — tasks

> Lane **signatures**: branch `phase5/signatures`, worktree `E:/memo-p5-sign`. The tasks run one after another and become one PR (overview §2, working rules). Each builder leaves `log/TNN.md`.
>
> The backend comes first (T1–T4). The screen task T5 does not change the contract. T6 closes the epic.

| Task | What | Size | Needs |
|---|---|---|---|
| T1 | **The signing core, without a database:**<br>• `dss-bom` 6.5.2 as a platform, plus the DSS modules of research §1; Bouncy Castle 1.87 for the whole build (`bcprov`, new `bcpkix`); `dependencyInsight` shows PDFBox 3.0.8, Bouncy Castle 1.87 and one JAXB; register rows in `docs/dependencies.md` for DSS and every new transitive jar;<br>• `signature.testpki.TestPki` makes the test root, the issuing CA and signer certificates from ADR-0077's template;<br>• `signature.internal.PadesSigner` (B-B, RSASSA-PSS/SHA-256, invisible field, the two-step flow with a `SignerCredential`, the head streamed from a temp file, PDFBox file-backed);<br>• `PadesValidator` (offline, trusted anchors, `validation-policy.xml`) mapping to design §1.4's statuses;<br>• prove the extension path in a test: B-B → B-T with an in-test TSA (`bcpkix` `TimeStampTokenGenerator` behind DSS's `TSPSource`), with no re-signing;<br>• if anything differs from ADR-0077, amend it in this task | L | — |
| T2 | **Credentials, anchors, the slot and demo signers:**<br>• `signature/V1__signatures.sql`: the five tables, RLS, guards, grants;<br>• `SignerCredentials` with `NoCredentials` (default) and `SoftwareCredentials` (keys wrapped by the KEK, ADR-0028 amendment); `memo.signing.provider`; start-up refuses `software` under `prod` or without demo;<br>• import, a service reachable only from the demo seeder and tests: checks the SAN email, the chain to an anchor and nonRepudiation; retires the earlier credential;<br>• `DemoSigningSeeder`: one `TestPki` run for the demo signers (the chairs, vice-chairs and secretaries of BRC and MCC), with anchors and credentials, filling gaps only;<br>• `GET /signatures/status`, `GET /signatures/anchors/{id}/certificate`;<br>• audit; ArchUnit (only `demo` and tests reach `TestPki` and the import; nothing outside `signature.internal` reads `key_ciphertext`) | L | T1 |
| T3 | **Requests and who signs:**<br>• `MinutesPolicy.signing` with checks, defaults and the changes view;<br>• the SPI `SignableDocuments`, implemented by `minutes` for MINUTES_RECORD and RESOLUTION_EXTRACT (source, label, slots, access, eligibility);<br>• `SignatureRequests.open` on a READY record version or extract (same transaction, only when signing is on and roles are listed); supersede on the newer record version; open by hand; cancel;<br>• `GET /signatures/requests` (by subject), `GET /signatures/requests/{id}`, `GET /me/signatures`; the copy view's `fullRecordSigned`;<br>• notifications `signature.requested` / `.completed` with a context source (en/ar);<br>• audit; matrix rows; the request's state machine; leak-suite surfaces for the views, the list and the notifications | L | T2 |
| T4 | **Signing, reading and checking:**<br>• `POST …/sign` (step-up in the approval window, evidence chained per request, idempotency, `If-Match`, `expectedHeadSha256`);<br>• the `signature-apply` job (design §1.3) with the `signature.signed-pdf` purpose, the prefix check, veraPDF and the check; retries and FAILED codes;<br>• `POST …/check` with the `signature-check` job and the rate limit; `GET`/`HEAD …/document` with ranges and the open audit; `RecordFixitySource`;<br>• demo seed: the MCC record signed by `secretary@` with the chair still waiting; one BRC extract signed by its issuer;<br>• the slot state machine; concurrency; leak suite for the document and checks; timing at 40 and 500 pages | L | T3 |
| T5 | **Screens (flows S1–S6 of design §6)** in the existing minutes page, resolution page and committee type's Minutes tab:<br>• the Signatures card, the sign dialog through `useWithStepUp`, polling while signing, the details sheet, Check, Open in the doc viewer, Download the test root;<br>• extracts' sign state and action; the redacted-copy line; the policy fieldset; hidden when signing is off;<br>• en and hand-written ar messages, `pnpm --filter web i18n`; no "…" on action names;<br>• component tests; e2e `web/e2e/smoke/signatures/sign-minutes.spec.ts` | L | T4 |
| T6 | **Close:**<br>• the workflow validator keeps refusing `sign` with the message "Signing steps are not available yet", and `DefinitionValidatorTest`'s name drops "Phase 5";<br>• the recorded reader check: an MCC signed record opened in Adobe Acrobat Reader and Edge, before and after trusting the test root (screenshots in the log);<br>• runbook `docs/runbooks/signatures.md`: switching on, the test PKI, trusting a root in Acrobat (per machine and by Windows integration), B-B and the extension path, mapping an AD CS template, what to check before connecting a CA;<br>• ASVS rows (V6, V8, V11, V13, V15, V16) in `docs/security/asvs-checklist.md`; ADR-0077 and its three amendments accepted; demo notes for E10's `demo.md` in `log/T06.md`;<br>• the dev VM's `MEMO_SIGNING_PROVIDER=software` noted for the lead (a deploy change at the lane's merge);<br>• the lane's full backend suite and the e2e specs green | M | T5 |

**Order:** T1 → T2 → T3 → T4 → T5 → T6, one after another on the lane branch. None needs another lane. E08 later reads `/me/signatures` and the request view.

## Acceptance criteria (Given / When / Then)
- **T1:**
  - **Signed and valid:** given a 40-page PDF/A-2u record from `RecordPdfs`' test fixture and a `TestPki` signer, when it is signed at B-B, then DSS reports the signature intact with the chain trusted to the test root (status VALID_TEST), veraPDF still passes 2u, and the source bytes are a prefix of the output.
  - **Tampering:** when one byte inside the signed range is flipped, or a revision that changes page 3's content is appended, then the status is CHANGED.
  - **Two signers:** when a second signer signs the output, then both signatures validate.
  - **Extension:** when the file is extended to B-T with the in-test TSA, then both signatures still validate and a document timestamp is present.
- **T2:**
  - **Fails closed:** given `memo.signing.provider=software` and the `prod` profile, when the app starts, then start-up fails naming the setting.
  - **Demo signers:** given the demo tenant, when the seeder runs twice, then each demo signer has one ACTIVE credential and the tenant has two TEST anchors.
  - **Wrapped key:** a wrapped key copied to another tenant's row does not decrypt.
- **T3:**
  - **Opened on READY:** given MCC's committee type with the default policy and signing on, when the minutes record version 1 becomes READY, then one OPEN request exists with a CHAIR slot named for the confirmer and an open SECRETARY slot, and the chair is notified without the meeting title in the notification's params.
  - **Superseded:** when a correction's version 2 becomes READY, then version 1's request is SUPERSEDED, its waiting slots VOID, and a new request opens for version 2.
  - **Off:** given signing off, no request opens and `POST /signatures/requests` answers 409 `SIGNING_OFF`.
- **T4:**
  - **Signing:** given an OPEN request and the chair with a step-up 10 minutes old, when they sign with the right `expectedHeadSha256`, then the answer is 202 and the job writes revision 1. The slot is SIGNED with the evidence hash chained, `signature.applied` is audited, and a check records VALID_TEST.
  - **Two at once:** when the secretary signs at the same moment, revision 2 contains both signatures and the request is COMPLETE.
  - **Double submit:** the same `Idempotency-Key` sent twice makes one revision.
  - **Refusals:** a stale `expectedHeadSha256` gives 409 `HEAD_CHANGED`; a recused member's `GET …/document` gives 404.
- **T5:**
  - **Sign:** given the seeded MCC minutes with the chair waiting, when the chair opens the minutes page, chooses Sign the minutes, confirms and passes the step-up, then the row shows "Signed" with the time and the card says the minutes are fully signed.
  - **Off:** given signing off, the card is absent.
- **T6:**
  - **Reader check:** the recorded check shows Acrobat reporting "valid" once the test root is trusted, and "problems / unknown" before.
  - **Accepted:** ADR-0077 has status accepted.
