package com.memo.meeting

import com.memo.common.tenant.TenantContext
import com.memo.files.FileRenditions
import com.memo.files.RenditionKind
import com.memo.files.RenditionState
import com.memo.files.internal.RenditionWorker
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.meeting.internal.DeclarationRow
import com.memo.meeting.internal.DeclareInput
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.invite.InvitationScheduler
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.testsupport.BookLeaks
import com.memo.testsupport.Person
import com.memo.testsupport.ageSessionFactors
import com.memo.testsupport.query
import org.apache.pdfbox.pdfwriter.compress.CompressParameters
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.JsonNodeFactory
import java.io.ByteArrayOutputStream
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * The planted meeting of the recusal leak suite (test plan E04, T5; [RecusalLeakIT], [RecusalMailIT]): two items carrying
 * canary strings, four viewers recused from them, the controls, and the checks every probe shares (no canary in a body,
 * a header or a text; the recused line and nothing more; the differential's normal form).
 */
abstract class RecusalLeakFixture : RecusalFixture() {
    @Autowired lateinit var renditions: FileRenditions

    /** Runs a text rendition here when the scheduled task is slow or ran in another test context (see [extractedText]). */
    @Autowired internal lateinit var worker: RenditionWorker

    @Autowired lateinit var invitations: InvitationScheduler

    @Autowired lateinit var bookLeaks: BookLeaks

    @BeforeEach
    fun quiet() {
        invitations.jobs = false
    }

    @AfterEach
    fun loud() {
        invitations.jobs = true
    }

    /** The probed viewers, by the matrix column that names them (`recusal:` in the authorisation matrix). */
    protected enum class Viewer(
        val column: String,
    ) {
        RECUSED("recused"),
        AWAITING("awaiting"),
        SECRETARY("recusedSecretary"),
        CHAIR("recusedChair"),
    }

    protected fun Viewer.person(): Person =
        when (this) {
            Viewer.RECUSED -> d1
            Viewer.AWAITING -> d2
            Viewer.SECRETARY -> secretary
            Viewer.CHAIR -> chair
        }

    protected val Viewer.officer: Boolean get() = this == Viewer.SECRETARY || this == Viewer.CHAIR

    /** A member who declared nothing: the control. */
    protected val control: Person get() = d3

    /**
     * A published agenda (revision 2) with an item in the consent section ([item], its title shown) and one for decision
     * ([hidden], its title hidden), around two others. With [content] the two carry the canaries (description, resolution
     * sought, papers whose titles, file names, content and extracted text are canaries) and the four viewers and an observer
     * declare on them after revision 1; revision 2 then changes their papers and text. Without it (the twin) they are bare
     * lines and nobody declares. Both: another item's paper is replaced and an item added in revision 2, the notices of
     * both revisions are sent, and the control asks to discuss [item]. With [firstCopies] (Phase 5 E02 T3) the books of
     * revision 1 are compiled and every reader's copy made before anyone declares: the viewers' first copies hold the
     * canaries, and must never be served again.
     */
    inner class Planted(
        val content: Boolean,
        days: Long = DAYS_AHEAD,
        val firstCopies: Boolean = false,
    ) {
        val meeting: MeetingRow = meeting(days = days)
        val other = addItem(meeting, "Liquidity report")
        val item = addItem(meeting, TITLE, section = "Consent items")
        val hidden = addItem(meeting, CANARY_TITLE)
        val otherFile = upload(meeting, "liquidity.pdf")
        val files = mutableListOf<UUID>()
        val papers = mutableListOf<UUID>()
        val declared = mutableMapOf<Person, DeclarationRow>()
        lateinit var observed: DeclarationRow

        /** Phase 5 E04 T2: each viewer's and the control's own note on [item], made on their first copy before anyone declared. */
        val firstNotes = mutableMapOf<Person, UUID>()

        /**
         * Phase 5 E04 T3: the control's list of their first copy just after the declarations, before revision 2 (their copy
         * is still current then, and the viewers' notes still sit on its papers): none of the viewers' shared notes may be in it.
         */
        var controlAfterDeclaring: JsonNode? = null

        /** The officer kinds of in-app notification each viewer held once they had declared (none may follow). */
        val officerKindsAfterDeclaring = mutableMapOf<Person, Long>()

        init {
            val description = CANARY_DESCRIPTION.takeIf { content }
            change(meeting, item, ItemChange(TITLE, description, resolutionSought = CANARY_RESOLUTION.takeIf { content }))
            change(meeting, hidden, ItemChange(CANARY_TITLE, description, titleHidden = true))
            paper(meeting, other, otherFile, title = "Liquidity paper")
            if (content) {
                files += upload(meeting, "$CANARY_FILE-delta.pdf", canaryPdf())
                files += upload(meeting, "$CANARY_FILE-mill.pdf", canaryPdf())
                papers += paper(meeting, item, files[0], title = CANARY_PAPER)
                papers += paper(meeting, hidden, files[1], title = CANARY_PAPER)
            }
            publish(meeting)
            send(meeting, 1)
            (Viewer.entries.map { it.person() } + control).forEach { seen(it, 1) }
            if (content && firstCopies) {
                bookLeaks.compile(tenant.id, meeting.id)
                bookLeaks.copies(tenant.id, meeting.id)
                annotateFirstCopies()
            }
            if (content) declareAndRevise()
            replaceAs(secretary2, otherFile)
            addItem(meeting, "Capital plan")
            val at = version(meeting)
            asUser(secretary2.account) { publisher.publish(meeting.id, at, "Revision two", true) }
            send(meeting, 2)
            val asked = send(HttpMethod.POST, "/api/v1/meetings/${meeting.id}/agenda/items/$item/discussion-requests", control)
            assertThat(asked).hasStatus(HttpStatus.CREATED)
        }

        /** Each viewer and the control write a note in their words ([CANARY_NOTE]) on [item]'s first page of their first copy. */
        private fun annotateFirstCopies() {
            val base = "/api/v1/meetings/${meeting.id}/book"
            val copies = bookLeaks.copyRows(tenant.id, meeting.id).filter { it.state == "READY" }
            (Viewer.entries.map { it.person() } + control).forEach { person ->
                val copy = copies.single { it.userId == person.id }
                val page =
                    read("$base/copies/${copy.id}", person.session)
                        .json()["items"]
                        .list()
                        .single { it["itemId"]?.asString() == item.toString() }["firstPage"]
                        .asInt()
                val id = UUID.randomUUID()
                val op =
                    """{"opId":"${UUID.randomUUID()}","annotationId":"$id","kind":"CREATE","clock":1,"device":"${UUID.randomUUID()}",""" +
                        """"copyId":"${copy.id}","page":$page,"type":"NOTE","colour":"RED","point":[10,10],"text":"$CANARY_NOTE"}"""
                val made = send(HttpMethod.POST, "$base/annotations/ops", person, """{"ops":[$op]}""")
                assertThat(
                    made
                        .json()["results"]
                        .list()
                        .single()["status"]
                        .asString(),
                ).isEqualTo("APPLIED")
                firstNotes[person] = id
            }
            shareFirstNotes(base, copies)
        }

        /**
         * Phase 5 E04 T3: each viewer shares their note with the control, and the control shares theirs with every viewer and
         * the secretary; before anyone declares, each sees what was shared with them in their first copy.
         */
        private fun shareFirstNotes(
            base: String,
            copies: List<BookCopyRecord>,
        ) {
            val viewers = Viewer.entries.map { it.person() }
            val ofControl = checkNotNull(firstNotes[control])
            (viewers.map { it to listOf(control) } + (control to viewers)).forEach { (author, to) ->
                val members = to.joinToString(",") { "\"${it.id}\"" }
                val op =
                    """{"opId":"${UUID.randomUUID()}","annotationId":"${firstNotes[author]}","kind":"SHARE","clock":2,""" +
                        """"device":"${UUID.randomUUID()}","audience":{"members":[$members],"secretary":${author == control}}}"""
                val shared = send(HttpMethod.POST, "$base/annotations/ops", author, """{"ops":[$op]}""")
                assertThat(
                    shared
                        .json()["results"]
                        .list()
                        .single()["status"]
                        .asString(),
                ).isEqualTo("APPLIED")
            }
            (viewers + control).forEach { person ->
                val copy = copies.single { it.userId == person.id }
                val shared = read("$base/annotations?copy=${copy.id}", person.session).json()["shared"].list().map { it["id"].asString() }
                val expected = if (person == control) viewers.map { firstNotes.getValue(it) } else listOf(ofControl)
                assertThat(shared)
                    .describedAs("shared with ${person.id} before the declarations")
                    .containsExactlyInAnyOrderElementsOf(expected.map { it.toString() })
            }
        }

        /** The viewers and the observer declare; the other secretary changes the two items' text and papers. */
        private fun declareAndRevise() {
            // The officers first, so that neither is told of a declaration after their own.
            listOf(secretary, chair, d1).forEach { person ->
                declared[person] = declareOn(person, item, DeclarationIntent.LEAVE)
                declareOn(person, hidden, DeclarationIntent.LEAVE)
                officerKindsAfterDeclaring[person] = officerKinds(person)
            }
            declared[d2] = declareOn(d2, item, DeclarationIntent.ASK_CHAIR)
            declareOn(d2, hidden, DeclarationIntent.ASK_CHAIR)
            officerKindsAfterDeclaring[d2] = officerKinds(d2)
            observed = declareOn(observer, item, DeclarationIntent.LEAVE)
            if (firstNotes.isNotEmpty()) {
                val copy = bookLeaks.copyRows(tenant.id, meeting.id).single { it.userId == control.id && it.state == "READY" }
                val listed = read("/api/v1/meetings/${meeting.id}/book/annotations?copy=${copy.id}", control.session)
                assertThat(listed).hasStatusOk()
                // Still the control's current copy: their view did not change.
                val mine = read("/api/v1/meetings/${meeting.id}/book/mine", control.session).json()
                assertThat(mine["copy"]["copyId"].asString()).isEqualTo(copy.id.toString())
                controlAfterDeclaring = listed.json()
            }
            val revised = ItemChange(TITLE, "$CANARY_DESCRIPTION, revised", resolutionSought = CANARY_RESOLUTION)
            var at = version(meeting)
            asUser(secretary2.account) { items.update(meeting.id, item, at, revised) }
            at = version(meeting)
            val revisedHidden = ItemChange(CANARY_TITLE, "$CANARY_DESCRIPTION, revised", titleHidden = true)
            asUser(secretary2.account) { items.update(meeting.id, hidden, at, revisedHidden) }
            files.forEach { replaceWithCanary(it) }
        }

        /** Phase 5 E01 T4: the meeting's board books, planned and compiled once (the BOOK probes). */
        val books: List<UUID> by lazy {
            bookLeaks.compile(tenant.id, meeting.id)
            bookLeaks.books(tenant.id, meeting.id)
        }

        /** Phase 5 E02 T3: the copies of the latest revision's books, made once after [books] (the COPY probes); every copy. */
        val copies: List<BookCopyRecord> by lazy {
            check(books.isNotEmpty())
            bookLeaks.copies(tenant.id, meeting.id)
            bookLeaks.copyRows(tenant.id, meeting.id)
        }

        val section: UUID get() = section(meeting, "Consent items")

        /** The two planted items. */
        val both: Set<UUID> get() = setOf(item, hidden)

        private fun declareOn(
            person: Person,
            on: UUID,
            intent: DeclarationIntent,
        ): DeclarationRow = asUser(person.account) { declarations.declare(meeting.id, on, DeclareInput(natureOf(person), intent)) }

        private fun seen(
            person: Person,
            revision: Int,
        ) {
            val result = send(HttpMethod.POST, "/api/v1/meetings/${meeting.id}/seen", person, """{"revision":$revision}""", emptyMap())
            assertThat(result).hasStatus(HttpStatus.NO_CONTENT)
        }
    }

    /** Every canary [person] must never be answered: everything planted except their own declaration's nature. */
    protected fun canaries(person: Person): List<String> =
        listOf(CANARY_TITLE, CANARY_DESCRIPTION, CANARY_RESOLUTION, CANARY_PAPER, CANARY_FILE, CANARY_CONTENT, CANARY_NOTE) +
            declarants().filter { it != person }.map { natureOf(it) }

    protected fun declarants() = listOf(d1, d2, secretary, chair, observer)

    /** Every handler method of [mapping] as ("METHOD path", path, the controller's package). */
    protected fun handlerEndpoints(mapping: RequestMappingHandlerMapping): List<Triple<String, String, String>> =
        mapping.handlerMethods.flatMap { (info, handler) ->
            val methods = info.methodsCondition.methods.map { it.name }
            info.patternValues.flatMap { path -> methods.map { Triple("$it $path", path, handler.beanType.packageName) } }
        }

    /** E08 T2: the register's scope, and a search for every canary of [person]'s: nothing found or counted, no canary. */
    protected fun registerProbe(person: Person) {
        val scope = read("/api/v1/decision-register/scope", person.session)
        clean(person, scope)
        assertThat(scope.json()["committees"].list().map { it["id"].asString() }).contains(brc.toString())
        canaries(person).forEach { term ->
            val found = post("/api/v1/decision-register/search", person.session, """{"text":"$term"}""")
            clean(person, found)
            assertThat(found.json()["total"].asInt()).describedAs("register hits for $term").isZero()
        }
    }

    protected fun natureOf(person: Person): String =
        "$CANARY_NATURE " +
            when (person) {
                d1 -> "recused"
                d2 -> "awaiting"
                secretary -> "secretary"
                chair -> "chair"
                else -> "observer"
            }

    /** [result] answered [person] below [statusBelow], with no canary of theirs in its body or headers. */
    internal fun clean(
        person: Person,
        result: MvcTestResult,
        statusBelow: Int = HttpStatus.BAD_REQUEST.value(),
    ) {
        val uri = result.mvcResult.request.requestURI
        assertThat(result.response.status).describedAs("status of $uri").isLessThan(statusBelow)
        val body = result.response.contentAsByteArray.toString(Charsets.UTF_8)
        val headers = result.response.headerNames.flatMap { name -> result.response.getHeaders(name).map { "$name: $it" } }
        canaries(person).forEach { canary ->
            assertThat(body).describedAs("a canary in $uri").doesNotContain(canary)
            assertThat(headers).describedAs("a canary in the headers of $uri").noneMatch { canary in it }
        }
    }

    /**
     * What a recused viewer reads of the planted items wherever a line is shown: the line (number, time, purpose, the title
     * unless hidden, their own declaration) and nothing else.
     */
    protected fun recusedLines(
        person: Person,
        agenda: JsonNode,
        p: Planted,
    ) {
        val lines = agenda.lines()
        assertThat(lines.getValue(p.item)["access"].asString()).isEqualTo("TITLE")
        assertThat(lines.getValue(p.hidden)["access"].asString()).isEqualTo("HIDDEN")
        p.both.forEach { id ->
            val line = lines.getValue(id)
            assertThat(line["recused"].asBoolean()).describedAs("recused on $id for ${person.id}").isTrue()
            assertThat(line.absent("description") && line.absent("resolutionSought") && line.absent("discussion")).isTrue()
            listOf("papers", "presenters", "subItems", "declarations", "changes").forEach { field ->
                assertThat(line[field]?.list().orEmpty()).describedAs("$field of a recused line").isEmpty()
            }
        }
    }

    /** The officer kinds of in-app notification [person] holds: about declarations, rulings and requests. */
    protected fun officerKinds(person: Person): Long = OFFICER_KINDS.sumOf { notified(person, it) }

    /** Every in-app notification of [person], as its kind and parameters. */
    protected fun inApp(person: Person): List<String> =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.query("select kind || ' ' || params::text from notification_item where user_id = ?", person.id) { it.getString(1) }
        }

    /**
     * [person]'s in-app agenda notices about [meeting] (publication and changes), oldest first, as kinds and parameters. The
     * officers' notices about the items themselves differ by design (a recused officer is not told of them): the IN_APP
     * channel probe checks that none reaches them.
     */
    protected fun notificationsOf(
        person: Person,
        meeting: MeetingRow,
    ): JsonNode {
        val rows =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.query(
                    "select kind || ' ' || params::text from notification_item " +
                        "where user_id = ? and link like ? and kind like 'MEETING_AGENDA%' order by created_at, kind",
                    person.id,
                    "%${meeting.id}%",
                ) { it.getString(1) }
            }
        return JsonNodeFactory.instance.arrayNode().also { array -> rows.forEach { array.add(it) } }
    }

    /**
     * [node] as text for the differential: the lines (and changes) of the [drop]ped items left out, every id, time, date and
     * meeting number replaced by a placeholder, and the agenda's own version (it counts the twin's fewer edits) left out.
     */
    protected fun normal(
        node: JsonNode,
        drop: Set<String>,
    ): String {
        fun walk(n: JsonNode): JsonNode? =
            when {
                n.isObject -> {
                    if (listOfNotNull(n["id"], n["itemId"]).any { it.asString() in drop }) {
                        null
                    } else {
                        JsonNodeFactory.instance.objectNode().also { out ->
                            n.properties().filter { it.key !in VOLATILE }.forEach { (key, value) -> walk(value)?.let { out.set(key, it) } }
                        }
                    }
                }

                n.isArray -> {
                    JsonNodeFactory.instance.arrayNode().also { out -> n.forEach { e -> walk(e)?.let { out.add(it) } } }
                }

                n.isString -> {
                    JsonNodeFactory.instance.stringNode(placeholders(n.asString()))
                }

                else -> {
                    n
                }
            }
        return walk(node).toString()
    }

    private fun placeholders(text: String): String =
        text
            .replace(UUID_PATTERN, "<id>")
            .replace(TIME_PATTERN, "<time>")
            .replace(DATE_PATTERN, "<date>")
            .replace(MEETING_NUMBER, "<number>")

    /** The extracted text of [file]'s current version, once the text rendition is done. */
    protected fun extractedText(file: UUID): String {
        val versions = read("/api/v1/files/$file", secretary2.session).json()["versions"].list()
        val version = UUID.fromString(versions.first()["versionId"].asString())
        val deadline = Instant.now().plus(Duration.ofSeconds(RENDITION_WAIT_SECONDS))
        while (Instant.now().isBefore(deadline)) {
            val done =
                transactions
                    .readInTenant(tenant.id) { renditions.of(version) }
                    .any { it.kind == RenditionKind.TEXT && it.state == RenditionState.DONE }
            if (done) {
                val out = ByteArrayOutputStream()
                TenantContext.call(tenant.id) { renditions.write(version, RenditionKind.TEXT, out) }
                return out.toString(Charsets.UTF_8)
            }
            // Test contexts share the scheduler table: the rendition task may have run in a context without object
            // storage and be waiting to retry. Run it here, as RenditionIT does; a claim held elsewhere makes this a no-op.
            runCatching { TenantContext.call(tenant.id) { worker.run(version, RenditionKind.TEXT) } }
            Thread.sleep(POLL_MILLIS)
        }
        error("the text of $file was not extracted")
    }

    /** A new version of [file] that carries the canaries too, uploaded by the other secretary. */
    private fun replaceWithCanary(file: UUID) {
        val current = read("/api/v1/files/$file", secretary2.session).json()
        val replaced =
            upload(
                secretary2.session,
                canaryPdf(),
                "/api/v1/files/$file/versions",
                "$CANARY_FILE-v2.pdf",
                mapOf("If-Match" to "\"${current["version"]}\""),
            )
        assertThat(replaced).hasStatus(HttpStatus.CREATED)
    }

    /**
     * A one-page PDF whose document title, written uncompressed, is the content canary; the page's text is too (Phase 5
     * E01 T4: a board book drops the document information but keeps the pages).
     */
    protected fun canaryPdf(): ByteArray =
        PDDocument().use { doc ->
            val page = PDPage()
            doc.addPage(page)
            PDPageContentStream(doc, page).use { cs ->
                cs.beginText()
                cs.setFont(PDType1Font(Standard14Fonts.FontName.HELVETICA), CANARY_TEXT_SIZE)
                cs.newLineAtOffset(CANARY_TEXT_LEFT, CANARY_TEXT_TOP)
                cs.showText(CANARY_CONTENT)
                cs.endText()
            }
            doc.documentInformation.title = CANARY_CONTENT
            ByteArrayOutputStream().also { doc.save(it, CompressParameters.NO_COMPRESSION) }.toByteArray()
        }

    /**
     * Phase 5 E01 T4, the board book: a recused member gets 404 from every endpoint; a recused officer reads the status
     * without `readerIds` and without the preview (403 `RECUSED`), and opens only books within their own view (the
     * control's book, which holds the planted items' papers, is 404); the recused chair may not compile (403). Nobody's own
     * book holds a canary of theirs, in its pages, outline, metadata or text file.
     */
    protected fun bookProbe(
        p: Planted,
        v: Viewer,
    ) {
        val person = v.person()
        val base = "/api/v1/meetings/${p.meeting.id}/book"
        val books = p.books
        val controlBook = checkNotNull(bookLeaks.bookOf(tenant.id, p.meeting.id, control.id))
        val own = checkNotNull(bookLeaks.bookOf(tenant.id, p.meeting.id, person.id)) { "no book for $v" }
        assertThat(own).isNotEqualTo(controlBook)
        val everything = bookLeaks.everything(tenant.id, own)
        canaries(person).forEach { assertThat(everything).describedAs("a canary in $v's book").doesNotContain(it) }
        if (!v.officer) {
            val answers =
                listOf(
                    read(base, person.session),
                    read("$base/as/${control.id}", person.session),
                    send(HttpMethod.POST, "$base/compile", person),
                ) +
                    books.map { read("$base/books/$it/content", person.session) }
            answers.forEach { answer ->
                assertThat(answer).describedAs(answer.mvcResult.request.requestURI).hasStatus(HttpStatus.NOT_FOUND)
                clean(person, answer, statusBelow = 500)
            }
            return
        }
        val status = read(base, person.session)
        clean(person, status)
        assertThat(status.json()["mayPreview"].asBoolean()).isFalse()
        assertThat(status.json()["books"].list()).allSatisfy { assertThat(it.absent("readerIds")).isTrue() }
        val preview = read("$base/as/${control.id}", person.session)
        assertThat(preview).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(preview.json()["reason"].asString()).isEqualTo("RECUSED")
        assertThat(read("$base/books/$controlBook/content", person.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("$base/books/$controlBook/content?as=${control.id}", person.session)).hasStatus(HttpStatus.FORBIDDEN)
        // The unmarked book needs a fresh step-up (PR #409 security review M4): this officer has just stepped up.
        ageSessionFactors(person.session, issuedAt = java.time.Instant.now())
        assertThat(read("$base/books/$own/content", person.session)).hasStatusOk()
        if (v == Viewer.CHAIR) assertThat(send(HttpMethod.POST, "$base/compile", person)).hasStatus(HttpStatus.FORBIDDEN)
    }

    /**
     * Phase 5 E01 T4, the board book's officer probes: the recused secretary reads the status without `readerIds`, gets no
     * preview, finds the control's book 404, and compiles again (they manage the meeting).
     */
    protected fun bookOfficerProbes(): Map<String, (Planted) -> MvcTestResult> {
        val base = { p: Planted -> "/api/v1/meetings/${p.meeting.id}/book" }
        return mapOf(
            "GET /api/v1/meetings/{meetingId}/book" to { p -> read(base(p), secretary.session) },
            "GET /api/v1/meetings/{meetingId}/book/as/{userId}" to { p -> read("${base(p)}/as/${control.id}", secretary.session) },
            "GET /api/v1/meetings/{meetingId}/book/books/{bookId}/content" to { p ->
                check(p.books.isNotEmpty())
                val book = checkNotNull(bookLeaks.bookOf(tenant.id, p.meeting.id, control.id))
                read("${base(p)}/books/$book/content", secretary.session).also { assertThat(it).hasStatus(HttpStatus.NOT_FOUND) }
            },
            "POST /api/v1/meetings/{meetingId}/book/compile" to { p -> send(HttpMethod.POST, "${base(p)}/compile", secretary) },
        )
    }

    /**
     * Phase 5 E02 T3, the readers' copies (COPY): nobody's copy of the latest revision holds a canary of theirs; their first
     * copy (made before they declared, [Planted.firstCopies]) holds them, so no officer lists or opens it (the serving rule);
     * a recused member gets 404 from what changed and every copy but their own; a recused officer reads what changed as counts only and
     * opens their own copy of the latest revision, never their first nor the control's; the stored summaries and the
     * `book.copy.*` audit details hold no canary. E03 T3: everyone opens their own book (`mine`) and current copy, naming no
     * canary, and neither lists nor opens their first copy; a recused member gets 404 for anyone else's copy. E03 T4: search in
     * their own copy finds no canary of theirs; their first copy, and anyone else's, is neither searched, printed nor
     * downloaded (404).
     */
    protected fun copyProbe(
        p: Planted,
        v: Viewer,
    ) {
        val person = v.person()
        val base = "/api/v1/meetings/${p.meeting.id}/book"
        val copies = p.copies.filter { it.state == "READY" }
        val book = checkNotNull(bookLeaks.bookOf(tenant.id, p.meeting.id, person.id)) { "no book for $v" }
        val current = copies.single { it.userId == person.id && it.bookId == book }
        val text = bookLeaks.copyText(tenant.id, current)
        canaries(person).forEach { assertThat(text).describedAs("a canary in $v's copy").doesNotContain(it) }
        val first = copies.filter { it.userId == person.id && it.id != current.id }
        if (p.firstCopies) assertThat(first).describedAs("$v's first copy").isNotEmpty()
        val listed = read("$base/as/${person.id}", secretary2.session).json()["versions"].list().map { it["copyId"].asString() }
        first.forEach { copy ->
            assertThat(bookLeaks.copyText(tenant.id, copy)).describedAs("the control: $v's first copy").contains(CANARY_CONTENT)
            assertThat(listed).describedAs("$v's first copy listed").doesNotContain(copy.id.toString())
            assertThat(read("$base/copies/${copy.id}/content", secretary2.session)).hasStatus(HttpStatus.NOT_FOUND)
            // E03 T3: nor to its owner, its detail or its PDF; E03 T4: nor searched, printed or downloaded (the late
            // declaration while their copy was open).
            withheld(base, copy.id, person).forEach { answer ->
                assertThat(answer).describedAs("$v's first copy: ${answer.mvcResult.request.requestURI}").hasStatus(HttpStatus.NOT_FOUND)
                clean(person, answer, statusBelow = 500)
            }
        }
        ownBook(base, person, current, first)
        val changes = listOf(1, 2).map { read("$base/changes?revision=$it", person.session) }
        if (v.officer) {
            changes.forEach { answer ->
                clean(person, answer)
                assertThat(answer.json()["countsOnly"].asBoolean()).isTrue()
                assertThat(answer.json()["groups"].list()).allSatisfy { assertThat(it.absent("items")).isTrue() }
            }
            assertThat(read("$base/copies/${current.id}/content", person.session)).hasStatusOk()
            val ofControl = copies.single { it.userId == control.id && it.bookId == bookLeaks.bookOf(tenant.id, p.meeting.id, control.id) }
            (first + ofControl).forEach { copy ->
                withheld(base, copy.id, person).forEach { answer ->
                    assertThat(answer).describedAs("${answer.mvcResult.request.requestURI} to $v").hasStatus(HttpStatus.NOT_FOUND)
                    clean(person, answer, statusBelow = 500)
                }
            }
        } else {
            // Anyone else's copy (E03 T3: their own current one opens, above).
            val others = copies.filter { it.userId != person.id }
            val answers =
                others.flatMap { withheld(base, it.id, person) }
            (changes + answers).forEach { answer ->
                assertThat(answer).describedAs(answer.mvcResult.request.requestURI).hasStatus(HttpStatus.NOT_FOUND)
                clean(person, answer, statusBelow = 500)
            }
        }
        assertThat(bookLeaks.summaries(tenant.id, p.meeting.id)).allSatisfy { assertThat(it).doesNotContain("CANARY") }
        assertThat(Audit.entries(tenant.id).filter { it.action.startsWith("book.copy") }).allSatisfy {
            assertThat(it.canonical).doesNotContain("CANARY")
        }
    }

    /**
     * E03 T3: [person]'s own book names their [current] copy and lists none of their [first] copies; the current copy's
     * detail and PDF open, naming no canary.
     */
    private fun ownBook(
        base: String,
        person: Person,
        current: BookCopyRecord,
        first: List<BookCopyRecord>,
    ) {
        val mine = read("$base/mine", person.session)
        clean(person, mine)
        assertThat(mine.json()["copy"]["copyId"].asString()).isEqualTo(current.id.toString())
        assertThat(
            mine.json()["versions"].list().map { it["copyId"].asString() },
        ).doesNotContainAnyElementsOf(first.map { it.id.toString() })
        clean(person, read("$base/copies/${current.id}", person.session))
        assertThat(read("$base/copies/${current.id}/content", person.session)).hasStatusOk()
        // E03 T4: search in their own copy finds no canary of theirs.
        canaries(person).forEach { q ->
            val found = search(base, current.id, person, q)
            clean(person, found)
            assertThat(found.json()["hits"].list()).describedAs("a canary found in their copy").isEmpty()
        }
    }

    /** E03 T4: [person]'s search of copy [copyId] for [q]. */
    private fun search(
        base: String,
        copyId: UUID,
        person: Person,
        q: String,
    ): MvcTestResult = send(HttpMethod.POST, "$base/copies/$copyId/search", person, """{"q":${json.writeValueAsString(q)}}""")

    /**
     * [person]'s answers for copy [copyId] (E03 T3): its detail and PDF; E03 T4: its search, print and download; E04 T4: the
     * preparation, state and download of the copy with notes.
     */
    private fun withheld(
        base: String,
        copyId: UUID,
        person: Person,
    ): List<MvcTestResult> =
        listOf(
            read("$base/copies/$copyId", person.session),
            read("$base/copies/$copyId/content", person.session),
            search(base, copyId, person, "canary"),
            send(HttpMethod.POST, "$base/copies/$copyId/prints", person, """{"from":1,"to":1}"""),
            read("$base/copies/$copyId/download", person.session),
            send(HttpMethod.POST, "$base/copies/$copyId/annotated", person),
            read("$base/copies/$copyId/annotated/status", person.session),
            read("$base/copies/$copyId/annotated", person.session),
        )

    /**
     * Phase 5 E04 T2, the members' own annotations (ANNOTATION): each viewer's own note on the item ([Planted.firstNotes],
     * made before they declared) is hidden from them entirely: not in the list of their current copy (not even "on an
     * earlier version"), not in their feed, unknown to an operation; their first copy's list is 404. The control's note, on
     * the same item, is the control's alone: they still read it, nobody probed does.
     */
    protected fun annotationProbe(
        p: Planted,
        v: Viewer,
    ) {
        val person = v.person()
        val base = "/api/v1/meetings/${p.meeting.id}/book"
        val own = checkNotNull(p.firstNotes[person]) { "no note of $v" }
        val ofControl = checkNotNull(p.firstNotes[control])
        val copies = p.copies.filter { it.state == "READY" }
        val book = checkNotNull(bookLeaks.bookOf(tenant.id, p.meeting.id, person.id))
        val current = copies.single { it.userId == person.id && it.bookId == book }
        val list = read("$base/annotations?copy=${current.id}", person.session)
        val feed = read("$base/annotations/ops", person.session)
        val recipients = read("$base/annotations/recipients", person.session)
        val ops =
            listOf(own, ofControl).joinToString(",") {
                """{"opId":"${UUID.randomUUID()}","annotationId":"$it","kind":"UPDATE","clock":5,""" +
                    """"device":"${UUID.randomUUID()}","text":"x"}"""
            }
        val changed = send(HttpMethod.POST, "$base/annotations/ops", person, """{"ops":[$ops]}""")
        // E04 T4: the state of their copy with notes names nothing of the note.
        val exported = read("$base/copies/${current.id}/annotated/status", person.session)
        assertThat(exported).hasStatusOk()
        listOf(list, feed, changed, recipients, exported).forEach { answer ->
            clean(person, answer)
            assertThat(
                answer.response.contentAsString,
            ).describedAs(answer.mvcResult.request.requestURI).doesNotContain(own.toString(), ofControl.toString())
        }
        assertThat(changed.json()["results"].list().map { it["code"].asString() }).containsOnly("UNKNOWN_ANNOTATION")
        copies.filter { it.userId == person.id && it.id != current.id }.forEach { first ->
            val earlier = read("$base/annotations?copy=${first.id}", person.session)
            assertThat(earlier).describedAs("$v's first copy").hasStatus(HttpStatus.NOT_FOUND)
            clean(person, earlier, statusBelow = 500)
        }
        // E04 T3, the author's declaration: the note the viewer shared with the control left the control's list at once (their
        // copy unchanged, the note still on its papers), and is in none of theirs since; the control's own, shared with the
        // viewer, reached the viewer in no list after their declaration (above).
        val afterDeclaring = checkNotNull(p.controlAfterDeclaring)["shared"].list().map { it["id"].asString() }
        assertThat(afterDeclaring).describedAs("the control's list once $v declared").doesNotContain(own.toString())
        // The control's: theirs still (on an earlier version, as the item's paper changed in revision 2).
        val controlBook = bookLeaks.bookOf(tenant.id, p.meeting.id, control.id)
        val controlCopy = copies.single { it.userId == control.id && it.bookId == controlBook }
        assertThat(
            read("$base/annotations?copy=${controlCopy.id}", control.session).response.contentAsString,
        ).contains(ofControl.toString(), CANARY_NOTE).doesNotContain(own.toString())
    }

    /**
     * Phase 5 E02 T3, the copies' officer probes: the recused secretary reads what changed as counts only and finds the
     * control's copy 404.
     */
    protected fun copyOfficerProbes(): Map<String, (Planted) -> MvcTestResult> {
        val base = { p: Planted -> "/api/v1/meetings/${p.meeting.id}/book" }
        return mapOf(
            "GET /api/v1/meetings/{meetingId}/book/changes" to { p ->
                check(p.copies.isNotEmpty())
                read("${base(p)}/changes?revision=2", secretary.session).also {
                    assertThat(it).hasStatusOk()
                    assertThat(it.json()["countsOnly"].asBoolean()).isTrue()
                }
            },
            "GET /api/v1/meetings/{meetingId}/book/copies/{copyId}/content" to { p ->
                val book = bookLeaks.bookOf(tenant.id, p.meeting.id, control.id)
                val copy = p.copies.single { it.userId == control.id && it.bookId == book && it.state == "READY" }
                read("${base(p)}/copies/${copy.id}/content", secretary.session).also { assertThat(it).hasStatus(HttpStatus.NOT_FOUND) }
            },
        )
    }

    companion object {
        const val CANARY_TITLE = "CANARY-T hidden title"
        const val CANARY_DESCRIPTION = "CANARY-D description"
        const val CANARY_RESOLUTION = "CANARY-R resolution sought"
        const val CANARY_PAPER = "CANARY-P paper title"
        const val CANARY_FILE = "CANARY-F"
        const val CANARY_CONTENT = "CANARY-X paper content"
        const val CANARY_NATURE = "CANARY-N nature of"

        /** Phase 5 E04 T2: the words of each viewer's own note on [Planted.item], made on their first copy before declaring. */
        const val CANARY_NOTE = "CANARY-A own note on the item"
        private const val RENDITION_WAIT_SECONDS = 60L
        private const val CANARY_TEXT_SIZE = 12f
        private const val CANARY_TEXT_LEFT = 72f
        private const val CANARY_TEXT_TOP = 700f
        private const val POLL_MILLIS = 250L

        /** Kinds told to officers about an item, or to the ruler. */
        private val OFFICER_KINDS =
            listOf(
                "MEETING_DECLARATION_MADE",
                "MEETING_RULING_NEEDED",
                "MEETING_DISCUSSION_REQUESTED",
                "MEETING_LATE_PAPER",
                "MEETING_ITEM_WITHDRAWN",
            )

        /** Fields the twin's history changes without the items (the agenda's version counts the twin's fewer edits). */
        private val VOLATILE = setOf("version")
        private val UUID_PATTERN = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
        private val TIME_PATTERN = Regex("\\d{4}-\\d{2}-\\d{2}T[0-9:.]+Z?")
        private val DATE_PATTERN = Regex("\\d{4}-\\d{2}-\\d{2}")
        private val MEETING_NUMBER = Regex("\\b\\d+/\\d{4}\\b")
    }
}
