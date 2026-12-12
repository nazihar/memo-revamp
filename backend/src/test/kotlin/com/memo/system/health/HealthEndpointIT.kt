package com.memo.system.health

import com.memo.testsupport.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.assertj.MockMvcTester
import tools.jackson.databind.json.JsonMapper

/**
 * The public status: real PostgreSQL via Testcontainers. Since the ADR-0016 amendment (2026-12-12) it says only the
 * overall state; which services the platform runs is on the operator console ([PlatformHealthIT]).
 */
class HealthEndpointIT : IntegrationTest() {
    @Autowired
    lateinit var mvc: MockMvcTester

    @Autowired
    lateinit var jsonMapper: JsonMapper

    @Test
    fun `reports UP with the database reachable, never stored by caches`() {
        val result = mvc.get().uri("/api/v1/health").exchange()

        assertThat(result).hasStatus(HttpStatus.OK)
        assertThat(result).hasContentTypeCompatibleWith(MediaType.APPLICATION_JSON)
        assertThat(result).headers().hasValue("Cache-Control", "no-store")
        assertThat(result).bodyJson().extractingPath("$.status").isEqualTo("UP")
    }

    @Test
    fun `response holds the overall state and the time only, and names no service`() {
        val body =
            mvc
                .get()
                .uri("/api/v1/health")
                .exchange()
                .response.contentAsString
        val tree = jsonMapper.readTree(body)

        assertThat(tree.propertyNames()).containsExactlyInAnyOrder("status", "checkedAt")
        // Threat model I1 and the amendment: no services, versions, hosts, ports or exception text.
        assertThat(body)
            .doesNotContain("components")
            .doesNotContainIgnoringCase("database")
            .doesNotContainIgnoringCase("objectStorage")
            .doesNotContainIgnoringCase("malwareScanner")
            .doesNotContainIgnoringCase("version")
            .doesNotContainIgnoringCase("postgres")
            .doesNotContainIgnoringCase("localhost")
            .doesNotContainIgnoringCase("exception")
            .doesNotContain("jdbc")
    }
}
