package com.memo.minutes.internal

import com.memo.autograph.Autographs
import com.memo.autograph.SignedAs
import org.springframework.stereotype.Component
import java.util.UUID

/** The chair's saved signature on the minutes they approve (ADR-0084). Inside a transaction. */
@Component
class MinutesSigning(
    private val autographs: Autographs,
) {
    /** What [confirmer]'s approval prints: their own signature, as the chair (or the vice-chair) of the committee. */
    fun sign(
        confirmer: MinutesOfficer,
        meetingId: UUID,
        shown: UUID?,
    ): SignedAs =
        autographs.sign(
            MinutesDrafts.OBJECT_TYPE,
            meetingId,
            shown,
            position = if (confirmer.role == MinutesRole.CHAIR) "Chair" else "Vice-chair",
        )

    /** The signature refusals before the step-up (409 `SIGNATURE_CHANGED`). */
    fun check(shown: UUID?) = autographs.check(shown, required = false)
}
