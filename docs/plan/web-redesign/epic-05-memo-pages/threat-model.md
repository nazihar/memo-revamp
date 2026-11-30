# E05 Memo pages — threat model

E05 adds:
- one table and one column (last seen and news, T1);
- one endpoint (the visit, T1);
- fields on the memo, inbox, watching, attachment and DoA preview views (T2–T6);
- a follow-up on create (T5).

The rest restructures the memo pages in the browser. STRIDE over what changes:

| Threat | Where | Mitigation | ASVS 5.0 |
|---|---|---|---|
| **Information disclosure:** someone learns when another person read a memo | `memo_last_seen` (T1) | The visit returns only the caller's own previous visit. No endpoint, view, receipt or export shows another person's last-seen. Copies keep their own receipts as today (first open only). The row is not audited, so it does not reach the audit page either (ADR-0073) | V8.2 (data-specific access), V14.2 |
| **Information disclosure:** the since card names what the reader may not see | The visit's `changes` (T1) | Changes are read under the same rules as the lists. Attachments above the reader's clearance are counted (`restrictedAttachments`), never named. Note bodies are not in the answer; only the count and authors are. A non-reader gets 404 | V8.2, V8.3 |
| **Information disclosure:** whether a memo exists, through the visit or the follow-up | The visit, `followsUpId` (T1, T5) | The visit answers 404 for "not found" and "not yours", as `GET /memos/{id}`. A follow-up with an unreadable or missing target gets one problem for both | V8.2 |
| **Tampering:** a visit forged with another person's `visitId` to freeze or move their marker | The visit (T1) | The row is keyed by the session's own user; a `visitId` only matches within the caller's own row | V8.2, V2.3 (business logic) |
| **Tampering:** a follow-up link made to a memo the person cannot read | Create with `followsUpId` (T5) | The same readability check as `POST /memos/{id}/links`, inside the create's transaction; DRAFT and DISCARDED refused; audit entries `memo.created` and `memo.link.added` in that transaction | V8.1, V16.3 |
| **Repudiation:** a link appears without an audit trail | Create (T5) | Both audit entries are written with the business change (transactional outbox), or neither | V16.3 |
| **Information disclosure:** the route progress shows committee details to non-members | `progress` (T3), the meeting date (T11) | `progress` carries the committee's name, which `withForum` already shows to readers. The meeting date comes only from `listMemoForumSubmissions`, which keeps its forum visibility filter | V8.2 |
| **Information disclosure:** queue words or filters leak into URLs and logs | Next task (T13) | The queue (sort, filters, words) travels in history state through E04's `queueState`, never in the URL. The memo address carries only `tab` and `from` (fixed words). `next-task.spec` checks the URL | V14.2 |
| **Information disclosure:** browser storage keeps something sensitive | `memo.nextTask` (E04 T5), the visit's cached answer | The preference is `off` or absent. The visit's answer lives in the query cache only, which is cleared on sign-out and on "signed out" (E03 T6). The Web Storage allow-list test is unchanged by E05 | V14.3 |
| **Denial of service:** visits as a write amplifier | The visit (T1), E04's reading pane | One upsert per page visit (HOT, no audit, no idempotency row). The reading pane visits only after the selection has rested (E04). The API's per-user rate limit applies. The `load` stage measures it | V2.4 (anti-automation) |
| **Elevation of privilege:** a card or menu shows an action the person may not take | The cards and More options (T7, T11) | Every button comes from `allowedActions`. The server still checks each call (deny by default, ADR-0027). Hidden, not disabled (Rules §1) | V8.1 |
| **Tampering:** a double submit of a decision | The decision dialogs (T8) | The `Idempotency-Key` is made when the dialog opens and reused on retries and through step-up; the guarded update on the task refuses a second decision | V2.3 |
| **Spoofing:** step-up bypassed by the new dialog flow | Step-up (T9) | Unchanged server rule (`step-up-required` 401 and the approval window). The client only changes its states. After Confirm the same request is retried once | V6.3 (step-up), V7.5 |
| **Tampering:** the redesign needs a looser CSP | Every new part | Kit components only; `CSPProvider disableStyleElements` stays; the CSP fixture runs on every e2e visit; the CSP is unchanged (ADR-0071) | V3.4 |
