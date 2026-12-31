package com.memo.notification

import java.util.UUID

/** The systems memo can send push messages to (ADR-0093). */
enum class PushPlatform { IOS, ANDROID }

/**
 * Where connected phones get their push messages (ADR-0093). The identity module, which owns the devices, registers an
 * address for one and says when the device ended. Inside a tenant transaction.
 */
interface PushTargets {
    /** Whether this installation can send to [platform] and the organisation allows it. */
    fun available(platform: PushPlatform): Boolean

    /** Sets the address of [device]; another device that had it loses it. */
    fun register(
        device: UUID,
        user: UUID,
        platform: PushPlatform,
        address: String,
    )

    /** The person refused notifications in the phone's settings. */
    fun forget(device: UUID)

    /** The device was removed or signed out: it is told once to contact the server, and its address is then deleted. */
    fun ended(device: UUID)

    companion object {
        /** Whether the organisation allows notifications on phones; on unless it says [OFF]. */
        const val SETTING = "security.app.push"
        const val ON = "on"
        const val OFF = "off"

        /** Opaque, but part of a request path: nothing that could change the request. The table checks the same. */
        private val ADDRESS = Regex("^[A-Za-z0-9_:.-]{1,512}$")

        fun validAddress(address: String): Boolean = ADDRESS.matches(address)
    }
}
