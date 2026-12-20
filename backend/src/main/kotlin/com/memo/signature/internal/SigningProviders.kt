package com.memo.signature.internal

import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.signature.AnchorKind
import com.memo.signature.SignerCredential
import com.memo.signature.SignerCredentials
import com.memo.signature.SigningAlgorithm
import com.memo.signature.SigningProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment
import org.springframework.core.env.Profiles
import java.security.cert.X509Certificate
import java.util.UUID

/** `memo.signing.provider=none`, the default: signing is off and nobody has a credential (ADR-0077). */
object NoCredentials : SignerCredentials {
    override val provider = SigningProvider.NONE

    override fun credentialFor(userId: UUID): SignerCredential? = null
}

/**
 * `memo.signing.provider=software` (ADR-0077): keys imported into `signature_credential`, wrapped by the KEK (ADR-0028
 * amendment). For dev and tests only, with test certificates: [SigningProviderChoice] refuses it under `prod` and without
 * the demo seed. A credential's key is unwrapped only inside [SignerCredential.sign], for the one signature: its wrapped
 * form is read in a short transaction of the credential's tenant (so the signing job signs outside one, PR #404 review),
 * the decrypted PKCS#8 bytes are zeroed after use, and the parsed `PrivateKey` is dropped (the JCA cannot wipe it: it stays
 * on the heap until the garbage collector takes it).
 */
class SoftwareCredentials(
    private val store: CredentialStore,
    private val keys: SigningKeys,
    private val tenantDsl: TenantDsl,
    private val transactions: TenantTransactions,
) : SignerCredentials {
    override val provider = SigningProvider.TEST

    override fun credentialFor(userId: UUID): SignerCredential? = store.active(userId)?.let { SoftwareCredential(it, tenantDsl.tenant()) }

    private inner class SoftwareCredential(
        row: CredentialRow,
        private val tenant: TenantId,
    ) : SignerCredential {
        override val id: UUID = row.id
        override val chain: List<X509Certificate> = row.chain
        override val test: Boolean = row.anchorKind == AnchorKind.TEST
        private val certificate = row.chain.first()
        override val algorithm: SigningAlgorithm = SigningAlgorithm.forKey(certificate.publicKey)

        /** In [tenant]'s context, inside its transaction or outside any (the job that applies the signature, design §1.3). */
        override fun sign(toBeSigned: ByteArray): ByteArray {
            check(TenantContext.currentOrNull() == tenant) { "a credential signs in its own tenant only" }
            val wrapped = checkNotNull(transactions.readInTenant(tenant) { store.wrappedKey(id) }) { "credential $id has no key" }
            return keys.withKey(tenant, id, wrapped, certificate.publicKey.algorithm) { key ->
                algorithm.newSignature().run {
                    initSign(key)
                    update(toBeSigned)
                    sign()
                }
            }
        }
    }
}

/**
 * Which provider `memo.signing.provider` names, failing closed (ADR-0077, threat model S2): `none` (the default) or
 * `software`; `software` is refused under the `prod` profile and when the demo seed (`memo.demo.seed`) is off, and any
 * other value is refused, so a mistyped setting never starts an install with an unexpected provider.
 */
object SigningProviderChoice {
    const val SETTING = "memo.signing.provider"
    const val NONE = "none"
    const val SOFTWARE = "software"

    fun choose(
        value: String,
        environment: Environment,
    ): SigningProvider =
        when (value.trim().lowercase()) {
            NONE -> {
                SigningProvider.NONE
            }

            SOFTWARE -> {
                check(!environment.acceptsProfiles(Profiles.of("prod"))) {
                    "$SETTING=$SOFTWARE holds test keys in software and is refused under the prod profile; use $NONE"
                }
                check(environment.getProperty("memo.demo.seed", Boolean::class.java, false)) {
                    "$SETTING=$SOFTWARE is for the demo (memo.demo.seed=true) and tests only; use $NONE"
                }
                SigningProvider.TEST
            }

            else -> {
                error("$SETTING must be $NONE or $SOFTWARE, not '$value'")
            }
        }
}

/** The one [SignerCredentials] bean, chosen at start-up by [SigningProviderChoice]. */
@Configuration(proxyBeanMethods = false)
class SigningProviderConfiguration {
    @Bean
    fun signerCredentials(
        @Value("\${${SigningProviderChoice.SETTING}:${SigningProviderChoice.NONE}}") value: String,
        environment: Environment,
        store: CredentialStore,
        keys: SigningKeys,
        tenantDsl: TenantDsl,
        transactions: TenantTransactions,
    ): SignerCredentials =
        when (SigningProviderChoice.choose(value, environment)) {
            SigningProvider.NONE -> NoCredentials
            SigningProvider.TEST -> SoftwareCredentials(store, keys, tenantDsl, transactions)
        }
}
