package com.memo

import com.memo.testsupport.repoRoot
import com.tngtech.archunit.core.domain.JavaClass
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.web.bind.annotation.RestController
import java.nio.file.Files
import kotlin.io.path.extension
import kotlin.io.path.isRegularFile
import kotlin.io.path.readText
import kotlin.io.path.walk

/** Starter architecture rules (TESTING_STRATEGY §3.2, E02 design §13). Module boundaries themselves: [ModularityTest]. */
class ArchitectureRulesTest {
    private val classes: JavaClasses =
        ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.memo")

    @Test
    fun `controllers do not use jOOQ directly`() {
        noClasses()
            .that()
            .areAnnotatedWith(RestController::class.java)
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("org.jooq..", "com.memo.jooq..")
            .check(classes)
    }

    @Test
    fun `only the book and signature modules store generated files`() {
        // ADR-0029 amendment of ADR-0075: generated files skip the malware scan; only the board book's jobs and the signing
        // job (a scanned record plus our signature, E10 C12) make them.
        noClasses()
            .that()
            .resideOutsideOfPackages("com.memo.book..", "com.memo.signature..", "com.memo.files..")
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName("com.memo.files.GeneratedFiles")
            .because("generated files are stored without the scan: only the book jobs and the signing job make them (ADR-0075)")
            .check(classes)
    }

    @Test
    fun `no wall-clock reads outside the Clock bean`() {
        noClasses()
            .that()
            .resideOutsideOfPackage("com.memo.common.time..")
            .should()
            .callMethod(java.time.Instant::class.java, "now")
            .orShould()
            .callMethod(java.time.OffsetDateTime::class.java, "now")
            .orShould()
            .callMethod(java.time.LocalDateTime::class.java, "now")
            .orShould()
            .callMethod(java.time.ZonedDateTime::class.java, "now")
            .orShould()
            .callMethod(java.time.LocalDate::class.java, "now")
            .orShould()
            .callMethod(System::class.java, "currentTimeMillis")
            .because("inject java.time.Clock so tests control time (TESTING_STRATEGY §3.1)")
            .check(classes)
    }

    @Test
    fun `the workflow engine is pure Kotlin`() {
        // ADR-0034: the transition function has no Spring, no database and no clock, so property tests run in milliseconds.
        classes()
            .that()
            .resideInAPackage("com.memo.workflow.engine..")
            .should()
            .onlyDependOnClassesThat()
            .resideInAnyPackage(
                "java.lang..",
                "java.util..",
                "kotlin..",
                "org.jetbrains.annotations..",
                "java.time..",
                "com.memo.workflow",
                "com.memo.workflow.engine..",
                // E03: the engine walks compiled definitions and evaluates their CEL conditions, both pure (ADR-0038, ADR-0039).
                "com.memo.workflow.definition..",
            ).because("the engine core is a pure function over the instance state (ADR-0034)")
            .check(classes)
    }

    @Test
    fun `workflow definitions and conditions need no Spring and no database`() {
        // ADR-0038, ADR-0039: definitions are validated, compiled and evaluated in memory, so the engine stays pure.
        noClasses()
            .that()
            .resideInAPackage("com.memo.workflow.definition..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("org.springframework..", "org.jooq..", "com.memo.jooq..", "java.sql..")
            .because("definitions are data checked and run in memory (ADR-0038)")
            .check(classes)
    }

    @Test
    fun `the memo module does not depend on the forum module`() {
        // E05 research Q1: the forum module depends on memo; the route's committee steps come through the workflow's
        // published progress, and their meeting dates from the forum's own submissions read in the browser.
        noClasses()
            .that()
            .resideInAPackage("com.memo.memo..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("com.memo.forum..")
            .because("forum depends on memo; memo reads committees through the workflow only (design E05 §6)")
            .check(classes)
    }

    @Test
    fun `generated jOOQ tables are only used by their owning module`() {
        // Table classes are named after the table, which is prefixed with the owning module (ADR-0006).
        val tableModules =
            mapOf(
                "Tenancy" to "tenancy",
                "System" to "system",
                "Audit" to "audit",
                "Workflow" to "workflow",
                "Memo" to "memo",
                "Imports" to "imports",
                "Forum" to "forum",
                "Meeting" to "meeting",
                "Minutes" to "minutes",
                "Actions" to "actions",
                "Signature" to "signature",
            )
        tableModules.forEach { (prefix, module) ->
            noClasses()
                .that()
                .resideOutsideOfPackage("com.memo.$module..")
                .and()
                .resideOutsideOfPackage("com.memo.jooq..")
                .should()
                .dependOnClassesThat(
                    JavaClass.Predicates
                        .resideInAPackage("com.memo.jooq..")
                        .and(JavaClass.Predicates.simpleNameStartingWith(prefix)),
                ).because("tables of module '$module' are private to it; use its public API")
                .check(classes)
        }
    }

    @Test
    fun `no session-level tenant settings in code or migrations`() {
        val forbidden =
            listOf(
                Regex("""(?i)\bset\s+(session\s+)?app\."""),
                Regex("""(?i)\bset\s+session\b"""),
                Regex("""(?i)set_config\s*\([^)]*,\s*false\s*\)"""),
            )
        val roots = listOf(repoRoot.resolve("backend/src/main"), repoRoot.resolve("deploy"))
        val offenders =
            roots
                .flatMap { root -> root.walk().filter { it.isRegularFile() && it.extension in setOf("kt", "java", "sql", "sh") } }
                .filterNot { it.toString().replace('\\', '/').contains("/src/main/jooq/") }
                .filter { file -> forbidden.any { it.containsMatchIn(file.readText()) } }
                .map { repoRoot.relativize(it).toString() }
        assertThat(offenders).describedAs("session-level SET is forbidden; use set_config(..., true) (ADR-0006)").isEmpty()
        assertThat(Files.exists(roots.first())).isTrue()
    }

    private fun mainSources() =
        repoRoot
            .resolve("backend/src/main")
            .walk()
            .filter { it.isRegularFile() && it.extension in setOf("kt", "java") }
            .filterNot { it.toString().replace('\\', '/').contains("/src/main/jooq/") }
            .toList()

    private fun filesContaining(pattern: Regex): Set<String> =
        mainSources().filter { pattern.containsMatchIn(it.readText()) }.map { it.fileName.toString() }.toSet()

    @Test
    fun `only the transaction manager puts tenant or platform scope on a connection`() {
        assertThat(filesContaining(Regex("""set_config""")))
            .describedAs("set_config belongs to TenantAwareTransactionManager only (ADR-0017)")
            .containsOnly("TenantAwareTransactionManager.kt")
    }

    @Test
    fun `platform scope is entered only through PlatformTransactions`() {
        assertThat(filesContaining(Regex("""PlatformScope\.call""")))
            .describedAs("platform scope: PlatformTransactions, and ContextSnapshot to carry it across threads (ADR-0017)")
            .containsOnly("TenantTransactions.kt", "ContextPropagation.kt")
    }

    @Test
    fun `the platform module enters a tenant only through TenantProvisioning`() {
        noClasses()
            .that()
            .resideInAPackage("com.memo.platform..")
            .and()
            .doNotHaveSimpleName("TenantProvisioning")
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName("com.memo.common.tenant.TenantTransactions")
            .orShould()
            .dependOnClassesThat()
            .haveFullyQualifiedName("com.memo.common.tenant.TenantDsl")
            .because("operator code reads the registry in platform scope only; the first-admin invitation is the one exception (ADR-0031)")
            .check(classes)
    }

    @Test
    fun `only the demo data seeds import batches`() {
        noClasses()
            .that()
            .resideOutsideOfPackages("com.memo.demo..", "com.memo.imports")
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName("com.memo.imports.ImportSeeding")
            .because("it starts an import without a step-up; requests go through the controllers, which require one (Phase 3 E06 T10)")
            .check(classes)
    }

    @Test
    fun `only the demo seeders use a seeding facade`() {
        // Phase 4 E08 T11: every `*Seeding` facade acts through the services without a step-up and outside a session, and
        // some do what no request may (an action issued as on a past day, overdue timers fired at once). Only the demo
        // seeders (started by `memo.demo.seed`, refused under `prod`) and the facades themselves may reach them.
        val seeding = """com\.memo\..*Seeding(\$.*)?"""
        val rule =
            noClasses()
                .that()
                .resideOutsideOfPackage("com.memo.demo..")
                .and()
                .haveNameNotMatching(seeding)
                .should()
                .dependOnClassesThat()
                .haveNameMatching(seeding)
                .because("seeding facades skip the step-up and are for the demo tenant's seeders only (Phase 4 E08 T11)")
        rule.check(classes)
        classes()
            .that()
            .haveFullyQualifiedName("com.memo.demo.DemoActionsSeeder")
            .should()
            .dependOnClassesThat()
            .haveNameMatching(seeding)
            .because("the pattern above names the facades the seeders use, so the rule cannot pass by matching none")
            .check(classes)
        // Review L2: the fresh two-factor session a ballot's seed needs is a facade too, so a caller outside the demo fails.
        classes()
            .that()
            .haveFullyQualifiedName("com.memo.demo.DemoVotingSeeder")
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName("com.memo.identity.SessionSeeding")
            .check(classes)
        val outside = ClassFileImporter().importClasses(SessionSeedingCaller::class.java, com.memo.identity.SessionSeeding::class.java)
        assertThatThrownBy { rule.check(outside) }.isInstanceOf(AssertionError::class.java).hasMessageContaining("SessionSeeding")
    }

    @Test
    fun `only the timer seeding facade fires overdue timers at once`() {
        val catchUp = """com\.memo\.workflow\.internal\.TimerCatchUp(\$.*)?"""
        noClasses()
            .that()
            .doNotHaveFullyQualifiedName("com.memo.workflow.WorkflowTimerSeeding")
            .and()
            .haveNameNotMatching(catchUp)
            .should()
            .dependOnClassesThat()
            .haveNameMatching(catchUp)
            .because("firing overdue timers at once is for seeders only (Phase 4 E07 T12)")
            .check(classes)
        classes()
            .that()
            .haveFullyQualifiedName("com.memo.workflow.WorkflowTimerSeeding")
            .should()
            .dependOnClassesThat()
            .haveNameMatching(catchUp)
            .check(classes)
    }

    @Test
    fun `only the action seeding facade issues an action as on a past day`() {
        // The explicit `asOf` overload of ActionIssuing.issue. Requests call the default (today).
        val issueAsOf = arrayOf("java.util.UUID", "java.lang.Long", "java.time.LocalDate")
        val issuing = "com.memo.actions.internal.ActionIssuing"
        noClasses()
            .that()
            .haveNameNotMatching("""com\.memo\.actions\.(ActionSeeding|internal\.ActionIssuing)(\$.*)?""")
            .should()
            .callMethod(issuing, "issue", *issueAsOf)
            .because("only the seeders issue an action as on a past day (Phase 4 E07 T12)")
            .check(classes)
        classes()
            .that()
            .haveFullyQualifiedName("com.memo.actions.ActionSeeding")
            .should()
            .callMethod(issuing, "issue", *issueAsOf)
            .because("the rule above names the overload the seeder calls, so it cannot pass by naming none")
            .check(classes)
    }

    @Test
    fun `no coroutines on the backend`() {
        noClasses()
            .should()
            .dependOnClassesThat()
            .resideInAPackage("kotlinx.coroutines..")
            .because("tenant context is not propagated into coroutines (ADR-0017)")
            .check(classes)
    }

    @Test
    fun `all scheduling goes through db-scheduler`() {
        noClasses()
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName("org.springframework.scheduling.annotation.Scheduled")
            .because("@Scheduled runs on every node and carries no tenant (ADR-0018)")
            .check(classes)
    }

    @Test
    fun `templates are filled by the templating module only, and never with SpEL`() {
        // ADR-0048: poi-tl stays behind TemplateFiller, and its SpEL mode (unrestricted evaluation) is never switched on.
        noClasses()
            .that()
            .resideOutsideOfPackage("com.memo.templating..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("com.deepoove.poi..")
            .because("poi-tl is used only behind TemplateFiller (ADR-0048)")
            .check(classes)
        noClasses()
            .should()
            .callMethodWhere(
                com.tngtech.archunit.core.domain.JavaCall.Predicates.target(
                    com.tngtech.archunit.core.domain.properties.HasName.Predicates
                        .name("useSpringEL"),
                ),
            ).orShould()
            .dependOnClassesThat()
            .haveSimpleNameStartingWith("SpELRenderDataCompute")
            .because("template tags must never be evaluated as expressions (ADR-0048, threat T2)")
            .check(classes)
        noClasses()
            .that()
            .resideInAnyPackage("com.memo.templating..", "com.memo.memo..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("org.springframework.expression..")
            .because("template and memo code evaluates no expressions (ADR-0048)")
            .check(classes)
    }

    @Test
    fun `iCalendar files are written behind the invitation writer only`() {
        // ADR-0063: one place builds invitation files, with its input hygiene, its own VTIMEZONE and its validation.
        noClasses()
            .that()
            .resideOutsideOfPackage("com.memo.meeting.internal.ical..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("net.fortuna.ical4j..")
            .because("ical4j is used only behind InviteWriter (ADR-0063)")
            .check(classes)
    }

    @Test
    fun `who reads a memo is decided by MemoReadable, and participant rows are written by their stores only`() {
        // ADR-0050: one read rule for every get, list and search; a query of its own would miss shares, expiry or units.
        // ADR-0059 adds the committee readers' store.
        val stores = "MemoReadable|MemoStore|MemoCoauthorStore|MemoShareStore|MemoForumReaderStore"
        noClasses()
            .that()
            .resideOutsideOfPackage("com.memo.jooq..")
            .and()
            .haveNameNotMatching("""com\.memo\.memo\.internal\.($stores)(\$.*)?""")
            .should()
            .callMethod("com.memo.jooq.tables.references.TablesKt", "getMEMO_PARTICIPANT")
            .because("memo visibility goes through MemoReadable (ADR-0050)")
            .check(classes)
    }

    @Test
    fun `only the import's purposes accept legacy formats or take the intake's upload rate, and only they and the book's files purge`() {
        // ADR-0055: OLE2 documents, RTF and TIFF only for the import's staging and imported originals; purging only for
        // its staged copies, and (ADR-0081, E04 T4) a member's copy with notes, deleted after its download or an hour, and
        // (E10 C13) the book's generated files, whose orphans the book purge sweep deletes.
        // The start-up check names the keys (Purposes.verify); this keeps the declarations in place.
        val owners =
            mapOf(
                "getAcceptsLegacyFormats" to listOf("com.memo.imports", "com.memo.memo"),
                "getPurgeable" to
                    listOf(
                        "com.memo.imports",
                        "com.memo.book.annotate.AnnotatedCopyPurpose",
                        "com.memo.book.job.BookFilePurpose",
                        "com.memo.book.job.BookTextPurpose",
                        "com.memo.book.copy.CopyFilePurpose",
                    ),
                "getUploadRateLimit" to listOf("com.memo.imports"),
            )
        val purpose = com.memo.files.FilePurpose::class.java
        val offenders =
            classes
                .filter { !it.isInterface && it.isAssignableTo(purpose) }
                .flatMap { owner ->
                    owner.methods
                        .filter { it.name in owners && it.owner == owner }
                        // Kotlin compiles a bridge to the interface's default into every purpose: not a declaration.
                        .filterNot { method ->
                            method.methodCallsFromSelf.any { it.name == method.name && it.targetOwner.isAssignableTo(purpose) }
                        }.map { owner to it.name }
                }.filterNot { (owner, method) -> owners.getValue(method).any { owner.name.startsWith(it) } }
                .map { (owner, method) -> "${owner.name}.$method" }
        assertThat(offenders).describedAs("purpose declarations outside the import's modules").isEmpty()
    }

    @Test
    fun `business numbers are written by the shared format code, and memo numbering delegates to it`() {
        // E06 T1 (ADR-0065): memo and resolution numbers share com.memo.common.numbering; memo keeps its types and JSON.
        classes()
            .that()
            .haveFullyQualifiedName("com.memo.memo.internal.NumberFormats")
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName("com.memo.common.numbering.NumberFormats")
            .because("memo numbering delegates to the shared format code (E06 T1)")
            .check(classes)
        noClasses()
            .that()
            .resideInAPackage("com.memo.common.numbering..")
            .should()
            .dependOnClassesThat()
            .resideOutsideOfPackages("com.memo.common..", "java..", "kotlin..", "org.jetbrains.annotations..")
            .because("the shared format code is pure (ADR-0044)")
            .check(classes)
    }
}

/** A class outside the demo that would sign someone in freshly (review L2): the seeding rule must refuse it. */
private object SessionSeedingCaller {
    @Suppress("unused")
    fun caller(clock: java.time.Clock) =
        com.memo.identity.SessionSeeding
            .freshlySignedIn(java.util.UUID.randomUUID(), java.util.UUID.randomUUID(), clock) { 1 }
}
