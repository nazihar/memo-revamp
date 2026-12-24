import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { CalendarDayResponse, CalendarResponse, DuePreviewResponse } from '@/api/generated/types.gen'
import { partForPath } from '@/i18n/catalogue-parts'
import { orgToday } from '@/lib/org-today'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { dayKind, monthWeeks } from './calendar/month'

const calendar: CalendarResponse = {
  timeZone: 'Asia/Dhaka',
  version: 2,
  defaulted: false,
  week: {
    SUNDAY: [['09:00', '17:00']],
    MONDAY: [
      ['09:00', '13:00'],
      ['14:00', '17:00'],
    ],
  },
}

/** This month's [n]th day, as the page opens on the organisation's month. */
function thisMonth(n: number): string {
  return `${orgToday().slice(0, 8)}${String(n).padStart(2, '0')}`
}

function handlers(days: CalendarDayResponse[] = [], previews: unknown[] = []) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(['workflow.calendar.manage']),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/calendar`, () => HttpResponse.json<CalendarResponse>(calendar)),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/calendar/days`, () => HttpResponse.json<CalendarDayResponse[]>(days)),
    http.post(`${API_ORIGIN}/api/v1/admin/workflow/calendar/preview`, async ({ request }) => {
      previews.push(await request.json())
      return HttpResponse.json<DuePreviewResponse>({ due: '2026-12-10T05:30:00Z' })
    }),
  ]
}

describe('the month (redesign E07 T9)', () => {
  it('lays a month out in weeks from Sunday, and tells holidays and other hours from the week', () => {
    // December 2026 starts on a Tuesday.
    const weeks = monthWeeks({ year: 2026, month: 11 })
    expect(weeks[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
    expect(weeks.at(-1)?.filter(Boolean)).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
    ])
    const special = new Map<string, CalendarDayResponse>([
      ['2026-12-16', { day: '2026-12-16', periods: [] }],
      ['2026-12-31', { day: '2026-12-31', periods: [['09:00', '13:00']] }],
    ])
    expect(dayKind('2026-12-16', calendar.week, special)).toBe('closed')
    expect(dayKind('2026-12-31', calendar.week, special)).toBe('hours')
    expect(dayKind('2026-12-13', calendar.week, special)).toBe('working')
    expect(dayKind('2026-12-15', calendar.week, special)).toBe('off')
  })
})

describe('business calendar (redesign E07 T9)', () => {
  it('shows the weekly hours, the month with its special days, and saves the hours with If-Match', async () => {
    const user = userEvent.setup()
    const saved: { ifMatch: string | null; body: unknown }[] = []
    const day = thisMonth(15)
    server.use(
      ...handlers([{ day, periods: [], note: 'Victory Day' }]),
      http.put(`${API_ORIGIN}/api/v1/admin/workflow/calendar`, async ({ request }) => {
        saved.push({ ifMatch: request.headers.get('If-Match'), body: await request.json() })
        return HttpResponse.json<CalendarResponse>({ ...calendar, version: 3 })
      }),
    )
    const { container } = renderRoute('/admin/workflow/calendar')

    expect(await screen.findByText('Time zone: Asia/Dhaka', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getAllByText('Not worked')).toHaveLength(5)
    const special = (await screen.findByText('Victory Day')).closest('tr') as HTMLElement
    expect(special).toHaveTextContent('Closed')
    const grid = screen.getByRole('table', { name: /\d{4}/ })
    expect(within(grid).getByRole('button', { name: /, closed$/ })).toHaveTextContent('15')
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
    expect(partForPath('/admin/workflow/calendar')).toBe('admin')
    await expectNoA11yViolations(container)

    // The save bar shows once something changed (item 16).
    expect(screen.queryByRole('region', { name: 'Save working hours' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add hours on Tuesday' }))
    const bar = screen.getByRole('region', { name: 'Save working hours' })
    expect(bar).toHaveTextContent('Unsaved changes.')
    await user.click(within(bar).getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(saved[0]?.ifMatch).toBe('"2"')
    expect((saved[0]?.body as { week: Record<string, unknown> }).week).toEqual({
      SUNDAY: [['09:00', '17:00']],
      MONDAY: [
        ['09:00', '13:00'],
        ['14:00', '17:00'],
      ],
      TUESDAY: [['09:00', '17:00']],
    })
  }, 20_000)

  it('says in the bar when someone changed the hours meanwhile, and keeps what was typed', async () => {
    const user = userEvent.setup()
    server.use(
      ...handlers(),
      http.put(`${API_ORIGIN}/api/v1/admin/workflow/calendar`, () =>
        HttpResponse.json({ status: 412 }, { status: 412 }),
      ),
    )
    renderRoute('/admin/workflow/calendar')

    await user.click(await screen.findByRole('button', { name: 'Add hours on Tuesday' }, { timeout: 10_000 }))
    const bar = screen.getByRole('region', { name: 'Save working hours' })
    await user.click(within(bar).getByRole('button', { name: 'Save' }))
    expect(await within(bar).findByRole('alert')).toHaveTextContent('Someone else changed these settings meanwhile.')
    expect(within(bar).getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  }, 20_000)

  it('opens a day’s dialog from the month and adds a range of worked days', async () => {
    const user = userEvent.setup()
    const added: unknown[] = []
    server.use(
      ...handlers(),
      http.post(`${API_ORIGIN}/api/v1/admin/workflow/calendar/days`, async ({ request }) => {
        added.push(await request.json())
        return HttpResponse.json<CalendarDayResponse[]>([])
      }),
    )
    renderRoute('/admin/workflow/calendar')

    const grid = await screen.findByRole('table', { name: /\d{4}/ }, { timeout: 10_000 })
    await user.click(within(grid).getByRole('button', { name: /^\w+, 24 / }))
    const dialog = await screen.findByRole('dialog', { name: 'Add a day or a range' })
    // The day chosen is the first day, shown the organisation's way; the value sent is ISO (redesign E02 T6b).
    const first = screen.getByRole('textbox', { name: /^First day/ })
    expect(first).toHaveValue(
      new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(
        new Date(`${thisMonth(24)}T12:00:00`),
      ),
    )
    await user.type(
      screen.getByRole('textbox', { name: /^Last day of a range/ }),
      `26/${thisMonth(26).slice(5, 7)}/${thisMonth(26).slice(0, 4)}`,
    )
    await user.tab()
    const kind = screen.getByRole('radiogroup', { name: 'The day is' })
    expect(within(kind).getByRole('radio', { name: 'Closed (a holiday)' })).toBeChecked()
    await user.click(within(kind).getByRole('radio', { name: 'Worked, with these hours' }))
    expect(screen.getByRole('textbox', { name: /^From/ })).toHaveValue('09:00')
    await expectNoA11yViolations(document.body)
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    await screen.findByText('Saved.')
    expect(added).toEqual([{ from: thisMonth(24), to: thisMonth(26), periods: [['09:00', '17:00']] }])
  }, 20_000)

  it('gives an example due date from the calendar, and previews when a deadline falls', async () => {
    const user = userEvent.setup()
    const previews: unknown[] = []
    server.use(...handlers([], previews))
    renderRoute('/admin/workflow/calendar')

    expect(
      await screen.findByText(
        /^For example, a task due in 3 working days from now is due Thu, 10 Dec 2026, 11:30\sAM\.$/,
        {},
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument()
    expect(previews[0]).toEqual({ due: 'P3D', workingTime: true })
    await user.click(screen.getByRole('button', { name: 'Calculate' }))
    expect(await screen.findByText(/^Due Thu, 10 Dec 2026, 11:30\sAM$/)).toBeInTheDocument()
    expect(previews.at(-1)).toEqual({ due: 'P2D', workingTime: true })

    // An amount and a unit, not a code (feature updates, item 20); what is wrong with it shows under it.
    const deadline = screen.getByRole('group', { name: 'Deadline' })
    const amount = within(deadline).getByRole('spinbutton', { name: 'Amount' })
    await user.clear(amount)
    await user.click(screen.getByRole('button', { name: 'Calculate' }))
    expect(within(deadline).getByText('Required.')).toBeInTheDocument()
    await user.type(amount, '4')
    await user.click(within(deadline).getByRole('combobox', { name: 'Unit' }))
    await user.click(await screen.findByRole('option', { name: 'hours' }))
    await user.click(screen.getByRole('button', { name: 'Calculate' }))
    await waitFor(() => {
      expect(previews.at(-1)).toEqual({ due: 'PT4H', workingTime: true })
    })
  }, 20_000)
})
