import groovy.json.JsonOutput
import groovy.json.JsonSlurper

// The Android app: Jetpack Compose on the shared core (ADR-0091).
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("memo.quality")
}

android {
    namespace = "com.memo.app"
    compileSdk {
        version =
            release(
                libs.versions.android.compile.sdk
                    .get()
                    .toInt(),
            ) {
                minorApiLevel =
                    libs.versions.android.compile.minor
                        .get()
                        .toInt()
            }
    }

    defaultConfig {
        applicationId = "com.memo.app"
        minSdk =
            libs.versions.android.min.sdk
                .get()
                .toInt()
        targetSdk =
            libs.versions.android.target.sdk
                .get()
                .toInt()
        versionCode = 1
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        warningsAsErrors = true
        // Renovate proposes versions; the build must not fail the day one appears.
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all { it.systemProperty("robolectric.pixelCopyRenderMode", "hardware") }
    }

    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "/META-INF/versions/9/previous-compilation-data.bin")
    }
}

kotlin {
    jvmToolchain(
        libs.versions.java
            .get()
            .toInt(),
    )
    compilerOptions {
        allWarningsAsErrors = true
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

detekt {
    config.from(rootDir.parentFile.resolve("config/detekt/compose.yml"))
}

dependencies {
    implementation(project(":core"))
    implementation(libs.coroutines.android)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.core)
    implementation(libs.androidx.browser)
    implementation(libs.androidx.biometric)
    implementation(libs.androidx.camera.camera2)
    implementation(libs.androidx.camera.lifecycle)
    implementation(libs.androidx.camera.compose)
    implementation(libs.zxing.core)
    constraints {
        implementation(libs.guava.android) { because("CameraX brings a version with CVE-2026-102554") }
    }

    debugImplementation(platform(libs.compose.bom))
    debugImplementation(libs.compose.ui.test.manifest)
    testImplementation(kotlin("test"))
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.androidx.test.junit)
    testImplementation(libs.coroutines.test)
    testImplementation(libs.robolectric)
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(kotlin("test"))
    androidTestImplementation(libs.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.test.junit)
    androidTestImplementation(libs.androidx.test.runner)
}

/** The notifications' sentences, taken from the web's catalogue so that both always say the same. */
abstract class NotificationWords : DefaultTask() {
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val catalogue: RegularFileProperty

    @get:OutputDirectory
    abstract val target: DirectoryProperty

    @TaskAction
    fun write() {
        val all = JsonSlurper().parse(catalogue.get().asFile) as Map<*, *>
        val prefix = "notificationKinds."
        val words = all.filterKeys { it.toString().startsWith(prefix) }.mapKeys { it.key.toString().removePrefix(prefix) }
        check(words.isNotEmpty()) { "The web's catalogue has no $prefix messages" }
        target
            .file("notification_kinds.json")
            .get()
            .asFile
            .writeText(JsonOutput.toJson(words))
    }
}

val notificationWords =
    tasks.register<NotificationWords>("notificationWords") {
        catalogue = rootDir.parentFile.resolve("web/src/i18n/messages/en.json")
        target = layout.buildDirectory.dir("generated/notificationWords")
    }

androidComponents {
    onVariants { it.sources.assets?.addGeneratedSourceDirectory(notificationWords, NotificationWords::target) }
}
