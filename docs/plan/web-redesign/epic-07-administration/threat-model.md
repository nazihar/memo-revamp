# E07 Administration — threat model

E07 adds:
- one endpoint (the reassign check, T2);
- fields and filters on existing admin reads (T2: totals, type name, acting-for, holders, running counts, `countPer`, labels, the mail log's status, user counts);
- the admin kit and the rebuilt admin pages (T1, T3–T11).

No table, no write path and no permission is added. STRIDE over what changes:

| Threat | Where | Mitigation | ASVS 5.0 |
|---|---|---|---|
| **Information disclosure:** the reassign check used to probe people's clearance or status | `POST …/tasks/{taskId}/reassign-check` (T2) | Callable only with `workflow.tasks.reassign`, the permission that may already reassign and so already learns the same refusals after submit. At most 20 candidates per call; the reason codes are the reassign's own. A task of another tenant, or not open, answers 404. The per-user rate limit applies | V8.2, V2.4 |
| **Tampering:** the check and the reassign disagree, so an ineligible person is assigned | X3 (T2) | One guard function, extracted from `engine/Guards.kt`, used by both; the reassign still checks on submit. `MemoReassignIT` asserts each reason gives the same answer through both | V2.3 (business logic) |
| **Information disclosure:** holders and job titles shown to someone who may not read the directory | X8, E07-b (T2) | Holder and title are filled only when the caller has `directory.read`; otherwise absent. Tested in the authorisation matrix | V8.2 |
| **Information disclosure:** acting-for reveals someone's absence | X6 (T2) | Only in the simulator, for `workflow.doa.manage` / `.approve`, who already manage substitutions' effect on approvals; the dates are the substitution's, not its reason | V8.2 |
| **Information disclosure:** the memo type name of a restricted memo on Open tasks | X2 (T2) | `typeName` is null when the subject is restricted, as `title` is today | V8.2, V8.3 |
| **Information disclosure:** the audit label leaks a value the entry did not carry | X11 (T2) | The label is read only from the entry's own payload (`after`, then `before`); no join to live data. Who may read the audit is unchanged (`audit.read`) | V16.2 |
| **Information disclosure:** the audit export carries more than the filters show | Audit's Export (T11) | Export goes through the existing `/admin/audit/export` with the same filters; the dialog says which filters apply. Unchanged server rules | V16.2 |
| **Elevation of privilege:** section links or the Overview offer a page the viewer may not use | Section links (T1), Overview (T3) | Both are filtered by `visibleTo` with each page's `audience`, but they are only navigation: every page's route has `PageAccessGate` and every endpoint keeps its permission check (deny by default, ADR-0027) | V8.1 |
| **Elevation of privilege:** a read-only version edited through the UI | `ReadOnlyFieldset`, `VersionedEditor` (T1) | Read-only is a display state. The server refuses changes to versions not in DRAFT (`WRONG_STATE`) and approval by the submitter (`SAME_PERSON`); the shell shows those refusals | V8.1, V2.3 |
| **Spoofing:** Approve and publish without step-up | `VersionedEditor` (T1) | Approve goes through `useWithStepUp`; the server's `step-up-required` rule is unchanged; a cancelled step-up does nothing. Settings that need step-up keep it through `SaveBar` (T10) | V6.3 |
| **Repudiation:** a publish or reassign without a trail | T2–T11 | No write path changes; the existing audit entries stay (`*.version.approved`, `workflow.task.reassigned`, …). The check is a read and writes nothing | V16.3 |
| **Denial of service:** totals and counts on large lists | X1, X9, E07-c, E07-d (T2) | Totals only on the first page; one statement with FILTER clauses; partial indexes where `EXPLAIN` asks; budgets in design §6 checked by the performance tests | V2.4 |
| **Tampering:** filters or the reassign check through the URL | Admin lists (T1, T3–T11) | Filter text stays in component state, not the address. Server-side `q` is a parameter of existing endpoints, bound, never concatenated (jOOQ) | V1.2 (injection) |
| **Tampering:** the redesign needs a looser CSP | Every new part | Kit components only; `CSPProvider disableStyleElements` stays; the read-only greying is a stylesheet rule, not inline style; the CSP fixture runs on every e2e visit; the CSP is unchanged (ADR-0071) | V3.4 |
| **Information disclosure:** browser storage keeps admin data | The kit, the pages | No new preference; tabs and filters are in memory. The Web Storage allow-list test is unchanged | V14.3 |
