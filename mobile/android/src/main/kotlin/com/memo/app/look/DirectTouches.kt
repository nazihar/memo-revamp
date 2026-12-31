package com.memo.app.look

import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalView

/**
 * A press that came through another app's window counts for nothing in this one. For Android 10 and 11, where such a window
 * cannot be hidden. Every sheet and question is a window of its own, so each says it.
 */
@Composable
fun OnlyDirectTouches() {
    val view = LocalView.current
    SideEffect { view.rootView.filterTouchesWhenObscured = true }
}
