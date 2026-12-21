package com.memo.book.api

import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.io.IOException
import java.io.OutputStream
import java.text.Normalizer
import java.util.Locale

/**
 * Text as search compares it (E03 design §3): compatibility forms (NFKD), case folded, without accents and other
 * combining marks (an Arabic word matches with or without its vowel marks, and أ, إ and آ read as ا), without invisible
 * format characters and the Arabic tatweel, and every run of white space one space. [origin] gives, for each character of
 * [text], where the character it came from starts in the source, so a match is cut from the source as written.
 */
class FoldedText private constructor(
    val text: String,
    private val origin: IntArray,
) {
    /** Where the source character of folded character [index] starts. */
    fun start(index: Int): Int = origin[index]

    companion object {
        private const val ASCII = 0x80
        private const val TATWEEL = 0x0640
        private const val CACHED = 8_192

        /** [source] folded for comparison. */
        fun of(source: String): FoldedText {
            val text = StringBuilder(source.length)
            var origin = IntArray(source.length + 1)
            var i = 0
            while (i < source.length) {
                val cp = source.codePointAt(i)
                val folded = fold(cp)
                for (ch in folded) {
                    val space = ch == ' '
                    if (space && (text.isEmpty() || text[text.length - 1] == ' ')) continue
                    if (text.length == origin.size) origin = origin.copyOf(origin.size * 2)
                    origin[text.length] = i
                    text.append(ch)
                }
                i += Character.charCount(cp)
            }
            return FoldedText(text.toString(), origin)
        }

        /** The words of a query as search compares them: folded, without white space at either end. */
        fun query(q: String): String = of(q).text.trim()

        /** One source character folded: white space as one space; nothing for marks and format characters. */
        private fun fold(cp: Int): CharSequence =
            when {
                cp < ASCII -> if (cp.toChar().isWhitespace()) " " else cp.toChar().lowercaseChar().toString()
                Character.isWhitespace(cp) || Character.isSpaceChar(cp) -> " "
                else -> cached(cp)
            }

        private fun cached(cp: Int): String {
            val folds = FOLDS.get()
            return folds[cp] ?: foldOther(cp).also { if (folds.size < CACHED) folds[cp] = it }
        }

        private fun foldOther(cp: Int): String {
            if (cp == TATWEEL || Character.getType(cp) == Character.FORMAT.toInt()) return ""
            val decomposed = Normalizer.normalize(String(Character.toChars(cp)), Normalizer.Form.NFKD)
            val bare =
                buildString {
                    decomposed.codePoints().forEach { part ->
                        val type = Character.getType(part)
                        when {
                            type == Character.NON_SPACING_MARK.toInt() || type == Character.ENCLOSING_MARK.toInt() -> Unit
                            Character.isWhitespace(part) || Character.isSpaceChar(part) -> append(' ')
                            else -> appendCodePoint(part)
                        }
                    }
                }
            // Upper then lower case: ß and ẞ fold to ss, as full case folding does.
            return bare.uppercase(Locale.ROOT).lowercase(Locale.ROOT)
        }

        /** Each thread's folds of the characters outside ASCII it has met (a scan meets the same few hundred), up to [CACHED]. */
        private val FOLDS = ThreadLocal.withInitial { HashMap<Int, String>() }
    }
}

/** A search hit (E03 design §3): its page, and the words matched with about [SearchScan.CONTEXT] characters either side. */
data class SearchHit(
    val page: Int,
    val before: String,
    val match: String,
    val after: String,
)

/**
 * One search over a book's text, page by page (E03 design §3, threat model D1): a literal match of the folded words
 * ([FoldedText]) in each page's folded text, at most [limit] hits; the scan ends at the hit after the last one it keeps
 * ([truncated]), or when [deadline] (a [System.nanoTime] value) has passed ([truncated] too). Holds no query in any message.
 */
class SearchScan(
    private val words: String,
    private val deadline: Long,
    private val limit: Int = LIMIT,
    private val now: () -> Long = System::nanoTime,
) {
    init {
        require(words.isNotEmpty()) { "no words" }
    }

    val hits = mutableListOf<SearchHit>()

    var truncated = false
        private set

    /** Whether the scan has ended: [limit] hits and one more, or the time is up. */
    val done: Boolean get() = truncated

    /** Scans page [number]'s [text]; false once the scan has ended. */
    fun page(
        number: Int,
        text: String,
    ): Boolean {
        if (!done) {
            val folded = FoldedText.of(text)
            var at = folded.text.indexOf(words)
            while (at >= 0 && !truncated) {
                if (hits.size == limit) {
                    truncated = true
                } else {
                    hits += hit(number, text, folded, at)
                    at = folded.text.indexOf(words, at + words.length)
                }
            }
            if (now() - deadline > 0) truncated = true
        }
        return !done
    }

    private fun hit(
        number: Int,
        text: String,
        folded: FoldedText,
        at: Int,
    ): SearchHit {
        val start = folded.start(at)
        val last = folded.start(at + words.length - 1)
        val end = last + Character.charCount(text.codePointAt(last))
        val from = whole(text, maxOf(0, start - CONTEXT))
        val to = whole(text, minOf(text.length, end + CONTEXT))
        return SearchHit(number, tidy(text.substring(from, start)), tidy(text.substring(start, end)), tidy(text.substring(end, to)))
    }

    companion object {
        /** The hits a search lists (design §3). */
        const val LIMIT = 100

        /** Characters of context either side of a match. */
        const val CONTEXT = 60

        /** [index] moved off the middle of a surrogate pair. */
        private fun whole(
            text: String,
            index: Int,
        ): Int = if (index in 1 until text.length && Character.isLowSurrogate(text[index])) index - 1 else index

        /** Runs of white space as one space, as the page reads. */
        private fun tidy(part: String): String = SPACES.replace(part, " ")

        private val SPACES = Regex("\\s+")
    }
}

/**
 * The book's text as it is decrypted (`book.text`: one JSON line `{"page":n,"text":"…"}` a page), fed to [scan] line by
 * line. Once the scan has ended it refuses more bytes with an [IOException], which ends the files module's stream
 * quietly; nothing of the text or the words is in it.
 */
class SearchSink(
    private val scan: SearchScan,
    private val json: JsonMapper,
) : OutputStream() {
    private var line = ByteArray(INITIAL)
    private var length = 0

    override fun write(b: Int) = write(byteArrayOf(b.toByte()), 0, 1)

    override fun write(
        b: ByteArray,
        off: Int,
        len: Int,
    ) {
        if (scan.done) throw Ended()
        var from = off
        val end = off + len
        for (i in off until end) {
            if (b[i] == NEWLINE) {
                append(b, from, i - from)
                if (!take()) throw Ended()
                from = i + 1
            }
        }
        append(b, from, end - from)
    }

    /** The last line, when the text does not end with a new line. */
    fun finish() {
        if (length > 0 && !scan.done) take()
    }

    private fun append(
        b: ByteArray,
        off: Int,
        len: Int,
    ) {
        if (length + len > line.size) line = line.copyOf(maxOf(line.size * 2, length + len))
        System.arraycopy(b, off, line, length, len)
        length += len
    }

    private fun take(): Boolean {
        val node: JsonNode = json.readTree(line, 0, length)
        length = 0
        return scan.page(node["page"].asInt(), node["text"].asString())
    }

    /** The scan has ended: the stream stops here. */
    class Ended : IOException("search ended")

    private companion object {
        const val INITIAL = 64 * 1024
        const val NEWLINE = '\n'.code.toByte()
    }
}
