package com.memo.voting.internal

import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeysetHandle
import com.google.crypto.tink.TinkProtoKeysetFormat
import com.google.crypto.tink.aead.AeadConfig2026
import com.google.crypto.tink.aead.AesGcmParameters
import com.memo.common.crypto.KeyProvider
import com.memo.common.web.RefusedException
import com.memo.forum.Tally
import org.springframework.stereotype.Component
import java.security.GeneralSecurityException
import java.util.UUID

/** A secret ballot's key (ADR-0076): a Tink AES-256-GCM keyset encrypted under the KEK [kekId] (ADR-0028). */
class WrappedKey(
    val bytes: ByteArray,
    val kekId: String,
) {
    /** Never the key's bytes: a vote row may be logged or printed. */
    override fun toString(): String = "WrappedKey($kekId)"
}

/** A stored ballot's sealed choice as the close reads it: its seat (the associated data) and the ciphertext, if any. */
class SealedBallot(
    val seatId: UUID,
    val sealed: ByteArray?,
)

/**
 * Sealed ballots that did not open at close (a ciphertext changed, moved to another seat or vote, or missing): the close
 * fails, the vote stays open (409 `BALLOT_SEAL_BROKEN`) and the security event is raised (ADR-0076). It names the vote and
 * how many failed, never a seat, a person or a choice.
 */
class BallotSealBrokenException(
    val voteId: UUID,
    val failed: Int,
    val ballots: Int,
) : RefusedException(
        "BALLOT_SEAL_BROKEN",
        "The secret ballots of this vote cannot be counted: $failed of $ballots do not open. " +
            "The vote stays open; cancel it and vote again.",
    )

/**
 * The secret ballot's cryptography (ADR-0076, option S3; ADR-0028's key hierarchy), pure apart from the key provider:
 *  - each secret vote gets its own AES-256-GCM key when it opens, kept only as a Tink keyset encrypted under the KEK with
 *    the tenant and the vote as associated data, so a wrapped key moved to another vote does not open;
 *  - a choice is sealed into one byte (so FOR, AGAINST and ABSTAIN seal to ciphertexts of one length) under a random nonce,
 *    with the tenant, the vote and the seat as associated data, so a ciphertext copied to another seat or vote does not open;
 *  - only [count] decrypts, and it returns the counts alone: no choice leaves it tied to a seat.
 * Nothing here logs, caches a key or keeps a plaintext.
 */
@Component
class BallotSeal(
    private val keys: KeyProvider,
) {
    /** A new key for [voteId], wrapped by the current KEK. */
    fun newKey(
        tenant: UUID,
        voteId: UUID,
    ): WrappedKey {
        val handle = KeysetHandle.generateNew(PARAMETERS, AeadConfig2026.get())
        val kekId = keys.currentKekId()
        val wrapped = TinkProtoKeysetFormat.serializeEncryptedKeyset(handle, keys.kek(kekId), keyData(tenant, voteId), AeadConfig2026.get())
        return WrappedKey(wrapped, kekId)
    }

    /** [choice] sealed for [seatId] on [voteId] under its [key]. */
    fun seal(
        tenant: UUID,
        voteId: UUID,
        key: WrappedKey,
        seatId: UUID,
        choice: BallotChoice,
    ): ByteArray = aead(tenant, voteId, key).encrypt(byteArrayOf(code(choice)), ballotData(tenant, voteId, seatId))

    /**
     * The counts of [ballots] on [voteId], each opened with its seat as associated data; [BallotSealBrokenException] when any
     * does not open (a ciphertext changed, moved or missing), or the key itself does not.
     */
    fun count(
        tenant: UUID,
        voteId: UUID,
        key: WrappedKey,
        ballots: List<SealedBallot>,
    ): Tally {
        val aead =
            try {
                aead(tenant, voteId, key)
            } catch (_: GeneralSecurityException) {
                throw BallotSealBrokenException(voteId, ballots.size, ballots.size)
            }
        val counts = IntArray(BallotChoice.entries.size)
        var failed = 0
        ballots.forEach { ballot ->
            val choice = ballot.sealed?.let { open(aead, it, ballotData(tenant, voteId, ballot.seatId)) }
            if (choice == null) failed++ else counts[choice.ordinal]++
        }
        if (failed > 0) throw BallotSealBrokenException(voteId, failed, ballots.size)
        return Tally(counts[BallotChoice.FOR.ordinal], counts[BallotChoice.AGAINST.ordinal], counts[BallotChoice.ABSTAIN.ordinal])
    }

    private fun open(
        aead: Aead,
        sealed: ByteArray,
        data: ByteArray,
    ): BallotChoice? =
        try {
            aead
                .decrypt(sealed, data)
                .takeIf { it.size == 1 }
                ?.let { plain -> BallotChoice.entries.firstOrNull { code(it) == plain[0] } }
        } catch (_: GeneralSecurityException) {
            null
        }

    private fun aead(
        tenant: UUID,
        voteId: UUID,
        key: WrappedKey,
    ): Aead =
        TinkProtoKeysetFormat
            .parseEncryptedKeyset(key.bytes, keys.kek(key.kekId), keyData(tenant, voteId), AeadConfig2026.get())
            .getPrimitive(AeadConfig2026.get(), Aead::class.java)

    companion object {
        private const val KEY_BYTES = 32
        private const val IV_BYTES = 12
        private const val TAG_BYTES = 16

        /** AES-256-GCM, 96-bit random nonces, 128-bit tags, no key-id prefix (one key per vote). */
        private val PARAMETERS: AesGcmParameters =
            AesGcmParameters
                .builder()
                .setKeySizeBytes(KEY_BYTES)
                .setIvSizeBytes(IV_BYTES)
                .setTagSizeBytes(TAG_BYTES)
                .setVariant(AesGcmParameters.Variant.NO_PREFIX)
                .build()

        /** The length of every sealed choice: nonce, one byte, tag. */
        const val SEALED_BYTES = IV_BYTES + 1 + TAG_BYTES

        private fun code(choice: BallotChoice): Byte = (choice.ordinal + 1).toByte()

        private fun keyData(
            tenant: UUID,
            voteId: UUID,
        ) = "memo/voting/key/v1/$tenant/$voteId".toByteArray(Charsets.UTF_8)

        private fun ballotData(
            tenant: UUID,
            voteId: UUID,
            seatId: UUID,
        ) = "memo/voting/ballot/v1/$tenant/$voteId/$seatId".toByteArray(Charsets.UTF_8)
    }
}
