# Runbooks

One line per runbook: what it is for. Each runbook says when to use it, what to check and what to do. Written for support staff, tenant administrators and the people who run an install. Kept with the phase that built the feature; the phase's ADRs and designs are named inside each one.

## Platform and files
- [`platform-operators.md`](platform-operators.md): creating and suspending organisations, operator accounts and the operator console (Phase 1a).
- [`files-and-malware-scanning.md`](files-and-malware-scanning.md): the files service, encryption, the upload pipeline and ClamAV (Phase 1a).

## Workflow (Phase 2)
- [`workflow-definitions.md`](workflow-definitions.md): publishing and retiring workflow definitions, and moving memos between versions.
- [`workflow-builder.md`](workflow-builder.md): the workflow builder's diagram, steps view and simulation.
- [`workflow-approvers-and-authority.md`](workflow-approvers-and-authority.md): positions, queues, substitutes and the delegation of authority.
- [`workflow-deadlines.md`](workflow-deadlines.md): the business calendar, reminders and escalation.
- [`workflow-reassignment.md`](workflow-reassignment.md): tasks blocked because their approver can no longer act.

## Memos (Phase 3)
- [`memo-types-and-numbering.md`](memo-types-and-numbering.md): publishing memo types, starting numbers and checking the register.
- [`document-editing.md`](document-editing.md): editing memo documents in the browser with ONLYOFFICE.
- [`attachments-and-previews.md`](attachments-and-previews.md): attachments, previews and extracted document text.
- [`templates-notes-and-access.md`](templates-notes-and-access.md): memo templates, the note sheet and who can read a memo.
- [`final-records.md`](final-records.md): the PDF/A final record of an approved memo.
- [`search.md`](search.md): search, following and the team view.
- [`legacy-import.md`](legacy-import.md): importing memos decided in an earlier system.

## Committees and meetings (Phase 4)
- [`committees.md`](committees.md): committee types, members and papers sent to a committee.
- [`meetings-and-agendas.md`](meetings-and-agendas.md): scheduling meetings, building and publishing agendas, late papers.
- [`meeting-invitations.md`](meeting-invitations.md): the mail and calendar files that carry invitations.
- [`minutes-and-resolutions.md`](minutes-and-resolutions.md): minutes, corrections, resolutions and certified extracts.
- [`action-items.md`](action-items.md): actions, reminders and the action taken report.
- [`decision-register-and-analytics.md`](decision-register-and-analytics.md): the decision register, its exports and committee analytics.

## Board governance (Phase 5)
- [`board-books.md`](board-books.md): compiling board books, watermarked copies, the viewer's policy, annotations, the purge sweep, and tracing a leaked page to its copy and its openers.
- [`voting.md`](voting.md): votes in meetings and by circulation, secret ballots, casting votes and the seal alarm.
- [`live-updates.md`](live-updates.md): the live channel, proxies in front of it, and the polling fallback.
- [`signatures.md`](signatures.md): switching signing on for a demo or dev install, signing failures and checking signatures in readers.
- [`director-mode.md`](director-mode.md): director mode, who gets it and what it shows.
- Review rooms (E09): their runbook comes with the rooms merge into `phase5/close`.
