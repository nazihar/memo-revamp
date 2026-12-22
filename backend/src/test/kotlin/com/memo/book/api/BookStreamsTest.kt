package com.memo.book.api

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletRequest

/**
 * How a fetch of a copy counts for L1 (E10 C9; the close review's S1 and S2): which ranges start at byte 0, and which
 * requests are the viewer's own (never counted), a client without fetch metadata (audited only), or anything else from
 * byte 0 (audited and limited). The ITs (`MemberBookApiIT`) cover the same through the endpoint; this pins the rules.
 */
class BookStreamsTest {
    @Test
    fun `a range starts at byte 0 when it has none, or when its first part begins there`() {
        listOf(null, "bytes=0-", " bytes=0-1048575 ", "BYTES=0-10,11-", "bytes= 0 -5").forEach {
            assertThat(BookStreams.startsAtZero(it)).describedAs(it).isTrue()
        }
        listOf("", "bytes=-500", "bytes=100-", "bytes=1-0", "items=0-", "bytes=0", "bytes=x-1").forEach {
            assertThat(BookStreams.startsAtZero(it)).describedAs(it).isFalse()
        }
    }

    @Test
    fun `the viewer's own fetch never counts, one without fetch metadata is audited, anything else from 0 is limited`() {
        assertThat(BookStreams.wholeFetch(request(range = "bytes=65536-131071", dest = "document", mode = "navigate")))
            .isEqualTo(WholeFetch.NO)
        assertThat(BookStreams.wholeFetch(request(dest = "empty", mode = "cors"))).isEqualTo(WholeFetch.NO)
        assertThat(BookStreams.wholeFetch(request(range = "bytes=0-", dest = "Empty", mode = "same-origin")))
            .isEqualTo(WholeFetch.NO)
        assertThat(BookStreams.wholeFetch(request())).isEqualTo(WholeFetch.AUDITED)
        assertThat(BookStreams.wholeFetch(request(range = "bytes=0-1048575"))).isEqualTo(WholeFetch.AUDITED)
        assertThat(BookStreams.wholeFetch(request(dest = "document", mode = "navigate"))).isEqualTo(WholeFetch.LIMITED)
        assertThat(BookStreams.wholeFetch(request(dest = "empty", mode = "no-cors"))).isEqualTo(WholeFetch.LIMITED)
        assertThat(BookStreams.wholeFetch(request(site = "same-origin"))).isEqualTo(WholeFetch.LIMITED)
    }

    private fun request(
        range: String? = null,
        dest: String? = null,
        mode: String? = null,
        site: String? = null,
    ) = MockHttpServletRequest().apply {
        range?.let { addHeader("Range", it) }
        dest?.let { addHeader("Sec-Fetch-Dest", it) }
        mode?.let { addHeader("Sec-Fetch-Mode", it) }
        site?.let { addHeader("Sec-Fetch-Site", it) }
    }
}
