package de.madrasty.app.identity

import android.content.Intent
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.pullToRefresh
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import de.madrasty.app.R
import de.madrasty.app.comms.DeviceNotificationSettings
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.LocalChangeInterfaceLanguage
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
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
    var state by remember { mutableStateOf<AsyncState<AccountPreference>>(AsyncState.InitialLoading()) }
    val pullState=rememberPullToRefreshState()
    var editorBlocksPull by remember { mutableStateOf(false) }
    val gestureEligible=state is AsyncState.Ready&&!editorBlocksPull
    fun refresh() {
        if (refreshing) return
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

    BackHandler(onBack=close)
    Scaffold(topBar={TopAppBar(
        title={Text(stringResource(R.string.app_settings))},
        navigationIcon={IconButton(onClick=close){Icon(painterResource(R.drawable.ic_comms_back),stringResource(R.string.back))}},
        actions={if(roleAction!=null)IconButton(onClick=roleAction){Icon(painterResource(R.drawable.ic_role_switch),stringResource(R.string.nav_role_switch))}},
    )}){ insets ->
        Box(Modifier.fillMaxSize().padding(insets).pullToRefresh(
            state=pullState,isRefreshing=refreshing,enabled=gestureEligible,
            onRefresh={if(gestureEligible)refresh()},
        )){
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                AsyncSurface(state){preferences->
                    PreferencesEditor(model,preferences,save={state=AsyncState.Ready(it)},reload=::refresh,
                        onPullBlocked={editorBlocksPull=it})
                }
                if(refreshError){
                    Text(stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error)
                    TextButton(onClick=::refresh){Text(stringResource(R.string.retry))}
                }
                AppDeviceNotificationPreferences(model,locale)
                PolishGroup {
                    PolishRow(title=stringResource(R.string.profile_title),onClick=openProfile)
                    HorizontalDivider()
                    PolishRow(title=stringResource(R.string.security),onClick=openSecurity)
                    HorizontalDivider()
                    PolishRow(title=stringResource(R.string.account_device_settings),onClick=openNotifications)
                    HorizontalDivider()
                    SignOutRows(model)
                }
            }
            if(gestureEligible||refreshing)PullToRefreshDefaults.Indicator(
                state=pullState,isRefreshing=refreshing,modifier=Modifier.align(Alignment.TopCenter),
            )
        }
    }
}

@Composable
internal fun SignOutRows(model:IdentityViewModel) {
    var revoke by remember { mutableStateOf<Boolean?>(null) }
    for (all in listOf(false,true)) {
        if(all)HorizontalDivider()
        ListItem(
            modifier=Modifier.heightIn(min=48.dp).testTag(if(all)"settings-sign-out-all" else "settings-sign-out").clickable(enabled=!model.pending){revoke=all},
            headlineContent={Text(stringResource(if(all)R.string.sign_out_all else R.string.sign_out),color=MaterialTheme.colorScheme.error)},
        )
    }
    revoke?.let{all ->
        AccountSignOutConfirmation(
            all=all,enabled=!model.pending,onDismiss={revoke=null},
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
        shape=RoundedCornerShape(24.dp),
        onDismissRequest={if(enabled)onDismiss()},
        text={Text(prompt)},
        confirmButton={
            val windowFocused=LocalWindowInfo.current.isWindowFocused
            var defaultAssigned by remember{mutableStateOf(false)}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),
                verticalArrangement=Arrangement.spacedBy(12.dp)) {
                TextButton(onClick=onDismiss,enabled=enabled,
                    modifier=Modifier.focusRequester(safeFocus).focusProperties{canFocus=enabled}
                        .testTag("settings-sign-out-cancel").heightIn(min=48.dp)) {Text(cancel)}
                TextButton(onClick=onConfirm,enabled=enabled,
                    modifier=Modifier.testTag("settings-sign-out-confirm").heightIn(min=48.dp),
                    colors=ButtonDefaults.textButtonColors(contentColor=MaterialTheme.colorScheme.error)) {
                    Text(action)
                }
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
internal fun AppDeviceNotificationPreferences(model:IdentityViewModel,locale:String){
    val context=LocalContext.current
    DeviceNotificationSettings(model,locale)
    TextButton(onClick={
        val intent=Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,context.packageName)
        context.startActivity(intent)
    },modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)){Text(stringResource(R.string.account_device_settings))}
}

@Composable
private fun PreferencesEditor(model: IdentityViewModel, initial: AccountPreference, save: (AccountPreference) -> Unit, reload: () -> Unit,
    onPullBlocked:(Boolean)->Unit) {
    val attempts = remember { mutableMapOf<String, Pair<String, String>>() }
    var value by remember { mutableStateOf(initial) }
    val interfaceLanguage=LocalConfiguration.current.locales[0].language
    val changeInterfaceLanguage=LocalChangeInterfaceLanguage.current
    var confirmed by remember { mutableStateOf(initial) }
    var conflict by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    // The local presentation language isn't an unsubmitted school preference.
    // Keep this editor mounted while enabling/disabling nested pull ownership.
    SideEffect { onPullBlocked(saving||value.theme!=confirmed.theme||value.correspondenceLocale!=confirmed.correspondenceLocale) }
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
        PreferenceMenu(stringResource(R.string.account_ui_language),interfaceLanguage,languages){changeInterfaceLanguage?.invoke(it)}
        HorizontalDivider()
        PreferenceMenu(stringResource(R.string.account_mail_language),value.correspondenceLocale,languages){value=value.copy(correspondenceLocale=it)}
        HorizontalDivider()
        PreferenceMenu(stringResource(R.string.account_appearance),value.theme,themes){value=value.copy(theme=it)}
    }
    Submit(!conflict && value != initial,R.string.account_save) {
        val account = model.session?.actor?.accountId
        saving=true
        try {
            val updated = AccountPreference.read(model.schoolCommand(attempts,"/account/preferences","PATCH",value.copy(uiLocale=interfaceLanguage).body()))
            if (account != null && account == model.session?.actor?.accountId) {
                model.applyPreferences(account,updated)
                changeInterfaceLanguage?.invoke(updated.uiLocale)
                value = updated
                confirmed = updated
                save(updated)
            }
        } catch (error: HttpFailure) {
            if (error.code == "stale_revision") conflict = true
            else throw error
        } finally { saving=false }
    }
    if (conflict) {
        Text(stringResource(R.string.conflict))
        TextButton(onClick = reload) { Text(stringResource(R.string.account_reload)) }
    }
}

@Composable
private fun PreferenceMenu(label:String,selected:String,choices:Map<String,String>,choose:(String)->Unit) {
    var open by remember{mutableStateOf(false)}
    Box {
        PolishRow(title=label,trailing={Text(choices[selected].orEmpty())},onClick={open=true})
        DropdownMenu(expanded=open,onDismissRequest={open=false}){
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
