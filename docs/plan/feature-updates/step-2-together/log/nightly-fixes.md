# Two nightly failures fixed before step 2 (2026-12-24)

From the nightly run on 56c88652, before step 1. Fixed here because fixes ride in the next pull request.

## A tiny damaged PDF could use up the server's memory (a real fault)
- `PaperSanitiserFuzzTest` found it: a 598-byte file whose last object was numbered 744444444. Saving a PDF without
  compression, PDFBox (3.0.8, `COSWriter.fillGapsWithFreeEntries`) holds and writes an entry for every number below the last
  one, so the heap ran out. Anyone who may attach a paper to an agenda could stop the backend with it.
- `PaperSanitiser` now refuses such a paper before writing anything: when its numbers run more than
  `BookLimits.unusedNumbers` (250,000) past the objects it has, it is "could not be included", like any unreadable paper.
- Of the places that save an uploaded PDF, only this one saves without compression. The memo's final record compresses,
  and PDFBox then writes only the numbers in use.
- Tests: a case in `BookSanitiserTest`; the found file is a stored fuzz input (`huge-object-number`), so every pull request
  replays it; five minutes of fuzzing (538,688 files) found nothing more. The nightly had failed after two minutes.

## The export of a book with notes (a fault in the test setup)
- `AnnotationExportIT` runs its job through the scheduler, whose table all test contexts of a JVM share. `LiveServerTest` and
  `ProbesIT` left the book jobs on and have no file storage, so they sometimes took the job and failed it
  (`StorageUnavailableException`). The pull request stage splits the tests over four machines, which mostly hid it. The
  second and third failures only followed from the first one's printed output.
- `QuietJobs` turns the background jobs off in every test context. With those two classes run first, the test failed 1 run
  in 4 before and passed 5 of 5 after.

## The document server in the browser tests (a fault in the test setup)
- ONLYOFFICE's image answers its health check, then restarts its services about two minutes later when its fonts are made.
  A document open at that moment loses its changes: `document-editing.spec` found no version 2, twice, each time at the
  minute of the restart. `ci/e2e-stack.sh` now waits for that restart. After it, that spec and item 1's journey passed 4
  times each. The nightly's Firefox and WebKit runs use the same script.
