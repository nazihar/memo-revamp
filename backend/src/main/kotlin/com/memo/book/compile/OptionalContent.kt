package com.memo.book.compile

import org.apache.pdfbox.cos.COSArray
import org.apache.pdfbox.cos.COSBase
import org.apache.pdfbox.cos.COSDictionary
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.pdmodel.PDDocument
import java.util.Collections
import java.util.IdentityHashMap

/**
 * A paper's optional-content layers (PR #409 review B-S5). Without the catalog's `/OCProperties` a viewer ignores the
 * pages' `/OC` marks and draws every layer, so a layer the paper hides by default (draft notes, another figure) would
 * show in books and copies. The sanitiser keeps the layers as inert data ([clean]): the groups with their type, name and
 * intent, and one default configuration that lists only which groups are off. The binder merges each paper's into the
 * book's catalog ([merge]), so the book, its copies and the viewer hide what the paper hides.
 */
object OptionalContent {
    /** The most groups a paper's layers keep (the rest stay as the viewer would draw them without layers). */
    const val MAX_GROUPS = 1_000

    private val GROUP_KEYS = setOf(COSName.TYPE, COSName.NAME, COSName.INTENT)

    /** [catalog]'s layers made inert, or null when it has none: `/OCGs` and `/D` with `/OFF` only. */
    fun clean(catalog: COSDictionary): COSDictionary? {
        val properties = catalog.getCOSDictionary(COSName.OCPROPERTIES)
        val all = properties?.getCOSArray(COSName.OCGS) ?: return null
        val groups =
            (0 until minOf(all.size(), MAX_GROUPS))
                .mapNotNull { all.getObject(it) as? COSDictionary }
                .filter { it.getCOSName(COSName.TYPE) == COSName.OCG }
                .distinctBy { System.identityHashCode(it) }
        groups.forEach { group ->
            group
                .keySet()
                .toList()
                .filter { it !in GROUP_KEYS }
                .forEach(group::removeItem)
        }
        val config = properties.getCOSDictionary(COSName.D)
        val on = members(config?.getCOSArray(COSName.ON))
        val off = members(config?.getCOSArray(COSName.OFF))
        val baseOff = config?.getCOSName(COSName.BASE_STATE) == COSName.OFF
        val hidden = groups.filter { if (baseOff) it !in on else it in off }
        return of(groups, hidden)
    }

    /** Adds [source]'s layers (made inert by [clean]) to [book]'s catalog. */
    fun merge(
        book: PDDocument,
        source: PDDocument,
    ) {
        val added = source.documentCatalog.cosObject.getCOSDictionary(COSName.OCPROPERTIES) ?: return
        val catalog = book.documentCatalog.cosObject
        val current = catalog.getCOSDictionary(COSName.OCPROPERTIES)
        val groups = dictionaries(current?.getCOSArray(COSName.OCGS)) + dictionaries(added.getCOSArray(COSName.OCGS))
        val hidden =
            dictionaries(current?.getCOSDictionary(COSName.D)?.getCOSArray(COSName.OFF)) +
                dictionaries(added.getCOSDictionary(COSName.D)?.getCOSArray(COSName.OFF))
        catalog.setItem(COSName.OCPROPERTIES, of(groups, hidden))
    }

    private fun of(
        groups: List<COSDictionary>,
        hidden: List<COSDictionary>,
    ): COSDictionary =
        COSDictionary().apply {
            setItem(COSName.OCGS, COSArray(groups))
            setItem(COSName.D, COSDictionary().apply { setItem(COSName.OFF, COSArray(hidden)) })
        }

    private fun dictionaries(array: COSArray?): List<COSDictionary> =
        array?.let { (0 until it.size()).mapNotNull { index -> it.getObject(index) as? COSDictionary } }.orEmpty()

    private fun members(array: COSArray?): Set<COSBase> =
        Collections.newSetFromMap(IdentityHashMap<COSBase, Boolean>()).apply { addAll(dictionaries(array)) }
}
