package com.memo.testsupport

import com.memo.book.BookReady
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.util.concurrent.CopyOnWriteArrayList

/** Records the book module's published events (E01 T3) for tests of what E02 will hear; in every test context. */
@Component
class BookEventsRecorder {
    @EventListener
    fun onReady(event: BookReady) {
        READY += event
    }

    companion object {
        val READY = CopyOnWriteArrayList<BookReady>()
    }
}
