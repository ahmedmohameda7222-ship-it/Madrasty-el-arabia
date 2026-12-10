package de.madrasty.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import de.madrasty.app.R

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
    return listOf(SchoolTab.Home, second, SchoolTab.Messages, SchoolTab.Calendar, SchoolTab.More)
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
    floatingAction: @Composable () -> Unit = {},
    unreadMessages: Int = 0,
    profileAction: (() -> Unit)? = null,
    settingsAction: (() -> Unit)? = null,
    roleAction: (() -> Unit)? = null,
    content: @Composable (SchoolTab) -> Unit,
) {
    key(actor.accountId, actor.sessionId, actor.persona) {
        val tabs = tabsFor(actor.persona).filter { it != SchoolTab.Students || mayManageStudents }
        val polished = actor.persona != Persona.Admin
        val active = selected.takeIf { it in tabs } ?: SchoolTab.Home
        var pickerVisible by rememberSaveable { mutableStateOf(false) }
        val states = rememberSaveableStateHolder()
        BackHandler(enabled = selected != SchoolTab.Home && !pickerVisible) { changeTab(SchoolTab.Home) }

        Scaffold(
            contentWindowInsets = WindowInsets.safeDrawing,
            containerColor = MaterialTheme.colorScheme.background,
            floatingActionButton = floatingAction,
            topBar = {
                TopAppBar(
                    title = {
                        if(active==SchoolTab.Messages||active==SchoolTab.Calendar){
                            Text(stringResource(active.label),Modifier.semantics{heading()})
                        }else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Image(painterResource(R.drawable.school_seal), null, Modifier.size(36.dp))
                            Text(
                                stringResource(R.string.app_name), Modifier.semantics { heading() },
                                maxLines = if (polished) 2 else Int.MAX_VALUE,
                                overflow = if (polished) TextOverflow.Ellipsis else TextOverflow.Clip,
                            )
                        }
                    },
                    actions = {
                        notificationAction()
                        InterfaceSettingsAction(settingsAction)
                        if (choices.isNotEmpty()) {
                            if (polished) FilledTonalButton(onClick = { pickerVisible = true }) {
                                Text(stringResource(R.string.choose_scope))
                            } else TextButton(onClick = { pickerVisible = true }) {
                                Text(stringResource(R.string.choose_scope))
                            }
                        }
                        if(profileAction!=null)IconButton(onClick=profileAction){Icon(painterResource(R.drawable.ic_profile),stringResource(R.string.profile_title),Modifier.size(20.dp))}
                    },
                )
            },
            bottomBar = {
                SchoolNavigationBar(actor.persona, active, changeTab, unreadMessages, mayManageStudents, roleAction)
            },
        ) { insets ->
            Box(Modifier.fillMaxSize().padding(insets).imePadding()) {
                states.SaveableStateProvider(active.name) {
                    val scroll=rememberScrollState()
                    Column(Modifier.fillMaxSize().then(if(scrollContent)Modifier.verticalScroll(scroll) else Modifier).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        selectedScope?.let { Text(isolate(it.label), style = MaterialTheme.typography.bodySmall) }
                        content(active)
                    }
                }
            }
        }

        if (pickerVisible) {
            if (polished) {
                PolishScopeSheet(choices, selectedScope?.id, onDismiss = { pickerVisible = false }, onSelect = selectScope)
            } else {
                ModalBottomSheet(onDismissRequest = { pickerVisible = false }) {
                    Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
                        Text(stringResource(R.string.choose), Modifier.semantics { heading() })
                        TextButton(onClick = { pickerVisible = false }) { Text(stringResource(R.string.close)) }
                        choices.forEach { option ->
                            androidx.compose.material3.FilterChip(
                                selected = option.id == selectedScope?.id,
                                onClick = { selectScope(option.id); pickerVisible = false },
                                label = {
                                    Column {
                                        Text(isolate(option.label))
                                        option.detail?.let { Text(isolate(it), style = MaterialTheme.typography.bodySmall) }
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SchoolIcon(icon: Int) {
    androidx.compose.material3.Icon(painterResource(icon), null, Modifier.size(24.dp))
}

@Composable
internal fun SchoolNavigationBar(persona: Persona, active: SchoolTab, changeTab: (SchoolTab) -> Unit, unreadMessages: Int = 0, mayManageStudents: Boolean = true, roleAction: (() -> Unit)? = null) {
    val tabs = tabsFor(persona).filter { it != SchoolTab.Students || mayManageStudents }.filterNot { persona==Persona.Teacher&&roleAction!=null&&it==SchoolTab.More }
    val polished = persona != Persona.Admin
    NavigationBar(containerColor = if (polished) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.surface) {
        tabs.forEach { tab ->
            val settings=tab==SchoolTab.More&&persona==Persona.Guardian
            val fullLabel = stringResource(if(settings) R.string.nav_settings else if(persona==Persona.Admin&&tab==SchoolTab.More) R.string.nav_admin else tab.label)
            val visibleLabel = if (polished && tab == SchoolTab.Attendance) {
                stringResource(R.string.nav_attendance_compact)
            } else if(settings) stringResource(R.string.nav_settings_compact) else fullLabel
            val abbreviated = visibleLabel != fullLabel
            NavigationBarItem(
                selected = active == tab || (persona==Persona.Teacher&&roleAction!=null&&active==SchoolTab.More&&tab==SchoolTab.Home),
                modifier = if (abbreviated) Modifier.semantics { contentDescription = fullLabel } else Modifier,
                onClick = { changeTab(tab) },
                icon = {
                    if(tab==SchoolTab.Messages&&unreadMessages>0){
                        val unreadLabel=stringResource(R.string.comms_unread_badge,unreadMessages)
                        BadgedBox(badge={Badge(Modifier.semantics{contentDescription=unreadLabel}){Text(if(unreadMessages>99)"99+" else unreadMessages.toString())}}){SchoolIcon(tab.icon)}
                    }else SchoolIcon(if(settings) R.drawable.ic_account_settings else tab.icon)
                },
                label = {
                    Text(visibleLabel, modifier = if (abbreviated) Modifier.clearAndSetSemantics {} else Modifier)
                },
            )
        }
        if(roleAction!=null) NavigationBarItem(selected=false,onClick=roleAction,modifier=Modifier.testTag("workspace-role-switch"),icon={SchoolIcon(SchoolTab.More.icon)},label={Text(stringResource(if(persona==Persona.Teacher) R.string.nav_admin else R.string.nav_teacher_role))})
    }
}
