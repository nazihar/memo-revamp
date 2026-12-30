import { defineMessages, type NoMessageValues } from 'react-intl'

/** Words about connected phones and tablets, on My security and on an administrator's page of a person (ADR-0089). */
export const dm = defineMessages<{
  connect: NoMessageValues
  connectHow: NoMessageValues
  connectSafe: NoMessageValues
  qrAlt: NoMessageValues
  mine: NoMessageValues
  mineLead: NoMessageValues
  theirs: NoMessageValues
  none: NoMessageValues
  device: NoMessageValues
  connected: NoMessageValues
  lastUsed: NoMessageValues
  lastUsedLine: { when: string }
  actions: NoMessageValues
  remove: NoMessageValues
  removeNamed: { device: string }
  removeTitle: { device: string }
  removeLead: NoMessageValues
  removeLeadTheirs: NoMessageValues
  cancel: NoMessageValues
  removed: NoMessageValues
  alreadyRemoved: NoMessageValues
  failed: NoMessageValues
}>({
  connect: { id: 'appDevices.connect', defaultMessage: 'Connect a phone or tablet' },
  connectHow: {
    id: 'appDevices.connect.how',
    defaultMessage: 'Open Memo & Meetings on your phone and choose “Scan the code”.',
  },
  connectSafe: {
    id: 'appDevices.connect.safe',
    defaultMessage: 'The code only tells the app your organisation’s address. You still sign in on the phone.',
  },
  qrAlt: { id: 'appDevices.connect.qrAlt', defaultMessage: 'Code to scan with the app on your phone' },
  mine: { id: 'appDevices.mine', defaultMessage: 'Your phones and tablets' },
  mineLead: { id: 'appDevices.mine.lead', defaultMessage: 'Remove any you have lost or no longer use.' },
  theirs: { id: 'appDevices.theirs', defaultMessage: 'Phones and tablets' },
  none: { id: 'appDevices.none', defaultMessage: 'No phones or tablets connected.' },
  device: { id: 'appDevices.device', defaultMessage: 'Device' },
  connected: { id: 'appDevices.connected', defaultMessage: 'Connected' },
  lastUsed: { id: 'appDevices.lastUsed', defaultMessage: 'Last used' },
  lastUsedLine: { id: 'appDevices.lastUsedLine', defaultMessage: 'Last used {when}' },
  actions: { id: 'appDevices.actions', defaultMessage: 'Actions' },
  remove: { id: 'appDevices.remove', defaultMessage: 'Remove' },
  removeNamed: { id: 'appDevices.remove.named', defaultMessage: 'Remove {device}' },
  removeTitle: { id: 'appDevices.remove.title', defaultMessage: 'Remove {device}?' },
  removeLead: {
    id: 'appDevices.remove.lead',
    defaultMessage: 'It is signed out at once, and memos saved on it are erased the next time it connects.',
  },
  removeLeadTheirs: {
    id: 'appDevices.remove.leadTheirs',
    defaultMessage:
      'It is signed out at once, and memos saved on it are erased the next time it connects. The person can connect it again.',
  },
  cancel: { id: 'appDevices.cancel', defaultMessage: 'Cancel' },
  removed: { id: 'appDevices.removed', defaultMessage: 'The device was removed.' },
  alreadyRemoved: { id: 'appDevices.alreadyRemoved', defaultMessage: 'That device was already removed.' },
  failed: { id: 'appDevices.failed', defaultMessage: 'That did not work. Try again.' },
})
