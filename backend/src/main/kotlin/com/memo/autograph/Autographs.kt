package com.memo.autograph

import com.memo.audit.AuditLog
import com.memo.autograph.internal.AutographStore
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.refuseIf
import com.memo.files.FileContents
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.identity.UserSummaries
import com.memo.org.OrgDirectory
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import tools.jackson.databind.JsonNode
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

/** A person's saved signature: its id, the hash of its picture and when they added it. */
data class Autograph(
    val id: UUID,
    val userId: UUID,
    val fileVersionId: UUID,
    /** Lower-case hex SHA-256 of the picture. */
    val sha256: String,
    val createdAt: Instant,
)

/**
 * What an approval prints (ADR-0084): the saved signature by id and hash (null: the printed name stands in), and the
 * name and position as they were at that moment, so a corrected name never changes a document already approved. The
 * approval keeps it inside what its record hash covers; the picture is only its visible part.
 */
data class SignedAs(
    val autographId: UUID?,
    val sha256: String?,
    val name: String,
    val position: String?,
    /** Whom they acted for, as printed after "Acting for": "the Chief Risk Officer", or a name. */
    val actingFor: String? = null,
) {
    fun toMap(): Map<String, Any?> =
        linkedMapOf(
            "autographId" to autographId?.toString(),
            "sha256" to sha256,
            "name" to name,
            "position" to position,
            "actingFor" to actingFor,
        )

    companion object {
        /** What [node] (a stored [toMap]) says; null when there is none (approvals made before signatures). */
        fun of(node: JsonNode?): SignedAs? {
            val name = node?.text("name") ?: return null
            return SignedAs(
                node.text("autographId")?.let(UUID::fromString),
                node.text("sha256"),
                name,
                node.text("position"),
                node.text("actingFor"),
            )
        }

        private fun JsonNode.text(key: String): String? = get(key)?.takeIf { it.isString }?.asString()
    }
}

/**
 * The body of a request that signs: [signatureId] is the saved signature shown before confirming (null: none), so another
 * is never placed.
 */
data class SigningRequest(
    val signatureId: UUID? = null,
)

/**
 * Saved signatures for the modules that place them (ADR-0084; memos, minutes, resolution extracts, circular votes). A
 * signature can be used only by its owner: [sign] and [preview] take no person, they read the signed-in actor, and the
 * system, an anonymous request or an administrator has no way to name someone else's. [png] gives the picture of an
 * approval already recorded; the calling module decides who may see that approval.
 */
@Service
class Autographs(
    private val store: AutographStore,
    private val users: UserSummaries,
    private val directory: OrgDirectory,
    private val files: Files,
    private val contents: FileContents,
    private val transactions: TenantTransactions,
    private val audit: AuditLog,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** The signed-in person's saved signature, if they have one. Inside a tenant transaction. */
    fun current(): Autograph? = store.current(person())

    /** What the signed-in person's approval would print now ([sign] without using it). Inside a tenant transaction. */
    fun preview(
        actingFor: UUID? = null,
        position: String? = null,
    ): SignedAs {
        val me = person()
        val saved = store.current(me)
        val names = users.names(setOfNotNull(me, actingFor))
        val positions = directory.positionsOf(setOfNotNull(me, actingFor))
        return SignedAs(
            autographId = saved?.id,
            sha256 = saved?.sha256,
            name = names[me].orEmpty(),
            position = position ?: positions[me]?.title,
            actingFor = actingFor?.let { positions[it]?.title?.let { title -> "the $title" } ?: names[it] },
        )
    }

    /**
     * What the signed-in person's approval prints, for the caller to record with it in the same transaction. [shown] is the
     * signature the person saw before approving, null for none: another one since, or one where they saw none, is a 409
     * `SIGNATURE_CHANGED`, so what is placed is what they saw. With [required] and none saved: 409 `SIGNATURE_REQUIRED`.
     * The use of a picture is audited on the document signed ([objectType], [objectId]).
     */
    fun sign(
        objectType: String,
        objectId: UUID,
        shown: UUID? = null,
        required: Boolean = false,
        actingFor: UUID? = null,
        position: String? = null,
    ): SignedAs {
        val signed = preview(actingFor, position)
        check(shown, required, signed.autographId)
        signed.autographId?.let {
            val used = mapOf("autographId" to it.toString(), "sha256" to signed.sha256)
            audit.record("autograph.used", objectType, objectId.toString(), after = used)
        }
        return signed
    }

    /** The refusals of [sign] alone, for a caller that asks for a fresh sign-in after them. Inside a tenant transaction. */
    fun check(
        shown: UUID?,
        required: Boolean,
    ) = check(shown, required, store.current(person())?.id)

    private fun check(
        shown: UUID?,
        required: Boolean,
        current: UUID?,
    ) {
        refuseIf(required && current == null, "SIGNATURE_REQUIRED") { "This memo type needs your signature: add it, then approve." }
        refuseIf(shown != current, "SIGNATURE_CHANGED") {
            "Your saved signature changed since you opened this: check it and try again."
        }
    }

    /**
     * The picture the recorded approval of [signer] printed (PNG), or null when it printed the name, or when the stored picture is gone or
     * no longer has the recorded hash (then the name is printed, never another picture). Outside a transaction.
     */
    fun png(
        signed: SignedAs,
        signer: UUID,
    ): ByteArray? {
        val id = signed.autographId ?: return null
        val version = transactions.readInTenant(TenantContext.current()) { version(id, signer) }
        val picture = version?.let { v -> ByteArrayOutputStream().also { contents.write(v, it) }.toByteArray() }
        val sound = picture != null && HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(picture)) == signed.sha256
        if (picture != null && !sound) {
            log.warn("The picture of signature {} does not have its recorded hash: the name is shown instead", id)
        }
        return picture.takeIf { sound }
    }

    /** Whether the picture [signer]'s recorded approval printed is still the one stored. Inside a tenant transaction. */
    fun kept(
        signed: SignedAs,
        signer: UUID,
    ): Boolean {
        val id = signed.autographId ?: return true
        return version(id, signer)?.sha256.equals(signed.sha256, ignoreCase = true)
    }

    /** The stored picture [id], only while it is [signer]'s own. */
    private fun version(
        id: UUID,
        signer: UUID,
    ): FileVersionInfo? = store.find(id)?.takeIf { it.userId == signer }?.let { files.version(it.fileVersionId) }

    private fun person(): UUID =
        checkNotNull((ActorContext.current().actor as? Actor.User)?.userId) { "only a signed-in person has a signature" }
}
