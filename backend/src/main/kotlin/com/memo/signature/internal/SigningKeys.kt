package com.memo.signature.internal

import com.memo.common.crypto.KeyProvider
import com.memo.common.tenant.TenantId
import org.springframework.stereotype.Component
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.PrivateKey
import java.security.spec.PKCS8EncodedKeySpec
import java.util.UUID

/** A wrapped key that does not open: made for another tenant or credential, or changed (never says more). */
class SigningKeyException(
    cause: GeneralSecurityException,
) : IllegalStateException("The signing key could not be unwrapped", cause)

/** A private key encrypted by the KEK [kekId] (ADR-0028 amendment). */
class WrappedKey(
    val ciphertext: ByteArray,
    val kekId: String,
)

/**
 * Wraps and unwraps signers' private keys with the KEK of ADR-0028's [KeyProvider] (its amendment for ADR-0077): each
 * PKCS#8 key is encrypted with the KEK's AEAD under associated data `memo/signing-key/v1/<tenantId>/<credentialId>`, so a
 * wrapped key copied to another tenant's or credential's row does not decrypt. The decrypted PKCS#8 bytes are zeroed once
 * used; the `PrivateKey` parsed from them cannot be wiped (the JCA keeps its own copy) and stays on the heap until the
 * garbage collector takes it. A key is never cached, logged or returned.
 */
@Component
class SigningKeys(
    private val keys: KeyProvider,
) {
    fun wrap(
        tenant: TenantId,
        credentialId: UUID,
        key: PrivateKey,
    ): WrappedKey {
        val kekId = keys.currentKekId()
        val plain = requireNotNull(key.encoded) { "the private key cannot be exported as PKCS#8" }
        try {
            return WrappedKey(keys.kek(kekId).encrypt(plain, associatedData(tenant, credentialId)), kekId)
        } finally {
            plain.fill(0)
        }
    }

    /**
     * Unwraps [wrapped] for the one use [block] makes of it. Throws [SigningKeyException] when the ciphertext was made for
     * another tenant or credential, or was changed.
     */
    fun <T> withKey(
        tenant: TenantId,
        credentialId: UUID,
        wrapped: WrappedKey,
        algorithm: String,
        block: (PrivateKey) -> T,
    ): T {
        val plain =
            try {
                keys.kek(wrapped.kekId).decrypt(wrapped.ciphertext, associatedData(tenant, credentialId))
            } catch (e: GeneralSecurityException) {
                throw SigningKeyException(e)
            }
        try {
            return block(KeyFactory.getInstance(algorithm).generatePrivate(PKCS8EncodedKeySpec(plain)))
        } finally {
            plain.fill(0)
        }
    }

    companion object {
        fun associatedData(
            tenant: TenantId,
            credentialId: UUID,
        ): ByteArray = "memo/signing-key/v1/${tenant.value}/$credentialId".toByteArray(Charsets.UTF_8)
    }
}
