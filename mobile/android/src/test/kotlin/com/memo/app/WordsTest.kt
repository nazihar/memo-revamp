package com.memo.app

import android.content.res.Resources
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(AndroidJUnit4::class)
@Config(application = TestApp::class)
class WordsTest {
    private val resources: Resources = ApplicationProvider.getApplicationContext<TestApp>().resources
    private val texts = R.string::class.java.fields.associate { it.name to resources.getString(it.getInt(null)) }

    @Test
    @Config(qualifiers = "sw800dp")
    fun `a tablet is not called a phone`() = assertEquals(emptyList(), own().filterValues { "phone" in it }.values.toList())

    @Test
    @Config(qualifiers = "sw360dp")
    fun `a phone is not called a tablet`() = assertEquals(emptyList(), own().filterValues { "tablet" in it }.values.toList())

    @Test
    fun `no button ends in dots`() {
        val buttons = own().filterKeys { it.startsWith("act_") || it.startsWith("action_") }
        assertTrue(buttons.isNotEmpty() && buttons.values.none { it.endsWith("…") })
    }

    /** The app's own words, without those that come with the libraries. */
    private fun own() = texts.filterKeys { !it.startsWith("abc_") && !it.startsWith("m3c_") && !it.startsWith("androidx_") }
}
