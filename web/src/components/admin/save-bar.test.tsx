// The Save bar of the admin kit (redesign E07 T10, design §3.6).
import { CSPProvider } from '@base-ui/react/csp-provider'
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PROBLEM } from '@/api/http'
import { required, useAppForm } from '@/components/ui/form'
import { ToastProvider } from '@/components/ui/toast'
import { StepUpContext } from '@/features/auth/step-up-context'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { SaveBarForm, type SaveBarFormProps } from './SaveBar'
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

const problem = (status: number, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error('Refused'), { type: 'about:blank', title: 'Refused', status, ...extra })

type Props = Partial<Omit<SaveBarFormProps<{ name: string }>, 'form' | 'children'>>

function Settings(props: Props) {
  const form = useAppForm({ defaultValues: { name: 'Bank of Example' } })
  return (
    <SaveBarForm
      form={form}
      label="Save the settings"
      note="Changes apply at once."
      onSave={() => Promise.resolve()}
      onReload={vi.fn()}
      {...props}
    >
      <form.AppField name="name" validators={{ onDynamic: required }}>
        {(field) => <field.TextField label="Name" required />}
      </form.AppField>
    </SaveBarForm>
  )
}

const bar = () => screen.queryByRole('region', { name: 'Save the settings' })

describe('save bar', () => {
  it('shows while the form has changes, with the note, Discard and Save; Discard puts the values back', async () => {
    const user = userEvent.setup()
    const { container } = renderKit(<Settings />)

    const name = await screen.findByLabelText(/Name/)
    expect(bar()).not.toBeInTheDocument()
    await user.type(name, ' Ltd')
    expect(bar()).toHaveTextContent('Unsaved changes. Changes apply at once.')
    // Sticky, except in a window under 30rem high (400 % zoom), where it would hide most of the page (E10 T2).
    expect(bar()).toHaveClass('sticky', '[@media(max-height:30rem)]:static')
    await expectNoA11yViolations(container)

    await user.click(within(bar()!).getByRole('button', { name: 'Discard changes' }))
    expect(name).toHaveValue('Bank of Example')
    expect(bar()).not.toBeInTheDocument()
  })

  it('shows the page’s warning in place of the note', async () => {
    const user = userEvent.setup()
    renderKit(<Settings warning="37 people will have to set up two-step sign-in." />)

    await user.type(await screen.findByLabelText(/Name/), 'x')
    expect(bar()).toHaveTextContent('Unsaved changes. 37 people will have to set up two-step sign-in.')
    expect(bar()).not.toHaveTextContent('Changes apply at once.')
  })

  it('checks the fields first: the error under the field, focus on it, nothing sent', async () => {
    const onSave = vi.fn(() => Promise.resolve())
    const user = userEvent.setup()
    renderKit(<Settings onSave={onSave} />)

    const name = await screen.findByLabelText(/Name/)
    await user.clear(name)
    await user.click(within(bar()!).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Required.')).toBeInTheDocument()
    await expectFocused(name)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('saves through step-up, says "Saved." and hides', async () => {
    const onSave = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(problem(401, { type: PROBLEM.stepUpRequired }))
      .mockResolvedValueOnce(undefined)
    const onSaved = vi.fn()
    const stepUp = vi.fn(() => Promise.resolve(true))
    const user = userEvent.setup()
    renderKit(<Settings stepUp onSave={onSave} onSaved={onSaved} />, stepUp)

    await user.type(await screen.findByLabelText(/Name/), ' Ltd')
    await user.click(within(bar()!).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    expect(stepUp).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledTimes(2)
    expect(onSaved).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(bar()).not.toBeInTheDocument()
    })
  })

  it('a cancelled step-up leaves the form as it was, with no alert', async () => {
    const onSave = vi.fn(() => Promise.reject(problem(401, { type: PROBLEM.stepUpRequired })))
    const user = userEvent.setup()
    renderKit(<Settings stepUp onSave={onSave} />, () => Promise.resolve(false))

    const name = await screen.findByLabelText(/Name/)
    await user.type(name, ' Ltd')
    await user.click(within(bar()!).getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1)
    })
    expect(name).toHaveValue('Bank of Example Ltd')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Not done')).not.toBeInTheDocument()
    expect(bar()).toHaveTextContent('Unsaved changes.')
  })

  it('a refusal: field errors under their fields, the rest as "Not done" in the bar', async () => {
    const onSave = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(
        problem(400, { errors: [{ field: 'name', code: 'TAKEN', message: 'Another organisation has this name.' }] }),
      )
      .mockRejectedValueOnce(problem(500))
    const user = userEvent.setup()
    renderKit(<Settings onSave={onSave} />)

    const name = await screen.findByLabelText(/Name/)
    await user.type(name, ' Ltd')
    await user.click(within(bar()!).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Another organisation has this name.')).toBeInTheDocument()
    await expectFocused(name)

    await user.click(within(bar()!).getByRole('button', { name: 'Save' }))
    expect(await within(bar()!).findByText('Not done')).toBeInTheDocument()
    expect(bar()).toHaveTextContent('That did not work. Try again.')
  })

  it('a concurrent change keeps the form, says so, and Reload asks for the saved version', async () => {
    const onReload = vi.fn()
    const user = userEvent.setup()
    renderKit(<Settings onSave={() => Promise.reject(problem(412))} onReload={onReload} />)

    const name = await screen.findByLabelText(/Name/)
    await user.type(name, ' Ltd')
    await user.click(within(bar()!).getByRole('button', { name: 'Save' }))
    expect(await within(bar()!).findByText(/Someone else changed these settings meanwhile/)).toBeInTheDocument()
    expect(name).toHaveValue('Bank of Example Ltd')
    await user.click(within(bar()!).getByRole('button', { name: 'Reload' }))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('tells the page when it has unsaved changes, and that it has none once it goes', async () => {
    const onDirtyChange = vi.fn()
    const user = userEvent.setup()
    const { unmount } = renderKit(<Settings guard={false} onDirtyChange={onDirtyChange} />)

    await user.type(await screen.findByLabelText(/Name/), 'x')
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    unmount()
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })
})
