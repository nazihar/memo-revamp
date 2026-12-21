package com.memo.live

import com.memo.common.tenant.TenantId
import java.util.UUID

/** What a topic is about (design E07 §1.1). The wire name is the topic's prefix and the name `hello.topics` lists. */
enum class LiveTopicType(
    val wire: String,
) {
    /** One user's own hints (notifications). Its id never leaves the server: the user knows who they are. */
    USER("user"),

    /** A meeting's audience. */
    MEETING("meeting"),

    /** A meeting's officers (secretaries and managers): the notes per item. */
    OFFICERS("officers"),

    /**
     * One session's streams, on every node: only `session.ended` is sent on it, which closes them. Internal: never opened by
     * a browser, never in `hello.topics`; its id is the session's key (the identity module's `SessionKeys.of`).
     */
    SESSION("session"),
}

/** A topic: `user:<id>`, `meeting:<id>`, `officers:<id>` or the internal `session:<key>`; always keyed by tenant too. */
data class LiveTopic(
    val type: LiveTopicType,
    val id: UUID,
) {
    override fun toString(): String = "${type.wire}:$id"

    companion object {
        fun user(userId: UUID): LiveTopic = LiveTopic(LiveTopicType.USER, userId)

        fun meeting(meetingId: UUID): LiveTopic = LiveTopic(LiveTopicType.MEETING, meetingId)

        fun officers(meetingId: UUID): LiveTopic = LiveTopic(LiveTopicType.OFFICERS, meetingId)

        fun session(sessionKey: UUID): LiveTopic = LiveTopic(LiveTopicType.SESSION, sessionKey)

        /** The topic [text] names in the canonical form [toString] writes, or null. */
        internal fun parse(text: String): LiveTopic? {
            val type = LiveTopicType.entries.firstOrNull { text.startsWith(it.wire + ":") } ?: return null
            return LiveCodec.uuid(text.substring(type.wire.length + 1))?.let { LiveTopic(type, it) }
        }
    }
}

/**
 * The kinds of message and the only fields each may carry (design E07 §1.2, ADR-0079): the topic's meeting, the item for
 * [itemId] kinds, and a sequence, revision or version named [counter]. Never a user, a vote, text, a count or a choice.
 */
enum class LiveKind(
    val wire: String,
    val topic: LiveTopicType,
    /** Whether the message names an item: the current item, or the item whose notes changed. */
    val itemId: Boolean = false,
    /** The JSON name of the number the message carries, or null when it carries none. */
    val counter: String? = null,
    /** Whether [counter] must be present; otherwise it is optional. */
    val counterRequired: Boolean = counter != null,
) {
    USER_NOTIFICATIONS("user.notifications", LiveTopicType.USER),
    MEETING_STATE("meeting.state", LiveTopicType.MEETING, counter = "version", counterRequired = false),
    MEETING_AGENDA("meeting.agenda", LiveTopicType.MEETING, counter = "revision"),
    MEETING_ATTENDANCE("meeting.attendance", LiveTopicType.MEETING),
    MEETING_PROGRESS("meeting.progress", LiveTopicType.MEETING, itemId = true, counter = "seq"),
    MEETING_DECLARATIONS("meeting.declarations", LiveTopicType.MEETING),
    MEETING_VOTES("meeting.votes", LiveTopicType.MEETING),
    MEETING_DECISIONS("meeting.decisions", LiveTopicType.MEETING),
    MEETING_NOTES("meeting.notes", LiveTopicType.OFFICERS, itemId = true, counter = "seq"),

    /** The session ended: its streams say `bye SESSION_ENDED` and close. Never written to a browser as a hint. */
    SESSION_ENDED("session.ended", LiveTopicType.SESSION),
    ;

    companion object {
        internal fun of(wire: String): LiveKind? = entries.firstOrNull { it.wire == wire }
    }
}

/**
 * One hint (ADR-0079): published after commit, sent across nodes as `v1|tenant|topic|kind|itemId|n` (at most
 * [MAX_BYTES]), and written to the browser as an event named after [kind] with a small JSON body of ids. The constructor
 * refuses any field the kind does not carry.
 */
data class LiveMessage(
    val tenant: TenantId,
    val topic: LiveTopic,
    val kind: LiveKind,
    val itemId: UUID? = null,
    val n: Long? = null,
) {
    init {
        require(kind.topic == topic.type) { "${kind.wire} is not sent on a ${topic.type.wire} topic" }
        require((itemId != null) == kind.itemId) { "${kind.wire} ${if (kind.itemId) "names" else "never names"} an item" }
        require(n == null || kind.counter != null) { "${kind.wire} carries no number" }
        require(n != null || !kind.counterRequired) { "${kind.wire} carries its ${kind.counter}" }
        require(n == null || n >= 0) { "a sequence is never negative" }
    }

    /** The `NOTIFY` payload. */
    fun encode(): String = listOf(VERSION, tenant, topic, kind.wire, itemId ?: "", n ?: "").joinToString(SEPARATOR)

    /** The event's JSON body: the topic's meeting, the item and the number, as the kind names them; `{}` for a user hint. */
    internal fun body(): String =
        buildList {
            if (topic.type == LiveTopicType.MEETING || topic.type == LiveTopicType.OFFICERS) add("\"meetingId\":\"${topic.id}\"")
            itemId?.let { add("\"itemId\":\"$it\"") }
            n?.let { add("\"${kind.counter}\":$it") }
        }.joinToString(",", "{", "}")

    /** Messages with the same key replace each other while unsent: the later one is the newer state. */
    internal val foldKey: Triple<LiveTopic, LiveKind, UUID?> get() = Triple(topic, kind, itemId)

    companion object {
        const val VERSION = "v1"
        const val MAX_BYTES = 256
        internal const val SEPARATOR = "|"

        /** Reads a payload strictly; anything else is [LiveDecoded.Rejected] with the reason, never an exception. */
        fun decode(payload: String): LiveDecoded = LiveCodec.decode(payload)
    }
}

/** The result of reading a `NOTIFY` payload. */
sealed interface LiveDecoded {
    data class Accepted(
        val message: LiveMessage,
    ) : LiveDecoded

    /** [reason] is a fixed word (for the log and the counter); the payload itself is never logged. */
    data class Rejected(
        val reason: String,
    ) : LiveDecoded
}

/** The strict reader of payloads: canonical UUIDs, plain digits, known kinds, the kind's fields and nothing else. */
internal object LiveCodec {
    private const val PARTS = 6
    private const val MAX_DIGITS = 19
    private val UUID_FORM = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
    private val DIGITS = Regex("0|[1-9][0-9]{0,${MAX_DIGITS - 1}}")

    fun uuid(text: String): UUID? = if (UUID_FORM.matches(text)) UUID.fromString(text) else null

    @Suppress("ReturnCount") // one early return per refusal reads as the list of refusals
    fun decode(payload: String): LiveDecoded {
        if (payload.length > LiveMessage.MAX_BYTES || payload.toByteArray(Charsets.UTF_8).size > LiveMessage.MAX_BYTES) {
            return LiveDecoded.Rejected("oversize")
        }
        val parts = payload.split(LiveMessage.SEPARATOR)
        if (parts.size != PARTS) return LiveDecoded.Rejected("shape")
        if (parts[0] != LiveMessage.VERSION) return LiveDecoded.Rejected("version")
        val tenant = uuid(parts[1]) ?: return LiveDecoded.Rejected("tenant")
        val topic = LiveTopic.parse(parts[2]) ?: return LiveDecoded.Rejected("topic")
        val kind = LiveKind.of(parts[3]) ?: return LiveDecoded.Rejected("kind")
        val itemId = if (parts[4].isEmpty()) null else (uuid(parts[4]) ?: return LiveDecoded.Rejected("item"))
        val n =
            if (parts[5].isEmpty()) null else (parts[5].takeIf(DIGITS::matches)?.toLongOrNull() ?: return LiveDecoded.Rejected("number"))
        return runCatching { LiveMessage(TenantId(tenant), topic, kind, itemId, n) }
            .fold({ LiveDecoded.Accepted(it) }, { LiveDecoded.Rejected("fields") })
    }
}
