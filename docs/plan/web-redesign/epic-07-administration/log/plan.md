## 2026-12-05 — Plan

- **Where things stood.** E01–E03 were built; E04 and E05 were being built in other worktrees. The gate is delegated (`../../overview.md §11` Q2), so the plan goes straight to build. Per the owner's rule of 2026-11-29 the plan rides in the first build PR, T1 (the admin kit). STATUS is left to the close task.
- **Read for the plan:** the overview's E07 row, §3 "E07" and §5 (X1–X11); Rules §9 (admin patterns); the 54 administration boards, desktop and phone; `app/navigation.ts`; the 21 admin routes and their pages in eight feature folders; the four `VersionPanel`s; the admin controllers and views behind them; the e2e journeys that touch admin pages.
- **The owner's rule of 2026-12-05, API first.** Every backend and contract change of E07 is one task, **T2**, landed as one PR before the screens that read it. Screen tasks do not change `contracts/openapi.json`. That moved four reads found while planning (E07-a formatted missing numbers, E07-b DoA position holders, E07-c the mail log's Failed filter and total, E07-d user counts) into T2 beside the X list, rather than leaving them to the screens (`research.md`).
- **Tasks** (`tasks.md`): T1 kit and plan; T2 the API; T3–T11 the screens grouped by section, each owning its pages' files; T12 the close.
  - Start at once: T2. Once T1 has merged: T4, T5, T7, T10 (T4, T7 and T10 merge after T2, for one field each). Once T2 has merged: T3, T6, T8, T9, T11.
  - With 3–4 builders: T2, T5, T7, T4 first.
- **Decisions taken here** (design):
  - Section links come from `adminSections` and each page's `audience`; mounted once in `_shell.tsx`; none on detail pages or with one visible page.
  - One versioned-editor shell for all four editors, with the differences as props (`conflict`, `draftActions`, `publishedActions`, `reasons`, `locked`). The committee type editor (E09) uses it; the memo type board's form wins over the committee type board's (D8).
  - Lists filter client-side when they are short and through `q` when they are long.
  - The Save bar is a kit part built by T10 (only settings pages use it).
  - "Versions to review" on the Overview reads the version lists the page can already call; no new endpoint.
- **Design defects** D1–D10 (`design.md §8`) are fixed in the boards or NOTES at T12; D3 (Classification's arrows) is an app fix in T4.
- **Kept although the boards leave it out** (`design.md §7`): the builder's live validation, Problems list and migrations; the memo type's template states and field extras; Security's Discard; the batch's Problems filters; Release on Open tasks; Substitutions' Move open tasks.

## 2026-12-05 — Decisions on the plan's open questions

Taken by the coordinator under the owner's delegation, all as recommended:
1. **E07-a to E07-d are built in T2** with the X list (formatted missing numbers, DoA position holders, the mail log's Failed filter and total, user counts).
2. **"Import a file" leaves the Workflows list's footer** (D10); Import stays in the builder's draft bar (T7).
3. **"Versions to review"** on the Overview reads the existing version lists; no new endpoint (T3).
4. **One form for the version bar:** the memo type board's ("Version 4 · Draft", actions in the bar) for all four editors, E09's committee type editor included (D8).
5. **T4, T7 and T10 may start before T2 and merge after it.** They do not change the contract.
