package com.memo.signature.internal

import com.memo.memo.internal.rendition.VeraPdfValidator
import com.memo.signature.AnchorKind
import com.memo.signature.SignatureStatus
import com.memo.signature.testpki.TestPki
import com.sun.net.httpserver.HttpServer
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Collections

/**
 * Validation never goes online (test plan T1, threat model): a signer certificate whose AIA, OCSP and CRL pointers lead to
 * a local listener is signed with and validated, also when its chain is incomplete (DSS would fetch the issuer through the
 * AIA if it could), and the listener is never called.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class OfflineValidationIT {
    private val calls: MutableList<String> = Collections.synchronizedList(mutableListOf())
    private val listener: HttpServer =
        HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
            createContext("/") { exchange ->
                calls.add(exchange.requestURI.toString())
                exchange.sendResponseHeaders(404, -1)
                exchange.close()
            }
            start()
        }
    private val dir: Path = Files.createTempDirectory("offline-it-")
    private val veraPdf = VeraPdfValidator(Duration.ofSeconds(120))
    private val pki =
        TestPki.generate(
            listOf(TestPki.Signer("Farhana Rahman", "chair@demo.example")),
            notBefore = Instant.now().minus(Duration.ofDays(1)),
            revocationBase = URI("http://127.0.0.1:${listener.address.port}/pki/"),
        )
    private val record: Path by lazy { recordPdf(veraPdf, dir.resolve("record.pdf"), 2) }

    @AfterAll
    fun cleanUp() {
        listener.stop(0)
        veraPdf.destroy()
        dir.toFile().deleteRecursively()
    }

    @Test
    fun `signing and validating a certificate with AIA and CRL pointers makes no call`() {
        val signed = sign(KeyCredential(pki.signers.single()), "full.pdf")
        val anchors = listOf(ValidationAnchor(pki.root, AnchorKind.TEST), ValidationAnchor(pki.issuing, AnchorKind.TEST))

        val outcome = PadesValidator(Clock.systemUTC()).validate(signed, anchors, listOf("Signature1")).outcome("Signature1")!!

        assertThat(outcome.status).isEqualTo(SignatureStatus.VALID_TEST)
        assertThat(calls).isEmpty()
    }

    @Test
    fun `an incomplete chain is not completed through the AIA, it reads UNTRUSTED and makes no call`() {
        val issued = pki.signers.single()
        val signed = sign(KeyCredential(issued, chain = listOf(issued.certificate)), "incomplete.pdf")

        val outcome =
            PadesValidator(Clock.systemUTC())
                .validate(signed, listOf(ValidationAnchor(pki.root, AnchorKind.TEST)), listOf("Signature1"))
                .outcome("Signature1")!!

        assertThat(outcome.status).isEqualTo(SignatureStatus.UNTRUSTED)
        assertThat(calls).isEmpty()
    }

    private fun sign(
        credential: KeyCredential,
        name: String,
    ): Path =
        dir.resolve(name).also {
            PadesSigner().sign(record, it, credential, SignatureDetails("Farhana Rahman", "Signed as Chair", Instant.now()))
        }
}
