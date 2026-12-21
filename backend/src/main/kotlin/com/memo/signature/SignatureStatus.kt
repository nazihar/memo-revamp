package com.memo.signature

/**
 * What the app says about one signature (ADR-0077, design §1.4), from DSS's verdict and the anchor the chain reaches.
 * DSS's own indication and sub-indication are kept next to it for auditors.
 */
enum class SignatureStatus {
    /** Intact, the whole revision covered, nothing changed after it, the chain reaches a customer anchor. */
    VALID,

    /** As [VALID], but the chain reaches a test anchor: "Valid, test certificate". */
    VALID_TEST,

    /** Not intact, or the document was changed after this signature (or the signature is gone). */
    CHANGED,

    /** The certificate chain does not reach one of the tenant's anchors. */
    UNTRUSTED,

    /** Any other outcome DSS could not decide (for example a signing certificate expired with no proof of earlier time). */
    CANNOT_CHECK,
}

/** What a trust anchor is (design §1.1): the test PKI's, or the client's own CA (never created in Phase 5). */
enum class AnchorKind {
    TEST,
    CUSTOMER,
}
