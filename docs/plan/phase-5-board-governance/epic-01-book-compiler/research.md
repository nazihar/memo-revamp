# E01 Book compiler — research

> Step 1 of `AGENTS.md §5`. It answers overview §6 R1 and the book's part of R8. All sources were accessed on 2026-12-20. The spike's code and files are in `E:/tmp/p5-book-spike/` (throwaway, not committed).

## 1. Versions and licences

| Component | Use in E01 | Version | Licence | Source |
|---|---|---|---|---|
| Apache PDFBox (`pdfbox`, `pdfbox-io`, `fontbox`) | Assembly, stamping, outline, page labels, text per page | **3.0.8** (2026-07-11), the newest 3.0.x. No 3.0.9 yet; 4.0 is not released. **No change.** | Apache-2.0 | https://pdfbox.apache.org/ ; https://repo1.maven.org/maven2/org/apache/pdfbox/pdfbox/maven-metadata.xml ; https://downloads.apache.org/pdfbox/3.0.8/RELEASE-NOTES.txt |
| PDFBox file-backed memory | `IOUtils.createTempFileOnlyStreamCache()` (unbounded, `ScratchFile`); `MemoryUsageSetting` replaced by `StreamCacheCreateFunction` in 3.0 | 3.0.8 | Apache-2.0 | https://javadoc.io/static/org.apache.pdfbox/pdfbox-io/3.0.8/org/apache/pdfbox/io/IOUtils.html ; https://pdfbox.apache.org/3.0/migration.html |
| PDFBox merging and compression | `PDDocument.importPage`, `PDFMergerUtility`, `save(file, CompressParameters)` (object streams; `DEFAULT_COMPRESSION`) | 3.0.8 | Apache-2.0 | https://javadoc.io/static/org.apache.pdfbox/pdfbox/3.0.8/org/apache/pdfbox/multipdf/PDFMergerUtility.html ; https://javadoc.io/static/org.apache.pdfbox/pdfbox/3.0.8/org/apache/pdfbox/pdfwriter/compress/CompressParameters.html |
| PDFBox linearised output | Not supported. PDFBOX-19 was closed Won't Fix (2014); the contributed module PDFBOX-4567 is still open | — | — | https://issues.apache.org/jira/browse/PDFBOX-19 ; https://issues.apache.org/jira/browse/PDFBOX-4567 |
| qpdf (considered, **not adopted**) | Would linearise after PDFBox | 12.4.3 (2026-12-05; fixes security issues awaiting CVEs). Debian trixie has 12.2.0, Ubuntu 24.04 has 11.9.0. CVE-2026-147285 is a DoS in its linearisation code | Apache-2.0 | https://github.com/qpdf/qpdf ; https://api.github.com/repos/qpdf/qpdf/releases ; https://qpdf.readthedocs.io/en/stable/cli.html#option-linearize ; https://packages.debian.org/search?keywords=qpdf&searchon=names&exact=1&suite=all&section=all ; https://cve.threatint.com/CVE/CVE-2026-147285 |
| pdfjs-dist | The viewer (E03); used here to measure the first page | Pinned **6.4.299**. The newest is 6.5.438 (2026-11-01); the upgrade is E03's | Apache-2.0 | https://registry.npmjs.org/pdfjs-dist ; https://api.github.com/repos/mozilla/pdf.js/releases |
| db-scheduler | The compile job | Pinned **16.12.0**. 17.3.0 (2026-11-29) is a new major with breaking starter changes. Not E01's to upgrade; Renovate handles it | Apache-2.0 | https://api.github.com/repos/kagkarlsson/db-scheduler/releases |

**No new dependency.** Ghostscript, MuPDF and iText are AGPL, so they could run only as a separate service. MuPDF dropped linearised saving in 2025 anyway (https://artifex.com/blog/mupdf-removes-linearisation). No permissively licensed Java library that writes linearised PDFs was found.

## 2. R1: compile time, memory and incremental recompilation

### Spike: PDFBox 3.0.8, file-backed, on the dev machine
- **Inputs:** 60 generated papers of 10–40 pages each. Each has an embedded Noto Sans subset, 50 lines of text per page, vector lines, and a JPEG every fourth page.
- **Compile steps:** cover, contents, a divider per five items, a placeholder for every seventh item, papers by `importPage`, a "Page n of N" stamp on every page, a three-level outline and page labels. Everything ran under a temp-file stream cache with `-Xmx256m`.

| Book | Assemble | Stamp | Save | Total | Size | Peak heap |
|---|---|---|---|---|---|---|
| 416 pages | 0.5 s | 0.2 s | 0.1 s | **0.8 s** | 3.3 MB | 49 MB |
| 1,300 pages | 0.7 s | 0.6 s | 0.2 s | **1.5 s** | 9.8 MB | 115 MB |
| 3,853 pages | 1.7 s | 1.6 s | 0.4 s | **3.7 s** | 29 MB | 159 MB |

- **Text per page** (`PDFTextStripper`, for E03's search) takes 2.1 s for 416 pages and 6.2 s for 1,300 pages, with heap under 150 MB.
- **What this means:**
  - Assembly is not the cost. The cost is reading the pinned renditions from storage (decrypting at about 100 MB/s; real books run 100–300 MB), plus text extraction.
  - Even so, 1,500 pages should fit well inside 60 s. T1 repeats the measurement in the codebase, with storage, at 500 and 1,500 pages (overview risk R1).
- **Memory rule:**
  - Sources stay open until the book is saved, as `RecordAssembler` already does.
  - The heap holds only the object dictionaries. Streams stay in scratch files.

### Incremental recompilation: options
1. **A persisted cache of prepared parts.** Each paper version is sanitised once and stored, then reused across revisions. This saves only the sanitising step, which is cheap, and adds a second copy of every paper to store, encrypt and retain.
2. **PDF incremental update.** Append the changes to the previous book file. This is fast to write, but page numbers, contents and bookmarks move with any change before the end, and the earlier bytes (a removed paper) stay inside the new file.
3. **Content-keyed books (recommended).**
   - A book is defined by its plan: what one view shows, in order. The plan has ids, titles and pinned versions, and **no revision number**.
   - The book is keyed by the plan's SHA-256. A late change compiles only the views whose plan changed; every other view keeps its book.
   - Within one compile run, each paper is fetched, checked and sanitised once and shared by every view.
   - The saving is largest where it matters most: E02 makes no new watermarked copy and sends no "changed" notice to members whose book did not change. A late paper on a restricted item touches only the books that show it.

### R1 (second half): fast web view, linearised or plain
Measured with `pdfjs-dist` 6.4.299 in Node:
- **Loader settings:** a range transport that counts requests and bytes, `rangeChunkSize` 64 KiB, `disableAutoFetch` and `disableStream` (the viewer's own settings, `use-pdf-document.ts`).
- **Step measured:** opening the file and rendering page 1's operator list.

| File | Size | Page 1: requests / bytes | + outline | + page at 70 % |
|---|---|---|---|---|
| 416 pages, PDFBox with object streams | 3.3 MB | **3 / 192 KB** | 3 / 192 KB | 4 / 256 KB |
| 416 pages, qpdf `--linearize` | 3.4 MB | 10 / 612 KB | 10 / 612 KB | 11 / 676 KB |
| 1,300 pages, PDFBox with object streams | 9.5 MB | **4 / 318 KB** | 4 / 318 KB | 5 / 382 KB |
| 1,300 pages, PDFBox without compression | 10.1 MB | 13 / 791 KB | 13 / 791 KB | 15 / 919 KB |
| 1,300 pages, qpdf `--linearize` | 9.9 MB | 28 / 1,788 KB | 28 / 1,788 KB | 30 / 2,044 KB |
| 3,853 pages, PDFBox with object streams | 28.4 MB | **6 / 501 KB** | 6 / 501 KB | 11 / 885 KB |
| 3,853 pages, qpdf `--linearize` | 29.4 MB | 83 / 5,311 KB | 83 / 5,311 KB | 90 / 5,823 KB |

- **Linearising did not help PDF.js; it made page 1 slower.**
  - PDF.js reads the first-page cross-reference section of a linearised file, but it still follows `/Prev` to the main table at the end (`xref.js`, `document.js`).
  - qpdf's linearised layout scatters what PDF.js then needs.
  - Source: https://raw.githubusercontent.com/mozilla/pdf.js/master/src/core/document.js ; https://raw.githubusercontent.com/mozilla/pdf.js/master/src/core/xref.js
- **Why PDFBox's compressed output is fast:** the cross-reference stream and the object streams put the catalog, the page tree and the outline into a few 64 KiB chunks.
- **Agreement from MuPDF:** Artifex removed linearisation from MuPDF for the same reason. It speeds up only page 1, and intelligent range fetching of a normal PDF does better.
- **qpdf's other cost:**
  - It is a native binary that would have to go into the distroless Java image, with its libraries.
  - It brings its own CVE stream, including a 2026 DoS in exactly its linearisation code.
  - It adds 1–11 s per book (0.9 s at 416 pages, 11 s at 3,853 pages, timed in a container).
- **Recommendation: no linearisation and no new dependency.**
  - Save every book with object streams (`CompressParameters.DEFAULT_COMPRESSION`).
  - Serve it with ranges, as today (ADR-0029).
  - Keep the viewer's range-only settings (E03).
  - A golden check in T1 asserts that page 1 needs at most 8 range requests and at most 1 MB at 1,500 pages.
  - **Caveat:** these are counts, not times. Over a 50 ms round trip, 4 requests are about 0.2 s before rendering starts. P2 (first page under 2 s) is measured in E03 with the real viewer.

## 3. Industry practice (R8, the book)
- **Compile and republish.**
  - Diligent Boards keeps a published book editable, and the administrator must republish it "to surface updates". Notification is a separate, manual "Notify users" step. Sources: https://help.diligentoneplatform.com/helpdocs/highbond/en-us/Content/boards/administrators/publishing-a-book/publishing-a-book.htm ; https://help.diligentoneplatform.com/helpdocs/boards/en-us/Content/boards-web-admin/books/sending-notifications-bwa.htm
  - BoardEffect builds one PDF from the agenda and documents ("Build book"). Source: https://help.diligentoneplatform.com/helpdocs/highbond/en-us/Content/boardeffect/admin/meeting_books/meeting_books_overview.htm
  - Admincontrol requires a republish for late changes. Source: https://admincontrol.com/en/help/board-management-solution/publish-the-meeting-and-notify-users
  - **We do better:** the book follows each agenda revision by itself, and only the views that changed are rebuilt.
- **Compile speed.** A Nasdaq Boardvantage customer quotes "a 750-page board book… about ten minutes", with easy recompiles after late changes. Sources: https://nasdaq.com/boardvantage ; https://www.nasdaq.com/docs/nasdaq-boardvantage-fact-sheet. **Our budget:** 500 pages in under 60 s.
- **Per-person access.**
  - Diligent removes access per document per director, without saying what the excluded director sees. Source: https://help.diligentoneplatform.com/helpdocs/highbond/en-us/Content/boards/administrators/publishing-a-book/managing-book-properties-and-access.htm
  - OnBoard hides agenda sections per member, including for conflicts of interest. Source: https://www.onboardmeetings.com/blog/agenda-collaboration-capability/
  - Governance guidance says a conflicted director should "not receive the specific portion of the Board Book". Source: https://boardcloud.us/board-meeting-glossary-of-terms/conflict-of-interest/
  - **We adopt:** the papers are left out. The placeholder carries only what the person already sees on the agenda line (ADR-0061, ADR-0062). A line they do not see leaves no trace.
- **Bookmarks from papers.** Diligent builds tabs from a PDF's own bookmarks. Source: https://www.diligent.com/resources/blog/diligent-ai-innovations-faster-board-prep. **We adopt:** a paper's own outline is nested under its bookmark, limited in depth and count.
- **Not found in any vendor's public documentation:** compile size or time limits, and first-page-fast viewing.
