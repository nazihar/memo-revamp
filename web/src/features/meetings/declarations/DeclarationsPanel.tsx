import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { PANEL_TITLE_ID, useDeclarations } from './context'
import { dm, dmv } from './messages'
import { declarationItem, isOpen, standingLine } from './words'

/**
 * "Your declarations" (flow S1), beside the agenda on a computer and above it on a phone (the `Meeting` boards,
 * 2026-12-17): while items wait for review, "Please read the agenda and tell us about any interest. 9 items to review"
 * with "Review and declare" ("2 new items to review" after a confirmation); once confirmed, which revision was
 * confirmed; and the reader's own declarations in this meeting, each with "My declaration". Nothing at all when there
 * is nothing to say. Its heading takes focus back after the review.
 */
export function DeclarationsPanel() {
  const intl = useIntl()
  const context = useDeclarations()
  const mine = context?.mine
  if (!context || !mine) return null
  const declarations = mine.declarations.filter(isOpen)
  const asking = context.open && mine.toReview.length > 0
  if (!asking && !declarations.length && mine.reviewedRevision == null) return null
  const count = mine.toReview.length
  return (
    <section
      aria-labelledby={PANEL_TITLE_ID}
      className="flex min-w-0 flex-col gap-3 rounded-md border bg-card p-4 text-sm print:hidden"
    >
      <h2 id={PANEL_TITLE_ID} tabIndex={-1} className="text-base font-semibold">
        {intl.formatMessage(dm.cardTitle)}
      </h2>
      {asking ? (
        <>
          <div className="flex flex-col gap-1">
            <p>{intl.formatMessage(dm.prompt)}</p>
            <p className="font-semibold">
              {intl.formatMessage(mine.reviewedRevision == null ? dmv.toReview : dmv.newToReview, { count })}
            </p>
          </div>
          <Button
            className="h-auto w-full whitespace-normal max-sm:min-h-11"
            onClick={(e) => {
              context.review(e.currentTarget)
            }}
          >
            {intl.formatMessage(dm.review)}
          </Button>
        </>
      ) : mine.reviewedRevision != null ? (
        <p className="text-text-2">{intl.formatMessage(dmv.reviewed, { revision: mine.reviewedRevision })}</p>
      ) : null}
      {declarations.length ? (
        <ul aria-label={intl.formatMessage(dm.yours)} className="flex flex-col divide-y divide-border/60">
          {declarations.map((d) => {
            const name = declarationItem(intl, d)
            return (
              <li key={d.id} className="flex flex-col items-start gap-1 py-2 first:pt-0 last:pb-0">
                <span>{standingLine(intl, d.state, name)}</span>
                <button
                  type="button"
                  className="flex min-h-6 cursor-pointer items-center text-[0.8125rem] max-sm:min-h-11 underline underline-offset-4 hover:decoration-2"
                  aria-label={intl.formatMessage(dmv.mineNamed, { item: name })}
                  onClick={(e) => {
                    context.show(d, name, e.currentTarget)
                  }}
                >
                  {intl.formatMessage(dm.myDeclaration)}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </section>
  )
}
