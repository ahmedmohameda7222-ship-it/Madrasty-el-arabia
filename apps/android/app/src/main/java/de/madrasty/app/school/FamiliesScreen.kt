package de.madrasty.app.school

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SkeletonShape
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.focusable
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Alignment
import androidx.compose.material3.ListItem
import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.saveable.rememberSaveable
import kotlinx.coroutines.delay
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalInputModeManager
import de.madrasty.app.identity.KinderBrowsePosition
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.selection.selectableGroup
import java.time.LocalDate
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.R
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.ProfileDiscardConfirmation
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.Persona
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.PolishScopeSheet
import de.madrasty.app.ui.SchoolAvatar
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolSearchField
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.rememberAuthorizedGuardianChild
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private typealias Picker = AsyncState<WirePage<List<JSONObject>>>

@Composable
internal fun FamiliesScreen(model: IdentityViewModel, initialStudent: String? = null,
    initialGuardian: String? = null, initialLink: String? = null, addGuardian: Boolean = false,
    openEnrollment: (String)->Unit = {},openPayer:((String)->Unit)?=null,openInvoices:((String)->Unit)?=null,openStops:((String)->Unit)?=null,initialGroup:String?=null,
    closeWorkspace:(()->Unit)?=null,rootScroll:ScrollState?=null,studentsBrowse:NativeStudentBrowse?=null,familiesBrowse:NativeStudentBrowse?=null,ungroupedBrowse:NativeStudentBrowse?=null,
    openOversight:((String,String)->Unit)?=null,
) {
    var mode by rememberSaveable(initialGuardian) { mutableStateOf(if(initialGuardian!=null)"guardians" else "students") }
    var target by rememberSaveable(initialGuardian,initialStudent) { mutableStateOf(initialGuardian ?: initialStudent) }
    var wizard by rememberSaveable(addGuardian) { mutableStateOf(addGuardian) }
    var group by rememberSaveable(initialGroup) { mutableStateOf(initialGroup) }
    var directoryAction by rememberSaveable(model.session?.actor){mutableStateOf<String?>(null)}
    var directoryActionCaller by rememberSaveable(model.session?.actor){mutableStateOf<String?>(null)}
    var groupAction by rememberSaveable(model.session?.actor){mutableStateOf<String?>(null)}
    var addStudentMenu by rememberSaveable(model.session?.actor){mutableStateOf(false)}
    var directoryOptions by remember(model.session?.actor){mutableStateOf(false)}
    val addStudentFocus=remember{FocusRequester()}
    var addStudentWasFocused by remember{mutableStateOf(false)}
    var restoreAddStudentFocus by remember{mutableStateOf(false)}
    var forStudent by rememberSaveable { mutableStateOf<String?>(null) }
    var retainedRelationshipCaller by remember(model.session?.actor){mutableStateOf<NativeRelationshipCaller?>(null)}
    var relationshipReturn by remember(model.session?.actor){mutableStateOf<NativeRelationshipCaller?>(null)}
    val relationshipBrowse=remember(model.session?.actor,forStudent){NativeStudentBrowse()}

    val requests=remember{mutableMapOf<String,Pair<String,String>>()}
    val localStudentBrowse=remember(model.session?.actor){NativeStudentBrowse()}
    val localFamilyBrowse=remember(model.session?.actor){NativeStudentBrowse()}
    val localUngroupedBrowse=remember(model.session?.actor){NativeStudentBrowse()}
    val groupBrowse=familiesBrowse?:localFamilyBrowse
    var legacyFromDirectory by rememberSaveable(model.session?.actor){mutableStateOf(false)}
    val legacyLauncher=remember{FocusRequester()}
    var familyLauncherFocus by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(mode,familyLauncherFocus,windowFocused){
        if(mode=="families"&&familyLauncherFocus&&windowFocused){
            withFrameNanos{};runCatching{legacyLauncher.requestFocus()};familyLauncherFocus=false
        }
    }
    val navigationScope=rememberCoroutineScope()
    val editGate=remember(model.session?.actor,mode,target,group,wizard){NativeStudentEditGate()}
    var createdFamily by remember(model.session?.actor){mutableStateOf<String?>(null)}
    var createdFamilyReceipt by remember(model.session?.actor){mutableStateOf<JSONObject?>(null)}
    val editorBack=remember(model.session?.actor,mode,target){FocusRequester()}
    var studentRecordCaller by remember(model.session?.actor){mutableStateOf<NativeStudentRecordCaller?>(null)}
    var returningStudentRecord by remember(model.session?.actor){mutableStateOf<NativeStudentRecordCaller?>(null)}
    var returningGroupMember by remember(model.session?.actor){mutableStateOf<NativeFamilyGroupMemberCaller?>(null)}
    // The external route owns the entry boundary; nested family steps
    // retain their existing local Back behavior. Both system and visible
    // Back use this one dispatcher instead of competing wrapper controls.
    val atEntry=closeWorkspace!=null&&when{
        wizard -> addGuardian
        target!=null -> forStudent==null&&group==null&&(target==initialStudent||target==initialGuardian)
        group!=null -> group==initialGroup||addGuardian
        else -> mode!="guardians"||forStudent==null&&!legacyFromDirectory
    }
    fun back(){
        if(directoryAction!=null&&group==null&&target==null&&!wizard){
            mode=directoryActionCaller?:mode;directoryAction=null;directoryActionCaller=null
            return
        }
        if(atEntry){closeWorkspace?.invoke();return}
        val relationshipStudent=forStudent
        val source=studentRecordCaller
        if(source!=null&&(source.destinationMode=="guardians"&&mode=="guardians"&&target==source.destination||
            source.destinationMode=="families"&&target==null&&group==source.destination)){
            returningStudentRecord=source;studentRecordCaller=null
            target=source.student;mode="students";group=source.group;forStudent=null
            return
        }
        when{
            wizard->wizard=false
            target!=null->target=null
            group!=null->{group=null;groupAction=null;directoryActionCaller?.let{mode=it};directoryActionCaller=null}
            mode=="guardians"&&relationshipStudent!=null->{
                val caller=retainedRelationshipCaller?.takeIf{it.student==relationshipStudent}
                relationshipReturn=caller;retainedRelationshipCaller=null
                target=relationshipStudent;mode="students";group=caller?.group;forStudent=null
            }
            mode=="guardians"->{mode="families";forStudent=null;legacyFromDirectory=false}
            else->closeWorkspace?.invoke()
        }
    }
    fun guardedBack(){
        if(wizard||target!=null||group!=null)editGate.request(editorBack,::back)else back()
    }
    BackHandler(enabled=closeWorkspace!=null||wizard||target!=null||group!=null||mode=="guardians"||directoryAction!=null){guardedBack()}
    LaunchedEffect(addStudentMenu,restoreAddStudentFocus,windowFocused,wizard,group,target){
        if(!addStudentMenu&&restoreAddStudentFocus&&windowFocused&&!wizard&&group==null&&target==null){
            restoreAddStudentFocus=false;withFrameNanos{};runCatching{addStudentFocus.requestFocus()}
        }
    }
    fun beginFamilyAction(action:String){
        if(directoryAction==null)directoryActionCaller=mode
        directoryAction=action;forStudent=null;mode="families"
        navigationScope.launch{rootScroll?.scrollTo(0)}
    }
    fun selectDirectoryMode(next:String){
        directoryAction=null;directoryActionCaller=null;groupAction=null;mode=next;forStudent=null
    }
    if(wizard){
        SchoolButton(stringResource(R.string.back),onClick={guardedBack()},modifier=Modifier.testTag("family-wizard-exit").focusRequester(editorBack),enabled=!editGate.pending)
        key(editGate.reset){FamilyWizard(model,openPayer!=null,requests,editGate){receipt->
            val id=receipt.getString("familyId")
            createdFamily=id;createdFamilyReceipt=receipt;wizard=false;group=id;mode="families"
            navigationScope.launch{rootScroll?.scrollTo(0)}
        }}
        NativeStudentExitDialog(editGate)
        return
    }
    if(target!=null){
        SchoolButton(stringResource(R.string.back),onClick={guardedBack()},modifier=Modifier.focusRequester(editorBack))
        val id=target!!
        val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
        key(model.session?.actor,mode,id){FamilyRecord(model,mode,id,requests,initialLink,forStudent,openEnrollment,
            pickGuardian={name->
                retainedRelationshipCaller=NativeRelationshipCaller(id,name,group,rootScroll?.value?:0,keyboard)
                forStudent=id;mode="guardians";target=null;group=null;legacyFromDirectory=false
                navigationScope.launch{rootScroll?.scrollTo(0)}
            },openGroup={destination->
                if(mode=="students")studentRecordCaller=NativeStudentRecordCaller(id,group,"families",destination,rootScroll?.value?:0,keyboard)
                group=destination;target=null;mode="families";navigationScope.launch{rootScroll?.scrollTo(0)}
            },openGuardian={destination->
                if(mode=="students")studentRecordCaller=NativeStudentRecordCaller(id,group,"guardians",destination,rootScroll?.value?:0,keyboard)
                mode="guardians";target=destination;navigationScope.launch{rootScroll?.scrollTo(0)}
            },openPayer=openPayer,openInvoices=openInvoices,openStops=openStops,openOversight=openOversight,
            restoreRelationship=relationshipReturn?.takeIf{it.student==id},rootScroll=rootScroll,editGate=editGate,
            restoreStudentRecord=returningStudentRecord?.takeIf{it.student==id},studentRecordRestored={returningStudentRecord=null},
            relationshipRestored={relationshipReturn=null}){target=it}}
        NativeStudentExitDialog(editGate)
        return
    }
    if(group!=null){
        val id=group!!
        val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
        SchoolButton(stringResource(R.string.back),onClick={guardedBack()},modifier=Modifier.focusRequester(editorBack))
        key(model.session?.actor,id){FamilyGroupScreen(model,id,requests,editGate,rootScroll,
            returningMember=returningGroupMember?.takeIf{it.group==id},memberRestored={returningGroupMember=null},
            creationConfirmed=createdFamily==id,creationResult=createdFamilyReceipt?.takeIf{it.optString("familyId")==id},
            creationAcknowledged={if(createdFamily==id){createdFamily=null;createdFamilyReceipt=null}},
            initialAction=groupAction,initialActionAcknowledged={groupAction=null}){kind,person->
            returningGroupMember=NativeFamilyGroupMemberCaller(id,kind,person,rootScroll?.value?:0,keyboard)
            mode=kind;target=person
            navigationScope.launch{rootScroll?.scrollTo(0)}
        }}
        NativeStudentExitDialog(editGate)
        return
    }
    val callerStudent=forStudent
    if(mode=="guardians"&&callerStudent!=null){
        ActiveTask()
        SchoolButton(stringResource(R.string.back),onClick={back()})
        NativeGuardianRelationshipPicker(model,callerStudent,retainedRelationshipCaller,relationshipBrowse,rootScroll){row->
            target=row.getString("id")
            navigationScope.launch{rootScroll?.scrollTo(0)}
        }
        return
    }
    val actor=model.session?.actor
    val compactDirectory=actor?.persona==Persona.Admin&&closeWorkspace==null
    var overview by remember(actor){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading(SkeletonShape.Card))}
    var retryOverview by remember(actor){mutableStateOf(0)}
    val overviewError=fm("Übersicht zu Schülern und Familien konnte nicht geladen werden","تعذّر تحميل ملخص الطلاب والأسر")
    LaunchedEffect(actor,retryOverview,overviewError,compactDirectory){
        if(compactDirectory)return@LaunchedEffect
        if(actor==null){overview=AsyncState.Forbidden();return@LaunchedEffect}
        overview=AsyncState.InitialLoading(SkeletonShape.Card)
        overview=try{
            val data=item(model,"/school/families/summary")
            if(model.session?.actor==actor)AsyncState.Ready(data)else AsyncState.Forbidden()
        }catch(cancel:CancellationException){throw cancel}
        catch(error:HttpFailure){if(error.status in listOf(401,403,404))AsyncState.Forbidden()else AsyncState.Error({retryOverview++},overviewError)}
        catch(_:Exception){if(!model.hasValidatedNetwork())AsyncState.Offline{retryOverview++}else AsyncState.Error({retryOverview++},overviewError)}
    }
    Text(fm("Schüler und Familien","الطلاب والأسر"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(!compactDirectory)AsyncSurface(overview,SkeletonShape.Card){data->
        Text(fm("Aktive Schüler: ","الطلاب النشطون: ")+data.optInt("activeStudents")+" · "+fm("Familien: ","الأسر: ")+data.optInt("families"))
    }
    val openAddStudent={restoreAddStudentFocus=addStudentWasFocused;directoryOptions=false;addStudentMenu=true}
    if(compactDirectory)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
        Button(onClick=openAddStudent,modifier=Modifier.weight(1f).heightIn(min=48.dp).focusRequester(addStudentFocus).onFocusChanged{addStudentWasFocused=it.isFocused}){
            Icon(painterResource(R.drawable.ic_comms_add),null,Modifier.size(20.dp))
            Spacer(Modifier.width(6.dp));Text(fm("Schüler hinzufügen","إضافة طالب"))
        }
        if(mode=="families")Box {
            SchoolButton(fm("Optionen","خيارات"),onClick={addStudentMenu=false;directoryOptions=true})
            DropdownMenu(expanded=directoryOptions,onDismissRequest={directoryOptions=false}){
                if(mode=="families")DropdownMenuItem(text={Text(fm("Person zur Familie hinzufügen","إضافة ولي أمر لأسرة"))},onClick={directoryOptions=false;beginFamilyAction("guardian")})
            }
        }
    }else{
        SchoolButton(fm("Schüler hinzufügen","إضافة طالب"),onClick=openAddStudent,variant=SchoolButtonVariant.Primary,modifier=Modifier.fillMaxWidth().focusRequester(addStudentFocus).onFocusChanged{addStudentWasFocused=it.isFocused})
        SchoolButton(fm("Person zur Familie hinzufügen","إضافة ولي أمر لأسرة"),onClick={beginFamilyAction("guardian")},modifier=Modifier.fillMaxWidth())
    }
    if(addStudentMenu){
        val choices=listOf(ScopeOption("new",fm("Neue Familie hinzufügen","إضافة أسرة جديدة")),
            ScopeOption("existing",fm("Schüler zu bestehender Familie hinzufügen","إضافة طالب لأسرة موجودة")))
        PolishScopeSheet(choices,null,onDismiss={addStudentMenu=false},onSelect={choice->
            addStudentMenu=false;restoreAddStudentFocus=false
            if(choice=="new"){directoryAction=null;directoryActionCaller=null;wizard=true}
            else if(choice=="existing")beginFamilyAction("child")
        })
    }
    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        FilterChip(mode=="students",onClick={selectDirectoryMode("students")},label={Text(stringResource(R.string.nav_students))})
        FilterChip(mode=="families",onClick={selectDirectoryMode("families")},label={Text(stringResource(R.string.families))})
    }
    if(directoryAction!=null)Text(fm("Wählen Sie zuerst die Familie aus.","اختر الأسرة أولًا."),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(mode=="guardians"||closeWorkspace!=null||directoryAction!=null)TextButton(onClick={back()}){Text(stringResource(R.string.back))}
    if(mode=="students")NativeStudentDirectory(model,studentsBrowse?:localStudentBrowse,rootScroll,compactDirectory){row->
        target=row.getString("id")
        navigationScope.launch{rootScroll?.scrollTo(0)}
    }else if(mode=="families")NativeFamilyDirectory(model,familiesBrowse?:localFamilyBrowse,rootScroll,
        onLegacyOpenerReady={familyLauncherFocus=true},compact=compactDirectory){row->
        groupAction=directoryAction;directoryAction=null
        group=row.getString("id")
        navigationScope.launch{rootScroll?.scrollTo(0)}
    }else if(mode=="guardians"&&forStudent==null)NativeUngroupedDirectory(model,ungroupedBrowse?:localUngroupedBrowse,rootScroll){row->
        target=row.getString("id")
        navigationScope.launch{rootScroll?.scrollTo(0)}
    }else key(mode){RecordPicker(model,mode){row->target=row.getString("id")}}
    if(mode=="families"&&directoryAction==null){
        val groupCount=(overview as? AsyncState.Ready)?.content?.takeIf{it.has("ungroupedGuardians")}?.optInt("ungroupedGuardians")
        val label=fm("Sorgeberechtigte ohne Familiengruppe","أولياء الأمور بدون أسرة")
        val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
        SchoolButton(label+(groupCount?.let{" · $it"}?:""),onClick={
            val current=groupBrowse.confirmedBrowse?.takeIf{it.first.query==groupBrowse.filter}
            groupBrowse.anchor=current?.let{NativeStudentAnchor(it.first,FamilyLegacyOpener,it.second,rootScroll?.value?:0,keyboard)}
            legacyFromDirectory=true;mode="guardians";forStudent=null
            navigationScope.launch{rootScroll?.scrollTo(0)}
        },modifier=Modifier.fillMaxWidth().focusRequester(legacyLauncher))
    }
}

internal class NativeStudentBrowse {
    var query by mutableStateOf("")
    var filter by mutableStateOf("")
    var status by mutableStateOf("")
    var classId by mutableStateOf("")
    internal var anchor by mutableStateOf<NativeStudentAnchor?>(null)
    internal var confirmedBrowse by mutableStateOf<Pair<StudentDirectoryRequest,Int>?>(null)
}

internal data class StudentDirectoryRequest(val query:String,val status:String,val classId:String)
internal data class NativeStudentAnchor(val request:StudentDirectoryRequest,val opener:String,val depth:Int,val scroll:Int,val keyboard:Boolean)

@Composable
internal fun NativeStudentScope(label:String,choices:List<ScopeOption>,selected:String,enabled:Boolean=true,modifier:Modifier=Modifier.fillMaxWidth(),select:(String)->Unit) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    var focused by remember { mutableStateOf(false) }
    var restoreFocus by remember { mutableStateOf(false) }
    val opener=remember{FocusRequester()}
    LaunchedEffect(enabled){if(!enabled)expanded=false}
    LaunchedEffect(expanded){if(!expanded&&restoreFocus){restoreFocus=false;withFrameNanos{};opener.requestFocus()}}
    SchoolButton(
        "$label · ${choices.firstOrNull{it.id==selected}?.label?:stringResource(R.string.choose)}",
        onClick={restoreFocus=focused;expanded=true},
        modifier=modifier.focusRequester(opener).onFocusChanged{focused=it.isFocused},
        enabled=enabled,
    )
    if(expanded&&enabled)PolishScopeSheet(choices,selected,onDismiss={expanded=false},onSelect={value->select(value);expanded=false})
}

private const val FamilyLegacyOpener="family-ungrouped-opener"
private enum class NativeDirectoryMode { Students, Families, Ungrouped, Relationship }
private data class NativeRelationshipCaller(val student:String,val name:String,val group:String?,val scroll:Int,val keyboard:Boolean)
private data class StudentCallerReady(val student:String,val name:String)


@Composable
private fun NativeStudentDirectory(model:IdentityViewModel,browse:NativeStudentBrowse,rootScroll:ScrollState?,compact:Boolean=false,select:(JSONObject)->Unit){
    NativeScopedDirectory(model,NativeDirectoryMode.Students,browse,rootScroll,select,compact=compact)
}

@Composable
private fun NativeFamilyDirectory(model:IdentityViewModel,browse:NativeStudentBrowse,rootScroll:ScrollState?,onLegacyOpenerReady:()->Unit,compact:Boolean=false,select:(JSONObject)->Unit){
    NativeScopedDirectory(model,NativeDirectoryMode.Families,browse,rootScroll,select,onLegacyOpenerReady,compact=compact)
}

@Composable
private fun NativeUngroupedDirectory(model:IdentityViewModel,browse:NativeStudentBrowse,rootScroll:ScrollState?,select:(JSONObject)->Unit){
    NativeScopedDirectory(model,NativeDirectoryMode.Ungrouped,browse,rootScroll,select)
}

@Composable
private fun NativeGuardianRelationshipPicker(model:IdentityViewModel,callerStudent:String,retained:NativeRelationshipCaller?,browse:NativeStudentBrowse,
    rootScroll:ScrollState?,select:(JSONObject)->Unit){
    val actor=model.session?.actor
    val known=retained?.takeIf{it.student==callerStudent}
    var contextRetry by remember(actor,callerStudent){mutableStateOf(0)}
    var context by remember(actor,callerStudent){
        mutableStateOf<AsyncState<StudentCallerReady>>(
            if(known!=null&&actor!=null)AsyncState.Ready(StudentCallerReady(known.student,known.name))
            else AsyncState.InitialLoading(SkeletonShape.Profile)
        )
    }
    LaunchedEffect(actor,callerStudent,contextRetry){
        if(actor==null){context=AsyncState.Forbidden();return@LaunchedEffect}
        if(known!=null)return@LaunchedEffect
        context=try{
            val student=item(model,"/school/students/$callerStudent")
            if(model.session?.actor==actor&&student.optString("id")==callerStudent)
                AsyncState.Ready(StudentCallerReady(callerStudent,student.getString("displayName")))else AsyncState.Forbidden()
        }catch(cancel:CancellationException){throw cancel}
        catch(error:HttpFailure){if(error.status in listOf(401,403,404))AsyncState.Forbidden()else AsyncState.Error({contextRetry++})}
        catch(_:Exception){if(!model.hasValidatedNetwork())AsyncState.Offline{contextRetry++}else AsyncState.Error({contextRetry++})}
    }
    AsyncSurface(context,SkeletonShape.Profile){identity->
        if(identity.student==callerStudent){
            Text(isolate(identity.name),style=MaterialTheme.typography.titleMedium)
            NativeScopedDirectory(model,NativeDirectoryMode.Relationship,browse,rootScroll,select)
        }
    }
}

@Composable
private fun NativeScopedDirectory(model:IdentityViewModel,mode:NativeDirectoryMode,browse:NativeStudentBrowse,rootScroll:ScrollState?,
    select:(JSONObject)->Unit,onLegacyOpenerReady:(()->Unit)?=null,compact:Boolean=false) {
    val students=mode==NativeDirectoryMode.Students
    val families=mode==NativeDirectoryMode.Families
    val ungrouped=mode==NativeDirectoryMode.Ungrouped
    val endpoint=when(mode){NativeDirectoryMode.Students->"students";NativeDirectoryMode.Families->"families";NativeDirectoryMode.Ungrouped,NativeDirectoryMode.Relationship->"guardians"}
    val actor=model.session?.actor
    val language=LocalConfiguration.current.locales[0].language
    val request=StudentDirectoryRequest(browse.filter,browse.status.takeIf{students}.orEmpty(),browse.classId.takeIf{students}.orEmpty())
    val currentRequest by rememberUpdatedState(request)
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
    val focus=remember{FocusRequester()}
    val scope=rememberCoroutineScope()
    var retry by remember(actor,request){mutableStateOf(0)}
    var confirmedAt by remember(actor,request){mutableStateOf("")}
    var confirmedPage by remember(actor,request){mutableStateOf<WirePage<List<JSONObject>>?>(null)}
    var depth by remember(actor,request){mutableStateOf(1)}
    val cursors=remember(actor,request){mutableSetOf<String>()}
    var state by remember(actor,request){mutableStateOf<Picker>(AsyncState.InitialLoading(SkeletonShape.Directory))}
    var loadingPage by remember(actor,request){mutableStateOf(false)}
    var pageError by remember(actor,request){mutableStateOf(false)}
    var returnFocus by remember(actor,request){mutableStateOf<String?>(null)}
    val filtered=request.query.isNotEmpty()||request.status.isNotEmpty()||request.classId.isNotEmpty()
    val waitingQuery=browse.query.trim()!=request.query
    fun clear(){browse.anchor=null;browse.query="";browse.filter="";browse.status="";browse.classId=""}
    fun search(){if(waitingQuery){browse.anchor=null;browse.filter=browse.query.trim()}else retry++}
    LaunchedEffect(browse.query){
        delay(250)
        if(browse.filter!=browse.query.trim()){browse.anchor=null;browse.filter=browse.query.trim()}
    }
    suspend fun read(cursor:String?):WirePage<List<JSONObject>>{
        val suffix=cursor?.let{"&cursor=${Uri.encode(it)}"}.orEmpty()
        return listPage(model,"/school/$endpoint?query=${Uri.encode(request.query)}&sort=name"+
            (if(request.status.isNotEmpty())"&state=${Uri.encode(request.status)}" else "")+
            (if(request.classId.isNotEmpty())"&classId=${Uri.encode(request.classId)}" else "")+
            (if(ungrouped)"&ungrouped=true" else "")+suffix)
    }
    fun failure(error:Throwable):Picker{
        val previous=confirmedPage
        return when{
            error is HttpFailure&&error.status in listOf(401,403,404)->{
                confirmedPage=null;confirmedAt="";browse.confirmedBrowse=null;if(browse.anchor?.keyboard==true||keyboard)returnFocus="heading";browse.anchor=null;AsyncState.Forbidden()
            }
            previous!=null&&confirmedAt.isNotEmpty()->AsyncState.Stale(previous,confirmedAt){retry++}
            !model.hasValidatedNetwork()->AsyncState.Offline{retry++}
            else->AsyncState.Error({retry++})
        }
    }
    LaunchedEffect(actor,request,retry){
        if(actor==null){state=AsyncState.Forbidden();return@LaunchedEffect}
        val old=confirmedPage
        state=if(old!=null&&confirmedAt.isNotEmpty())AsyncState.Refreshing(old,confirmedAt) else AsyncState.InitialLoading(SkeletonShape.Directory)
        val requestedDepth=browse.anchor?.takeIf{it.request==request}?.depth?:depth
        var pages=1
        try{
            var page=read(null)
            val seen=mutableSetOf<String>()
            while(pages<requestedDepth){
                val cursor=page.nextCursor?:break
                if(!seen.add(cursor)){page=page.copy(nextCursor=null);break}
                val following=read(cursor)
                val present=page.data.map{it.getString("id")}.toSet()
                page=WirePage(page.data+following.data.filter{it.getString("id") !in present},following.nextCursor)
                pages++
            }
            if(model.session?.actor!=actor||currentRequest!=request)return@LaunchedEffect
            cursors.clear();cursors.addAll(seen)
            if(page.nextCursor?.let(cursors::contains)==true)page=page.copy(nextCursor=null)
            depth=pages;browse.confirmedBrowse=request to pages;confirmedPage=page;confirmedAt=java.time.Instant.now().toString();pageError=false
            state=if(page.data.isEmpty()&&page.nextCursor==null)AsyncState.Empty(filtered,if(filtered)({clear()})else null)else AsyncState.Ready(page)
        }catch(cancel:CancellationException){throw cancel}
        catch(error:Exception){if(model.session?.actor==actor&&currentRequest==request)state=failure(error)}
    }
    var classes by remember(actor){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    var retryClasses by remember(actor){mutableStateOf(0)}
    LaunchedEffect(actor,retryClasses,students){
        if(!students)return@LaunchedEffect
        if(actor==null){classes=AsyncState.Forbidden();return@LaunchedEffect}
        classes=AsyncState.InitialLoading(SkeletonShape.List)
        classes=try{
            val available=model.records("/school/classes?limit=100")
            if(model.session?.actor!=actor)AsyncState.Forbidden()
            else{
                if(browse.classId.isNotBlank()&&browse.classId!="none"&&available.none{it.getString("id")==browse.classId}){
                    browse.anchor=null;browse.classId=""
                }
                AsyncState.Ready(available)
            }
        }
        catch(cancel:CancellationException){throw cancel}
        catch(error:HttpFailure){if(error.status in listOf(401,403,404))AsyncState.Forbidden()else AsyncState.Error({retryClasses++})}
        catch(_:Exception){if(!model.hasValidatedNetwork())AsyncState.Offline{retryClasses++}else AsyncState.Error({retryClasses++})}
    }
    val classOptions=(classes as? AsyncState.Ready)?.content.orEmpty().map{ScopeOption(it.getString("id"),isolate(classLabel(it,language)))}
    val page=(state as? AsyncState.Ready)?.content
    LaunchedEffect(page,state,browse.anchor,windowFocused){
        val saved=browse.anchor?:return@LaunchedEffect
        if(!windowFocused||saved.request!=request||waitingQuery)return@LaunchedEffect
        if(page==null&&state !is AsyncState.Empty)return@LaunchedEffect
        val launcher=families&&saved.opener==FamilyLegacyOpener&&onLegacyOpenerReady!=null
        val valid=launcher||page?.data?.any{it.getString("id")==saved.opener}==true
        if(valid&&rootScroll!=null&&saved.scroll>0){
            withTimeoutOrNull(1_000){snapshotFlow{rootScroll.maxValue}.first{it in 1 until Int.MAX_VALUE}}
            rootScroll.scrollTo(saved.scroll.coerceAtMost(rootScroll.maxValue))
        }
        if(saved.keyboard){
            if(launcher)onLegacyOpenerReady?.invoke()
            else returnFocus=if(valid)saved.opener else "heading"
        }
        browse.anchor=null
    }
    LaunchedEffect(returnFocus,windowFocused){
        if(returnFocus!=null&&windowFocused){withFrameNanos{};runCatching{focus.requestFocus()};returnFocus=null}
    }
    val title=when(mode){
        NativeDirectoryMode.Students->stringResource(R.string.nav_students)
        NativeDirectoryMode.Families->stringResource(R.string.families)
        NativeDirectoryMode.Ungrouped->fm("Sorgeberechtigte ohne Familiengruppe","أولياء الأمور بدون أسرة")
        NativeDirectoryMode.Relationship->stringResource(R.string.choose_guardian_for_student)
    }
    if(!compact)Text(title,Modifier.semantics{heading()}.then(if(returnFocus=="heading")Modifier.focusRequester(focus).focusable() else Modifier),
        style=MaterialTheme.typography.titleLarge)
    if(state !is AsyncState.Forbidden){
        if(compact)SchoolSearchField(if(students)R.string.family_student_directory_query else R.string.family_query,browse.query,
            onChange={browse.query=it.take(120)},onClear={browse.query="";browse.filter="";browse.anchor=null},
            inputModifier=if(returnFocus=="heading")Modifier.focusRequester(focus)else Modifier,onSearch={search()})
        else{
            Field(if(students)R.string.family_student_directory_query else R.string.family_query,browse.query){browse.query=it.take(120)}
            SchoolButton(stringResource(R.string.search_family),onClick={search()},
                enabled=!loadingPage&&(waitingQuery||state !is AsyncState.InitialLoading&&state !is AsyncState.Refreshing))
        }
        if(students){
            val all=fm("Alle","الكل")
            val statuses=listOf(ScopeOption("",all),ScopeOption("active",fm("Aktiv","نشط")),ScopeOption("inactive",fm("Inaktiv","غير نشط")))
            val classChoices=listOf(ScopeOption("",all),ScopeOption("none",fm("Ohne Klasse","بدون فصل")))+classOptions
            val changeStatus:(String)->Unit={if(it!=browse.status){browse.anchor=null;browse.status=it}}
            val changeClass:(String)->Unit={if(it!=browse.classId){browse.anchor=null;browse.classId=it}}
            if(compact)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                NativeStudentScope(fm("Klasse","الفصل"),classChoices,browse.classId,enabled=classes is AsyncState.Ready,modifier=Modifier.weight(1f),select=changeClass)
                NativeStudentScope(fm("Filter","تصفية"),statuses,browse.status,modifier=Modifier.weight(.7f),select=changeStatus)
            }else{
                NativeStudentScope(fm("Status","الحالة"),statuses,browse.status,select=changeStatus)
                NativeStudentScope(fm("Klasse","الفصل"),classChoices,browse.classId,enabled=classes is AsyncState.Ready,select=changeClass)
            }
            AsyncSurface(classes,SkeletonShape.List){}
        }
    }
    AsyncSurface(state,SkeletonShape.Directory){visible->
        val candidates=visible.data
        PolishGroup{
            candidates.forEachIndexed{index,row->
                val id=row.getString("id")
                val name=row.getString("displayName")
                val subtitle=if(students){
                    val className=row.optJSONObject("currentClass")?.let{isolate(classLabel(it,language))}?:fm("Ohne Klasse","بدون فصل")
                    val status=if(compact)when(row.getString("state")){"active"->fm("Aktiv","نشط");"inactive"->fm("Inaktiv","غير نشط");else->row.getString("state")} else ""
                    "\u2066${row.studentReference()}\u2069 · $className"+if(compact)" · $status" else ""
                }else if(families)fm("Kinder: ","الأطفال: ")+row.getInt("childCount")+" · "+
                    fm("Sorgeberechtigte: ","أولياء الأمور: ")+row.getInt("guardianCount")
                else if(row.optBoolean("linkedAccount"))fm("Konto verbunden","حساب مرتبط")else fm("Kein aktives Konto","بدون حساب مفعّل")
                key(id){
                    PolishRow(title=isolate(name),subtitle=subtitle,
                        leading=if(compact)null else {{SchoolAvatar(name)}},trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},
                        modifier=Modifier.testTag(when(mode){NativeDirectoryMode.Students->"native-student-directory-row";NativeDirectoryMode.Families->"native-family-directory-row";NativeDirectoryMode.Ungrouped->"native-ungrouped-guardian-row";NativeDirectoryMode.Relationship->"family-guardian-relationship-row"})
                            .then(if(returnFocus==id)Modifier.focusRequester(focus)else Modifier),
                        enabled=state is AsyncState.Ready&&!waitingQuery&&!loadingPage,onClick={
                            if(state is AsyncState.Ready&&!waitingQuery&&!loadingPage){
                                browse.anchor=NativeStudentAnchor(request,id,depth,rootScroll?.value?:0,keyboard)
                                select(row)
                            }
                        })
                    if(index<candidates.lastIndex)HorizontalDivider(Modifier.padding(start=if(compact)16.dp else 56.dp))
                }
            }
        }
        if(pageError)Text(stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error)
        visible.nextCursor?.let{cursor->
            SchoolButton(stringResource(if(pageError)R.string.retry else R.string.staff_more),
                enabled=state is AsyncState.Ready&&!waitingQuery,busy=loadingPage,reserveBusy=true,busyLabel=stringResource(R.string.loading),
                onClick={
                    if(!loadingPage&&page==visible&&!waitingQuery){
                        loadingPage=true;pageError=false
                        scope.launch{
                            try{
                                val next=read(cursor)
                                if(model.session?.actor==actor&&currentRequest==request&&(state as? AsyncState.Ready)?.content==visible){
                                    val seen=visible.data.map{it.getString("id")}.toSet()
                                    cursors.add(cursor)
                                    val merged=WirePage(visible.data+next.data.filter{it.getString("id") !in seen},
                                        next.nextCursor?.takeUnless{it in cursors})
                                    depth++;browse.confirmedBrowse=request to depth;confirmedPage=merged;confirmedAt=java.time.Instant.now().toString();state=AsyncState.Ready(merged)
                                }
                            }catch(cancel:CancellationException){throw cancel}
                            catch(error:Exception){
                                if(model.session?.actor==actor&&currentRequest==request){
                                    if(error is HttpFailure&&error.status in listOf(401,403,404))state=failure(error)
                                    else pageError=true
                                }
                            }finally{loadingPage=false}
                        }
                    }
                })
        }
    }
}

@Composable
internal fun RecordPicker(model: IdentityViewModel, mode: String, ungrouped:Boolean=false,exclude:Set<String> = emptySet(), select: (JSONObject) -> Unit) {
    val actor=model.session?.actor?:return
    var query by rememberSaveable(actor,mode,ungrouped) { mutableStateOf("") }
    var filter by rememberSaveable(actor,mode,ungrouped) { mutableStateOf("") }
    var status by rememberSaveable(actor,mode,ungrouped) { mutableStateOf("") }
    var classId by rememberSaveable(actor,mode,ungrouped) { mutableStateOf("") }
    var classRetry by remember(actor,mode){mutableStateOf(0)}
    var classes by remember(actor,mode){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    val language=LocalConfiguration.current.locales[0].language
    LaunchedEffect(actor,mode,classRetry){if(mode=="students"){
        classes=AsyncState.InitialLoading(SkeletonShape.List)
        classes=try{AsyncState.Ready(model.records("/school/classes?limit=100"))}catch(e:CancellationException){throw e}
        catch(e:HttpFailure){if(e.status in listOf(401,403,404))AsyncState.Forbidden()else AsyncState.Error(retry={classRetry++})}
        catch(_:Exception){AsyncState.Error(retry={classRetry++})}
    }}
    var generation by remember(actor,mode,ungrouped) { mutableStateOf(0) }
    var after by remember(actor,mode,ungrouped) { mutableStateOf<String?>(null) }
    var currentRows by remember(actor,mode,ungrouped) { mutableStateOf(emptyList<JSONObject>()) }
    var state by remember(actor,mode,ungrouped) { mutableStateOf<Picker>(AsyncState.InitialLoading()) }
    var confirmedScope by remember(actor,mode,ungrouped){mutableStateOf<Triple<String,String,String>?>(null)}
    LaunchedEffect(actor,mode,ungrouped,query){delay(250);if(filter!=query.trim()){filter=query.trim();after=null;currentRows=emptyList();generation++}}
    LaunchedEffect(actor,mode,ungrouped,status,classId){after=null;currentRows=emptyList();generation++}
    LaunchedEffect(actor,mode,ungrouped,generation) {
        val requestScope=Triple(filter,status,classId)
        state = AsyncState.InitialLoading(SkeletonShape.Directory)
        state = try {
            val cursor = after?.let { "&cursor=${Uri.encode(it)}" }.orEmpty()
            val page = listPage(model, "/school/$mode?query=${Uri.encode(filter)}&sort=name${if(ungrouped) "&ungrouped=true" else ""}${if(mode=="students"&&status.isNotEmpty())"&state=$status" else ""}${if(mode=="students"&&classId.isNotEmpty())"&classId=$classId" else ""}$cursor")
            if(model.session?.actor!=actor||requestScope!=Triple(filter,status,classId))return@LaunchedEffect
            currentRows = if (after == null) page.data else currentRows + page.data
            confirmedScope=requestScope
            AsyncState.Ready(page.copy(data = currentRows))
        } catch (error: CancellationException) { throw error }
        catch (error: HttpFailure) {
            if (error.status in listOf(401, 403, 404)) AsyncState.Forbidden()
            else AsyncState.Error(retry = { generation++ })
        } catch (_: Exception) { AsyncState.Error(retry = { generation++ }) }
    }
    Field(if(mode=="students")R.string.family_student_directory_query else R.string.family_query, query) { query = it }
    TextButton(onClick = { filter = query.trim(); after = null; currentRows = emptyList(); generation++ }) {
        Text(stringResource(R.string.search_family))
    }
    if(mode=="students"){
        FamilyChoice(fm("Status","الحالة"),status,listOf("" to fm("Alle","الكل"),"active" to fm("Aktiv","نشط"),"inactive" to fm("Inaktiv","غير نشط"))){status=it}
        AsyncSurface(classes,SkeletonShape.List){classRows->
            val known=classRows.map{it.getString("id") to classLabel(it,language)}
            val retained=if(classId.isNotBlank()&&classId!="none"&&known.none{it.first==classId})listOf(classId to fm("Ausgewählte Klasse","الفصل المختار"))else emptyList()
            FamilyChoice(fm("Klasse","الفصل"),classId,listOf("" to fm("Alle","الكل"),"none" to fm("Ohne Klasse","بدون فصل"))+retained+known){classId=it}
        }
    }
    val appliedScope=Triple(filter,status,classId)
    val loadingQuery=query.trim()!=filter||(state is AsyncState.Ready&&confirmedScope!=appliedScope)
    AsyncSurface(if(loadingQuery)AsyncState.InitialLoading(SkeletonShape.Directory) else state,SkeletonShape.Directory) { page ->
        val candidates=page.data.filter{it.getString("id") !in exclude}
        if(candidates.isEmpty()&&page.nextCursor==null)Text(stringResource(if(filter.isEmpty()&&status.isEmpty()&&classId.isEmpty()&&exclude.isEmpty())R.string.empty else R.string.filtered_empty))
        candidates.forEach { row ->
            ListItem(modifier=Modifier.fillMaxWidth().clickable(enabled=state is AsyncState.Ready&&!loadingQuery){if(model.session?.actor==actor&&confirmedScope==Triple(filter,status,classId)&&query.trim()==filter)select(row)},headlineContent={Text(isolate(row.getString("displayName")))},supportingContent={
                if(row.has("studentNumber"))Text(row.studentReference()+" · "+(row.optJSONObject("currentClass")?.let{classLabel(it,LocalConfiguration.current.locales[0].language)}?:fm("Ohne Klasse","بدون فصل")))
                else if(row.has("childCount"))Text(fm("Kinder: ","الأطفال: ")+row.optInt("childCount")+" · "+fm("Sorgeberechtigte: ","أولياء الأمور: ")+row.optInt("guardianCount"))
                else Text(if(row.optBoolean("linkedAccount"))fm("Konto verbunden","حساب مرتبط")else fm("Kein Konto","بدون حساب"))
            })
            HorizontalDivider()
        }
        page.nextCursor?.let { cursor -> TextButton(enabled=state is AsyncState.Ready&&!loadingQuery,onClick = { after = cursor; generation++ }) {
            Text(stringResource(R.string.staff_more))
        } }
    }
}

internal class NativeStudentEditGate {
    var dirty by mutableStateOf(false)
    var relationshipDirty by mutableStateOf(false)
    var pending by mutableStateOf(false)
    var discard by mutableStateOf<(() -> Unit)?>(null)
    var opener by mutableStateOf<FocusRequester?>(null)
    var restore by mutableStateOf<FocusRequester?>(null)
    var reset by mutableStateOf(0)
    private var discardWhole=true
    fun request(origin:FocusRequester?,action:()->Unit){
        if(pending||discard!=null)return
        if(!dirty&&!relationshipDirty){action();return}
        discardWhole=true;opener=origin;discard=action
    }
    fun requestLocal(origin:FocusRequester?,changed:Boolean,action:()->Unit){
        if(pending||discard!=null)return
        if(!changed){action();return}
        discardWhole=false;opener=origin;discard=action
    }
    suspend fun guardedWrite(work:suspend()->Unit){
        if(pending||discard!=null)return
        pending=true
        try{work()}finally{pending=false}
    }
    fun abandon(){dirty=false;relationshipDirty=false;discard=null;opener=null;restore=null;reset++}
    fun cancel(){discard=null;restore=opener;opener=null}
    fun accept(){
        val action=discard
        if(discardWhole)abandon()else{discard=null;opener=null}
        action?.invoke()
    }
}

private data class NativeStudentRecordCaller(val student:String,val group:String?,val destinationMode:String,val destination:String,val scroll:Int,val keyboard:Boolean){
    val opener:String get()=if(destinationMode=="families")"family:$destination" else "guardian:$destination"
}

@Composable
private fun NativeStudentExitDialog(gate:NativeStudentEditGate){
    val focused=LocalWindowInfo.current.isWindowFocused
    val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
    val restore=gate.restore
    LaunchedEffect(restore,focused,keyboard){
        if(restore!=null&&focused){if(keyboard){withFrameNanos{};runCatching{restore.requestFocus()}};gate.restore=null}
    }
    if(gate.discard!=null)ProfileDiscardConfirmation(onDismiss=gate::cancel,onConfirm=gate::accept,enabled=!gate.pending)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FamilyRecord(model: IdentityViewModel, mode: String, id: String,
    requests: MutableMap<String, Pair<String, String>>, focusLink: String?, forStudent:String?,
    openEnrollment:(String)->Unit,pickGuardian:(String)->Unit,openGroup:(String)->Unit={},openGuardian:(String)->Unit={},
    openPayer:((String)->Unit)?=null,openInvoices:((String)->Unit)?=null,openStops:((String)->Unit)?=null,openOversight:((String,String)->Unit)?=null,
    restoreRelationship:NativeRelationshipCaller?=null,rootScroll:ScrollState?=null,editGate:NativeStudentEditGate,
    restoreStudentRecord:NativeStudentRecordCaller?=null,studentRecordRestored:()->Unit={},relationshipRestored:()->Unit={},saved:(String)->Unit,
) {
    // This route always owns an editor; register its task shell before a cold request can paint.
    ActiveTask()
    val actor=model.session?.actor
    var generation by remember(actor,mode,id){mutableStateOf(0)}
    var value by remember(actor,mode,id){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    var lastConfirmedRecord by remember(actor,id){mutableStateOf<JSONObject?>(null)}
    var confirmedAt by remember(actor,id){mutableStateOf("")}
    val new=id=="new"
    val isStudent=mode=="students"
    val compactStudent=isStudent&&!new&&actor?.persona==Persona.Admin
    val compactGuardian=!isStudent&&!new&&actor?.persona==Persona.Admin
    val path=if(new)"/school/$mode" else "/school/$mode/$id"
    LaunchedEffect(actor,path,generation){
        if(actor==null){value=AsyncState.Forbidden();return@LaunchedEffect}
        val previous=lastConfirmedRecord
        if(!new)value=if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Refreshing(previous,confirmedAt) else AsyncState.InitialLoading(SkeletonShape.Profile)
        val result:AsyncState<JSONObject> = try{
            val record=if(new)JSONObject() else item(model,path)
            if(model.session?.actor!=actor||(!new&&record.optString("id")!=id)||(!new&&!isStudent&&record.optJSONArray("links")?.objects()?.any{it.optString("guardianId")!=id}!=false))AsyncState.Forbidden()
            else{
                if(!new){lastConfirmedRecord=record;confirmedAt=java.time.Instant.now().toString()}
                AsyncState.Ready(record)
            }
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){
            when{
                error.status in listOf(401,403,404)->AsyncState.Forbidden()
                previous!=null&&confirmedAt.isNotBlank()->AsyncState.Stale(previous,confirmedAt){generation++}
                !model.hasValidatedNetwork()->AsyncState.Offline{generation++}
                else->AsyncState.Error({generation++})
            }
        }catch(_:Exception){
            if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt){generation++}
            else if(!model.hasValidatedNetwork())AsyncState.Offline{generation++}
            else AsyncState.Error({generation++})
        }
        if(model.session?.actor!=actor)return@LaunchedEffect
        if(result is AsyncState.Forbidden){lastConfirmedRecord=null;confirmedAt="";editGate.abandon()}
        value=result
    }
    val relationshipLauncher=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val resolved=(value as? AsyncState.Ready)?.content
    val recordOpener=remember{FocusRequester()}
    var recordFocus by remember{mutableStateOf<String?>(null)}
    suspend fun restoreScroll(position:Int){
        if(rootScroll!=null&&position>0){
            withTimeoutOrNull(1_000){snapshotFlow{rootScroll.maxValue}.first{it in 1 until Int.MAX_VALUE}}
            rootScroll.scrollTo(position.coerceAtMost(rootScroll.maxValue))
        }
    }
    LaunchedEffect(restoreRelationship,resolved,windowFocused){
        val caller=restoreRelationship?:return@LaunchedEffect
        if(!isStudent||!windowFocused||caller.student!=id||resolved?.optString("id")!=id)return@LaunchedEffect
        restoreScroll(caller.scroll)
        if(caller.keyboard){withFrameNanos{};runCatching{relationshipLauncher.requestFocus()}}
        relationshipRestored()
    }
    LaunchedEffect(restoreStudentRecord,resolved,windowFocused){
        val caller=restoreStudentRecord?:return@LaunchedEffect
        if(!isStudent||!windowFocused||caller.student!=id||resolved?.optString("id")!=id)return@LaunchedEffect
        val allowed=if(caller.destinationMode=="families")
            resolved.optJSONArray("familyGroups")?.objects()?.any{it.getString("id")==caller.destination}==true
        else resolved.optJSONArray("guardianRelationships")?.objects()?.any{it.getString("guardianId")==caller.destination}==true
        if(allowed)restoreScroll(caller.scroll)
        if(caller.keyboard)recordFocus=if(allowed)caller.opener else "heading"
        studentRecordRestored()
    }
    LaunchedEffect(recordFocus,windowFocused){
        if(recordFocus!=null&&windowFocused){withFrameNanos{};runCatching{recordOpener.requestFocus()};recordFocus=null}
    }
    Text(stringResource(if(isStudent)R.string.student_profile else R.string.guardian_profile),
        Modifier.semantics{heading()}.then(if(recordFocus=="heading")Modifier.focusRequester(recordOpener).focusable() else Modifier),
        style=MaterialTheme.typography.titleLarge)
    AsyncSurface(value,if(new)SkeletonShape.Detail else SkeletonShape.Profile) { record ->
        val readyStudent=isStudent&&!new&&resolved?.optString("id")==id
        val readyGuardian=!isStudent&&!new&&resolved?.optString("id")==id
        if(!new){
            val displayName=record.getString("displayName")
            PolishGroup{
                Row(Modifier.fillMaxWidth().padding(16.dp),horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment=Alignment.CenterVertically){
                    if(!compactStudent&&!compactGuardian)SchoolAvatar(displayName,if(isStudent)48.dp else 80.dp)
                    Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(isolate(displayName),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    if(isStudent){
                        Text("${stringResource(R.string.student_number)} · \u2066${record.studentReference()}\u2069")
                        record.stringOrEmpty("nationality").takeIf{it.isNotBlank()}?.let{Text(stringResource(R.string.student_metadata_nationality)+" · "+isolate(it))}
                        if(compactStudent)record.stringOrEmpty("birthDate").takeIf{it.isNotBlank()}?.let{Text(stringResource(R.string.profile_birth)+" · "+isolate(it))}
                        record.optJSONObject("currentClass")?.let{Text(isolate(classLabel(it,LocalConfiguration.current.locales[0].language)))}
                            ?:Text(if(record.has("currentClass")&&record.isNull("currentClass"))fm("Ohne Klasse","بدون فصل")else fm("Klasse nicht bestätigt","الفصل غير مؤكد"))
                        when(record.optString("state")) {
                            "active"->Text(stringResource(R.string.record_active))
                            "inactive"->Text(stringResource(R.string.record_inactive))
                            else->Unit
                        }
                    }else if(compactGuardian){
                        Text(if(record.optBoolean("linkedAccount"))fm("Konto aktiviert","الحساب مفعل")else fm("Konto nicht aktiviert","الحساب غير مفعل"))
                        record.stringOrEmpty("contactEmail").takeIf{it.isNotBlank()}?.let{Text(stringResource(R.string.guardian_email)+" · "+isolate(it))}
                        record.stringOrEmpty("contactPhone").takeIf{it.isNotBlank()}?.let{Text(stringResource(R.string.guardian_phone)+" · "+isolate(it))}
                        record.stringOrEmpty("emergencyAddress").takeIf{it.isNotBlank()}?.let{Text(stringResource(R.string.profile_address)+" · "+isolate(it))}
                        Text(stringResource(R.string.guardian_locale)+" · "+if(record.optString("correspondenceLocale")=="ar")"العربية" else "Deutsch")
                    }else Text(stringResource(if(record.optBoolean("linkedAccount"))R.string.activated_email else R.string.guardian_profile))
                    }
                }
            }
            key(id,editGate.reset){
                val update:suspend(JSONObject)->Unit={input->
                    val response=model.schoolCommand(requests,path,"PATCH",input)
                    check(response.optString("id")==id)
                    saved(response.getString("id"));generation++
                }
                if(isStudent)NativeStudentProfileEditor(record,readyStudent,editGate,update,compactStudent)
                else NativeGuardianProfileEditor(record,readyGuardian,editGate,update,compactGuardian)
            }
        }else key(record.optInt("revision")){
            ProfileForm(record,isStudent,new){input->
                val response=model.schoolCommand(requests,path,if(new)"POST" else "PATCH",input)
                saved(response.getString("id"));if(!new)generation++
            }
        }
        if(compactStudent||compactGuardian&&(record.optJSONArray("familyGroups")?.length()?:0)>0)Text(fm("Familie","الأسرة"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        if(!new)record.optJSONArray("familyGroups")?.objects()?.takeIf{it.isNotEmpty()}?.let{groups->
            PolishGroup{
                groups.forEachIndexed{index,group->
                    val idGroup=group.getString("id")
                    val name=group.getString("displayName")
                    val key="family:$idGroup"
                    val origin=remember(idGroup){FocusRequester()}
                    if(index>0)HorizontalDivider(Modifier.padding(start=56.dp))
                    PolishRow(title=isolate(name),leading=if(compactStudent||compactGuardian)null else { {SchoolAvatar(name)} },
                        trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},
                        modifier=Modifier.focusRequester(if(recordFocus==key)recordOpener else origin),enabled=(readyStudent||readyGuardian)&&!editGate.pending){
                        editGate.request(origin){openGroup(idGroup)}
                    }
                }
            }
        }
        if(!new&&isStudent){
            val originalGuardianPath=record.optJSONArray("guardianRelationships")?.objects().orEmpty()
            if(originalGuardianPath.isNotEmpty())PolishGroup{
                originalGuardianPath.forEachIndexed{index,relation->
                    val guardianId=relation.getString("guardianId")
                    val name=relation.optString("guardianName")
                    val key="guardian:$guardianId"
                    val origin=remember(relation.getString("id")){FocusRequester()}
                    if(index>0)HorizontalDivider(Modifier.padding(start=56.dp))
                    val phone=if(compactStudent&&readyStudent&&relation.optString("state")=="approved")StudentGuardianPhone(model,guardianId,id,relation.getString("id"))else null
                    PolishRow(title=isolate(name),subtitle=listOfNotNull(familyLinkLabel(relation.optString("state")),phone?.let{isolate(it)}).joinToString(" · "),leading=if(compactStudent)null else { {SchoolAvatar(name)} },
                        trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},
                        modifier=Modifier.focusRequester(if(recordFocus==key)recordOpener else origin),enabled=readyStudent&&!editGate.pending){
                        editGate.request(origin){openGuardian(guardianId)}
                    }
                }
            }
            if(readyStudent)FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                fun open(origin:FocusRequester,action:()->Unit){editGate.request(origin,action)}
                SchoolButton(stringResource(R.string.choose_guardian_for_student),modifier=Modifier.focusRequester(relationshipLauncher),
                    enabled=!editGate.pending,onClick={open(relationshipLauncher){pickGuardian(record.getString("displayName"))}})
            }

        }
            if(readyStudent){
                Text(fm("Schule","الدراسة"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                PolishGroup{
                    val classId=record.optJSONObject("currentClass")?.optString("id")?.takeIf{raw->runCatching{java.util.UUID.fromString(raw).toString()==raw}.getOrDefault(false)}
                    if(classId!=null&&openOversight!=null){
                        val origin=remember(id,classId){FocusRequester()}
                        PolishRow(title=fm("Schülerakte","ملف المتابعة"),trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},modifier=Modifier.focusRequester(origin),
                            enabled=!editGate.pending,onClick={editGate.request(origin){openOversight(classId,id)}})
                        HorizontalDivider(Modifier.padding(start=16.dp))
                    }
                    val enrollment=remember{FocusRequester()}
                    PolishRow(title=if(record.optJSONObject("currentClass")!=null)fm("Klasse ändern","تغيير الفصل")else stringResource(R.string.place_students),trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},modifier=Modifier.focusRequester(enrollment),
                        enabled=!editGate.pending,onClick={editGate.request(enrollment){openEnrollment(id)}})
                }
                if(openPayer!=null||openInvoices!=null||openStops!=null){
                    Text(fm("Finanzen und Teilnahme","الرسوم والمشاركة"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                    PolishGroup{
                        openPayer?.let{go->
                            val origin=remember{FocusRequester()}
                            PolishRow(title=fm("Zahlungspflichtige Person","مسؤول السداد"),trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},modifier=Modifier.focusRequester(origin),enabled=!editGate.pending,onClick={editGate.request(origin){go(id)}})
                        }
                        openInvoices?.let{go->
                            if(openPayer!=null)HorizontalDivider(Modifier.padding(start=16.dp))
                            val origin=remember{FocusRequester()}
                            PolishRow(title=fm("Rechnungen und Zahlungen","الفواتير والمدفوعات"),trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},modifier=Modifier.focusRequester(origin),enabled=!editGate.pending,onClick={editGate.request(origin){go(id)}})
                        }
                        openStops?.let{go->
                            if(openPayer!=null||openInvoices!=null)HorizontalDivider(Modifier.padding(start=16.dp))
                            val origin=remember{FocusRequester()}
                            PolishRow(title=stringResource(R.string.stop_title),trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},modifier=Modifier.focusRequester(origin),enabled=!editGate.pending,onClick={editGate.request(origin){go(id)}})
                        }
                    }
                }
            }
        if(!new&&!isStudent)key(editGate.reset){RelationshipEditor(model,record,requests,focusLink,forStudent,readyGuardian,editGate){generation++}}
    }
}

@Composable
private fun StudentGuardianPhone(model:IdentityViewModel,guardianId:String,studentId:String,linkId:String):String?{
    val actor=model.session?.actor
    var phone by remember(actor,guardianId,studentId,linkId){mutableStateOf<String?>(null)}
    LaunchedEffect(actor,guardianId,studentId,linkId){
        phone=null
        if(actor==null||actor.persona!=Persona.Admin)return@LaunchedEffect
        try{
            val guardian=item(model,"/school/guardians/$guardianId")
            val linked=guardian.optJSONArray("links")?.objects()?.any{it.optString("id")==linkId&&it.optString("guardianId")==guardianId&&it.optString("studentId")==studentId&&it.optString("state")=="approved"}==true
            if(model.session?.actor==actor&&guardian.optString("id")==guardianId&&linked)phone=guardian.stringOrEmpty("contactPhone").takeIf{it.isNotBlank()}
        }catch(error:CancellationException){throw error}catch(_:Exception){}
    }
    return phone
}

internal val nativeStudentMetadataFields=listOf(
    Triple("officialNumber",R.string.student_metadata_official,80),
    Triple("givenName",R.string.student_metadata_given,200),
    Triple("familyName",R.string.student_metadata_family,200),
    Triple("nationality",R.string.student_metadata_nationality,100),
    Triple("gender",R.string.student_metadata_gender,50),
    Triple("homeLanguage",R.string.student_metadata_home_language,100),
    Triple("authorizedPickupNote",R.string.student_metadata_pickup,500),
    Triple("rawFatherName",R.string.student_metadata_raw_father,200),
    Triple("rawMotherName",R.string.student_metadata_raw_mother,200),
    Triple("rawAddress",R.string.student_metadata_raw_address,1000),
    Triple("rawContactEmails",R.string.student_metadata_raw_emails,1000),
    Triple("rawContactPhones",R.string.student_metadata_raw_phones,1000),
    Triple("contactEmails",R.string.student_metadata_emails,2048),
    Triple("contactPhones",R.string.student_metadata_phones,400),
)
private fun isStudentContactList(key:String)=key=="contactEmails"||key=="contactPhones"
internal fun studentMetadataValue(key:String,value:String):Any {
    val trimmed=value.trim();if(trimmed.isEmpty())return JSONObject.NULL
    return if(isStudentContactList(key))JSONArray(trimmed.lines().map{it.trim()}.filter{it.isNotBlank()})else trimmed
}
private fun JSONObject.studentMetadataText(key:String)=if(isStudentContactList(key))optJSONArray(key)?.let{a->(0 until a.length()).joinToString("\n"){a.getString(it)}}.orEmpty()else stringOrEmpty(key)
@Composable
internal fun StudentMetadataInput(key:String,label:Int,value:String,enabled:Boolean,onChange:(String)->Unit){
    if(isStudentContactList(key)||key in setOf("rawContactEmails","rawContactPhones","rawAddress","authorizedPickupNote"))
        OutlinedTextField(value,onChange,Modifier.fillMaxWidth(),label={Text(stringResource(label))},shape=SchoolInputShape(),enabled=enabled,minLines=2,maxLines=5)
    else Field(label,value,editable=enabled,edit=onChange)
}
internal fun JSONObject.studentReference()=stringOrEmpty("officialNumber").ifBlank{getString("studentNumber")}
private data class NativeStudentProfileDraft(val name:String,val state:String,val birthDate:String,val revision:Int,val metadata:Map<String,String>)

@Composable
private fun NativeStudentProfileEditor(record:JSONObject,ready:Boolean,gate:NativeStudentEditGate,command:suspend(JSONObject)->Unit,compactStudent:Boolean){
    val fromRecord=NativeStudentProfileDraft(record.getString("displayName"),record.getString("state"),
        record.stringOrEmpty("birthDate"),record.getInt("revision"),nativeStudentMetadataFields.associate{(key,_,_)->key to record.studentMetadataText(key)})
    var baseline by remember{mutableStateOf(fromRecord)}
    var draft by remember{mutableStateOf(fromRecord)}
    var receipt by remember{mutableStateOf(false)}
    var editing by remember{mutableStateOf(!compactStudent)}
    val editOrigin=remember{FocusRequester()}
    val receiptFocus=remember{FocusRequester()}
    val focused=LocalWindowInfo.current.isWindowFocused
    val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
    LaunchedEffect(receipt,focused,keyboard){if(receipt&&focused&&keyboard){withFrameNanos{};runCatching{receiptFocus.requestFocus()}}}
    LaunchedEffect(fromRecord){
        if(!gate.dirty){baseline=fromRecord;draft=fromRecord}
    }
    fun change(next:NativeStudentProfileDraft){draft=next;gate.dirty=next!=baseline;receipt=false}
    val enabled=ready&&!gate.pending
    val dateFocus=remember{FocusRequester()}
    val earliest=remember{LocalDate.of(1900,1,1)}
    val latest=LocalDate.now()
    if(!editing){
        SchoolButton(fm("Bearbeiten","تعديل"),modifier=Modifier.fillMaxWidth().focusRequester(editOrigin),enabled=enabled,onClick={editing=true;receipt=false})
        if(receipt)Text(stringResource(R.string.saved),Modifier.focusRequester(receiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
        return
    }
    PolishGroup{
        Column(Modifier.fillMaxWidth().padding(12.dp).testTag("native-student-editor"),verticalArrangement=Arrangement.spacedBy(12.dp)){
            Field(R.string.family_name,draft.name,editable=enabled){change(draft.copy(name=it.take(200)))}
            PolishDateField(label=R.string.profile_birth,value=draft.birthDate,allowedDate={it in earliest..latest},
                modifier=Modifier.focusRequester(dateFocus),enabled=enabled,adaptiveDialog=true,restoreFocus=dateFocus,
                onChange={change(draft.copy(birthDate=it))})
            var metadataExpanded by remember{mutableStateOf(false)}
            TextButton(onClick={metadataExpanded=!metadataExpanded},enabled=enabled){Text(fm("Weitere Schülerdaten (optional)","بيانات الطالب الإضافية (اختياري)"))}
            if(metadataExpanded)nativeStudentMetadataFields.forEach{(key,label,max)->
                val lockedNumber=key=="officialNumber"&&fromRecord.metadata[key].orEmpty().isNotBlank()
                StudentMetadataInput(key,label,draft.metadata[key].orEmpty(),enabled&&!lockedNumber){change(draft.copy(metadata=draft.metadata+(key to it.take(max))))}
            }
            Column(Modifier.selectableGroup()){
                PolishRow(title=stringResource(R.string.record_active),selected=draft.state=="active",enabled=enabled){change(draft.copy(state="active"))}
                HorizontalDivider(Modifier.padding(start=16.dp))
                PolishRow(title=stringResource(R.string.record_inactive),selected=draft.state=="inactive",enabled=enabled){change(draft.copy(state="inactive"))}
            }
            val valid=draft.name.trim().length in 1..200&&validFamilyBirth(draft.birthDate)&&nativeStudentMetadataFields.all{(key,_,max)->draft.metadata[key].orEmpty().length<=max}
            val clean=draft==baseline
            if(!valid&&!clean)Text(stringResource(R.string.profile_invalid),color=MaterialTheme.colorScheme.error)
            Submit(valid&&ready&&!clean&&!receipt,success=null,modifier=Modifier.fillMaxWidth().testTag("native-student-save"),
                onPendingChange={gate.pending=it;if(it)receipt=false},receiptResetKey=draft){
                command(JSONObject().put("displayName",draft.name.trim()).put("revision",baseline.revision)
                    .put("birthDate",draft.birthDate.trim().takeIf{it.isNotEmpty()}?:JSONObject.NULL).put("state",draft.state).apply{
                        nativeStudentMetadataFields.forEach{(key,_,_)->put(key,studentMetadataValue(key,draft.metadata[key].orEmpty()))}
                    })
                gate.dirty=false;receipt=true;if(compactStudent)editing=false
            }
            if(compactStudent){
                val cancelFocus=remember{FocusRequester()}
                SchoolButton(fm("Abbrechen","إلغاء"),modifier=Modifier.fillMaxWidth().focusRequester(cancelFocus),enabled=!gate.pending,onClick={
                    gate.requestLocal(cancelFocus,gate.dirty){draft=baseline;gate.dirty=false;editing=false;receipt=false}
                })
            }
            if(receipt)Text(stringResource(R.string.saved),
                Modifier.focusRequester(receiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
        }
    }
}


private data class NativeGuardianProfileDraft(
    val name:String,val address:String,val email:String,val phone:String,val language:String,val revision:Int,
)

@Composable
private fun NativeGuardianProfileEditor(record:JSONObject,ready:Boolean,gate:NativeStudentEditGate,command:suspend(JSONObject)->Unit,compactGuardian:Boolean){
    val fromRecord=NativeGuardianProfileDraft(record.getString("displayName"),
        record.stringOrEmpty("emergencyAddress"),record.stringOrEmpty("contactEmail"),
        record.stringOrEmpty("contactPhone"),record.getString("correspondenceLocale"),record.getInt("revision"))
    var baseline by remember{mutableStateOf(fromRecord)}
    var draft by remember{mutableStateOf(fromRecord)}
    var receipt by remember{mutableStateOf(false)}
    var editing by remember{mutableStateOf(!compactGuardian)}
    val editOrigin=remember{FocusRequester()}
    val linked=record.optBoolean("linkedAccount")
    val enabled=ready&&!gate.pending
    val dateFocus=remember{FocusRequester()}
    val receiptFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
    val earliest=remember{LocalDate.of(1900,1,1)}
    val latest=LocalDate.now()
    LaunchedEffect(fromRecord){if(!gate.dirty){baseline=fromRecord;draft=fromRecord}}
    LaunchedEffect(receipt,windowFocused,keyboard){
        if(receipt&&windowFocused&&keyboard){withFrameNanos{};runCatching{receiptFocus.requestFocus()}}
    }
    fun change(next:NativeGuardianProfileDraft){draft=next;gate.dirty=next!=baseline;receipt=false}
    fun nullable(value:String):Any=value.trim().takeIf{it.isNotEmpty()}?:JSONObject.NULL
    if(!editing){
        SchoolButton(fm("Bearbeiten","تعديل"),modifier=Modifier.fillMaxWidth().focusRequester(editOrigin),enabled=enabled,onClick={gate.request(editOrigin){editing=true;receipt=false}})
        if(receipt)Text(stringResource(R.string.saved),Modifier.focusRequester(receiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
        return
    }
    PolishGroup{
        Column(Modifier.fillMaxWidth().padding(12.dp).testTag("native-guardian-editor"),verticalArrangement=Arrangement.spacedBy(12.dp)){
            Field(R.string.family_name,draft.name,editable=enabled){change(draft.copy(name=it.take(200)))}
            Field(R.string.profile_address,draft.address,editable=enabled){change(draft.copy(address=it.take(500)))}
            val contactStyle=LocalTextStyle.current.copy(textDirection=TextDirection.Ltr)
            OutlinedTextField(if(linked)record.stringOrEmpty("contactEmail")else draft.email,
                onValueChange={if(!linked)change(draft.copy(email=it.take(254)))},modifier=Modifier.fillMaxWidth(),
                label={Text(stringResource(R.string.guardian_email))},shape=SchoolInputShape(),singleLine=true,
                textStyle=contactStyle,enabled=enabled,readOnly=linked,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email))
            if(linked)Text(stringResource(R.string.activated_email),style=MaterialTheme.typography.bodyMedium)
            OutlinedTextField(draft.phone,onValueChange={change(draft.copy(phone=it.take(48)))},modifier=Modifier.fillMaxWidth(),
                label={Text(stringResource(R.string.guardian_phone))},shape=SchoolInputShape(),singleLine=true,
                textStyle=contactStyle,enabled=enabled,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Phone))
            Text(stringResource(R.string.guardian_locale),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            Column(Modifier.selectableGroup()){
                PolishRow(title="العربية",selected=draft.language=="ar",enabled=enabled){change(draft.copy(language="ar"))}
                HorizontalDivider(Modifier.padding(start=16.dp))
                PolishRow(title="Deutsch",selected=draft.language=="de",enabled=enabled){change(draft.copy(language="de"))}
            }
            val valid=draft.name.trim().length in 1..200&&draft.phone.length<=48&&draft.email.length<=254&&draft.address.length<=500
            if(!valid&&draft!=baseline)Text(stringResource(R.string.profile_invalid),color=MaterialTheme.colorScheme.error)
            Submit(valid&&enabled&&draft!=baseline&&!receipt,success=null,modifier=Modifier.fillMaxWidth().testTag("native-guardian-save"),receiptResetKey=draft){
                gate.guardedWrite{
                    receipt=false
                    command(JSONObject().put("displayName",draft.name.trim()).put("revision",baseline.revision)
                        .put("emergencyAddress",nullable(draft.address))
                        .put("contactEmail",nullable(if(linked)record.stringOrEmpty("contactEmail")else draft.email))
                        .put("contactPhone",nullable(draft.phone)).put("correspondenceLocale",draft.language))
                    gate.dirty=false;receipt=true;if(compactGuardian)editing=false
                }
            }
            if(compactGuardian){
                val cancelFocus=remember{FocusRequester()}
                SchoolButton(fm("Abbrechen","إلغاء"),modifier=Modifier.fillMaxWidth().focusRequester(cancelFocus),enabled=!gate.pending,onClick={gate.requestLocal(cancelFocus,gate.dirty){draft=baseline;gate.dirty=false;editing=false;receipt=false}})
            }
            if(receipt)Text(stringResource(R.string.saved),
                Modifier.focusRequester(receiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
        }
    }
}


@Composable
private fun ProfileForm(record: JSONObject, student: Boolean, new: Boolean, command: suspend (JSONObject) -> Unit) {
    val uiLocale = if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar"
    var name by remember { mutableStateOf(record.optString("displayName")) }
    var state by remember { mutableStateOf(record.optString("state", "active")) }
    var email by remember { mutableStateOf(record.stringOrEmpty("contactEmail")) }
    var phone by remember { mutableStateOf(record.stringOrEmpty("contactPhone")) }
    var locale by remember { mutableStateOf(record.optString("correspondenceLocale", uiLocale)) }

    var address by remember { mutableStateOf(record.stringOrEmpty("emergencyAddress")) }
    if(!new&&!student)Field(R.string.profile_address,address){address=it}
    if (student && !new) Text("${stringResource(R.string.student_number)} · \u2066${record.studentReference()}\u2069")
    Field(R.string.family_name, name) { name = it }
    if (student && !new) {
        FilterChip(state == "active", { state = "active" }, label = { Text(stringResource(R.string.record_active)) })
        FilterChip(state == "inactive", { state = "inactive" }, label = { Text(stringResource(R.string.record_inactive)) })
    }
    if (!student) {
        Field(R.string.guardian_email, email, editable = !record.optBoolean("linkedAccount")) { email = it }
        if (record.optBoolean("linkedAccount")) Text(stringResource(R.string.activated_email))
        Field(R.string.guardian_phone, phone) { phone = it }
        Text(stringResource(R.string.guardian_locale))
        FilterChip(locale == "ar", { locale = "ar" }, label = { Text("العربية") })
        FilterChip(locale == "de", { locale = "de" }, label = { Text("Deutsch") })
    }
    Submit(enabled = name.trim().length in 1..200 && phone.length <= 48 && email.length <= 254 && address.length<=500) {
        val input = JSONObject().put("displayName", name.trim())
        if (!new) input.put("revision", record.getInt("revision"))
        if(!new&&!student)input.put("emergencyAddress",address.trim().takeIf{it.isNotEmpty()}?:JSONObject.NULL)
        if (student && !new) input.put("state", state)
        if (!student) {
            input.put("contactEmail", email.trim().takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
                .put("contactPhone", phone.trim().takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
                .put("correspondenceLocale", locale)
        }
        command(input)
    }
}

@Composable
private fun GuardianInvitationStatus(model:IdentityViewModel,record:JSONObject,requests:MutableMap<String,Pair<String,String>>,
    ready:Boolean,gate:NativeStudentEditGate,eligible:Boolean){
    val actor=model.session?.actor
    val guardian=record.getString("id")
    var retry by remember(actor,guardian){mutableStateOf(0)}
    var confirmedAt by remember(actor,guardian,record.optInt("revision")){mutableStateOf<String?>(null)}
    var rows by remember(actor,guardian,record.optInt("revision")){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    fun validateInvitation(invite:JSONObject){
        check(invite.optString("recipientId")==guardian&&invite.optString("kind")=="guardian")
        val id=invite.getString("id")
        check(java.util.UUID.fromString(id).toString()==id&&invite.getInt("revision")>=1&&invite.getInt("generation")>=1)
        check(invite.getString("validity") in setOf("pending","expired","replaced","revoked","activated"))
        check(invite.getString("delivery") in setOf("ready","queued","sent","bounced"))
    }
    LaunchedEffect(actor,guardian,record.optInt("revision"),retry){
        val previous=(rows as? AsyncState.WithContent<List<JSONObject>>)?.content
        val lastAt=confirmedAt
        rows=if(previous!=null&&lastAt!=null)AsyncState.Refreshing(previous,lastAt)else AsyncState.InitialLoading(SkeletonShape.List)
        val result=try{
            val list=model.records("/school/guardians/$guardian/invitations")
            if(list.any{it.optString("recipientId")!=guardian||it.optString("kind")!="guardian"})AsyncState.Forbidden()
            else{list.forEach(::validateInvitation);AsyncState.Ready(list)}
        }catch(e:CancellationException){throw e}
        catch(e:HttpFailure){
            if(e.status in listOf(401,403,404))AsyncState.Forbidden()
            else if(previous!=null&&lastAt!=null)AsyncState.Stale(previous,lastAt){retry++}
            else AsyncState.Error({retry++})
        }catch(_:Exception){
            if(previous!=null&&lastAt!=null)AsyncState.Stale(previous,lastAt){retry++}
            else if(!model.hasValidatedNetwork())AsyncState.Offline{retry++}else AsyncState.Error({retry++})
        }
        if(model.session?.actor==actor){
            if(result is AsyncState.Ready)confirmedAt=java.time.Instant.now().toString()
            if(result is AsyncState.Forbidden)confirmedAt=null
            rows=result
        }
    }
    suspend fun issueOrReissue(latest:JSONObject?){
        val priorId=latest?.getString("id")
        val path=if(priorId==null)"/invitations" else "/invitations/$priorId/reissue"
        val body=if(priorId==null)JSONObject().put("kind","guardian").put("recipientId",guardian).put("locale",record.getString("correspondenceLocale"))
            else JSONObject().put("revision",requireNotNull(latest).getInt("revision"))
        var receipt:JSONObject?=null
        gate.guardedWrite{
            receipt=model.schoolCommand(requests,path,"POST",body){confirmed->
                validateInvitation(confirmed)
                check(confirmed.getString("validity")=="pending"&&confirmed.getString("email").equals(record.getString("contactEmail"),ignoreCase=true))
                if(latest!=null)check(confirmed.getString("id")!=priorId&&confirmed.getInt("generation")==latest.getInt("generation")+1)
            }
        }
        // The confirmed command result belongs to this exact actor/recipient.
        // Keep it visibly confirmed while the authoritative list is refreshed.
        // Never replay automatically if the command response was lost.
        if(model.session?.actor==actor)receipt?.let{result->
            val at=java.time.Instant.now().toString();confirmedAt=at
            rows=AsyncState.Refreshing(listOf(result),at);retry++
        }
    }
    Text(fm("Elternzugang","حساب ولي الأمر"),style=MaterialTheme.typography.titleMedium)
    AsyncSurface(rows){list->
        val latest=list.firstOrNull()
        val linked=record.getBoolean("linkedAccount")
        Text(if(linked)fm("Konto aktiviert","الحساب مفعل")else when(latest?.optString("validity")){
            "pending"->fm("Einladung ausstehend","دعوة بانتظار التفعيل")
            "expired"->fm("Einladung abgelaufen","انتهت الدعوة")
            "replaced"->fm("Einladung ersetzt","تم استبدال الدعوة")
            "revoked"->fm("Einladung widerrufen","دعوة ملغاة")
            "activated"->fm("Konto aktiviert","الحساب مفعل")
            else->fm("Noch keine Einladung","لم تُرسل دعوة بعد")
        })
        latest?.let{invitation->Text(when(invitation.optString("delivery")){
            "ready"->fm("Zum Versand vorbereitet","الدعوة جاهزة للإرسال")
            "queued"->fm("Versand eingeplant","الإرسال مجدول")
            "sent"->fm("Versand bestätigt, Zustellung nicht bestätigt","أُرسلت، لم يُؤكد التسليم")
            "bounced"->fm("Einladung konnte nicht zugestellt werden","تعذّر تسليم الدعوة")
            else->fm("Versandstatus nicht verfügbar","حالة الإرسال غير متاحة")
        })}
        // Keep the actual Submit composition mounted while guardedWrite sets
        // pending=true. Removing it would cancel its coroutine after dispatch.
        val eligibleAction=!linked&&eligible&&!record.isNull("contactEmail")
        val canWrite=ready&&rows is AsyncState.Ready&&eligibleAction&&!gate.pending&&gate.discard==null
        if(latest==null&&eligibleAction)Submit(canWrite,R.string.invite_queue,success=null){issueOrReissue(null)}
        else if(latest!=null&&eligibleAction&&latest.optString("validity") in setOf("pending","expired")){
            Text(fm("Korrigieren Sie bei Bedarf zuerst die E-Mail-Adresse im Profil.","صحّح البريد الإلكتروني في الملف أولًا عند الحاجة."))
            Submit(canWrite,R.string.invite_reissue,success=null){issueOrReissue(latest)}
        }
        SchoolButton(fm("Einladungsstatus aktualisieren","تحديث حالة الدعوة"),enabled=rows is AsyncState.Ready&&!gate.pending,onClick={retry++})
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RelationshipEditor(model:IdentityViewModel,record:JSONObject,
    requests:MutableMap<String,Pair<String,String>>,focusLink:String?,forStudent:String?,ready:Boolean,gate:NativeStudentEditGate,changed:()->Unit,
) {
    val actor=model.session?.actor
    val account=record.getString("id")
    var picker by remember(actor,account){mutableStateOf(false)}
    var selected by remember(actor,account){mutableStateOf<JSONObject?>(null)}
    var dialog by remember(actor,account){mutableStateOf<Pair<JSONObject,String>?>(null)}
    var dialogOpener by remember(actor,account){mutableStateOf<FocusRequester?>(null)}
    var reason by remember(actor,account){mutableStateOf("")}
    var immediate by remember(actor,account){mutableStateOf(false)}
    var receipt by remember(actor,account){mutableStateOf(false)}
    var changedSelection by remember(actor,account){mutableStateOf(false)}
    val selectedBrowse=remember(actor,account){NativeStudentBrowse()}
    val receiptFocus=remember{FocusRequester()}
    val focusRelationship=remember{FocusRequester()}
    val pickerOpener=remember{FocusRequester()}
    val chosenFocus=remember{FocusRequester()}
    val chosenPlacement=remember{BringIntoViewRequester()}
    var focusedLink by remember(actor,account,focusLink){mutableStateOf(focusLink)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
    val enabled=ready&&!gate.pending
    var candidateRetry by remember(actor,forStudent){mutableStateOf(0)}
    var candidate by remember(actor,forStudent){mutableStateOf<AsyncState<Unit>?>(null)}
    val records=record.getJSONArray("links").objects().sortedBy{it.getString("id")!=focusLink}
    fun mark(){gate.relationshipDirty=changedSelection||immediate||reason.isNotBlank()}
    fun clear(){
        selected=null;dialog=null;dialogOpener=null;reason="";immediate=false;changedSelection=false;gate.relationshipDirty=false
    }
    LaunchedEffect(actor,forStudent,candidateRetry){
        val id=forStudent?:return@LaunchedEffect
        if(actor==null){candidate=AsyncState.Forbidden();return@LaunchedEffect}
        selected=null;picker=true;candidate=AsyncState.InitialLoading(SkeletonShape.Profile)
        candidate=try{
            val response=item(model,"/school/students/$id")
            if(model.session?.actor==actor&&response.optString("id")==id){selected=response;AsyncState.Ready(Unit)}
            else AsyncState.Forbidden()
        }catch(cancel:CancellationException){throw cancel}
        catch(error:HttpFailure){
            if(error.status in listOf(401,403,404))AsyncState.Forbidden()
            else AsyncState.Error({candidateRetry++})
        }catch(_:Exception){if(!model.hasValidatedNetwork())AsyncState.Offline{candidateRetry++}else AsyncState.Error({candidateRetry++})}
    }
    LaunchedEffect(focusedLink,ready,windowFocused,records.map{it.getString("id")}){
        val id=focusedLink?:return@LaunchedEffect
        if(!ready||!windowFocused)return@LaunchedEffect
        if(records.any{it.getString("id")==id}){withFrameNanos{};runCatching{focusRelationship.requestFocus()}}
        focusedLink=null
    }
    LaunchedEffect(receipt,windowFocused,keyboard){
        if(receipt&&windowFocused&&keyboard){withFrameNanos{};runCatching{receiptFocus.requestFocus()}}
    }
    LaunchedEffect(selected?.optString("id"),changedSelection,windowFocused){
        if(changedSelection&&selected!=null&&windowFocused){
            withFrameNanos{}
            if(keyboard)runCatching{chosenFocus.requestFocus()}
            chosenPlacement.bringIntoView()
        }
    }
    Text(stringResource(R.string.family_links),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(records.isEmpty())Text(stringResource(R.string.empty))
    else PolishGroup{
        records.forEachIndexed{index,row->
            val rowId=row.getString("id")
            val state=row.getString("state")
            val origin=remember(rowId){FocusRequester()}
            val approveOrigin=remember(rowId){FocusRequester()}
            val linkedName=row.getString("studentName")
            val name=if(focusedLink==rowId)Modifier.focusRequester(focusRelationship).focusable() else Modifier
            if(index>0)HorizontalDivider(Modifier.padding(start=56.dp))
            Column(Modifier.fillMaxWidth().padding(12.dp).then(name),verticalArrangement=Arrangement.spacedBy(8.dp)){
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    if(actor?.persona!=Persona.Admin)SchoolAvatar(linkedName)
                    Column(Modifier.weight(1f)){
                        Text(isolate(linkedName),style=MaterialTheme.typography.titleMedium)
                        Text("\u2066${row.studentReference()}\u2069")
                        Text(familyLinkLabel(state))
                    }
                }
                if(state!="revoked"){
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                        if(state=="pending")SchoolButton(stringResource(R.string.approve_link),variant=SchoolButtonVariant.Primary,modifier=Modifier.focusRequester(approveOrigin),enabled=enabled,onClick={
                            gate.requestLocal(approveOrigin,gate.relationshipDirty){clear();picker=false;receipt=false;dialog=row to "approve";dialogOpener=approveOrigin}
                        })
                        SchoolButton(stringResource(R.string.revoke_link),variant=SchoolButtonVariant.Destructive,modifier=Modifier.focusRequester(origin),
                            enabled=enabled,onClick={
                                gate.requestLocal(origin,gate.relationshipDirty){clear();picker=false;receipt=false;dialog=row to "revoke";dialogOpener=origin}
                            })
                    }
                }
            }
        }
    }
    if(!record.optBoolean("linkedAccount")&&records.any{it.getString("state")=="approved"}&&record.stringOrEmpty("contactEmail").isNotBlank()&&record.optBoolean("invitationEligible")){
        GuardianInvitationStatus(model,record,requests,ready,gate,true)
    }
    SchoolButton(stringResource(if(picker)R.string.close else R.string.create_link),modifier=Modifier.focusRequester(pickerOpener),
        enabled=enabled,onClick={
            gate.requestLocal(pickerOpener,gate.relationshipDirty){clear();receipt=false;picker=!picker}
        })
    if(picker){
        candidate?.let{AsyncSurface(it,SkeletonShape.Profile){}}
        if(candidate !is AsyncState.InitialLoading)NativeStudentDirectory(model,selectedBrowse,null){student->
            if(enabled)gate.requestLocal(pickerOpener,gate.relationshipDirty){
                selectedBrowse.anchor=null;selected=student;candidate=null;reason="";immediate=false;changedSelection=true;mark()
            }
        }
        selected?.let{student->
            Text(isolate(student.getString("displayName")),Modifier.bringIntoViewRequester(chosenPlacement)
                .focusRequester(chosenFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
            Text("\u2066${student.studentReference()}\u2069")
            FilterChip(immediate,onClick={immediate=!immediate;mark()},enabled=enabled,
                label={Text(stringResource(R.string.immediate_link))})
            if(immediate)Field(R.string.link_reason,reason,editable=enabled){reason=it.take(400);mark()}
            Submit(enabled&&(!immediate||reason.trim().length in 1..400),success=null){
                gate.guardedWrite{
                    receipt=false
                    val data=JSONObject().put("guardianId",account).put("studentId",student.getString("id"))
                    if(immediate)data.put("approvalReason",reason.trim())
                    model.schoolCommand(requests,"/school/guardian-links","POST",data)
                    clear();picker=false;receipt=true;changed()
                }
            }
        }
    }
    val action=dialog
    if(action!=null){
        val (child,operation)=action
        val rowId=child.getString("id")
        val activeLink=records.find{it.getString("id")==rowId&&it.getInt("revision")==child.getInt("revision")&&
            if(operation=="approve")it.getString("state")=="pending" else it.getString("state")!="revoked"}
        val safeFocus=remember{FocusRequester()}
        fun close(){
            val origin=dialogOpener
            gate.requestLocal(safeFocus,reason.isNotBlank()){
                clear();if(origin!=null)gate.restore=origin else focusedLink=rowId
            }
        }
        AlertDialog(
            onDismissRequest={close()},
            shape=RoundedCornerShape(28.dp),
            title={Text(stringResource(if(operation=="approve")R.string.approve_link else R.string.revoke_link))},
            text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text(isolate(child.getString("studentName")))
                if(activeLink==null)Text(stringResource(R.string.conflict),color=MaterialTheme.colorScheme.error)
                Field(R.string.link_reason,reason,editable=enabled&&activeLink!=null){reason=it.take(400);mark()}
            }},
            confirmButton={Submit(enabled&&activeLink!=null&&reason.trim().length in 1..400,success=null,
                variant=if(operation=="revoke")SchoolButtonVariant.Destructive else SchoolButtonVariant.Primary){
                gate.guardedWrite{
                    if(activeLink!=null){
                        receipt=false
                        model.schoolCommand(requests,"/school/guardian-links/$rowId/$operation","POST",
                            JSONObject().put("revision",activeLink.getInt("revision")).put("reason",reason.trim()))
                        clear();receipt=true;changed()
                    }
                }
            }},
            dismissButton={
                val modalFocused=LocalWindowInfo.current.isWindowFocused
                var assigned by remember{mutableStateOf(false)}
                LaunchedEffect(modalFocused,gate.restore){
                    if(modalFocused&&(!assigned||gate.restore===safeFocus)){
                        withFrameNanos{};assigned=safeFocus.requestFocus()
                        if(assigned&&gate.restore===safeFocus)gate.restore=null
                    }
                }
                TextButton(onClick={close()},enabled=!gate.pending,modifier=Modifier.focusRequester(safeFocus)
                    .focusProperties{canFocus=!gate.pending}.heightIn(min=48.dp)){
                    Text(stringResource(R.string.cancel))
                }
            },
        )
    }
    if(receipt)Text(stringResource(R.string.saved),
        Modifier.testTag("family-guardian-receipt").focusRequester(receiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
}


@Composable
internal fun ChildrenScreen(model: IdentityViewModel,
    openTimetable: (String) -> Unit, openExcuse: (String) -> Unit, openHistory: (String) -> Unit, openCurriculum:(String)->Unit, openHomework:(String)->Unit, openEvaluations:(String)->Unit, openExams:(String)->Unit, openFinance:(String)->Unit, openStop:(String)->Unit,
    rootScroll:ScrollState?=null,requestedChild:String?=null,selectChild:(String)->Unit={},
    takeBrowsePosition:((String)->KinderBrowsePosition?)?=null,
    onChildReady:(String?)->Unit={},
    onKeyboardActionFocus:(Int)->Unit={},
    onScopeChanged:()->Unit={},
) {
    val actor=model.session?.actor
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    var state by remember(actor){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.Directory))}
    var confirmed by remember(actor){mutableStateOf<List<JSONObject>?>(null)}
    var confirmedAt by remember(actor){mutableStateOf("")}
    var count by remember(actor){mutableIntStateOf(0)}
    DisposableEffect(lifecycle,actor){
        val observer=LifecycleEventObserver{_,event->
            if(event==Lifecycle.Event.ON_RESUME&&confirmed!=null&&model.session?.actor==actor)count++
        }
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(actor,count){
        if(actor?.persona!=Persona.Guardian){state=AsyncState.Forbidden();return@LaunchedEffect}
        val previous=confirmed
        state=if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Refreshing(previous,confirmedAt)else AsyncState.InitialLoading(SkeletonShape.Directory)
        val result:AsyncState<List<JSONObject>> = try{
            val path="/me/children?limit=100"
            val children=linkedMapOf<String,JSONObject>()
            val seen=mutableSetOf<String>()
            var cursor:String?=null
            do{
                val page=listPage(model,path+(cursor?.let{"&cursor=${Uri.encode(it)}"}?:""))
                page.data.forEach{child->children.putIfAbsent(child.getString("id"),child)}
                cursor=page.nextCursor
                if(cursor!=null)check(seen.add(cursor))
            }while(cursor!=null)
            val actual=children.values.toList()
            if(model.session?.actor!=actor)AsyncState.Forbidden()
            else{confirmed=actual;confirmedAt=java.time.Instant.now().toString();AsyncState.Ready(actual)}
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){
            if(error.status in listOf(401,403,404))AsyncState.Forbidden()
            else if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt){count++}
            else if(!model.hasValidatedNetwork())AsyncState.Offline{count++}else AsyncState.Error({count++})
        }catch(_:Exception){
            if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt){count++}
            else if(!model.hasValidatedNetwork())AsyncState.Offline{count++}else AsyncState.Error({count++})
        }
        if(model.session?.actor==actor){
            if(result is AsyncState.Forbidden){confirmed=null;confirmedAt=""}
            state=result
        }
    }
    val records=(state as? AsyncState.WithContent)?.content
    val verified=(state as? AsyncState.Ready)?.content
    val explicitlyDenied=verified!=null&&requestedChild!=null&&verified.none{it.getString("id")==requestedChild}
    val language=LocalConfiguration.current.locales[0].language
    val choices=records?.map{ScopeOption(it.getString("id"),it.getString("displayName"),it.optJSONObject("currentClass")?.let{room->classLabel(room,language)})}
    val exactReady=verified!=null&&!explicitlyDenied
    val selection=rememberAuthorizedGuardianChild(choices,requestedChild,enabled=exactReady)
    val authoritativeChild=selection.id
    val previousChild=records?.firstOrNull{it.getString("id")==requestedChild}
    val child=records?.firstOrNull{it.getString("id")==authoritativeChild}?:previousChild?.takeIf{!explicitlyDenied}
    val activeChild=child?.getString("id")?.takeIf{exactReady&&it==authoritativeChild}
    var returnFocus by remember(actor,activeChild){mutableStateOf<Int?>(null)}
    val forbidden=state is AsyncState.Forbidden
    LaunchedEffect(activeChild,exactReady,explicitlyDenied,forbidden){
        if(exactReady||explicitlyDenied||forbidden)onChildReady(activeChild)
    }
    LaunchedEffect(activeChild,rootScroll,windowFocused){
        if(!windowFocused)return@LaunchedEffect
        val position=activeChild?.let{takeBrowsePosition?.invoke(it)}
        if(rootScroll!=null&&position!=null&&position.child==activeChild){
            // Wait for the current authorized body, not the prior child's skeleton height.
            if(position.scroll>0){
                withTimeoutOrNull(1_000){snapshotFlow{rootScroll.maxValue}.first{it in 1 until Int.MAX_VALUE}}
                rootScroll.scrollTo(position.scroll.coerceAtMost(rootScroll.maxValue))
            }
            withFrameNanos{}
            returnFocus=position.focusedAction
        }
    }
    fun choose(next:String){
        if(verified?.any{it.getString("id")==next}!=true||next==activeChild)return
        onScopeChanged()
        if(exactReady)selection.choose(next)
        selectChild(next)
    }
    if(explicitlyDenied){
        AsyncSurface(AsyncState.Forbidden()){}
        if(!choices.isNullOrEmpty())GuardianChildPicker(choices,null,fm("Kind auswählen","اختر الطفل"),::choose)
    }
    AsyncSurface(state,SkeletonShape.Directory){visible->
        if(visible.isEmpty()&&!explicitlyDenied)Text(stringResource(R.string.empty))
        val onReturnFocused={returnFocus=null}
        if(child!=null&&!explicitlyDenied){
                val id = child.getString("id")
                PolishGroup {
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        val displayName=child.getString("displayName")
                        if(exactReady)GuardianChildPicker(choices.orEmpty(),id,displayName,::choose)
                        else Text(isolate(displayName),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                        child.optJSONObject("currentClass")?.let {
                            Text(isolate(classLabel(it, language)), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                ChildActionGroup(fm("Unterricht","الدراسة"), listOf(
                    ChildAction(R.string.timetable_title, R.drawable.ic_calendar) { openTimetable(id) },
                    ChildAction(R.string.curriculum_parent_title, R.drawable.ic_home) { openCurriculum(id) },
                    ChildAction(R.string.homework_title, R.drawable.ic_comms_compose) { openHomework(id) },
                    ChildAction(R.string.exam_title, R.drawable.ic_attendance) { openExams(id) },
                    ChildAction(R.string.guardian_evaluation_title, R.drawable.ic_attendance) { openEvaluations(id) },
                ),returnFocus,onKeyboardActionFocus,onReturnFocused,enabled=activeChild==id)
                ChildActionGroup(stringResource(R.string.nav_attendance), listOf(
                    ChildAction(R.string.history_title, R.drawable.ic_attendance) { openHistory(id) },
                    ChildAction(R.string.excuse_title, R.drawable.ic_comms_compose) { openExcuse(id) },
                ),returnFocus,onKeyboardActionFocus,onReturnFocused,enabled=activeChild==id)
                ChildActionGroup(fm("Teilnahme & Finanzen", "المشاركة والرسوم"), listOf(
                    ChildAction(R.string.stop_title, R.drawable.ic_calendar) { openStop(id) },
                    ChildAction(R.string.parent_finance, R.drawable.ic_comms_compose) { openFinance(id) },
                ),returnFocus,onKeyboardActionFocus,onReturnFocused,enabled=activeChild==id)
        }
    }

}

@Composable
internal fun GuardianChildDirectory(choices: List<ScopeOption>, selectedId: String?, choose: (String) -> Unit) {
    GuardianChildPicker(choices,selectedId,fm("Kind auswählen","اختر الطفل"),choose)
}

private data class ChildAction(val title: Int, val icon: Int, val open: () -> Unit)

@Composable
private fun ChildActionGroup(
    title:String,actions:List<ChildAction>,returnFocus:Int?,
    onKeyboardActionFocus:(Int)->Unit,onReturnFocused:()->Unit,enabled:Boolean,
) {
    val inputMode=LocalInputModeManager.current
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
        PolishGroup {
            actions.forEachIndexed { index, action ->
                if (index > 0) HorizontalDivider(Modifier.padding(start = 52.dp, end = 16.dp))
                val requester=remember(action.title){FocusRequester()}
                LaunchedEffect(returnFocus,requester,windowFocused,enabled){
                    if(returnFocus==action.title&&windowFocused&&enabled){
                        withFrameNanos{}
                        if(inputMode.inputMode!=InputMode.Keyboard||runCatching{requester.requestFocus()}.getOrDefault(false))onReturnFocused()
                    }
                }
                PolishRow(
                    title = stringResource(action.title),
                    leading = { Icon(painterResource(action.icon), null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary) },
                    trailing = { Icon(painterResource(R.drawable.ic_comms_back), null, Modifier.size(16.dp).rotate(180f)) },
                    modifier = Modifier.focusRequester(requester).onFocusChanged{focus->
                        if(enabled&&focus.isFocused&&inputMode.inputMode==InputMode.Keyboard)onKeyboardActionFocus(action.title)
                    },
                    enabled=enabled,onClick={if(enabled)action.open()},
                )
            }
        }
    }
}

private suspend fun listPage(model: IdentityViewModel, path: String) =
    decodeData(model.schoolRequest(path)) { (it as JSONArray).objects() }
private suspend fun item(model: IdentityViewModel, path: String) =
    decodeData(model.schoolRequest(path)) { it as JSONObject }.data
private fun JSONArray.objects() = List(length(), ::getJSONObject)
private fun JSONObject.stringOrEmpty(key: String) = if (isNull(key)) "" else optString(key)
