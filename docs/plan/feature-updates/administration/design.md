# Administration updates: design

## 1. People (item 23)

- **Invitation.** `POST /admin/users` takes an optional `roleId` (with `roleUnitId`), `clearanceLevelId` and `positionId`.
  Identity cannot call authz or org (they depend on it), so it defines `InvitationSetupStep`; authz gives the role and the
  clearance, org the position from today. The steps run in the inviting transaction with their own permission checks: a
  refused part invites nobody. Someone who has not accepted yet gets the invitation only, no "you were given a role" email.
- **Send again.** `POST /admin/users/{id}/invitation/resend`: a new link, the earlier one stops working. Only while the
  account is invited.
- **Name.** `PUT /admin/users/{id}` with `If-Match`. The new name shows at once. The old one goes to
  `identity_name_history` with the moment it stopped, and `UserSummaries.namesAt` answers "what was this person called
  then". An approved memo shows everyone on it as they were called when it was approved: its page, steps, notes, approval
  stamps and record (`namesOn`). Lists, and everything outside memos, show today's name.
- **Address.** The same request. Someone who only has an invitation gets a new one at the new address at once. Anyone else
  keeps the old address for signing in until the link sent to the new one is used (3 days, once). The old address is told
  when it is asked for and when it happens. Confirming ends open password links sent to the old address. The administrator
  sees the waiting address and can withdraw it (`DELETE …/pending-email`). At most one waits per person.

## 2. Lists (item 17)

- Users: `role` (any grant, tenant-wide or for a unit) and `mfa` filters, any word of the name, and `total`.
- Open tasks: `POST /admin/workflow/tasks/query` with words, kinds (memo types), due and holder. The words travel in the
  body (AGENTS.md §3.4). `WorkflowSubject.search` lets each kind of item build its own condition: a number always matches,
  since the list shows it; a title or type matches only up to the administrator's clearance.
- Email log: `POST /admin/mail-log/query` by address, in the body too. Import: `q` on the name.
- Substitutions, Distribution lists, Memo types, Committee types and Workflows are read whole today, so the page filters
  what it already has.
- The email log says how many it found only while a filter is on: unfiltered, it is a log of recent emails.

## 3. Plain words (item 20)

- `contracts/audit-actions.json` lists every audit action. A backend test keeps it complete, a web test asks for a
  sentence for each. The Audit page's search is a pick list of these sentences; it sends the code the API already takes.
- The audit page of entries carries `people`: today's names of the people the entries refer to by id.
- A queue's or workflow's key is made from its name (`KeyFromName`) when none is typed. The same name twice is refused
  (`NAME_TAKEN`), so a double click does not make two.
- The builder's catalogue names the memo types for conditions on `memoTypeId`. The delegation of authority's rules use the
  same conditions, so whoever drafts or approves it may read the catalogue too (`workflow.doa.manage`, `.approve`).
- An amount in a condition is shown without a currency ("Amount is at least 5,000,000") unless the condition also names
  one ("BDT 5,000,000").
- The codes stay where someone may need them: the audit entry's panel, a queue's edit dialog, the workflow's JSON tab.

## 4. Editors and layouts (items 19 and 21)

- The memo type, committee type, workflow and delegation of authority editors use the meeting page's header, underlined
  tabs and full width; the bottom bar shows only while there is something to do.
- An audit entry opens in a side panel. On a phone, open tasks and the lists are cards with labelled values. In the
  calendar a day's hours, their ✕ and Add hours share a line on a wide screen.
- A role has a page of its own, built-in ones too (read-only, with Copy to a new role).

## 5. Decisions made here

- One moment decides all names on an approved memo, its approval. A person who comments later under a corrected name still
  shows as before on that memo: one person never has two names on one page.
- Confirming an address needs the link only, not the password: the person may be correcting an address precisely because
  they lost access. The risk is in the threat model (S1).
