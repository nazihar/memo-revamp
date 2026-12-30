package com.memo.app.look

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Something read from the server: what is shown, whether it is being read, and why it could not be. */
data class Loaded<out T>(
    val value: T? = null,
    val loading: Boolean = false,
    val problem: AppException? = null,
) {
    /** Nothing to show yet, and nothing went wrong. */
    val first: Boolean get() = value == null && problem == null
    val offline: Boolean get() = problem?.problem == AppProblem.OFFLINE
}

/** Reads into [into]; what was there stays until the new answer comes, and stays when none does. */
fun <T> ViewModel.load(
    into: MutableStateFlow<Loaded<T>>,
    read: suspend () -> T,
): Job =
    viewModelScope.launch {
        into.update { it.copy(loading = true) }
        try {
            into.value = Loaded(read())
        } catch (e: AppException) {
            into.update { it.copy(loading = false, problem = e) }
        }
    }
