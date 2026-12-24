import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { NumberRegisterView, NumberSeriesView } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { expectFocused } from '@/test/focus'

const credit: NumberSeriesView = {
  series: 'credit',
  types: [{ id: 't1', name: 'Credit proposal' }],
  countPer: 'SERIES',
  reset: 'YEARLY',
  counters: [
    { period: '2026', scope: '', lastNumber: 158, startedByAdmin: false },
    { period: '2025', scope: '', lastNumber: 611, startedByAdmin: true },
  ],
}

const policy: NumberSeriesView = {
  series: 'policy',
  types: [{ id: 't2', name: 'Policy' }],
  countPer: 'UNIT',
  reset: 'NEVER',
  counters: [{ period: 'ALL', scope: 'u1', scopeName: 'IT', lastNumber: 54, startedByAdmin: false }],
}

function register(period: string, over: Partial<NumberRegisterView> = {}): NumberRegisterView {
  return {
    series: 'credit',
    period,
    scope: '',
    lastNumber: 3,
    entries: [
      {
        number: 'CR/2026/0003',
        sequence: 3,
        memoId: 'm3',
        status: 'APPROVED',
        void: false,
        subject: 'Working capital',
      },
      { number: 'CR/2026/0002', sequence: 2, memoId: 'm2', status: 'WITHDRAWN', void: true, subject: 'Term loan' },
      { number: 'CR/2026/0001', sequence: 1, memoId: 'm1', status: 'IN_REVIEW', void: false },
    ],
    missing: [],
    missingFormatted: [],
    missingCount: 0,
    ...over,
  }
}

function handlers(permissions = ['memo.types.manage', 'memo.types.approve'], asked: string[] = []) {
  return [
    sessionHandler(signedInSession(true)),
    accessHandler(permissions),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-numbering`, () =>
      HttpResponse.json<NumberSeriesView[]>([credit, policy]),
    ),
    http.get(`${API_ORIGIN}/api/v1/admin/memo-numbering/:series/register`, ({ request }) => {
      const period = new URL(request.url).searchParams.get('period') ?? ''
      asked.push(period)
      return HttpResponse.json<NumberRegisterView>(
        period === '2025'
          ? register('2025', { missing: [139], missingFormatted: ['CR/2025/0139'], missingCount: 1 })
          : register(period),
      )
    }),
  ]
}

describe('memo numbering (redesign E07 T6)', () => {
  it('loads the first counter’s register with the page; its memos are links and void numbers say so', async () => {
    const asked: string[] = []
    server.use(...handlers(undefined, asked))
    const { container } = renderRoute('/admin/memo-numbering')

    expect(
      await screen.findByRole('heading', { name: 'Register of Credit proposal numbers · 2026' }, { timeout: 10_000 }),
    ).toBeVisible()
    expect(await screen.findByText('Complete: every number up to the last has its memo.')).toBeInTheDocument()
    expect(asked).toEqual(['2026'])
    expect(screen.getByRole('link', { name: 'Working capital' })).toHaveAttribute('href', '/memos/m3')
    expect(screen.getByText('Void')).toBeInTheDocument()
    expect(screen.getByText('Not visible to you')).toBeInTheDocument()
    expect(
      screen.getByText(/One counter for the whole organisation; the count starts again each calendar year/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Counted per unit; the count never starts again/)).toBeInTheDocument()
    expect(screen.getByText('Started by an administrator')).toBeInTheDocument()
    const showing = screen.getAllByRole('button', { name: 'Showing' })
    expect(showing).toHaveLength(1)
    expect(showing[0]).toHaveAttribute('aria-pressed', 'true')
    await expectNoA11yViolations(container)
  }, 20_000)

  it('writes the missing numbers as the memos show them (E07-a)', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    renderRoute('/admin/memo-numbering')

    const credit2025 = (await screen.findByRole('cell', { name: '2025' }, { timeout: 10_000 })).closest(
      'tr',
    ) as HTMLElement
    await user.click(within(credit2025).getByRole('button', { name: 'Register' }))
    // The register chosen is where focus goes.
    await expectFocused(screen.findByRole('heading', { name: 'Register of Credit proposal numbers · 2025' }))
    expect(await screen.findByText('1 number has no memo: CR/2025/0139')).toBeInTheDocument()
  }, 20_000)

  it('asks for a unit only for a series counted per unit (X10)', async () => {
    const user = userEvent.setup()
    server.use(...handlers())
    renderRoute('/admin/memo-numbering')

    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Set a starting number for Credit proposal numbers' },
        { timeout: 10_000 },
      ),
    )
    let dialog = await screen.findByRole('dialog', { name: 'Set a starting number for Credit proposal numbers' })
    expect(within(dialog).queryByRole('combobox', { name: /^Unit/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await user.click(screen.getByRole('button', { name: 'Set a starting number for Policy numbers' }))
    dialog = await screen.findByRole('dialog', { name: 'Set a starting number for Policy numbers' })
    expect(within(dialog).getByRole('combobox', { name: /^Unit/ })).toBeInTheDocument()
    expect(within(dialog).getByText('This series keeps a counter for each unit.')).toBeInTheDocument()
  }, 20_000)

  it('offers no starting number to someone who may not approve memo types', async () => {
    server.use(...handlers(['audit.read']))
    renderRoute('/admin/memo-numbering')

    expect(
      await screen.findByRole('heading', { name: 'Register of Credit proposal numbers · 2026' }, { timeout: 10_000 }),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Set a starting number/ })).not.toBeInTheDocument()
  }, 20_000)

  it('a starting number the server refuses shows in the dialog’s Not done alert', async () => {
    server.use(
      ...handlers(),
      http.post(`${API_ORIGIN}/api/v1/admin/memo-numbering/credit/start`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 409, reason: 'ALREADY_STARTED' },
          { status: 409 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/admin/memo-numbering')
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Set a starting number for Credit proposal numbers' },
        { timeout: 10_000 },
      ),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Set a starting number for Credit proposal numbers' })
    await user.click(within(dialog).getByRole('button', { name: 'Set' }))
    expect(within(dialog).getAllByText('Required.')).toHaveLength(2)
    await user.type(within(dialog).getByRole('textbox', { name: /^Period/ }), '2027')
    await user.type(within(dialog).getByRole('textbox', { name: /^First number/ }), '0')
    await user.click(within(dialog).getByRole('button', { name: 'Set' }))
    expect(within(dialog).getByText('Must be a whole number, 1 or more.')).toBeInTheDocument()
    await user.clear(within(dialog).getByRole('textbox', { name: /^First number/ }))
    await user.type(within(dialog).getByRole('textbox', { name: /^First number/ }), '100')
    await user.click(within(dialog).getByRole('button', { name: 'Set' }))
    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Not done')
    expect(alert).toHaveTextContent('This counter has given numbers already')
    expect(within(dialog).getByRole('textbox', { name: /^Period/ })).toHaveValue('2027')
  }, 20_000)
})
