package com.memo.audit

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.AUDIT_EVENT
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.time.ZoneOffset

/** One recorded change of an object, as a history view shows it (no client address or correlation id). */
data class AuditHistoryEntry(
    val occurredAt: Instant,
    val action: String,
    val actorType: String,
    val actorId: String?,
    val before: Map<String, Any?>?,
    val after: Map<String, Any?>?,
)

/** Where an entry sits in the trail's order (newest first): a keyset cursor's content. */
data class AuditPosition(
    val occurredAt: Instant,
    val seq: Long,
)

/** One entry of a merged history ([AuditTrail.historyOf]) with the object it is about. */
data class AuditObjectEntry(
    val position: AuditPosition,
    val objectType: String,
    val objectId: String,
    val entry: AuditHistoryEntry,
)

/**
 * Reads the audit trail of one object, newest first (design E04 §6 history; the full audit viewer comes in E07). The
 * caller checks who may read it. Inside a tenant transaction; RLS keeps it to the current tenant.
 */
@Component
class AuditTrail(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
) {
    fun history(
        objectType: String,
        objectId: String,
        limit: Int,
        before: Instant? = null,
    ): List<AuditHistoryEntry> =
        tenantDsl
            .current()
            .select(AUDIT_EVENT.OCCURRED_AT, AUDIT_EVENT.ACTION, AUDIT_EVENT.ACTOR_TYPE, AUDIT_EVENT.ACTOR_ID, AUDIT_EVENT.CANONICAL)
            .from(AUDIT_EVENT)
            .where(AUDIT_EVENT.OBJECT_TYPE.eq(objectType), AUDIT_EVENT.OBJECT_ID.eq(objectId))
            .and(
                before?.let { AUDIT_EVENT.OCCURRED_AT.lt(it.atOffset(ZoneOffset.UTC)) } ?: org.jooq.impl.DSL
                    .noCondition(),
            ).orderBy(AUDIT_EVENT.OCCURRED_AT.desc(), AUDIT_EVENT.SEQ.desc())
            .limit(limit.coerceIn(1, MAX_LIMIT))
            .fetch { row ->
                @Suppress("UNCHECKED_CAST")
                val canonical = json.readValue(row.value5(), Map::class.java) as Map<String, Any?>

                @Suppress("UNCHECKED_CAST")
                AuditHistoryEntry(
                    row.value1()!!.toInstant(),
                    row.value2()!!,
                    row.value3()!!,
                    row.value4(),
                    canonical["before"] as Map<String, Any?>?,
                    canonical["after"] as Map<String, Any?>?,
                )
            }

    /**
     * The trail of several objects merged, newest first, a keyset page at a time (E06-f): [objects] maps an object type
     * to the ids of that type; [after] is the last entry of the previous page. At most [limit] entries.
     */
    fun historyOf(
        objects: Map<String, Collection<String>>,
        limit: Int,
        after: AuditPosition? = null,
    ): List<AuditObjectEntry> {
        val a = AUDIT_EVENT
        val which = objects.filterValues { it.isNotEmpty() }.map { (type, ids) -> a.OBJECT_TYPE.eq(type).and(a.OBJECT_ID.`in`(ids)) }
        if (which.isEmpty()) return emptyList()
        return tenantDsl
            .current()
            .select(a.SEQ, a.OBJECT_TYPE, a.OBJECT_ID, a.OCCURRED_AT, a.ACTION, a.ACTOR_TYPE, a.ACTOR_ID, a.CANONICAL)
            .from(a)
            .where(DSL.or(which))
            .and(after?.let { DSL.row(a.OCCURRED_AT, a.SEQ).lt(it.occurredAt.atOffset(ZoneOffset.UTC), it.seq) } ?: DSL.noCondition())
            .orderBy(a.OCCURRED_AT.desc(), a.SEQ.desc())
            .limit(limit.coerceIn(1, MAX_LIMIT))
            .fetch { row ->
                @Suppress("UNCHECKED_CAST")
                val canonical = json.readValue(row.value8(), Map::class.java) as Map<String, Any?>

                @Suppress("UNCHECKED_CAST")
                val entry =
                    AuditHistoryEntry(
                        row.value4()!!.toInstant(),
                        row.value5()!!,
                        row.value6()!!,
                        row.value7(),
                        canonical["before"] as Map<String, Any?>?,
                        canonical["after"] as Map<String, Any?>?,
                    )
                AuditObjectEntry(AuditPosition(entry.occurredAt, row.value1()!!), row.value2()!!, row.value3()!!, entry)
            }
    }

    private companion object {
        const val MAX_LIMIT = 200
    }
}
