# Feature updates, Meetings group: plan

Items 24, 6 and 30 of the owner's list ("memo feature updates", agreed 2026-12-23/24), built in that order. The list says what
each item does; the approved drawings of item 30 are in `docs/design/web-ui/feature-updates/`; this page says how it is
built. No new dependency.

## Design

| Item | How |
|---|---|
| 24 Meetings table | `MyMeetingsPage`: every column wraps in a width of its own and the meeting's name takes the rest. Under 1280 px How and Status move under the name. An opened vote in writing says "Voting open, closes 29 Dec" (`StatusBadge`) and its Date is the day it opened. |
| 6 Votes and minutes | `voting/VotesTable` and `minutes/MinutesToRead` on the standard table, cards on phones. Home keeps a list (`home/VotesToCast`) with the row of "Needs your decision". Both read `useVotesWaiting`; director mode is unchanged. |
| 30 Adding an item | `agenda/AddItemBox` in every section: a title and Enter. The server gives the item its section's usual purpose. The same box offers waiting papers and regular items not on the agenda. |
| 30 The open item | `agenda/ItemPanel`: beside the agenda from 1280 px, a side sheet to 640 px, the whole screen on phones. Fields save on a pause or on leaving them (`SavedField`); each change keeps its reverse for Undo (`useBuilder`, `edits.ts`). "Who can see this" has a Save button, so nobody is shown an item by accident. |
| 30 Steps | `agenda/steps.ts` works out the stage from the draft (building, asked, commented, ready, published, changed); `Steps.tsx` draws it and holds the buttons, in a bottom bar on phones. |
| 30 Asking the chair | `POST /meetings/{id}/agenda/chair-request` (secretaries, `If-Match`, `Idempotency-Key`). Stores who was asked and when; the chair gets `MEETING_AGREEMENT_ASKED`, in the app and by email. |

**Data:** meeting `V14__agenda_purpose_and_chair_request.sql`: the section's purpose, and the agenda's chair request. Expand only;
a section without one (started before) answers its usual purpose: for decision where waiting papers land or items are approved
together, for noting elsewhere. The committee type's agenda template carries each section's purpose.

## Threats looked at
- **Asking as someone else:** only those who may edit the draft; members, the chair and other organisations get 403 or 404.
- **Pestering the chair:** the button goes once asked and returns only with the chair's comments; the ask carries the draft's version, so a
  double press sends one notice. Agenda writes are rate limited.
- **The notice as a leak:** it names the committee and the date only, never an item, and goes to the chair in office.
- **Saving by itself widening access:** access is the one part that never saves by itself.
- **Two secretaries:** every save and every Undo carries the draft's version; a lost race says so and reloads.

## Tests
Endpoint: happy path, wrong person, another organisation, double submit, stale version, already agreed, published, no chair, audit
event and notice. Web: unit tests per part (adding first), and `e2e/smoke/meeting-updates/`: every column at six widths, the
builder's journey with the chair's notice, and the phone; each with the accessibility checks.
