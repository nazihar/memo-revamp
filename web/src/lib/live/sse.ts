/** One server-sent event: its name (`message` when the server gave none) and its data lines joined. */
export interface SseEvent {
  event: string
  data: string
}

/**
 * Reads a `text/event-stream` body as the HTML standard's event-stream parser does (§9.2.6): lines end with CRLF, LF or
 * CR; a line starting with ":" is a comment (the server's padding); `event:` names the event, `data:` lines join with
 * LF; an empty line dispatches it; an event with no `data:` line is dropped, as a browser drops it. `id:` and `retry:`
 * are not used: the live client keeps no replay position and chooses its own retry.
 */
export class SseParser {
  private buffer = ''
  private event = ''
  private data: string[] = []
  private sawCr = false

  /** Feeds the next decoded [chunk]; returns the events it completed. */
  push(chunk: string): SseEvent[] {
    const events: SseEvent[] = []
    let text = chunk
    // A CR at the end of the previous chunk ended its line; an LF starting this one belongs to it.
    if (this.sawCr && text.startsWith('\n')) text = text.slice(1)
    this.sawCr = false
    this.buffer += text
    let start = 0
    for (let i = 0; i < this.buffer.length; i++) {
      const c = this.buffer[i]
      if (c !== '\n' && c !== '\r') continue
      this.line(this.buffer.slice(start, i), events)
      if (c === '\r') {
        if (i + 1 === this.buffer.length) this.sawCr = true
        else if (this.buffer[i + 1] === '\n') i++
      }
      start = i + 1
    }
    this.buffer = this.buffer.slice(start)
    return events
  }

  private line(line: string, events: SseEvent[]) {
    if (line === '') {
      if (this.data.length) events.push({ event: this.event || 'message', data: this.data.join('\n') })
      this.event = ''
      this.data = []
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon < 0 ? line : line.slice(0, colon)
    let value = colon < 0 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') this.event = value
    else if (field === 'data') this.data.push(value)
  }
}
