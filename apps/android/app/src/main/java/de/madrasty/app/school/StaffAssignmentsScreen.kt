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
import de.madrasty.app.identity.PasswordChecklist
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

private data class StaffBrowseScope(val assigning:Boolean,val query:String,val directoryRole:String)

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
    var directoryRole by remember { mutableStateOf("teacher") }
    var query by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<JSONObject?>(null) }
    var selectedId by remember { mutableStateOf<String?>(null) }
    var profileDetail by remember{mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading(SkeletonShape.Detail))}
    var profileDetailId by remember{mutableStateOf<String?>(null)}
    var editingProfile by remember{mutableStateOf(false)}
    var assignmentClassTarget by remember{mutableStateOf<SchoolWorkTarget.ClassAssignment?>(null)}
    var assignmentReturnStaffId by remember{mutableStateOf<String?>(null)}
    var profileGrants by remember{mutableStateOf<AsyncState<JSONObject>?>(null)}
    LaunchedEffect(selectedId,reload){
        val id=selectedId?:return@LaunchedEffect
        selected=null;profileDetail=AsyncState.InitialLoading(SkeletonShape.Detail)
        val result=assignmentLoad({reload++}){
            val row=decodeData(model.schoolRequest("/school/staff/"+id)){it as JSONObject}.data
            check(row.getString("id")==id);row
        }
        if(selectedId==id){profileDetailId=id;profileDetail=result;selected=(result as? AsyncState.Ready)?.content}
    }
    LaunchedEffect(selected?.optString("accountId"),selected?.optJSONObject("membership")?.optInt("revision"),canCreateAdmin,reload){
        profileGrants=null
        val row=selected?.takeIf{it.optString("id")==selectedId}?:return@LaunchedEffect
        val membership=row.optJSONObject("membership")
        if(!canCreateAdmin||row.isNull("accountId")||!(membership?.optBoolean("wasAdmin")==true||row.optString("role")=="admin"))return@LaunchedEffect
        val id=row.getString("accountId")
        profileGrants=AsyncState.InitialLoading(SkeletonShape.Directory)
        val result=assignmentLoad({reload++}){
            val data=decodeData(model.schoolRequest("/staff/"+id+"/grants")){it as JSONObject}.data
            check(data.getString("accountId")==id);data
        }
        if(selected?.optString("accountId")==id)profileGrants=result
    }

    var newStaff by remember { mutableStateOf<String?>(null) }
    var people by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var next by remember { mutableStateOf<String?>(null) }
    val browseCoroutine=rememberCoroutineScope()
    var peopleScope by remember{mutableStateOf<StaffBrowseScope?>(null)}
    var confirmedAt by remember{mutableStateOf<String?>(null)}
    var pagePending by remember{mutableStateOf(false)}
    var pageFailure by remember{mutableStateOf(false)}
    fun liveStaffScope()=StaffBrowseScope(assigning,query,if(assigning)"teacher" else directoryRole)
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
    var priorDirectoryScroll by remember{mutableStateOf(0)}
    LaunchedEffect(selectedId,assigning){if(selectedId!=null||assigning)browseScroll.scrollTo(0)else browseScroll.scrollTo(priorDirectoryScroll.coerceAtMost(browseScroll.maxValue))}
    var roleReturnFocus by remember{mutableStateOf<String?>(null)}
    var provisioningCreated by remember{mutableStateOf(false)}
    var provisionedTeacher by remember{mutableStateOf(false)}
    var provisionReceipt by remember{mutableStateOf<NativeStaffProvisionReceipt?>(null)}
    var confirmedNewStaff by remember{mutableStateOf<AsyncState<JSONObject>?>(null)}
    var confirmAttempt by remember{mutableStateOf(0)}
    var confirmedVersion by remember{mutableStateOf<Pair<Int,Int>?>(null)}
    var assignmentContext by remember{mutableStateOf<NativeStaffProvisionReceipt?>(null)}
    var assignmentExistingStaffId by remember{mutableStateOf<String?>(null)}
    var assignmentExpectedAccountId by remember{mutableStateOf<String?>(null)}
    var existingAssignmentProfile by remember{mutableStateOf<AsyncState<JSONObject>?>(null)}
    var existingAssignmentVersion by remember{mutableStateOf<Pair<String,Int>?>(null)}
    LaunchedEffect(assignmentExistingStaffId,assignmentExpectedAccountId,reload){
        val id=assignmentExistingStaffId?:return@LaunchedEffect
        existingAssignmentProfile=AsyncState.InitialLoading(SkeletonShape.Detail)
        val result=assignmentLoad({reload++}){
            val row=decodeData(model.schoolRequest("/school/staff/"+id)){it as JSONObject}.data
            check(row.optString("id")==id&&row.optString("role")=="teacher"&&!row.optBoolean("disabled")&&!row.isNull("accountId")&&(assignmentExpectedAccountId==null||row.optString("accountId")==assignmentExpectedAccountId))
            row
        }
        if(assignmentExistingStaffId==id){existingAssignmentVersion=id to reload;existingAssignmentProfile=result}
    }
    val exactCreated=selected?.takeIf{row->
        val receipt=provisionReceipt
        receipt!=null&&row.optString("id")==receipt.staffId&&row.optString("accountId")==receipt.accountId&&row.optString("role")==receipt.role&&!row.optBoolean("disabled")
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
    fun resetProfileSelection(){profileDirty=false;selected=null;selectedId=null;profileDetailId=null;profileGrants=null;editingProfile=false;receiptVersion=0}
    fun refreshProfile(){profileDirty=false;profileResetEpoch++;reload++}
    fun onProfileSaved(updated:JSONObject){profileDirty=false;selected=updated;receiptVersion++;reload++}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val clearForm:()->Unit={roleReturnFocus=if(activeProvisionMode=="teacher")"teacher" else "admin";newStaff=null}
    val saved:()->Unit={
        existingGranted=activeProvisionMode=="existing"
        provisionedTeacher=activeProvisionMode=="teacher"
        provisioningCreated=activeProvisionMode=="teacher"||activeProvisionMode=="admin"||existingGranted
        resetProfileSelection();newStaff=null;search="";query="";reload++
    }
    val directSaved:(NativeStaffProvisionReceipt)->Unit={receipt->
        provisionReceipt=receipt;assignmentContext=null;confirmedNewStaff=null;saved();directoryRole=receipt.role;selectedId=receipt.staffId
    }
    LaunchedEffect(canCreateAdmin){
        if(!canCreateAdmin&&newStaff in setOf("choose","admin","existing"))newStaff=null
    }
    fun leaveStaffScreen(){
        profileNavExit(profileBackFocus){
            if(assigning&&assignmentReturnStaffId!=null){
                val id=assignmentReturnStaffId;assignmentReturnStaffId=null;assignmentClassTarget=null;assignmentContext=null;assignmentExistingStaffId=null;assignmentExpectedAccountId=null;assigning=false;selectedId=id
            }else if(editingProfile){editingProfile=false;profileDirty=false}else if(selectedId!=null){resetProfileSelection();provisioningCreated=false;provisionReceipt=null;restoreProfileFocus=profileOpener?:profileBackFocus}
            else if(assigning&&initial==null){assigning=false;assignmentContext=null;assignmentExistingStaffId=null;assignmentExpectedAccountId=null}
            else close()
        }
    }
    BackHandler(enabled=activeProvisionMode==null,onBack=::leaveStaffScreen)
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
        if(peopleScope!=captured){next=null;confirmedAt=null}
        peopleScope=captured;pageFailure=false
        people=if(old!=null)AsyncState.Refreshing(old,previousAt) else AsyncState.InitialLoading(SkeletonShape.Directory)
        val outcome=try{
            val page=staffPage(model,captured.query,role=captured.directoryRole)
            if(liveStaffScope()==captured){
                next=page.nextCursor
                confirmedAt=Instant.now().toString()
            }
            if(page.data.isEmpty())AsyncState.Empty(filtered=query.isNotBlank()) else AsyncState.Ready(page.data)
        }catch(error:CancellationException){throw error}
        catch(error:Exception){when{
            error is HttpFailure&&error.status in listOf(401,403,404)->{
                if(liveStaffScope()==captured){resetProfileSelection();next=null;confirmedAt=null};AsyncState.Forbidden()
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
                val page=staffPage(model,captured.query,cursor,captured.directoryRole)
                if(peopleScope==captured&&liveStaffScope()==captured&&reload==generation&&next==cursor){
                    next=page.nextCursor
                    people=AsyncState.Ready((base+page.data).distinctBy{it.getString("id")})
                }
            }catch(error:CancellationException){throw error}
            catch(error:Exception){
                if(peopleScope==captured&&liveStaffScope()==captured&&reload==generation&&next==cursor){
                    if(error is HttpFailure&&error.status in listOf(401,403,404)){
                        resetProfileSelection();next=null;confirmedAt=null;people=AsyncState.Forbidden()
                    }else pageFailure=true
                }
            }finally{pagePending=false}
        }
    }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(browseScroll).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        PolishDetailHeader(if(assigning)R.string.class_assignments else R.string.staff_assignments,onBack=::leaveStaffScreen,backEnabled=!profileBusy,
            backModifier=Modifier.focusRequester(profileBackFocus))
        if(provisioningCreated&&(existingGranted||selectedId==provisionReceipt?.staffId)){
            Text(stringResource(if(existingGranted)R.string.admin_membership_granted else R.string.staff_provision_created),Modifier.focusRequester(provisioningReceiptFocus).focusable().semantics { liveRegion=LiveRegionMode.Polite },
                style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurface)
        }
        if(receiptVersion>0&&!assigning){
            Text(stringResource(R.string.saved),Modifier.focusRequester(profileSavedReceipt).focusable().semantics { liveRegion=LiveRegionMode.Polite },
                style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurface)
        }
        if(!assigning&&selectedId==null){
            TabRow(selectedTabIndex=if(directoryRole=="teacher")0 else 1){
                Tab(selected=directoryRole=="teacher",enabled=!profileBusy,modifier=Modifier.focusRequester(profileModeFocus),
                    onClick={if(directoryRole!="teacher")profileNavExit(profileModeFocus){resetProfileSelection();directoryRole="teacher"}},text={Text(fm("Lehrkräfte","المدرسون"))})
                Tab(selected=directoryRole=="admin",enabled=!profileBusy,modifier=Modifier.focusRequester(assignmentModeFocus),
                    onClick={if(directoryRole!="admin")profileNavExit(assignmentModeFocus){resetProfileSelection();directoryRole="admin"}},text={Text(fm("Admins","الإدارة"))})
            }
            if(visiblePeople !is AsyncState.Forbidden&&(directoryRole=="teacher"||canCreateAdmin)){
                val opener=if(directoryRole=="teacher")teacherOpener else adminOpener
                SchoolButton(fm("+ Hinzufügen","+ إضافة"),onClick={profileNavExit(opener){
                    resetProfileSelection();provisioningCreated=false;provisionReceipt=null;confirmedNewStaff=null;assignmentContext=null;roleReturnFocus=null;newStaff=if(directoryRole=="teacher")"teacher" else "choose"
                }},modifier=Modifier.fillMaxWidth().focusRequester(opener).then(if(directoryRole=="admin")Modifier.testTag("staff-create-admin-role") else Modifier),variant=SchoolButtonVariant.Primary,enabled=!profileBusy)
            }
        }
        if(selectedId==null){
            val applySearch:()->Unit={profileNavExit(profileSearchFocus){resetProfileSelection();if(assigning)assignmentResetVersion++;query=search.trim()}}
            SchoolSearchField(R.string.staff_find,search,{search=it.take(120);if(!assigning)query=it.trim()},
                onClear={profileNavExit(profileSearchFocus){resetProfileSelection();if(assigning)assignmentResetVersion++;search="";query=""}},
                enabled=!profileBusy,inputModifier=Modifier.focusRequester(profileSearchFocus),onSearch=applySearch)
            if(assigning)SchoolButton(stringResource(R.string.staff_search),onClick=applySearch,enabled=!profileBusy)
        }
        if(assigning){
            val context=assignmentContext
            val existingId=assignmentExistingStaffId
            val preferred=if(existingId!=null)(existingAssignmentProfile as? AsyncState.Ready)?.content?.takeIf{existingAssignmentVersion==(existingId to reload)&&it.optString("id")==existingId} else exactCreated?.takeIf{context!=null&&it.optString("id")==context.staffId}
            val teachers=((visiblePeople as? AsyncState.Ready)?.content?.filterNot{it.isNull("accountId")||it.getBoolean("disabled")}.orEmpty()+listOfNotNull(preferred)).distinctBy{it.getString("id")}
            val destination=assignmentClassTarget?:context?.let{receipt->if(receipt.classId!=null&&receipt.yearId!=null)SchoolWorkTarget.ClassAssignment(receipt.classId,receipt.yearId)else null}?:initial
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
        if(!assigning&&selectedId==null)AsyncSurface(visiblePeople) { rows ->
            PolishGroup {
                rows.forEach { row -> key(row.getString("id")){
                    val rowFocus=remember{FocusRequester()}
                    PolishRow(title=isolate(row.getString("displayName")),subtitle=staffMembershipLabel(row,directoryRole),enabled=visiblePeople is AsyncState.Ready&&!profileBusy,
                        modifier=Modifier.focusRequester(rowFocus)){
                        profileNavExit(rowFocus){priorDirectoryScroll=browseScroll.value;resetProfileSelection();profileOpener=rowFocus;selectedId=row.getString("id");newStaff=null}
                    }
                }}
            }
        }
        if(!assigning&&selectedId!=null)AsyncSurface(if(profileDetailId==selectedId)profileDetail else AsyncState.InitialLoading(SkeletonShape.Detail),SkeletonShape.Detail){row->
            val expected=provisionReceipt?.takeIf{it.staffId==row.optString("id")}
            if(expected!=null&&(row.optString("accountId")!=expected.accountId||row.optString("role")!=expected.role||row.optBoolean("disabled"))){
                AsyncSurface<Unit>(AsyncState.Error({reload++}),SkeletonShape.Detail){}
                return@AsyncSurface
            }
            val membership=row.optJSONObject("membership")
            val status=membership?.optString("status")
            Text(isolate(row.getString("displayName")),Modifier.semantics{heading()}.then(if(expected!=null)Modifier.testTag("staff-provision-confirmed-name")else Modifier),style=MaterialTheme.typography.titleLarge)
            staffMembershipLabel(row,directoryRole)?.let{Text(it,style=MaterialTheme.typography.bodyMedium)}
            if(!editingProfile){
                listOf("workEmail","workPhone").map{row.present(it)}.filter{it.isNotBlank()}.forEach{Text(isolate(it),style=MaterialTheme.typography.bodyMedium)}
                val assignmentToday=row.optJSONObject("assignmentToday")
                if(assignmentToday?.optString("state")=="missing")Text(fm("Keine Zuordnung am ","لا يوجد تكليف في ")+isolate(formatSchoolDate(assignmentToday.getString("asOf"),LocalConfiguration.current.locales[0])))
                if(row.optString("role")=="teacher"&&!row.optBoolean("disabled")&&!row.isNull("accountId")){
                    val assignmentOpener=remember{FocusRequester()}
                    fun openAssignment(target:SchoolWorkTarget.ClassAssignment?){
                        profileNavExit(assignmentOpener){assignmentReturnStaffId=row.getString("id");assignmentClassTarget=target?:expected?.let{receipt->if(receipt.classId!=null&&receipt.yearId!=null)SchoolWorkTarget.ClassAssignment(receipt.classId,receipt.yearId)else null};resetProfileSelection();assignmentContext=null;existingAssignmentProfile=null;assignmentExpectedAccountId=row.getString("accountId");assignmentExistingStaffId=row.getString("id");assigning=true;assignmentResetVersion++}
                    }
                    val current=row.optJSONArray("currentAssignments")
                    if(current!=null&&current.length()>0){
                        Text(fm("Klassen und Fächer","الفصول والمواد")+" · "+isolate(assignmentToday?.optString("asOf").orEmpty()),style=MaterialTheme.typography.titleMedium)
                        PolishGroup{current.objects().forEach{a->key(a.getString("id")){
                            PolishRow(title=isolate(a.getString("classCode"))+" · "+isolate(a.getString(if(LocalConfiguration.current.locales[0].language=="ar")"classNameAr" else "classNameDe")),
                                subtitle=a.present(if(LocalConfiguration.current.locales[0].language=="ar")"subjectNameAr" else "subjectNameDe").ifBlank{fm("Klasseneinsatz","تكليف الفصل")}+(if(a.optBoolean("cover"))fm(" · Vertretung"," · بديل")else ""),enabled=!profileBusy){
                                openAssignment(SchoolWorkTarget.ClassAssignment(a.getString("classId"),a.getString("yearId")))
                            }
                        }}}
                    }
                    SchoolButton(if(assignmentToday?.optString("state")=="missing")fm("Zuordnung vervollständigen","إكمال التكليف")else fm("Klassen und Zuordnungen öffnen","فتح الفصول والتكليفات"),modifier=Modifier.focusRequester(assignmentOpener),enabled=!profileBusy,onClick={openAssignment(null)})
                }
                profileGrants?.let{grantState->
                    Text(fm("Admin-Berechtigungen","صلاحيات الإدارة"),style=MaterialTheme.typography.titleMedium)
                    AsyncSurface(grantState,SkeletonShape.Directory){data->if(data.optString("accountId")==row.optString("accountId"))PolishGroup{
                        data.getJSONArray("capabilities").objects().forEach{g->key(g.getString("key")){
                            Text(staffGrantLabel(g.getString("key"))+" · "+isolate(g.getString("validFrom").take(10))+(if(g.isNull("validUntil"))"" else " – "+isolate(g.getString("validUntil").take(10))),Modifier.padding(12.dp))
                        }}
                    }}
                }
                if(status!="deleted"&&(membership?.optBoolean("wasAdmin")!=true||canCreateAdmin)){
                    SchoolButton(fm("Angaben bearbeiten","تعديل البيانات"),onClick={editingProfile=true},enabled=!profileBusy)
                }
                if(membership?.optBoolean("canManage")==true&&status!="deleted"){
                    StaffLifecycleActions(model,commands,row.getString("accountId"),membership,canCreateAdmin,openSecurity,
                        enabled=!profileBusy,requestExit={origin,commit->profileNavExit(origin){profileResetEpoch++;commit()}},
                        onLifecyclePending={lifecyclePending=it;if(it)receiptVersion=0},
                        onConfirmed={profileDirty=false;receiptVersion++;reload++},onStale=::refreshProfile)
                }
            }else key(row.getString("id"),row.optInt("revision"),profileResetEpoch){
                StaffProfileForm(model,commands,row,canCreateAdmin,enabled=taskCanEdit,canClose=!profileBusy,
                    onDirtyChange={profileDirty=it},onPendingChange={profilePending=it},refresh=::refreshProfile,
                    requestExit=::profileNavExit,close={editingProfile=false;profileDirty=false},saved={updated->onProfileSaved(updated);editingProfile=false})
            }
        }
        if(pageFailure)StaffFeedback(R.string.generic_error)
        if(selectedId==null&&next!=null&&visiblePeople is AsyncState.Ready){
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
private fun staffMembershipLabel(row:JSONObject,directoryRole:String="teacher"):String? {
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
            else -> if (roleLabels.isEmpty()||row.optBoolean("disabled")) R.string.staff_inactive else null
        }
        val label = (roleLabels + (state?.let{stringResource(it)}?:if(membership.optString("status")=="pending")fm("Aktivierung ausstehend","بانتظار التفعيل")else if(directoryRole=="admin"&&membership.optBoolean("wasAdmin")&&(0 until roles.length()).none{roles.getString(it)=="admin"})fm("Admin-Rolle inaktiv","دور الإدارة غير نشط")else fm("Aktiv","نشط"))).joinToString(" · ")
        return label.ifEmpty{null}
    }
    return (if(row.optString("role")=="teacher")fm("Lehrkraft","مدرس")else fm("Admin","الإدارة"))+" · "+(if(row.optBoolean("disabled"))fm("Inaktiv","غير نشط")else fm("Aktiv","نشط"))
}

@Composable private fun staffGrantLabel(key:String)=when(key){
    "access.manage"->fm("Hauptadmin","المدير الرئيسي")
    "school.manage"->fm("Schule und Klassen","المدرسة والفصول")
    "students.manage"->fm("Schüler und Familien","الأطفال والأسر")
    "staff.invite"->fm("Lehrkräfte hinzufügen","إضافة المعلمين")
    "attendance.supervise"->fm("Anwesenheit beaufsichtigen","الإشراف على الحضور")
    "academics.supervise"->fm("Unterricht beaufsichtigen","الإشراف على التعليم")
    "comms.publish"->fm("Mitteilungen","الإعلانات")
    "finance.read"->fm("Gebühren einsehen","عرض الرسوم")
    "finance.issue"->fm("Rechnungen erstellen","الفواتير")
    "finance.post"->fm("Zahlungen erfassen","المدفوعات")
    "finance.export"->fm("Abrechnungen exportieren","التصدير المالي")
    "bank.configure"->fm("Zahlungskonto konfigurieren","إعداد البنك")
    else->key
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

private suspend fun staffPage(model: IdentityViewModel, query: String, cursor: String? = null, role:String="teacher") =
    decodeData(model.schoolRequest("/school/staff?limit=100&query=${Uri.encode(query)}&directoryRole=${Uri.encode(role)}" +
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
    var languageOptions by remember{mutableStateOf(false)}
    var yearOptions by remember{mutableStateOf(false)}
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
    LaunchedEffect(role,canAssignClass,yearRetry) {
        if(role=="teacher"&&canAssignClass){
            years=assignmentLoad({yearRetry++}){model.records("/school/years").filter{it.getString("state")!="closed"}}
            val active=(years as? AsyncState.Ready)?.content?.firstOrNull{it.getString("state")=="active"}
            if(year.isEmpty()&&active!=null)year=active.getString("id")
        }
    }
    LaunchedEffect(role,canAssignClass,year,classRetry) {
        if(role=="teacher"&&canAssignClass&&year.isNotEmpty()){
            val requestedYear=year
            classes=AsyncState.InitialLoading()
            confirmedClassYear=""
            val read=assignmentLoad({classRetry++}){
                model.records("/school/classes?yearId=${Uri.encode(requestedYear)}&limit=100")
            }
            if(year==requestedYear){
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
    StaffContactField(R.string.staff_phone,phone,KeyboardType.Phone,!saving,Modifier.focusRequester(phoneFocus),
        error=if(serverField=="workPhone")R.string.profile_invalid else null) { phone=it.take(48);markEdited("workPhone") }
    PasswordField(password, { password=it.take(128);markEdited("password") }, R.string.password, !saving,
        modifier=Modifier.focusRequester(passwordFocus),error=if(serverField=="password")R.string.password_requirements else null)
    PasswordChecklist(password,repeatedPassword)
    PasswordField(repeatedPassword, { repeatedPassword=it.take(128);markEdited("confirmPassword") }, R.string.password_repeat, !saving,
        modifier=Modifier.focusRequester(repeatFocus),error=if(repeatedPassword.isNotEmpty()&&password!=repeatedPassword)R.string.staff_password_mismatch else null)
    SchoolButton(fm("Sprache","اللغة")+" · "+stringResource(if(locale=="de")R.string.language_de else R.string.language_ar),onClick={languageOptions=true},enabled=!saving,modifier=Modifier.fillMaxWidth())
    if(languageOptions)PolishScopeSheet(listOf(ScopeOption("ar",stringResource(R.string.language_ar)),ScopeOption("de",stringResource(R.string.language_de))),
        locale,onDismiss={languageOptions=false},onSelect={code->locale=code;languageOptions=false;markEdited("correspondenceLocale")})
    if(serverField=="correspondenceLocale")StaffFeedback(R.string.profile_invalid)
    if(role=="teacher"&&canAssignClass){
        AsyncSurface(years){rows ->
            val selectedYear=rows.firstOrNull{it.getString("id")==year}
            SchoolButton(fm("Schuljahr","السنة الدراسية")+(selectedYear?.let{" · "+isolate(it.getString("startsOn").take(4)+" / "+it.getString("endsExclusive").take(4))}?:""),onClick={yearOptions=true},enabled=!saving&&rows.isNotEmpty(),modifier=Modifier.fillMaxWidth())
            if(yearOptions)PolishScopeSheet(rows.map{ScopeOption(it.getString("id"),it.getString("startsOn")+" – "+it.getString("endsExclusive"))},year,onDismiss={yearOptions=false},onSelect={id->
                yearOptions=false;if(year!=id){year=id;classroom="";assign=false;confirmedClassYear="";classes=AsyncState.InitialLoading();markEdited("assignment")}
            })
        }
        if(year.isNotEmpty())AsyncSurface(classes){rows ->
            val options=listOf(ScopeOption("",fm("Ohne Klasse","بدون فصل")))+rows.map{ScopeOption(it.getString("id"),classLabel(it,language))}
            AssignmentScope(R.string.staff_optional_class,options,classroom,enabled=!saving&&confirmedClassYear==year,selectorTag="staff-optional-class"){id,_->
                if(confirmedClassYear==year){classroom=id;assign=id.isNotEmpty();markEdited("assignment")}
            }
        }
        if(assign&&confirmedClassYear!=year)SchoolButton(fm("Ohne Klasse fortfahren","المتابعة دون فصل"),onClick={assign=false;classroom="";markEdited("assignment")},enabled=!saving)
    }
    fun hasCurrentClass():Boolean=confirmedClassYear==year&&year.isNotEmpty()&&classroom.isNotEmpty()&&
        ((years as? AsyncState.Ready)?.content?.any{it.optString("id")==year&&it.optString("state")!="closed"}==true)&&
        ((classes as? AsyncState.Ready)?.content?.let { rows -> rows.any{it.optString("id")==classroom&&it.optString("yearId")==year} }==true)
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
private val subjectAssignmentCapabilities=setOf("academics.plan","academics.log","academics.grade","academics.publish")
private fun nativeAssignmentKind(row:JSONObject,de:Boolean):String=when(row.optString("kind")){
    "subject"->row.optString(if(de)"subjectNameDe" else "subjectNameAr").takeIf{it.isNotBlank()&&it!="null"}?:if(de)"Fach nicht bestätigt" else "مادة غير مؤكدة"
    "primary"->if(de)"Klassenleitung" else "مسؤول الفصل"
    else->if(de)"Klassenunterstützung" else "مساندة الفصل"
}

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
    var dateReadAttempt by remember{mutableStateOf(0)}
    var dates by remember{mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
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
    LaunchedEffect(dateReadAttempt){
        dates=assignmentScopeRead({dateReadAttempt++}){listOf(decodeData(model.schoolRequest("/school/publishing-options")){it as JSONObject}.data)}
    }
    val today=(dates as? AsyncState.Ready)?.content?.singleOrNull()?.optString("schoolDate")?.takeIf(::schoolDate).orEmpty()
    val yearRecord=(years as? AsyncState.Ready)?.content?.find{it.optString("id")==year}
    val selectedClass=(classView as? AsyncState.Ready)?.content?.find{it.optString("id")==classId&&it.optString("yearId")==year}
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
    if(classId.isNotEmpty()&&selectedClass!=null)key(classId){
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
        val writable=classReady&&today.isNotBlank()&&yearRecord!=null&&yearRecord.optString("state")!="closed"
        val task=NativeAssignmentTask(
            enabled=writable&&!assignmentPending,dirty=onAssignmentDirty,
            pending={assignmentPending=it;onAssignmentPending(it)},requestEditorExit=requestScopeExit,
            refresh={activeEditor=null;onAssignmentDirty(false);assignmentReadAttempt++},
            close=::closeEditor,
            confirmed={activeEditor=null;onAssignmentDirty(false);receiptVersion++;assignmentReadAttempt++},
        )
        if(receiptVersion>0)Text(stringResource(R.string.saved),
            Modifier.focusRequester(assignmentReceiptFocus).focusable().semantics { liveRegion=LiveRegionMode.Polite },
            color=MaterialTheme.colorScheme.onSurface,style=MaterialTheme.typography.bodyMedium)
        AsyncSurface(dates){}
        if(writable){
            AsyncSurface(teacherState){}
            if(teacherState is AsyncState.Ready&&people.isEmpty())AsyncSurface(AsyncState.Empty()){}
            SchoolButton(fm("Lehrkraft zuordnen","تعيين مدرس"),onClick={selectEditor(null,"new",createFocus)},
                modifier=Modifier.focusRequester(createFocus),variant=SchoolButtonVariant.Primary,
                enabled=!assignmentPending&&subjects is AsyncState.Ready&&(teacherState is AsyncState.Ready&&people.isNotEmpty()||activeEditor?.operation=="new"))
            if(activeEditor?.operation=="new"){
                AsyncSurface(subjects){}
                val catalog=(subjects as? AsyncState.Ready)?.content.orEmpty()
                DatedAssignmentForm(people,catalog,de,subjectAssignmentCapabilities,"new",task,preferredStaffId=preferredStaffId,year=yearRecord,today=today){body->
                    model.schoolCommand(commands,base,"POST",body)
                    task.confirmed()
                }
            }
        }
        AsyncSurface(assignmentView){rows->
            rows.groupBy{row->if(row.getString("kind")=="subject")"subject:"+row.optString("subjectId") else row.getString("kind")}.values.forEach{group->
                PolishGroup {
                    Text(nativeAssignmentKind(group.first(),de),Modifier.padding(start=16.dp,end=16.dp,top=10.dp).semantics{heading()},style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    group.forEachIndexed{index,row->key(row.getString("id"),row.getInt("revision")){
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    val id=row.getString("id")
                    AssignmentRow(model,commands,row,people,de,activeEditor?.takeIf{it.rowId==id}?.operation,task,today,yearRecord,
                        select={operation,opener->selectEditor(id,operation,opener)})
                    }}
                }
            }
        }
    }
}

@Composable
private fun AssignmentRow(model:IdentityViewModel,commands:SchoolCommandAttempts,row:JSONObject,people:List<JSONObject>,de:Boolean,
    operation:String?,task:NativeAssignmentTask,today:String,year:JSONObject?,select:(String,FocusRequester)->Unit){
    val path="/school/assignments/${row.getString("id")}"
    val revoked=row.getBoolean("revoked")
    val revision=row.getInt("revision")
    Column(Modifier.fillMaxWidth().padding(horizontal=16.dp,vertical=10.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
            val name=row.present("staffName")
            if(name.isNotEmpty())Text(isolate(name),Modifier.semantics { heading() },style=MaterialTheme.typography.titleMedium)
            AssignmentDetails(row,de,today)
            row.getJSONArray("substitutes").objects().forEach{entry->
                Text(stringResource(R.string.assignment_substitute),style=MaterialTheme.typography.titleMedium)
                Text(isolate(entry.getString("staffName")))
                Text(isolate("${entry.getString("from")} – ${entry.getString("untilExclusive")}"))
            }
            if(!revoked&&row.getString("untilExclusive")>today){
                var optionsOpen by remember{mutableStateOf(false)}
                SchoolButton(fm("Optionen","خيارات"),onClick={optionsOpen=!optionsOpen},enabled=task.enabled)
                if(optionsOpen)FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    listOf("end" to R.string.assignment_end,"replace" to R.string.assignment_replace,
                        "substitute" to R.string.assignment_substitute,"revoke" to R.string.assignment_revoke).forEach{(kind,label)->key(kind){
                        val opener=remember{FocusRequester()}
                        Choice(operation==kind,label,enabled=task.enabled,modifier=Modifier.focusRequester(opener)){select(kind,opener)}
                    }}
                }
                when(operation){
                    "end"->AssignmentEndForm(row,task,today,year?.optString("endsExclusive").orEmpty()){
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
                        DatedAssignmentForm(people.filter{it.optString("id")!=row.optString("staffId")},emptyList(),de,actions,operation,task,year=year,today=today,parent=row){body->
                            if(operation=="replace")model.schoolCommand(commands,path,"PATCH",JSONObject().put("revision",revision).put("replacement",body))
                            else model.schoolCommand(commands,"$path/substitutes","POST",body.put("revision",revision))
                            task.confirmed()
                        }
                    }
                }
            }
        }
}

@Composable
private fun AssignmentEndForm(row:JSONObject,task:NativeAssignmentTask,today:String,yearEnd:String,save:suspend (String)->Unit){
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
    StaffProfileText(R.string.assignment_until,until,"until",mapOf("until" to fieldFocus),error?:if(until.length==10&&!(dateRange(row.getString("from"),until)&&until>=today&&until<=yearEnd))"until" else null,enabled=task.enabled&&!denied,direction=TextDirection.Ltr){
        until=it.take(10);task.dirty(until!=original);error=null
    }
    if(denied)StaffFeedback(R.string.forbidden)
    if(conflict){
        StaffFeedback(R.string.conflict)
        SchoolButton(stringResource(R.string.retry),onClick={task.requestEditorExit(retryFocus,task.refresh)},
            enabled=task.enabled,modifier=Modifier.focusRequester(retryFocus))
    }
    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Submit(task.enabled&&!conflict&&!denied&&(dateRange(row.getString("from"),until)&&until>=today&&until<=yearEnd),success=null,onPendingChange=task.pending,failureLabel=R.string.assignment_write_failed,
            onHttpFailure={errorResponse->
                if(errorResponse.code=="stale_revision"||errorResponse.status==404){conflict=true;true}
                else if(errorResponse.status in listOf(401,403)){denied=true;true}
                else{error=if(errorResponse.fields.containsKey("untilExclusive"))"until" else null;error!=null}
            }){
            if(!(dateRange(row.getString("from"),until)&&until>=today&&until<=yearEnd)||conflict||denied)return@Submit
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
    task:NativeAssignmentTask,preferredStaffId:String?=null,year:JSONObject?=null,today:String="",parent:JSONObject?=null,save:suspend (JSONObject)->Unit,
){
    ActiveTask()
    val initialStaff=preferredStaffId?.takeIf{id->mode=="new"&&people.any{it.optString("id")==id}}.orEmpty()
    fun bounds(id:String):Pair<String,String>?{
        val person=people.find{it.optString("id")==id}?:return null
        val start=listOf(today,year?.optString("startsOn").orEmpty(),person.optString("activeFrom"),parent?.optString("from").orEmpty()).maxOrNull().orEmpty()
        val end=listOfNotNull(year?.optString("endsExclusive")?.takeIf(::schoolDate),person.optString("activeUntil").takeIf(::schoolDate),parent?.optString("untilExclusive")?.takeIf(::schoolDate)).minOrNull().orEmpty()
        return if(dateRange(start,end))start to end else null
    }
    val initialBounds=bounds(initialStaff)
    var staff by remember{mutableStateOf(initialStaff)}
    val kind="subject"
    var subject by remember{mutableStateOf("")}
    var from by remember{mutableStateOf(initialBounds?.first.orEmpty())}
    var until by remember{mutableStateOf(initialBounds?.second.orEmpty())}
    var capabilities by remember{mutableStateOf(actions)}
    var editRights by remember{mutableStateOf(false)}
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
        task.dirty(staff!=initialStaff||subject.isNotEmpty()||from!=initialBounds?.first.orEmpty()||until!=initialBounds?.second.orEmpty()||capabilities!=actions)
    }
    fun valid()=people.any{it.optString("id")==staff}&&capabilities.isNotEmpty()&&capabilities.all{it in actions}&&schoolDate(from)&&
        bounds(staff)?.let{range->from>=range.first&&from<range.second&&(mode=="replace"||dateRange(from,until)&&until<=range.second)}==true&&
        (mode!="new"||subjects.any{it.optString("id")==subject})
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
                enabled=fieldsEnabled,externalFocus=fieldFocus["staffId"]){id,_->staff=id;val range=bounds(id);from=range?.first.orEmpty();until=if(mode=="substitute")"" else range?.second.orEmpty();markDraft("staffId")}
            if(error=="staffId")StaffFeedback(R.string.profile_invalid)
            if(mode=="new"){
                AssignmentScope(R.string.assignment_subject,subjects.map{row->
                    ScopeOption(row.getString("id"),row.getString(if(de)"nameDe" else "nameAr"))
                },subject,enabled=fieldsEnabled,externalFocus=fieldFocus["subjectId"]){id,_->subject=id;markDraft("subjectId")}
                if(error=="subjectId")StaffFeedback(R.string.profile_invalid)
            }
            StaffProfileText(R.string.assignment_from,from,"from",fieldFocus,error?:if(from.length==10&&!schoolDate(from))"from" else null,enabled=fieldsEnabled,direction=TextDirection.Ltr){
                from=it.take(10);markDraft("from")
            }
            if(mode!="replace")StaffProfileText(R.string.assignment_until,until,"until",fieldFocus,error?:if(until.length==10&&(!schoolDate(until)||schoolDate(from)&&from>=until))"until" else null,enabled=fieldsEnabled,direction=TextDirection.Ltr){
                until=it.take(10);markDraft("until")
            }
            if(mode=="substitute"){
                SchoolButton(fm("Vertretungsrechte eingrenzen (optional)","تحديد صلاحيات البديل (اختياري)"),onClick={editRights=!editRights},enabled=fieldsEnabled)
                if(editRights)PolishGroup {
                    actionLabels.filterKeys{it in actions}.entries.forEachIndexed{index,(cap,label)->
                        SchoolToggleRow(stringResource(label),cap in capabilities,enabled=fieldsEnabled,
                            modifier=if(index==0)Modifier.focusRequester(fieldFocus.getValue("capabilities")) else Modifier){
                            capabilities=if(it)capabilities+cap else capabilities-cap;markDraft("capabilities")
                        }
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
private fun AssignmentDetails(row: JSONObject, de: Boolean,today:String) {
    val locale=LocalConfiguration.current.locales[0]
    val status=when{row.optBoolean("revoked")->fm("Widerrufen","ملغى");today.isBlank()->fm("Stichtag nicht bestätigt","التاريخ غير مؤكد");row.getString("untilExclusive")<=today->fm("Beendet","منتهٍ");row.getString("from")>today->fm("Geplant","قادِم");else->fm("Aktiv","ساري")}
    Text(isolate(formatSchoolDate(row.getString("from"),locale)+" – "+formatSchoolDate(row.getString("untilExclusive"),locale))+" · "+status,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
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
