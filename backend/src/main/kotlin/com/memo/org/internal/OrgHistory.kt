package com.memo.org.internal

import com.memo.audit.AuditObjectEntry
import com.memo.audit.AuditPosition
import com.memo.audit.AuditTrail
import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.common.authz.Resource
import com.memo.identity.UserSummaries
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.Base64
import java.util.UUID

/**
 * The change history of a unit or position from the audit trail (design E04 §6, E06-e, E06-f): readable with
 * `audit.read`, or by whoever may manage the object. A position's history also holds its assignments' and reporting
 * lines' entries, newest first, a keyset page at a time. Inside a tenant transaction.
 */
@Component
class OrgHistory(
    private val units: OrgUnits,
    private val positions: Positions,
    private val assignments: AssignmentStore,
    private val lines: ReportingLineStore,
    private val users: UserSummaries,
    private val trail: AuditTrail,
    private val policy: Policy,
) {
    /** The object's own entries, newest first, at most [limit] (the first contract, kept for old clients). */
    fun list(
        type: String,
        id: UUID,
        limit: Int,
    ): List<HistoryEntryResponse> {
        authorise(type, id)
        val objectType = "org.$type"
        return views(trail.history(objectType, id.toString(), limit).map { AuditObjectEntry(NO_POSITION, objectType, id.toString(), it) })
    }

    /** A page of the object's history (for a position, with its assignments and reporting lines) after [cursor]. */
    fun page(
        type: String,
        id: UUID,
        cursor: String?,
        limit: Int,
    ): HistoryPageResponse {
        val after = cursor?.let(::decode)
        authorise(type, id)
        val objects =
            buildMap<String, Collection<String>> {
                put("org.$type", listOf(id.toString()))
                if (type == "position") {
                    put(Assignments.OBJECT_TYPE, assignments.ofPosition(id).map { it.id.toString() })
                    put(ReportingLines.OBJECT_TYPE, lines.ofPosition(id).map { it.id.toString() })
                }
            }
        val found = trail.historyOf(objects, limit + 1, after)
        val page = found.take(limit)
        val next = page.lastOrNull()?.takeIf { found.size > limit }?.let { encode(it.position) }
        return HistoryPageResponse(views(page), next)
    }

    private fun authorise(
        type: String,
        id: UUID,
    ) {
        val unit =
            when (type) {
                "unit" -> units.unit(id).id
                "position" -> positions.get(id).unitId
                else -> throw OrgNotFoundException("history type")
            }
        if (!policy.allows(Permission.AUDIT_READ)) policy.require(Permission.ORG_MANAGE, Resource.Unit(unit))
    }

    private fun views(entries: List<AuditObjectEntry>): List<HistoryEntryResponse> {
        val actors = users.of(entries.mapNotNull { it.entry.actorId?.let(::uuidOrNull) })
        return entries.map { o ->
            val e = o.entry
            val actor = e.actorId?.let(::uuidOrNull)?.let { actors[it]?.displayName }
            HistoryEntryResponse(e.occurredAt, e.action, actor, e.before, e.after, o.objectType, o.objectId)
        }
    }

    private fun encode(position: AuditPosition): String =
        Base64
            .getUrlEncoder()
            .withoutPadding()
            .encodeToString("${position.occurredAt.epochSecond}~${position.occurredAt.nano}~${position.seq}".toByteArray())

    private fun decode(cursor: String): AuditPosition =
        runCatching {
            val parts = String(Base64.getUrlDecoder().decode(cursor)).split('~')
            require(parts.size == CURSOR_PARTS)
            AuditPosition(Instant.ofEpochSecond(parts[0].toLong(), parts[1].toLong()), parts[2].toLong())
        }.getOrElse { throw IllegalArgumentException("invalid cursor") }

    private companion object {
        const val CURSOR_PARTS = 3
        val NO_POSITION = AuditPosition(Instant.EPOCH, 0)

        fun uuidOrNull(value: String): UUID? = runCatching { UUID.fromString(value) }.getOrNull()
    }
}
