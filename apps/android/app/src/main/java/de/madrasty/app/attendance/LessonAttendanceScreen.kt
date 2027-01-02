package de.madrasty.app.attendance

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.academics.reportDate
import de.madrasty.app.documents.ScopedAttachmentDownload
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.studentReference
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableObject
import de.madrasty.app.school.timetableDate
import de.madrasty.app.ui.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

internal val lessonIdPattern=Regex("^[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$")
internal val lessonMarkStates=listOf("present","late","absent_unexcused","absent_excused")
private val countStates=listOf("unmarked")+lessonMarkStates
internal fun JSONObject.lessonString(key:String):String?=optString(key).takeIf{it.isNotBlank()&&it!="null"}
internal fun lessonRows(value:JSONObject,key:String)=value.getJSONArray(key).tableRows()
private fun lessonUuid(value:String)=value.also{check(lessonIdPattern.matches(it))}
private fun lessonDate(value:String)=value.also{check(timetableDate(it))}
private fun lessonTime(minutes:Int)=(minutes/60).toString().padStart(2,'0')+":"+(minutes%60).toString().padStart(2,'0')
internal fun lessonText(de:Boolean,a:String,b:String)=if(de)a else b
internal fun lessonLabel(value:JSONObject,de:Boolean)=value.getString(if(de)"subjectNameDe" else "subjectNameAr")
internal fun lessonDetails(value:JSONObject)=listOf(lessonTime(value.getInt("start"))+" – "+lessonTime(value.getInt("end")),
    value.getString("classCode"),value.getString("teacherName"),value.getString("roomCode")).filter{it.isNotBlank()}.joinToString(" · ")
internal fun lessonMark(status:String?,de:Boolean)=when(status){
    "present"->lessonText(de,"Anwesend","حاضر")
    "late"->lessonText(de,"Verspätet","متأخر")
    "absent_unexcused"->lessonText(de,"Unentschuldigt","غائب دون عذر")
    "absent_excused"->lessonText(de,"Entschuldigt","غائب بعذر")
    else->lessonText(de,"Nicht erfasst","لم يُسجَّل")
}
// Use the app's approved theme pairs in both light and dark. Text always accompanies color.
@Composable internal fun lessonStatusColor(status:String?):Color {
    val dark=MaterialTheme.colorScheme.surface.luminance()<0.5f
    return when(status){
        "present"->if(dark)Color(0xFFA3E5B8) else Color(0xFF176B42)
        "late","pending"->if(dark)Color(0xFFFFD58A) else Color(0xFF805500)
        "absent_unexcused"->if(dark)Color(0xFFFFB4AB) else Color(0xFFA4262C)
        "absent_excused"->if(dark)Color(0xFFB5D6FF) else Color(0xFF1458A0)
        else->MaterialTheme.colorScheme.onSurfaceVariant
    }
}
private fun lessonRowEditable(row:JSONObject)=!row.getBoolean("locked")&&row.isNull("confirmedArrivalAt")
private fun lessonArrivalEligible(row:JSONObject)=row.getBoolean("locked")&&row.lessonString("status")=="absent_excused"&&row.isNull("confirmedArrivalAt")
private fun lessonState(state:String,de:Boolean)=when(state){
    "approved"->lessonText(de,"Bestätigt","معتمد")
    "open"->lessonText(de,"Offen","مفتوح")
    "cancelled"->lessonText(de,"Ausgefallen","ملغى")
    else->lessonText(de,"Nicht erfasst","لم يُسجَّل")
}
internal fun validateLessonAttendance(value:JSONObject,day:String?=null,slot:String?=null):JSONObject=value.also{
    val date=lessonDate(it.getString("schoolDate"));val id=lessonUuid(it.getString("slotId"))
    check(day==null||day==date);check(slot==null||slot==id)
    lessonUuid(it.getString("classId"));lessonUuid(it.getString("subjectId"))
    check(it.getString("state") in setOf("unstarted","open","approved","cancelled"))
    check(it.getInt("start") in 0..1439&&it.getInt("end") in 1..1440&&it.getInt("start")<it.getInt("end"))
    it.getBoolean("teaching");it.getBoolean("canMark");it.getBoolean("canApprove");it.getBoolean("canCorrect")
    if(it.getString("state")=="approved")check(!it.getBoolean("canMark")&&!it.getBoolean("canApprove"))
    if(it.getString("state")=="cancelled")check(!it.getBoolean("canMark")&&!it.getBoolean("canApprove")&&!it.getBoolean("canCorrect"))
    it.lessonString("sheetId")?.let(::lessonUuid)
    it.optJSONObject("counts")?.let{counts->countStates.forEach{field->check(counts.getInt(field)>=0)}}
}
internal fun validateNativeLessonDay(value:JSONObject,requested:String?=null):JSONObject=value.also{
    val schoolDay=lessonDate(it.getString("schoolDate"));it.getBoolean("active")
    it.lessonString("cutoverDate")?.let(::lessonDate)
    check(requested==null||requested==schoolDay)
    val ids=mutableSetOf<String>()
    lessonRows(it,"lessons").forEach{row->validateLessonAttendance(row,schoolDay);check(ids.add(row.getString("slotId")))}
}
private fun validateLessonSheet(value:JSONObject,slot:String,day:String):JSONObject=value.also{
    val lesson=validateLessonAttendance(it.getJSONObject("lesson"),day,slot)
    val ids=mutableSetOf<String>();val students=mutableSetOf<String>()
    lessonRows(it,"rows").forEach{row->
        check(ids.add(lessonUuid(row.getString("id")))&&students.add(lessonUuid(row.getString("studentId"))))
        check(row.getInt("revision")>=0);row.getBoolean("locked");check(row.has("confirmedArrivalAt"))
        check(row.isNull("status")||row.getString("status") in lessonMarkStates)
    }
    if(lesson.getString("state")=="approved")check(!it.isNull("approvedAt"))
}
@Composable internal fun lessonLanguage()=LocalConfiguration.current.locales[0].language=="de"
@Composable internal fun lessonResumeRevision(actor:Any?):Int{
    var revision by remember(actor){mutableIntStateOf(0)}
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)revision++}
        lifecycle.addObserver(observer);onDispose{lifecycle.removeObserver(observer)}
    }
    return revision
}
@Composable
internal fun LessonGate(model:IdentityViewModel,path:String,validate:(JSONObject)->JSONObject,legacy:@Composable ()->Unit,
    content:@Composable (JSONObject,Boolean)->Unit){
    val actor=model.session?.actor?:return
    val revision=lessonResumeRevision(actor)+model.attendanceNetworkRevision
    val gate=scheduleRead(path,revision,{validate(model.timetableObject(it))},retainConfirmed=true,retainedScope=actor)
    val confirmed=(gate as? AsyncState.Ready)?.content
    val existing=(gate as? AsyncState.WithContent)?.content
    when {
        existing!=null&&!existing.getBoolean("active")->legacy()
        existing!=null&&existing.getBoolean("active")->content(existing,confirmed!=null)
        else->AsyncSurface(gate,SkeletonShape.Records){}
    }
}
@Composable
internal fun TeacherLessonAttendanceEntry(model:IdentityViewModel,initialClass:String?,initialDate:String?,initialSlot:String?,
    openLegacy:()->Unit,historySelected:Boolean=false,selectHistory:(Boolean)->Unit={},openHistoryLesson:(String,String)->Unit={_,_->},
    openRecovery:()->Unit={},legacy:@Composable ((Boolean)->Unit)->Unit){
    val actor=model.session?.actor?:return
    if(actor.persona!=Persona.Teacher)return
    val de=lessonLanguage()
    var locked by remember(actor){mutableStateOf(false)}
    var recovery by remember(actor){mutableStateOf(false)}
    val revision=lessonResumeRevision(actor)+model.attendanceNetworkRevision
    LaunchedEffect(actor,revision,historySelected,locked){
        val records=model.listAttendanceDrafts()
        if(model.session?.actor==actor)recovery=records.any{(slot,record)->slot.startsWith("sheet/")&&
            ((record.optJSONObject("drafts")?.length()?:0)>0||record.optBoolean("sync")||record.has("inFlight"))}
    }
    Column(Modifier.fillMaxSize()){
        Row(Modifier.fillMaxWidth().padding(horizontal=16.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
            FilterChip(!historySelected,enabled=!locked,onClick={selectHistory(false)},label={Text(lessonText(de,"Heute","اليوم"))},modifier=Modifier.weight(1f).heightIn(min=48.dp))
            FilterChip(historySelected,enabled=!locked,onClick={selectHistory(true)},label={Text(lessonText(de,"Verlauf","السجل"))},modifier=Modifier.weight(1f).heightIn(min=48.dp).testTag("teacher-attendance-history-filter"))
        }
        if(recovery)TextButton(enabled=!locked,onClick=openRecovery,modifier=Modifier.padding(horizontal=16.dp)){
            Text(lessonText(de,"Nicht übermittelte Anwesenheit wiederherstellen","استعادة الحضور غير المرسل"))
        }
        Box(Modifier.weight(1f)){
            if(historySelected)TeacherLessonHistory(model,openHistoryLesson,openLegacy)
            else LessonGate(model,"/attendance/lesson-day"+initialDate?.let{"?date="+Uri.encode(it)}.orEmpty(),
                {validateNativeLessonDay(it,initialDate)},{legacy{locked=it}}){initial,ready->
                TeacherLessonAttendance(model,initial,initialClass,initialSlot,ready,openLegacy,onLocked={locked=it})
            }
        }
    }
}
/** Exact occurrence detail opened from Unterricht. Same gate and roster
 * implementation as Attendance, without resetting the caller or selecting another lesson. */
@Composable
internal fun TeacherLessonAttendanceDetail(model:IdentityViewModel,slot:String,day:String,close:()->Unit,history:Boolean=false){
    val actor=model.session?.actor
    var dirty by remember(actor,slot,day){mutableStateOf(false)}
    var pending by remember(actor,slot,day){mutableStateOf(false)}
    var changed by remember(actor,slot,day){mutableIntStateOf(0)}
    val requestExit=de.madrasty.app.academics.examTaskExit(dirty,pending,{})
    val leave={requestExit(close)}
    BackHandler(onBack=leave)
    ActiveTask(preventBack=pending)
    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        PolishDetailHeader(R.string.unterricht_attendance,leave,backEnabled=!pending)
        if(actor?.persona!=Persona.Teacher||!lessonIdPattern.matches(slot)||!timetableDate(day)){
            AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        }else{
            val version=changed+lessonResumeRevision(actor)+model.attendanceNetworkRevision
            val path=if(history)"/attendance/lessons/"+Uri.encode(slot)+"/days/"+Uri.encode(day) else "/attendance/lesson-day?date="+Uri.encode(day)
            val read=scheduleRead(path,version,{url->if(history)validateLessonSheet(model.timetableObject(url),slot,day)else validateNativeLessonDay(model.timetableObject(url),day)},retainConfirmed=true,retainedScope=actor)
            AsyncSurface(read,SkeletonShape.Records){catalog->
                val lesson=if(history)catalog.getJSONObject("lesson").takeIf{it.getString("state")=="approved"}else catalog.takeIf{it.getBoolean("active")}?.let{lessonRows(it,"lessons")}.orEmpty().singleOrNull{
                    it.getString("slotId")==slot&&it.getBoolean("teaching")&&it.getString("state")!="cancelled"
                }
                if(lesson==null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
                else TeacherLessonSheet(model,lesson,day,read is AsyncState.Ready,version,
                    onDirty={dirty=it},onBusy={pending=it},onChanged={changed++})
            }
        }
    }
}
@Composable
internal fun SupervisorLessonAttendanceEntry(model:IdentityViewModel,initialDate:String?,close:()->Unit,openLegacy:(String)->Unit,classId:String?=null,
    legacy:@Composable ()->Unit){
    LessonGate(model,"/attendance/lesson-day"+initialDate?.let{"?date="+Uri.encode(it)}.orEmpty(),
        {validateNativeLessonDay(it,initialDate)},legacy){initial,ready->LessonReviewScreen(model,initial,ready,close,openLegacy,classId)}
}
@Composable
private fun TeacherLessonAttendance(model:IdentityViewModel,initial:JSONObject,initialClass:String?,initialSlot:String?,gateReady:Boolean,openLegacy:()->Unit,onLocked:(Boolean)->Unit={}){
    val actor=model.session?.actor?:return
    val de=lessonLanguage()
    var day by remember(actor,initial.getString("schoolDate")){mutableStateOf(initial.getString("schoolDate"))}
    var slot by remember(actor,initialClass,initialSlot){mutableStateOf(initialSlot)}
    var refresh by remember(actor){mutableIntStateOf(0)}
    var writeBusy by remember(actor){mutableStateOf(false)}
    var dirty by remember(actor){mutableStateOf(false)}
    var discard by remember(actor){mutableStateOf<(() ->Unit)?>(null)}
    val revision=refresh+lessonResumeRevision(actor)+model.attendanceNetworkRevision
    val catalog=scheduleRead("/attendance/lesson-day?date="+Uri.encode(day),revision,{validateNativeLessonDay(model.timetableObject(it),day)},retainConfirmed=true,retainedScope=actor)
    val known=(catalog as? AsyncState.WithContent)?.content
    val rows=known?.let{lessonRows(it,"lessons")}.orEmpty()
    val current=gateReady&&catalog is AsyncState.Ready&&catalog.content.getBoolean("active")
    val selected=rows.find{it.getString("slotId")==slot}
    if(dirty||writeBusy)ActiveTask(preventBack=true)
    LaunchedEffect(dirty,writeBusy){onLocked(dirty||writeBusy)}
    DisposableEffect(actor){onDispose{onLocked(false)}}
    fun change(action:()->Unit){if(!writeBusy){if(dirty)discard=action else action()}}
    LaunchedEffect(current,rows,slot,initialClass){
        if(current&&slot==null&&initialClass!=null&&!dirty&&rows.count{it.getString("classId")==initialClass}==1)
            slot=rows.first{it.getString("classId")==initialClass}.getString("slotId")
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Text(lessonText(de,"Anwesenheit","الحضور"),Modifier.semantics{heading()},style=MaterialTheme.typography.headlineSmall)
        Text(isolate(reportDate(day,if(de)"de" else "ar")))
        if(!gateReady)Text(lessonText(de,"Nicht bestätigt. Nur-Leseansicht.","غير مؤكد. للقراءة فقط."))
        AsyncSurface(catalog,SkeletonShape.Records){
            Text(lessonText(de,"Unterrichtsstunde auswählen","اختر الحصة"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            val eligible=rows.filter{it.getBoolean("teaching")&&it.getString("state")!="cancelled"}
            if(eligible.isEmpty()&&current)Text(lessonText(de,"Keine Unterrichtsstunden.","لا توجد حصص."))
            eligible.forEach{lesson->key(lesson.getString("slotId")){
                val id=lesson.getString("slotId")
                FilterChip(selected=slot==id,enabled=current&&!writeBusy,onClick={if(slot!=id)change{slot=id}},
                    label={Column{Text(isolate(lessonLabel(lesson,de)));Text(isolate(lessonDetails(lesson)),style=MaterialTheme.typography.bodySmall)}})
            }}
        }
        if(slot!=null&&selected==null&&current)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        if(selected!=null&&known?.getBoolean("active")==true)key(actor,slot,day){
            TeacherLessonSheet(model,selected,day,current,revision,onDirty={dirty=it},onBusy={writeBusy=it},onChanged={refresh++})
        }
    }
    discard?.let{action->AlertDialog(onDismissRequest={discard=null},title={Text(lessonText(de,"Änderungen verwerfen?","تجاهل التغييرات؟"))},
        confirmButton={TextButton(onClick={dirty=false;discard=null;action()}){Text(lessonText(de,"Verwerfen","تجاهل"))}},
        dismissButton={TextButton(onClick={discard=null}){Text(lessonText(de,"Abbrechen","إلغاء"))}})}
}
private fun selectionJson(rows:List<JSONObject>)=JSONArray().apply{rows.forEach{put(JSONObject().put("rowId",it.getString("id")).put("revision",it.getInt("revision")))}}
@Composable
private fun TeacherLessonSheet(model:IdentityViewModel,lesson:JSONObject,day:String,scopeReady:Boolean,revision:Int,
    onDirty:(Boolean)->Unit,onBusy:(Boolean)->Unit,onChanged:()->Unit){
    val actor=model.session?.actor?:return
    val slot=lesson.getString("slotId");val de=lessonLanguage();val scope=rememberCoroutineScope()
    val path="/attendance/lessons/"+Uri.encode(slot)+"/days/"+Uri.encode(day)
    val attempts=remember(actor,slot,day){mutableMapOf<String,Pair<String,String>>()}
    var draft by remember(actor,slot,day){mutableStateOf<Map<String,String>>(emptyMap())}
    var baseline by remember(actor,slot,day){mutableStateOf<Map<String,Int>>(emptyMap())}
    var confirmedDraft by remember(actor,slot,day){mutableStateOf<Map<String,Pair<Int,String>>>(emptyMap())}
    var busy by remember(actor,slot,day){mutableStateOf(false)}
    var error by remember(actor,slot,day){mutableStateOf<String?>(null)}
    var confirm by remember(actor,slot,day){mutableStateOf(false)}
    var arrival by remember(actor,slot,day){mutableStateOf<Pair<JSONObject,String>?>(null)}
    var correction by remember(actor,slot,day){mutableStateOf<JSONObject?>(null)}
    var correctionMark by remember(actor,slot,day){mutableStateOf("present")}
    var correctionReason by remember(actor,slot,day){mutableStateOf("")}
    var privateDetail by remember(actor,slot,day){mutableStateOf<String?>(null)}
    var waitingFor by remember(actor,slot,day){mutableStateOf<JSONObject?>(null)}
    val read=scheduleRead(path,revision,{validateLessonSheet(model.timetableObject(it),slot,day)},retainConfirmed=true,retainedScope=actor)
    val sheet=(read as? AsyncState.WithContent)?.content
    val live=(read as? AsyncState.Ready)?.content
    LaunchedEffect(live){
        if(live!=null&&live!==waitingFor){
            waitingFor=null
            if(confirmedDraft.isNotEmpty()){
                val exactRows=lessonRows(live,"rows")
                val settled=confirmedDraft.keys
                if(confirmedDraft.any{(id,receipt)->exactRows.none{it.getString("id")==id&&it.getInt("revision")>=receipt.first&&it.lessonString("status")==receipt.second}})
                    error=lessonText(de,"Die Liste wurde geändert. Bitte erneut prüfen.","تغيرت القائمة. أعد التحقق.")
                draft=draft.filterKeys{it !in settled};baseline=baseline.filterKeys{it !in settled};confirmedDraft=emptyMap()
            }
        }
    }
    val ready=scopeReady&&!busy&&live!=null&&waitingFor==null
    val shown=sheet?.getJSONObject("lesson")
    val sheetId=shown?.lessonString("sheetId")
    val rows=sheet?.let{lessonRows(it,"rows")}.orEmpty()
    val showMarkable=shown!=null&&shown.getString("state")=="open"&&shown.getBoolean("canMark")
    val markable=ready&&showMarkable
    val approval=ready&&shown!=null&&shown.getString("state")=="open"&&shown.getBoolean("canApprove")
    val correctable=ready&&shown!=null&&shown.getString("state")=="approved"&&shown.getBoolean("canCorrect")
    val conflict=draft.any{(id,_)->id !in confirmedDraft&&rows.none{it.getString("id")==id&&it.getInt("revision")==baseline[id]&&lessonRowEditable(it)}}
    LaunchedEffect(draft.isNotEmpty(),busy){onDirty(draft.isNotEmpty());onBusy(busy)}
    LaunchedEffect(scopeReady){if(!scopeReady)privateDetail=null}
    DisposableEffect(actor,slot,day){onDispose{onDirty(false);onBusy(false)}}
    fun execute(block:suspend ()->Unit){
        if(!ready||busy)return
        busy=true;error=null;waitingFor=live
        scope.launch{
            try{block();if(model.session?.actor==actor)onChanged()}
            catch(c:CancellationException){throw c}
            catch(_:Exception){if(model.session?.actor==actor){error=lessonText(de,"Nicht bestätigt. Bitte erneut prüfen.","لم يتم التأكيد. أعد التحقق.");onChanged()}}
            finally{busy=false}
        }
    }
    AsyncSurface(read,SkeletonShape.Roster){value->
        val exact=value.getJSONObject("lesson")
        Text(isolate(lessonLabel(exact,de)),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
        Text(isolate(exact.getString(if(de)"classNameDe" else "classNameAr"))+" · "+isolate(exact.getString("schoolDate")),style=MaterialTheme.typography.titleMedium)
        Text(isolate(lessonDetails(exact)))
        Text(lessonState(exact.getString("state"),de),style=MaterialTheme.typography.bodyMedium)
        if(exact.getString("state")=="unstarted"&&exact.getBoolean("canMark"))
            Button(enabled=ready,onClick={execute{model.schoolCommand(attempts,path+"/open","POST",JSONObject()){validateLessonSheet(it,slot,day)}}}){
                Text(lessonText(de,"Anwesenheit öffnen","فتح الحضور"))
            }
        if(sheetId!=null&&exact.getString("state") in listOf("open","approved")){
            val counts=rows.groupingBy{row->(if(conflict)row.lessonString("status") else draft[row.getString("id")]?:row.lessonString("status"))?:"unmarked"}.eachCount()
            PolishGroup{Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    countStates.forEach{mark->Text(lessonMark(mark.takeUnless{it=="unmarked"},de)+": "+java.text.NumberFormat.getIntegerInstance(java.util.Locale.forLanguageTag(if(de)"de"else"ar")).format(counts[mark]?:0),style=MaterialTheme.typography.bodyMedium,color=lessonStatusColor(mark))}
                }
                if(draft.isNotEmpty())Text(if(confirmedDraft.isNotEmpty())lessonText(de,"Liste wird aktualisiert","جارٍ تحديث القائمة") else lessonText(de,"Noch nicht gespeichert","لم يتم الحفظ بعد"),style=MaterialTheme.typography.bodySmall)
            }}
            if(showMarkable)TextButton(enabled=markable&&draft.isEmpty()&&rows.any{lessonRowEditable(it)&&it.isNull("status")},onClick={execute{
                val candidates=rows.filter{lessonRowEditable(it)&&it.isNull("status")}
                val response=model.schoolCommand(attempts,"/attendance/lesson-sheets/"+sheetId+"/mark-present","POST",JSONObject().put("rows",selectionJson(candidates)))
                if(lessonRows(response,"conflicts").isNotEmpty()||lessonRows(response,"skippedLocked").isNotEmpty())error=lessonText(de,"Einige Einträge wurden nicht geändert.","بعض السجلات لم تتغير.")
            }}){Text(lessonText(de,"Alle anwesend (nur nicht erfasste)","الكل حاضر (غير المسجلين فقط)"))}
            PolishGroup{Column(Modifier.padding(horizontal=12.dp)){
            rows.forEachIndexed{index,row->key(row.getString("id")){
                if(index>0)HorizontalDivider()
                val id=row.getString("id");val locked=row.getBoolean("locked");val status=draft[id]?:row.lessonString("status")
                Column(Modifier.fillMaxWidth().testTag("teacher-lesson-pupil-"+row.getString("studentId")).padding(vertical=10.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(isolate(row.getString("displayName")),style=MaterialTheme.typography.titleMedium)
                    Text(isolate(row.studentReference()),style=MaterialTheme.typography.labelSmall)
                    Text(lessonMark(status,de),style=MaterialTheme.typography.bodyMedium,color=lessonStatusColor(status))
                    if(!row.isNull("confirmedArrivalAt"))Text(lessonText(de,"Ankunft bestätigt","تم تأكيد الوصول"),style=MaterialTheme.typography.bodySmall)
                    if(showMarkable&&lessonRowEditable(row))FlowRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        lessonMarkStates.forEach{candidate->FilterChip(selected=status==candidate,enabled=markable&&!busy,onClick={
                            if(candidate==row.lessonString("status")){draft=draft-id;baseline=baseline-id}
                            else{draft=draft+(id to candidate);baseline=baseline+(id to row.getInt("revision"))}
                        },label={Text(lessonMark(candidate,de))},modifier=Modifier.heightIn(min=48.dp))}
                    }else if(showMarkable&&locked){
                        Text(lessonText(de,"Entschuldigung geschützt","العذر محمي"))
                        if(lessonArrivalEligible(row))FlowRow{
                            listOf("present","late").forEach{candidate->TextButton(enabled=markable&&!busy&&draft.isEmpty(),onClick={arrival=row to candidate}){Text(lessonMark(candidate,de))}}
                        }
                    }
                    if(correctable)TextButton(onClick={correction=row;correctionMark=row.lessonString("status")?:"present";correctionReason=""}){Text(lessonText(de,"Korrigieren","تصحيح"))}
                    if(locked&&ready)TextButton(onClick={privateDetail=if(privateDetail==id)null else id}){Text(lessonText(de,"Entschuldigung ansehen","عرض العذر"))}
                    if(privateDetail==id&&ready){
                        val detail=scheduleRead("/attendance/lesson-rows/"+id+"?detail=private",revision,{url->model.timetableObject(url).also{
                            check(it.getJSONObject("row").getString("id")==id);validateLessonAttendance(it.getJSONObject("lesson"),day,slot)
                        }})
                        AsyncSurface(detail,SkeletonShape.Detail){data->
                            data.lessonString("excuseReason")?.let{Text(isolate(it))}
                            data.lessonString("excuseNote")?.let{Text(isolate(it))}
                            data.optJSONObject("excuseDocument")?.let{ScopedAttachmentDownload(model,if(de)"de"else"ar","lesson-attendance",id,null,it,ready)}
                        }
                    }
                }
            }}
            }}
            if(draft.isNotEmpty()){
                if(conflict)Text(lessonText(de,"Die Liste wurde geändert. Verwerfen und erneut erfassen.","تم تغيير القائمة. تجاهل التغييرات وأعد التسجيل."))
                Button(enabled=markable&&!conflict,onClick={execute{
                    val edits=JSONArray()
                    draft.forEach{(id,status)->edits.put(JSONObject().put("rowId",id).put("revision",baseline.getValue(id)).put("status",status))}
                    val response=model.schoolCommand(attempts,"/attendance/lesson-sheets/"+sheetId+"/rows","PATCH",JSONObject().put("edits",edits))
                    val applied=lessonRows(response,"applied")
                    check(applied.map{it.getString("id")}.distinct().size==applied.size)
                    check(applied.all{row->val id=row.getString("id");id in draft&&row.getInt("revision")>baseline.getValue(id)&&row.lessonString("status")==draft.getValue(id)})
                    confirmedDraft=applied.associate{row->row.getString("id") to (row.getInt("revision") to row.getString("status"))}
                    // Keep the accepted selection visible until the authoritative GET reconciles it.
                    if(lessonRows(response,"conflicts").isNotEmpty()||lessonRows(response,"skippedLocked").isNotEmpty())error=lessonText(de,"Einige Einträge müssen geprüft werden.","بعض السجلات تحتاج إلى مراجعة.")
                }}){Text(lessonText(de,"Änderungen speichern","حفظ التغييرات"))}
                TextButton(enabled=!busy&&confirmedDraft.isEmpty(),onClick={draft=emptyMap();baseline=emptyMap()}){Text(lessonText(de,"Verwerfen","تجاهل"))}
            }
            if(exact.getString("state")=="open"&&exact.getBoolean("canApprove"))
                Button(enabled=approval&&rows.all{!it.isNull("status")}&&draft.isEmpty(),onClick={confirm=true}){Text(lessonText(de,"Anwesenheit bestätigen","اعتماد الحضور"))}
        }
    }
    error?.let{Text(it,Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
    if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
    if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text(lessonText(de,"Diese Unterrichtsstunde bestätigen?","اعتماد حضور هذه الحصة؟"))},
        confirmButton={TextButton(enabled=approval&&draft.isEmpty()&&rows.all{!it.isNull("status")},onClick={confirm=false;execute{
            model.schoolCommand(attempts,"/attendance/lesson-sheets/"+sheetId+"/approve","POST",JSONObject().put("approvalRevision",live!!.getInt("approvalRevision")).put("expectedRows",selectionJson(rows))){check(validateLessonSheet(it,slot,day).getJSONObject("lesson").getString("state")=="approved")}
        }}){Text(lessonText(de,"Bestätigen","تأكيد"))}},dismissButton={TextButton(onClick={confirm=false}){Text(lessonText(de,"Abbrechen","إلغاء"))}})
    arrival?.let{(row,status)->AlertDialog(onDismissRequest={arrival=null},title={Text(lessonText(de,"Tatsächliche Ankunft bestätigen?","تأكيد الحضور الفعلي؟"))},
        confirmButton={TextButton(enabled=markable&&draft.isEmpty()&&rows.any{it.getString("id")==row.getString("id")&&it.getInt("revision")==row.getInt("revision")&&lessonArrivalEligible(it)},onClick={arrival=null;execute{
            model.schoolCommand(attempts,"/attendance/lesson-rows/"+row.getString("id")+"/arrival","POST",JSONObject().put("revision",row.getInt("revision")).put("status",status).put("confirm",true)){
                check(it.getJSONObject("row").getString("id")==row.getString("id"));validateLessonAttendance(it.getJSONObject("lesson"),day,slot)
            }
        }}){Text(lessonText(de,"Bestätigen","تأكيد"))}},dismissButton={TextButton(onClick={arrival=null}){Text(lessonText(de,"Abbrechen","إلغاء"))}})}
    correction?.let{row->AlertDialog(onDismissRequest={correction=null},title={Text(lessonText(de,"Bestätigten Eintrag korrigieren","تصحيح سجل معتمد"))},text={Column{
        FlowRow{lessonMarkStates.forEach{mark->FilterChip(correctionMark==mark,onClick={correctionMark=mark},label={Text(lessonMark(mark,de))})}}
        OutlinedTextField(correctionReason,{if(it.length<=500)correctionReason=it},label={Text(lessonText(de,"Grund","السبب"))})
    }},confirmButton={TextButton(enabled=correctable&&correctionReason.isNotBlank(),onClick={correction=null;execute{
        model.schoolCommand(attempts,"/attendance/lesson-rows/"+row.getString("id")+"/correct","POST",JSONObject().put("revision",row.getInt("revision")).put("status",correctionMark).put("reason",correctionReason.trim())){
            check(it.getJSONObject("row").getString("id")==row.getString("id"));validateLessonAttendance(it.getJSONObject("lesson"),day,slot)
        }
    }}){Text(lessonText(de,"Bestätigen","تأكيد"))}},dismissButton={TextButton(onClick={correction=null}){Text(lessonText(de,"Abbrechen","إلغاء"))}})}
}
/** One exact Admin attendance view. Only approved lesson rows are readable;
 * open/not started and cancelled are noninteractive statuses. */
@Composable
private fun LessonReviewScreen(model:IdentityViewModel,initial:JSONObject,gateReady:Boolean,close:()->Unit,openLegacy:(String)->Unit,classId:String?){
    BackHandler(onBack=close)
    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        PolishDetailHeader(R.string.attendance_review,close)
        ScopedAdminLessonAttendance(model,classId=classId,initialDate=initial.getString("schoolDate")){day->
            SchoolButton(lessonText(lessonLanguage(),"Frühere Tagesaufzeichnungen","سجلات الأيام السابقة"),{day?.let(openLegacy)},enabled=gateReady&&day!=null)
        }
    }
}
@Composable
internal fun ScopedAdminLessonAttendance(model:IdentityViewModel,classId:String?=null,studentId:String?=null,initialDate:String?=null,
    legacy:@Composable (String?)->Unit){
    val actor=model.session?.actor?:return
    val de=lessonLanguage()
    if(actor.persona!=Persona.Admin){AsyncSurface<Nothing>(AsyncState.Forbidden()){};return}
    var date by remember(actor,classId,studentId,initialDate){mutableStateOf(initialDate)}
    var selected by remember(actor,classId,studentId,date){mutableStateOf<String?>(null)}
    var refresh by remember(actor,classId,studentId){mutableIntStateOf(0)}
    val revision=refresh+lessonResumeRevision(actor)+model.attendanceNetworkRevision
    val path="/attendance/lesson-day"+date?.let{"?date="+Uri.encode(it)}.orEmpty()
    val catalog=scheduleRead(path,revision,{validateNativeLessonDay(model.timetableObject(it),date)},retainConfirmed=true,retainedScope=actor)
    val current=catalog is AsyncState.Ready
    AsyncSurface(catalog,SkeletonShape.Records){data->
        val day=data.getString("schoolDate")
        PolishDateField(R.string.attendance_date,day,clearable=false,onChange={if(current&&timetableDate(it)){date=it;selected=null}})
        val cutover=data.lessonString("cutoverDate")
        if(!data.getBoolean("active")||cutover!=null&&day<cutover){
            Text(lessonText(de,"Frühere tägliche Anwesenheit","سجل الحضور اليومي السابق"),style=MaterialTheme.typography.titleMedium)
            if(current)legacy(day)
        }else{
            val lessons=lessonRows(data,"lessons").filter{classId==null||it.getString("classId")==classId}.sortedBy{it.getInt("start")}
            val eligible=lessons.filter{it.getBoolean("teaching")&&it.getString("state")!="cancelled"}
            val approved=eligible.filter{it.getString("state")=="approved"}
            if(current)Text(lessonText(de,"Bestätigte / geplante Stunden","الحصص المعتمدة / المجدولة")+": "+approved.size+" / "+eligible.size,style=MaterialTheme.typography.titleMedium)
            Text(lessonText(de,"Nur bestätigte Einträge","السجلات المعتمدة فقط"))
            val lesson=lessons.singleOrNull{it.getString("slotId")==selected&&it.getString("state")=="approved"}
            if(lesson!=null){
                TextButton(onClick={selected=null}){Text(lessonText(de,"Alle Unterrichtsstunden","كل الحصص"))}
                val id=lesson.getString("slotId");val expectedClass=lesson.getString("classId");val expectedSheet=lesson.getString("sheetId")
                val result=scheduleRead("/attendance/lessons/"+Uri.encode(id)+"/days/"+Uri.encode(day),revision,
                    {validateLessonSheet(model.timetableObject(it),id,day).also{sheet->val authority=sheet.getJSONObject("lesson");check(authority.getString("state")=="approved"&&authority.getString("classId")==expectedClass&&authority.getString("sheetId")==expectedSheet)}},retainConfirmed=true,retainedScope=actor)
                AsyncSurface(result,SkeletonShape.Roster){sheet->
                    Text(isolate(lessonLabel(lesson,de))+" · "+isolate(lessonDetails(lesson)),style=MaterialTheme.typography.titleMedium)
                    val rows=lessonRows(sheet,"rows").filter{studentId==null||it.getString("studentId")==studentId}
                    if(rows.isEmpty())Text(lessonText(de,"Keine Schüler in dieser Unterrichtsstunde.","لا يوجد طلاب في هذه الحصة."))
                    rows.forEach{row->Text(isolate(row.getString("displayName"))+" · "+lessonMark(row.lessonString("status"),de),color=lessonStatusColor(row.lessonString("status")))}
                }
            }else if(lessons.isEmpty()&&current)Text(lessonText(de,"Für diesen Tag sind keine Unterrichtsstunden verfügbar.","لا توجد حصص متاحة في هذا اليوم."))
            else lessons.forEach{item->
                val state=item.getString("state")
                val status=when(state){"approved"->lessonText(de,"Bestätigt","معتمد");"cancelled"->lessonText(de,"Ausgefallen","ملغاة");"open"->lessonText(de,"Erfassung läuft","قيد التسجيل");else->lessonText(de,"Nicht bestätigt","غير معتمد")}
                PolishGroup{Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(isolate(lessonLabel(item,de)),style=MaterialTheme.typography.titleMedium)
                    Text(isolate(lessonDetails(item)),style=MaterialTheme.typography.bodyMedium)
                    Text(status,style=MaterialTheme.typography.labelMedium,color=when(state){"approved"->lessonStatusColor("present");"cancelled"->MaterialTheme.colorScheme.onSurfaceVariant;else->lessonStatusColor("pending")})
                    if(state=="approved")TextButton(enabled=current,onClick={selected=item.getString("slotId")}){Text(lessonText(de,"Bestätigte Anwesenheit","الحضور المعتمد"))}
                }}
            }
        }
        TextButton(onClick={refresh++}){Text(lessonText(de,"Aktualisieren","تحديث"))}
    }
}
