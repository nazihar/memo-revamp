package com.memo.core

import com.memo.core.api.Api
import com.memo.core.api.AppException
import com.memo.core.api.Wire
import com.memo.core.connect.AppFacts
import com.memo.core.connect.Confirming
import com.memo.core.connect.Connection
import com.memo.core.connect.DeviceInfo
import com.memo.core.connect.DpopProofs
import com.memo.core.connect.ServerClock
import com.memo.core.connect.SignIn
import com.memo.core.memos.Decisions
import com.memo.core.memos.Documents
import com.memo.core.memos.MemoLists
import com.memo.core.memos.Memos
import com.memo.core.notifications.Notifications
import com.memo.core.notifications.Push
import com.memo.core.platform.PlatformParts
import com.memo.core.platform.platformEngine
import com.memo.core.platform.platformFiles
import com.memo.core.saved.Saved
import com.memo.core.saved.SavedNotes
import com.memo.core.saved.SavedRecords
import com.memo.core.saved.SavedSummary
import com.memo.core.saved.Shelf
import com.memo.core.saved.Vault
import io.ktor.client.engine.HttpClientEngine
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import okio.FileSystem
import okio.Path.Companion.toPath
import kotlin.time.Clock

internal class SystemParts(
    val clock: Clock = Clock.System,
    /** Where files are encrypted and decrypted: never on the screen's thread. */
    val work: CoroutineDispatcher = Dispatchers.Default,
)

/** What both apps are built on. An app makes one and keeps it for as long as it runs. */
class MemoCore internal constructor(
    app: AppFacts,
    parts: PlatformParts,
    engine: HttpClientEngine,
    files: FileSystem,
    system: SystemParts,
) {
    constructor(app: AppFacts, parts: PlatformParts) : this(app, parts, platformEngine(), platformFiles, SystemParts())

    private var made = false
    private val clock = ServerClock(system.clock)
    private val vault = Vault(files, parts.savedFolder.toPath(), parts.sealer, parts.secrets)
    private val shelf: Shelf = Shelf(vault, clock, system.work, { signIn.signedIn }, { confirming.learn() })
    private val saved = Saved(shelf, clock)
    private val notes = SavedNotes(shelf)
    private val wire = Wire(engine, clock, DpopProofs(parts.deviceKey, clock), app.version, system.work)
    private val signIn: SignIn = SignIn(app, parts, wire, clock, ::forget)
    private val api = Api(wire, signIn)

    val confirming: Confirming = Confirming(api, parts.biometricKey) { device -> saved.setDays(device.savedMemoDays ?: 0) }
    val connection = Connection(signIn, api, confirming)
    val lists = MemoLists(api, saved, notes, clock)
    val memos = Memos(api, saved)
    val decisions = Decisions(api, notes, confirming)
    val documents = Documents(api, saved, SavedRecords(shelf))
    val notifications = Notifications(api)
    val push = Push(api, signIn, parts.secrets)

    init {
        made = true
    }

    @Throws(AppException::class, CancellationException::class)
    suspend fun savedSummary(): SavedSummary = saved.summary()

    /** Erases the memos saved on this phone; the person stays signed in. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun eraseSaved() = saved.clear()

    /** At every start and return to the app: saved memos past their time are erased, with or without a connection. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun tidy() = saved.tidy()

    /**
     * When there is a connection: what the organisation allows on this phone now. It also notices a removed phone, and
     * says `UPDATE_NEEDED` when the server no longer takes this version of the app.
     */
    @Throws(AppException::class, CancellationException::class)
    suspend fun checkIn(): DeviceInfo = confirming.device().also { signIn.find(signIn.server().origin) }

    private fun forget() {
        shelf.eraseAll()
        // SignIn erases while it is being made when a restored phone has lost its key: there is nothing to forget yet.
        if (made) {
            confirming.forget()
            memos.forget()
        }
    }
}
