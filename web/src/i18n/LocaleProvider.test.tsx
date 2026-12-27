import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { partsForPath } from './catalogue-parts'
import { CatalogueGate } from './CatalogueGate'
import { LocaleProvider, useLocale } from './LocaleProvider'
import { loadMessages } from './locales'

// The real loader, watched: a test makes a part fail to load (redesign E06 T1).
vi.mock('./locales', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./locales')>()
  return { ...actual, loadMessages: vi.fn(actual.loadMessages) }
})
const { loadMessages: realLoad } = await vi.importActual<typeof import('./locales')>('./locales')

const messages = defineMessages({
  navigation: { id: 'shell.navigation', defaultMessage: 'Main navigation' },
  signIn: { id: 'login.title', defaultMessage: 'Sign in' },
})

/** A sign-in screen's title (the signIn part) under the frame's main navigation word (core). */
function SignInCard() {
  const intl = useIntl()
  return (
    <p data-testid="card">
      {intl.formatMessage(messages.navigation)} · {intl.formatMessage(messages.signIn)}
    </p>
  )
}

/** A page with something the reader chose (a count) and a way to change the language. */
function Page() {
  const intl = useIntl()
  const { setLocale } = useLocale()
  const [count, setCount] = useState(0)
  return (
    <>
      <p data-testid="page">
        {intl.formatMessage(messages.navigation)} · {count}
      </p>
      <button
        type="button"
        onClick={() => {
          setCount((c) => c + 1)
        }}
      >
        More
      </button>
      <button
        type="button"
        onClick={() => {
          setLocale('ar')
        }}
      >
        Arabic
      </button>
    </>
  )
}

describe('LocaleProvider', () => {
  it('keeps the page (and what the reader chose on it) while another language loads, then shows it translated', async () => {
    const user = userEvent.setup()
    render(
      <LocaleProvider locale="en">
        <CatalogueGate parts={[]}>
          <Page />
        </CatalogueGate>
      </LocaleProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'More' }))
    const page = screen.getByTestId('page')
    expect(page).toHaveTextContent('Main navigation · 1')

    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Arabic' }))
    })
    // Still the same page, in English until the Arabic catalogue is there: no loading state in between.
    expect(page).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(page).toHaveTextContent('التنقل الرئيسي · 1')
    })
    expect(page).toBeInTheDocument()
    // `<html lang dir>` follow in an effect after the translated page is drawn.
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('lang', 'ar')
    })
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  })
})

describe('catalogue parts (redesign E06 T1)', () => {
  afterEach(() => {
    vi.mocked(loadMessages).mockImplementation(realLoad)
    vi.mocked(loadMessages).mockClear()
  })

  it('gives each E06 page its parts; sign-in and organisation words have left core', () => {
    expect(partsForPath('/login')).toEqual(['signIn'])
    expect(partsForPath('/login/enrol-mfa')).toEqual(['signIn'])
    expect(partsForPath('/reset-password')).toEqual(['signIn'])
    expect(partsForPath('/invitation')).toEqual(['signIn'])
    expect(partsForPath('/me/security')).toEqual(['mySecurity', 'listKit', 'signIn', 'autograph'])
    expect(partsForPath('/org')).toEqual(['listKit', 'org'])
    expect(partsForPath('/org/positions/p1')).toEqual(['listKit', 'org'])
    // The status page left the app for the operator console (ADR-0016 amendment 2026-12-12), its words with it.
    expect(partsForPath('/status')).toEqual([])
    expect(partsForPath('/platform/status')).toContain('platform')
    expect(partsForPath('/notifications')).toEqual(['notificationKinds', 'listKit'])
    expect(partsForPath('/me/notifications')).toEqual(['listKit', 'notificationSettings'])
    // Every page with a list loads the list kit's words (owner feedback 2026-12-19). No other page asks for these.
    expect(partsForPath('/')).toEqual(['meetings', 'meetingReplies', 'home', 'votesWaiting', 'roomsToReview'])
    expect(partsForPath('/memos/m1')).not.toContain('signIn')
    expect(partsForPath('/me/meetings')).toEqual([
      'meetings',
      'meetingReplies',
      'formalMeeting',
      'minutesToRead',
      'listKit',
      'votesWaiting',
    ])
    expect(partsForPath('/organisation')).toEqual([])
    // The gallery shows the recovery code list.
    expect(partsForPath('/patterns')).toContain('signIn')
  })

  it('in Arabic opens the sign-in card once core and signIn have loaded, both asked for at once', async () => {
    render(
      <LocaleProvider locale="ar">
        <CatalogueGate parts={partsForPath('/login')}>
          <SignInCard />
        </CatalogueGate>
      </LocaleProvider>,
    )
    expect(await screen.findByTestId('card')).toHaveTextContent('التنقل الرئيسي · تسجيل الدخول')
    const asked = vi.mocked(loadMessages).mock.calls.map(([, part]) => part)
    expect(new Set(asked)).toEqual(new Set(['core', 'signIn']))
  })

  it('asks again once for a part that failed to load, then shows it', async () => {
    let failures = 0
    vi.mocked(loadMessages).mockImplementation(async (locale, part) => {
      if (part === 'signIn' && failures++ === 0) throw new Error('chunk failed')
      return realLoad(locale, part)
    })
    render(
      <LocaleProvider locale="ar">
        <CatalogueGate parts={['signIn']}>
          <SignInCard />
        </CatalogueGate>
      </LocaleProvider>,
    )
    expect(await screen.findByTestId('card')).toHaveTextContent('التنقل الرئيسي · تسجيل الدخول')
    expect(failures).toBe(2)
  })

  it('falls back to English for a part that fails twice, so the card shows and nothing waits', async () => {
    const asked: string[] = []
    vi.mocked(loadMessages).mockImplementation(async (locale, part) => {
      asked.push(part)
      if (part === 'signIn') throw new Error('chunk failed')
      return realLoad(locale, part)
    })
    render(
      <LocaleProvider locale="ar">
        <CatalogueGate parts={['signIn']}>
          <SignInCard />
        </CatalogueGate>
      </LocaleProvider>,
    )
    // Core in Arabic, the failed part's words in English.
    expect(await screen.findByTestId('card')).toHaveTextContent('التنقل الرئيسي · Sign in')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    // Asked for twice in all, not again after.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(asked.filter((part) => part === 'signIn')).toHaveLength(2)
  })
})
