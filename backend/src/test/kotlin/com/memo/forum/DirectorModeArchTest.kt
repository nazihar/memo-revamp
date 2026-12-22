package com.memo.forum

import com.memo.forum.internal.DirectorModeController
import com.memo.forum.internal.DirectorModeStore
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import org.junit.jupiter.api.Test

/**
 * Director mode is never an access input (test plan E08 T2 `DirectorModeArchTest`; ADR-0082 §2, threat model T1): only
 * the store in `forum.internal` touches the `forum_director_mode` table, only the published [DirectorModes] uses the store, and
 * only the controller calls [DirectorModes].
 */
class DirectorModeArchTest {
    private val classes: JavaClasses =
        ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS).importPackages("com.memo")

    private val store = DirectorModeStore::class.java.name
    private val modes = DirectorModes::class.java.name
    private val controller = DirectorModeController::class.java.name

    @Test
    fun `only the store touches the table`() {
        noClasses()
            .that()
            .doNotHaveFullyQualifiedName(store)
            .and()
            .resideOutsideOfPackage("com.memo.jooq..")
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName("com.memo.jooq.tables.ForumDirectorMode")
            .orShould()
            .dependOnClassesThat()
            .haveFullyQualifiedName("com.memo.jooq.tables.records.ForumDirectorModeRecord")
            .because("the choice is read in one place, never for access (ADR-0082 §2)")
            .check(classes)
        classes()
            .that()
            .haveFullyQualifiedName(store)
            .should()
            .resideInAPackage("com.memo.forum.internal")
            .check(classes)
    }

    @Test
    fun `only the published rule uses the store, and only the controller calls the rule`() {
        noClasses()
            .that()
            .doNotHaveFullyQualifiedName(modes)
            .and()
            .doNotHaveFullyQualifiedName(store)
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName(store)
            .check(classes)
        noClasses()
            .that()
            .doNotHaveFullyQualifiedName(controller)
            .and()
            .doNotHaveFullyQualifiedName(modes)
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName(modes)
            .because("no module decides access from how memo looks for a person (threat model T1)")
            .check(classes)
        // The rules above must name something that exists and is used.
        classes()
            .that()
            .haveFullyQualifiedName(controller)
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName(modes)
            .check(classes)
    }
}
