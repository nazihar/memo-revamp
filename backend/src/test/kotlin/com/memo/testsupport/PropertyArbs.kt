package com.memo.testsupport

import io.kotest.property.Arb
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.filterNot
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.shuffle

// Generators the property tests share that Kotest property has no direct form of (E05 T1b, the move from jqwik): a random
// subset of given values, and any string of UTF-16 characters.

/** A subset of [values] in random order whose size lies in [sizes]. */
fun <T> Arb.Companion.subsetOf(
    values: Collection<T>,
    sizes: IntRange = 0..values.size,
): Arb<Set<T>> =
    arbitrary {
        val size = Arb.int(sizes).bind()
        val shuffled = Arb.shuffle(values.toList()).bind()
        shuffled.take(size).toSet()
    }

/**
 * Any UTF-16 character except the noncharacters and private-use ones (as jqwik's default characters were), so lone
 * surrogates, controls and format characters all occur.
 */
fun Arb.Companion.anyChar(): Arb<Char> =
    Arb
        .int(Char.MIN_VALUE.code..Char.MAX_VALUE.code)
        .filterNot { it in PRIVATE_USE || it in NONCHARACTERS || it == 0xFFFE || it == 0xFFFF }
        .map { it.toChar() }

/** A string of [anyChar] whose length lies in [lengths] (0 to 255 by default, as jqwik's default strings were). */
fun Arb.Companion.anyString(lengths: IntRange = 0..DEFAULT_MAX_LENGTH): Arb<String> =
    Arb.list(Arb.anyChar(), lengths).map { String(it.toCharArray()) }

private val PRIVATE_USE = 0xE000..0xF8FF
private val NONCHARACTERS = 0xFDD0..0xFDEF
private const val DEFAULT_MAX_LENGTH = 255
