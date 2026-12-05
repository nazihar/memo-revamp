import { defineMessages, type NoMessageValues } from 'react-intl'

/**
 * "Since you last looked" and the New tags (redesign E05 T14, design §9), in the memo page's catalogue part.
 */
export const sm = defineMessages<{
  title: NoMessageValues
  attachmentAdded: NoMessageValues
  compare: NoMessageValues
  preview: NoMessageValues
  read: NoMessageValues
  firstTime: NoMessageValues
  newTag: NoMessageValues
}>({
  title: { id: 'memoPage.since.title', defaultMessage: 'Since you last looked' },
  attachmentAdded: { id: 'memoPage.since.attachment', defaultMessage: 'Attachment added' },
  compare: { id: 'memoPage.since.compare', defaultMessage: 'Compare' },
  preview: { id: 'memoPage.since.preview', defaultMessage: 'Preview' },
  read: { id: 'memoPage.since.read', defaultMessage: 'Read' },
  firstTime: { id: 'memoPage.since.firstTime', defaultMessage: 'First time you open it.' },
  newTag: { id: 'memoPage.since.new', defaultMessage: 'New' },
})

export const smv = defineMessages<{
  header: { date: string; kind: string }
  quoted: { remark: string }
  asked: { remark: string }
  resubmitted: { name: string; time: string }
  document: { from: number; to: number }
  documentFirst: { to: number }
  changes: { count: number }
  compareLabel: { from: number; to: number }
  previewLabel: { title: string }
  restricted: { count: number }
  notes: { count: number }
  decided: { names: string; kind: string }
  readLabel: { count: number }
  closed: { time: string }
  step: { step: string; verb: string }
}>({
  header: {
    id: 'memoPage.since.header',
    defaultMessage:
      '{date}, when you {kind, select, RETURN {returned it} APPROVE {approved it} RECOMMEND {recommended it} REJECT {rejected it} SEND_BACK {sent it back} SUBMIT {submitted it} RESUBMIT {resubmitted it} FORWARD {handed it on} DELEGATE {delegated it} ASK {asked a question} ANSWER {answered a question} REFER {asked for opinions} OPINION {gave your opinion} other {last opened it}}',
  },
  quoted: { id: 'memoPage.since.quoted', defaultMessage: '“{remark}”' },
  asked: { id: 'memoPage.since.asked', defaultMessage: 'You asked: “{remark}”' },
  resubmitted: { id: 'memoPage.since.resubmitted', defaultMessage: 'Resubmitted by {name} · {time}' },
  document: { id: 'memoPage.since.document', defaultMessage: 'Document: version {from} → version {to}' },
  documentFirst: { id: 'memoPage.since.document.first', defaultMessage: 'Document: version {to}' },
  changes: {
    id: 'memoPage.since.changes',
    defaultMessage: '{count, plural, =0 {No changes} one {# change} other {# changes}}',
  },
  compareLabel: { id: 'memoPage.since.compare.label', defaultMessage: 'Compare version {from} with version {to}' },
  previewLabel: { id: 'memoPage.since.preview.label', defaultMessage: 'Preview {title}' },
  restricted: {
    id: 'memoPage.since.restricted',
    defaultMessage: '{count, plural, one {# restricted attachment added} other {# restricted attachments added}}',
  },
  notes: { id: 'memoPage.since.notes', defaultMessage: '{count, plural, one {# new note} other {# new notes}}' },
  decided: {
    id: 'memoPage.since.decided',
    defaultMessage:
      '{names} {kind, select, APPROVE {approved it} RECOMMEND {recommended it} RETURN {returned it} REJECT {rejected it} SEND_BACK {sent it back} SUBMIT {submitted it} WITHDRAW {withdrew it} RECALL {recalled it} CANCEL {cancelled it} FORWARD {handed it on} DELEGATE {delegated it} ASK {asked a question} ANSWER {answered a question} REFER {asked for opinions} OPINION {gave an opinion} RECUSE {stepped aside} ESCALATE_TO_FORUM {sent it to a committee} FORUM_DECIDED {decided it in committee} FORUM_DECLINED {declined it in committee} other {acted on it}}',
  },
  readLabel: {
    id: 'memoPage.since.read.label',
    defaultMessage: '{count, plural, one {Read the new note} other {Read the new notes}}',
  },
  closed: { id: 'memoPage.since.closed', defaultMessage: 'Closed · {time}' },
  step: {
    id: 'memoPage.since.step',
    defaultMessage:
      '{step}: you {verb, select, APPROVE {approve or return it} RECOMMEND {recommend it or send it back} OPINION {give your opinion} CLARIFY {answer the question} other {act on it}}.',
  },
})
