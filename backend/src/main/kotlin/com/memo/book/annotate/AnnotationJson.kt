package com.memo.book.annotate

import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.MarkJson
import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.ObjectNode
import java.security.MessageDigest
import java.util.HexFormat
import java.util.UUID

/**
 * The stored JSON of annotations (E04 design §1.4), keys in a fixed order: `book_annotation.body` (geometry, text, quote) and
 * `book_annotation_op.payload` (a CREATE's type and resolved anchor with its fields, an UPDATE's fields, a SHARE's audience);
 * and the hash of what was sent for an operation, the duplicate check's measure (`body_sha256`).
 */
object AnnotationJson {
    private val JSON = MarkJson.JSON

    /** The stored `book_annotation.body`: the geometry, the text and the quote (the colour and audience are columns). */
    fun body(fields: AnnotationFields): String = MarkJson.body(fields.content)

    /** An operation's stored payload: a CREATE's [type] and [anchor] (resolved by the server) and the fields it sets. */
    fun payload(
        type: AnnotationType?,
        anchor: Anchor?,
        fields: AnnotationFields,
    ): String {
        val node = JSON.createObjectNode()
        type?.let { node.put("type", it.name) }
        anchor?.let { node.set("anchor", anchor(it)) }
        MarkJson.write(node, fields.content)
        fields.audience?.let { audience ->
            node.set(
                "audience",
                JSON.createObjectNode().apply {
                    putArray("members").apply { audience.members.forEach { add(it.toString()) } }
                    put("secretary", audience.secretary)
                },
            )
        }
        return JSON.writeValueAsString(node)
    }

    /** The SHA-256 of what [userId] sent as [op] on [meetingId]: who, which annotation, the kind, clock, device and fields. */
    fun hash(
        userId: UUID,
        meetingId: UUID,
        op: AnnotationOpRequest,
    ): String {
        val node =
            JSON.createObjectNode().apply {
                put("user", userId.toString())
                put("meeting", meetingId.toString())
                put("annotation", op.annotationId.toString())
                put("kind", op.kind.name)
                put("clock", op.clock)
                put("device", op.device.toString())
                op.copyId?.let { put("copy", it.toString()) }
                op.page?.let { put("page", it) }
                op.type?.let { put("type", it.name) }
            }
        node.set("fields", JSON.readTree(payload(null, null, fieldsOf(op))))
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(JSON.writeValueAsBytes(node)))
    }

    /** The fields operation [op] sets. */
    fun fieldsOf(op: AnnotationOpRequest): AnnotationFields =
        AnnotationFields(op.colour, op.rects, op.point, op.strokes, op.text, op.quote, op.audience)

    /** The fields of a stored body or payload; [colour] (the row's) when it names none. */
    fun fields(
        json: String,
        colour: AnnotationColour? = null,
    ): AnnotationFields {
        val node = JSON.readTree(json)
        val content = MarkJson.read(node, colour)
        return AnnotationFields(
            colour = content.colour,
            rects = content.rects,
            point = content.point,
            strokes = content.strokes,
            text = content.text,
            quote = content.quote,
            audience = node.present("audience")?.let(::audience),
        )
    }

    /** A stored CREATE payload's type and anchor (null for another kind's). */
    fun created(json: String): Pair<AnnotationType, Anchor>? {
        val node = JSON.readTree(json)
        val type = node.present("type")
        val a = node.present("anchor")
        if (type == null || a == null) return null
        val anchor =
            Anchor(
                kind = AnchorKind.valueOf(a.required("kind").asString()),
                madeOnBookId = UUID.fromString(a.required("bookId").asString()),
                madeOnPage = a.required("page").asInt(),
                itemId = a.present("itemId")?.let { UUID.fromString(it.asString()) },
                paperId = a.present("paperId")?.let { UUID.fromString(it.asString()) },
                fileVersionId = a.present("fileVersionId")?.let { UUID.fromString(it.asString()) },
                paperPage = a.present("paperPage")?.asInt(),
            )
        return AnnotationType.valueOf(type.asString()) to anchor
    }

    private fun audience(node: JsonNode): AnnotationAudience =
        AnnotationAudience(node.required("members").values().map { UUID.fromString(it.asString()) }, node.required("secretary").asBoolean())

    private fun anchor(anchor: Anchor): ObjectNode =
        JSON.createObjectNode().apply {
            put("kind", anchor.kind.name)
            put("bookId", anchor.madeOnBookId.toString())
            put("page", anchor.madeOnPage)
            anchor.itemId?.let { put("itemId", it.toString()) }
            anchor.paperId?.let { put("paperId", it.toString()) }
            anchor.fileVersionId?.let { put("fileVersionId", it.toString()) }
            anchor.paperPage?.let { put("paperPage", it) }
        }

    private fun JsonNode.present(field: String): JsonNode? = get(field)?.takeIf { !it.isNull }
}
