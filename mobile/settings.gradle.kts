// The phone and tablet apps' build: the shared core (/shared/core) and the Android app. It is a build of its own
// (ADR-0091), so the backend's build and CI never need the Android SDK or Kotlin/Native.
//   ./gradlew -p mobile :core:jvmTest :android:testDebugUnitTest
pluginManagement {
    includeBuild("../build-logic")
    repositories {
        // Google's own groups come only from Google.
        exclusiveContent {
            forRepository { google() }
            filter {
                includeGroupByRegex("androidx\\..*")
                includeGroupByRegex("com\\.android(\\..*)?")
                includeGroupByRegex("com\\.google\\.(android|firebase|gms|testing\\.platform)(\\..*)?")
            }
        }
        gradlePluginPortal()
        mavenCentral()
    }
}

plugins {
    id("org.gradle.toolchains.foojay-resolver-convention") version "1.0.0"
}

dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.PREFER_SETTINGS
    repositories {
        // Google's own groups come only from Google.
        exclusiveContent {
            forRepository { google() }
            filter {
                includeGroupByRegex("androidx\\..*")
                includeGroupByRegex("com\\.android(\\..*)?")
                includeGroupByRegex("com\\.google\\.(android|firebase|gms|testing\\.platform)(\\..*)?")
            }
        }
        mavenCentral()
        // The Kotlin/Native compiler: the Kotlin plugin would add this repository to the project itself.
        ivy("https://download.jetbrains.com/kotlin/native/builds") {
            name = "KotlinNative"
            patternLayout { artifact("releases/[revision]/[classifier]/[artifact]-[classifier]-[revision].[ext]") }
            metadataSources { artifact() }
            content { includeModuleByRegex("org\\.jetbrains\\.kotlin", ".*kotlin-native-prebuilt.*") }
        }
    }
    versionCatalogs {
        create("libs") {
            from(files("../gradle/libs.versions.toml"))
        }
    }
}

rootProject.name = "memo-mobile"

include(":core", ":android")
project(":core").projectDir = file("../shared/core")
