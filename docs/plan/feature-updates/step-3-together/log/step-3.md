# Step 3 brought together: log (2026-12-24)

Viewer and marking (items 10, 2) and signatures (item 11's first part, item 12) joined on `updates/step-3-signatures` for one pull
request, on top of step 2. What each group built is in `../../step-3-viewer/log/handoff.md` and `../../signatures/log/handoff.md`.

## Joined
- The memo reader draws the signatures: on the pages of the current version of a submitted memo, and on one page after the last for
  those without a place. The signature takes no pointer events, so the words under it can be selected and a note put over it.
- One request approves: `TaskDecisionRequest` carries the remark, the comments to send and the signature shown. Submitting,
  withdrawing and the rest keep `RemarkRequest`.
- Migrations did not clash: autograph V1, memo V27 and V28, minutes V10, voting V2, beside step 2's memo V26, identity V7, meeting V14.
- The audit catalogue has words for the eight new events (`autograph.*`, `memo.comments.sent`, `memo.marks.changed`,
  `memo.signature_places.updated`, `vote.written_decision.opened`).
- A person's corrected name (item 23) does not change a signature: an approval, a confirmation and a written answer keep the name
  they were signed with.

## Security
Each group's change was reviewed by its builder and then by the other group. Signatures: seven findings, all fixed
(`../../signatures/threat-model.md`). Viewer and marking: one, fixed (`../../step-3-viewer/log/handoff.md`): the same comment sent
twice at once failed as a server error; now it goes once.

## Tests, on the joined code with step 2 in
- Backend: the whole suite in two halves (the machine ran out of memory once). Three of the first 1,466 tests failed: the recusal
  registry lacked the written decision (now listed, and probed like the vote), and a live-stream test that waits a few seconds
  while other suites ran beside it. All three pass in the second half, which had no failure. detekt and SpotBugs clean.
- Web: all 1,935 unit tests; one failed, the list of pages that draw their own heading, and passes with the memo reader in it.
- Browser: all 674 `smoke` tests with a real document server: 529 passed, 145 skipped themselves, none failed. New: a signed memo
  converted by the document server is marked over its words and over the signature, and one comment is sent.
- Looked at by eye: the chair's name on real approved minutes stands on its line, at the end.
- First page's scripts within the 256,000-byte limit. Reference pictures: My security with a saved signature, and the phone's
  approve box, rendered again.

## After the merge: the master-only checks (2026-12-24)

- Master 55940abb: `ci`, `deploy-dev` and `load` (all eleven jobs) green; dev up.
- Nightly 51637384336: the backend suite, whole in one test JVM, ran out of heap and skipped every job that needs the jar. It now runs in the PR stage's four shards, and the jar is a job of its own. `DemoMeetingsIT` failed from the 25th of a month on (Dhaka): the held review, 24 days ago, falls in the current month and the committee's year has one meeting more. The bound follows that now.
- Nightly 51653301133 (without the backend suite): pictures, pseudo-locale, the Chromium documents leg (writing in the browser, the board cycle), Helm, ZAP and Gatling, book volume, PIT and Lighthouse green. Firefox and WebKit legs red; the causes, all fixed:
  - the preview server sent "not modified" without the security headers, so WebKit refused PDF.js's worker and a document opened by its address stayed on "Opening". Production's nginx sends them (checked on dev);
  - tests measured the window where WebKit's 10 px scrollbar takes room (the legs carried since Phase 5);
  - axe read dialogs half faded; the settled check now wants three calm frames;
  - a tooltip was 5 px wider than a 320 px screen (`ui/tooltip.tsx`): the one fault in the app;
  - smaller ones: a row's menu opened before the filtered list came, "Staying, not voting" missing from a test's words, 30 s for four axe runs.
- Nightly 51671987646 on the branch: the four backend shards, every WebKit leg but one test, and Firefox's but one. The rest: `minutes-approval` looked for "Page 1 of d+" (a lost backslash); whole journeys take Firefox and WebKit up to 30 s, so the two projects allow 90; axe caught an icon button's own tooltip fading in; the kit's `ScrollArea` (the gallery only) didn't notice its content growing.
