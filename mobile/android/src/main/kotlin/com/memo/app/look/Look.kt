package com.memo.app.look

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** One meaning's colours: its words, the ground behind them and the line around it. */
@Immutable
class Tone(
    val words: Color,
    val ground: Color,
    val line: Color,
)

/** The web's colours by meaning (web/src/styles/tokens.css): green approves, amber warns, red is overdue. */
@Immutable
class Colours(
    val dark: Boolean,
    val ground: Color,
    val raised: Color,
    val words: Color,
    val quiet: Color,
    val line: Color,
    val buttonLine: Color,
    val fieldLine: Color,
    val primary: Color,
    val onPrimary: Color,
    val ok: Tone,
    val warn: Tone,
    val danger: Tone,
    val info: Tone,
    val neutral: Tone,
) {
    val approve = Color(0xFF15803D)
    val count = Color(0xFFB91C1C)
    val tick = if (dark) ok.words else approve
}

internal val LightColours =
    Colours(
        dark = false,
        ground = Color(0xFFFFFFFF),
        raised = Color(0xFFF7F7F7),
        words = Color(0xFF0A0A0A),
        quiet = Color(0xFF5C5C5C),
        line = Color(0xFFE5E5E5),
        buttonLine = Color(0xFFC4C4C4),
        fieldLine = Color(0xFF8A8A8A),
        primary = Color(0xFF171717),
        onPrimary = Color(0xFFFAFAFA),
        ok = Tone(Color(0xFF166534), Color(0xFFF0FDF4), Color(0xFFBBF7D0)),
        warn = Tone(Color(0xFF92400E), Color(0xFFFFFBEB), Color(0xFFFCD34D)),
        danger = Tone(Color(0xFFB91C1C), Color(0xFFFEF2F2), Color(0xFFFECACA)),
        info = Tone(Color(0xFF1D4ED8), Color(0xFFEFF6FF), Color(0xFFBFDBFE)),
        neutral = Tone(Color(0xFF333333), Color(0xFFF3F3F3), Color(0xFFDCDCDC)),
    )

internal val DarkColours =
    Colours(
        dark = true,
        ground = Color(0xFF09090B),
        raised = Color(0xFF121214),
        words = Color(0xFFFAFAFA),
        quiet = Color(0xFFA1A1AA),
        line = Color(0xFF27272A),
        buttonLine = Color(0xFF52525B),
        fieldLine = Color(0xFF71717A),
        primary = Color(0xFFFAFAFA),
        onPrimary = Color(0xFF09090B),
        ok = Tone(Color(0xFF4ADE80), Color(0xFF112319), Color(0xFF1C492E)),
        warn = Tone(Color(0xFFFBBF24), Color(0xFF261F0E), Color(0xFF524012)),
        danger = Tone(Color(0xFFF87171), Color(0xFF261517), Color(0xFF51282A)),
        info = Tone(Color(0xFF60A5FA), Color(0xFF151F2C), Color(0xFF1E3A5F)),
        neutral = Tone(Color(0xFFF4F4F5), Color(0xFF232327), Color(0xFF3F3F46)),
    )

private val LocalColours = staticCompositionLocalOf { LightColours }

object Look {
    val colours: Colours
        @Composable get() = LocalColours.current

    val bar = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.Medium)
    val heading = TextStyle(fontSize = 23.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold)
    val title = TextStyle(fontSize = 16.5.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold)
    val text = TextStyle(fontSize = 15.5.sp, lineHeight = 22.sp)
    val small = TextStyle(fontSize = 14.sp, lineHeight = 19.sp)
    val label = TextStyle(fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.Medium)
    val button = TextStyle(fontSize = 16.5.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium)
    val badge = TextStyle(fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.Medium)
}

@Composable
fun MemoTheme(
    dark: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val colours = if (dark) DarkColours else LightColours
    val scheme = if (dark) darkColorScheme() else lightColorScheme()
    MaterialTheme(
        colorScheme =
            scheme.copy(
                primary = colours.primary,
                onPrimary = colours.onPrimary,
                background = colours.ground,
                onBackground = colours.words,
                surface = colours.ground,
                onSurface = colours.words,
                onSurfaceVariant = colours.quiet,
                surfaceContainer = colours.raised,
                surfaceContainerLow = colours.ground,
                secondaryContainer = colours.line,
                onSecondaryContainer = colours.words,
                outline = colours.fieldLine,
                outlineVariant = colours.line,
                error = colours.danger.words,
            ),
        typography = Typography(bodyLarge = Look.text, bodyMedium = Look.text, labelLarge = Look.button, titleLarge = Look.bar),
    ) {
        CompositionLocalProvider(LocalColours provides colours, content = content)
    }
}
