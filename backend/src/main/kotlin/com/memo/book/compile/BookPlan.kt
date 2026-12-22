package com.memo.book.compile

import tools.jackson.databind.JsonNode
import tools.jackson.databind.SerializationFeature
import tools.jackson.databind.json.JsonMapper
import java.security.MessageDigest
import java.text.Normalizer
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

/**
 * What one view of a meeting's latest revision becomes in a book (design §1.1): the cover's facts and, per section with a
 * visible line, its lines in agenda order. It holds ids, the texts printed and pinned file versions, and no person and no
 * revision number, so members with the same view share one plan and a revision that leaves a view alone keeps its book.
 * The [contentKey] is the SHA-256 of the [canonical] form without the papers' page counts; [VERSION] is in it, so a
 * change of layout makes new keys. A page count follows from the pinned version, and a paper whose PDF rendition is still
 * being made is planned with 0 pages: keying that would move its readers to a new key once the rendition is done, a key
 * no book has (PR #409 review B-S1).
 */
data class BookPlan(
    val cover: BookCover,
    val sections: List<PlanSection>,
) {
    /** Every paper of the plan, in book order. */
    val papers: List<PlanPaper>
        get() = sections.flatMap { section -> section.lines.filterIsInstance<PlanItem>().flatMap { it.papers } }

    /** JSON with sorted keys and no whitespace, every string in NFC; the bytes are its UTF-8. */
    fun canonical(): String = CANONICAL.writeValueAsString(BookPlanJson.tree(this))

    /** The SHA-256 of [canonical] without the papers' page counts, in lower-case hex. */
    fun contentKey(): String {
        val keyed = CANONICAL.writeValueAsString(BookPlanJson.tree(this, pages = false))
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(keyed.toByteArray(Charsets.UTF_8)))
    }

    companion object {
        /** The plan's format; part of the canonical form. */
        const val VERSION = 1

        /** The largest canonical plan a book row stores (design §1.4). */
        const val MAX_BYTES = 512 * 1024

        private val CANONICAL: JsonMapper = JsonMapper.builder().enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS).build()

        /** A plan from its canonical form (as stored on the book row); refuses another format version. */
        fun parse(json: String): BookPlan = BookPlanJson.plan(CANONICAL.readTree(json))
    }
}

/**
 * The cover's facts: the committee, the meeting's label (also the running label of every page), when and where (the
 * meeting's zone, as an IANA id), the mode and place as printed, and the book's classification name.
 */
data class BookCover(
    val committee: String,
    val label: String,
    val startsAt: Instant,
    val endsAt: Instant?,
    val zone: String,
    val mode: String,
    val place: String?,
    val classification: String,
    /**
     * "REVIEW" for a review room (Phase 5 E09 design §2: its [mode] reads "Review room · Closes …"); null, and left out of
     * the canonical form, for a meeting or a circulation, so their keys stay as they were.
     */
    val kind: String? = null,
)

/** A section with at least one visible line: its divider shows the [title] and, when set, "Members only". */
data class PlanSection(
    val sectionId: UUID,
    val title: String,
    val membersOnly: Boolean,
    val lines: List<PlanLine>,
)

/** A visible agenda line. */
sealed interface PlanLine {
    val itemId: UUID
    val number: String
}

/** An item the view sees in full, with the papers it may read (none: "No papers" in the contents, and no page). */
data class PlanItem(
    override val itemId: UUID,
    override val number: String,
    val title: String,
    val papers: List<PlanPaper>,
) : PlanLine

/**
 * A line the view sees without its papers (title only, hidden or recused): one page with one wording for every reason.
 * [title] is null for a hidden line ("Restricted item").
 */
data class PlanPlaceholder(
    override val itemId: UUID,
    override val number: String,
    val title: String?,
) : PlanLine

/** A paper the view may read, pinned to the file version (its PDF rendition) the revision carried, and its page count. */
data class PlanPaper(
    val paperId: UUID,
    val fileVersionId: UUID,
    val title: String,
    val pages: Int,
)

/** The plan to and from its JSON tree. Keys are short and stable: they are part of every content key. */
private object BookPlanJson {
    /** The plan's tree; without the papers' page counts when [pages] is false (the form its content key hashes). */
    fun tree(
        plan: BookPlan,
        pages: Boolean = true,
    ): Map<String, Any?> =
        mapOf(
            "v" to BookPlan.VERSION,
            "cover" to cover(plan.cover),
            "sections" to
                plan.sections.map { section ->
                    mapOf(
                        "section" to section.sectionId.toString(),
                        "title" to nfc(section.title),
                        "membersOnly" to section.membersOnly,
                        "lines" to section.lines.map { line(it, pages) },
                    )
                },
        )

    private fun cover(cover: BookCover): Map<String, Any?> =
        mapOf(
            "committee" to nfc(cover.committee),
            "label" to nfc(cover.label),
            "startsAt" to cover.startsAt.toString(),
            "endsAt" to cover.endsAt?.toString(),
            "zone" to cover.zone,
            "mode" to nfc(cover.mode),
            "place" to cover.place?.let(::nfc),
            "classification" to nfc(cover.classification),
        ) + (cover.kind?.let { mapOf("kind" to it) } ?: emptyMap())

    private fun line(
        line: PlanLine,
        pages: Boolean,
    ): Map<String, Any?> =
        when (line) {
            is PlanItem -> {
                mapOf(
                    "kind" to "item",
                    "item" to line.itemId.toString(),
                    "number" to nfc(line.number),
                    "title" to nfc(line.title),
                    "papers" to
                        line.papers.map { paper ->
                            mapOf<String, Any>(
                                "paper" to paper.paperId.toString(),
                                "version" to paper.fileVersionId.toString(),
                                "title" to nfc(paper.title),
                            ) + if (pages) mapOf("pages" to paper.pages) else emptyMap()
                        },
                )
            }

            is PlanPlaceholder -> {
                mapOf(
                    "kind" to "placeholder",
                    "item" to line.itemId.toString(),
                    "number" to nfc(line.number),
                    "title" to line.title?.let(::nfc),
                )
            }
        }

    fun plan(node: JsonNode): BookPlan {
        require(node.path("v").asInt() == BookPlan.VERSION) { "unknown book plan version" }
        val cover = node.required("cover")
        return BookPlan(
            BookCover(
                committee = text(cover, "committee"),
                label = text(cover, "label"),
                startsAt = Instant.parse(text(cover, "startsAt")),
                endsAt = optional(cover, "endsAt")?.let(Instant::parse),
                zone = text(cover, "zone"),
                mode = text(cover, "mode"),
                place = optional(cover, "place"),
                classification = text(cover, "classification"),
                kind = optional(cover, "kind"),
            ),
            node.required("sections").values().map { section ->
                PlanSection(
                    UUID.fromString(text(section, "section")),
                    text(section, "title"),
                    section.required("membersOnly").asBoolean(),
                    section.required("lines").values().map(::line),
                )
            },
        )
    }

    private fun line(node: JsonNode): PlanLine {
        val itemId = UUID.fromString(text(node, "item"))
        return when (val kind = text(node, "kind")) {
            "item" -> {
                PlanItem(
                    itemId,
                    text(node, "number"),
                    text(node, "title"),
                    node.required("papers").values().map { paper ->
                        PlanPaper(
                            UUID.fromString(text(paper, "paper")),
                            UUID.fromString(text(paper, "version")),
                            text(paper, "title"),
                            paper.required("pages").asInt(),
                        )
                    },
                )
            }

            "placeholder" -> {
                PlanPlaceholder(itemId, text(node, "number"), optional(node, "title"))
            }

            else -> {
                throw IllegalArgumentException("unknown plan line kind $kind")
            }
        }
    }

    private fun text(
        node: JsonNode,
        field: String,
    ): String = requireNotNull(optional(node, field)) { "book plan field $field is missing" }

    private fun optional(
        node: JsonNode,
        field: String,
    ): String? = node.get(field)?.takeUnless { it.isNull }?.asString()

    private fun nfc(text: String): String = Normalizer.normalize(text, Normalizer.Form.NFC)
}
