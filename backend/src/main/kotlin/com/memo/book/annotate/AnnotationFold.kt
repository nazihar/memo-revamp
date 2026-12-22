package com.memo.book.annotate

/**
 * The fold (E04 design §1.1, ADR-0081), pure: an annotation's operations ordered by (clock, device, id); its CREATE first
 * (every other operation is clocked after it, else refused `CLOCK`); per field the last writer wins; a SHARE sets the whole
 * audience; DELETE is final, and keeps the colour only (lead's Q2). The same operations give the same state in any order
 * of arrival (invariant 8): the 6b client implements these same rules.
 */
object AnnotationFold {
    /** The state of [ops], one of them the CREATE, whatever their order. */
    fun fold(ops: Collection<FoldOp>): Folded {
        val sorted = ops.sortedBy { it.key }
        val create = sorted.first()
        require(create.kind == AnnotationOpKind.CREATE) { "an annotation's first operation is its CREATE" }
        return sorted.drop(1).fold(start(create), ::step)
    }

    /** The state [create] makes: its fields, private. */
    fun start(create: FoldOp): Folded {
        require(create.kind == AnnotationOpKind.CREATE) { "not a CREATE" }
        return Folded(create.fields.copy(audience = AnnotationAudience.PRIVATE), deleted = false, head = create.key)
    }

    /** [op], which sorts after every operation folded into [state], applied to it. */
    fun step(
        state: Folded,
        op: FoldOp,
    ): Folded {
        val head = maxOf(state.head, op.key)
        if (state.deleted) return state.copy(head = head)
        return when (op.kind) {
            AnnotationOpKind.CREATE -> state.copy(head = head)
            AnnotationOpKind.UPDATE -> Folded(op.fields.copy(audience = null).over(state.fields), deleted = false, head = head)
            AnnotationOpKind.SHARE -> Folded(state.fields.copy(audience = op.fields.audience ?: AnnotationAudience.PRIVATE), false, head)
            AnnotationOpKind.DELETE -> Folded(AnnotationFields(colour = state.fields.colour), deleted = true, head = head)
        }
    }

    /**
     * [op] arriving at an annotation in [state], which [history] (every operation before it, the CREATE among them) folds
     * to: applied on the state when it sorts after the head, else everything folded again (design §1.1). Equal to
     * [fold] of the history and [op].
     */
    fun receive(
        state: Folded,
        history: () -> List<FoldOp>,
        op: FoldOp,
    ): Folded = if (op.key > state.head) step(state, op) else fold(history() + op)
}
