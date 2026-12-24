# Administration updates: test plan

| Layer | What | Where |
|---|---|---|
| Unit | Keys from names; every audit action listed, every one with a sentence | `KeyFromNameTest`, `AuditActionCatalogueTest`, web `audit-actions.test.ts` |
| Integration | Invitation with role, clearance, position; each refused part invites nobody; send again; name history; address confirmed, replaced, withdrawn, expired, taken, deactivated; versions; step-up; another organisation; rate limit | `UserCorrectionsIT` |
| Integration | An approved memo keeps its names, an open one takes the new | `MemoApprovalsIT` |
| Integration | Searches and filters with counts, paging and clearance; keys; builder kinds; names in the audit | `AdminSearchIT` |
| Authorisation | Every new endpoint for every subject | `u-admin.yaml` |
| Web unit | Each page's filters, forms and wording | beside each page |
| Browser | One file per task T3-T7, desktop and phone, with an accessibility check | `web/e2e/smoke/admin-updates/` |
