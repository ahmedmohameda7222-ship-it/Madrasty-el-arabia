package de.madrasty.app.attendance

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SkeletonShape
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.comms.StartConversation
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.academics.examUuid
import de.madrasty.app.academics.reportDate
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.school.classLabel
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.formatSchoolDate
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.LocalGuardianSelection
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.YearMonth
import java.time.LocalDate
import java.text.NumberFormat
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import org.json.JSONArray
import org.json.JSONObject

private val historyStatuses=mapOf(
    "present" to R.string.attendance_present,
    "late" to R.string.attendance_late,
    "absent_unexcused" to R.string.attendance_absent_unexcused,
    "absent_excused" to R.string.attendance_absent_excused,
    "cancelled" to R.string.history_cancelled,
)
private val revisionLabels=mapOf(
    "approval" to R.string.history_approval,
    "correction" to R.string.history_correction,
    "calendar_cancellation" to R.string.history_calendar_correction,
)
internal data class HistoryFilters(val from:String="",val to:String="",val status:String="") {
    val valid get()=(from.isEmpty()||timetableDate(from))&&(to.isEmpty()||timetableDate(to))&&
        (from.isEmpty()||to.isEmpty()||from<=to)
    fun query(classId:String?)=buildList {
        add("limit=30")
        if(from.isNotEmpty())add("from=$from")
        if(to.isNotEmpty())add("to=$to")
        if(status.isNotEmpty())add("status=$status")
        if(classId!=null)add("classId=$classId")
    }.joinToString("&")
}
private data class HistoryItems(val entries:List<JSONObject>,val preliminary:List<JSONObject>,val summary:JSONObject?=null)

/** Administrators may see only teacher-approved attendance summaries.
 * The teacher editing workspace and pending-sheet endpoints are never mounted here. */
private data class SupervisorClassClaim(val day:String,val rooms:List<JSONObject>,val revision:Int)
private data class SupervisorScope(val day:String,val id:String,val label:String)
private data class SupervisorBrowseOrigin(val id:String,val day:String,val offset:Int)
private fun validSupervisorSnapshot(value:JSONObject,requested:String):Boolean{
    val date=value.optString("date")
    val rooms=value.optJSONArray("classes")?.tableRows()?:return false
    val ids=rooms.map{it.optString("id")}
    return timetableDate(date)&&(requested.isEmpty()||date==requested)&&ids.all(examUuid::matches)&&ids.distinct().size==ids.size
}
private suspend fun readSupervisorClasses(model:IdentityViewModel,path:String,day:String,revision:Int):SupervisorClassClaim{
    val value=model.timetableObject(path)
    if(!validSupervisorSnapshot(value,day))throw HttpFailure(404,"not_found")
    return SupervisorClassClaim(value.getString("date"),value.getJSONArray("classes").tableRows(),revision)
}

@Composable
fun SupervisorAttendanceScreen(model:IdentityViewModel,initialClass:String?=null,initialDate:String?=null,close:()->Unit,legacyMode:Boolean=false) {
    val actor=model.session?.actor
    val staff=actor?.persona==Persona.Admin||actor?.persona==Persona.Teacher
    var invalid by remember(actor,initialDate){mutableStateOf(initialDate!=null&&!timetableDate(initialDate))}
    var day by remember(actor,initialDate){mutableStateOf(initialDate?.takeIf(::timetableDate).orEmpty())}
    var input by remember(actor,initialDate){mutableStateOf(initialDate?.takeIf(::timetableDate).orEmpty())}
    var requested by remember(actor,initialClass){mutableStateOf(initialClass)}
    var supervisorReviewScope by remember(actor){mutableStateOf<SupervisorScope?>(null)}
    var supervisorBrowseOrigin by remember(actor){mutableStateOf<SupervisorBrowseOrigin?>(null)}
    var supervisorReturn by remember(actor){mutableStateOf<SupervisorBrowseOrigin?>(null)}
    val scroll=key(actor){rememberScrollState()}
    val overview=remember{FocusRequester()}
    val language=LocalConfiguration.current.locales[0].language
    val revision=model.attendanceNetworkRevision
    val path=if(staff&&!invalid)"/attendance/classes"+if(day.isEmpty())"" else "?date=${Uri.encode(day)}" else null
    val classes=scheduleRead(path,revision,{readSupervisorClasses(model,it,day,revision)},retainConfirmed=true,retainedScope=actor)
    val available=(classes as? AsyncState.WithContent)?.content
    val supervisorClassCurrent=staff&&(classes as? AsyncState.Ready)?.content?.revision==revision
    val matching=available?.rooms?.find{it.getString("id")==requested}
    LaunchedEffect(supervisorClassCurrent,available?.day,requested){
        if(supervisorClassCurrent&&available!=null&&matching!=null&&supervisorReviewScope==null){
            if(day.isEmpty()){day=available.day;input=available.day}
            supervisorReviewScope=SupervisorScope(available.day,matching.getString("id"),classLabel(matching,language))
        }
    }
    fun returnReview(){
        requested=null;supervisorReviewScope=null;supervisorReturn=supervisorBrowseOrigin;supervisorBrowseOrigin=null
    }
    val scoped=supervisorReviewScope
    if(staff&&scoped!=null&&classes !is AsyncState.Forbidden&&
        (!supervisorClassCurrent||available!=null&&available.day==scoped.day&&available.rooms.any{it.getString("id")==scoped.id})){
        key(scoped.id,scoped.day){
            val state=remember{StaffHistoryBrowse(scoped.day)}
            // Exact queue deep links return to their real caller; a class
            // picked from this screen retains the normal browse origin.
            AttendanceHistoryScreen(model,null,scoped.id,null,{_,_->},{},
                {if(initialClass!=null&&supervisorBrowseOrigin==null)close()else returnReview()},initialDate=scoped.day,classTitle=scoped.label,
                retainedStaffBrowse=state)
        }
        return
    }
    val refused=!staff||supervisorClassCurrent&&requested!=null&&(matching==null||scoped!=null&&scoped.day!=available?.day)
    fun back(){if(initialClass!=null&&supervisorBrowseOrigin==null)close()else if(requested!=null||supervisorReviewScope!=null)returnReview()else close()}
    BackHandler(onBack=::back)
    LaunchedEffect(supervisorReturn,supervisorClassCurrent,refused){
        val old=supervisorReturn?:return@LaunchedEffect
        if(refused||supervisorClassCurrent&&(available==null||old.day!=available.day||available.rooms.none{it.getString("id")==old.id})){
            withFrameNanos{};runCatching{overview.requestFocus()};withFrameNanos{}
            if(old.day==available?.day)scroll.scrollTo(old.offset.coerceIn(0,scroll.maxValue))
            supervisorReturn=null
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize(),contentAlignment=Alignment.TopCenter){
        val spacing=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(spacing),
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            PolishDetailHeader(R.string.attendance_review,::back)
            if(legacyMode)Text(if(language=="de")"Frühere tägliche Anwesenheit" else "سجل الحضور اليومي السابق",style=MaterialTheme.typography.titleMedium)
            Text(stringResource(R.string.attendance_approved_only),Modifier.focusRequester(overview).focusable().semantics{heading()},
                style=MaterialTheme.typography.titleMedium)
            if(staff){
                PolishDateField(R.string.attendance_date,input,adaptiveDialog=true){input=it}
                SchoolButton(stringResource(R.string.attendance_day_action),enabled=timetableDate(input)&&(input!=day||invalid),
                    onClick={if(timetableDate(input)){day=input;invalid=false;returnReview()}})
            }
            if(refused||invalid)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            if(staff&&!invalid)AsyncSurface(classes,SkeletonShape.Roster){data->
                Text(isolate(reportDate(data.day,language)),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                if(!supervisorClassCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                if(data.rooms.isEmpty()&&supervisorClassCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
                if(data.rooms.isNotEmpty())PolishGroup{
                    Text(stringResource(R.string.choose_class),Modifier.padding(12.dp))
                    data.rooms.forEach{item->
                        val id=item.getString("id")
                        key(id){
                            PolishRow(title=classLabel(item,language),enabled=supervisorClassCurrent,
                                modifier=supervisorRowFocus(id,data.day,supervisorClassCurrent,supervisorReturn,scroll){supervisorReturn=null},onClick={
                                    if(supervisorClassCurrent){
                                        supervisorBrowseOrigin=SupervisorBrowseOrigin(id,data.day,scroll.value)
                                        if(day.isEmpty()){day=data.day;input=data.day}
                                        requested=id;supervisorReviewScope=SupervisorScope(data.day,id,classLabel(item,language))
                                    }
                                })
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun supervisorRowFocus(id:String,day:String,current:Boolean,returning:SupervisorBrowseOrigin?,scroll:ScrollState,restored:()->Unit):Modifier{
    val focus=remember(id){FocusRequester()}
    LaunchedEffect(current,returning){
        if(current&&returning?.id==id&&returning.day==day){
            withFrameNanos{};runCatching{focus.requestFocus()};withFrameNanos{}
            scroll.scrollTo(returning.offset.coerceIn(0,scroll.maxValue));restored()
        }
    }
    return Modifier.focusRequester(focus)
}

internal data class CommittedAttendanceHistory(val child:String,val period:String,val filters:HistoryFilters,
    val browseDepth:Int=1,val scrollOffset:Int=0)

private fun restoreGuardianHistory(retained:CommittedAttendanceHistory?,current:String):CommittedAttendanceHistory?=
    retained?.takeIf{it.child==current&&it.browseDepth>=1&&it.scrollOffset>=0}

@Composable
internal fun AttendanceHistoryScreen(
    model:IdentityViewModel,initialChild:String?,classId:String?,initialRow:String?,
    openExcuse:(String,String)->Unit,openThread:(String)->Unit,close:()->Unit,
    initialDate:String?=null,classTitle:String?=null,
    retainedHistory: CommittedAttendanceHistory? = null, retainHistory: ((CommittedAttendanceHistory) -> Unit)? = null,
    onMissingInitialChild: (() -> Unit)? = null,
    registerStaffExit: (StaffHistoryExternalExit?) -> Unit = {},
    retainedStaffBrowse: StaffHistoryBrowse? = null,
    legacyReadOnly:Boolean=false,
) {
    if(initialChild==null){
        StaffAttendanceHistoryScreen(model,classId,initialRow,initialDate,classTitle,close,registerStaffExit,retainedStaffBrowse,legacyReadOnly)
        return
    }
    val actor=model.session?.actor ?: return
    if(actor.persona!=Persona.Guardian){
        BackHandler(onBack=close)
        Column(Modifier.fillMaxSize().safeDrawingPadding().padding(16.dp)){
            PolishDetailHeader(R.string.history_title,close)
            AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        }
        return
    }
    var child by remember(initialChild,actor){mutableStateOf(retainedHistory?.child ?: initialChild)}
    var actionPending by remember(initialChild,actor){mutableStateOf(false)}
    val scroll=rememberScrollState()
    val lifecycleScope=rememberCoroutineScope()
    var browse by remember(initialChild,actor){mutableStateOf(retainedHistory)}
    var restore by remember(initialChild,actor){mutableStateOf(retainedHistory?.scrollOffset?.takeIf{it>0})}
    var historyReady by remember(initialChild,actor){mutableStateOf(false)}
    val saveBrowse by rememberUpdatedState(retainHistory)
    fun store(value:CommittedAttendanceHistory){
        val next=value.copy(scrollOffset=restore?:scroll.value)
        browse=next;saveBrowse?.invoke(next)
    }
    LaunchedEffect(scroll,actor,child){
        snapshotFlow{scroll.value}.collect{offset->
            if(restore==null&&historyReady)browse?.takeIf{it.child==child&&it.scrollOffset!=offset}?.let{current->
                val next=current.copy(scrollOffset=offset)
                browse=next;saveBrowse?.invoke(next)
            }
        }
    }
    LaunchedEffect(historyReady,restore,scroll.maxValue){
        val offset=restore?:return@LaunchedEffect
        if(historyReady&&scroll.maxValue!=Int.MAX_VALUE){
            withFrameNanos{}
            scroll.scrollTo(offset.coerceAtMost(scroll.maxValue));restore=null
        }
    }
    BackHandler { if(!actionPending)close() }
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val gutter=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().imePadding()
            .verticalScroll(scroll).padding(gutter),verticalArrangement=Arrangement.spacedBy(12.dp)){
            PolishDetailHeader(R.string.history_title,close,backEnabled=!actionPending)
            HistoryChildren(model,child,{chosen->
                if(!actionPending&&chosen!=child){
                    child=chosen;restore=null;historyReady=false
                    val next=CommittedAttendanceHistory(chosen,"current_month",HistoryFilters())
                    browse=next;saveBrowse?.invoke(next)
                    lifecycleScope.launch{scroll.scrollTo(0)}
                }
            },frozenByAction=actionPending,onAllowed={ choices->
                if(child==initialChild&&choices.none{it.id==initialChild})onMissingInitialChild?.invoke()
            }){linked,authorized->
                key(actor,linked){
                    GuardianAttendanceHistoryList(model,linked,{date->if(!actionPending)openExcuse(linked,date)},openThread,
                        retainedHistory=restoreGuardianHistory(browse,linked),retainHistory=::store,
                        readable=authorized,onActionPending={actionPending=it},onHistoryReady={historyReady=it})
                }
            }
        }
    }
}

internal typealias StaffHistoryExternalExit=(proceed:()->Unit,cancel:()->Unit)->Unit
internal class StaffHistoryBrowse(initialDate:String?=null){
    val date=initialDate?.takeIf(::timetableDate).orEmpty()
    var filters by mutableStateOf(HistoryFilters(from=date,to=date))
    var query by mutableStateOf<String?>(null)
    var depth by mutableIntStateOf(0)
    var offset by mutableIntStateOf(0)
    var returnId by mutableStateOf<String?>(null)
    var ready by mutableStateOf(false)
    fun reset(){query=null;depth=0;offset=0;returnId=null;ready=false}
}

@Composable
private fun StaffAttendanceHistoryScreen(model:IdentityViewModel,classId:String?,initialRow:String?,initialDate:String?,
    classTitle:String?,close:()->Unit,registerExit:(StaffHistoryExternalExit?)->Unit,retainedStaffBrowse:StaffHistoryBrowse?,legacyReadOnly:Boolean=false){
    val actor=model.session?.actor
    val role=actor?.persona
    val browse=retainedStaffBrowse?:remember(actor,classId,initialDate){StaffHistoryBrowse(initialDate)}
    var selected by remember(actor,initialRow){mutableStateOf(initialRow.takeIf{role==Persona.Teacher})}
    var task by remember(actor,selected){mutableStateOf<HistoryEdit?>(null)}
    var pending by remember(actor,selected){mutableStateOf(false)}
    var editorBack by remember(actor,selected){mutableStateOf<(() -> Unit)?>(null)}
    val scroll=rememberScrollState()
    val backFocus=remember{FocusRequester()}
    val historyHeading=remember{FocusRequester()}
    if(task!=null)ActiveTask()
    fun back(){
        if(pending)return
        if(task!=null){editorBack?.invoke();return}
        if(selected!=null){selected=null;return}
        close()
    }
    BackHandler(onBack=::back)
    LaunchedEffect(selected,task){if(selected!=null)scroll.scrollTo(0)}
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val gutter=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        val frame=if(task!=null)Modifier.widthIn(max=640.dp)else Modifier.widthIn(max=760.dp)
        Column(frame.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(gutter),
            verticalArrangement=Arrangement.spacedBy(12.dp)){
            val id=selected
            val editor=task
            val currentHeading=when(editor){
                HistoryEdit.Correction->R.string.history_correct
                HistoryEdit.CancelDay->R.string.history_cancel_day
                null->if(id==null)R.string.history_title else R.string.history_detail
            }
            PolishDetailHeader(currentHeading,::back,backEnabled=!pending,backModifier=Modifier.focusRequester(backFocus))
            if(id==null){
                classTitle?.let{Text(isolate(it),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)}
                if(role!=Persona.Teacher)Text(stringResource(R.string.attendance_approved_only))
                if(legacyReadOnly)Text(if(LocalConfiguration.current.locales[0].language=="de")"Frühere Tagesaufzeichnungen · Nur lesen" else "سجلات الأيام السابقة · للقراءة فقط")
                if(!legacyReadOnly&&role==Persona.Admin&&classId!=null&&browse.filters.from==browse.filters.to&&timetableDate(browse.filters.from))
                    ScopedAttendanceFollowUp(model,classId,browse.filters.from)
                StaffAttendanceHistoryList(model,classId,browse,scroll,historyHeading,
                    openRow=if(role==Persona.Teacher)({value->browse.returnId=value;browse.offset=scroll.value;browse.ready=false;selected=value})else null)
            }else key(actor,id){
                AttendanceRecordHistory(model,id,classId,task,{task=it},{pending=it},{editorBack=it},registerExit,backFocus,legacyReadOnly)
            }
        }
    }
}

/** Show only the admin-authorized public completion status for the exact day,
 * never fetch the teacher's private draft rows or imply approval authority. */
@Composable
private fun ScopedAttendanceFollowUp(model:IdentityViewModel,classId:String,day:String){
    val actor=model.session?.actor
    val language=LocalConfiguration.current.locales[0].language
    val revision=model.attendanceNetworkRevision
    val state=scheduleRead(if(actor?.persona==Persona.Admin&&examUuid.matches(classId)&&timetableDate(day))"/school/oversight?date=${Uri.encode(day)}" else null,
        revision,{path->
            val response=model.timetableObject(path)
            if(response.optString("date")!=day)throw HttpFailure(404,"not_found")
            val matching=response.getJSONArray("classes").tableRows().filter{it.optString("classId")==classId}
            if(matching.size!=1)throw HttpFailure(404,"not_found")
            Pair(revision,matching.single().optString("attendanceFollowUp"))
        },retainConfirmed=false,retainedScope=actor)
    val status=(state as? AsyncState.Ready)?.content?.takeIf{it.first==revision}?.second
    if(status=="awaiting_approval")Text(if(language=="ar")"كشف الحضور بانتظار اعتماد المعلم. ستظهر السجلات المعتمدة هنا." else "Die Anwesenheitsliste wartet auf die Bestätigung der Lehrkraft. Bestätigte Einträge erscheinen hier.",
        Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
}

private fun staffHistoryPath(classId:String?,filters:HistoryFilters)="/attendance/history?"+filters.query(classId?.let(Uri::encode))

@Composable
private fun StaffAttendanceHistoryList(model:IdentityViewModel,classId:String?,browse:StaffHistoryBrowse,scroll:ScrollState,
    headingFocus:FocusRequester,openRow:((String)->Unit)?){
    val actor=model.session?.actor
    val locale=java.util.Locale.forLanguageTag(if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar")
    val path=staffHistoryPath(classId,browse.filters)
    var draft by remember(actor,classId,browse){mutableStateOf(browse.filters)}
    var retry by remember(actor,path){mutableIntStateOf(0)}
    var state by remember(actor,path){mutableStateOf<AsyncState<WirePage<HistoryItems>>>(AsyncState.InitialLoading())}
    var confirmedAt by remember(actor,path){mutableStateOf<String?>(null)}
    var confirmedVersion by remember(actor,path){mutableStateOf<Int?>(null)}
    var loadingMore by remember(actor,path){mutableStateOf(false)}
    var moreFailure by remember(actor,path){mutableStateOf<Int?>(null)}
    val version=model.attendanceNetworkRevision
    val scope=rememberCoroutineScope()
    val currentPath by rememberUpdatedState(path)
    val currentVersion by rememberUpdatedState(version)
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val reload={retry++;Unit}
    LaunchedEffect(actor,path,version,retry){
        browse.ready=false
        if(actor==null){state=AsyncState.Forbidden();browse.reset();return@LaunchedEffect}
        val previous=(state as? AsyncState.WithContent)?.content
        val oldAt=confirmedAt
        val targetDepth=if(browse.query==path)browse.depth.coerceAtLeast(1)else 1
        if(previous!=null)state=AsyncState.Refreshing(previous,oldAt)
        try{
            var ready=historyPage(model,path,false)
            var depth=1
            val used=mutableSetOf<String>()
            while(depth<targetDepth){
                val cursor=ready.nextCursor?:break
                check(used.add(cursor))
                val more=historyPage(model,"$path&cursor=${Uri.encode(cursor)}",false)
                check(more.nextCursor!=cursor)
                ready=WirePage(HistoryItems((ready.data.entries+more.data.entries).distinctBy{it.getString("id")},emptyList()),more.nextCursor)
                depth++
            }
            if(model.session?.actor!=actor||currentPath!=path||currentVersion!=version)return@LaunchedEffect
            confirmedAt=Instant.now().toString();confirmedVersion=version
            browse.query=path;browse.depth=depth
            state=AsyncState.Ready(ready)
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor||currentPath!=path||currentVersion!=version)return@LaunchedEffect
            confirmedVersion=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{browse.reset();confirmedAt=null;AsyncState.Forbidden()}
                previous!=null&&oldAt!=null->AsyncState.Stale(previous,oldAt,reload)
                !model.hasValidatedNetwork()->AsyncState.Offline(reload)
                else->AsyncState.Error(reload)
            }
        }
    }
    PolishGroup{
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            PolishDateField(R.string.history_from,draft.from){draft=draft.copy(from=it)}
            PolishDateField(R.string.history_to,draft.to){draft=draft.copy(to=it)}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                FilterChip(draft.status.isEmpty(),{draft=draft.copy(status="")},label={Text(stringResource(R.string.history_all))})
                historyStatuses.forEach{(status,label)->
                    FilterChip(draft.status==status,{draft=draft.copy(status=status)},label={Text(stringResource(label))})
                }
            }
            if(!draft.valid)Text(stringResource(R.string.history_invalid_range),Modifier.semantics{liveRegion=LiveRegionMode.Polite},
                color=MaterialTheme.colorScheme.error)
            SchoolButton(stringResource(R.string.history_filter),{if(browse.filters!=draft){browse.reset();browse.filters=draft};reload()},
                variant=SchoolButtonVariant.Primary,enabled=draft.valid)
        }
    }
    Text(stringResource(R.string.history_approved_records),Modifier.focusRequester(headingFocus).focusable().semantics{heading()},
        style=MaterialTheme.typography.titleMedium)
    val current=state is AsyncState.Ready&&confirmedVersion==version
    var restoredTabViewport by remember(actor,path){mutableStateOf(false)}
    LaunchedEffect(current,restoredTabViewport,browse.returnId){
        if(current){
            if(!restoredTabViewport){
                if(browse.returnId==null&&browse.query==path){withFrameNanos{};scroll.scrollTo(browse.offset)}
                restoredTabViewport=true
            }
            browse.ready=true
            if(browse.returnId==null)snapshotFlow{scroll.value}.collect{value->browse.offset=value}
        }else browse.ready=false
    }
    if(state is AsyncState.Stale&&!model.hasValidatedNetwork())Text(stringResource(R.string.offline),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(state,SkeletonShape.Records){page->
        if(page.data.entries.isEmpty()&&page.nextCursor==null){
            val filtered=classId!=null||browse.filters!=HistoryFilters()
            AsyncSurface<Unit>(AsyncState.Empty(filtered=filtered)){}
        }
        val restoreId=browse.returnId
        if(current&&restoreId!=null&&page.data.entries.none{it.getString("id")==restoreId}){
            LaunchedEffect(restoreId,windowFocused){
                if(windowFocused){withFrameNanos{};scroll.scrollTo(browse.offset);if(headingFocus.requestFocus())browse.returnId=null}
            }
        }
        if(page.data.entries.isNotEmpty())PolishGroup{
            page.data.entries.forEachIndexed{index,entry->
                val id=entry.getString("id")
                key(id){
                    val staffHistoryRowFocus=remember{FocusRequester()}
                    if(index>0)HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp))
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                        Text(isolate(entry.getString("studentName"))+" · "+isolate(entry.getString("studentNumber")),style=MaterialTheme.typography.titleSmall)
                        Text((isolate(entry.getString("classCode"))+" · "+isolate(entry.getString(if(locale.language=="de")"classNameDe" else "classNameAr")))+" · "+isolate(formatSchoolDate(entry.getString("schoolDate"),locale)))
                        val status=if(entry.optBoolean("cancelled"))"cancelled" else entry.optString("status")
                        Text(stringResource(historyStatuses[status]?:R.string.attendance_unmarked),style=MaterialTheme.typography.labelLarge)
                        if(openRow!=null){
                            val detailsLabel=stringResource(R.string.history_detail)
                            SchoolButton(detailsLabel,{if(current)openRow(id)},enabled=current,
                                modifier=Modifier.focusRequester(staffHistoryRowFocus).semantics{
                                    contentDescription=detailsLabel+": "+entry.getString("studentName")
                                })
                            LaunchedEffect(restoreId,current,windowFocused){
                                if(restoreId==id&&current&&windowFocused){
                                    withFrameNanos{};scroll.scrollTo(browse.offset)
                                    if(staffHistoryRowFocus.requestFocus())browse.returnId=null
                                }
                            }
                        }
                    }
                }
            }
        }
        page.nextCursor?.let{cursor->
            SchoolButton(stringResource(R.string.staff_more),{
                if(!current||loadingMore)return@SchoolButton
                loadingMore=true;moreFailure=null
                scope.launch{
                    try{
                        val more=historyPage(model,"$path&cursor=${Uri.encode(cursor)}",false)
                        if(model.session?.actor!=actor||currentPath!=path||currentVersion!=version||
                            (state as? AsyncState.Ready)?.content!==page)return@launch
                        check(more.nextCursor!=cursor)
                        state=AsyncState.Ready(WirePage(HistoryItems((page.data.entries+more.data.entries).distinctBy{it.getString("id")},emptyList()),more.nextCursor))
                        browse.depth++;confirmedAt=Instant.now().toString()
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(error:Exception){
                        if(model.session?.actor!=actor||currentPath!=path||currentVersion!=version)return@launch
                        if(error is HttpFailure&&error.status in listOf(401,403,404)){browse.reset();state=AsyncState.Forbidden()}
                        else moreFailure=if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline
                    }finally{loadingMore=false}
                }
            },enabled=current,busy=loadingMore,reserveBusy=true)
            moreFailure?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
        }
    }
}


private suspend fun loadGuardianHistoryChildren(model:IdentityViewModel):List<ScopeOption>{
    val ids=mutableSetOf<String>();val seen=mutableSetOf<String>();val all=mutableListOf<ScopeOption>()
    var cursor:String?=null
    do{
        val path="/me/children?limit=100"+(cursor?.let{"&cursor=${Uri.encode(it)}"}?:"")
        val page=decodeData(model.schoolRequest(path)){data->(data as JSONArray).historyObjects()}
        for(row in page.data){
            val id=row.getString("id")
            check(id.isNotBlank()&&ids.add(id))
            all.add(ScopeOption(id,row.getString("displayName")))
        }
        cursor=page.nextCursor
        if(cursor!=null)check(seen.add(cursor))
    }while(cursor!=null)
    return all
}

private fun guardianHistoryChild(choices:List<ScopeOption>,requested:String?):ScopeOption? =
    if(requested==null)choices.firstOrNull()else choices.firstOrNull{candidate->candidate.id==requested}

@Composable
private fun HistoryChildren(model:IdentityViewModel,child:String?,pick:(String)->Unit,
    frozenByAction:Boolean,onAllowed:(List<ScopeOption>)->Unit,content:@Composable (String,Boolean)->Unit){
    val actor=model.session?.actor?:return
    val shared=LocalGuardianSelection.current
    val reportAllowed by rememberUpdatedState(onAllowed)
    var retry by remember(actor){mutableStateOf(0)}
    var observedNetwork by remember(actor){mutableStateOf(model.attendanceNetworkRevision)}
    var values by remember(actor){mutableStateOf<AsyncState<List<ScopeOption>>>(AsyncState.InitialLoading(SkeletonShape.Roster))}
    var childLease by remember(actor){mutableStateOf<Pair<Int,Int>?>(null)}
    var confirmedAt by remember(actor){mutableStateOf<String?>(null)}
    var previousChild by remember(actor){mutableStateOf<ScopeOption?>(null)}
    val expected=retry to observedNetwork
    val catalogReady=values is AsyncState.Ready&&childLease==expected
    val requested=child?:shared.id
    LaunchedEffect(model.attendanceNetworkRevision,frozenByAction){
        if(!frozenByAction)observedNetwork=model.attendanceNetworkRevision
    }
    LaunchedEffect(actor,expected){
        val previous=(values as? AsyncState.WithContent)?.content
        values=if(previous!=null)AsyncState.Refreshing(previous,confirmedAt) else AsyncState.InitialLoading(SkeletonShape.Roster)
        val result=loadAccountSurface({retry++}){loadGuardianHistoryChildren(model)}
        if(model.session?.actor==actor)values=when(result){
            is AsyncState.Ready->{childLease=expected;confirmedAt=Instant.now().toString();result}
            is AsyncState.Error->when{
                previous!=null&&confirmedAt!=null->AsyncState.Stale(previous,confirmedAt.orEmpty()){retry++}
                !model.hasValidatedNetwork()->AsyncState.Offline{retry++}
                else->result
            }
            else->result
        }
    }
    AsyncSurface(values,SkeletonShape.Roster){choices->
        val active=if(catalogReady)guardianHistoryChild(choices,requested)
            else previousChild?.takeIf{candidate->candidate.id==requested}
        LaunchedEffect(catalogReady,choices,active?.id){
            if(catalogReady){
                previousChild=active
                if(active!=null&&active.id!=shared.id)shared.remember(active.id)
                reportAllowed(choices)
            }
        }
        if(choices.isNotEmpty())GuardianChildPicker(choices,active?.id,stringResource(R.string.timetable_child),
            enabled=catalogReady&&!frozenByAction,choose={id->
                if(catalogReady&&!frozenByAction&&choices.any{it.id==id}){shared.remember(id);pick(id)}
            })
        if(active!=null)content(active.id,catalogReady)
        else if(catalogReady&&requested!=null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else if(catalogReady)AsyncSurface<Nothing>(AsyncState.Empty()){}
    }
}

private enum class GuardianAttendancePeriod(val key:String,val label:Int) {
    TodayMonth("current_month",R.string.history_current_month), Month("month",R.string.finance_choose_month),
    All("all",R.string.history_all), Custom("custom",R.string.history_custom_period)
}

private fun guardianHistoryMonth(day:String):HistoryFilters? {
    if(!timetableDate(day))return null
    val month=YearMonth.from(LocalDate.parse(day))
    return HistoryFilters(from=month.atDay(1).toString(),to=month.atEndOfMonth().toString())
}

private val guardianStatuses=listOf("present","late","absent_excused","absent_unexcused")
private fun validGuardianHistory(filters:HistoryFilters,mode:GuardianAttendancePeriod):Boolean =
    filters.valid&&(filters.status.isEmpty()||filters.status in guardianStatuses)&&
        when(mode){
            GuardianAttendancePeriod.TodayMonth,GuardianAttendancePeriod.All->filters.from.isEmpty()&&filters.to.isEmpty()
            GuardianAttendancePeriod.Month->filters.from.isEmpty()&&filters.to.isEmpty()||
                guardianHistoryMonth(filters.from)?.let{it.from==filters.from&&it.to==filters.to}==true
            GuardianAttendancePeriod.Custom->true
        }

private fun guardianHistoryRequest(child:String,filters:HistoryFilters,mode:GuardianAttendancePeriod):String? {
    if(!validGuardianHistory(filters,mode))return null
    val current=mode==GuardianAttendancePeriod.TodayMonth||
        mode==GuardianAttendancePeriod.Month&&filters.from.isEmpty()&&filters.to.isEmpty()
    return "/children/${Uri.encode(child)}/attendance?"+filters.query(null)+(if(current)"&period=current_month" else "")
}

private fun guardianHistoryScope(data:HistoryItems,child:String,filters:HistoryFilters,mode:GuardianAttendancePeriod):Boolean{
    val month=if(mode==GuardianAttendancePeriod.TodayMonth||
        mode==GuardianAttendancePeriod.Month&&filters.from.isEmpty()&&filters.to.isEmpty())
        data.summary?.optString("schoolDate")?.let(::guardianHistoryMonth) else null
    val low=month?.from?:filters.from
    val high=month?.to?:filters.to
    fun inBounds(day:String)=timetableDate(day)&&(low.isEmpty()||day>=low)&&(high.isEmpty()||day<=high)
    return data.entries.none{entry->entry.getString("studentId")!=child||!inBounds(entry.getString("schoolDate"))}&&
        data.preliminary.all{inBounds(it.getString("schoolDate"))}&&
        data.entries.map{it.getString("id")}.toSet().size==data.entries.size&&
        data.preliminary.map{it.getString("id")}.toSet().size==data.preliminary.size
}
private suspend fun guardianHistoryPage(model:IdentityViewModel,path:String,child:String,filters:HistoryFilters,mode:GuardianAttendancePeriod):
    WirePage<HistoryItems> = historyPage(model,path,true).also{
        if(!guardianHistoryScope(it.data,child,filters,mode))throw HttpFailure(404,"not_found")
    }

@Composable
private fun GuardianAttendanceHistoryList(
    model:IdentityViewModel,child:String,openExcuse:(String)->Unit,
    openThread:(String)->Unit,retainedHistory:CommittedAttendanceHistory?=null,
    retainHistory:((CommittedAttendanceHistory)->Unit)?=null,
    readable:Boolean,onActionPending:(Boolean)->Unit,onHistoryReady:(Boolean)->Unit,
){
    val actor=model.session?.actor?:return
    val initialMode=GuardianAttendancePeriod.entries.find{it.key==retainedHistory?.period}?:GuardianAttendancePeriod.TodayMonth
    val retained=retainedHistory?.filters?.takeIf{validGuardianHistory(it,initialMode)}
    var active by remember(actor,child){mutableStateOf(retained?:HistoryFilters())}
    var draft by remember(actor,child){mutableStateOf(active)}
    var period by remember(actor,child){mutableStateOf(initialMode.takeIf{retained!=null}?:GuardianAttendancePeriod.TodayMonth)}
    var appliedPeriod by remember(actor,child){mutableStateOf(period)}
    var invalid by remember(actor,child){mutableStateOf(false)}
    var actionPending by remember(actor,child){mutableStateOf<String?>(null)}
    fun commit(filters:HistoryFilters,mode:GuardianAttendancePeriod=period){
        if(!readable||actionPending!=null)return
        draft=filters;period=mode
        if(!validGuardianHistory(filters,mode)){invalid=true;return}
        invalid=false
        if(filters==active&&mode==appliedPeriod)return
        active=filters;appliedPeriod=mode
        retainHistory?.invoke(CommittedAttendanceHistory(child,mode.key,filters))
    }
    val path=guardianHistoryRequest(child,active,appliedPeriod)?:return
    var retry by remember(actor,path){mutableStateOf(0)}
    var network by remember(actor,path){mutableStateOf(model.attendanceNetworkRevision)}
    var state by remember(actor,path){mutableStateOf<AsyncState<WirePage<HistoryItems>>>(AsyncState.InitialLoading(SkeletonShape.Records))}
    var receiptLease by remember(actor,path){mutableStateOf<Pair<Int,Int>?>(null)}
    val target=retry to network
    var confirmedAt by remember(actor,path){mutableStateOf<String?>(null)}
    var guardianDepth by remember(actor,path){mutableIntStateOf(if(retained==active&&initialMode==appliedPeriod)retainedHistory?.browseDepth?:1 else 1)}
    var loadingMore by remember(actor,path){mutableStateOf(false)}
    var moreFailure by remember(actor,path){mutableStateOf(false)}
    val currentPath by rememberUpdatedState(path)
    val currentReadable by rememberUpdatedState(readable)
    val currentTarget by rememberUpdatedState(target)
    val current=readable&&state is AsyncState.Ready&&receiptLease==target
    LaunchedEffect(current){onHistoryReady(current)}
    val canEdit=readable&&actionPending==null
    LaunchedEffect(model.attendanceNetworkRevision,actionPending){
        if(actionPending==null)network=model.attendanceNetworkRevision
    }
    LaunchedEffect(actor,path,target,readable){
        if(!readable)return@LaunchedEffect
        val previous=(state as? AsyncState.WithContent)?.content
        val at=confirmedAt
        state=if(previous!=null)AsyncState.Refreshing(previous,at)else AsyncState.InitialLoading(SkeletonShape.Records)
        try{
            var page=guardianHistoryPage(model,path,child,active,appliedPeriod)
            val seen=mutableSetOf<String>()
            var depth=1
            while(depth<guardianDepth){
                val cursor=page.nextCursor?:break
                check(seen.add(cursor))
                val more=guardianHistoryPage(model,"$path&cursor=${Uri.encode(cursor)}",child,active,appliedPeriod)
                check(more.nextCursor!=cursor)
                val merged=(page.data.entries+more.data.entries).distinctBy{it.getString("id")}
                page=WirePage(page.data.copy(entries=merged),more.nextCursor)
                depth++
            }
            if(model.session?.actor!=actor||!currentReadable||currentPath!=path||currentTarget!=target)return@LaunchedEffect
            state=AsyncState.Ready(page);receiptLease=target;confirmedAt=Instant.now().toString();guardianDepth=depth;moreFailure=false
            retainHistory?.invoke(CommittedAttendanceHistory(child,appliedPeriod.key,active,browseDepth=depth))
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor||!currentReadable||currentPath!=path||currentTarget!=target)return@LaunchedEffect
            receiptLease=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{confirmedAt=null;AsyncState.Forbidden()}
                previous!=null&&at!=null->AsyncState.Stale(previous,at){retry++}
                !model.hasValidatedNetwork()->AsyncState.Offline{retry++}
                else->AsyncState.Error({retry++})
            }
        }
    }

    val locale=LocalConfiguration.current.locales[0]
    var menu by remember(child){mutableStateOf(false)}
    val modes=GuardianAttendancePeriod.entries
    PolishGroup{
        Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Box{
                TextButton(enabled=canEdit,onClick={menu=true},modifier=Modifier.heightIn(min=48.dp)){
                    Text(stringResource(period.label)+" ⌄")
                }
                androidx.compose.material3.DropdownMenu(expanded=menu&&canEdit,onDismissRequest={menu=false}){
                    modes.forEach{mode->
                        androidx.compose.material3.DropdownMenuItem(text={Text(stringResource(mode.label))},onClick={
                            commit(HistoryFilters(status=active.status),mode);menu=false
                        })
                    }
                }
            }
            if(period==GuardianAttendancePeriod.Month)PolishDateField(R.string.finance_choose_month,draft.from,enabled=canEdit){value->
                if(value.isEmpty())commit(HistoryFilters(status=draft.status))
                else guardianHistoryMonth(value)?.let{commit(it.copy(status=draft.status))}
            }
            if(period==GuardianAttendancePeriod.Custom){
                PolishDateField(R.string.history_from,draft.from,enabled=canEdit){commit(draft.copy(from=it))}
                PolishDateField(R.string.history_to,draft.to,enabled=canEdit){commit(draft.copy(to=it))}
            }
            if(invalid){
                Text(stringResource(R.string.history_invalid_range),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
                TextButton(enabled=canEdit,onClick={commit(HistoryFilters(),GuardianAttendancePeriod.TodayMonth)}){
                    Text(stringResource(R.string.clear_filter))
                }
            }
        }
    }
    val given=if(!readable) {
        val content=(state as? AsyncState.WithContent)?.content
        if(content!=null)AsyncState.Refreshing(content,confirmedAt) else AsyncState.InitialLoading(SkeletonShape.Records)
    }else state
    AsyncSurface(given,SkeletonShape.Records){page->
        page.data.summary?.let{summary->
            FamilyAttendanceSummary(summary,active.status,enabled=current&&!loadingMore&&actionPending==null){status->
                commit(active.copy(status=status),appliedPeriod)
            }
        }
        if(page.data.preliminary.isNotEmpty())PolishGroup {
            Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                Text(stringResource(R.string.history_preliminary),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                page.data.preliminary.forEach{item->
                    val date=item.getString("schoolDate")
                    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                        Text(isolate(formatSchoolDate(date,locale)),Modifier.weight(1f))
                        TextButton(enabled=current&&actionPending==null,onClick={openExcuse(date)}){
                            Text(stringResource(R.string.history_excuse_receipt))
                        }
                    }
                }
            }
        }
        val filtered=active.from.isNotEmpty()||active.to.isNotEmpty()||active.status.isNotEmpty()
        if(page.data.entries.isEmpty()){
            if(filtered){
                AsyncSurface<Nothing>(AsyncState.Empty(filtered=filtered,clear=if(canEdit)({commit(HistoryFilters(),GuardianAttendancePeriod.TodayMonth)})else null)){}
            }else Text(stringResource(R.string.history_no_approved),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        }
        page.data.entries.forEachIndexed{index,value->
            val date=value.getString("schoolDate")
            val local=LocalDate.parse(date)
            if(page.data.entries.getOrNull(index-1)?.getString("schoolDate")?.take(7)!=date.take(7)){
                Text(local.format(DateTimeFormatter.ofPattern("LLLL yyyy",locale)),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
            }else HorizontalDivider()
            val rowId=value.getString("id")
            key(rowId){
                val schoolClass=isolate(value.getString("classCode"))+" · "+
                    isolate(value.getString(if(locale.language=="de")"classNameDe" else "classNameAr"))
                val status=if(value.getBoolean("cancelled"))"cancelled" else value.optString("status")
                Text(isolate(formatSchoolDate(date,locale)),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                if(page.data.entries.getOrNull(index-1)?.getString("classId")!=value.getString("classId"))Text(schoolClass)
                Text(stringResource(historyStatuses[status]?:R.string.attendance_unmarked))
                if(current&&status=="absent_unexcused"&&(actionPending==null||actionPending==rowId)){
                    StartConversation(model,"office","student_affairs","attendance",rowId,R.string.conversation_attendance,
                        onPending={inFlight->actionPending=if(inFlight)rowId else null;onActionPending(inFlight)},open=openThread)
                }
            }
        }
        page.nextCursor?.let{cursor->
            Submit(current&&!loadingMore&&actionPending==null,R.string.staff_more,success=null){
                if(!currentReadable||loadingMore||actionPending!=null)return@Submit
                loadingMore=true;moreFailure=false
                try{
                    val more=guardianHistoryPage(model,"$path&cursor=${Uri.encode(cursor)}",child,active,appliedPeriod)
                    if(model.session?.actor==actor&&currentReadable&&currentPath==path&&currentTarget==target&&(state as? AsyncState.Ready)?.content==page){
                        check(more.nextCursor!=cursor)
                        val entries=(page.data.entries+more.data.entries).distinctBy{it.getString("id")}
                        state=AsyncState.Ready(WirePage(page.data.copy(entries=entries),more.nextCursor));guardianDepth++
                        retainHistory?.invoke(CommittedAttendanceHistory(child,appliedPeriod.key,active,browseDepth=guardianDepth))
                    }
                }catch(cancelled:CancellationException){throw cancelled}
                catch(error:HttpFailure){
                    if(currentReadable&&currentPath==path&&currentTarget==target){
                        if(error.status in listOf(401,403,404)){confirmedAt=null;receiptLease=null;state=AsyncState.Forbidden()}
                        else moreFailure=true
                    }
                }catch(_:Exception){if(currentReadable&&currentPath==path&&currentTarget==target)moreFailure=true}
                finally{loadingMore=false}
            }
            if(moreFailure)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        }
    }
}

internal fun familyAttendanceFraction(counts:List<Int>):Double? = counts.sum().takeIf{it>0}?.let{(counts[0]+counts[1]).toDouble()/it}

@Composable
internal fun FamilyAttendanceSummary(summary:JSONObject,selected:String,enabled:Boolean,change:(String)->Unit){
    val counts=guardianStatuses.map{summary.optInt(it)}
    val total=counts.sum()
    val theme=MaterialTheme.colorScheme
    val neutral=theme.surfaceVariant
    val locale=LocalConfiguration.current.locales[0]
    val number=remember(locale){NumberFormat.getIntegerInstance(locale)}
    val percent=remember(locale){NumberFormat.getPercentInstance(locale)}
    val label=stringResource(R.string.history_approved_records)
    val fraction=familyAttendanceFraction(counts)
    val percentage=fraction?.let{percent.format(it)}?:stringResource(R.string.history_no_counted_days)
    val enlarged=androidx.compose.ui.platform.LocalDensity.current.fontScale>1.3f
    val ring:@Composable ()->Unit={
        Box(Modifier.size(100.dp),contentAlignment=Alignment.Center){
            Canvas(Modifier.size(96.dp)){
                drawArc(neutral,0f,360f,false,style=Stroke(9.dp.toPx()))
                val sweep=(fraction?:0.0).toFloat()*360f
                if(sweep>0f)drawArc(theme.primary,-90f,sweep,false,style=Stroke(9.dp.toPx()))
            }
            Text(percentage,style=MaterialTheme.typography.titleMedium)
        }
    }
    val statuses:@Composable ()->Unit={
        Column{
            Text(label+" · "+number.format(total),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            Text(stringResource(R.string.history_counted_days,number.format(total)),style=MaterialTheme.typography.bodySmall)
            FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                guardianStatuses.forEachIndexed{index,status->
                    FilterChip(selected==status,onClick={change(if(selected==status)"" else status)},enabled=enabled,label={
                        Text(stringResource(historyStatuses.getValue(status))+" · "+number.format(counts[index]))
                    },modifier=Modifier.heightIn(min=48.dp))
                }
                FilterChip(selected.isEmpty(),onClick={change("")},enabled=enabled,label={Text(stringResource(R.string.history_all))},modifier=Modifier.heightIn(min=48.dp))
            }
        }
    }
    PolishGroup{
        BoxWithConstraints(Modifier.fillMaxWidth().padding(12.dp)){
            if(maxWidth<380.dp||enlarged)Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
                if(enlarged||fraction==null)Text(percentage,style=MaterialTheme.typography.titleLarge) else ring()
                statuses()
            }else Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                if(fraction==null)Text(percentage,Modifier.weight(1f),style=MaterialTheme.typography.titleLarge) else ring();Box(Modifier.weight(1f)){statuses()}
            }
        }
    }
}

private suspend fun historyPage(model:IdentityViewModel,path:String,guardian:Boolean)=decodeData(model.schoolRequest(path)){data->
    if(!guardian)HistoryItems((data as JSONArray).historyObjects(),emptyList())
    else (data as JSONObject).let{HistoryItems(it.getJSONArray("entries").historyObjects(),it.getJSONArray("ownPreliminary").historyObjects(),it.optJSONObject("summary"))}
}

private enum class HistoryEdit{Correction,CancelDay}
private data class ReviewedHistoryEdit(val mode:HistoryEdit,val rowRevision:Int,val approvalRevision:Int,val sheetId:String,val reason:String,val status:String)
private data class StaffHistoryExitRequest(val proceed:()->Unit,val cancel:(()->Unit)?=null)

@Composable
private fun AttendanceRecordHistory(model:IdentityViewModel,id:String,classId:String?,mode:HistoryEdit?,
    setMode:(HistoryEdit?)->Unit,reportPending:(Boolean)->Unit,registerBack:((()->Unit)?)->Unit,
    registerExit:(StaffHistoryExternalExit?)->Unit,backFocus:FocusRequester,legacyReadOnly:Boolean=false){
    val actor=model.session?.actor
    val role=actor?.persona
    val path="/attendance/rows/${Uri.encode(id)}"
    val locale=java.util.Locale.forLanguageTag(if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar")
    val scope=rememberCoroutineScope()
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    var reload by remember(actor,id){mutableIntStateOf(0)}
    val version=reload+model.attendanceNetworkRevision
    var state by remember(actor,id,classId){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    var confirmedVersion by remember(actor,id,classId){mutableStateOf<Int?>(null)}
    var confirmedAt by remember(actor,id,classId){mutableStateOf<String?>(null)}
    var busy by remember(actor,id){mutableStateOf(false)}
    var historyConflict by remember(actor,id){mutableStateOf(false)}
    var blocked by remember(actor,id){mutableStateOf(false)}
    var selection by remember(actor,id){mutableStateOf("")}
    var reason by remember(actor,id){mutableStateOf("")}
    var preview by remember(actor,id){mutableStateOf<ReviewedHistoryEdit?>(null)}
    var notice by remember(actor,id){mutableStateOf<Int?>(null)}
    var discard by remember(actor,id){mutableStateOf<StaffHistoryExitRequest?>(null)}
    var restoreLauncher by remember(actor,id){mutableStateOf(false)}
    var restoreBack by remember(actor,id){mutableStateOf(false)}
    val attempts=remember(actor,id){mutableMapOf<String,Pair<String,String>>()}
    val detailTitleFocus=remember(actor,id){FocusRequester()}
    val editLauncher=remember(actor,id){FocusRequester()}
    val taskTitleFocus=remember(actor,id){FocusRequester()}
    val historyKeepFocus=remember(actor,id){FocusRequester()}
    val reviewFocus=remember(actor,id){FocusRequester()}
    val resultFocus=remember(actor,id){FocusRequester()}
    val retry={reload++;Unit}

    LaunchedEffect(actor,id,classId,version){
        if(actor==null||role!=Persona.Teacher){state=AsyncState.Forbidden();return@LaunchedEffect}
        val previous=(state as? AsyncState.WithContent)?.content
        val oldAt=confirmedAt
        if(previous!=null)state=AsyncState.Refreshing(previous,oldAt)
        try{
            val value=model.timetableObject("$path/history")
            if(model.session?.actor!=actor)return@LaunchedEffect
            val rowEntry=value.getJSONObject("row")
            if(rowEntry.optString("id")!=id||classId!=null&&value.optString("classId")!=classId)throw HttpFailure(404,null)
            confirmedVersion=version;confirmedAt=Instant.now().toString();state=AsyncState.Ready(value)
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor)return@LaunchedEffect
            confirmedVersion=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{confirmedAt=null;AsyncState.Forbidden()}
                previous!=null&&oldAt!=null->AsyncState.Stale(previous,oldAt,retry)
                !model.hasValidatedNetwork()->AsyncState.Offline(retry)
                else->AsyncState.Error(retry)
            }
        }
    }
    val current=role==Persona.Teacher&&state is AsyncState.Ready&&confirmedVersion==version&&!blocked&&!historyConflict
    val dirty=mode!=null&&(selection.isNotEmpty()||reason.isNotBlank())
    fun finish(restore:Boolean=true){
        setMode(null);selection="";reason="";preview=null;historyConflict=false
        if(restore)restoreLauncher=true
    }
    fun askExit(proceed:()->Unit,cancel:(()->Unit)?=null){
        if(busy){cancel?.invoke();return}
        if(!dirty){proceed();return}
        discard?.cancel?.invoke()
        discard=StaffHistoryExitRequest(proceed,cancel)
    }
    val headerExit by rememberUpdatedState<()->Unit>({askExit({finish()})})
    val nextExternal by rememberUpdatedState<StaffHistoryExternalExit>({proceed,cancel->askExit({finish(false);proceed()},cancel)})
    DisposableEffect(mode){
        if(mode!=null){registerBack{headerExit()};registerExit{proceed,cancel->nextExternal(proceed,cancel)}}
        onDispose{registerBack(null);registerExit(null);discard?.cancel?.invoke();discard=null}
    }
    DisposableEffect(busy){reportPending(busy);onDispose{reportPending(false)}}
    LaunchedEffect(mode,state is AsyncState.WithContent,windowFocused){if(mode!=null&&state is AsyncState.WithContent&&windowFocused){withFrameNanos{};taskTitleFocus.requestFocus()}}
    LaunchedEffect(preview,state is AsyncState.WithContent,windowFocused){if(preview!=null&&state is AsyncState.WithContent&&windowFocused){withFrameNanos{};reviewFocus.requestFocus()}}
    LaunchedEffect(notice,windowFocused){if(notice!=null&&windowFocused){withFrameNanos{};resultFocus.requestFocus()}}
    LaunchedEffect(restoreBack,windowFocused){
        if(restoreBack&&windowFocused){withFrameNanos{};if(backFocus.requestFocus())restoreBack=false}
    }
    notice?.let{Text(stringResource(it),Modifier.focusRequester(resultFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})}

    AsyncSurface(state,SkeletonShape.Detail){value->
        val row=value.getJSONObject("row")
        val cancelled=value.getBoolean("calendarCancelled")
        val edit=mode
        val canCorrect=!legacyReadOnly&&value.optBoolean("canCorrect")
        val canCancel=!legacyReadOnly&&value.optBoolean("canCancel")
        val canEdit=edit!=null&&(if(edit==HistoryEdit.Correction)canCorrect else canCancel)
        val options=historyStatuses.filterKeys{it!="cancelled"&&it!=row.optString("status")&&(!cancelled||it!="absent_unexcused")}
        fun historyReviewSnapshot():ReviewedHistoryEdit?{
            val active=edit?:return null
            if(!current||!canEdit||reason.isBlank()||active==HistoryEdit.Correction&&selection !in options)return null
            return ReviewedHistoryEdit(active,row.getInt("revision"),value.getInt("approvalRevision"),value.getString("sheetId"),
                reason.trim(),if(active==HistoryEdit.Correction)selection else "")
        }
        fun submit(review:ReviewedHistoryEdit){
            if(busy||!current||historyReviewSnapshot()!=review)return
            val submissionActor=model.session?.actor
            if(submissionActor!=actor||submissionActor==null)return
            val body=JSONObject().put("reason",review.reason)
            val endpoint=if(review.mode==HistoryEdit.Correction){
                body.put("status",review.status).put("revision",review.rowRevision);"$path/corrections"
            }else{
                body.put("approvalRevision",review.approvalRevision);"/attendance/sheets/${Uri.encode(review.sheetId)}/cancel-for-calendar"
            }
            busy=true;notice=null
            scope.launch{
                try{
                    val result=model.schoolCommand(attempts,endpoint,"POST",body)
                    if(model.session?.actor!=submissionActor)return@launch
                    check(result.optString("classId")==value.getString("classId")&&result.optString("schoolDate")==value.getString("schoolDate"))
                    if(review.mode==HistoryEdit.Correction){
                        if(result.optString("rowId")!=id||result.optString("status")!=review.status||result.optInt("revision")<=review.rowRevision)
                            error("Unexpected attendance correction receipt")
                    }else check(result.optBoolean("calendarCancelled"))
                    finish(false);notice=R.string.saved;reload++
                }catch(cancelled:CancellationException){throw cancelled}
                catch(error:Exception){
                    if(model.session?.actor!=submissionActor)return@launch
                    when{
                        error is HttpFailure&&error.status==409->{historyConflict=true;notice=R.string.conflict;reload++}
                        error is HttpFailure&&error.status in listOf(401,403,404)->{blocked=true;notice=R.string.forbidden;reload++}
                        !model.hasValidatedNetwork()->notice=R.string.offline
                        else->notice=R.string.generic_error
                    }
                    preview=null
                }finally{busy=false}
            }
        }

        PolishGroup{
            Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text(isolate(row.getString("displayName")),Modifier.focusRequester(detailTitleFocus).focusable().semantics{heading()},
                    style=MaterialTheme.typography.titleLarge)
                Text(isolate(formatSchoolDate(value.getString("schoolDate"),locale)))
                if(cancelled)Text(stringResource(R.string.history_cancelled))
                Text(stringResource(historyStatuses[row.optString("status")]?:R.string.attendance_unmarked))
            }
        }
        if(edit==null){
            PolishGroup{
                value.getJSONArray("revisions").historyObjects().forEachIndexed{index,item->
                    if(index>0)HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp))
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                        Text(stringResource(revisionLabels.getValue(item.getString("kind"))),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                        val timestamp=DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT).withLocale(locale).withZone(ZoneId.systemDefault())
                            .format(Instant.parse(item.getString("occurredAt")))
                        Text(isolate(timestamp),style=MaterialTheme.typography.bodyMedium)
                        if(!item.isNull("actorName"))Text(isolate(item.getString("actorName")))
                        historyStatuses[item.optString("priorStatus")]?.let{Text(stringResource(R.string.history_previous)+" · "+stringResource(it))}
                        Text(stringResource(historyStatuses.getValue(item.getString("status"))))
                        if(!item.isNull("reason"))Text(isolate(item.getString("reason")),style=MaterialTheme.typography.bodyLarge)
                    }
                }
            }
            if(canCorrect&&current)SchoolButton(stringResource(R.string.history_correct),{if(current){notice=null;setMode(HistoryEdit.Correction)}},
                modifier=Modifier.focusRequester(editLauncher))
            if(canCancel&&current)SchoolButton(stringResource(R.string.history_cancel_day),{if(current){notice=null;setMode(HistoryEdit.CancelDay)}},
                variant=SchoolButtonVariant.Destructive)
            LaunchedEffect(restoreLauncher,current,windowFocused){
                if(restoreLauncher&&current&&windowFocused){withFrameNanos{}
                    if(if(canCorrect)editLauncher.requestFocus() else detailTitleFocus.requestFocus())restoreLauncher=false
                }
            }
        }else{
            Text(stringResource(R.string.history_reason),Modifier.focusRequester(taskTitleFocus).focusable().semantics{heading()},
                style=MaterialTheme.typography.titleMedium)
            if(historyConflict)SchoolButton(stringResource(R.string.history_reload_record),{historyConflict=false;preview=null;notice=null},
                enabled=state is AsyncState.Ready&&confirmedVersion==version&&!busy)
            else if(!current||!canEdit)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            if(edit==HistoryEdit.Correction)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                options.forEach{(status,label)->FilterChip(selection==status,{selection=status;preview=null},
                    enabled=current&&canEdit&&!busy,label={Text(stringResource(label))})}
            }else Text(stringResource(R.string.history_cancel_explain))
            OutlinedTextField(reason,{reason=it.take(500);preview=null},Modifier.fillMaxWidth().heightIn(min=112.dp),
                enabled=!busy&&!blocked,label={Text(stringResource(R.string.history_reason))},minLines=3,shape=SchoolInputShape())
            SchoolButton(stringResource(R.string.history_preview),{if(!busy)preview=historyReviewSnapshot()},
                variant=SchoolButtonVariant.Secondary,enabled=!busy&&historyReviewSnapshot()!=null)
            preview?.let{review->
                PolishGroup{
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                        Text(stringResource(R.string.history_preview),Modifier.focusRequester(reviewFocus).focusable().semantics{heading()},
                            style=MaterialTheme.typography.titleMedium)
                        Text(isolate(review.reason))
                        historyStatuses[review.status]?.let{Text(stringResource(it))}
                        SchoolButton(stringResource(if(edit==HistoryEdit.Correction)R.string.history_confirm else R.string.history_confirm_cancel),
                            {submit(review)},variant=if(edit==HistoryEdit.Correction)SchoolButtonVariant.Primary else SchoolButtonVariant.Destructive,
                            enabled=historyReviewSnapshot()==review,busy=busy,reserveBusy=true)
                    }
                }
            }
        }
    }
    discard?.let{request->
        fun keep(){discard=null;request.cancel?.invoke();restoreBack=true}
        AlertDialog(onDismissRequest=::keep,title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={SchoolButton(stringResource(R.string.publish_discard_changes),{discard=null;request.proceed()},variant=SchoolButtonVariant.Destructive)},
            dismissButton={
                val focused=LocalWindowInfo.current.isWindowFocused
                LaunchedEffect(focused){if(focused){withFrameNanos{};historyKeepFocus.requestFocus()}}
                SchoolButton(stringResource(R.string.publish_keep_editing),::keep,modifier=Modifier.focusRequester(historyKeepFocus))
            })
    }
}
private fun JSONArray.historyObjects()=List(length(),::getJSONObject)
