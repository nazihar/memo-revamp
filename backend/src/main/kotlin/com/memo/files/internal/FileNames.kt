package com.memo.files.internal

import java.text.Normalizer

/**
 * The original file name as metadata only (ADR-0029): it never reaches object keys, paths or logs. NFC-normalised,
 * without path parts, control, format or lone surrogate characters, at most [MAX_LENGTH] characters, never empty.
 */
internal object FileNames {
    const val MAX_LENGTH = 255

    // Lone surrogates (\\p{Cs}) too: invalid UTF-16 that becomes "?" or an error in UTF-8 (the close review's N7).
    private val UNSAFE = Regex("[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Zl}\\p{Zp}]")
    private val SPACES = Regex("\\s+")

    fun sanitise(
        declared: String?,
        fallbackExtension: String,
    ): String {
        val base =
            Normalizer
                .normalize(declared.orEmpty(), Normalizer.Form.NFC)
                .substringAfterLast('/')
                .substringAfterLast('\\')
                .replace(UNSAFE, "")
                .replace(SPACES, " ")
                // Together: ". ." trimmed in two steps would leave a blank name (found by fuzzing).
                .trim { it.isWhitespace() || it == '.' }
                // Again once the controls are gone: two combining marks a control kept apart may now need reordering
                // (U+08F7, NUL, U+031C, found by the property test on CI, E10 C31).
                .let { Normalizer.normalize(it, Normalizer.Form.NFC) }
        val name = base.ifBlank { "file.$fallbackExtension" }
        return if (name.length <= MAX_LENGTH) name else shorten(name)
    }

    /** Keeps the extension when cutting a long name. Cuts on code point boundaries. */
    private fun shorten(name: String): String {
        val extension =
            extension(name)
                ?.let { ".$it" }
                .orEmpty()
                .takeIf { it.length < MAX_LENGTH / 2 }
                .orEmpty()
        val stem = name.removeSuffix(extension)
        val keep = MAX_LENGTH - extension.length
        val end = stem.offsetByCodePoints(0, minOf(keep, stem.codePointCount(0, stem.length)))
        var cut = stem.substring(0, end)
        while (cut.length > keep) cut = cut.substring(0, cut.offsetByCodePoints(0, cut.codePointCount(0, cut.length) - 1))
        // The cut may end in a space or a dot, which Windows drops on save (the close review's N8).
        cut = cut.trimEnd { it.isWhitespace() || it == '.' }.ifEmpty { "file" }
        return cut + extension
    }

    /** The lower-case extension after the last dot, or null. */
    fun extension(name: String): String? =
        name
            .substringAfterLast('.', "")
            .lowercase()
            .takeIf { it.isNotEmpty() && it.length <= MAX_EXTENSION && '.' !in it }

    private const val MAX_EXTENSION = 10
}
