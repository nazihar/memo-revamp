# E06 Finding things, account and organisation — threat model

E06 adds:
- filters and read-time context on the notification list (T2, ADR-0074);
- facets that keep the other values, labels on saved searches (T2);
- a paged position history with holder and reporting-line entries, the unit's path (T2);
- a public read of the password's minimum, and step-up before replacing the authenticator (T2);
- the rebuilt pages, among them the eleven sign-in screens that run **before the user is known** and under the strict CSP (T1, T3–T9).

No table is added and no write path changes, except that replacing the authenticator now needs step-up. STRIDE over what changes:

## Before the user is known (sign-in, reset, invitation, Platform status)

| Threat | Where | Mitigation | ASVS 5.0 |
|---|---|---|---|
| **Information disclosure:** a screen tells an attacker whether an account exists, is locked or is inactive | signin, code, recovery, reset, sent (T6) | The server's answers are unchanged: the same 401 for every wrong sign-in with the dummy hash for timing, 202 for every reset request, the masked address on an invitation. The new screens add no wording that depends on the account (the recovery screen uses the code screen's alerts); the board's "locked until" is not built. `auth-flows.test.tsx` asserts one text for unknown, inactive, locked and wrong | V6.3, V6.4 |
| **Information disclosure:** the new public read reveals the tenant's policy | `GET /auth/password-rules` (T2) | It answers two numbers that every password form shows anyway; the tenant comes from the host as for every sign-in call (an unknown host answers as today); no account is named. Rate-limited per address with the invitation lookup's bucket | V6.2, V2.4 |
| **Tampering:** a token in an address leaks through history, logs or the referrer | newpw, invite, enrol (T6) | Tokens stay in the fragment and are taken out of the address at once (`link-token.ts`, `auth.spec`); `Referrer-Policy: no-referrer` is unchanged; the screens add no query parameter | V14.2, V3.7 |
| **Spoofing:** an open redirect after sign-in | `next` (T6) | The guard is unchanged (one "/" and not "//"); T6 adds cases for `/\evil.example`, `/%2F%2Fevil.example` and a full URL to `auth-flows.test.tsx` | V3.7 |
| **Tampering:** the sign-in frame needs a looser CSP for the new catalogue part, the QR or copy and download | `_auth.tsx` gate, enrol, codes (T1, T6) | The `signIn` part is a same-origin fetch like every part (`connect-src 'self'`); the QR stays an `<img src="data:…">` (`img-src 'self' data:`), never the server's SVG as markup; copying uses `navigator.clipboard`; downloading uses a Blob URL revoked at once. The CSP is unchanged (ADR-0071); the fixture runs on every sign-in screen in `finding-account.spec` | V3.4 |
| **Denial of service:** the catalogue gate leaves sign-in blank when the part fails | `_auth.tsx` (T1) | English needs no part (its messages are the code's defaults). For Arabic, core and `signIn` are the app's own lazy chunks, asked for in parallel. Today a chunk that fails to load leaves a gate waiting (`LocaleProvider` has no `catch`); before the sign-in pages depend on a part, T1 makes a failed part fall back to the default messages after one retry, with a test, so the form is always usable | V2.4 |
| **Information disclosure:** recovery codes kept by the browser | codes, My security (T6, T7) | Codes live in React state only; Download as text writes a file the person asked for and stores nothing; no Web Storage key is added (`security.spec`'s storage list unchanged); the dialog asks "I have saved them" before it closes | V14.3, V6.4 |
| **Brute force:** the recovery screen as a second door | recovery (T6) | It posts to `/auth/mfa` as today, under the same per-user OTP limit (5 a minute) and the account's lock; nothing new on the server | V6.3, V2.4 |
| **Information disclosure:** Platform status says more to strangers | `/status` (T9) | The page shows what `GET /health` already answers publicly (names and three states); descriptions are the web's copy; no version, host or error detail | V13.4 |

## Signed in

| Threat | Where | Mitigation | ASVS 5.0 |
|---|---|---|---|
| **Elevation of privilege:** a stolen session replaces the authenticator and takes new recovery codes | `POST /auth/mfa/enrolment`, `…/confirm` (T2, T7) | Step-up within the window before either call when the account is already enrolled (E06-i); the first enrolment in a partial session is unchanged. `MfaReenrolStepUpIT`: without a fresh step-up 403 `step-up-required`, with it 200 and the old factor and codes gone; matrix rows | V6.4, V7.5 |
| **Information disclosure:** a notification's second line shows what the reader may no longer see | `NotificationView.context` (T2, ADR-0074) | Context is computed when the list is read, never stored: each source checks the reader's access now with the rule of the page the link opens (the memo's reader rule, the meeting's recusal and restriction, the action's readers, the role's unit). Nothing readable, no context. The mention's excerpt is the note's current text, only if the reader may read that note. The stored `params` gain only ids (`noteId`, `unitId`). `RecusalLeakIT` scans `context` too; `NotificationContextIT` takes access away after the notice | V8.2, V8.3 |
| **Information disclosure:** a subject, remark or action title in an email | outbox (T2) | Emails and the outbox are unchanged: they render from `params`, which hold no subject, remark or title (`MemoNotifier`, ADR-0067). `NotificationContextIT` asserts the outbox row of a mention and an action holds no text | V14.2 |
| **Information disclosure:** another person's notifications through the filters | `GET /me/notifications` (T2) | Every query stays limited to the session's user on top of RLS; `category` is checked against the enum (400 otherwise); the cursor is opaque and only orders the caller's rows | V8.2 |
| **Denial of service:** context or filters slow the list | T2 | One batched query per source per page; a failed source leaves its rows without context and is logged, the page still answers; the budget of `design.md §6` measured by `NotificationPerformanceIT` | V2.4 |
| **Information disclosure:** facet counts reveal memos the reader may not see | `POST /search` (T2) | The extra candidate call runs with the reader's scope (`search_find` takes the reader, clearance and units), so counts are over readable memos only, as the results | V8.2 |
| **Denial of service:** filters that apply on change flood search | Search (T3) | One request per change after a 300 ms pause; the per-user rate limit (30 a minute) and its 429 state are unchanged; one audit entry per search as today | V2.4, V16.3 |
| **Information disclosure:** search words in the address | Search, Saved searches (T3) | Words stay in `#q=`; filters in the query are ids and fixed words; saved searches open through `locationOf` as today | V14.2 |
| **Information disclosure:** saved search labels name types or units the owner may not see | `SavedSearchView.labels` (T2) | Memo type and unit names are directory data every signed-in person reads (`directory.read`); only the owner's own searches are answered | V8.2 |
| **Information disclosure:** the position history shows holders to readers who may not see the history | Org history page (T2, T8) | The rule is `getOrgHistory`'s (`audit.read`, or `org.manage` on the object); the page hides the section on 403, as today, not by CSS; assignment entries name people the position page already shows | V8.2, V16.3 |
| **Repudiation:** organisation changes without a trail | T8 | No write path changes; every unit, position, assignment and reporting-line change keeps its audit entry, now also shown on the position | V16.3 |
| **Elevation of privilege:** a tool drawn for the wrong person is built | Organisation, Position (E06-D19, E06-D22) | The app's rules win over the boards (`canManage` per unit, the history rule); every write keeps its server check | V8.1 |
| **Spoofing:** a password change or new recovery codes without step-up | My security (T7) | The server's `stepUp.require()` is unchanged; the dialogs go through `useWithStepUp`; a cancelled step-up does nothing | V6.3, V7.5 |
| **Information disclosure:** devices' addresses shown to others | My security (T7) | `GET /me/sessions` is the person's own; the page adds relative times only | V8.2 |
| **Information disclosure:** a filter or category in the address | Notifications (T4) | Fixed words only (`show=unread`, `category=WORKFLOW`) | V14.2 |
| **Tampering:** a new page part needs a looser CSP | Every page | Kit components only; Recharts' CSP-safe setup for the new chart forms; the fixture runs on every visit; the CSP is unchanged | V3.4 |
