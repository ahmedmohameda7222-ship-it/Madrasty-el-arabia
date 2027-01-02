package de.madrasty.app.school

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.formatSchoolDate
import de.madrasty.app.ui.SchoolSubmit
import de.madrasty.app.ui.ActiveTask
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.util.Locale
import java.util.UUID
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import org.json.JSONArray
import org.json.JSONObject

private data class Draft(val classId: String, val title: String, val data: JSONObject, val key: UUID = UUID.randomUUID())
private val fields = mapOf(
    "assignmentId" to R.string.timetable_assignment, "subjectId" to R.string.curriculum_subject,
    "staffId" to R.string.staff_role_teacher, "classId" to R.string.choose_class,
    "roomId" to R.string.timetable_room, "weekday" to R.string.timetable_weekday,
    "start" to R.string.timetable_start, "end" to R.string.timetable_end,
    "from" to R.string.timetable_from, "untilExclusive" to R.string.timetable_until,
)
private val messages = mapOf("unavailable" to R.string.timetable_unavailable, "interval" to R.string.timetable_interval,
    "clash" to R.string.timetable_clash)


internal typealias TimetableTaskExit=(proceed:()->Unit,cancel:()->Unit)->Unit
private enum class TimetableOperation{Save,Room,Cancel}
private data class TimetableDiscard(val proceed:()->Unit,val cancel:()->Unit,val origin:FocusRequester)
private data class PendingTimetableSave(val path:String,val method:String,val input:JSONObject,val key:String,
    val year:String,val classId:String,val starts:String,val count:Int,val scope:String,val date:String?,val canonical:JSONObject?)
private val draftSlotFields=listOf("assignmentId","subjectId","roomId","weekday","start","end","from","untilExclusive")

private fun verifyBuildReview(result:JSONObject,requested:List<Draft>){
    val entries=result.getJSONArray("entries").tableRows()
    check(result.getInt("yearRevision")>0&&requested.size in 1..60&&entries.size==requested.size)
    entries.zip(requested).forEach{(row,draft)->
        val issues=row.getJSONArray("issues").tableRows()
        check(issues.all{it.getString("field") in fields&&it.getString("kind") in messages})
        val slot=row.optJSONObject("slot")
        if(slot!=null){
            check(draftSlotFields.all{slot.get(it)==draft.data.get(it)})
            check(slot.getInt("assignmentRevision")>0&&slot.getInt("roomRevision")>0)
        }else check(issues.isNotEmpty())
    }
    check(result.getBoolean("canSave")==entries.all{it.getJSONArray("issues").length()==0})
}

private fun verifyBuildReceipt(receipt:JSONObject,expected:Int){
    val raw=receipt.getJSONArray("ids")
    val ids=List(raw.length()){raw.getString(it).lowercase(Locale.ROOT)}
    check(expected in 1..60&&ids.size==expected&&ids.distinct().size==expected&&ids.all(::timetableId))
}
private fun timetableId(value:String)=runCatching{UUID.fromString(value).toString().equals(value,true)}.getOrDefault(false)


private fun verifyOccurrenceReceipt(receipt:JSONObject,before:JSONObject,date:String,scope:String,canonical:JSONObject?,canceling:Boolean){
    val id=receipt.getString("id")
    val originalId=before.getString("id")
    val oldRevision=before.getInt("revision")
    val futureRevision=receipt.getInt("revision")
    val originalFrom=before.getString("from")
    val originalUntil=before.getString("untilExclusive")
    val from=receipt.getString("from")
    val until=receipt.getString("untilExclusive")
    val canceled=receipt.getBoolean("canceled")
    val sameBounds=originalFrom==from&&originalUntil==until
    check(scope in setOf("single","future")&&timetableDate(date)&&timetableDate(from)&&timetableDate(until)&&from<until)
    check(timetableId(id)&&receipt.getString("classId")==before.getString("classId")&&
        receipt.getString("yearId")==before.getString("yearId")&&receipt.getInt("weekday")==before.getInt("weekday")&&
        date>=originalFrom&&date<originalUntil)
    when{
        scope=="single"->check(id==originalId&&sameBounds&&!canceled&&futureRevision in oldRevision..oldRevision+1)
        canceling->check(id==originalId&&futureRevision==oldRevision+1&&
            (canceled&&sameBounds||!canceled&&from==originalFrom&&until==date))
        id==originalId->check(futureRevision==oldRevision&&sameBounds&&!canceled&&canonical!=null&&
            draftSlotFields.filterNot{it=="from"||it=="untilExclusive"}.all{receipt.get(it)==canonical.get(it)})
        else->{
            check(futureRevision==1&&!canceled&&canonical!=null&&from==date&&until==originalUntil&&until==canonical.getString("untilExclusive"))
            check(draftSlotFields.all{receipt.get(it)==canonical.get(it)})
        }
    }
}

@Composable
internal fun TimetableEditor(
    model: IdentityViewModel,
    language: String,
    record: JSONObject?,
    occurrenceDate: String?,
    initialClass: String?,
    initialYear: String?,
    pickClass: (String) -> Unit,
    saved: (String?) -> Unit,
    close: () -> Unit,
    registerExit:(TimetableTaskExit?)->Unit={},
    buildSaved:((String,String,String)->Unit)?=null,
    writable:Boolean=true,occurrenceSaved:((String)->Unit)?=null,reloadLatest:()->Unit={},refreshSource:()->Unit={},detailGeneration:Int=0,
) {
    val initial=remember(record?.optString("id"),occurrenceDate){record}
    val building=initial==null
    val datedEditor=initial!=null&&occurrenceDate!=null
    val scopedEditor=building||datedEditor
    val revisionCurrent=initial==null||record?.getInt("revision")==initial.getInt("revision")
    val canOperateNow by rememberUpdatedState(writable&&revisionCurrent)
    val actor=model.session?.actor
    val coroutine=rememberCoroutineScope()
    var operation by remember{mutableStateOf<TimetableOperation?>(null)}
    var operationStatus by remember{mutableStateOf<Int?>(null)}
    var roomDraftDirty by remember{mutableStateOf(false)}
    var discard by remember{mutableStateOf<TimetableDiscard?>(null)}
    var restoreDiscardFocus by remember{mutableStateOf<FocusRequester?>(null)}
    val closeFocus=remember{FocusRequester()}
    val roomsFocus=remember{FocusRequester()}
    val saveFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    var pendingSave by remember{mutableStateOf<PendingTimetableSave?>(null)}
    val editable=operation==null&&writable&&revisionCurrent&&pendingSave==null
    ActiveTask(preventBack=operation!=null)
    val attempts = remember { mutableMapOf<String, Pair<String, String>>() }
    var yearId by remember { mutableStateOf(initial?.getString("yearId") ?: initialYear.orEmpty()) }
    var classId by remember { mutableStateOf(initial?.getString("classId") ?: initialClass.orEmpty()) }
    var subjectId by remember { mutableStateOf(initial?.optString("subjectId").orEmpty()) }
    var assignmentId by remember { mutableStateOf(initial?.getString("assignmentId").orEmpty()) }
    var roomId by remember { mutableStateOf(initial?.getString("roomId").orEmpty()) }
    var weekdays by remember { mutableStateOf(setOf(initial?.getInt("weekday") ?: 1)) }
    var scope by remember { mutableStateOf("single") }
    var startText by remember { mutableStateOf(initial?.getInt("start")?.let(::formatMinutes).orEmpty()) }
    var endText by remember { mutableStateOf(initial?.getInt("end")?.let(::formatMinutes).orEmpty()) }
    var from by remember { mutableStateOf(initial?.getString("from").orEmpty()) }
    var until by remember { mutableStateOf(initial?.getString("untilExclusive").orEmpty()) }
    var review by remember { mutableStateOf<JSONObject?>(null) }
    var roomsOpen by remember { mutableStateOf(false) }
    var roomVersion by remember { mutableStateOf(0) }
    var cancel by remember { mutableStateOf(false) }
    val suffix = if (language == "de") "De" else "Ar"
    val generation=model.attendanceNetworkRevision+roomVersion+detailGeneration
    val currentGeneration by rememberUpdatedState(generation)
    val todayRead=timetablePickerRead(model,classId.takeIf(String::isNotEmpty)?.let{"/school/timetable?view=today&classId=${Uri.encode(it)}"},generation,fetch=model::timetableObject)
    val schoolToday=(todayRead.value as? AsyncState.Ready)?.content?.optString("date")?.takeIf{todayRead.current&&timetableDate(it)}
    val buildRooms=timetablePickerRead(model,"/school/rooms".takeIf{scopedEditor},generation,fetch=model::records)
    val buildSubjects=timetablePickerRead(model,"/school/subjects".takeIf{scopedEditor},generation,fetch=model::records)
    val buildYears=timetablePickerRead(model,"/school/years".takeIf{scopedEditor},generation,fetch=model::records)
    val rooms=if(scopedEditor)buildRooms.value else scheduleRead("/school/rooms",roomVersion,model::records)
    val subjects=if(scopedEditor)buildSubjects.value else scheduleRead("/school/subjects",0,model::records)
    val years=if(scopedEditor)buildYears.value else scheduleRead("/school/years",0,model::records)
    val selectedYear = yearId.ifEmpty {
        (years as? AsyncState.Ready)?.content?.firstOrNull { it.getString("state") != "closed" }?.getString("id").orEmpty()
    }
    val classPath=selectedYear.takeIf(String::isNotEmpty)?.let{"/school/classes?yearId=${Uri.encode(it)}&limit=100"}
    val assignmentPath=classId.takeIf(String::isNotEmpty)?.let{"/school/classes/${Uri.encode(it)}/assignments"}
    val buildClasses=timetablePickerRead(model,classPath.takeIf{scopedEditor},generation){path->
        model.records(path).also{rows->if(rows.any{it.getString("yearId")!=selectedYear})throw HttpFailure(404,null)}
    }
    val buildTerms=timetablePickerRead(model,assignmentPath.takeIf{scopedEditor},generation,fetch=model::records)
    val classes=if(scopedEditor)buildClasses.value else scheduleRead(classPath,0,model::records)
    val terms=if(scopedEditor)buildTerms.value else scheduleRead(assignmentPath,0,model::records)
    val officialYear=!scopedEditor||(buildYears.current&&(years as? AsyncState.Ready)?.content?.any{
        it.getString("id")==selectedYear&&it.getString("state")!="closed"
    }==true)
    val officialClass=!scopedEditor||(officialYear&&buildClasses.current&&(classes as? AsyncState.Ready)?.content?.any{
        it.getString("id")==classId
    }==true)
    val officialSubject=!scopedEditor||(buildSubjects.current&&(subjects as? AsyncState.Ready)?.content?.any{it.getString("id")==subjectId}==true)
    val currentBuildOptions=!scopedEditor||(officialClass&&officialSubject&&buildTerms.current&&buildRooms.current)
    val candidates=(terms as? AsyncState.Ready)?.content?.filter {
        !it.getBoolean("revoked") && it.getString("classId")==classId && (it.getString("kind") != "subject" ||
            it.optString("subjectId") == subjectId&&!it.isNull("offeringId"))
    }?.orEmpty()
    val term = candidates.find { it.getString("id") == assignmentId }

    fun buildDirty()=building&&(pendingSave!=null||roomDraftDirty||yearId!=initialYear.orEmpty()||classId!=initialClass.orEmpty()||
        subjectId.isNotEmpty()||assignmentId.isNotEmpty()||roomId.isNotEmpty()||weekdays!=setOf(1)||
        startText.isNotEmpty()||endText.isNotEmpty()||from.isNotEmpty()||until.isNotEmpty())
    fun occurrenceDraftDirty()=initial!=null&&(pendingSave!=null||roomDraftDirty||
        subjectId!=initial.optString("subjectId")||assignmentId!=initial.getString("assignmentId")||roomId!=initial.getString("roomId")||
        startText!=formatMinutes(initial.getInt("start"))||endText!=formatMinutes(initial.getInt("end")))
    fun editorDirty()=occurrenceDraftDirty()||datedEditor&&scope!="single"
    fun requestDiscard(dirty:Boolean,proceed:()->Unit,cancel:()->Unit={},origin:FocusRequester=closeFocus){
        if(operation!=null||discard!=null||pendingSave!=null){cancel();return}
        if(dirty)discard=TimetableDiscard(proceed,cancel,origin) else proceed()
    }
    fun requestClose(){
        if(building)requestDiscard(buildDirty(),close,origin=closeFocus)
        else if(datedEditor)requestDiscard(editorDirty(),close,origin=closeFocus)
        else close()
    }
    val currentExit by rememberUpdatedState<TimetableTaskExit>{proceed,cancel->requestDiscard(buildDirty()||editorDirty(),proceed,cancel)}
    DisposableEffect(scopedEditor){
        if(scopedEditor)registerExit{proceed,cancel->currentExit(proceed,cancel)}
        onDispose{if(scopedEditor){registerExit(null);discard?.cancel?.invoke()}}
    }
    if(scopedEditor)BackHandler(onBack=::requestClose)
    fun operate(next:TimetableOperation,action:suspend ()->Unit){
        if(operation!=null)return
        if(discard!=null||actor?.persona!=Persona.Admin||!scopedEditor||(!canOperateNow&&pendingSave==null)||pendingSave!=null&&next!=TimetableOperation.Save)return
        operation=next
        operationStatus=null
        coroutine.launch{
            try{if(model.session?.actor==actor){action();if(next==TimetableOperation.Room)operationStatus=R.string.saved}}
            catch(error:CancellationException){throw error}
            catch(error:HttpFailure){
                operationStatus=when(error.status){
                    409->{pendingSave=null;roomVersion++;if(datedEditor)refreshSource();R.string.conflict}
                    401,403,404->{pendingSave=null;roomVersion++;if(datedEditor)refreshSource();R.string.forbidden}
                    else->{if(error.status<500&&error.status!=408&&error.status!=429)pendingSave=null;if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline}
                }
            }
            catch(_:Exception){operationStatus=if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline}
            finally{operation=null}
        }
    }

    LaunchedEffect(restoreDiscardFocus,windowFocused){
        val target=restoreDiscardFocus
        if(target!=null&&windowFocused){
            withFrameNanos{}
            if(!runCatching{target.requestFocus()}.getOrDefault(false))closeFocus.requestFocus()
            restoreDiscardFocus=null
        }
    }
    discard?.let{request->
        val safeFocus=remember{FocusRequester()}
        fun keep(){discard=null;request.cancel();restoreDiscardFocus=request.origin}
        AlertDialog(onDismissRequest=::keep,properties=DialogProperties(dismissOnClickOutside=false),shape=RoundedCornerShape(28.dp),
            title={Text(stringResource(R.string.publish_unsaved_changes))},confirmButton={
                val dialogFocused=LocalWindowInfo.current.isWindowFocused
                FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    SchoolButton(stringResource(R.string.publish_keep_editing),::keep,modifier=Modifier.focusRequester(safeFocus))
                    SchoolButton(stringResource(R.string.publish_discard_changes),{discard=null;request.proceed()},variant=SchoolButtonVariant.Destructive)
                }
                LaunchedEffect(dialogFocused){if(dialogFocused){withFrameNanos{};safeFocus.requestFocus()}}
            })
    }

    val selectedYearRecord=(years as? AsyncState.Ready)?.content?.find{it.getString("id")==selectedYear}
    LaunchedEffect(assignmentId,schoolToday,selectedYearRecord?.optString("endsExclusive")){
        if(building&&term!=null&&schoolToday!=null&&selectedYearRecord!=null&&from.isBlank()&&until.isBlank()){
            val begins=maxOf(schoolToday,term.getString("from"),selectedYearRecord.getString("startsOn"))
            val ends=minOf(term.getString("untilExclusive"),selectedYearRecord.getString("endsExclusive"))
            if(begins<ends){from=begins;until=ends}
        }
    }
    HorizontalDivider()
    Text(stringResource(if (building) R.string.timetable_build else R.string.timetable_edit),
        Modifier.semantics{heading()},style = MaterialTheme.typography.titleLarge)
    TextButton(onClick=::requestClose,enabled=operation==null&&pendingSave==null,modifier=Modifier.heightIn(min=48.dp).focusRequester(closeFocus)) { Text(stringResource(R.string.close)) }
    if(datedEditor&&!revisionCurrent){
        Text(stringResource(R.string.conflict),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        if(writable)SchoolButton(stringResource(R.string.retry),{requestDiscard(editorDirty(),reloadLatest)})
    }else if(datedEditor&&!writable)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    TextButton(enabled=(editable||roomsOpen)&&operation==null,modifier=Modifier.focusRequester(roomsFocus),onClick={
        if(!scopedEditor)roomsOpen=!roomsOpen
        else if(!roomsOpen)roomsOpen=true
        else requestDiscard(roomDraftDirty,{roomsOpen=false;roomDraftDirty=false},origin=roomsFocus)
    }) { Text(stringResource(R.string.timetable_rooms)) }
    if (roomsOpen) AsyncSurface(rooms,SkeletonShape.Detail) { records ->
        RoomsEditor(model,attempts,records,language,
            current=!scopedEditor||buildRooms.current,editable=editable,editableNow={operation==null&&canOperateNow},roomPending=operation==TimetableOperation.Room,
            operate=if(scopedEditor)({action->operate(TimetableOperation.Room,action)}) else null,
            markDirty={roomDraftDirty=it},discardRoom={dirty,origin,proceed->requestDiscard(dirty,proceed,origin=origin)}) { room ->
            roomId = room.getString("id")
            roomVersion++
            review = null;roomDraftDirty=false
        }
    }
    Text(stringResource(R.string.choose_year))
    AsyncSurface(years) { rows ->
        rows.forEach { row ->
            val id = row.getString("id")
            key(id){
                val yearFocus=remember{FocusRequester()}
                FilterChip(selectedYear == id,enabled = building&&editable&&buildYears.current&&row.getString("state")!="closed",
                    modifier=Modifier.heightIn(min=48.dp).focusRequester(yearFocus),onClick = {
                    if(selectedYear!=id&&operation==null)requestDiscard(assignmentId.isNotEmpty(),
                        {yearId=id;classId="";subjectId="";assignmentId="";from="";until="";review=null},origin=yearFocus)
                },label = {
                    val locale=Locale.forLanguageTag(language)
                    Text(isolate(formatSchoolDate(row.getString("startsOn"),locale))+" – "+isolate(formatSchoolDate(row.getString("endsExclusive"),locale)))
                })
            }
        }
    }
    if (selectedYear.isNotEmpty()) {
        Text(stringResource(R.string.choose_class))
        AsyncSurface(classes) { rows ->
            rows.forEach { row ->
                val id = row.getString("id")
                FilterChip(id == classId,enabled = building&&editable&&officialYear&&buildClasses.current,onClick = {
                    if (classId != id&&operation==null) { classId = id;subjectId=""; assignmentId = "";from="";until=""; review = null }
                },label = { Text(classLabel(row,language)) })
            }
        }
    }
    Text(if (language=="de") "Fach" else "المادة")
    AsyncSurface(subjects) { rows ->
        rows.forEach { item ->
            val id=item.getString("id")
            FilterChip(id==subjectId,enabled=editable&&(!scopedEditor||buildSubjects.current),onClick={
                if(subjectId!=id&&operation==null){
                    subjectId=id;assignmentId="";from="";until="";review=null
                }
            },label={Text(isolate(item.getString("name$suffix")))})
        }
    }
    if (classId.isNotEmpty()) {
        Text(stringResource(R.string.timetable_assignment))
        AsyncSurface(terms) { rows ->
            val options=rows.filter { !it.getBoolean("revoked") && it.getString("classId")==classId &&
                (it.getString("kind")!="subject"||it.optString("subjectId")==subjectId&&!it.isNull("offeringId")) }

            if (options.isEmpty()) Text(if(language=="de") "Zuerst Lehrkräfte zuordnen." else "اربط المدرسين بالفصل أولًا.")
            options.forEach { row ->
                val id = row.getString("id")
                FilterChip(id == assignmentId,enabled=editable&&(!scopedEditor||officialClass&&officialSubject&&buildTerms.current),onClick = {
                    if(operation==null&&assignmentId!=id){
                        assignmentId = id
                        if(building){from="";until=""}
                        review = null
                    }
                },label = { Text(isolate(row.getString("staffName"))+" · "+when(row.getString("kind")){
                    "subject"->if(language=="de")"Fach" else "مادة"
                    "primary"->if(language=="de")"Klassenleitung" else "مسؤول الفصل"
                    else->if(language=="de")"Unterstützung" else "دعم"
                }+" · "+isolate(row.getString("from")+" – "+row.getString("untilExclusive"))) })
            }
        }
    }
    Text(stringResource(R.string.timetable_room))
    AsyncSurface(rooms) { rows ->
        rows.forEach { row ->
            val id = row.getString("id")
            FilterChip(id == roomId,enabled=editable&&(!scopedEditor||buildRooms.current),onClick = {
                if(operation==null&&roomId!=id){roomId=id;review=null}
            },label = {
                Text("${isolate(row.getString("code"))} · ${isolate(row.getString("name$suffix"))}")
            })
        }
    }
    Text(stringResource(R.string.timetable_weekday))
    if(initial != null && occurrenceDate != null){
        Text(isolate(formatSchoolDate(occurrenceDate,Locale.forLanguageTag(language)))+" · "+timetableDay(initial.getInt("weekday"),language))
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
            for(option in listOf("single","future"))key(option){
                val scopeFocus=remember{FocusRequester()}
                FilterChip(scope==option,enabled=editable,modifier=Modifier.heightIn(min=48.dp).focusRequester(scopeFocus),
                    onClick={if(scope!=option)requestDiscard(false,{scope=option;review=null},origin=scopeFocus)},
                    label={Text(if(option=="single"){
                        if(language=="de")"Nur diesen Termin" else "هذه الحصة بس"
                    }else if(language=="de")"Alle künftigen Termine dieses Wochentags" else "نفس اليوم في كل الأسابيع الجاية")})
            }
        }
    } else {
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
            for(day in 1..7) FilterChip(day in weekdays,enabled=editable,modifier=Modifier.heightIn(min=48.dp),onClick={
                if(operation==null){weekdays=if(day in weekdays)weekdays-day else weekdays+day;review=null}
            },label={Text(timetableDay(day,language))})
        }
    }
    val start=parseTime(startText)
    val end=parseTime(endText)
    val intervalError=stringResource(R.string.timetable_interval)
    val startError=intervalError.takeIf{scopedEditor&&startText.length==5&&start !in 0..1439}
    val endError=intervalError.takeIf{scopedEditor&&endText.length==5&&(end !in 1..1440||start>=end)}
    Field(R.string.timetable_start,startText,editable=editable,errorMessage=startError){if(operation==null){startText=it.take(5);review=null}}
    Field(R.string.timetable_end,endText,editable=editable,errorMessage=endError){if(operation==null){endText=it.take(5);review=null}}
    if(building){
        val fromError=intervalError.takeIf{from.length==10&&!timetableDate(from)}
        val untilError=intervalError.takeIf{until.length==10&&(!timetableDate(until)||timetableDate(from)&&from>=until)}
        Field(R.string.timetable_from,from,editable=editable,errorMessage=fromError){if(operation==null){from=it.take(10);review=null}}
        Field(R.string.timetable_until,until,editable=editable,errorMessage=untilError){if(operation==null){until=it.take(10);review=null}}
    }
    val room = (rooms as? AsyncState.Ready)?.content?.find { it.getString("id") == roomId }
    val validForm=(!building||schoolToday!=null&&from>=schoolToday&&from<until)&&start<end&&editable&&currentBuildOptions&&!roomDraftDirty&&
        term!=null&&room!=null&&subjectId.isNotEmpty()&&weekdays.isNotEmpty()&&start in 0..1439&&end in 1..1440&&
        timetableDate(from)&&timetableDate(until)
    suspend fun commitPending(pending:PendingTimetableSave){
        check(model.session?.actor==actor)
        val receipt=decodeData(model.schoolRequest(pending.path,pending.input,pending.method,pending.key)){it as JSONObject}.data
        if(building)verifyBuildReceipt(receipt,pending.count)
        else if(initial!=null&&pending.date!=null)verifyOccurrenceReceipt(receipt,initial,pending.date,pending.scope,pending.canonical,false)
        if(model.session?.actor==actor){
            pendingSave=null
            if(building)buildSaved?.invoke(pending.year,pending.classId,pending.starts)?:saved(pending.starts)
            else occurrenceSaved?.invoke(receipt.getString("id"))?:saved(null)
        }
    }
    if(building)Text(if(language=="de")"Wöchentlich an den gewählten Tagen." else "يتكرر أسبوعيًا في الأيام المحددة.")
    if(pendingSave==null)SchoolButton(if(language=="de")"Speichern" else "حفظ",enabled=validForm&&pendingSave==null,
        variant=SchoolButtonVariant.Primary,modifier=Modifier.focusRequester(saveFocus),busy=operation==TimetableOperation.Save,reserveBusy=true,onClick={
        if(validForm&&operation==null&&term!=null&&room!=null){
            val checkedScope=scope
            val checkedGeneration=generation
            val selectedClass=classId
            val checkedYear=selectedYear
            val options=weekdays.sorted().map{day->
                val rangeStart=occurrenceDate?:from
                val rangeEnd=if(initial!=null&&occurrenceDate!=null){
                    if(checkedScope=="single")java.time.LocalDate.parse(occurrenceDate).plusDays(1).toString() else initial.getString("untilExclusive")
                }else until
                Draft(selectedClass,"",JSONObject().put("assignmentId",assignmentId).put("subjectId",subjectId)
                    .put("roomId",roomId).put("weekday",day).put("start",start).put("end",end)
                    .put("from",rangeStart).put("untilExclusive",rangeEnd))
            }
            operate(TimetableOperation.Save){
                review=null
                val request=JSONObject().put("yearId",checkedYear).put("slots",JSONArray(options.map(Draft::data)))
                if(initial!=null)request.put("editingId",initial.getString("id"))
                val result=decodeData(model.schoolRequest("/school/timetable/preview",request,"POST")){it as JSONObject}.data
                verifyBuildReview(result,options)
                review=result
                if(result.getBoolean("canSave")){
                    check(model.session?.actor==actor&&canOperateNow&&currentGeneration==checkedGeneration)
                    val checked=result.getJSONArray("entries").tableRows().map{it.getJSONObject("slot")}
                    val input=JSONObject().put("yearRevision",result.getInt("yearRevision"))
                    val path=if(initial==null)"/school/timetable" else "/school/timetable/${Uri.encode(initial.getString("id"))}"
                    if(initial==null)input.put("yearId",checkedYear).put("slots",JSONArray(checked))
                    else input.put("revision",initial.getInt("revision")).put("slot",checked.single()).apply{
                        if(occurrenceDate!=null)put("date",occurrenceDate).put("scope",checkedScope)
                    }
                    val pending=PendingTimetableSave(path,if(initial==null)"POST" else "PATCH",input,UUID.randomUUID().toString(),
                        checkedYear,selectedClass,checked.first().getString("from"),checked.size,checkedScope,occurrenceDate,checked.singleOrNull())
                    pendingSave=pending
                    commitPending(pending)
                }
            }
        }
    })
    pendingSave?.let{pending->
        if(operation==null){
            Text(if(language=="de")"Speicherung nicht bestätigt. Denselben Vorgang erneut versuchen." else "لم يتأكد الحفظ. أعد المحاولة لنفس التعديل.")
            SchoolButton(stringResource(R.string.retry),{operate(TimetableOperation.Save){commitPending(pending)}},variant=SchoolButtonVariant.Primary)
        }
    }
    review?.takeIf{!it.getBoolean("canSave")}?.getJSONArray("entries")?.tableRows()?.forEachIndexed{index,entry->
        entry.getJSONArray("issues").tableRows().forEach{issue->
            val field=fields.getValue(issue.getString("field"))
            val message=messages.getValue(issue.getString("kind"))
            Text(timetableDay(weekdays.sorted()[index],language)+" · "+stringResource(field)+" · "+stringResource(message))
        }
    }
    operationStatus?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    if(initial!=null&&occurrenceDate!=null&&!initial.getBoolean("canceled")){
        val cancelFocus=remember{FocusRequester()}
        SchoolButton(stringResource(R.string.timetable_cancel),enabled=editable,variant=SchoolButtonVariant.Destructive,
            modifier=Modifier.focusRequester(cancelFocus),busy=operation==TimetableOperation.Cancel,reserveBusy=true,onClick={if(operation==null)cancel=true})
        if(cancel){
            val safeFocus=remember{FocusRequester()}
            val selectedScope=scope
            fun keepCancellation(){cancel=false;restoreDiscardFocus=cancelFocus}
            AlertDialog(onDismissRequest=::keepCancellation,properties=DialogProperties(dismissOnClickOutside=false),
                shape=RoundedCornerShape(28.dp),title={Text(stringResource(R.string.timetable_confirm_cancel))},
                text={Text(isolate(formatSchoolDate(occurrenceDate,Locale.forLanguageTag(language)))+" · "+
                    if(selectedScope=="single"){if(language=="de")"Nur diesen Termin" else "هذه الحصة بس"}
                    else if(language=="de")"Alle künftigen Termine dieses Wochentags" else "نفس اليوم في كل الأسابيع الجاية")},
                confirmButton={
                    val dialogFocused=LocalWindowInfo.current.isWindowFocused
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                        SchoolButton(stringResource(R.string.publish_keep_editing),::keepCancellation,modifier=Modifier.focusRequester(safeFocus))
                        SchoolButton(stringResource(R.string.timetable_cancel),enabled=editable,variant=SchoolButtonVariant.Destructive,onClick={
                            if(editable&&operation==null&&scope==selectedScope){
                                cancel=false
                                requestDiscard(occurrenceDraftDirty(),{
                                    operate(TimetableOperation.Cancel){
                                        val input=JSONObject().put("revision",initial.getInt("revision")).put("cancel",true)
                                            .put("date",occurrenceDate).put("scope",selectedScope)
                                        val receipt=model.schoolCommand(attempts,"/school/timetable/${Uri.encode(initial.getString("id"))}","PATCH",input){
                                            verifyOccurrenceReceipt(it,initial,occurrenceDate,selectedScope,null,true)
                                        }
                                        if(model.session?.actor==actor)occurrenceSaved?.invoke(receipt.getString("id"))?:saved(null)
                                    }
                                },origin=cancelFocus)
                            }
                        })
                    }
                    LaunchedEffect(dialogFocused){if(dialogFocused){withFrameNanos{};safeFocus.requestFocus()}}
                })
        }
    }
}

@Composable
private fun RoomsEditor(model:IdentityViewModel,attempts:SchoolCommandAttempts,records:List<JSONObject>,language:String,
    current:Boolean,editable:Boolean,editableNow:()->Boolean,roomPending:Boolean,operate:((suspend ()->Unit)->Unit)?,
    markDirty:(Boolean)->Unit,discardRoom:(Boolean,FocusRequester,()->Unit)->Unit,saved:(JSONObject)->Unit){
    val building=operate!=null
    var selected by remember{mutableStateOf("")}
    var verifiedRoom by remember{mutableStateOf<JSONObject?>(null)}
    var roomEpoch by remember{mutableStateOf(0)}
    val suffix=if(language=="de")"De" else "Ar"
    val offered=records.find{it.getString("id")==selected}
    val existing=offered?:verifiedRoom?.takeIf{it.getString("id")==selected}
    key(selected,if(building)roomEpoch else existing?.optInt("revision")){
        val baseline=remember{existing}
        val revision=baseline?.getInt("revision")
        val originalCode=baseline?.getString("code").orEmpty()
        val originalAr=baseline?.getString("nameAr").orEmpty()
        val originalDe=baseline?.getString("nameDe").orEmpty()
        var code by remember{mutableStateOf(originalCode)}
        var ar by remember{mutableStateOf(originalAr)}
        var de by remember{mutableStateOf(originalDe)}
        fun dirty()=code!=originalCode||ar!=originalAr||de!=originalDe
        val revisionAlreadyChanged=selected.isNotBlank()&&offered?.getInt("revision")!=revision
        fun choose(id:String,origin:FocusRequester){
            if(!current||!editableNow()||id==selected&&!revisionAlreadyChanged)return
            if(building)discardRoom(dirty(),origin,{markDirty(false);selected=id;roomEpoch++}) else selected=id
        }
        val newRoomFocus=remember{FocusRequester()}
        FilterChip(selected.isBlank(),enabled=current&&editable,modifier=Modifier.heightIn(min=48.dp).focusRequester(newRoomFocus),
            onClick={choose("",newRoomFocus)},label={Text(stringResource(R.string.timetable_new_room))})
        records.forEach{row->
            val id=row.getString("id")
            key(id){
                val roomFocus=remember{FocusRequester()}
                FilterChip(id==selected,enabled=current&&editable,modifier=Modifier.heightIn(min=48.dp).focusRequester(roomFocus),onClick={choose(id,roomFocus)},label={
                    Text("${isolate(row.getString("code"))} · ${isolate(row.getString("name$suffix"))}")
                })
            }
        }
        val canEditFields=editable&&(!building||current)
        Field(R.string.timetable_room_code,code,canEditFields){if(editableNow()){code=it.take(24);if(building)markDirty(dirty())}}
        Field(R.string.school_name_ar,ar,canEditFields){if(editableNow()){ar=it.take(120);if(building)markDirty(dirty())}}
        Field(R.string.school_name_de,de,canEditFields){if(editableNow()){de=it.take(120);if(building)markDirty(dirty())}}
        val matching=selected.isBlank()||offered!=null&&offered.getInt("revision")==revision
        val valid=current&&editable&&matching&&Regex("[A-Za-z0-9][A-Za-z0-9_-]{0,23}").matches(code.trim())&&ar.isNotBlank()&&de.isNotBlank()
        suspend fun write(){
            val body=JSONObject().put("code",code.trim()).put("nameAr",ar.trim()).put("nameDe",de.trim())
            if(revision!=null)body.put("revision",revision)
            val path=if(selected.isEmpty())"/school/rooms" else "/school/rooms/${Uri.encode(selected)}"
            val method=if(selected.isEmpty())"POST" else "PATCH"
            val room=model.schoolCommand(attempts,path,method,body){value->
                if(building){
                    val id=value.getString("id")
                    check(timetableId(id)&&(selected.isEmpty()||id==selected)&&value.getInt("revision")==((revision?:0)+1))
                    check(value.getString("code")==body.getString("code").uppercase(Locale.ROOT)&&
                        value.getString("nameAr")==body.getString("nameAr")&&value.getString("nameDe")==body.getString("nameDe"))
                }
            }
            verifiedRoom=room
            selected=room.getString("id")
            roomEpoch++
            if(building)markDirty(false)
            saved(room)
        }
        if(building){
            if(current&&!matching)Text(stringResource(R.string.conflict),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            SchoolButton(stringResource(R.string.timetable_save_room),enabled=valid,busy=roomPending,reserveBusy=true,
                variant=SchoolButtonVariant.Primary,onClick={if(valid)operate?.invoke{write()}})
        }else SchoolSubmit(valid,R.string.timetable_save_room){write()}
    }
}


private fun parseTime(text: String): Int {
    if (text == "24:00") return 1440
    val match = Regex("([01][0-9]|2[0-3]):([0-5][0-9])").matchEntire(text) ?: return -1
    return match.groupValues[1].toInt() * 60 + match.groupValues[2].toInt()
}
