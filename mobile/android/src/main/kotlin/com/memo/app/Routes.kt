package com.memo.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.snapshots.SnapshotStateList

enum class Tab { MEMOS, NOTIFICATIONS, YOU }

/** What is on top of a tab. Each is kept as text, so that the same page is there after Android closed the app. */
sealed interface Route {
    data object Search : Route

    data class Memo(
        val memoId: String,
    ) : Route

    data class Attachments(
        val memoId: String,
    ) : Route

    data class Sheet(
        val memoId: String,
    ) : Route

    /** A file of a memo; its signed final record when [fileId] is empty. */
    data class File(
        val memoId: String,
        val fileId: String,
        val versionId: String,
        val title: String,
    ) : Route
}

private const val BETWEEN = "\u001F"

private fun textOf(route: Route): String =
    when (route) {
        Route.Search -> "search"
        is Route.Memo -> "memo$BETWEEN${route.memoId}"
        is Route.Attachments -> "attachments$BETWEEN${route.memoId}"
        is Route.Sheet -> "sheet$BETWEEN${route.memoId}"
        is Route.File -> listOf("file", route.memoId, route.fileId, route.versionId, route.title).joinToString(BETWEEN)
    }

private fun routeOf(text: String): Route {
    val parts = text.split(BETWEEN, limit = 5).iterator()
    return when (parts.next()) {
        "memo" -> Route.Memo(parts.next())
        "attachments" -> Route.Attachments(parts.next())
        "sheet" -> Route.Sheet(parts.next())
        "file" -> Route.File(parts.next(), parts.next(), parts.next(), parts.next())
        else -> Route.Search
    }
}

/** The tab and the pages opened from it, the last one on top. */
class Navigator internal constructor(
    first: Tab,
    private val pages: SnapshotStateList<Route>,
) {
    private val tabs = mutableStateListOf(first)
    val tab: Tab get() = tabs[0]
    val top: Route? get() = pages.lastOrNull()

    /** The memo whose pages are open, if any. */
    val memoId: String?
        get() = pages.firstNotNullOfOrNull { (it as? Route.Memo)?.memoId }

    val searching: Boolean get() = Route.Search in pages

    fun show(tab: Tab) {
        pages.clear()
        tabs[0] = tab
    }

    fun open(route: Route) {
        if (route != top) pages += route
    }

    /** Opens a memo in place of the one that is open: from the list beside it, or "Open next". */
    fun openMemo(memoId: String) {
        val from = pages.indexOfFirst { it is Route.Memo }
        if (from >= 0) pages.removeRange(from, pages.size)
        pages += Route.Memo(memoId)
    }

    fun closeMemo() {
        val from = pages.indexOfFirst { it is Route.Memo }
        if (from >= 0) pages.removeRange(from, pages.size)
    }

    /** Whether there was a page to leave. */
    fun back(): Boolean {
        val had = pages.isNotEmpty()
        if (had) pages.removeAt(pages.lastIndex)
        return had
    }

    internal companion object {
        val Saver =
            listSaver<Navigator, String>(
                save = { listOf(it.tab.name) + it.pages.map(::textOf) },
                restore = { saved ->
                    Navigator(Tab.valueOf(saved[0]), mutableStateListOf<Route>().apply { addAll(saved.drop(1).map(::routeOf)) })
                },
            )
    }
}

@Composable
fun rememberNavigator(): Navigator = rememberSaveable(saver = Navigator.Saver) { Navigator(Tab.MEMOS, mutableStateListOf()) }
