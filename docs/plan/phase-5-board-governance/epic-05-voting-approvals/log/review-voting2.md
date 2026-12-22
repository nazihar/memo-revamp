# Review fixes: the voting lane, part two (2026-12-22)

Lane **voting**, branch `phase5/voting`, on the two reviews of part two (E05 T8–T10, E07 T5–T7): the code review (9 should-fix S1–S9, 12 nits N1–N12) and the security review (3 low L1–L3, 4 informational I1–I4). Each finding was checked against the code first; all nine should-fix and the three lows held. The lead's decisions (2026-12-22) are applied as given. Two items found by the director lane's full runs were added to the round (D1, D2).

## Should-fix

| Finding | What was done | Test |
| --- | --- | --- |
| **S1** Notes: a 412 during an in-flight save discarded the typed text | The 412 path keeps the text and goes to the "Show theirs / Keep mine" offer (refetch, offer); the cache write after a save keeps a newer version already fetched; the offer check runs again once the in-flight save ends. | `live-meeting.test.tsx` "keeps the typed text … (412)" |
| **S2** A withdrawn or discarded circulation showed its deadline as the withdrawal date | `MeetingResponse` has no status-change time, so the date is dropped (lead's decision): "Withdrawn: “{reason}”" or "Withdrawn." | `circulation.test.tsx` |
| **S3** The demo seed was not gap-filling after a failure part-way | The special meeting and each circulation are seeded in one tenant transaction each (every service call joins it): a failure leaves nothing, is logged as an error, and the next run seeds it whole. `ForumSeeding.proposeTypeChange` logs an error when a committee type's change is skipped because a version is open. | `DemoMeetingsIT`: a run whose ballots are refused leaves no meeting, circulation or vote; the normal run then seeds all and the second run adds nothing |
| **S4** Focus lost after the voting writes and "Make this the current item" | After a ballot or a casting vote focus goes to the vote card; after Open, Close and Cancel to the vote panel's section; after Make current to the item's card (`itemElement`); each with `preventScroll`, each a `tabIndex=-1` element that stays. | `vote-card.test.tsx` (ballot, casting), `vote-panel.test.tsx` (open, close, cancel), `live-meeting.test.tsx` (make current) |
| **S5** "Votes waiting for you" did not refresh when a vote opened in a meeting | The simpler correct one: opening a meeting's vote, and cancelling an open one, publish `user.notifications` (no row, no body) to the people who may vote on it now (the seats filled and eligible; never the recused or those staying without a vote), which "Votes waiting" already refetches on. | `VotesIT`: the six who may vote are told on open and on cancel; the recused director is not |
| **S6** Polling that does not stop or ignores the live channel | Circulations poll through `useLiveInterval` every 60 s (the page's votes, the lines and `useVote`); the meeting page re-reads the meeting when the register's status differs from it; `refreshVotes` also invalidates the meeting (a circulation's top no longer stays "Out for votes"). `getMeetingVotes` polling was already limited to a meeting in progress: the stale status was the cause. | covered by the existing page tests |
| **S7** N+1 in `/me/votes` and the sweep | See "S7: statements" below. | `VotingReadsIT` (new), `VotesIT`, `CirculationSweepIT` |
| **S8** Close the vote: NOT_QUORATE asked for a reason field not on screen | On NOT_QUORATE the dialog shows the reason field (local state) and invalidates the quorum; with the override NEVER it says the vote cannot be closed. | `vote-panel.test.tsx` (two) |
| **S9** The recused chair kept presiding | The lead's decision: the presenter rule is item-aware. A chair or vice-chair recused from the item in progress (an effective declaration: declared and leaving, or ruled out) does not preside over it; the next seat present and not recused does (the vice-chair, as the casting vote already passes to them). The chair moves the meeting *to* the item and presides again from the next. Secretaries and `forums.manage` are not limited. The register gains `presentingAs` (N1) and `presidingRecused`; the recused chair reads a plain note in place of the strip ("You are recused from this item, so you do not preside over it …"); `RecusedNow` is unchanged. Staying without a vote does not stop the chair presiding (not a recusal). E07 design §1.3 and ADR-0079's amendment of ADR-0064 updated. | `PresenterRuleTest` (rule, property), `PresenterIT` (move refused, the vice-chair moves, register fields, the chair back on the next item), `live-meeting.test.tsx` (the note, no strip) |

### S7: statements

`/me/votes` (`VoteReads.mine`): the meetings in progress and the circulations out are filtered in the query (`Meetings.liveMeetingsOf`, one join of audience and meeting) instead of reading every meeting ever attended; votes the viewer already cast are dropped before any electorate is read; each meeting's open votes get their electorates from `ItemVoters.nowAll`, which reads the meeting, its rule, roster and register once and the recusals and those staying without a vote for all its items in one read each (`Recusals.ofMeeting`, `notVotingOfMeeting`; `LiveQuorum.evaluateItems`).

The sweep's reminder pass (`CircularReminders.due`): one query for the open circulation votes closing within the longest window **with no DEADLINE reminder yet** (a vote reminded once is not looked at again), their meetings in one read, each committee type's `reminderHours` once per type version, the window applied before any per-vote read; then per circulation in the window one `nowAll`, the ballots of all its votes in one read, and one multi-row `INSERT … ON CONFLICT DO NOTHING RETURNING` per vote. The window is applied in memory right after that one batched read, not in SQL: `reminderHours` lives in the committee type's version (the forum module's table), and a join from the voting module across it, or a column on the vote, would need a cross-module query or a migration in a part that has none.

Measured by `VotingReadsIT` (statements per call; the same scenario run on the old code by swapping the three files back for one run):

| Call (circulations out: 1, then 2, then 3; their votes 1, 3, 1) | Before | After |
| --- | --- | --- |
| `/me/votes`, the director (1, 4, 5 votes waiting) | 29, 73, 95 | 24, 42, 60 (18 a circulation, whatever its votes) |
| The reminder pass, nothing due (outside every window) | 5, 11, 15 | 4, 4, 4 |
| The reminder pass inside the window, everyone already reminded | 95 | 1 |

T10's volume figures (209 statements for the director's `/me/votes`, 86 for the sweep with nothing due) came from three committees' circulations and a meeting in progress; with the change the first grows by about 18 per meeting or circulation with an open vote, not per vote, and the second stays at 4 whatever the votes closing within a week.

The p95 figures of `VotingPerformanceIT` are for the weekly `voting-volume` job (T10's log).

## Low (security)

| Finding | What was done | Test |
| --- | --- | --- |
| **L1** The load overlay's unauthenticated JMX in the install folder | `compose.load.yaml` moved to `ci/` (its `extends` stays relative to the project directory, deploy/compose/onprem; `docker compose config` checked); `onprem-stack.sh` points at it; the file's comment says JMX is the whole MBean server. `ci/onprem-smoke.sh` (CI's on-prem smoke) now fails if any file under `deploy/` contains `jmxremote.authenticate=false`. `load.yml` masks the demo password and TOTP secret in `live-load` (and in the job before it, which read them the same way). | `docker compose … config` resolves; the guard's grep finds nothing |
| **L2** `SeedSessions` escaped the seeding facades rule | Renamed `SessionSeeding`, so "only the demo seeders use a seeding facade" covers it. | `ArchitectureRulesTest`: the demo voting seeder depends on it, and the rule fails on a class outside the demo that calls it |
| **L3** A presenting chair's secret choice shown large while confirming | Secret ballots: the confirmation reads "Confirm your vote", the button "Cast vote", the choice once in body text ("Your vote: Against."). In live mode the presenter's vote card shows "Vote from your own device" with a "Vote here" disclosure in place of the choices (every vote, not only secret ones: the screen is the one on show). | `vote-card.test.tsx`: the secret dialog's wording (the choice once, no button naming it), the disclosure |

Informational: I1 accepted as the review says; I2's alert is on the counter (runbook unchanged; N8 below); I3 is L1's mask; I4 needs nothing.

## Nits

| Nit | Disposition |
| --- | --- |
| N1 vice-chair labelled "the chair" | Fixed: the strip's wording comes from the register's `presentingAs`; the tie carries `chairRole` and both casting-vote lines say "the vice-chair" when they give it. Tests in `live-meeting`, `vote-card`, `vote-panel`, `CastingVoteIT`. |
| N2 "Try it" could show an older sample's answer | Fixed (a `current` flag); `voting-tab.test.tsx`. |
| N3 a new Idempotency-Key per presenter move | Recorded: If-Match already makes a replayed move a 409 that names the current item; the wording for one's own move is a follow-up. |
| N4 move notices never clear | Recorded: clearing on a `seq` change races the refusal path (the re-read lands after the notice is set); needs the seq at refusal time. |
| N5 a past deadline read "in 1 hour" | Fixed: "closing now"; `votes-waiting.test.tsx`. |
| N6 circulation default dates on the browser's day | Recorded for E10 (use `orgToday()`). |
| N7 truncated comment and stray `X` | Fixed. |
| N8 seal alarm once per vote; the audit lookup's index | Recorded: kept once per vote (the counter counts every try, and the runbook alerts on it). |
| N9 demo circulations expire a week after the first seed | Fixed with S3: a circulation is seeded again, a week from that run, whenever none with its title is out. |
| N10 vote cards on older revisions and previews | Fixed: `VotesProvider` only on the latest revision (and a circulation's preview, where its motions show); `vote-card.test.tsx`. |
| N11 a step-up refused again after success ends silently | Recorded. |
| N12 two concatenated strings; `cancelledEnded` wording | Recorded for the i18n pass. |

## Added to the round (director lane)

- **D1** `Follow.tsx`, `LiveStatus.tsx` (and `PresenterStrip.tsx`) used `text-[13px]`/`text-[15px]`: now `text-meta` and `text-base`; `type-scale.test.tsx` passes.
- **D2** `admin-console.spec.ts`: "today" is the organisation's day (Asia/Dhaka), as the page reads the period, not the runner's (a UTC runner is a day behind from 18:00 to 24:00 UTC); mirrors the director branch's `ff683312`.

## Tests run

- Backend, locally: voting, attendance, `PresenterIT`, `RegisterReadsIT`, `ArchitectureRulesTest`, `DemoMeetingsIT` (132 tests); `VotingReadsIT`, `PresenterRuleTest`, the meeting and live packages, the leak suites, `ModularityTest`, the contract tests (89 classes, 360 tests); voting, `PresenterIT` and `DemoMeetingsIT` again after the last refactors (20 classes, 98 tests, 0 failures). detekt, ktlint and spotbugsMain clean.
- Web: `tsc -b`, ESLint, Prettier and `pnpm i18n` clean; Vitest on the touched areas (172 tests in 12 files) and `type-scale.test.tsx`.
- E2E on a local backend and preview: `T08`, `T09`, `t6-live-meeting`, `voting-meeting`, `voting-circular`, `admin-console` and the rest of `e2e/smoke/live`, all passing. `T09` now opens "Vote here" when the presenter votes (L3); `voting-meeting` and `voting-circular` confirm a secret ballot under "Confirm your vote" / "Cast vote".
