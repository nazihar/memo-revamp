// Every plugin is loaded here once, so the core and the Android app share one Kotlin plugin.
plugins {
    id("memo.quality") apply false
    id("memo.sbom")
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.compose.compiler) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.skie) apply false
}

allprojects {
    group = "com.memo"
}
