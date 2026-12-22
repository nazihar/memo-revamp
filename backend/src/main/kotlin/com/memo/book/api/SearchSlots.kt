package com.memo.book.api

import org.springframework.stereotype.Component
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Semaphore

/** Too many searches in flight: the person's own ([node] false, 429) or this node's ([node] true, 503). Both `BUSY`. */
class BookSearchBusyException(
    val node: Boolean,
) : RuntimeException(if (node) "book searches busy on this node" else "book searches busy for this person")

/**
 * The searches of board book copies in flight on this node (PR #409 security review L9, E10 C9, design §6): each decrypts
 * and scans a book's text for up to 2 s of CPU, so a person has at most [PER_PERSON] at once (the next is 429 `BUSY`) and
 * the node at most [NODE] (the next is 503 `BUSY` with `Retry-After`). The rate (60 a minute) still counts the searches
 * that run. In memory: a node that restarts starts empty, and each node counts its own.
 */
@Component
class SearchSlots {
    private val node = Semaphore(NODE)
    private val perPerson = ConcurrentHashMap<String, Int>()

    /** A slot for [person] (`<tenant>:<user>`), given back by closing it; throws [BookSearchBusyException] when none is free. */
    fun take(person: String): AutoCloseable {
        var taken = false
        perPerson.compute(person) { _, held ->
            val now = held ?: 0
            if (now >= PER_PERSON) {
                held
            } else {
                taken = true
                now + 1
            }
        }
        if (!taken) throw BookSearchBusyException(node = false)
        if (!node.tryAcquire()) {
            release(person)
            throw BookSearchBusyException(node = true)
        }
        var open = true
        return AutoCloseable {
            if (open) {
                open = false
                node.release()
                release(person)
            }
        }
    }

    private fun release(person: String) {
        perPerson.computeIfPresent(person) { _, held -> (held - 1).takeIf { it > 0 } }
    }

    companion object {
        const val PER_PERSON = 2
        const val NODE = 8
        const val BUSY = "BUSY"

        /** When a node with every slot taken asks to come back. */
        const val RETRY_AFTER_SECONDS = 2L
    }
}
