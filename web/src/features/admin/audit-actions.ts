import { defineMessage, defineMessages, type IntlShape } from 'react-intl'
import type { FilterChoice } from '@/components/page/ListFilters'
import { humanised } from '@/lib/humanised'

/**
 * Every audit action in plain words (feature updates, item 20), by its code. The codes are the contract
 * `contracts/audit-actions.json`, which the backend's `AuditActionCatalogueTest` keeps complete; `audit-actions.test.ts`
 * fails when one has no words here. The code itself is on the entry's details.
 */
const actions = defineMessages({
  'actions.action.cancelled': { id: 'auditActions.actions.action.cancelled', defaultMessage: 'Action cancelled' },
  'actions.action.contributor_added': {
    id: 'auditActions.actions.action.contributorAdded',
    defaultMessage: 'Contributor added to an action',
  },
  'actions.action.contributor_removed': {
    id: 'auditActions.actions.action.contributorRemoved',
    defaultMessage: 'Contributor removed from an action',
  },
  'actions.action.discarded': { id: 'auditActions.actions.action.discarded', defaultMessage: 'Draft action discarded' },
  'actions.action.drafted': { id: 'auditActions.actions.action.drafted', defaultMessage: 'Action drafted' },
  'actions.action.edited': { id: 'auditActions.actions.action.edited', defaultMessage: 'Action edited' },
  'actions.action.issued': { id: 'auditActions.actions.action.issued', defaultMessage: 'Action issued' },
  'actions.action.not_running': {
    id: 'auditActions.actions.action.notRunning',
    defaultMessage: 'Action found without a running workflow',
  },
  'actions.action.organiser_changed': {
    id: 'auditActions.actions.action.organiserChanged',
    defaultMessage: 'Action organiser changed',
  },
  'actions.action.owner_changed': {
    id: 'auditActions.actions.action.ownerChanged',
    defaultMessage: 'Action owner changed',
  },
  'actions.action.reconciled': {
    id: 'auditActions.actions.action.reconciled',
    defaultMessage: 'Action matched to its workflow again',
  },
  'actions.action.reopened': { id: 'auditActions.actions.action.reopened', defaultMessage: 'Action reopened' },
  'actions.action.source_corrected': {
    id: 'auditActions.actions.action.sourceCorrected',
    defaultMessage: "Action's source corrected",
  },
  'actions.closed': { id: 'auditActions.actions.closed', defaultMessage: 'Action closed' },
  'actions.digest.sent': { id: 'auditActions.actions.digest.sent', defaultMessage: 'Summary of actions sent' },
  'actions.done': { id: 'auditActions.actions.done', defaultMessage: 'Action reported as done' },
  'actions.due.changed': { id: 'auditActions.actions.due.changed', defaultMessage: "Action's due date changed" },
  'actions.due_request.agreed': {
    id: 'auditActions.actions.dueRequest.agreed',
    defaultMessage: 'New due date agreed',
  },
  'actions.due_request.declined': {
    id: 'auditActions.actions.dueRequest.declined',
    defaultMessage: 'New due date declined',
  },
  'actions.due_request.made': { id: 'auditActions.actions.dueRequest.made', defaultMessage: 'New due date asked for' },
  'actions.due_request.withdrawn': {
    id: 'auditActions.actions.dueRequest.withdrawn',
    defaultMessage: 'Request for a new due date withdrawn',
  },
  'actions.memo.decided': {
    id: 'auditActions.actions.memo.decided',
    defaultMessage: 'Memo linked to an action decided',
  },
  'actions.memo.linked': { id: 'auditActions.actions.memo.linked', defaultMessage: 'Memo linked to an action' },
  'actions.memo.raised': { id: 'auditActions.actions.memo.raised', defaultMessage: 'Memo raised from an action' },
  'actions.rag.cleared': {
    id: 'auditActions.actions.rag.cleared',
    defaultMessage: "Action's own status colour removed",
  },
  'actions.rag.overridden': {
    id: 'auditActions.actions.rag.overridden',
    defaultMessage: "Action's status colour set by hand",
  },
  'actions.report.built': { id: 'auditActions.actions.report.built', defaultMessage: 'Action report made' },
  'actions.report.held': { id: 'auditActions.actions.report.held', defaultMessage: 'Action report held back' },
  'actions.report.opened': { id: 'auditActions.actions.report.opened', defaultMessage: 'Action report opened' },
  'actions.sent_back': { id: 'auditActions.actions.sentBack', defaultMessage: 'Action sent back to its owner' },
  'actions.started': { id: 'auditActions.actions.started', defaultMessage: 'Work on an action started' },
  'actions.timers.replanned': {
    id: 'auditActions.actions.timers.replanned',
    defaultMessage: "Action's reminders planned again",
  },
  'actions.tracker.exported': {
    id: 'auditActions.actions.tracker.exported',
    defaultMessage: 'List of actions exported',
  },
  'actions.update.posted': { id: 'auditActions.actions.update.posted', defaultMessage: 'Progress on an action posted' },
  'actions.update_requests.sent': {
    id: 'auditActions.actions.updateRequests.sent',
    defaultMessage: 'Progress updates asked for',
  },
  'analytics.attendance.exported': {
    id: 'auditActions.analytics.attendance.exported',
    defaultMessage: 'Attendance report exported',
  },
  'audit.chain.verification_failed': {
    id: 'auditActions.audit.chain.verificationFailed',
    defaultMessage: 'Audit record check failed',
  },
  'audit.exported': { id: 'auditActions.audit.exported', defaultMessage: 'Audit entries exported' },
  'authz.classification.created': {
    id: 'auditActions.authz.classification.created',
    defaultMessage: 'Classification level added',
  },
  'authz.classification.deleted': {
    id: 'auditActions.authz.classification.deleted',
    defaultMessage: 'Classification level deleted',
  },
  'authz.classification.reordered': {
    id: 'auditActions.authz.classification.reordered',
    defaultMessage: 'Classification levels reordered',
  },
  'authz.classification.updated': {
    id: 'auditActions.authz.classification.updated',
    defaultMessage: 'Classification level changed',
  },
  'authz.clearance.changed': { id: 'auditActions.authz.clearance.changed', defaultMessage: 'Clearance changed' },
  'authz.grant.created': { id: 'auditActions.authz.grant.created', defaultMessage: 'Role given' },
  'authz.grant.revoked': { id: 'auditActions.authz.grant.revoked', defaultMessage: 'Role taken away' },
  'authz.role.created': { id: 'auditActions.authz.role.created', defaultMessage: 'Role added' },
  'authz.role.deleted': { id: 'auditActions.authz.role.deleted', defaultMessage: 'Role deleted' },
  'authz.role.updated': { id: 'auditActions.authz.role.updated', defaultMessage: 'Role changed' },
  'autograph.added': { id: 'auditActions.autograph.added', defaultMessage: 'Signature saved' },
  'autograph.changed': { id: 'auditActions.autograph.changed', defaultMessage: 'Saved signature changed' },
  'autograph.removed': { id: 'auditActions.autograph.removed', defaultMessage: 'Saved signature removed' },
  'autograph.used': { id: 'auditActions.autograph.used', defaultMessage: 'Saved signature used' },
  'ballot.cast': { id: 'auditActions.ballot.cast', defaultMessage: 'Vote cast' },
  'ballot.recorded_on_behalf': {
    id: 'auditActions.ballot.recordedOnBehalf',
    defaultMessage: 'Vote recorded for a member',
  },
  'book.annotated': { id: 'auditActions.book.annotated', defaultMessage: 'Board book marked up' },
  'book.annotation.shared': {
    id: 'auditActions.book.annotation.shared',
    defaultMessage: 'Marks on a board book shared',
  },
  'book.annotations.changed': {
    id: 'auditActions.book.annotations.changed',
    defaultMessage: 'Marks on a board book changed',
  },
  'book.annotations.exported': {
    id: 'auditActions.book.annotations.exported',
    defaultMessage: 'Marks on a board book exported',
  },
  'book.compile.failed': { id: 'auditActions.book.compile.failed', defaultMessage: 'Board book could not be made' },
  'book.compile.requested': { id: 'auditActions.book.compile.requested', defaultMessage: 'Board book asked for' },
  'book.compiled': { id: 'auditActions.book.compiled', defaultMessage: 'Board book made' },
  'book.copies.issued': { id: 'auditActions.book.copies.issued', defaultMessage: 'Board book copies issued' },
  'book.copy.downloaded': { id: 'auditActions.book.copy.downloaded', defaultMessage: 'Board book copy downloaded' },
  'book.copy.failed': { id: 'auditActions.book.copy.failed', defaultMessage: 'Board book copy could not be made' },
  'book.copy.fetched': { id: 'auditActions.book.copy.fetched', defaultMessage: 'Board book copy fetched to a device' },
  'book.copy.made': { id: 'auditActions.book.copy.made', defaultMessage: 'Board book copy made' },
  'book.copy.opened': { id: 'auditActions.book.copy.opened', defaultMessage: 'Board book copy opened' },
  'book.copy.printed': { id: 'auditActions.book.copy.printed', defaultMessage: 'Board book copy printed' },
  'book.officer.opened': { id: 'auditActions.book.officer.opened', defaultMessage: 'Board book opened by an officer' },
  'book.opened': { id: 'auditActions.book.opened', defaultMessage: 'Board book opened' },
  'book.planned': { id: 'auditActions.book.planned', defaultMessage: 'Board book contents planned' },
  'circulation.circulated': {
    id: 'auditActions.circulation.circulated',
    defaultMessage: 'Paper sent for decision without a meeting',
  },
  'circulation.closed': { id: 'auditActions.circulation.closed', defaultMessage: 'Voting without a meeting closed' },
  'circulation.ended': { id: 'auditActions.circulation.ended', defaultMessage: 'Decision without a meeting ended' },
  'circulation.reminded': {
    id: 'auditActions.circulation.reminded',
    defaultMessage: 'Members reminded to answer without a meeting',
  },
  'circulation.withdrawal_notified': {
    id: 'auditActions.circulation.withdrawalNotified',
    defaultMessage: 'Members told a circulated paper was withdrawn',
  },
  'circulation.withdrawn': { id: 'auditActions.circulation.withdrawn', defaultMessage: 'Circulated paper withdrawn' },
  'distribution.list.changed': {
    id: 'auditActions.distribution.list.changed',
    defaultMessage: 'Distribution list changed',
  },
  'distribution.list.created': {
    id: 'auditActions.distribution.list.created',
    defaultMessage: 'Distribution list added',
  },
  'distribution.list.deactivated': {
    id: 'auditActions.distribution.list.deactivated',
    defaultMessage: 'Distribution list switched off',
  },
  'docedit.callback.refused': {
    id: 'auditActions.docedit.callback.refused',
    defaultMessage: 'Save from the document editor refused',
  },
  'docedit.session.closed': {
    id: 'auditActions.docedit.session.closed',
    defaultMessage: 'Document closed in the editor',
  },
  'docedit.session.opened': {
    id: 'auditActions.docedit.session.opened',
    defaultMessage: 'Document opened in the editor',
  },
  'docedit.version.saved': {
    id: 'auditActions.docedit.version.saved',
    defaultMessage: 'Document saved from the editor',
  },
  'file.integrity.failed': { id: 'auditActions.file.integrity.failed', defaultMessage: 'File check failed' },
  'file.opened': { id: 'auditActions.file.opened', defaultMessage: 'File opened' },
  'file.rendition.failed': { id: 'auditActions.file.rendition.failed', defaultMessage: 'File could not be converted' },
  'file.retention.extended': { id: 'auditActions.file.retention.extended', defaultMessage: 'File kept for longer' },
  'file.retention.finalised': {
    id: 'auditActions.file.retention.finalised',
    defaultMessage: 'How long a file is kept was set',
  },
  'file.upload.leftover.removed': {
    id: 'auditActions.file.upload.leftover.removed',
    defaultMessage: 'Unfinished upload removed',
  },
  'file.upload.rejected': { id: 'auditActions.file.upload.rejected', defaultMessage: 'Upload refused' },
  'file.version.created': { id: 'auditActions.file.version.created', defaultMessage: 'File version added' },
  'file.version.purged': { id: 'auditActions.file.version.purged', defaultMessage: 'File version deleted for good' },
  'files.keyset.created': { id: 'auditActions.files.keyset.created', defaultMessage: 'File encryption key made' },
  'forum.cloned': { id: 'auditActions.forum.cloned', defaultMessage: 'Committee copied' },
  'forum.code_locked': { id: 'auditActions.forum.codeLocked', defaultMessage: 'Committee code fixed' },
  'forum.created': { id: 'auditActions.forum.created', defaultMessage: 'Committee added' },
  'forum.dissolved': { id: 'auditActions.forum.dissolved', defaultMessage: 'Committee dissolved' },
  'forum.member.added': { id: 'auditActions.forum.member.added', defaultMessage: 'Committee member added' },
  'forum.member.ended': { id: 'auditActions.forum.member.ended', defaultMessage: 'Committee membership ended' },
  'forum.member.renewed': { id: 'auditActions.forum.member.renewed', defaultMessage: 'Committee membership renewed' },
  'forum.member.role_changed': {
    id: 'auditActions.forum.member.roleChanged',
    defaultMessage: "Committee member's role changed",
  },
  'forum.member.updated': { id: 'auditActions.forum.member.updated', defaultMessage: 'Committee membership changed' },
  'forum.member.withdrawn': {
    id: 'auditActions.forum.member.withdrawn',
    defaultMessage: 'Committee membership withdrawn',
  },
  'forum.submission.accepted': {
    id: 'auditActions.forum.submission.accepted',
    defaultMessage: 'Paper accepted by the secretary',
  },
  'forum.submission.created': {
    id: 'auditActions.forum.submission.created',
    defaultMessage: 'Paper sent to a committee',
  },
  'forum.submission.decided': { id: 'auditActions.forum.submission.decided', defaultMessage: 'Paper decided' },
  'forum.submission.declined': { id: 'auditActions.forum.submission.declined', defaultMessage: 'Paper declined' },
  'forum.submission.deferred': { id: 'auditActions.forum.submission.deferred', defaultMessage: 'Paper deferred' },
  'forum.submission.placed': {
    id: 'auditActions.forum.submission.placed',
    defaultMessage: 'Paper placed on an agenda',
  },
  'forum.submission.referred': {
    id: 'auditActions.forum.submission.referred',
    defaultMessage: 'Paper referred to another committee',
  },
  'forum.submission.reminded': {
    id: 'auditActions.forum.submission.reminded',
    defaultMessage: 'Reminder about a paper sent',
  },
  'forum.submission.returned': {
    id: 'auditActions.forum.submission.returned',
    defaultMessage: 'Paper returned to its author',
  },
  'forum.submission.unplaced': {
    id: 'auditActions.forum.submission.unplaced',
    defaultMessage: 'Paper taken off an agenda',
  },
  'forum.submission.updated': { id: 'auditActions.forum.submission.updated', defaultMessage: 'Paper details changed' },
  'forum.submission.withdrawn': { id: 'auditActions.forum.submission.withdrawn', defaultMessage: 'Paper withdrawn' },
  'forum.term.reminded': {
    id: 'auditActions.forum.term.reminded',
    defaultMessage: "Reminder about a member's term sent",
  },
  'forum.type.activated': { id: 'auditActions.forum.type.activated', defaultMessage: 'Committee type switched on' },
  'forum.type.created': { id: 'auditActions.forum.type.created', defaultMessage: 'Committee type added' },
  'forum.type.deactivated': {
    id: 'auditActions.forum.type.deactivated',
    defaultMessage: 'Committee type switched off',
  },
  'forum.type.draft_created': {
    id: 'auditActions.forum.type.draftCreated',
    defaultMessage: 'Committee type: new draft started',
  },
  'forum.type.minutes_template_uploaded': {
    id: 'auditActions.forum.type.minutesTemplateUploaded',
    defaultMessage: 'Minutes template uploaded',
  },
  'forum.type.version.published': {
    id: 'auditActions.forum.type.version.published',
    defaultMessage: 'Committee type version published',
  },
  'forum.type.version.saved': {
    id: 'auditActions.forum.type.version.saved',
    defaultMessage: 'Committee type draft saved',
  },
  'forum.type.version.sent_back': {
    id: 'auditActions.forum.type.version.sentBack',
    defaultMessage: 'Committee type version sent back',
  },
  'forum.type.version.submitted': {
    id: 'auditActions.forum.type.version.submitted',
    defaultMessage: 'Committee type version sent for review',
  },
  'forum.updated': { id: 'auditActions.forum.updated', defaultMessage: 'Committee changed' },
  'identity.app_device.allowed': {
    id: 'auditActions.identity.appDevice.allowed',
    defaultMessage: 'Connecting a phone or tablet allowed',
  },
  'identity.app_device.biometric_off': {
    id: 'auditActions.identity.appDevice.biometricOff',
    defaultMessage: 'Face ID or fingerprint turned off on a device',
  },
  'identity.app_device.biometric_on': {
    id: 'auditActions.identity.appDevice.biometricOn',
    defaultMessage: 'Face ID or fingerprint turned on on a device',
  },
  'identity.app_device.connected': {
    id: 'auditActions.identity.appDevice.connected',
    defaultMessage: 'Phone or tablet connected',
  },
  'identity.app_device.ended': {
    id: 'auditActions.identity.appDevice.ended',
    defaultMessage: 'Phone or tablet signed out',
  },
  'identity.login.failed': { id: 'auditActions.identity.login.failed', defaultMessage: 'Sign-in failed' },
  'identity.session.created': { id: 'auditActions.identity.session.created', defaultMessage: 'Signed in' },
  'identity.session.factor_added': {
    id: 'auditActions.identity.session.factorAdded',
    defaultMessage: 'Two-step sign-in passed',
  },
  'identity.session.revoked': { id: 'auditActions.identity.session.revoked', defaultMessage: 'Signed out' },
  'identity.step_up.failed': {
    id: 'auditActions.identity.stepUp.failed',
    defaultMessage: 'Confirming identity failed',
  },
  'identity.step_up.succeeded': { id: 'auditActions.identity.stepUp.succeeded', defaultMessage: 'Identity confirmed' },
  'identity.user.activated': {
    id: 'auditActions.identity.user.activated',
    defaultMessage: 'Account set up by its owner',
  },
  'identity.user.created': { id: 'auditActions.identity.user.created', defaultMessage: 'User added' },
  'identity.user.deactivated': { id: 'auditActions.identity.user.deactivated', defaultMessage: 'User deactivated' },
  'identity.user.email_change_cancelled': {
    id: 'auditActions.identity.user.emailChangeCancelled',
    defaultMessage: 'New email address cancelled',
  },
  'identity.user.email_change_requested': {
    id: 'auditActions.identity.user.emailChangeRequested',
    defaultMessage: 'New email address entered, not yet confirmed',
  },
  'identity.user.email_changed': {
    id: 'auditActions.identity.user.emailChanged',
    defaultMessage: 'Email address changed',
  },
  'identity.user.invitation_resent': {
    id: 'auditActions.identity.user.invitationResent',
    defaultMessage: 'Invitation sent again',
  },
  'identity.user.invited': { id: 'auditActions.identity.user.invited', defaultMessage: 'User invited' },
  'identity.user.locked': { id: 'auditActions.identity.user.locked', defaultMessage: 'User locked' },
  'identity.user.mfa_enrolled': {
    id: 'auditActions.identity.user.mfaEnrolled',
    defaultMessage: 'Two-step sign-in set up',
  },
  'identity.user.mfa_reset': { id: 'auditActions.identity.user.mfaReset', defaultMessage: 'Two-step sign-in reset' },
  'identity.user.password.set': { id: 'auditActions.identity.user.password.set', defaultMessage: 'Password set' },
  'identity.user.password_reset_completed': {
    id: 'auditActions.identity.user.passwordResetCompleted',
    defaultMessage: 'Password reset finished',
  },
  'identity.user.password_reset_requested': {
    id: 'auditActions.identity.user.passwordResetRequested',
    defaultMessage: 'Password reset asked for',
  },
  'identity.user.reactivated': { id: 'auditActions.identity.user.reactivated', defaultMessage: 'User reactivated' },
  'identity.user.recovery_code_used': {
    id: 'auditActions.identity.user.recoveryCodeUsed',
    defaultMessage: 'Recovery code used',
  },
  'identity.user.recovery_codes_regenerated': {
    id: 'auditActions.identity.user.recoveryCodesRegenerated',
    defaultMessage: 'New recovery codes made',
  },
  'identity.user.renamed': { id: 'auditActions.identity.user.renamed', defaultMessage: "User's name corrected" },
  'identity.user.unlocked': { id: 'auditActions.identity.user.unlocked', defaultMessage: 'User unlocked' },
  'import.batch.abandoned': { id: 'auditActions.import.batch.abandoned', defaultMessage: 'Import batch given up' },
  'import.batch.changed': { id: 'auditActions.import.batch.changed', defaultMessage: 'Import batch settings changed' },
  'import.batch.closed': { id: 'auditActions.import.batch.closed', defaultMessage: 'Import batch closed' },
  'import.batch.completed': { id: 'auditActions.import.batch.completed', defaultMessage: 'Import batch completed' },
  'import.batch.created': { id: 'auditActions.import.batch.created', defaultMessage: 'Import batch added' },
  'import.batch.finished': { id: 'auditActions.import.batch.finished', defaultMessage: 'Import run finished' },
  'import.batch.purged': {
    id: 'auditActions.import.batch.purged',
    defaultMessage: "Import batch's working files deleted",
  },
  'import.batch.resumed': { id: 'auditActions.import.batch.resumed', defaultMessage: 'Import resumed' },
  'import.batch.started': { id: 'auditActions.import.batch.started', defaultMessage: 'Import started' },
  'import.batch.stopped': { id: 'auditActions.import.batch.stopped', defaultMessage: 'Import stopped' },
  'import.batch.verified': { id: 'auditActions.import.batch.verified', defaultMessage: 'Imported memos checked' },
  'import.dry_run.finished': { id: 'auditActions.import.dryRun.finished', defaultMessage: 'Import dry run finished' },
  'import.dry_run.requested': { id: 'auditActions.import.dryRun.requested', defaultMessage: 'Import dry run started' },
  'import.mapping.changed': { id: 'auditActions.import.mapping.changed', defaultMessage: 'Import mappings changed' },
  'import.originals.registered': {
    id: 'auditActions.import.originals.registered',
    defaultMessage: 'Originals added to an import',
  },
  'import.source.attached': {
    id: 'auditActions.import.source.attached',
    defaultMessage: 'Spreadsheet added to an import',
  },
  'inbox.bulk.performed': { id: 'auditActions.inbox.bulk.performed', defaultMessage: 'Several tasks handled at once' },
  'meeting.agreed.corrected': {
    id: 'auditActions.meeting.agreed.corrected',
    defaultMessage: 'What was agreed corrected',
  },
  'meeting.agreed.shared': { id: 'auditActions.meeting.agreed.shared', defaultMessage: 'What was agreed shared' },
  'meeting.agreed.written': { id: 'auditActions.meeting.agreed.written', defaultMessage: 'What was agreed written' },
  'meeting.agenda.chair_agreed': {
    id: 'auditActions.meeting.agenda.chairAgreed',
    defaultMessage: 'Agenda agreed by the chair',
  },
  'meeting.agenda.chair_asked': {
    id: 'auditActions.meeting.agenda.chairAsked',
    defaultMessage: 'Chair asked to agree the agenda',
  },
  'meeting.agenda.chair_commented': {
    id: 'auditActions.meeting.agenda.chairCommented',
    defaultMessage: 'Chair commented on the agenda',
  },
  'meeting.agenda.item_added': { id: 'auditActions.meeting.agenda.itemAdded', defaultMessage: 'Agenda item added' },
  'meeting.agenda.item_moved': { id: 'auditActions.meeting.agenda.itemMoved', defaultMessage: 'Agenda item moved' },
  'meeting.agenda.item_removed': {
    id: 'auditActions.meeting.agenda.itemRemoved',
    defaultMessage: 'Agenda item removed',
  },
  'meeting.agenda.item_updated': {
    id: 'auditActions.meeting.agenda.itemUpdated',
    defaultMessage: 'Agenda item changed',
  },
  'meeting.agenda.memo_changed': {
    id: 'auditActions.meeting.agenda.memoChanged',
    defaultMessage: 'Memo on an agenda changed',
  },
  'meeting.agenda.memo_left': {
    id: 'auditActions.meeting.agenda.memoLeft',
    defaultMessage: 'Agenda item kept without its memo',
  },
  'meeting.agenda.memo_reminded': {
    id: 'auditActions.meeting.agenda.memoReminded',
    defaultMessage: 'Reminder about a memo on an agenda sent',
  },
  'meeting.agenda.memo_told': {
    id: 'auditActions.meeting.agenda.memoTold',
    defaultMessage: 'People told about a changed memo',
  },
  'meeting.agenda.memo_withdrawn': {
    id: 'auditActions.meeting.agenda.memoWithdrawn',
    defaultMessage: 'Memo on an agenda withdrawn',
  },
  'meeting.agenda.paper_added': {
    id: 'auditActions.meeting.agenda.paperAdded',
    defaultMessage: 'Paper added to an agenda item',
  },
  'meeting.agenda.paper_removed': {
    id: 'auditActions.meeting.agenda.paperRemoved',
    defaultMessage: 'Paper removed from an agenda item',
  },
  'meeting.agenda.paper_replaced': {
    id: 'auditActions.meeting.agenda.paperReplaced',
    defaultMessage: 'Paper on an agenda item replaced',
  },
  'meeting.agenda.paper_updated': {
    id: 'auditActions.meeting.agenda.paperUpdated',
    defaultMessage: 'Paper on an agenda item changed',
  },
  'meeting.agenda.published': { id: 'auditActions.meeting.agenda.published', defaultMessage: 'Agenda published' },
  'meeting.agenda.released': {
    id: 'auditActions.meeting.agenda.released',
    defaultMessage: 'Agenda closed: the meeting was cancelled',
  },
  'meeting.agenda.section_added': {
    id: 'auditActions.meeting.agenda.sectionAdded',
    defaultMessage: 'Agenda section added',
  },
  'meeting.agenda.section_moved': {
    id: 'auditActions.meeting.agenda.sectionMoved',
    defaultMessage: 'Agenda section moved',
  },
  'meeting.agenda.section_removed': {
    id: 'auditActions.meeting.agenda.sectionRemoved',
    defaultMessage: 'Agenda section removed',
  },
  'meeting.agenda.section_updated': {
    id: 'auditActions.meeting.agenda.sectionUpdated',
    defaultMessage: 'Agenda section changed',
  },
  'meeting.agenda.started': { id: 'auditActions.meeting.agenda.started', defaultMessage: 'Agenda started' },
  'meeting.alternate.asked': {
    id: 'auditActions.meeting.alternate.asked',
    defaultMessage: 'Alternate asked to attend',
  },
  'meeting.alternate.released': {
    id: 'auditActions.meeting.alternate.released',
    defaultMessage: 'Alternate no longer needed',
  },
  'meeting.attendance.recorded': {
    id: 'auditActions.meeting.attendance.recorded',
    defaultMessage: 'Attendance recorded',
  },
  'meeting.attendance.voided': {
    id: 'auditActions.meeting.attendance.voided',
    defaultMessage: 'Attendance entry cancelled',
  },
  'meeting.cancelled': { id: 'auditActions.meeting.cancelled', defaultMessage: 'Meeting cancelled' },
  'meeting.carried_on': {
    id: 'auditActions.meeting.carriedOn',
    defaultMessage: 'Committee meeting started from another meeting',
  },
  'meeting.committee_accepted': {
    id: 'auditActions.meeting.committeeAccepted',
    defaultMessage: 'Committee accepted a meeting',
  },
  'meeting.committee_asked': {
    id: 'auditActions.meeting.committeeAsked',
    defaultMessage: 'Committee asked to hold a meeting',
  },
  'meeting.committee_declined': {
    id: 'auditActions.meeting.committeeDeclined',
    defaultMessage: 'Committee declined a meeting',
  },
  'meeting.committee_request_withdrawn': {
    id: 'auditActions.meeting.committeeRequestWithdrawn',
    defaultMessage: 'Request to a committee withdrawn',
  },
  'meeting.created': { id: 'auditActions.meeting.created', defaultMessage: 'Meeting added' },
  'meeting.declaration.intent_changed': {
    id: 'auditActions.meeting.declaration.intentChanged',
    defaultMessage: 'Plan to declare an interest changed',
  },
  'meeting.declaration.made': { id: 'auditActions.meeting.declaration.made', defaultMessage: 'Interest declared' },
  'meeting.declaration.ruled': {
    id: 'auditActions.meeting.declaration.ruled',
    defaultMessage: 'Chair ruled on a declared interest',
  },
  'meeting.declaration.withdrawn': {
    id: 'auditActions.meeting.declaration.withdrawn',
    defaultMessage: 'Declared interest withdrawn',
  },
  'meeting.declarations.exported': {
    id: 'auditActions.meeting.declarations.exported',
    defaultMessage: 'Declarations of interest exported',
  },
  'meeting.declarations.reviewed': {
    id: 'auditActions.meeting.declarations.reviewed',
    defaultMessage: 'Declarations of interest reviewed',
  },
  'meeting.discussion.requested': {
    id: 'auditActions.meeting.discussion.requested',
    defaultMessage: 'Discussion asked for',
  },
  'meeting.discussion.withdrawn': {
    id: 'auditActions.meeting.discussion.withdrawn',
    defaultMessage: 'Request for discussion withdrawn',
  },
  'meeting.ended': { id: 'auditActions.meeting.ended', defaultMessage: 'Meeting ended' },
  'meeting.guest_added': { id: 'auditActions.meeting.guestAdded', defaultMessage: 'Guest added to a meeting' },
  'meeting.guest_removed': { id: 'auditActions.meeting.guestRemoved', defaultMessage: 'Guest removed from a meeting' },
  'meeting.handed_over': { id: 'auditActions.meeting.handedOver', defaultMessage: 'Meeting handed over' },
  'meeting.invitation.validation_failed': {
    id: 'auditActions.meeting.invitation.validationFailed',
    defaultMessage: 'Meeting invitation could not be made',
  },
  'meeting.invitations.resent': {
    id: 'auditActions.meeting.invitations.resent',
    defaultMessage: 'Meeting invitations sent again',
  },
  'meeting.invitations.sent': {
    id: 'auditActions.meeting.invitations.sent',
    defaultMessage: 'Meeting invitations sent',
  },
  'meeting.item.progressed': {
    id: 'auditActions.meeting.item.progressed',
    defaultMessage: 'Meeting moved to another item',
  },
  'meeting.late.agreed': { id: 'auditActions.meeting.late.agreed', defaultMessage: 'Late paper agreed' },
  'meeting.late.declined': { id: 'auditActions.meeting.late.declined', defaultMessage: 'Late paper declined' },
  'meeting.late.requested': { id: 'auditActions.meeting.late.requested', defaultMessage: 'Late paper asked for' },
  'meeting.made_formal': {
    id: 'auditActions.meeting.madeFormal',
    defaultMessage: 'Meeting became a committee meeting',
  },
  'meeting.minutes_approved': {
    id: 'auditActions.meeting.minutesApproved',
    defaultMessage: 'Minutes of an earlier meeting approved',
  },
  'meeting.numbered': { id: 'auditActions.meeting.numbered', defaultMessage: 'Meeting numbered' },
  'meeting.paper.opened': { id: 'auditActions.meeting.paper.opened', defaultMessage: 'Meeting paper opened' },
  'meeting.quorum.lost': { id: 'auditActions.meeting.quorum.lost', defaultMessage: 'Quorum lost' },
  'meeting.quorum.overridden': {
    id: 'auditActions.meeting.quorum.overridden',
    defaultMessage: 'Meeting held without a quorum',
  },
  'meeting.quorum.reached': { id: 'auditActions.meeting.quorum.reached', defaultMessage: 'Quorum reached' },
  'meeting.quorum.restored': { id: 'auditActions.meeting.quorum.restored', defaultMessage: 'Quorum restored' },
  'meeting.quorum.snapshot_taken': {
    id: 'auditActions.meeting.quorum.snapshotTaken',
    defaultMessage: 'Quorum recorded',
  },
  'meeting.reminded.agenda_due': {
    id: 'auditActions.meeting.reminded.agendaDue',
    defaultMessage: 'Reminder that an agenda is due sent',
  },
  'meeting.reminded.declarations_due': {
    id: 'auditActions.meeting.reminded.declarationsDue',
    defaultMessage: 'Reminder to declare interests sent',
  },
  'meeting.reminded.meeting': {
    id: 'auditActions.meeting.reminded.meeting',
    defaultMessage: 'Reminder of a meeting sent',
  },
  'meeting.reminded.not_held': {
    id: 'auditActions.meeting.reminded.notHeld',
    defaultMessage: 'Reminder that a meeting was not held sent',
  },
  'meeting.reminded.quorum_at_risk': {
    id: 'auditActions.meeting.reminded.quorumAtRisk',
    defaultMessage: 'Warning of a missing quorum sent',
  },
  'meeting.reminded.reply': {
    id: 'auditActions.meeting.reminded.reply',
    defaultMessage: 'Reminder to answer an invitation sent',
  },
  'meeting.rescheduled': { id: 'auditActions.meeting.rescheduled', defaultMessage: 'Meeting moved to another time' },
  'meeting.rsvp.answered': { id: 'auditActions.meeting.rsvp.answered', defaultMessage: 'Meeting invitation answered' },
  'meeting.scheduled': { id: 'auditActions.meeting.scheduled', defaultMessage: 'Meeting scheduled' },
  'meeting.started': { id: 'auditActions.meeting.started', defaultMessage: 'Meeting started' },
  'meeting.updated': { id: 'auditActions.meeting.updated', defaultMessage: 'Meeting details changed' },
  'memo.approval.checked': {
    id: 'auditActions.memo.approval.checked',
    defaultMessage: 'Memo approval records checked',
  },
  'memo.attachment.added': { id: 'auditActions.memo.attachment.added', defaultMessage: 'Attachment added to a memo' },
  'memo.attachment.reclassified': {
    id: 'auditActions.memo.attachment.reclassified',
    defaultMessage: "Attachment's classification changed",
  },
  'memo.attachment.removed': {
    id: 'auditActions.memo.attachment.removed',
    defaultMessage: 'Attachment removed from a memo',
  },
  'memo.attachment.retitled': { id: 'auditActions.memo.attachment.retitled', defaultMessage: 'Attachment renamed' },
  'memo.closed': { id: 'auditActions.memo.closed', defaultMessage: 'Memo closed' },
  'memo.coauthors.changed': { id: 'auditActions.memo.coauthors.changed', defaultMessage: 'Memo co-authors changed' },
  'memo.comments.sent': { id: 'auditActions.memo.comments.sent', defaultMessage: "Comments on a memo's document sent" },
  'memo.copied': { id: 'auditActions.memo.copied', defaultMessage: 'Memo started from an earlier one' },
  'memo.copy.added_after_approval': {
    id: 'auditActions.memo.copy.addedAfterApproval',
    defaultMessage: 'Memo copied to someone after approval',
  },
  'memo.copy.changed': { id: 'auditActions.memo.copy.changed', defaultMessage: 'People a memo is copied to changed' },
  'memo.copy.sent': { id: 'auditActions.memo.copy.sent', defaultMessage: 'Copies of a memo sent' },
  'memo.created': { id: 'auditActions.memo.created', defaultMessage: 'Memo started' },
  'memo.discarded': { id: 'auditActions.memo.discarded', defaultMessage: 'Draft memo discarded' },
  'memo.document.copied': {
    id: 'auditActions.memo.document.copied',
    defaultMessage: "Earlier memo's document copied to a new memo",
  },
  'memo.document.filled': { id: 'auditActions.memo.document.filled', defaultMessage: 'Memo document filled in' },
  'memo.document.started': {
    id: 'auditActions.memo.document.started',
    defaultMessage: 'Memo document started in the browser',
  },
  'memo.imported': { id: 'auditActions.memo.imported', defaultMessage: 'Memo imported' },
  'memo.interest.declared': {
    id: 'auditActions.memo.interest.declared',
    defaultMessage: 'Interest in a memo declared',
  },
  'memo.interest.removed': {
    id: 'auditActions.memo.interest.removed',
    defaultMessage: 'Declared interest in a memo removed',
  },
  'memo.legacy.corrected': { id: 'auditActions.memo.legacy.corrected', defaultMessage: 'Imported memo corrected' },
  'memo.legacy.mismatch': {
    id: 'auditActions.memo.legacy.mismatch',
    defaultMessage: 'Imported memo does not match its original',
  },
  'memo.legacy.reclassified': {
    id: 'auditActions.memo.legacy.reclassified',
    defaultMessage: "Imported memo's classification changed",
  },
  'memo.legacy.verified': { id: 'auditActions.memo.legacy.verified', defaultMessage: 'Imported memo checked' },
  'memo.link.added': { id: 'auditActions.memo.link.added', defaultMessage: 'Link between memos added' },
  'memo.link.removed': { id: 'auditActions.memo.link.removed', defaultMessage: 'Link between memos removed' },
  'memo.marks.changed': {
    id: 'auditActions.memo.marks.changed',
    defaultMessage: "Private marks on a memo's document changed",
  },
  'memo.meeting.allowed': {
    id: 'auditActions.memo.meeting.allowed',
    defaultMessage: 'Memo opened to people at a meeting',
  },
  'memo.meeting.asked': {
    id: 'auditActions.memo.meeting.asked',
    defaultMessage: 'Asked whether a meeting may see a memo',
  },
  'memo.meeting.refused': {
    id: 'auditActions.memo.meeting.refused',
    defaultMessage: 'Memo kept closed to people at a meeting',
  },
  'memo.mentioned': { id: 'auditActions.memo.mentioned', defaultMessage: 'Person mentioned on a memo' },
  'memo.note.corrected': { id: 'auditActions.memo.note.corrected', defaultMessage: 'Note on a memo corrected' },
  'memo.note.posted': { id: 'auditActions.memo.note.posted', defaultMessage: 'Note posted on a memo' },
  'memo.numbered': { id: 'auditActions.memo.numbered', defaultMessage: 'Memo numbered' },
  'memo.numbering.started': {
    id: 'auditActions.memo.numbering.started',
    defaultMessage: "Memo numbering's starting number set",
  },
  'memo.reader.forum_added': {
    id: 'auditActions.memo.reader.forumAdded',
    defaultMessage: 'Committee given access to a memo',
  },
  'memo.reader.forum_retired': {
    id: 'auditActions.memo.reader.forumRetired',
    defaultMessage: "Committee's access to a memo ended",
  },
  'memo.reminder.sent': { id: 'auditActions.memo.reminder.sent', defaultMessage: 'Reminder about a memo sent' },
  'memo.rendition.created': { id: 'auditActions.memo.rendition.created', defaultMessage: "Memo's approved PDF made" },
  'memo.rendition.failed': {
    id: 'auditActions.memo.rendition.failed',
    defaultMessage: "Memo's approved PDF could not be made",
  },
  'memo.rendition.mismatch': {
    id: 'auditActions.memo.rendition.mismatch',
    defaultMessage: "Memo's approved PDF does not match its record",
  },
  'memo.rendition.requested': {
    id: 'auditActions.memo.rendition.requested',
    defaultMessage: "Memo's approved PDF asked for",
  },
  'memo.rendition.retention_extended': {
    id: 'auditActions.memo.rendition.retentionExtended',
    defaultMessage: "Memo's approved PDF kept for longer",
  },
  'memo.rendition.superseded': {
    id: 'auditActions.memo.rendition.superseded',
    defaultMessage: "Memo's approved PDF replaced",
  },
  'memo.rendition.verified': {
    id: 'auditActions.memo.rendition.verified',
    defaultMessage: "Memo's approved PDF checked",
  },
  'memo.restored': { id: 'auditActions.memo.restored', defaultMessage: 'Discarded draft memo restored' },
  'memo.route.updated': { id: 'auditActions.memo.route.updated', defaultMessage: "Memo's route changed" },
  'memo.share.expired': { id: 'auditActions.memo.share.expired', defaultMessage: 'Shared access to a memo ran out' },
  'memo.share.granted': { id: 'auditActions.memo.share.granted', defaultMessage: 'Memo shared' },
  'memo.share.revoked': { id: 'auditActions.memo.share.revoked', defaultMessage: 'Shared access to a memo taken away' },
  'memo.signature_places.updated': {
    id: 'auditActions.memo.signaturePlaces.updated',
    defaultMessage: 'Signature places on a memo changed',
  },
  'memo.type.created': { id: 'auditActions.memo.type.created', defaultMessage: 'Memo type added' },
  'memo.type.draft_created': {
    id: 'auditActions.memo.type.draftCreated',
    defaultMessage: 'Memo type: new draft started',
  },
  'memo.type.draft_updated': { id: 'auditActions.memo.type.draftUpdated', defaultMessage: 'Memo type draft saved' },
  'memo.type.published': { id: 'auditActions.memo.type.published', defaultMessage: 'Memo type version published' },
  'memo.type.sent_back': { id: 'auditActions.memo.type.sentBack', defaultMessage: 'Memo type version sent back' },
  'memo.type.submitted': {
    id: 'auditActions.memo.type.submitted',
    defaultMessage: 'Memo type version sent for review',
  },
  'memo.type.template_previewed': {
    id: 'auditActions.memo.type.templatePreviewed',
    defaultMessage: 'Memo template previewed',
  },
  'memo.type.template_removed': {
    id: 'auditActions.memo.type.templateRemoved',
    defaultMessage: 'Memo template removed',
  },
  'memo.type.template_uploaded': {
    id: 'auditActions.memo.type.templateUploaded',
    defaultMessage: 'Memo template uploaded',
  },
  'memo.type.updated': { id: 'auditActions.memo.type.updated', defaultMessage: 'Memo type changed' },
  'memo.type_pinned': { id: 'auditActions.memo.typePinned', defaultMessage: "Memo tied to its type's version" },
  'memo.updated': { id: 'auditActions.memo.updated', defaultMessage: 'Memo changed' },
  'memo.watch.added': { id: 'auditActions.memo.watch.added', defaultMessage: 'Memo watched' },
  'memo.watch.removed': { id: 'auditActions.memo.watch.removed', defaultMessage: 'Memo no longer watched' },
  'memo.watch.settings_changed': {
    id: 'auditActions.memo.watch.settingsChanged',
    defaultMessage: 'Watch settings changed',
  },
  'minutes.approval.checked': {
    id: 'auditActions.minutes.approval.checked',
    defaultMessage: 'Minutes approval records checked',
  },
  'minutes.approved_at_meeting': {
    id: 'auditActions.minutes.approvedAtMeeting',
    defaultMessage: 'Minutes approved at a meeting',
  },
  'minutes.circulated': { id: 'auditActions.minutes.circulated', defaultMessage: 'Minutes sent to members' },
  'minutes.circulation_ended': {
    id: 'auditActions.minutes.circulationEnded',
    defaultMessage: 'Time to read the minutes ended',
  },
  'minutes.comment.added': { id: 'auditActions.minutes.comment.added', defaultMessage: 'Comment on the minutes added' },
  'minutes.comment.responded': {
    id: 'auditActions.minutes.comment.responded',
    defaultMessage: 'Comment on the minutes answered',
  },
  'minutes.comments_requested': {
    id: 'auditActions.minutes.commentsRequested',
    defaultMessage: 'Comments on the minutes asked for',
  },
  'minutes.confirmed': { id: 'auditActions.minutes.confirmed', defaultMessage: 'Minutes confirmed by a member' },
  'minutes.consent.decided': {
    id: 'auditActions.minutes.consent.decided',
    defaultMessage: 'Item without discussion decided',
  },
  'minutes.copies.refused': {
    id: 'auditActions.minutes.copies.refused',
    defaultMessage: 'Copies of the minutes refused',
  },
  'minutes.copy.built': { id: 'auditActions.minutes.copy.built', defaultMessage: 'Copy of the minutes made' },
  'minutes.copy.failed': {
    id: 'auditActions.minutes.copy.failed',
    defaultMessage: 'Copy of the minutes could not be made',
  },
  'minutes.copy.mismatch': {
    id: 'auditActions.minutes.copy.mismatch',
    defaultMessage: 'Copy of the minutes does not match its record',
  },
  'minutes.copy.opened': { id: 'auditActions.minutes.copy.opened', defaultMessage: 'Copy of the minutes opened' },
  'minutes.copy.verified': { id: 'auditActions.minutes.copy.verified', defaultMessage: 'Copy of the minutes checked' },
  'minutes.correction.approved': {
    id: 'auditActions.minutes.correction.approved',
    defaultMessage: 'Correction to the minutes approved',
  },
  'minutes.correction.declined': {
    id: 'auditActions.minutes.correction.declined',
    defaultMessage: 'Correction to the minutes declined',
  },
  'minutes.correction.proposed': {
    id: 'auditActions.minutes.correction.proposed',
    defaultMessage: 'Correction to the minutes proposed',
  },
  'minutes.created': { id: 'auditActions.minutes.created', defaultMessage: 'Minutes started' },
  'minutes.deadline_changed': {
    id: 'auditActions.minutes.deadlineChanged',
    defaultMessage: 'Minutes deadline changed',
  },
  'minutes.decision.corrected': {
    id: 'auditActions.minutes.decision.corrected',
    defaultMessage: 'Decision in the minutes corrected',
  },
  'minutes.decision.recorded': {
    id: 'auditActions.minutes.decision.recorded',
    defaultMessage: 'Decision recorded in the minutes',
  },
  'minutes.decision.release_failed': {
    id: 'auditActions.minutes.decision.releaseFailed',
    defaultMessage: 'Decision could not be sent out',
  },
  'minutes.decision.released': { id: 'auditActions.minutes.decision.released', defaultMessage: 'Decision sent out' },
  'minutes.draft.failed': {
    id: 'auditActions.minutes.draft.failed',
    defaultMessage: 'Draft minutes could not be made',
  },
  'minutes.draft.generated': { id: 'auditActions.minutes.draft.generated', defaultMessage: 'Draft minutes made' },
  'minutes.draft.item_regenerated': {
    id: 'auditActions.minutes.draft.itemRegenerated',
    defaultMessage: 'Item in the draft minutes made again',
  },
  'minutes.draft.item_restored': {
    id: 'auditActions.minutes.draft.itemRestored',
    defaultMessage: 'Item in the draft minutes restored',
  },
  'minutes.draft.requested': { id: 'auditActions.minutes.draft.requested', defaultMessage: 'Draft minutes asked for' },
  'minutes.extract.failed': {
    id: 'auditActions.minutes.extract.failed',
    defaultMessage: 'Extract of the minutes could not be made',
  },
  'minutes.extract.issued': {
    id: 'auditActions.minutes.extract.issued',
    defaultMessage: 'Certified extract of the minutes issued',
  },
  'minutes.extract.mismatch': {
    id: 'auditActions.minutes.extract.mismatch',
    defaultMessage: 'Extract of the minutes does not match its record',
  },
  'minutes.extract.opened': {
    id: 'auditActions.minutes.extract.opened',
    defaultMessage: 'Extract of the minutes opened',
  },
  'minutes.extract.requested': {
    id: 'auditActions.minutes.extract.requested',
    defaultMessage: 'Extract of the minutes asked for',
  },
  'minutes.extract.verified': {
    id: 'auditActions.minutes.extract.verified',
    defaultMessage: 'Extract of the minutes checked',
  },
  'minutes.linked_to_meeting': {
    id: 'auditActions.minutes.linkedToMeeting',
    defaultMessage: 'Minutes put on a later meeting for approval',
  },
  'minutes.notes.saved': { id: 'auditActions.minutes.notes.saved', defaultMessage: 'Meeting notes saved' },
  'minutes.record.checked': { id: 'auditActions.minutes.record.checked', defaultMessage: 'Minutes record checked' },
  'minutes.record.created': { id: 'auditActions.minutes.record.created', defaultMessage: 'Minutes record made' },
  'minutes.record.failed': {
    id: 'auditActions.minutes.record.failed',
    defaultMessage: 'Minutes record could not be made',
  },
  'minutes.record.mismatch': {
    id: 'auditActions.minutes.record.mismatch',
    defaultMessage: 'Minutes record does not match its fingerprint',
  },
  'minutes.record.requested': {
    id: 'auditActions.minutes.record.requested',
    defaultMessage: 'Minutes record asked for',
  },
  'minutes.record.retried': { id: 'auditActions.minutes.record.retried', defaultMessage: 'Minutes record tried again' },
  'minutes.record.superseded': {
    id: 'auditActions.minutes.record.superseded',
    defaultMessage: 'Minutes record replaced',
  },
  'minutes.record.verified': {
    id: 'auditActions.minutes.record.verified',
    defaultMessage: 'Minutes record proved unchanged',
  },
  'minutes.reminded.comments_closing': {
    id: 'auditActions.minutes.reminded.commentsClosing',
    defaultMessage: 'Reminder that comments close soon sent',
  },
  'minutes.reminded.confirmation': {
    id: 'auditActions.minutes.reminded.confirmation',
    defaultMessage: 'Reminder to confirm the minutes sent',
  },
  'minutes.reminded.draft_overdue': {
    id: 'auditActions.minutes.reminded.draftOverdue',
    defaultMessage: 'Reminder that draft minutes are late sent',
  },
  'minutes.reminded.record_failed': {
    id: 'auditActions.minutes.reminded.recordFailed',
    defaultMessage: 'Warning that the minutes record failed sent',
  },
  'minutes.resolution.counter_started': {
    id: 'auditActions.minutes.resolution.counterStarted',
    defaultMessage: "Resolution numbering's starting number set",
  },
  'minutes.resolution.numbered': {
    id: 'auditActions.minutes.resolution.numbered',
    defaultMessage: 'Resolution numbered',
  },
  'minutes.resolution.voided': {
    id: 'auditActions.minutes.resolution.voided',
    defaultMessage: 'Resolution number cancelled',
  },
  'minutes.returned_to_draft': {
    id: 'auditActions.minutes.returnedToDraft',
    defaultMessage: 'Minutes returned to draft',
  },
  'minutes.review.agreed': { id: 'auditActions.minutes.review.agreed', defaultMessage: 'Minutes agreed by a reviewer' },
  'minutes.review.returned': {
    id: 'auditActions.minutes.review.returned',
    defaultMessage: 'Minutes sent back by a reviewer',
  },
  'minutes.sent_for_review': { id: 'auditActions.minutes.sentForReview', defaultMessage: 'Minutes sent for review' },
  'minutes.structure.checked': {
    id: 'auditActions.minutes.structure.checked',
    defaultMessage: 'Layout of the minutes checked',
  },
  'minutes.withdrawn': { id: 'auditActions.minutes.withdrawn', defaultMessage: 'Minutes withdrawn' },
  'notification.smtp.changed': { id: 'auditActions.notification.smtp.changed', defaultMessage: 'Mail server changed' },
  'notification.smtp.removed': { id: 'auditActions.notification.smtp.removed', defaultMessage: 'Mail server removed' },
  'notification.smtp.tested': { id: 'auditActions.notification.smtp.tested', defaultMessage: 'Test email sent' },
  'org.assignment.cancelled': {
    id: 'auditActions.org.assignment.cancelled',
    defaultMessage: 'Position assignment cancelled',
  },
  'org.assignment.created': { id: 'auditActions.org.assignment.created', defaultMessage: 'Person put in a position' },
  'org.assignment.ended': {
    id: 'auditActions.org.assignment.ended',
    defaultMessage: "Person's time in a position ended",
  },
  'org.assignment.updated': {
    id: 'auditActions.org.assignment.updated',
    defaultMessage: 'Position assignment changed',
  },
  'org.legal_entity.closed': { id: 'auditActions.org.legalEntity.closed', defaultMessage: 'Legal entity closed' },
  'org.legal_entity.created': { id: 'auditActions.org.legalEntity.created', defaultMessage: 'Legal entity added' },
  'org.legal_entity.updated': { id: 'auditActions.org.legalEntity.updated', defaultMessage: 'Legal entity changed' },
  'org.position.closed': { id: 'auditActions.org.position.closed', defaultMessage: 'Position closed' },
  'org.position.created': { id: 'auditActions.org.position.created', defaultMessage: 'Position added' },
  'org.position.updated': { id: 'auditActions.org.position.updated', defaultMessage: 'Position changed' },
  'org.reporting_line.cancelled': {
    id: 'auditActions.org.reportingLine.cancelled',
    defaultMessage: 'Reporting line cancelled',
  },
  'org.reporting_line.created': {
    id: 'auditActions.org.reportingLine.created',
    defaultMessage: 'Reporting line added',
  },
  'org.reporting_line.updated': {
    id: 'auditActions.org.reportingLine.updated',
    defaultMessage: 'Reporting line changed',
  },
  'org.unit.closed': { id: 'auditActions.org.unit.closed', defaultMessage: 'Unit closed' },
  'org.unit.created': { id: 'auditActions.org.unit.created', defaultMessage: 'Unit added' },
  'org.unit.moved': { id: 'auditActions.org.unit.moved', defaultMessage: 'Unit moved' },
  'org.unit.updated': { id: 'auditActions.org.unit.updated', defaultMessage: 'Unit changed' },
  'platform.operator.activated': {
    id: 'auditActions.platform.operator.activated',
    defaultMessage: 'Operator set up their account',
  },
  'platform.operator.invited': { id: 'auditActions.platform.operator.invited', defaultMessage: 'Operator invited' },
  'platform.operator.locked': { id: 'auditActions.platform.operator.locked', defaultMessage: 'Operator locked' },
  'platform.operator.mfa_enrolled': {
    id: 'auditActions.platform.operator.mfaEnrolled',
    defaultMessage: 'Operator set up two-step sign-in',
  },
  'platform.operator.sign_in_failed': {
    id: 'auditActions.platform.operator.signInFailed',
    defaultMessage: 'Operator sign-in failed',
  },
  'platform.operator.signed_in': {
    id: 'auditActions.platform.operator.signedIn',
    defaultMessage: 'Operator signed in',
  },
  'room.closed': { id: 'auditActions.room.closed', defaultMessage: 'Review room closed' },
  'room.created': { id: 'auditActions.room.created', defaultMessage: 'Review room added' },
  'room.extended': { id: 'auditActions.room.extended', defaultMessage: 'Review room kept open for longer' },
  'room.invitees.changed': {
    id: 'auditActions.room.invitees.changed',
    defaultMessage: 'People in a review room changed',
  },
  'room.opened': { id: 'auditActions.room.opened', defaultMessage: 'Review room opened' },
  'room.reminded': { id: 'auditActions.room.reminded', defaultMessage: 'Reminder about a review room sent' },
  'room.signoff': { id: 'auditActions.room.signoff', defaultMessage: 'Review room signed off' },
  'room.withdrawn': { id: 'auditActions.room.withdrawn', defaultMessage: 'Review room withdrawn' },
  'search.decisions.backfilled': {
    id: 'auditActions.search.decisions.backfilled',
    defaultMessage: 'Older decisions added to the register',
  },
  'search.decisions.exported': { id: 'auditActions.search.decisions.exported', defaultMessage: 'Decisions exported' },
  'search.decisions.performed': { id: 'auditActions.search.decisions.performed', defaultMessage: 'Decisions searched' },
  'search.deleted': { id: 'auditActions.search.deleted', defaultMessage: 'Saved search deleted' },
  'search.performed': { id: 'auditActions.search.performed', defaultMessage: 'Memos searched' },
  'search.saved': { id: 'auditActions.search.saved', defaultMessage: 'Search saved' },
  'search.updated': { id: 'auditActions.search.updated', defaultMessage: 'Saved search changed' },
  'signature.anchor.added': { id: 'auditActions.signature.anchor.added', defaultMessage: 'Trusted certificate added' },
  'signature.anchor.retired': {
    id: 'auditActions.signature.anchor.retired',
    defaultMessage: 'Trusted certificate retired',
  },
  'signature.applied': { id: 'auditActions.signature.applied', defaultMessage: 'Document signed' },
  'signature.checked': { id: 'auditActions.signature.checked', defaultMessage: 'Signature checked' },
  'signature.credential.imported': {
    id: 'auditActions.signature.credential.imported',
    defaultMessage: 'Signing certificate added',
  },
  'signature.credential.retired': {
    id: 'auditActions.signature.credential.retired',
    defaultMessage: 'Signing certificate retired',
  },
  'signature.document.opened': {
    id: 'auditActions.signature.document.opened',
    defaultMessage: 'Document to sign opened',
  },
  'signature.failed': { id: 'auditActions.signature.failed', defaultMessage: 'Document could not be signed' },
  'signature.fixity.mismatch': {
    id: 'auditActions.signature.fixity.mismatch',
    defaultMessage: 'Signed document does not match its record',
  },
  'signature.fixity.verified': {
    id: 'auditActions.signature.fixity.verified',
    defaultMessage: 'Signed document proved unchanged',
  },
  'signature.request.cancelled': {
    id: 'auditActions.signature.request.cancelled',
    defaultMessage: 'Request for signatures cancelled',
  },
  'signature.request.completed': {
    id: 'auditActions.signature.request.completed',
    defaultMessage: 'All signatures collected',
  },
  'signature.request.opened': { id: 'auditActions.signature.request.opened', defaultMessage: 'Signatures asked for' },
  'signature.request.superseded': {
    id: 'auditActions.signature.request.superseded',
    defaultMessage: 'Request for signatures replaced',
  },
  'signature.sign.authorised': {
    id: 'auditActions.signature.sign.authorised',
    defaultMessage: 'Signer confirmed their identity',
  },
  'signature.slot.named': { id: 'auditActions.signature.slot.named', defaultMessage: 'Signer named' },
  'tenant.created': { id: 'auditActions.tenant.created', defaultMessage: 'Organisation added' },
  'tenant.first_admin.invited': {
    id: 'auditActions.tenant.firstAdmin.invited',
    defaultMessage: "Organisation's first administrator invited",
  },
  'tenant.renamed': { id: 'auditActions.tenant.renamed', defaultMessage: 'Organisation renamed' },
  'tenant.resumed': { id: 'auditActions.tenant.resumed', defaultMessage: 'Organisation resumed' },
  'tenant.setting.changed': { id: 'auditActions.tenant.setting.changed', defaultMessage: 'Setting changed' },
  'tenant.setting.created': { id: 'auditActions.tenant.setting.created', defaultMessage: 'Setting made' },
  'tenant.setting.deleted': {
    id: 'auditActions.tenant.setting.deleted',
    defaultMessage: 'Setting put back to its default',
  },
  'tenant.suspended': { id: 'auditActions.tenant.suspended', defaultMessage: 'Organisation suspended' },
  'tenant.term.changed': { id: 'auditActions.tenant.term.changed', defaultMessage: "Organisation's own word changed" },
  'user.director_mode.changed': {
    id: 'auditActions.user.directorMode.changed',
    defaultMessage: 'Simple view switched on or off',
  },
  'vote.awaiting_casting_vote': {
    id: 'auditActions.vote.awaitingCastingVote',
    defaultMessage: 'Vote waits for the casting vote',
  },
  'vote.ballot_seal_broken': { id: 'auditActions.vote.ballotSealBroken', defaultMessage: 'Vote found altered' },
  'vote.cancelled': { id: 'auditActions.vote.cancelled', defaultMessage: 'Vote cancelled' },
  'vote.casting_cast': { id: 'auditActions.vote.castingCast', defaultMessage: 'Casting vote given' },
  'vote.closed': { id: 'auditActions.vote.closed', defaultMessage: 'Vote closed' },
  'vote.motion_changed': { id: 'auditActions.vote.motionChanged', defaultMessage: 'Text put to the vote changed' },
  'vote.opened': { id: 'auditActions.vote.opened', defaultMessage: 'Vote opened' },
  'vote.prepared': { id: 'auditActions.vote.prepared', defaultMessage: 'Vote prepared' },
  'vote.secret_key_destroyed': {
    id: 'auditActions.vote.secretKeyDestroyed',
    defaultMessage: 'Secret ballot sealed for good',
  },
  'vote.written_decision.opened': {
    id: 'auditActions.vote.writtenDecision.opened',
    defaultMessage: 'Written decision opened to print',
  },
  'workflow.calendar.day_removed': {
    id: 'auditActions.workflow.calendar.dayRemoved',
    defaultMessage: 'Holiday or special day removed',
  },
  'workflow.calendar.day_set': {
    id: 'auditActions.workflow.calendar.daySet',
    defaultMessage: 'Holiday or special day set',
  },
  'workflow.calendar.updated': {
    id: 'auditActions.workflow.calendar.updated',
    defaultMessage: 'Working hours changed',
  },
  'workflow.definition.created': { id: 'auditActions.workflow.definition.created', defaultMessage: 'Workflow added' },
  'workflow.definition.draft_created': {
    id: 'auditActions.workflow.definition.draftCreated',
    defaultMessage: 'Workflow: new draft started',
  },
  'workflow.definition.draft_updated': {
    id: 'auditActions.workflow.definition.draftUpdated',
    defaultMessage: 'Workflow draft saved',
  },
  'workflow.definition.published': {
    id: 'auditActions.workflow.definition.published',
    defaultMessage: 'Workflow version published',
  },
  'workflow.definition.retired': {
    id: 'auditActions.workflow.definition.retired',
    defaultMessage: 'Workflow version retired',
  },
  'workflow.definition.sent_back': {
    id: 'auditActions.workflow.definition.sentBack',
    defaultMessage: 'Workflow version sent back',
  },
  'workflow.definition.submitted': {
    id: 'auditActions.workflow.definition.submitted',
    defaultMessage: 'Workflow version sent for review',
  },
  'workflow.doa.created': {
    id: 'auditActions.workflow.doa.created',
    defaultMessage: 'Delegation of authority: new draft started',
  },
  'workflow.doa.draft_updated': {
    id: 'auditActions.workflow.doa.draftUpdated',
    defaultMessage: 'Delegation of authority draft saved',
  },
  'workflow.doa.published': {
    id: 'auditActions.workflow.doa.published',
    defaultMessage: 'Delegation of authority version published',
  },
  'workflow.doa.sent_back': {
    id: 'auditActions.workflow.doa.sentBack',
    defaultMessage: 'Delegation of authority version sent back',
  },
  'workflow.doa.submitted': {
    id: 'auditActions.workflow.doa.submitted',
    defaultMessage: 'Delegation of authority sent for review',
  },
  'workflow.forum.decided': { id: 'auditActions.workflow.forum.decided', defaultMessage: 'Committee step decided' },
  'workflow.forum.declined': { id: 'auditActions.workflow.forum.declined', defaultMessage: 'Committee step declined' },
  'workflow.instance.cancelled': {
    id: 'auditActions.workflow.instance.cancelled',
    defaultMessage: 'Approval route cancelled',
  },
  'workflow.instance.ended': { id: 'auditActions.workflow.instance.ended', defaultMessage: 'Approval route finished' },
  'workflow.instance.migrated': {
    id: 'auditActions.workflow.instance.migrated',
    defaultMessage: 'Approval route moved to a new workflow version',
  },
  'workflow.instance.recalled': {
    id: 'auditActions.workflow.instance.recalled',
    defaultMessage: 'Called back by the author',
  },
  'workflow.instance.resubmitted': {
    id: 'auditActions.workflow.instance.resubmitted',
    defaultMessage: 'Submitted again',
  },
  'workflow.instance.started': {
    id: 'auditActions.workflow.instance.started',
    defaultMessage: 'Submitted for approval',
  },
  'workflow.instance.withdrawn': {
    id: 'auditActions.workflow.instance.withdrawn',
    defaultMessage: 'Withdrawn by the author',
  },
  'workflow.queue.created': { id: 'auditActions.workflow.queue.created', defaultMessage: 'Queue added' },
  'workflow.queue.updated': { id: 'auditActions.workflow.queue.updated', defaultMessage: 'Queue changed' },
  'workflow.substitution.applied': {
    id: 'auditActions.workflow.substitution.applied',
    defaultMessage: 'Open tasks moved to a substitute',
  },
  'workflow.substitution.created': {
    id: 'auditActions.workflow.substitution.created',
    defaultMessage: 'Substitution added',
  },
  'workflow.substitution.ended': {
    id: 'auditActions.workflow.substitution.ended',
    defaultMessage: 'Substitution ended',
  },
  'workflow.task.answered': { id: 'auditActions.workflow.task.answered', defaultMessage: 'Question answered' },
  'workflow.task.approved': { id: 'auditActions.workflow.task.approved', defaultMessage: 'Step approved' },
  'workflow.task.asked': { id: 'auditActions.workflow.task.asked', defaultMessage: 'Question asked' },
  'workflow.task.blocked': {
    id: 'auditActions.workflow.task.blocked',
    defaultMessage: 'Step blocked: approver cannot act',
  },
  'workflow.task.claimed': { id: 'auditActions.workflow.task.claimed', defaultMessage: 'Step taken from a queue' },
  'workflow.task.delegated': { id: 'auditActions.workflow.task.delegated', defaultMessage: 'Step delegated' },
  'workflow.task.escalated': { id: 'auditActions.workflow.task.escalated', defaultMessage: 'Step escalated' },
  'workflow.task.forum_asked': {
    id: 'auditActions.workflow.task.forumAsked',
    defaultMessage: 'Committee asked to decide a step',
  },
  'workflow.task.forwarded': { id: 'auditActions.workflow.task.forwarded', defaultMessage: 'Step forwarded' },
  'workflow.task.opinion_given': { id: 'auditActions.workflow.task.opinionGiven', defaultMessage: 'Opinion given' },
  'workflow.task.reassigned': {
    id: 'auditActions.workflow.task.reassigned',
    defaultMessage: 'Step given to another approver',
  },
  'workflow.task.recommended': { id: 'auditActions.workflow.task.recommended', defaultMessage: 'Step recommended' },
  'workflow.task.recused': { id: 'auditActions.workflow.task.recused', defaultMessage: 'Approver stepped aside' },
  'workflow.task.referred': {
    id: 'auditActions.workflow.task.referred',
    defaultMessage: 'Step referred for an opinion',
  },
  'workflow.task.rejected': { id: 'auditActions.workflow.task.rejected', defaultMessage: 'Step rejected' },
  'workflow.task.released': {
    id: 'auditActions.workflow.task.released',
    defaultMessage: 'Step given back to its queue',
  },
  'workflow.task.returned': { id: 'auditActions.workflow.task.returned', defaultMessage: 'Returned to the author' },
  'workflow.task.sent_back': {
    id: 'auditActions.workflow.task.sentBack',
    defaultMessage: 'Sent back to an earlier step',
  },
})

/** The kinds of actions, by the codes' first word: the Action filter offers each as a whole. */
const groups = defineMessages({
  actions: { id: 'auditActions.group.actions', defaultMessage: 'Actions' },
  authz: { id: 'auditActions.group.authz', defaultMessage: 'Roles and clearance' },
  ballot: { id: 'auditActions.group.ballot', defaultMessage: 'Votes cast' },
  book: { id: 'auditActions.group.book', defaultMessage: 'Board books' },
  circulation: { id: 'auditActions.group.circulation', defaultMessage: 'Decisions without a meeting' },
  distribution: { id: 'auditActions.group.distribution', defaultMessage: 'Distribution lists' },
  docedit: { id: 'auditActions.group.docedit', defaultMessage: 'Document editor' },
  file: { id: 'auditActions.group.file', defaultMessage: 'Files' },
  forum: { id: 'auditActions.group.forum', defaultMessage: 'Committees and papers' },
  identity: { id: 'auditActions.group.identity', defaultMessage: 'Sign-in and users' },
  import: { id: 'auditActions.group.import', defaultMessage: 'Imports' },
  meeting: { id: 'auditActions.group.meeting', defaultMessage: 'Meetings' },
  memo: { id: 'auditActions.group.memo', defaultMessage: 'Memos' },
  minutes: { id: 'auditActions.group.minutes', defaultMessage: 'Minutes' },
  notification: { id: 'auditActions.group.notification', defaultMessage: 'Mail server' },
  org: { id: 'auditActions.group.org', defaultMessage: 'Organisation structure' },
  platform: { id: 'auditActions.group.platform', defaultMessage: 'Operators' },
  room: { id: 'auditActions.group.room', defaultMessage: 'Review rooms' },
  search: { id: 'auditActions.group.search', defaultMessage: 'Searches' },
  signature: { id: 'auditActions.group.signature', defaultMessage: 'Signatures' },
  tenant: { id: 'auditActions.group.tenant', defaultMessage: 'Organisation and its settings' },
  vote: { id: 'auditActions.group.vote', defaultMessage: 'Votes' },
  workflow: { id: 'auditActions.group.workflow', defaultMessage: 'Workflows and approvals' },
})

/** The filter's name; the field in it reads "Find a recorded action". */
export const actionFilterName = defineMessage({ id: 'auditActions.filter', defaultMessage: 'Recorded action' })

/** How many the filter shows at a time: every kind, and the words find the rest. */
export const ACTIONS_SHOWN = 24

const everything = defineMessages<{ all: { group: string } }>({
  all: { id: 'auditActions.everything', defaultMessage: '{group}: everything' },
})

/** The codes with words, for the test against the contract. */
export const KNOWN_ACTIONS: readonly string[] = Object.keys(actions)

/** What the filter holds in words: a kind as a whole ("book.") or one action. */
export function actionFilterText(intl: IntlShape, value: string): string {
  return actionChoices(intl).find((choice) => choice.value === value)?.label ?? value
}

/** An action in words; one this page does not know yet is read from its code ("Memo · Something new"). */
export function actionText(intl: IntlShape, code: string): string {
  if (Object.hasOwn(actions, code)) return intl.formatMessage(actions[code as keyof typeof actions])
  return code.split('.').map(humanised).join(' · ')
}

/**
 * The Action filter's choices: each kind as a whole (its value is the codes' beginning, which is what the server matches),
 * then every action by its words. [only] keeps the kinds one page can hold (the platform's audit).
 */
export function actionChoices(intl: IntlShape, only?: readonly string[]): FilterChoice[] {
  const wanted = (group: string) => !only || only.includes(group)
  const byLabel = (a: FilterChoice, b: FilterChoice) => a.label.localeCompare(b.label, intl.locale)
  const kinds = Object.entries(groups)
    .filter(([group]) => wanted(group))
    .map(([group, message]) => ({
      value: `${group}.`,
      label: intl.formatMessage(everything.all, { group: intl.formatMessage(message) }),
    }))
  const each = Object.entries(actions)
    .filter(([code]) => wanted(code.slice(0, code.indexOf('.'))))
    .map(([code, message]) => ({ value: code, label: intl.formatMessage(message) }))
  return [...kinds.sort(byLabel), ...each.sort(byLabel)]
}
