package com.memo.core.platform

import io.ktor.client.engine.HttpClientEngine
import okio.FileSystem

/** The platform's HTTP client, without cookies, caches or redirects of its own. */
internal expect fun platformEngine(): HttpClientEngine

internal expect val platformFiles: FileSystem
