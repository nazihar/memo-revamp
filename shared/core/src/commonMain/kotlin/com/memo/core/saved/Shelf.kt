package com.memo.core.saved

import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.api.coreJson
import com.memo.core.connect.ServerClock
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlin.time.Duration.Companion.days
import kotlin.time.Instant

private const val INDEX = "index"

/** A clock corrected by hand or by the network moves by minutes; one set back to keep a memo readable, by days. */
private val CLOCK_TOLERANCE = 1.days

@Serializable
internal data class SavedIndex(
    /** The organisation's rule: how long a memo stays after it was last read with a connection. 0 saves nothing, also until it is known. */
    val days: Int = 0,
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
    /** The signed final record, once it was opened: where it is on the server. */
    val record: SavedRecord? = null,
)

@Serializable
internal data class SavedRecord(
    val fileId: String,
    val versionId: String,
)

/** What the phone itself refuses, no room or a key it does not give, as the one exception the screens know. */
@Suppress("TooGenericExceptionCaught") // Each platform has its own: files, the Keystore, the Keychain.
internal inline fun <T> onPhone(act: () -> T): T =
    try {
        act()
    } catch (e: CancellationException) {
        throw e
    } catch (e: AppException) {
        throw e
    } catch (e: Exception) {
        throw AppException(AppProblem.NOT_SAVED, cause = e)
    }

/** Saving a copy is a help, not a need: what the server answered is shown without it. */
internal suspend fun <T> orNothing(save: suspend () -> T): T? =
    try {
        save()
    } catch (e: AppException) {
        if (e.problem != AppProblem.NOT_SAVED) throw e
        null
    }

/** The encrypted files and the list of what they are, used by one caller at a time and off the screen's thread. */
internal class Shelf(
    val vault: Vault,
    private val clock: ServerClock,
    val work: CoroutineDispatcher,
    /** Only the memos of someone who is signed in are kept. */
    val signedIn: () -> Boolean,
    /** Asks how many days the organisation allows, when this phone has not heard it yet. */
    private val learnDays: suspend () -> Unit,
) {
    private val lock = Mutex()
    private var index: SavedIndex? = null

    /** Files being written now, which no entry names yet. */
    val arriving = MutableStateFlow(emptySet<String>())

    suspend fun <T> use(block: (SavedIndex) -> T): T =
        withContext(work) {
            lock.withLock {
                onPhone {
                    try {
                        if (!signedIn()) throw AppException(AppProblem.SIGNED_OUT)
                        block(index ?: (read<SavedIndex>(INDEX) ?: SavedIndex()).also { index = it })
                    } finally {
                        // Signed out meanwhile, with something still being written: what came late is erased as well.
                        if (!signedIn()) eraseAll()
                    }
                }
            }
        }

    /**
     * For a copy the organisation may not allow. The first memo can be opened before the phone has heard the number of
     * days; without asking for it here, that memo would be missing later, when there is no connection.
     */
    suspend fun useIfSaving(block: (SavedIndex) -> Unit) {
        if (use { it.days } == 0) learnDays()
        use { index -> if (index.days > 0) block(index) }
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
        // The server's word replaces a time the phone's own clock had wrong, also a later one.
        val latest = clock.takeTold() ?: maxOf(next.latest, clock.now())
        val entries = next.entries.filterValues { next.days > 0 && latest < it.openedAt + next.days.days }
        val kept = next.copy(entries = entries, latest = latest)
        write(INDEX, kept)
        index = kept
        val named = entries.keys.map { PAGE + it } + entries.values.flatMap { memo -> memo.files.map { FILE + it } }
        vault
            .names()
            .filter { (it.startsWith(PAGE) || it.startsWith(FILE)) && it !in named && !isArriving(it) }
            .forEach(vault::delete)
        if (kept.days == 0) vault.delete(WAITING)
    }

    fun isArriving(file: String) = file.removeSuffix(UNFINISHED) in arriving.value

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
        const val UNFINISHED = ".part"
    }
}
