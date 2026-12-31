package de.madrasty.app.school

import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.RadioButton
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.window.DialogProperties
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SchoolToggleRow
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolSearchField
import de.madrasty.app.ui.SchoolInputShape
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.ExistingAdminAccount
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.PasswordField
import de.madrasty.app.identity.meetsNewPasswordRequirements
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.formatSchoolDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.PolishScopeSheet
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.SkeletonShape
import java.io.IOException
import java.time.Instant
import java.time.LocalDate

@Composable
private fun StaffFeedback(text:Int){
    Text(stringResource(text),Modifier.semantics { liveRegion=LiveRegionMode.Polite },
        style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
}

@Composable
private fun StaffContactField(label:Int,value:String,keyboard:KeyboardType,enabled:Boolean=true,
    modifier:Modifier=Modifier,error:Int?=null,edit:(String)->Unit){
    OutlinedTextField(value,edit,modifier.fillMaxWidth().heightIn(min=56.dp),label={Text(stringResource(label))},
        shape=SchoolInputShape(),colors=SchoolInputColors(),singleLine=true,enabled=enabled,
        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),
        isError=error!=null,supportingText=error?.let { labelId -> { StaffFeedback(labelId) } },
        keyboardOptions=KeyboardOptions(keyboardType=keyboard))
}

private val actionLabels = mapOf(
    "attendance.read" to R.string.assignment_attendance_read, "attendance.mark" to R.string.assignment_attendance_mark,
    "attendance.approve" to R.string.assignment_attendance_approve, "academics.plan" to R.string.assignment_academics_plan,
    "academics.log" to R.string.assignment_academics_log, "academics.grade" to R.string.assignment_academics_grade,
    "academics.publish" to R.string.assignment_academics_publish, "comms.class" to R.string.assignment_comms_class,
)

private data class StaffProfileExit(val restore:FocusRequester?,val leave:()->Unit)

private data class StaffBrowseScope(val assigning:Boolean,val query:String)

private data class NativeStaffProvisionReceipt(val accountId:String,val staffId:String,val role:String,val displayName:String,val classId:String?,val yearId:String?)

@Composable
fun StaffAssignmentsScreen(model: IdentityViewModel, initial: SchoolWorkTarget.ClassAssignment? = null,
    canCreateAdmin: Boolean = false, canEditStaff: Boolean = true, openSecurity: (() -> Unit)? = null, openTimetable:(()->Unit)?=null, close: () -> Unit) {
    key(model.session?.actor,initial){
        StaffAssignmentsContent(model,initial,canCreateAdmin,canEditStaff,openSecurity,openTimetable,close)
    }
}

@Composable
private fun StaffAssignmentsContent(model:IdentityViewModel,initial:SchoolWorkTarget.ClassAssignment?,
    canCreateAdmin:Boolean,canEditStaff:Boolean,openSecurity:(()->Unit)?,openTimetable:(()->Unit)?,close:()->Unit){
    if (!canEditStaff) {
        Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter) {
            Column(Modifier.widthIn(max=640.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement=Arrangement.spacedBy(16.dp)) {
                DirectStaffAccountForm(model,"teacher",false,cancel=close,standalone=true) {}
            }
        }
        return
    }
    val commands = remember { mutableMapOf<String, Pair<String, String>>() }
    var reload by remember { mutableStateOf(0) }
    var assigning by remember(initial) { mutableStateOf(initial != null) }
    var query by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<JSONObject?>(null) }
    var newStaff by remember { mutableStateOf<String?>(null) }
    var people by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var next by remember { mutableStateOf<String?>(null) }
    val browseCoroutine=rememberCoroutineScope()
    var peopleScope by remember{mutableStateOf<StaffBrowseScope?>(null)}
    var confirmedAt by remember{mutableStateOf<String?>(null)}
    var pagePending by remember{mutableStateOf(false)}
    var pageFailure by remember{mutableStateOf(false)}
    fun liveStaffScope()=StaffBrowseScope(assigning,query)
    val staffScope=liveStaffScope()
    val visiblePeople=if(peopleScope==staffScope)people else AsyncState.InitialLoading(SkeletonShape.Directory)
    val activeProvisionMode=when{
        newStaff=="teacher"->"teacher"
        newStaff=="admin"&&canCreateAdmin->"admin"
        newStaff=="choose"&&canCreateAdmin->"choose"
        newStaff=="existing"&&canCreateAdmin->"existing"
        else->null
    }
    val teacherOpener=remember{FocusRequester()}
    val adminOpener=remember{FocusRequester()}
    val provisioningReceiptFocus=remember{FocusRequester()}
    val browseScroll=rememberScrollState()
    var roleReturnFocus by remember{mutableStateOf<String?>(null)}
    var provisioningCreated by remember{mutableStateOf(false)}
    var provisionedTeacher by remember{mutableStateOf(false)}
    var provisionReceipt by remember{mutableStateOf<NativeStaffProvisionReceipt?>(null)}
    var confirmedNewStaff by remember{mutableStateOf<AsyncState<JSONObject>?>(null)}
    var confirmAttempt by remember{mutableStateOf(0)}
    var confirmedVersion by remember{mutableStateOf<Pair<Int,Int>?>(null)}
    var assignmentContext by remember{mutableStateOf<NativeStaffProvisionReceipt?>(null)}
    var assignmentExistingStaffId by remember{mutableStateOf<String?>(null)}
    var existingAssignmentProfile by remember{mutableStateOf<AsyncState<JSONObject>?>(null)}
    var existingAssignmentVersion by remember{mutableStateOf<Pair<String,Int>?>(null)}
    LaunchedEffect(assignmentExistingStaffId,reload){
        val id=assignmentExistingStaffId?:return@LaunchedEffect
        existingAssignmentProfile=AsyncState.InitialLoading(SkeletonShape.Detail)
        val result=assignmentLoad({reload++}){
            val row=decodeData(model.schoolRequest("/school/staff/"+id)){it as JSONObject}.data
            check(row.optString("id")==id&&row.optString("role")=="teacher"&&!row.optBoolean("disabled")&&!row.isNull("accountId"))
            row
        }
        if(assignmentExistingStaffId==id){existingAssignmentVersion=id to reload;existingAssignmentProfile=result}
    }
    val exactCreated=(confirmedNewStaff as? AsyncState.Ready)?.content?.takeIf{row->
        if(confirmedVersion!=(reload to confirmAttempt))return@takeIf false
        val receipt=provisionReceipt
        receipt!=null&&row.optString("id")==receipt.staffId&&row.optString("accountId")==receipt.accountId&&row.optString("role")=="teacher"&&!row.optBoolean("disabled")
    }
    LaunchedEffect(provisionReceipt,confirmAttempt,reload){
        val receipt=provisionReceipt?.takeIf{it.role=="teacher"}?:return@LaunchedEffect
        confirmedNewStaff=AsyncState.InitialLoading(SkeletonShape.Detail)
        val read=assignmentLoad({confirmAttempt++}){
            val row=decodeData(model.schoolRequest("/school/staff/"+receipt.staffId)){it as JSONObject}.data
            if(row.optString("id")!=receipt.staffId||row.optString("accountId")!=receipt.accountId||row.optString("role")!="teacher"||row.optBoolean("disabled"))
                throw IllegalStateException("Unconfirmed staff provisioning profile")
            row
        }
        if(provisionReceipt==receipt){confirmedVersion=reload to confirmAttempt;confirmedNewStaff=read}
    }

    var existingGranted by remember{mutableStateOf(false)}
    var profileDirty by remember{mutableStateOf(false)}
    var profilePending by remember{mutableStateOf(false)}
    var lifecyclePending by remember{mutableStateOf(false)}
    var profileExit by remember{mutableStateOf<StaffProfileExit?>(null)}
    var restoreProfileFocus by remember{mutableStateOf<FocusRequester?>(null)}
    val profileBackFocus=remember{FocusRequester()}
    val profileSearchFocus=remember{FocusRequester()}
    val profileModeFocus=remember{FocusRequester()}
    val assignmentModeFocus=remember{FocusRequester()}
    val profileSavedReceipt=remember{FocusRequester()}
    var profileOpener by remember{mutableStateOf<FocusRequester?>(null)}
    var receiptVersion by remember{mutableStateOf(0)}
    var profileResetEpoch by remember{mutableStateOf(0)}
    var assignmentResetVersion by remember{mutableStateOf(0)}
    val profileBusy=profilePending||lifecyclePending
    val taskCanEdit=visiblePeople is AsyncState.Ready&&!profileBusy
    fun profileNavExit(opener:FocusRequester?=null,commit:()->Unit){
        if(profilePending||lifecyclePending)return
        if(profileDirty)profileExit=StaffProfileExit(opener,commit)
        else commit()
    }
    fun resetProfileSelection(){profileDirty=false;selected=null;receiptVersion=0}
    fun refreshProfile(){profileDirty=false;profileResetEpoch++;reload++}
    fun onProfileSaved(updated:JSONObject){profileDirty=false;selected=updated;receiptVersion++;reload++}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val clearForm:()->Unit={roleReturnFocus=if(activeProvisionMode=="teacher")"teacher" else "admin";newStaff=null}
    val saved:()->Unit={
        existingGranted=activeProvisionMode=="existing"
        provisionedTeacher=activeProvisionMode=="teacher"
        provisioningCreated=activeProvisionMode=="teacher"||activeProvisionMode=="admin"||existingGranted
        selected=null;newStaff=null;search="";query="";reload++
    }
    val directSaved:(NativeStaffProvisionReceipt)->Unit={receipt->
        provisionReceipt=receipt;assignmentContext=null;confirmedNewStaff=null;saved()
    }
    LaunchedEffect(canCreateAdmin){
        if(!canCreateAdmin&&newStaff in setOf("choose","admin","existing"))newStaff=null
    }
    BackHandler(enabled=activeProvisionMode==null,onBack={profileNavExit(profileBackFocus,close)})
    if(activeProvisionMode!=null){
        Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter){
            Column(Modifier.widthIn(max=640.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement=Arrangement.spacedBy(16.dp)){
                if(activeProvisionMode=="choose"){
                    ActiveTask()
                    BackHandler(onBack=clearForm)
                    Text(stringResource(R.string.staff_add_admin),Modifier.semantics { heading() },style=MaterialTheme.typography.headlineMedium)
                    SchoolButton(stringResource(R.string.staff_existing_account),onClick={newStaff="existing"},modifier=Modifier.fillMaxWidth())
                    SchoolButton(stringResource(R.string.staff_new_account),onClick={newStaff="admin"},
                        modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary)
                    SchoolButton(stringResource(R.string.cancel),onClick=clearForm,modifier=Modifier.fillMaxWidth())
                }else if(activeProvisionMode=="existing"){
                    ExistingAdminAccount(model,clearForm,saved)
                }else key(activeProvisionMode){
                    DirectStaffAccountForm(model,activeProvisionMode,true,cancel=clearForm,saved=directSaved)
                }
            }
        }
        return
    }
    LaunchedEffect(roleReturnFocus,people,windowFocused){
        if(windowFocused&&visiblePeople !is AsyncState.Forbidden&&roleReturnFocus!=null){
            withFrameNanos{}
            when(roleReturnFocus){
                "teacher"->teacherOpener.requestFocus()
                "admin"->if(canCreateAdmin)adminOpener.requestFocus()
            }
            roleReturnFocus=null
        }
    }
    LaunchedEffect(provisioningCreated,windowFocused){
        if(provisioningCreated&&windowFocused){withFrameNanos{};provisioningReceiptFocus.requestFocus()}
    }
    LaunchedEffect(restoreProfileFocus,windowFocused){
        if(windowFocused)restoreProfileFocus?.let{focus->
            withFrameNanos{}
            if(!runCatching { focus.requestFocus() }.getOrDefault(false))profileBackFocus.requestFocus()
            restoreProfileFocus=null
        }
    }
    LaunchedEffect(receiptVersion,windowFocused){
        if(windowFocused&&receiptVersion>0){withFrameNanos{};profileSavedReceipt.requestFocus()}
    }
    LaunchedEffect(reload,staffScope) {
        val captured=staffScope
        val old=if(peopleScope==captured)(people as? AsyncState.WithContent)?.content else null
        val previousAt=if(peopleScope==captured)confirmedAt else null
        val retryRead:()->Unit={profileNavExit(profileBackFocus,::refreshProfile)}
        if(peopleScope!=captured){selected=null;next=null;confirmedAt=null}
        peopleScope=captured;pageFailure=false
        people=if(old!=null)AsyncState.Refreshing(old,previousAt) else AsyncState.InitialLoading(SkeletonShape.Directory)
        val outcome=try{
            val page=staffPage(model,captured.query)
            if(liveStaffScope()==captured){
                next=page.nextCursor
                selected=page.data.firstOrNull{it.getString("id")==selected?.optString("id")}
                confirmedAt=Instant.now().toString()
            }
            if(page.data.isEmpty())AsyncState.Empty(filtered=query.isNotBlank()) else AsyncState.Ready(page.data)
        }catch(error:CancellationException){throw error}
        catch(error:Exception){when{
            error is HttpFailure&&error.status in listOf(401,403,404)->{
                if(liveStaffScope()==captured){selected=null;profileDirty=false;receiptVersion=0;next=null;confirmedAt=null};AsyncState.Forbidden()
            }
            old!=null&&previousAt!=null->AsyncState.Stale(old,previousAt,retryRead)
            error is IOException&&error !is HttpFailure->AsyncState.Offline(retryRead)
            else->AsyncState.Error(retryRead)
        }}
        if(liveStaffScope()==captured)people=outcome
    }
    fun loadStaffPage(){
        if(pagePending||visiblePeople !is AsyncState.Ready)return
        val captured=staffScope
        val generation=reload
        val cursor=next?:return
        val base=visiblePeople.content
        pagePending=true;pageFailure=false
        browseCoroutine.launch{
            try{
                val page=staffPage(model,captured.query,cursor)
                if(peopleScope==captured&&liveStaffScope()==captured&&reload==generation&&next==cursor){
                    next=page.nextCursor
                    people=AsyncState.Ready((base+page.data).distinctBy{it.getString("id")})
                }
            }catch(error:CancellationException){throw error}
            catch(error:Exception){
                if(peopleScope==captured&&liveStaffScope()==captured&&reload==generation&&next==cursor){
                    if(error is HttpFailure&&error.status in listOf(401,403,404)){
                        selected=null;profileDirty=false;receiptVersion=0;next=null;confirmedAt=null;people=AsyncState.Forbidden()
                    }else pageFailure=true
                }
            }finally{pagePending=false}
        }
    }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(browseScroll).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        PolishDetailHeader(R.string.staff_assignments,onBack={profileNavExit(profileBackFocus,close)},backEnabled=!profileBusy,
            backModifier=Modifier.focusRequester(profileBackFocus))
        if(provisioningCreated){
            Text(stringResource(if(existingGranted)R.string.admin_membership_granted else R.string.saved),Modifier.focusRequester(provisioningReceiptFocus).focusable().semantics { liveRegion=LiveRegionMode.Polite },
                style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurface)
            if(provisionedTeacher&&provisionReceipt!=null){
                Text(fm("Die Anmeldedaten wurden direkt erstellt. Es wurde keine Einladung gesendet.","تم إنشاء بيانات الدخول مباشرة، ولم تُرسل دعوة."),style=MaterialTheme.typography.bodyMedium)
                val confirmed=exactCreated
                if(confirmed!=null){
                    Text(isolate(confirmed.getString("displayName")),Modifier.testTag("staff-provision-confirmed-name"),style=MaterialTheme.typography.titleMedium)
                    Text(fm("Vervollständige Klassen, Fächer und erforderliche Zugriffsrechte der Lehrkraft.","أكمل تكليف المدرس والفصول والصلاحيات اللازمة."),style=MaterialTheme.typography.bodyMedium)
                    if(!assigning){
                        SchoolButton(stringResource(R.string.staff_assignments),onClick={profileNavExit(profileBackFocus){assignmentExistingStaffId=null;assignmentContext=provisionReceipt;assigning=true}},enabled=!profileBusy)
                        openTimetable?.let{open->SchoolButton(fm("Wochenplan öffnen","فتح الجدول الدراسي"),onClick={profileNavExit(profileBackFocus,open)},enabled=!profileBusy)}
                    }
                }else confirmedNewStaff?.let{AsyncSurface(it,SkeletonShape.Detail){}}
            }
        }
        if(receiptVersion>0&&!assigning){
            Text(stringResource(R.string.saved),Modifier.focusRequester(profileSavedReceipt).focusable().semantics { liveRegion=LiveRegionMode.Polite },
                style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurface)
        }
        TabRow(selectedTabIndex=if(assigning)1 else 0){
            Tab(selected=!assigning,enabled=!profileBusy,modifier=Modifier.focusRequester(profileModeFocus),
                onClick={if(assigning)profileNavExit(profileModeFocus){resetProfileSelection();assignmentContext=null;assignmentExistingStaffId=null;existingAssignmentProfile=null;assigning=false}},
                text={Text(stringResource(R.string.staff_profiles))})
            Tab(selected=assigning,enabled=!profileBusy,modifier=Modifier.focusRequester(assignmentModeFocus),
                onClick={if(!assigning)profileNavExit(assignmentModeFocus){resetProfileSelection();assigning=true}},
                text={Text(stringResource(R.string.class_assignments))})
        }
        val applySearch:()->Unit={profileNavExit(profileSearchFocus){resetProfileSelection();if(assigning)assignmentResetVersion++;query=search.trim()}}
        SchoolSearchField(R.string.staff_find,search,{search=it.take(120)},
            onClear={profileNavExit(profileSearchFocus){resetProfileSelection();if(assigning)assignmentResetVersion++;search="";query=""}},
            enabled=!profileBusy,inputModifier=Modifier.focusRequester(profileSearchFocus),onSearch=applySearch)
        SchoolButton(stringResource(R.string.staff_search),onClick=applySearch,enabled=!profileBusy)
        if(!assigning&&visiblePeople !is AsyncState.Forbidden){
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                SchoolButton(stringResource(R.string.staff_add),onClick={profileNavExit(teacherOpener){
                    resetProfileSelection();provisioningCreated=false;provisionReceipt=null;confirmedNewStaff=null;assignmentContext=null;roleReturnFocus=null;newStaff="teacher"
                }},modifier=Modifier.focusRequester(teacherOpener),variant=SchoolButtonVariant.Primary,enabled=!profileBusy)
                if(canCreateAdmin){
                    SchoolButton(stringResource(R.string.staff_add_admin),onClick={profileNavExit(adminOpener){
                        resetProfileSelection();provisioningCreated=false;provisionReceipt=null;confirmedNewStaff=null;assignmentContext=null;roleReturnFocus=null;newStaff="choose"
                    }},modifier=Modifier.focusRequester(adminOpener).testTag("staff-create-admin-role"),enabled=!profileBusy)
                }
            }
        }
        if(assigning){
            val context=assignmentContext
            val existingId=assignmentExistingStaffId
            val preferred=if(existingId!=null)(existingAssignmentProfile as? AsyncState.Ready)?.content?.takeIf{existingAssignmentVersion==(existingId to reload)&&it.optString("id")==existingId} else exactCreated?.takeIf{context!=null&&it.optString("id")==context.staffId}
            val teachers=((visiblePeople as? AsyncState.Ready)?.content?.filterNot{it.isNull("accountId")||it.getBoolean("disabled")}.orEmpty()+listOfNotNull(preferred)).distinctBy{it.getString("id")}
            val destination=context?.let{receipt->if(receipt.classId!=null&&receipt.yearId!=null)SchoolWorkTarget.ClassAssignment(receipt.classId,receipt.yearId)else null}?:initial
            if(preferred!=null&&existingId!=null)PolishGroup{
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(fm("Ausgewählte Lehrkraft","المدرس المحدد"),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(isolate(preferred.getString("displayName")),Modifier.testTag("staff-assignment-context-name"),style=MaterialTheme.typography.titleMedium)
                    Text(fm("Wähle Schuljahr und Klasse, um den Einsatz zu ergänzen.","اختر السنة الدراسية والفصل لإكمال التكليف."),style=MaterialTheme.typography.bodyMedium)
                }
            }
            if((context==null&&existingId==null)||preferred!=null)ClassAssignments(model,commands,teachers,destination,teacherState=visiblePeople,requestScopeExit=::profileNavExit,
                assignmentResetVersion=assignmentResetVersion,onAssignmentDirty={profileDirty=it},onAssignmentPending={profilePending=it},preferredStaffId=preferred?.getString("id"))
            else (if(existingId!=null)existingAssignmentProfile else confirmedNewStaff)?.let{AsyncSurface(it,SkeletonShape.Detail){}}
        }
        if(!assigning)AsyncSurface(visiblePeople) { rows ->
                PolishGroup {
                    rows.forEach { row -> key(row.getString("id")){
                        val rowFocus=remember{FocusRequester()}
                        val assignmentToday=row.optJSONObject("assignmentToday")
                        val missingAssignment=if(visiblePeople is AsyncState.Ready&&assignmentToday?.optString("state")=="missing")
                            (if(LocalConfiguration.current.locales[0].language=="ar")"لا يوجد تكليف في " else "Keine Zuordnung am ")+isolate(formatSchoolDate(assignmentToday.getString("asOf"),LocalConfiguration.current.locales[0])) else null
                        PolishRow(title=isolate(row.getString("displayName")),subtitle=listOfNotNull(staffMembershipLabel(row),missingAssignment).joinToString(" · ").ifEmpty{null},
                            selected=selected?.getString("id")==row.getString("id"),enabled=visiblePeople is AsyncState.Ready&&!profileBusy,
                            modifier=Modifier.focusRequester(rowFocus)){
                            if(selected?.getString("id")!=row.getString("id"))profileNavExit(rowFocus){
                                resetProfileSelection();profileOpener=rowFocus;selected=row;newStaff=null
                            }
                        }
                    } }
                }
                selected?.let { row -> key(row.getString("id"),row.optInt("revision")) {
                    val membership=row.optJSONObject("membership")
                    val status=membership?.optString("status")
                    if(visiblePeople is AsyncState.Ready&&rows.firstOrNull{it.optString("id")==row.optString("id")}?.optJSONObject("assignmentToday")?.optString("state")=="missing"&&!row.isNull("accountId")&&!row.optBoolean("disabled")){
                        val assignmentOpener=remember{FocusRequester()}
                        SchoolButton(if(LocalConfiguration.current.locales[0].language=="ar")"إكمال التكليف" else "Zuordnung vervollständigen",modifier=Modifier.focusRequester(assignmentOpener),enabled=!profileBusy,onClick={
                            profileNavExit(assignmentOpener){resetProfileSelection();assignmentContext=null;existingAssignmentProfile=null;assignmentExistingStaffId=row.getString("id");assigning=true;assignmentResetVersion++}
                        })
                    }
                    if(status!="deleted"&&(membership?.optBoolean("wasAdmin")!=true||canCreateAdmin)){
                        key(profileResetEpoch){
                            StaffProfileForm(model,commands,row,canCreateAdmin,enabled=taskCanEdit,canClose=!profileBusy,
                                onDirtyChange={profileDirty=it},onPendingChange={profilePending=it},refresh=::refreshProfile,
                                requestExit=::profileNavExit,close={resetProfileSelection();restoreProfileFocus=profileOpener?:profileBackFocus},
                                saved=::onProfileSaved)
                        }
                    }
                    if (membership?.optBoolean("canManage") == true && status != "deleted") {
                        StaffLifecycleActions(model,commands,row.getString("accountId"),membership,canCreateAdmin,openSecurity,
                            enabled=visiblePeople is AsyncState.Ready&&!profilePending,
                            requestExit={origin,commit->profileNavExit(origin){profileResetEpoch++;commit()}},
                            onLifecyclePending={lifecyclePending=it;if(it)receiptVersion=0},
                            onConfirmed={profileDirty=false;receiptVersion++;reload++},
                            onStale=::refreshProfile)
                    }
                } }
        }
        if(pageFailure)StaffFeedback(R.string.generic_error)
        if(next!=null&&visiblePeople is AsyncState.Ready){
            SchoolButton(stringResource(if(pageFailure)R.string.retry else R.string.staff_more),onClick=::loadStaffPage,
                busy=pagePending,reserveBusy=true,busyLabel=stringResource(R.string.loading))
        }
    }
    profileExit?.let{exit->
        StaffProvisionDiscard(onDismiss={profileExit=null;restoreProfileFocus=exit.restore?:profileBackFocus},
            onConfirm={profileExit=null;profileDirty=false;exit.leave()})
    }
}

@Composable
private fun staffMembershipLabel(row:JSONObject):String? {
    val membership = row.optJSONObject("membership")
    val roles = membership?.optJSONArray("personas")
    if (roles != null) {
        val roleLabels = List(roles.length()) { index ->
            stringResource(when (roles.getString(index)) {
                "admin" -> if (membership.optBoolean("isRoot")) R.string.staff_root_admin else R.string.persona_admin
                "guardian" -> R.string.nav_guardian_role
                else -> R.string.staff_role_teacher
            })
        }
        val state = when (membership.optString("status")) {
            "deleted" -> R.string.staff_deleted
            "disabled" -> R.string.staff_inactive
            else -> if (roleLabels.isEmpty()) R.string.staff_inactive else null
        }
        val label = (roleLabels + listOfNotNull(state?.let { stringResource(it) })).joinToString(" · ")
        return label.ifEmpty{null}
    }
    return null
}

private data class StaffLifecycleSelection(val action:String,val label:Int,val revision:Int)

@Composable
private fun StaffLifecycleActions(model:IdentityViewModel,commands:SchoolCommandAttempts,
    accountId:String,membership:JSONObject,isRoot:Boolean,openSecurity:(()->Unit)?,enabled:Boolean,
    requestExit:(FocusRequester?,()->Unit)->Unit,onLifecyclePending:(Boolean)->Unit,onConfirmed:()->Unit,onStale:()->Unit){
    val scope=rememberCoroutineScope()
    var choice by remember(accountId,membership.getInt("revision")){mutableStateOf<StaffLifecycleSelection?>(null)}
    var busy by remember{mutableStateOf(false)}
    var issue by remember{mutableStateOf<Int?>(null)}
    var reloadNeeded by remember{mutableStateOf(false)}
    var denied by remember{mutableStateOf(false)}
    var lastLauncher by remember{mutableStateOf<FocusRequester?>(null)}
    var restoreLauncher by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val status=membership.getString("status")
    val roles=membership.getJSONArray("personas")
    val adminEnabled=(0 until roles.length()).any{roles.getString(it)=="admin"}
    val actions=buildList{
        if (isRoot && status == "active" && membership.getBoolean("wasAdmin")) {
            add(if(adminEnabled)"adminOff" to R.string.staff_admin_disable else "adminOn" to R.string.staff_admin_enable)
        }
        if(status=="active")add("deactivate" to R.string.account_suspend)
        if(membership.getBoolean("canReactivate"))add("reactivate" to R.string.staff_account_enable)
        add("delete" to R.string.staff_account_delete)
    }
    fun closeChoice(restore:Boolean=true){
        if(!busy){choice=null;restoreLauncher=restore}
    }
    LaunchedEffect(restoreLauncher,windowFocused){
        if(restoreLauncher&&windowFocused){withFrameNanos{};lastLauncher?.let{launcherFocus->launcherFocus.requestFocus()};restoreLauncher=false}
    }
    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        actions.forEach{(action,label)->key(action){
            val launcher=remember{FocusRequester()}
            SchoolButton(label=stringResource(label),onClick={
                if(!busy&&enabled)requestExit(launcher){
                    lastLauncher=launcher;issue=null;reloadNeeded=false;denied=false
                    choice=StaffLifecycleSelection(action,label,membership.getInt("revision"))
                }
            },enabled=enabled&&!busy,modifier=Modifier.focusRequester(launcher))
        }}
    }
    choice?.let{snapshot->
        val title=stringResource(snapshot.label)
        val cancelLabel=stringResource(R.string.cancel)
        val retryLabel=stringResource(R.string.retry)
        val securityLabel=stringResource(R.string.security)
        val guidance=if(snapshot.action=="delete")stringResource(R.string.staff_delete_explanation)else null
        val safeFocus=remember{FocusRequester()}
        val errorFocus=remember{FocusRequester()}
        val destructive=snapshot.action in setOf("adminOff","deactivate","delete")
        AlertDialog(
            onDismissRequest={closeChoice()},
            shape=RoundedCornerShape(28.dp),
            properties=DialogProperties(dismissOnBackPress=!busy,dismissOnClickOutside=false),
            title={Text(title)},
            text={
                val dialogFocused=LocalWindowInfo.current.isWindowFocused
                Column(verticalArrangement=Arrangement.spacedBy(12.dp)){
                    guidance?.let{Text(it)}
                    issue?.let{problem->
                        Column(Modifier.focusRequester(errorFocus).focusable()){
                            StaffFeedback(problem)
                        }
                    }
                    if(denied&&openSecurity!=null)SchoolButton(securityLabel,onClick={
                        if(!busy){closeChoice(restore=false);openSecurity()}
                    },enabled=!busy)
                }
                LaunchedEffect(issue,busy,dialogFocused){
                    if(issue!=null&&!busy&&dialogFocused){withFrameNanos{};errorFocus.requestFocus()}
                }
            },
            confirmButton={
                val dialogFocused=LocalWindowInfo.current.isWindowFocused
                var defaultAssigned by remember{mutableStateOf(false)}
                FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    SchoolButton(cancelLabel,onClick={closeChoice()},enabled=!busy,modifier=Modifier.focusRequester(safeFocus)
                        .focusProperties{canFocus=!busy})
                    if(reloadNeeded)SchoolButton(retryLabel,onClick={if(!busy){closeChoice(restore=false);onStale()}},enabled=!busy)
                    else SchoolButton(label=stringResource(snapshot.label),enabled=enabled&&!denied,
                        variant=if(destructive)SchoolButtonVariant.Destructive else SchoolButtonVariant.Primary,busy=busy,reserveBusy=true,
                        onClick={
                            if(busy||!enabled||membership.getInt("revision")!=snapshot.revision||reloadNeeded||denied)return@SchoolButton
                            busy=true;issue=null;onLifecyclePending(true)
                            scope.launch{
                                try{
                                    val body=JSONObject().put("revision",snapshot.revision)
                                    val result=if(snapshot.action=="adminOff"||snapshot.action=="adminOn")
                                        model.schoolCommand(commands, "/staff/$accountId/admin-membership", "PATCH",body.put("enabled",snapshot.action=="adminOn"))
                                    else model.schoolCommand(commands, "/staff/$accountId/account-lifecycle", "POST",body.put("action",snapshot.action))
                                    check(result.has("revision"))
                                    choice=null;onConfirmed()
                                }catch(error:CancellationException){throw error}
                                catch(error:Exception){
                                    issue=when{
                                        error is HttpFailure&&(error.code=="stale_revision"||error.status==409||error.status==404)->{
                                            reloadNeeded=true;R.string.conflict
                                        }
                                        error is HttpFailure&&error.status in listOf(401,403)->{denied=true;R.string.forbidden}
                                        error is IOException&&error !is HttpFailure->R.string.offline
                                        else->R.string.generic_error
                                    }
                                }finally{busy=false;onLifecyclePending(false)}
                            }
                        })
                }
                LaunchedEffect(dialogFocused,busy){
                    if(dialogFocused&&!busy&&!defaultAssigned){withFrameNanos{};defaultAssigned=safeFocus.requestFocus()}
                }
            },
        )
    }
}

private suspend fun staffPage(model: IdentityViewModel, query: String, cursor: String? = null) =
    decodeData(model.schoolRequest("/school/staff?limit=100&query=${Uri.encode(query)}" +
        (cursor?.let { "&cursor=$it" } ?: ""))) { value -> (value as JSONArray).objects() }

@Composable
private fun StaffProvisionDiscard(onDismiss:()->Unit,onConfirm:()->Unit){
    val title=stringResource(R.string.profile_discard)
    val cancelLabel=stringResource(R.string.cancel)
    val discardLabel=stringResource(R.string.publish_discard_changes)
    val safeFocus=remember{FocusRequester()}
    AlertDialog(
        modifier=Modifier.testTag("staff-provision-discard"),
        onDismissRequest=onDismiss,shape=RoundedCornerShape(28.dp),
        properties=DialogProperties(dismissOnClickOutside=false),text={Text(title)},
        confirmButton={
            val dialogFocused=LocalWindowInfo.current.isWindowFocused
            var defaultAssigned by remember{mutableStateOf(false)}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),verticalArrangement=Arrangement.spacedBy(12.dp)){
                SchoolButton(cancelLabel,onClick=onDismiss,modifier=Modifier.focusRequester(safeFocus)
                    .focusProperties{canFocus=true}.sizeIn(minWidth=48.dp,minHeight=48.dp))
                SchoolButton(discardLabel,onClick=onConfirm,variant=SchoolButtonVariant.Destructive)
            }
            LaunchedEffect(dialogFocused){
                if(dialogFocused&&!defaultAssigned){withFrameNanos{};defaultAssigned=safeFocus.requestFocus()}
            }
        },
    )
}

/** Use the same direct Auth provisioning endpoint as the web client. Passwords
 * stay in ephemeral form state, never in the idempotency-attempt map. */
@Composable
private fun DirectStaffAccountForm(model: IdentityViewModel, role: String,
    canAssignClass: Boolean, cancel: (() -> Unit)? = null, standalone:Boolean=false, saved: (NativeStaffProvisionReceipt) -> Unit) {
    ActiveTask()
    val language = if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar"
    var saving by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var repeatedPassword by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var locale by remember { mutableStateOf(language) }
    var assign by remember { mutableStateOf(false) }
    var year by remember { mutableStateOf("") }
    var classroom by remember { mutableStateOf("") }
    var yearRetry by remember { mutableStateOf(0) }
    var classRetry by remember { mutableStateOf(0) }
    var confirmedClassYear by remember { mutableStateOf("") }
    var years by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var classes by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var baselineLocale by remember { mutableStateOf(language) }
    var serverField by remember { mutableStateOf<String?>(null) }
    var errorAttempt by remember { mutableStateOf(0) }
    var receipt by remember { mutableStateOf(false) }
    var createdReceipt by remember{mutableStateOf<NativeStaffProvisionReceipt?>(null)}
    var showDiscard by remember { mutableStateOf(false) }
    var restoreBack by remember { mutableStateOf(false) }
    val cancelFocus=remember{FocusRequester()}
    val backFocus=remember{FocusRequester()}
    val nameFocus=remember{FocusRequester()}
    val emailFocus=remember{FocusRequester()}
    val passwordFocus=remember{FocusRequester()}
    val repeatFocus=remember{FocusRequester()}
    val phoneFocus=remember{FocusRequester()}
    val receiptFocus=remember{FocusRequester()}
    val focused=LocalWindowInfo.current.isWindowFocused
    val dirty=name.isNotEmpty()||email.isNotEmpty()||password.isNotEmpty()||repeatedPassword.isNotEmpty()||phone.isNotEmpty()||
        locale!=baselineLocale||assign
    val requestExit:()->Unit = {
        if(!saving){
            if(dirty)showDiscard=true
            else cancel?.invoke()
        }
    }
    BackHandler(enabled=standalone,onBack=requestExit)
    BackHandler(enabled=!standalone&&cancel!=null,onBack=requestExit)
    LaunchedEffect(restoreBack,focused){
        if(restoreBack&&focused){withFrameNanos{};if(standalone)backFocus.requestFocus() else cancelFocus.requestFocus();restoreBack=false}
    }
    LaunchedEffect(receipt,focused){
        if(standalone&&receipt&&focused){withFrameNanos{};receiptFocus.requestFocus()}
    }
    LaunchedEffect(serverField,errorAttempt,saving){
        if(!saving)when(serverField){
            "displayName"->nameFocus.requestFocus()
            "email"->emailFocus.requestFocus()
            "password"->passwordFocus.requestFocus()
            "workPhone"->phoneFocus.requestFocus()
            "confirmPassword"->repeatFocus.requestFocus()
            else->Unit
        }
    }
    fun markEdited(field:String){
        receipt=false;createdReceipt=null
        if(serverField==field)serverField=null
    }
    LaunchedEffect(role,canAssignClass,assign,yearRetry) {
        if(role=="teacher"&&canAssignClass&&assign) years = assignmentLoad({ yearRetry++ }) {
            model.records("/school/years").filter { it.getString("state") != "closed" }
        }
    }
    LaunchedEffect(role,canAssignClass,assign,year,classRetry) {
        if(role=="teacher"&&canAssignClass&&assign&&year.isNotEmpty()){
            val requestedYear=year
            classes=AsyncState.InitialLoading()
            confirmedClassYear=""
            val read=assignmentLoad({classRetry++}){
                model.records("/school/classes?yearId=${Uri.encode(requestedYear)}&limit=100")
            }
            if(assign&&year==requestedYear){
                classes=read
                if(read is AsyncState.Ready)confirmedClassYear=requestedYear
            }
        }
    }
    if(standalone){
        SchoolButton(stringResource(R.string.back),onClick=requestExit,enabled=!saving,modifier=Modifier.focusRequester(backFocus))
        Text(stringResource(R.string.staff_assignments),Modifier.semantics { heading() },style=MaterialTheme.typography.headlineMedium)
    }else HorizontalDivider()
    Text(stringResource(R.string.staff_create_account),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
    Text(stringResource(if (role == "admin") R.string.staff_role_admin else R.string.staff_role_teacher))
    val validEmail=android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()
    OutlinedTextField(name,{name=it.take(200);markEdited("displayName")},Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(nameFocus),
        label={Text(stringResource(R.string.staff_name))},shape=SchoolInputShape(),colors=SchoolInputColors(),enabled=!saving,singleLine=true,
        isError=serverField=="displayName",supportingText=if(serverField=="displayName"){{StaffFeedback(R.string.profile_invalid)}}else null)
    StaffContactField(R.string.staff_email,email,KeyboardType.Email,!saving,Modifier.focusRequester(emailFocus),
        error=if(serverField=="email"||(email.isNotBlank()&&!validEmail))R.string.staff_provision_email else null) { email=it.take(254);markEdited("email") }
    PasswordField(password, { password=it.take(128);markEdited("password") }, R.string.password, !saving,
        modifier=Modifier.focusRequester(passwordFocus),error=if(serverField=="password")R.string.password_requirements else null)
    Text(stringResource(R.string.password_requirements), style = MaterialTheme.typography.bodySmall)
    PasswordField(repeatedPassword, { repeatedPassword=it.take(128);markEdited("confirmPassword") }, R.string.password_repeat, !saving,
        modifier=Modifier.focusRequester(repeatFocus),error=if(repeatedPassword.isNotEmpty()&&password!=repeatedPassword)R.string.staff_password_mismatch else null)
    Text(stringResource(R.string.staff_permanent_password))
    StaffContactField(R.string.staff_phone,phone,KeyboardType.Phone,!saving,Modifier.focusRequester(phoneFocus),
        error=if(serverField=="workPhone")R.string.profile_invalid else null) { phone=it.take(48);markEdited("workPhone") }
    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        listOf("ar" to R.string.language_ar,"de" to R.string.language_de).forEach { (code,label)->
            FilterChip(selected=locale==code,onClick={locale=code;markEdited("correspondenceLocale")},enabled=!saving,
                modifier=Modifier.heightIn(min=48.dp),label={Text(stringResource(label))},
                leadingIcon=if(locale==code){{RadioButton(selected=true,onClick=null,enabled=!saving)}}else null)
        }
    }
    if(serverField=="correspondenceLocale")StaffFeedback(R.string.profile_invalid)
    if (role == "teacher" && canAssignClass) {
        FilterChip(selected=assign,onClick={
            assign=!assign;year="";classroom="";confirmedClassYear="";classes=AsyncState.InitialLoading();markEdited("assignment")
        },enabled=!saving,modifier=Modifier.heightIn(min=48.dp),label={Text(stringResource(R.string.staff_optional_class))},
            leadingIcon=if(assign){{RadioButton(selected=true,onClick=null,enabled=!saving)}}else null)
        if(!assign) Text(fm("Keine Klasse ausgewählt. Die Zuordnung kann nach der Kontoerstellung ergänzt werden.","لم يُحدد فصل. يمكنك إكمال التكليف بعد إنشاء الحساب."))
        if (assign) {
            AsyncSurface(years) { rows -> rows.forEach { row ->
                val id = row.getString("id")
                FilterChip(year == id, {
                    if (!saving && year != id) { year = id; classroom = ""; classes = AsyncState.InitialLoading();confirmedClassYear="";markEdited("assignment") }
                }, enabled=!saving,modifier=Modifier.heightIn(min=48.dp),label={Text(isolate("${row.getString("startsOn")} – ${row.getString("endsExclusive")}"))},
                    leadingIcon=if(year==id){{RadioButton(selected=true,onClick=null,enabled=!saving)}}else null)
            } }
            if (year.isNotEmpty()) AsyncSurface(classes) { rows -> rows.forEach { row ->
                val id = row.getString("id")
                FilterChip(classroom == id, { if(confirmedClassYear==year){classroom=id;markEdited("assignment")} },
                    enabled=!saving&&confirmedClassYear==year,modifier=Modifier.heightIn(min=48.dp),
                    label={Text(classLabel(row,language))},
                    leadingIcon=if(classroom==id){{RadioButton(selected=true,onClick=null,enabled=!saving)}}else null)
            } }
        }
    }
    if (role == "admin") Text(stringResource(R.string.staff_admin_fixed_rights))
    fun hasCurrentClass():Boolean=confirmedClassYear==year&&year.isNotEmpty()&&classroom.isNotEmpty()&&
        ((classes as? AsyncState.Ready)?.content?.let { rows -> rows.any{it.optString("id")==classroom} }==true)
    val selectedConfirmedClass=hasCurrentClass()
    fun readyToSubmit(classConfirmed:Boolean):Boolean=name.isNotBlank()&&android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()&&
        meetsNewPasswordRequirements(password)&&password==repeatedPassword&& (!assign || classConfirmed)
    val valid=readyToSubmit(selectedConfirmedClass)
    Submit(valid && !saving,R.string.staff_create_account,success=null,
        modifier=Modifier.fillMaxWidth().testTag("staff-create-submit"),onPendingChange={saving=it},
        onHttpFailure={failure->
            val field=failure.fields.keys.firstOrNull{ it in setOf("displayName","email","password","workPhone","correspondenceLocale") }
            serverField=field;errorAttempt++;field!=null
        }) {
        val checkedClass=hasCurrentClass()
        if(!readyToSubmit(checkedClass))return@Submit
        receipt=false;serverField=null
        val submittedRole=role
            val input = JSONObject().put("role", submittedRole).put("displayName", name.trim())
                .put("email", email.trim().lowercase(java.util.Locale.ROOT)).put("password", password)
                .put("workPhone", nullable(phone))
                .put("correspondenceLocale", locale)
                .put("capabilities", JSONArray(if (role == "admin") listOf(
                    "school.manage", "students.manage", "staff.invite", "attendance.supervise", "academics.supervise",
                    "comms.publish", "finance.read", "finance.issue", "finance.post", "finance.export", "bank.configure"
                ) else emptyList<String>()))
            if(role=="teacher"&&canAssignClass&&assign&&checkedClass) input.put("assignment",
                JSONObject().put("classId", classroom).put("kind", "primary").put("subjectId", JSONObject.NULL))
            val created = decodeData(model.schoolRequest("/staff/provision", input, "POST")) { it as JSONObject }.data
            check(created.getString("role") == submittedRole)
            java.util.UUID.fromString(created.getString("accountId"))
            java.util.UUID.fromString(created.getString("staffId"))
            val result=NativeStaffProvisionReceipt(created.getString("accountId"),created.getString("staffId"),submittedRole,name.trim(),classroom.takeIf{role=="teacher"&&canAssignClass&&assign&&checkedClass},year.takeIf{role=="teacher"&&canAssignClass&&assign&&checkedClass})
            password = ""; repeatedPassword = ""; name = ""; email = ""; phone = ""; assign = false; year = ""; classroom = ""
            baselineLocale=locale;receipt=true;createdReceipt=result
            saved(result)
    }
    if(standalone&&receipt){
        Text(stringResource(R.string.staff_provision_created),Modifier.focusRequester(receiptFocus).focusable().semantics { liveRegion=LiveRegionMode.Polite },style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurface)
        createdReceipt?.let{Text(isolate(it.displayName),style=MaterialTheme.typography.titleMedium)}
        Text(fm("Die Anmeldedaten wurden direkt erstellt. Es wurde keine Einladung gesendet. Diese Rolle darf Zuordnungen nicht verwalten.","تم إنشاء بيانات الدخول مباشرة، ولم تُرسل دعوة. لا يتضمن هذا الدور صلاحية إدارة التكليفات."))
    }
    if(showDiscard){
        StaffProvisionDiscard(onDismiss={showDiscard=false;restoreBack=true},
            onConfirm={showDiscard=false;cancel?.invoke()})
    }
    if(!standalone&&cancel!=null){
        SchoolButton(stringResource(R.string.cancel),onClick=requestExit,enabled=!saving,
            modifier=Modifier.fillMaxWidth().focusRequester(cancelFocus))
    }
}

@Composable
private fun StaffProfileForm(model:IdentityViewModel,commands:SchoolCommandAttempts,item:JSONObject,canManageRole:Boolean,
    enabled:Boolean,canClose:Boolean,onDirtyChange:(Boolean)->Unit,onPendingChange:(Boolean)->Unit,refresh:()->Unit,
    requestExit:(FocusRequester?,()->Unit)->Unit,close:()->Unit,saved:(JSONObject)->Unit){
    ActiveTask()
    val initialAccount=item.present("accountId")
    val initialRole=item.getString("role")
    var name by remember{mutableStateOf(item.present("displayName"))}
    var role by remember{mutableStateOf(initialRole)}
    var ar by remember{mutableStateOf(item.present("titleAr"))}
    var de by remember{mutableStateOf(item.present("titleDe"))}
    var email by remember{mutableStateOf(item.present("workEmail"))}
    var phone by remember{mutableStateOf(item.present("workPhone"))}
    var account by remember{mutableStateOf(initialAccount)}
    var from by remember{mutableStateOf(item.present("activeFrom"))}
    var until by remember{mutableStateOf(item.present("activeUntil"))}
    var candidates by remember{mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading())}
    var reloadAccounts by remember{mutableStateOf(0)}
    var saving by remember{mutableStateOf(false)}
    var conflict by remember{mutableStateOf(false)}
    var fieldError by remember{mutableStateOf<String?>(null)}
    var errorAttempt by remember{mutableStateOf(0)}
    val closeFocus=remember{FocusRequester()}
    val retryFocus=remember{FocusRequester()}
    val accountFocus=remember{FocusRequester()}
    val fieldFocus=remember{
        listOf("displayName","titleAr","titleDe","workEmail","workPhone","activeFrom","activeUntil").associateWith{FocusRequester()}
    }
    fun currentValues()=listOf(name,role,ar,de,email,phone,account,from,until)
    val initialValues=remember{currentValues()}
    fun changed()=currentValues()!=initialValues
    fun editField(owner:String){
        if(fieldError==owner)fieldError=null
        onDirtyChange(changed())
    }
    val controlsEnabled=enabled&&!saving
    val knownAccounts=(candidates as? AsyncState.Ready)?.content
    fun selectedAccountIsKnown()=account==initialAccount||account.isEmpty()||((candidates as? AsyncState.Ready)?.content?.any{it.optString("accountId")==account}==true)
    fun profileValid()=name.isNotBlank()&&ar.isNotBlank()&&de.isNotBlank()&&schoolDate(from)&&
        (until.isEmpty()||dateRange(from,until))&&selectedAccountIsKnown()
    LaunchedEffect(initialAccount,reloadAccounts){
        if(initialAccount.isEmpty()){
            candidates=AsyncState.InitialLoading(SkeletonShape.List)
            candidates=assignmentLoad({if(!saving)reloadAccounts++}){model.records("/school/staff/accounts")}
        }
    }
    LaunchedEffect(fieldError,errorAttempt,saving){
        if(!saving)fieldError?.let{owner->
            withFrameNanos{}
            if(owner=="accountId"&&knownAccounts!=null)accountFocus.requestFocus()
            else fieldFocus[owner]?.requestFocus()
        }
    }

    Column(verticalArrangement=Arrangement.spacedBy(16.dp)){
        HorizontalDivider()
        Text(isolate(item.present("displayName")),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
        StaffProfileText(R.string.staff_name,name,"displayName",fieldFocus,fieldError,enabled=controlsEnabled){
            name=it.take(200);editField("displayName")
        }
        if(canManageRole){
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                Choice(role=="teacher",R.string.staff_role_teacher,enabled=controlsEnabled){role="teacher";editField("role")}
                Choice(role=="admin",R.string.staff_role_admin,enabled=controlsEnabled){role="admin";editField("role")}
            }
        }else Text(stringResource(if(role=="admin")R.string.staff_role_admin else R.string.staff_role_teacher))
        StaffProfileText(R.string.staff_title_ar,ar,"titleAr",fieldFocus,fieldError,enabled=controlsEnabled,direction=TextDirection.Rtl){
            ar=it.take(120);editField("titleAr")
        }
        StaffProfileText(R.string.staff_title_de,de,"titleDe",fieldFocus,fieldError,enabled=controlsEnabled,direction=TextDirection.Ltr){
            de=it.take(120);editField("titleDe")
        }
        StaffContactField(R.string.staff_email,email,KeyboardType.Email,controlsEnabled,Modifier.focusRequester(fieldFocus.getValue("workEmail")),
            error=if(fieldError=="workEmail")R.string.profile_invalid else null){email=it.take(254);editField("workEmail")}
        StaffContactField(R.string.staff_phone,phone,KeyboardType.Phone,controlsEnabled,Modifier.focusRequester(fieldFocus.getValue("workPhone")),
            error=if(fieldError=="workPhone")R.string.profile_invalid else null){phone=it.take(48);editField("workPhone")}
        if(initialAccount.isEmpty()){
            Text(stringResource(R.string.staff_account),Modifier.semantics { heading() },style=MaterialTheme.typography.titleMedium)
            if(fieldError=="accountId")StaffFeedback(R.string.profile_invalid)
            AsyncSurface(candidates){rows->
                PolishGroup {
                    PolishRow(title=stringResource(R.string.staff_no_account),selected=account.isEmpty(),enabled=controlsEnabled,
                        modifier=Modifier.focusRequester(accountFocus)){account="";editField("accountId")}
                    rows.forEach{row->
                        val id=row.getString("accountId")
                        key(id){PolishRow(title=isolate(row.getString("displayName")),selected=account==id,enabled=controlsEnabled){
                            account=id;editField("accountId")
                        }}
                    }
                }
            }
        }
        StaffProfileText(R.string.assignment_from,from,"activeFrom",fieldFocus,fieldError,enabled=controlsEnabled,direction=TextDirection.Ltr){
            from=it.take(10);editField("activeFrom")
        }
        StaffProfileText(R.string.assignment_until,until,"activeUntil",fieldFocus,fieldError,enabled=controlsEnabled,direction=TextDirection.Ltr){
            until=it.take(10);editField("activeUntil")
        }
        if(conflict){
            StaffFeedback(R.string.conflict)
            SchoolButton(stringResource(R.string.retry),onClick={requestExit(retryFocus,refresh)},enabled=controlsEnabled,modifier=Modifier.focusRequester(retryFocus))
        }
        Submit(controlsEnabled&&profileValid()&&!conflict,success=null,modifier=Modifier.fillMaxWidth(),
            busyLabel=stringResource(R.string.pending),onPendingChange={saving=it;onPendingChange(it)},
            onHttpFailure={error->
                if(error.code=="stale_revision"||error.status==404){conflict=true;true}
                else{
                    fieldError=error.fields.keys.firstOrNull{
                        it in fieldFocus.keys||(it=="accountId"&&initialAccount.isEmpty()&&knownAccounts!=null)
                    }
                    errorAttempt++;fieldError!=null
                }
            }){
            if(!profileValid()||conflict)return@Submit
            fieldError=null
            val input=JSONObject().put("displayName",name.trim()).put("role",if(canManageRole)role else initialRole)
                .put("titleAr",ar.trim()).put("titleDe",de.trim()).put("workEmail",nullable(email))
                .put("workPhone",nullable(phone)).put("accountId",nullable(account))
                .put("activeFrom",from).put("activeUntil",nullable(until))
            input.put("revision",item.getInt("revision"))
            saved(model.schoolCommand(commands, "/school/staff/${item.getString("id")}", "PATCH", input))
        }
        SchoolButton(stringResource(R.string.cancel),onClick={requestExit(closeFocus,close)},enabled=canClose&&!saving,
            modifier=Modifier.focusRequester(closeFocus).fillMaxWidth())
    }
}

@Composable
private fun StaffProfileText(label:Int,value:String,owner:String,focus:Map<String,FocusRequester>,problem:String?,
    enabled:Boolean,direction:TextDirection=TextDirection.Content,edit:(String)->Unit){
    val isError=problem==owner
    OutlinedTextField(value,edit,Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(focus.getValue(owner)),
        label={Text(stringResource(label))},enabled=enabled,singleLine=true,shape=SchoolInputShape(),colors=SchoolInputColors(),
        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=direction),isError=isError,
        supportingText=if(isError){{StaffFeedback(R.string.profile_invalid)}}else null)
}

private suspend fun assignmentScopeRead(retry:()->Unit,load:suspend ()->List<JSONObject>):AsyncState<List<JSONObject>> =
    try{
        val rows=load()
        if(rows.isEmpty())AsyncState.Empty() else AsyncState.Ready(rows)
    }catch(error:CancellationException){throw error}
    catch(error:Exception){when{
        error is HttpFailure&&error.status in listOf(401,403,404)->AsyncState.Forbidden()
        error is IOException&&error !is HttpFailure->AsyncState.Offline(retry)
        else->AsyncState.Error(retry)
    }}

@Composable
private fun AssignmentScope(label:Int,choices:List<ScopeOption>,selectedId:String?,enabled:Boolean=true,
    externalFocus:FocusRequester?=null,selectorTag:String?=null,onSelect:(String,FocusRequester)->Unit){
    val internalFocus=remember{FocusRequester()}
    val opener=externalFocus?:internalFocus
    var visible by remember{mutableStateOf(false)}
    var restoreFocus by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val current=choices.firstOrNull{it.id==selectedId}
    LaunchedEffect(visible,windowFocused,restoreFocus){
        if(!visible&&windowFocused&&restoreFocus){withFrameNanos{};opener.requestFocus();restoreFocus=false}
    }
    val displayed=current?.label?.let(::isolate)?:stringResource(label)
    if(selectorTag==null)SchoolButton(displayed,onClick={visible=true;restoreFocus=true},enabled=enabled&&choices.isNotEmpty(),
        modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(opener))
    else OutlinedButton(onClick={visible=true;restoreFocus=true},enabled=enabled&&choices.isNotEmpty(),
        modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).testTag(selectorTag).focusRequester(opener),shape=SchoolInputShape()){
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
            Text(displayed,Modifier.weight(1f),style=MaterialTheme.typography.bodyLarge)
            Text("▾",Modifier.clearAndSetSemantics{},style=MaterialTheme.typography.titleLarge)
        }
    }
    if(visible)PolishScopeSheet(choices,selectedId,onDismiss={visible=false},onSelect={id->onSelect(id,opener)})
}

private data class NativeAssignmentEditor(val rowId:String?,val operation:String,val opener:FocusRequester)
private data class NativeAssignmentTask(
    val enabled:Boolean,val dirty:(Boolean)->Unit,val pending:(Boolean)->Unit,
    val requestEditorExit:(FocusRequester?,()->Unit)->Unit,val refresh:()->Unit,
    val close:()->Unit,val confirmed:()->Unit,
)
@Composable
private fun ClassAssignments(model:IdentityViewModel,commands:SchoolCommandAttempts,people:List<JSONObject>,
    initial:SchoolWorkTarget.ClassAssignment?,teacherState:AsyncState<List<JSONObject>>,
    requestScopeExit:(FocusRequester?,()->Unit)->Unit,assignmentResetVersion:Int,
    onAssignmentDirty:(Boolean)->Unit,onAssignmentPending:(Boolean)->Unit,preferredStaffId:String?=null){
    val de=LocalConfiguration.current.locales[0].language=="de"
    var year by remember(initial){mutableStateOf(initial?.yearId.orEmpty())}
    var classId by remember(initial){mutableStateOf(initial?.classId.orEmpty())}
    var assignmentPending by remember{mutableStateOf(false)}
    var restoreLauncher by remember{mutableStateOf<FocusRequester?>(null)}
    val launcherWindowFocused=LocalWindowInfo.current.isWindowFocused
    val fallbackLauncher=remember{FocusRequester()}
    LaunchedEffect(restoreLauncher,launcherWindowFocused){
        if(launcherWindowFocused)restoreLauncher?.let{focus->
            withFrameNanos{}
            if(!runCatching { focus.requestFocus() }.getOrDefault(false))fallbackLauncher.requestFocus()
            restoreLauncher=null
        }
    }
    var yearReadAttempt by remember{mutableStateOf(0)}
    var classReadAttempt by remember{mutableStateOf(0)}
    var subjectReadAttempt by remember{mutableStateOf(0)}
    var assignmentReadAttempt by remember{mutableStateOf(0)}
    var classesFor by remember{mutableStateOf("")}
    var assignmentsFor by remember{mutableStateOf("")}
    var years by remember{mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    var classes by remember{mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    var subjects by remember{mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    var assignments by remember{mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.Directory))}
    val classView=if(classesFor==year)classes else AsyncState.InitialLoading(SkeletonShape.List)
    val assignmentView=if(assignmentsFor==classId)assignments else AsyncState.InitialLoading(SkeletonShape.Directory)
    LaunchedEffect(yearReadAttempt){
        years=AsyncState.InitialLoading(SkeletonShape.List)
        val read=assignmentScopeRead({yearReadAttempt++}){model.records("/school/years")}
        years=read
        // The authoritative active year can be selected automatically only
        // when there is exactly one and no explicit/previous user choice.
        if(year.isEmpty()&&read is AsyncState.Ready){
            read.content.singleOrNull{it.optString("state")=="active"}?.let{year=it.getString("id")}
        }
    }
    LaunchedEffect(year,classReadAttempt){
        if(year.isNotEmpty()){
            val requestedYear=year
            classesFor=requestedYear;classes=AsyncState.InitialLoading(SkeletonShape.List)
            val read=assignmentScopeRead({classReadAttempt++}){model.records("/school/classes?yearId=${Uri.encode(requestedYear)}&limit=100")}
            if(year==requestedYear)classes=read
        }
    }
    LaunchedEffect(subjectReadAttempt){
        subjects=AsyncState.InitialLoading(SkeletonShape.List)
        subjects=assignmentScopeRead({subjectReadAttempt++}){model.records("/school/subjects")}
    }
    LaunchedEffect(classId,assignmentReadAttempt){
        if(classId.isNotEmpty()){
            val requestedClass=classId
            val requestPath="/school/classes/$requestedClass/assignments"
            assignmentsFor=requestedClass;assignments=AsyncState.InitialLoading(SkeletonShape.Directory)
            val read=assignmentScopeRead({requestScopeExit(null){assignmentReadAttempt++}}){
                model.records(requestPath).filter{it.optString("classId")==requestedClass}
            }
            if(classId==requestedClass)assignments=read
        }
    }

    PolishGroup {
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
            Text(stringResource(R.string.class_assignments),Modifier.focusRequester(fallbackLauncher).focusable().semantics { heading() },style=MaterialTheme.typography.titleLarge)
            val displayLocale=LocalConfiguration.current.locales[0]
            Text(fm("Schuljahr","السنة الدراسية"),style=MaterialTheme.typography.titleMedium)
            if(years is AsyncState.InitialLoading){
                AssignmentScope(R.string.choose_year,emptyList(),null,enabled=false,selectorTag="assignment-year-selector"){_,_->}
                Text(fm("Schuljahre werden geladen …","جارٍ تحميل السنوات الدراسية …"),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodySmall)
            }else if(years is AsyncState.Empty){
                AssignmentScope(R.string.choose_year,emptyList(),null,enabled=false,selectorTag="assignment-year-selector"){_,_->}
                Text(fm("Keine Schuljahre verfügbar. Lege zuerst ein Schuljahr an.","لا توجد سنوات دراسية متاحة. أنشئ سنة دراسية أولًا."),style=MaterialTheme.typography.bodyMedium)
            }else AsyncSurface(years){rows->
                AssignmentScope(R.string.choose_year,rows.map{row->
                    ScopeOption(row.getString("id"),formatSchoolDate(row.getString("startsOn"),displayLocale)+" – "+formatSchoolDate(row.getString("endsExclusive"),displayLocale))
                },year,enabled=!assignmentPending,selectorTag="assignment-year-selector"){id,opener->
                    if(year!=id)requestScopeExit(opener){year=id;classId=""}
                }
            }
            if(year.isNotEmpty()){
                Text(fm("Klasse","الفصل"),style=MaterialTheme.typography.titleMedium)
                if(classView is AsyncState.InitialLoading){
                    AssignmentScope(R.string.choose_class,emptyList(),null,enabled=false,selectorTag="assignment-class-selector"){_,_->}
                    Text(fm("Klassen werden geladen …","جارٍ تحميل الفصول …"),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodySmall)
                }else if(classView is AsyncState.Empty){
                    AssignmentScope(R.string.choose_class,emptyList(),null,enabled=false,selectorTag="assignment-class-selector"){_,_->}
                    Text(fm("Keine Klassen in diesem Schuljahr verfügbar.","لا توجد فصول متاحة في هذه السنة الدراسية."),style=MaterialTheme.typography.bodyMedium)
                }else AsyncSurface(classView){rows->
                    AssignmentScope(R.string.choose_class,rows.map{row->ScopeOption(row.getString("id"),classLabel(row,if(de)"de" else "ar"))},classId,enabled=!assignmentPending,selectorTag="assignment-class-selector"){id,opener->
                        if(classId!=id)requestScopeExit(opener){classId=id}
                    }
                }
            }
        }
    }
    if(classId.isNotEmpty())key(classId){
        val base="/school/classes/$classId/assignments"
        var activeEditor by remember(assignmentResetVersion){mutableStateOf<NativeAssignmentEditor?>(null)}
        var receiptVersion by remember{mutableStateOf(0)}
        val assignmentReceiptFocus=remember{FocusRequester()}
        val createFocus=remember{FocusRequester()}
        val focused=LocalWindowInfo.current.isWindowFocused
        LaunchedEffect(receiptVersion,focused){
            if(receiptVersion>0&&focused){withFrameNanos{};assignmentReceiptFocus.requestFocus()}
        }
        fun closeEditor(){
            if(!assignmentPending){
                val origin=activeEditor?.opener
                activeEditor=null;onAssignmentDirty(false);restoreLauncher=origin
            }
        }
        fun selectEditor(rowId:String?,operation:String,opener:FocusRequester){
            if(assignmentPending)return
            requestScopeExit(opener){
                val active=activeEditor
                if(active?.rowId==rowId&&active?.operation==operation)closeEditor()
                else {activeEditor=NativeAssignmentEditor(rowId,operation,opener);onAssignmentDirty(false);receiptVersion=0}
            }
        }
        val classReady=assignmentView is AsyncState.Ready||assignmentView is AsyncState.Empty
        val task=NativeAssignmentTask(
            enabled=classReady&&!assignmentPending,dirty=onAssignmentDirty,
            pending={assignmentPending=it;onAssignmentPending(it)},requestEditorExit=requestScopeExit,
            refresh={activeEditor=null;onAssignmentDirty(false);assignmentReadAttempt++},
            close=::closeEditor,
            confirmed={activeEditor=null;onAssignmentDirty(false);receiptVersion++;assignmentReadAttempt++},
        )
        if(receiptVersion>0)Text(stringResource(R.string.saved),
            Modifier.focusRequester(assignmentReceiptFocus).focusable().semantics { liveRegion=LiveRegionMode.Polite },
            color=MaterialTheme.colorScheme.onSurface,style=MaterialTheme.typography.bodyMedium)
        if(classReady){
            AsyncSurface(teacherState){}
            if(teacherState is AsyncState.Ready&&people.isEmpty())AsyncSurface(AsyncState.Empty()){}
            SchoolButton(stringResource(R.string.assignment_add),onClick={selectEditor(null,"new",createFocus)},
                modifier=Modifier.focusRequester(createFocus),variant=SchoolButtonVariant.Primary,
                enabled=!assignmentPending&&(teacherState is AsyncState.Ready&&people.isNotEmpty()||activeEditor?.operation=="new"))
            if(activeEditor?.operation=="new"){
                AsyncSurface(subjects){}
                val catalog=(subjects as? AsyncState.Ready)?.content.orEmpty()
                DatedAssignmentForm(people,catalog,de,actionLabels.keys,"new",task,preferredStaffId=preferredStaffId){body->
                    model.schoolCommand(commands,base,"POST",body)
                    task.confirmed()
                }
            }
        }
        AsyncSurface(assignmentView){rows->
            rows.forEach{row->key(row.getString("id"),row.getInt("revision")){
                val id=row.getString("id")
                AssignmentRow(model,commands,row,people,de,activeEditor?.takeIf{it.rowId==id}?.operation,task,
                    select={operation,opener->selectEditor(id,operation,opener)})
            }}
        }
    }
}

@Composable
private fun AssignmentRow(model:IdentityViewModel,commands:SchoolCommandAttempts,row:JSONObject,people:List<JSONObject>,de:Boolean,
    operation:String?,task:NativeAssignmentTask,select:(String,FocusRequester)->Unit){
    val path="/school/assignments/${row.getString("id")}"
    val revoked=row.getBoolean("revoked")
    val revision=row.getInt("revision")
    PolishGroup {
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
            val name=row.present("staffName")
            if(name.isNotEmpty())Text(isolate(name),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
            AssignmentDetails(row,de)
            row.getJSONArray("substitutes").objects().forEach{entry->
                Text(stringResource(R.string.assignment_substitute),style=MaterialTheme.typography.titleMedium)
                Text(isolate(entry.getString("staffName")))
                Text(isolate("${entry.getString("from")} – ${entry.getString("untilExclusive")}"))
            }
            if(!revoked){
                FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    listOf("end" to R.string.assignment_end,"replace" to R.string.assignment_replace,
                        "substitute" to R.string.assignment_substitute,"revoke" to R.string.assignment_revoke).forEach{(kind,label)->key(kind){
                        val opener=remember{FocusRequester()}
                        Choice(operation==kind,label,enabled=task.enabled,modifier=Modifier.focusRequester(opener)){select(kind,opener)}
                    }}
                }
                when(operation){
                    "end"->AssignmentEndForm(row,task){
                        val until=it
                        model.schoolCommand(commands,path,"PATCH",JSONObject().put("revision",revision).put("untilExclusive",until))
                        task.confirmed()
                    }
                    "revoke"->AssignmentRevokeDialog(task){
                        model.schoolCommand(commands,path,"PATCH",JSONObject().put("revision",revision).put("revoke",true))
                        task.confirmed()
                    }
                    "replace","substitute"->key(operation){
                        val actions=row.getJSONArray("capabilities").strings().toSet()
                        DatedAssignmentForm(people,emptyList(),de,actions,operation,task){body->
                            if(operation=="replace")model.schoolCommand(commands,path,"PATCH",JSONObject().put("revision",revision).put("replacement",body))
                            else model.schoolCommand(commands,"$path/substitutes","POST",body.put("revision",revision))
                            task.confirmed()
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AssignmentEndForm(row:JSONObject,task:NativeAssignmentTask,save:suspend (String)->Unit){
    ActiveTask()
    val original=row.getString("untilExclusive")
    var until by remember{mutableStateOf(original)}
    var error by remember{mutableStateOf<String?>(null)}
    var conflict by remember{mutableStateOf(false)}
    var denied by remember{mutableStateOf(false)}
    val fieldFocus=remember{FocusRequester()}
    val closeFocus=remember{FocusRequester()}
    val retryFocus=remember{FocusRequester()}
    LaunchedEffect(error,task.enabled){if(error!=null&&task.enabled){withFrameNanos{};fieldFocus.requestFocus()}}
    StaffProfileText(R.string.assignment_until,until,"until",mapOf("until" to fieldFocus),error?:if(until.length==10&&!dateRange(row.getString("from"),until))"until" else null,enabled=task.enabled&&!denied,direction=TextDirection.Ltr){
        until=it.take(10);task.dirty(until!=original);error=null
    }
    if(denied)StaffFeedback(R.string.forbidden)
    if(conflict){
        StaffFeedback(R.string.conflict)
        SchoolButton(stringResource(R.string.retry),onClick={task.requestEditorExit(retryFocus,task.refresh)},
            enabled=task.enabled,modifier=Modifier.focusRequester(retryFocus))
    }
    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Submit(task.enabled&&!conflict&&!denied&&dateRange(row.getString("from"),until),success=null,onPendingChange=task.pending,failureLabel=R.string.assignment_write_failed,
            onHttpFailure={errorResponse->
                if(errorResponse.code=="stale_revision"||errorResponse.status==404){conflict=true;true}
                else if(errorResponse.status in listOf(401,403)){denied=true;true}
                else{error=if(errorResponse.fields.containsKey("untilExclusive"))"until" else null;error!=null}
            }){
            if(!dateRange(row.getString("from"),until)||conflict||denied)return@Submit
            save(until)
        }
        SchoolButton(stringResource(R.string.cancel),onClick={task.requestEditorExit(closeFocus,task.close)},enabled=task.enabled,
            modifier=Modifier.focusRequester(closeFocus))
    }
}

@Composable
private fun AssignmentRevokeDialog(task:NativeAssignmentTask,revoke:suspend ()->Unit){
    ActiveTask()
    val cancel=stringResource(R.string.cancel)
    val revokeLabel=stringResource(R.string.assignment_revoke)
    val retry=stringResource(R.string.retry)
    val scope=rememberCoroutineScope()
    val safeFocus=remember{FocusRequester()}
    var busy by remember{mutableStateOf(false)}
    var reloadNeeded by remember{mutableStateOf(false)}
    var denied by remember{mutableStateOf(false)}
    var issue by remember{mutableStateOf<Int?>(null)}
    AlertDialog(
        onDismissRequest={if(!busy)task.close()},
        shape=RoundedCornerShape(28.dp),
        properties=DialogProperties(dismissOnBackPress=!busy,dismissOnClickOutside=false),
        title={Text(revokeLabel)},
        text={issue?.let{StaffFeedback(it)}},
        confirmButton={
            val dialogFocused=LocalWindowInfo.current.isWindowFocused
            var defaultAssigned by remember{mutableStateOf(false)}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),verticalArrangement=Arrangement.spacedBy(12.dp)){
                SchoolButton(cancel,onClick=task.close,enabled=!busy,modifier=Modifier.focusRequester(safeFocus).focusProperties{canFocus=!busy})
                if(reloadNeeded)SchoolButton(retry,onClick=task.refresh,enabled=!busy)
                else SchoolButton(revokeLabel,enabled=task.enabled&&!denied,busy=busy,reserveBusy=true,variant=SchoolButtonVariant.Destructive,
                    onClick={
                        if(busy||!task.enabled||denied)return@SchoolButton
                        busy=true;issue=null;task.pending(true)
                        scope.launch{
                            try{revoke()}
                            catch(error:CancellationException){throw error}
                            catch(error:Exception){
                                issue=when{
                                    error is HttpFailure&&(error.code=="stale_revision"||error.status==404)->{
                                        reloadNeeded=true;R.string.conflict
                                    }
                                    error is HttpFailure&&error.status in listOf(401,403)->{denied=true;R.string.forbidden}
                                    error is IOException&&error !is HttpFailure->R.string.offline
                                    else->R.string.assignment_write_failed
                                }
                            }finally{busy=false;task.pending(false)}
                        }
                    })
            }
            LaunchedEffect(dialogFocused,busy){
                if(dialogFocused&&!busy&&!defaultAssigned){withFrameNanos{};defaultAssigned=safeFocus.requestFocus()}
            }
        },
    )
}

@Composable
private fun DatedAssignmentForm(
    people:List<JSONObject>,subjects:List<JSONObject>,de:Boolean,actions:Set<String>,mode:String,
    task:NativeAssignmentTask,preferredStaffId:String?=null,save:suspend (JSONObject)->Unit,
){
    ActiveTask()
    val initialStaff=preferredStaffId?.takeIf{id->mode=="new"&&people.any{it.optString("id")==id}}.orEmpty()
    var staff by remember{mutableStateOf(initialStaff)}
    var kind by remember{mutableStateOf("primary")}
    var subject by remember{mutableStateOf("")}
    var from by remember{mutableStateOf("")}
    var until by remember{mutableStateOf("")}
    var capabilities by remember{mutableStateOf(emptySet<String>())}
    var error by remember{mutableStateOf<String?>(null)}
    var conflict by remember{mutableStateOf(false)}
    var denied by remember{mutableStateOf(false)}
    val fieldsEnabled=task.enabled&&!denied
    val closeFocus=remember{FocusRequester()}
    val retryFocus=remember{FocusRequester()}
    val fieldFocus=remember{
        listOf("staffId","subjectId","from","until","capabilities").associateWith{FocusRequester()}
    }
    fun markDraft(field:String){
        if(error==field)error=null
        task.dirty(staff!=initialStaff||kind!="primary"||subject.isNotEmpty()||from.isNotEmpty()||until.isNotEmpty()||capabilities.isNotEmpty())
    }
    fun valid()=people.any{it.optString("id")==staff}&&capabilities.isNotEmpty()&&capabilities.all{it in actions}&&schoolDate(from)&&
        (mode=="replace"||dateRange(from,until))&&
        (mode!="new"||kind=="primary"||subjects.any{it.optString("id")==subject})
    LaunchedEffect(error,task.enabled){
        if(task.enabled)error?.let{owner->
            withFrameNanos{}
            val target=if(owner=="staffId"&&people.isEmpty()||owner=="subjectId"&&subjects.isEmpty())closeFocus else fieldFocus[owner]
            target?.requestFocus()
        }
    }

    PolishGroup {
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
            Text(stringResource(R.string.staff_profiles),Modifier.semantics { heading() },style=MaterialTheme.typography.titleMedium)
            AssignmentScope(R.string.staff_profiles,people.map{row->ScopeOption(row.getString("id"),row.getString("displayName"))},staff,
                enabled=fieldsEnabled,externalFocus=fieldFocus["staffId"]){id,_->staff=id;markDraft("staffId")}
            if(error=="staffId")StaffFeedback(R.string.profile_invalid)
            if(mode=="new"){
                FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Choice(kind=="primary",R.string.assignment_primary,enabled=fieldsEnabled){kind="primary";subject="";markDraft("subjectId")}
                    Choice(kind=="subject",R.string.assignment_subject,enabled=fieldsEnabled&&subjects.isNotEmpty()){kind="subject";markDraft("subjectId")}
                }
                if(kind=="subject"){
                    AssignmentScope(R.string.assignment_subject,subjects.map{row->
                        ScopeOption(row.getString("id"),row.getString(if(de)"nameDe" else "nameAr"))
                    },subject,enabled=fieldsEnabled,externalFocus=fieldFocus["subjectId"]){id,_->subject=id;markDraft("subjectId")}
                    if(error=="subjectId")StaffFeedback(R.string.profile_invalid)
                }
            }
            StaffProfileText(R.string.assignment_from,from,"from",fieldFocus,error?:if(from.length==10&&!schoolDate(from))"from" else null,enabled=fieldsEnabled,direction=TextDirection.Ltr){
                from=it.take(10);markDraft("from")
            }
            if(mode!="replace")StaffProfileText(R.string.assignment_until,until,"until",fieldFocus,error?:if(until.length==10&&(!schoolDate(until)||schoolDate(from)&&from>=until))"until" else null,enabled=fieldsEnabled,direction=TextDirection.Ltr){
                until=it.take(10);markDraft("until")
            }
            Text(stringResource(R.string.assignment_rights),Modifier.semantics { heading() },style=MaterialTheme.typography.titleMedium)
            PolishGroup {
                actionLabels.filterKeys{it in actions}.entries.forEachIndexed{index,(cap,label)->
                    SchoolToggleRow(stringResource(label),cap in capabilities,enabled=fieldsEnabled,
                        modifier=if(index==0)Modifier.focusRequester(fieldFocus.getValue("capabilities")) else Modifier){
                        capabilities=if(it)capabilities+cap else capabilities-cap;markDraft("capabilities")
                    }
                }
            }
            if(error=="capabilities")StaffFeedback(R.string.profile_invalid)
            if(denied)StaffFeedback(R.string.forbidden)
            if(conflict){
                StaffFeedback(R.string.conflict)
                SchoolButton(stringResource(R.string.retry),onClick={task.requestEditorExit(retryFocus,task.refresh)},
                    enabled=task.enabled,modifier=Modifier.focusRequester(retryFocus))
            }
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                Submit(fieldsEnabled&&valid()&&!conflict,success=null,onPendingChange=task.pending,
                    failureLabel=R.string.assignment_write_failed,onHttpFailure={errorResponse->
                    if(errorResponse.code=="stale_revision"||errorResponse.status==404){conflict=true;true}
                    else if(errorResponse.status in listOf(401,403)){denied=true;true}
                    else{
                        error=errorResponse.fields.keys.firstNotNullOfOrNull{field->
                            val name=field.substringAfterLast(".")
                            if(name=="untilExclusive"&&mode!="replace")"until"
                            else name.takeIf{it in fieldFocus.keys&&it!="until"}
                        }
                        error!=null
                    }
                }){
                    if(!valid()||conflict||denied)return@Submit
                    val body=JSONObject().put("staffId",staff).put("from",from).put("capabilities",JSONArray(capabilities.toList()))
                    if(mode!="replace")body.put("untilExclusive",until)
                    if(mode=="new")body.put("kind",kind).put("subjectId",if(kind=="subject")subject else JSONObject.NULL)
                    save(body)
                }
                SchoolButton(stringResource(R.string.cancel),onClick={task.requestEditorExit(closeFocus,task.close)},enabled=task.enabled,
                    modifier=Modifier.focusRequester(closeFocus))
            }
        }
    }
}

@Composable
fun TeachingSummary(model: IdentityViewModel, classId: String? = null) {
    val de = LocalConfiguration.current.locales[0].language == "de"
    var attempt by remember { mutableStateOf(0) }
    var state by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    LaunchedEffect(attempt,classId) {
        state = AsyncState.InitialLoading()
        state = assignmentLoad({ attempt++ }) {
            model.records("/me/teaching").filter { classId == null || it.getString("classId") == classId }
        }
    }
    Text(stringResource(R.string.teaching_overview), style = MaterialTheme.typography.titleLarge)
    AsyncSurface(state) { rows ->
        if (rows.isEmpty()) Text(stringResource(R.string.no_teaching_assignments))
        rows.forEach { AssignmentDetails(it,de) }
    }
}

@Composable
private fun AssignmentDetails(row: JSONObject, de: Boolean) {
    val subject = row.present(if (de) "subjectNameDe" else "subjectNameAr")
    val className = row.getString(if (de) "classNameDe" else "classNameAr")
    Text(isolate(className), style = MaterialTheme.typography.titleMedium)
    Text(subject.ifEmpty { stringResource(R.string.assignment_primary) })
    Text(isolate("${row.getString("from")} – ${row.getString("untilExclusive")}"))
    if (row.optBoolean("substitute")) Text(stringResource(R.string.assignment_substitute))
    if (row.optBoolean("revoked")) Text(stringResource(R.string.assignment_revoked))
    row.getJSONArray("capabilities").strings().forEach { actionLabels[it]?.let { id -> Text(stringResource(id)) } }
}

@Composable
private fun Choice(chosen:Boolean,label:Int,enabled:Boolean=true,modifier:Modifier=Modifier,choose:()->Unit) {
    FilterChip(chosen,onClick=choose,enabled=enabled,modifier=modifier.heightIn(min=48.dp),label={Text(stringResource(label))},
        leadingIcon=if(chosen){{RadioButton(selected=true,onClick=null,enabled=enabled)}}else null)
}

private fun JSONObject?.present(key: String) = if (this == null || isNull(key)) "" else getString(key)
private fun JSONArray.objects() = List(length(), ::getJSONObject)
private fun JSONArray.strings() = List(length(), ::getString)
private fun nullable(value: String): Any = value.trim().takeIf(String::isNotEmpty) ?: JSONObject.NULL
private fun schoolDate(date: String) = date.length == 10 && runCatching { LocalDate.parse(date) }.isSuccess
private fun dateRange(from: String, until: String) = schoolDate(from) && schoolDate(until) && from < until

private suspend fun <T> assignmentLoad(retry: () -> Unit, action: suspend () -> T): AsyncState<T> =
    try { AsyncState.Ready(action()) }
    catch (error: CancellationException) { throw error }
    catch (error: HttpFailure) {
        if (error.status in listOf(401,403,404)) AsyncState.Forbidden() else AsyncState.Error(retry = retry)
    } catch (_: Exception) { AsyncState.Error(retry = retry) }
