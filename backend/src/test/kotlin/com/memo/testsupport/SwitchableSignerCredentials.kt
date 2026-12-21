package com.memo.testsupport

import com.memo.signature.SignerCredential
import com.memo.signature.SignerCredentials
import com.memo.signature.SigningProvider
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Primary
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The certificate slot as every test context sees it (Phase 5 E06 T3): the application's own provider (`none` in tests),
 * unless a test switches signing on with [use] (the `software` provider over the context's beans) and back with [reset].
 * A second context with `memo.signing.provider=software` would need the demo seed and start every seeder; this keeps one.
 */
@Component
@Primary
class SwitchableSignerCredentials(
    private val all: ObjectProvider<SignerCredentials>,
) : SignerCredentials {
    @Volatile private var override: SignerCredentials? = null

    private val configured: SignerCredentials by lazy {
        all
            .orderedStream()
            .filter { it !== this }
            .findFirst()
            .orElseThrow()
    }

    fun use(credentials: SignerCredentials) {
        override = credentials
    }

    fun reset() {
        override = null
    }

    private fun current(): SignerCredentials = override ?: configured

    override val provider: SigningProvider get() = current().provider

    override val enabled: Boolean get() = current().enabled

    override fun credentialFor(userId: UUID): SignerCredential? = current().credentialFor(userId)
}
