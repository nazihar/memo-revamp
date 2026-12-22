package com.memo.book.copy

import java.security.SecureRandom
import java.util.Random

/**
 * A copy's code (E02 design §3.2): 8 characters of Crockford's base32 (digits and capitals without I, L, O and U), 40
 * random bits. It is printed in every page's header, audited and indexed, so a leaked or photographed page names one
 * copy. Unique per tenant: the issuer draws again on a clash.
 */
@JvmInline
value class CopyCode private constructor(
    val value: String,
) {
    override fun toString(): String = value

    companion object {
        const val LENGTH = 8
        const val ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

        private const val BITS = 5
        private const val MASK = 0x1F
        private val SECURE = SecureRandom()

        /** A new random code. */
        fun random(random: Random = SECURE): CopyCode {
            var bits = random.nextLong()
            val chars = CharArray(LENGTH)
            for (index in chars.indices) {
                chars[index] = ALPHABET[(bits and MASK.toLong()).toInt()]
                bits = bits ushr BITS
            }
            return CopyCode(String(chars))
        }

        /** A code as stored and printed; refuses anything else. */
        fun of(value: String): CopyCode {
            require(value.length == LENGTH && value.all { it in ALPHABET }) { "a copy code is $LENGTH characters of $ALPHABET" }
            return CopyCode(value)
        }

        /**
         * A code as someone typed it from a page (Crockford's reading): case, hyphens and spaces ignored, I and L read as
         * 1 and O as 0. Null when it is not a code.
         */
        fun parse(typed: String): CopyCode? {
            val read =
                typed
                    .filterNot { it == '-' || it.isWhitespace() }
                    .uppercase()
                    .map {
                        when (it) {
                            'I', 'L' -> '1'
                            'O' -> '0'
                            else -> it
                        }
                    }.joinToString("")
            return if (read.length == LENGTH && read.all { it in ALPHABET }) CopyCode(read) else null
        }
    }
}
