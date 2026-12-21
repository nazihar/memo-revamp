package com.memo.signature.internal

import com.memo.signature.AnchorKind
import com.memo.signature.SignatureStatus
import eu.europa.esig.dss.enumerations.Indication
import eu.europa.esig.dss.enumerations.SubIndication
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.EnumSource

/** DSS's indications and sub-indications mapped to the app's five statuses (design §1.4), table-driven (test plan T1). */
class SignatureStatusMappingTest {
    @ParameterizedTest(name = "{0} / {1} / anchor {2} -> {3}")
    @CsvSource(
        nullValues = ["-"],
        value = [
            "TOTAL_PASSED, -, TEST, VALID_TEST",
            "TOTAL_PASSED, -, CUSTOMER, VALID",
            "TOTAL_PASSED, -, -, UNTRUSTED",
            "PASSED, -, TEST, VALID_TEST",
            "PASSED, -, CUSTOMER, VALID",
            "TOTAL_FAILED, HASH_FAILURE, TEST, CHANGED",
            "TOTAL_FAILED, SIG_CRYPTO_FAILURE, TEST, CHANGED",
            "TOTAL_FAILED, FORMAT_FAILURE, CUSTOMER, CHANGED",
            "TOTAL_FAILED, SIG_CONSTRAINTS_FAILURE, TEST, CHANGED",
            "INDETERMINATE, SIG_CONSTRAINTS_FAILURE, TEST, CHANGED",
            "INDETERMINATE, NO_SIGNING_CERTIFICATE_FOUND, -, CHANGED",
            "INDETERMINATE, NO_CERTIFICATE_CHAIN_FOUND, -, UNTRUSTED",
            "INDETERMINATE, NO_CERTIFICATE_CHAIN_FOUND_NO_POE, -, UNTRUSTED",
            "INDETERMINATE, OUT_OF_BOUNDS_NO_POE, TEST, CANNOT_CHECK",
            "INDETERMINATE, OUT_OF_BOUNDS_NOT_REVOKED, TEST, CANNOT_CHECK",
            "INDETERMINATE, TRY_LATER, TEST, CANNOT_CHECK",
            "INDETERMINATE, CRYPTO_CONSTRAINTS_FAILURE_NO_POE, TEST, CANNOT_CHECK",
            "INDETERMINATE, CHAIN_CONSTRAINTS_FAILURE, CUSTOMER, CANNOT_CHECK",
            "INDETERMINATE, -, TEST, CANNOT_CHECK",
            "TOTAL_FAILED, REVOKED, CUSTOMER, CANNOT_CHECK",
            "TOTAL_FAILED, EXPIRED, TEST, CANNOT_CHECK",
            "TOTAL_FAILED, NOT_YET_VALID, TEST, CANNOT_CHECK",
            "FAILED, -, TEST, CANNOT_CHECK",
        ],
    )
    fun `maps DSS's verdict to a status`(
        indication: Indication,
        subIndication: SubIndication?,
        anchor: AnchorKind?,
        expected: SignatureStatus,
    ) {
        assertThat(SignatureStatusMapping.statusOf(indication, subIndication, anchor)).isEqualTo(expected)
    }

    @ParameterizedTest
    @EnumSource(SubIndication::class)
    fun `a pass never depends on a sub-indication, and a failure never on the anchor`(subIndication: SubIndication) {
        assertThat(SignatureStatusMapping.statusOf(Indication.TOTAL_PASSED, subIndication, AnchorKind.TEST))
            .isEqualTo(SignatureStatus.VALID_TEST)
        val failed = SignatureStatusMapping.statusOf(Indication.INDETERMINATE, subIndication, AnchorKind.TEST)
        assertThat(SignatureStatusMapping.statusOf(Indication.INDETERMINATE, subIndication, AnchorKind.CUSTOMER)).isEqualTo(failed)
        assertThat(SignatureStatusMapping.statusOf(Indication.INDETERMINATE, subIndication, null)).isEqualTo(failed)
        assertThat(failed).isNotIn(SignatureStatus.VALID, SignatureStatus.VALID_TEST)
    }

    @Test
    fun `every status but VALID is reachable without a customer anchor`() {
        val reached =
            Indication.entries.flatMap { indication ->
                (SubIndication.entries + listOf(null)).flatMap { sub ->
                    listOf(AnchorKind.TEST, null).map { SignatureStatusMapping.statusOf(indication, sub, it) }
                }
            }
        assertThat(reached.toSet()).containsExactlyInAnyOrder(
            SignatureStatus.VALID_TEST,
            SignatureStatus.CHANGED,
            SignatureStatus.UNTRUSTED,
            SignatureStatus.CANNOT_CHECK,
        )
    }
}
