package com.memo.templating

/**
 * New Word documents that open with a short heading (owner's update 1): a [title], one line per label and value, a rule,
 * and an empty paragraph to write in. For documents started in the browser where there is no template to start from.
 */
interface HeadedDocuments {
    /** The .docx, with its [lines] (label to value) in order; blank values leave their line out. */
    fun create(
        title: String,
        lines: List<Pair<String, String>>,
    ): ByteArray
}
