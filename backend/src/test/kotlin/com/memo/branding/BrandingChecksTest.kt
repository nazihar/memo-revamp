package com.memo.branding

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.within
import org.junit.jupiter.api.Test

/** ADR-0072: a brand colour keeps 4.5:1 with its theme's button text and page, 3:1 with its card (as `BRAND_CHECKS`). */
class BrandingChecksTest {
    private fun misses(
        colour: String,
        checks: List<Pair<String, Double>>,
    ) = Branding.checks("colour", colour, checks).map { it.against to it.minimum }

    @Test
    fun `the checks are the redesign's tokens, the same as the web's`() {
        assertThat(Branding.LIGHT_CHECKS).containsExactly("#fafafa" to 4.5, "#ffffff" to 4.5, "#ffffff" to 3.0)
        assertThat(Branding.DARK_CHECKS).containsExactly("#09090b" to 4.5, "#09090b" to 4.5, "#121214" to 3.0)
    }

    @Test
    fun `the default examples pass in their themes`() {
        assertThat(misses("#1f4e8c", Branding.LIGHT_CHECKS)).isEmpty()
        assertThat(misses("#8db2ea", Branding.DARK_CHECKS)).isEmpty()
    }

    @Test
    fun `a light colour the old checks allowed is refused under the button text`() {
        // #767676 is 4.54:1 on white and 4.24:1 on the old #f6f7f9 page, but 4.35:1 on #fafafa.
        assertThat(Contrast.ratio("#767676", "#ffffff")).isGreaterThanOrEqualTo(4.5)
        val problems = Branding.checks("colourLight", "#767676", Branding.LIGHT_CHECKS)
        assertThat(problems).hasSize(1)
        assertThat(problems.single().against).isEqualTo("#fafafa")
        assertThat(problems.single().ratio).isCloseTo(4.35, within(0.01))
    }

    @Test
    fun `a light colour that fails everywhere reports each check, strictest first`() {
        assertThat(misses("#5b9bd5", Branding.LIGHT_CHECKS)).containsExactly("#fafafa" to 4.5, "#ffffff" to 4.5, "#ffffff" to 3.0)
    }

    @Test
    fun `a dark colour below 4_5 to 1 on the dark page is reported once`() {
        // 4.38:1 on #09090b (the button text and the page), 4.12:1 on the #121214 card.
        assertThat(misses("#767676", Branding.DARK_CHECKS)).containsExactly("#09090b" to 4.5)
    }
}
