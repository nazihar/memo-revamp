# E08 Director mode — research

> Step 1 of `AGENTS.md §5`. Answers E08's share of overview §6 **R8**, and the epic's own question: how director mode is chosen, scoped and drawn (ADR-0082). Every source was accessed on 2026-12-21.

## 1. Versions and licences
E08 adds **no dependency**. It recomposes screens on what the repo and the book and voting lanes already pin.

| Library | In the repo | Latest stable | Licence | Notes | Source |
|---|---|---|---|---|---|
| `@tanstack/react-router` | 1.170.44 | 1.171.0 | MIT | Route `staticData` carries the director flag; nothing new needed. Renovate's usual bump | <https://registry.npmjs.org/@tanstack/react-router/latest> |
| `react` | 19.3.0 | 19.3.1 | MIT | — | <https://registry.npmjs.org/react/latest> |
| `@base-ui/react` | 1.9.0 | 1.10.0 | MIT | The kit's primitives (ADR-0071); no change for E08 | <https://registry.npmjs.org/@base-ui/react/latest> |
| `pdfjs-dist` | 6.4.299 | 6.5.438 | Apache-2.0 | The book lane decides the bump (E03 log Q2); E08 uses the viewer as E03 leaves it | <https://registry.npmjs.org/pdfjs-dist/latest> |
| `@fontsource-variable/geist` | 5.3.0 | 5.3.1 | OFL-1.1 | The kit's font (ADR-0072). Director mode keeps it (§2, option C) | <https://registry.npmjs.org/@fontsource-variable/geist/latest> |
| `@fontsource-variable/atkinson-hyperlegible-next` | — | 5.3.1 | OFL-1.1 | Direction B's font (Phase 1a E01). **Not adopted** (§2 C); listed because log Q5 asks the owner | <https://registry.npmjs.org/@fontsource-variable/atkinson-hyperlegible-next/latest> |

## 2. The epic's questions

**A. How is the mode chosen and remembered?**
- **A1. A choice stored on the server per person** (`AUTO`, `ON`, `OFF`). `AUTO` follows a rule computed by the server.
  - Pro: it follows the person to every device. Directors read at the office, at home and on a tablet's browser.
  - Pro: it is known before the first paint, so the page never flashes from one frame to the other.
  - Con: a table, an endpoint and an audit event.
- **A2. A browser preference** (`preferences.ts`), with the default computed in the browser.
  - Pro: no backend.
  - Con: the choice is lost on each new device. The rule needs facts the browser does not have (whether the person holds an org position). Its keys are meant for small UI switches.
- **A3. No choice: the rule alone decides.**
  - Con: the overview says the user switches. A chief executive who sits on the board could never use it.
- **Recommendation: A1.** It costs one M task, and it is the only option that keeps a director's choice across devices.

**B. What does the mode change?**
- **B1. The frame and the scale only.** The same routes, the same API and the same authorisation; the director frame shows five places; the pages directors use are the existing ones at a larger scale.
- **B2. A separate route tree** (`/director/...`) with its own pages.
  - Con: notice and email links (`/meetings/{id}?copy=mine`, the vote and signature notices) would need a second form or a redirect.
  - Con: two copies of each screen drift apart (overview risk R6).
- **Recommendation: B1**, with four small new pages for the places that have no page today (§6 of the design).

**C. How is the larger scale made?**
- **C1. The root size and the touch sizes.** In director mode the root font size grows from 16 to 18 px from 640 px wide, and the kit's `touch:` variant (the 44 px sizes, ADR-0072) also applies.
  - Every rem-sized control and text grows by 12.5%. A 44 px target becomes 49.5 px, and the room's 17 px text becomes 19 px. That is Direction B's 48–56 px and 17–19 px.
  - Pro: no component changes and no second set of tokens. The kit stays one kit (R6).
  - The `html` rule in `index.css` already says "director mode larger".
- **C2. A second token set** (Direction B's spacing and type) on a `data-mode` scope.
  - Con: every component would need checking against two scales.
- **C3. Direction B's font** (Atkinson Hyperlegible Next, OFL).
  - Pro: designed for low vision.
  - Con: a second Latin font, more bytes on first load, and a second look beside Geist.
- **Recommendation: C1 with Geist.** The font is put to the owner as a question (log Q5). Phones below 640 px keep the 16 px root, because the kit's phone sizes are already 44 px and WCAG 1.4.10 reflow at 320 px gets tight at 18 px. The boards check this.

**D. The book following the meeting** (E07 log L4: E08 builds it).
- Diligent's followers stop following when they annotate or browse, and a Follow button resumes. Sherpany follows the agenda item, not the page (E07 research §4).
- **Recommendation:** follow by item, as E07's meeting page does. Any page turn, scroll, search jump or annotation pauses following, and a chip "Now: item 6 · Go to it" resumes it. Built in the viewer, so it works in both modes.

## 3. Older, occasional users (`AGENTS.md §3.7`)
- W3C WAI's review of older users' needs: larger text, including in controls; larger link and target areas; plain, consistent navigation; few modes and no time pressure. WAI concludes that WCAG covers most of these. <https://www.w3.org/WAI/older-users/>, <https://www.w3.org/WAI/WAI-AGE/comparative.html>
- WCAG 2.2: 2.5.8 asks for 24 px targets and 2.5.5 (AAA) for 44 px. Director mode's 48–56 px is above both. Phase 1a E01 research has the source.
- **What follows for us:**
  - every action is a visible, labelled button, with no swipe or long press and no icon-only command;
  - Sign out is in the top bar, not in a menu;
  - one column of reading; the five places are always in view.

## 4. What leading board portals do (R8)
- **Diligent Boards (web, directors):** after sign-in, Home holds "Awaiting review" (approvals, minutes, questionnaires) and "Books and reports" for upcoming meetings. It has no separate simple mode; the director experience is a separate app surface. <https://help.diligentoneplatform.com/helpdocs/boards/en-us/Content/boards-web-director/getting-started/home-page-bwd.htm>
- **OnBoard:** Home is the landing page, with recent and upcoming meetings, open action items, and an "Awaiting Response" panel for approvals, votes and eSignatures; completed ones drop off. <https://help.passageways.com/hc/en-us/articles/30920789549837> (via search; the page refuses automated fetches), <https://www.onboardmeetings.com/board-portal/communication>
- **Nasdaq Boardvantage:** a personalised dashboard for directors, with an Actions area for approvals, votes, consents and signatures. <https://www.nasdaq.com/solutions/governance/boardvantage/features/dashboard>, <https://nasdaq.com/solutions/governance/boardvantage/features/approvals-signatures>
- **Convene:** claims directors learn the interface in about 30 minutes, and WCAG 2.1 on iOS. It shows no documented large-type mode. <https://www.azeusconvene.com/board-portal/user-profiles>, <https://www.azeusconvene.com/board-portal/key-features>
- **Adopt:** one home that puts "waiting for you" (votes, signatures, replies) above the next meetings and their books.
- **Do better:**
  - a real larger scale, not only a separate app;
  - the director stays in the same app as the secretary, so every notice link works in both modes;
  - a visible way back to the full app.
