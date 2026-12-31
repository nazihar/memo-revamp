package com.memo.app

/** What only the activity can do for a page. */
class PhoneActions(
    val hasLock: () -> Boolean,
    val unlock: () -> Unit,
    val openWeb: (String) -> Unit,
    val openStore: () -> Unit,
    val openLockSettings: () -> Unit,
    val openNotificationSettings: () -> Unit,
)
