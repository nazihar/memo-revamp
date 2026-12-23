package com.memo.system

import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.CorrelationIdFilter
import com.memo.tenancy.TenantRegistry
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.aTenant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.slf4j.LoggerFactory
import org.slf4j.MDC
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.logging.LoggingSystem
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.TestPropertySource
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/**
 * ADR-0016: deployed environments log ECS JSON lines carrying the correlation id and the bound tenant id.
 *
 * Logging is one per JVM, and Spring Boot sets it up only for the first context alive (since 4.1.2 a cached test context
 * no longer gives it up while paused). So this class resets it before its own context starts, and closes that context
 * at the end, for the next one to set up the readable text again.
 */
@ExtendWith(OutputCaptureExtension::class)
@DirtiesContext
@TestPropertySource(properties = ["logging.structured.format.console=ecs"])
class StructuredLoggingIT : IntegrationTest() {
    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var jsonMapper: JsonMapper

    private val log = LoggerFactory.getLogger(javaClass)

    @Test
    fun `log lines are ECS JSON with correlation and tenant ids`(output: CapturedOutput) {
        val tenant = registry.aTenant("logs")
        val correlationId = UUID.randomUUID().toString()
        MDC.put(CorrelationIdFilter.MDC_KEY, correlationId)
        try {
            transactions.inTenant(tenant) { log.info("structured-logging-probe") }
        } finally {
            MDC.remove(CorrelationIdFilter.MDC_KEY)
        }

        val line = output.out.lines().single { it.contains("structured-logging-probe") }
        val json = jsonMapper.readTree(line)
        assertThat(json.path("message").asString()).isEqualTo("structured-logging-probe")
        assertThat(json.path("log").path("level").asString()).isEqualTo("INFO")
        // ECS nests dotted MDC keys: correlation.id → {"correlation":{"id":…}}
        assertThat(json.path("correlation").path("id").asString()).isEqualTo(correlationId)
        assertThat(json.path("tenant").path("id").asString()).isEqualTo(tenant.toString())
    }

    companion object {
        @JvmStatic
        @BeforeAll
        fun resetLogging() {
            LoggingSystem.get(StructuredLoggingIT::class.java.classLoader).cleanUp()
        }
    }
}
