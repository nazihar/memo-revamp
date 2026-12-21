package com.memo.signature

import com.memo.signature.internal.CredentialImport
import com.memo.signature.internal.CredentialStore
import com.memo.signature.internal.SigningKeys
import com.memo.signature.internal.TrustAnchors
import com.tngtech.archunit.base.DescribedPredicate
import com.tngtech.archunit.core.domain.JavaAccess
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import org.junit.jupiter.api.Test

/**
 * The signature module's boundaries (test plan E06 T2 "Architecture"; ADR-0077, threat model S2 and I2): only the seeding
 * facade (which only the demo seeders reach, ArchitectureRulesTest) uses the test PKI, the credential import and the
 * anchors' changes; the wrapped key column is read by the credential store alone, and only the `software` provider asks it
 * for a key or unwraps one.
 */
class SignatureArchTest {
    private val classes: JavaClasses =
        ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS).importPackages("com.memo")

    private val seeding = SigningSeeding::class.java.name

    @Test
    fun `only the seeding facade reaches the test PKI, the credential import and the anchors' changes`() {
        noClasses()
            .that()
            .doNotHaveFullyQualifiedName(seeding)
            .and()
            .resideOutsideOfPackage("com.memo.signature.testpki..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("com.memo.signature.testpki..")
            .because("test certificates come from the demo seeder and tests only (ADR-0077)")
            .check(classes)
        noClasses()
            .that()
            .doNotHaveFullyQualifiedName(seeding)
            .and()
            .doNotHaveFullyQualifiedName(CredentialImport::class.java.name)
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName(CredentialImport::class.java.name)
            .because("Phase 5 imports test certificates for the demo only (ADR-0077)")
            .check(classes)
        noClasses()
            .that()
            .doNotHaveFullyQualifiedName(seeding)
            .and()
            .doNotHaveFullyQualifiedName(TrustAnchors::class.java.name)
            .should()
            .callMethodWhere(named(TrustAnchors::class.java.name, "add", "retire"))
            .because("anchors are added and retired by the demo seeder only in Phase 5 (design §1.1)")
            .check(classes)
        // The rules above must name something that exists and is used.
        classes()
            .that()
            .haveFullyQualifiedName(seeding)
            .should()
            .dependOnClassesThat()
            .resideInAPackage("com.memo.signature.testpki..")
            .check(classes)
    }

    @Test
    fun `the wrapped key is read by the credential store alone and unwrapped by the software provider alone`() {
        noClasses()
            .that()
            .doNotHaveFullyQualifiedName(CredentialStore::class.java.name)
            .and()
            .resideOutsideOfPackage("com.memo.jooq..")
            .should()
            .callMethodWhere(
                named("com.memo.jooq.tables.SignatureCredential", "getKEY_CIPHERTEXT")
                    .or(named("com.memo.jooq.tables.records.SignatureCredentialRecord", "getKeyCiphertext", "setKeyCiphertext")),
            ).because("the wrapped private keys are read only inside signature.internal (ADR-0028 amendment)")
            .check(classes)
        noClasses()
            .that()
            .haveNameNotMatching("""com\.memo\.signature\.internal\.SoftwareCredentials(\$.*)?""")
            .and()
            .doNotHaveFullyQualifiedName(CredentialStore::class.java.name)
            .should()
            .callMethodWhere(named(CredentialStore::class.java.name, "wrappedKey"))
            .orShould()
            .callMethodWhere(named(SigningKeys::class.java.name, "withKey"))
            .because("a key is unwrapped only for the one signature the software provider makes (ADR-0077)")
            .check(classes)
    }

    private fun named(
        owner: String,
        vararg methods: String,
    ): DescribedPredicate<JavaAccess<*>> =
        DescribedPredicate.describe("$owner.${methods.joinToString("|")}") { access ->
            access.targetOwner.name == owner && access.target.name in methods
        }
}
