import { Ellipsis, Info, TriangleAlert, X } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { defineMessages, useIntl, type MessageDescriptor } from 'react-intl'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge, StatusPill, type PillTone, type Tone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger, type TabsLook } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

const m = defineMessages({
  title: { id: 'patterns.kit', defaultMessage: 'Kit' },
  lead: {
    id: 'patterns.kit.lead',
    defaultMessage:
      'The kit’s base on Base UI: buttons, fields, choices, badges, cards, alerts, tables and tabs. Tooltip and scroll area are under Primitives.',
  },
  buttons: { id: 'patterns.kit.buttons', defaultMessage: 'Buttons' },
  approve: { id: 'patterns.kit.button.approve', defaultMessage: 'Approve' },
  return: { id: 'patterns.kit.button.return', defaultMessage: 'Return' },
  showMore: { id: 'patterns.kit.button.showMore', defaultMessage: 'Show more' },
  reject: { id: 'patterns.kit.button.reject', defaultMessage: 'Reject' },
  backLink: { id: 'patterns.kit.button.back', defaultMessage: 'Back to Kit' },
  small: { id: 'patterns.kit.button.small', defaultMessage: 'Small' },
  default: { id: 'patterns.kit.button.default', defaultMessage: 'Default' },
  large: { id: 'patterns.kit.button.large', defaultMessage: 'Large' },
  room: { id: 'patterns.kit.button.room', defaultMessage: 'In the room' },
  rowMenu: { id: 'patterns.kit.button.rowMenu', defaultMessage: 'Row actions' },
  dismiss: { id: 'patterns.kit.button.dismiss', defaultMessage: 'Dismiss' },
  fields: { id: 'patterns.kit.fields', defaultMessage: 'Fields' },
  subject: { id: 'patterns.kit.field.subject', defaultMessage: 'Subject' },
  subjectHint: { id: 'patterns.kit.field.subject.hint', defaultMessage: 'Up to 200 characters.' },
  remark: { id: 'patterns.kit.field.remark', defaultMessage: 'Remark' },
  optional: { id: 'patterns.kit.field.optional', defaultMessage: '(optional)' },
  amount: { id: 'patterns.kit.field.amount', defaultMessage: 'Amount' },
  required: { id: 'patterns.kit.field.required', defaultMessage: 'Required.' },
  choices: { id: 'patterns.kit.choices', defaultMessage: 'Choices' },
  watch: { id: 'patterns.kit.checkbox.watch', defaultMessage: 'Watch this memo' },
  substitute: { id: 'patterns.kit.checkbox.substitute', defaultMessage: 'Tell my substitute' },
  email: { id: 'patterns.kit.switch.email', defaultMessage: 'Email me when a task arrives' },
  attend: { id: 'patterns.kit.radio.label', defaultMessage: 'Will you attend?' },
  inPerson: { id: 'patterns.kit.radio.inPerson', defaultMessage: 'In person' },
  online: { id: 'patterns.kit.radio.online', defaultMessage: 'Online' },
  apologies: { id: 'patterns.kit.radio.apologies', defaultMessage: 'Send apologies' },
  badges: { id: 'patterns.kit.badges', defaultMessage: 'Badges and status pills' },
  draft: { id: 'patterns.kit.badge.draft', defaultMessage: 'Draft' },
  inReview: { id: 'patterns.kit.badge.inReview', defaultMessage: 'In review' },
  approved: { id: 'patterns.kit.badge.approved', defaultMessage: 'Approved' },
  rejected: { id: 'patterns.kit.badge.rejected', defaultMessage: 'Rejected' },
  overdue: { id: 'patterns.kit.badge.overdue', defaultMessage: 'Overdue 1 day' },
  recommended: { id: 'patterns.kit.badge.recommended', defaultMessage: 'Recommended' },
  offTrack: { id: 'patterns.kit.pill.offTrack', defaultMessage: 'Off track' },
  atRisk: { id: 'patterns.kit.pill.atRisk', defaultMessage: 'At risk' },
  onTrack: { id: 'patterns.kit.pill.onTrack', defaultMessage: 'On track' },
  toVerify: { id: 'patterns.kit.pill.toVerify', defaultMessage: 'Done, to be verified' },
  closed: { id: 'patterns.kit.pill.closed', defaultMessage: 'Closed' },
  pillDraft: { id: 'patterns.kit.pill.draft', defaultMessage: 'Draft' },
  surfaces: { id: 'patterns.kit.surfaces', defaultMessage: 'Cards, alerts and loading' },
  cardTitle: { id: 'patterns.kit.card.title', defaultMessage: 'Credit committee' },
  cardDescription: { id: 'patterns.kit.card.description', defaultMessage: 'Next meeting on 4 December at 10:00.' },
  cardContent: { id: 'patterns.kit.card.content', defaultMessage: 'Three papers are on the agenda.' },
  cardAction: { id: 'patterns.kit.card.action', defaultMessage: 'Open the committee' },
  noteTitle: { id: 'patterns.kit.alert.note.title', defaultMessage: 'Imported memo' },
  noteDescription: {
    id: 'patterns.kit.alert.note.description',
    defaultMessage: 'Its approvals were not verified by this system.',
  },
  refusalTitle: { id: 'patterns.kit.alert.refusal.title', defaultMessage: 'Not done' },
  refusalDescription: {
    id: 'patterns.kit.alert.refusal.description',
    defaultMessage: 'The memo changed meanwhile. Reload it and try again.',
  },
  loading: { id: 'patterns.kit.loading', defaultMessage: 'Loading' },
  table: { id: 'patterns.kit.table', defaultMessage: 'Recent memos' },
  colReference: { id: 'patterns.kit.table.reference', defaultMessage: 'Reference' },
  colSubject: { id: 'patterns.kit.table.subject', defaultMessage: 'Subject' },
  colStatus: { id: 'patterns.kit.table.status', defaultMessage: 'Status' },
  tabs: { id: 'patterns.kit.tabs', defaultMessage: 'Tabs' },
  underline: { id: 'patterns.kit.tabs.underline', defaultMessage: 'Memo sections' },
  segmented: { id: 'patterns.kit.tabs.segmented', defaultMessage: 'User status' },
  pills: { id: 'patterns.kit.tabs.pills', defaultMessage: 'Task lists' },
  overview: { id: 'patterns.kit.tab.overview', defaultMessage: 'Overview' },
  noteSheet: { id: 'patterns.kit.tab.noteSheet', defaultMessage: 'Note sheet' },
  attachments: { id: 'patterns.kit.tab.attachments', defaultMessage: 'Attachments' },
  active: { id: 'patterns.kit.tab.active', defaultMessage: 'Active' },
  invited: { id: 'patterns.kit.tab.invited', defaultMessage: 'Invited' },
  deactivated: { id: 'patterns.kit.tab.deactivated', defaultMessage: 'Deactivated' },
  myTasks: { id: 'patterns.kit.tab.myTasks', defaultMessage: 'My tasks' },
  watching: { id: 'patterns.kit.tab.watching', defaultMessage: 'Watching' },
  team: { id: 'patterns.kit.tab.team', defaultMessage: 'Team' },
})

const pm = defineMessages<{ panel: { name: string } }>({
  panel: { id: 'patterns.kit.tabs.panel', defaultMessage: 'What {name} shows goes here.' },
})

const BADGES: { tone: Tone; label: MessageDescriptor }[] = [
  { tone: 'neutral', label: m.draft },
  { tone: 'warn', label: m.inReview },
  { tone: 'ok', label: m.approved },
  { tone: 'danger', label: m.rejected },
  { tone: 'overdue', label: m.overdue },
  { tone: 'muted', label: m.recommended },
]

const PILLS: { tone: PillTone; label: MessageDescriptor }[] = [
  { tone: 'red', label: m.offTrack },
  { tone: 'amber', label: m.atRisk },
  { tone: 'green', label: m.onTrack },
  { tone: 'blue', label: m.toVerify },
  { tone: 'grey', label: m.closed },
  { tone: 'draft', label: m.pillDraft },
]

const TAB_SETS: { look: TabsLook; label: MessageDescriptor; tabs: MessageDescriptor[] }[] = [
  { look: 'underline', label: m.underline, tabs: [m.overview, m.noteSheet, m.attachments] },
  { look: 'segmented', label: m.segmented, tabs: [m.active, m.invited, m.deactivated] },
  { look: 'pills', label: m.pills, tabs: [m.myTasks, m.watching, m.team] },
]

/** Synthetic rows (data, not UI text). */
const MEMOS = [
  { reference: 'CR/2026/0142', subject: 'Q4 branch expansion budget', tone: 'warn' as const, status: m.inReview },
  { reference: 'CR/2026/0139', subject: 'Retail credit policy update', tone: 'ok' as const, status: m.approved },
  { reference: 'CR/2026/0131', subject: 'Vendor contract renewal', tone: 'neutral' as const, status: m.draft },
]

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </div>
  )
}

/**
 * The kit's base (redesign E02 T1): every component of `components/ui` that the pages take from now on, in light and
 * dark, English and Arabic. The e2e primitives spec runs it with the CSP fixture and axe; the density spec measures it.
 */
export function KitSection() {
  const intl = useIntl()
  const t = (d: MessageDescriptor) => intl.formatMessage(d)
  const attendLabel = useId()
  const [watch, setWatch] = useState(true)
  const [email, setEmail] = useState(false)
  const [attend, setAttend] = useState('inPerson')

  return (
    <section id="patterns-kit" aria-labelledby="patterns-kit-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 id="patterns-kit-title" className="text-lg font-semibold">
          {t(m.title)}
        </h2>
        <p className="text-sm text-muted-foreground">{t(m.lead)}</p>
      </div>

      <Group title={t(m.buttons)}>
        <div className="flex flex-wrap items-center gap-2">
          <Button>{t(m.approve)}</Button>
          <Button variant="outline">{t(m.return)}</Button>
          <Button variant="ghost">{t(m.showMore)}</Button>
          <Button variant="destructive">{t(m.reject)}</Button>
          <Button variant="link" render={<a href="#patterns-kit" />}>
            {t(m.backLink)}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline">
            {t(m.small)}
          </Button>
          <Button variant="outline">{t(m.default)}</Button>
          <Button size="lg" variant="outline">
            {t(m.large)}
          </Button>
          <Button size="room" variant="outline">
            {t(m.room)}
          </Button>
          <Button size="icon" variant="outline" aria-label={t(m.rowMenu)}>
            <Ellipsis aria-hidden="true" />
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label={t(m.dismiss)}>
            <X aria-hidden="true" />
          </Button>
        </div>
      </Group>

      <Group title={t(m.fields)}>
        <div className="grid max-w-xl gap-4 sm:grid-cols-2">
          <Field label={t(m.subject)} hint={t(m.subjectHint)} required>
            {(p) => <Input {...p} defaultValue={MEMOS[0]?.subject} />}
          </Field>
          <Field label={t(m.amount)} error={t(m.required)} required>
            {(p) => <Input {...p} inputMode="numeric" />}
          </Field>
          <Field label={t(m.remark)} optionalLabel={t(m.optional)} className="sm:col-span-2">
            {(p) => <Textarea {...p} rows={3} />}
          </Field>
        </div>
      </Group>

      <Group title={t(m.choices)}>
        <div className="flex flex-wrap items-start gap-8">
          <div className="flex flex-col gap-3">
            <Label className="font-normal">
              <Checkbox
                checked={watch}
                onCheckedChange={(checked) => {
                  setWatch(checked)
                }}
              />
              {t(m.watch)}
            </Label>
            <Label className="font-normal">
              <Checkbox />
              {t(m.substitute)}
            </Label>
            <Label className="font-normal">
              <Switch
                checked={email}
                onCheckedChange={(checked) => {
                  setEmail(checked)
                }}
              />
              {t(m.email)}
            </Label>
          </div>
          <div className="flex flex-col gap-2">
            <div id={attendLabel} className="text-sm font-medium">
              {t(m.attend)}
            </div>
            <RadioGroup
              aria-labelledby={attendLabel}
              value={attend}
              onValueChange={(value) => {
                setAttend(String(value))
              }}
              className="gap-3"
            >
              {(['inPerson', 'online', 'apologies'] as const).map((value) => (
                <Label key={value} className="font-normal">
                  <RadioGroupItem value={value} />
                  {t(m[value])}
                </Label>
              ))}
            </RadioGroup>
          </div>
        </div>
      </Group>

      <Group title={t(m.badges)}>
        <div className="flex flex-wrap items-center gap-2">
          {BADGES.map((b) => (
            <Badge key={b.tone} tone={b.tone}>
              {t(b.label)}
            </Badge>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {PILLS.map((p) => (
            <StatusPill key={p.tone} tone={p.tone}>
              {t(p.label)}
            </StatusPill>
          ))}
        </div>
      </Group>

      <Group title={t(m.surfaces)}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle as="h4">{t(m.cardTitle)}</CardTitle>
              <CardDescription>{t(m.cardDescription)}</CardDescription>
            </CardHeader>
            <CardContent>{t(m.cardContent)}</CardContent>
            <CardFooter>
              <Button variant="outline">{t(m.cardAction)}</Button>
            </CardFooter>
          </Card>
          <div className="flex flex-col gap-3">
            <Alert role="note">
              <Info aria-hidden="true" />
              <AlertTitle>{t(m.noteTitle)}</AlertTitle>
              <AlertDescription>{t(m.noteDescription)}</AlertDescription>
            </Alert>
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>{t(m.refusalTitle)}</AlertTitle>
              <AlertDescription>{t(m.refusalDescription)}</AlertDescription>
            </Alert>
            <Separator />
            <div role="status" aria-label={t(m.loading)} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        </div>
        <div className="rounded-lg border bg-card">
          <Table>
            <TableCaption className="sr-only">{t(m.table)}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t(m.colReference)}</TableHead>
                <TableHead>{t(m.colSubject)}</TableHead>
                <TableHead>{t(m.colStatus)}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {MEMOS.map((row) => (
                <TableRow key={row.reference}>
                  <TableCell className="font-mono text-xs">{row.reference}</TableCell>
                  <TableCell>{row.subject}</TableCell>
                  <TableCell>
                    <Badge tone={row.tone}>{t(row.status)}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Group>

      <Group title={t(m.tabs)}>
        <div className="flex flex-col gap-6">
          {TAB_SETS.map((set) => (
            <Tabs key={set.look} defaultValue={set.tabs[0]?.id}>
              <TabsList look={set.look} aria-label={t(set.label)}>
                {set.tabs.map((tab) => (
                  <TabsTrigger key={tab.id} value={tab.id}>
                    {t(tab)}
                  </TabsTrigger>
                ))}
              </TabsList>
              {set.tabs.map((tab) => (
                <TabsContent key={tab.id} value={tab.id} className="text-muted-foreground">
                  {intl.formatMessage(pm.panel, { name: t(tab) })}
                </TabsContent>
              ))}
            </Tabs>
          ))}
        </div>
      </Group>
    </section>
  )
}
