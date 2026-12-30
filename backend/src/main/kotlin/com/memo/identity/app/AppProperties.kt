package com.memo.identity.app

import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.context.properties.bind.DefaultValue
import org.springframework.context.annotation.Configuration
import java.time.Duration

/** The phone apps (ADR-0089). The lifetimes below are the configuration. */
@ConfigurationProperties("memo.app")
data class AppProperties(
    /** Where the browser hands the code back: a scheme the published apps register. */
    @DefaultValue("com.memo.app:/connected")
    val redirectUri: String,
    /** Apps older than this ask for an update; empty: any version. */
    @DefaultValue("")
    val minimumVersion: String,
) {
    companion object {
        const val CLIENT_ID = "memo-app"
        const val SCOPE = "app"
        const val AUTHORIZATION_PATH = "/connect-app"
        const val TOKEN_PATH = "/api/v1/app/oauth/token"

        val CODE_LIFETIME: Duration = Duration.ofSeconds(60)
        val ACCESS_LIFETIME: Duration = Duration.ofMinutes(10)

        /** A phone unused for this long signs in again. */
        val REFRESH_LIFETIME: Duration = Duration.ofDays(30)

        /** However much it is used, a phone signs in again after this. */
        val SIGN_IN_LIFETIME: Duration = Duration.ofDays(90)

        /** A renewal whose answer was lost may be repeated with the same token for this long. */
        val RETRY_WINDOW: Duration = Duration.ofSeconds(60)
        val CHALLENGE_LIFETIME: Duration = Duration.ofMinutes(2)
    }
}

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(AppProperties::class)
class AppConfig
