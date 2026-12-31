package com.memo.notification.internal.push

import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.common.jobs.Jobs
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyFactory
import java.security.PrivateKey
import java.security.interfaces.ECPrivateKey
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Clock
import java.util.Base64

/**
 * The installation's keys for phones (`MEMO_PUSH_*`, ADR-0093): files the operator mounts. A platform without its settings is
 * off; settings that are incomplete or unreadable stop the start, so a mistake shows at once.
 */
@ConfigurationProperties("memo.push")
data class PushSettings(
    /** False only in tests, whose contexts share the scheduler table. */
    val sending: Boolean = true,
    val fcmCredentialsFile: String = "",
    val apnsKeyFile: String = "",
    val apnsKeyId: String = "",
    val apnsTeamId: String = "",
    val apnsTopic: String = "",
    val apnsSandbox: Boolean = false,
)

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(PushSettings::class)
internal class PushConfig {
    @Bean
    fun pushClientList(
        settings: PushSettings,
        json: JsonMapper,
        clock: Clock,
    ): List<PushClient> = listOfNotNull(apns(settings, json, clock), fcm(settings, json, clock))

    /** Five attempts with the jobs' backoff (ADR-0018), a few minutes in all: news that is older is no news. */
    @Bean
    fun pushSendTask(
        jobs: Jobs,
        delivery: PushDelivery,
    ): OneTimeTask<PushSend> =
        jobs.tenantTaskCounting(TASK, PushSend::class.java, maxRetries = ATTEMPTS) { data, failures ->
            delivery.send(data, last = failures + 1 >= ATTEMPTS)
        }

    companion object {
        const val TASK = "push-send"
        const val ATTEMPTS = 5

        fun apns(
            settings: PushSettings,
            json: JsonMapper,
            clock: Clock,
        ): PushClient? {
            val parts = listOf(settings.apnsKeyFile, settings.apnsKeyId, settings.apnsTeamId, settings.apnsTopic)
            if (parts.all { it.isBlank() }) return null
            check(parts.none { it.isBlank() }) { "memo.push: Apple needs the key file, key id, team id and topic together" }
            val key = privateKey(Files.readString(Path.of(settings.apnsKeyFile)), "EC") as ECPrivateKey
            val base = if (settings.apnsSandbox) ApnsClient.SANDBOX else ApnsClient.PRODUCTION
            return ApnsClient(ApnsKey(key, settings.apnsKeyId, settings.apnsTeamId, settings.apnsTopic), base, json, clock)
        }

        fun fcm(
            settings: PushSettings,
            json: JsonMapper,
            clock: Clock,
        ): PushClient? {
            if (settings.fcmCredentialsFile.isBlank()) return null
            val file = json.readTree(Files.readString(Path.of(settings.fcmCredentialsFile)))
            val field = { name: String -> checkNotNull(file[name]?.asString()) { "memo.push: the Firebase file has no $name" } }
            val project = field("project_id")
            check(PROJECT.matches(project)) { "memo.push: the Firebase file's project_id is not one" }
            val account = FcmAccount(project, field("client_email"), field("private_key_id"), privateKey(field("private_key"), "RSA"))
            return FcmClient(account, FcmClient.GOOGLE, FcmClient.GOOGLE_TOKEN, json, clock)
        }

        /** A PKCS#8 key in PEM, as both Apple and Google give it. */
        fun privateKey(
            pem: String,
            algorithm: String,
        ): PrivateKey {
            val body = pem.lines().filterNot { it.startsWith("-----") }.joinToString("") { it.trim() }
            return KeyFactory.getInstance(algorithm).generatePrivate(PKCS8EncodedKeySpec(Base64.getDecoder().decode(body)))
        }

        private val PROJECT = Regex("^[a-z0-9-]{4,40}$")
    }
}
