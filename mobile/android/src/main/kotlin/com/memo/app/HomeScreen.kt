package com.memo.app

import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.memo.app.connect.UpdateScreen
import com.memo.app.decide.DecideActions
import com.memo.app.decide.DecideModel
import com.memo.app.decide.DecidePage
import com.memo.app.decide.DecideSheet
import com.memo.app.decide.DoneScreen
import com.memo.app.decide.onPage
import com.memo.app.document.DocumentModel
import com.memo.app.document.DocumentPages
import com.memo.app.document.PageNumber
import com.memo.app.look.Bar
import com.memo.app.look.EmptyPart
import com.memo.app.look.Line
import com.memo.app.look.Look
import com.memo.app.memos.ActionBar
import com.memo.app.memos.AttachmentList
import com.memo.app.memos.ListsModel
import com.memo.app.memos.ListsScreen
import com.memo.app.memos.MemoActions
import com.memo.app.memos.MemoModel
import com.memo.app.memos.MemoOrWhy
import com.memo.app.memos.MemoScreen
import com.memo.app.memos.MemoState
import com.memo.app.memos.NoteSheet
import com.memo.app.memos.SearchModel
import com.memo.app.memos.SearchScreen
import com.memo.app.memos.TabletMemo
import com.memo.app.memos.documentRoute
import com.memo.app.notifications.NotificationsModel
import com.memo.app.notifications.NotificationsScreen
import com.memo.app.notifications.PhoneNotifications
import com.memo.app.you.YouModel
import com.memo.app.you.YouScreen
import com.memo.core.MemoCore
import com.memo.core.memos.MemoPage

/** From this width the memo opens beside the list (board 5). */
private val TWO_PANES = 840.dp
private val LIST_PANE = 360.dp

/** The signed-in person's models, each made when it is first needed. */
class HomeModels(
    val home: HomeModel,
    val lists: ListsModel,
    val search: SearchModel,
    val memo: MemoModel,
    val decide: DecideModel,
    val document: DocumentModel,
    val notifications: NotificationsModel,
    val you: YouModel,
)

@Composable
private fun homeModels(
    core: MemoCore,
    phoneNotifications: PhoneNotifications,
    person: PersonModels,
): HomeModels {
    val application = LocalContext.current.applicationContext as Application
    val lists = viewModel(person) { ListsModel(core) }
    val memo = viewModel(person) { MemoModel(core) }
    return HomeModels(
        home = viewModel(person) { HomeModel(core, phoneNotifications) },
        lists = lists,
        search = viewModel(person) { SearchModel(core) },
        memo = memo,
        decide = viewModel(person) { DecideModel(core, memo, lists::refresh) },
        document = viewModel(person) { DocumentModel(core, application) },
        notifications = viewModel(person) { NotificationsModel(core) },
        you = viewModel(person) { YouModel(core, phoneNotifications) },
    )
}

/** The three tabs and the pages opened from them; on a tablet both at once. */
@Composable
fun HomeScreen(
    core: MemoCore,
    phoneNotifications: PhoneNotifications,
    person: PersonModels,
    navigator: Navigator,
    phone: PhoneActions,
) {
    val models = homeModels(core, phoneNotifications, person)
    val home by models.home.state.collectAsStateWithLifecycle()
    val signIn by core.connection.state.collectAsStateWithLifecycle()
    val origin = signIn.server?.origin.orEmpty()
    val web: (String) -> Unit = { phone.openWeb(origin + it) }
    LifecycleStartEffect(models.home) {
        models.home.cameBack()
        models.lists.refresh()
        onStopOrDispose {}
    }
    if (home.updateNeeded) return Framed { UpdateScreen(phone.openStore) }
    Opening(models, navigator)
    BackHandler(navigator.top != null) { goBack(models, navigator) }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (maxWidth < TWO_PANES) {
            Framed {
                if (navigator.top == null || navigator.top == Route.Search) {
                    TabPages(models, navigator, core, home.savedDays, phone, web, narrow = false)
                } else {
                    MemoPages(models, navigator, web, tablet = false)
                }
            }
        } else {
            Framed {
                Row {
                    Box(Modifier.width(LIST_PANE).fillMaxHeight()) {
                        TabPages(models, navigator, core, home.savedDays, phone, web, narrow = true)
                    }
                    VerticalDivider(color = Look.colours.line)
                    Box(Modifier.weight(1f).fillMaxHeight()) { MemoPages(models, navigator, web, tablet = true) }
                }
            }
        }
    }
}

/** Reads the memo and the file whose page came on top, and closes what was left. */
@Composable
private fun Opening(
    models: HomeModels,
    navigator: Navigator,
) {
    val memoId = navigator.memoId
    LifecycleStartEffect(memoId) {
        if (memoId != null) models.memo.open(memoId)
        onStopOrDispose {}
    }
    LaunchedEffect(memoId) {
        if (models.decide.draft.value
                ?.memo
                ?.id != memoId
        ) {
            models.decide.close()
        }
        if (models.decide.done.value
                ?.memo
                ?.id != memoId
        ) {
            models.decide.leaveDone()
        }
        if (memoId == null) models.document.close()
    }
}

private fun goBack(
    models: HomeModels,
    navigator: Navigator,
) {
    val draft = models.decide.draft.value
    when {
        draft?.busy == true -> {}

        draft != null -> {
            models.decide.close()
        }

        models.decide.done.value != null -> {
            navigator.closeMemo()
        }

        else -> {
            navigator.back()
        }
    }
}

/** A tab with the bar below it, or searching. */
@Composable
private fun TabPages(
    models: HomeModels,
    navigator: Navigator,
    core: MemoCore,
    savedDays: Int,
    phone: PhoneActions,
    web: (String) -> Unit,
    narrow: Boolean,
) = Column(Modifier.fillMaxSize()) {
    val signIn by core.connection.state.collectAsStateWithLifecycle()
    val waiting by models.lists.waiting.collectAsStateWithLifecycle()
    val selected = navigator.memoId.takeIf { narrow }
    Box(Modifier.weight(1f)) {
        when {
            navigator.searching -> {
                SearchScreen(models.search, { navigator.show(Tab.MEMOS) }, navigator::openMemo, selected)
            }

            navigator.tab == Tab.MEMOS -> {
                ListsScreen(models.lists, savedDays, { startSearch(models, navigator) }, navigator::openMemo, selected, narrow)
            }

            navigator.tab == Tab.NOTIFICATIONS -> {
                NotificationsScreen(models.notifications) { item ->
                    val memoId = item.memoId
                    if (memoId != null) navigator.openMemo(memoId) else item.link?.let(web)
                }
            }

            else -> {
                YouScreen(models.you, signIn.server, phone) { web("/") }
            }
        }
    }
    if (!navigator.searching) Tabs(navigator, waiting.value?.total ?: 0)
}

private fun startSearch(
    models: HomeModels,
    navigator: Navigator,
) {
    models.search.type("")
    navigator.closeMemo()
    navigator.open(Route.Search)
}

@Composable
private fun Tabs(
    navigator: Navigator,
    waiting: Int,
) = Column {
    val c = Look.colours
    Line()
    NavigationBar(containerColor = c.raised, windowInsets = WindowInsets(0)) {
        Tab.entries.forEach { tab ->
            val (icon, label) =
                when (tab) {
                    Tab.MEMOS -> R.drawable.ic_inbox to R.string.tab_memos
                    Tab.NOTIFICATIONS -> R.drawable.ic_bell to R.string.tab_notifications
                    Tab.YOU -> R.drawable.ic_user to R.string.tab_you
                }
            NavigationBarItem(
                selected = tab == navigator.tab,
                onClick = { navigator.show(tab) },
                icon = {
                    BadgedBox({
                        if (tab == Tab.MEMOS &&
                            waiting > 0
                        ) {
                            Badge(containerColor = c.count, contentColor = Color.White) { Text("$waiting") }
                        }
                    }) {
                        Icon(painterResource(icon), contentDescription = null)
                    }
                },
                label = { Text(stringResource(label), maxLines = 1) },
                colors =
                    NavigationBarItemDefaults.colors(
                        selectedIconColor = c.words,
                        selectedTextColor = c.words,
                        indicatorColor = c.buttonLine.copy(alpha = 0.55f),
                        unselectedIconColor = c.quiet,
                        unselectedTextColor = c.quiet,
                    ),
            )
        }
    }
}

/** The open memo's pages, with a decision over them or in their place. */
@Composable
private fun MemoPages(
    models: HomeModels,
    navigator: Navigator,
    web: (String) -> Unit,
    tablet: Boolean,
) {
    val memoId = navigator.memoId
    val state by models.memo.state.collectAsStateWithLifecycle()
    val draft by models.decide.draft.collectAsStateWithLifecycle()
    val done by models.decide.done.collectAsStateWithLifecycle()
    if (memoId == null) {
        return EmptyPart(R.drawable.ic_file_text, stringResource(R.string.choose_memo), stringResource(R.string.choose_memo_text))
    }
    // The model still holds the memo before this one for a moment.
    val shown = if (state.memoId == memoId) state else MemoState(memoId)
    val actions = memoActions(models, navigator, shown, web)
    val deciding = decideActions(models.decide, web)
    val finished = done?.takeIf { it.memo.id == memoId }
    val writing = draft?.takeIf { it.memo.id == memoId }
    when {
        finished != null -> DoneScreen(finished, navigator::closeMemo, navigator::openMemo)
        writing?.onPage == true -> DecidePage(writing, deciding)
        else -> MemoPart(models, navigator, shown, actions, tablet)
    }
    if (writing != null && !writing.onPage) DecideSheet(writing, deciding)
}

private fun memoActions(
    models: HomeModels,
    navigator: Navigator,
    state: MemoState,
    web: (String) -> Unit,
) = MemoActions(
    open = navigator::open,
    decide = { kind -> state.page?.memo?.let { models.decide.start(it, kind) } },
    again = { decision -> state.page?.memo?.let { models.decide.again(it, decision) } },
    claim = models.memo::claim,
    reload = models.memo::reload,
    web = { web("/memos/${state.memoId}") },
)

private fun decideActions(
    model: DecideModel,
    web: (String) -> Unit,
) = DecideActions(
    write = model.writing::remark,
    choose = model.writing::step,
    look = model.people::look,
    add = model.people::add,
    remove = model.people::remove,
    send = model::send,
    type = model.writing::code,
    sendWithCode = model::sendWithCode,
    close = model::close,
    webSignature = { web("/me/security") },
)

@Composable
private fun MemoPart(
    models: HomeModels,
    navigator: Navigator,
    state: MemoState,
    actions: MemoActions,
    tablet: Boolean,
) {
    val back: () -> Unit = { goBack(models, navigator) }
    when (val top = navigator.top) {
        is Route.File -> {
            FilePage(models.document, top, state, actions, back)
        }

        else -> {
            if (tablet) {
                TabletMemo(state, actions, models.document, startsAt = top)
            } else {
                when (top) {
                    is Route.Attachments -> {
                        Part(R.string.memo_attachments, state, actions, back) { AttachmentList(it, actions.open) }
                    }

                    is Route.Sheet -> {
                        Part(R.string.memo_notes, state, actions, back) { NoteSheet(it) }
                    }

                    else -> {
                        MemoScreen(state, actions, back)
                    }
                }
            }
        }
    }
}

@Composable
private fun Part(
    title: Int,
    state: MemoState,
    actions: MemoActions,
    onBack: () -> Unit,
    content: @Composable (MemoPage) -> Unit,
) = Column(Modifier.fillMaxSize()) {
    Bar(stringResource(title), onBack = onBack)
    MemoOrWhy(state, actions, Modifier.weight(1f), content)
}

/** The document, an attachment or the final record. The memo can be decided from its document too (board 3). */
@Composable
private fun FilePage(
    model: DocumentModel,
    file: Route.File,
    state: MemoState,
    actions: MemoActions,
    onBack: () -> Unit,
) = key(file) {
    val pages by model.pages.collectAsStateWithLifecycle()
    val list = rememberLazyListState()
    LaunchedEffect(file) { model.open(file) }
    Column(Modifier.fillMaxSize()) {
        Bar(file.title.ifEmpty { stringResource(R.string.document) }, onBack = onBack) { PageNumber(pages, list) }
        DocumentPages(pages, list, model::again, actions.web, Modifier.weight(1f))
        val memo = state.page?.memo
        if (memo != null && state.fresh && file == documentRoute(memo)) ActionBar(memo, state.sending, actions)
    }
}
