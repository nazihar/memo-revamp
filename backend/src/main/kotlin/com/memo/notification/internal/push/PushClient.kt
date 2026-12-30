package com.memo.notification.internal.push

import com.memo.notification.PushPlatform
import org.springframework.stereotype.Component

/** What a phone is told (design E04 §2). Neither message says what happened, where, or to whom. */
internal sealed interface PushMessage {
    val name: String

    /** "You have [count] new items", as [title] says it in the person's language. */
    data class News(
        val title: String,
        val count: Int,
    ) : PushMessage {
        override val name get() = "NEWS"
    }

    /** Nothing visible: contact your server, which says whether this phone is still connected. */
    data object Check : PushMessage {
        override val name get() = "CHECK"
    }
}

/** What Apple or Google answered (design E04 §5). Reasons are their own codes, never the address. */
internal sealed interface PushAnswer {
    data object Accepted : PushAnswer

    /** The address leads nowhere any more. */
    data class Gone(
        val reason: String,
    ) : PushAnswer

    /** May pass later. */
    data class Later(
        val reason: String,
    ) : PushAnswer

    /** Our fault (a wrong key or topic): trying again changes nothing. */
    data class Refused(
        val reason: String,
    ) : PushAnswer
}

/** Sends to one platform. */
internal interface PushClient {
    val platform: PushPlatform

    fun send(
        address: String,
        message: PushMessage,
    ): PushAnswer
}

/** The platforms this installation has keys for. */
@Component
internal class PushClients(
    configured: List<PushClient>,
) {
    /** Tests put their own clients here. */
    @Volatile
    internal var clients: Map<PushPlatform, PushClient> = configured.associateBy { it.platform }

    fun of(platform: PushPlatform): PushClient? = clients[platform]

    fun any(): Boolean = clients.isNotEmpty()
}
