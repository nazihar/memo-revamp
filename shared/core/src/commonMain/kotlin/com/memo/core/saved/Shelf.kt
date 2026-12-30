package com.memo.core.saved

import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.api.coreJson
import com.memo.core.connect.ServerClock
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlin.time.Duration.Companion.days
import kotlin.time.Instant

private const val INDEX = "index"
private const val DEFAULT_DAYS = 7

/** A clock corrected by hand or by the network moves by minutes; one set back to keep a memo readable, by days. */
private val CLOCK_TOLERANCE = 1.days

@Serializable
internal data class SavedIndex(
    /** The organisation's rule: how long a memo stays after it was last read with a connection. 0 saves nothing. */
    val days: Int = DEFAULT_DAYS,
    val entries: Map<String, SavedMemo> = emptyMap(),
    /** The latest time this phone has seen. */
    val latest: Instant = Instant.DISTANT_PAST,
)

@Serializable
internal data class SavedMemo(
    val openedAt: Instant,
    val files: Set<String> = emptySet(),
    /** Which of the files is the memo's document. */
    val document: String? = null,
)

/** The encrypted files and the list of what they are, used by one caller at a time and off the screen's thread. */
internal class Shelf(
    val vault: Vault,
    private val clock: ServerClock,
    val work: CoroutineDispatcher,
    /** Only the memos of someone who is signed in are kept. */
    val signedIn: () -> Boolean,
) {
    private val lock = Mutex()
    private var index: SavedIndex? = null

    suspend fun <T> use(block: (SavedIndex) -> T): T =
        withContext(work) {
            lock.withLock {
                try {
                    if (!signedIn()) throw AppException(AppProblem.SIGNED_OUT)
                    block(index ?: (read<SavedIndex>(INDEX) ?: SavedIndex()).also { index = it })
                } finally {
                    // Signed out meanwhile, with something still being written: what came late is erased as well.
                    if (!signedIn()) eraseAll()
                }
            }
        }

    inline fun <reified T> read(name: String): T? =
        try {
            vault.read(name)?.let { coreJson.decodeFromString<T>(it.decodeToString()) }
        } catch (_: DamagedFile) {
            null
        } catch (_: IllegalArgumentException) {
            // Written by another version of the app.
            null
        }

    inline fun <reified T> write(
        name: String,
        value: T,
    ) = vault.write(name, coreJson.encodeToString(value).encodeToByteArray())

    /** Writes the index without what is past its time, and erases every file no entry names. */
    fun store(next: SavedIndex) {
        val latest = maxOf(next.latest, clock.now())
        val entries = next.entries.filterValues { next.days > 0 && latest < it.openedAt + next.days.days }
        val kept = next.copy(entries = entries, latest = latest)
        write(INDEX, kept)
        index = kept
        val named = entries.keys.map { PAGE + it } + entries.values.flatMap { memo -> memo.files.map { FILE + it } }
        vault
            .names()
            .filter { (it.startsWith(PAGE) || it.startsWith(FILE)) && it !in named }
            .forEach(vault::delete)
        if (kept.days == 0) vault.delete(WAITING)
    }

    fun readable(index: SavedIndex) = index.entries.filterValues { isCurrent(it.openedAt, index) }

    /** Nothing is readable while the phone's clock says it is earlier than it has already been. */
    fun isCurrent(
        since: Instant,
        index: SavedIndex,
    ): Boolean {
        val now = clock.now()
        return now > index.latest - CLOCK_TOLERANCE && now < since + index.days.days
    }

    fun eraseAll() {
        index = null
        vault.eraseAll()
    }

    companion object {
        const val WAITING = "waiting"
        const val PAGE = "memo-"
        const val FILE = "file-"
    }
}
