package de.madrasty.app.identity

import android.content.Intent
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.pullToRefresh
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.State
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.R
import de.madrasty.app.comms.DeviceNotificationSettings
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.LocalChangeInterfaceLanguage
import de.madrasty.app.ui.LocalSettingsOperation
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.schoolDisabledContainer
import de.madrasty.app.ui.schoolOnDisabled
import androidx.compose.ui.platform.testTag
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

data class AccountPreference(
    val uiLocale: String,
    val correspondenceLocale: String,
    val theme: String,
    val revision: Int,
) {
    fun body() = JSONObject().put("uiLocale",uiLocale).put("correspondenceLocale",correspondenceLocale)
        .put("theme",theme).put("revision",revision)

    companion object {
        fun read(row: JSONObject): AccountPreference {
            val ui = row.getString("uiLocale")
            val mail = row.getString("correspondenceLocale")
            val theme = row.getString("theme")
            val revision = row.getInt("revision")
            require(ui in listOf("ar","de") && mail in listOf("ar","de") &&
                theme in listOf("system","light","dark") && revision >= 0)
            return AccountPreference(ui,mail,theme,revision)
        }
    }
}

internal suspend fun IdentityViewModel.readPreferences(locale: String) =
    decodeData(schoolRequest("/account/preferences?locale=$locale")) { AccountPreference.read(it as JSONObject) }.data

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccountScreen(model: IdentityViewModel, openProfile: () -> Unit, openSecurity: () -> Unit, openNotifications: () -> Unit,
    roleAction: (() -> Unit)?, close: () -> Unit) {
    val locale = if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar"
    var reload by remember { mutableStateOf(0) }
    var refreshing by remember { mutableStateOf(false) }
    var refreshError by remember { mutableStateOf(false) }
    var state by remember { mutableStateOf<AsyncState<AccountPreference>>(AsyncState.InitialLoading(SkeletonShape.Settings)) }
    val pullState=rememberPullToRefreshState()
    var editorBlocksPull by remember { mutableStateOf(false) }
    var editorSaving by remember { mutableStateOf(false) }
    var deviceOperation by remember{mutableStateOf<State<Boolean>?>(null)}
    val devicePending=deviceOperation?.value==true
    val allowActions=!devicePending&&!editorSaving
    val registerDeviceOperation=remember{ { operation:State<Boolean>? -> deviceOperation=operation } }
    val gestureEligible=state is AsyncState.Ready&&!editorBlocksPull&&allowActions
    fun refresh() {
        if (refreshing||!allowActions) return
        refreshing = true
        model.refreshSessionOnResume()
        reload++
    }
    LaunchedEffect(reload, locale) {
        try {
            val result = loadAccountSurface(::refresh) { model.readPreferences(locale).copy(uiLocale=locale) }
            refreshError = state is AsyncState.Ready && (result is AsyncState.Error || result is AsyncState.Offline)
            if (!refreshError) state = result
        } finally {
            refreshing = false
        }
    }

    BackHandler{if(allowActions)close()}
    Scaffold(topBar={TopAppBar(
        title={Text(stringResource(R.string.app_settings),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)},
        navigationIcon={IconButton(onClick={if(allowActions)close()},enabled=allowActions){Icon(painterResource(R.drawable.ic_comms_back),stringResource(R.string.back))}},
        actions={if(roleAction!=null)IconButton(onClick=roleAction,enabled=allowActions){Icon(painterResource(R.drawable.ic_role_switch),stringResource(R.string.nav_role_switch))}},
    )}){ insets ->
        Box(Modifier.fillMaxSize().padding(insets).pullToRefresh(
            state=pullState,isRefreshing=refreshing,enabled=gestureEligible,
            onRefresh={if(gestureEligible)refresh()},
        ),contentAlignment=Alignment.TopCenter){
            Column(Modifier.widthIn(max=760.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(24.dp)){
                AsyncSurface(state){preferences->
                    PreferencesEditor(model,preferences,save={state=AsyncState.Ready(it)},reload=::refresh,reloading=refreshing,
                        onPullBlocked={editorBlocksPull=it},onSavingChange={editorSaving=it})
                }
                if(refreshError){
                    Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
                    SchoolButton(stringResource(R.string.retry),onClick=::refresh,enabled=!refreshing,busy=refreshing,reserveBusy=true,busyLabel=stringResource(R.string.loading))
                }
                CompositionLocalProvider(LocalSettingsOperation provides registerDeviceOperation){AppDeviceNotificationPreferences(model,locale)}
                PolishGroup {
                    PolishRow(title=stringResource(R.string.profile_title),onClick=openProfile,enabled=allowActions)
                    HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    PolishRow(title=stringResource(R.string.security),onClick=openSecurity,enabled=allowActions)
                    HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    PolishRow(title=stringResource(R.string.account_device_settings),onClick=openNotifications,enabled=allowActions)
                    HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    SignOutRows(model,controlsEnabled=allowActions)
                }
            }
            if(gestureEligible||refreshing)PullToRefreshDefaults.Indicator(
                state=pullState,isRefreshing=refreshing,modifier=Modifier.align(Alignment.TopCenter),
            )
        }
    }
}

@Composable
internal fun TeacherProfilePreferences(model:IdentityViewModel,locale:String,onBlocked:(Boolean)->Unit,onWorking:(Boolean)->Unit,singleLanguage:Boolean=false,onDraftChange:(Boolean)->Unit={},onLayoutSettled:(Boolean)->Unit={}){
    val actor=model.session?.actor
    var reload by remember(actor){mutableStateOf(0)}
    var refreshing by remember(actor){mutableStateOf(false)}
    var state by remember(actor){mutableStateOf<AsyncState<AccountPreference>>(AsyncState.InitialLoading(SkeletonShape.Settings))}
    var refreshError by remember(actor){mutableStateOf(false)}
    var saving by remember(actor){mutableStateOf(false)}
    var blocked by remember(actor){mutableStateOf(false)}
    var deviceOperation by remember(actor){mutableStateOf<State<Boolean>?>(null)}
    val devicePending=deviceOperation?.value==true
    var deviceLayoutSettled by remember(actor,locale){mutableStateOf(false)}
    val registerDeviceOperation=remember(actor){ { operation:State<Boolean>? -> deviceOperation=operation } }
    // These reads must occur during composition. Reading deviceLayoutSettled
    // only inside SideEffect leaves the child callback's final state write
    // unobserved, so Credential Back may never restore its scroll/focus.
    val layoutSettled=deviceLayoutSettled&&!refreshing&&state !is AsyncState.InitialLoading&&state !is AsyncState.Refreshing
    SideEffect{onBlocked(blocked||saving||devicePending||refreshing);onWorking(saving||devicePending);onLayoutSettled(layoutSettled)}
    fun refresh(){if(!refreshing&&!saving&&!devicePending){refreshing=true;model.refreshSessionOnResume();reload++}}
    LaunchedEffect(actor,reload,locale){
        try{
            val result=loadAccountSurface(::refresh){model.readPreferences(locale).copy(uiLocale=locale)}
            refreshError=state is AsyncState.Ready&&(result is AsyncState.Error||result is AsyncState.Offline)
            if(!refreshError)state=result
        }
        finally{refreshing=false}
    }
    Text(stringResource(R.string.teacher_profile_settings),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
    AsyncSurface(state){preferences->
        PreferencesEditor(model,preferences,{state=AsyncState.Ready(it)},::refresh,refreshing,
            onPullBlocked={blocked=it},onSavingChange={saving=it},singleLanguage=singleLanguage,onDraftChange=onDraftChange)
    }
    if(refreshError){
        Text(stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error)
        SchoolButton(stringResource(R.string.retry),onClick=::refresh,enabled=!refreshing,busy=refreshing,reserveBusy=true,busyLabel=stringResource(R.string.loading))
    }
    CompositionLocalProvider(LocalSettingsOperation provides registerDeviceOperation){AppDeviceNotificationPreferences(model,locale,showCorrespondence=!singleLanguage,onLayoutSettled={deviceLayoutSettled=it})}
}

@Composable
internal fun SignOutRows(model:IdentityViewModel,controlsEnabled:Boolean=true) {
    val enabled=controlsEnabled&&!model.pending
    var revoke by remember { mutableStateOf<Boolean?>(null) }
    for (all in listOf(false,true)) {
        if(all)HorizontalDivider(Modifier.padding(horizontal=16.dp))
        ListItem(
            modifier=Modifier.heightIn(min=56.dp).testTag(if(all)"settings-sign-out-all" else "settings-sign-out").clickable(enabled=enabled){revoke=all},
            colors=ListItemDefaults.colors(containerColor=if(enabled)MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.schoolDisabledContainer),
            headlineContent={Text(stringResource(if(all)R.string.sign_out_all else R.string.sign_out),style=MaterialTheme.typography.titleMedium,color=if(enabled)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.schoolOnDisabled)},
        )
    }
    revoke?.let{all ->
        AccountSignOutConfirmation(
            all=all,enabled=enabled,onDismiss={revoke=null},
            onConfirm={revoke=null;model.signOut(all)},
        )
    }
}

@Composable
private fun AccountSignOutConfirmation(all:Boolean,enabled:Boolean,onDismiss:()->Unit,onConfirm:()->Unit) {
    // Capture the active account interface locale before entering the dialog window.
    val prompt=stringResource(if(all)R.string.sign_out_all_confirm else R.string.sign_out_confirm)
    val action=stringResource(if(all)R.string.sign_out_all else R.string.sign_out)
    val cancel=stringResource(R.string.cancel)
    val safeFocus=remember{FocusRequester()}
    AlertDialog(
        shape=MaterialTheme.shapes.extraLarge,
        onDismissRequest={if(enabled)onDismiss()},
        text={Text(prompt,style=MaterialTheme.typography.bodyLarge)},
        confirmButton={
            val windowFocused=LocalWindowInfo.current.isWindowFocused
            var defaultAssigned by remember{mutableStateOf(false)}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),
                verticalArrangement=Arrangement.spacedBy(12.dp)) {
                SchoolButton(label=cancel,onClick=onDismiss,enabled=enabled,
                    modifier=Modifier.focusRequester(safeFocus).focusProperties{canFocus=enabled}
                        .testTag("settings-sign-out-cancel").sizeIn(minWidth=48.dp,minHeight=48.dp))
                SchoolButton(label=action,onClick=onConfirm,enabled=enabled,variant=SchoolButtonVariant.Destructive,
                    modifier=Modifier.testTag("settings-sign-out-confirm").sizeIn(minWidth=48.dp,minHeight=48.dp))
            }
            LaunchedEffect(enabled,windowFocused){
                if(enabled&&windowFocused&&!defaultAssigned){
                    withFrameNanos{}
                    defaultAssigned=safeFocus.requestFocus()
                }
            }
        },
    )
}

@Composable
internal fun AppDeviceNotificationPreferences(model:IdentityViewModel,locale:String,showCorrespondence:Boolean=true,onLayoutSettled:(Boolean)->Unit={}){
    val context=LocalContext.current
    val parentOperation=LocalSettingsOperation.current
    var deviceOperation by remember{mutableStateOf<State<Boolean>?>(null)}
    val registerDeviceOperation=remember(parentOperation){ { operation:State<Boolean>? -> deviceOperation=operation;parentOperation?.invoke(operation);Unit } }
    CompositionLocalProvider(LocalSettingsOperation provides registerDeviceOperation){DeviceNotificationSettings(model,locale,showCorrespondence=showCorrespondence,onLayoutSettled=onLayoutSettled)}
    TextButton(enabled=deviceOperation?.value!=true,onClick={
        val intent=Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,context.packageName)
        context.startActivity(intent)
    },modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)){Text(stringResource(R.string.account_device_settings))}
}

@Composable
private fun PreferencesEditor(model: IdentityViewModel, initial: AccountPreference, save: (AccountPreference) -> Unit, reload: () -> Unit,reloading:Boolean,
    onPullBlocked:(Boolean)->Unit,onSavingChange:(Boolean)->Unit,singleLanguage:Boolean=false,onDraftChange:(Boolean)->Unit={}) {
    val attempts = remember { mutableMapOf<String, Pair<String, String>>() }
    var value by remember { mutableStateOf(initial) }
    val interfaceLanguage=LocalConfiguration.current.locales[0].language
    val changeInterfaceLanguage=LocalChangeInterfaceLanguage.current
    var confirmed by remember { mutableStateOf(initial) }
    var conflict by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    val themeFocus=remember{FocusRequester()}
    var restoreConflictFocus by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(restoreConflictFocus,reloading,conflict,windowFocused){
        if(restoreConflictFocus&&!reloading&&!conflict&&windowFocused){
            withFrameNanos{}
            if(themeFocus.requestFocus())restoreConflictFocus=false
        }
    }
    // The local presentation language isn't an unsubmitted school preference.
    // Keep this editor mounted while enabling/disabling nested pull ownership.
    val preferenceDirty=value.theme!=confirmed.theme||value.correspondenceLocale!=confirmed.correspondenceLocale
    SideEffect { onPullBlocked(saving||preferenceDirty);onDraftChange(preferenceDirty) }
    LaunchedEffect(initial,interfaceLanguage){
        value=value.copy(
            uiLocale=interfaceLanguage,revision=initial.revision,
            correspondenceLocale=if(value.correspondenceLocale==confirmed.correspondenceLocale)initial.correspondenceLocale else value.correspondenceLocale,
            theme=if(value.theme==confirmed.theme)initial.theme else value.theme,
        )
        confirmed=initial
        conflict=false
    }
    val languages=mapOf("ar" to "العربية","de" to "Deutsch")
    val themes=mapOf("system" to stringResource(R.string.account_theme_system),
        "light" to stringResource(R.string.account_theme_light),"dark" to stringResource(R.string.account_theme_dark))
    PolishGroup {
        PreferenceMenu(stringResource(R.string.account_ui_language),interfaceLanguage,languages,enabled=!saving&&!reloading&&(!singleLanguage||!preferenceDirty)){changeInterfaceLanguage?.invoke(it)}
        HorizontalDivider(Modifier.padding(horizontal=16.dp))
        if(!singleLanguage){
            PreferenceMenu(stringResource(R.string.account_mail_language),value.correspondenceLocale,languages,enabled=!saving&&!reloading){value=value.copy(correspondenceLocale=it)}
            HorizontalDivider(Modifier.padding(horizontal=16.dp))
        }
        PreferenceMenu(stringResource(R.string.account_appearance),value.theme,themes,enabled=!saving&&!reloading,modifier=Modifier.focusRequester(themeFocus)){value=value.copy(theme=it)}
    }
    Submit(!conflict && !reloading && !saving && value != initial,R.string.account_save,onHttpFailure={error->
        if(error.code=="stale_revision"){conflict=true;true}else false
    }) {
        val account = model.session?.actor?.accountId
        saving=true;onSavingChange(true)
        try {
            val updated = AccountPreference.read(model.schoolCommand(attempts,"/account/preferences","PATCH",value.copy(uiLocale=interfaceLanguage).body()))
            if (account != null && account == model.session?.actor?.accountId) {
                model.applyPreferences(account,updated)
                changeInterfaceLanguage?.invoke(updated.uiLocale)
                value = updated
                confirmed = updated
                save(updated)
            }
        } finally {saving=false;onSavingChange(false)}
    }
    if(singleLanguage&&preferenceDirty)SchoolButton(stringResource(R.string.cancel),onClick={value=confirmed.copy(uiLocale=interfaceLanguage)},enabled=!saving&&!reloading)
    if (conflict) {
        Text(stringResource(R.string.conflict),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
        SchoolButton(stringResource(R.string.account_reload),onClick={restoreConflictFocus=true;reload()},enabled=!reloading,busy=reloading,reserveBusy=true,busyLabel=stringResource(R.string.loading))
    }
}

@Composable
private fun PreferenceMenu(label:String,selected:String,choices:Map<String,String>,enabled:Boolean,modifier:Modifier=Modifier,choose:(String)->Unit) {
    var open by remember{mutableStateOf(false)}
    LaunchedEffect(enabled){if(!enabled)open=false}
    Box {
        PolishRow(title=label,subtitle=choices[selected].orEmpty(),modifier=modifier,enabled=enabled,onClick={open=true})
        DropdownMenu(expanded=open&&enabled,onDismissRequest={open=false}){
            choices.forEach{(key,value)->PolishRow(title=value,selected=key==selected,onClick={open=false;choose(key)})}
        }
    }
}

internal suspend fun <T> loadAccountSurface(retry: () -> Unit, operation: suspend () -> T): AsyncState<T> =
    try { AsyncState.Ready(operation()) }
    catch (error: CancellationException) { throw error }
    catch (error: HttpFailure) {
        if (error.status in listOf(401,403,404)) AsyncState.Forbidden() else AsyncState.Error(retry = retry)
    } catch (_: Exception) { AsyncState.Error(retry = retry) }
