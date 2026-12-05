import { describe, expect, it } from 'vitest'

import ar from './messages/ar.json'
import en from './messages/en.json'

// ADR-0051: what users read says "authenticated approval", never "digital signature" or "e-signature". The backend's
// ApprovalWordingTest checks the same words in these catalogues and its own; this twin keeps the check in the web job,
// which is the job a web-only pull request runs (ci/changes.sh).
const forbidden = [/digital\s+signature/i, /e-?signature/i, /توقيع\s+(رقمي|إلكتروني)/]

describe('approval wording (ADR-0051)', () => {
  it.each([
    ['en', en],
    ['ar', ar],
  ])('no %s message calls an approval a digital signature', (_, catalogue: Record<string, string>) => {
    const offenders = Object.entries(catalogue).filter(([, text]) => forbidden.some((word) => word.test(text)))
    expect(offenders).toEqual([])
  })
})
