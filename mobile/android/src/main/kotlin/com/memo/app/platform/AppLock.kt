package com.memo.app.platform

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes

/** Away for longer than this, and the app asks who is there. */
private val AWAY = 1.minutes

/** Locked at every start and after a minute away (board 9). [sinceBoot] cannot be set back, unlike the clock. */
class AppLock(
    private val sinceBoot: () -> Duration,
) {
    private val current = MutableStateFlow(true)
    private var leftAt: Duration? = null
    val locked: StateFlow<Boolean> = current

    fun left() {
        leftAt = sinceBoot()
    }

    fun returned() {
        val away = leftAt?.let { sinceBoot() - it } ?: return
        leftAt = null
        if (away >= AWAY) current.value = true
    }

    /** The person has shown who they are: here, or by signing in a moment ago. */
    fun open() {
        current.value = false
    }
}
