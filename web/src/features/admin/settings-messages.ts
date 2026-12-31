import { defineMessages } from 'react-intl'

/**
 * The Settings section's words (redesign E07 T10, design §4.8): Security, Branding, Language and terms, and Email's
 * new ones. Their ids start with `admin` or `mail`, in the `admin` catalogue part (`i18n/catalogue-parts.json`).
 */
export const sm = defineMessages({
  saved: { id: 'admin.saved', defaultMessage: 'Saved.' },
  save: { id: 'admin.save', defaultMessage: 'Save' },

  // Security.
  securityTitle: { id: 'admin.security.title', defaultMessage: 'Security' },
  securityLead: {
    id: 'admin.security.lead',
    defaultMessage: 'Changes apply to the next sign-in. Saving asks you to confirm it is you.',
  },
  securityBar: { id: 'admin.security.bar', defaultMessage: 'Save the security settings' },
  cardMfa: { id: 'admin.security.card.mfa', defaultMessage: 'Two-step sign-in' },
  cardSessions: { id: 'admin.security.card.sessions', defaultMessage: 'Sessions' },
  cardPasswords: { id: 'admin.security.card.passwords', defaultMessage: 'Passwords and lockout' },
  mfa: { id: 'admin.security.mfa', defaultMessage: 'Who must use two-step sign-in' },
  mfaAll: { id: 'admin.security.mfa.all', defaultMessage: 'Everyone' },
  mfaAdmins: { id: 'admin.security.mfa.admins', defaultMessage: 'Administrators only (administrators always need it)' },
  idleMinutes: { id: 'admin.security.idle', defaultMessage: 'Sign out after inactivity (minutes)' },
  absoluteHours: { id: 'admin.security.absolute', defaultMessage: 'Longest session (hours)' },
  stepUpMinutes: { id: 'admin.security.stepUp', defaultMessage: 'A confirmation lasts (minutes)' },
  passwordMinLength: { id: 'admin.security.password', defaultMessage: 'Shortest password (characters)' },
  throttleAfter: { id: 'admin.security.throttle', defaultMessage: 'Wrong passwords before each attempt has to wait' },
  lockAfter: { id: 'admin.security.lock', defaultMessage: 'Wrong passwords in a row that lock the account' },
  lockMinutes: { id: 'admin.security.lockMinutes', defaultMessage: 'Lock lasts (minutes)' },
  cardPhones: { id: 'admin.security.card.phones', defaultMessage: 'Phones and tablets' },
  biometricStepUp: {
    id: 'admin.security.biometric',
    defaultMessage: 'People can confirm a decision with Face ID or a fingerprint',
  },
  biometricHint: {
    id: 'admin.security.biometric.hint',
    defaultMessage: 'When this is off, they type their six-digit code instead.',
  },
  savedMemoDays: {
    id: 'admin.security.savedMemoDays',
    defaultMessage: 'Days an opened memo can be read without a connection (0: never)',
  },
  phoneNotifications: {
    id: 'admin.security.phoneNotifications',
    defaultMessage: 'Phones show a notification when something is new',
  },
  phoneNotificationsHint: {
    id: 'admin.security.phoneNotifications.hint',
    defaultMessage: 'It only says how many new items there are, never what they are about.',
  },
  phoneScreenshots: {
    id: 'admin.security.phoneScreenshots',
    defaultMessage: 'People can take screenshots of memos on an Android phone',
  },
  phoneScreenshotsHint: {
    id: 'admin.security.phoneScreenshots.hint',
    defaultMessage: 'An iPhone or iPad does not let an app forbid them.',
  },
  noticePhonesOn: {
    id: 'admin.security.notice.phonesOn',
    defaultMessage: 'Their phone tells them how many new items they have.',
  },
  noticePhonesOff: {
    id: 'admin.security.notice.phonesOff',
    defaultMessage: 'Their phone shows no notifications.',
  },
  noticeBiometricOn: {
    id: 'admin.security.notice.biometricOn',
    defaultMessage: 'On a phone, Face ID or a fingerprint is enough to confirm a decision.',
  },
  noticeBiometricOff: {
    id: 'admin.security.notice.biometricOff',
    defaultMessage: 'On a phone, people type their code to confirm a decision.',
  },
  lockAfterThrottle: {
    id: 'admin.security.lockAfterThrottle',
    defaultMessage: 'Must be more than the wrong passwords before each attempt has to wait.',
  },
  noticeTitle: { id: 'admin.security.notice.title', defaultMessage: 'What people will notice' },
  noticeMfaAll: {
    id: 'admin.security.notice.mfaAll',
    defaultMessage: 'Everyone sets up an authenticator app at their first sign-in.',
  },
  noticeMfaAdmins: {
    id: 'admin.security.notice.mfaAdmins',
    defaultMessage: 'Only administrators must use an authenticator app; others may.',
  },
  warnMfaAll: {
    id: 'admin.security.warn.mfaAll',
    defaultMessage:
      'Everyone who has not set up two-step sign-in will have to at their next sign-in. Saving asks you to confirm it is you.',
  },

  // Branding.
  brandingTitle: { id: 'admin.branding.title', defaultMessage: 'Branding' },
  brandingLead: {
    id: 'admin.branding.lead',
    defaultMessage:
      'Your logo appears on the sign-in page and in the top bar. Colours must stay readable for everyone.',
  },
  brandingBar: { id: 'admin.branding.bar', defaultMessage: 'Save the branding' },
  brandingNote: { id: 'admin.branding.note', defaultMessage: 'The logo and colours apply to everyone at once.' },
  brandingWarn: {
    id: 'admin.branding.warn',
    defaultMessage: 'A colour is too hard to read. Choose one that passes its three checks.',
  },
  logo: { id: 'admin.branding.logo', defaultMessage: 'Logo' },
  logoLead: {
    id: 'admin.branding.logo.lead',
    defaultMessage: 'Your logo appears on the sign-in page and in the top bar.',
  },
  logoUpload: { id: 'admin.branding.logo.upload', defaultMessage: 'Upload a logo' },
  logoHint: {
    id: 'admin.branding.logo.hint',
    defaultMessage: 'PNG, JPEG or WebP, up to 512 KB. Shown at most 160 × 40.',
  },
  logoNone: { id: 'admin.branding.logo.none', defaultMessage: 'No logo yet.' },
  logoNew: { id: 'admin.branding.logo.new', defaultMessage: 'A new logo is ready. It shows here once you save.' },
  logoRemove: { id: 'admin.branding.logo.remove', defaultMessage: 'Remove logo' },
  logoOnLight: { id: 'admin.branding.logo.onLight', defaultMessage: 'Your logo on the light theme' },
  logoOnDark: { id: 'admin.branding.logo.onDark', defaultMessage: 'Your logo on the dark theme' },
  colours: { id: 'admin.branding.colours', defaultMessage: 'Colours' },
  coloursLead: {
    id: 'admin.branding.colours.lead',
    defaultMessage: 'Colours must stay readable for everyone. They mark links, buttons and the logo tile.',
  },
  colourLight: { id: 'admin.branding.light', defaultMessage: 'Colour, light theme' },
  colourDark: { id: 'admin.branding.dark', defaultMessage: 'Colour, dark theme' },
  colourHint: { id: 'admin.branding.colour.hint', defaultMessage: 'As #rrggbb. Leave empty for the default.' },
  colourFormat: {
    id: 'admin.branding.colour.format',
    defaultMessage: '# and six digits or letters from a to f, such as #1f4e8c.',
  },
  colourLowLight: {
    id: 'admin.branding.colour.lowLight',
    defaultMessage: 'Too little contrast. A darker colour is needed.',
  },
  colourLowDark: {
    id: 'admin.branding.colour.lowDark',
    defaultMessage: 'Too little contrast. A lighter colour is needed.',
  },
  contrastOk: { id: 'admin.branding.contrast.ok', defaultMessage: 'Readable' },
  contrastLow: { id: 'admin.branding.contrast.low', defaultMessage: 'Too little contrast' },
  contrastButton: { id: 'admin.branding.contrast.button', defaultMessage: 'Text on the colour' },
  contrastPage: { id: 'admin.branding.contrast.page', defaultMessage: 'Links on the page' },
  contrastPanel: { id: 'admin.branding.contrast.panel', defaultMessage: 'On the sidebar and panels' },
  preview: { id: 'admin.branding.preview', defaultMessage: 'Preview' },
  previewLight: { id: 'admin.branding.preview.light', defaultMessage: 'Light theme' },
  previewDark: { id: 'admin.branding.preview.dark', defaultMessage: 'Dark theme' },
  previewSignIn: { id: 'admin.branding.preview.signIn', defaultMessage: 'Sign in' },
  previewForgot: { id: 'admin.branding.preview.forgot', defaultMessage: 'Forgot your password?' },

  // Language and terms.
  languageTitle: { id: 'admin.language.title', defaultMessage: 'Language and terms' },
  languageLead: {
    id: 'admin.language.lead',
    defaultMessage: 'The defaults for new people, and the words your organisation uses for some things.',
  },
  defaultsTitle: { id: 'admin.language.defaults', defaultMessage: 'Defaults' },
  defaultsLead: {
    id: 'admin.language.defaults.lead',
    defaultMessage: 'For people who join from now on. Everyone can change their own language and time zone.',
  },
  defaultsBar: { id: 'admin.language.defaults.bar', defaultMessage: 'Save the defaults' },
  defaultsNote: {
    id: 'admin.language.defaults.note',
    defaultMessage: 'New people get these defaults; everyone can change their own language.',
  },
  defaultLanguage: { id: 'admin.language.default', defaultMessage: 'Default language' },
  timeZone: { id: 'admin.language.timeZone', defaultMessage: 'Time zone' },
  searchTimeZones: { id: 'admin.language.timeZone.search', defaultMessage: 'Search time zones' },
  noTimeZones: { id: 'admin.language.timeZone.none', defaultMessage: 'No time zones found.' },
  termsTitle: { id: 'admin.terms.title', defaultMessage: 'Your terms' },
  termsLead: {
    id: 'admin.terms.lead',
    defaultMessage: 'Write the words as they appear in a sentence. Empty rows use the standard words.',
  },
  termsBar: { id: 'admin.terms.bar', defaultMessage: 'Save your terms' },
  termsNote: {
    id: 'admin.terms.note',
    defaultMessage: 'The words change across the app for everyone who uses this language.',
  },
  termsLanguage: { id: 'admin.terms.language', defaultMessage: 'Language' },
  termsCaption: { id: 'admin.terms.caption', defaultMessage: 'Terms for the chosen language' },
  colTerm: { id: 'admin.terms.col.term', defaultMessage: 'Term' },
  colOne: { id: 'admin.terms.col.one', defaultMessage: 'One' },
  colOther: { id: 'admin.terms.col.other', defaultMessage: 'Several' },
  colGender: { id: 'admin.terms.col.gender', defaultMessage: 'Grammatical gender' },
  masculine: { id: 'admin.terms.masculine', defaultMessage: 'Masculine' },
  feminine: { id: 'admin.terms.feminine', defaultMessage: 'Feminine' },
  termUnit: { id: 'admin.terms.unit', defaultMessage: 'Unit (department, branch)' },
  termPosition: { id: 'admin.terms.position', defaultMessage: 'Position' },
  termMemo: { id: 'admin.terms.memo', defaultMessage: 'Memo' },
  termForum: { id: 'admin.terms.forum', defaultMessage: 'Committee (board, forum)' },
  saveTerms: { id: 'admin.terms.save', defaultMessage: 'Save terms' },
  leaveTermsTitle: { id: 'admin.terms.leave.title', defaultMessage: 'Switch language without saving?' },
  leaveTermsLead: { id: 'admin.terms.leave.lead', defaultMessage: 'Your changes to these terms will be lost.' },
  leaveTermsConfirm: { id: 'admin.terms.leave.confirm', defaultMessage: 'Discard changes' },
  leaveTermsCancel: { id: 'admin.terms.leave.cancel', defaultMessage: 'Keep editing' },

  // Email (design §4.8, D4).
  ownTitle: { id: 'mail.own.title', defaultMessage: 'Your own mail server' },
  ownLead: { id: 'mail.own.lead', defaultMessage: 'Email from the app comes from your domain.' },
  inUse: { id: 'mail.inUse', defaultMessage: 'In use' },
  platformTitle: { id: 'mail.platform.title', defaultMessage: 'The platform’s mail server' },
  serverLabel: { id: 'mail.summary.server', defaultMessage: 'Mail server' },
  encryptionLabel: { id: 'mail.summary.encryption', defaultMessage: 'Encryption' },
  senderLabel: { id: 'mail.summary.sender', defaultMessage: 'Sender' },
  userLabel: { id: 'mail.summary.user', defaultMessage: 'User name' },
  change: { id: 'mail.change', defaultMessage: 'Change' },
  useOwn: { id: 'mail.useOwn', defaultMessage: 'Use your own mail server' },
  changeTitle: { id: 'mail.dialog.change', defaultMessage: 'Change the mail server' },
  dialogLead: {
    id: 'mail.dialog.lead',
    defaultMessage:
      'Saving checks that the settings are complete and asks you to confirm it is you. Then send a test email to check that the server accepts them.',
  },
  platformConfirmTitle: { id: 'mail.platform.confirm.title', defaultMessage: 'Use the platform’s mail server?' },
  platformConfirmLead: {
    id: 'mail.platform.confirm.lead',
    defaultMessage:
      'Your organisation’s email goes through the platform’s server again. Your server’s settings are removed.',
  },
  tlsNone: { id: 'mail.tls.noneShort', defaultMessage: 'None' },
  mailConflict: {
    id: 'mail.conflict',
    defaultMessage:
      'Someone else changed the mail server meanwhile. Close this, then open it again to see their settings.',
  },
  keepMine: { id: 'mail.platform.confirm.keep', defaultMessage: 'Keep mine' },
  logTabs: { id: 'mail.log.tabs', defaultMessage: 'Show' },
  tabAll: { id: 'mail.log.tab.all', defaultMessage: 'All' },
  tabFailed: { id: 'mail.log.tab.failed', defaultMessage: 'Failed' },
  logEmptyLead: { id: 'mail.log.empty.lead', defaultMessage: 'Emails the app sends show here with their delivery.' },
  noFailed: { id: 'mail.log.noFailed', defaultMessage: 'No failed emails.' },
  logSearch: { id: 'mail.log.search', defaultMessage: 'Search emails' },
  logSearchPlaceholder: { id: 'mail.log.search.placeholder', defaultMessage: 'Search address…' },
  noAddress: { id: 'mail.log.noAddress', defaultMessage: 'No email matches.' },
  noAddressLead: { id: 'mail.log.noAddress.lead', defaultMessage: 'Try another part of the address.' },
  noFailedLead: { id: 'mail.log.noFailed.lead', defaultMessage: 'Every recent email was sent or is waiting to go.' },
})

/** Texts with values. */
export const smv = defineMessages<{
  contrast: { ratio: string; minimum: string }
  termCell: { term: string; column: string }
  minutes: { count: number }
  hours: { count: number }
  noticeSessions: { idle: string; longest: string }
  noticeStepUp: { duration: string }
  noticePassword: { count: number }
  noticeLockout: { throttle: number; lock: number; duration: string }
  languageName: { name: string; english: string }
  retries: { count: number }
}>({
  termCell: { id: 'admin.terms.cell', defaultMessage: '{term}: {column}' },
  contrast: { id: 'admin.branding.contrast', defaultMessage: '{ratio}:1 (at least {minimum}:1)' },
  minutes: { id: 'admin.security.minutes', defaultMessage: '{count, plural, one {# minute} other {# minutes}}' },
  hours: { id: 'admin.security.hours', defaultMessage: '{count, plural, one {# hour} other {# hours}}' },
  noticeSessions: {
    id: 'admin.security.notice.sessions',
    defaultMessage: 'People are signed out after {idle} without activity, and after {longest} at most.',
  },
  noticeStepUp: {
    id: 'admin.security.notice.stepUp',
    defaultMessage: 'Confirming it is you lasts {duration}; approving memos has its own, longer confirmation.',
  },
  noticePassword: {
    id: 'admin.security.notice.password',
    defaultMessage: 'Passwords have at least {count, plural, one {# character} other {# characters}}.',
  },
  noticeLockout: {
    id: 'admin.security.notice.lockout',
    defaultMessage:
      'After {throttle} wrong passwords, each new try has to wait; after {lock} in a row the account locks for {duration}.',
  },
  languageName: { id: 'admin.language.name', defaultMessage: '{name} ({english})' },
  retries: {
    id: 'mail.log.retries',
    defaultMessage: 'A failed email is tried again, up to {count} attempts in all.',
  },
})
