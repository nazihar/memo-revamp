package com.memo.contract

import com.memo.testsupport.repoRoot
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import io.swagger.v3.oas.annotations.media.Schema
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.core.annotation.AnnotatedElementUtils
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.lang.reflect.GenericArrayType
import java.lang.reflect.Method
import java.lang.reflect.Modifier
import java.lang.reflect.ParameterizedType
import java.lang.reflect.Type
import java.lang.reflect.WildcardType
import java.nio.file.Files

/**
 * springdoc names a schema after its class's simple name (or `@Schema(name)`), so two request or response classes with
 * the same name share one schema without a warning: the contract keeps one of them and the generated client types the
 * other's fields wrongly. Phase 5 E02 T4 found the book's changed line typed as the agenda's (`ChangedItemResponse`).
 *
 * The scan starts at every mapped `@RestController` method's return type and `@RequestBody`/`@RequestPart` parameters,
 * and follows fields, getters, type arguments and superclasses through `com.memo` classes (enums are inlined, not schemas).
 */
class ApiSchemaNamesTest {
    /**
     * Names that two classes already share. Each entry is a known clash, to be renamed by the module that owns it; the
     * test fails once an entry no longer clashes, so the list only shrinks.
     */
    private val allowed: Map<String, Set<String>> =
        mapOf(
            // The files module's rendition of an attachment and the memo module's rendition of a memo record: the contract
            // keeps one shape for both, so the generated client types one of the two endpoints with the other's fields.
            "RenditionView" to
                setOf("com.memo.files.internal.RenditionView", "com.memo.memo.internal.rendition.RenditionView"),
        )

    /** Framework types the contract describes as schemas of their own; not classes of ours to name. */
    private val framework = setOf("JsonNode", "ProblemDetail")

    private val schemas: Map<String, Set<Class<*>>> by lazy { scan() }

    @Test
    fun `no two API request or response classes share a schema name`() {
        val clashes = schemas.filterValues { it.size > 1 }.mapValues { (_, types) -> types.map { it.name }.toSortedSet() }
        val unexpected = clashes.filter { (name, types) -> allowed[name] != types }
        assertThat(unexpected)
            .describedAs("these classes share a schema name, so the contract keeps one: rename one (or add @Schema(name))")
            .isEmpty()
        assertThat(allowed.keys - clashes.keys)
            .describedAs("these allowed names no longer clash: remove them from the allowlist")
            .isEmpty()
    }

    @Test
    fun `the scan finds every schema of the contract`() {
        // Guards the rule above against a scan that misses classes: each named schema of the committed contract is found.
        val contract = JsonMapper.builder().build().readTree(Files.readString(repoRoot.resolve("contracts/openapi.json")))
        val named =
            contract
                .get("components")
                .get("schemas")
                .propertyNames()
                .toSet()
        assertThat(named - framework - schemas.keys).describedAs("schemas in the contract the scan did not reach").isEmpty()
        // The pair E02 T4 found, both nested in lists of other responses: had they kept one name, the rule above would fail.
        assertThat(schemas.keys).contains("BookChangedItemResponse", "ChangedItemResponse")
    }

    private fun scan(): Map<String, Set<Class<*>>> {
        val seen = linkedSetOf<Class<*>>()
        ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.memo")
            .filter { it.isAnnotatedWith(RestController::class.java) }
            .flatMap { it.reflect().methods.filter(::isMapped) }
            .forEach { method ->
                visit(method.genericReturnType, seen)
                method.annotations.flatMap(::implementations).forEach { visit(it, seen) }
                method.parameters
                    .filter { it.isAnnotationPresent(RequestBody::class.java) || it.isAnnotationPresent(RequestPart::class.java) }
                    .forEach { visit(it.parameterizedType, seen) }
            }
        return seen.groupBy(::schemaName).mapValues { (_, types) -> types.toSet() }
    }

    private fun isMapped(method: Method) = AnnotatedElementUtils.hasAnnotation(method, RequestMapping::class.java)

    /** The classes an OpenAPI annotation names as a schema (`@ApiResponse(content = [Content(schema = Schema(implementation = …))])`). */
    private fun implementations(annotation: Annotation): List<Class<*>> {
        val own = (annotation as? Schema)?.implementation?.java?.takeIf { it != Void::class.java }
        val nested =
            annotation.annotationClass.java.declaredMethods
                .filter { it.parameterCount == 0 }
                .flatMap { attribute ->
                    when (val value = attribute.invoke(annotation)) {
                        is Annotation -> implementations(value)
                        is Array<*> -> value.filterIsInstance<Annotation>().flatMap(::implementations)
                        else -> emptyList()
                    }
                }
        return listOfNotNull(own) + nested
    }

    private fun visit(
        type: Type,
        seen: MutableSet<Class<*>>,
    ) {
        when (type) {
            is ParameterizedType -> (type.actualTypeArguments + type.rawType).forEach { visit(it, seen) }
            is WildcardType -> type.upperBounds.forEach { visit(it, seen) }
            is GenericArrayType -> visit(type.genericComponentType, seen)
            is Class<*> -> visitClass(type, seen)
        }
    }

    private fun visitClass(
        type: Class<*>,
        seen: MutableSet<Class<*>>,
    ) {
        if (type.isArray) return visit(type.componentType, seen)
        if (type.isEnum || !type.name.startsWith("com.memo.") || !seen.add(type)) return
        generateSequence(type) { it.superclass }
            .takeWhile { it.name.startsWith("com.memo.") }
            .forEach { cls ->
                cls.declaredFields
                    .filter { !Modifier.isStatic(it.modifiers) && !it.isSynthetic }
                    .forEach { visit(it.genericType, seen) }
            }
        type.methods
            .filter { it.parameterCount == 0 && !Modifier.isStatic(it.modifiers) && it.name.startsWith("get") }
            .forEach { visit(it.genericReturnType, seen) }
    }

    private fun schemaName(type: Class<*>): String =
        type.getAnnotation(Schema::class.java)?.name?.takeIf { it.isNotEmpty() } ?: type.simpleName
}
