/**
 * The note editor's place while its code loads (E10 T1): its toolbar row, its 112 px box and its count line, empty, so
 * the dialog does not grow when the editor arrives. Without it the dialog's buttons moved down about 90 px a moment
 * after the dialog opened, and a click on "Submit" that had started on the button ended beside it (Firefox nightly,
 * `memo-page.spec` and `builder.spec`). Hidden from assistive technology: there is nothing in it yet.
 */
export function NoteEditorFrame() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2">
      <div className="h-7" />
      <div className="min-h-28 rounded-md border" />
      <div className="h-4" />
    </div>
  )
}
