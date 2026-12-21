package com.memo.signature

import java.util.UUID

/**
 * The certificate slot (ADR-0077, design §1.5): one bean, chosen per install by `memo.signing.provider`. It answers a
 * signer's credential; the key never leaves it. `none` (the default) switches signing off; `software` holds test keys
 * imported by the demo seeder (dev and tests only, refused under `prod`). The CA work adds a provider for the client's CA.
 */
interface SignerCredentials {
    /** Which provider this is: [SigningProvider.NONE] switches signing off. */
    val provider: SigningProvider

    /** Signing is on: requests open, the sign endpoints work and the screens show it. */
    val enabled: Boolean get() = provider != SigningProvider.NONE

    /** [userId]'s ACTIVE credential, or null when they have none (or signing is off). Inside a tenant transaction. */
    fun credentialFor(userId: UUID): SignerCredential?
}

/** The certificate slot's provider as the status endpoint names it (design §3). */
enum class SigningProvider {
    /** Signing is off (`memo.signing.provider=none`, the default). */
    NONE,

    /** Software-held test keys from the test PKI (`memo.signing.provider=software`, dev and tests only). */
    TEST,
}
