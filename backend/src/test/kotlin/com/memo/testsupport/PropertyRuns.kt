package com.memo.testsupport

/**
 * How long Kotest property tests run (owner, 2026-12-20, E05 L7; TESTING_STRATEGY §2): 1,000 iterations in the PR stage,
 * and what `-PpropertyIterations` says in the nightly (100,000). Pass it to `checkAll(PropertyRuns.iterations, …)`; a
 * failure prints its seed and the shrunk inputs.
 */
object PropertyRuns {
    const val PR_ITERATIONS = 1_000

    val iterations: Int get() = System.getProperty("memo.property.iterations")?.toIntOrNull() ?: PR_ITERATIONS
}
