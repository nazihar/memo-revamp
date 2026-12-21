# E09 Review rooms — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13` and its stages (§9). While building, the lane runs the changed tests and the rooms e2e specs locally; the full suite runs before its pull request (overview §2).

## Scope and risks
- **A room or its documents reach someone not invited, or an invitee after close** (threat model I1, I2).
- **A recused invitee or officer reaches a matter through the room's own screens** (I3).
- **The `sits` refactor of E05's guards changes a circulation or a meeting** (regression).
- **Sign-offs are lost, doubled or changed after close** (T1, T2).

## Tests per slice
| Task | Unit / property | Integration | Security and leak | Performance | Web |
|---|---|---|---|---|---|
| T1 | — | — | — | — | `tools/smoke.py` on every tweak |
| T2 | `MeetingKindTest` (`sits` per kind) | `RoomKindIT`, `RoomInviteesIT`, `RoomPaperAccessIT`, `MeetingKindGuardsIT` (each guard × ORDINARY, CIRCULATION, REVIEW); migrations empty and seeded; contract drift | Matrix `p5-e09-rooms.yaml` (create, invitees, agenda, papers); cross-tenant on every endpoint; uninvited member 404 everywhere | — | — |
| T3 | `RoomRulesTest` (transition table) | `RoomLifecycleIT`, `RoomCloseJobIT`, `RoomBookIT`, `RoomPolicyIT` | Closed and removed invitee: 404 on papers, book, copies, annotations (existing suites with a room fixture) | Open < 300 ms | — |
| T4 | `SignOffStateTest` (Kotest property: latest stands, frozen after close) | `SignOffIT` (idempotency, race, step-up), `RoomTrackerIT`, `MyReviewRoomsIT` | `RecusalLeakIT` and `PaperLeakIT` gain the ROOM surface (summary, tracker, sign-off, lists) with canaries in a hidden title and a comment; log scrub | Summary and sign-off < 150 ms; tracker 30 × 10 < 200 ms; `/me/review-rooms` < 150 ms | — |
| T5 | — | `RoomNoticesIT`, `RoomRemindersIT` (once per person, by-hand rate) | Mail and notice scrub (no title, choice or comment in email); leak suite over the notices | — | — |
| T6 | — | — | — | Budget spec (first route ≤ 256,000 bytes) | Vitest; axe; `e2e/smoke/rooms/e09-t6-secretary.spec.ts`; visual (nightly) |
| T7 | — | — | Closed room shows no document | — | Vitest; axe; `e2e/smoke/rooms/e09-t7-invitee.spec.ts`; keyboard path |
| T8 | — | `e2e/journeys/review-room.spec.ts` | Manual screen-reader pass | — | — |

## Authorisation matrix tests
One test per cell of design §3.1: callers (secretary, recused secretary, chair, `forums.manage`, invitee, recused invitee, invitee after close, removed invitee, uninvited member, `forum.read`, outsider, another tenant) × endpoints (create, invitees, open, extend, close, withdraw, remind, summary, sign off, tracker, lists, papers, book `mine`, copy content, annotations).

## State-machine tests
- **Room, allowed:** DRAFT → SCHEDULED; SCHEDULED → SCHEDULED (extend, invitees, late paper); SCHEDULED → CLOSED (hand, deadline); DRAFT → CANCELLED; SCHEDULED → CANCELLED.
- **Room, forbidden:** DRAFT → CLOSED; anything from CLOSED or CANCELLED (reopen included); open without papers or invitees; extend earlier or beyond `maxDays`; meeting actions on a room and room actions on a meeting or circulation.
- **Sign-off, allowed:** NONE → each choice; each choice → each choice while open.
- **Sign-off, forbidden:** outside SCHEDULED; by a non-invitee, a removed invitee, a recused or restricted invitee; on behalf; COMMENT or DECLINE without a comment.

## Seed data
- Demo tenant (T8): MCC with an open room "Credit proposal" (one matter, two papers, three invitees, one recused through a declaration, one approved) and a closed room with sign-offs.
- Test builders: `RoomFixture` (draft, open, closed; invitees; matters with papers; a placed submission) on top of the book lane's `PaperFixture` and copy fixtures.

## Stages
PR: everything above but the visual and volume runs. Nightly: visual baselines. No new volume test: a room's book is small next to E01's 1,500 pages.
