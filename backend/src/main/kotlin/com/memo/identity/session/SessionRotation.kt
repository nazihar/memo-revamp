package com.memo.identity.session

import jakarta.servlet.http.HttpServletRequest

/**
 * Moves a session to a new id (a step-up, ASVS V7.2.4) so that a request still running on the old id cannot move it back.
 *
 * Spring Session JDBC saves a changed session with `SET SESSION_ID = ? … WHERE PRIMARY_ID = ?`, the id being the one the
 * request loaded. Every request changes its session (the last access time), so one that loaded the session before a
 * step-up committed (a poll, a live stream) wrote the old id back when it ended: the browser held the new cookie, the
 * row the old id, and the next request was answered "Your session ended" (PR #409 CI, the board book's 2-second poll
 * beside its step-up). [rotate] records the ids the session has left in [RETIRED]; [GUARDED_UPDATE] keeps the row's id
 * when the id being written is one of them, and never moves the last access or expiry back.
 */
object SessionRotation {
    /** The ids this session has left, newest last, space separated (at most [KEEP]). */
    const val RETIRED = "memo.retired_ids"

    private const val KEEP = 8

    /** Changes the request's session id and records the old one as retired. */
    fun rotate(request: HttpServletRequest) {
        val session = requireNotNull(request.getSession(false)) { "no session to rotate" }
        val old = session.id
        request.changeSessionId()
        session.setAttribute(RETIRED, retiredAfter(session.getAttribute(RETIRED) as? String, old))
    }

    /** [retired] (the attribute's value, if any) with [old] added, keeping the newest [KEEP]. */
    fun retiredAfter(
        retired: String?,
        old: String,
    ): String = (retired.orEmpty().split(' ').filter { it.isNotEmpty() } + old).takeLast(KEEP).joinToString(" ")

    /**
     * Spring Session's update with the same six parameters in the same order (id, last access, max inactive, expiry,
     * principal name, primary id): the id is written unless the session has retired it.
     */
    const val GUARDED_UPDATE = """
UPDATE %TABLE_NAME% AS s
SET SESSION_ID = CASE
        WHEN EXISTS (
            SELECT 1 FROM %TABLE_NAME%_ATTRIBUTES a
            WHERE a.SESSION_PRIMARY_ID = s.PRIMARY_ID
              AND a.ATTRIBUTE_NAME = '$RETIRED'
              AND position(' ' || v.sid || ' ' IN ' ' || convert_from(a.ATTRIBUTE_BYTES, 'UTF8') || ' ') > 0
        ) THEN s.SESSION_ID
        ELSE v.sid
    END,
    LAST_ACCESS_TIME = GREATEST(s.LAST_ACCESS_TIME, v.la),
    MAX_INACTIVE_INTERVAL = v.mi,
    EXPIRY_TIME = GREATEST(s.EXPIRY_TIME, v.et),
    PRINCIPAL_NAME = v.pn
FROM (VALUES (CAST(? AS text), CAST(? AS bigint), CAST(? AS int), CAST(? AS bigint), CAST(? AS text), CAST(? AS text)))
    AS v (sid, la, mi, et, pn, pid)
WHERE s.PRIMARY_ID = v.pid
"""
}
