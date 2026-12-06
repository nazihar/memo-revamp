import { Link } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { Fragment, useId, type ReactNode } from 'react'
import { useIntl, type IntlShape } from 'react-intl'
import type { MemoClosingView, MemoView } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { StartFollowUp } from '../create/StartFollowUp'
import { referenceOf } from '../memo-fields'
import type { OverviewLead } from '../page/memo-page-state'
import { FinalDecision } from './FinalDecision'
import type { Ending, OutcomeFacts, RoundAction } from './outcome-facts'
import { om } from './overview-messages'
import { AuthorLine, OverviewCard, Remark } from './OverviewCard'

function time(intl: IntlShape, at: string): string {
  return intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })
}

/** "{position} · {time} · on document version {n}", leaving out what is not known. */
function authorDetail(intl: IntlShape, action: RoundAction, position: string | undefined): string {
  const at = time(intl, action.occurredAt)
  const version = action.documentNumber ?? undefined
  if (position) {
    return version
      ? intl.formatMessage(om.authorLineVersion, { position, time: at, version })
      : intl.formatMessage(om.authorLine, { position, time: at })
  }
  return version
    ? intl.formatMessage(om.timeLineVersion, { time: at, version })
    : intl.formatMessage(om.timeLine, { time: at })
}

/** A remark that led to the memo's state, with who wrote it: What to change, Reason for … (§5.3). */
function ReasonCard({ title, ending, withPosition = true }: { title: string; ending: Ending; withPosition?: boolean }) {
  const intl = useIntl()
  const { action } = ending
  return (
    <OverviewCard title={title} lead>
      {action.remark ? (
        <Remark>{action.remark}</Remark>
      ) : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(om.noReason)}</p>
      )}
      <AuthorLine
        name={action.actor.name}
        detail={authorDetail(intl, action, withPosition ? ending.position : undefined)}
      />
    </OverviewCard>
  )
}

/** A card that says what can be done instead, with its one action at the end (the boards' "Trying again"). */
function NextCard({ title, text, action }: { title: string; text: string; action: ReactNode }) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border bg-card px-4 py-3.5 text-card-foreground"
    >
      <div className="flex min-w-0 flex-[1_1_22rem] flex-col gap-0.5">
        <h2 id={id} className="text-sm font-semibold">
          {title}
        </h2>
        <p className="text-[0.8125rem] text-muted-foreground">{text}</p>
      </div>
      {action}
    </section>
  )
}

/** The question an OPINION or CLARIFY task answers: who asked, when, the question. */
function QuestionCard({ question, opinion }: { question: RoundAction; opinion: boolean }) {
  const intl = useIntl()
  return (
    <OverviewCard
      title={intl.formatMessage(opinion ? om.askedOpinions : om.asked, { name: question.actor.name })}
      aside={time(intl, question.occurredAt)}
      lead
    >
      {question.remark ? <Remark>{question.remark}</Remark> : null}
    </OverviewCard>
  )
}

/**
 * Closing remark (redesign E11 T6, the `Closed` board): what the initiator wrote when closing the memo, kept with it
 * (E11 T1), with who closed it and when.
 */
function ClosingRemark({ closing, remark }: { closing: MemoClosingView; remark: string }) {
  const intl = useIntl()
  const at = intl.formatMessage(om.timeLine, { time: time(intl, closing.at) })
  return (
    <OverviewCard title={intl.formatMessage(om.closingRemark)}>
      <Remark>{remark}</Remark>
      {closing.by ? (
        <AuthorLine name={closing.by.name} detail={at} />
      ) : (
        <p className="text-[0.8125rem] text-muted-foreground">{at}</p>
      )}
    </OverviewCard>
  )
}

/**
 * The cards that lead the Overview (redesign E05 T12, design §5.3), in `model.lead`'s order: What to change, Reason for
 * rejecting, withdrawing or cancelling, Trying again (Start a follow-up memo), If the request still stands, If you still
 * need it (New memo), Closing remark, Final decision and the question asked of the reader. A card whose facts are not
 * loaded yet, or not there (a memo closed without a remark, or automatically), shows nothing.
 */
export function LeadCards({
  view,
  lead,
  facts,
}: {
  view: MemoView
  lead: readonly OverviewLead[]
  facts: OutcomeFacts | undefined
}) {
  const intl = useIntl()
  const reference = referenceOf(intl, view.reference)
  const ending = facts?.ending
  const card = (kind: OverviewLead): ReactNode => {
    switch (kind) {
      case 'whatToChange':
        return ending ? <ReasonCard title={intl.formatMessage(om.whatToChange)} ending={ending} /> : null
      case 'reasonRejected':
        return ending ? <ReasonCard title={intl.formatMessage(om.reasonRejected)} ending={ending} /> : null
      case 'reasonWithdrawn':
        return ending ? (
          <ReasonCard title={intl.formatMessage(om.reasonWithdrawn)} ending={ending} withPosition={false} />
        ) : null
      case 'reasonCancelled':
        return ending ? (
          <ReasonCard title={intl.formatMessage(om.reasonCancelled)} ending={ending} withPosition={false} />
        ) : null
      case 'tryAgain':
        return (
          <NextCard
            title={intl.formatMessage(om.tryAgain)}
            text={intl.formatMessage(view.status === 'REJECTED' ? om.tryAgainRejected : om.tryAgainWithdrawn, {
              reference,
            })}
            action={<StartFollowUp memoId={view.id} variant="default" />}
          />
        )
      case 'stillStands':
        return (
          <NextCard
            title={intl.formatMessage(om.stillStands)}
            text={intl.formatMessage(om.stillStandsCancelled, { reference })}
            action={<StartFollowUp memoId={view.id} variant="default" />}
          />
        )
      case 'ifStillNeeded':
        return (
          <NextCard
            title={intl.formatMessage(om.ifStillNeeded)}
            text={intl.formatMessage(om.ifStillNeededText)}
            action={
              <Button render={<Link to="/memos/new" />}>
                <Plus aria-hidden="true" />
                {intl.formatMessage(om.newMemo)}
              </Button>
            }
          />
        )
      case 'finalDecision':
        return facts?.finalApproval ? <FinalDecision approval={facts.finalApproval} /> : null
      case 'question':
        return facts?.question ? (
          <QuestionCard question={facts.question} opinion={view.myTask?.role === 'OPINION'} />
        ) : null
      case 'closingRemark':
        return view.closing?.remark ? <ClosingRemark closing={view.closing} remark={view.closing.remark} /> : null
    }
  }
  return (
    <>
      {lead.map((kind) => (
        <Fragment key={kind}>{card(kind)}</Fragment>
      ))}
    </>
  )
}
