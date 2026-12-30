package com.memo.core.memos

/** A memo's id does not tell whether a note belongs to a decision; its kind does. */
private const val WITH_A_DECISION = "REMARK"

/** The note sheet as the app shows it: the decisions of the history and the notes written on their own, by round. */
internal fun sheetOf(
    history: List<HistoryRound>,
    notes: List<NoteEntry>,
): List<SheetRound> {
    val decisions =
        history.flatMap { round ->
            round.actions.filter { it.kind != ActionKind.OTHER }.map { action ->
                val to = action.to.takeUnless { action.kind in WITHOUT_RECEIVER }.orEmpty()
                val entry = SheetEntry(action.actor, action.actingFor, action.kind, to, action.occurredAt, action.remark)
                Triple(round.round, action.seq, entry)
            }
        }
    val written =
        notes.filter { it.kind != WITH_A_DECISION }.map {
            Triple(it.round, 0, SheetEntry(it.author, it.actingFor, ActionKind.NOTE, at = it.createdAt, remark = it.text))
        }
    return (decisions + written)
        .groupBy { it.first }
        .toList()
        .sortedByDescending { it.first }
        .map { (round, entries) ->
            SheetRound(
                round,
                entries
                    .sortedWith(
                        compareByDescending<Triple<Int, Int, SheetEntry>> {
                            it.third.at
                        }.thenByDescending { it.second },
                    ).map { it.third },
            )
        }
}

/** Their receivers are the next steps, which "Who approves" already says. */
private val WITHOUT_RECEIVER =
    setOf(ActionKind.SUBMIT, ActionKind.RESUBMIT, ActionKind.APPROVE, ActionKind.RECOMMEND, ActionKind.RETURN)

/** What the person was asked: the latest question, or request for opinions, of this round that named them. */
internal fun askedOf(
    role: TaskRole?,
    history: List<HistoryRound>,
    me: String,
): Asked? {
    val wanted =
        when (role) {
            TaskRole.CLARIFY -> ActionKind.ASK
            TaskRole.OPINION -> ActionKind.REFER
            else -> return null
        }
    return history
        .firstOrNull { it.current }
        ?.actions
        ?.lastOrNull { action -> action.kind == wanted && !action.remark.isNullOrBlank() && action.to.any { it.id == me } }
        ?.let { Asked(it.actor, it.remark.orEmpty()) }
}
