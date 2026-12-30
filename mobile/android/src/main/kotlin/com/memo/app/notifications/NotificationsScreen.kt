package com.memo.app.notifications

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.memo.app.R
import com.memo.app.look.Bar
import com.memo.app.look.EmptyPart
import com.memo.app.look.IconAction
import com.memo.app.look.Line
import com.memo.app.look.Look
import com.memo.app.look.Waiting
import com.memo.app.look.Words
import com.memo.app.look.rememberWords
import com.memo.app.memos.GroupTitle
import com.memo.app.memos.ListFailed
import com.memo.core.notifications.AppNotification

private const val WEEK = 7

private enum class DayGroup(
    val title: Int,
) {
    TODAY(R.string.today),
    YESTERDAY(R.string.yesterday),
    THIS_WEEK(R.string.earlier_this_week),
    OLDER(R.string.older),
}

private fun groupOf(
    item: AppNotification,
    words: Words,
) = when {
    words.daysAgo(item.createdAt) <= 0 -> DayGroup.TODAY
    words.daysAgo(item.createdAt) == 1 -> DayGroup.YESTERDAY
    words.daysAgo(item.createdAt) < WEEK -> DayGroup.THIS_WEEK
    else -> DayGroup.OLDER
}

/** The same list as the web's Notifications page (board 9). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsScreen(
    model: NotificationsModel,
    onOpen: (AppNotification) -> Unit,
) {
    val list by model.state.collectAsStateWithLifecycle()
    val words = rememberWords()
    val context = LocalContext.current
    val sentences = remember(context) { Sentences(context, words) }
    LaunchedEffect(model) { model.refresh() }
    val page = list.value
    Column(Modifier.fillMaxSize()) {
        Bar(stringResource(R.string.tab_notifications)) {
            if (page?.items?.any { !it.read } == true) {
                IconAction(R.drawable.ic_check, stringResource(R.string.mark_all_read), model::readAll)
            }
        }
        PullToRefreshBox(list.loading && page != null, { model.refresh() }, Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize()) {
                when {
                    list.first -> {
                        item { Waiting() }
                    }

                    page == null -> {
                        item { ListFailed { model.refresh() } }
                    }

                    page.items.isEmpty() -> {
                        item {
                            EmptyPart(
                                R.drawable.ic_bell,
                                stringResource(R.string.no_notifications),
                                stringResource(R.string.no_notifications_text),
                            )
                        }
                    }

                    else -> {
                        page.items.groupBy { groupOf(it, words) }.forEach { (group, items) ->
                            item(key = group.name) { GroupTitle(stringResource(group.title)) }
                            items(items, key = { it.id }) { item ->
                                NotificationLine(item, sentences, timeOf(item, group, words)) {
                                    model.read(item)
                                    onOpen(item)
                                }
                            }
                        }
                    }
                }
                val next = page?.nextCursor
                if (next != null && list.problem == null) {
                    item(key = "more") {
                        LaunchedEffect(next, list.loading) { model.more() }
                        Waiting()
                    }
                }
            }
        }
    }
}

private fun timeOf(
    item: AppNotification,
    group: DayGroup,
    words: Words,
) = when (group) {
    DayGroup.TODAY, DayGroup.YESTERDAY -> words.time(item.createdAt)
    DayGroup.THIS_WEEK -> words.weekday(item.createdAt)
    DayGroup.OLDER -> words.moment(item.createdAt)
}

@Composable
private fun NotificationLine(
    item: AppNotification,
    sentences: Sentences,
    time: String,
    onOpen: () -> Unit,
) {
    val c = Look.colours
    val unread = stringResource(R.string.unread)
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onOpen)
            .semantics { if (!item.read) stateDescription = unread }
            .padding(horizontal = 20.dp, vertical = 13.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        val dot =
            when {
                item.read -> Color.Transparent
                item.urgent -> c.count
                else -> c.info.words
            }
        Box(Modifier.padding(top = 6.dp).size(9.dp).background(dot, CircleShape))
        Column(Modifier.weight(1f)) {
            val weight = if (item.read) FontWeight.Normal else FontWeight.SemiBold
            Text(sentences.title(item), style = Look.text.copy(fontWeight = weight), color = c.words)
            Text(listOfNotNull(sentences.context(item), time).joinToString(" · "), style = Look.small, color = c.quiet)
        }
    }
    Line()
}
