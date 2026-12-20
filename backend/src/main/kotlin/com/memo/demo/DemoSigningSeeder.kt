package com.memo.demo

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.signature.SeedSigner
import com.memo.signature.SignerCredentials
import com.memo.signature.SigningSeeding
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

/**
 * Phase 5 E06 T2 (ADR-0077, test plan "Seed data"): test certificates for the people who sign the demo's minutes and
 * extracts, the chairs, vice-chairs and secretaries of the Board Risk Committee and the Management Credit Committee
 * ([DemoForumSeeder]). One test PKI run gives them their credentials and the tenant its two TEST anchors; fills gaps only
 * (see [SigningSeeding.ensureTestSigners]). Everyone else has no certificate, which is the "no certificate" case.
 */
@Component
class DemoSigningSeeder(
    private val signing: SigningSeeding,
    private val accounts: UserAccounts,
    private val transactions: TenantTransactions,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** How many credentials were issued (0 when every demo signer had one). */
    fun seed(): Int {
        val issued =
            ActorContext.asSystem("demo-signing") {
                transactions.inTenant(DemoTenant.ID) {
                    val signers =
                        SIGNERS.map { email ->
                            val account = checkNotNull(accounts.findByEmail(email)) { "demo user $email missing" }
                            SeedSigner(account.id.value, account.displayName, account.email)
                        }
                    signing.ensureTestSigners(signers)
                }
            }
        if (issued > 0) log.info("Demo signers seeded: {} test certificates issued", issued)
        return issued
    }

    companion object {
        /**
         * The Board Risk Committee's chair (Demo Board Member) and the Management Credit Committee's chair (Demo Director)
         * and vice-chair (Demo Head of Credit); the company secretary is both committees' secretary. BRC has no vice-chair.
         */
        val SIGNERS =
            listOf(
                DemoForumSeeder.BOARD_MEMBER,
                DemoForumSeeder.DIRECTOR,
                DemoForumSeeder.HEAD_CREDIT,
                DemoForumSeeder.SECRETARY,
            )
    }
}

/** After the demo tenant and its users, when signing is on (`memo.signing.provider=software`). */
@Component
@Order(Ordered.LOWEST_PRECEDENCE)
@ConditionalOnProperty("memo.demo.seed", havingValue = "true")
class DemoSigningSeedOnStartup(
    private val seeder: DemoSigningSeeder,
    private val credentials: SignerCredentials,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    /** A demo that cannot be seeded never stops the app from starting. */
    @Suppress("TooGenericExceptionCaught")
    override fun run(args: ApplicationArguments) {
        if (!credentials.enabled) return
        try {
            seeder.seed()
        } catch (e: RuntimeException) {
            log.warn("Demo signers not seeded", e)
        }
    }
}
