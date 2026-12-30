package com.memo.app.look

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** "FR" for Farhana Rahman, as on the web. */
internal fun initialsOf(name: String): String {
    val parts = name.split(' ').filter { it.isNotBlank() }
    return listOfNotNull(parts.firstOrNull(), parts.lastOrNull().takeIf { parts.size > 1 })
        .joinToString("") { String(Character.toChars(it.codePointAt(0))) }
        .uppercase()
}

@Composable
fun Initials(
    name: String,
    size: Dp = 36.dp,
) = Box(
    Modifier.size(size).background(Look.colours.line, CircleShape).clearAndSetSemantics {},
    contentAlignment = Alignment.Center,
) {
    Text(
        initialsOf(name),
        fontSize = if (size > 40.dp) 17.sp else 13.sp,
        fontWeight = FontWeight.SemiBold,
        color = Look.colours.words,
        maxLines = 1,
    )
}

@Composable
fun PersonLine(
    name: String,
    position: String?,
    modifier: Modifier = Modifier,
    end: @Composable RowScope.() -> Unit = {},
) = Row(
    modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 10.dp),
    horizontalArrangement = Arrangement.spacedBy(12.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    Initials(name)
    Column(Modifier.weight(1f)) {
        Text(name, style = Look.text.copy(fontWeight = FontWeight.Medium), color = Look.colours.words)
        if (position != null) Text(position, style = Look.small, color = Look.colours.quiet)
    }
    end()
}
