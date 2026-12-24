package com.memo.common.text

import java.text.Normalizer
import java.util.Locale

/**
 * A key made from a name (feature update 20: people type names, not keys): lower case letters, digits and dashes,
 * starting with a letter, at most [MAX] characters. A name with no Latin letters gets the fallback.
 */
object KeyFromName {
    const val MAX = 100

    /** The first key for [name] that is not [taken]: `credit-desk`, then `credit-desk-2`, … */
    fun of(
        name: String,
        fallback: String,
        taken: (String) -> Boolean,
    ): String {
        val base = slug(name).ifEmpty { fallback }
        return generateSequence(1) { it + 1 }
            .map { n -> if (n == 1) base else "-$n".let { base.take(MAX - it.length).trimEnd('-') + it } }
            .first { !taken(it) }
    }

    private fun slug(name: String): String =
        Normalizer
            .normalize(name, Normalizer.Form.NFKD)
            .lowercase(Locale.ROOT)
            .replace(MARKS, "")
            .replace(OTHER, "-")
            .trimStart { it !in 'a'..'z' }
            .take(MAX)
            .trimEnd('-')

    private val MARKS = Regex("\\p{M}+")
    private val OTHER = Regex("[^a-z0-9]+")
}
