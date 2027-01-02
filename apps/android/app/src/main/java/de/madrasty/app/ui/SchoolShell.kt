package de.madrasty.app.ui

import androidx.compose.foundation.interaction.Interaction
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Badge
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailDefaults
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.MediumTopAppBar
import androidx.compose.material3.rememberTopAppBarState
import androidx.compose.foundation.layout.RowScope
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import kotlinx.coroutines.launch

enum class Persona { Admin, Teacher, Guardian }

data class SchoolPartition(val accountId: String, val sessionId: String, val persona: Persona)
data class ScopeOption(val id: String, val label: String, val detail: String? = null)

enum class SchoolTab(val label: Int, val icon: Int) {
    Home(R.string.nav_home, R.drawable.ic_home),
    Students(R.string.nav_students, R.drawable.ic_people),
    Attendance(R.string.nav_attendance, R.drawable.ic_attendance),
    Children(R.string.nav_children, R.drawable.ic_people),
    Messages(R.string.nav_messages, R.drawable.ic_messages),
    Calendar(R.string.comms_calendar, R.drawable.ic_calendar),
    More(R.string.nav_more, R.drawable.ic_more),
}

private fun tabsFor(persona: Persona): List<SchoolTab> {
    val second = when (persona) {
        Persona.Admin -> SchoolTab.Students
        Persona.Teacher -> SchoolTab.Attendance
        Persona.Guardian -> SchoolTab.Children
    }
    val primary = listOf(SchoolTab.Home, second, SchoolTab.Messages, SchoolTab.Calendar)
    return if (persona == Persona.Guardian) primary else primary + SchoolTab.More
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SchoolShell(
    actor: SchoolPartition,
    selected: SchoolTab,
    changeTab: (SchoolTab) -> Unit,
    selectedScope: ScopeOption? = null,
    choices: List<ScopeOption> = emptyList(),
    selectScope: (String) -> Unit = {},
    notificationAction: @Composable () -> Unit = {},
    mayManageStudents: Boolean = true,
    scrollContent: Boolean = true,
    unreadMessages: Int = 0,
    profileAction: (() -> Unit)? = null,
    settingsAction: (() -> Unit)? = null,
    roleAction: (() -> Unit)? = null,
    homeRefreshing: Boolean = false,
    refreshHome: (() -> Unit)? = null,
    reselectChildScroll: (SchoolTab) -> Unit = {},
    childrenRootScroll: ScrollState? = null,
    studentsRootScroll: ScrollState? = null,
    calendarRootScroll: ScrollState? = null,
    onChildrenRootReselected: () -> Unit = {},
    onCalendarReselected: () -> Boolean = { false },
    content: @Composable (SchoolTab) -> Unit,
) {
    key(actor.accountId, actor.sessionId, actor.persona) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
        val tabs = tabsFor(actor.persona).filter { it != SchoolTab.Students || mayManageStudents }
        val active = selected.takeIf { it in tabs } ?: SchoolTab.Home
        var pickerVisible by rememberSaveable { mutableStateOf(false) }
        var accountOpen by rememberSaveable { mutableStateOf(false) }
        val states = rememberSaveableStateHolder()
        val navigationScope = rememberCoroutineScope()
        var shellScroll by remember(active) { mutableStateOf<ScrollState?>(null) }
        val blockBack = LocalScreenMode.current?.blocksSystemBack == true
        // Leave nested editors to their own Back handlers; never eject a registered task into Home.
        BackHandler(enabled = !pickerVisible && (selected != SchoolTab.Home || blockBack)) {
            if (!blockBack) changeTab(SchoolTab.Home)
        }

        // Medium bars use the existing scroll owner; editor roots retain a compact bar.
        val showRootActions = LocalScreenMode.current?.showsNavigation != false
        val useRail = showRootActions && maxWidth >= 600.dp &&
            maxHeight >= (112 + tabs.size * 76).dp && LocalDensity.current.fontScale <= 1.5f
        val pickTab: (SchoolTab) -> Unit = { next ->
            if (next != active) changeTab(next)
            else if (active != SchoolTab.Calendar || !onCalendarReselected()) {
                if (active == SchoolTab.Children) onChildrenRootReselected()
                val current = shellScroll
                if (current != null) navigationScope.launch { current.scrollTo(0) }
                else reselectChildScroll(next)
            }
        }
        val outerPadding=when {
            maxWidth>=840.dp -> 32.dp
            maxWidth>=600.dp -> 24.dp
            else ->16.dp
        }
        val mediumEligible = showRootActions && active in setOf(SchoolTab.Home, SchoolTab.Students, SchoolTab.Messages, SchoolTab.More)
        val mediumRoot=mediumEligible&&LocalDensity.current.fontScale<=1f&&maxHeight>=240.dp&&maxWidth>=320.dp
        val scrollBehavior = key(active) { TopAppBarDefaults.exitUntilCollapsedScrollBehavior(rememberTopAppBarState()) }
        val headerActions: @Composable RowScope.() -> Unit = {
            if (showRootActions) {
                        notificationAction()
                        if (profileAction == null) {
                            InterfaceSettingsAction(settingsAction)
                        } else Box {
                            // Use the owning screen's explicit interface locale for
                            // both the header label and the separate popup window.
                            val profileLabel = stringResource(R.string.profile_title)
                            val profileDestinationLabel = stringResource(R.string.teacher_profile_title)
                            val settingsLabel = stringResource(R.string.app_settings)
                            val roleLabel = stringResource(R.string.nav_role_switch)
                            IconButton(onClick = { accountOpen = true }, modifier = Modifier.testTag("workspace-account-menu")) {
                                Icon(painterResource(R.drawable.ic_profile), profileLabel, Modifier.size(24.dp))
                            }
                            DropdownMenu(expanded = accountOpen, onDismissRequest = { accountOpen = false }) {
                                DropdownMenuItem(
                                    modifier = Modifier.heightIn(min=48.dp).testTag("workspace-profile-open"),
                                    text = { Text(profileDestinationLabel) },
                                    onClick = { accountOpen = false; profileAction() },
                                )
                                if (settingsAction != null) DropdownMenuItem(
                                    modifier = Modifier.heightIn(min=48.dp).testTag("workspace-settings-open"),
                                    text = { Text(settingsLabel) },
                                    onClick = { accountOpen = false; settingsAction() },
                                )
                                if (roleAction != null) DropdownMenuItem(
                                    modifier = Modifier.heightIn(min=48.dp).testTag("workspace-role-switch"),
                                    text = { Text(roleLabel) },
                                    onClick = { accountOpen = false; roleAction() },
                                )
                            }
                        }
            }
        }
        LaunchedEffect(showRootActions) { if (!showRootActions) accountOpen = false }
        val headerColors = TopAppBarDefaults.topAppBarColors(
            containerColor = MaterialTheme.colorScheme.background,
            scrolledContainerColor = MaterialTheme.colorScheme.background,
        )
        Scaffold(
            modifier = if (mediumRoot) Modifier.nestedScroll(scrollBehavior.nestedScrollConnection) else Modifier,
            contentWindowInsets = WindowInsets.safeDrawing,
            containerColor = MaterialTheme.colorScheme.background,
            topBar = {
                if (mediumRoot) {
                    // Material's MediumTopAppBar uses HeadlineSmall for the expanded title.
                    // Scope the remap to this bar: KPI HeadlineSmall remains unchanged elsewhere.
                    MaterialTheme(typography=MaterialTheme.typography.copy(headlineSmall=MaterialTheme.typography.headlineLarge)) {
                        MediumTopAppBar(
                            title = { Text(stringResource(active.label), Modifier.semantics{heading()}) },
                            navigationIcon = { Image(painterResource(R.drawable.school_seal), null, Modifier.padding(start=8.dp).size(32.dp)) },
                            actions = headerActions,
                            colors = headerColors,
                            scrollBehavior=scrollBehavior,
                        )
                    }
                } else if(mediumEligible) {
                    // Native medium slots are height-constrained. Keep one growing title
                    // at larger accessibility scales or in a constrained landscape window.
                    Row(Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top+WindowInsetsSides.Horizontal))
                        .heightIn(min=64.dp).padding(horizontal=16.dp,vertical=8.dp),
                        horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically) {
                        Text(stringResource(active.label),Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleLarge)
                        Row(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){headerActions()}
                    }
                } else {
                    TopAppBar(
                        colors = headerColors,
                        title = {
                            if(active==SchoolTab.Messages||active==SchoolTab.Calendar){
                                Text(stringResource(active.label),Modifier.semantics{heading()})
                            }else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Image(painterResource(R.drawable.school_seal), null, Modifier.size(36.dp))
                                Text(stringResource(R.string.app_name), Modifier.semantics { heading() }, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            }
                        },
                        actions = headerActions,
                    )
                }
            },
            bottomBar = {
                if (showRootActions && !useRail) SchoolNavigationBar(actor.persona, active, pickTab, unreadMessages, mayManageStudents)
            },
        ) { insets ->
            val body: @Composable () -> Unit = {
                states.SaveableStateProvider(active.name) {
                    val scroll=when{
                        active==SchoolTab.Children&&childrenRootScroll!=null -> childrenRootScroll
                        active==SchoolTab.Students&&studentsRootScroll!=null -> studentsRootScroll
                        active==SchoolTab.Calendar&&calendarRootScroll!=null -> calendarRootScroll
                        else -> rememberScrollState()
                    }
                    DisposableEffect(scroll, scrollContent) {
                        if (scrollContent) shellScroll = scroll
                        onDispose { if (shellScroll === scroll) shellScroll = null }
                    }
                    Column(Modifier.fillMaxSize().then(if(scrollContent)Modifier.verticalScroll(scroll) else Modifier).padding(outerPadding),
                        verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        if (choices.isNotEmpty()) {
                            FilledTonalButton(onClick = { pickerVisible = true }, modifier = Modifier.fillMaxWidth()) {
                                Text(stringResource(R.string.choose_scope))
                            }
                        }
                        selectedScope?.let { Text(isolate(it.label), style = MaterialTheme.typography.bodyMedium) }
                        content(active)
                    }
                }
            }
            val area = Modifier.fillMaxSize().padding(insets).consumeWindowInsets(insets).imePadding()
            Row(area) {
                if(useRail)SchoolTabRail(actor.persona,tabs,active,pickTab,unreadMessages)
                val pageArea=Modifier.weight(1f).fillMaxHeight()
                if (active == SchoolTab.Home && refreshHome != null && showRootActions) {
                    val pullRelease=remember{NativePullRelease()}
                    PullToRefreshBox(
                        isRefreshing=homeRefreshing,
                        onRefresh={if(pullRelease.claim()&&!homeRefreshing)refreshHome()},
                        modifier=pullRelease.observe(pageArea),
                    ){ body() }
                } else Box(pageArea) { body() }
            }
        }

        if (pickerVisible) {
            PolishScopeSheet(choices, selectedScope?.id, onDismiss = { pickerVisible = false }, onSelect = selectScope)
        }
        }
    }
}

/** Same authorized tab presentation for the existing nested browse frame.
 * The route owns its content, scroll and remaining safe insets. */
@Composable
internal fun SchoolBrowseFrame(
    persona:Persona,active:SchoolTab,changeTab:(SchoolTab)->Unit,unreadMessages:Int,
    mayManageStudents:Boolean,showNavigation:Boolean,body:@Composable ()->Unit,
){
    BoxWithConstraints(Modifier.fillMaxSize()){
        val tabs = tabsFor(persona).filter { it != SchoolTab.Students || mayManageStudents }
        val safe=WindowInsets.safeDrawing.asPaddingValues()
        val direction=LocalLayoutDirection.current
        val availableWidth=maxWidth-safe.calculateLeftPadding(direction)-safe.calculateRightPadding(direction)
        val availableHeight=maxHeight-safe.calculateTopPadding()-safe.calculateBottomPadding()
        val useRail = showNavigation && availableWidth >= 600.dp &&
            availableHeight >= (112 + tabs.size * 76).dp && LocalDensity.current.fontScale <= 1.5f
        Scaffold(contentWindowInsets=WindowInsets(0,0,0,0),bottomBar={
            if(showNavigation&&!useRail)SchoolNavigationBar(persona,active,changeTab,unreadMessages,mayManageStudents)
        }){insets->
            Row(Modifier.fillMaxSize().padding(insets).consumeWindowInsets(insets)){
                if(useRail)SchoolTabRail(persona,tabs,active,changeTab,unreadMessages,
                    windowInsets=WindowInsets.safeDrawing.only(WindowInsetsSides.Start+WindowInsetsSides.Vertical))
                val area=Modifier.weight(1f).fillMaxHeight()
                    .then(if(useRail)Modifier.consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.Start)) else Modifier)
                Box(area){body()}
            }
        }
    }
}

@Composable
private fun SchoolIcon(icon: Int) {
    androidx.compose.material3.Icon(painterResource(icon), null, Modifier.size(24.dp))
}

@Composable
private fun SchoolTabRail(persona:Persona,tabs:List<SchoolTab>,active:SchoolTab,select:(SchoolTab)->Unit,unread:Int,
    windowInsets:WindowInsets=NavigationRailDefaults.windowInsets) {
    NavigationRail(containerColor=MaterialTheme.colorScheme.surfaceVariant,windowInsets=windowInsets) {
        tabs.forEach { tab ->
            val label=stringResource(if(persona==Persona.Admin&&tab==SchoolTab.More)R.string.nav_admin else tab.label)
            NavigationRailItem(
                selected=active==tab,onClick={select(tab)},label={Text(label)},
                icon={SchoolTabIcon(tab,unread)},
            )
        }
    }
}

@Composable
private fun SchoolTabIcon(tab:SchoolTab,unread:Int) {
    if(tab==SchoolTab.Messages&&unread>0){
        val label=stringResource(R.string.comms_unread_badge,unread)
        BadgedBox(badge={Badge(Modifier.clearAndSetSemantics{contentDescription=label}){Text(if(unread>99)"99+" else unread.toString())}}){
            SchoolIcon(tab.icon)
        }
    }else SchoolIcon(tab.icon)
}

// QA may passively observe the geometry of the actual Material item. A
// normal workspace has no observer and installs no layout callback.
internal val LocalNavigationBarLayoutObserver =
    staticCompositionLocalOf<((SchoolTab, Boolean, Rect) -> Unit)?> { null }

// Scoped QA observation of the exact Material selectable interaction stream;
// normal workspaces continue to let Material remember its own source.
internal val LocalNavigationBarInteractionObserver =
    staticCompositionLocalOf<((SchoolTab, Interaction) -> Unit)?> { null }

@Composable
internal fun SchoolNavigationBar(persona: Persona, active: SchoolTab, changeTab: (SchoolTab) -> Unit, unreadMessages: Int = 0, mayManageStudents: Boolean = true) {
    val tabs = tabsFor(persona).filter { it != SchoolTab.Students || mayManageStudents }
    val layoutObserver=LocalNavigationBarLayoutObserver.current
    val interactionObserver=LocalNavigationBarInteractionObserver.current
    NavigationBar(containerColor = MaterialTheme.colorScheme.surfaceVariant) {
        tabs.forEach { tab ->
            val fullLabel = stringResource(if(persona==Persona.Admin&&tab==SchoolTab.More) R.string.nav_admin else tab.label)
            val visibleLabel = if (tab == SchoolTab.Attendance) {
                stringResource(R.string.nav_attendance_compact)
            } else fullLabel
            val abbreviated = visibleLabel != fullLabel
            val selected=active==tab
            val accessibility=if(abbreviated)Modifier.semantics{contentDescription=fullLabel}else Modifier
            val observed=if(layoutObserver==null)accessibility else accessibility.onGloballyPositioned{coordinates->
                if(coordinates.isAttached)layoutObserver(tab,selected,coordinates.boundsInWindow())
            }
            val observedSource=if(interactionObserver==null)null else remember{MutableInteractionSource()}
            if(observedSource!=null&&interactionObserver!=null){
                LaunchedEffect(observedSource,interactionObserver,tab){
                    observedSource.interactions.collect{interactionObserver(tab,it)}
                }
            }
            NavigationBarItem(
                selected = selected,
                interactionSource = observedSource,
                modifier = observed,
                onClick = { changeTab(tab) },
                icon = { SchoolTabIcon(tab,unreadMessages) },
                label = {
                    Text(visibleLabel, style = MaterialTheme.typography.labelMedium, modifier = if (abbreviated) Modifier.clearAndSetSemantics {} else Modifier)
                },
            )
        }
    }
}
