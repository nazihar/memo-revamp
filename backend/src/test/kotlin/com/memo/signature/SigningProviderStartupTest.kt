package com.memo.signature

import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.signature.internal.CredentialStore
import com.memo.signature.internal.NoCredentials
import com.memo.signature.internal.SigningKeys
import com.memo.signature.internal.SigningProviderConfiguration
import com.memo.signature.internal.SoftwareCredentials
import io.mockk.mockk
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner

/**
 * The certificate slot at start-up (test plan E06 T2 `SigningProviderStartupTest`, acceptance "Fails closed"; ADR-0077,
 * threat model S2): `none` by default; `software` with the demo seed; `software` under the `prod` profile, `software`
 * without the demo seed and an unknown provider each stop the start, naming the setting.
 */
class SigningProviderStartupTest {
    private val runner =
        ApplicationContextRunner()
            .withUserConfiguration(SigningProviderConfiguration::class.java)
            .withBean(CredentialStore::class.java, { mockk<CredentialStore>() })
            .withBean(SigningKeys::class.java, { mockk<SigningKeys>() })
            .withBean(TenantDsl::class.java, { mockk<TenantDsl>() })
            .withBean(TenantTransactions::class.java, { mockk<TenantTransactions>() })

    @Test
    fun `none is the default, and signing is off`() {
        runner.run { context ->
            assertThat(context).hasNotFailed()
            val credentials = context.getBean(SignerCredentials::class.java)
            assertThat(credentials).isSameAs(NoCredentials)
            assertThat(credentials.enabled).isFalse()
        }
        runner.withPropertyValues("memo.signing.provider=none", "spring.profiles.active=prod").run { context ->
            assertThat(context.getBean(SignerCredentials::class.java)).isSameAs(NoCredentials)
        }
    }

    @Test
    fun `software starts with the demo seed outside prod`() {
        runner.withPropertyValues("memo.signing.provider=software", "memo.demo.seed=true", "spring.profiles.active=dev").run { context ->
            assertThat(context).hasNotFailed()
            val credentials = context.getBean(SignerCredentials::class.java)
            assertThat(credentials).isInstanceOf(SoftwareCredentials::class.java)
            assertThat(credentials.provider).isEqualTo(SigningProvider.TEST)
            assertThat(credentials.enabled).isTrue()
        }
    }

    @Test
    fun `software under prod, software without the demo seed and an unknown provider stop the start, naming the setting`() {
        listOf(
            arrayOf("memo.signing.provider=software", "memo.demo.seed=true", "spring.profiles.active=prod") to "prod profile",
            arrayOf("memo.signing.provider=software", "spring.profiles.active=dev,prod") to "prod profile",
            arrayOf("memo.signing.provider=software") to "memo.demo.seed",
            arrayOf("memo.signing.provider=software", "memo.demo.seed=false") to "memo.demo.seed",
            arrayOf("memo.signing.provider=hsm", "memo.demo.seed=true") to "not 'hsm'",
        ).forEach { (properties, reason) ->
            runner.withPropertyValues(*properties).run { context ->
                assertThat(context).describedAs(properties.joinToString()).hasFailed()
                assertThat(context.startupFailure)
                    .rootCause()
                    .hasMessageContaining("memo.signing.provider")
                    .hasMessageContaining(reason)
            }
        }
    }
}
