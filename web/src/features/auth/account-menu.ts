import { defineMessages, type NoMessageValues } from 'react-intl'

export const accountMessages = defineMessages<{
  trigger: { name: string }
  security: NoMessageValues
  notifications: NoMessageValues
  signOut: NoMessageValues
  signIn: NoMessageValues
}>({
  trigger: { id: 'account.trigger', defaultMessage: 'Account menu, {name}' },
  security: { id: 'account.security', defaultMessage: 'My security' },
  notifications: { id: 'account.notifications', defaultMessage: 'Notification settings' },
  signOut: { id: 'account.signOut', defaultMessage: 'Sign out' },
  signIn: { id: 'account.signIn', defaultMessage: 'Sign in' },
})

/**
 * The account menu's trigger (redesign E03 T4, Rules §5): the avatar, with the name and email from 1024 px; the avatar
 * alone below, 44 px on touch screens.
 */
export const ACCOUNT_TRIGGER_CLASS = 'gap-2 px-0.5 max-lg:w-8 lg:max-w-60 lg:pe-1.5'

export { initialsOf } from '@/components/ui/initials'
