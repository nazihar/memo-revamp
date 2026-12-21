import { defineMessages } from 'react-intl'

/**
 * Texts of digital signatures (Phase 5 E06 T5, design E06 §6, flows S1–S5): the Signatures card under the minutes record,
 * the sign dialog, the details sheet, naming a signer, cancelling, and an extract's line on the resolution page. The
 * `signatures` prefix is its own catalogue part, loaded on the `/meetings` and `/resolutions` pages.
 */
export const sg = defineMessages({
  card: { id: 'signatures.card', defaultMessage: 'Signatures' },
  cardLeadRecord: {
    id: 'signatures.card.leadRecord',
    defaultMessage: 'Each signature is added to the record as a new revision. The record’s text never changes.',
  },
  testLine: {
    id: 'signatures.testLine',
    defaultMessage: 'Signed with test certificates. Not valid outside this demo.',
  },
  // Roles
  CHAIR: { id: 'signatures.role.chair', defaultMessage: 'Chair' },
  SECRETARY: { id: 'signatures.role.secretary', defaultMessage: 'Secretary' },
  ISSUER: { id: 'signatures.role.issuer', defaultMessage: 'Issuing secretary' },
  viceChair: { id: 'signatures.role.viceChair', defaultMessage: 'Vice-chair' },
  member: { id: 'signatures.role.member', defaultMessage: 'Member' },
  // A slot's state
  waiting: { id: 'signatures.slot.waiting', defaultMessage: 'Waiting' },
  applying: { id: 'signatures.slot.applying', defaultMessage: 'Signing…' },
  failedSlot: { id: 'signatures.slot.failed', defaultMessage: 'Signing failed' },
  voidSlot: { id: 'signatures.slot.void', defaultMessage: 'Not needed' },
  noSigner: { id: 'signatures.slot.noSigner', defaultMessage: 'No signer named yet' },
  you: { id: 'signatures.slot.you', defaultMessage: '(you)' },
  // The request
  fullySignedRecord: { id: 'signatures.fullySigned.record', defaultMessage: 'The minutes are fully signed.' },
  fullySignedExtract: { id: 'signatures.fullySigned.extract', defaultMessage: 'The extract is fully signed.' },
  none: { id: 'signatures.none', defaultMessage: 'No signatures have been asked for.' },
  superseded: {
    id: 'signatures.superseded',
    defaultMessage: 'A newer version replaced this one, and the signatures were asked for again on it.',
  },
  stillSigning: {
    id: 'signatures.stillSigning',
    defaultMessage: 'Signing is taking longer than usual. Check again in a minute.',
  },
  refresh: { id: 'signatures.refresh', defaultMessage: 'Check again' },
  // Actions
  signRecord: { id: 'signatures.sign.record', defaultMessage: 'Sign the minutes' },
  signExtract: { id: 'signatures.sign.extract', defaultMessage: 'Sign the extract' },
  sign: { id: 'signatures.sign', defaultMessage: 'Sign' },
  tryAgain: { id: 'signatures.tryAgain', defaultMessage: 'Try again' },
  details: { id: 'signatures.details', defaultMessage: 'Details' },
  request: { id: 'signatures.request', defaultMessage: 'Request signatures' },
  requested: { id: 'signatures.requested', defaultMessage: 'Signatures requested.' },
  cancelRequest: { id: 'signatures.cancelRequest', defaultMessage: 'Cancel signatures' },
  cancelled: { id: 'signatures.cancelledToast', defaultMessage: 'Signatures cancelled.' },
  keep: { id: 'signatures.keep', defaultMessage: 'Keep them' },
  cancel: { id: 'signatures.cancel', defaultMessage: 'Cancel' },
  nameSigner: { id: 'signatures.nameSigner', defaultMessage: 'Name a signer' },
  changeSigner: { id: 'signatures.changeSigner', defaultMessage: 'Change signer' },
  named: { id: 'signatures.named', defaultMessage: 'Signer named.' },
  // The sign dialog
  signTitleRecord: { id: 'signatures.signTitle.record', defaultMessage: 'Sign the minutes record' },
  signTitleExtract: { id: 'signatures.signTitle.extract', defaultMessage: 'Sign the certified extract' },
  signHow: {
    id: 'signatures.signHow',
    defaultMessage:
      'Your signature is made with your signing certificate and added to the document as a new revision. Next, confirm it is you.',
  },
  readRecord: { id: 'signatures.readRecord', defaultMessage: 'Read the record' },
  readExtract: { id: 'signatures.readExtract', defaultMessage: 'Read the extract' },
  stepUpCancelled: {
    id: 'signatures.stepUpCancelled',
    defaultMessage: 'Not signed: it was not confirmed that it is you.',
  },
  // Refusals
  NO_CERTIFICATE: {
    id: 'signatures.refused.noCertificate',
    defaultMessage: 'You have no signing certificate. Ask your administrator.',
  },
  CERTIFICATE_NOT_VALID: {
    id: 'signatures.refused.certificateNotValid',
    defaultMessage: 'Your signing certificate cannot be used now. Ask your administrator.',
  },
  HEAD_CHANGED: {
    id: 'signatures.refused.headChanged',
    defaultMessage: 'The document has changed since you opened it. Read it again.',
  },
  CANNOT_READ: {
    id: 'signatures.refused.cannotRead',
    defaultMessage: 'You cannot read all of this document, so you cannot sign it. The secretary can name someone else.',
  },
  NOT_A_SIGNER: { id: 'signatures.refused.notASigner', defaultMessage: 'This signature is someone else’s.' },
  ALREADY_SIGNED: { id: 'signatures.refused.alreadySigned', defaultMessage: 'This signature is already made.' },
  ALREADY_SIGNER: {
    id: 'signatures.refused.alreadySigner',
    defaultMessage: 'They already sign this document in another role.',
  },
  BUSY: { id: 'signatures.refused.busy', defaultMessage: 'A signature is being added now. Try again in a moment.' },
  NOT_OPEN: { id: 'signatures.refused.notOpen', defaultMessage: 'These signatures are no longer open.' },
  SIGNING_OFF: { id: 'signatures.refused.signingOff', defaultMessage: 'Signing is switched off on this installation.' },
  SLOT_TAKEN: {
    id: 'signatures.refused.slotTaken',
    defaultMessage: 'This signature stays with its signer while they can still read the whole document.',
  },
  NOT_ELIGIBLE: {
    id: 'signatures.refused.notEligible',
    defaultMessage: 'Choose someone of the committee who can read the whole document.',
  },
  NOT_A_MANAGER: {
    id: 'signatures.refused.notAManager',
    defaultMessage: 'Only a secretary of the committee asks for and cancels signatures.',
  },
  NOT_READY: {
    id: 'signatures.refused.notReady',
    defaultMessage: 'This document cannot be signed: it is not the current one.',
  },
  NOTHING_TO_SIGN: {
    id: 'signatures.refused.nothingToSign',
    defaultMessage: 'The committee type names nobody to sign this document.',
  },
  ALREADY_OPEN: { id: 'signatures.refused.alreadyOpen', defaultMessage: 'Signatures are already asked for.' },
  stale: { id: 'signatures.refused.stale', defaultMessage: 'The signatures changed meanwhile. Look again and retry.' },
  tooManyChecks: {
    id: 'signatures.refused.tooManyChecks',
    defaultMessage: 'Too many checks in a short time. Try again in a minute.',
  },
  failed: { id: 'signatures.refused.failed', defaultMessage: 'That did not work. Try again.' },
  // Failure codes of a slot
  SOURCE_CHANGED: {
    id: 'signatures.error.sourceChanged',
    defaultMessage: 'The document changed before it was signed.',
  },
  PDFA_BROKEN: { id: 'signatures.error.pdfaBroken', defaultMessage: 'Signing would have broken the archive format.' },
  SIGNING_ERROR: { id: 'signatures.error.signing', defaultMessage: 'The signature could not be made.' },
  STORAGE: { id: 'signatures.error.storage', defaultMessage: 'The signed document could not be stored.' },
  errorNotOpen: { id: 'signatures.error.notOpen', defaultMessage: 'The signatures were closed while it was signed.' },
  // Cancel
  cancelTitle: { id: 'signatures.cancelTitle', defaultMessage: 'Cancel the signatures?' },
  cancelLead: {
    id: 'signatures.cancelLead',
    defaultMessage: 'Signatures not made yet are no longer asked for. Signatures already made stay in the document.',
  },
  cancelReason: { id: 'signatures.cancelReason', defaultMessage: 'Why' },
  // Naming a signer
  nameTitle: { id: 'signatures.nameTitle', defaultMessage: 'Name the signer' },
  nameLead: {
    id: 'signatures.nameLead',
    defaultMessage: 'Choose someone of the committee who can read the whole document. They are told to sign.',
  },
  changeLead: {
    id: 'signatures.changeLead',
    defaultMessage:
      'You can name someone else only when the named signer can no longer read the whole document (for example after a late declaration).',
  },
  signer: { id: 'signatures.signer', defaultMessage: 'Signer' },
  searchPeople: { id: 'signatures.searchPeople', defaultMessage: 'Search members' },
  noPeople: { id: 'signatures.noPeople', defaultMessage: 'No member matches.' },
  name: { id: 'signatures.name', defaultMessage: 'Name' },
  // The details sheet
  detailsTitle: { id: 'signatures.detailsTitle', defaultMessage: 'Signature details' },
  rowSigner: { id: 'signatures.row.signer', defaultMessage: 'Signer' },
  rowRole: { id: 'signatures.row.role', defaultMessage: 'Role' },
  rowSignedAt: { id: 'signatures.row.signedAt', defaultMessage: 'Signed' },
  rowCertificate: { id: 'signatures.row.certificate', defaultMessage: 'Certificate' },
  rowIssuer: { id: 'signatures.row.issuer', defaultMessage: 'Issued by' },
  rowFingerprint: { id: 'signatures.row.fingerprint', defaultMessage: 'Fingerprint' },
  rowValidUntil: { id: 'signatures.row.validUntil', defaultMessage: 'Valid until' },
  // The sign dialog: the signer's own certificate (E06 T6)
  myCertificate: { id: 'signatures.myCertificate', defaultMessage: 'Your signing certificate' },
  testCertificate: { id: 'signatures.testCertificate', defaultMessage: 'Test certificate' },
  rowLevel: { id: 'signatures.row.level', defaultMessage: 'Level' },
  rowRevocation: { id: 'signatures.row.revocation', defaultMessage: 'Revocation' },
  rowStatus: { id: 'signatures.row.status', defaultMessage: 'Status' },
  level: { id: 'signatures.level', defaultMessage: 'PAdES B-B (no timestamp)' },
  revocation: {
    id: 'signatures.revocation',
    defaultMessage: 'Not checked: no certificate authority is connected',
  },
  VALID: { id: 'signatures.status.valid', defaultMessage: 'Valid' },
  VALID_TEST: { id: 'signatures.status.validTest', defaultMessage: 'Valid, test certificate' },
  CHANGED: { id: 'signatures.status.changed', defaultMessage: 'The document was changed after this signature' },
  UNTRUSTED: {
    id: 'signatures.status.untrusted',
    defaultMessage: 'Not trusted: the certificate does not lead to a trusted root',
  },
  CANNOT_CHECK: { id: 'signatures.status.cannotCheck', defaultMessage: 'Cannot be checked' },
  notChecked: { id: 'signatures.status.notChecked', defaultMessage: 'Not checked yet' },
  check: { id: 'signatures.check', defaultMessage: 'Check signatures' },
  checking: { id: 'signatures.checking', defaultMessage: 'Checking…' },
  checkedNow: { id: 'signatures.checkedNow', defaultMessage: 'Checked just now.' },
  openSigned: { id: 'signatures.openSigned', defaultMessage: 'Open the signed PDF' },
  acrobatTitle: { id: 'signatures.acrobat.title', defaultMessage: 'How to check in Adobe Acrobat' },
  acrobatText: {
    id: 'signatures.acrobat.text',
    defaultMessage:
      'Download the signed PDF, open it in Adobe Acrobat Reader and look at its Signature panel. Until this organisation’s root certificate is trusted on your computer, Acrobat says the signatures have problems or are unknown.',
  },
  acrobatTestText: {
    id: 'signatures.acrobat.testText',
    defaultMessage:
      'This demo signs with a test root. To trust it in Acrobat, download it, then in Acrobat choose Preferences, Signatures, Identities and trusted certificates, and import it as trusted for signed documents.',
  },
  downloadRoot: { id: 'signatures.downloadRoot', defaultMessage: 'Download the test root' },
  download: { id: 'signatures.download', defaultMessage: 'Download the signed PDF' },
  // An extract's line (S4)
  extractWaitingYou: { id: 'signatures.extract.waitingYou', defaultMessage: 'Waiting for your signature' },
  // A redacted copy (S5)
  redactedLine: {
    id: 'signatures.redactedLine',
    defaultMessage: 'The full record is signed. Your copy leaves out items you may not read and is not signed.',
  },
})

export const sgv = defineMessages<{
  signedAt: { date: string }
  signedBy: { names: string }
  waitingFor: { count: number }
  checkedAt: { date: string }
  cancelledLine: { date: string; reason: string }
  signWhat: { label: string; pages: number; fingerprint: string }
  slotLine: { role: string; name: string }
  signerName: { role: string }
  signerChange: { role: string; name: string }
  memberOption: { name: string; role: string }
  recordWhat: { version: number }
  extractWhat: { number: string }
}>({
  signedAt: { id: 'signatures.slot.signedAt', defaultMessage: 'Signed {date}' },
  signedBy: { id: 'signatures.extract.signedBy', defaultMessage: 'Signed by {names}' },
  waitingFor: {
    id: 'signatures.extract.waitingFor',
    defaultMessage: '{count, plural, one {Waiting for # signature} other {Waiting for # signatures}}',
  },
  checkedAt: { id: 'signatures.checkedAt', defaultMessage: 'Last checked {date}.' },
  cancelledLine: { id: 'signatures.cancelledLine', defaultMessage: 'Signing was cancelled on {date}: “{reason}”' },
  signWhat: {
    id: 'signatures.signWhat',
    defaultMessage:
      'You are signing {label} ({pages, plural, one {# page} other {# pages}}, fingerprint {fingerprint}).',
  },
  slotLine: { id: 'signatures.slotLine', defaultMessage: '{role}: {name}' },
  signerName: { id: 'signatures.nameSignerFor', defaultMessage: 'Name a signer for {role}' },
  signerChange: { id: 'signatures.changeSignerFor', defaultMessage: 'Change the signer for {role}, {name}' },
  memberOption: { id: 'signatures.memberOption', defaultMessage: '{name} ({role})' },
  recordWhat: { id: 'signatures.recordWhat', defaultMessage: 'version {version} of the minutes record' },
  extractWhat: { id: 'signatures.extractWhat', defaultMessage: 'the certified extract of resolution {number}' },
})
