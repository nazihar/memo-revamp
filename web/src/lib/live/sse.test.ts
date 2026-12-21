import { describe, expect, it } from 'vitest'
import { SseParser } from './sse'

describe('SseParser', () => {
  it('reads the opening as the server writes it: padding, retry, hello', () => {
    const parser = new SseParser()
    const events = parser.push(
      `: ${' '.repeat(2048)}\n\nretry: 4000\n\nevent: hello\ndata: {"streamId":"s","topics":["user"]}\n\n`,
    )
    expect(events).toEqual([{ event: 'hello', data: '{"streamId":"s","topics":["user"]}' }])
  })

  it('joins events cut anywhere across chunks', () => {
    const text = 'event: heartbeat\ndata: {}\n\nevent: meeting.attendance\ndata: {"meetingId":"m"}\n\n'
    for (let cut = 0; cut <= text.length; cut++) {
      const parser = new SseParser()
      const events = [...parser.push(text.slice(0, cut)), ...parser.push(text.slice(cut))]
      expect(events.map((e) => e.event)).toEqual(['heartbeat', 'meeting.attendance'])
    }
  })

  it('takes CRLF and CR line ends, even a CRLF split between chunks', () => {
    const parser = new SseParser()
    expect(parser.push('event: a\r\ndata: 1\r')).toEqual([])
    expect(parser.push('\n\r\nevent: b\rdata: 2\r\r')).toEqual([
      { event: 'a', data: '1' },
      { event: 'b', data: '2' },
    ])
  })

  it('joins data lines, names an unnamed event message, and drops an event without data', () => {
    const parser = new SseParser()
    expect(parser.push('event: x\n\ndata: one\ndata:two\n\nid: 7\nevent\ndata\n\n')).toEqual([
      { event: 'message', data: 'one\ntwo' },
      { event: 'message', data: '' },
    ])
  })
})
