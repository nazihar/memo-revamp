package com.memo.app

import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import org.junit.Rule
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** What a person does on the app's pages, for the tests on a pretended phone and those on an emulator. */
abstract class OnScreen(
    private val patience: Duration = 10.seconds,
) {
    @get:Rule
    val screen = createEmptyComposeRule()

    /** What helps to understand a wait in vain, besides what is on the page. */
    protected open fun clue() = ""

    /** Waits, and says what was on the page when it was in vain. */
    protected fun wait(
        what: String,
        until: () -> Boolean,
    ) = try {
        screen.waitUntil(what, patience.inWholeMilliseconds) {
            // Lets the app's own work come through, also when the condition does not look at the page.
            screen.waitForIdle()
            until()
        }
    } catch (e: ComposeTimeoutException) {
        val shown = screen.onAllNodes(isRoot()).fetchSemanticsNodes().flatMap(::textsOf)
        throw AssertionError("Waited in vain for $what. On the page: $shown. ${clue()}", e)
    }

    private fun textsOf(node: SemanticsNode): List<String> =
        node.config
            .getOrNull(SemanticsProperties.Text)
            .orEmpty()
            .map { it.text } + node.children.flatMap(::textsOf)

    protected fun see(
        text: String,
        part: Boolean = false,
    ) = wait("“$text” on the page") {
        screen.onAllNodes(hasText(text, substring = part), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
    }

    protected fun gone(text: String) =
        wait("no “$text” on the page") {
            screen.onAllNodes(hasText(text)).fetchSemanticsNodes().isEmpty()
        }

    protected fun press(text: String) {
        see(text)
        // The last one is on top: a sheet's button over the page's.
        screen
            .onAllNodes(hasText(text))
            .onLast()
            .performScrollIfNeeded()
            .performClick()
    }

    protected fun seeIcon(label: String) =
        wait("“$label” on the page") { screen.onAllNodes(hasContentDescription(label)).fetchSemanticsNodes().isNotEmpty() }

    protected fun pressIcon(label: String) {
        seeIcon(label)
        screen.onAllNodes(hasContentDescription(label)).onFirst().performClick()
    }

    /** Into the field called [label]. */
    protected fun type(
        label: String,
        text: String,
    ) {
        val field = hasSetTextAction() and hasContentDescription(label)
        wait("the field “$label”") { screen.onAllNodes(field).fetchSemanticsNodes().isNotEmpty() }
        screen.onNode(field).performTextInput(text)
    }

    private fun SemanticsNodeInteraction.performScrollIfNeeded() =
        try {
            performScrollTo()
        } catch (_: AssertionError) {
            // Not in something that scrolls.
            this
        }
}
