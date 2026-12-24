import { describe, expect, it, vi } from 'vitest'
import type { UploadAnswer } from '@/api/upload'
import { accepted, FileQueue, PARALLEL, type QueueHandlers } from './file-queue'

const LIMITS = { accept: '.pdf,.docx,image/*', maxBytes: 100, room: 50 }
const ok = (id: string): UploadAnswer => ({ ok: true, status: 201, body: { fileId: id, versionId: `${id}-v` } })
const file = (name: string, size = 10) => new File(['x'.repeat(size)], name)

/** A sender whose answers the test gives, one by one. */
function sender() {
  const sent: { name: string; key: string; answer: (a: UploadAnswer) => void; fail: () => void }[] = []
  const send: QueueHandlers['send'] = (f, key) =>
    new Promise((resolve, reject) => {
      sent.push({
        name: f.name,
        key,
        answer: resolve,
        fail: () => {
          reject(new Error('offline'))
        },
      })
    })
  return { sent, send }
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0))
const states = (q: FileQueue) => q.getSnapshot().files.map((f) => `${f.file.name}:${f.state.kind}`)

describe('several files at once (update 27)', () => {
  it('sends a few at a time and starts the next as one ends', async () => {
    const { sent, send } = sender()
    const place = vi.fn()
    const queue = new FileQueue({ send, place })
    queue.add(
      ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'].map((n) => file(n)),
      LIMITS,
    )
    expect(sent.map((s) => s.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf'])
    expect(PARALLEL).toBe(3)
    sent[1]!.answer(ok('b'))
    await settled()
    expect(place).toHaveBeenCalledTimes(1)
    expect(sent.map((s) => s.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'])
    expect(states(queue)).toEqual(['a.pdf:sending', 'c.pdf:sending', 'd.pdf:sending'])
    ;[0, 2, 3].forEach((i) => {
      sent[i]!.answer(ok(String(i)))
    })
    await settled()
    expect(queue.getSnapshot()).toMatchObject({ files: [], added: 4, chosen: 4, active: 0 })
  })

  it('names what cannot be sent before sending anything, and sends the rest', async () => {
    const { sent, send } = sender()
    const queue = new FileQueue({ send, place: () => undefined })
    queue.add([file('big.pdf', 101), file('run.exe'), file('none.pdf', 0), file('one.pdf'), file('two.pdf')], {
      ...LIMITS,
      room: 1,
    })
    expect(sent.map((s) => s.name)).toEqual(['one.pdf'])
    expect(queue.getSnapshot().files.map((f) => (f.state.kind === 'refused' ? f.state.local : f.state.kind))).toEqual([
      'tooLarge',
      'wrongType',
      'empty',
      'sending',
      'noRoom',
    ])
    sent[0]!.answer(ok('one'))
    await settled()
    expect(queue.getSnapshot()).toMatchObject({ added: 1, chosen: 5, active: 0 })
    // The next choice clears the old refusals and counts afresh.
    queue.add([file('three.pdf')], LIMITS)
    expect(states(queue)).toEqual(['three.pdf:sending'])
    expect(queue.getSnapshot()).toMatchObject({ added: 0, chosen: 1 })
  })

  it('keeps a refused file with its reason while the others go on', async () => {
    const { sent, send } = sender()
    const queue = new FileQueue({ send, place: () => undefined })
    queue.add([file('bad.pdf'), file('good.pdf')], LIMITS)
    sent[0]!.answer({ ok: false, status: 422, body: { type: 'x', title: 'Refused', status: 422, detail: 'A virus.' } })
    sent[1]!.answer(ok('good'))
    await settled()
    expect(queue.getSnapshot().files.map((f) => f.state)).toEqual([{ kind: 'refused', reason: 'A virus.' }])
    queue.dismiss(queue.getSnapshot().files[0]!.key)
    expect(queue.getSnapshot().files).toEqual([])
  })

  it('sends a file that did not get through again with the same key, only when asked', async () => {
    const { sent, send } = sender()
    const queue = new FileQueue({ send, place: () => undefined })
    queue.add([file('a.pdf')], LIMITS)
    sent[0]!.fail()
    await settled()
    expect(states(queue)).toEqual(['a.pdf:failed'])
    expect(sent).toHaveLength(1)
    queue.retry(queue.getSnapshot().files[0]!.key)
    expect(sent).toHaveLength(2)
    expect(sent[1]!.key).toBe(sent[0]!.key)
    sent[1]!.answer(ok('a'))
    await settled()
    expect(queue.getSnapshot().files).toEqual([])
  })

  it('puts files in the list one after the other, and tries only that again when it failed', async () => {
    const { sent, send } = sender()
    let running = 0
    let most = 0
    let fail = true
    const place = vi.fn(async () => {
      running += 1
      most = Math.max(most, running)
      await settled()
      running -= 1
      if (fail) {
        fail = false
        throw new Error('offline')
      }
      return undefined
    })
    const queue = new FileQueue({ send, place })
    queue.add([file('a.pdf'), file('b.pdf')], LIMITS)
    sent[0]!.answer(ok('a'))
    sent[1]!.answer(ok('b'))
    await vi.waitFor(() => {
      expect(states(queue)).toEqual(['a.pdf:failed'])
    })
    expect(most).toBe(1)
    queue.retry(queue.getSnapshot().files[0]!.key)
    await vi.waitFor(() => {
      expect(queue.getSnapshot().files).toEqual([])
    })
    expect(sent).toHaveLength(2)
    expect(place).toHaveBeenCalledTimes(3)
  })

  it('waits as long as the upload limit asks, then goes on by itself', async () => {
    const { sent, send } = sender()
    let go: () => void = () => undefined
    const wait = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          go = resolve
        }),
    )
    const queue = new FileQueue({ send, place: () => undefined, wait })
    queue.add([file('a.pdf')], LIMITS)
    sent[0]!.answer({ ok: false, status: 429, body: undefined, retryAfter: 7 })
    await settled()
    expect(states(queue)).toEqual(['a.pdf:waiting'])
    expect(wait).toHaveBeenCalledWith(7000)
    expect(sent).toHaveLength(1)
    go()
    await settled()
    expect(sent).toHaveLength(2)
  })

  it('starts nothing more once stopped, and finishes what is on its way', async () => {
    const { sent, send } = sender()
    const place = vi.fn()
    const queue = new FileQueue({ send, place })
    queue.add(
      ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'].map((n) => file(n)),
      LIMITS,
    )
    queue.stop()
    sent[0]!.answer(ok('a'))
    await settled()
    expect(sent).toHaveLength(3)
    expect(place).toHaveBeenCalledTimes(1)
  })

  it('takes what the file input would offer', () => {
    expect(accepted({ name: 'A.PDF', type: '' }, '.pdf')).toBe(true)
    expect(accepted({ name: 'photo', type: 'image/png' }, 'image/*')).toBe(true)
    expect(accepted({ name: 'photo', type: 'image/png' }, 'image/png')).toBe(true)
    expect(accepted({ name: 'a.exe', type: 'application/x-msdownload' }, '.pdf,image/*')).toBe(false)
  })
})
