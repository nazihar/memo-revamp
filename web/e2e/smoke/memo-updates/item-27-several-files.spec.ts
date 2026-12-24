import { moreOptionsRow, openDraftNotes } from '../../draft'
import { expect, test } from '../../fixtures'
import { newDraft, pdfFile } from '../../memo-updates'

/**
 * Several files at once (item 27): picked together or dropped together, each with its own progress and refusal, on a
 * memo's attachments and on a note. Agenda papers are in `meeting-agenda.spec`, action evidence in `action-items.spec`.
 */
test.describe('as the initiator', () => {
  test.use({ role: 'user' })

  test('attaches several files picked together, and more dropped together, to a draft and to a note', async ({
    app,
    page,
  }) => {
    test.setTimeout(120_000)
    await newDraft(page, `E2E several files ${String(Date.now())}`)
    const dialog = await moreOptionsRow(page, 'Add file', 'Attachments')
    const attachments = dialog.getByRole('region', { name: 'Attachments' })

    // Three picked together; the one of a kind that is not taken is refused by name, and the others are added.
    await attachments
      .getByLabel('Add attachments')
      .setInputFiles([
        pdfFile('quotation.pdf'),
        { name: 'setup.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ not a program') },
        pdfFile('floor-plan.pdf'),
      ])
    const row = (name: string) => attachments.getByRole('listitem').filter({ hasText: name })
    await expect(attachments.getByRole('button', { name: 'Preview quotation.pdf' })).toBeVisible()
    await expect(attachments.getByRole('button', { name: 'Preview floor-plan.pdf' })).toBeVisible()
    await expect(attachments.getByText(/setup\.exe/).first()).toBeVisible()
    await expect(attachments.getByRole('button', { name: 'Preview setup.exe' })).toHaveCount(0)
    await app.checkA11y()

    // Two dropped together on the drop area.
    const files = await page.evaluateHandle(
      (dropped) => {
        const transfer = new DataTransfer()
        for (const f of dropped) {
          transfer.items.add(new File([Uint8Array.from(f.bytes)], f.name, { type: 'application/pdf' }))
        }
        return transfer
      },
      [pdfFile('minutes.pdf'), pdfFile('budget.pdf')].map((f) => ({ name: f.name, bytes: [...f.buffer] })),
    )
    const drop = attachments.getByLabel('Add attachments')
    await drop.dispatchEvent('dragover', { dataTransfer: files })
    await drop.dispatchEvent('drop', { dataTransfer: files })
    await expect(attachments.getByRole('button', { name: 'Preview minutes.pdf' })).toBeVisible()
    await expect(attachments.getByRole('button', { name: 'Preview budget.pdf' })).toBeVisible()
    await expect(row('floor-plan.pdf')).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    await app.checkA11y()
    await page.setViewportSize({ width: 1280, height: 800 })
    await dialog.getByRole('button', { name: 'Close' }).last().click()
    await expect(dialog).toBeHidden()

    // A note with two files.
    const notes = await openDraftNotes(page)
    await notes.getByRole('button', { name: 'Write a note' }).click()
    const writing = page.getByRole('dialog', { name: 'Write a note' })
    await writing.getByRole('textbox', { name: 'Note' }).click()
    await page.keyboard.type('Both plans, for the branch.')
    await writing.locator('input[type=file]').setInputFiles([pdfFile('plan-a.pdf'), pdfFile('plan-b.pdf')])
    // Their names show while they are uploaded; attached, each can be removed.
    await expect(writing.getByRole('button', { name: 'Remove plan-a.pdf', exact: true })).toBeVisible()
    await expect(writing.getByRole('button', { name: 'Remove plan-b.pdf', exact: true })).toBeVisible()
    await writing.getByRole('button', { name: 'Post note' }).click()
    await expect(writing).toBeHidden()
    const sheet = page.getByRole('region', { name: /^Round 1/ })
    await expect(sheet.getByText('plan-a.pdf').first()).toBeVisible()
    await expect(sheet.getByText('plan-b.pdf').first()).toBeVisible()
  })
})
