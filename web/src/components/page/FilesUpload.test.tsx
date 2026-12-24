import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoA11yViolations, renderWithProviders } from '@/test/render'
import { server } from '@/test/msw'
import type { Placed, Uploaded } from './file-queue'
import { FilesUpload } from './FilesUpload'

const names = (request: Request) =>
  decodeURIComponent(/filename\*=UTF-8''(.*)$/.exec(request.headers.get('Content-Disposition') ?? '')?.[1] ?? '')

function show(props: {
  room?: number
  onUploaded?: (u: Uploaded) => Placed | Promise<Placed>
  onBusy?: (busy: boolean) => void
}) {
  const onUploaded = props.onUploaded ?? (() => undefined)
  return renderWithProviders(
    <FilesUpload
      label="Add attachments"
      hint="PDF, 1 MB each."
      purpose="memo.attachment"
      owner="m1"
      accept=".pdf"
      maxBytes={1024 * 1024}
      room={props.room ?? 50}
      onUploaded={onUploaded}
      {...(props.onBusy ? { onBusy: props.onBusy } : {})}
    />,
  )
}

describe('several files at once (update 27)', () => {
  it('adds the good files, names the bad ones, and lets a lost one be tried again', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const keys: Record<string, (string | null)[]> = {}
    let lost = true
    server.use(
      http.post('*/api/v1/files', ({ request }) => {
        const name = names(request)
        ;(keys[name] ??= []).push(request.headers.get('Idempotency-Key'))
        if (name === 'virus.pdf')
          return HttpResponse.json(
            { type: 'about:blank', title: 'Refused', status: 422, detail: 'A virus was found.' },
            { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
          )
        if (name === 'lost.pdf' && lost) {
          lost = false
          return HttpResponse.error()
        }
        return HttpResponse.json({ fileId: name, versionId: 'v', name }, { status: 201 })
      }),
    )
    const added: string[] = []
    const busy = vi.fn()
    const { container } = show({
      onUploaded: (u) => {
        added.push(u.fileId)
        return undefined
      },
      onBusy: busy,
    })

    const pdf = (name: string) => new File(['%PDF-1.7'], name, { type: 'application/pdf' })
    const input = screen.getByLabelText('Add attachments')
    expect(input).toHaveAttribute('multiple')
    await user.upload(input, [
      pdf('one.pdf'),
      pdf('virus.pdf'),
      new File(['x'], 'tool.exe'),
      pdf('lost.pdf'),
      pdf('two.pdf'),
    ])

    await waitFor(() => {
      expect(added.toSorted()).toEqual(['one.pdf', 'two.pdf'])
    })
    const list = screen.getByRole('list', { name: 'Files being added' })
    await waitFor(() => {
      expect(within(list).getAllByRole('alert')).toHaveLength(3)
    })
    const lines = within(list).getAllByRole('listitem')
    expect(lines.map((l) => l.textContent)).toEqual([
      'virus.pdfNot added. A virus was found.',
      'tool.exeNot added. This type of file is not taken here.',
      'lost.pdfNot added. It did not get through.Try again',
    ])
    expect(screen.getByRole('status')).toHaveTextContent('2 of 5 added')
    expect(busy).toHaveBeenCalledWith(true)
    expect(busy).toHaveBeenLastCalledWith(false)
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: 'Try lost.pdf again' }))
    await waitFor(() => {
      expect(added).toContain('lost.pdf')
    })
    expect(keys['lost.pdf']).toHaveLength(2)
    expect(new Set(keys['lost.pdf']).size).toBe(1)
    expect(keys['tool.exe']).toBeUndefined()

    await user.click(screen.getByRole('button', { name: 'Take virus.pdf off this list' }))
    await user.click(screen.getByRole('button', { name: 'Take tool.exe off this list' }))
    expect(screen.queryByRole('list', { name: 'Files being added' })).not.toBeInTheDocument()
  })

  it('takes only as many as there is room for, and says when the page cannot use one', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('*/api/v1/files', ({ request }) =>
        HttpResponse.json({ fileId: names(request), versionId: 'v' }, { status: 201 }),
      ),
    )
    show({ room: 1, onUploaded: () => ({ refused: 'The agenda is closed.' }) })
    const pdf = (name: string) => new File(['%PDF-1.7'], name, { type: 'application/pdf' })
    await user.upload(screen.getByLabelText('Add attachments'), [pdf('one.pdf'), pdf('two.pdf')])
    expect(await screen.findByText('Not added. The limit is reached.')).toBeInTheDocument()
    expect(await screen.findByText('Not added. The agenda is closed.')).toBeInTheDocument()
  })
})
