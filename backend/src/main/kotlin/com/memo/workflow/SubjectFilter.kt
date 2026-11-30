package com.memo.workflow

import org.jooq.Condition
import org.jooq.Field
import java.util.UUID

/**
 * A filter on the subjects of tasks, built by the subject's module (redesign E04 research Q2): only tasks whose instance
 * routes a subject of [subjectType] for which [condition] holds, given the instance's subject id column. The workflow puts
 * it in the task query's `WHERE` without knowing what it says, so keyset paging and the total stay one query each; the
 * subject's module keeps its tables and its read rule (a memo filter includes `MemoReadable.condition`, so a restricted
 * row never matches, threat model E04 I2).
 */
class SubjectFilter(
    val subjectType: String,
    val condition: (subjectId: Field<UUID?>) -> Condition,
)
