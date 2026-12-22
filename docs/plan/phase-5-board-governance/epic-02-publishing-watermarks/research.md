# E02 Book publishing and watermarked copies — research

> Step 1 of `AGENTS.md §5`. It answers overview §6 R2 and the copies' part of R8. All sources were accessed on 2026-12-20. The spike is in `E:/tmp/p5-e02-spike/` (`Mark.java`, throwaway, not committed); its input is E01's spike book (`E:/tmp/p5-book-spike/`) grown to 1,530 pages.

## 1. Versions and licences

| Component | Use in E02 | Version | Licence | Source |
|---|---|---|---|---|
| Apache PDFBox (`pdfbox`, `pdfbox-io`, `fontbox`) | Stamping each copy, reading the book from the spool | **3.0.8** (released 2026-07), still the newest; maven metadata last updated 2026-07-15. **No change.** | Apache-2.0 | https://repo1.maven.org/maven2/org/apache/pdfbox/pdfbox/maven-metadata.xml ; https://pdfbox.apache.org/ |
| Noto Sans Regular | The watermark's font, embedded as a subset (as E01's page stamp) | v2.015, already in `resources/fonts/noto-sans/` | OFL-1.1 | `backend/src/main/resources/fonts/noto-sans/README.md` |
| db-scheduler | The copy job | Pinned 16.12.0 (E01 research: 17.x is Renovate's) | Apache-2.0 | https://api.github.com/repos/kagkarlsson/db-scheduler/releases |

**No new dependency.** Rasterising would also be PDFBox (`PDFRenderer`, `JPEGFactory`).

## 2. R2: vector stamping or rasterising

### Spike (PDFBox 3.0.8, file-backed, dev machine shared with two other builders)
Input: a 1,530-page book of 11.6 MB (generated papers: embedded fonts, 50 text lines a page, vector lines, a JPEG every fourth page). Each copy gets a header line ("Prepared for {name} · revision · date · copy code") and the name across the page at 12 % opacity.

| Method | Time per copy | Copy size | Live heap | Name as text | Notes |
|---|---|---|---|---|---|
| **A. Vector text, its own content stream** | 4.9 s | 12.2 MB | 33 MB | yes | The mark is the last stream in each page's `/Contents` |
| **A′. Vector text, merged into the page's one stream** | ≈ 5–6 s | **11.7 MB** | 31 MB | yes | Page content wrapped in `q … Q`, then the mark, recompressed |
| B. Glyph outlines (paths), merged | 10.2 s | 39.1 MB | 48 MB | no | Paths repeated on every page: 3.4× the size |
| C. Raster, 150 dpi JPEG q 0.75 | ≈ 214 s (140 ms a page) | ≈ 820 MB (538 KB a page) | 368 MB of 384 | no | Measured on 60 pages, extrapolated |
| C. Raster, 100 dpi | ≈ 112 s | ≈ 444 MB | 345 MB | no | Visibly soft text when zoomed |

- **15 copies of the 1,530-page book, two at a time (a node's gate):** 27.9 s with A; 85.5 s with B. 3,853 pages with A: 7.7 s and 30.7 MB a copy.
- **Per publish for a 15-member board, one view of 1,500 pages:** A′ ≈ 175 MB and under 30 s; C at 150 dpi ≈ 12 GB and about 27 minutes with two workers.
- **Real books are heavier.** Scanned papers make 100–300 MB books (E01 research §2). A copy is then about the book's size, so a full republish for 15 people is 1.5–4.5 GB. Time is then the storage path (decrypt and encrypt at about 100 MB/s), about 6–10 s a copy.

### Options
1. **Vector text merged into each page's content stream (A′, recommended).**
   - + Exact fidelity: the page is untouched, the mark is drawn over it. The copy is the book's size. Fast and with a small heap. Text stays selectable and readable by screen readers (WCAG).
   - − Removable by a technical person who edits the content stream. Merging into one stream and leaving no annotation, optional-content layer or `/Artifact` tag defeats the one-click tools ("remove watermark", deleting a layer or the last stream), but not a determined editor.
2. **Rasterising every page (C).**
   - + Much harder to remove: the name is in the pixels.
   - − 40–70× the storage and time. Text, search, links and screen readers are lost (fails `AGENTS.md §3.7`). Blurry when zoomed. E04's highlights need text.
   - − It still fails the cheapest leak: a photo of the screen with the name cropped out.
3. **Glyph outlines (B).** The name cannot be found as text. Otherwise the same removal effort as A′, at 3.4× the size.

**Recommendation: option 1.** What the watermark gives is attribution (the name, version, date and copy code on every page, on screen, in print and in photos) and deterrence. Prevention is not possible in any format. That is how ADR-0078 and E03's screens describe it. Two cheap additions help trace a leaked file: a copy code printed in the header, and the copy's id in the PDF trailer's `/ID`. Both are also recorded in the audit.

## 3. Volume and storage per publish

- **Only changed books make copies.** A late change makes copies only for people whose book changed (E01 keys). A paper on a restricted item touches two members, not fifteen. A paper everyone reads touches everyone.
- **Copies are made from one fetch of the book per run** (decrypted into the spool once), two at a time per node.
- **Budgets for the tasks:**
  - one copy of a 1,500-page book < 15 s;
  - 15 copies of one 1,500-page view, all READY, < 120 s after `BookReady`, with SeaweedFS (nightly);
  - heap per copy < 128 MiB.
- **Retention:** copies stay as long as their book, under the forum's retention (`ForumRetention`, "stored only, acted on in Phase 7"). E02 deletes nothing and records the bytes per copy (metric and audit), so the runbook can size storage. Purging superseded copies early is a lever for later (`log/plan.md` Q3).

## 4. Industry practice (R8, copies and notices)

- **Diligent Boards** watermarks per user: by default the user's name with the viewing date below it, behind the text, on page views and exports. Administrators switch it on per site and may add custom text. Source: https://help.diligentoneplatform.com/helpdocs/boards/en-us/Content/boards-web-admin/books/watermarking-documents-bwa.htm
- **OnBoard (Passageways)** watermarks meeting documents and the meeting book with the viewer's name, date and time and the organisation, in a full-page or footer style. The Word agenda download has none. Source: https://help.passageways.com/hc/en-us/articles/18189814361869 (summary from the search engine's index; the page refused automated fetches)
- **Data rooms** (Intralinks, ShareFile) offer the same fields, plus the email address and IP. ShareFile shows no watermark while viewing when a user may download. Sources: https://support.intralinks.com/hc/en-us/articles/9376247297435 ; https://docs.citrix.com/en-us/sharefile/sharefile-vdr/watermarking
- **Notices:** Diligent's "Notify users" after a republish is a separate, manual step (E01 research §3).
- **What we adopt:** the name and date on every page, as the market does.
- **What we do better:**
  - the mark is also on screen and in every copy, not only on export;
  - it carries the book version and a copy code, so a leaked page names the version and the copy;
  - copies are made once at publish rather than per view;
  - notices go only to the people whose book changed, by themselves.
- **Not found** in any vendor's public documents: the storage cost of copies, or how a watermark resists removal.
