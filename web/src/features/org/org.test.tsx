import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type {
  DirectorySearchResult,
  LegalEntity,
  OrgAssignment,
  OrgHistoryEntry,
  OrgHistoryPage,
  OrgPosition,
  OrgPositionDetail,
  OrgPositionWithHolder,
  OrgUnit,
  OrgUnitDetail,
} from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, server, sessionHandler, signedInSession } from '@/test/msw'
import { expectNoA11yViolations, renderRoute, renderWithProviders } from '@/test/render'
import { ToastProvider } from '@/components/ui/toast'
import { media } from '@/test/setup'
import { MoveUnitDialog } from './OrgDialogs'
import { PeoplePicker, type Picked } from './PeoplePicker'

const entity: LegalEntity = { id: 'e1', name: 'Bank of Example', validFrom: '2026-01-01', version: 0 }
const unit = (id: string, name: string, parentId?: string): OrgUnit => ({
  id,
  legalEntityId: 'e1',
  ...(parentId ? { parentId } : {}),
  code: id.toUpperCase(),
  name,
  validFrom: '2026-01-01',
  version: 2,
})
const head = unit('hq', 'Head Office')
const credit = unit('crd', 'Credit Division', 'hq')
const officer: OrgPosition = {
  id: 'p1',
  unitId: 'crd',
  title: 'Credit Officer',
  head: false,
  validFrom: '2026-01-01',
  version: 0,
}

function orgBackend(canManage: boolean) {
  server.use(
    sessionHandler(signedInSession()),
    accessHandler(canManage ? ['org.manage'] : []),
    http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([head, credit])),
    http.get(`${API_ORIGIN}/api/v1/org/legal-entities`, () => HttpResponse.json<LegalEntity[]>([entity])),
    http.get(`${API_ORIGIN}/api/v1/org/units/crd`, () =>
      HttpResponse.json<OrgUnitDetail>({ unit: credit, path: [head], canManage, today: '2026-11-09' }),
    ),
    http.get(`${API_ORIGIN}/api/v1/org/units/crd/positions`, () =>
      HttpResponse.json<OrgPositionWithHolder[]>([
        {
          position: officer,
          holder: { id: 'u1', displayName: 'Leila Nasser', email: 'leila@bank.example' },
          holderSince: '2026-02-01',
        },
      ]),
    ),
  )
}

describe('org directory', () => {
  it('shows the tree, and for a unit its path and positions with holders, without changes for readers', async () => {
    orgBackend(false)
    const { container } = renderRoute('/org?unit=crd')

    // The route chunk is compiled on first use during the run, so the first query waits longer.
    expect(await screen.findByRole('tree', { name: 'Units' }, { timeout: 5000 })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 2, name: /Credit Division/ })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Positions of the unit' })
    expect(within(table).getByRole('link', { name: 'Credit Officer' })).toHaveAttribute('href', '/org/positions/p1')
    expect(within(table).getByText('Leila Nasser')).toBeInTheDocument()
    // Under the Since heading, the date alone (2026-12-17).
    expect(within(table).getByRole('cell', { name: 'Feb 1, 2026' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Unit path' })).toHaveTextContent('Head Office')
    expect(screen.queryByRole('button', { name: 'Add position' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('lets a manager add a position once, with an idempotency key, and shows the new list', async () => {
    const user = userEvent.setup()
    orgBackend(true)
    const keys: (string | null)[] = []
    let body: unknown
    server.use(
      http.post(`${API_ORIGIN}/api/v1/org/positions`, async ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'))
        body = await request.json()
        return HttpResponse.json<OrgPosition>(
          { ...officer, id: 'p2', title: 'Head of Credit', head: true },
          { status: 201 },
        )
      }),
    )
    renderRoute('/org?unit=crd')

    await user.click(await screen.findByRole('button', { name: 'Add position' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'New position in Credit Division' })
    await user.type(within(dialog).getByLabelText(/Title/), 'Head of Credit')
    await user.click(within(dialog).getByRole('checkbox', { name: 'Head of the unit' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    expect(body).toEqual({ title: 'Head of Credit', head: true, unitId: 'crd' })
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
  })

  it("starts a date on the organisation's today, not the browser's (a day apart around midnight)", async () => {
    const user = userEvent.setup()
    orgBackend(true)
    renderRoute('/org?unit=crd')

    await user.click(await screen.findByRole('button', { name: 'More for this unit' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('menuitem', { name: 'Close' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText(/Closes on/)).toHaveValue('9 Nov 2026')
  })
})

describe('organisation (redesign E06 T8)', () => {
  const sub = unit('crd-rtl', 'Retail Credit', 'crd')
  const subSub = unit('crd-rtl-a', 'Retail Credit North', 'crd-rtl')

  function moreBackend(canManage: boolean) {
    orgBackend(canManage)
    server.use(
      http.get(`${API_ORIGIN}/api/v1/org/units`, () => HttpResponse.json<OrgUnit[]>([head, credit, sub, subSub])),
      http.get(`${API_ORIGIN}/api/v1/org/units/hq`, () =>
        HttpResponse.json<OrgUnitDetail>({ unit: head, path: [], canManage, today: '2026-11-09' }),
      ),
      http.get(`${API_ORIGIN}/api/v1/org/units/hq/positions`, () => HttpResponse.json<OrgPositionWithHolder[]>([])),
    )
  }

  it('opens the first top unit when the address names none, and the address says so', async () => {
    moreBackend(false)
    const { router } = renderRoute('/org')
    expect(await screen.findByRole('heading', { level: 2, name: /Head Office/ }, { timeout: 5000 })).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ unit: 'hq' })
    })
  })

  it('shows the unit as labelled values, its sub-units and the ⋯ menu with Move', async () => {
    const user = userEvent.setup()
    moreBackend(true)
    renderRoute('/org?unit=crd')
    const headingEl = await screen.findByRole('heading', { level: 2, name: /Credit Division/ }, { timeout: 5000 })
    const panel = headingEl.closest('article')!
    // E06-D18: no counted terms.
    await waitFor(() => {
      expect(within(panel).getByText('Positions: 1')).toBeInTheDocument()
      expect(within(panel).getByText('Code CRD')).toBeInTheDocument()
    })
    const subUnits = screen.getByRole('heading', { level: 3, name: 'Sub-units' }).closest('section')!
    // Each sub-unit is a link to it (2026-12-17).
    const retail = within(subUnits).getByRole('link', { name: /Retail Credit/ })
    expect(retail).toHaveAttribute('href', '/org?unit=crd-rtl')
    expect(retail).toHaveTextContent('CRD-RTLSub-units: 1')

    await user.click(screen.getByRole('button', { name: 'More for this unit' }))
    const menu = await screen.findByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((m) => m.textContent),
    ).toEqual(['Add sub-unit', 'Rename', 'Move', 'Close'])
  })

  it('puts a duplicate code under Code', async () => {
    const user = userEvent.setup()
    moreBackend(true)
    server.use(
      http.put(`${API_ORIGIN}/api/v1/org/units/crd`, () =>
        HttpResponse.json({ status: 409, reason: 'DUPLICATE_CODE', title: 'Conflict' }, { status: 409 }),
      ),
    )
    renderRoute('/org?unit=crd')
    await user.click(await screen.findByRole('button', { name: 'More for this unit' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    const dialog = await screen.findByRole('dialog', { name: 'Rename' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    const code = within(dialog).getByLabelText(/Code/)
    await waitFor(() => {
      expect(code).toHaveAccessibleDescription(/Already in use\./)
    })
    expect(code).toHaveAttribute('aria-invalid', 'true')
  })

  it('reloads the organisation after a 412 and says so', async () => {
    const user = userEvent.setup()
    moreBackend(true)
    let reads = 0
    server.use(
      http.get(`${API_ORIGIN}/api/v1/org/units`, () => {
        reads += 1
        return HttpResponse.json<OrgUnit[]>([head, credit, sub, subSub])
      }),
      http.put(`${API_ORIGIN}/api/v1/org/units/crd`, () =>
        HttpResponse.json({ status: 412, title: 'Precondition failed' }, { status: 412 }),
      ),
    )
    renderRoute('/org?unit=crd')
    await user.click(await screen.findByRole('button', { name: 'More for this unit' }, { timeout: 5000 }))
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    const dialog = await screen.findByRole('dialog', { name: 'Rename' })
    const before = reads
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Someone changed this meanwhile. It was reloaded.')).toBeInTheDocument()
    expect(reads).toBeGreaterThan(before)
  })

  it('on a phone: no tree, the sub-units to drill into, the ⋯ as a sheet and Add position by the heading', async () => {
    media.phone = true
    const user = userEvent.setup()
    moreBackend(true)
    const { router } = renderRoute('/org?unit=crd')
    await screen.findByRole('heading', { level: 2, name: /Credit Division/ }, { timeout: 5000 })
    expect(screen.queryByRole('tree')).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search units' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Head Office' })).toHaveAttribute('href', '/org?unit=hq')
    const positions = screen.getByRole('heading', { level: 3, name: 'Positions' }).parentElement!
    expect(within(positions).getByRole('button', { name: 'Add position' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'More for this unit' }))
    expect(await screen.findByRole('dialog', { name: 'More for this unit' })).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Words in Search units go once another unit opens.
    const find = screen.getByRole('searchbox', { name: 'Search units' })
    await user.type(find, 'zz')
    await user.click(screen.getByRole('link', { name: /Retail Credit/ }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ unit: 'crd-rtl' })
    })
    expect(find).toHaveValue('')
  })
})

describe('position (redesign E06 T8)', () => {
  const managing: OrgPosition = { ...officer, code: 'CR-M1', title: 'Credit Risk Manager' }
  const boss: OrgPosition = { ...officer, id: 'p9', title: 'Head of Credit', head: true }
  const detail = (canManage: boolean, assignments: OrgAssignment[]): OrgPositionDetail => ({
    position: managing,
    unit: credit,
    unitPath: [head],
    assignments,
    reportingLines: [
      {
        id: 'l1',
        positionId: 'p1',
        reportsTo: boss,
        status: 'ACTIVE',
        validFrom: '2026-03-01',
        version: 0,
      },
    ],
    canManage,
    today: '2026-11-09',
  })
  const rezaul: OrgAssignment = {
    id: 'a1',
    person: { id: 'u1', displayName: 'Rezaul Karim', email: 'r@bank.example' },
    positionId: 'p1',
    status: 'ACTIVE',
    validFrom: '2026-01-01',
    validTo: '2026-11-01',
    version: 1,
  }

  function positionBackend(canManage: boolean, assignments: OrgAssignment[], history: OrgHistoryEntry[] = []) {
    server.use(
      sessionHandler(signedInSession()),
      accessHandler(canManage ? ['org.manage'] : []),
      http.get(`${API_ORIGIN}/api/v1/org/positions/p1`, () =>
        HttpResponse.json<OrgPositionDetail>(detail(canManage, assignments)),
      ),
      http.get(`${API_ORIGIN}/api/v1/org/history/position/p1/page`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor')
        return HttpResponse.json<OrgHistoryPage>(
          cursor ? { items: history.slice(1) } : { items: history.slice(0, 1), next: 'c1' },
        )
      }),
    )
  }

  it('shows the code, the unit path, Vacant since, and Reports to as a link', async () => {
    positionBackend(false, [rezaul])
    const { container } = renderRoute('/org/positions/p1')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Credit Risk Manager' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByText(/^Code CR-M1 · Since .*2026$/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Credit Division' })).toHaveAttribute('href', '/org?unit=crd')
    expect(screen.getByText(/^Vacant since .*2026$/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Head of Credit' })).toHaveAttribute('href', '/org/positions/p9')
    expect(screen.getByText('Head Office › Credit Division')).toBeInTheDocument()
    // A reader without audit.read or org.manage there sees no history (E06-D19).
    expect(screen.queryByRole('button', { name: 'Change history' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Assign person' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('tells the history in words, with Show more', async () => {
    const user = userEvent.setup()
    positionBackend(
      true,
      [rezaul],
      [
        {
          occurredAt: '2026-11-01T10:00:00Z',
          action: 'org.assignment.ended',
          actor: 'Rafiq Chowdhury',
          objectType: 'org.assignment',
          objectId: 'a1',
          before: { validFrom: '2026-01-01', validTo: null, status: 'ACTIVE' },
          after: { validFrom: '2026-01-01', validTo: '2026-11-01', status: 'ACTIVE' },
        },
        {
          occurredAt: '2026-03-01T10:00:00Z',
          action: 'org.reporting_line.created',
          objectType: 'org.reporting_line',
          objectId: 'l1',
          after: { validFrom: '2026-03-01', validTo: null, status: 'ACTIVE' },
        },
        {
          occurredAt: '2026-02-01T10:00:00Z',
          action: 'org.position.updated',
          actor: 'Rafiq Chowdhury',
          objectType: 'org.position',
          objectId: 'p1',
          before: { title: 'Risk Manager', code: 'CR-M1', head: false },
          after: { title: 'Credit Risk Manager', code: 'CR-M1', head: false },
        },
      ],
    )
    renderRoute('/org/positions/p1')
    await user.click(await screen.findByRole('button', { name: 'Change history' }, { timeout: 5000 }))
    const table = await screen.findByRole('table', { name: 'Changes, newest first' })
    expect(await within(table).findByText(/^Rezaul Karim’s assignment ended, until .*2026$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await within(table).findByText(/^Reports to Head of Credit from .*2026$/)).toBeInTheDocument()
    expect(within(table).getByText('Title changed from Risk Manager to Credit Risk Manager')).toBeInTheDocument()
    expect(within(table).getByText('System')).toBeInTheDocument()
  })

  it('cancels a record in a dialog that names the person, and keeps a refusal inside it', async () => {
    const user = userEvent.setup()
    const current: OrgAssignment = { ...rezaul, validTo: null }
    positionBackend(true, [current])
    server.use(
      http.post(`${API_ORIGIN}/api/v1/org/assignments/a1/cancel`, () =>
        HttpResponse.json({ status: 409, reason: 'CANCELLED', title: 'Conflict' }, { status: 409 }),
      ),
    )
    renderRoute('/org/positions/p1')
    const row = (await screen.findByRole('cell', { name: 'Rezaul Karim' }, { timeout: 5000 })).closest('tr')!
    await user.click(within(row).getByRole('button', { name: 'Actions for Rezaul Karim' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Cancel record' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancel Rezaul Karim’s record?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel record' }))
    expect(await within(dialog).findByText('A cancelled record cannot change.')).toBeInTheDocument()
  })
})

describe('people picker (the directory Combobox)', () => {
  const leilas: DirectorySearchResult = {
    users: [
      {
        person: { id: 'u1', displayName: 'Leila Nasser', email: 'leila@bank.example' },
        position: { id: 'p1', title: 'Credit Officer', unitName: 'Credit Division' },
      },
      { person: { id: 'u2', displayName: 'Leila Haddad', email: 'lh@bank.example' } },
    ],
    positions: [],
    units: [],
  }
  const searchUrl = `${API_ORIGIN}/api/v1/directory/search`

  function renderPicker(value?: Picked) {
    const changes: (Picked | undefined)[] = []
    renderWithProviders(
      <>
        <label htmlFor="who">Who</label>
        <PeoplePicker
          id="who"
          kind="user"
          value={value}
          onChange={(p) => {
            changes.push(p)
          }}
          describedBy="who-hint"
        />
        <p id="who-hint">The person who does it.</p>
      </>,
    )
    return changes
  }

  it('searches after two letters and a pause, once, and picks with the keyboard', async () => {
    const user = userEvent.setup()
    const queries: string[] = []
    server.use(
      http.get(searchUrl, ({ request }) => {
        queries.push(new URL(request.url).searchParams.get('q') ?? '')
        return HttpResponse.json<DirectorySearchResult>(leilas)
      }),
    )
    const changes = renderPicker()

    const trigger = screen.getByRole('combobox', { name: 'Who' })
    expect(trigger).toHaveAccessibleDescription('The person who does it.')
    await user.click(trigger)
    const search = await screen.findByRole('combobox', { name: 'Search people' })
    await waitFor(() => {
      expect(search).toHaveFocus()
    })
    expect(await screen.findByText('Type at least two letters of a name or title.')).toBeInTheDocument()
    await user.keyboard('L')
    expect(await screen.findByText('Type at least two letters of a name or title.')).toBeInTheDocument()
    await user.keyboard('ei')
    expect(await screen.findByText('Searching…')).toBeInTheDocument()
    const list = screen.getByRole('listbox')
    await waitFor(() => {
      expect(within(list).getAllByRole('option')).toHaveLength(2)
    })
    expect(within(list).getByText('Credit Officer · Credit Division')).toBeInTheDocument()
    // Typed in one go: one search, for the whole text.
    expect(queries).toEqual(['Lei'])

    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    await waitFor(() => {
      expect(changes.at(-1)).toEqual({ id: 'u2', label: 'Leila Haddad', detail: 'lh@bank.example' })
    })
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
  })

  it('cancels a search the person has typed past, and shows only the latest answer', async () => {
    const user = userEvent.setup()
    const aborted: string[] = []
    server.use(
      http.get(searchUrl, async ({ request }) => {
        const q = new URL(request.url).searchParams.get('q') ?? ''
        request.signal.addEventListener('abort', () => {
          aborted.push(q)
        })
        if (q === 'Le') {
          // Slow: still on its way when the person types on.
          await new Promise((resolve) => setTimeout(resolve, 1500))
          return HttpResponse.json<DirectorySearchResult>({
            users: [{ person: { id: 'u9', displayName: 'Lena Old', email: 'old@bank.example' } }],
            positions: [],
            units: [],
          })
        }
        return HttpResponse.json<DirectorySearchResult>(leilas)
      }),
    )
    renderPicker()
    await user.click(screen.getByRole('combobox', { name: 'Who' }))
    await screen.findByRole('combobox', { name: 'Search people' })
    await user.keyboard('Le')
    // After the pause the search for "Le" is sent; typing on starts the next one.
    await new Promise((resolve) => setTimeout(resolve, 500))
    await user.keyboard('i')
    await waitFor(() => {
      expect(screen.getAllByRole('option')).toHaveLength(2)
    })
    expect(aborted).toEqual(['Le'])
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(screen.queryByRole('option', { name: /Lena Old/ })).not.toBeInTheDocument()
  })

  it('says when nobody is found or the search failed; shows the chosen one and clears it', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(searchUrl, ({ request }) =>
        new URL(request.url).searchParams.get('q') === 'Zz'
          ? HttpResponse.json<DirectorySearchResult>({ users: [], positions: [], units: [] })
          : new HttpResponse(null, { status: 500 }),
      ),
    )
    const changes = renderPicker({ id: 'u2', label: 'Leila Haddad', detail: 'lh@bank.example' })
    const trigger = screen.getByRole('combobox', { name: 'Who' })
    expect(trigger).toHaveTextContent('Leila Haddad')
    await user.click(trigger)
    await screen.findByRole('combobox', { name: 'Search people' })
    await user.keyboard('Zz')
    expect(await screen.findByText('Nobody found.')).toBeInTheDocument()
    await user.keyboard('{Backspace}x')
    expect(await screen.findByText('Search failed. Try again.')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('combobox', { name: 'Search people' })).not.toBeInTheDocument()
    })
    expect(changes).toEqual([])
    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Clear Leila Haddad' }))
    expect(changes).toEqual([undefined])
  })

  it('has no axe violations while open', async () => {
    const user = userEvent.setup()
    server.use(http.get(searchUrl, () => HttpResponse.json<DirectorySearchResult>(leilas)))
    renderPicker()
    await user.click(screen.getByRole('combobox', { name: 'Who' }))
    await screen.findByRole('combobox', { name: 'Search people' })
    await user.keyboard('Lei')
    await screen.findAllByRole('option')
    await expectNoA11yViolations(document.body)
  })
})

describe('a Combobox inside a Base UI dialog (redesign E02 T2 with T3)', () => {
  for (const phone of [false, true]) {
    it(`moves a unit: the picker opens inside the ${phone ? 'bottom sheet' : 'dialog'}, chooses, and Escape closes only it`, async () => {
      media.phone = phone
      const user = userEvent.setup()
      const saved: string[] = []
      const units = [unit('u1', 'Credit Risk', 'u0'), unit('u0', 'Head Office'), unit('u2', 'Treasury', 'u0')]
      renderWithProviders(
        <ToastProvider>
          <MoveUnitDialog
            unit={units[0]!}
            units={units}
            onSave={(parentId) => {
              saved.push(parentId)
              return Promise.resolve()
            }}
            onClose={() => undefined}
          />
        </ToastProvider>,
      )
      const dialog = await screen.findByRole('dialog', { name: 'Move Credit Risk' })
      const picker = within(dialog).getByRole('combobox', { name: /New parent unit/ })
      await user.click(picker)
      const search = await screen.findByRole('combobox', { name: 'Search units' })
      expect(dialog).toContainElement(search)
      await user.keyboard('{Escape}')
      await waitFor(() => {
        expect(screen.queryByRole('combobox', { name: 'Search units' })).not.toBeInTheDocument()
      })
      expect(screen.getByRole('dialog', { name: 'Move Credit Risk' })).toBeInTheDocument()
      await user.click(picker)
      await user.type(await screen.findByRole('combobox', { name: 'Search units' }), 'Treas')
      await user.click(await screen.findByRole('option', { name: /Treasury/ }))
      await waitFor(() => {
        expect(picker).toHaveTextContent('Treasury')
      })
      await user.click(within(dialog).getByRole('button', { name: 'Move' }))
      await waitFor(() => {
        expect(saved).toEqual(['u2'])
      })
    })
  }
})
