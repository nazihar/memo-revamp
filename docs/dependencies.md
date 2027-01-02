# Dependency register

Required by `AGENTS.md §3.1`. Every dependency has a row here: what it is, its license, why we use it, and how healthy it is. All entries were verified on **2026-10-14** (sources: Maven Central metadata, the npm registry, GitHub releases, Docker Hub; see `docs/plan/phase-0-foundations/epic-01-walking-skeleton/research.md`).

Column meanings:
- **Scope:** `runtime` (shipped), `dev-only` (build, test or lint; never shipped), `service` (separate process we run, unmodified).
- **Maintenance:** latest release date and a judgement of maintainer activity.

## Backend (JVM)

| Name | Version | License | Scope | Purpose | Maintenance | Alternatives considered |
|---|---|---|---|---|---|---|
| Kotlin (stdlib, reflect, Gradle plugin) | 2.4.21 | Apache-2.0 | runtime | Language | 2026-10-08; JetBrains, very active | — (locked) |
| Spring Boot (webmvc, security, jooq, flyway starters) | 4.1.3 | Apache-2.0 | runtime | Application framework | 2026-11-19 (CVE-2026-59414 fixed); VMware/Broadcom, very active | — (locked) |
| Spring Modulith (core, test) | 2.1.1 | Apache-2.0 | runtime / dev-only | Module boundaries, verification, event registry | 2026; active | ArchUnit only (less expressive) |
| springdoc-openapi (webmvc-api) | 3.1.1 | Apache-2.0 | runtime | OpenAPI 3.1 generation | 2026-09-06; active, small core team | swagger-core directly (more code) |
| Jackson 3 Kotlin module | Boot-managed (3.1.x) | Apache-2.0 | runtime | JSON for Kotlin types | active | — |
| Flyway (core, database-postgresql) | 12.4.0 (Boot-managed) | Apache-2.0 | runtime | Schema migrations | 2026; Redgate, active | Liquibase (XML or YAML, heavier) |
| jOOQ (Open Source Edition) | 3.21.9 (Boot-managed) | Apache-2.0 | runtime | Typed SQL | 2026-09; Data Geekery, active. OSS edition supports the latest PostgreSQL | Spring Data JDBC (less SQL control) |
| PostgreSQL JDBC | 42.7.14 (Boot-managed) | BSD-2-Clause | runtime | DB driver | 2026-10; active | — |
| AWS SDK for Java v2 (s3, url-connection-client) | 2.55.16 | Apache-2.0 | runtime | S3 API client (locked decision) | released daily | — (locked) |
| JSpecify | Boot-managed | Apache-2.0 | runtime | Nullness annotations | active | — |
| Spring Modulith runtime | 2.1.1 | Apache-2.0 | runtime | Per-module Flyway migrations in dependency order (ADR-0007) | 2026; active | Single Flyway location (no module ownership) |
| Spring Modulith events JDBC (`spring-modulith-starter-jdbc`) | 2.1.1 | Apache-2.0 | runtime | Event publication registry: the transactional outbox for side effects (ADR-0019) | 2026; active | Hand-written outbox table (more code, same guarantees) |
| db-scheduler (`db-scheduler-spring-boot-4-starter`) | 16.12.0 | Apache-2.0 | runtime | PostgreSQL-backed jobs and timers, single execution across nodes (ADR-0018) | 2026-05-29; active (maintainer plus contributors, 1.6k stars) | Quartz JDBC (heavier, more tables), ShedLock + @Scheduled (no persistent one-off tasks) |
| Caffeine | 3.2.4 (Boot-managed) | Apache-2.0 | runtime | In-process caches invalidated through LISTEN/NOTIFY (ADR-0020) | 2026-10 (3.3.1 latest); active | Spring's ConcurrentMap cache (no TTL or size bound) |
| Bouncy Castle provider (`bcprov-jdk18on`) | 1.87 | MIT (Bouncy Castle Licence) | runtime | Argon2id for Spring Security's `Argon2PasswordEncoder` (ADR-0023); the provider under DSS's CMS and timestamps (ADR-0077). Raised from 1.86 to 1.87 in Phase 5 E06 T1 for the whole app, the version EU DSS 6.5.2 manages | 2026-11-11 (Maven Central, verified 2026-12-20); Legion of the Bouncy Castle, very active | Password4j (smaller community); PBKDF2 only (weaker against GPUs; kept as the FIPS option) |
| Bouncy Castle PKIX (`bcpkix-jdk18on`, with `bcutil-jdk18on`) | 1.87 | MIT (Bouncy Castle Licence) | runtime | Certificates, CMS and RFC 3161 timestamps under EU DSS; the test PKI's certificates (`TestPki`, ADR-0077); the in-test TSA of the extension proof | 2026-11-11 (Maven Central, verified 2026-12-20); Legion of the Bouncy Castle, very active | JDK `keytool`/`sun.security.x509` (internal API, no CMS); OpenSSL scripts (Phase 5 Q3 chose one in-code generator) |
| EU DSS (`eu.europa.ec.joinup.sd-dss`: `dss-bom` as a platform; `dss-pades-pdfbox`, `dss-cms-object`, `dss-validation`, `dss-policy-jaxb`, `dss-utils-apache-commons`, `dss-crl-parser-x509crl`) | 6.5.2 | LGPL-2.1, used as an unmodified library | runtime | PAdES B-B signing and offline validation, embedded in the `signature` module (ADR-0077). Pulls DSS's own modules (`dss-model`, `dss-spi`, `dss-document`, `dss-pades`, `dss-cades`, `dss-cms`, `dss-enumerations`, `dss-alert`, `dss-i18n`, `dss-utils`, `dss-crl-parser`, `dss-xml-common`, `dss-jaxb-common`, `dss-jaxb-parsers`, the `*-jaxb` report modules, `specs-xmldsig`, `specs-xades`, `specs-trusted-list-v211`, `specs-validation-report`; all LGPL-2.1), Bouncy Castle 1.87, and raises commons-lang3 from 3.20.0 to 3.22.0 (Apache-2.0). It manages PDFBox 3.0.8 (ours) and asks for JAXB 3.0.x, which resolves to the build's one JAXB (API 4.0.5, runtime 4.0.9): DSS's reports and policy work on it (T1 tests). The BOM's inherited management of other libraries (Mockito, veraPDF, SLF4J…) is stripped in `backend/build.gradle.kts`, so DSS moves only DSS. Not used: `dss-token`, `dss-service` (online sources, with the CA work), `dss-pdfa`, `dss-xades` | 2026-12-18 (a security hotfix of 6.5; Maven Central and GitHub releases, verified 2026-12-20); European Commission, active (6.3 2025-08, 6.4 2026-03, 6.5 2026-08) | DSS's REST services as a separate container (research §2: more moving parts, two round trips); iText 9 (AGPL or commercial); PDFBox signing alone (no PAdES baseline levels, no validation) |
| Spring Security OAuth2 Authorization Server (`spring-security-oauth2-authorization-server`, with `-core`, `-jose` and `-resource-server`) | 7.1.3 (Boot-managed) | Apache-2.0 | runtime | The token exchange and renewal for the phone apps, with PKCE and DPoP (ADR-0089). The library, not Boot's starter: only one path of it is served | 2026-11; VMware/Broadcom, active | Own token endpoint (security-critical code to maintain); Keycloak as a separate service (a second store of accounts) |
| Nimbus JOSE + JWT (`nimbus-jose-jwt`) | 10.9.1 (Boot-managed) | Apache-2.0 | runtime | Reads the phone's DPoP proofs and keys (ADR-0089); comes with Spring Security's `-jose` | 2026; Connect2id, active | — (needed by Spring Security) |
| Spring Session JDBC (`spring-boot-starter-session-jdbc`) | 4.1.1 (Boot-managed) | Apache-2.0 | runtime | Server-side sessions in PostgreSQL (ADR-0023) | 2026; VMware/Broadcom, active | Own session table (more code); stateless JWT (no revocation) |
| Bucket4j (`bucket4j_jdk17-postgresql`) | 8.21.0 | Apache-2.0 | runtime | Cluster-wide rate limits in PostgreSQL (ADR-0025) | 2026-10-02; active (one main maintainer, many contributors) | Resilience4j (per-instance only); own fixed-window table (less accurate) |
| ZXing core | 3.5.4 | Apache-2.0 | runtime | QR code for TOTP enrolment, rendered as SVG (ADR-0024) | 2025-11; maintenance mode, stable | Client-side QR library (secret would reach JavaScript anyway; server keeps one place) |
| Google Tink (`tink`) | 1.24.0 | Apache-2.0 | runtime | Envelope encryption of files: streaming AEAD with seekable decryption, encrypted keysets (ADR-0028). Pulls `protobuf-java` (BSD-3, already present), `gson` (Apache-2.0) | 2026-10-16; Google, active | Own segmented AES-GCM on Bouncy Castle (own crypto format); AWS Encryption SDK (no random-access decryption) |
| Apache Tika (`tika-core`) | 4.2.0 | Apache-2.0 | runtime | Content-type detection of uploads by magic, no parsers (ADR-0029); the same version as the Tika server, so detection and extraction agree (Phase 3 E02 T3). Pulls Commons IO, Commons Codec (Apache-2.0), commonmark 0.31.0 (BSD-2-Clause) and, since 4.2, Apache Commons Secure XML 1.1.0 (Apache-2.0, 2026-10-03: hardened XML parser factories) | 2026-10-28; Apache, active (3.x still supported) | Magic bytes of our own (less coverage); Tika with the Microsoft module (Apache POI, large parse surface) |
| CEL for Java (`dev.cel:cel`) | 0.15.0 | Apache-2.0 | runtime | Workflow branch conditions with declared attributes, comprehensions off (ADR-0039). Pulls `re2j` (BSD-3, linear-time regular expressions), `antlr4-runtime` 4.13.2 (BSD-3), Guava 33.7.2 (Apache-2.0, already pinned for build tooling), `protobuf-java` (raised to 4.36.2, BSD-3, already present), `auto-value-annotations` and `snakeyaml` (Apache-2.0) | 2026-10-27; Google, active (moved to github.com/cel-expr in 2026) | SpEL in a restricted context (best-effort sandbox, no types); JsonLogic ports (single maintainers); own DSL |
| JSON Schema validator (`com.networknt:json-schema-validator`) | 3.0.8 | Apache-2.0 | runtime | Validates workflow definition bodies against our draft 2020-12 schema (ADR-0038). Built on Jackson 3; pulls `com.ethlo.time:itu` and `snakeyaml-engine` (Apache-2.0) | 2026-09-30 (3.0.9 skipped for the bake period); active | Hand-written checks only (no shared schema with the builder) |
| Apache PDFBox | 3.0.8 | Apache-2.0 | runtime | PDF inspection at upload (page count, encryption, malformed) with memory limits (ADR-0029); final records: merging, generated pages, outline, page labels, rasterising fallback (ADR-0052, ADR-0053); board books: sanitising papers, assembly with page stamps, outline and object streams, page text (ADR-0075) | 2026-07-08; Apache, active | — (locked) |
| Apache PDFBox XMPBox (`xmpbox`) | 3.0.8 | Apache-2.0 | runtime | XMP metadata of final records: `pdfaid` 2/U, Dublin Core (ADR-0053) | 2026-07-08; Apache, active | Hand-written XMP |
| veraPDF (`validation-model-jakarta`, Greenfield) | 1.30.3 | GPL-3.0-or-later **or** MPL-2.0 (dual); used under **MPL-2.0** | runtime | Validates every final record as PDF/A-2u in the job and in tests, on a bounded pool with a time limit (ADR-0053). Pulls Saxon-HE 12.8 (MPL-2.0), Rhino 1.7.15.1 (MPL-2.0, rule expressions of the profiles), Eclipse JAXB runtime 4.0.9 (BSD-3, EDL 1.0), xmlresolver 5.3.3 (Apache-2.0) and its own parser and XMP core (same dual licence, the XMP core BSD-3); `stax-utils` (BSD-4-Clause, only for XML reports we never write) is excluded | 2026-10-08; Open Preservation Foundation, active (1.30.4 of 2026-11-10 skipped until it is two weeks old) | PDFBox preflight (PDF/A-1b only); veraPDF CLI as a sidecar |
| Noto Sans (Regular, Bold, Italic, Bold Italic; TTF, unhinted) | 2.015 | OFL-1.1 | runtime (bundled font) | Embedded, subset font of the generated pages of final records (ADR-0052); provenance and hashes in `backend/src/main/resources/fonts/noto-sans/README.md` | 2024-11-20; Google Fonts / Noto project, active | Liberation 2.1.5 (dormant), DejaVu 2.37 (dormant) |
| Apache Commons Compress | 1.28.0 | Apache-2.0 | runtime | Zip central directories for the OOXML/ODF checks at upload (ADR-0029) | 2025-07-26; Apache, active | `java.util.zip.ZipInputStream` (local headers only, easier to fool); Tika zip-commons (may spool plaintext to temp files) |
| Apache POI (`poi-ooxml`) | 6.0.0 | Apache-2.0 | runtime | Opens and writes .docx when templates are filled (ADR-0048), reads a legacy import's metadata workbook with the streaming `XSSFReader` and writes its template (ADR-0055), under lowered `ZipSecureFile` limits (64 MiB per entry, ratio 100; `PoiLimits`, which also keeps parts above 1 MiB of a package opened from a stream in encrypted temporary files). Pulls XMLBeans 5.4.1, `poi-ooxml-lite`, Commons Collections 4, Commons Math 3, Commons IO and SparseBitSet (Apache-2.0), curvesapi 1.08 (BSD-3-Clause), and raises log4j-api to 2.26.1 (POI logs reach SLF4J through Boot's bridge) | 2026-10-19 on Central; Apache PMC, active. Verified 2026-11-15 | POI 5.5.1 (also passes the E03 spike; 6.0.0 has more zip hardening); docx4j (JAXB, larger) |
| poi-tl | 1.12.2 | Apache-2.0 | runtime | Fills .docx templates (ADR-0048): tags that survive Word's split runs, headers and footers, repeated table rows. Used only behind `TemplateFiller` (ArchUnit), with our own lookup of pre-formatted text instead of its expression engines (no SpEL, no reflection); picture, table, list and include tags refused; Batik excluded. Built against POI 5.2.2; the E03 T1 spike confirmed it on POI 6.0.0 | 2024-01-25, no release since; master active to 2026-10-13; effectively one maintainer. Pinned, with a same-syntax engine of our own on POI as the fallback | Own engine on POI with the same tags; docx4j with content controls (admins need the Developer tab); office-stamper (SpEL) |
| Apache Commons CSV | 1.14.1 | Apache-2.0 | runtime | Reads a legacy import's CSV metadata (ADR-0055) with a strict profile: RFC 4180 quoting, a required header without duplicate or blank names, no lenient end of file or trailing data, a row cap, UTF-8 decoded strictly by our reader (Commons IO's `BOMInputStream`). Used only in the imports module's reader, on its bounded parse pool. Its only dependencies, Commons IO and Commons Codec, are already in the build. In the build for tests since the E06 T1 spike, a runtime dependency since E06 T5 | 2025-07-27 (the latest release); Apache Commons PMC, active. Verified 2026-11-16 | FastCSV (single maintainer, latest release under two weeks old at planning); hand-written RFC 4180 parser (more risk) |
| ical4j (`org.mnode.ical4j:ical4j`) | 4.4.0 | BSD-3-Clause (POM: "iCal4j - License", the BSD-3-Clause text) | runtime | Writes and validates meeting invitation files (ADR-0063): REQUEST, CANCEL and PUBLISH, strict validation with its iTIP method rules before a file is queued. Used only in `com.memo.meeting.internal.ical` (ArchUnit). `ical4j.properties` switches its tzurl.org updater off; the VTIMEZONE is built from the JVM's zone rules and DTSTART/DTEND carry `java.time`'s local times, because the E05 T1 spike found ical4j re-expressing a `ZonedDateTime` in its own, stale zone data (America/Sao_Paulo); its own folding counts characters, so memo folds at 75 octets itself | 2026-10-02; ical4j project, active (last push 2026-11-13, 843 stars) | biweekly (one maintainer, no release since 2024; kept as the test-only second parser); hand-written writer (no validator) |
| ThreeTen-Extra (`org.threeten:threeten-extra`) | 1.11.0 | Apache-2.0 | runtime | Date-time types ical4j needs (it asks for 1.8.0); already on the runtime classpath through CEL (ADR-0039), resolved to 1.11.0 | 2026-10-15; Stephen Colebourne (JSR-310 author), active | — (transitive) |
| SecLists `Pwdb_top-1000000.txt` (data, bundled as a Bloom filter) | commit `12274c9` | MIT | runtime | Offline common-password check (ADR-0023); rebuilt by `updateBreachedPasswords`, input pinned by SHA-256 | active community list | Hosted HIBP API (network call, forbidden); full HIBP corpus (optional range files, customer-mounted) |
| FasterXML java-uuid-generator (JUG) | 5.2.0 | Apache-2.0 | runtime | UUIDv7 ids (`TimeBasedEpochGenerator`, ADR-0008) | 2025-12; FasterXML, active | uuid-creator (single maintainer); hand-written |
| jOOQ codegen + meta | 3.21.9 (Boot-managed) | Apache-2.0 | dev-only | Generates committed jOOQ sources in `JooqCodegenTest` (ADR-0007) | active | jOOQ Gradle plugin at compile time |
| Kotest property (`io.kotest:kotest-property`) | 6.3.0 | Apache-2.0 (POM, Maven Central, verified 2026-12-20) | dev-only | Every property test (owner, 2026-12-20, E05 L7): generators and `checkAll` inside JUnit 5 tests, 1,000 iterations in PR and 100,000 nightly (`-PpropertyIterations`). Brings Kotest's assertions, common and framework-engine (no JUnit engine registered), rgxgen, classgraph, java-diff-utils and xmlutil onto the test classpath only. Replaced jqwik in E05 T1b (2026-12-20; every property test converted, jqwik removed, ADR-0008 amendment) | 2026-12-18 (6.3.0, Maven Central metadata); the Kotest organisation, active | jqwik (its maintainer asks AI coding agents not to use it from 1.10) |
| Jazzer (`jazzer-junit`) | 0.30.0 | Apache-2.0 | dev-only | Coverage-guided fuzzing of the upload path (and, since Phase 3 E06, the legacy import's workbook and CSV readers): regression inputs in PR runs, time-boxed fuzzing nightly (TESTING_STRATEGY §3.6) | 2026-02-24; Code Intelligence, open source again after a pause in 2025; runs in OSS-Fuzz | JQF/Zest (less active); jqwik generators only (not coverage-guided) |
| biweekly (`net.sf.biweekly:biweekly`) | 0.6.8 | BSD-2-Clause (POM: "FreeBSD License") | dev-only | An independent second iCalendar parser in the invitation tests (ADR-0063): every golden and generated file must read the same METHOD, UID, SEQUENCE, DTSTART, DTEND, TZID, STATUS and ATTENDEE as in ical4j. Known limit (E05 T1): it assumes one hour of daylight saving, so instants in Australia/Lord_Howe or Antarctica/Troll summer time are checked through ical4j only | 2024-01-07; one maintainer (mangstadt), repository active to 2026-11-14; test-only, so the single-maintainer rule does not apply | ical4j's own parser only (would forgive its own writer's mistakes) |
| vinnie (`com.github.mangstadt:vinnie`) | 2.0.2 | MIT | dev-only | vCard/iCalendar line reader used by biweekly (transitive) | 2018-04-07; same maintainer, stable | — (transitive) |
| PIT (`pitest`) | 1.30.1 | Apache-2.0 | dev-only | Mutation testing of the pure cores of critical modules, nightly, threshold 70 % (TESTING_STRATEGY §4); starts with the workflow engine (Phase 2 E01) | 2026-10-14 (1.30.2 of 2026-11-05 skipped as too new); hcoles, steady releases since 2010 | Major (inactive); none other mature on the JVM |
| PIT JUnit 5 plugin (`pitest-junit5-plugin`) | 1.2.3 | Apache-2.0 | dev-only | Runs JUnit 5 tests (the property tests included) under PIT | 2025-05-20; pitest organisation, releases when JUnit changes | — (required by PIT for JUnit 5) |
| Gradle PIT plugin (`info.solidsoft.pitest`) | 1.19.0 | Apache-2.0 | dev-only | `pitest` Gradle task and configuration | 2026-03-29; szpak, the standard Gradle integration | A `JavaExec` task over the PIT command line (fallback if the plugin lags Gradle) |
| JUnit Jupiter | 6.0.3 (Boot-managed) | EPL-2.0 | dev-only | Test framework | active | — |
| AssertJ | 3.27.7 (Boot-managed) | Apache-2.0 | dev-only | Assertions | active | Kotest assertions (decided in E02, ADR-TL) |
| MockK | 1.14.11 | Apache-2.0 | dev-only | Mocks at boundaries only | 2026-05; active | Mockito-Kotlin |
| Testcontainers (junit-jupiter, postgresql) | 2.0.5 (Boot-managed) | MIT | dev-only | Real dependencies in tests | 2026-04; active | — |
| ArchUnit | via Spring Modulith | Apache-2.0 | dev-only | Architecture rules | 2026-09; active | — |

## Build tooling

| Name | Version | License | Scope | Purpose | Maintenance | Alternatives considered |
|---|---|---|---|---|---|---|
| Gradle (wrapper) | 9.8.1 | Apache-2.0 | dev-only | Build | 2026-10-07; active | Maven (no KMP) |
| foojay toolchain resolver | 1.0.0 | Apache-2.0 | dev-only | Provisions JDK 25 | 2025-05; stable | Preinstalled JDKs only |
| ktlint (via org.jlleitschuh.gradle.ktlint 14.2.0) | 1.8.0 | MIT | dev-only | Kotlin formatting and style. The same version's CLI (`com.pinterest.ktlint:ktlint-cli`, the backend's locked `ktlintCli` configuration) lints the staged files in the pre-commit hook (2026-12-06) | 2025-12 / 2026-03; active | Spotless + ktlint |
| detekt | **2.0.0-alpha.6** (pre-release, pinned) | Apache-2.0 | dev-only | Kotlin static analysis | 2026-08-04; active | detekt 1.23.8 (Feb 2025) embeds Kotlin compiler 2.0.21 and cannot analyse Kotlin 2.4 code. The 2.0 alpha embeds 2.4.10. Justification: dev-only, pinned, does not affect the shipped artifact; move to 2.0.0 GA when released |

## Web

| Name | Version | License | Scope | Purpose | Maintenance | Alternatives considered |
|---|---|---|---|---|---|---|
| React / React DOM | 19.3.0 | MIT | runtime | UI | 2026-10; Meta, very active | — (locked) |
| @tanstack/react-router | 1.170.44 | MIT | runtime | SPA routing (file-based) | 2026-10; very active | — (locked) |
| @tanstack/react-query | 5.104.2 | MIT | runtime | Server state | 2026-10; very active | — (locked) |
| react-intl / @formatjs/cli | 12.1.4 / 6.16.34 | BSD-3-Clause / MIT | runtime / dev-only | ICU i18n, extraction, pseudo-locales, verify (ADR-0010) | 2026-10; FormatJS, very active | i18next + ICU, Lingui |
| pdfjs-dist | 6.5.438 | Apache-2.0 | runtime | Previews of PDFs and PDF renditions on a canvas (ADR-0045), loaded only when a preview opens; worker from our own origin, `useWasm: false`, no XFA, no scripting, so the CSP is unchanged | 2026-12-21 (6.5.438 of 1 Nov, after its bake period: fixes destroying a document during a pending range request, which the book viewer's idle close does; Phase 5 E03 T5); Mozilla, very active | The browser's PDF viewer in a frame (needs frame/object CSP changes, uneven on phones); page images rendered on the server |
| diff (jsdiff) | 9.0.0 | BSD-3-Clause | runtime | Comparing two versions' text in a worker, lines then words, with a time and edit budget (design E02 §3) | 2026-04-13; active | diff-match-patch (archived); react-diff-viewer (injects styles, breaks the CSP) |
| Tiptap (`@tiptap/core`, `react`, `pm`, `starter-kit`, `extension-mention`, `suggestion`) | 3.32.2 | MIT | runtime | The note editor (ADR-0049): exactly the `noteDoc/v1` nodes, `injectCSS: false` with its core rules in our stylesheet (CSP unchanged), `https:` links only, mentions; loaded only where a note or remark is written. Pulls ProseMirror (prosemirror-* , MIT), orderedmap, rope-sequence, w3c-keyname and linkifyjs (MIT). Only public `@tiptap/*` packages, never the paid registry | 2026-10-30 (3.32.3 to 3.34.0 skipped until they are two weeks old); ueberdosis, very active, MIT core | ProseMirror alone (we would rebuild the toolbar, input rules and mentions); Lexical (no stable mention plugin, JSON not ProseMirror); Slate (beta) |
| recharts / react-is | 3.10.1 / 19.3.0 | MIT / MIT | runtime | The approvals dashboard's charts (E05 T7): SVG with value labels, every chart also shown as a table; loaded only on the dashboard route. `react-is` is its peer, pinned to our React version. Pulls @reduxjs/toolkit, immer, reselect, decimal.js-light, es-toolkit, eventemitter3 and victory-vendor (d3 parts) (MIT/ISC/BSD-3-Clause) | 2026-07-25; recharts, very active | Hand-drawn SVG (axes, ticks and RTL by hand); Chart.js (canvas, needs a table for every reading anyway, weaker RTL); visx (lower level, more code) |
| @base-ui/react | **1.9.0 (exact pin)** | MIT | runtime | The redesign's primitives under shadcn/ui (ADR-0071): dialogs, sheets, drawer, select, combobox, menus, popover, tooltip, toast, OTP field, scroll area. Under `<CSPProvider disableStyleElements>` it injects no `<style>` (CSP unchanged; web redesign E01 T1 spike). Tree-shaken per component; loaded only by the pages that use one (the first route takes only `CSPProvider` and `DirectionProvider`, about 1 KB gzip). Pulls @base-ui/utils 0.5.0 and reselect 5.3.0 (MIT); its floating-ui and use-sync-external-store were already in the lockfile | 2026-10-09; MUI team, very active (1.0.0 to 1.9.0 in its changelog, 1.9.0 is the latest); shadcn's default library since July 2026 | Radix (scroll lock injects `<style>`, ADR-0021; `radix-ui` 1.8.1, which carried our menus and tabs until the redesign, was removed in web redesign E02 T7); React Aria (also a shadcn base, `-b aria`; not checked against the CSP); our own `<dialog>` surfaces (kept as the fallback) |
| react-day-picker | **10.0.2 (exact pin)** | MIT | runtime | shadcn's Calendar (date picker): grid with keyboard navigation, date-fns locales (Arabic), `dir="rtl"`; renders through our classes, injects no styles (E01 T1). Pulls @date-fns/tz 1.5.0 (MIT) | 2026-09-30 (the latest); gpbl, active | The native date input (no Arabic month names in every browser, no range); Base UI has no calendar |
| date-fns | **4.4.0 (exact pin)** | MIT | runtime | Peer of react-day-picker (and optional peer of Base UI); its locales name months and days in the calendar. Added by the shadcn CLI with Calendar (E01 T1) | 2026-05-29; very active (5.0 in alpha, not taken) | Intl only (react-day-picker needs date-fns) |
| @tanstack/react-table | 9.3.1 | MIT | runtime | List template (`DataTable`): sorting, selection (E01) | 2026-10-12; very active; 9.0 GA 2026-08 | — (locked); v8 frozen since 2025-04 |
| @tanstack/react-form | 1.33.5 | MIT | runtime | Form template state and validation (E01) | 2026-08; very active | — (locked) |
| @fontsource-variable/geist, @fontsource-variable/geist-mono | 5.3.0 | OFL-1.1 (fonts) | runtime (font files) | The redesign's typeface (ADR-0072): Geist for Latin, Cyrillic and Vietnamese, Geist Mono for references, hashes and codes; variable (`wght`, one file per script for every weight), self-hosted for `font-src 'self'`; licence exception in `ci/license-exceptions.json`, OFL text shipped at `/licenses/`. Web redesign E01 T3 | 2026-07-19; Fontsource, active; the fonts from vercel/geist-font, active | Inter (OFL, no matching mono), IBM Plex Sans (Direction A, replaced), system fonts |
| @fontsource/ibm-plex-sans-arabic | 5.3.0 | OFL-1.1 (fonts) | runtime (font files) | Arabic typeface, 400/500/600 (Geist has no Arabic glyphs; ADR-0072), self-hosted for `font-src 'self'`; licence exception in `ci/license-exceptions.json`, OFL text shipped at `/licenses/`. Its Latin sibling `@fontsource/ibm-plex-sans` was removed in web redesign E01 T3 | 2026-07; active | Noto Sans Arabic (Direction B), system fonts |
| class-variance-authority / clsx / tailwind-merge | 0.7.1 / 2.1.1 / 3.7.0 | Apache-2.0 / MIT / MIT | runtime | shadcn/ui class composition | cva: stable but slow cadence (2024-11); others active | — |
| lucide-react | 1.57.0 | ISC | runtime | Icons | very active | — |
| tailwindcss / @tailwindcss/vite / tw-animate-css | 4.3.3 / 4.3.3 / 1.4.0 | MIT | dev-only | Styling, design tokens (CSS-first) | very active | CSS modules |
| ESLint / @eslint/js / typescript-eslint | 10.12.0 / 10.0.1 / 8.71.2 | MIT | dev-only | Lint (ADR-0009) | very active | Biome |
| eslint-plugin-formatjs / -security / -react-hooks / -react-refresh / @tanstack/eslint-plugin-query | 8.1.1 / 4.2.0 / 7.1.1 / 0.5.7 / 5.104.2 | MIT / Apache-2.0 / MIT / MIT / MIT | dev-only | i18n, security, hooks, HMR, query rules | active | — |
| Prettier / eslint-config-prettier / globals | 3.9.10 / 10.1.8 / 17.13.0 | MIT | dev-only | Formatting | active | Biome |
| @playwright/test | 1.64.0 | Apache-2.0 | dev-only | E2E, visual regression | very active (Microsoft) | Cypress |
| axe-core / @axe-core/playwright | 4.14.0 / 4.13.0 | MPL-2.0 | dev-only | Accessibility checks (component + e2e) | very active (Deque) | Pa11y |
| @lhci/cli | 0.15.1 | Apache-2.0 | dev-only | Lighthouse budgets (nightly) | 2025-06; slower cadence, still the reference CLI | unlighthouse |
| @testing-library/user-event | 14.6.8 | MIT | dev-only | Realistic interaction in component tests | active | — |
| mcr.microsoft.com/playwright image | v1.64.0-noble | Apache-2.0 | dev-only (service) | Linux rendering of visual baselines | very active | — |
| @hey-api/openapi-ts | **0.99.0 (exact pin, pre-1.0)** | MIT | dev-only (generates runtime code) | Typed client + TanStack Query options from the contract | 2026-09-30; active. Pre-1.0 is justified by the locked decision (`AGENTS.md §2`); generated output is committed and the drift is checked in CI | openapi-typescript + openapi-fetch |
| @tanstack/router-plugin | 1.168.45 | MIT | dev-only | Route tree generation | 2026-10; active | — |
| TypeScript | 6.0.3 | Apache-2.0 | dev-only | Type checking | 2026-04. TS 7.0.2 (native) exists but typescript-eslint supports `<6.1` (ADR-0002) | TS 7 later |
| Vite / @vitejs/plugin-react | 8.3.4 / 6.1.2 | MIT | dev-only | Dev server and bundler | 2026-10; very active | — |
| Vitest | 5.0.4 | MIT | dev-only | Unit and component tests | 2026-10; active | Jest |
| @testing-library/react / jest-dom | 16.3.3 / 7.0.1 | MIT | dev-only | Component testing | active | — |
| jsdom | 30.1.2 | MIT | dev-only | DOM for tests | active | happy-dom |
| MSW | 3.0.3 | MIT | dev-only | Network mocking typed from generated types | 2026-10; active | — |
| @types/node, @types/react, @types/react-dom | 24.19.2 / 19.3.0 / 19.3.0 | MIT | dev-only | Types | active | — |
| Node.js | 24 LTS | MIT | dev-only | Toolchain runtime | active LTS | — |
| pnpm | 10.18.1 | MIT | dev-only | Package manager | active | — (locked) |
| @xyflow/react (React Flow) | 12.12.1 | MIT | runtime | The workflow builder's diagram (Phase 2 E06, ADR-0042); loaded only on the workflow definition page | 2026-11-02; very active (11 stable releases in 2026), webkid; Pro is support and examples only, the badge stays | elkjs-based own canvas (more code); form-only editor (misses the visual scope) |
| @dagrejs/dagre | 3.1.3 | MIT | runtime | Top-down automatic layout of the builder's diagram; positions are never stored (ADR-0042) | 2026-10-24; active (2.0 to 3.1 in 11 months), three maintainers | elkjs 0.12 (EPL-2.0, about 28 times larger, asynchronous) |
| @dnd-kit/core | **6.3.1 (exact pin)** | MIT | runtime | The agenda builder's drag layer (Phase 4 E03 T7, research R1): a visible handle per row, the keyboard sensor (Space, arrows, Space) and live-region announcements in the reader's language. Dragging is an extra: every move is also a Move-menu command calling the same endpoint (WCAG 2.2 SC 2.5.7), so the layer can be swapped. Injects no `<style>` (styles through React's `style`, CSP unchanged); loaded only with the builder. T7 spike: works under React 19.3 in StrictMode (`dnd.test.tsx`). Pulls @dnd-kit/accessibility 3.1.1 (MIT) and tslib (0BSD) | 2024-12-05; the legacy line has had no release for about 23 months while the maintainer works on the 0.x `@dnd-kit/react`; repository active (last push 2026-10-31), about 17.8k stars. Accepted because dragging is never the only way to move | `@dnd-kit/react` 0.5.3 (pre-1.0, API changes between minors; re-check at 1.0); menu commands only (no drag) |
| @dnd-kit/sortable | **10.0.0 (exact pin)** | MIT | runtime | Sortable lists of the agenda builder (a section's items, an item's sub-items), `sortableKeyboardCoordinates` for the keyboard sensor | 2024-12-04; as @dnd-kit/core; peer `@dnd-kit/core ^6.3.0` | as @dnd-kit/core |
| @dnd-kit/utilities | **3.2.2 (exact pin)** | MIT | runtime | `CSS.Translate` for the dragged row's transform | 2023-11-06; as @dnd-kit/core | — (part of the same line) |
| fast-check | 4.10.2 | MIT | dev-only | Property-based tests of the builder's model, layout and (later) edits and diff | 2026-09-19; very active, one main maintainer | Hand-written example tables (miss edge cases) |
| @fast-check/vitest | 0.5.0 | MIT | dev-only | `test.prop` for Vitest, with replayable seeds | 2026-09-11; same maintainer; peer Vitest 5 | fast-check's `fc.assert` alone (works; less readable) |

## Mobile apps (`mobile/` build, Phase 6)

Verified 2026-12-30 in Google's and Maven Central's metadata and each POM's licence. None of these is in the backend or the web.

| Name | Version | License | Scope | Purpose | Maintenance | Alternatives considered |
|---|---|---|---|---|---|---|
| Android Gradle plugin | 9.5.3 | Apache-2.0 | dev-only | Builds the Android app | 2026-11-25; Google, very active | — |
| SKIE (`co.touchlab.skie`) | 0.10.17 | Apache-2.0 | dev-only (adds Swift code to the framework) | The core as Swift expects it: async, enums, flows (ADR-0091). Analytics off | 2026-12-16; Touchlab, active | Kotlin's Swift export (not stable); KMP-NativeCoroutines (annotations on every call) |
| kotlinx-coroutines | 1.11.0 | Apache-2.0 | runtime | Asynchronous calls | 2026-05-09; JetBrains, very active | — |
| kotlinx-serialization-json | 1.13.0 | Apache-2.0 | runtime | JSON in the shared core | 2026-11-12; JetBrains, very active | Moshi, Jackson (JVM only) |
| Ktor client (core, okhttp, darwin; mock in tests) | 3.6.3 | Apache-2.0 | runtime / dev-only | HTTP over OkHttp on Android and NSURLSession on iOS | 2026-12-18; JetBrains, very active | A client per platform (two implementations of tokens and retries) |
| OkHttp (through Ktor) | 5.5.1 | Apache-2.0 | runtime | HTTP on Android | Square, active | — |
| Okio (fakefilesystem in tests) | 3.18.2 | Apache-2.0 | runtime / dev-only | Files and SHA-256 in the shared core (ADR-0092) | 2026-09-05; Square, active | kotlinx-io (no random access to files) |
| Jetpack Compose (BOM; ui, foundation, material3) | 2026.12.00 | Apache-2.0 | runtime | The Android app's screens | 2026-12-02; Google, very active | Android views (more code) |
| Compose UI test, accessibility (`ui-test-junit4-accessibility`), with Google's Accessibility Test Framework | BOM; 4.1.1 | Apache-2.0 | test | Names, sizes and contrast on every page of the emulator journeys | 2026-12-31 (POM on Google Maven); Google | Checks of our own (used beside it on the pretended phone) |
| AndroidX activity, lifecycle, core | 1.13.1, 2.11.1, 1.20.0 | Apache-2.0 | runtime | The Android app's frame | 2026-12; Google, very active | — |
| AndroidX Browser | 1.10.0 | Apache-2.0 | runtime | Signing in in the system's browser (RFC 8252) | 2026-03-25; Google, active | A web view (forbidden for sign-in by RFC 8252) |
| AndroidX Biometric | 1.4.0 | Apache-2.0 | runtime | The fingerprint and face prompt on Android 10 and later | 2026-12-02; Google, active | The platform's own prompt (differs by version) |
| CameraX (camera2, lifecycle, compose) | 1.7.0 | Apache-2.0 | runtime | Scanning the address | 2026-11-18; Google, very active | ML Kit scanner (needs Google Play services) |
| Guava (through CameraX) | 33.7.2-android | Apache-2.0 | runtime | Held above CameraX's own 33.2.1, which has CVE-2026-102554 | Google, active | Waiting for CameraX (leaves a known weakness in the app) |
| Firebase Cloud Messaging (`firebase-messaging`) | 26.0.3 | Apache-2.0; its Google Play services parts under the Android SDK licence (exceptions in `ci/license-exceptions.json`) | runtime, Android app only | Receiving notifications while the app is closed (ADR-0091, ADR-0093). Off until the person asks for them; no analytics | 2026-12-09; Google, very active | UnifiedPush (needs another app on each phone); a connection kept open (Android stops it) |
| Robolectric | 4.18.1 | MIT | dev-only | Android screens' tests without an emulator | 2026-11-19; active | Emulator only (slower) |
| AndroidX Test (ext junit, runner) | 1.3.0, 1.7.0 | Apache-2.0 | dev-only | Tests on an emulator | 2025-07-30; Google, active | — |

ZXing (above) also reads the QR code in the Android app.

## Services (separate, unmodified processes)

| Name | Version | License | Purpose | Obligations / notes | Maintenance |
|---|---|---|---|---|---|
| PostgreSQL | 18.6 | PostgreSQL License | Database | — | active |
| SeaweedFS | 4.48 | Apache-2.0 | S3 object storage (default server) | — | 2026-09-28; very active |
| ONLYOFFICE Docs | 10.0.0.1 (2026-10-12; was 9.4.0.1 until Phase 3 E02 T1) | AGPL-3.0 + additional terms | Document editing and conversion | **AGPL**: runs as a separate, unmodified service. If we distribute it on-prem, we must provide its source or point to it and keep its notices: source of the pinned release at https://github.com/ONLYOFFICE/DocumentServer (tag `v10.0.0.1`), named in the runbook `docs/runbooks/document-editing.md`. Used through its public editor API and JWT only, no change to its code or branding (ADR-0037). No connection limit in the Community edition since 9.4; our own cap is `memo.docedit.max-sessions-per-tenant`. 10.0 fixes more than 40 security issues in conversion and macros, and restructured the additional terms (ADR-0047). Hardened by `deploy/onlyoffice/local-production-linux.json`. **Legal review is required before on-prem distribution** (`MASTER_PLAN §5`; brief: `docs/legal/onlyoffice-licence-brief.md`) | active |
| Apache Tika server (`apache/tika`, standard image) | 4.2.0 (2026-10-28) | Apache-2.0 | Text of documents for comparison and search (ADR-0045) | Separate, unmodified service on an internal network with no egress; no authentication of its own, so reachable from the backend only. Limits in `deploy/tika/tika-config.json` (forked parsing, 120 s tasks, 1 GiB fork heap, only `/tika`). No OCR or model parsers configured | Apache, active; monthly releases |
| ClamAV | 1.5.4 | GPL-2.0 | Malware scanning | **GPL**: separate, unmodified service; same obligations as above. freshclam needs outbound access, so air-gapped installs need a mirror | active (Cisco Talos) |
| Mailpit | v1.31.5 | MIT | Local mail catcher (dev only) | — | weekly releases |
| amazon/aws-cli image | 2.37.13 | Apache-2.0 | Bucket bootstrap job | — | very active |
| alpine/socat image | 1.8.1.1 | GPL-2.0 (socat) | Dev-only TCP gateway into the internal ONLYOFFICE network | dev-only, unmodified | active |

## Supply chain and build tooling (E04)

| Name | Version | License | Scope | Purpose | Maintenance | Alternatives considered |
|---|---|---|---|---|---|---|
| CycloneDX Gradle plugin | 3.5.1 | Apache-2.0 | dev-only | Backend/shared SBOM (ADR-0013) | 2026-10-09; active | Syft |
| SpotBugs / spotbugs-gradle-plugin / FindSecBugs | 4.10.5 / 6.5.13 / 1.14.0 | LGPL-2.1 / Apache-2.0 / LGPL-3.0 | dev-only (separate analysis tool) | JVM bytecode bug + security patterns | active / active / 2025-04 (slower cadence) | — |
| Trivy (container) | 0.75.0 | Apache-2.0 | dev-only (service) | Vulnerabilities (SBOM, images, lockfiles), IaC misconfiguration | 2026-10-01; very active | OWASP Dependency-Check, Grype |
| Semgrep CE (container) | 1.180.0 | LGPL-2.1 (engine) | dev-only (separate CLI) | SAST with custom rules | 2026-10-07; very active | CodeQL (GitHub-only) |
| gitleaks (container) | 8.30.1 | MIT | dev-only | Secret scanning | 2026-03; active | trufflehog |
| actionlint (container) | 1.7.12 | MIT | dev-only | Workflow lint (+shellcheck) | 2026-03; active | — |
| cosign | 3.1.3 | Apache-2.0 | dev-only (release) | Image signing + attestations, offline verification (ADR-0012) | 2026-08; very active (Sigstore) | Notation |
| lefthook | 2.1.17 | MIT | dev-only | Pre-commit hooks | very active | husky + lint-staged |
| Renovate (GitHub App) | hosted | AGPL-3.0 (service, not linked) | dev-only (service) | Dependency update PRs (ADR-0014) | very active | Dependabot |
| gcr.io/distroless/java25-debian13:nonroot | digest-pinned | Apache-2.0 (+ Debian package licences) | runtime base image | Backend runtime (ADR-0012) | Google, rebuilt continuously | Temurin JRE, Chainguard |
| eclipse-temurin:25-jre-noble | digest-pinned | GPLv2+CE | build stage only | Layer extraction | active | — |
| nginxinc/nginx-unprivileged | 1.31.6-alpine3.24 (digest) | BSD-2-Clause (nginx) | runtime base image | SPA static server + /api proxy | active | Caddy |
| node | 24.21.0-alpine3.24 (digest) | MIT | build stage only | Renders nginx security headers | active | — |

Guava is pinned to 33.7.2-jre in `build-logic` (CVE-2026-102554), for the build plugins only; it does not ship. Remove the pin once the plugins pull 33.7.2 or later.

Held above what other tools ask for, none of it shipped (nightly re-scan, 2027-01-02): in Android's lint, Guava 33.7.2-jre and Bouncy Castle (the backend's version); in the emulator tests, jsoup 1.23.2 (MIT, CVE-2026-75140); in the load tests, brotli4j 1.24.0 (Apache-2.0, GHSA-x524-jrqf-vwq6).

## Environments, deployment and operability (E05)

| Name | Version | License | Scope | Purpose | Maintenance | Alternatives considered |
|---|---|---|---|---|---|---|
| spring-boot-starter-actuator | 4.1.1 (Boot) | Apache-2.0 | runtime | Liveness/readiness probes on the management port | very active | — |
| spring-boot-starter-opentelemetry | 4.1.1 (Boot) | Apache-2.0 | runtime | OTel traces/metrics/logs via Micrometer (export off by default, ADR-0016) | very active | OTel Java agent |
| Gatling + Gradle plugin | 3.16.0 | Apache-2.0 | dev-only | Performance simulations (`perf/`) | 2026-09-29; active | k6 (AGPL), JMeter |
| OWASP ZAP (container) | 2.17.0 | Apache-2.0 | dev-only (service) | DAST baseline | 2025-12; active | Nuclei |
| Helm | 4.3.0 | Apache-2.0 | dev-only | Chart lint/template/install | 2026-09; very active | Kustomize |
| kubeconform | 0.8.0 | Apache-2.0 | dev-only | Manifest schema validation | 2026-06; active | kubeval (archived) |
| kind | 0.33.0 | Apache-2.0 | dev-only | Throwaway Kubernetes for chart tests | 2026-08; active | k3d |
| Ansible (ansible-core / ansible-lint) | 2.21.5 / 26.10.1 | GPL-3.0 (separate tool, not linked) | dev-only | VM provisioning (ADR-0015) | very active | OpenTofu, cloud-init |
| Ansible collections community.general / ansible.posix (from github.com/ansible-collections, by commit) | 14.1.0 / 2.2.2 | GPL-3.0 (tool plug-ins) | dev-only | ufw, authorized_key | active | — |
| Caddy (container) | 2.11.7 | Apache-2.0 | service (VM edge) | TLS termination for dev/staging | 2026-10; very active | nginx + certbot, Traefik |
| python:3.13-slim (container) | 3.13 | PSF-2.0 | dev-only | Local Ansible lint runs | active | — |

## CI

| Name | Version (SHA-pinned) | License | Purpose |
|---|---|---|---|
| actions/checkout | v7.0.1 | MIT | Checkout |
| actions/setup-java | v6.0.1 | MIT | JDK for Gradle |
| actions/setup-node | v7.1.0 | MIT | Node |
| gradle/actions/setup-gradle | v6.4.0 | MIT | Gradle caching |
| pnpm/action-setup | v6.1.0 | MIT | pnpm |
| actions/upload-artifact | v7.0.2 | MIT | Artefacts between jobs, reports |
| actions/download-artifact | v8.0.2 | MIT | Artefacts between jobs |
| actions/cache (restore, save) | v6.1.0 | MIT | The backend test shards' dependencies, resolved once by `backend-deps` (E10 C28) |
