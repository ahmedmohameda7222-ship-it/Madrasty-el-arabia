package de.madrasty.app.academics

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.attendance.validateNativeLessonDay
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.formatMinutes
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate

private fun validOccurrence(row:JSONObject,date:String,slot:String?=null):JSONObject=row.also{
    check(it.getString("date")==date&&timetableDate(date))
    check(listOf("slotId","offeringId","assignmentId","classId").all{field->examUuid.matches(it.getString(field))})
    check(slot==null||it.getString("slotId")==slot)
    val state=it.getString("state");val revision=it.getInt("revision")
    check(state in setOf("empty","planned","delivered")&&(revision==0)==(state=="empty")&&revision>=0)
    check(it.getInt("start") in 0..1439&&it.getInt("end") in 1..1440&&it.getInt("start")<it.getInt("end"))
    listOf("classCode","subjectNameAr","subjectNameDe").forEach{field->check(it.getString(field).isNotBlank())}
    it.getString("teacherName");it.getString("roomCode")
    listOf("canPlan","canDeliver","canEditContent").forEach{field->it.getBoolean(field)}
    check(state!="delivered"||!it.getBoolean("canPlan"))
}
private fun validUnterrichtDay(value:JSONObject,date:String?):JSONObject=value.also{
    check(timetableDate(it.getString("schoolDate"))&&timetableDate(it.getString("date")))
    check(date==null||it.getString("date")==date)
    check(date!=null||it.getString("date")==it.getString("schoolDate"))
    val rows=it.getJSONArray("occurrences").tableRows()
    rows.forEach{row->validOccurrence(row,it.getString("date"))}
    check(rows.map{row->row.getString("slotId")}.distinct().size==rows.size)
}
private data class UnterrichtCopy(val source:String,val titleAr:String,val bodyAr:String,val titleDe:String,val bodyDe:String,val internalNote:String){
    fun normalized()=copy(titleAr=titleAr.trim(),bodyAr=bodyAr.trim(),titleDe=titleDe.trim(),bodyDe=bodyDe.trim(),internalNote=internalNote.trim())
    fun valid():Boolean{
        val value=normalized()
        return value.source in setOf("ar","de")&&value.titleAr.length<=200&&value.titleDe.length<=200&&value.bodyAr.length<=12000&&value.bodyDe.length<=12000&&value.internalNote.length<=12000&&
            ((value.titleAr.isNotBlank())==(value.bodyAr.isNotBlank()))&&((value.titleDe.isNotBlank())==(value.bodyDe.isNotBlank()))&&
            (if(value.source=="ar")value.titleAr.isNotBlank() else value.titleDe.isNotBlank())
    }
    fun body(date:String,revision:Int,mode:String,plan:JSONObject?):JSONObject{
        val value=normalized()
        return JSONObject().put("date",date).put("revision",revision).put("mode",mode).put("sourceLanguage",value.source)
            .put("titleAr",value.titleAr).put("bodyAr",value.bodyAr).put("titleDe",value.titleDe).put("bodyDe",value.bodyDe)
            .also{body->
                if(mode=="deliver")body.put("internalNote",value.internalNote)
                if(plan!=null)body.put("existingLessonId",plan.getString("lessonId")).put("existingPublicationId",plan.getString("publicationId"))
            }
    }
    companion object{
        fun from(value:JSONObject?,language:String)=UnterrichtCopy(
            value?.getString("sourceLanguage")?:language,value?.getString("titleAr").orEmpty(),value?.getString("bodyAr").orEmpty(),
            value?.getString("titleDe").orEmpty(),value?.getString("bodyDe").orEmpty(),value?.optString("internalNote").orEmpty())
    }
}
private fun validatePlan(value:JSONObject):JSONObject=value.also{
    check(examUuid.matches(it.getString("lessonId"))&&examUuid.matches(it.getString("publicationId")))
    check(UnterrichtCopy.from(it,"de").valid())
}
private fun validUnterrichtDetail(value:JSONObject,slot:String,date:String):JSONObject=value.also{
    check(timetableDate(it.getString("schoolDate")))
    val occurrence=validOccurrence(it.getJSONObject("occurrence"),date,slot)
    val content=it.optJSONObject("content")
    check((content==null)==(occurrence.getString("state")=="empty"))
    content?.let{document->
        validatePlan(document);document.getString("internalNote")
        check((occurrence.getString("state")=="delivered")==!document.isNull("deliveredAt"))
        if(!document.isNull("deliveredAt"))check(runCatching{Instant.parse(document.getString("deliveredAt"))}.isSuccess)
    }
    val plans=it.getJSONArray("attachablePlans").tableRows()
    plans.forEach(::validatePlan)
    check(plans.map{plan->plan.getString("lessonId")}.distinct().size==plans.size)
}
private fun matchingUnterrichtReceipt(result:JSONObject,row:JSONObject,mode:String,priorLesson:String?):Boolean=
    result.optString("slotId")==row.getString("slotId")&&result.optString("date")==row.getString("date")&&
        result.optInt("revision")==row.getInt("revision")+1&&result.optString("state")==(if(mode=="plan")"planned" else "delivered")&&
        examUuid.matches(result.optString("lessonId"))&&examUuid.matches(result.optString("publicationId"))&&
        (priorLesson==null||result.optString("lessonId")==priorLesson)&&
        (if(mode=="plan")result.isNull("teachingLogId") else examUuid.matches(result.optString("teachingLogId")))
private data class UnterrichtDayProof(val value:JSONObject,val version:Int)
private data class UnterrichtDetailProof(val value:JSONObject,val version:Int)
private data class UnterrichtReview(val mode:String,val copy:UnterrichtCopy,val selectedPlan:JSONObject?)
private fun occurrenceLabel(row:JSONObject,language:String)=isolate(row.getString("classCode"))+" · "+isolate(row.getString(if(language=="de")"subjectNameDe" else "subjectNameAr"))
private fun occurrenceSchedule(row:JSONObject)=isolate(listOf(formatMinutes(row.getInt("start"))+"–"+formatMinutes(row.getInt("end")),row.getString("roomCode")).filter{it.isNotBlank()}.joinToString(" · "))
@Composable private fun occurrenceState(row:JSONObject)=stringResource(when(row.getString("state")){
    "planned"->R.string.unterricht_planned
    "delivered"->R.string.unterricht_delivered
    else->R.string.unterricht_empty
})

@Composable
internal fun UnterrichtScreen(model:IdentityViewModel,initialSlot:String?,initialDate:String?,close:()->Unit,
    openAttendance:(String,String)->Unit,openHomework:(String,String?,String)->Unit){
    val actor=model.session?.actor
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    var requested by remember(actor,initialSlot,initialDate){mutableStateOf(initialDate)}
    var selected by remember(actor,initialSlot,initialDate){mutableStateOf(initialSlot)}
    var planning by remember(actor,initialSlot,initialDate){mutableStateOf(initialDate!=null)}
    var revision by remember(actor){mutableIntStateOf(0)}
    var gate by remember(actor){mutableStateOf<NativeTeachingGate?>(null)}
    var editorEpoch by remember(actor){mutableIntStateOf(0)}
    var verifiedNotice by remember(actor,selected){mutableStateOf<Int?>(null)}
    val scroll=rememberScrollState()
    var originOffset by remember(actor){mutableIntStateOf(0)}
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val passive by rememberUpdatedState(newValue={if(gate?.dirty!=true&&gate?.pending!=true)revision++;Unit})
    DisposableEffect(actor,lifecycle){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)passive()}
        lifecycle.addObserver(observer);onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(actor,model.attendanceNetworkRevision){if(model.attendanceNetworkRevision>0)passive()}
    val direct=initialSlot!=null&&selected==initialSlot
    fun leave(){
        val action={if(selected!=null&&!direct){selected=null;if(!planning)requested=null;Unit}else close()}
        gate?.requestExit?.invoke(action)?:action()
    }
    BackHandler(onBack=::leave)
    if(actor?.persona!=Persona.Teacher||initialSlot!=null&&(!examUuid.matches(initialSlot)||initialDate==null||!timetableDate(initialDate))||
        requested?.let{!timetableDate(it)}==true){
        Column(Modifier.fillMaxSize().padding(16.dp)){PolishDetailHeader(R.string.unterricht_title,close);AsyncSurface<Nothing>(AsyncState.Forbidden()){}}
        return
    }
    val dayPath="/academics/unterricht"+requested?.let{"?date="+Uri.encode(it)}.orEmpty()
    val dayRead=scheduleRead(dayPath,revision,{UnterrichtDayProof(validUnterrichtDay(model.timetableObject(it),requested),revision)},retainConfirmed=true,retainedScope=actor)
    val day=(dayRead as? AsyncState.WithContent)?.content?.value
    val current=(dayRead as? AsyncState.Ready)?.content?.version==revision
    val canonicalDate=day?.getString("date")
    val slot=selected
    LaunchedEffect(slot){withFrameNanos{};scroll.scrollTo(if(slot==null)originOffset.coerceIn(0,scroll.maxValue) else 0)}
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val padding=if(maxWidth>=840.dp)32.dp else if(maxWidth>=600.dp)24.dp else 16.dp
        Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(padding),
            verticalArrangement=Arrangement.spacedBy(12.dp)){
            PolishDetailHeader(R.string.unterricht_title,::leave,backEnabled=gate?.pending!=true)
            if(slot!=null){
                // Direct Home/Week entry must resolve this exact slot/date, never the first row.
                val date=requested?:canonicalDate
                val path=date?.let{"/academics/unterricht/"+Uri.encode(slot)+"?date="+Uri.encode(it)}
                val detail=scheduleRead(path,revision,{url->UnterrichtDetailProof(validUnterrichtDetail(model.timetableObject(url),slot,checkNotNull(date)),revision)},retainConfirmed=true,retainedScope=actor)
                val detailCurrent=(detail as? AsyncState.Ready)?.content?.version==revision
                verifiedNotice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
                AsyncSurface(detail,SkeletonShape.Detail){proof->
                    key(actor,slot,date,editorEpoch){
                        UnterrichtOccurrenceEditor(model,proof.value,language,detailCurrent,revision,
                            publishGate={gate=it},reload={revision++},reopen={editorEpoch++},onVerified={state->verifiedNotice=if(state=="delivered")R.string.unterricht_delivery_success else R.string.unterricht_plan_success;editorEpoch++},openAttendance=openAttendance,openHomework=openHomework)
                    }
                }
            }else{
                FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    FilterChip(!planning,onClick={planning=false;requested=null},label={Text(stringResource(R.string.unterricht_today))},modifier=Modifier.heightIn(min=48.dp))
                    FilterChip(planning,onClick={planning=true;requested=day?.getString("date")},label={Text(stringResource(R.string.unterricht_planning))},modifier=Modifier.heightIn(min=48.dp))
                }
                AsyncSurface(dayRead,SkeletonShape.Records){proof->
                    val response=proof.value;val date=response.getString("date")
                    if(planning)PolishDateField(R.string.unterricht_date,date,initialMonth=LocalDate.parse(response.getString("schoolDate")),clearable=false,enabled=current,adaptiveDialog=true){requested=it}
                    else Text(isolate(reportDate(date,language)),style=MaterialTheme.typography.titleMedium)
                    if(!current)Text(stringResource(R.string.read_only))
                    val rows=response.getJSONArray("occurrences").tableRows().sortedWith(compareBy({it.getInt("start")},{it.getString("slotId")}))
                    if(rows.isEmpty()&&current)Text(stringResource(R.string.unterricht_no_lessons),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                    if(rows.isNotEmpty())PolishGroup{
                        rows.forEachIndexed{index,row->key(row.getString("slotId")){
                            if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                            PolishRow(title=occurrenceLabel(row,language),subtitle=occurrenceSchedule(row)+" · "+occurrenceState(row),
                                enabled=current,onClick={if(current&&model.session?.actor==actor){originOffset=scroll.value;requested=date;selected=row.getString("slotId")}})
                        }}
                    }
                }
            }
        }
    }
}

@Composable
private fun UnterrichtOccurrenceEditor(model:IdentityViewModel,value:JSONObject,language:String,current:Boolean,version:Int,
    publishGate:(NativeTeachingGate?)->Unit,reload:()->Unit,reopen:()->Unit,onVerified:(String)->Unit,openAttendance:(String,String)->Unit,openHomework:(String,String?,String)->Unit){
    val actor=model.session?.actor
    val row=value.getJSONObject("occurrence")
    val slot=row.getString("slotId");val date=row.getString("date");val offering=row.getString("offeringId")
    val baselineVersion=remember{row.getInt("revision")}
    val baselineContent=remember{value.optJSONObject("content")}
    val baseline=remember{UnterrichtCopy.from(baselineContent,language)}
    var draft by remember{mutableStateOf(baseline)}
    var selectedPlan by remember{mutableStateOf<JSONObject?>(null)}
    var review by remember{mutableStateOf<UnterrichtReview?>(null)}
    var pending by remember{mutableStateOf(false)}
    var unresolved by remember{mutableStateOf(false)}
    var committed by remember{mutableStateOf<JSONObject?>(null)}
    var verifiedCopy by remember{mutableStateOf<UnterrichtCopy?>(null)}
    var error by remember{mutableStateOf<Int?>(null)}
    var restoreFocus by remember{mutableStateOf(false)}
    val focus=remember{FocusRequester()}
    LaunchedEffect(review!=null,restoreFocus){
        withFrameNanos{};runCatching{focus.requestFocus()};restoreFocus=false
    }
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val scope=rememberCoroutineScope()
    val baselineCurrent=current&&row.getInt("revision")==baselineVersion&&committed==null
    val planCurrent=selectedPlan==null||value.getJSONArray("attachablePlans").tableRows().any{it.getString("lessonId")==selectedPlan?.getString("lessonId")&&it.getString("publicationId")==selectedPlan?.getString("publicationId")}
    val dirty=(draft!=baseline||selectedPlan!=null||review!=null)&&committed==null
    val requestExit=examTaskExit(dirty,pending,publishGate){restoreFocus=true}
    ActiveTask(preventBack=pending)
    val receipt=committed
    // Keep success tied to a confirmed server read. Never label elapsed time as delivered.
    val readBack=receipt!=null&&current&&row.getInt("revision")==receipt.getInt("revision")&&
        value.optJSONObject("content")?.getString("lessonId")==receipt.getString("lessonId")&&
        value.optJSONObject("content")?.getString("publicationId")==receipt.getString("publicationId")&&row.getString("state")==receipt.getString("state")&&
        value.optJSONObject("content")?.let{UnterrichtCopy.from(it,language).normalized()}==verifiedCopy
    LaunchedEffect(readBack,receipt){if(readBack&&receipt!=null)onVerified(receipt.getString("state"))}
    val attendance=scheduleRead("/attendance/lesson-day?date="+Uri.encode(date),version,{validateNativeLessonDay(model.timetableObject(it),date)},retainConfirmed=false,retainedScope=actor)
    val attendanceProof=(attendance as? AsyncState.Ready)?.content
    val attendanceRow=attendanceProof?.takeIf{it.getBoolean("active")}?.getJSONArray("lessons")?.tableRows()?.singleOrNull{
        it.getString("slotId")==slot&&it.getString("classId")==row.getString("classId")&&it.getBoolean("teaching")&&it.getString("state")!="cancelled"
    }
    val liveAttendance by rememberUpdatedState(current&&attendanceRow!=null&&model.session?.actor==actor)
    val liveHomework by rememberUpdatedState(if(current&&row.getBoolean("canEditContent")&&model.session?.actor==actor)offering to value.optJSONObject("content")?.getString("lessonId")else null)
    val editable=baselineCurrent&&!pending&&!unresolved&&review==null&&row.getBoolean("canEditContent")
    val oldContent=selectedPlan?.let{UnterrichtCopy.from(it,language)}?:baseline
    val canWrite=baselineCurrent&&planCurrent&&draft.valid()&&(!unresolved||review!=null)&&!pending&&
        (row.getBoolean("canEditContent")||draft.copy(internalNote=oldContent.internalNote).normalized()==oldContent.normalized())
    val changed=draft.normalized()!=baseline.normalized()||selectedPlan!=null
    val canPlan=canWrite&&row.getBoolean("canPlan")&&draft.internalNote==baseline.internalNote&&(changed||row.getString("state")=="empty")
    val canDeliver=canWrite&&row.getBoolean("canDeliver")&&(changed||row.getString("state")!="delivered")
    val livePlan by rememberUpdatedState(canPlan)
    val liveDeliver by rememberUpdatedState(canDeliver)
    Text(occurrenceLabel(row,language),Modifier.focusRequester(focus).focusable().semantics{heading()}.testTag("unterricht-occurrence-$slot"),style=MaterialTheme.typography.titleLarge)
    Text(isolate(reportDate(date,language))+" · "+occurrenceSchedule(row),style=MaterialTheme.typography.bodyMedium)
    Text(isolate(row.getString("teacherName")))
    Text(occurrenceState(row),style=MaterialTheme.typography.titleMedium)
    if(receipt!=null){
        Text(stringResource(if(current&&!readBack)R.string.unterricht_verification_failed else R.string.unterricht_verifying),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        if(current&&!readBack)SchoolButton(stringResource(R.string.retry),enabled=!pending,onClick=reload)
    }
    if(!current||(!baselineCurrent&&!readBack))Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(current&&receipt==null&&row.getInt("revision")!=baselineVersion)
        SchoolButton(stringResource(R.string.unterricht_edit_again),enabled=!pending&&!unresolved,onClick={requestExit(reopen)})
    if(receipt==null){
        val pendingReview=review
        PolishEditor(true){
            if(pendingReview==null){
                if(baselineContent==null&&value.getJSONArray("attachablePlans").length()>0){
                    Text(stringResource(R.string.unterricht_existing_plan),style=MaterialTheme.typography.titleMedium)
                    value.getJSONArray("attachablePlans").tableRows().forEach{plan->
                        val copy=UnterrichtCopy.from(plan,language)
                        val title=if(copy.source=="de")copy.titleDe else copy.titleAr
                        FilterChip(selectedPlan?.getString("lessonId")==plan.getString("lessonId"),enabled=baselineCurrent&&!pending&&!unresolved&&(row.getBoolean("canPlan")||row.getBoolean("canDeliver")),
                            onClick={selectedPlan=plan;draft=copy},label={Text(isolate(title))})
                    }
                    if(selectedPlan!=null)TextButton(enabled=editable,onClick={selectedPlan=null;draft=baseline}){Text(stringResource(R.string.unterricht_new_content))}
                }
                Text(stringResource(R.string.unterricht_public_content),style=MaterialTheme.typography.titleMedium)
                Text(stringResource(R.string.curriculum_source))
                FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    FilterChip(draft.source=="de",enabled=editable,onClick={draft=draft.copy(source="de")},label={Text("Deutsch")})
                    FilterChip(draft.source=="ar",enabled=editable,onClick={draft=draft.copy(source="ar")},label={Text("العربية")})
                }
                val first=listOf(draft.source,if(draft.source=="de")"ar" else "de")
                var translated by remember(draft.source,selectedPlan?.getString("lessonId")){mutableStateOf(if(draft.source=="de")draft.titleAr.isNotBlank()||draft.bodyAr.isNotBlank() else draft.titleDe.isNotBlank()||draft.bodyDe.isNotBlank())}
                first.forEachIndexed{index,locale->
                    if(index==1&&!translated){
                        if(editable)TextButton(onClick={translated=true}){Text(stringResource(R.string.unterricht_add_translation))}
                    }else{
                        val de=locale=="de"
                        Field(if(de)R.string.curriculum_title_de else R.string.curriculum_title_ar,if(de)draft.titleDe else draft.titleAr,editable=editable){text->
                            draft=if(de)draft.copy(titleDe=text.take(200))else draft.copy(titleAr=text.take(200))
                        }
                        AcademicLongField(if(de)R.string.curriculum_body_de else R.string.curriculum_body_ar,if(de)draft.bodyDe else draft.bodyAr,12000,enabled=editable){text->
                            draft=if(de)draft.copy(bodyDe=text)else draft.copy(bodyAr=text)
                        }
                    }
                }
                if(row.getBoolean("canDeliver")||draft.internalNote.isNotEmpty()){
                    Text(stringResource(R.string.unterricht_private_note),style=MaterialTheme.typography.titleMedium)
                    Text(stringResource(R.string.unterricht_private_help),style=MaterialTheme.typography.bodyMedium)
                    AcademicLongField(R.string.unterricht_private_note,draft.internalNote,12000,enabled=baselineCurrent&&!pending&&!unresolved&&row.getBoolean("canDeliver")){draft=draft.copy(internalNote=it)}
                }
                FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    if(row.getBoolean("canPlan"))SchoolButton(stringResource(R.string.unterricht_plan_publish),enabled=canPlan,onClick={if(livePlan)review=UnterrichtReview("plan",draft,selectedPlan)})
                    if(row.getBoolean("canDeliver"))SchoolButton(stringResource(if(row.getString("state")=="delivered")R.string.unterricht_correct else R.string.unterricht_deliver),enabled=canDeliver,variant=SchoolButtonVariant.Primary,onClick={if(liveDeliver)review=UnterrichtReview("deliver",draft,selectedPlan)})
                }
            }else{
                PolishGroup{Column(Modifier.testTag("unterricht-review").padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(stringResource(if(pendingReview.mode=="plan")R.string.unterricht_plan_publish else R.string.unterricht_deliver),style=MaterialTheme.typography.titleMedium)
                    val exact=pendingReview.copy.normalized()
                    Text(isolate(if(exact.source=="de")exact.titleDe else exact.titleAr),style=MaterialTheme.typography.titleLarge)
                    Text(isolate(if(exact.source=="de")exact.bodyDe else exact.bodyAr))
                    if(exact.source=="de"&&exact.titleAr.isNotBlank()){Text(isolate(exact.titleAr));Text(isolate(exact.bodyAr))}
                    if(exact.source=="ar"&&exact.titleDe.isNotBlank()){Text(isolate(exact.titleDe));Text(isolate(exact.bodyDe))}
                    if(pendingReview.mode=="deliver"&&exact.internalNote.isNotBlank()){
                        Text(stringResource(R.string.unterricht_private_note),style=MaterialTheme.typography.titleMedium);Text(isolate(exact.internalNote))
                    }
                }}
                val permitted=if(pendingReview.mode=="plan")canPlan else canDeliver
                SchoolButton(stringResource(R.string.unterricht_confirm),enabled=permitted&&!pending,variant=SchoolButtonVariant.Primary,busy=pending,reserveBusy=true,onClick={
                    if(pending||pendingReview.copy!=draft||pendingReview.selectedPlan!=selectedPlan||!(if(pendingReview.mode=="plan")livePlan else liveDeliver))return@SchoolButton
                    val body=pendingReview.copy.body(date,baselineVersion,pendingReview.mode,pendingReview.selectedPlan)
                    pending=true;error=null
                    scope.launch{
                        try{
                            val prior=baselineContent?.getString("lessonId")?:pendingReview.selectedPlan?.getString("lessonId")
                            val result=model.schoolCommand(attempts,"/academics/unterricht/"+Uri.encode(slot),"POST",body){
                                check(matchingUnterrichtReceipt(it,row,pendingReview.mode,prior))
                            }
                            if(model.session?.actor==actor){
                                verifiedCopy=pendingReview.copy.normalized().let{exact->if(pendingReview.mode=="plan")exact.copy(internalNote=baseline.internalNote.trim()) else exact}
                                committed=result;review=null;unresolved=false;reload()
                            }
                        }catch(cancelled:CancellationException){throw cancelled}
                        catch(problem:HttpFailure){
                            unresolved=problem.status>=500;error=if(problem.status==409)R.string.conflict else R.string.generic_error
                            if(problem.status in setOf(401,403,404,409))reload()
                        }catch(_:Exception){unresolved=true;error=R.string.generic_error}
                        finally{pending=false}
                    }
                })
                TextButton(enabled=!pending&&!unresolved,onClick={review=null}){Text(stringResource(R.string.back))}
            }
            error?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        }
    }
    if(current&&!pending&&review==null){
        if(attendanceRow!=null){
            Text(stringResource(when(attendanceRow.getString("state")){"approved"->R.string.unterricht_attendance_approved;"open"->R.string.unterricht_attendance_open;else->R.string.unterricht_attendance_unstarted}))
            SchoolButton(stringResource(R.string.unterricht_attendance),enabled=!pending&&liveAttendance,onClick={
                if(liveAttendance)requestExit{if(liveAttendance)openAttendance(slot,date)}
            })
        }
        else if(attendanceProof!=null)Text(stringResource(R.string.unterricht_attendance_unavailable))
        else Text(stringResource(R.string.unterricht_attendance_unknown))
        if(liveHomework!=null)SchoolButton(stringResource(R.string.unterricht_homework),enabled=!pending,onClick={
            requestExit{liveHomework?.let{(course,lesson)->openHomework(course,lesson,date)}}
        })
    }
}

/** Historical teacher deep links retain exact signed record access but cannot
 * reopen the retired lesson-plan/activity authoring workspaces. */
@Composable
internal fun TeacherLegacyAcademicRecord(model:IdentityViewModel,kind:String,id:String,close:()->Unit){
    val actor=model.session?.actor
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    val revision=de.madrasty.app.attendance.lessonResumeRevision(actor)+model.attendanceNetworkRevision
    val path=if(actor?.persona==Persona.Teacher&&examUuid.matches(id)&&kind in setOf("lessons","activities"))"/academics/"+kind+"/"+Uri.encode(id)else null
    val read=scheduleRead(path,revision,{url->model.timetableObject(url).also{
        check(it.getString("id")==id)
        if(kind=="lessons"){
            check(it.getString("sourceLanguage") in setOf("de","ar"))
            listOf("titleAr","bodyAr","titleDe","bodyDe").forEach{field->it.getString(field)}
        }else{
            check(timetableDate(it.getString("date")));it.getString("title");it.getDouble("maxScore")
        }
    }},retainConfirmed=false,retainedScope=actor)
    BackHandler(onBack=close)
    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        PolishDetailHeader(R.string.unterricht_title,close)
        Text(stringResource(R.string.unterricht_legacy))
        if(path==null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else AsyncSurface(read,SkeletonShape.Detail){row->
            PolishGroup{Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                if(kind=="lessons"){
                    val source=row.getString("sourceLanguage")
                    val display=if(language=="de"&&row.optString("titleDe").isNotBlank()&&row.optString("bodyDe").isNotBlank())"de"
                        else if(language=="ar"&&row.optString("titleAr").isNotBlank()&&row.optString("bodyAr").isNotBlank())"ar" else source
                    if(display!=language)Text(stringResource(if(display=="de")R.string.curriculum_original_de else R.string.curriculum_original_ar))
                    Text(isolate(row.getString(if(display=="de")"titleDe" else "titleAr")),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    Text(isolate(row.getString(if(display=="de")"bodyDe" else "bodyAr")))
                    row.string("plannedDate")?.takeIf(::timetableDate)?.let{Text(isolate(reportDate(it,language)))}
                }else{
                    Text(isolate(row.getString("title")),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    Text(isolate(row.getString("classCode"))+" · "+isolate(row.getString(if(language=="de")"subjectNameDe" else "subjectNameAr")))
                    Text(isolate(reportDate(row.getString("date"),language)))
                    Text(stringResource(R.string.academic_maximum)+" · "+isolate(java.text.NumberFormat.getNumberInstance(java.util.Locale.forLanguageTag(language)).format(row.getDouble("maxScore"))))
                }
            }}
        }
    }
}
