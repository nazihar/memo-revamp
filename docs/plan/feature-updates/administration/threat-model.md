# Administration updates: threat model

| # | Threat | Answer |
|---|---|---|
| S1 | An administrator (or someone at their screen) moves a person's sign-in address to a mailbox they control, then resets the password | Fresh step-up; the old address is told at the request and at the change, with the new address masked; both are audited; two-step sign-in still stands between the mailbox and the account. **Rest risk:** one administrator who also resets two-step sign-in can take an account over; both steps mail the person and are in the audit |
| S2 | A mail scanner opens the confirming link | Opening it only shows what waits; a button confirms (POST) |
| S3 | Guessing or replaying a link | 256 random bits, only the hash stored, once, 3 days, rate limit per address; withdrawn, replaced and deactivated ends it |
| T1 | A renamed person changes what an approval says | Names on an approved memo are those of its approval; the history table takes no update or delete from the application |
| T2 | Two administrators at once | `If-Match` on every correction; 412 for the second |
| R1 | Denying a change | `identity.user.renamed`, `.email_change_requested`, `.email_change_cancelled`, `.email_changed`, `.invitation_resent` |
| I1 | A search tells an administrator the title of a memo above their clearance | Titles and types match only up to the clearance; only the number, which the list shows anyway, always matches |
| I2 | Addresses and titles in request lines and access logs | Searches of open tasks and the email log are POSTs with a body |
| I3 | Reading or changing another organisation's person | Row-level security on both new tables; unknown ids answer 404 |
| D1 | Flooding someone's mailbox by sending again | 5 emails an hour per person, all administrators together |
| E1 | Giving a role or clearance through an invitation without the permission for it | The owning module's own checks; 403 and nobody is invited |
| E2 | A second invitation by double click | `Idempotency-Key`, and the address is unique |
