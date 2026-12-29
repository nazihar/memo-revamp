package com.memo.live.internal

import jakarta.servlet.AsyncEvent
import jakarta.servlet.ServletOutputStream
import jakarta.servlet.WriteListener
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockAsyncContext
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/** The response of a stream is completed once, and never while a write is inside it (Tomcat reuses it afterwards). */
class ServletLiveSinkTest {
    private val writing = CountDownLatch(1)
    private val release = CountDownLatch(1)
    private val completions = AtomicInteger()

    /** An output whose flush stays inside until [release], then fails as a gone client's does. */
    private val stuck =
        object : ServletOutputStream() {
            override fun write(b: Int) = Unit

            override fun flush() {
                writing.countDown()
                check(release.await(10, TimeUnit.SECONDS)) { "never released" }
                throw IOException("Broken pipe")
            }

            override fun isReady() = true

            override fun setWriteListener(listener: WriteListener) = Unit
        }

    private val response =
        object : MockHttpServletResponse() {
            override fun getOutputStream(): ServletOutputStream = stuck
        }

    private val async =
        object : MockAsyncContext(MockHttpServletRequest(), response) {
            override fun complete() {
                completions.incrementAndGet()
            }
        }

    @Test
    fun `the container's error completes the response only once the write under way has returned`() {
        val sink = ServletLiveSink(async)
        val gone = CountDownLatch(1)
        sink.onGone { gone.countDown() }
        val writer = thread { runCatching { sink.write("event: heartbeat\n\n") } }
        assertThat(writing.await(10, TimeUnit.SECONDS)).isTrue()

        val container = thread { sink.onError(AsyncEvent(async, IOException("Broken pipe"))) }
        assertThat(gone.await(10, TimeUnit.SECONDS)).describedAs("the writer is told at once").isTrue()
        container.join(200)
        assertThat(completions.get()).describedAs("the write is still inside the response").isZero()

        release.countDown()
        writer.join(10_000)
        container.join(10_000)
        assertThat(completions.get()).isEqualTo(1)

        sink.complete()
        assertThat(completions.get()).describedAs("completed once").isEqualTo(1)
        assertThatThrownBy { sink.write("event: heartbeat\n\n") }.isInstanceOf(IOException::class.java).hasMessageContaining("ended")
    }
}
