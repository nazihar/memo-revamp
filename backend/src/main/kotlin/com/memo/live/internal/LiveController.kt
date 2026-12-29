package com.memo.live.internal

import com.memo.common.authz.SignedIn
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.web.ProblemTypes
import com.memo.identity.SessionKeys
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.Parameter
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.AsyncContext
import jakarta.servlet.AsyncEvent
import jakarta.servlet.AsyncListener
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.bind.annotation.RestControllerAdvice
import java.io.IOException
import java.time.Clock
import java.time.Duration
import java.util.UUID
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * `GET /api/v1/live` (ADR-0079, design E07 §3): the signed-in tab's event stream. It checks the switch, the topics
 * ([LiveTopics]: the meeting's 404 before any byte), the open rate and
 * the node's cap, then starts the servlet's async mode and hands the response to the hub, so no request thread and no
 * database connection is held while the stream is open. The stream touches the session only here, when it opens.
 *
 * The servlet's own async mode, not `SseEmitter`: the stream always ends by completing the response itself (`bye`, a
 * failed write, the container's error), never through an async dispatch or an exception handler, so an ended stream logs
 * nothing and writes no error body into a committed response.
 */
@RestController
@Tag(name = "live")
internal class LiveController(
    private val hub: LiveHub,
    private val properties: LiveProperties,
    private val limiter: RateLimiter,
    private val topics: LiveTopics,
    private val sessions: SessionKeys,
    private val clock: Clock,
) {
    @GetMapping("/api/v1/live")
    @SignedIn
    @Operation(
        operationId = "openLiveStream",
        summary = "The tab's live updates: a server-sent event stream of hints that carry ids only (ADR-0079)",
        description =
            "Opens with a padding comment, `retry:` and `event: hello` `{streamId, topics, heartbeatMs, lifetimeMs}`. " +
                "Then `event: heartbeat` every heartbeatMs; the hints `user.notifications`, `meeting.state`, " +
                "`meeting.agenda`, `meeting.attendance`, `meeting.progress`, `meeting.declarations`, `meeting.votes`, " +
                "`meeting.decisions` and `meeting.notes`, each a small JSON body of ids; `event: resync` `{}` (refetch every " +
                "live query); and at the end `event: bye` `{reason, retryMs}` with reason LIFETIME, SHUTDOWN, " +
                "SESSION_ENDED or REPLACED. On a hint the client refetches through the normal endpoints. Not for the " +
                "generated client: browsers open it with EventSource.",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "The event stream",
                content = [Content(mediaType = TEXT_EVENT_STREAM, schema = Schema(type = "string"))],
            ),
            ApiResponse(
                responseCode = "404",
                description = "Live updates are switched off on this server (poll instead), or the meeting is not one the viewer sees",
            ),
            ApiResponse(
                responseCode = "403",
                description = "Opened from another site (`Sec-Fetch-Site` other than same-origin): only this site's pages open it",
            ),
            ApiResponse(responseCode = "406", description = "The request's Accept does not name text/event-stream itself (no wildcard)"),
            ApiResponse(responseCode = "429", description = "Too many streams opened (30 a minute); see Retry-After"),
            ApiResponse(responseCode = "503", description = "This server holds all the streams it can; see Retry-After"),
        ],
    )
    fun open(
        @Parameter(
            description =
                "A meeting the viewer may read: its audience's hints too, and its officers' (the notes per item) for those " +
                    "who keep its notes. 404 when the viewer does not see it, before any byte of the stream.",
        )
        @RequestParam(required = false) meeting: UUID?,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        if (!properties.enabled) throw LiveOffException()
        // A full node says so before any read (the topics, the rate limit, the session): cheap under a reconnect storm.
        hub.refuseWhenFull()
        val tenant = TenantContext.current()
        val user = (ActorContext.current().actor as? Actor.User)?.userId ?: error("signed-in user expected")
        // The meeting's 404 first, so a JSON client (the authorisation matrix) learns what a browser would.
        val granted = topics.of(user, meeting)
        requireStreamRequest(request)
        limiter.consume(RateLimit.LIVE_OPEN_PER_USER, "$tenant:$user")
        // The session once more after the stream is registered: one that ended meanwhile closes it at once (E07 T4).
        hub.open(LiveOwner(tenant, user), granted, session(request), { sessions.current(request) != null }) {
            response.contentType = "$TEXT_EVENT_STREAM;charset=UTF-8"
            response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store")
            // nginx honours it whatever its location says (design E07 §3); other proxies are in T5's runbook.
            response.setHeader("X-Accel-Buffering", "no")
            ServletLiveSink(request.startAsync(request, response).apply { timeout = hub.asyncTimeoutMs })
        }
    }

    /**
     * 406 unless the client asks for an event stream by name; 403 when another site opened it: a top-level navigation from
     * another site carries the cookie (SameSite=Lax), so only this site's own fetch opens a stream.
     */
    private fun requireStreamRequest(request: HttpServletRequest) {
        if (!acceptsEventStream(request.getHeader(HttpHeaders.ACCEPT))) throw LiveNotAcceptableException()
        if (!sameOrigin(request.getHeader(SEC_FETCH_SITE))) throw LiveCrossSiteException()
    }

    /** The session's key, so the stream closes when the session ends on any node (E07 T3); ended meanwhile: 401. */
    private fun session(request: HttpServletRequest): LiveSession {
        val session = sessions.current(request) ?: throw LiveSessionEndedException()
        return LiveSession(session.key, Duration.between(clock.instant(), session.expiresAt))
    }

    companion object {
        const val TEXT_EVENT_STREAM = "text/event-stream"
        private val EVENT_STREAM = MediaType.TEXT_EVENT_STREAM

        const val SEC_FETCH_SITE = "Sec-Fetch-Site"

        /**
         * One of the `Accept` types is `text/event-stream` itself, not refused (q > 0): the app's client and EventSource send
         * exactly that. No `Accept`, or only a wildcard (all types, or all text, as a browser's navigation sends), is not enough.
         */
        internal fun acceptsEventStream(accept: String?): Boolean =
            !accept.isNullOrBlank() &&
                runCatching {
                    MediaType.parseMediaTypes(accept).any { it.equalsTypeAndSubtype(EVENT_STREAM) && it.qualityValue > 0.0 }
                }.getOrDefault(false)

        /** No `Sec-Fetch-Site` (an older browser, a script) or `same-origin`; `same-site`, `cross-site` and `none` are refused. */
        internal fun sameOrigin(site: String?): Boolean = site == null || site.equals("same-origin", ignoreCase = true)
    }
}

/**
 * The response of an open stream. Writes come from the stream's writer only, one at a time.
 *
 * Once the async request is complete, Tomcat reuses its request and response for the next connection, so nothing may be
 * inside a write then. A write that fails tells the container, whose own thread calls [onError] while the writer is still
 * returning: completing at once let the late "Broken pipe" land on the next stream's response and end it with no `bye`
 * (`LiveSessionEndIT` on CI). [using] makes the completion wait for the write, and refuses a write after it.
 */
internal class ServletLiveSink(
    private val async: AsyncContext,
) : LiveSink,
    AsyncListener {
    private val out = async.response.outputStream

    private val using = ReentrantLock()
    private var completed = false

    @Volatile private var gone: (() -> Unit)? = null

    init {
        async.addListener(this)
    }

    override fun write(text: String) =
        using.withLock {
            if (completed) throw IOException("the response has ended")
            out.write(text.toByteArray(Charsets.UTF_8))
            out.flush()
        }

    override fun complete() =
        using.withLock {
            if (!completed) {
                completed = true
                runCatching { async.complete() }
            }
        }

    override fun onGone(action: () -> Unit) {
        gone = action
    }

    override fun onComplete(event: AsyncEvent) = Unit

    override fun onTimeout(event: AsyncEvent) = ended()

    override fun onError(event: AsyncEvent) = ended()

    override fun onStartAsync(event: AsyncEvent) = Unit

    private fun ended() {
        gone?.invoke()
        complete()
    }
}

/** `memo.live.enabled=false`: the clients poll. */
internal class LiveOffException : RuntimeException("live updates are off")

/** The session ended between the security chain's check and the stream's open: the same 401 the chain gives. */
internal class LiveSessionEndedException : RuntimeException("session ended")

/** A request that does not take an event stream (a JSON client): refused before the stream opens. */
internal class LiveNotAcceptableException : RuntimeException("not an event-stream request")

/** A stream asked for from another site, or by typing its address (`Sec-Fetch-Site`): 403. */
internal class LiveCrossSiteException : RuntimeException("live stream from another site")

/** The live endpoint's own refusals; the open rate is the common 429 (ADR-0025). */
@RestControllerAdvice(basePackageClasses = [LiveController::class])
@Order(Ordered.HIGHEST_PRECEDENCE)
internal class LiveProblems {
    @ExceptionHandler(LiveOffException::class)
    fun off(): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.NOT_FOUND).body(ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "Not found"))

    @ExceptionHandler(LiveSessionEndedException::class)
    fun sessionEnded(): ResponseEntity<ProblemDetail> =
        ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(
            ProblemTypes.of(HttpStatus.UNAUTHORIZED, ProblemTypes.SESSION_ENDED, SESSION_ENDED).apply {
                setProperty("reason", ProblemTypes.SESSION_ENDED_REASON)
            },
        )

    @ExceptionHandler(LiveNotAcceptableException::class)
    fun notAcceptable(): ResponseEntity<ProblemDetail> =
        ResponseEntity
            .status(HttpStatus.NOT_ACCEPTABLE)
            .body(ProblemDetail.forStatusAndDetail(HttpStatus.NOT_ACCEPTABLE, "This is an event stream: accept text/event-stream."))

    @ExceptionHandler(LiveCrossSiteException::class)
    fun crossSite(): ResponseEntity<ProblemDetail> =
        ResponseEntity
            .status(HttpStatus.FORBIDDEN)
            .body(ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, "Live updates are opened by this site's own pages."))

    @ExceptionHandler(LiveFullException::class)
    fun full(ex: LiveFullException): ResponseEntity<ProblemDetail> =
        ResponseEntity
            .status(HttpStatus.SERVICE_UNAVAILABLE)
            .header(HttpHeaders.RETRY_AFTER, ex.retryAfterSeconds.toString())
            .body(ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, BUSY))

    private companion object {
        const val BUSY = "Live updates are busy on this server. Try again later."
        const val SESSION_ENDED = "Your session ended."
    }
}
