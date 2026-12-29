package com.memo.identity.admin

import com.memo.audit.AuditLog
import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.PreconditionRequiredException
import com.memo.identity.InvitationSetup
import com.memo.identity.Invitations
import com.memo.identity.StepUp
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.identity.UserDirectory
import com.memo.identity.UserFilter
import com.memo.identity.UserId
import com.memo.identity.UserLifecycle
import com.memo.identity.UserListItem
import com.memo.identity.UserStatus
import com.memo.identity.session.SessionPrincipal
import com.memo.identity.session.SessionRevocation
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.Parameter
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.net.URI
import java.time.Instant
import java.util.UUID

@Schema(name = "AdminUser")
data class AdminUserResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val email: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val displayName: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val status: UserStatus,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val tenantAdmin: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val mfaEnrolled: Boolean,
    val lastLoginAt: Instant? = null,
    @field:Schema(description = "A new address waiting for its owner to confirm it; only when one person is read, never in the list")
    val pendingEmail: String? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Send as If-Match on lifecycle actions")
    val version: Long,
)

@Schema(name = "AdminUserPage")
data class AdminUserPageResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val items: List<AdminUserResponse>,
    @field:Schema(description = "Pass as cursor for the next page; absent at the end")
    val nextCursor: String? = null,
    @field:Schema(description = "How many users match; on the first page only")
    val total: Int? = null,
)

@Schema(name = "InviteUserRequest")
data class InviteUserRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 320)
    val email: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 200)
    val displayName: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val tenantAdmin: Boolean = false,
    @field:Schema(description = "A role to give at once (needs authz.roles.manage)")
    val roleId: UUID? = null,
    @field:Schema(description = "The unit the role is limited to; the whole organisation when left out")
    val roleUnitId: UUID? = null,
    @field:Schema(description = "The clearance to give at once (needs authz.classifications.manage)")
    val clearanceLevelId: UUID? = null,
    @field:Schema(description = "The position to hold from today (needs org.manage for its unit)")
    val positionId: UUID? = null,
)

/** Someone who cannot sign in because their account is locked now. */
data class LockedOutPerson(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
)

/** The accounts whose lock is still in force; one that has run out no longer keeps its owner out. */
data class LockedOutResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val count: Int,
    /** When the earliest of the locks began; null when there is none. */
    val since: Instant? = null,
    /** The first few, the longest locked first. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val people: List<LockedOutPerson>,
)

/** How many accounts are in each status (redesign E07-d): the Users page's tabs and the Overview's figures. */
data class UserCountsResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val invited: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val active: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val locked: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val deactivated: Int,
    /** When the person who has waited longest to join was invited; null when nobody is waiting. */
    val oldestInvitedAt: Instant? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val lockedOut: LockedOutResponse,
)

/** How many accounts are in each status (redesign E07-d), beside [AdminUsersController]'s list. */
@RestController
@RequiresPermission(Permission.IDENTITY_USERS_MANAGE)
@RequestMapping("/api/v1/admin/users/counts")
@Tag(name = "admin")
class AdminUserCountsController(
    private val directory: UserDirectory,
    private val waiting: AccountsWaiting,
    private val transactions: TenantTransactions,
) {
    @GetMapping
    @Operation(operationId = "countUsers", summary = "How many of the organisation's accounts are in each status")
    fun counts(): ResponseEntity<UserCountsResponse> {
        val body =
            transactions.readInTenant(tenant()) {
                val counts = directory.counts()
                UserCountsResponse(
                    counts.getValue(UserStatus.INVITED),
                    counts.getValue(UserStatus.ACTIVE),
                    counts.getValue(UserStatus.LOCKED),
                    counts.getValue(UserStatus.DEACTIVATED),
                    waiting.oldestInvitedAt(),
                    waiting.lockedOut(),
                )
            }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)
    }
}

/**
 * User administration for tenant admins (design E03 §3, §4). Every mutation needs a recent step-up; lifecycle actions
 * need `If-Match: "<version>"`; inviting needs an `Idempotency-Key`.
 */
@RestController
@RequiresPermission(Permission.IDENTITY_USERS_MANAGE)
@RequestMapping("/api/v1/admin/users")
@Tag(name = "admin")
class AdminUsersController(
    private val directory: UserDirectory,
    private val lifecycle: UserLifecycle,
    private val invitations: Invitations,
    private val accounts: UserAccounts,
    private val views: AdminUserViews,
    private val sessions: SessionRevocation,
    private val stepUp: StepUp,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
    private val audit: AuditLog,
    private val json: JsonMapper,
) {
    @GetMapping
    @Operation(operationId = "listUsers", summary = "List the organisation's users", description = "Sorted by name; keyset-paginated.")
    fun list(
        @RequestParam(required = false) cursor: String?,
        @RequestParam(required = false) status: UserStatus?,
        @Parameter(description = "Start of a word of the name, or of the email") @RequestParam(required = false) q: String?,
        @Parameter(description = "Holders of this role, for the whole organisation or a unit") @RequestParam(required = false) role: UUID?,
        @Parameter(description = "With two-step sign-in set up (true) or without (false)") @RequestParam(required = false) mfa: Boolean?,
        @RequestParam(required = false, defaultValue = "50") limit: Int,
    ): ResponseEntity<AdminUserPageResponse> {
        val filter = UserFilter(status, q?.take(MAX_QUERY), role, mfa)
        val page = transactions.readInTenant(tenant()) { directory.page(cursor, filter, limit) }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            AdminUserPageResponse(
                page.items.map {
                    it.toResponse()
                },
                page.nextCursor,
                page.total,
            ),
        )
    }

    @PostMapping
    @Operation(
        operationId = "inviteUser",
        summary = "Invite a user",
        description =
            "Creates an INVITED account and emails a one-time link (7 days). " +
                "A repeat with the same Idempotency-Key returns the same user.",
        responses = [
            ApiResponse(
                responseCode = "201",
                description = "Invited",
                content = [Content(mediaType = "application/json", schema = Schema(implementation = AdminUserResponse::class))],
            ),
            ApiResponse(
                responseCode = "409",
                description = "An account with this email exists",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun invite(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
        @RequestBody body: InviteUserRequest,
    ): ResponseEntity<Any> {
        stepUp.require()
        val created =
            transactions.inTenant(tenant()) {
                val inviter = requireNotNull(accounts.find(UserId(principal.userId))).displayName
                val id =
                    idempotency.once("identity.user.invite", idempotencyKey, json.writeValueAsString(body)) {
                        invitations
                            .invite(
                                body.email.take(MAX_EMAIL),
                                body.displayName.trim().take(MAX_NAME),
                                body.tenantAdmin,
                                inviter,
                                InvitationSetup(body.roleId, body.roleUnitId, body.clearanceLevelId, body.positionId),
                            ).id
                            .toString()
                    }
                item(UserId(UUID.fromString(id)))
            }
        return ResponseEntity.created(URI.create("/api/v1/admin/users/${created.id}")).eTag(etag(created.version)).body(created)
    }

    @PostMapping("/{id}/deactivate")
    @Operation(
        operationId = "deactivateUser",
        summary = "Deactivate a user",
        description = "Signs the user out everywhere. Not yourself, not the last admin.",
    )
    fun deactivate(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<AdminUserResponse> =
        act(id, ifMatch, revokeSessions = true) { version -> lifecycle.deactivate(UserId(id), version, UserId(principal.userId)) }

    @PostMapping("/{id}/reactivate")
    @Operation(operationId = "reactivateUser", summary = "Reactivate a user")
    fun reactivate(
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<AdminUserResponse> = act(id, ifMatch) { version -> lifecycle.reactivate(UserId(id), version) }

    @PostMapping("/{id}/unlock")
    @Operation(operationId = "unlockUser", summary = "Lift a temporary lock")
    fun unlock(
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<AdminUserResponse> = act(id, ifMatch) { version -> lifecycle.unlock(UserId(id), version) }

    @PostMapping("/{id}/mfa-reset")
    @Operation(
        operationId = "resetUserMfa",
        summary = "Reset two-step sign-in",
        description = "The user sets up an authenticator again at the next sign-in; signs them out.",
    )
    fun resetMfa(
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<AdminUserResponse> = act(id, ifMatch, revokeSessions = true) { version -> lifecycle.resetMfa(UserId(id), version) }

    @PostMapping("/{id}/sessions/revoke")
    @Operation(
        operationId = "revokeUserSessions",
        summary = "Sign a user out everywhere",
        responses = [ApiResponse(responseCode = "204", description = "Signed out", content = [Content()])],
    )
    fun revokeSessions(
        @PathVariable id: UUID,
    ): ResponseEntity<Void> {
        stepUp.require()
        val exists = transactions.inTenant(tenant()) { accounts.find(UserId(id)) != null }
        if (!exists) return ResponseEntity.notFound().build()
        val revoked = sessions.revokeAll("${tenant()}:$id")
        transactions.inTenant(tenant()) {
            audit.record(
                "identity.session.revoked",
                "identity.user",
                id.toString(),
                after =
                    mapOf(
                        "reason" to "admin",
                        "sessions" to revoked,
                    ),
            )
        }
        return ResponseEntity.noContent().build()
    }

    /** Step-up, If-Match, the change, and (for deactivation and MFA reset) signing the user out everywhere. */
    private fun act(
        id: UUID,
        ifMatch: String?,
        revokeSessions: Boolean = false,
        change: (Long) -> UserAccount,
    ): ResponseEntity<AdminUserResponse> {
        stepUp.require()
        val version = parseIfMatch(ifMatch)
        val updated = transactions.inTenant(tenant()) { change(version).let { item(it.id) } }
        if (revokeSessions) sessions.revokeAll("${tenant()}:$id")
        return ResponseEntity.ok().eTag(etag(updated.version)).body(updated)
    }

    private fun item(id: UserId): AdminUserResponse = requireNotNull(views.of(id)) { "unknown user" }

    private companion object {
        const val MAX_QUERY = 100
        const val MAX_EMAIL = 320
        const val MAX_NAME = 200
    }
}

private fun UserListItem.toResponse() =
    AdminUserResponse(id, email, displayName, status, tenantAdmin, mfaEnrolled, lastLoginAt, version = version)

/** `If-Match: "<version>"` (a weak `W/` prefix is accepted); missing or unreadable is 428. */
private fun parseIfMatch(header: String?): Long =
    header
        ?.removePrefix("W/")
        ?.trim('"', ' ')
        ?.toLongOrNull() ?: throw PreconditionRequiredException()

private fun etag(version: Long) = "\"$version\""

private fun tenant() = TenantContext.current()
