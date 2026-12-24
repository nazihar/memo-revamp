import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import type { DirectorySearchResult, SubstitutionRequest, SubstitutionResponse } from '@/api/generated/types.gen'
import { accessHandler, API_ORIGIN, csrfHandler, server, sessionHandler, signedInSession } from '@/test/msw'
import { typeInPicker } from '@/test/picker'
import { expectNoA11yViolations, renderRoute } from '@/test/render'

const nasir = { id: 'u-nasir', name: 'Nasir Uddin' }
const karim = { id: 'u-karim', name: 'Karim Reza' }
const leena = { id: 'u-leena', name: 'Leena Begum' }

const rows: SubstitutionResponse[] = [
  { id: 's1', principal: nasir, substitute: karim, validFrom: '2026-01-05', reason: 'Annual leave' },
  // The end is kept exclusive: the last day is the 20th.
  { id: 's2', principal: leena, substitute: karim, validFrom: '2026-02-11', validTo: '2026-02-21' },
]

function backend(sent: SubstitutionRequest[] = []) {
  server.use(
    sessionHandler(signedInSession(true)),
    accessHandler(['workflow.tasks.reassign']),
    csrfHandler(),
    http.get(`${API_ORIGIN}/api/v1/admin/workflow/substitutions`, () => HttpResponse.json(rows)),
    http.post(`${API_ORIGIN}/api/v1/admin/workflow/substitutions`, async ({ request }) => {
      sent.push((await request.json()) as SubstitutionRequest)
      return HttpResponse.json(rows[0], { status: 201 })
    }),
    http.get(`${API_ORIGIN}/api/v1/directory/search`, () =>
      HttpResponse.json<DirectorySearchResult>({
        users: [nasir, karim].map((p) => ({
          person: { id: p.id, displayName: p.name, email: `${p.id}@bank.example` },
          position: { id: `pos-${p.id}`, title: 'Officer', unitName: 'Finance' },
        })),
        positions: [],
        units: [],
      }),
    ),
  )
}

describe('substitutions', () => {
  it('searches by person or reason, and says how many it found (item 17)', async () => {
    const user = userEvent.setup()
    backend()
    const { container } = renderRoute('/admin/workflow/substitutions')

    expect(await screen.findByText('2 results')).toBeInTheDocument()
    expect(screen.getByText(/^Feb 11, 2026 to Feb 20, 2026$|^11 Feb 2026 to 20 Feb 2026$/)).toBeInTheDocument()
    await expectNoA11yViolations(container)
    const search = screen.getByRole('searchbox', { name: 'Search substitutions' })
    await user.type(search, 'annual')
    expect(await screen.findByText('1 result')).toBeInTheDocument()
    expect(screen.getByText('Nasir Uddin substituted by Karim Reza')).toBeInTheDocument()
    await user.clear(search)
    await user.type(search, 'zz')
    expect(await screen.findByText('No substitutions match.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('2 results')).toBeInTheDocument()
  })

  it('asks for the last day away and keeps the day after as the end (item 23)', async () => {
    const user = userEvent.setup()
    const sent: SubstitutionRequest[] = []
    backend(sent)
    renderRoute('/admin/workflow/substitutions')

    await user.click(await screen.findByRole('button', { name: 'Add substitution' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add substitution' })
    const pick = async (label: string, name: string) => {
      await typeInPicker(
        user,
        within(dialog).getByRole('combobox', { name: (n) => n.startsWith(label) }),
        name.slice(0, 3),
      )
      await user.click(await screen.findByRole('option', { name: (n) => n.includes(name) }))
    }
    await pick('Person away', nasir.name)
    await pick('Substitute', karim.name)
    const from = within(dialog).getByRole('textbox', { name: /^From/ })
    await user.clear(from)
    await user.type(from, '28 Dec 2026')
    await user.type(within(dialog).getByRole('textbox', { name: /^Last day away/ }), '31 Dec 2026')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(sent).toEqual([
        { principalId: nasir.id, substituteId: karim.id, validFrom: '2026-12-28', validTo: '2027-01-01' },
      ])
    })
  }, 20_000)
})
