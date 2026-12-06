package com.memo.memo.internal

import com.memo.common.tenant.TenantDsl
import com.memo.files.Files
import com.memo.jooq.tables.references.MEMO_ATTACHMENT
import com.memo.jooq.tables.references.MEMO_NOTE
import com.memo.jooq.tables.references.MEMO_TYPE
import com.memo.memo.MemoFileFacts
import com.memo.memo.MemoNoteText
import com.memo.memo.MemoSearchFacts
import com.memo.memo.MemoSearchSource
import com.memo.memo.MemoSearchSummary
import com.memo.memo.internal.legacy.LegacySearchSource
import org.jooq.Record3
import org.jooq.Record4
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.math.BigDecimal
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/**
 * The memo module's side of the search index (ADR-0054): a memo's facts, with the field values of the version it was
 * submitted under (the published version for a draft) flattened to text; its posted notes; its searchable files (the
 * document and present attachments, or an imported memo's originals); and what a result shows of it. An imported memo
 * (design E06 §11) adds its legacy words and is dated by the day it was raised ([LegacySearchSource]).
 */
@Component
class MemoSearchFactsSource(
    private val memos: MemoStore,
    private val types: MemoTypeStore,
    private val versions: MemoTypeVersionStore,
    private val files: Files,
    private val tenantDsl: TenantDsl,
    private val legacy: LegacySearchSource,
) : MemoSearchSource {
    override fun facts(memoId: UUID): MemoSearchFacts? =
        memos.find(memoId)?.let { memo ->
            val fields = (memo.memoTypeVersionId?.let(versions::byId) ?: versions.published(memo.typeId))?.settings?.fields.orEmpty()
            val typeName = types.find(memo.typeId)?.name
            val legacyWords = if (memo.imported) legacy.words(memo.id) else null
            MemoSearchFacts(
                memoId = memo.id,
                classificationRank = memo.classificationRank,
                originUnitId = memo.originUnitId,
                status = memo.status.name,
                typeId = memo.typeId,
                initiatorId = memo.initiatorId,
                amount = fields.firstOrNull { it.type == FieldType.AMOUNT }?.let { MemoFieldText.amount(memo.metadata[it.key]) },
                createdAt = legacyWords?.raisedAt ?: memo.createdAt,
                updatedAt = memo.updatedAt,
                reference = memo.reference,
                subject = memo.subject,
                fieldsText =
                    (
                        listOfNotNull(typeName) + fields.mapNotNull { MemoFieldText.text(it, memo.metadata[it.key]) } +
                            legacyWords?.words.orEmpty()
                    ).joinToString("\n"),
                origin = memo.origin,
            )
        }

    override fun note(noteId: UUID): MemoNoteText? =
        tenantDsl
            .current()
            .select(MEMO_NOTE.ID, MEMO_NOTE.MEMO_ID, MEMO_NOTE.AUTHOR_ID, NOTE_TEXT)
            .from(MEMO_NOTE)
            .where(MEMO_NOTE.ID.eq(noteId))
            .fetchOne(::noteText)

    override fun notes(memoId: UUID): List<MemoNoteText> =
        tenantDsl
            .current()
            .select(MEMO_NOTE.ID, MEMO_NOTE.MEMO_ID, MEMO_NOTE.AUTHOR_ID, NOTE_TEXT)
            .from(MEMO_NOTE)
            .where(MEMO_NOTE.MEMO_ID.eq(memoId))
            .orderBy(MEMO_NOTE.CREATED_AT, MEMO_NOTE.ID)
            .fetch(::noteText)

    override fun file(fileId: UUID): MemoFileFacts? {
        val dsl = tenantDsl.current()
        val attachment =
            dsl
                .select(MEMO_ATTACHMENT.MEMO_ID, MEMO_ATTACHMENT.CLASSIFICATION_RANK, MEMO.CLASSIFICATION_RANK)
                .from(MEMO_ATTACHMENT)
                .join(MEMO)
                .on(MEMO.ID.eq(MEMO_ATTACHMENT.MEMO_ID))
                .where(MEMO_ATTACHMENT.FILE_ID.eq(fileId), MEMO_ATTACHMENT.REMOVED_AT.isNull)
                .fetchOne()
        val row =
            attachment ?: dsl
                .select(MEMO.ID, MEMO.CLASSIFICATION_RANK, MEMO.CLASSIFICATION_RANK)
                .from(MEMO)
                .where(MEMO.DOCUMENT_FILE_ID.eq(fileId))
                .fetchOne()
        return row?.let { fileFacts(fileId, it, document = attachment == null) } ?: legacy.file(fileId)
    }

    override fun files(memoId: UUID): List<MemoFileFacts> {
        val dsl = tenantDsl.current()
        val memo = memos.find(memoId) ?: return emptyList()
        val attachments =
            dsl
                .select(MEMO_ATTACHMENT.FILE_ID, MEMO_ATTACHMENT.CLASSIFICATION_RANK)
                .from(MEMO_ATTACHMENT)
                .where(MEMO_ATTACHMENT.MEMO_ID.eq(memoId), MEMO_ATTACHMENT.REMOVED_AT.isNull)
                .fetch { requireNotNull(it.value1()) to (it.value2() ?: memo.classificationRank) }
        val all = listOfNotNull(memo.documentFileId?.let { it to memo.classificationRank }) + attachments
        val current = files.currentVersions(all.map { it.first })
        return all.map { (fileId, rank) -> MemoFileFacts(fileId, memoId, rank, current[fileId]?.id, fileId == memo.documentFileId) } +
            legacy.files(memo)
    }

    override fun summaries(memoIds: Collection<UUID>): Map<UUID, MemoSearchSummary> =
        if (memoIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .select(MEMO.ID, MEMO.REFERENCE, MEMO.SUBJECT, MEMO_TYPE.NAME)
                .from(MEMO)
                .join(MEMO_TYPE)
                .on(MEMO_TYPE.ID.eq(MEMO.MEMO_TYPE_ID))
                .where(MEMO.ID.`in`(memoIds))
                .fetch(::summary)
                .associateBy { it.memoId }
        }

    override fun typeNames(typeIds: Collection<UUID>): Map<UUID, String> =
        if (typeIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .select(MEMO_TYPE.ID, MEMO_TYPE.NAME)
                .from(MEMO_TYPE)
                .where(MEMO_TYPE.ID.`in`(typeIds))
                .fetch()
                .associate { requireNotNull(it.value1()) to it.value2().orEmpty() }
        }

    override fun allTypeNames(): Map<UUID, String> =
        tenantDsl
            .current()
            .select(MEMO_TYPE.ID, MEMO_TYPE.NAME)
            .from(MEMO_TYPE)
            .orderBy(MEMO_TYPE.NAME)
            .fetch()
            .associate { requireNotNull(it.value1()) to it.value2().orEmpty() }

    /** A file row as (memo, the file's own rank or null for the memo's, the memo's rank). */
    private fun fileFacts(
        fileId: UUID,
        row: Record3<UUID?, Int?, Int?>,
        document: Boolean,
    ): MemoFileFacts {
        val memoRank = requireNotNull(row.value3())
        val current = files.info(fileId)?.currentVersionId
        return MemoFileFacts(fileId, requireNotNull(row.value1()), row.value2() ?: memoRank, current, document)
    }

    private fun noteText(row: Record4<UUID?, UUID?, UUID?, String?>): MemoNoteText =
        MemoNoteText(requireNotNull(row.value1()), requireNotNull(row.value2()), requireNotNull(row.value3()), row.value4().orEmpty())

    private fun summary(row: Record4<UUID?, String?, String?, String?>): MemoSearchSummary =
        MemoSearchSummary(requireNotNull(row.value1()), row.value2(), row.value3().orEmpty(), row.value4().orEmpty())
}

/** Field values as search text: units and people are left out (they are ids); choices are indexed by their labels. */
private object MemoFieldText {
    fun amount(raw: Any?): BigDecimal? = ((raw as? Map<*, *>)?.get("value") as? String)?.toBigDecimalOrNull()

    fun text(
        field: MemoField,
        raw: Any?,
    ): String? {
        val labels = field.rules.choices.associate { it.key to it.label }
        return when {
            raw == null -> null
            field.type == FieldType.UNIT || field.type == FieldType.PERSON -> null
            field.type == FieldType.CHOICE -> labels[raw.toString()]
            field.type == FieldType.MULTI_CHOICE -> (raw as? List<*>)?.mapNotNull { labels[it.toString()] }?.joinToString(", ")
            field.type == FieldType.AMOUNT -> (raw as? Map<*, *>)?.let { "${it["value"]} ${it["currency"]}" }
            else -> raw.toString()
        }?.takeIf { it.isNotBlank() }
    }
}

/**
 * A note as search text: its body, then a correction's reason (redesign E11 T1), so "wrong limit" finds the correction
 * that says so. `concat_ws` skips the reason when there is none. Not backfilled: the index takes it as notes are indexed.
 */
private val NOTE_TEXT = DSL.function("concat_ws", String::class.java, DSL.inline("\n"), MEMO_NOTE.BODY_TEXT, MEMO_NOTE.REASON)
