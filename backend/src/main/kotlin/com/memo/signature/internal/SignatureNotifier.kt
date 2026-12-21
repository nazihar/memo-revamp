package com.memo.signature.internal

import com.memo.notification.NotificationContext
import com.memo.notification.NotificationContextSource
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRef
import com.memo.notification.Notifications
import com.memo.notification.RecipientLookup
import com.memo.signature.SignableSource
import com.memo.signature.SignatureRole
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Tells signers and secretaries about a request (design E06 §2, ADR-0030), in the caller's transaction. Ids and codes only:
 * the committee's name, the meeting's date, the document's kind and the slot's role, never a title or the document's label;
 * the second line (the meeting's name) is read when the list is read ([SignatureNotificationContexts]). The actor is never
 * told of their own step.
 */
@Component
class SignatureNotifier(
    private val recipients: RecipientLookup,
    private val notifications: Notifications,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
    private val documents: SignableRegistry,
) {
    /**
     * `SIGNATURE_REQUESTED` to each slot's named signer, or (an open slot) to everyone [SignableDocuments.eligible] for its
     * role, each once with the first role they may sign in.
     */
    fun requested(
        request: RequestRow,
        slots: List<SlotRow>,
        source: SignableSource,
        except: UUID?,
    ) {
        val docs = documents.of(request.subject.kind)
        val told = linkedMapOf<UUID, SignatureRole>()
        slots.forEach { slot ->
            val people = slot.signerId?.let(::setOf) ?: docs.eligible(request.subject, slot.role).sorted()
            people.forEach { told.putIfAbsent(it, slot.role) }
        }
        told.forEach { (user, role) ->
            if (user != except) notify(user, NotificationKind.SIGNATURE_REQUESTED, request, source, mapOf("role" to role.name))
        }
    }

    /** `SIGNATURE_COMPLETED` to the committee's secretaries able to sign (the signing job, T4, calls it on the last slot). */
    fun completed(
        request: RequestRow,
        source: SignableSource,
    ) {
        documents
            .of(request.subject.kind)
            .eligible(request.subject, SignatureRole.SECRETARY)
            .sorted()
            .forEach { notify(it, NotificationKind.SIGNATURE_COMPLETED, request, source, emptyMap()) }
    }

    private fun notify(
        user: UUID,
        kind: NotificationKind,
        request: RequestRow,
        source: SignableSource,
        details: Map<String, String>,
    ) {
        val recipient = recipients.recipient(user) ?: return
        val tenant = registry.current()
        val params =
            details +
                mapOf(
                    REQUEST to request.id.toString(),
                    "document" to request.subject.kind.name,
                    "committee" to source.committee,
                    "date" to source.meetingDate.toString(),
                    "organisation" to tenant?.name.orEmpty(),
                    "link" to (tenant?.let { tenancy.publicUrl(it.slug) }.orEmpty() + source.link),
                )
        notifications.notify(recipient, kind, params, source.link)
    }

    companion object {
        /** The request's id in a notice's parameters: the context source finds it there. */
        const val REQUEST = "request"
    }
}

/**
 * The second line of signature notices (ADR-0074): the meeting's name, for a reader who may read the document now (by the
 * subject's own rule, or as one of the request's signers). Nothing for anyone else; never a title.
 */
@Component
class SignatureNotificationContexts(
    private val store: SignatureRequestStore,
    private val documents: SignableRegistry,
) : NotificationContextSource {
    override val kinds: Set<NotificationKind> = setOf(NotificationKind.SIGNATURE_REQUESTED, NotificationKind.SIGNATURE_COMPLETED)

    override fun contexts(
        reader: UUID,
        items: List<NotificationRef>,
    ): Map<UUID, NotificationContext> {
        val requestOf = items.mapNotNull { item -> item.paramId(SignatureNotifier.REQUEST)?.let { item.id to it } }.toMap()
        val requests =
            requestOf.values
                .toSet()
                .mapNotNull(store::find)
                .associateBy { it.id }
        val signers =
            store
                .slots(requests.keys)
                .filter { it.signerId == reader }
                .map { it.requestId }
                .toSet()
        val names = mutableMapOf<UUID, String?>()
        return requestOf
            .mapNotNull { (item, requestId) ->
                val request = requests[requestId] ?: return@mapNotNull null
                val name =
                    names.getOrPut(request.id) {
                        val docs = documents.of(request.subject.kind)
                        val reads = request.id in signers || docs.access(request.subject).read
                        docs.source(request.subject)?.meetingName?.takeIf { reads }
                    }
                name?.let { item to NotificationContext(meeting = it) }
            }.toMap()
    }
}
