# E04 Annotations — research

> Step 1 of `AGENTS.md §5`. Answers overview §6 R4 and the E04 part of R8. Every source was accessed on 2026-12-21.

## 1. Versions and licences
| Library | Use in E04 | Version | Licence | Source |
|---|---|---|---|---|
| Apache PDFBox | Export: Highlight, Ink and Text (sticky note) annotations written into the member's copy | 3.0.8, released 2026-07-08 (in the repo already). The 2.0 line is still patched; 4.0 is not released | Apache-2.0 | https://repo1.maven.org/maven2/org/apache/pdfbox/pdfbox/ ; https://pdfbox.apache.org/download.html |
| pdfjs-dist | The viewer E03 builds; E04 adds its own layer over each page | 6.5.438, published 2026-11-01 (E03 T5 upgrades to it, lead's Q2) | Apache-2.0 | https://registry.npmjs.org/pdfjs-dist ; https://github.com/mozilla/pdf.js/releases |

- **PDFBox 3.0.8 has what export needs** ([javadoc](https://javadoc.io/static/org.apache.pdfbox/pdfbox/3.0.8/org/apache/pdfbox/pdmodel/interactive/annotation/package-summary.html)):
  - the classes `PDAnnotationHighlight` (`setQuadPoints`), `PDAnnotationInk` (`setInkList(float[][])`), `PDAnnotationText` and `PDAnnotationPopup`;
  - `constructAppearances(PDDocument)` on Highlight and Ink, which draws their appearance streams. The base class does nothing, and the javadoc warns that an annotation without an appearance "may" not display in some viewers;
  - `/Rect` is in default user space ([PDAnnotation](https://javadoc.io/static/org.apache.pdfbox/pdfbox/3.0.8/org/apache/pdfbox/pdmodel/interactive/annotation/PDAnnotation.html)).
  - `saveIncremental` works only on a loaded file. It needs an update path from the catalog (`annot.setPage`, then mark the page) and must never write to its input ([PDDocument](https://javadoc.io/static/org.apache.pdfbox/pdfbox/3.0.8/org/apache/pdfbox/pdmodel/PDDocument.html)).
- **No new dependency.** Ink smoothing is a few lines of our own (a quadratic curve through midpoints). No new library is needed.

## 2. R4: a storage model portable to PDF.js, PDFKit and Android
How each renderer places marks:
- **PDF.js:**
  - `PageViewport` (`convertToPdfPoint`, `convertToViewportPoint`) maps screen points to the page and back, given scale and rotation.
  - The text layer gives the client rectangles of a selection.
  - The editor (`AnnotationEditorLayer`, `annotationEditorMode`) is exported but has no stability promise. It belongs to the default viewer and changes often in 6.x ([pdf.js source](https://raw.githubusercontent.com/mozilla/pdf.js/master/src/pdf.js), [third-party viewer usage](https://github.com/mozilla/pdf.js/wiki/Third-party-viewer-usage)).
- **PDFKit** ([`PDFAnnotation.bounds`](https://developer.apple.com/documentation/pdfkit/pdfannotation/bounds), [`PDFPage.bounds(for:)`](https://developer.apple.com/documentation/pdfkit/pdfpage/bounds(for:)), [`paths`](https://developer.apple.com/documentation/pdfkit/pdfannotation/paths), [`quadrilateralPoints`](https://developer.apple.com/documentation/pdfkit/pdfannotation/quadrilateralpoints)):
  - It works in "page space": 72 dpi, origin at the lower left, unrotated. The rotation is applied separately, in multiples of 90°.
  - Ink paths are in annotation space.
  - Quads are in Z order.
- **Android** ([PdfRenderer.Page](https://developer.android.com/reference/android/graphics/pdf/PdfRenderer.Page), [androidx.pdf releases](https://developer.android.com/jetpack/androidx/releases/pdf), [PdfAnnotationType](https://developer.android.com/reference/android/graphics/pdf/component/PdfAnnotationType)):
  - `PdfRenderer` gives page sizes in points and renders the page upright.
  - Jetpack `androidx.pdf` is 1.0.0-beta01 (2026-08-26). Its pen and highlighter are still `@ExperimentalPdfApi`.
  - The platform's annotation API has no ink type.
  - So 6b's Android app will draw our own layer, as the web does.
- **PDF annotations** ([PDF Association issue 743](https://github.com/pdf-association/pdf-issues/issues/743), [issue 68](https://github.com/pdf-association/pdf-issues/issues/68)):
  - `/Rect`, `/QuadPoints` and `/InkList` are in default user space, unrotated.
  - The spec says "counterclockwise" for QuadPoints, but Acrobat writes and reads Z order (TL, TR, BL, BR). Writers should use Z order.
- **The W3C Web Annotation model** ([TR](https://www.w3.org/TR/annotation-model/)):
  - Its PDF fragment selector (`page=10&viewrect=…`) and text quotes are standard.
  - It has no geometry for quads or ink, and text quotes fail on scanned pages.

| Option | Pros | Cons |
|---|---|---|
| **A. PDF user space** (points, origin lower left, unrotated crop box), as PDFKit and PDF annotations use | Exact for export and native to PDFKit | Every client must also know the crop box offset and the rotation to draw. A mistake in the box (crop or media) shifts every mark. The web has to do the conversion twice |
| **B. Normalised upright page frame** (chosen): integers 0–10,000 across the page as it is shown (the crop box after `/Rotate`), origin at the top left, y down; ink width in the same unit | Independent of zoom, device pixels and renderer; the same arithmetic on every client; integers keep the merge and the tests exact (no float drift); one conversion to user space at export, from the copy's real crop box and rotation | A highlight or note is only as precise as 1/10,000 of the page (about 0.06 pt on A4): enough |
| C. Text anchors (W3C quote and position selectors) | Survives reflow | No ink. Fails on scanned papers. Needs the same text extraction on every client |
| D. PDF.js's own editor and `saveDocument()` | Ready-made tools | An internal API with no stability promise. The storage is the PDF itself, so the record would not be ours, would not be per member and could not be merged |

**Recommendation: B**, drawn by our own SVG layer over each page.
- A highlight also keeps an optional `quote`: the selected text, for the notes list.
- The anchor is the **paper page**, not the book page: `(itemId, paperId, fileVersionId, page within the paper)`.
  - A copy's pages are its book's pages, and a paper's pages are the same in every book that carries that version (E02 invariant 1, ADR-0078).
  - So carry-forward is a lookup at read time, not a migration. The mark shows wherever that paper version is in the reader's current book, at `firstPage + page − 1`.
  - Marks on generated pages (cover, contents, dividers, placeholders) anchor to `(bookId, page)`. They stay on that version and are never shared.
- **Merge:** the operations are append-only. Each carries a Lamport clock and a device id, and the state is a fold in the order (clock, device, operation id):
  - per field, the last writer wins;
  - a deletion is final;
  - sharing is one field, so a withdrawal ordered later always wins.
  - Kotest property tests check that every order of the same operations folds to the same state.

## 3. What leading portals do (R8)
- **OnBoard:** annotations are private until shared. They can be shared with chosen people, who are notified. Only the author changes them, and they sync across devices ([notes and annotations](https://www.onboardmeetings.com/board-portal/notes-and-annotations/)).
- **Diligent Boards:** private by default. Shared "with select viewers" or with everyone, and an administrator can turn sharing off ([sharing notes](https://help.diligentoneplatform.com/helpdocs/boards/en-us/Content/boards-ios/books-and-meetings/sharing-notes-bios.htm)).
- **Admincontrol:** private and synced to tablets. Sharing sends annotated pages in a secure message to people who already have access. Prints can include the annotations and the notebook ([notes](https://admincontrol.com/en/help/board-management-solution/notes-and-annotations-in-documents), [share](https://admincontrol.com/en/help/board-management-solution/share-annotations)).
- **Convene and iBabs:** share with chosen people or teams, and annotate offline with sync on return ([Convene](https://www.azeusconvene.com/board-portal-features), [iBabs](https://www.ibabs.com/?p=9123)). Nasdaq Boardvantage: "private and shared notes … with specific users" ([fact sheet](https://www.nasdaq.com/docs/nasdaq-boardvantage-fact-sheet); search snippet only).
- **Carry-forward:** none of the six says publicly what happens to annotations on a new book version. Smaller portals carry them over by file name ([BoardPro](https://help.boardpro.io/en/articles/12133089-how-to-preserve-annotations-when-making-changes-to-a-board-pack)) or with an administrator's "transfer" switch ([Board-vision](https://board-vision.freshdesk.com/support/solutions/articles/42000114544)).
- **What we do:**
  - **Adopt** private by default, sharing with named people plus a notice, author-only edits, and printing with notes.
  - **Do better:**
    - carry-forward is automatic and exact: same paper version means the same page, and nothing else is guessed;
    - shared notes follow recusal both ways;
    - administrators never see annotations, and there is no switch that shows them.
