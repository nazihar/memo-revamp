# 2026-12-12 — The document editors fill the whole window

Found in the owner's walk: "Edit in the browser" opened the memo's document inside the app frame (sidebar, top bar, page padding) at a fixed `calc(100dvh - 8rem)`, under Back, the title, the version line and the note, so ONLYOFFICE kept about 250 px for the page on a 1280 × 720 laptop. The `Document` board had drawn the page without the frame; E05 T9 built it inside it. The minutes editor (E09 T9) had the same layout, and its board drew the frame.

## Design (canvas, owner's answers the same day)
- `Document` and `MinutesEdit` desktop boards redrawn, `MinutesEditPhone` too (`docs/design/web-ui/canvas/project/`, published to the canvas; a note beside each pair). ONLYOFFICE's chrome is now drawn at its real size, so the room left for the page is honest.
- One bar of at least 48 px: Back, the title and its line, the save status, ⓘ and Done; the editor in the rest of the window. No sidebar, no app top bar, on phones too.
- Owner's answers: **the toolbar opens collapsed** (ONLYOFFICE's `compactToolbar` with `hideRulers`; people can show it again from ONLYOFFICE's View tab, which ONLYOFFICE remembers per browser); **the note stays dismissible** ("Got it", then behind ⓘ in the bar); **Done on the minutes editor too** (it does what Back does: waits for the save, then goes back).
- On a 1280 × 720 window the page gets about 550 px of height instead of about 250, and about 290 px more width.

## Built
- `AppShell`: a route's `staticData.fullWindow` drops the sidebar and the top bar; the skip link, the notices and `main` stay (`main` scrolls up and down below the page's 24rem minimum, 400 % zoom). The memo document and minutes editor routes set it.
- `components/page/EditorFrame` (`EditorFrame`, `EditorBar`, `EditorStatus`, `EditorNote`, `EditorNoteButton`) and `editor-note.ts` (`useEditorNote`, the `memo.editorNote` preference, added to the storage hygiene check's allowed keys). On phones Back shows only its chevron; its words stay its name.
- `DocumentEditorPage` and `MinutesEditorPage` on the frame. The minutes editor gains the save status ("All changes saved" / "Saving…" from ONLYOFFICE's `onDocumentStateChange`), the note (the secretary's or the chair's words) and Done. A page with nothing to edit yet (loading, an error) shows Back above its state.
- Backend: `compactToolbar` and `hideRulers` in the signed editor config (`OnlyOfficeAdapter`), asserted in `DocEditIT`.
- Messages: `editorFrame.gotIt`, `editorFrame.about`, `minutes.editor.saved|pending|done|noteSecretary|noteChair`, Arabic in `ar.json`.

## Tests
- `memo-documents.test.tsx`: the page has no sidebar or bell, "Got it" hides the note and keeps it hidden in this browser, ⓘ shows the words; axe.
- `minutes.test.tsx`: the minutes editor's bar, status, note and Done, which closes the editor and goes back to the minutes; axe.
- `DocEditIT`: the two new editor settings.
- Checked by eye with a temporary visual spec (not committed): the memo document at 1280 × 720 in light and dark, edit and read, the ⓘ popover, and at 390 px.
- No visual baseline shows either page. The `document-editing` journey (nightly) still finds the note on a fresh browser.
