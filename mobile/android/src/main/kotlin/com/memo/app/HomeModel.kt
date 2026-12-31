package com.memo.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewModelScope
import com.memo.app.notifications.PhoneNotifications
import com.memo.core.MemoCore
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class HomeState(
    val savedDays: Int = 0,
    val updateNeeded: Boolean = false,
)

/** What the app does at every start and return, whatever page is open. */
class HomeModel(
    private val core: MemoCore,
    private val notifications: PhoneNotifications,
) : ViewModel() {
    private val current = MutableStateFlow(HomeState())
    val state: StateFlow<HomeState> = current

    fun cameBack() {
        notifications.clear()
        viewModelScope.launch {
            // Saved memos past their time go first, with or without a connection.
            trying { core.tidy() }
            readDays()
            trying {
                notifications.cameBack(core.checkIn())
                current.update { it.copy(updateNeeded = false) }
            }
            readDays()
        }
    }

    private suspend fun readDays() = trying { core.savedSummary().let { saved -> current.update { it.copy(savedDays = saved.days) } } }

    private suspend fun trying(act: suspend () -> Unit) =
        try {
            act()
        } catch (e: AppException) {
            if (e.problem == AppProblem.UPDATE_NEEDED) current.update { it.copy(updateNeeded = true) }
            // Anything else shows on the page that needs it.
            Unit
        }
}

/** The models of the person who is signed in. Signing out clears them, so the next person starts with nothing. */
class PersonModels :
    ViewModel(),
    ViewModelStoreOwner {
    override val viewModelStore = ViewModelStore()

    fun forget() = viewModelStore.clear()

    override fun onCleared() = forget()
}
