# E08 Director mode — test plan

> Step 6 of `AGENTS.md §5`, following `TESTING_STRATEGY.md §13`.
>
> **CI stages:**
> - PR: unit, integration, matrix, arch, Vitest, axe, smoke e2e;
> - nightly: visual baselines in both modes, browsers.
>
> The local working rule (overview §2) applies: the changed tests while building, and the lane's full suite before the PR.

## Risks covered
- Director mode treated as an access rule, or changing what the API returns.
- The default rule wrong for a person: a secretary or a staff member put in director mode, or a director left out.
- The director pages leaking a recused item through composition or the follow chip.
- Targets or text smaller than promised, or pages that do not reflow at the larger scale.
- A flash of the wrong frame at sign-in.
- The book jumping under a reader who is reading on their own.

## Seed data
- **Demo tenant, as it is:**
  - `board.member@`: BRC chair, no position, no role. On by default.
  - `director@`: MCC chair, CEO position. Off by default, available.
  - `secretary@`: available, off.
  - `admin@`: not available.
- **Added in T4 (filling gaps only):** for `board.member@`, an unanswered invitation to an upcoming BRC meeting with a published book, so Home's "Waiting for you" has a reply. The vote and the signature come from the E05 and E06 seeds, if those name `board.member@`; otherwise T4 adds them.
- **Canaries:** ADR-0062's canaries on an item `board.member@` is recused from (E05/E07's seeds use `director@`'s recusal on item 5; T6 adds a BRC one for `board.member@` if none exists).

## Tests per task
| Task | Layer | Tests |
|---|---|---|
| T2 | Unit | `DirectorModeRuleTest`: every combination of seat role (chair, vice-chair, member, alternate, secretary, none), seat state (in office, ended, future), position (none, held today, held only in the past) and grant (none, one) → `available`, `byDefault`; `ON` without `available` resolves off |
| T2 | Integration | `DirectorModeIT`: GET per demo person; PUT each transition of design §1.3; the same PUT twice audits once; 422 `NOT_AVAILABLE`; 422 FORMAT; 401 anonymous; CSRF missing → 403 |
| T2 | RLS / cross-tenant | `DirectorModeRlsIT`: tenant B's session cannot read or write tenant A's row; `FORCE` checked; no DELETE grant |
| T2 | Arch | `DirectorModeArchTest`: only `forum.internal` uses the store; only the controller calls `DirectorModes` (the mode is never an access input) |
| T2 | Matrix | rows of design §4.1 in the authorisation matrix suite |
| T2 | Performance | ≤ 5 statements and < 50 ms in `DirectorModeIT` (statement counter, as `MemberBookApiIT`) |
| T3 | Vitest | frame per (mode × route flag); band; intro once; switch both ways without reload; `beforeLoad` holds the mode before first render (no full frame rendered for a director) |
| T3 | Accessibility | axe on the frame, light and dark, en and ar; computed sizes: every interactive element ≥ 48 px and body ≥ 18 px at 1280 px; reflow at 320 px |
| T3 | E2E | `director/e08-t3-frame.spec.ts` |
| T4 | Vitest | per place: loading, empty, error per section, ordering of "Waiting for you", the chair's minutes row |
| T4 | E2E | `director/e08-t4-places.spec.ts`; Home's timing recorded on dev |
| T4 | Leak | the director pages added to the screen probes of the recusal leak suite: as `board.member@` recused from the canary item, no canary text on Home, Board books, Votes and signatures, or My actions |
| T5 | Vitest | the follow state machine: following → paused (page turn, scroll beyond the item, bookmark, search result, What changed line, a tool, an earlier version) → following (Go to it); not in your book; polling fallback |
| T5 | E2E | `director/e08-t5-follow.spec.ts` (chair and director contexts; a recused reader's chip shows no title) |
| T5 | Visual | the opted-in pages in both modes at 320, 640, 1024 and 1280 px (nightly) |
| T6 | E2E | `director/e08-director-cycle.spec.ts` on CI and against dev |
| T6 | Manual | keyboard and screen-reader pass (overview §5), recorded |

## State-machine coverage
- **Choice (design §1.3):** each allowed transition: AUTO→ON, AUTO→OFF, ON→OFF, OFF→ON, ON→AUTO, OFF→AUTO.
- **Forbidden:** ON when not available, a write for another user (no route; a 404/405 test), and an unknown value.
- **Follow (design §7):** following → paused for each kind of move, paused → following, and the not-in-your-book case in both states.
