package com.memo.core.memos

/** A memo's id does not tell whether a note belongs to a decision; its kind does. */
private const val WITH_A_DECISION = "REMARK"

/** An entry while the sheet is put in order. */
private class Line(
    val round: Int,
    val seq: Int,
    val entry: SheetEntry,
    val noteId: String? = null,
    val correctsId: String? = null,
)

/** The note sheet as the app shows it: the decisions of the history and the notes written on their own, by round. */
internal fun sheetOf(
    history: List<HistoryRound>,
    notes: List<NoteEntry>,
): List<SheetRound> {
    val (remarks, own) = notes.partition { it.kind == WITH_A_DECISION }
    val decisions =
        history.flatMap { round ->
            round.actions.filter { it.kind != ActionKind.OTHER }.map { action ->
                val note = remarks.firstOrNull { it.belongsTo(action, round.round) }
                Line(round.round, action.seq, action.toEntry(corrected = note?.correctedBy.orEmpty().isNotEmpty()), note?.id)
            }
        }
    return (decisions + own.map { Line(it.round, 0, it.toEntry(), it.id, it.correctsId) })
        .groupBy { it.round }
        .toList()
        .sortedByDescending { it.first }
        .map { (round, lines) -> SheetRound(round, inOrder(lines)) }
}

private fun NoteEntry.belongsTo(
    action: HistoryAction,
    round: Int,
) = this.round == round && actionKind == action.kind.name && author.id == action.actor.id && text.trim() == action.remark?.trim()

private fun HistoryAction.toEntry(corrected: Boolean) =
    SheetEntry(actor, actingFor, kind, to.takeUnless { kind in WITHOUT_RECEIVER }.orEmpty(), occurredAt, remark, corrected)

private fun NoteEntry.toEntry() =
    SheetEntry(
        by = author,
        actingFor = actingFor,
        kind = ActionKind.NOTE,
        at = createdAt,
        remark = text,
        corrected = correctedBy.isNotEmpty(),
        correction = correctsId != null,
        reason = reason.takeIf { correctsId != null },
    )

/** Newest first; a correction straight under the note it corrects, as on the web. */
private fun inOrder(lines: List<Line>): List<SheetEntry> {
    val sorted = lines.sortedWith(compareByDescending<Line> { it.entry.at }.thenByDescending { it.seq })
    val here = sorted.mapNotNull { it.noteId }.toSet()
    val under = sorted.filter { it.correctsId in here }.groupBy { it.correctsId }

    fun withCorrections(line: Line): List<SheetEntry> =
        listOf(line.entry) +
            line.noteId
                ?.let { under[it] }
                .orEmpty()
                .flatMap(::withCorrections)
    return sorted.filter { it.correctsId !in here }.flatMap(::withCorrections)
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
