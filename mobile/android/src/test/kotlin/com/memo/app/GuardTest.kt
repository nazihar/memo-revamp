package com.memo.app

import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.performClick
import androidx.core.view.children
import org.junit.Test
import org.robolectric.annotation.Config

/** What keeps a memo from other apps on the same phone. */
class GuardTest : PhoneTest() {
    @Test
    fun `screenshots wait for the organisation's yes, and stop with its no`() {
        see("Continue")
        assert(secret())
        home()
        wait("screenshots to be allowed") { !secret() }
        server.on("GET /api/v1/app/device", Board.device(on = false, screenshots = false))
        restart()
        see("Term loan, Delta Textiles")
        assert(secret())
    }

    @Test
    @Config(sdk = [32])
    fun `where the list of open apps cannot be asked to hide a memo, screenshots stay off`() {
        home()
        assert(secret())
    }

    @Test
    fun `the keyboard learns nothing from what is typed`() {
        see("Continue")
        screen.onNode(hasSetTextAction()).performClick()
        val typing = EditorInfo()
        wait("the keyboard") { connect(typing) }
        assert(typing.imeOptions and EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING != 0)
        assert(typing.inputType and InputType.TYPE_MASK_CLASS == InputType.TYPE_CLASS_TEXT)
    }

    private fun connect(info: EditorInfo): Boolean {
        var connected = false
        scenario.onActivity {
            connected =
                it.window.decorView
                    .views()
                    .any { view -> view.onCreateInputConnection(info) != null }
        }
        return connected
    }

    private fun View.views(): List<View> {
        val inside = (this as? ViewGroup)?.children.orEmpty().flatMap { it.views() }
        return listOf(this) + inside
    }

    private fun secret(): Boolean {
        var flags = 0
        scenario.onActivity { flags = it.window.attributes.flags }
        return flags and WindowManager.LayoutParams.FLAG_SECURE != 0
    }
}
