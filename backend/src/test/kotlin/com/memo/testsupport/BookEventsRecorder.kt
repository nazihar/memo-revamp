package com.memo.testsupport

import com.memo.book.BookCopyReady
import com.memo.book.BookReady
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.util.concurrent.CopyOnWriteArrayList

/** Records the book module's published events (E01 T3, E02 T2) for tests of what their listeners will hear; in every test context. */
@Component
class BookEventsRecorder {
    @EventListener
    fun onReady(event: BookReady) {
        READY += event
    }

    @EventListener
    fun onCopyReady(event: BookCopyReady) {
        COPY_READY += event
    }

    companion object {
        val READY = CopyOnWriteArrayList<BookReady>()
        val COPY_READY = CopyOnWriteArrayList<BookCopyReady>()
    }
}
