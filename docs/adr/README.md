# Architecture decision records

We use the MADR format (see [0001](0001-record-architecture-decisions.md)). Start every new ADR from [template.md](template.md).

| # | Title | Status | Date |
|---|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions with MADR | accepted | 2026-10-14 |
| [0002](0002-toolchain-baseline.md) | Toolchain baseline | accepted | 2026-10-14 |
| [0003](0003-developer-entry-point.md) | Cross-platform developer entry point (`pnpm dev`) | accepted | 2026-10-14 |
| [0004](0004-gradle-build-structure.md) | Gradle build structure | accepted | 2026-10-14 |
| [0005](0005-seaweedfs-dev-topology-and-bucket-bootstrap.md) | SeaweedFS dev topology and object-lock bucket bootstrap | accepted | 2026-10-14 |
| [0006](0006-database-roles-and-rls-conventions.md) | Database roles, RLS policy conventions and tenant-context semantics | accepted | 2026-10-14 |
| [0007](0007-jooq-codegen-and-flyway-layout.md) | jOOQ edition, code generation pipeline and per-module Flyway layout | accepted | 2026-10-14 |
| [0008](0008-backend-test-libraries.md) | Backend test libraries (assertions, property-based testing, ids) | accepted | 2026-10-14 |
| [0009](0009-web-lint-and-format.md) | Web lint and format: ESLint + Prettier | accepted | 2026-10-14 |
| [0010](0010-web-i18n.md) | Web internationalisation: react-intl (FormatJS) | accepted | 2026-10-14 |
| [0011](0011-ci-platform-and-stages.md) | CI platform, runner model and pipeline stages | accepted | 2026-10-14 |
| [0012](0012-container-images-and-signing.md) | Container base images and image signing | accepted | 2026-10-14 |
| [0013](0013-supply-chain-scanning.md) | Supply-chain scanning stack | accepted | 2026-10-14 |
| [0014](0014-dependency-update-bot.md) | Dependency update bot: Renovate | accepted | 2026-10-14 |
| [0015](0015-environments-iac-and-deployment.md) | Environments, IaC and deployment topology | accepted | 2026-10-14 |
| [0016](0016-operability-baseline.md) | Operability baseline: structured logs, correlation id, OpenTelemetry, probes, migration job | accepted | 2026-10-14 |
| [0017](0017-tenant-context-propagation.md) | Tenant context propagation | accepted | 2026-10-18 |
| [0018](0018-background-jobs-db-scheduler.md) | Background jobs with db-scheduler | accepted | 2026-10-18 |
| [0019](0019-audit-store.md) | Audit store: same-transaction hash chain, verification and anchoring | accepted | 2026-10-18 |
| [0020](0020-cache-invalidation-listen-notify.md) | Caffeine caches with LISTEN/NOTIFY invalidation | accepted | 2026-10-18 |
| [0021](0021-modal-dialogs-native-dialog.md) | Modal surfaces on the native `<dialog>` element, no style nonce | accepted | 2026-10-18 |
| [0022](0022-tenant-resolution-and-accounts.md) | Tenant resolution from the host name; one account per tenant | accepted | 2026-10-18 |
| [0023](0023-local-authentication-and-sessions.md) | Local authentication and server-side sessions for the SPA | accepted | 2026-10-18 |
| [0024](0024-totp-mfa-and-step-up.md) | TOTP multi-factor authentication, recovery codes and step-up | accepted | 2026-10-18 |
| [0025](0025-rate-limiting.md) | Rate limiting with Bucket4j on PostgreSQL | accepted | 2026-10-18 |
| [0026](0026-org-model.md) | Org model: units tree, positions, effective-dated assignments | accepted | 2026-10-29 |
| [0027](0027-authorisation-model.md) | Authorisation: permission catalogue, roles, policy service, SQL pushdown | accepted | 2026-10-29 |
| [0028](0028-envelope-encryption.md) | Envelope encryption of files: Tink streaming AEAD with per-tenant keysets | accepted | 2026-11-02 |
| [0029](0029-upload-pipeline-and-downloads.md) | Upload pipeline (detection, scanning, limits) and streamed range downloads | accepted | 2026-11-02 |
| [0030](0030-notifications-and-email-delivery.md) | Notifications: in-app centre, email through tenant relays, localised templates | accepted | 2026-11-05 |
| [0031](0031-platform-operator-path.md) | Platform operator path: separate host, accounts and session; platform scope only | accepted | 2026-11-08 |
| [0032](0032-terminology-overrides.md) | Tenant terminology overrides as term arguments | accepted | 2026-11-08 |
| [0033](0033-audit-viewer-and-export.md) | Audit query API, viewer and verifiable export | accepted | 2026-11-08 |
| [0034](0034-own-workflow-engine.md) | Our own workflow engine on PostgreSQL, subject-agnostic | accepted | 2026-11-09 |
| [0035](0035-workflow-data-model-and-concurrency.md) | Workflow data model: instances, rounds, steps, tasks; guarded transitions with idempotency keys | accepted | 2026-11-09 |
| [0036](0036-memo-documents-binding-and-approval-step-up.md) | Memo documents: version binding, lock during review, step-up on approve | accepted | 2026-11-09 |
| [0037](0037-onlyoffice-editing-integration.md) | In-browser editing through ONLYOFFICE behind an editor adapter | accepted | 2026-11-11 |
| [0038](0038-workflow-definitions-versioning-and-migration.md) | Workflow definitions: JSON graph, schema, maker-checker lifecycle, pinning and admin migration | accepted | 2026-11-11 |
| [0039](0039-condition-language-cel.md) | Condition language: CEL with declared attributes, no macros, recorded evaluations | accepted | 2026-11-11 |
| [0040](0040-assignee-resolution-queues-doa-and-acting-for.md) | Assignee resolution, queues, DoA rules, separation of duties and acting for | accepted | 2026-11-12 |
| [0041](0041-timers-slas-escalation-and-business-calendars.md) | Timers, SLAs, escalation and business calendars | accepted | 2026-11-13 |
| [0042](0042-visual-workflow-builder.md) | Visual workflow builder: React Flow over the same body, server-side validation and simulation, structural diff | accepted | 2026-11-13 |
| [0043](0043-memo-type-versions-and-metadata.md) | Memo-type versions with maker-checker, metadata fields, pinning at submit, fields as workflow attributes | accepted | 2026-11-14 |
| [0044](0044-memo-numbering.md) | Memo numbering: formats in the type version, series counters, taken at submit or approval, voids and register | accepted | 2026-11-14 |
| [0045](0045-document-renditions-and-text-extraction.md) | Document renditions and text extraction: background jobs, ONLYOFFICE conversion, a separate Tika server | accepted | 2026-11-14 |
| [0046](0046-memo-attachments.md) | Memo attachments: typed by the tenant, stricter classification only, bound to each submission | accepted | 2026-11-14 |
| [0047](0047-onlyoffice-10-co-editing-and-hardening.md) | ONLYOFFICE 10: co-editing by named co-authors with session-bound keys, spreadsheets, hardening; desktop Word not adopted | accepted | 2026-11-14 |
| [0048](0048-memo-templates.md) | Memo templates: tenant .docx with typed tags, sanitised on upload, filled on the server | accepted | 2026-11-15 |
| [0049](0049-note-sheet.md) | Note sheet: rich remarks as validated JSON in the memo module, append-only, corrections by reference | accepted | 2026-11-15 |
| [0050](0050-memo-access-model-and-copy-to.md) | Memo access: participants, copy-to, shares and unit readers, under clearance, as one SQL filter | accepted | 2026-11-15 |
| [0051](0051-authenticated-approvals-and-stamps.md) | Authenticated approvals (e-signature v1): the authentication context of each decision, shown as a stamp | accepted | 2026-11-15 |
| [0052](0052-generated-pages-rendering.md) | Generated pages: one rendering interface, PDFBox with an embedded font for English | accepted | 2026-11-15 |
| [0053](0053-final-rendition-pdfa.md) | Final rendition: one PDF/A-2u record per approved memo, validated, locked and re-hashed | accepted | 2026-11-15 |
| [0054](0054-full-text-search.md) | Full-text search: PostgreSQL search tables behind one audited function, OpenSearch only on measured triggers | accepted | 2026-11-15 |
| [0055](0055-legacy-import.md) | Legacy import: a metadata workbook and a folder of originals, a read-only dry run, idempotent rows, legacy numbers outside the register | accepted | 2026-11-16 |
| [0056](0056-forum-types-forums-and-membership.md) | Forum types (reviewed policy templates), forums and membership by term of office; access follows membership | accepted | 2026-11-18 |
| [0057](0057-quorum-rules.md) | Quorum rules: a structured list of conditions, evaluated by one pure function and echoed as a sentence | accepted | 2026-11-18 |
| [0058](0058-waiting-forum-step.md) | The waiting forum step: a memo waits at an escalate-to-forum step (wait: true) until the committee decides; fixed outcome effects | accepted | 2026-11-18 |
| [0059](0059-forum-submissions-and-triage.md) | Forum submissions: a referral row per escalation, direct papers as memos, secretary triage, forum officers as memo readers | accepted | 2026-11-18 |
| [0060](0060-meetings-and-the-agenda-model.md) | Meetings and the agenda model: a working draft and immutable published revisions; sections, items and sub-items; consent sections; chair agreement and late papers | accepted | 2026-11-18 |
| [0061](0061-meeting-papers-and-access.md) | Meeting papers: pinned file versions served by the meeting module after one access rule with the recusal hook; members read papers, not the memo | accepted | 2026-11-18 |
| [0062](0062-conflicts-of-interest-and-recusal.md) | Conflicts of interest: per-item declarations (by the member, on their behalf, or carried over), leave-the-room recusal through the one paper rule, fail-closed while the chair rules | accepted | 2026-11-18 |
| [0063](0063-meeting-invitations-icalendar.md) | Meeting invitations: iCalendar REQUEST and CANCEL by email from the tenant's relay (ical4j), one random UID and a sequence per change, one message per person, RSVP in the app | accepted | 2026-11-18 |
| [0064](0064-meeting-attendance-and-quorum.md) | Attendance and quorum at the meeting: an append-only register, live quorum per meeting and item with recusals, snapshots with each decision; alternates count for the number only (amends ADR-0057) | accepted | 2026-11-18 |
| [0065](0065-decisions-and-resolutions.md) | Decisions and resolutions: a decision per item recorded by the secretary with conditions, votes, named dissent and the quorum snapshot; resolution numbers per committee and year in agenda order at the meeting's end; the format code shared with memos, not the counters; memos move on at the meeting's end or at minutes approval | accepted | 2026-11-19 |
| [0066](0066-minutes-drafting-approval-and-record.md) | Minutes: drafted from the committee type's .docx template with a locked content control per item, edited in ONLYOFFICE, approved on a fixed path (chair review, circulation, next meeting or circulation, the chair's authenticated confirmation), kept as a PDF/A-2u record with redacted copies per reader | accepted | 2026-11-19 |
| [0067](0067-action-items.md) | Action items: one accountable owner and a due date, the whole action on the workflow engine as subject `action-item` (owner's step, then verification by someone else), RAG derived per committee type with words and an override, follow-up memos linked both ways, a frozen action taken report under "Matters arising" | accepted | 2026-11-21 |
| [0068](0068-workflow-subject-slots-and-due-times.md) | Workflow engine: assignees named by the subject (slots), due times set by the subject with re-planning, subject-bound definitions with their own checks, the initiator taking part (amends ADR-0038 and ADR-0041, additive) | accepted | 2026-11-21 |
| [0069](0069-decision-register.md) | Decision register: decisions in a search table behind the search module's definer functions, one visibility rule with restricted lines (number only) for recused and restricted items, the viewer's recusals evaluated at query time, XLSX and PDF exports for auditors with the number check | accepted | 2026-11-21 |
| [0070](0070-meeting-analytics.md) | Meeting analytics: five defined measures (attendance, actions overdue and completed on time, time from submission to decision, items deferred, papers on time), computed live per viewer from what they may see, tables shown first | accepted | 2026-11-21 |
| [0071](0071-shadcn-on-base-ui-under-the-strict-csp.md) | shadcn/ui on Base UI under the strict CSP: `CSPProvider disableStyleElements`, Base UI's CSSOM scroll lock, modal surfaces on Base UI with our `<dialog>` as the fallback (amends ADR-0021) | accepted | 2026-11-29 |
| [0072](0072-design-tokens-neutral-palette-and-geist.md) | Design tokens: shadcn's neutral palette in light and dark, a brand primary only at 4.5:1, Geist with IBM Plex Sans Arabic, 32 px desktop controls and 44 px phone targets | accepted | 2026-11-29 |
| [0073](0073-memo-last-seen-and-unread.md) | Last seen and unread on memos: one row per person and memo written by an explicit visit (its id the idempotency key), a memo-level `news_at` set by the changes the "Since you last looked" card lists, a person's own changes not news to them, no backfill (`NULL` is no news) | accepted | 2026-11-30 |
| [0074](0074-notification-context-at-read-time.md) | Notification context at read time: the second line of a notice computed when the list is read, by a source per module that checks the reader's access then; `params` gain ids only (`noteId`, `unitId`), emails and the outbox unchanged | accepted | 2026-12-06 |
| [0075](0075-board-book-compiler.md) | The board book: one immutable book per distinct view of an agenda revision, keyed by the SHA-256 of its plan and reused while the plan is unchanged; the person's current view picks their book; placeholders for lines without the item; compiled by a db-scheduler job in file-backed PDFBox; stored as derived content without the malware scan; plain PDFs with object streams instead of linearising (amends ADR-0029, ADR-0061, ADR-0062) | accepted | 2026-12-20 |
| [0076](0076-voting.md) | Voting: one vote engine for in-meeting votes and circulations (circular resolutions, written consents, approvals; a circulation is a meeting of kind CIRCULATION), pass rules on the committee type, a sealed secret ballot cleared at close, results written into the decision (amends ADR-0056, 0060, 0062, 0064, 0065) | accepted | 2026-12-21 |
| [0077](0077-signatures.md) | Digital signatures: PAdES B-B with EU DSS 6.5.2 embedded; minutes records and resolution extracts signed as separate locked revisions; signers set in the committee type's minutes policy (the workflow `sign` step stays refused); one certificate slot, test certificates from a generator only, signing off (`none`) on real installs until a CA is connected; extension to B-T/B-LT/B-LTA later without re-signing (amends ADR-0028, ADR-0051, ADR-0066) | accepted | 2026-12-20 |
| [0078](0078-watermarked-book-copies.md) | Watermarked book copies: one per person and book, issued when a reader's current key names a READY book they have no copy of, made by a background job from one fetch of the book; the name, revision, issue date and a copy code drawn as text into every page's single content stream (not rasterised); change tags from the reader's previous copy; older copies served only within the reader's view now (amends ADR-0062, ADR-0075) | accepted | 2026-12-20 |
| [0079](0079-real-time-updates-server-sent-events.md) | Real-time updates: one server-sent event stream per tab carrying ids only, fanned out through `LISTEN/NOTIFY` after commit by a batching publisher, polling as the fallback; the presiding chair moves the item in progress (amends ADR-0020, 0030, 0064) | accepted | 2026-12-21 |
| [0080](0080-book-viewer-policy.md) | The book viewer: print and download by a policy on the committee type version (read only, print, print and download; idle minutes), only on the reader's own current copy, printing as recorded page images, the browser's own print showing a sentence; search on the server over the copy's text; the book closed after idling; one open audit (amends ADR-0056, 0062, 0078) | accepted | 2026-12-21 |
| [0081](0081-book-annotations.md) | Book annotations: highlights, notes and ink anchored to the paper page in a normalised upright page frame (integers 0–10,000), carried forward by lookup where the paper version is unchanged; append-only operations with a deterministic fold for 6b; private by default, shared with named readers or the secretary within recusal; never shown to administrators or in search; exported as PDF annotations by incremental save (amends ADR-0062) | accepted | 2026-12-21 |
| [0082](0082-director-mode.md) | Director mode: a per-person presentation mode of the same app (`AUTO`/`ON`/`OFF` on the server, on by default for people who only sit on committees), the director frame on routes that opt in, the larger scale from the root size and the touch sizes with Geist; never an access rule; the book follows the meeting (amends ADR-0072) | accepted | 2026-12-21 |
| [0083](0083-review-rooms.md) | Review rooms: a meeting of kind REVIEW with invitees as its audience, open to them only while open; documents through the book, copies, viewer and annotations unchanged; advisory sign-offs per item in a `room` module (amends ADR-0060, 0061, 0062, 0075, 0081) | accepted | 2026-12-21 |
| [0084](0084-visible-signatures.md) | Visible signatures: one saved picture per person that only they add and use, recorded inside the approval it is given with and drawn on the view and the final PDF, never in the document; places per approval step, from the template or the initiator; the recorded approval stays the proof (adds to ADR-0048, 0051, 0066, 0076; ADR-0077 unchanged) | accepted | 2026-12-24 |
| [0085](0085-meetings-without-a-committee.md) | Meetings without a committee: the same meeting record with an optional committee and otherwise an organiser; seen by the organiser and the people invited only, never through `forums.manage` or `forum.read`; what was agreed per item, shared once and then append-only; handed over to someone invited, by an administrator only when the organiser's account is closed; texts hashed in the audit (amends ADR-0060, 0061) | accepted | 2026-12-27 |
| [0086](0086-memos-at-meetings-and-committees.md) | Memos at meetings and committees: a submitted memo sent to a committee for discussion beside its approvals; a memo's papers on any agenda, open only to the people a sharer of the memo confirmed, checked in the paper rule; a change or a withdrawal shows on the agenda (amends ADR-0059, 0061) | accepted | 2026-12-27 |
