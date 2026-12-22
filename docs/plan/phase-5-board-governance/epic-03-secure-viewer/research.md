# E03 Secure book viewer — research

> Step 1 of `AGENTS.md §5`. It answers overview §6 R3 and the viewer's part of R8. Sources accessed on 2026-12-21. No spike: E01 and E02 already measured page 1 of a 1,531-page book and of a copy in PDF.js (ADR-0075, `epic-02-…/log/T01.md`).

## 1. Versions and licences

| Component | Use in E03 | Version | Licence | Source |
|---|---|---|---|---|
| pdfjs-dist | The viewer: range loading, pages, text layer, printing pages to images | Pinned **6.4.299** (2026-10-03). Newest is **6.5.438** (1 Nov). Its fixes include "Handle document destruction during a hanging range request" (#22051) and uncaught exceptions in the range readers (#22171). Both matter when the viewer closes a book after idling. | Apache-2.0 | https://registry.npmjs.org/pdfjs-dist/latest ; https://github.com/mozilla/pdf.js/releases |
| Apache PDFBox | Unchanged. Search reads E01's text file; there is no PDF work. | 3.0.8 | Apache-2.0 | E02 research §1 |
| CSS Custom Highlight API | Marks search hits in a page's text layer without changing the DOM | Browser API. Baseline 2025: Chrome 105, Safari 17.2, Firefox 140. | — | https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API |

**No new dependency.** The only possible change is the pdfjs-dist upgrade (log/plan.md Q2).

## 2. R3: range loading and virtual pages for very large files

The app already has these:
- `usePdfDocument` uses `disableAutoFetch` and `disableStream`, so PDF.js reads only the ranges the pages in view need.
- `DocPages` keeps at most 8 live canvases; every other page is an empty frame of the right size.
- The server streams ranges through `FileServing` (ADR-0029).
- E01 measured page 1 of a 1,531-page book in 3–6 range requests and 0.2–0.5 MB. E02 measured page 1 of a copy in 6 requests and 413 KB.

What E03 still needs:
- **NFR P2, page 1 in under 2 s.** At 6 requests over a 40 ms link that is about 0.25 s of round trips. At 20 Mbit/s, 0.4 MB is another 0.2 s. The rest is our own requests (`mine`, then the content) and the first render. A Playwright check of first paint under a throttled profile turns the Node range check into a time (test plan).
- **Outline destinations** are resolved only when an entry is chosen (E01 T5). "Open at item n" must keep that rule. The server already knows each item's first page (`book_entry.first_page`), so the viewer scrolls to it without reading the page tree.

| Option | For | Against |
|---|---|---|
| **A. PDF.js range loading of the member's watermarked copy (as now)** | Measured within budget; text layer and screen readers work; nothing new | The PDF's bytes reach the browser, so a technical user can rebuild the file from the network log |
| B. Page images rendered on the server (no PDF in the browser) | The file never leaves the server | CPU and storage per page and per member; no text for screen readers or selection unless rebuilt as an overlay; a renderer exposed to hostile pages again; the watermark is already on the copy |

**Recommendation: A.** The real controls are the copy's watermark, its code and the audit. B would cost accessibility for little gain.

## 3. R3: what print and download controls achieve in browsers

- **Nothing on the web stops a reader from keeping what they can see.** Screenshots, a phone camera, "Print to PDF", and the PDF bytes in the network log (option A) all work. Board portals say so themselves: Boardable writes that disabling downloads "does not prevent printing the document via the browser" and "does not prevent users from taking screenshots".
- **What a policy can do:**
  1. remove our own Print and Download buttons;
  2. make the browser's Print (Ctrl+P, the menu) print a notice instead of the book, using a print stylesheet while the viewer is open;
  3. record each print and download in the audit;
  4. make every page name its reader (E02).

  That is deterrence plus attribution, and the screens and docs say so (overview §3).

**Printing, when the policy allows it:**

| Option | For | Against |
|---|---|---|
| **P1. The viewer draws the chosen pages to images (150 dpi JPEG `data:` URLs) and calls `window.print()`** | Works under the current CSP (`img-src 'self' data:`); the printout is the watermarked copy; the range and page cap can be enforced | Slow for a whole large book; memory grows with pages, so a cap is needed (300 pages ≈ 60 MB) |
| P2. Load the copy into a hidden frame and print it with the browser's PDF viewer | Vector quality; fast | The browser's viewer offers Save, so print becomes download; uneven on phones; frame rules in the CSP |
| P3. The server makes a print file (a slice of the copy) | Vector quality | Serves a second file per print, which is the same as a download |

**Recommendation: P1**, with a range chooser ("this item", "pages from–to", "the whole book" when it is within the cap). The server records the print before any page is drawn.

**Download, when the policy allows it:** stream the member's copy with `Content-Disposition: attachment`, and audit every download. That is ADR-0078's design ("downloaded later by the director app").

## 4. Search inside the book

| Option | For | Against |
|---|---|---|
| **S1. The server searches E01's text file of the copy's book (`book.text`, one JSON line per page) and answers pages and snippets** | One request; nothing extra in the browser; the access rule is the copy's; fast enough (a 1,500-page text file is a few MB, decrypted and scanned in one pass) | Each search decrypts the text file (no cache of document content, `AGENTS.md §4`) |
| S2. The browser fetches the whole text file and searches locally | Instant after the first load | The whole text in the browser (a download in all but name); a large first fetch |
| S3. PDF.js `getTextContent` for every page | No server work | Reads the whole PDF, which defeats range loading; tens of seconds at 1,500 pages |

**Recommendation: S1.** The copy has the same pages as its book (ADR-0078), so the book's text gives the copy's page numbers. The viewer marks the hits on the page it shows, using PDF.js's text layer and the Custom Highlight API.

## 5. Industry (R8)

- **Diligent Boards:** a book has a print option, "allow board members to print the book", set by the administrator per book (https://help.diligentoneplatform.com/helpdocs/highbond/fr/Content/boards/administrators/creating-a-book/creating-a-book.htm).
- **OnBoard (Passageways):** downloads are on by default and can be switched off for the organisation, with "Download Exceptions" for a few users. Watermarking is a separate setting (help.passageways.com, articles 4424848363789 and 18189814361869, through search results; the site refuses automated fetches).
- **BoardPro:** one organisation-wide switch, "Allow document downloads and printing", that administrators, secretaries and chairs can change. With it off, members can view only (https://help.boardpro.io/en/articles/10128781-document-downloading-and-printing-policy).
- **Boardable:** says plainly that disabling downloads does not stop browser printing or screenshots (https://docs.boardable.com/en/articles/8568246-how-to-disable-document-downloads).
- **What we take:** a per-committee-type policy (finer than BoardPro's organisation switch, coarser than Diligent's per-book option, so it is reviewed once and not forgotten per book).
- **What we do better:**
  - every copy already carries its reader's name;
  - prints and downloads are audited with the copy code;
  - the limits are stated honestly in the screen.
