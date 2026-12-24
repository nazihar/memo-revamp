package com.memo.identity.admin

import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import com.memo.common.web.etagOf
import com.memo.common.web.ifMatchVersion
import com.memo.identity.Invitations
import com.memo.identity.LifecycleRefusedException
import com.memo.identity.StepUp
import com.memo.identity.UserAccounts
import com.memo.identity.UserCorrections
import com.memo.identity.UserId
import com.memo.identity.session.SessionPrincipal
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

@Schema(name = "UpdateUserRequest")
data class UpdateUserRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 200)
    val displayName: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 320)
    val email: String,
)

/**
 * Corrections of one person by an administrator (feature update 23): their name and address, and their invitation sent
 * again. Every change needs a recent step-up.
 */
@RestController
@RequiresPermission(Permission.IDENTITY_USERS_MANAGE)
@RequestMapping("/api/v1/admin/users/{id}")
@Tag(name = "admin")
class UserCorrectionsController(
    private val corrections: UserCorrections,
    private val invitations: Invitations,
    private val accounts: UserAccounts,
    private val views: AdminUserViews,
    private val stepUp: StepUp,
    private val limiter: RateLimiter,
    private val transactions: TenantTransactions,
) {
    @PutMapping
    @Operation(
        operationId = "updateUser",
        summary = "Correct a user's name or email address",
        description =
            "The name changes at once. A new address must be confirmed through a link sent to it, and until then the old " +
                "one signs in; someone who has not accepted their invitation gets a new one at the new address instead.",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "The user; pendingEmail names an address waiting for confirmation",
                content = [Content(mediaType = "application/json", schema = Schema(implementation = AdminUserResponse::class))],
            ),
            ApiResponse(
                responseCode = "409",
                description = "Another account has the address (errors[].field email), or the account is deactivated (reason STATUS)",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun update(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: UpdateUserRequest,
    ): ResponseEntity<Any> {
        stepUp.require()
        val version = ifMatchVersion(ifMatch)
        val problems = problems(body)
        if (problems.isNotEmpty()) return ResponseEntity.badRequest().body(ProblemTypes.validation(problems))
        val current = transactions.readInTenant(tenant()) { accounts.find(UserId(id)) }
        if (current != null && current.email != UserAccounts.normaliseEmail(body.email)) limitMail(id)
        return answer(
            transactions.inTenant(tenant()) {
                corrections
                    .correct(UserId(id), version, body.displayName, body.email, adminName(principal))
                    ?.let { views.of(it.id) }
            },
        )
    }

    @DeleteMapping("/pending-email")
    @Operation(
        operationId = "cancelEmailChange",
        summary = "Withdraw a new email address that waits for confirmation",
        description = "Its link stops working; the current address stays.",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "The user",
                content = [Content(mediaType = "application/json", schema = Schema(implementation = AdminUserResponse::class))],
            ),
        ],
    )
    fun cancelEmailChange(
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Any> {
        stepUp.require()
        val version = ifMatchVersion(ifMatch)
        return answer(transactions.inTenant(tenant()) { corrections.cancelEmailChange(UserId(id), version)?.let { views.of(it.id) } })
    }

    @PostMapping("/invitation/resend")
    @Operation(
        operationId = "resendInvitation",
        summary = "Send a user's invitation again",
        description = "A new link (7 days) by email; earlier links stop working. Only while the invitation is not accepted.",
        responses = [
            ApiResponse(responseCode = "204", description = "Sent", content = [Content()]),
            ApiResponse(
                responseCode = "409",
                description = "The invitation was accepted, or the account is deactivated (reason STATUS)",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun resendInvitation(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @PathVariable id: UUID,
    ): ResponseEntity<Void> {
        stepUp.require()
        if (transactions.readInTenant(tenant()) { accounts.find(UserId(id)) } == null) return ResponseEntity.notFound().build()
        limitMail(id)
        val sent = transactions.inTenant(tenant()) { invitations.resend(UserId(id), adminName(principal)) }
        if (!sent) throw LifecycleRefusedException("STATUS", "Only an invitation that is not accepted yet can be sent again.")
        return ResponseEntity.noContent().build()
    }

    private fun problems(body: UpdateUserRequest): List<FieldProblem> =
        listOfNotNull(
            FieldProblem("displayName", "INVALID", "Enter a name of at most 200 characters.")
                .takeUnless { UserAccounts.validName(body.displayName) },
            FieldProblem("email", "INVALID", "Enter an email address.")
                .takeUnless { body.email.length <= MAX_EMAIL && UserAccounts.validEmail(UserAccounts.normaliseEmail(body.email)) },
        )

    private fun limitMail(id: UUID) = limiter.consume(RateLimit.ACCOUNT_MAIL_PER_USER, "${tenant()}:$id")

    private fun adminName(principal: SessionPrincipal) = requireNotNull(accounts.find(UserId(principal.userId))).displayName

    private fun answer(user: AdminUserResponse?): ResponseEntity<Any> =
        if (user == null) ResponseEntity.notFound().build() else ResponseEntity.ok().eTag(etagOf(user.version)).body(user)

    private fun tenant() = TenantContext.current()

    private companion object {
        const val MAX_EMAIL = 320
    }
}
