import com.android.build.api.variant.ResValue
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

    // What a test does on the app's pages, the same on a pretended phone and on an emulator.
    sourceSets {
        listOf("test", "androidTest").forEach { getByName(it).kotlin.directories.add("src/sharedTest/kotlin") }
    }

    buildFeatures {
        compose = true
        buildConfig = true
        resValues = true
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
    // Only for notifications: Android has no other way to reach a sleeping phone (ADR-0091).
    implementation(libs.firebase.messaging)
    constraints {
        implementation(libs.guava.android) { because("CameraX brings a version with CVE-2026-102554") }
        androidTestImplementation(libs.security.jsoup) { because("The accessibility checks bring a version with CVE-2026-75140") }
        // Lint runs on the developer's computer and in CI only.
        "androidLintTool"(libs.security.guava) { because("CVE-2026-102554") }
        "androidLintTool"(libs.bcprov) { because("CVE-2026-8763, CVE-2026-12860, CVE-2026-13506") }
        "androidLintTool"(libs.bcpkix) { because("The same release as bcprov") }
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
    androidTestImplementation(libs.compose.ui.test.accessibility)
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

/**
 * Where Google's messages for this app come from: the file its console gives, which is not in the repository. A build
 * without it works, and has no notifications.
 */
fun googleDetails(applicationId: String): Map<String, String> {
    val file = providers.fileContents(layout.projectDirectory.file("google-services.json")).asText.orNull ?: return emptyMap()
    val all = JsonSlurper().parseText(file) as Map<*, *>
    val project = all["project_info"] as Map<*, *>

    fun Map<*, *>.part(name: String) = get(name) as Map<*, *>
    val client =
        (all["client"] as List<*>)
            .map { it as Map<*, *> }
            .find { it.part("client_info").part("android_client_info")["package_name"] == applicationId }
            ?: return emptyMap()
    val key = (client["api_key"] as List<*>).first() as Map<*, *>
    return mapOf(
        "google_app_id" to client.part("client_info")["mobilesdk_app_id"].toString(),
        "gcm_defaultSenderId" to project["project_number"].toString(),
        "google_api_key" to key["current_key"].toString(),
        "project_id" to project["project_id"].toString(),
    )
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(notificationWords, NotificationWords::target)
        googleDetails(variant.applicationId.get()).forEach { (name, value) ->
            variant.resValues.put(variant.makeResValueKey("string", name), ResValue(value))
        }
    }
}
