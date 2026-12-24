import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type {
  AgendaPolicy,
  ClassificationLevel,
  ForumTypeResponse,
  ForumTypeVersionResponse,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { TemplateTab } from './TemplateTab'

const BASE = `${API_ORIGIN}/api/v1/admin/forum-types`

const template: AgendaPolicy = {
  chairAgreement: true,
  sections: [
    {
      title: 'Opening',
      kind: 'STANDARD',
      membersOnly: false,
      receivesSubmissions: false,
      items: [
        { title: 'Welcome and apologies', standingKind: 'APOLOGIES', purpose: 'INFORMATION', minutes: 5 },
        { title: 'Declarations of interest', standingKind: 'DECLARATIONS', purpose: 'INFORMATION', minutes: 5 },
      ],
    },
    { title: 'For decision', kind: 'STANDARD', membersOnly: false, receivesSubmissions: true, items: [] },
    { title: 'Consent items', kind: 'CONSENT', membersOnly: false, receivesSubmissions: false, items: [] },
  ],
}

function Harness({ onChange }: { onChange: (agenda: AgendaPolicy) => void }) {
  const [agenda, setAgenda] = useState(template)
  return (
    <TemplateTab
      agenda={agenda}
      onChange={(next) => {
        setAgenda(next)
        onChange(next)
      }}
    />
  )
}

describe('the committee type’s Agenda tab (Phase 4 E03 T7, flow R)', () => {
  it('edits the chair’s agreement, the sections and the regular items, with a Move menu', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn<(agenda: AgendaPolicy) => void>()
    const { container } = renderWithProviders(<Harness onChange={onChange} />)
    const latest = () => onChange.mock.lastCall?.[0]

    await user.click(screen.getByRole('checkbox', { name: /The chair agrees the agenda/ }))
    expect(latest()?.chairAgreement).toBe(false)

    const consent = screen.getByRole('listitem', { name: 'Consent items' })
    await user.click(within(consent).getByRole('checkbox', { name: 'Waiting papers are added here' }))
    expect(latest()?.sections?.map((s) => s.receivesSubmissions)).toEqual([false, false, true])

    await user.click(screen.getByRole('button', { name: 'Actions for the section Opening' }))
    expect(await screen.findByRole('menuitem', { name: 'Move section up' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(await screen.findByRole('menuitem', { name: 'Move section down' }))
    expect(latest()?.sections?.map((s) => s.title)).toEqual(['For decision', 'Opening', 'Consent items'])

    await user.click(screen.getByRole('button', { name: 'Actions for Declarations of interest' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Move up' }))
    expect(latest()?.sections?.[1]?.items?.map((i) => i.title)).toEqual([
      'Declarations of interest',
      'Welcome and apologies',
    ])

    await user.click(screen.getByRole('button', { name: 'Add regular item to For decision' }))
    expect(latest()?.sections?.[0]?.items).toEqual([
      { title: 'Minutes of the last meeting', standingKind: 'PREVIOUS_MINUTES', purpose: 'INFORMATION', minutes: 5 },
    ])
    const decide = screen.getByRole('list', { name: 'Regular items of For decision' })
    await user.click(within(decide).getByRole('combobox', { name: 'Purpose' }))
    await user.click(await screen.findByRole('option', { name: 'For decision' }))
    expect(latest()?.sections?.[0]?.items?.[0]?.purpose).toBe('DECISION')
    // A standing kind is on an agenda at most once.
    await user.click(within(decide).getByRole('combobox', { name: 'Kind' }))
    expect(await screen.findByRole('option', { name: 'Welcome and apologies' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await user.keyboard('{Escape}')

    // The purpose new items of the section start with (feature updates, item 30).
    const section = screen.getByRole('listitem', { name: 'For decision' })
    const usual = within(section).getByRole('combobox', { name: 'Usual purpose of new items' })
    expect(usual).toHaveTextContent('For noting')
    await user.click(usual)
    await user.click(await screen.findByRole('option', { name: 'For discussion' }))
    expect(latest()?.sections?.[0]?.purpose).toBe('DISCUSSION')
    await user.click(screen.getByRole('button', { name: 'Add regular item to For decision' }))
    expect(latest()?.sections?.[0]?.items?.[1]?.purpose).toBe('DISCUSSION')

    await user.click(screen.getByRole('button', { name: 'Add section' }))
    expect(latest()?.sections).toHaveLength(4)
    await user.click(screen.getByRole('button', { name: 'Actions for the section Section 4' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Remove section' }))
    expect(latest()?.sections).toHaveLength(3)
    await expectNoA11yViolations(container)
  })

  it('greys the same form on a version that cannot change, without add, move or remove (redesign E09 T12)', async () => {
    const { container } = renderWithProviders(<TemplateTab agenda={template} />)
    const chair = screen.getByRole('checkbox', { name: /The chair agrees the agenda/ })
    expect(chair).toBeChecked()
    expect(chair).toHaveAttribute('aria-disabled', 'true')
    const consent = screen.getByRole('listitem', { name: 'Consent items' })
    expect(within(consent).getByRole('textbox', { name: 'Section title' })).toBeDisabled()
    expect(within(consent).getByRole('checkbox', { name: 'Approved together, without discussion' })).toBeChecked()
    expect(container.querySelector('fieldset[data-read-only]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Add section' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add regular item/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Actions for/ })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('is a tab of the committee type, saved with the rest of the version', async () => {
    const user = userEvent.setup()
    const version: ForumTypeVersionResponse = {
      number: 3,
      state: 'DRAFT',
      revision: 5,
      name: 'Board committee',
      memberAttributes: [],
      quorum: { counts: 'VOTING', basis: 'IN_OFFICE', threshold: { kind: 'MAJORITY' }, minimum: 2, required: [] },
      outcomes: [{ kind: 'APPROVED', label: 'Approved', resolution: true }],
      termPolicy: { reminderDays: [] },
      submissionPolicy: { deadlineWorkingDays: 5, lateMode: 'CHAIR_APPROVAL', triageWorkingDays: 5 },
      agenda: template,
      meetings: { invitationTitle: 'NAME', replyDeadlineWorkingDays: 2, replyReminder: true, meetingReminder: true },
      minutes: {
        approval: 'AT_NEXT_MEETING',
        signing: { minutes: ['CHAIR', 'SECRETARY'], extracts: ['ISSUER'] },
        circulationWorkingDays: 5,
        draftWorkingDays: 10,
        memoResumes: 'AT_MEETING_END',
        resolutionNumbering: {
          parts: [{ kind: 'COMMITTEE_CODE' }, { kind: 'SEQUENCE', digits: 3 }],
          reset: 'NEVER',
          fyStartMonth: 7,
        },
      },
      actions: {
        amberWorkingDays: 10,
        staleWorkingDays: 20,
        dueChange: 'SECRETARY_AGREES',
        verifiedBy: 'SECRETARY',
        evidenceRequired: false,
        defaultDue: 'NEXT_MEETING',
        defaultDueWorkingDays: 20,
        updateRequestWorkingDays: 5,
        definitionKey: 'action-item',
      },
      rooms: { maxDays: 30, reminderHours: 24, stepUpToSignOff: true },
      voting: {
        meeting: { threshold: { kind: 'MAJORITY' }, base: 'VOTES_CAST', abstentionsInBase: false, tie: 'NOT_CARRIED' },
        circular: {
          threshold: { kind: 'MAJORITY' },
          base: 'ELIGIBLE_IN_OFFICE',
          abstentionsInBase: false,
          tie: 'NOT_CARRIED',
        },
        quorumOfVotes: { threshold: { kind: 'MAJORITY' }, minimum: 1 },
        circularResolutions: true,
        approvals: true,
        writtenConsent: false,
        deadlineDays: 7,
        maxDeadlineDays: 30,
        reminderHours: 24,
        stepUpToVote: true,
        onBehalf: true,
        secretBallot: 'NEVER',
      },
      book: { members: 'PRINT', idleMinutes: 15 },
      createdAt: '2026-11-18T08:00:00Z',
    }
    const bodies: { agenda?: AgendaPolicy }[] = []
    server.use(
      sessionHandler(signedInSession(true)),
      accessHandler(['forum.types.manage']),
      csrfHandler(),
      http.get(`${BASE}/:id`, () =>
        HttpResponse.json<ForumTypeResponse>({
          id: 't1',
          code: 'BC',
          name: 'Board committee',
          active: true,
          openVersion: 3,
          openState: 'DRAFT',
          committees: 0,
        }),
      ),
      http.get(`${BASE}/:id/versions`, () => HttpResponse.json([version])),
      http.get(`${BASE}/:id/versions/:number`, () => HttpResponse.json(version)),
      http.get(`${API_ORIGIN}/api/v1/authz/classification-levels`, () =>
        HttpResponse.json<ClassificationLevel[]>([{ id: 'l0', name: 'Internal', rank: 0, version: 0 }]),
      ),
      http.put(`${BASE}/t1/versions/3`, async ({ request }) => {
        bodies.push((await request.json()) as { agenda?: AgendaPolicy })
        return HttpResponse.json(version)
      }),
    )
    renderRoute('/admin/committee-types/t1?version=3')

    await user.click(await screen.findByRole('tab', { name: 'Agenda' }))
    await user.click(screen.getByRole('checkbox', { name: /The chair agrees the agenda/ }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(bodies[0]?.agenda).toEqual({ ...template, chairAgreement: false })
    })
  })
})
