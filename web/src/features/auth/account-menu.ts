import { defineMessages, type NoMessageValues } from 'react-intl'
import type { TermValues } from '@/features/terms/terms'

export const accountMessages = defineMessages<{
  trigger: { name: string }
  security: NoMessageValues
  notifications: NoMessageValues
  forums: TermValues
  meetings: NoMessageValues
  signOut: NoMessageValues
  signIn: NoMessageValues
}>({
  trigger: { id: 'account.trigger', defaultMessage: 'Account menu, {name}' },
  security: { id: 'account.security', defaultMessage: 'My security' },
  notifications: { id: 'account.notifications', defaultMessage: 'Notification settings' },
  forums: { id: 'nav.myForums', defaultMessage: 'My {forums}' },
  meetings: { id: 'nav.myMeetings', defaultMessage: 'My meetings' },
  signOut: { id: 'account.signOut', defaultMessage: 'Sign out' },
  signIn: { id: 'account.signIn', defaultMessage: 'Sign in' },
})

/**
 * The account menu's trigger (redesign E03 T4, Rules §5): the avatar, with the name and email from 1024 px; the avatar
 * alone below, 44 px on touch screens.
 */
export const ACCOUNT_TRIGGER_CLASS = 'gap-2 px-0.5 max-lg:w-8 lg:max-w-60 lg:pe-1.5'

/** Up to two initials of [name] (its first and last words), as the avatar shows them. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = (word: string | undefined) => (word ? (Array.from(word)[0] ?? '') : '')
  const initials = words.length > 1 ? first(words[0]) + first(words.at(-1)) : first(words[0])
  return initials.toLocaleUpperCase()
}
