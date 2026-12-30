package com.memo.core.api

/** Why something did not happen, as the screens tell it apart. The server's own sentence is [AppException.detail]. */
enum class AppProblem {
    /** No answer from the server: nothing is known to have happened. */
    OFFLINE,

    /** The sign-in on this phone ended; what it kept is erased. */
    SIGNED_OUT,

    /** A face, a fingerprint or a code is needed first. */
    STEP_UP_REQUIRED,

    /** The six-digit code was not right. */
    WRONG_CODE,

    /** The person closed the prompt. */
    CANCELLED,

    /** Face or fingerprint did not work: offer the code. */
    BIOMETRIC_FAILED,

    /** It changed meanwhile, or someone else acted: read it again. */
    CONFLICT,

    /** A mistake in what was sent; [AppException.detail] says which. */
    INVALID,

    /** Not found, or not this person's to see. */
    NOT_FOUND,

    REFUSED,
    TOO_MANY_TRIES,

    /** The organisation is suspended. Nothing is erased. */
    SUSPENDED,

    /** This version of the app is too old for the server. */
    UPDATE_NEEDED,

    /** The address does not answer as Memo & Meetings. */
    NOT_MEMO,

    /** The address is not one, or not HTTPS. */
    BAD_ADDRESS,

    /** The person pressed Cancel on the "Connect this phone?" page. */
    DECLINED,

    /** The document is still being prepared. */
    NOT_READY,

    /** This phone could not write or read what it keeps: no room left, most likely. Nothing was sent. */
    NOT_SAVED,

    /** The server failed. */
    SERVER,
}

/** The only exception the core throws, besides cancellation. */
class AppException(
    val problem: AppProblem,
    val detail: String? = null,
    /** The server's machine-readable reason, for example `SIGNATURE_CHANGED`. */
    val reason: String? = null,
    cause: Throwable? = null,
) : Exception("$problem${reason?.let { " ($it)" }.orEmpty()}", cause)
