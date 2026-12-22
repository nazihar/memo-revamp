# E08 Director mode — demo notes (for E10's `demo.md`)

About 8 minutes, on dev or locally, after the book, annotation and voting parts (E03–E05), with the same accounts. Phase 4's `demo.md` has their password and TOTP secret. Show it at a laptop's width first (1280 px), then on a phone or a narrow window.

| Account | Role here |
|---|---|
| `board.member@demo.example` (Demo Board Member) | Chairs the Board Risk Committee and the Board Audit Committee, a member of the Board; no position, no role: **director mode by default** |
| `director@demo.example` (Demo Director) | Chairs the Management Credit Committee and holds the CEO position: the full app by default; may choose director mode |
| `secretary@demo.example` | Circulates a resolution and runs the meeting for the follow |
| `admin@demo.example` | No seat: no director mode offered |

**The seed.** For Demo Board Member: an invitation to answer again (BRC's next meeting moved), draft minutes to comment on (BRC 1/2026), the books of their upcoming meetings, and an open action of the Board Audit Committee, "Agree with the external auditor the points of this year's management letter" (BAC A1, due five days after the seed, overdue later: Home shows it either way). A vote needs a circulation: the secretary sends one live (step 3), or uses one left by the e2e runs. Signing: the demo's held MCC minutes wait for Demo Director's signature (E06), so signing in director mode is shown as Demo Director.

| # | Show | Who, where | What to point out |
|---|---|---|---|
| 1 | Signing in | `board.member@` signs in | Director mode straight away, with no flash of the full app; the intro card once ("Got it"). Larger text and controls (every control at least 48 px), five places, Sign out and Use the full app always in sight |
| 2 | Home | Home | The greeting and the organisation's date; **Waiting for you**, most pressing first: votes, signatures, invitations, minutes, then one line for actions due or overdue, each with one button; **Your next meetings** with the book line ("Revision n · n pages · issued …"), Open the book and Open the meeting |
| 3 | A vote | `secretary@` circulates a BRC circular resolution (one item, its motion); back as `board.member@` → Home | The vote is first in Waiting for you; Vote opens the circulation in the director frame; For → "You are voting For" → For; a fresh code if asked. Home no longer lists it |
| 4 | Reply | Home → the invitation row | Yes, in person, from the row: "Your answer is saved." Apologies opens the dialog with the alternate |
| 5 | Board books | Board books | Coming up and the past 30 days, each meeting's own copy; Show earlier meetings goes back 90 days more. Open the book opens the viewer on the reader's own copy (watermarked, E02) |
| 6 | The book follows the meeting | `secretary@` starts a BRC meeting with papers and sets an item in progress; `board.member@` opens its book | "Now: item n"; the secretary moves on and the pages follow, said aloud by a screen reader, the focus unmoved. A bookmark pauses it: "Now: item n · Go to it". An item without papers: "not in your book". It works in the full app too |
| 7 | My actions | My actions | BAC A1 with its due date or how overdue; Open goes to the action's page in the director frame (post an update, mark it done) |
| 8 | My account | My account | How memo looks for you (Let memo choose, Director mode, The full app), the password, two-step sign-in and devices, language and theme, notification settings |
| 9 | The full app and back | Use the full app; then the account menu → Use director mode | The switch without a reload. A full-app page opened from director mode shows the band "This page is part of the full app." with Back to director mode |
| 10 | Signing | `director@` → account menu → Use director mode → Votes and signatures → Sign | Sign opens the minutes in the director frame; the Signatures card's Sign the minutes, the dialog with the test certificate (needs the document server: on dev and the local stack) |
| 11 | Who gets it | `admin@` | No Use director mode in the account menu: no seat, no director mode |

Point out: director mode is the same app at a larger size, never a different set of permissions: anything the person may open in the full app opens from it, and nothing they may not see appears in it. The choice is the person's own, kept on the server, so it follows them to the iPad and back; memo chooses it for people who only sit on committees.

Automated evidence: `web/e2e/smoke/director/e08-t3-frame.spec.ts`, `e08-t4-places.spec.ts`, `e08-t5-follow.spec.ts`, `e08-director-cycle.spec.ts`; `DirectorModeIT`, `DirectorModeRlsIT`, `DirectorModeRuleTest`, `DirectorModeArchTest`, the DIRECTOR surface of `PaperLeakIT` and `RecusalLeakIT`; Vitest `director-frame.test.tsx`, `places.test.tsx`, `director-meeting.test.tsx`, `book-follow.test.tsx`; the nightly visual baselines `web/e2e/visual/director.spec.ts`.

**Not done by a person:** the screen-reader pass (NVDA with Firefox, VoiceOver with Safari) over the frame, Home, the follow and the vote is carried to E10's usability check (overview §5), as earlier epics carried theirs. The keyboard pass is in the journeys (every step by keyboard), and axe runs at every step.

On dev, check first that the seed has run: Demo Board Member's My actions lists BAC A1. The demo data drifts (seeders only fill gaps).
