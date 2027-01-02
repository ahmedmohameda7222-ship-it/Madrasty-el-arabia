package de.madrasty.app.identity

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SkeletonShape
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.focusable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.ui.PolishDateField
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.foundation.layout.size
import androidx.compose.ui.res.painterResource
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.Surface
import androidx.compose.material3.TextButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarDuration
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.Submit
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolAvatar
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.isolate
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import kotlinx.coroutines.delay

@Composable
internal fun ProfileDiscardConfirmation(onDismiss:()->Unit,onConfirm:()->Unit,enabled:Boolean) {
    // Dialog windows resolve their own Android resources. Capture the
    // owning Profile interface strings before entering the dialog content.
    val prompt=stringResource(R.string.profile_discard)
    val cancelLabel=stringResource(R.string.publish_keep_editing)
    val discardLabel=stringResource(R.string.publish_discard_changes)
    val safeFocus=remember{FocusRequester()}
    AlertDialog(
        modifier=Modifier.testTag("profile-discard-dialog"),
        shape=RoundedCornerShape(28.dp),
        onDismissRequest={if(enabled)onDismiss()},
        text={Text(prompt)},
        confirmButton={
            // Read the dialog's own window, not the editor Activity behind it.
            val windowFocused=LocalWindowInfo.current.isWindowFocused
            var defaultAssigned by remember{mutableStateOf(false)}
            FlowRow(
                horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),
                verticalArrangement=Arrangement.spacedBy(12.dp),
            ) {
                TextButton(onClick=onDismiss,enabled=enabled,
                    modifier=Modifier.focusRequester(safeFocus).focusProperties{canFocus=enabled}
                        .testTag("profile-discard-cancel").sizeIn(minWidth=48.dp,minHeight=48.dp)) {
                    Text(cancelLabel)
                }
                TextButton(onClick=onConfirm,enabled=enabled,
                    modifier=Modifier.testTag("profile-discard-confirm").sizeIn(minWidth=48.dp,minHeight=48.dp),
                    colors=ButtonDefaults.textButtonColors(containerColor=MaterialTheme.colorScheme.errorContainer,
                        contentColor=MaterialTheme.colorScheme.onErrorContainer)) {
                    Text(discardLabel)
                }
            }
            // Clickable normally rejects initial Compose focus in touch mode.
            // Only the safe control opts in; do not move focus after the user takes over.
            LaunchedEffect(enabled,windowFocused){
                if(enabled&&windowFocused&&!defaultAssigned){
                    withFrameNanos{}
                    defaultAssigned=safeFocus.requestFocus()
                }
            }
        },
    )
}

internal suspend fun IdentityViewModel.readOwnProfile(summary:Boolean=false) =
    decodeData(schoolRequest(if(summary) "/account/profile?summary=1" else "/account/profile")) { it as JSONObject }.data

@Composable
internal fun ProfileGreeting(model: IdentityViewModel, refresh: Int, onSettled: () -> Unit = {}) {
    val account = model.session?.actor
    var name by remember(account) { mutableStateOf("") }
    LaunchedEffect(account,refresh) {
        when(val result=loadAccountSurface({}) { model.readOwnProfile(summary=true) }) {
            is AsyncState.Ready -> name = if(result.content.isNull("displayName")) "" else result.content.getString("displayName")
            else -> name = ""
        }
        onSettled()
    }
    // Presentation follows the device-local clock, independent of school scheduling dates.
    var band by remember { mutableStateOf(greetingBand(LocalTime.now().hour)) }
    LaunchedEffect(refresh) {
        while (true) {
            band = greetingBand(LocalTime.now().hour)
            delay(30_000)
        }
    }
    val greeting = stringResource(when (band) {
        GreetingBand.Morning -> R.string.profile_greeting_morning
        GreetingBand.Day -> R.string.profile_greeting_day
        GreetingBand.Evening -> R.string.profile_greeting_evening
    })
    Column(verticalArrangement=Arrangement.spacedBy(4.dp)) {
        Text(
            if (name.isBlank()) greeting else stringResource(R.string.profile_greeting_with_name, greeting, isolate(name)),
            modifier=Modifier.semantics{heading()},
            style = MaterialTheme.typography.headlineMedium,
        )
        if ((model.session?.personas?.size ?: 0)>1) {
            val role = when(account?.persona) {
                Persona.Admin -> R.string.nav_admin
                Persona.Teacher -> R.string.nav_teacher_role
                Persona.Guardian -> R.string.nav_guardian_role
                null -> null
            }
            role?.let { Text(stringResource(it), style=MaterialTheme.typography.bodyMedium, color=MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}

// One-use presentation anchor, scoped by the owning SchoolNavigation actor.
private enum class ProfileDiscardOrigin { Header, Footer }

internal data class ProfileSecurityReturn(val action:String,val anchorKey:String?,val offset:Int)

@Composable
internal fun ProfileScreen(model: IdentityViewModel, close: () -> Unit,
    securityReturn:ProfileSecurityReturn?=null,clearSecurityReturn:()->Unit={},roleAction:(()->Unit)?=null,openSecurity:(ProfileSecurityReturn)->Unit) {
    val session=model.session ?: return
    var reload by remember { mutableStateOf(0) }
    var state by remember(session.actor) { mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading()) }
    var confirmedAt by remember(session.actor) { mutableStateOf("") }
    var refreshing by remember(session.actor) { mutableStateOf(false) }
    val teacher=session.actor.persona==Persona.Teacher
    val admin=session.actor.persona==Persona.Admin
    val parent=session.actor.persona==Persona.Guardian
    val compactStaff=teacher||admin
    val compactProfile=compactStaff||parent
    var adminRole by remember(session.actor){mutableStateOf<Boolean?>(null)}
    var teacherSettingsBlocked by remember(session.actor){mutableStateOf(false)}
    var teacherSettingsWorking by remember(session.actor){mutableStateOf(false)}
    var adminPreferenceDirty by remember(session.actor){mutableStateOf(false)}
    var settingsExit by remember(session.actor){mutableStateOf<(() -> Unit)?>(null)}
    var editing by remember { mutableStateOf(false) }
    if(editing) ActiveTask()
    var dirty by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var discard by remember { mutableStateOf(false) }
    var childId by remember { mutableStateOf<String?>(null) }
    var classState by remember(session.actor) { mutableStateOf<AsyncState<Map<String,String>>>(AsyncState.InitialLoading()) }
    var classConfirmedAt by remember(session.actor) { mutableStateOf("") }
    var teachingConfirmedAt by remember(session.actor) { mutableStateOf("") }
    val classes=(classState as? AsyncState.WithContent)?.content.orEmpty()
    var teaching by remember(session.actor) { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    val snackbar=remember(session.actor){SnackbarHostState()}
    var saveReceipt by remember(session.actor){mutableStateOf(0)}
    val savedLabel=stringResource(R.string.saved)
    LaunchedEffect(saveReceipt,snackbar){if(saveReceipt>0)snackbar.showSnackbar(savedLabel,duration=SnackbarDuration.Short)}
    val german=LocalConfiguration.current.locales[0].language=="de"
    val attempts=remember(session.actor) { mutableMapOf<String,Pair<String,String>>() }
    var browseFocus by remember(session.actor){mutableStateOf(securityReturn?.let{"security:${it.action}"})}
    var rootReturnChild by remember(session.actor){mutableStateOf<String?>(null)}
    val finishEdit:()->Unit={browseFocus=if(childId!=null)"edit:child" else "edit:self";editing=false}
    val headerBackFocus=remember{FocusRequester()}
    val cancelEditFocus=remember{FocusRequester()}
    var discardOrigin by remember(session.actor){mutableStateOf<ProfileDiscardOrigin?>(null)}
    var restoreDiscardFocus by remember(session.actor){mutableStateOf<ProfileDiscardOrigin?>(null)}
    val editorWindowFocused=LocalWindowInfo.current.isWindowFocused
    fun requestEditExit(origin:ProfileDiscardOrigin?){
        if(!saving){
            if(dirty){discardOrigin=origin;discard=true} else finishEdit()
        }
    }
    val cancelEdit:()->Unit={requestEditExit(ProfileDiscardOrigin.Footer)}
    LaunchedEffect(discard,editorWindowFocused,editing,saving,restoreDiscardFocus){
        if(!discard&&editorWindowFocused&&editing&&!saving){
            val requester=when(restoreDiscardFocus){
                ProfileDiscardOrigin.Header->headerBackFocus
                ProfileDiscardOrigin.Footer->cancelEditFocus
                null->return@LaunchedEffect
            }
            withFrameNanos{}
            if(requester.requestFocus())restoreDiscardFocus=null
        }
    }
    val back:()->Unit={
        if(teacherSettingsWorking) Unit
        else if(editing) requestEditExit(null)
        else if(childId!=null){childId=null;browseFocus=rootReturnChild?.let{"child:$it"}?:"profile-heading";rootReturnChild=null}
        else if((admin||parent)&&adminPreferenceDirty)settingsExit=close
        else close()
    }
    BackHandler(onBack=back)
    val retryRead:()->Unit={if(!refreshing&&!saving&&!editing){refreshing=true;reload++}}
    LaunchedEffect(reload,session.actor) {
        refreshing=true
        try {
        val previous=(state as? AsyncState.WithContent)?.content
        state=if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Refreshing(previous,confirmedAt) else AsyncState.InitialLoading(SkeletonShape.Profile)
        state=when(val next=loadAccountSurface(retryRead) { model.readOwnProfile() }) {
            is AsyncState.Ready -> {
                confirmedAt=Instant.now().toString()
                val returnedChildren=next.content.optJSONArray("children")
                if(childId!=null&&(0 until (returnedChildren?.length()?:0)).none{returnedChildren?.optJSONObject(it)?.optString("id")==childId}){
                    childId=null;dirty=false;editing=false;discard=false
                    browseFocus="profile-heading";rootReturnChild=null
                }
                next
            }
            is AsyncState.Error -> if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt,retryRead) else next
            is AsyncState.Forbidden -> { browseFocus=null;rootReturnChild=null;clearSecurityReturn();confirmedAt="";dirty=false;editing=false;discard=false;childId=null;classState=AsyncState.InitialLoading();classConfirmedAt="";teaching=AsyncState.InitialLoading();teachingConfirmedAt="";snackbar.currentSnackbarData?.dismiss();saveReceipt=0;next }
            else -> next
        }
        if(state is AsyncState.Forbidden){adminRole=null;return@LaunchedEffect}
        if(admin){
            // Display only an explicit boolean from the existing signed endpoint;
            // old/malformed responses are unknown, not ordinary Admin. No grant changes.
            val role=loadAccountSurface(retryRead){JSONObject(model.schoolRequest("/auth/capabilities")).optJSONObject("meta")?.opt("mayManageStaffAccess") as? Boolean}
            adminRole=(role as? AsyncState.Ready)?.content
        }
        if(session.actor.persona==Persona.Guardian&&!parent){
            val previousClasses=(classState as? AsyncState.WithContent)?.content
            classState=if(previousClasses!=null)AsyncState.Refreshing(previousClasses,classConfirmedAt) else AsyncState.InitialLoading()
            classState=profileRegionRead(previousClasses,classConfirmedAt,retryRead,{classConfirmedAt=it}) {
                val rows=JSONObject(model.schoolRequest("/me/children?limit=100")).getJSONArray("data")
                (0 until rows.length()).mapNotNull{index->val row=rows.getJSONObject(index);row.optJSONObject("currentClass")?.optString("code")?.takeIf{it.isNotBlank()}?.let{row.getString("id") to it}}.toMap()
            }
        }else if(session.actor.persona==Persona.Teacher){
            val previousTeaching=(teaching as? AsyncState.WithContent)?.content
            teaching=if(previousTeaching!=null)AsyncState.Refreshing(previousTeaching,teachingConfirmedAt) else AsyncState.InitialLoading()
            teaching=profileRegionRead(previousTeaching,teachingConfirmedAt,retryRead,{teachingConfirmedAt=it}){
                val rows=JSONObject(model.schoolRequest("/me/teaching")).getJSONArray("data")
                (0 until rows.length()).map{rows.getJSONObject(it)}.filter{!it.optBoolean("revoked")}
            }
        }
        } finally { refreshing=false }
    }
    val teacherScroll=rememberScrollState()
    val rootList=rememberLazyListState()
    val childList=key(childId){rememberLazyListState()}
    val scroll=key(editing,childId){rememberScrollState()}
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(16.dp),
        verticalArrangement=Arrangement.spacedBy(16.dp),horizontalAlignment=Alignment.CenterHorizontally) {
        PolishDetailHeader(if(compactProfile)R.string.teacher_profile_title else R.string.profile_title,{if(editing)requestEditExit(ProfileDiscardOrigin.Header) else back()},
            backEnabled=!saving&&!teacherSettingsWorking,backModifier=Modifier.focusRequester(headerBackFocus))
        BoxWithConstraints(Modifier.weight(1f).widthIn(max=760.dp).fillMaxWidth()) {
            if(!editing&&compactProfile){
                // The teacher has one real scroll owner; settings do not disappear
                // or cancel an in-flight command while scrolling to account actions.
                TeacherProfileBrowse(model,state,teaching,teacherScroll,german,refreshing,admin=admin,parent=parent,adminRole=adminRole,
                    editEnabled=state is AsyncState.Ready&&!refreshing&&!teacherSettingsBlocked,
                    settingsWorking=teacherSettingsWorking,retryRead=retryRead,
                    onEdit={browseFocus=null;snackbar.currentSnackbarData?.dismiss();editing=true},
                    onSettingsBlocked={teacherSettingsBlocked=it},onSettingsWorking={teacherSettingsWorking=it},onSettingsDraft={if(admin||parent)adminPreferenceDirty=it},
                    roleAction=roleAction,openSecurity={action->val destination={openSecurity(ProfileSecurityReturn(action,"profile-security",teacherScroll.value))};if((admin||parent)&&adminPreferenceDirty)settingsExit=destination else destination()},
                    securityReturn=securityReturn,focusTarget=browseFocus,onRestored={browseFocus=null;clearSecurityReturn()})
            }else if(!editing){
                ProfileBrowseList(state,if(childId==null)rootList else childList,childId,classes,classState,teaching,
                    german,session.actor.persona,refreshing,saving,retryRead,
                    onEdit={browseFocus=null;snackbar.currentSnackbarData?.dismiss();editing=true},
                    onChild={id->rootReturnChild=id;childId=id;browseFocus="child-heading"},
                    openSecurity={action->
                        val anchor=rootList.layoutInfo.visibleItemsInfo.firstOrNull{it.index==rootList.firstVisibleItemIndex}?.key as? String
                        openSecurity(ProfileSecurityReturn(action,anchor,rootList.firstVisibleItemScrollOffset))
                    },securityReturn=securityReturn,focusTarget=browseFocus,onRestored={browseFocus=null;clearSecurityReturn()})
            } else {
                val outerScroll = !editing || maxHeight < 360.dp || LocalDensity.current.fontScale >= 2f
                Column(Modifier.fillMaxWidth().then(if(outerScroll)Modifier.verticalScroll(scroll) else Modifier.fillMaxSize()),verticalArrangement=Arrangement.spacedBy(16.dp)) {
                    val formModifier=if(outerScroll)Modifier else Modifier.weight(1f)
                    AsyncSurface(state,SkeletonShape.Profile){profile->
                        val personal=profile.optJSONObject("guardian") ?: profile.optJSONObject("staff")
                        val guardian=profile.optJSONObject("guardian")!=null
                        val addressKey=if(guardian)"emergencyAddress" else "address"
                        val children=profile.optJSONArray("children")
                        val child=(0 until (children?.length() ?: 0)).mapNotNull{children?.optJSONObject(it)}.firstOrNull{it.optString("id")==childId}
                        if(!parent&&childId!=null&&child!=null){
                            Text(isolate(child.getString("displayName")),modifier=Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                            key(child.getInt("revision"),childId,reload) {
                                ChildProfileForm(child,{dirty=it},cancelEdit,formModifier,saving,cancelModifier=Modifier.focusRequester(cancelEditFocus)){body->
                                    saving=true
                                    try {
                                        model.schoolCommand(attempts,"/account/profile","PATCH",body,validate=::validateProfileSaveReceipt)
                                        saveReceipt++
                                        state=AsyncState.Refreshing(profile,confirmedAt);dirty=false;finishEdit();refreshing=true;reload++
                                    } finally { saving=false }
                                }
                            }
                        }else if(childId==null&&personal!=null){
                            if(!compactProfile)ProfileIdentity(profile,session.actor.persona)
                            Text(stringResource(if(compactProfile)R.string.teacher_profile_mine else R.string.profile_mine),style=MaterialTheme.typography.titleLarge)
                            key(personal.getInt("revision"),reload){
                                PersonalProfileForm(personal,profile.profileString("displayName"),if(guardian)"guardian" else "staff",addressKey,{dirty=it},cancelEdit,formModifier,saving,cancelModifier=Modifier.focusRequester(cancelEditFocus),teacherCompact=compactStaff,guardianReadOnly=parent){body->
                                    saving=true
                                    try {
                                        model.schoolCommand(attempts,"/account/profile","PATCH",body,validate=::validateProfileSaveReceipt)
                                        saveReceipt++
                                        state=AsyncState.Refreshing(profile,confirmedAt);dirty=false;finishEdit();refreshing=true;reload++
                                    } finally { saving=false }
                                }
                            }
                        }
                    }
                }
            }
        }
        SnackbarHost(hostState=snackbar,modifier=Modifier.widthIn(max=760.dp).fillMaxWidth())
        settingsExit?.let{destination->ProfileDiscardConfirmation(onDismiss={settingsExit=null},onConfirm={settingsExit=null;adminPreferenceDirty=false;destination()},enabled=!teacherSettingsWorking)}
        if(discard){
            ProfileDiscardConfirmation(
                onDismiss={restoreDiscardFocus=discardOrigin;discardOrigin=null;discard=false},
                onConfirm={if(!saving){discardOrigin=null;restoreDiscardFocus=null;discard=false;dirty=false;finishEdit()}},
                enabled=!saving,
            )

        }
    }
}

@Composable
private fun TeacherProfileBrowse(
    model:IdentityViewModel,state:AsyncState<JSONObject>,teaching:AsyncState<List<JSONObject>>,
    scroll:androidx.compose.foundation.ScrollState,german:Boolean,refreshing:Boolean,admin:Boolean,parent:Boolean=false,adminRole:Boolean?,editEnabled:Boolean,
    settingsWorking:Boolean,retryRead:()->Unit,onEdit:()->Unit,onSettingsBlocked:(Boolean)->Unit,
    onSettingsWorking:(Boolean)->Unit,onSettingsDraft:(Boolean)->Unit,roleAction:(()->Unit)?,openSecurity:(String)->Unit,
    securityReturn:ProfileSecurityReturn?,focusTarget:String?,onRestored:()->Unit,
){
    val profile=(state as? AsyncState.WithContent)?.content
    val actionEnabled=!settingsWorking&&state is AsyncState.Ready
    // Credential return is intentionally a one-use presentation anchor, scoped by
    // SchoolNavigation; wait for actual content before moving focus to its action.
    val credentialFocus=securityReturn?.let{"security:${it.action}"}
    var restored by remember(securityReturn){mutableStateOf(securityReturn==null)}
    // The Settings and device sections precede the credential controls. Their
    // initial skeletons have different heights; consuming the one-use return
    // anchor before both reads settle can leave the focused row offscreen.
    var settingsLayoutSettled by remember(model.session?.actor){mutableStateOf(false)}
    LaunchedEffect(securityReturn,profile,teaching,settingsLayoutSettled,refreshing){
        if(!restored&&profile!=null&&settingsLayoutSettled&&!refreshing&&(admin||parent||(teaching !is AsyncState.InitialLoading&&teaching !is AsyncState.Refreshing))){
            withFrameNanos{};scroll.scrollTo(securityReturn?.offset?.coerceIn(0,scroll.maxValue)?:0);restored=true
        }
    }
    Column(Modifier.fillMaxSize().verticalScroll(scroll),verticalArrangement=Arrangement.spacedBy(16.dp)){
        if(state !is AsyncState.Ready)AsyncSurface(state,SkeletonShape.Profile){}
        if(profile!=null){
            val personal=profile.optJSONObject(if(parent)"guardian" else "staff")
            ProfileRestoreFocus(focusTarget=="profile-heading",onRestored){modifier->
                Text(stringResource(R.string.teacher_profile_mine),modifier.focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
            }
            PolishGroup {
                ProfileValue(R.string.profile_name,profile.profileString("displayName"))
                ProfileSeparator();ProfileValue(R.string.email,profile.profileString("loginEmail"),ltr=true)
                ProfileSeparator();ProfileValue(R.string.profile_phone,personal?.profileString("phone").orEmpty(),ltr=true)
                if(parent){ProfileSeparator();ProfileValue(R.string.profile_address,personal?.profileString("emergencyAddress").orEmpty())}
                if(admin){ProfileSeparator();ProfileValue(R.string.profile_admin_role,stringResource(when(adminRole){true->R.string.staff_root_admin;false->R.string.profile_admin_normal;null->R.string.generic_error}))}
            }
            if(personal!=null)ProfileRestoreFocus(focusTarget=="edit:self",onRestored,enabled=editEnabled,reveal=true){modifier->
                TextButton(onClick=onEdit,enabled=editEnabled,modifier=modifier.sizeIn(minWidth=48.dp,minHeight=48.dp)){Text(stringResource(R.string.profile_edit))}
            }
            if(!admin&&!parent){
            Text(stringResource(R.string.profile_teaching),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
            AsyncSurface(teaching,SkeletonShape.Records){rows->
                if(rows.isEmpty())PolishGroup{Text(stringResource(R.string.profile_no_teaching),Modifier.padding(16.dp))}
                else PolishGroup{
                    rows.forEachIndexed{index,row->
                        if(index>0)ProfileSeparator()
                        val className=row.profileString(if(german)"classNameDe" else "classNameAr")
                        val subject=row.profileString(if(german)"subjectNameDe" else "subjectNameAr").ifBlank{
                            stringResource(if(row.optString("kind")=="primary")R.string.teacher_profile_class_lead else R.string.teacher_profile_class_support)
                        }
                        Column(Modifier.fillMaxWidth().heightIn(min=56.dp).padding(horizontal=16.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            Text(isolate(className),style=MaterialTheme.typography.titleMedium)
                            Text(isolate(subject),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            }
            TeacherProfilePreferences(model,if(german)"de" else "ar",onSettingsBlocked,onSettingsWorking,singleLanguage=admin||parent,onDraftChange=onSettingsDraft,onLayoutSettled={settingsLayoutSettled=it})
            Text(stringResource(R.string.teacher_profile_account),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
            PolishGroup {
                ProfileRestoreFocus(credentialFocus=="security:password"&&restored&&actionEnabled,onRestored,reveal=true){modifier->
                    PolishRow(title=stringResource(R.string.password_change),modifier=modifier,enabled=actionEnabled,onClick={openSecurity("password")})
                }
                ProfileSeparator()
                ProfileRestoreFocus(credentialFocus=="security:email"&&restored&&actionEnabled,onRestored,reveal=true){modifier->
                    PolishRow(title=stringResource(R.string.email_change),modifier=modifier,enabled=actionEnabled,onClick={openSecurity("email")})
                }
                if(roleAction!=null){ProfileSeparator();PolishRow(title=stringResource(R.string.nav_role_switch),enabled=actionEnabled,onClick=roleAction)}
                ProfileSeparator();SignOutRows(model,controlsEnabled=actionEnabled)
            }
            if(refreshing)ProfileReadStatusLabel()
            else if(state is AsyncState.Ready)TextButton(onClick=retryRead,enabled=!settingsWorking){Text(stringResource(R.string.profile_reload))}
        }
    }
}

@Composable
private fun ProfileReadStatusLabel(){Text(stringResource(R.string.refreshing),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)}

@Composable
private fun ProfileBrowseList(
    state:AsyncState<JSONObject>,listState:LazyListState,childId:String?,classes:Map<String,String>,
    classState:AsyncState<Map<String,String>>,teaching:AsyncState<List<JSONObject>>,german:Boolean,
    persona:Persona,refreshing:Boolean,saving:Boolean,retryRead:()->Unit,onEdit:()->Unit,
    onChild:(String)->Unit,openSecurity:(String)->Unit,securityReturn:ProfileSecurityReturn?,focusTarget:String?,onRestored:()->Unit,
){
    val profile=(state as? AsyncState.WithContent)?.content
    val personal=profile?.optJSONObject("guardian") ?: profile?.optJSONObject("staff")
    val guardian=profile?.optJSONObject("guardian")!=null
    val addressKey=if(guardian)"emergencyAddress" else "address"
    val children=profile?.optJSONArray("children")
    val childRows=(0 until (children?.length()?:0)).mapNotNull{children?.optJSONObject(it)}
    val child=childRows.firstOrNull{it.optString("id")==childId}
    val teachingRows=(teaching as? AsyncState.WithContent)?.content.orEmpty()
    val editEnabled=!refreshing&&state is AsyncState.Ready
    val childIndex=childRows.indexOfFirst{"child:${it.getString("id")}"==focusTarget}
    // Match actual item keys rather than restoring an index into a changed record list.
    val browseKeys=buildList {
        add("profile-read-state")
        if(profile!=null){
            if(child!=null)add("child-detail") else {
                add("profile-identity");add("profile-own")
                if(guardian){
                    add("profile-children-heading")
                    if(childRows.isEmpty())add("profile-children-empty") else childRows.forEach{add("child:${it.getString("id")}")}
                    add("profile-classes")
                }
                if(persona==Persona.Teacher){
                    add("profile-teaching-heading")
                    if(teaching !is AsyncState.Ready&&teaching !is AsyncState.Refreshing)add("profile-teaching-status")
                    if(teaching is AsyncState.WithContent&&teachingRows.isEmpty())add("profile-teaching-empty")
                    teachingRows.forEach{add("teaching:${it.getString("id")}")}
                }
                add("profile-security")
            }
        }
    }
    val resolvedFocus=when{
        profile==null||focusTarget==null->null
        child!=null->if(focusTarget=="edit:child"&&editEnabled)"edit:child" else "child-heading"
        focusTarget=="edit:self"&&personal!=null&&editEnabled->"edit:self"
        focusTarget=="security:email"||focusTarget=="security:password"->focusTarget
        guardian&&childIndex>=0->focusTarget
        else->"profile-heading"
    }
    val focusKey=when(resolvedFocus){
        "edit:child","child-heading"->"child-detail"
        "edit:self"->"profile-own"
        "profile-heading"->"profile-identity"
        "security:email","security:password"->"profile-security"
        else->resolvedFocus
    }
    val focusIndex=browseKeys.indexOf(focusKey)
    val restoringSecurity=securityReturn!=null&&resolvedFocus=="security:${securityReturn.action}"
    // Teacher assignments load separately and add/remove lazy items above the
    // credentials. Resolve the saved key against the settled layout once.
    val securityLayoutSettled=persona!=Persona.Teacher||
        (teaching !is AsyncState.InitialLoading&&teaching !is AsyncState.Refreshing)
    var securityAnchorPlaced by remember(securityReturn){mutableStateOf(securityReturn==null)}
    LaunchedEffect(resolvedFocus,focusKey,focusIndex,listState,securityReturn,securityLayoutSettled){
        if(restoringSecurity&&!securityLayoutSettled)return@LaunchedEffect
        if(restoringSecurity&&securityAnchorPlaced)return@LaunchedEffect
        if(focusKey!=null&&focusIndex>=0){
            withFrameNanos{}
            securityReturn?.takeIf{resolvedFocus=="security:${it.action}"}?.let{anchor->
                val anchorIndex=browseKeys.indexOf(anchor.anchorKey)
                if(anchorIndex>=0)listState.scrollToItem(anchorIndex,anchor.offset)
            }
            if(listState.layoutInfo.visibleItemsInfo.none{it.key==focusKey})listState.scrollToItem(focusIndex)
            if(restoringSecurity)securityAnchorPlaced=true
        }
    }
    LazyColumn(Modifier.fillMaxSize(),state=listState){
        item(key="profile-read-state"){
            if(state is AsyncState.Ready||state is AsyncState.Refreshing)SchoolButton(
                label=stringResource(R.string.profile_reload),onClick=retryRead,
                enabled=!refreshing&&!saving,busy=refreshing,reserveBusy=true,busyLabel=stringResource(R.string.loading))
            else AsyncSurface(state,SkeletonShape.Profile){}
        }
        if(profile!=null){
            if(child!=null){
                item(key="child-detail"){
                    Column(Modifier.padding(top=24.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                            SchoolAvatar(child.getString("displayName"),size=80.dp)
                            ProfileRestoreFocus(resolvedFocus=="child-heading",onRestored){modifier->
                                Text(isolate(child.getString("displayName")),modifier.weight(1f).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                            }
                        }
                        PolishGroup {
                            ProfileValue(R.string.profile_birth,child.profileString("birthDate"),ltr=true)
                            if(!child.isNull("age")){
                                ProfileSeparator()
                                Text(stringResource(R.string.profile_age,child.getInt("age")),Modifier.fillMaxWidth().heightIn(min=56.dp).padding(horizontal=16.dp,vertical=8.dp),style=MaterialTheme.typography.bodyLarge)
                            }
                            classes[child.getString("id")]?.let{ProfileSeparator();ProfileValue(R.string.profile_class,it)}
                        }
                        ProfileClassStatus(classState)
                        ProfileRestoreFocus(resolvedFocus=="edit:child",onRestored,enabled=editEnabled){modifier->
                            TextButton(onClick=onEdit,enabled=!refreshing&&state is AsyncState.Ready,modifier=modifier.sizeIn(minWidth=48.dp,minHeight=48.dp)){Text(stringResource(R.string.profile_edit))}
                        }
                    }
                }
            }else{
                item(key="profile-identity"){
                    ProfileRestoreFocus(resolvedFocus=="profile-heading",onRestored){modifier->
                        ProfileIdentity(profile,persona,modifier.focusable().semantics{heading()})
                    }
                }
                item(key="profile-own"){
                    Column(Modifier.padding(top=24.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                        Text(stringResource(R.string.profile_mine),style=MaterialTheme.typography.titleLarge)
                        PolishGroup {
                            ProfileValue(R.string.email,profile.profileString("loginEmail"),ltr=true)
                            ProfileSeparator()
                            ProfileValue(R.string.profile_birth,personal?.profileString("birthDate").orEmpty(),ltr=true)
                            ProfileSeparator()
                            ProfileValue(R.string.profile_phone,personal?.profileString("phone").orEmpty(),ltr=true)
                            ProfileSeparator()
                            ProfileValue(R.string.profile_address,personal?.profileString(addressKey).orEmpty())
                        }
                        if(personal!=null)ProfileRestoreFocus(resolvedFocus=="edit:self",onRestored,enabled=editEnabled){modifier->
                            TextButton(onClick=onEdit,enabled=editEnabled,modifier=modifier.sizeIn(minWidth=48.dp,minHeight=48.dp)){Text(stringResource(R.string.profile_edit))}
                        }
                    }
                }
                if(guardian){
                    item(key="profile-children-heading"){
                        Column(Modifier.padding(top=24.dp,bottom=8.dp)){
                            Text(stringResource(R.string.profile_children),style=MaterialTheme.typography.titleLarge)
                        }
                    }
                    if(childRows.isEmpty())item(key="profile-children-empty"){
                        PolishGroup{Text(stringResource(R.string.empty),Modifier.padding(16.dp))}
                    }
                    itemsIndexed(childRows,key={_,item->"child:${item.getString("id")}"}){index,item->
                        ProfileLazyRow(index==0,index==childRows.lastIndex){
                            ProfileRestoreFocus(resolvedFocus=="child:${item.getString("id")}",onRestored){modifier->
                                ProfileNavigationRow(title=isolate(item.getString("displayName")),subtitle=classes[item.getString("id")]?:item.profileString("birthDate").ifBlank{null},modifier=modifier,onClick={onChild(item.getString("id"))})
                            }
                        }
                    }
                    item(key="profile-classes"){ProfileClassStatus(classState)}
                }
                if(persona==Persona.Teacher){
                    item(key="profile-teaching-heading"){
                        Column(Modifier.padding(top=24.dp,bottom=8.dp)){
                            Text(stringResource(R.string.profile_teaching),style=MaterialTheme.typography.titleLarge)
                        }
                    }
                    if(teaching !is AsyncState.Ready&&teaching !is AsyncState.Refreshing)item(key="profile-teaching-status"){
                        AsyncSurface(teaching,SkeletonShape.Records){}
                    }
                    if(teaching is AsyncState.WithContent&&teachingRows.isEmpty())item(key="profile-teaching-empty"){
                        PolishGroup{Text(stringResource(R.string.profile_no_teaching),Modifier.padding(16.dp))}
                    }
                    itemsIndexed(teachingRows,key={_,row->"teaching:${row.getString("id")}"}){index,row->
                        ProfileLazyRow(index==0,index==teachingRows.lastIndex){
                            val className=row.profileString(if(german)"classNameDe" else "classNameAr")
                            val subject=row.profileString(if(german)"subjectNameDe" else "subjectNameAr").ifBlank{row.profileString("classCode")}
                            Column(Modifier.fillMaxWidth().heightIn(min=72.dp).padding(horizontal=16.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(4.dp,Alignment.CenterVertically)){
                                Text(isolate(className),style=MaterialTheme.typography.titleMedium)
                                Text(isolate(subject),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
                item(key="profile-security"){
                    Column(Modifier.padding(top=24.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                        Text(stringResource(R.string.security),style=MaterialTheme.typography.titleLarge)
                        PolishGroup {
                            ProfileRestoreFocus(resolvedFocus=="security:email"&&securityAnchorPlaced,reveal=true,onRestored=onRestored){modifier->
                                ProfileNavigationRow(title=stringResource(R.string.email_change),modifier=modifier,onClick={openSecurity("email")})
                            }
                            ProfileSeparator()
                            ProfileRestoreFocus(resolvedFocus=="security:password"&&securityAnchorPlaced,reveal=true,onRestored=onRestored){modifier->
                                ProfileNavigationRow(title=stringResource(R.string.password_change),modifier=modifier,onClick={openSecurity("password")})
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ProfileIdentity(profile:JSONObject,persona:Persona,headingModifier:Modifier=Modifier){
    Row(Modifier.fillMaxWidth(), verticalAlignment=Alignment.CenterVertically, horizontalArrangement=Arrangement.spacedBy(12.dp)) {
        SchoolAvatar(profile.profileString("displayName"), size=80.dp)
        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
            Text(isolate(profile.profileString("displayName").ifBlank{stringResource(R.string.profile_missing)}),headingModifier,style=MaterialTheme.typography.titleLarge)
            Text(stringResource(when(persona){Persona.Admin->R.string.persona_admin;Persona.Teacher->R.string.persona_teacher;Persona.Guardian->R.string.persona_guardian}),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ProfileLazyRow(first:Boolean,last:Boolean,content:@Composable ()->Unit){
    Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(
        topStart=if(first)16.dp else 0.dp,topEnd=if(first)16.dp else 0.dp,
        bottomStart=if(last)16.dp else 0.dp,bottomEnd=if(last)16.dp else 0.dp),color=MaterialTheme.colorScheme.surface){
        Column{if(!first)ProfileSeparator();content()}
    }
}

@Composable
private fun ProfileRestoreFocus(requested:Boolean,onRestored:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,reveal:Boolean=false,content:@Composable (Modifier)->Unit){
    val focus=remember{FocusRequester()}
    val placement=remember{BringIntoViewRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    content(modifier.focusRequester(focus).focusProperties{canFocus=enabled}.then(if(reveal)Modifier.bringIntoViewRequester(placement) else Modifier))
    LaunchedEffect(requested,windowFocused,enabled){
        if(requested&&windowFocused&&enabled){
            withFrameNanos{}
            if(reveal)placement.bringIntoView()
            if(focus.requestFocus()){
                // Focus may alter the viewport; finish the one-use return
                // only after the actual focused row has been revealed.
                if(reveal){withFrameNanos{};placement.bringIntoView()}
                onRestored()
            }
        }
    }
}

// Auxiliary reads use the same authorized request and actual last-confirmed data.
private suspend fun <T> profileRegionRead(previous:T?,confirmedAt:String,retry:()->Unit,confirmed:(String)->Unit,operation:suspend()->T):AsyncState<T> =
    when(val next=loadAccountSurface(retry,operation)) {
        is AsyncState.Ready -> {confirmed(Instant.now().toString());next}
        is AsyncState.Error -> if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt,retry) else next
        is AsyncState.Forbidden -> next
        else -> next
    }

@Composable
private fun ProfileClassStatus(state:AsyncState<Map<String,String>>){
    when(state){
        is AsyncState.InitialLoading -> ProfileMetadataPending(false)
        is AsyncState.Refreshing -> ProfileMetadataPending(true)
        is AsyncState.Ready -> ProfileMetadataPending(null)
        else -> AsyncSurface(state){}
    }
}

// Keep the metadata region's normal line reserved during real initial/refresh reads.
@Composable
private fun ProfileMetadataPending(refresh:Boolean?){
    var delayed by remember(refresh){mutableStateOf(false)}
    var slow by remember(refresh){mutableStateOf(false)}
    if(refresh!=null){
        LaunchedEffect(refresh){delay(180);delayed=true;delay(2320);slow=true}
    }
    val label=when{slow->stringResource(R.string.still_loading);delayed&&refresh==true->stringResource(R.string.refreshing);delayed->stringResource(R.string.loading);else->""}
    Text(label,Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun ProfileSeparator(){HorizontalDivider(Modifier.padding(horizontal=16.dp))}

@Composable
private fun ProfileNavigationRow(title:String,subtitle:String?=null,modifier:Modifier=Modifier,onClick:()->Unit){
    PolishRow(title=title,subtitle=subtitle,modifier=modifier,trailing={Icon(painterResource(R.drawable.ic_chevron_end),null,modifier=Modifier.size(16.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)},onClick=onClick)
}

@Composable
private fun ProfileValue(label:Int,value:String,ltr:Boolean=false){
    Column(Modifier.fillMaxWidth().heightIn(min=72.dp).padding(horizontal=16.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(4.dp,Alignment.CenterVertically)){
        Text(stringResource(label),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        Text(isolate(value.ifBlank{stringResource(R.string.profile_missing)}),style=if(ltr&&value.isNotBlank())MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr) else MaterialTheme.typography.bodyLarge)
    }
}

private fun JSONObject.profileString(key:String)=if(isNull(key))"" else optString(key)
private fun nullable(value:String):Any=value.trim().takeIf{it.isNotEmpty()} ?: JSONObject.NULL

@Composable
private fun ProfileDate(value:String,focus:FocusRequester,invalid:Boolean,enabled:Boolean,change:(String)->Unit){
    PolishDateField(R.string.profile_birth,value,initialMonth=LocalDate.now(),allowedDate={date->
        date>=LocalDate.of(1900,1,1)&&date<=LocalDate.now()
    },modifier=Modifier.focusRequester(focus),errorMessage=if(invalid)stringResource(R.string.profile_invalid) else null,enabled=enabled,adaptiveDialog=true,restoreFocus=focus,onChange=change)
}

private enum class ProfileField { Name, Birth, Phone, Address }
private fun profileErrorField(error:HttpFailure,kind:String,addressKey:String):ProfileField? {
    if(error.code!="validation")return null
    return when {
        "displayName" in error.fields -> ProfileField.Name
        "birthDate" in error.fields -> ProfileField.Birth
        kind!="child"&&"phone" in error.fields -> ProfileField.Phone
        kind!="child"&&addressKey in error.fields -> ProfileField.Address
        else -> null
    }
}

@Composable
private fun ProfileErrorText(){Text(stringResource(R.string.profile_invalid))}


// Edit actions stay outside the scrolling fields. The IME may resize the fields,
// but it must not scroll the only save/discard controls out of reach.
@Composable
private fun ProfileEditLayout(modifier:Modifier,cancel:()->Unit,saving:Boolean,fields:@Composable ()->Unit,cancelModifier:Modifier,action:@Composable ()->Unit){
    BoxWithConstraints(modifier.widthIn(max=640.dp).fillMaxWidth()){
        val scroll = rememberScrollState()
        // Keep one scroll owner. When less than four minimum action targets fit,
        // or at full accessibility font scale, the actions follow the fields.
        val inFlow = !constraints.hasBoundedHeight || maxHeight < 48.dp * 4 || LocalDensity.current.fontScale >= 2f
        val stackActions = maxWidth < 320.dp || LocalDensity.current.fontScale >= 2f
        Column(Modifier.fillMaxWidth().then(if(!constraints.hasBoundedHeight)Modifier else if(inFlow)Modifier.verticalScroll(scroll) else Modifier),
            verticalArrangement=Arrangement.spacedBy(12.dp)){
            Column(Modifier.fillMaxWidth().then(if(inFlow)Modifier else Modifier.weight(1f).verticalScroll(scroll)),
                verticalArrangement=Arrangement.spacedBy(16.dp)){ fields() }
            HorizontalDivider()
            FlowRow(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp),
                verticalArrangement=Arrangement.spacedBy(12.dp),maxItemsInEachRow=if(stackActions)1 else 2){
                TextButton(onClick=cancel,enabled=!saving,modifier=cancelModifier.sizeIn(minWidth=48.dp,minHeight=48.dp).then(if(stackActions)Modifier.fillMaxWidth() else Modifier)){Text(stringResource(R.string.cancel))}
                Column(if(stackActions)Modifier.fillMaxWidth() else Modifier.weight(1f)){action()}
            }
        }
    }
}

// Match the authoritative positive, safe integer profileSavedSchema, and retain
// the existing idempotency key upon malformed/unknown receipt.
private fun validateProfileSaveReceipt(receipt:JSONObject){
    val revision=receipt.opt("revision")
    require(revision is Number&&revision.toDouble().let{it.isFinite()&&it>=1.0&&it<=9007199254740991.0&&it%1.0==0.0})
}

@Composable
private fun PersonalProfileForm(row:JSONObject,displayName:String,kind:String,addressKey:String,changed:(Boolean)->Unit,cancel:()->Unit,modifier:Modifier,saving:Boolean,cancelModifier:Modifier,teacherCompact:Boolean=false,guardianReadOnly:Boolean=false,save:suspend(JSONObject)->Unit){
    var name by remember { mutableStateOf(displayName) }
    var birth by remember { mutableStateOf(row.profileString("birthDate")) }
    var phone by remember { mutableStateOf(row.profileString("phone")) }
    var address by remember { mutableStateOf(row.profileString(addressKey)) }
    var fieldError by remember{mutableStateOf<ProfileField?>(null)}
    var errorAttempt by remember{mutableStateOf(0)}
    val nameFocus=remember{FocusRequester()};val birthFocus=remember{FocusRequester()}
    val phoneFocus=remember{FocusRequester()};val addressFocus=remember{FocusRequester()}
    LaunchedEffect(fieldError,errorAttempt){when(fieldError){
        ProfileField.Name->nameFocus.requestFocus();ProfileField.Birth->birthFocus.requestFocus()
        ProfileField.Phone->phoneFocus.requestFocus();ProfileField.Address->addressFocus.requestFocus();null->Unit
    }}
    LaunchedEffect(name,birth,phone,address){changed(name!=displayName||birth!=row.profileString("birthDate")||phone!=row.profileString("phone")||address!=row.profileString(addressKey))}
    ProfileEditLayout(modifier,cancel,saving,fields={
        if(guardianReadOnly)ProfileValue(R.string.profile_name,displayName) else OutlinedTextField(name,{name=it;if(fieldError==ProfileField.Name)fieldError=null},enabled=!saving,label={Text(stringResource(R.string.profile_name))},modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(nameFocus),singleLine=true,keyboardOptions=KeyboardOptions(imeAction=ImeAction.Next),shape=SchoolInputShape(),colors=SchoolInputColors(),isError=fieldError==ProfileField.Name,supportingText=if(fieldError==ProfileField.Name){{ProfileErrorText()}}else null)
        if(!teacherCompact&&!guardianReadOnly)ProfileDate(birth,birthFocus,fieldError==ProfileField.Birth,enabled=!saving){birth=it;if(fieldError==ProfileField.Birth)fieldError=null}
        OutlinedTextField(phone,{phone=it;if(fieldError==ProfileField.Phone)fieldError=null},enabled=!saving,label={Text(stringResource(R.string.profile_phone))},modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(phoneFocus),singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Phone,imeAction=ImeAction.Next),textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),shape=SchoolInputShape(),colors=SchoolInputColors(),isError=fieldError==ProfileField.Phone,supportingText=if(fieldError==ProfileField.Phone){{ProfileErrorText()}}else null)
        if(!teacherCompact)OutlinedTextField(address,{address=it;if(fieldError==ProfileField.Address)fieldError=null},enabled=!saving,label={Text(stringResource(R.string.profile_address))},modifier=Modifier.fillMaxWidth().heightIn(min=112.dp).focusRequester(addressFocus),shape=SchoolInputShape(),colors=SchoolInputColors(),isError=fieldError==ProfileField.Address,supportingText=if(fieldError==ProfileField.Address){{ProfileErrorText()}}else null)
    },cancelModifier=cancelModifier){
        Submit(!saving&&(guardianReadOnly||name.trim().length in 1..200)&&phone.trim().length<=48&&address.trim().length<=500,R.string.profile_save,success=null,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),failureLabel=R.string.profile_save_unconfirmed,onHttpFailure={error->
            fieldError=profileErrorField(error,kind,addressKey)?.takeUnless{teacherCompact&&it in listOf(ProfileField.Birth,ProfileField.Address)};errorAttempt++;fieldError!=null
        }){
            fieldError=null
            save(JSONObject().put("kind",kind).apply{if(!guardianReadOnly)put("displayName",name.trim())}.put("revision",row.getInt("revision"))
                .put("birthDate",nullable(birth)).put("phone",nullable(phone)).put(addressKey,nullable(address)))
        }
    }
}

@Composable
private fun ChildProfileForm(row:JSONObject,changed:(Boolean)->Unit,cancel:()->Unit,modifier:Modifier,saving:Boolean,cancelModifier:Modifier,save:suspend(JSONObject)->Unit){
    var name by remember { mutableStateOf(row.getString("displayName")) }
    var birth by remember { mutableStateOf(row.profileString("birthDate")) }
    var fieldError by remember{mutableStateOf<ProfileField?>(null)}
    var errorAttempt by remember{mutableStateOf(0)}
    val nameFocus=remember{FocusRequester()};val birthFocus=remember{FocusRequester()}
    LaunchedEffect(fieldError,errorAttempt){when(fieldError){
        ProfileField.Name->nameFocus.requestFocus();ProfileField.Birth->birthFocus.requestFocus();else->Unit
    }}
    LaunchedEffect(name,birth){changed(name!=row.getString("displayName")||birth!=row.profileString("birthDate"))}
    ProfileEditLayout(modifier,cancel,saving,fields={
        OutlinedTextField(name,{name=it;if(fieldError==ProfileField.Name)fieldError=null},enabled=!saving,label={Text(stringResource(R.string.profile_name))},modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(nameFocus),singleLine=true,keyboardOptions=KeyboardOptions(imeAction=ImeAction.Next),shape=SchoolInputShape(),colors=SchoolInputColors(),isError=fieldError==ProfileField.Name,supportingText=if(fieldError==ProfileField.Name){{ProfileErrorText()}}else null)
        ProfileDate(birth,birthFocus,fieldError==ProfileField.Birth,enabled=!saving){birth=it;if(fieldError==ProfileField.Birth)fieldError=null}
        if(!row.isNull("age"))Text(stringResource(R.string.profile_age,row.getInt("age")))
    },cancelModifier=cancelModifier){
        Submit(!saving&&name.trim().length in 1..200,R.string.profile_save,success=null,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),failureLabel=R.string.profile_save_unconfirmed,onHttpFailure={error->
            fieldError=profileErrorField(error,"child","");errorAttempt++;fieldError!=null
        }){
            fieldError=null
            save(JSONObject().put("kind","child").put("id",row.getString("id")).put("revision",row.getInt("revision"))
                .put("displayName",name.trim()).put("birthDate",nullable(birth)))
        }
    }
}
