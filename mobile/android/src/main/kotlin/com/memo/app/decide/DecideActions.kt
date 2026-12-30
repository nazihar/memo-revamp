package com.memo.app.decide

import com.memo.core.memos.Colleague

/** What the person can do while writing a decision. */
class DecideActions(
    val write: (String) -> Unit,
    val choose: (String) -> Unit,
    val look: (String) -> Unit,
    val add: (Colleague) -> Unit,
    val remove: (Colleague) -> Unit,
    val send: () -> Unit,
    val type: (String) -> Unit,
    val sendWithCode: () -> Unit,
    val close: () -> Unit,
    val webSignature: () -> Unit,
)
