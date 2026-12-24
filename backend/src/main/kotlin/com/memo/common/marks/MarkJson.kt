package com.memo.common.marks

import tools.jackson.databind.JsonNode
import tools.jackson.databind.SerializationFeature
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

/** The stored JSON of a mark (Phase 5 E04 design §1.4), keys in a fixed order, on a board book or a memo. */
object MarkJson {
    val JSON: JsonMapper = JsonMapper.builder().enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS).build()

    /** A mark's stored body: the geometry, the text and the quote (the colour is a column). */
    fun body(content: MarkContent): String = JSON.writeValueAsString(write(JSON.createObjectNode(), content.copy(colour = null)))

    /** Sets on [node] each field [content] gives. */
    fun write(
        node: ObjectNode,
        content: MarkContent,
    ): ObjectNode {
        val values =
            listOf(
                "colour" to content.colour?.name,
                "rects" to content.rects,
                "point" to content.point,
                "strokes" to content.strokes?.map { linkedMapOf("width" to it.width, "points" to it.points) },
                "text" to content.text,
                "quote" to content.quote,
            )
        values.forEach { (name, value) -> if (value != null) node.set(name, JSON.valueToTree<JsonNode>(value)) }
        return node
    }

    /** The fields of a stored body; [colour] (the row's) when it names none. */
    fun read(
        node: JsonNode,
        colour: AnnotationColour? = null,
    ): MarkContent =
        MarkContent(
            colour = node.present("colour")?.let { AnnotationColour.valueOf(it.asString()) } ?: colour,
            rects = node.present("rects")?.values()?.map { r -> r.values().map { it.asInt() } },
            point = node.present("point")?.values()?.map { it.asInt() },
            strokes = node.present("strokes")?.values()?.map(::stroke),
            text = node.present("text")?.asString(),
            quote = node.present("quote")?.asString(),
        )

    private fun stroke(node: JsonNode): InkStroke =
        InkStroke(node.required("width").asInt(), node.required("points").values().map { it.asInt() })

    private fun JsonNode.present(field: String): JsonNode? = get(field)?.takeIf { !it.isNull }
}
