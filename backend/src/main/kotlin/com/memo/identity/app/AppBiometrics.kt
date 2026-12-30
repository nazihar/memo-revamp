package com.memo.identity.app

import com.memo.audit.AuditLog
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantDsl
import com.memo.identity.SecuritySettings
import com.memo.identity.app.AppDevices.Companion.utc
import com.memo.identity.session.Factor
import com.memo.identity.session.SessionFactor
import com.memo.jooq.tables.references.IDENTITY_APP_CHALLENGE
import com.nimbusds.jose.JOSEException
import com.nimbusds.jose.jwk.Curve
import com.nimbusds.jose.jwk.ECKey
import com.nimbusds.jose.util.Base64URL
import org.springframework.stereotype.Service
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.PublicKey
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** A challenge as the phone gets it. */
data class AppChallenge(
    val challenge: String,
    val expiresAt: Instant,
)

/**
 * Confirming with a face or a fingerprint (ADR-0090): the phone signs a one-use challenge with a key its hardware
 * releases only after the check. The organisation may switch it off. Inside a tenant transaction.
 */
@Service
class AppBiometrics(
    private val tenantDsl: TenantDsl,
    private val devices: AppDevices,
    private val security: SecuritySettings,
    private val audit: AuditLog,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    fun allowed(): Boolean = security.biometricStepUp()

    /** A new challenge for [device]; the ones before it stop working. */
    fun challenge(device: UUID): AppChallenge {
        val c = IDENTITY_APP_CHALLENGE
        val secret = AppSecrets.next()
        val expiresAt = clock.instant().plus(AppProperties.CHALLENGE_LIFETIME)
        tenantDsl
            .current()
            .deleteFrom(c)
            .where(c.DEVICE_ID.eq(device))
            .execute()
        tenantDsl
            .current()
            .insertInto(c)
            .set(c.ID, ids.next())
            .set(c.TENANT_ID, tenantDsl.tenant().value)
            .set(c.DEVICE_ID, device)
            .set(c.CHALLENGE_HASH, AppSecrets.hash(secret))
            .set(c.EXPIRES_AT, utc(expiresAt))
            .execute()
        return AppChallenge(secret, expiresAt)
    }

    /** Takes [key] for [device] when it signed a challenge itself; false when it did not. */
    fun turnOn(
        device: UUID,
        key: PublicKey,
        challenge: String,
        signature: String,
    ): Boolean {
        val ok = allowed() && consume(device, challenge) && signed(key, device, challenge, signature)
        if (ok) devices.setBiometricKey(device, key.encoded)
        return ok
    }

    /** Refreshes the device's confirmation; false (audited) when the challenge or signature is not good. */
    fun confirm(
        device: AppDevice,
        challenge: String,
        signature: String,
    ): Boolean {
        val key = device.biometricKey?.let { KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(it)) }
        val ok = allowed() && key != null && consume(device.id, challenge) && signed(key, device.id, challenge, signature)
        if (ok) devices.proven(device.id, SessionFactor(Factor.BIOMETRIC, clock.instant()))
        audit.record(
            if (ok) "identity.step_up.succeeded" else "identity.step_up.failed",
            "identity.user",
            device.userId.toString(),
            after = mapOf("factor" to Factor.BIOMETRIC.name, "deviceId" to device.id.toString()),
        )
        return ok
    }

    private fun consume(
        device: UUID,
        challenge: String,
    ): Boolean {
        val c = IDENTITY_APP_CHALLENGE
        return tenantDsl
            .current()
            .deleteFrom(c)
            .where(c.DEVICE_ID.eq(device))
            .and(c.CHALLENGE_HASH.eq(AppSecrets.hash(challenge)))
            .and(c.EXPIRES_AT.gt(utc(clock.instant())))
            .execute() == 1
    }

    private fun signed(
        key: PublicKey,
        device: UUID,
        challenge: String,
        signature: String,
    ): Boolean {
        val bytes = AppSecrets.bytes(signature) ?: return false
        return try {
            Signature.getInstance("SHA256withECDSA").run {
                initVerify(key)
                update(message(device, challenge))
                verify(bytes)
            }
        } catch (_: GeneralSecurityException) {
            false
        }
    }

    companion object {
        /** What the phone signs; the device's id keeps a signature from counting for another one. */
        fun message(
            device: UUID,
            challenge: String,
        ): ByteArray = "memo-biometric-v1.$device.$challenge".toByteArray(Charsets.US_ASCII)

        /** The P-256 public key with these coordinates; null when they are not a point of the curve. */
        fun key(
            x: String,
            y: String,
        ): PublicKey? =
            try {
                ECKey.Builder(Curve.P_256, Base64URL(x), Base64URL(y)).build().toECPublicKey()
            } catch (_: JOSEException) {
                null
            } catch (_: IllegalArgumentException) {
                null
            } catch (_: IllegalStateException) {
                null
            }
    }
}
