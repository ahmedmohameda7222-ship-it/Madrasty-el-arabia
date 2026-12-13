package de.madrasty.app.identity

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SkeletonShape
import android.app.DatePickerDialog
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.ui.SchoolSubmit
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
import java.time.LocalDate
import java.time.LocalTime
import kotlinx.coroutines.delay
import java.util.Calendar

@Composable
private fun ProfileDiscardConfirmation(onDismiss:()->Unit,onConfirm:()->Unit,enabled:Boolean) {
    // Dialog windows resolve their own Android resources. Capture the
    // owning Profile interface strings before entering the dialog content.
    val prompt=stringResource(R.string.profile_discard)
    val cancelLabel=stringResource(R.string.cancel)
    val discardLabel=stringResource(R.string.publish_discard_changes)
    val safeFocus=remember{FocusRequester()}
    AlertDialog(
        modifier=Modifier.testTag("profile-discard-dialog"),
        shape=RoundedCornerShape(24.dp),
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
                        .testTag("profile-discard-cancel").heightIn(min=48.dp)) {
                    Text(cancelLabel)
                }
                TextButton(onClick=onConfirm,enabled=enabled,
                    modifier=Modifier.testTag("profile-discard-confirm").heightIn(min=48.dp),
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
    Text(
        if (name.isBlank()) greeting else stringResource(R.string.profile_greeting_with_name, greeting, isolate(name)),
        style = MaterialTheme.typography.headlineMedium,
    )
}

@Composable
internal fun ProfileScreen(model: IdentityViewModel, close: () -> Unit, openSecurity:(String)->Unit) {
    val session=model.session ?: return
    var reload by remember { mutableStateOf(0) }
    var state by remember { mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading()) }
    var editing by remember { mutableStateOf(false) }
    if(editing) ActiveTask()
    var dirty by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var discard by remember { mutableStateOf(false) }
    var childId by remember { mutableStateOf<String?>(null) }
    var classes by remember(session.actor) { mutableStateOf<Map<String,String>>(emptyMap()) }
    var teaching by remember(session.actor) { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    val german=LocalConfiguration.current.locales[0].language=="de"
    val attempts=remember { mutableMapOf<String,Pair<String,String>>() }
    val cancelEdit:()->Unit={if(!saving){if(dirty)discard=true else editing=false}}
    val back:()->Unit={ if(editing) cancelEdit() else if(childId!=null) childId=null else close() }
    BackHandler(onBack=back)
    LaunchedEffect(reload,session.actor) {
        state=AsyncState.InitialLoading()
        state=loadAccountSurface({reload++}) { model.readOwnProfile() }
        if(session.actor.persona==Persona.Guardian){
            val result=loadAccountSurface({reload++}) {
                val rows=JSONObject(model.schoolRequest("/me/children?limit=100")).getJSONArray("data")
                (0 until rows.length()).mapNotNull{index->val row=rows.getJSONObject(index);row.optJSONObject("currentClass")?.optString("code")?.takeIf{it.isNotBlank()}?.let{row.getString("id") to it}}.toMap()
            }
            classes=(result as? AsyncState.Ready)?.content ?: emptyMap()
        }else if(session.actor.persona==Persona.Teacher){
            teaching=loadAccountSurface({reload++}){
                val rows=JSONObject(model.schoolRequest("/me/teaching")).getJSONArray("data")
                (0 until rows.length()).map{rows.getJSONObject(it)}.filter{!it.optBoolean("revoked")}
            }
        }
    }
    val scroll=rememberScrollState()
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(16.dp),
        verticalArrangement=Arrangement.spacedBy(16.dp)) {
        PolishDetailHeader(R.string.profile_title,back)
        Column(Modifier.weight(1f).fillMaxWidth().then(if(editing)Modifier else Modifier.verticalScroll(scroll)),verticalArrangement=Arrangement.spacedBy(16.dp)) {
        AsyncSurface(state,SkeletonShape.Profile){profile->
            val personal=profile.optJSONObject("guardian") ?: profile.optJSONObject("staff")
            val guardian=profile.optJSONObject("guardian")!=null
            val addressKey=if(guardian)"emergencyAddress" else "address"
            val children=profile.optJSONArray("children")
            val child=(0 until (children?.length() ?: 0)).mapNotNull{children?.optJSONObject(it)}.firstOrNull{it.optString("id")==childId}
            if(childId!=null&&child!=null){
                Text(isolate(child.getString("displayName")),style=MaterialTheme.typography.headlineSmall)
                if(editing) {
                    key(child.getInt("revision"),childId,reload) {
                        ChildProfileForm(child,{dirty=it},cancelEdit,Modifier.weight(1f)){body->
                            saving=true
                            try {
                                model.schoolCommand(attempts,"/account/profile","PATCH",body)
                                state=AsyncState.InitialLoading();dirty=false;editing=false;reload++
                            } finally { saving=false }
                        }
                    }
                } else {
                    PolishGroup {
                        ProfileValue(R.string.profile_birth,child.profileString("birthDate"))
                        if(!child.isNull("age"))Text(stringResource(R.string.profile_age,child.getInt("age")),Modifier.padding(16.dp))
                        classes[child.getString("id")]?.let{ProfileValue(R.string.profile_class,it)}
                    }
                    TextButton(onClick={editing=true}){Text(stringResource(R.string.profile_edit))}
                }
            }else{
                Row(Modifier.fillMaxWidth(), verticalAlignment=Alignment.CenterVertically, horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                    SchoolAvatar(profile.profileString("displayName"), size=80.dp)
                    Text(isolate(profile.profileString("displayName").ifBlank{stringResource(R.string.profile_missing)}),modifier=Modifier.weight(1f),style=MaterialTheme.typography.headlineSmall)
                }
                Text(stringResource(when(session.actor.persona){Persona.Admin->R.string.persona_admin;Persona.Teacher->R.string.persona_teacher;Persona.Guardian->R.string.persona_guardian}))
                Text(stringResource(R.string.profile_mine),style=MaterialTheme.typography.titleMedium)
                if(editing&&personal!=null){
                    key(personal.getInt("revision"),reload){
                        PersonalProfileForm(personal,profile.profileString("displayName"),if(guardian)"guardian" else "staff",addressKey,{dirty=it},cancelEdit,Modifier.weight(1f)){body->
                            saving=true
                            try {
                                model.schoolCommand(attempts,"/account/profile","PATCH",body)
                                state=AsyncState.InitialLoading();dirty=false;editing=false;reload++
                            } finally { saving=false }
                        }
                    }
                }else{
                    PolishGroup {
                        ProfileValue(R.string.email,profile.profileString("loginEmail"))
                        ProfileValue(R.string.profile_birth,personal?.profileString("birthDate").orEmpty())
                        ProfileValue(R.string.profile_phone,personal?.profileString("phone").orEmpty())
                        ProfileValue(R.string.profile_address,personal?.profileString(addressKey).orEmpty())
                    }
                    if(personal!=null)TextButton(onClick={editing=true}){Text(stringResource(R.string.profile_edit))}
                    if(guardian){
                        Text(stringResource(R.string.profile_children),style=MaterialTheme.typography.titleMedium)
                        PolishGroup {
                            if(children==null||children.length()==0)Text(stringResource(R.string.empty),Modifier.padding(16.dp))
                            for(i in 0 until (children?.length() ?: 0)){
                                val item=children!!.getJSONObject(i)
                                if(i>0)HorizontalDivider()
                                PolishRow(title=isolate(item.getString("displayName")),subtitle=classes[item.getString("id")]?:item.profileString("birthDate").ifBlank{null},onClick={childId=item.getString("id")})
                            }
                        }
                    }
                    if(session.actor.persona==Persona.Teacher){
                        Text(stringResource(R.string.profile_teaching),style=MaterialTheme.typography.titleMedium)
                        AsyncSurface(teaching,SkeletonShape.Records){rows->
                            PolishGroup {
                                if(rows.isEmpty())Text(stringResource(R.string.profile_no_teaching),Modifier.padding(16.dp))
                                rows.forEachIndexed{index,row->
                                    if(index>0)HorizontalDivider()
                                    val className=row.profileString(if(german)"classNameDe" else "classNameAr")
                                    val subject=row.profileString(if(german)"subjectNameDe" else "subjectNameAr").ifBlank{row.profileString("classCode")}
                                    Column(Modifier.fillMaxWidth().padding(16.dp)){
                                        Text(isolate(className),style=MaterialTheme.typography.titleMedium)
                                        Text(isolate(subject))
                                    }
                                }
                            }
                        }
                    }
                    Text(stringResource(R.string.security),style=MaterialTheme.typography.titleMedium)
                    PolishGroup {
                        PolishRow(title=stringResource(R.string.email_change),onClick={openSecurity("email")})
                        HorizontalDivider()
                        PolishRow(title=stringResource(R.string.password_change),onClick={openSecurity("password")})
                    }
                }
            }
        }
        if(!editing)TextButton(onClick={reload++}){Text(stringResource(R.string.profile_reload))}
        }
        if(discard){
            ProfileDiscardConfirmation(
                onDismiss={discard=false},
                onConfirm={if(!saving){discard=false;dirty=false;editing=false}},
                enabled=!saving,
            )

        }
    }
}

@Composable
private fun ProfileValue(label:Int,value:String){
    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
        Text(stringResource(label),style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        Text(isolate(value.ifBlank{stringResource(R.string.profile_missing)}),style=MaterialTheme.typography.bodyLarge)
    }
}

private fun JSONObject.profileString(key:String)=if(isNull(key))"" else optString(key)
private fun nullable(value:String):Any=value.trim().takeIf{it.isNotEmpty()} ?: JSONObject.NULL

@Composable
private fun ProfileDate(value:String, change:(String)->Unit){
    val context=LocalContext.current
    Text(stringResource(R.string.profile_birth))
    TextButton(onClick={
        val initial=runCatching { LocalDate.parse(value) }.getOrDefault(LocalDate.now())
        DatePickerDialog(context,{_,year,month,day->change(LocalDate.of(year,month+1,day).toString())},
            initial.year,initial.monthValue-1,initial.dayOfMonth).apply{
            datePicker.maxDate=System.currentTimeMillis()
            datePicker.minDate=Calendar.getInstance().apply{clear();set(1900,0,1)}.timeInMillis
        }.show()
    }){Text(value.ifBlank{stringResource(R.string.profile_choose_date)})}
    if(value.isNotEmpty())TextButton(onClick={change("")}){Text(stringResource(R.string.profile_clear))}
}

// Edit actions stay outside the scrolling fields. The IME may resize the fields,
// but it must not scroll the only save/discard controls out of reach.
@Composable
private fun ProfileEditLayout(modifier:Modifier,cancel:()->Unit,fields:@Composable ()->Unit,action:@Composable ()->Unit){
    BoxWithConstraints(modifier.fillMaxWidth()){
        val scroll = rememberScrollState()
        // Keep one scroll owner. When less than four minimum action targets fit,
        // or at full accessibility font scale, the actions follow the fields.
        val inFlow = !constraints.hasBoundedHeight || maxHeight < 48.dp * 4 || LocalDensity.current.fontScale >= 2f
        Column(Modifier.fillMaxWidth().then(if(inFlow)Modifier.verticalScroll(scroll) else Modifier),
            verticalArrangement=Arrangement.spacedBy(12.dp)){
            Column(Modifier.fillMaxWidth().then(if(inFlow)Modifier else Modifier.weight(1f).verticalScroll(scroll)),
                verticalArrangement=Arrangement.spacedBy(12.dp)){ fields() }
            HorizontalDivider()
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp)){
                TextButton(onClick=cancel,modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.cancel))}
                Column(Modifier.weight(1f)){action()}
            }
        }
    }
}

@Composable
private fun PersonalProfileForm(row:JSONObject,displayName:String,kind:String,addressKey:String,changed:(Boolean)->Unit,cancel:()->Unit,modifier:Modifier,save:suspend(JSONObject)->Unit){
    var name by remember { mutableStateOf(displayName) }
    var birth by remember { mutableStateOf(row.profileString("birthDate")) }
    var phone by remember { mutableStateOf(row.profileString("phone")) }
    var address by remember { mutableStateOf(row.profileString(addressKey)) }
    LaunchedEffect(name,birth,phone,address){changed(name!=displayName||birth!=row.profileString("birthDate")||phone!=row.profileString("phone")||address!=row.profileString(addressKey))}
    ProfileEditLayout(modifier,cancel,fields={
        OutlinedTextField(name,{name=it},label={Text(stringResource(R.string.profile_name))},modifier=Modifier.fillMaxWidth(),singleLine=true,shape=SchoolInputShape())
        ProfileDate(birth){birth=it}
        OutlinedTextField(phone,{phone=it},label={Text(stringResource(R.string.profile_phone))},modifier=Modifier.fillMaxWidth(),singleLine=true,shape=SchoolInputShape())
        OutlinedTextField(address,{address=it},label={Text(stringResource(R.string.profile_address))},modifier=Modifier.fillMaxWidth(),shape=SchoolInputShape())
    }){
        SchoolSubmit(name.trim().length in 1..200&&phone.trim().length<=48&&address.trim().length<=500,R.string.profile_save,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
            save(JSONObject().put("kind",kind).put("displayName",name.trim()).put("revision",row.getInt("revision"))
                .put("birthDate",nullable(birth)).put("phone",nullable(phone)).put(addressKey,nullable(address)))
        }
    }
}

@Composable
private fun ChildProfileForm(row:JSONObject,changed:(Boolean)->Unit,cancel:()->Unit,modifier:Modifier,save:suspend(JSONObject)->Unit){
    var name by remember { mutableStateOf(row.getString("displayName")) }
    var birth by remember { mutableStateOf(row.profileString("birthDate")) }
    LaunchedEffect(name,birth){changed(name!=row.getString("displayName")||birth!=row.profileString("birthDate"))}
    ProfileEditLayout(modifier,cancel,fields={
        OutlinedTextField(name,{name=it},label={Text(stringResource(R.string.profile_name))},modifier=Modifier.fillMaxWidth(),singleLine=true,shape=SchoolInputShape())
        ProfileDate(birth){birth=it}
        if(!row.isNull("age"))Text(stringResource(R.string.profile_age,row.getInt("age")))
    }){
        SchoolSubmit(name.trim().length in 1..200,R.string.profile_save,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
            save(JSONObject().put("kind","child").put("id",row.getString("id")).put("revision",row.getInt("revision"))
                .put("displayName",name.trim()).put("birthDate",nullable(birth)))
        }
    }
}
