package com.memo.autograph.internal

import com.memo.autograph.Autograph
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.AutographRecord
import com.memo.jooq.tables.references.AUTOGRAPH
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** `autograph` (V1): insert, and retire the current one; never changed or deleted. Inside a tenant transaction. */
@Repository
class AutographStore(
    private val tenantDsl: TenantDsl,
    private val ids: IdGenerator,
) {
    /** One save of [user]'s at a time, to the end of the transaction: the second then replaces the first. */
    fun lock(user: UUID) {
        tenantDsl.current().fetch("select pg_advisory_xact_lock(hashtextextended(?, 0))", "autograph:${tenantDsl.tenant()}:$user")
    }

    fun current(user: UUID): Autograph? =
        tenantDsl
            .current()
            .selectFrom(AUTOGRAPH)
            .where(AUTOGRAPH.USER_ID.eq(user), AUTOGRAPH.RETIRED_AT.isNull)
            .fetchOne { it.row() }

    fun find(id: UUID): Autograph? =
        tenantDsl
            .current()
            .selectFrom(AUTOGRAPH)
            .where(AUTOGRAPH.ID.eq(id))
            .fetchOne { it.row() }

    /** Retires [user]'s current signature; the one retired, or null when there was none. */
    fun retire(
        user: UUID,
        now: Instant,
    ): Autograph? =
        tenantDsl
            .current()
            .update(AUTOGRAPH)
            .set(AUTOGRAPH.RETIRED_AT, now.atOffset(ZoneOffset.UTC))
            .where(AUTOGRAPH.USER_ID.eq(user), AUTOGRAPH.RETIRED_AT.isNull)
            .returning()
            .fetchOne { it.row() }

    fun insert(
        user: UUID,
        fileVersionId: UUID,
        sha256: String,
        now: Instant,
    ): Autograph =
        tenantDsl
            .current()
            .insertInto(AUTOGRAPH)
            .set(AUTOGRAPH.ID, ids.next())
            .set(AUTOGRAPH.TENANT_ID, tenantDsl.tenant().value)
            .set(AUTOGRAPH.USER_ID, user)
            .set(AUTOGRAPH.FILE_VERSION_ID, fileVersionId)
            .set(AUTOGRAPH.SHA256, sha256)
            .set(AUTOGRAPH.CREATED_AT, now.atOffset(ZoneOffset.UTC))
            .returning()
            .fetchSingle { it.row() }

    private fun AutographRecord.row() = Autograph(id, userId, fileVersionId, sha256, createdAt.toInstant())
}
