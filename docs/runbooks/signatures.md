# Digital signatures

**When:** you switch signing on for a demo or dev install; someone asks "why can't I sign?", "why is my signature still Signing…?", "why did signing fail?", "why does Acrobat say the signature has problems?" or "is this signed PDF genuine?"; or you prepare to connect a client's certificate authority. Background: ADR-0077 (digital signatures), its amendments of ADR-0028 (wrapped keys), ADR-0051 (evidence) and ADR-0066 (the record), Phase 5 E06 `design.md`. Minutes, records and extracts are in [minutes-and-resolutions.md](minutes-and-resolutions.md); the malware scan in [files-and-malware-scanning.md](files-and-malware-scanning.md).

memo signs the approved minutes' record and certified resolution extracts with **PAdES B-B** signatures (EU DSS 6.5.2, RSASSA-PSS with SHA-256). Each signature is an invisible approval signature added as a new revision of the PDF. The record itself is never changed: every signed revision is a separate, locked file whose first bytes are the previous revision. There is **no certificate authority (CA) and no timestamp service (TSA)** yet; both come later, together (ADR-0077 "Later").

## Switching it on (and why real installs keep it off)

| `MEMO_SIGNING_PROVIDER` (`memo.signing.provider`) | What happens |
|---|---|
| `none` (the default) | Signing is off. No signature request opens; the sign endpoints answer 409 `SIGNING_OFF`; no signature part appears on any screen; minutes and extracts keep their authenticated approvals (ADR-0051). `GET /me/signing-certificate` answers 404 |
| `software` | Test keys held by the app, from the in-code test PKI. **For dev and demo installs only.** The backend refuses to start with it under the `prod` profile or without `MEMO_DEMO_SEED=true`, and with any other value, naming `memo.signing.provider` in the error |

**Real (on-prem and client) installs keep `none`** until the client's CA is connected; there is nothing to configure. A test certificate never passes for a real one: its names say "NOT FOR PRODUCTION", the anchors are of kind TEST, and the app shows "Valid, test certificate".

To switch on a dev or demo install:
1. Set `MEMO_SIGNING_PROVIDER=software` next to `MEMO_DEMO_SEED=true` (and a non-`prod` profile, for example `dev-vm`). `pnpm dev` already sets it locally.
2. **Make sure ClamAV runs.** Signing needs the malware scanner for now: the signed revision is stored through the upload pipeline, which scans it. Without clamd the store is refused (`SCAN_UNAVAILABLE`), the slot stays **Signing…** through its retries, then fails `STORAGE`. The dev VM (Compose profile `antivirus`) and on-prem installs run ClamAV; **`pnpm dev --core` does not, so it cannot sign** (run `pnpm dev` without `--core`, or start the backend with `MEMO_CLAMAV_HOST`/`MEMO_CLAMAV_PORT` pointing at a running clamd). A later change lets the job store its own output without the scan.
3. Restart the backend. At start the demo seeder gives the demo signers certificates and signs the demo documents (below). Check `GET /api/v1/signatures/status`: `enabled: true`, `provider: TEST`, two anchors.

## The test PKI and the demo signers

- **One generator** (`TestPki`, Bouncy Castle) makes, in one run: a test root ("memo Test Root CA — NOT FOR PRODUCTION", RSA 4096, 20 years), an issuing CA (RSA 3072, 10 years, path length 0) and one certificate per demo signer. **The CA keys are dropped** as soon as the run ends: no CA runs in the app and no key file ever exists in git.
- **Each signer's certificate** mirrors a duplicated AD CS "User Signature Only" template: RSA 3072, 2 years, key usage nonRepudiation and digitalSignature (critical), the extended key usages Microsoft Document Signing, Adobe Authentic Documents and RFC 9336 documentSigning, a SAN with the user's email and UPN, a test certificate-policy OID under 2.999 and the AD CS template-information extension.
- **The demo signers:** `board.member@` (BRC chair), `director@` (MCC chair), `head.credit@` (MCC vice-chair) and `secretary@` (both committees' secretary). Nobody else has a certificate (for example `head.finance@`).
- **The seeder fills gaps only.** When every demo signer has an active certificate valid for 30 more days, it does nothing. Otherwise it makes a new test PKI for **all** of them, retires the earlier test anchors (validation still trusts them for older signatures) and imports the new certificates. The demo then has a **new root to trust** in readers.
- **The demo's signed documents:** at start the seeder signs, as `secretary@`, the MCC held meeting's current minutes record (the chair, `director@`, still waiting) and its Meghna Foods extract. The BRC minutes are circulated, not approved, so they open no request.
- **Keys** are stored wrapped by the installation's KEK with associated data bound to the tenant and the credential (ADR-0028 amendment); they are unwrapped only inside the signing job, for one signature; the decrypted PKCS#8 bytes are zeroed after use, while the parsed `PrivateKey` object stays in memory until the JVM's garbage collector takes it (the JCA offers no way to wipe it). Accepted for Phase 5's test keys (threat model I2). Back up `MEMO_DATA_KEY` with the database as for files.
- A signer sees their own certificate (subject, issuer, valid until, fingerprint) in the sign dialog (`GET /api/v1/me/signing-certificate`; never the key).

## Who signs

Set per committee type on its Minutes tab, **Signatures** (pinned with the type version, maker-checker):
- **Who signs the minutes:** Chair, Secretary (default both). The chair is the person who confirmed the approval being recorded; a chair recused from any minuted item cannot read the full record, so the slot goes to the first vice-chair who can.
- **Who signs resolution extracts:** the secretary who issues it (default), Chair (optional).

A **signer must be able to read the exact document they sign**, checked again when they sign. If nobody eligible is left for a slot it opens unnamed, and a secretary names someone (**Name a signer**). If a named signer can no longer read the document (a late declaration), a secretary can **Change signer**; while the named signer can still read it the answer is "This signature stays with its signer…" (`SLOT_TAKEN`). A signed slot never changes.

When a record version or an extract becomes ready, its request opens and the signers are notified ("… ready for your signature"). A correction's new record version supersedes the earlier version's open request. A secretary can **Request signatures** for a document made before signing was switched on (or after a cancel) and **Cancel signatures** with a reason (not while a signature is being added).

## Signing, and what can go wrong

The signer chooses **Sign the minutes** (or **Sign** on an extract), reads what they sign (version, pages, the start of its fingerprint, their certificate), confirms, and passes the step-up if their last one is older than the approval window (`security.stepup.approval.minutes`, 30 minutes by default; it cannot be switched off). The row shows **Signing…** while the `signature-apply` job adds the revision (seconds for a 40-page record), then **Signed** with the claimed time.

**Refusals when signing** (the dialog says why in words):

| Code | Meaning | What to do |
|---|---|---|
| `NO_CERTIFICATE` | The signer has no active certificate | On a demo install, only the demo signers have one; restart to refill a gap. On a real install signing is off until the CA work |
| `CERTIFICATE_NOT_VALID` | Expired, not yet valid, without nonRepudiation, or its anchor retired | On a demo install restart the backend: the seeder re-issues (a new root to trust) |
| `CANNOT_READ` | The signer can no longer read the whole document (a declaration) | A secretary uses **Change signer** for someone who can |
| `HEAD_CHANGED` | Someone signed in between: the document is not the one the signer saw | Read it again and sign the new revision |
| `NOT_A_SIGNER`, `ALREADY_SIGNED`, `ALREADY_SIGNER`, `BUSY`, `NOT_OPEN` | Not their slot; already signed; they hold another slot; a signature is being added; the request is closed | None, or wait for **Signing…** to end |
| `SIGNING_OFF` | `MEMO_SIGNING_PROVIDER=none` | As intended on real installs |
| 401 step-up | The step-up is missing or older than the window | Confirm it is you, then the same call is sent again |

**Failures of the job** (the row says **Signing failed** with the reason; the signer sees **Try again**, which authorises afresh):

| Code | Cause | What to do |
|---|---|---|
| `STORAGE` | Storing the signed revision failed three times: object storage down, **ClamAV not running** (`SCAN_UNAVAILABLE`), or the document moved on during the upload | Bring SeaweedFS and clamd back (operator console, Status), then **Try again** |
| `SOURCE_CHANGED` | The stored document no longer has the SHA-256 the request recorded | Treat as an integrity incident: run the fixity check (below) and look at storage |
| `PDFA_BROKEN` | The signed revision would not be PDF/A-2u (only checked when the source passed) | Report it with the request id; do not retry repeatedly |
| `SIGNING_ERROR` | DSS did not judge the new signature valid, or the credential changed meanwhile | Restart (the demo seeder re-issues if a certificate is the cause) and **Try again**; report it if it repeats |
| `NOT_OPEN` | The request was cancelled or superseded while the job ran | None: an orphan object may be left in the locked bucket, logged and never referenced |

**Retries:** the job tries three times on the platform's backoff (exponential from 10 seconds), then fails the slot with the code. A final failure (`SOURCE_CHANGED`, a changed credential, a broken prefix, `PDFA_BROKEN`, `SIGNING_ERROR`) fails at once. Two signers at the same moment are applied one after the other (an advisory lock per request), each over the revision the other left.

## Checking a signature

- **In the app:** the Signatures card's **Details** shows per signature the status in words, signer, role, claimed time, certificate, issuer, short fingerprint, level "PAdES B-B (no timestamp)" and revocation "Not checked: no certificate authority is connected". **Check signatures** validates the newest revision offline against the organisation's anchors (10 checks a minute per person; 429 after).
- **Statuses:** Valid (a client CA's certificate, later); **Valid, test certificate**; **The document was changed after this signature** (tampering: a changed byte, a revision that changes or covers a signed page, a removed or swapped signature); **Not trusted** (the chain does not reach the organisation's root); **Cannot be checked** (for example an expired certificate: B-B has no timestamp, so after the signer's certificate expires, 2 years for the test ones, a signature reads "cannot be checked" unless it was extended before).
- **Validation never goes online:** no AIA, CRL or OCSP fetch, whatever the certificate says.
- **Fixity:** the weekly fixity run re-hashes every signed revision (`signature.fixity.verified`, or `signature.fixity.mismatch` on the request, which is an integrity incident).

## Trusting the test root in a reader

The signed PDF (**Download the signed PDF** in Details) opens in any reader. Until the organisation's root is trusted on that computer, readers say the signatures have problems or that the signer's identity is unknown; that is expected for a private root. **Download the test root** (Details, "How to check in Adobe Acrobat") gives `memo-root-<8 hex>.cer`.

**Adobe Acrobat Reader, on one computer:**
1. Edit (Menu on Windows) › Preferences › Signatures › Identities & Trusted Certificates › **More…**.
2. Trusted Certificates › **Import**, browse to the `.cer`, **Import**.
3. Select the imported "memo Test Root CA — NOT FOR PRODUCTION", **Edit Trust**, tick **Use this certificate as a trusted root**, OK.
4. Reopen the PDF: the signature bar says "Signed and all signatures are valid", and the Signature panel lists each signer with "Signature is valid".

**Adobe Acrobat on many Windows computers (Windows integration):** put the root in the computers' **Trusted Root Certification Authorities** store (by Group Policy: Computer Configuration › Policies › Windows Settings › Security Settings › Public Key Policies), then in Acrobat Preferences › Signatures › Verification › **More…** › Windows Integration tick **Trust ALL root certificates in the Windows Certificate Store for: Validating signatures**. Use this only for a demo machine pool: a test root trusted machine-wide would make any test signature look valid there.

**Microsoft Edge:** Edge's PDF viewer reads the signatures and trusts what the Windows certificate store trusts. Import the root into the current user's Trusted Root Certification Authorities (`certmgr.msc`, or double-click the `.cer` › Install Certificate) and reopen the PDF. Remove it after the demo.

**Remove the trust** after a demo (Acrobat: Trusted Certificates › Remove; Windows: delete the certificate from the store). When the demo seeder re-issues, the root changes: trust the new one.

## Level B-B, and the extension path

- B-B signatures carry the **claimed time** (the server's clock when the signer authorised) and no proof of revocation. The app and this runbook say "claimed time, no timestamp".
- The extension is proven in tests: a signed file extends to **B-T** with a timestamp, and on to **B-LT** and **B-LTA** once revocation data exists, each a new revision with the previous file as its prefix, **without signing again**. The `extend` job comes with the CA and TSA work and **must run before the first certificates expire** (and before 2029 for the algorithms of DSS's default policy).

## Before connecting a client's CA (the CA work)

Mapping an **AD CS template** for signers (the shape the test certificates already have):
- duplicate **User Signature Only** (or a copy of the client's own), Windows Server 2016 compatibility or later;
- Cryptography: Key Storage Provider, RSA 3072 (or ECDSA P-256 if the client insists: the app then needs ECDSA, which joins with the CA work), request hash SHA-256;
- Extensions: key usage **Digital signature** and **Non-repudiation**, critical; application policies **Document Signing** (1.3.6.1.4.1.311.10.3.12), plus Adobe Authentic Documents (1.2.840.113583.1.1.5) or RFC 9336 documentSigning (1.3.6.1.5.5.7.3.36);
- Subject Name: built from Active Directory, with the **email in the SAN** (the app matches it to the user's email) and the UPN;
- Validity 2 years or less; issuance requirements as the client's policy says (the private key's custody, below);
- an AIA and a CRL distribution point that readers can reach, or OCSP.

**What to check first:**
- where the signers' private keys live (HSM, KMS, a remote signing service or PKCS#11) and how the app reaches them: a new provider fills `SignerCredentials`, no signing code changes;
- the client's root and issuing CA as `CUSTOMER` anchors, and the chain readers will build (Acrobat's trust list or Windows integration on the client's machines);
- a TSA for B-T and the `extend` job for the existing test signatures (or leave the test signatures as test);
- revocation: CRL/OCSP reachable from readers, and whether validation in the app may then go online (today it never does);
- `AGENTS.md §2`: the CA is decided when the CA work starts and may be the client's own.

## What the audit holds

Ids, hashes and codes only; never a title, a reason's text or a key.

| Action | When |
|---|---|
| `signature.anchor.added` / `.retired`, `signature.credential.imported` / `.retired` | The demo seeder trusts a test root and imports or retires certificates |
| `signature.request.opened` / `.superseded` / `.cancelled` (the reason's SHA-256) / `.completed` | A request's life |
| `signature.slot.named` | A secretary names a signer, or changes one (before and after) |
| `signature.sign.authorised` | A signer confirmed: evidence hash, step-up age, certificate SHA-256 |
| `signature.applied` / `signature.failed` | The job added a revision (revision, output SHA-256) or gave up (code) |
| `signature.checked` | A check's statuses |
| `signature.document.opened` | A reader opened the signed document (once per session and revision) |
| `signature.fixity.verified` / `.mismatch` | The weekly fixity run |

Reading one's own certificate (`GET /me/signing-certificate`) is not audited: it is the user's own data.

## Known limits

- Test certificates only; signing is off on real installs until the CA work (ADR-0077).
- No timestamp: the claimed time is the server's; keep the backend on NTP.
- Keys are held by the app (software) on demo installs; a compromised server would expose them, acceptable for test keys only.
- The workflow builder's **sign** step stays refused ("Signing steps are not available yet"); memos are not signed.
- Redacted copies of the minutes are not signed; their readers are told the full record is.
- "Check a PDF I received" (an upload) is not offered; check the stored revision in the app or in a reader.
