plugins {
    id("memo.spring-boot")
    alias(libs.plugins.pitest)
}

// jOOQ classes generated from the migrated schema and committed (ADR-0007); refreshed by `updateJooq`.
val jooqGeneratedDir = layout.projectDirectory.dir("src/main/jooq")

kotlin {
    sourceSets.named("main") {
        kotlin.srcDir(jooqGeneratedDir)
    }
}

ktlint {
    filter {
        exclude {
            it.file.path
                .replace('\\', '/')
                .contains("/src/main/jooq/")
        }
    }
}

// The ktlint CLI for the pre-commit hook (ci/hooks/ktlint-staged.sh), which lints only the staged files: the version
// `ktlintCheck` uses (libs.versions.ktlint), its graph locked like every other configuration. The plugin's own `ktlint`
// configuration cannot run the CLI (it lacks clikt-core and mordant). Not part of the build or the SBOM.
val ktlintCli: Configuration by configurations.creating {
    isCanBeConsumed = false
    attributes {
        attribute(Usage.USAGE_ATTRIBUTE, objects.named(Usage.JAVA_RUNTIME))
        attribute(Category.CATEGORY_ATTRIBUTE, objects.named(Category.LIBRARY))
        attribute(LibraryElements.LIBRARY_ELEMENTS_ATTRIBUTE, objects.named(LibraryElements.JAR))
        attribute(Bundling.BUNDLING_ATTRIBUTE, objects.named(Bundling.EXTERNAL))
        attribute(TargetJvmEnvironment.TARGET_JVM_ENVIRONMENT_ATTRIBUTE, objects.named(TargetJvmEnvironment.STANDARD_JVM))
    }
}

// CI's `backend-deps` job (E10 C28): resolves, once, what the test shards compile and run with, into the dependency cache
// the shards restore. Four shards each downloading a changed lockfile's dependencies got 429 from Maven Central.
tasks.register("resolveTestDependencies") {
    description = "Resolves the dependencies the backend's tests compile and run with (CI's backend-deps job)."
    group = "help"
    val names =
        listOf(
            "compileClasspath",
            "runtimeClasspath",
            "testCompileClasspath",
            "testRuntimeClasspath",
            "annotationProcessor",
            "testAnnotationProcessor",
            "kotlinCompilerClasspath",
            "kotlinBuildToolsApiClasspath",
            "kotlinCompilerPluginClasspathMain",
            "kotlinCompilerPluginClasspathTest",
        )
    val resolved: FileCollection = files(names.mapNotNull { configurations.findByName(it) })
    inputs.files(resolved)
    doLast {
        logger.lifecycle("Resolved {} files", resolved.files.size)
    }
}

tasks.register("printKtlintCliClasspath") {
    description = "Prints the ktlint CLI's classpath, one file a line, for the pre-commit hook."
    group = "verification"
    val classpath: FileCollection = ktlintCli
    inputs.files(classpath)
    doLast {
        classpath.files.forEach { println(it.absolutePath) }
    }
}

tasks.withType<dev.detekt.gradle.Detekt>().configureEach {
    exclude {
        it.file.path
            .replace('\\', '/')
            .contains("/src/main/jooq/")
    }
}

dependencies {
    // dss-bom inherits its parent's dependencyManagement (Mockito, Awaitility, veraPDF, commons-lang3, SLF4J, Jackson 2…),
    // which as a Gradle platform would raise those versions across the build. Keep only the BOM's own DSS modules, so a
    // DSS upgrade moves DSS alone and every other version stays where its own catalogue entry or BOM puts it (ADR-0077).
    components {
        withModule("eu.europa.ec.joinup.sd-dss:dss-bom") {
            allVariants {
                withDependencyConstraints {
                    removeAll { it.group != "eu.europa.ec.joinup.sd-dss" }
                }
            }
        }
    }
    ktlintCli(libs.ktlint.cli)
    implementation(project(":shared"))
    implementation(platform(libs.aws.sdk.bom))

    implementation(libs.spring.boot.starter.webmvc)
    implementation(libs.spring.boot.starter.security)
    implementation(libs.spring.boot.starter.session.jdbc)
    // The token address of the phone apps and DPoP (ADR-0089). The library, not Boot's starter: we configure our own chain.
    implementation(libs.spring.security.oauth2.authorization.server)
    implementation(libs.spring.boot.starter.mail)
    // SMTP reply codes (permanent vs transient failures, ADR-0030); version from the Boot BOM.
    implementation(libs.angus.mail)
    implementation(libs.spring.boot.starter.jooq)
    implementation(libs.spring.boot.starter.flyway)
    implementation(libs.spring.boot.starter.actuator)
    implementation(libs.spring.boot.starter.opentelemetry)
    implementation(libs.spring.modulith.starter.core)
    implementation(libs.spring.modulith.starter.jdbc)
    implementation(libs.db.scheduler.spring.boot.starter)
    implementation(libs.caffeine)
    // Argon2id password hashing (ADR-0023); certificates, CMS and the test PKI of signatures (ADR-0077).
    implementation(libs.bcprov)
    implementation(libs.bcpkix)
    implementation(libs.bucket4j.postgresql)
    implementation(libs.zxing.core)
    // Envelope encryption of files: streaming AEAD with seekable decryption (ADR-0028).
    implementation(libs.tink)
    // Content detection by magic only, no parsers (ADR-0029); zip central directories; PDF inspection with limits.
    implementation(libs.tika.core)
    implementation(libs.commons.compress)
    implementation(libs.pdfbox)
    // Final records (ADR-0053): PDF/A metadata, and veraPDF to validate each record in the job and in tests.
    implementation(libs.xmpbox)
    // stax-utils (BSD-4-Clause, not on our allow-list) only writes veraPDF's XML reports, which we never produce.
    implementation(libs.verapdf.validation) {
        exclude(group = "net.java.dev.stax-utils")
    }
    // .docx templates (ADR-0048): poi-tl with its default tag grammar only, on Apache POI. Batik (SVG pictures) is unused.
    implementation(libs.poi.tl) {
        exclude(group = "org.apache.xmlgraphics")
    }
    implementation(libs.poi.ooxml)
    // PAdES signing and offline validation (ADR-0077): EU DSS embedded, one implementation each of CMS, utils and CRL
    // parsing. No dss-token (we sign with our own credential), dss-service (online sources wait for the CA) or dss-pdfa.
    implementation(platform(libs.dss.bom))
    implementation(libs.dss.pades.pdfbox)
    implementation(libs.dss.cms.`object`)
    implementation(libs.dss.validation)
    implementation(libs.dss.policy.jaxb)
    implementation(libs.dss.utils.apache.commons)
    implementation(libs.dss.crl.parser.x509crl)
    // Legacy import metadata as CSV (ADR-0055): the strict RFC 4180 profile, UTF-8 only.
    implementation(libs.commons.csv)
    // Meeting invitations (ADR-0063): iCalendar written and validated by ical4j, with its tzurl.org updater switched off.
    implementation(libs.ical4j)
    // Workflow definitions: JSON Schema validation (ADR-0038) and CEL conditions without macros (ADR-0039).
    implementation(libs.json.schema.validator)
    implementation(libs.cel)
    implementation(libs.springdoc.webmvc.api)
    implementation(libs.jackson.module.kotlin)
    implementation(libs.kotlin.reflect)
    implementation(libs.jug)
    implementation(libs.aws.s3) {
        // We use the JDK-based client only; keep Netty and Apache HTTP off the classpath.
        exclude(group = "software.amazon.awssdk", module = "netty-nio-client")
        exclude(group = "software.amazon.awssdk", module = "apache-client")
        exclude(group = "software.amazon.awssdk", module = "apache5-client")
    }
    implementation(libs.aws.url.connection.client)
    runtimeOnly(libs.spring.modulith.runtime)
    runtimeOnly(libs.flyway.database.postgresql)
    // Compile scope for PGConnection (LISTEN/NOTIFY, ADR-0020).
    implementation(libs.postgresql)

    testImplementation(libs.spring.boot.starter.test)
    testImplementation(libs.spring.boot.starter.webmvc.test)
    testImplementation(libs.spring.boot.starter.security.test)
    testImplementation(libs.spring.boot.testcontainers)
    testImplementation(libs.spring.modulith.starter.test)
    testImplementation(libs.testcontainers.junit)
    testImplementation(libs.testcontainers.postgresql)
    testImplementation(libs.mockk)
    // Property tests (owner, 2026-12-20, E05 L7): Kotest's generators and checkAll, run from JUnit 5 tests.
    testImplementation(libs.kotest.property)
    // Fuzz targets (TESTING_STRATEGY §3.6): regression inputs in the PR stage, time-boxed fuzzing in the nightly.
    testImplementation(libs.jazzer.junit)
    // A second, independent iCalendar parser for the invitation tests only (ADR-0063); never on the runtime classpath.
    testImplementation(libs.biweekly)
    testImplementation(libs.jooq.codegen)
    testImplementation(libs.jooq.meta)
}

/** A test task that runs one generator test in "update" mode (writes instead of checking for drift). */
fun registerUpdateTask(
    name: String,
    testPattern: String,
    flag: String,
    what: String,
) = tasks.register<Test>(name) {
    description = "Regenerates $what (the drift check runs in the normal test task)."
    group = "generation"
    val testSourceSet = sourceSets.test.get()
    testClassesDirs = testSourceSet.output.classesDirs
    classpath = testSourceSet.runtimeClasspath
    useJUnitPlatform()
    filter { includeTestsMatching(testPattern) }
    systemProperty(flag, "true")
    outputs.upToDateWhen { false }
}

registerUpdateTask("updateContract", "*OpenApiContractTest", "contracts.update", "/contracts/openapi.json")
registerUpdateTask(
    "updateModuleMetadata",
    "*ModuleMetadataIT",
    "modules.update",
    "the precomputed Spring Modulith module metadata",
)
registerUpdateTask("updateJooq", "*JooqCodegenTest", "jooq.update", "backend/src/main/jooq from the migrated schema")
registerUpdateTask(
    "updateMinutesTemplates",
    "*MinutesDefaultTemplateTest",
    "minutes.templates.update",
    "the built-in minutes templates (backend/src/main/resources/forum)",
)
registerUpdateTask(
    "updateBreachedPasswords",
    "*BreachedPasswordFilterTest",
    "breached.update",
    "the common-password Bloom filter",
).configure {
    providers.gradleProperty("breached.source").orNull?.let { systemProperty("breached.source", it) }
}

tasks.withType<Test>().configureEach {
    // Gradle's default of 512 MiB became too tight with E04's suite: master CI ran out of heap on a tree that had passed.
    // 1 GiB became too tight in Phase 3 E02 (CI ran out of heap in ArchUnit's import, with the cached Spring contexts):
    // the runner has 16 GB, and each test context holds its own pools and caches. 2 GiB became too tight in Phase 4 E06
    // (about 3,800 tests; CI ran out of heap on #218), so 3 GiB, with a heap dump kept for the next time.
    maxHeapSize = "3g"
    jvmArgs("-XX:+HeapDumpOnOutOfMemoryError", "-XX:HeapDumpPath=build/test-heap")
    // Tests run in UTC on every machine, as on CI. On a developer machine in Asia/Dhaka, the JVM's zone also set the
    // database session's zone (pgjdbc), so a fixture's `current_date` or `LocalDate.now()` was a day ahead of a test
    // tenant's today (UTC without `default.timezone`) from 18:00 to 24:00 UTC (ActionReportIT, DecisionRegisterIT, #247).
    // Tests about a zone set it explicitly (a tenant's `default.timezone`, a pinned clock); none rely on the machine's.
    systemProperty("user.timezone", "UTC")
    // The test spools (uploads, board books) live under the build directory, on the repository's disk: a temp cleaner on the
    // system disk removed a book spool mid-run (AnnotationExportIT, PR #409 review). testsupport/TestSpools.
    val spoolRoot =
        layout.buildDirectory
            .dir("tmp/test-spools")
            .get()
            .asFile
    systemProperty("memo.test.spool-root", spoolRoot.absolutePath)
    doFirst { spoolRoot.mkdirs() }
    val repoRoot = rootProject.layout.projectDirectory
    // Tests read the committed contract and the same deploy scripts (DB roles, bucket bootstrap) that real installs use.
    systemProperty("repo.root", repoRoot.asFile.absolutePath)
    // The stall watchdog's quiet period (testsupport/StallWatchdog), e.g. -Pmemo.test.stall-minutes=1 to try it.
    providers.gradleProperty("memo.test.stall-minutes").orNull?.let { systemProperty("memo.test.stall-minutes", it) }
    // The suite's timeouts (junit-platform.properties) are for the suite: the volume runs (load.yml) take an hour to load.
    if (providers.environmentVariable("MEMO_TEST_TIMEOUTS").orNull == "off") {
        systemProperty("junit.jupiter.execution.timeout.mode", "disabled")
    }
    // CI logs each test class as it starts and ends, so a job cancelled at its time limit shows the class it was running
    // (Gradle prints no test otherwise, and a cancelled job keeps no reports). -Pmemo.test.log-classes does it locally.
    if (providers.environmentVariable("CI").isPresent || providers.gradleProperty("memo.test.log-classes").isPresent) {
        addTestListener(TestClassLog())
    }
    inputs.dir(repoRoot.dir("deploy/db")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(repoRoot.dir("deploy/seaweedfs")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.files(repoRoot.file("contracts/openapi.json")).withPathSensitivity(PathSensitivity.RELATIVE).optional()
}

// CI splits the test task across parallel jobs (ci.yml, `backend-test`): -Pmemo.test.shard=2/5 runs the second of five
// shards (the nightly uses four). A test class goes with its module (the package under com.memo; a class directly in com.memo is a group of its
// own), so a module's tests still share one JVM, its Spring contexts and their order. The groups are spread longest first
// onto the least loaded shard, by their seconds in a full CI suite (2026-12-24, about 49 minutes in all); a group that
// is not listed goes by a hash of its name. Every class lands in exactly one shard, so together the shards run the whole
// suite. Refresh the seconds from a test report when the shards drift apart by more than a couple of minutes.
providers.gradleProperty("memo.test.shard").orNull?.let { spec ->
    val parts = spec.split('/').mapNotNull(String::toIntOrNull)
    require(parts.size == 2 && parts[1] >= 1 && parts[0] in 1..parts[1]) { "memo.test.shard must be i/n with 1 <= i <= n, got $spec" }
    val (shard, shards) = parts
    val seconds =
        mapOf(
            "search" to 449,
            "meeting" to 328,
            "book" to 291,
            "authz" to 262,
            "memo" to 219,
            "signature" to 158,
            "ArchitectureRulesTest" to 151,
            "minutes" to 117,
            "actions" to 114,
            "live" to 90,
            "voting" to 84,
            "ModularityTest" to 70,
            "workflow" to 60,
            "demo" to 58,
            "forum" to 58,
            "room" to 52,
            "imports" to 48,
            "docedit" to 38,
            "tenancy" to 36,
            "common" to 31,
            "identity" to 30,
            "system" to 30,
            "audit" to 29,
            "contract" to 28,
            "files" to 25,
            "platform" to 18,
            "ModuleMetadataIT" to 17,
            "notification" to 13,
            "analytics" to 12,
            "MigrateModeIT" to 8,
            "org" to 6,
            "templating" to 4,
            "autograph" to 2,
            "branding" to 1,
        )
    val load = IntArray(shards)
    val shardOf = HashMap<String, Int>()
    seconds.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key }).forEach { (group, s) ->
        val least = load.indices.minBy { load[it] }
        shardOf[group] = least
        load[least] += s
    }
    tasks.named<Test>("test") {
        exclude { element ->
            // com/memo/<module>/…/Foo.class, or com/memo/Foo.class (and Foo$Nested.class) for a class in com.memo itself.
            val segments = element.relativePath.segments
            val group =
                when {
                    element.isDirectory -> null
                    segments.size > 3 -> segments[2]
                    else -> segments.last().removeSuffix(".class").substringBefore('$')
                }
            group != null && (shardOf[group] ?: Math.floorMod(group.hashCode(), shards)) != shard - 1
        }
    }
}

// Mutation testing (TESTING_STRATEGY §4): nightly, on the pure cores of critical modules. Starts with the workflow engine
// (Phase 2 E01); authz, audit and numbering join as their logic moves into pure packages.
pitest {
    pitestVersion = libs.versions.pitest.core
    junit5PluginVersion = libs.versions.pitest.junit5
    // The workflow engine (Phase 2), the numbering formats (Phase 3 E01, ADR-0044) and the quorum (ADR-0057, ADR-0064: the
    // evaluator, the presence builder and a snapshot's canonical inputs, Phase 4 E05 T5): pure code where a surviving mutant
    // is a bug.
    targetClasses.set(
        listOf(
            "com.memo.workflow.engine.*",
            "com.memo.memo.internal.NumberFormats*",
            "com.memo.forum.Quorum",
            "com.memo.forum.Quorum$*",
            // The pass rules and the voting policy's checks (ADR-0076, Phase 5 E05 T1).
            "com.memo.forum.PassRules",
            "com.memo.forum.PassRules$*",
            "com.memo.forum.VotingChecks*",
            "com.memo.meeting.internal.quorum.PresenceBuilder*",
            "com.memo.meeting.QuorumSnapshotInputs*",
            // Resolution numbering and the way back to the memo (ADR-0065, Phase 4 E06 T4): the order numbers are given in, the
            // register check and the release mapping.
            "com.memo.minutes.internal.ResolutionOrder*",
            "com.memo.minutes.internal.ResolutionChecks*",
            "com.memo.minutes.internal.ReleaseMapping*",
            "com.memo.minutes.internal.ReleaseCommand*",
            // The analytics measures' definitions (ADR-0070, Phase 4 E08 T4): one definition for screen, export and tests.
            "com.memo.analytics.measures.*",
            // DSS's verdict mapped to the app's signature statuses (ADR-0077, Phase 5 E06 T1; test plan: 80 % or more).
            "com.memo.signature.internal.SignatureStatusMapping*",
        ),
    )
    targetTests.set(
        listOf(
            "com.memo.workflow.engine.*",
            "com.memo.memo.internal.NumberFormatTest",
            "com.memo.forum.QuorumTest",
            "com.memo.forum.QuorumProperties",
            "com.memo.forum.PassRulesTest",
            "com.memo.forum.PassRulesProperties",
            "com.memo.forum.VotingPolicyChecksTest",
            "com.memo.meeting.internal.quorum.PresenceBuilderProperties",
            "com.memo.meeting.internal.quorum.ItemQuorumProperties",
            "com.memo.minutes.internal.ReleaseMappingTest",
            "com.memo.minutes.internal.ResolutionChecksTest",
            "com.memo.minutes.internal.AgendaOrderProperties",
            "com.memo.analytics.measures.*",
            "com.memo.signature.internal.SignatureStatusMappingTest",
        ),
    )
    threads.set(4)
    outputFormats.set(listOf("HTML", "XML"))
    timestampedReports.set(false)
    mutationThreshold.set(70)
}
