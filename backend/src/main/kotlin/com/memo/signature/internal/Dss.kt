package com.memo.signature.internal

import eu.europa.esig.dss.pdf.IPdfObjFactory
import eu.europa.esig.dss.pdf.PdfMemoryUsageSetting
import eu.europa.esig.dss.pdf.pdfbox.PdfBoxDefaultObjectFactory
import eu.europa.esig.dss.spi.signature.resources.DSSResourcesHandlerBuilder
import eu.europa.esig.dss.spi.validation.CommonCertificateVerifier
import eu.europa.esig.dss.spi.x509.CertificateSource

/** How the signing core sets DSS up, in one place (ADR-0077). */
internal object Dss {
    /**
     * DSS's PDFBox implementation with PDFBox file-backed (`AGENTS.md §3.4`: never a large PDF fully in heap), and DSS's
     * own output written through [resources] (temp files) when given.
     */
    fun fileBackedPdf(resources: DSSResourcesHandlerBuilder? = null): IPdfObjFactory =
        PdfBoxDefaultObjectFactory().apply {
            setPdfMemoryUsageSetting(PdfMemoryUsageSetting.fileOnly())
            resources?.let(::setResourcesHandlerBuilder)
        }

    /**
     * A certificate verifier that never goes online: no AIA, CRL or OCSP source (design §1.4, threat model). [trusted]
     * holds the anchors validation trusts; signing needs none.
     */
    fun offlineVerifier(trusted: CertificateSource? = null): CommonCertificateVerifier =
        CommonCertificateVerifier().apply {
            aiaSource = null
            crlSource = null
            ocspSource = null
            trusted?.let { setTrustedCertSources(it) }
        }
}
