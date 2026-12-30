package com.memo.app.look

import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SheetState
import androidx.compose.material3.SheetValue
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable

/** A sheet that is either shown whole or gone. [mayClose] says whether a swipe or a tap beside it closes it now. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun rememberFullSheet(mayClose: () -> Boolean = { true }): SheetState =
    rememberBottomSheetState(
        SheetValue.Hidden,
        setOf(SheetValue.Hidden, SheetValue.Expanded),
        confirmValueChange = { it != SheetValue.Hidden || mayClose() },
    )
