# E03 Memos in the app — the Android part

> Boards 2 to 8 and 11 to 13. How the core works is E02's design; the wording is `docs/design/mobile/words.md`.

| Part | Where | Notes |
|---|---|---|
| Lists and search | `memos/`, `HomeScreen.kt` | Waiting for you, Ongoing, Ended; list and memo side by side on a tablet |
| The memo | `memos/` | Document, attachments, note sheet by round, who approves |
| Decisions | `decide/` | Only what the server's `allowedActions` offers. Each keeps one idempotency key through retries |

**Differs from the boards:** the Recommend sheet does not show "What goes on the memo" (board 4). Only an approval puts a signature on a memo, and the server has no preview for the rest.

**Acceptance**
- Given a memo that changed since it was opened, when the person approves it, then the app says so and records nothing.
- Given an answer that was lost, when the app tries again, then one decision is recorded.
- Given no connection, when a memo is open, then its decisions are off and the screen says why.

**Tests:** `DecideTest` and the screens' tests on Robolectric; the core against the real server (E02 `log/T04.md`). The journey on an emulator against a real server is E05's.
