import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// The phone apps' shared core (ADR-0091): the API client, sign-in, saved memos and the rules both apps follow. Android
// uses the JVM target as it is; the iOS app links the MemoCore framework, made easier to use from Swift by SKIE.
plugins {
    id("org.jetbrains.kotlin.multiplatform")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("co.touchlab.skie")
    id("memo.quality")
}

kotlin {
    jvmToolchain(
        libs.versions.java
            .get()
            .toInt(),
    )
    compilerOptions {
        allWarningsAsErrors = true
    }
    jvm {
        compilerOptions {
            // What Android's compiler reads, whatever JDK compiles it.
            jvmTarget = JvmTarget.JVM_17
            freeCompilerArgs.add("-Xjdk-release=17")
        }
    }
    listOf(iosArm64(), iosSimulatorArm64()).forEach { target ->
        target.binaries.framework {
            baseName = "MemoCore"
            isStatic = true
            binaryOption("bundleId", "com.memo.core")
        }
    }
    sourceSets {
        commonMain.dependencies {
            api(libs.coroutines.core)
            implementation(libs.serialization.json)
            implementation(libs.ktor.client.core)
            implementation(libs.okio)
        }
        jvmMain.dependencies {
            implementation(libs.ktor.client.okhttp)
        }
        iosMain.dependencies {
            implementation(libs.ktor.client.darwin)
        }
        commonTest.dependencies {
            implementation(kotlin("test"))
            implementation(libs.coroutines.test)
            implementation(libs.ktor.client.mock)
            implementation(libs.okio.fakefilesystem)
        }
    }
}

skie {
    analytics {
        // Nothing about our builds leaves them.
        enabled.set(false)
    }
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
}
