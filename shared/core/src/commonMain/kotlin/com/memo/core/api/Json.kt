package com.memo.core.api

import kotlinx.serialization.json.Json

/**
 * Old apps meet newer servers: fields they don't know are skipped, and a value a list of choices does not have becomes
 * that field's default (`OTHER`).
 */
internal val coreJson =
    Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        coerceInputValues = true
    }
