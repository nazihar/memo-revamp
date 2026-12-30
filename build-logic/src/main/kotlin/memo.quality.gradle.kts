// ktlint (formatting/style) + detekt (static analysis) for every Kotlin project.
plugins {
    id("org.jlleitschuh.gradle.ktlint")
    id("dev.detekt")
}

val ktlintVersion: String = libs.versions.ktlint.asProvider().get()

ktlint {
    version = ktlintVersion
    filter {
        exclude { it.file.path.contains("/build/") || it.file.path.contains("\\build\\") }
    }
}

detekt {
    buildUponDefaultConfig = true
    parallel = true
    // The mobile build (mobile/settings.gradle.kts) is a build of its own, one folder down.
    val repository = if (rootProject.name == "memo-mobile") rootDir.parentFile else rootDir
    config.setFrom(repository.resolve("config/detekt/detekt.yml"))
}

// Pin the full (transitive) dependency graph: AGENTS.md §4 "all versions pinned" (ADR-0013).
// Refresh after changing a dependency: ./gradlew resolveAll --write-locks
dependencyLocking {
    lockAllConfigurations()
}

tasks.register("resolveAll") {
    description = "Resolves every resolvable configuration (use with --write-locks to refresh gradle.lockfile)."
    group = "dependency locking"
    notCompatibleWithConfigurationCache("resolves configurations at execution time")
    doLast {
        // Android's own configurations need its tasks to pick a file, so there only the versions are resolved.
        val android = project.plugins.hasPlugin("com.android.application")
        project.configurations
            .filter { it.isCanBeResolved }
            .forEach { if (android) it.incoming.resolutionResult.root else it.resolve() }
    }
}
