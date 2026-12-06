// Organisations, New organisation and an organisation's page (redesign E08 T3, design §4.2–§4.4, §10).
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { PlatformSession, PlatformTenant, PlatformTenantPage } from '@/api/generated/types.gen'
import { API_ORIGIN, platformSessionHandler, server } from '@/test/msw'
import { expectNoA11yViolations, renderRoute } from '@/test/render'
import { media } from '@/test/setup'

const operator: PlatformSession = {
  state: 'AUTHENTICATED',
  operator: { id: 'op-1', email: 'owner@memo.example', displayName: 'Owner' },
  tenantAddress: 'https://{slug}.memo.example',
}

const acme: PlatformTenant = {
  id: 't-1',
  slug: 'acme',
  name: 'Acme Bank',
  status: 'ACTIVE',
  version: 3,
  createdAt: '2026-11-01T09:00:00Z',
  hasAdmin: false,
  address: 'https://acme.memo.example',
}

const beta: PlatformTenant = {
  id: 't-2',
  slug: 'beta',
  name: 'Beta Leasing',
  status: 'SUSPENDED',
  version: 5,
  createdAt: '2026-10-01T09:00:00Z',
  statusChangedAt: '2026-11-20T10:00:00Z',
  hasAdmin: true,
  address: 'https://beta.memo.example',
}

const platformCsrf = http.get(`${API_ORIGIN}/api/v1/platform/auth/csrf`, () => {
  document.cookie = 'XSRF-TOKEN=test-csrf-token; path=/'
  return new HttpResponse(null, { status: 204 })
})

const stepUpRequired = () =>
  HttpResponse.json(
    { type: 'urn:memo:problem:step-up-required', status: 401, stepUpWindowSeconds: 300 },
    { status: 401 },
  )

/** The operator's step-up: the code, then Confirm. */
async function confirmWithCode(user: ReturnType<typeof userEvent.setup>) {
  const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
  await user.type(await within(stepUp).findByLabelText('Code'), '123456')
  await user.click(within(stepUp).getByRole('button', { name: 'Confirm' }))
}

function signedIn(...handlers: Parameters<typeof server.use>) {
  server.use(
    platformCsrf,
    platformSessionHandler(operator),
    http.post(`${API_ORIGIN}/api/v1/platform/auth/step-up`, () => new HttpResponse(null, { status: 204 })),
    ...handlers,
  )
}

describe('Organisations', () => {
  it('lists the registry with the address, status and administrator, and each tab asks the server', async () => {
    const user = userEvent.setup()
    const asked: URLSearchParams[] = []
    signedIn(
      http.get(`${API_ORIGIN}/api/v1/platform/tenants`, ({ request }) => {
        const query = new URL(request.url).searchParams
        asked.push(query)
        const items = query.get('hasAdmin') === 'false' ? [acme] : [acme, beta]
        return HttpResponse.json<PlatformTenantPage>({ items, nextCursor: 'next' })
      }),
    )
    const { container, router } = renderRoute('/platform')

    const acmeLink = await screen.findByRole('link', { name: 'Acme Bank' }, { timeout: 5000 })
    const table = screen.getByRole('table', { name: 'Organisations, by address' })
    const acmeRow = acmeLink.closest('tr') as HTMLElement
    expect(within(acmeRow).getByText('acme.memo.example')).toBeInTheDocument()
    expect(within(acmeRow).getByText('No administrator yet')).toBeInTheDocument()
    const betaRow = within(table).getByRole('link', { name: 'Beta Leasing' }).closest('tr') as HTMLElement
    expect(within(betaRow).getByText('Suspended')).toBeInTheDocument()
    expect(within(betaRow).getByText('Yes')).toBeInTheDocument()
    expect(screen.getByText('2 shown')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show more' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New organisation' })).toHaveAttribute('href', '/platform/tenants/new')
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('tab', { name: 'No administrator' }))
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ tab: 'no-admin' })
    })
    await waitFor(() => {
      expect(within(screen.getByRole('table')).queryByText('Beta Leasing')).not.toBeInTheDocument()
    })
    expect(asked.at(-1)?.get('hasAdmin')).toBe('false')
    expect(asked.at(-1)?.has('status')).toBe(false)

    await user.click(screen.getByRole('tab', { name: 'Suspended' }))
    await waitFor(() => {
      expect(asked.at(-1)?.get('status')).toBe('SUSPENDED')
    })
    expect(router.state.location.search).toEqual({ tab: 'suspended' })
  })

  it('opens on the tab in the address, and carries on past an empty page while there is a cursor', async () => {
    const cursors: (string | null)[] = []
    signedIn(
      http.get(`${API_ORIGIN}/api/v1/platform/tenants`, ({ request }) => {
        const query = new URL(request.url).searchParams
        expect(query.get('hasAdmin')).toBe('false')
        cursors.push(query.get('cursor'))
        // The scan checked its share of organisations and found none: a short (empty) page, and where to go on.
        return HttpResponse.json<PlatformTenantPage>(
          query.get('cursor') ? { items: [acme] } : { items: [], nextCursor: 'm' },
        )
      }),
    )
    renderRoute('/platform?tab=no-admin')

    expect(await screen.findByRole('link', { name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'No administrator' })).toHaveAttribute('aria-selected', 'true')
    expect(cursors).toEqual([null, 'm'])
    expect(screen.queryByText('No organisations match.')).not.toBeInTheDocument()
  })

  it('a search that finds nothing offers Show all, which clears the tab and the search', async () => {
    const user = userEvent.setup()
    signedIn(
      http.get(`${API_ORIGIN}/api/v1/platform/tenants`, ({ request }) => {
        const query = new URL(request.url).searchParams
        return HttpResponse.json<PlatformTenantPage>({ items: query.get('q') || query.has('status') ? [] : [acme] })
      }),
    )
    const { router } = renderRoute('/platform?tab=active')

    const search = await screen.findByRole('searchbox', { name: 'Search by name or address' }, { timeout: 5000 })
    await user.type(search, 'zzz')
    expect(await screen.findByText('No organisations match.')).toBeInTheDocument()
    expect(screen.getByText('Try another name or address, or show all.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear the filter' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show all' }))
    expect(search).toHaveValue('')
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(await screen.findByRole('link', { name: 'Acme Bank' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true')
  })

  it('with no organisation at all, says so and offers New organisation', async () => {
    signedIn(http.get(`${API_ORIGIN}/api/v1/platform/tenants`, () => HttpResponse.json({ items: [] })))
    renderRoute('/platform')
    expect(await screen.findByText('No organisations yet.', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'New organisation' })).toHaveLength(2)
  })

  it('on a phone the organisations are cards and New says what it makes', async () => {
    media.phone = true
    signedIn(http.get(`${API_ORIGIN}/api/v1/platform/tenants`, () => HttpResponse.json({ items: [acme, beta] })))
    renderRoute('/platform')

    const list = await screen.findByRole('list', { name: 'Organisations, by address' }, { timeout: 5000 })
    expect(within(list).getByText('Administrator: No administrator yet')).toBeInTheDocument()
    expect(within(list).getByText('Administrator: Yes')).toBeInTheDocument()
    expect(within(list).getByText('beta.memo.example')).toBeInTheDocument()
    const create = screen.getByRole('link', { name: 'New organisation' })
    expect(create).toHaveTextContent('New')
    expect(screen.getByRole('tablist', { name: 'Show organisations' })).toHaveAttribute('data-look', 'pills')
  })
})

describe('New organisation', () => {
  it('shows the address as typed, checks the fields, then asks for step-up and opens the organisation', async () => {
    const user = userEvent.setup()
    const bodies: Record<string, string>[] = []
    signedIn(
      http.post(`${API_ORIGIN}/api/v1/platform/tenants`, async ({ request }) => {
        const body = (await request.json()) as Record<string, string>
        if (bodies.push(body) === 1) return stepUpRequired()
        return HttpResponse.json<PlatformTenant>(
          { ...acme, id: 't-9', slug: body.slug ?? '', name: body.name ?? '', address: 'https://beta-x.memo.example' },
          { status: 201 },
        )
      }),
      http.get(`${API_ORIGIN}/api/v1/platform/tenants/t-9`, () =>
        HttpResponse.json<PlatformTenant>({ ...acme, id: 't-9', slug: 'beta-x', name: 'Beta Bank' }),
      ),
    )
    const { container, router } = renderRoute('/platform/tenants/new')

    const create = await screen.findByRole('button', { name: 'Create and invite' }, { timeout: 5000 })
    const aside = screen.getByRole('complementary', { name: 'What happens' })
    expect(within(aside).getByText(/created at your-organisation\.memo\.example/)).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: /Default language/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'العربية' })).toBeInTheDocument()

    await user.click(create)
    // Four empty fields say so; focus is on the first; the button stays enabled (Rules §6).
    expect(screen.getAllByText('Required.')).toHaveLength(4)
    expect(screen.getByLabelText(/^Name/)).toHaveFocus()
    expect(create).toBeEnabled()

    await user.type(screen.getByLabelText(/^Name/), 'Beta Bank')
    await user.type(screen.getByLabelText(/^Address/), 'Beta-')
    await user.type(screen.getByLabelText(/administrator’s name/), 'Rana Das')
    await user.type(screen.getByLabelText(/administrator’s email/), 'rana@beta.example')
    expect(screen.getByLabelText(/^Address/)).toHaveValue('beta-')
    expect(screen.getByLabelText(/^Address/)).toHaveAccessibleDescription(/web address: beta-.memo.example/)
    expect(within(aside).getByText('rana@beta.example gets an invitation to set a password.')).toBeInTheDocument()
    await user.click(create)
    expect(screen.getByLabelText(/^Address/)).toHaveAttribute('aria-invalid', 'true')
    expect(bodies).toEqual([])

    await user.type(screen.getByLabelText(/^Address/), 'x')
    expect(within(aside).getByText(/created at beta-x\.memo\.example/)).toBeInTheDocument()
    await expectNoA11yViolations(container)
    await user.click(create)
    await confirmWithCode(user)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/platform/tenants/t-9')
    })
    expect(await screen.findByText('Organisation created.')).toBeInTheDocument()
    expect(bodies[1]).toMatchObject({
      name: 'Beta Bank',
      slug: 'beta-x',
      locale: 'en',
      adminName: 'Rana Das',
      adminEmail: 'rana@beta.example',
    })
    expect(bodies[1]?.timeZone).toBeTruthy()
  })

  it('puts a taken address under Address, and a cancelled step-up does nothing', async () => {
    const user = userEvent.setup()
    let calls = 0
    signedIn(
      http.post(`${API_ORIGIN}/api/v1/platform/tenants`, () => {
        calls += 1
        if (calls === 1) return stepUpRequired()
        return HttpResponse.json(
          {
            type: 'urn:memo:problem:validation',
            status: 400,
            errors: [{ field: 'slug', code: 'TAKEN', message: 'Another organisation uses this address.' }],
          },
          { status: 400 },
        )
      }),
    )
    renderRoute('/platform/tenants/new')

    await user.type(await screen.findByLabelText(/^Name/, {}, { timeout: 5000 }), 'Acme Again')
    await user.type(screen.getByLabelText(/^Address/), 'acme')
    await user.type(screen.getByLabelText(/administrator’s name/), 'Rana Das')
    await user.type(screen.getByLabelText(/administrator’s email/), 'rana@acme.example')
    await user.click(screen.getByRole('button', { name: 'Create and invite' }))

    const stepUp = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.click(within(stepUp).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.queryByText('Not done')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Create and invite' }))
    expect(await screen.findByText('Another organisation uses this address.')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Address/)).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('the organisation’s page', () => {
  it('shows the registry facts with Copy the address, "Never" and the invitation', async () => {
    signedIn(http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () => HttpResponse.json(acme)))
    const { container } = renderRoute('/platform/tenants/t-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Organisations' })).toHaveAttribute('href', '/platform')
    expect(screen.getByText('acme.memo.example')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy the address' })).toBeInTheDocument()
    expect(screen.getByText('No administrator yet')).toBeInTheDocument()
    expect(screen.getByText('Never')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Invite the first administrator' })).toBeInTheDocument()
    expect(screen.getByText(/A new invitation replaces the one sent before\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'platform audit' })).toHaveAttribute('href', '/platform/audit')
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resume' })).not.toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('a suspended organisation says since when, has no invitation when it has an administrator, and resumes', async () => {
    const user = userEvent.setup()
    let current: PlatformTenant = beta
    const sent: (string | null)[] = []
    let resumes = 0
    signedIn(
      http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () => HttpResponse.json(current)),
      http.post(`${API_ORIGIN}/api/v1/platform/tenants/:id/resume`, ({ request }) => {
        resumes += 1
        if (resumes === 1) return stepUpRequired()
        sent.push(request.headers.get('If-Match'))
        current = { ...beta, status: 'ACTIVE', version: 6 }
        return HttpResponse.json(current)
      }),
    )
    renderRoute('/platform/tenants/t-2')

    expect(
      await screen.findByText(/^Suspended since .*Nobody can sign in\./, {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Invite the first administrator' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Resume' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resume this organisation?' })
    expect(within(dialog).getByText('People can sign in again, and its background work continues.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Resume' }))
    await confirmWithCode(user)

    expect(await screen.findByText('Organisation resumed.')).toBeInTheDocument()
    expect(sent).toEqual(['"5"'])
    await waitFor(() => {
      expect(screen.queryByText(/^Suspended since/)).not.toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeInTheDocument()
  })

  it('Suspend wants the address typed exactly, then step-up, then suspends', async () => {
    const user = userEvent.setup()
    const sent: (string | null)[] = []
    let suspends = 0
    signedIn(
      http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () => HttpResponse.json(acme)),
      http.post(`${API_ORIGIN}/api/v1/platform/tenants/:id/suspend`, ({ request }) => {
        suspends += 1
        if (suspends === 1) return stepUpRequired()
        sent.push(request.headers.get('If-Match'))
        return HttpResponse.json({ ...acme, status: 'SUSPENDED', version: 4 })
      }),
    )
    const { container } = renderRoute('/platform/tenants/t-1')

    await user.click(await screen.findByRole('button', { name: 'Suspend' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Suspend this organisation?' })
    expect(within(dialog).getByText(/Nobody can sign in, everyone signed in is signed out/)).toBeInTheDocument()
    const typed = within(dialog).getByLabelText(/Type its address to confirm \(acme\)/)
    await user.type(typed, 'acne')
    const suspend = within(dialog).getByRole('button', { name: 'Suspend' })
    await user.click(suspend)
    expect(within(dialog).getByText('Type the address exactly: acme.')).toBeInTheDocument()
    expect(suspend).toBeEnabled()
    expect(suspends).toBe(0)
    await expectNoA11yViolations(container)

    await user.clear(typed)
    await user.type(typed, ' ACME ')
    await user.click(suspend)
    await confirmWithCode(user)

    expect(await screen.findByText('Organisation suspended.')).toBeInTheDocument()
    expect(sent).toEqual(['"3"'])
  })

  it('a stale version is refused inside the dialog and the page reloads', async () => {
    const user = userEvent.setup()
    let reads = 0
    signedIn(
      http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () => {
        reads += 1
        return HttpResponse.json(reads === 1 ? acme : { ...acme, name: 'Acme Bank PLC', version: 4 })
      }),
      http.patch(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () =>
        HttpResponse.json(
          { type: 'urn:memo:problem:conflict', status: 412, title: 'Precondition Failed' },
          { status: 412 },
        ),
      ),
    )
    renderRoute('/platform/tenants/t-1')

    await user.click(await screen.findByRole('button', { name: 'Rename' }, { timeout: 5000 }))
    const dialog = await screen.findByRole('dialog', { name: 'Rename' })
    expect(within(dialog).getByText('The address stays the same.')).toBeInTheDocument()
    const name = within(dialog).getByLabelText(/^Name/)
    await user.clear(name)
    await user.type(name, 'Acme Holdings')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    expect(
      await within(dialog).findByText('Someone changed this meanwhile. The page shows the current state.'),
    ).toBeInTheDocument()
    // Behind the dialog (inert while it is open), the page shows the current state.
    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Bank PLC', hidden: true })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Rename' })).toBeInTheDocument()
  })

  it('on a phone Rename and Suspend are in the ⋯ sheet named for the organisation', async () => {
    media.phone = true
    const user = userEvent.setup()
    signedIn(http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () => HttpResponse.json(acme)))
    renderRoute('/platform/tenants/t-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Bank' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Actions for Acme Bank' }))
    const sheet = await screen.findByRole('dialog', { name: 'Actions for Acme Bank' })
    expect(within(sheet).getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Suspend' }))
    expect(await screen.findByRole('dialog', { name: 'Suspend this organisation?' })).toBeInTheDocument()
  })

  it('sends the invitation after step-up and refreshes; an administrator already there is said inside', async () => {
    const user = userEvent.setup()
    let reads = 0
    let invites = 0
    const bodies: unknown[] = []
    signedIn(
      http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () => {
        reads += 1
        return HttpResponse.json(acme)
      }),
      http.post(`${API_ORIGIN}/api/v1/platform/tenants/:id/first-admin`, async ({ request }) => {
        invites += 1
        if (invites === 1) return stepUpRequired()
        bodies.push(await request.json())
        if (invites === 2) return new HttpResponse(null, { status: 204 })
        return HttpResponse.json(
          {
            type: 'urn:memo:problem:conflict',
            status: 409,
            title: 'Conflict',
            detail: 'The organisation already has an administrator.',
          },
          { status: 409 },
        )
      }),
    )
    renderRoute('/platform/tenants/t-1')

    const heading = await screen.findByRole('heading', { name: 'Invite the first administrator' }, { timeout: 5000 })
    const section = heading.parentElement!
    await user.type(within(section).getByLabelText(/administrator’s name/), 'Rana Das')
    await user.type(within(section).getByLabelText(/administrator’s email/), ' rana@acme.example ')
    await user.click(within(section).getByRole('button', { name: 'Send invitation' }))
    await confirmWithCode(user)

    expect(await screen.findByText('Invitation sent.')).toBeInTheDocument()
    expect(bodies[0]).toEqual({ email: 'rana@acme.example', displayName: 'Rana Das' })
    await waitFor(() => {
      expect(reads).toBeGreaterThan(1)
    })

    await user.click(within(section).getByRole('button', { name: 'Send invitation' }))
    expect(await within(section).findByText('The organisation already has an administrator.')).toBeInTheDocument()
  })

  it('an unknown organisation is not found', async () => {
    signedIn(
      http.get(`${API_ORIGIN}/api/v1/platform/tenants/:id`, () =>
        HttpResponse.json({ status: 404, title: 'Not Found' }, { status: 404 }),
      ),
    )
    renderRoute('/platform/tenants/t-404')
    expect(await screen.findByRole('link', { name: 'Go to Organisations' }, { timeout: 5000 })).toHaveAttribute(
      'href',
      '/platform',
    )
  })
})
