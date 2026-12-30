package com.memo.app.document

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.memo.app.R
import com.memo.app.look.BigButton
import com.memo.app.look.EmptyPart
import com.memo.app.look.Loaded
import com.memo.app.look.Look
import com.memo.app.look.Waiting
import com.memo.app.look.rememberWords
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.milliseconds

private const val CLOSEST = 5f
private const val CLOSER = 2.5f

/** The fingers rest this long before pages are drawn again at the new size. */
private val SETTLED = 150.milliseconds

/** A document's pages one under the other, or why they are not there (boards 3 and 13). */
@Composable
fun DocumentPages(
    pages: Loaded<Pages>,
    list: LazyListState,
    onAgain: () -> Unit,
    onWeb: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shown = pages.value
    val problem = pages.problem
    when {
        shown != null -> PageList(shown, list, modifier)
        problem != null -> WhyNot(problem, onAgain, onWeb, modifier)
        else -> Waiting(modifier)
    }
}

@Composable
private fun WhyNot(
    problem: AppException,
    onAgain: () -> Unit,
    onWeb: () -> Unit,
    modifier: Modifier,
) = when (problem.problem) {
    AppProblem.NOT_READY -> {
        EmptyPart(
            R.drawable.ic_file_clock,
            stringResource(R.string.document_preparing),
            stringResource(R.string.document_preparing_text),
            modifier,
        )
    }

    AppProblem.INVALID -> {
        EmptyPart(
            R.drawable.ic_file_text,
            stringResource(R.string.document_cannot),
            stringResource(R.string.document_cannot_text),
            modifier,
        ) {
            BigButton(stringResource(R.string.open_on_web), onWeb, Modifier.fillMaxWidth(), icon = R.drawable.ic_globe)
        }
    }

    AppProblem.OFFLINE -> {
        EmptyPart(
            R.drawable.ic_wifi_off,
            stringResource(R.string.document_offline),
            stringResource(R.string.document_offline_text),
            modifier,
        ) { BigButton(stringResource(R.string.try_again), onAgain, Modifier.fillMaxWidth()) }
    }

    else -> {
        EmptyPart(
            R.drawable.ic_file_text,
            stringResource(R.string.document_failed),
            rememberWords().problem(problem),
            modifier,
        ) { BigButton(stringResource(R.string.try_again), onAgain, Modifier.fillMaxWidth()) }
    }
}

/** Swipe through the pages; pinch or tap twice to look closer. */
@Composable
private fun PageList(
    pages: Pages,
    list: LazyListState,
    modifier: Modifier,
) = BoxWithConstraints(modifier.fillMaxSize().background(paper())) {
    val density = LocalDensity.current
    val rightToLeft = LocalLayoutDirection.current == LayoutDirection.Rtl
    val viewport = constraints.maxWidth
    var scale by rememberSaveable { mutableFloatStateOf(1f) }
    val across = rememberScrollState()
    val moving = rememberCoroutineScope()

    fun zoom(
        by: Float,
        at: Offset,
    ) {
        val next = (scale * by).coerceIn(1f, CLOSEST)
        val change = next / scale
        scale = next
        // What is under the fingers stays under them.
        val x = if (rightToLeft) viewport - at.x else at.x
        across.dispatchRawDelta((across.value + x) * (change - 1))
        moving.launch { list.scrollToItem(list.firstVisibleItemIndex, under(list.firstVisibleItemScrollOffset, at.y, change)) }
    }

    Box(
        Modifier
            .fillMaxSize()
            .pointerInput(pages) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    do {
                        val event = awaitPointerEvent(PointerEventPass.Initial)
                        if (event.changes.count { it.pressed } > 1) {
                            zoom(event.calculateZoom(), event.calculateCentroid())
                            event.changes.forEach { it.consume() }
                        }
                    } while (event.changes.any { it.pressed })
                }
            }.pointerInput(pages) { detectTapGestures(onDoubleTap = { zoom(if (scale > 1f) 1f / scale else CLOSER, it) }) }
            .horizontalScroll(across),
    ) {
        val width = with(density) { (viewport * scale).toDp() }
        LazyColumn(
            Modifier.width(width).fillMaxSize(),
            list,
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            items((0 until pages.count).toList(), key = { it }) { page ->
                PageView(pages, page, (viewport * scale).toInt())
            }
        }
    }
}

private fun under(
    offset: Int,
    y: Float,
    change: Float,
): Int = ((offset + y) * change - y).toInt().coerceAtLeast(0)

@Composable
private fun PageView(
    pages: Pages,
    page: Int,
    width: Int,
) {
    var drawn by remember(pages, page) { mutableStateOf<Bitmap?>(null) }
    var text by remember(pages, page) { mutableStateOf<String?>(null) }
    LaunchedEffect(pages, page, width) {
        if (drawn != null) delay(SETTLED)
        pages.draw(page, width)?.let { drawn = it }
    }
    LaunchedEffect(pages, page) { text = pages.text(page) }
    val name = stringResource(R.string.page_description, page + 1, pages.count)
    Box(
        Modifier
            .fillMaxWidth()
            .aspectRatio(1f / pages.ratio(page))
            .shadow(2.dp)
            .background(Color.White)
            .semantics { contentDescription = listOfNotNull(name, text).joinToString(". ") },
    ) {
        val bitmap = drawn ?: return@Box
        val picture = remember(bitmap) { bitmap.asImageBitmap() }
        Image(picture, contentDescription = null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
    }
}

/** The grey around the pages. The pages stay white in the dark too: they are the document. */
@Composable
private fun paper(): Color = if (Look.colours.dark) Look.colours.raised else Color(0xFFEDEDED)

/** "1 / 4": the page most of the screen shows. */
@Composable
fun PageNumber(
    pages: Loaded<Pages>,
    list: LazyListState,
) {
    val count = pages.value?.count ?: return
    val page by remember(list) {
        derivedStateOf {
            val seen = list.layoutInfo
            seen.visibleItemsInfo
                .maxByOrNull { minOf(it.offset + it.size, seen.viewportEndOffset) - maxOf(it.offset, seen.viewportStartOffset) }
                ?.index ?: 0
        }
    }
    Text(
        stringResource(R.string.page_of, page + 1, count),
        Modifier.padding(end = 12.dp),
        style = Look.small,
        color = Look.colours.quiet,
    )
}
