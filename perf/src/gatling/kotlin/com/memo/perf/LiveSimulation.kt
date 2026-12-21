package com.memo.perf

import io.gatling.http.action.sse.SseInboundMessage
import io.gatling.javaapi.core.ChainBuilder
import io.gatling.javaapi.core.CoreDsl.StringBody
import io.gatling.javaapi.core.CoreDsl.asLongAs
import io.gatling.javaapi.core.CoreDsl.atOnceUsers
import io.gatling.javaapi.core.CoreDsl.details
import io.gatling.javaapi.core.CoreDsl.exec
import io.gatling.javaapi.core.CoreDsl.jsonPath
import io.gatling.javaapi.core.CoreDsl.nothingFor
import io.gatling.javaapi.core.CoreDsl.rampUsers
import io.gatling.javaapi.core.CoreDsl.repeat
import io.gatling.javaapi.core.CoreDsl.scenario
import io.gatling.javaapi.core.CoreDsl.substring
import io.gatling.javaapi.core.Session
import io.gatling.javaapi.core.Simulation
import io.gatling.javaapi.http.HttpDsl
import io.gatling.javaapi.http.HttpDsl.headerRegex
import io.gatling.javaapi.http.HttpDsl.http
import io.gatling.javaapi.http.HttpDsl.status
import io.gatling.javaapi.http.HttpProtocolBuilder
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Random
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import java.util.function.BiFunction
import javax.management.MBeanServerConnection
import javax.management.ObjectName
import javax.management.remote.JMXConnector
import javax.management.remote.JMXConnectorFactory
import javax.management.remote.JMXServiceURL
import kotlin.concurrent.thread
import kotlin.math.ceil

/**
 * Live updates under load (Phase 5 E07 T5, design E07 §7): many open streams on two nodes behind the web proxy, one
 * committee meeting followed by its audience while the secretary moves the item in progress once a second, and a node
 * restarted under load.
 *
 * Phases (each starts when the one before it has):
 * 1. **Sign-in:** the secretary prepares a meeting of the demo MCC with [ITEMS] items and starts it; the MCC's audience
 *    (the chair, the vice-chair, a member, the secretary) and [users] people of volume V2 sign in. Sign-ins are limited to
 *    20 a minute per address, so this takes about `users` × 3 s.
 * 2. **Streams:** [streams] user streams of the volume people through `baseUrl` (the web proxy, round robin over the
 *    nodes), opened over [rampSeconds]; each holds until the end and behaves as the page does (`web/src/lib/live/client.ts`):
 *    after a `bye` it opens again once its `retryMs` is over; a refused open waits 1 s, 2 s, … 30 s (jittered), and three
 *    failures in two minutes, or [STALE] of silence, mean polling for [POLLING] before the next try.
 * 3. **The meeting:** [meetingClients] streams of the audience on the meeting's topic, spread over `nodeUrls` (each
 *    node directly, so a hint's path is known), and the secretary moving the item once a second on the first node for
 *    [meetingSeconds]. Each client reads the register and the quorum again after a `meeting.progress` (as the page does).
 *    Commit → event is measured from the move's request to the hint's arrival, per node of the stream: node 1 is the
 *    secretary's own, the others are cross-node.
 * 4. **Restart:** with `-DrestartCommand`, the command is run [RESTART_DELAY] after the meeting (CI: `docker restart` of
 *    the second node); the streams then hold for [afterSeconds] more. Each `bye` and the next `hello` of the same stream
 *    give the time to live again.
 *
 * With `-DjmxAddresses` (each node's JMX `host:port`, the load overlay's `metrics` endpoint over JMX: the management
 * port's HTTP endpoints stay closed), every [SAMPLE] the heap, the streams, the publisher's `NOTIFY` transactions and
 * its queue are read. The summary (`perf/build/reports/live-summary.json`) carries
 * the percentiles, the counts and `pass` against the budgets of design §7; Gatling's own assertions cover the
 * refetches (attendance p95 80 ms) and the error rate.
 *
 * Password `MEMO_DEMO_PASSWORD`, TOTP secret `MEMO_DEMO_TOTP_SECRET` (environment, never the command line).
 */
class LiveSimulation : Simulation() {
    private val baseUrl = System.getProperty("baseUrl", "http://127.0.0.1:18100")
    private val nodeUrls =
        System
            .getProperty("nodeUrls", baseUrl)
            .split(",")
            .map(String::trim)
            .filter(String::isNotEmpty)
    private val jmxAddresses =
        System
            .getProperty("jmxAddresses", "")
            .split(",")
            .map(String::trim)
            .filter(String::isNotEmpty)
    private val volumeHost = System.getProperty("volumeHost", "volume.localhost")
    private val demoHost = System.getProperty("demoHost", "demo.localhost")
    private val users = Integer.getInteger("users", USERS)
    private val streams = Integer.getInteger("streams", STREAMS)
    private val rampSeconds = Integer.getInteger("rampSeconds", RAMP_SECONDS).toLong()
    private val meetingClients = Integer.getInteger("meetingClients", MEETING_CLIENTS)
    private val meetingSeconds = Integer.getInteger("meetingSeconds", MEETING_SECONDS).toLong()
    private val afterSeconds = Integer.getInteger("afterSeconds", AFTER_SECONDS).toLong()
    private val restartCommand = System.getProperty("restartCommand", "")
    private val report = Path.of(System.getProperty("summary", "build/reports/live-summary.json"))
    private val password = requireNotNull(System.getenv("MEMO_DEMO_PASSWORD")) { "set MEMO_DEMO_PASSWORD" }
    private val totpSecret = System.getenv("MEMO_DEMO_TOTP_SECRET").orEmpty()
    private val clock = Clock.systemUTC()
    private val random = Random()

    // Shared between the virtual users.
    private val volumeSessions = CopyOnWriteArrayList<String>()
    private val demoSessions = CopyOnWriteArrayList<String>()
    private val picked = AtomicInteger()
    private val meeting = ConcurrentHashMap<String, Any>()

    /** When the streams phase started (ms), set by its first user; the other phases count from it. */
    private val phaseStart = AtomicLong()
    private val restartedAt = AtomicLong()

    /** When each move (by its new `seq`) was sent. */
    private val sent = ConcurrentHashMap<Int, Long>()
    private val latencies = List(nodeUrls.size) { ConcurrentLinkedQueue<Long>() }
    private val gaps = ConcurrentHashMap<String, ConcurrentLinkedQueue<Long>>()
    private val counts = ConcurrentHashMap<String, AtomicInteger>()
    private val samples = List(jmxAddresses.size) { CopyOnWriteArrayList<Sample>() }
    private val connectors = arrayOfNulls<JMXConnector>(jmxAddresses.size)
    private val sampler = Executors.newSingleThreadScheduledExecutor { Thread(it, "live-metrics").apply { isDaemon = true } }

    private fun protocol(host: String): HttpProtocolBuilder =
        http
            .baseUrl(baseUrl)
            .header("Host", host)
            .acceptHeader("application/json")
            .contentTypeHeader("application/json")
            .userAgentHeader("memo-perf-live")
            .sseUnmatchedInboundMessageBufferSize(BUFFER)

    private fun count(name: String) = counts.computeIfAbsent(name) { AtomicInteger() }.incrementAndGet()

    private fun now() = clock.millis()

    private fun streamsUntil() =
        phaseStart.get() + TimeUnit.SECONDS.toMillis(rampSeconds + SETTLE + meetingSeconds + RESTART_DELAY + afterSeconds)

    private fun meetingFrom() = phaseStart.get() + TimeUnit.SECONDS.toMillis(rampSeconds + SETTLE)

    private fun meetingUntil() = meetingFrom() + TimeUnit.SECONDS.toMillis(meetingSeconds)

    // The cookies are carried by hand from Set-Cookie, as in the other simulations (Secure cookies over plain HTTP).
    private fun signIn(): ChainBuilder =
        exec(
            http("GET /auth/csrf")
                .get("/api/v1/auth/csrf")
                .check(status().shouldBe(NO_CONTENT), headerRegex("Set-Cookie", "XSRF-TOKEN=([^;]+)").saveAs("xsrf")),
        ).exec(
            http("POST /auth/login")
                .post("/api/v1/auth/login")
                .header("Cookie", "XSRF-TOKEN=#{xsrf}")
                .header("X-XSRF-TOKEN", "#{xsrf}")
                .body(StringBody { session -> """{"email":"${session.getString("email")}","password":"$password"}""" })
                .check(
                    status().shouldBe(OK),
                    headerRegex("Set-Cookie", "$SESSION_COOKIE=([^;]+)").saveAs("session"),
                    jsonPath("\$.state").saveAs("state"),
                ),
        ).exec(csrf("GET /auth/csrf (signed in)"))
            .doIf { session -> session.getString("state") == "MFA_REQUIRED" }
            .then(
                exec(
                    http("POST /auth/mfa")
                        .post("/api/v1/auth/mfa")
                        .header("Cookie", "$SESSION_COOKIE=#{session}; XSRF-TOKEN=#{xsrf}")
                        .header("X-XSRF-TOKEN", "#{xsrf}")
                        .body(StringBody { _ -> """{"code":"${Totp.code(totpSecret, clock.instant().epochSecond)}"}""" })
                        .check(status().shouldBe(OK), headerRegex("Set-Cookie", "$SESSION_COOKIE=([^;]+)").optional().saveAs("session")),
                ).exec(csrf("GET /auth/csrf (after MFA)")),
            )

    private fun csrf(name: String) =
        http(name)
            .get("/api/v1/auth/csrf")
            .header("Cookie", "$SESSION_COOKIE=#{session}")
            .check(status().shouldBe(NO_CONTENT), headerRegex("Set-Cookie", "XSRF-TOKEN=([^;]+)").optional().saveAs("xsrf"))

    /** A POST of the signed-in user; [version] (a session key) goes as `If-Match`. */
    private fun post(
        name: String,
        path: String,
        body: String,
        version: String? = null,
    ) = http(name)
        .post(path)
        .header("Cookie", "$SESSION_COOKIE=#{session}; XSRF-TOKEN=#{xsrf}")
        .header("X-XSRF-TOKEN", "#{xsrf}")
        .header("Idempotency-Key", "#{randomUuid()}")
        .let { if (version == null) it else it.header("If-Match", "\"#{$version}\"") }
        .body(StringBody(body))

    private fun get(
        name: String,
        path: String,
    ) = http(name).get(path).header("Cookie", "$SESSION_COOKIE=#{session}")

    /** The meeting's start and end, local to Dhaka (the MCC's zone), as the API takes them. */
    private fun at(minutes: Long): String =
        LocalDateTime
            .now(clock.withZone(ZoneId.of(ZONE)))
            .plusMinutes(minutes)
            .truncatedTo(ChronoUnit.MINUTES)
            .format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:00"))

    /** The secretary prepares the meeting (as the T6 journey does) and starts it on its first item. */
    private val prepare =
        scenario("prepare the meeting")
            .exec { it.setAll(mapOf("email" to SECRETARY, "startsAt" to at(-START_BEFORE_MIN), "endsAt" to at(END_AFTER_MIN))) }
            .exec(signIn())
            .exec(
                get("GET /forums", "/api/v1/forums").check(status().`in`(OK, CREATED), jsonPath("$..[?(@.code=='MCC')].id").saveAs("mcc")),
            ).exec(
                post(
                    "POST /forums/{id}/meetings",
                    "/api/v1/forums/#{mcc}/meetings",
                    """{"kind":"ORDINARY","title":"Load live meeting","startsAt":"#{startsAt}","endsAt":"#{endsAt}",""" +
                        """"timeZone":"$ZONE","mode":"IN_PERSON","location":"Credit Committee Room"}""",
                ).check(status().`in`(OK, CREATED), jsonPath("\$.id").saveAs("meeting")),
            ).exec(
                post("POST /meetings/{id}/agenda", "/api/v1/meetings/#{meeting}/agenda", """{"from":"TEMPLATE"}""")
                    .check(
                        status().`in`(OK, CREATED),
                        jsonPath("\$.version").saveAs("draft"),
                        jsonPath("\$.sections[?(@.title=='For decision')].id").saveAs("section"),
                    ),
            ).exec(
                repeat(ITEMS, "n").on(
                    post(
                        "POST /meetings/{id}/agenda/items",
                        "/api/v1/meetings/#{meeting}/agenda/items",
                        """{"kind":"ITEM","sectionId":"#{section}","title":"Load item #{n}","purpose":"DECISION","minutes":10}""",
                        "draft",
                    ).check(
                        status().`in`(OK, CREATED),
                        jsonPath("\$.version").saveAs("draft"),
                        jsonPath("\$.sections[?(@.title=='For decision')].items[*].id").findAll().saveAs("items"),
                    ),
                ),
            ).exec(
                post(
                    "POST /meetings/{id}/agenda/chair-agreement",
                    "/api/v1/meetings/#{meeting}/agenda/chair-agreement",
                    """{"onBehalf":true,"note":"In person"}""",
                    "draft",
                ).check(status().`in`(OK, CREATED), jsonPath("\$.version").saveAs("draft")),
            ).exec(meetingVersion())
            .exec(
                post(
                    "POST /meetings/{id}/schedule",
                    "/api/v1/meetings/#{meeting}/schedule",
                    "{}",
                    "version",
                ).check(status().`in`(OK, CREATED)),
            ).exec(
                post(
                    "POST /meetings/{id}/agenda/publish",
                    "/api/v1/meetings/#{meeting}/agenda/publish",
                    "{}",
                    "draft",
                ).check(status().`in`(OK, CREATED)),
            ).exec(meetingVersion())
            .exec(post("POST /meetings/{id}/start", "/api/v1/meetings/#{meeting}/start", "{}", "version").check(status().`in`(OK, CREATED)))
            .exec(
                post("POST /meetings/{id}/progress (first)", "/api/v1/meetings/#{meeting}/progress", """{"itemId":"#{items(0)}"}""")
                    .check(status().`in`(OK, CREATED), jsonPath("\$.seq").ofInt().saveAs("seq")),
            ).exitHereIfFailed()
            .exec { session ->
                meeting["id"] = session.getString("meeting")!!
                meeting["items"] = session.getList<String>("items")
                meeting["session"] = session.getString("session")!!
                meeting["xsrf"] = session.getString("xsrf")!!
                meeting["seq"] = session.getInt("seq")
                demoSessions += session.getString("session")!!
                session
            }

    private fun meetingVersion() =
        get("GET /meetings/{id}", "/api/v1/meetings/#{meeting}").check(status().`in`(OK, CREATED), jsonPath("\$.version").saveAs("version"))

    private val audienceSignIn =
        scenario("audience signs in")
            .feed(AUDIENCE.map { mapOf<String, Any>("email" to it) }.iterator())
            .exec(signIn())
            .exec { session ->
                demoSessions += session.getString("session")!!
                session
            }

    private val volumeSignIn =
        scenario("volume people sign in")
            .feed(
                (1..users)
                    .map { n ->
                        mapOf<String, Any>(
                            "email" to if (n % 2 == 1) "approver${(n + 1) / 2}@volume.example" else "initiator${n / 2}@volume.example",
                        )
                    }.iterator(),
            ).exec(signIn())
            .exec { session ->
                volumeSessions += session.getString("session")!!
                session
            }

    /**
     * Opens the stream at [url] (`#{session}` signed in) and waits for its `hello`. The cookie jar is emptied first: a
     * cookie it caught from a refetch (XSRF-TOKEN) would replace the session cookie set here.
     */
    private fun open(url: (Session) -> String) =
        exec(HttpDsl.flushCookieJar()).exec(
            HttpDsl
                .sse("GET /live")
                .get { session -> url(session) }
                .header("Accept", "text/event-stream")
                .header("Cookie", "$SESSION_COOKIE=#{session}")
                .await(HELLO_WAIT)
                .on(HttpDsl.sse.checkMessage("hello").matching(substring("\"event\":\"hello\""))),
        )

    /**
     * Reads what the stream received since the last look: hints (each kind counted; a `meeting.progress` timed against
     * its move) and the `bye`, whose `retryMs` says when to open again (as the page does).
     */
    private fun observe(node: Int) =
        BiFunction<List<SseInboundMessage>, Session, Session> { messages, session ->
            var lastSeen = session.getLong("lastSeen")
            var byeAt = session.getLong("byeAt")
            var reopenAt = session.getLong("reopenAt")
            var bye = session.getString("bye").orEmpty()
            var refetch = false
            messages.forEach { message ->
                val text = message.message()
                val at = message.timestamp()
                lastSeen = maxOf(lastSeen, at)
                val kind = EVENT.find(text)?.groupValues?.get(1) ?: "(retry only)"
                count("event $kind")
                when (kind) {
                    "bye" -> {
                        bye = REASON.find(text)?.groupValues?.get(1) ?: "?"
                        byeAt = at
                        reopenAt = at + (
                            RETRY
                                .find(text)
                                ?.groupValues
                                ?.get(1)
                                ?.toLong() ?: 0L
                        )
                    }

                    "meeting.progress" -> {
                        val seq =
                            SEQ
                                .find(text)
                                ?.groupValues
                                ?.get(1)
                                ?.toInt()
                        seq?.let(sent::get)?.let { latencies[node].add(at - it) } ?: count("progress unmatched")
                        refetch = true
                    }

                    // Any other hint makes the page read again; the heartbeat and a reconnect's hello do not.
                    else -> {
                        if (kind != "heartbeat" && kind != "hello") refetch = true
                    }
                }
            }
            session.setAll(mapOf("lastSeen" to lastSeen, "byeAt" to byeAt, "reopenAt" to reopenAt, "bye" to bye, "refetch" to refetch))
        }

    /**
     * Whether the stream is to be opened again: its `bye`'s retry, or the wait after a refused open, is over. A stream
     * silent for [STALE] goes to polling for [POLLING] first, as the page does.
     */
    private fun due(session: Session): Boolean {
        val reopenAt = session.getLong("reopenAt")
        return if (reopenAt > 0) {
            now() >= reopenAt
        } else {
            now() - session.getLong("lastSeen") > STALE.toMillis()
        }
    }

    /**
     * After an open: a `hello` resets the failures; a refused open (503 at the cap, 429, a proxy's 502) waits as the page
     * does, 1 s then 2 s doubling to 30 s, jittered down to half, and after three failures in two minutes polls for
     * [POLLING] before trying again (design E07 §1.2).
     */
    private fun opened(session: Session): Session {
        if (!session.isFailed) {
            return session.setAll(mapOf("lastSeen" to now(), "byeAt" to 0L, "reopenAt" to 0L, "failures" to 0, "firstFailure" to 0L))
        }
        count("refused (${session.scenario()})")
        val first = session.getLong("firstFailure").takeIf { it > 0 && now() - it < FAILURE_WINDOW.toMillis() } ?: now()
        val failures = if (first == session.getLong("firstFailure")) session.getInt("failures") + 1 else 1
        val wait =
            if (failures >= MAX_FAILURES) {
                count("fell back to polling")
                POLLING.toMillis()
            } else {
                val backoff = minOf(FIRST_BACKOFF.toMillis() shl (failures - 1), MAX_BACKOFF.toMillis())
                backoff / 2 + random.nextLong(backoff / 2 + 1)
            }
        return session
            .markAsSucceeded()
            .setAll(mapOf("reopenAt" to now() + wait, "failures" to if (failures >= MAX_FAILURES) 0 else failures, "firstFailure" to first))
    }

    /** Closes and opens the stream again; the time from the `bye` (or the silence) to the new `hello` is recorded. */
    private fun reopen(url: (Session) -> String) =
        exec { session ->
            if (session.getLong("reopenAt") == 0L) {
                count("polling (silence)")
                session.set("reopenAt", now() + POLLING.toMillis()).set("byeAt", 0L)
            } else {
                session
            }
        }.doIf { session -> now() >= session.getLong("reopenAt") }
            .then(
                exec(HttpDsl.sse("GET /live").close())
                    .exec(open(url))
                    .exec { session ->
                        val live = !session.isFailed
                        val byeAt = session.getLong("byeAt")
                        if (live && byeAt > 0) {
                            val reason = session.getString("bye").orEmpty()
                            gaps.computeIfAbsent(reason) { ConcurrentLinkedQueue() }.add(now() - byeAt)
                            count("reopened ($reason)")
                        }
                        opened(session).let { if (live) it.set("refetch", true) else it }
                    },
            )

    /** Holds the stream until [until], looking every [LOOK]; [then] after a hint or a reopen (the page's refetch). */
    private fun hold(
        until: () -> Long,
        url: (Session) -> String,
        then: ChainBuilder?,
    ) = exec { it.setAll(mapOf("byeAt" to 0L, "bye" to "", "failures" to 0, "firstFailure" to 0L)) }
        .exec(open(url))
        .exec(::opened)
        .exec(
            asLongAs { _ -> now() < until() }.on(
                exec(HttpDsl.sse.processUnmatchedMessages { messages, session -> observe(session.getInt("node")).apply(messages, session) })
                    .doIf(::due)
                    .then(reopen(url))
                    .let { if (then == null) it else it.doIf { session -> session.getBoolean("refetch") }.then(then) }
                    .pause(LOOK),
            ),
        ).exec(HttpDsl.sse("GET /live").close())

    private val bulk =
        scenario("user streams")
            .exec { session ->
                phaseStart.compareAndSet(0, now())
                session.setAll(mapOf("session" to volumeSessions[picked.getAndIncrement() % volumeSessions.size], "node" to 0))
            }.exec(hold(::streamsUntil, { "/api/v1/live" }, null))

    private val audience =
        scenario("meeting streams")
            .exec { session ->
                val n = picked.getAndIncrement()
                session.setAll(
                    mapOf(
                        "session" to demoSessions[n % demoSessions.size],
                        "node" to n % nodeUrls.size,
                        "meetingId" to meeting["id"]!!,
                    ),
                )
            }.exec(
                hold(
                    ::meetingUntil,
                    { session -> "${nodeUrls[session.getInt("node")]}/api/v1/live?meeting=${meeting["id"]}" },
                    // The page reads with its own cookie only: whatever the jar caught (a refreshed XSRF-TOKEN) would replace it.
                    exec(HttpDsl.flushCookieJar())
                        .exec(get(ATTENDANCE, "/api/v1/meetings/#{meetingId}/attendance"))
                        .exec(HttpDsl.flushCookieJar())
                        .exec(get(QUORUM, "/api/v1/meetings/#{meetingId}/quorum")),
                ),
            )

    /** The secretary moves to the next item once a second, on the first node, with the `seq` it last saw. */
    private val secretary =
        scenario("secretary moves on")
            .exec { session ->
                session.setAll(
                    mapOf(
                        "session" to meeting["session"]!!,
                        "xsrf" to meeting["xsrf"]!!,
                        "meetingId" to meeting["id"]!!,
                        "seq" to meeting["seq"]!!,
                        "k" to 0,
                    ),
                )
            }.exec(
                asLongAs { _ -> now() < meetingUntil() }.on(
                    exec { session ->
                        @Suppress("UNCHECKED_CAST")
                        val items = meeting["items"] as List<String>
                        val k = session.getInt("k") + 1
                        sent[session.getInt("seq") + 1] = now()
                        session.setAll(mapOf("k" to k, "item" to items[k % items.size]))
                    }.exec(
                        http(MOVE)
                            .post("${nodeUrls.first()}/api/v1/meetings/#{meetingId}/progress")
                            .header("Cookie", "$SESSION_COOKIE=#{session}; XSRF-TOKEN=#{xsrf}")
                            .header("X-XSRF-TOKEN", "#{xsrf}")
                            .header("Idempotency-Key", "#{randomUuid()}")
                            .header("If-Match", "\"#{seq}\"")
                            .body(StringBody("""{"itemId":"#{item}"}"""))
                            .check(status().shouldBe(OK), jsonPath("\$.seq").ofInt().saveAs("seq")),
                    ).pause(Duration.ofSeconds(1)),
                ),
            )

    init {
        require(nodeUrls.isNotEmpty())
        sampler.scheduleAtFixedRate(::sample, 0, SAMPLE.seconds, TimeUnit.SECONDS)
        val signInSeconds = ceil(users * LOGIN_SPACING_S).toLong()
        setUp(
            prepare.injectOpen(atOnceUsers(1)).protocols(protocol(demoHost)),
            audienceSignIn.injectOpen(atOnceUsers(AUDIENCE.size)).protocols(protocol(demoHost)),
            volumeSignIn
                .injectOpen(nothingFor(Duration.ofSeconds(SIGN_IN_PAUSE)), rampUsers(users).during(Duration.ofSeconds(signInSeconds)))
                .protocols(protocol(volumeHost))
                .andThen(
                    bulk.injectOpen(rampUsers(streams).during(Duration.ofSeconds(rampSeconds))).protocols(protocol(volumeHost)),
                    audience
                        .injectOpen(
                            nothingFor(Duration.ofSeconds(rampSeconds)),
                            rampUsers(meetingClients).during(Duration.ofSeconds(MEETING_RAMP)),
                        ).protocols(protocol(demoHost)),
                    secretary
                        .injectOpen(nothingFor(Duration.ofSeconds(rampSeconds + SETTLE)), atOnceUsers(1))
                        .protocols(protocol(demoHost)),
                ),
        ).assertions(
            details(ATTENDANCE).responseTime().percentile(P95).lt(ATTENDANCE_BUDGET_MS),
            details(MOVE).failedRequests().count().lt(1L),
        )
        if (restartCommand.isNotBlank()) {
            thread(isDaemon = true, name = "live-restart") {
                while (phaseStart.get() == 0L) Thread.sleep(POLL_MS)
                val at = meetingUntil() + TimeUnit.SECONDS.toMillis(RESTART_DELAY)
                Thread.sleep(maxOf(0, at - now()))
                restartedAt.set(now())
                val code = ProcessBuilder(restartCommand.split(" ")).inheritIO().start().waitFor()
                println("live: restart command exited $code")
            }
        }
    }

    // ---- Metrics of the nodes (JMX) ----

    private data class Sample(
        val at: Long,
        val heap: Double,
        val streams: Double,
        val flushes: Double,
        val queue: Double,
    )

    /** The node's MBean server, connected again after a restart. */
    private fun connection(i: Int): MBeanServerConnection =
        runCatching { checkNotNull(connectors[i]).mBeanServerConnection.also { it.mBeanCount } }.getOrElse {
            runCatching { connectors[i]?.close() }
            JMXConnectorFactory
                .connect(JMXServiceURL("service:jmx:rmi:///jndi/rmi://${jmxAddresses[i]}/jmxrmi"))
                .also { connectors[i] = it }
                .mBeanServerConnection
        }

    /** One statistic of a meter, read through the actuator's metrics endpoint over JMX. */
    private fun metric(
        connection: MBeanServerConnection,
        name: String,
        statistic: String,
        tags: List<String>? = null,
    ): Double {
        val answer = connection.invoke(METRICS, "metric", arrayOf(name, tags), arrayOf(String::class.java.name, List::class.java.name))
        val measurements = (answer as Map<*, *>)["measurements"] as List<*>
        return measurements
            .map { it as Map<*, *> }
            .firstOrNull { it["statistic"].toString() == statistic }
            ?.get("value")
            ?.toString()
            ?.toDouble() ?: Double.NaN
    }

    private fun sample() {
        jmxAddresses.indices.forEach { i ->
            runCatching {
                val c = connection(i)
                samples[i] +=
                    Sample(
                        now(),
                        metric(c, "jvm.memory.used", "VALUE", listOf("area:heap")),
                        metric(c, "memo.live.streams", "VALUE"),
                        metric(c, "memo.live.flush", "COUNT"),
                        metric(c, "memo.live.notify.queue.usage", "VALUE"),
                    )
            }.onFailure { count("metrics unread") }
        }
    }

    // ---- The summary ----

    private fun percentile(
        values: List<Long>,
        p: Double,
    ): Long =
        if (values.isEmpty()) -1 else values.sorted()[minOf(values.size - 1, ceil(p / HUNDRED * values.size).toInt() - 1).coerceAtLeast(0)]

    private fun stats(values: Collection<Long>): String {
        val list = values.toList()
        return """{"n":${list.size},"p50":${percentile(
            list,
            50.0,
        )},"p95":${percentile(list, P95)},"p99":${percentile(list, P99)},"max":${list.maxOrNull() ?: -1}}"""
    }

    override fun after() {
        sampler.shutdownNow()
        connectors.forEach { runCatching { it?.close() } }
        val from = meetingFrom()
        val until = meetingUntil()
        val nodes =
            samples.mapIndexed { i, list ->
                val before = list.filter { it.at < phaseStart.get() && !it.heap.isNaN() }
                val during = list.filter { it.at in from..until && !it.heap.isNaN() }
                val baseline = before.minOfOrNull { it.heap } ?: Double.NaN
                val held = during.minOfOrNull { it.heap } ?: Double.NaN
                val rates = during.zipWithNext { a, b -> (b.flushes - a.flushes) * MS_PER_S / (b.at - a.at) }
                val restart = restartedAt.get()
                val after = if (restart > 0) list.filter { it.at > restart } else emptyList()
                """{"node":${i + 1},"heapBaselineMinMb":${mb(
                    baseline,
                )},"heapHeldMinMb":${mb(held)},"heapGrowthMb":${mb(held - baseline)},""" +
                    """"heapMaxMb":${mb(
                        list.maxOfOrNull { it.heap } ?: Double.NaN,
                    )},"streamsMax":${list.maxOfOrNull { it.streams } ?: -1},""" +
                    """"notifyPerSecondMax":${"%.1f".format(
                        rates.maxOrNull() ?: -1.0,
                    )},"notifyPerSecondMean":${"%.1f".format(if (rates.isEmpty()) -1.0 else rates.average())},""" +
                    """"queueUsageMax":${list.maxOfOrNull { it.queue } ?: -1},""" +
                    """"streamsAfterRestart":[${after.joinToString(",") { "[${(it.at - restart) / MS_PER_S},${it.streams.toInt()}]" }}]}"""
            }
        val all = latencies.flatMap { it.toList() }
        val cross = latencies.drop(1).flatMap { it.toList() }
        val shutdown = gaps["SHUTDOWN"]?.toList().orEmpty()
        // Commit to event within budget (cross-node when there is a second node); with a restart, every stream of the node
        // live again within 30 s and none fallen back to polling.
        val fellBack = counts["fell back to polling"]?.get() ?: 0
        val pass =
            percentile(cross.ifEmpty { all }, P95) in 0..COMMIT_TO_EVENT_P95_MS &&
                (
                    restartCommand.isBlank() ||
                        (shutdown.isNotEmpty() && (shutdown.maxOrNull() ?: 0) <= LIVE_AGAIN.toMillis() && fellBack == 0)
                )
        val json =
            """{"streams":$streams,"users":$users,"meetingClients":$meetingClients,"nodes":${nodeUrls.size},"moves":${sent.size},""" +
                """"commitToEventMs":{"all":${stats(all)},${latencies.mapIndexed {
                    i,
                    q,
                    ->
                    "\"node${i + 1}\":${stats(q)}"
                }.joinToString(",")}},""" +
                """"reconnectGapMs":{${gaps.entries.joinToString(",") { (k, v) -> "\"$k\":${stats(v)}" }}},""" +
                """"counts":{${counts.entries.sortedBy { it.key }.joinToString(",") { "\"${it.key}\":${it.value.get()}" }}},""" +
                """"metrics":[${nodes.joinToString(",")}],"pass":$pass}"""
        Files.createDirectories(report.toAbsolutePath().parent)
        Files.writeString(report, json)
        println("live summary: $json")
    }

    private fun mb(bytes: Double): String = if (bytes.isNaN()) "null" else "%.0f".format(bytes / MB)

    private companion object {
        const val SESSION_COOKIE = "MEMO_SESSION"
        const val SECRETARY = "secretary@demo.example"

        /** The demo MCC's audience besides the secretary: the chair, the vice-chair, a member. */
        val AUDIENCE = listOf("director@demo.example", "head.credit@demo.example", "head.finance@demo.example")
        const val ZONE = "Asia/Dhaka"
        const val ITEMS = 10
        const val START_BEFORE_MIN = 20L
        const val END_AFTER_MIN = 160L
        const val USERS = 100
        const val STREAMS = 3_900
        const val RAMP_SECONDS = 180
        const val MEETING_CLIENTS = 65
        const val MEETING_SECONDS = 300
        const val AFTER_SECONDS = 180
        const val MEETING_RAMP = 15L

        /** From the streams' ramp to the meeting: the audience opens its streams meanwhile. */
        const val SETTLE = 30L

        /** From the end of the meeting to the restart. */
        const val RESTART_DELAY = 30L

        /** The prepare and audience scenarios sign in first (4 of the 20 a minute). */
        const val SIGN_IN_PAUSE = 15L

        /** One sign-in per 3 s keeps under 20 a minute per address. */
        const val LOGIN_SPACING_S = 3.1
        const val BUFFER = 1_000
        val HELLO_WAIT: Duration = Duration.ofSeconds(15)
        val LOOK: Duration = Duration.ofSeconds(1)

        /** Silence after which the page gives up on its stream (the heartbeat is every 20 s). */
        val STALE: Duration = Duration.ofSeconds(50)

        /** The page's fallback after three failed opens in two minutes, or 50 s of silence (web/src/lib/live/client.ts). */
        val POLLING: Duration = Duration.ofMinutes(10)
        val FAILURE_WINDOW: Duration = Duration.ofMinutes(2)
        const val MAX_FAILURES = 3
        val FIRST_BACKOFF: Duration = Duration.ofSeconds(1)
        val MAX_BACKOFF: Duration = Duration.ofSeconds(30)
        val SAMPLE: Duration = Duration.ofSeconds(10)
        val LIVE_AGAIN: Duration = Duration.ofSeconds(30)
        const val POLL_MS = 1_000L
        const val ATTENDANCE = "GET /meetings/{id}/attendance (after a hint)"
        const val QUORUM = "GET /meetings/{id}/quorum (after a hint)"
        const val MOVE = "POST /meetings/{id}/progress"
        const val ATTENDANCE_BUDGET_MS = 80
        const val COMMIT_TO_EVENT_P95_MS = 1_000L
        const val P95 = 95.0
        const val P99 = 99.0
        const val HUNDRED = 100.0
        const val MS_PER_S = 1_000L
        const val MB = 1_048_576.0
        const val OK = 200
        const val CREATED = 201
        const val NO_CONTENT = 204
        val METRICS = ObjectName("org.springframework.boot:type=Endpoint,name=Metrics")
        val EVENT = Regex("\"event\":\"([a-z.]+)\"")
        val REASON = Regex("reason\\\\?\"\\s*:\\s*\\\\?\"([A-Z_]+)")
        val RETRY = Regex("retryMs\\\\?\"\\s*:\\s*(\\d+)")
        val SEQ = Regex("seq\\\\?\"\\s*:\\s*(\\d+)")
    }
}
