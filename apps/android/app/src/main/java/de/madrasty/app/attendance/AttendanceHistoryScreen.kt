package de.madrasty.app.attendance

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolSubmit
import de.madrasty.app.ui.SkeletonShape
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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
import de.madrasty.app.school.Field
import de.madrasty.app.school.classLabel
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.Submit
import de.madrasty.app.school.records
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
import de.madrasty.app.ui.rememberAuthorizedGuardianChild
import de.madrasty.app.ui.isolate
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
@Composable
fun SupervisorAttendanceScreen(model:IdentityViewModel,initialClass:String?=null,initialDate:String?=null,close:()->Unit) {
    var day by remember(initialDate){mutableStateOf(initialDate?.takeIf(::timetableDate).orEmpty())}
    var input by remember(initialDate){mutableStateOf(initialDate?.takeIf(::timetableDate).orEmpty())}
    var selected by remember(initialClass){mutableStateOf(initialClass)}
    var retry by remember(day){mutableStateOf(0)}
    var classes by remember(day){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    val language=LocalConfiguration.current.locales[0].language
    LaunchedEffect(day,retry,model.attendanceNetworkRevision){
        classes=loadAccountSurface({retry++}){
            model.timetableObject("/attendance/classes"+if(day.isEmpty())"" else "?date=$day")
        }
    }
    val collection=(classes as? AsyncState.Ready)?.content
    val option=collection?.getJSONArray("classes")?.tableRows()?.find{it.getString("id")==selected}
    if(collection!=null&&option!=null){
        val date=collection.getString("date")
        val id=option.getString("id")
        key(id,date){
            AttendanceHistoryScreen(model,null,id,null,{_,_->},{},{selected=null},
                initialDate=date,classTitle=classLabel(option,language))
        }
        return
    }
    BackHandler(onBack=close)
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)){
        TextButton(onClick=close){Text(stringResource(R.string.back))}
        Text(stringResource(R.string.attendance_review),style=MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.attendance_approved_only))
        PolishDateField(R.string.attendance_date,input){input=it}
        TextButton(enabled=timetableDate(input)&&input!=day,onClick={day=input;selected=null}){
            Text(stringResource(R.string.attendance_day_action))
        }
        AsyncSurface(classes){data->
            Text(isolate(data.getString("date")))
            if(selected!=null)AsyncSurface<Unit>(AsyncState.Forbidden()){ }
            val options=data.getJSONArray("classes").tableRows()
            if(options.isEmpty())Text(stringResource(R.string.empty))
            else Text(stringResource(R.string.choose_class))
            options.forEach{item->
                TextButton(onClick={selected=item.getString("id")}){Text(classLabel(item,language))}
            }
        }
    }
}

internal data class CommittedAttendanceHistory(val child: String, val period: String, val filters: HistoryFilters)

@Composable
internal fun AttendanceHistoryScreen(
    model:IdentityViewModel,initialChild:String?,classId:String?,initialRow:String?,
    openExcuse:(String,String)->Unit,openThread:(String)->Unit,close:()->Unit,
    initialDate:String?=null,classTitle:String?=null,
    retainedHistory: CommittedAttendanceHistory? = null, retainHistory: ((CommittedAttendanceHistory) -> Unit)? = null,
    onMissingInitialChild: (() -> Unit)? = null,
) {
    val persona=model.session?.actor?.persona
    val canReadPrivateHistory=persona==Persona.Teacher
    var row by remember(initialRow,persona){mutableStateOf(initialRow.takeIf{canReadPrivateHistory})}
    var child by remember(initialChild){mutableStateOf(initialChild)}
    val back={if(row!=null)row=null else close()}
    BackHandler(onBack=back)
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)){
        TextButton(onClick=back){Text(stringResource(R.string.back))}
        Text(stringResource(R.string.history_title),style=MaterialTheme.typography.headlineMedium)
        classTitle?.let{Text(isolate(it),style=MaterialTheme.typography.titleMedium)}
        if(persona==Persona.Admin)Text(stringResource(R.string.attendance_approved_only))
        val entry=row
        when {
            entry!=null -> key(entry){AttendanceRecordHistory(model,entry)}
            initialChild!=null -> HistoryChildren(model,child,{child=it},onAllowed={ choices ->
                if (choices.none { it.id == initialChild }) onMissingInitialChild?.invoke()
            }){linked->
                key(linked){AttendanceHistoryList(model,linked,null,null,{date->openExcuse(linked,date)},openThread,
                    retainedHistory=retainedHistory?.takeIf{it.child==linked}, retainHistory=retainHistory)}
            }
            else -> AttendanceHistoryList(model,null,classId,if(canReadPrivateHistory)({id->row=id})else null,{},openThread,initialDate)
        }
    }
}

@Composable
private fun HistoryChildren(model:IdentityViewModel,child:String?,pick:(String)->Unit,
    onAllowed:(List<ScopeOption>)->Unit,content:@Composable (String)->Unit){
    val reportAllowed by androidx.compose.runtime.rememberUpdatedState(onAllowed)
    var retry by remember{mutableStateOf(0)}
    var values by remember(model.attendanceNetworkRevision){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading())}
    LaunchedEffect(retry,model.attendanceNetworkRevision){
        values=loadAccountSurface({retry++}){model.records("/me/children?limit=100")}
    }
    AsyncSurface(values){children->
        val choices=children.map{ScopeOption(it.getString("id"),it.getString("displayName"))}
        LaunchedEffect(choices){reportAllowed(choices)}
        val selection=rememberAuthorizedGuardianChild(choices,child)
        val active=selection.id
        if(active!=null){
            GuardianChildPicker(choices,active,stringResource(R.string.history_title),{selection.choose(it);pick(it)})
            content(active)
        }else Text(stringResource(R.string.empty))
    }
}

@Composable
private fun AttendanceHistoryList(
    model:IdentityViewModel,child:String?,classId:String?,openRow:((String)->Unit)?,openExcuse:(String)->Unit,
    openThread:(String)->Unit,initialDate:String?=null,retainedHistory:CommittedAttendanceHistory?=null,
    retainHistory:((CommittedAttendanceHistory)->Unit)?=null,
){
    val date=initialDate?.takeIf(::timetableDate).orEmpty()
    var active by remember(child,classId,date){mutableStateOf(retainedHistory?.filters ?: HistoryFilters(from=date,to=date))}
    var draft by remember(child,classId,date){mutableStateOf(active)}
    var period by remember(child,classId,date){mutableStateOf(retainedHistory?.period ?: if(child!=null&&date.isEmpty())"current_month" else "custom")}
    fun commit(filters:HistoryFilters){
        active=filters
        if(child!=null)retainHistory?.invoke(CommittedAttendanceHistory(child,period,filters))
    }
    val path=(if(child==null)"/attendance/history" else "/children/$child/attendance")+"?"+active.query(classId)+(if(child!=null&&(period=="current_month"||(period=="month"&&active.from.isEmpty()&&active.to.isEmpty())))"&period=current_month" else "")
    var retry by remember{mutableStateOf(0)}
    var state by remember(path,model.attendanceNetworkRevision){
        mutableStateOf<AsyncState<WirePage<HistoryItems>>>(AsyncState.InitialLoading())
    }
    LaunchedEffect(path,retry,model.attendanceNetworkRevision){state=loadAccountSurface({retry++}){historyPage(model,path,child!=null)}}
    if (child != null) {
        val german=LocalConfiguration.current.locales[0].language=="de"
        var menu by remember{mutableStateOf(false)}
        val modes=listOf("current_month" to if(german)"Dieser Monat" else "هذا الشهر","month" to if(german)"Monat wählen" else "اختيار شهر","all" to if(german)"Alle" else "الكل","custom" to if(german)"Benutzerdefiniert" else "فترة مخصصة")
        Box{
            TextButton(onClick={menu=true}){Text(modes.first{it.first==period}.second+" ⌄")}
            androidx.compose.material3.DropdownMenu(expanded=menu,onDismissRequest={menu=false}){
                modes.forEach{(mode,label)->androidx.compose.material3.DropdownMenuItem(text={Text(label)},onClick={period=mode;draft=HistoryFilters(status=draft.status);commit(draft);menu=false})}
            }
        }
        if(period=="month")PolishDateField(R.string.history_from,draft.from){value->
            if(timetableDate(value)){val month=java.time.YearMonth.from(java.time.LocalDate.parse(value));draft=draft.copy(from=month.atDay(1).toString(),to=month.atEndOfMonth().toString());commit(draft)}
        }
        if(period=="custom"){
            PolishDateField(R.string.history_from,draft.from){draft=draft.copy(from=it);if(draft.valid)commit(draft)}
            PolishDateField(R.string.history_to,draft.to){draft=draft.copy(to=it);if(draft.valid)commit(draft)}
        }
    } else {
        Field(R.string.history_from,draft.from){draft=draft.copy(from=it.take(10))}
        Field(R.string.history_to,draft.to){draft=draft.copy(to=it.take(10))}
    }
    if(child==null){
        FilterChip(draft.status.isEmpty(),{draft=draft.copy(status="")},label={Text(stringResource(R.string.history_all))})
        historyStatuses.forEach{(status,label)->
            FilterChip(draft.status==status,{draft=draft.copy(status=status)},label={Text(stringResource(label))})
        }
    }
    if(child==null)TextButton(enabled=draft.valid,onClick={commit(draft);retry++}){Text(stringResource(R.string.history_filter))}
    val language=LocalConfiguration.current.locales[0].language
    AsyncSurface(state,SkeletonShape.Records){page->
        if(child!=null)page.data.summary?.let{summary->FamilyAttendanceSummary(summary,active.status){status->draft=draft.copy(status=status);commit(active.copy(status=status))}}
        if(page.data.preliminary.isNotEmpty()){
            Text(stringResource(R.string.history_preliminary),style=MaterialTheme.typography.titleMedium)
            page.data.preliminary.forEach{item->
                val date=item.getString("schoolDate")
                TextButton(onClick={openExcuse(date)}){Text(isolate(formatSchoolDate(date,java.util.Locale.forLanguageTag(language))))}
            }
        }
        if(page.data.entries.isEmpty())Text(stringResource(R.string.history_no_approved))
        page.data.entries.forEachIndexed{index,value->
            val date=value.getString("schoolDate")
            val local=java.time.LocalDate.parse(date)
            val formatter=java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.MEDIUM).withLocale(java.util.Locale.forLanguageTag(language))
            if(child!=null&&page.data.entries.getOrNull(index-1)?.getString("schoolDate")?.take(7)!=date.take(7)){
                Text(local.format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",java.util.Locale.forLanguageTag(language))),style=MaterialTheme.typography.titleLarge)
            }
            HorizontalDivider()
            val title=(if(child==null)isolate(value.getString("studentName"))+" · " else "")+local.format(formatter)
            val schoolClass=isolate(value.getString("classCode"))+" · "+
                isolate(value.getString(if(language=="de")"classNameDe" else "classNameAr"))
            val status=if(value.getBoolean("cancelled"))"cancelled" else value.optString("status")
            Text(title,style=MaterialTheme.typography.titleMedium)
            if(child==null||page.data.entries.getOrNull(index-1)?.getString("classId")!=value.getString("classId"))Text(schoolClass)
            Text(stringResource(historyStatuses[status]?:R.string.attendance_unmarked))
            if(child!=null&&status=="absent_unexcused"){
                StartConversation(model,"office","student_affairs","attendance",value.getString("id"),R.string.conversation_attendance,openThread)
            }
            openRow?.let{open->TextButton(onClick={open(value.getString("id"))}){Text(stringResource(R.string.history_detail))}}
        }
        page.nextCursor?.let{cursor->
            Submit(true,R.string.staff_more,success=null){
                try{
                    val more=historyPage(model,"$path&cursor=${Uri.encode(cursor)}",child!=null)
                    if((state as? AsyncState.Ready)?.content==page){
                        state=AsyncState.Ready(WirePage(HistoryItems(page.data.entries+more.data.entries,page.data.preliminary,page.data.summary),more.nextCursor))
                    }
                }catch(error:HttpFailure){
                    if(error.status in listOf(401,403,404))state=AsyncState.Forbidden()
                    throw error
                }
            }
        }
    }
}

@Composable
private fun FamilyAttendanceSummary(summary:JSONObject,selected:String,change:(String)->Unit){
    val keys=listOf("present","late","absent_excused","absent_unexcused")
    val counts=keys.map{summary.optInt(it)}
    val total=counts.sum()
    val colors=listOf(Color(0xFF25834A),Color(0xFFB7791F),Color(0xFF3475BB),Color(0xFFB84646))
    val neutral=MaterialTheme.colorScheme.surfaceVariant
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
        Box(Modifier.size(100.dp),contentAlignment=Alignment.Center){
            Canvas(Modifier.size(96.dp)){
                if(total==0)drawArc(neutral,0f,360f,false,style=Stroke(9.dp.toPx()))
                else {var start=-90f;counts.forEachIndexed{index,count->
                    val sweep=360f*count/total
                    if(sweep>0)drawArc(colors[index],start,sweep,false,style=Stroke(9.dp.toPx()))
                    start+=sweep
                }}
            }
            Column(horizontalAlignment=Alignment.CenterHorizontally){
                Text(if(total>0)java.text.NumberFormat.getPercentInstance().format((counts[0]+counts[1]).toDouble()/total) else "–",style=MaterialTheme.typography.titleLarge)
                Text(if(LocalConfiguration.current.locales[0].language=="de")"Anwesenheit" else "الحضور",style=MaterialTheme.typography.labelSmall)
            }
        }
        Column(Modifier.weight(1f)){
            keys.forEachIndexed{index,status->
                TextButton(onClick={change(if(selected==status)"" else status)}){
                    Text("●",color=colors[index]);Text("  "+stringResource(historyStatuses.getValue(status))+" · "+counts[index]+if(selected==status)" ✓" else "")
                }
            }
            TextButton(onClick={change("")}){Text(stringResource(R.string.history_all)+if(selected.isEmpty())" ✓" else "")}
        }
    }
    if(total==0)Text(stringResource(R.string.history_no_approved))
}

private suspend fun historyPage(model:IdentityViewModel,path:String,guardian:Boolean)=decodeData(model.schoolRequest(path)){data->
    if(!guardian)HistoryItems((data as JSONArray).historyObjects(),emptyList())
    else (data as JSONObject).let{HistoryItems(it.getJSONArray("entries").historyObjects(),it.getJSONArray("ownPreliminary").historyObjects(),it.optJSONObject("summary"))}
}

private enum class HistoryEdit{Correction,CancelDay}
private data class ReviewedHistoryEdit(val body:JSONObject,val label:Int,val endpoint:String)

@Composable
private fun AttendanceRecordHistory(model:IdentityViewModel,id:String){
    val path="/attendance/rows/$id"
    var reload by remember{mutableStateOf(0)}
    var state by remember(model.attendanceNetworkRevision){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    LaunchedEffect(reload,model.attendanceNetworkRevision){state=loadAccountSurface({reload++}){model.timetableObject("$path/history")}}
    AsyncSurface(state,SkeletonShape.Detail){value->
        val row=value.getJSONObject("row")
        Text(isolate(row.getString("displayName")),style=MaterialTheme.typography.titleLarge)
        Text(isolate(value.getString("schoolDate")))
        val cancelled=value.getBoolean("calendarCancelled")
        if(cancelled)Text(stringResource(R.string.history_cancelled))
        Text(stringResource(historyStatuses[row.optString("status")]?:R.string.attendance_unmarked))
        value.getJSONArray("revisions").historyObjects().forEach{item->
            HorizontalDivider()
            Text(stringResource(revisionLabels.getValue(item.getString("kind"))),style=MaterialTheme.typography.titleMedium)
            Text(isolate(item.getString("occurredAt")))
            if(!item.isNull("actorName"))Text(isolate(item.getString("actorName")))
            val previous=historyStatuses[item.optString("priorStatus")]
            if(previous!=null)Text(stringResource(R.string.history_previous)+" · "+stringResource(previous))
            Text(stringResource(historyStatuses.getValue(item.getString("status"))))
            if(!item.isNull("reason"))Text(isolate(item.getString("reason")))
        }
        if(value.getBoolean("canCorrect")||value.getBoolean("canCancel")){
            HistoryCorrectionEditor(model,path,value,row,cancelled){reload++}
        }
    }
}

@Composable
private fun HistoryCorrectionEditor(model:IdentityViewModel,path:String,value:JSONObject,row:JSONObject,cancelled:Boolean,changed:()->Unit){
    var mode by remember{mutableStateOf<HistoryEdit?>(null)}
    var selection by remember{mutableStateOf("")}
    var reason by remember{mutableStateOf("")}
    var preview by remember{mutableStateOf<ReviewedHistoryEdit?>(null)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    fun start(edit:HistoryEdit){mode=edit;selection="";reason="";preview=null}
    if(value.getBoolean("canCorrect"))TextButton(onClick={start(HistoryEdit.Correction)}){Text(stringResource(R.string.history_correct))}
    if(value.getBoolean("canCancel"))TextButton(onClick={start(HistoryEdit.CancelDay)}){Text(stringResource(R.string.history_cancel_day))}
    val active=mode?:return
    ActiveTask()
    if(active==HistoryEdit.Correction){
        historyStatuses.filterKeys{it!="cancelled"&&it!=row.optString("status")&&(!cancelled||it!="absent_unexcused")}.forEach{(status,label)->
            FilterChip(selection==status,onClick={selection=status;preview=null},label={Text(stringResource(label))})
        }
    }else Text(stringResource(R.string.history_cancel_explain))
    Field(R.string.history_reason,reason){reason=it.take(500);preview=null}
    TextButton(enabled=reason.isNotBlank()&&(active==HistoryEdit.CancelDay||selection.isNotEmpty()),onClick={
        val body=JSONObject().put("reason",reason.trim())
        preview=if(active==HistoryEdit.Correction)ReviewedHistoryEdit(
            body.put("status",selection).put("revision",row.getInt("revision")),R.string.history_confirm,"$path/corrections",
        )else ReviewedHistoryEdit(body.put("approvalRevision",value.getInt("approvalRevision")),R.string.history_confirm_cancel,
            "/attendance/sheets/${value.getString("sheetId")}/cancel-for-calendar")
    }){Text(stringResource(R.string.history_preview))}
    preview?.let{review->
        Text(isolate(review.body.getString("reason")))
        historyStatuses[review.body.optString("status")]?.let{Text(stringResource(it))}
        SchoolSubmit(true,review.label){
            try{
                model.schoolCommand(attempts,review.endpoint,"POST",review.body)
                mode=null;reason="";selection="";preview=null
                changed()
            }catch(error:HttpFailure){
                if(error.status in listOf(401,403,404,409)){preview=null;changed()}
                throw error
            }
        }
    }
}
private fun JSONArray.historyObjects()=List(length(),::getJSONObject)
