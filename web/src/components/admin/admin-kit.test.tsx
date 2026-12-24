// The admin kit (redesign E07 T1): section links, the admin list, read-only mode, the changes table and the
// versioned-editor shell.
import { CSPProvider } from '@base-ui/react/csp-provider'
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Viewer } from '@/app/navigation'
import { PROBLEM } from '@/api/http'
import type { DataTableColumn } from '@/components/page/DataTable'
import { ToastProvider } from '@/components/ui/toast'
import { StepUpContext } from '@/features/auth/step-up-context'
import { PHONE_QUERY } from '@/lib/use-media-query'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { AdminList, RowMenu } from './AdminList'
import { matchesFilter } from './admin-list-utils'
import { ChangesTable } from './ChangesTable'
import { EditOnly, ReadOnlyFieldset, ReadOnlyProvider } from './read-only'
import { SectionLinksNav } from './SectionLinks'
import { sectionLinksFor } from './sections'
import { VersionedEditor, type VersionedEditorProps } from './VersionedEditor'
import type { VersionInfo } from './version-model'
import { expectFocused } from '@/test/focus'

function renderKit(ui: ReactElement, stepUp: () => Promise<boolean> = () => Promise.resolve(true)) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <CSPProvider disableStyleElements>
          <StepUpContext.Provider value={{ request: stepUp }}>
            <ToastProvider>{ui}</ToastProvider>
          </StepUpContext.Provider>
        </CSPProvider>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return renderWithProviders(<RouterProvider router={router} />)
}

function asPhone() {
  const real = window.matchMedia.bind(window)
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const result = real(query)
    if (query === PHONE_QUERY) Object.defineProperty(result, 'matches', { value: true })
    return result
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

const admin: Viewer = {
  signedIn: true,
  permissions: ['identity.users.manage', 'authz.roles.manage', 'authz.classifications.manage', 'audit.read'],
}

describe('section links', () => {
  it('list the pages of the section the viewer may open, the current one marked', () => {
    const found = sectionLinksFor(admin, '/admin/roles/')
    expect(found?.section).toBe('people')
    expect(found?.links.map((l) => [l.to, l.current])).toEqual([
      ['/admin/users', false],
      ['/admin/roles', true],
      ['/admin/classifications', false],
    ])
  })

  it('leave out pages the viewer may not open, and show nothing for one page alone', () => {
    const usersOnly: Viewer = { signedIn: true, permissions: ['identity.users.manage', 'authz.roles.manage'] }
    expect(sectionLinksFor(usersOnly, '/admin/users')?.links.map((l) => l.id)).toEqual(['users', 'roles'])
    // An auditor opens Audit only in Records (Import needs memo.import): no row.
    expect(sectionLinksFor({ signedIn: true, permissions: ['audit.read'] }, '/admin/audit')).toBeUndefined()
  })

  it('show nothing on a page under a section page, nor outside Administration', () => {
    expect(sectionLinksFor(admin, '/admin/users/0190-a')).toBeUndefined()
    expect(sectionLinksFor(admin, '/admin')).toBeUndefined()
    expect(sectionLinksFor(admin, '/inbox')).toBeUndefined()
  })

  it('a section open to the viewer through its audience, not only its menu entry, counts (numbering for auditors)', () => {
    const typesAndAudit: Viewer = { signedIn: true, permissions: ['memo.types.manage', 'audit.read'] }
    expect(sectionLinksFor(typesAndAudit, '/admin/memo-numbering')?.links.map((l) => l.id)).toEqual([
      'memoTypes',
      'memoNumbering',
    ])
  })

  it('render as a navigation named by the section, with aria-current on the page shown', async () => {
    const { container } = renderKit(
      <SectionLinksNav
        label="People and access"
        links={[
          { id: 'users', to: '/admin/users', label: { id: 'nav.users', defaultMessage: 'Users' }, current: false },
          { id: 'roles', to: '/admin/roles', label: { id: 'nav.roles', defaultMessage: 'Roles' }, current: true },
        ]}
      />,
    )
    const nav = await screen.findByRole('navigation', { name: 'People and access' })
    expect(within(nav).getByRole('link', { name: 'Roles' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Users' })).not.toHaveAttribute('aria-current')
    await expectNoA11yViolations(container)
  })
})

interface Row {
  id: string
  name: string
  code: string
  active: boolean
}

const ROWS: Row[] = [
  { id: '1', name: 'Credit proposal', code: 'CR', active: true },
  { id: '2', name: 'Policy change', code: 'POL', active: true },
  { id: '3', name: 'Staff loan', code: 'SL', active: false },
]

function List({
  rows = ROWS,
  onSwitchOff = vi.fn(),
  clearsTab = false,
}: {
  rows?: Row[]
  onSwitchOff?: (row: Row) => void
  /** The no-match box's Clear filters clears the tab as well (Organisations, redesign E08 T3). */
  clearsTab?: boolean
}) {
  const [tab, setTab] = useState('all')
  const [filter, setFilter] = useState('')
  const shown = rows.filter(
    (r) => (tab === 'all' || (tab === 'on') === r.active) && matchesFilter(filter, r.name, r.code),
  )
  const columns: DataTableColumn<Row>[] = [
    { id: 'name', phone: 'title', header: 'Name', cell: ({ row }) => row.original.name },
    { id: 'code', phone: 'meta', header: 'Code', cell: ({ row }) => row.original.code },
    {
      id: 'menu',
      phone: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <RowMenu
          name={row.original.name}
          actions={[
            {
              label: 'Switch off',
              destructive: true,
              onSelect: () => {
                onSwitchOff(row.original)
              },
            },
            { label: 'Open', hint: 'Its versions and settings.', onSelect: vi.fn() },
          ]}
        />
      ),
    },
  ]
  return (
    <AdminList
      caption="Memo types"
      columns={columns}
      rows={shown}
      getRowId={(r) => r.id}
      note="Every change is reviewed."
      results={shown.length}
      tabs={{
        label: 'Show',
        value: tab,
        onValueChange: setTab,
        items: [
          { value: 'all', label: 'All' },
          { value: 'on', label: 'In use', count: rows.filter((r) => r.active).length },
          { value: 'off', label: 'Switched off' },
        ],
      }}
      filter={{
        label: 'Filter by name or code',
        placeholder: 'Filter by name or code…',
        value: filter,
        onValueChange: setFilter,
      }}
      narrowed={rows.length > 0}
      empty={{
        title: 'No memo types yet.',
        description: 'Add one.',
        action: <button type="button">New memo type</button>,
      }}
      noMatch={{
        title: 'No memo type matches.',
        description: 'Try another name or code, or another tab.',
        ...(clearsTab
          ? {
              alsoClear: () => {
                setTab('all')
              },
            }
          : {}),
      }}
    />
  )
}

describe('admin list', () => {
  it('filters by the tabs and the filter field; the count is part of the tab', async () => {
    const user = userEvent.setup()
    const { container } = renderKit(<List />)
    const table = await screen.findByRole('table', { name: 'Memo types' })
    expect(within(table).getAllByRole('row')).toHaveLength(4)
    await user.click(screen.getByRole('tab', { name: 'In use 2' }))
    expect(within(screen.getByRole('table')).queryByText('Staff loan')).not.toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: 'Filter by name or code' }), 'pol')
    // The words arrive once they rest; the bar says how many rows they find.
    expect(await screen.findByText('1 result')).toBeInTheDocument()
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2)
    expect(screen.getByRole('search', { name: 'Filter by name or code' })).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('says "No … matches." with Clear filters when the filter leaves nothing', async () => {
    const user = userEvent.setup()
    renderKit(<List />)
    const filter = await screen.findByRole('searchbox', { name: 'Filter by name or code' })
    await user.type(filter, 'zzz')
    expect(await screen.findByText('No memo type matches.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('searchbox', { name: 'Filter by name or code' })).toHaveValue('')
    expect(screen.getByRole('table', { name: 'Memo types' })).toBeInTheDocument()
  })

  it('Clear filters empties words typed a moment ago, which have not filtered yet', async () => {
    const user = userEvent.setup()
    renderKit(<List rows={ROWS.filter((r) => r.active)} clearsTab />)
    await user.click(await screen.findByRole('tab', { name: 'Switched off' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter by name or code' }), { target: { value: 'zzz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('searchbox', { name: 'Filter by name or code' })).toHaveValue('')
    expect(screen.getByRole('table', { name: 'Memo types' })).toBeInTheDocument()
  })

  it('a tab with nothing says so without Clear filters', async () => {
    const user = userEvent.setup()
    renderKit(<List rows={ROWS.filter((r) => r.active)} />)
    await user.click(await screen.findByRole('tab', { name: 'Switched off' }))
    expect(screen.getByText('No memo type matches.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('Clear filters clears the tab as well where the page says so (redesign E08 T3)', async () => {
    const user = userEvent.setup()
    renderKit(<List rows={ROWS.filter((r) => r.active)} clearsTab />)
    await user.type(await screen.findByRole('searchbox', { name: 'Filter by name or code' }), 'zzz')
    expect(await screen.findByText('No memo type matches.')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Switched off' }))
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('searchbox', { name: 'Filter by name or code' })).toHaveValue('')
    expect(screen.getByRole('table', { name: 'Memo types' })).toBeInTheDocument()
  })

  it('an empty list is the dashed box with the action that fills it', async () => {
    renderKit(<List rows={[]} />)
    expect(await screen.findByText('No memo types yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New memo type' })).toBeInTheDocument()
  })

  it('the row menu is named for the row and puts the destructive action last', async () => {
    const user = userEvent.setup()
    const onSwitchOff = vi.fn()
    renderKit(<List onSwitchOff={onSwitchOff} />)
    await user.click(await screen.findByRole('button', { name: 'Actions for Credit proposal' }))
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['OpenIts versions and settings.', 'Switch off'])
    await user.click(items[1]!)
    expect(onSwitchOff).toHaveBeenCalledWith(ROWS[0])
  })

  it('on a phone the tabs are pills and the rows a list', async () => {
    asPhone()
    renderKit(<List />)
    const tabs = await screen.findByRole('tablist', { name: 'Show' })
    expect(tabs).toHaveAttribute('data-look', 'pills')
    expect(screen.getByRole('list', { name: 'Memo types' })).toBeInTheDocument()
  })
})

describe('read-only mode', () => {
  it('disables and greys the native controls, and hides add and remove', async () => {
    renderKit(
      <ReadOnlyProvider editable={false}>
        <ReadOnlyFieldset legend="Basics">
          <label>
            Name <input defaultValue="Credit proposal" />
          </label>
          <EditOnly>
            <button type="button">Add a unit</button>
          </EditOnly>
        </ReadOnlyFieldset>
      </ReadOnlyProvider>,
    )
    expect(await screen.findByRole('textbox', { name: 'Name' })).toBeDisabled()
    expect(screen.getByRole('group', { name: 'Basics' })).toHaveAttribute('data-read-only')
    expect(screen.queryByRole('button', { name: 'Add a unit' })).not.toBeInTheDocument()
  })

  it('leaves everything as it is while editable', async () => {
    renderKit(
      <ReadOnlyProvider editable>
        <ReadOnlyFieldset>
          <label>
            Name <input defaultValue="Credit proposal" />
          </label>
          <EditOnly>
            <button type="button">Add a unit</button>
          </EditOnly>
        </ReadOnlyFieldset>
      </ReadOnlyProvider>,
    )
    expect(await screen.findByRole('textbox', { name: 'Name' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Add a unit' })).toBeInTheDocument()
  })
})

describe('changes', () => {
  const changes = [{ id: 'code', what: 'Code', kind: 'changed' as const, before: 'CR', after: 'CRP' }]

  it('a table of what, change, before and this version', async () => {
    const { container } = renderKit(<ChangesTable changes={changes} against={4} />)
    const table = await screen.findByRole('table', { name: 'Changes in this version' })
    expect(within(table).getByRole('columnheader', { name: 'Before (version 4)' })).toBeInTheDocument()
    expect(within(table).getByRole('rowheader', { name: 'Code' })).toBeInTheDocument()
    expect(within(table).getByText('Changed')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('the first version and a version with no changes say so', async () => {
    const { unmount } = renderKit(<ChangesTable changes={[]} />)
    expect(await screen.findByText('The first version: everything in it is new.')).toBeInTheDocument()
    unmount()
    renderKit(<ChangesTable changes={[]} against={4} />)
    expect(await screen.findByText('No changes.')).toBeInTheDocument()
  })

  it('cards on a phone', async () => {
    asPhone()
    renderKit(<ChangesTable changes={changes} against={4} />)
    const list = await screen.findByRole('list', { name: 'Changes in this version' })
    expect(within(list).getByText('CRP')).toBeInTheDocument()
  })
})

const shirin = { id: 'u-shirin', name: 'Shirin Akter' }
const arif = { id: 'u-arif', name: 'Arif Rahman' }

const draft: VersionInfo = {
  number: 5,
  state: 'DRAFT',
  createdBy: shirin,
  createdAt: '2026-11-14T09:00:00Z',
}
const inReview: VersionInfo = { ...draft, state: 'IN_REVIEW', submittedBy: shirin, submittedAt: '2026-11-17T10:00:00Z' }
const published: VersionInfo = {
  number: 4,
  state: 'PUBLISHED',
  reviewedBy: arif,
  publishedAt: '2026-09-02T08:00:00Z',
}

function Editor(props: Partial<VersionedEditorProps> & { version: VersionInfo }) {
  return (
    <VersionedEditor
      versions={[
        { number: 5, state: props.version.number === 5 ? props.version.state : 'DRAFT' },
        { number: 4, state: 'PUBLISHED' },
      ]}
      onSelect={vi.fn()}
      canManage
      canApprove
      me={arif.id}
      dirty={false}
      onChanged={vi.fn()}
      header={{ titleId: 'editor-title', title: 'Credit proposal', facts: ['CR'] }}
      {...props}
    >
      <ReadOnlyFieldset legend="Settings">
        <label>
          Name <input defaultValue="Credit proposal" />
        </label>
      </ReadOnlyFieldset>
    </VersionedEditor>
  )
}

// An Error carrying the problem's fields, as the client's rejections do.
const problem = (status: number, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error('Refused'), { type: 'about:blank', title: 'Refused', status, ...extra })

const versionState = () => document.querySelector('[data-slot="version-state"]')

describe('versioned editor', () => {
  it('a draft: the version picker, its line, Save and Submit for review, controls enabled', async () => {
    const onSave = vi.fn(() => Promise.resolve())
    const onChanged = vi.fn()
    const user = userEvent.setup()
    const { container } = renderKit(
      <Editor version={draft} onSave={onSave} onSubmit={vi.fn(() => Promise.resolve())} onChanged={onChanged} />,
    )
    expect(await screen.findByRole('combobox', { name: 'Version' })).toHaveTextContent(/^Version 5$/)
    expect(screen.getByRole('heading', { level: 1, name: 'Credit proposal' })).toBeInTheDocument()
    expect(versionState()).toHaveTextContent(/^Draft$/)
    expect(screen.getByText('Started by Shirin Akter, 14 Nov 2026')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeEnabled()
    expect(
      screen.getByText('Submit it for review when it is ready. A second administrator publishes it.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalled()
    await waitFor(() => {
      expect(onChanged).toHaveBeenCalled()
    })
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    await expectNoA11yViolations(container)
  })

  it('a table in place of the picker, the version then a fact, and a suffix after the state (E07 T8)', async () => {
    renderKit(
      <Editor
        version={published}
        header={{ titleId: 't', title: 'Authority', facts: ['Version 4'] }}
        picker={false}
        above={<p>The table</p>}
        stateSuffix="in force"
      />,
    )
    expect(await screen.findByText('Version 4')).toBeInTheDocument()
    expect(screen.getByText('The table')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Version' })).not.toBeInTheDocument()
    expect(screen.getByText('Published · in force')).toBeInTheDocument()
  })

  it('a sent-back draft shows the reviewer and the remark', async () => {
    renderKit(
      <Editor
        version={{ ...draft, reviewedBy: arif, reviewedAt: '2026-11-16T08:00:00Z', reviewRemark: 'Add two decimals.' }}
      />,
    )
    expect(await screen.findByText('Sent back by Arif Rahman, 16 Nov 2026')).toBeInTheDocument()
    expect(screen.getByText('Add two decimals.')).toBeInTheDocument()
  })

  it('unsaved changes: the bar says so, and Submit stays enabled but asks to save first', async () => {
    const onSubmit = vi.fn(() => Promise.resolve())
    const user = userEvent.setup()
    renderKit(<Editor version={draft} dirty onSave={vi.fn()} onSubmit={onSubmit} />)
    expect(await screen.findByText('Unsaved changes. Save before submitting.')).toBeInTheDocument()
    // The bar is sticky, except in a window under 30rem high (400 % zoom), where it would hide most of the page (E10 T2).
    expect(document.querySelector('[data-slot="version-action-bar"]')).toHaveClass(
      'sticky',
      '[@media(max-height:30rem)]:static',
    )
    const submit = screen.getByRole('button', { name: 'Submit for review' })
    expect(submit).toBeEnabled()
    await user.click(submit)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Save the changes before submitting.')
  })

  it('a draft without the permission to manage is read-only and says why', async () => {
    renderKit(<Editor version={draft} canManage={false} onSave={vi.fn()} onSubmit={vi.fn()} />)
    expect(await screen.findByText('You can read this draft; your roles do not let you change it.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })

  it('in review: read-only; Approve and publish goes through step-up with an optional remark', async () => {
    const onApprove = vi.fn<(remark: string | undefined) => Promise<unknown>>()
    onApprove.mockRejectedValueOnce(problem(401, { type: PROBLEM.stepUpRequired })).mockResolvedValueOnce(undefined)
    const stepUp = vi.fn(() => Promise.resolve(true))
    const onChanged = vi.fn()
    const user = userEvent.setup()
    renderKit(<Editor version={inReview} onApprove={onApprove} onSendBack={vi.fn()} onChanged={onChanged} />, stepUp)
    expect(
      await screen.findByText(
        'In review: nothing can change until it is published or sent back. Check the changes, then publish it or send it back.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Submitted by Shirin Akter, 17 Nov 2026')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Approve and publish' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish version 5?' })
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }))
    await waitFor(() => {
      expect(onChanged).toHaveBeenCalled()
    })
    expect(stepUp).toHaveBeenCalledTimes(1)
    expect(onApprove).toHaveBeenCalledTimes(2)
    expect(onApprove).toHaveBeenLastCalledWith(undefined)
  })

  it('Send back needs a remark, says so under the field and keeps the button enabled', async () => {
    const onSendBack = vi.fn(() => Promise.resolve())
    const user = userEvent.setup()
    renderKit(<Editor version={inReview} onApprove={vi.fn()} onSendBack={onSendBack} />)
    await user.click(await screen.findByRole('button', { name: 'Send back' }))
    const dialog = await screen.findByRole('dialog', { name: 'Send version 5 back?' })
    const button = within(dialog).getByRole('button', { name: 'Send back' })
    await user.click(button)
    expect(await within(dialog).findByText('Required.')).toBeInTheDocument()
    await expectFocused(within(dialog).getByRole('textbox', { name: /Remark/ }))
    expect(button).toBeEnabled()
    expect(onSendBack).not.toHaveBeenCalled()
    await user.type(within(dialog).getByRole('textbox', { name: /Remark/ }), 'Add two decimals.')
    await user.click(button)
    await waitFor(() => {
      expect(onSendBack).toHaveBeenCalledWith('Add two decimals.')
    })
  })

  it('a refusal stays inside the dialog as "Not done"', async () => {
    const user = userEvent.setup()
    renderKit(
      <Editor
        version={inReview}
        onApprove={() => Promise.reject(problem(409, { reason: 'SAME_PERSON' }))}
        onSendBack={vi.fn()}
      />,
    )
    await user.click(await screen.findByRole('button', { name: 'Approve and publish' }))
    const dialog = await screen.findByRole('dialog', { name: 'Publish version 5?' })
    await user.click(within(dialog).getByRole('button', { name: 'Approve and publish' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Someone other than the submitter has to review it.',
    )
  })

  it('their own submission: no review buttons, a note instead', async () => {
    renderKit(<Editor version={inReview} me={shirin.id} onApprove={vi.fn()} onSendBack={vi.fn()} />)
    expect(await screen.findByText(/You submitted it, so someone else has to review it\.$/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve and publish' })).not.toBeInTheDocument()
  })

  it('published: read-only, New draft; or a link to the version open for change', async () => {
    const onNewDraft = vi.fn(() => Promise.resolve())
    const user = userEvent.setup()
    const { unmount } = renderKit(
      <VersionedEditor
        versions={[{ number: 4, state: 'PUBLISHED' }]}
        version={published}
        onSelect={vi.fn()}
        canManage
        canApprove={false}
        dirty={false}
        onNewDraft={onNewDraft}
        onChanged={vi.fn()}
        header={{ titleId: 't', title: 'Credit proposal', actions: <button type="button">Switch off</button> }}
      >
        <p>Body</p>
      </VersionedEditor>,
    )
    expect(await screen.findByText(/^Approved by Arif Rahman, 2 Sept? 2026$/)).toBeInTheDocument()
    expect(screen.getByText('Only a draft can change. Start a new draft to change it.')).toBeInTheDocument()
    // The page's own button first, New draft last; no bar at the bottom but on a draft (feature updates, item 19).
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Switch off', 'New draft'])
    expect(document.querySelector('[data-slot="version-action-bar"]')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'New draft' }))
    expect(onNewDraft).toHaveBeenCalled()
    unmount()

    const onSelect = vi.fn()
    renderKit(<Editor version={published} onSelect={onSelect} onNewDraft={onNewDraft} />)
    expect(await screen.findByText('Changes are being made in version 5.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New draft' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open version 5' }))
    expect(onSelect).toHaveBeenCalledWith(5)
  })

  it('a concurrent change reloads the version, drops the edits and says so', async () => {
    const onReset = vi.fn()
    const onChanged = vi.fn()
    const user = userEvent.setup()
    renderKit(
      <Editor
        version={draft}
        onSave={() => Promise.reject(problem(412))}
        onSubmit={vi.fn()}
        onReset={onReset}
        onChanged={onChanged}
      />,
    )
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Someone else changed this version. It has been reloaded with their changes.',
    )
    expect(onReset).toHaveBeenCalled()
    expect(onChanged).toHaveBeenCalled()
  })

  it('with conflict="keep", a concurrent change keeps the edits and offers the page’s actions (the builder, E07 T7)', async () => {
    const onReset = vi.fn()
    const onChanged = vi.fn()
    const user = userEvent.setup()
    renderKit(
      <Editor
        version={draft}
        dirty
        conflict="keep"
        conflictActions={<button type="button">Copy my changes</button>}
        onSave={() => Promise.reject(problem(412))}
        onSubmit={vi.fn()}
        onReset={onReset}
        onChanged={onChanged}
      />,
    )
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Someone else changed this version meanwhile. Your changes are still here.')
    expect(within(alert).getByRole('button', { name: 'Copy my changes' })).toBeInTheDocument()
    expect(onReset).not.toHaveBeenCalled()
    expect(onChanged).toHaveBeenCalled()
  })

  it('field problems are listed with their labels; a cancelled step-up says nothing', async () => {
    const user = userEvent.setup()
    const onSave = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(
        problem(422, { errors: [{ field: 'code', message: 'Up to 10 capital letters or digits.' }] }),
      )
      .mockRejectedValueOnce(problem(401, { type: PROBLEM.stepUpRequired }))
    renderKit(
      <Editor
        version={draft}
        onSave={onSave}
        onSubmit={vi.fn()}
        fieldLabel={(field) => (field === 'code' ? 'Code' : undefined)}
      />,
    )
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Fix these before saving:')).toBeInTheDocument()
    expect(screen.getByText('Code: Up to 10 capital letters or digits.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(2)
    })
    expect(screen.queryByText('Not done')).not.toBeInTheDocument()
  })
})
