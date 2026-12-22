# Phase 5 — Board-grade governance: overview

> Level-1 plan (see `AGENTS.md §5`). It splits the phase into epics, fixes their order and dependencies, lists the phase-level research and ADRs, and maps the exit criteria to epics. Each epic gets its own detailed plan (`epic-<NN>-<slug>/`: research, ADRs, design, threat model, tasks, test plan) just before it starts.
>
> **Status:** approved 2026-12-20, every question answered as recommended (§10). Written 2026-12-20. Built 2026-12-20 to 2026-12-22 (#404–#412). **Closed 2026-12-23**, M3 declared, after the owner's partial walk on dev (§10, `retrospective.md`).
>
> **Where Phase 5 sits:** Phase 4 and the web redesign closed on 2026-12-20. The same day the owner moved Phase 1b to Phase 7, and took the **certificate authority (CA) and the timestamp service (TSA) out of this phase** (§9 A2). Phase 3 E07 (go-live readiness and the M1 pen test) has not started. Phase 5 needs Phase 4's meetings, papers, recusal, decisions and minutes, all of which exist; it needs nothing from 1b.

---

## 1. Phase goal (from `MASTER_PLAN.md`)

Feature and security parity with the leading board portals on the web, plus our memo-to-resolution pipeline. The phase ends at **milestone M3, board-grade web**: a board book is compiled, published, changed late, annotated and voted on; the minutes are approved; the resolution is signed.

### What Phases 1a–4 and the redesign left us
- **Module stubs:** `book`, `voting` and `signature` exist as empty Spring Modulith modules (`backend/src/main/java/com/memo/<module>/package-info.java`).
- **Agenda revisions and papers:** every published agenda is a revision with pinned paper versions (ADR-0060), and one paper-access rule serves every surface (ADR-0061). Both ADRs name the book as the next consumer: "Phase 5's book compiles per revision from the same rule and pinned versions, and adds per-user watermarking."
- **Recusal:** one rule across the API, lists, search, notifications, exports and minutes, with a leak suite over every surface (ADR-0062). The book, the viewer, annotations and votes become new surfaces. "Stays for the discussion but does not vote" was moved here from Phase 4 E04.
- **Decisions, resolutions and minutes:** the secretary records each decision with optional counts and named dissent, resolutions are numbered gaplessly (ADR-0065), and minutes are drafted, approved and kept as a PDF/A record (ADR-0066, ADR-0053). ADR-0065's follow-up: "electronic votes write the counts and names instead of the secretary".
- **PDF work:** PDFBox 3.0.8 for inspection, generated pages and the PDF/A assembler (ADR-0052, ADR-0053); renditions made at upload (ADR-0045).
- **Viewer:** our own all-pages viewer on the pinned `pdfjs-dist` 6.4.299 (redesign E09, `web/src/components/doc-viewer/`), used for papers, minutes copies and the record. Downloads stream through the backend with HTTP range support in 1 MiB segments (ADR-0029).
- **Signatures:** none yet. Approvals are "authenticated approvals" with step-up and stamps (ADR-0036, ADR-0051). The workflow schema has a `sign` step type, refused at publish "until Phase 5" (Phase 2 E03).
- **Real time:** none yet. Notifications poll every 60 s (ADR-0030) and attendance and quorum every 15 s (ADR-0064). ADR-0020's `LISTEN/NOTIFY` channel is named as the fan-out for Phase 5.
- **Screens:** the redesign's kit, the meeting page at 44 px targets and 17 px text, and Direction B's larger scale reserved for director mode (Phase 1a E01 decision).

### What Phase 5 deliberately does *not* do
- **The certificate authority and the timestamp service** (owner, 2026-12-20). They come later together, planned when the first client is known, probably with Phase 7. The first client may run its own CA. See §9 A2.
- **Mobile apps:** the approver app is Phase 6a and the director app 6b. The annotation model is designed so 6b can reuse it.
- **SSO and passkeys for directors:** Phase 1b, now with Phase 7. Directors sign in with 1a accounts and TOTP.
- **AI** (book summaries, minutes from transcripts) is Phase 8. **Board evaluations, D&O questionnaires and entity management** are Phase 9.
- **Video-conference integration and secure messaging.** The meeting keeps its plain link field.
- **New languages.** English only, with Arabic kept as the right-to-left proof.

---

## 2. Epics

Ten epics. Estimates are in team-weeks and size the scope; Phases 2–4 and the redesign ran much faster than their estimates, so the quality gates set the pace. Each epic draws its screens on the design canvas first and builds only what the boards show.

| # | Epic | Purpose | Est. | Depends on |
|---|---|---|---|---|
| E01 | **Book compiler** | One PDF per agenda revision: cover, contents, bookmarks, page numbers, section dividers, from the pinned paper renditions. Personalised books where items are restricted or a member is recused. A background job with progress; PDFBox in file-backed memory; incremental recompilation after a late change; fast web view (§6 R1) | 4–5 wks | — |
| E02 | **Book publishing and watermarked copies** | Immutable book versions tied to agenda revisions; a late change makes a new version with change flags and "what changed". Each member's watermarked copy (name, version, date) made once at publish, in the background, and reused for viewing and later for offline download. Older versions kept; members notified | 3–4 wks | E01 |
| E03 | **Secure book viewer** | The book in the viewer: the first page fast in very large books (range requests, virtual pages), bookmarks and contents, search inside the book, "what changed" marks. Print and download by policy, stated honestly as deterrence plus audit. Session and idle timeouts. One audit entry per book opened | 2–3 wks | E02 |
| E04 | **Annotations** | Highlights, notes and ink; private by default; shared with named members or the secretary. Tied to the book version, carried forward where the page did not change. A storage model portable to PDFKit and Android (6b), exportable into PDF annotations | 3–4 wks | E03 |
| E05 | **Voting and approvals** | In-meeting votes, between-meeting approvals, written consents and circular resolutions with deadlines. Pass rules per committee type (majority, unanimity, n-of-m, quorum of votes); for, against, abstain, recused; "stays but does not vote". Optional secret ballot. Results locked, audited, and written into the decision (ADR-0065) | 4–5 wks | — |
| E06 | **Digital signatures (no CA)** | PAdES signing of minutes and resolutions with EU DSS; the `sign` workflow step switched on; step-up before signing; a signature verification view; tampering detected. Certificates come through one plug-in slot (§9 A2): on dev and in tests, test certificates made by a script; on real installs signing stays off until the CA work connects a CA | 3–4 wks | — |
| E07 | **Live meeting mode** | The chair moves the current item for everyone; attendance, quorum and votes update live; the secretary's notes per item. One real-time transport (ADR-REALTIME) with fan-out across nodes through `LISTEN/NOTIFY`; notifications move to it too. Falls back to polling when a proxy blocks it | 3–4 wks | E05 |
| E08 | **Director mode** | A stripped-down web mode for directors: upcoming meetings, the book, annotate, vote, sign and my actions. Direction B's larger scale; no hidden gestures; built for older, occasional users (`AGENTS.md §3.7`) | 2–3 wks | E03, E04, E05, E06 |
| E09 | **Review rooms** | Time-boxed restricted spaces where a committee reviews documents outside a meeting (for example a credit committee reviewing a large loan), with invited members, the viewer and annotations, and sign-off tracking with a notice to the secretary on each sign-off | 2–3 wks | E03, E04 |
| E10 | **Close-out** | The phase exit journey (the full board cycle), volumes and load (1,500-page books, per-member copies), the security review's scope and preparation, ASVS rows, threat models reviewed, runbooks, demo script, the owner's walkthrough, retrospective | 2–3 wks | all |

### Order and parallelism

```mermaid
flowchart LR
  E01[E01 Book compiler] --> E02[E02 Publishing and<br/>watermarked copies]
  E02 --> E03[E03 Secure viewer]
  E03 --> E04[E04 Annotations]
  E05[E05 Voting and<br/>approvals] --> E07[E07 Live meeting mode]
  E06[E06 Signatures<br/>no CA]
  E03 --> E08[E08 Director mode]
  E04 --> E08
  E05 --> E08
  E06 --> E08
  E03 --> E09[E09 Review rooms]
  E04 --> E09
  E07 --> E10[E10 Close-out]
  E08 --> E10
  E09 --> E10
```

- **Three lanes from the start:**
  - **Book:** E01 → E02 → E03 → E04, the critical path, about 12–16 team-weeks.
  - **Voting:** E05 → E07.
  - **Signatures:** E06.
- **Then** E08 and E09 in parallel, then E10. Critical path about 16–22 team-weeks.
- **Size against earlier phases:** about 1.3× Phase 4 (8 epics, 75 tasks, 119 PRs). New ground rather than new volume: large PDFs, a real-time channel, cryptographic signatures and a ballot that must stay secret.
- **Recusal is not left to the end.** Every new surface (book, copies, viewer, annotations, votes, live mode, review rooms) joins ADR-0062's leak suite in the epic that builds it.
- **Every epic extends what exists.** Agenda revisions, papers, decisions and minutes are not replaced; changes to existing tables follow expand → migrate → contract.

### Working rules (owner, 2026-12-20)
The way the redesign's last rounds were built (#393–#397): locally, in one go, merged at the end. For Phase 5 these rules replace `AGENTS.md`'s "an epic has at most 3 PRs":
- **Local lanes.** Each lane (book, voting, signatures; then E08 and E09; then E10) is built on its own local branch. No pull request per task or per epic; the epic plans go into the lane's branch.
- **Tests as we go, on this machine.** The changed tests and the lane's end-to-end specs while building; the full suite before the lane's pull request. Failures are fixed on the branch, not with separate fix PRs.
- **One pull request per lane**, or per large working part of one: about 4–6 for the phase. Each runs CI once and gets a code review; the security-heavy parts (watermarking, the viewer, voting, signatures) also get a security review. Merged when green.
- **Plans stay short:** a short design and the task list per epic; a threat model where security is touched.
- **Boards first:** the boards for E03, E04, E05 and E08 are shown on the local preview and reviewed by the owner before they are built (§10 Q1).
- **Dev updates when a lane merges**, not daily (the owner: fine).
- **No idle days:** when the 5-hour usage limit stops work, the session schedules its own resume for when the limit resets instead of waiting for the owner.
- **CodeGraph:** each worktree has its own CodeGraph index (kept out of git); builders run `codegraph sync .` at the start of a session and after merges, and use `codegraph explore` before grep or reading files (owner, 2026-12-20).

---

## 3. Epic scope

### E01 — Book compiler
- A book is compiled for an **agenda revision** (ADR-0060) from its pinned paper renditions (ADR-0061), so what members read is exactly what was published.
- Generated pages: cover, contents with page numbers, section dividers, and running page numbers stamped on every page. Bookmarks follow the agenda's sections and items.
- **Personalised books:** a member who may not see an item (restricted, or recused under ADR-0062) gets a book without its papers, with a placeholder page that says only that the item is not in their book. Members with the same view share one compiled book; the copy per member comes in E02.
- **Background job** on db-scheduler with progress shown to the secretary; PDFBox in file-backed memory, never the whole book in heap; hostile-file limits as everywhere.
- **Late change:** only the changed sections are rebuilt where possible, and the rest reused.
- **Fast web view:** the compiled file is arranged so the viewer can show the first page before the rest arrives (§6 R1; may need a linearising tool, which would be a new dependency).
- Budgets: a 500-page book in under 60 s, a 1,500-page book within budget (NFR P3, V4).

### E02 — Book publishing and watermarked copies
- Publishing the agenda publishes its book. Book versions are immutable; a late change makes a new version, with change flags on the changed items and a "what changed" summary.
- **Each member's copy** is made once at publish, in the background: a watermark with the member's name, the book version and the date on every page (ADR-WATERMARK). Copies are stored, reused for viewing, and later downloaded by the director app (6b). Never stamped per view.
- Members are notified when a version is ready; older versions stay readable and are retained by the forum's retention policy.
- Storage and time per publish are measured against the volume targets (§8 R2).

### E03 — Secure book viewer
- The viewer opens the member's own copy, streamed through the backend with range requests (ADR-0029), pages rendered only when near the screen. The first page of a large book in under 2 s (NFR P2).
- Contents and bookmarks, search inside the book (text from E01), "what changed" marks, jump between versions.
- **Print and download** follow a policy on the committee type (§9 Q3), stated honestly in the screen and the docs as deterrence plus audit, not prevention.
- Session and idle timeouts on the viewer; one audit entry when a book is opened, not per page (`AGENTS.md §3.3`).
- Lazy-loaded so the first page's script budget (NFR P5) does not grow.

### E04 — Annotations
- Highlights, notes and ink on the member's copy. Private by default; shared with named members or the secretary, and the share can be withdrawn.
- **Model (ADR-ANNOTATIONS):** page-relative coordinates independent of zoom and of the renderer, so PDFKit (iPad) and Android can use the same records in 6b; stored as append-only operations so 6b's offline merge is deterministic (`MASTER_PLAN.md §2.3`).
- Carry-forward to a new book version where the page did not change; others are shown as "on an earlier version".
- Export into standard PDF annotations in the member's own copy.
- Annotations are the member's own: never shown to administrators, never in search; shared ones follow recusal.

### E05 — Voting and approvals
- **Kinds:** a vote in the meeting on an agenda item; an approval between meetings; a written consent; a circular resolution with a deadline.
- **Rules per committee type** (ADR-0056 policy): majority, two-thirds, unanimity, n-of-m; whether abstentions count; a quorum of votes for circulars. Choices: for, against, abstain; recused members cannot vote; "stays but does not vote" as a third attendance state.
- **Secret ballot** (optional, §9 Q4): who voted is recorded, how they voted is not linked to them; only counts are shown.
- Results locked when the vote closes, audited, and written into the decision (ADR-0065) in place of the secretary's counts. Step-up before voting, as for approvals.
- A vote happens once per person: guarded updates and idempotency keys, as for approvals.

### E06 — Digital signatures (no CA)
- **What is signed:** the approved minutes record and each resolution extract, as PAdES signatures in the PDF, through EU DSS (embedded library or internal service, ADR-SIGNATURES).
- **Who signs:** configured per committee type through the `sign` workflow step, now allowed at publish (for example the chair and the secretary sign the minutes, the chair signs a resolution). Step-up before signing.
- **Certificates:** one plug-in slot gives a signer's certificate and signs with their key. Phase 5 fills it only for dev and tests, with test certificates made by a script (a test root, an issuing CA and one certificate per demo signer). On real installs signing stays switched off until the CA work connects a CA; minutes and resolutions keep the authenticated approval until then.
- **Level:** PAdES baseline B-B now. The timestamp service comes with the CA, and then signatures can be extended to B-T, B-LT and B-LTA by adding timestamps and validation data, without signing again.
- **Verification view:** who signed, when, whether the document changed since, and the certificate chain. Tampering after signing is detected.
- Signing keys stay on the software key provider (ADR-0028) until the KMS and HSM work in Phase 7.

### E07 — Live meeting mode
- The chair or secretary moves the **current item**; every member's meeting page and book follow it (members can still browse freely).
- Attendance, quorum and votes update live; the secretary takes notes per item for the minutes.
- **One real-time transport** (ADR-REALTIME: server-sent events or WebSockets, chosen for bank proxies), fanned out across app nodes through `LISTEN/NOTIFY` (ADR-0020). Notifications and the attendance views move from polling to it; polling stays as the fallback.
- No content in the real-time messages beyond ids and "changed": clients re-read through the normal API, so authorisation and recusal are checked as usual.

### E08 — Director mode
- A separate, simpler web mode for directors, switched by the user and offered by default to members who only sit on committees.
- Five places: upcoming meetings, the book, my votes and signatures, my actions, and my account. Large type and targets (Direction B), plain words, no hidden gestures.
- Boards drawn first and reviewed by the owner before build (§9 Q1).

### E09 — Review rooms
- A room is opened by a committee's secretary for a set time, with invited members and the documents to review (for example a large credit proposal outside the meeting cycle).
- Members read and annotate in the viewer; each member signs off (approve, comment, decline); the secretary is told on each sign-off and when the room closes.
- Rooms close by themselves at the end time; their documents stay with the record.

### E10 — Close-out
- The phase exit journey `board-cycle.spec`: compile → publish → late change → annotate → vote → minutes → signed resolution, through the screens, on CI and against dev.
- Volumes and load: 1,500-page books, per-member copies for a 15-member board across versions, live mode with a full board across nodes.
- The independent security review's scope (viewer, voting, signatures) and preparation (§9 Q2).
- ASVS rows, threat models reviewed, runbooks, demo script, the owner's walkthrough on dev, retrospective.
- A representative board in the demo tenant (a Board of Directors with directors, a company secretary and a published book with history), beside the existing BRC and MCC.

---

## 4. Scope coverage (master plan scope → epic)

| Master plan scope | Epic |
|---|---|
| Board book compiler: merge, cover, contents, bookmarks, page numbers, dividers, per-section permissions, personalised books, background job, file-backed memory, incremental recompile | **E01** |
| Publishing: immutable versions, change flags, "what changed", notifications, older versions kept; per-member watermarked copies made at publish | **E02** |
| Secure viewer: PDF.js, range requests, worker, virtual pages, download and print by policy, timeouts, open audit | **E03** |
| Annotations: highlights, notes, ink, private by default, sharing, version-tied with carry-forward | **E04** |
| Voting and approvals: in-meeting, between meetings, written consents, circulars with deadlines and pass rules, abstain and recuse, secret ballot, locked and audited results | **E05** |
| Digital signatures: PAdES with EU DSS, verification view, design for customer-held certificates later | **E06**. **Deferred** (owner, 2026-12-20): the internal CA per tenant with certificate lifecycle, RFC 3161 timestamps from a self-hosted TSA, long-term validation (§9 A2) |
| Live meeting mode: presenter-controlled current item, live attendance and votes, secretary notes, transport by ADR | **E07** |
| Director mode (web) | **E08** |
| Review rooms with sign-off tracking | **E09** |

---

## 5. Exit criteria → epics

| Exit criterion (`MASTER_PLAN.md`) | Delivered by | Evidence |
|---|---|---|
| A full board cycle (book compile → publish → late change → annotate → vote → minutes → PAdES-signed resolution) completed by pilot users | E01–E06, **E10** | No pilot (§9 A1): `board-cycle.spec` through the screens on CI and against dev, and the owner's walk of the cycle on dev. The resolution is signed with a test certificate (§9 A2). A customer's real cycle is carried |
| Signed PDFs validate in standard PDF readers and with DSS validation | **E06** | DSS validation of every signed file in CI against the test root; tampering detected; a recorded check in Adobe Acrobat Reader and one other reader with the test root trusted. Validation against a client's CA is carried to the CA work |
| Independent security review of viewer, voting and signature flows; findings fixed | **E10** | Scope and preparation by the agent; the review needs an outside reviewer (§9 Q2) |

**Phase-5 special tests** (`TESTING_STRATEGY.md §12`):

| Special test | Epic |
|---|---|
| 1,500-page book compile within budget | E01, E10 |
| Per-member watermark correctness (every page, every member, the right name and version) | E02 |
| Signature validation (DSS and common readers) and tamper detection | E06 |
| Vote integrity and secret-ballot privacy | E05 |
| Real-time updates across multiple nodes | E07 |
| External pen test of viewer, voting and signing before M3 | E10 (§9 Q2) |

Also: state-machine tests for books, votes, signatures and review rooms; property tests over pass rules × votes × recusal; the recusal leak suite over every new surface; Jazzer fuzzing nightly on the vote-rule evaluator; volume tests at the NFR targets.

**Generic phase-exit items** (`AGENTS.md §5`):

| Item | Where |
|---|---|
| Demo script | `demo.md` in E10 |
| `retrospective.md` | At phase close |
| STATUS | Every session |
| Usability check | Boards reviewed by the owner before build for the screens in §9 Q1; the owner's walkthrough on dev in E10 |
| ASVS | Rows per epic, closed in E10 |
| Manual accessibility | Keyboard and screen-reader pass over the viewer, annotations (the keyboard path for highlights and notes), voting and director mode |

---

## 6. Phase-level research list

Each epic's `research.md` answers its questions, with sources and access dates, and re-verifies current versions and licences.

| # | Question | Epic |
|---|---|---|
| R1 | Compiling 500–1,500-page books with PDFBox in file-backed memory: time, memory, incremental recompilation. Fast web view: PDFBox does not write linearised PDFs; compare a linearising tool (for example qpdf, Apache-2.0) with range loading of a normal PDF in PDF.js | E01 |
| R2 | Watermarking: vector stamping vs rasterising (fidelity, speed, how easily removed); storage and time of per-member copies at volume | E02 |
| R3 | Viewer: range loading and virtual pages in PDF.js for very large files; what print and download controls really achieve in browsers | E03 |
| R4 | Annotation storage portable between PDF.js, PDFKit and Android: coordinates, rotation, carry-forward, export to PDF annotations | E04 |
| R5 | Voting: pass rules and circular resolutions in company law and bank board practice; secret ballot designs that prevent double voting without linking a vote to a voter; "stays but does not vote" | E05 |
| R6 | EU DSS: current version and licence (LGPL-2.1 expected), embedded library vs internal service, PAdES B-B now and later extension to B-T/B-LT/B-LTA; how readers show a signature from a private root | E06 |
| R7 | Real-time transport behind bank proxies: server-sent events vs WebSocket (STOMP); the strict CSP's `connect-src`; `LISTEN/NOTIFY` limits for fan-out | E07 |
| R8 | Industry: Diligent, Nasdaq Boardvantage, OnBoard, Convene, iBabs, Admincontrol — director onboarding and director mode, voting UX, review rooms, book change notices | each epic |

---

## 7. Planned ADRs

| ADR | Decision | Epic |
|---|---|---|
| ADR-BOOK | The book model: compiled per agenda revision, personalised views, versions, incremental recompilation, fast web view | E01 |
| ADR-WATERMARK | Per-member copies: what the watermark says, how it is applied, when copies are made and kept | E02 |
| ADR-VIEWER-POLICY | Print and download policy, timeouts and the open audit for the book viewer | E03 |
| ADR-ANNOTATIONS | Annotation storage, sharing, carry-forward and portability to 6b | E04 |
| ADR-VOTING | Vote kinds, pass rules, the secret ballot and how results reach the decision | E05 |
| ADR-SIGNATURES | EU DSS, PAdES level, the certificate plug-in slot, test certificates, signing off until a CA is connected, the later extension path | E06 |
| ADR-REALTIME | The real-time transport and its fan-out; amends ADR-0020, ADR-0030 and ADR-0064 | E07 |
| ADR-REVIEW-ROOMS | Review rooms, their access and sign-off | E09 |

Amendments expected: ADR-0060 and ADR-0061 (books per revision), ADR-0062 (new surfaces, "stays but does not vote"), ADR-0065 (votes write the counts and names), ADR-0056 (vote and signing policy on the committee type), and the `AGENTS.md §2` signatures row (the CA is decided by ADR when the CA work starts; it may be the client's own CA).

---

## 8. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | **Large books run out of memory or time** | E01 starts with a spike at 1,500 pages; file-backed memory; incremental recompilation; volume tests at the NFR targets in E01, not only at close |
| R2 | **Per-member copies multiply storage and publish time** (members × pages × versions) | Measured in E02; shared compiled books per view; copies made in the background in parallel; retention for superseded versions |
| R3 | **The secret ballot conflicts with the audit** (the audit records who did what) | ADR-VOTING separates "who voted" from "how"; property tests; part of the independent review |
| R4 | **Signatures without a CA have no real-world use yet** | Signing is proven on dev and switched off on real installs; the plug-in slot takes any X.509 signing certificate, so a client's CA plugs in without new signing code; test certificates mirror a typical bank document-signing template |
| R5 | **Real-time blocked by bank proxies** | Transport chosen for proxies (R7); polling as the fallback; messages carry no content |
| R6 | **Director mode drifts from the kit** | Same kit and tokens at Direction B's scale; boards reviewed before build |
| R7 | **The first page's script grows** (viewer, annotations, live mode) | Lazy-loaded routes; the PR-stage budget check (256,000 bytes) stays |
| R8 | **No independent reviewer** | Scope prepared in E10; the review joins the next pen test booked (§9 Q2); the criterion is carried like Phase 3's |
| R9 | **Scope creep** (mobile, AI, evaluations, the CA) | §1 lists what is not done; each epic's design names what it leaves out |

---

## 9. Open questions for the human

**Assumptions** (safe defaults; say so if any is wrong):
- **A1 — No pilot.** As in Phases 3 and 4, a representative Board of Directors in the demo tenant stands in; the exit cycle is walked on dev by the owner, and a customer's real cycle is carried.
- **A2 — No CA and no timestamp service in Phase 5** (owner, 2026-12-20). Signing is built and proven with script-made test certificates at PAdES B-B; on real installs it stays off until the CA work, planned when the first client is known (probably with Phase 7), connects a CA (the client's own or a built-in one) and a timestamp service. Existing signatures are then extended with timestamps, not signed again.
- **A3 — Signing keys on the software key provider** (ADR-0028) until the KMS and HSM work in Phase 7.
- **A4 — Directors sign in with 1a accounts and TOTP.** SSO and passkeys come with 1b in Phase 7.
- **A5 — Web only.** The annotation model and the per-member copies are designed for the director app (6b).
- **A6 — English only**, with Arabic kept as the right-to-left proof.
- **A7 — Only one new library is expected:** EU DSS (signing). A linearising tool (R1) and the real-time transport (R7) may add one each; each goes in `docs/dependencies.md` with its licence checked, and the owner is told.

1. **Q1 — Approval and gate delegation.** Do you approve this overview? Recommendation: keep the per-epic delegation (I write each epic plan and build it), with these boards reviewed by you before build: the book viewer and annotations (E03, E04), voting including circular resolutions (E05), and director mode (E08).
2. **Q2 — The independent security review.** The exit criterion needs an outside reviewer for the viewer, voting and signatures, and `TESTING_STRATEGY.md` asks for a pen test before M3. Options: (a) book a firm for Phase 5 alone; (b) one external pen test over Phases 0–5 before the first client goes live, with the scope prepared in E10; (c) carry it until a client exists. Recommendation: **(b)**. One test is cheaper and covers more, and with no client yet nothing is exposed.
3. **Q3 — Print and download of books.** Options: (a) read in the app only; (b) print the member's watermarked copy, no download; (c) print and download the watermarked copy. Recommendation: **a setting per committee type, default (b)**. Offline reading comes with the director app (6b).
4. **Q4 — Secret ballot.** Bank boards usually record votes by name, and Phase 4 records named dissent. Recommendation: **build it, off by default**, allowed only where the committee type permits it, with counts only in the result.

---

## 10. Approval

| Item | By | Date | Notes |
|---|---|---|---|
| Phase 5 closed | Product owner (aradnazihar) | 2026-12-23 | The owner checked part of the walk on dev (2026-12-22/23), found it OK and accepted the phase: "I checked a little. Looked ok to me. We'll check overall application later. Not specifically this phase. I'll get back to you if I need any change like before. So you can move to close the phase if only my walk is left." Exit criterion 1 is met for a representative cycle (A1): `board-cycle.spec` passed twice against dev, and the owner accepted on the partial walk. Criterion 2 is met for DSS; the reader check in Acrobat and Edge (C19) and the full walk (`demo.md`) are carried into the owner's later review of the whole application. Criterion 3, the independent review, is carried to the one external pen test (Q2 (b)). **M3 is declared.** A customer's real cycle is carried. |
| Phase 5 overview | Product owner (aradnazihar) | 2026-12-20 | Approved: "all as recommended. but dont start work yet". E01 starts when the owner says so. |

### Answers to open questions
| Q | Date | Answer |
|---|---|---|
| Q1 | 2026-12-20 | **Approved; delegation kept.** The boards for the book viewer and annotations (E03, E04), voting including circular resolutions (E05) and director mode (E08) go to the owner before build. |
| Q2 | 2026-12-20 | **(b):** one external pen test over Phases 0–5 before the first client goes live; the scope is prepared in E10, and the exit criterion is carried until then. |
| Q3 | 2026-12-20 | **A setting per committee type, default (b):** print the member's watermarked copy, no download. Offline reading comes with the director app (6b). |
| Q4 | 2026-12-20 | **Build it, off by default**, allowed only where the committee type permits it, with counts only in the result. |
