package com.memo.app.look

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.memo.app.R

/** An icon that only repeats what the words beside it say. */
@Composable
fun Sign(
    @DrawableRes icon: Int,
    modifier: Modifier = Modifier,
    size: Dp = 21.dp,
    colour: Color = Look.colours.words,
) = Icon(painterResource(icon), contentDescription = null, modifier = modifier.size(size), tint = colour)

enum class ButtonKind { PRIMARY, APPROVE, WARN, DANGER, PLAIN }

/** The drawings' buttons: 50 dp high, fully rounded as Android's own are. */
@Composable
fun BigButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    kind: ButtonKind = ButtonKind.PLAIN,
    @DrawableRes icon: Int? = null,
    enabled: Boolean = true,
    busy: Boolean = false,
) {
    val c = Look.colours
    val (ground, words, line) =
        when (kind) {
            ButtonKind.PRIMARY -> Triple(c.primary, c.onPrimary, null)
            ButtonKind.APPROVE -> Triple(c.approve, Color.White, null)
            ButtonKind.WARN -> Triple(c.warn.ground, c.warn.words, c.warn.line)
            ButtonKind.DANGER -> Triple(c.ground, c.danger.words, c.danger.line)
            ButtonKind.PLAIN -> Triple(c.ground, c.words, c.buttonLine)
        }
    Button(
        onClick = { if (!busy) onClick() },
        modifier = modifier.heightIn(min = 50.dp),
        enabled = enabled,
        colors = ButtonDefaults.buttonColors(containerColor = ground, contentColor = words),
        border = line?.let { BorderStroke(1.dp, it) },
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
    ) {
        if (busy) {
            val loading = stringResource(R.string.loading)
            CircularProgressIndicator(
                Modifier.size(18.dp).semantics { contentDescription = loading },
                color = words,
                strokeWidth = 2.dp,
            )
            Spacer(Modifier.width(8.dp))
        } else if (icon != null) {
            Sign(icon, size = 18.dp, colour = words)
            Spacer(Modifier.width(8.dp))
        }
        Text(label, style = Look.button, textAlign = TextAlign.Center)
    }
}

@Composable
fun Badge(
    label: String,
    tone: Tone,
    modifier: Modifier = Modifier,
    @DrawableRes icon: Int? = null,
) {
    Row(
        modifier
            .background(tone.ground, RoundedCornerShape(6.dp))
            .border(1.dp, tone.line, RoundedCornerShape(6.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Sign(icon, size = 13.dp, colour = tone.words)
        Text(label, style = Look.badge, color = tone.words)
    }
}

/** A message in the page: what happened, and what it means for the person. */
@Composable
fun Note(
    text: AnnotatedString,
    @DrawableRes icon: Int,
    modifier: Modifier = Modifier,
    tone: Tone = Look.colours.neutral,
) {
    Row(
        modifier
            .fillMaxWidth()
            .background(tone.ground, RoundedCornerShape(10.dp))
            .border(1.dp, tone.line, RoundedCornerShape(10.dp))
            .padding(horizontal = 13.dp, vertical = 11.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Sign(icon, Modifier.padding(top = 1.dp), 18.dp, tone.words)
        Text(text, style = Look.small, color = tone.words)
    }
}

/** "**No connection.** Memos you opened ..." */
fun strong(
    first: String,
    rest: String,
): AnnotatedString =
    buildAnnotatedString {
        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(first) }
        append(" ")
        append(rest)
    }

/** The bordered box of lines a memo's page is made of. */
@Composable
fun Boxed(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) = Column(
    modifier
        .fillMaxWidth()
        .clip(RoundedCornerShape(12.dp))
        .border(1.dp, Look.colours.line, RoundedCornerShape(12.dp)),
    content = content,
)

@Composable
fun Line() = HorizontalDivider(color = Look.colours.line)

@Composable
fun BoxLine(
    title: String,
    @DrawableRes icon: Int?,
    modifier: Modifier = Modifier,
    detail: String? = null,
    colour: Color = Look.colours.words,
    onClick: (() -> Unit)? = null,
    end: @Composable RowScope.() -> Unit = {
        if (onClick != null) Sign(R.drawable.ic_chevron_right, size = 18.dp)
    },
) {
    Row(
        modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .heightIn(min = 56.dp)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Sign(icon, colour = colour)
        Column(Modifier.weight(1f)) {
            Text(title, style = Look.text.copy(fontWeight = FontWeight.Medium), color = colour)
            if (detail != null) Text(detail, style = Look.small, color = Look.colours.quiet)
        }
        end()
    }
}

/** A field with its name above it, as the drawings have it. The name is read out with the field. */
@Composable
fun Field(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    hint: String = "",
    problem: String? = null,
    lines: Int = 1,
    enabled: Boolean = true,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
    onKeyboard: KeyboardActions = KeyboardActions.Default,
) {
    val c = Look.colours
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = Look.label, color = c.words)
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            modifier =
                Modifier.fillMaxWidth().semantics {
                    contentDescription = label
                    if (problem != null) error(problem)
                },
            enabled = enabled,
            textStyle = Look.text,
            placeholder = { Text(hint, style = Look.text) },
            isError = problem != null,
            keyboardOptions = keyboard,
            keyboardActions = onKeyboard,
            singleLine = lines == 1,
            minLines = lines,
            maxLines = if (lines == 1) 1 else 8,
            shape = RoundedCornerShape(10.dp),
            colors =
                OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = c.info.words,
                    unfocusedPlaceholderColor = c.quiet,
                    focusedPlaceholderColor = c.quiet,
                ),
        )
        if (problem != null) Text(problem, style = Look.small, color = c.danger.words)
    }
}

/** A page that says one thing: an icon, a sentence, what to do next. */
@Composable
fun Saying(
    @DrawableRes icon: Int,
    title: String,
    text: String,
    modifier: Modifier = Modifier,
    colour: Color = Look.colours.words,
    actions: @Composable ColumnScope.() -> Unit = {},
) {
    Column(modifier.fillMaxSize()) {
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 30.dp, vertical = 40.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Sign(icon, size = 54.dp, colour = colour)
            Heading(title, textAlign = TextAlign.Center)
            Text(text, style = Look.text, color = Look.colours.quiet, textAlign = TextAlign.Center)
        }
        Column(
            Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            content = actions,
        )
    }
}

/** An empty or failed list: the same, smaller and in its place on the page. */
@Composable
fun EmptyPart(
    @DrawableRes icon: Int,
    title: String,
    text: String,
    modifier: Modifier = Modifier,
    colour: Color = Look.colours.quiet,
    action: @Composable () -> Unit = {},
) = Column(
    modifier.fillMaxWidth().padding(horizontal = 34.dp, vertical = 52.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
) {
    Sign(icon, size = 46.dp, colour = colour)
    Heading(title, textAlign = TextAlign.Center)
    Text(text, style = Look.text, color = Look.colours.quiet, textAlign = TextAlign.Center)
    action()
}

@Composable
fun Heading(
    text: String,
    modifier: Modifier = Modifier,
    textAlign: TextAlign = TextAlign.Start,
) = Text(text, modifier.semantics { heading() }, style = Look.heading, color = Look.colours.words, textAlign = textAlign)

@Composable
fun Bar(
    title: String,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
) = Row(
    modifier.fillMaxWidth().heightIn(min = 58.dp).padding(start = if (onBack == null) 16.dp else 4.dp, end = 4.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    if (onBack != null) IconAction(R.drawable.ic_arrow_left, stringResource(R.string.back), onBack)
    Text(title, Modifier.weight(1f).semantics { heading() }, style = Look.bar, color = Look.colours.words, maxLines = 2)
    actions()
}

@Composable
fun IconAction(
    @DrawableRes icon: Int,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) = IconButton(onClick, modifier) {
    Icon(painterResource(icon), contentDescription = label, tint = Look.colours.words, modifier = Modifier.size(24.dp))
}

@Composable
fun Waiting(modifier: Modifier = Modifier) {
    val loading = stringResource(R.string.loading)
    Column(
        modifier.fillMaxWidth().padding(60.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        CircularProgressIndicator(Modifier.semantics { contentDescription = loading }, color = Look.colours.quiet)
    }
}
