# E06 Digital signatures (no CA) — research

> Step 1 of `AGENTS.md §5`. Answers overview §6 **R6** and E06's share of **R8**. Every source was accessed on 2026-12-20.

## 1. Versions and licences

| Library | Version | Licence | Notes | Source |
|---|---|---|---|---|
| EU DSS (`eu.europa.ec.joinup.sd-dss`) | **6.5.2** (2026-12-18, a security hotfix: the default data loaders refuse `file:`, FTP and LDAP URLs, and an OOM in the CRL stream parser is fixed). 6.6.RC1 came out the same day; we do not use release candidates | **LGPL-2.1**, used as an unmodified library (allowed, `AGENTS.md §3.1`) | Java 8+, "tested up to Java 26", so Java 25 is covered. Releases: 6.3 (2025-08), 6.4 (2026-03), 6.5 (2026-08), then hotfixes. Active, run by the European Commission. `jakarta.*` since 6.0 | <https://github.com/esig/dss/releases/tag/6.5.2>, <https://raw.githubusercontent.com/esig/dss/master/LICENSE>, <https://github.com/esig/dss>, <https://repo1.maven.org/maven2/eu/europa/ec/joinup/sd-dss/dss-pades-pdfbox/> |
| Apache PDFBox | 3.0.8 (already in the build) | Apache-2.0 | **DSS 6.5.2's parent POM manages PDFBox 3.0.8, the same version.** No 6.5.2 module pulls in PDFBox 2.x. `dss-pades-openpdf` would bring OpenPDF; we do not add it | <https://repo1.maven.org/maven2/eu/europa/ec/joinup/sd-dss/sd-dss/6.5.2/sd-dss-6.5.2.pom>, <https://pdfbox.apache.org/download.html> |
| Bouncy Castle `bcprov-jdk18on`, **`bcpkix-jdk18on`** (new), `bcutil-jdk18on` (comes with bcpkix) | **1.87** (2026-11-11). We are on 1.86; DSS 6.5.2 manages 1.87 | MIT | **Move the whole build to 1.87.** Gradle would resolve to 1.87 anyway; pinning 1.86 would run DSS below its tested version. Argon2 (ADR-0023) is unaffected | <https://repo1.maven.org/maven2/org/bouncycastle/bcprov-jdk18on/>, <https://www.bouncycastle.org/about/license/> |

**DSS modules we need** (from the 6.5.2 POMs):
- `dss-bom` imported as a Gradle platform;
- signing: `dss-pades-pdfbox` (brings `dss-pades`, `dss-cades`, `dss-document`), plus exactly one CMS implementation, `dss-cms-object`. Without one, DSS fails with "No implementation found for ICMSUtils";
- validation: `dss-validation` plus `dss-policy-jaxb`. `dss-validation` is optional inside `dss-pades`, and without `dss-policy-jaxb` DSS fails with "No ValidationPolicyFactory";
- one implementation each of `dss-utils-*` (`dss-utils-apache-commons`) and `dss-crl-parser-*` (`dss-crl-parser-x509crl`).

**Not needed now:**
- `dss-token`: we compute the signature value ourselves;
- `dss-service`: online TSP, CRL and OCSP sources, which come with the CA work;
- `dss-pdfa`: it pulls in veraPDF, which we already run ourselves (ADR-0053);
- `dss-xades` and `dss-test`.

**Transitive dependencies at runtime** (all allowed):

| Library | Licence |
|---|---|
| slf4j-api | MIT |
| commons-lang3, commons-collections4, commons-io, commons-codec | Apache-2.0 |
| `jakarta.xml.bind-api` 3.0.1, the GlassFish JAXB runtime, jakarta.activation | EDL-1.0 (BSD-3) |
| DSS's own `specs-*` and `*-jaxb` modules | LGPL-2.1 |

DSS asks for JAXB 3.0.x. Our build already resolves JAXB 4.0.9 for veraPDF. Both use the same `jakarta.xml.bind` namespace. **T1 confirms that DSS's validation reports work on the resolved 4.0.x.**

## 2. R6 — How DSS runs: an embedded library or an internal service

| Option | Good | Bad |
|---|---|---|
| **A. Embedded library** in the `signature` module | One process: nothing new to install or run on-prem (`AGENTS.md §7`). Signing keys and documents never leave the JVM. Same transaction, tenant context and audit as the rest. LGPL-2.1, unmodified, is allowed in-process | Adds about 15 jars to the backend image, and the classpath must agree on PDFBox, Bouncy Castle and JAXB (checked in T1) |
| **B. Internal service** hosted from DSS's REST modules (`dss-signature-rest`, `dss-validation-rest`, …), released at 6.5.2. Remote signing runs getDataToSign → sign with the caller's key → signDocument | Isolates DSS's parsing from the app. Could be shared by other systems later | A new container, image, health check, upgrade path and network hop on every install. It is our own Spring Boot app hosting DSS's modules (the DSS demo apps are "limited to testing purposes only"). Every document makes two round trips, and the signing parameters, including the date, must match exactly on both calls. The parsing risk is small anyway: we sign and validate only PDFs we made ourselves (§4) |

**Recommendation: A, embedded.** DSS stays inside `signature.internal`, behind our own types, so it could move to a service later without changing the API.

## 3. R6 — Level B-B now, and the later extension to B-T, B-LT and B-LTA

- **B-B signing:**
  - `PAdESService` with `SignatureLevel.PAdES_BASELINE_B`.
  - Two steps: `getDataToSign`, then sign the to-be-signed bytes with our key, then `signDocument`.
  - Each signature is an incremental update, so the bytes of the earlier file stay a prefix of the new one. More than one signature in a file is supported.
- **Extension later** (docs §9.1, §10.2, §10.4.4; <https://ec.europa.eu/digital-building-blocks/DSS/webapp-demo/doc/dss-documentation.html>):
  - `SignedDocumentExtender.fromDocument(doc).extendDocument(BASELINE_T | LT | LTA)` (since 6.4), or `PAdESService.extendDocument`, adds a document timestamp and/or a `/DSS` dictionary in a new revision. **Nothing is signed again, and existing signatures stay valid.**
  - T needs a `TSPSource`. LT and LTA also need CRL or OCSP sources and the trusted certificates.
- **Caveats** for the CA work:
  - (a) A timestamp proves the signature existed only from the timestamp's time, not from the signing time the signer claimed.
  - (b) Extension fails by default once the signing certificate has expired or been revoked, so it must happen while the certificate is valid.
  - (c) DSS extends all signatures of a file together.
  - (d) **Algorithms:** DSS's default crypto policy (ETSI TS 119 312) retires RSA PKCS#1 v1.5 of every size, and RSASSA-PSS below 3000 bits, from **2029-01-01**. Only RSASSA-PSS of 3000 bits or more and ECDSA P-256 or larger stay open-ended (docs §7.2).
  - **So we sign with RSASSA-PSS and SHA-256 on 3072-bit keys,** and the CA work should extend to LTA before 2029.
- **Validation without a CA:**
  - No revocation data exists, so DSS's default policy gives INDETERMINATE for B-B.
  - We ship our own validation policy (DSS's default, with the revocation checks lowered to a warning, decided in T1). No online sources: no AIA, CRL or OCSP fetching.
  - The app's status combines integrity, the chain to a trust anchor and the certificate's validity at the claimed time (design §1.4).

## 4. R6 — How PDF readers show a signature from a private root

- **Adobe Acrobat and Reader** trust only their own store, plus AATL and EUTL (downloaded every 30 days).
  - A chain ending at a private root therefore shows **"At least one signature has problems"**: validity unknown, identity not verified.
  - It turns valid when the root is trusted:
    - **per machine:** Preferences → Signatures → Identities & Trusted Certificates, or the signature's certificate → Trust → "Use this certificate as a trusted root";
    - **across a fleet:** Windows integration (`iMSStoreTrusted`, Preferences → Security → Advanced → Windows Integration), with the root sent to the Windows store by Group Policy. **For an AD CS bank the root is usually already in every domain PC's store,** so one Acrobat setting is enough.
  - Sources:
    - <https://www.adobe.com/devnet-docs/acrobatetk/tools/PrefRef/Windows/Security.html>
    - <https://www.adobe.com/devnet-docs/acrobatetk/tools/DigSigDC/planning.html>
    - <https://helpx.adobe.com/acrobat/current/validating-digital-signatures.html> (blocked to our fetcher; wording from Adobe's community and search snippets)
- **Microsoft Edge:** validates signatures when the `PDFSecureMode` policy is on, which is the default on Windows from Edge 154. Which store it trusts is not documented. <https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/pdfsecuremode>
- **Chrome's viewer and PDF.js** (our viewer) show no signature status. Not verified from an official source.
- **So the app's signature panel is the primary check,** and the runbook explains how to trust the root in Acrobat. The exit criterion's reader check (overview §5) is recorded at close in Acrobat Reader and Edge, with the test root trusted.

## 5. A typical bank document-signing certificate (what the test certificates mirror)
- **AD CS has no built-in document-signing template.** Banks duplicate "User Signature Only" as a version 2 or 3 template. <https://learn.microsoft.com/en-us/windows-server/identity/ad-cs/certificate-template-concepts>
- **Key usage:** ETSI EN 319 412-2 (NAT-4.3.2) asks for nonRepudiation (contentCommitment) on certificates for committing to content: "Type A" (nonRepudiation only) or "Type B" (with digitalSignature). <https://www.etsi.org/deliver/etsi_EN/319400_319499/31941202/02.03.01_60/en_31941202v020301p.pdf>
- **Extended key usage:**
  - Microsoft Document Signing `1.3.6.1.4.1.311.10.3.12` (<https://learn.microsoft.com/en-us/answers/questions/1318838/document-signing>);
  - Adobe Authentic Documents `1.2.840.113583.1.1.5` (<https://www.adobe.com/devnet-docs/acrobatetk/tools/DigSigDC/oids.html>);
  - RFC 9336 `id-kp-documentSigning` `1.3.6.1.5.5.7.3.36` (<https://www.rfc-editor.org/rfc/rfc9336.html>).
- **Usual choices:** RSA 2048 or 3072 in a key storage provider; the subject from AD (CN, email, UPN in the SAN); 1–3 years. Validity is common practice; no Microsoft guidance was found.

## 6. R8 — What the board portals do
- **Diligent Boards:** signatures go through a DocuSign integration. <https://help.highbond.com/helpdocs/boards/en-us/Content/boards-web-admin/voting/requesting-signatures-docusign-bwa.htm>
- **Nasdaq Boardvantage:** native e-signing of minutes and resolutions, with DocuSign as an option. <https://nasdaq.com/solutions/governance/boardvantage/features/approvals-signatures>
- **OnBoard:** native eSignatures plus DocuSign; no PKI or PAdES is described. <https://www.onboardmeetings.com/board-portal/esignatures/>
- **iBabs:** eIDAS advanced electronic signatures through its partner Signhost. <https://www.ibabs.com/en/digital-signatures/>
- **Admincontrol:** "advanced" signing with BankID or MitID, or "limited" signing with an SMS code. <https://admincontrol.com/en/help/board-management-solution/advanced-or-limited-electronic-signature>
- **Convene:** not checked.
- **What we adopt and what we do better:**
  - We adopt signing in place, on the minutes and resolution pages, with a "who has signed" list.
  - None of these portals publishes its own PKI. All lean on a hosted e-signature provider, which `AGENTS.md §3.1` rules out for us. Our signatures are standard PAdES, readable by any reader and checkable without our software, with keys that later sit under the client's own CA.
