package com.memo.app.notifications

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.memo.app.look.Loaded
import com.memo.app.look.load
import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.notifications.AppNotification
import com.memo.core.notifications.NotificationPage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

class NotificationsModel(
    private val core: MemoCore,
) : ViewModel() {
    private val current = MutableStateFlow(Loaded<NotificationPage>())
    val state: StateFlow<Loaded<NotificationPage>> = current

    fun refresh() = load(current) { core.notifications.page(null) }

    fun more() {
        val before = current.value.value
        val cursor = before?.nextCursor
        if (cursor == null || current.value.loading) return
        viewModelScope.launch {
            try {
                val page = core.notifications.page(cursor)
                if (current.value.value === before) current.value = Loaded(page.copy(items = before.items + page.items))
            } catch (e: AppException) {
                current.update { it.copy(problem = e) }
            }
        }
    }

    fun read(item: AppNotification) {
        if (item.read) return
        mark { it.id == item.id }
        tell { core.notifications.markRead(item.id) }
    }

    fun readAll() {
        mark { true }
        tell { core.notifications.markAllRead() }
    }

    private fun mark(which: (AppNotification) -> Boolean) =
        current.update { now ->
            now.copy(value = now.value?.let { page -> page.copy(items = page.items.map { if (which(it)) it.copy(read = true) else it }) })
        }

    /** Shown as read at once; when the server did not hear it, the list says so the next time it is read. */
    private fun tell(what: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                what()
            } catch (_: AppException) {
                refresh()
            }
        }
    }
}
