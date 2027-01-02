package de.madrasty.app.academics

import android.net.Uri
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.LocalGuardianSelection
import de.madrasty.app.ui.PolishScopeSelector
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonShape
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.records
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishEditor
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.isolate
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.text.NumberFormat
import java.util.Locale
import org.json.JSONObject

internal val examUuid=Regex("[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")
private val examGroups=listOf("upcoming","history")
private fun nativeExamChildChoice(items:List<ScopeOption>,requested:String?,remembered:String?):ScopeOption? =
    if(requested!=null)items.firstOrNull{it.id==requested}else items.firstOrNull{it.id==remembered}?:items.firstOrNull()
private fun nativeExamEligible(item:JSONObject)=item.optBoolean("canPlan")||item.optBoolean("canGrade")||item.optBoolean("canPublish")
private fun nativeExamStaffChoice(items:List<JSONObject>,requested:String?):JSONObject? {
    val eligible=items.filter(::nativeExamEligible)
    return if(requested!=null)eligible.firstOrNull{it.getString("id")==requested}else eligible.firstOrNull()
}
private fun nativeExamPath(child:String?,offering:String?,group:String?=null):String?=when{
    child!=null&&offering==null&&group in examGroups->"/academics/exams?limit=25&childId=${Uri.encode(child)}&group=$group"
    offering!=null&&child==null&&group==null->"/academics/exams?limit=25&offeringId=${Uri.encode(offering)}"
    else->null
}
private fun nativeExamRows(rows:List<JSONObject>,offering:String?,guardian:Boolean,group:String?=null):List<JSONObject>{
    val accepted=linkedMapOf<String,JSONObject>()
    for(row in rows){
        val id=row.optString("id")
        val prior=accepted[id]
        if(!examUuid.matches(id)||!timetableDate(row.optString("date"))||row.optString("kind") !in listOf("oral","written")||
            offering!=null&&row.optString("offeringId")!=offering||
            (!row.isNull("announcementId")&&!timetableDate(row.optString("announcedDate")))||
            guardian&&(row.isNull("announcementId")||!timetableDate(row.optString("announcedDate"))||
                listOf("canEdit","canAnnounce","canReview","canMark","canPublish").any{row.opt(it)!=false})||
            group!=null&&((if(group=="history")row.optString("scheduleGroup") !in listOf("results","pending") else row.optString("scheduleGroup")!=group)||(!row.isNull("resultId"))!=(row.optString("scheduleGroup")=="results"))||
            prior!=null&&listOf("revision","announcementRevision","resultRevision").any{prior.opt(it)!=row.opt(it)})
            throw HttpFailure(404,"not_found")
        if(prior==null)accepted[id]=row
    }
    return accepted.values.toList()
}
private data class ExamOrigin(val opener:String,val offset:Int)
private data class ExamDetailProof(val item:JSONObject,val revision:Int)

@Composable
fun ExamScreen(
    model:IdentityViewModel,persona:Persona,initialChild:String?,initial:String?,close:()->Unit,
){
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    val actor=model.session?.actor
    var refresh by remember(actor){mutableStateOf(0)}
    var examDetailBack by remember(actor){mutableStateOf<(() -> Unit)?>(null)}
    var draftGate by remember(actor){mutableStateOf<NativeTeachingGate?>(null)}
    val passive by rememberUpdatedState(newValue={if(draftGate?.dirty!=true&&draftGate?.pending!=true)refresh++;Unit})
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)passive()}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(actor,model.attendanceNetworkRevision){if(model.attendanceNetworkRevision>0)passive()}
    val scroll=rememberScrollState()
    fun returnHome(){
        val action=examDetailBack?:close
        val guard=draftGate
        if(guard!=null)guard.requestExit(action)else action()
    }
    BackHandler(onBack=::returnHome)
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val spacing=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(spacing),
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            PolishDetailHeader(R.string.exam_title,::returnHome,backEnabled=draftGate?.pending!=true)
            if(persona!=Persona.Teacher)Text(stringResource(R.string.academic_exam_context),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            if(actor?.persona==persona)key(actor){
                if(persona==Persona.Guardian)FamilyExams(model,language,initialChild,initial,refresh,scroll){examDetailBack=it}
                else if(persona==Persona.Teacher)StaffExams(model,language,initial,refresh,scroll,
                    draftGate,{draftGate=it},{refresh++}){examDetailBack=it}
                else AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            }
        }
    }
}

@Composable
private fun FamilyExams(model:IdentityViewModel,language:String,initialChild:String?,initial:String?,refresh:Int,
    scroll:ScrollState,detailBack:((() -> Unit)?)->Unit){
    val actor=model.session?.actor
    val remembered=LocalGuardianSelection.current
    var requested by remember(actor,initialChild){mutableStateOf(initialChild)}
    var originalChild by remember(actor,initialChild,initial){mutableStateOf(initialChild)}
    var switched by remember(actor,initialChild){mutableStateOf(false)}
    val linked=scheduleRead("/me/children?limit=100",refresh,{readAcademicChildCatalog(model,refresh)},retainConfirmed=true,retainedScope=actor)
    val current=(linked as? AsyncState.Ready)?.content?.revision==refresh
    AsyncSurface(linked,SkeletonShape.Roster){result->
        val choices=result.rows.map{ScopeOption(it.getString("id"),it.getString("displayName"))}
        val id=nativeExamChildChoice(choices,requested,remembered.id)?.id
        LaunchedEffect(current,id,remembered.id){
            if(current&&id!=null){
                if(!switched&&originalChild==null&&initial!=null)originalChild=id
                if(remembered.id!=id)remembered.remember(id)
            }
        }
        LaunchedEffect(id){if(switched&&id!=null)scroll.scrollTo(0)}
        if(choices.isNotEmpty())GuardianChildPicker(choices,id,stringResource(R.string.nav_children),enabled=current){next->
            if(current&&id!=next&&choices.any{it.id==next}){requested=next;switched=true}
        }
        if(id!=null)key(id){
            ExamList(model,language,id,null,if(!switched&&(originalChild==null||id==originalChild))initial else null,refresh,
                scopeCurrent=current,scroll=scroll,detailBack=detailBack)
        }else if(current&&requested!=null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else if(current)AsyncSurface<Nothing>(AsyncState.Empty()){}
    }
}

@Composable
private fun StaffExams(model:IdentityViewModel,language:String,initial:String?,refresh:Int,scroll:ScrollState,gate:NativeTeachingGate?,publish:(NativeTeachingGate?)->Unit,refreshScope:()->Unit,
    detailBack:((() -> Unit)?)->Unit){
    val actor=model.session?.actor
    var selected by remember(actor){mutableStateOf<String?>(null)}
    var retained by remember(actor){mutableStateOf<JSONObject?>(null)}
    val available=scheduleRead("/academics/offerings",refresh,{VersionedAcademicScope(model.records(it),refresh)},retainConfirmed=true,retainedScope=actor)
    val subjects=academicRead("/academics/subjects?limit=100",refresh){model.records(it)}
    val options=(available as? AsyncState.WithContent)?.content?.rows.orEmpty().filter{nativeExamEligible(it)}
    val current=(available as? AsyncState.Ready)?.content?.revision==refresh
    val requested=selected?:retained?.getString("id")
    val active=nativeExamStaffChoice(options,requested)
    val id=active?.getString("id")
    LaunchedEffect(current,id){
        if(current&&active!=null){
            retained=active
        }
    }
    val names=(subjects as? AsyncState.Ready)?.content.orEmpty()
    fun label(item:JSONObject):String{
        val subject=names.firstOrNull{it.getString("id")==item.getString("subjectId")}
        val localized=if(language=="ar")"nameAr" else "nameDe"
        val projected=if(language=="ar")"subjectNameAr" else "subjectNameDe"
        val name=item.string(projected)?:subject?.string(localized)
        return listOfNotNull(name?.let(::isolate),offeringLabel(item,language)).joinToString(" · ")
    }
    AsyncSurface(available,SkeletonShape.Roster){
        if(options.isNotEmpty()){
            Text(stringResource(R.string.academic_context),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            if(options.size==1)active?.let{Text(label(it))}
            if(options.size>1&&current&&gate?.pending!=true)PolishScopeSelector(options.map{ScopeOption(it.getString("id"),label(it))},id){choice->
                if(choice!=id&&options.any{it.getString("id")==choice}){
                    val action={selected=choice}
                    if(gate!=null)gate.requestExit(action)else action()
                }
            }
        }
        if(current&&active==null&&requested!=null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else if(current&&options.isEmpty()&&initial==null)AsyncSurface<Nothing>(AsyncState.Empty()){}
    }
    val offer=active?:retained?.takeIf{gate?.dirty==true||gate?.pending==true}
    if(offer!=null||selected==null&&initial!=null)key(offer?.getString("id")){
        ExamList(model,language,null,offer,if(selected==null)initial else null,refresh,
            scopeCurrent=current&&(offer==null||offer.getString("id")==id),scroll=scroll,
            detailBack=detailBack,publish=publish,refreshScope=refreshScope,staffScopeLabel=offer?.let(::label).orEmpty())
    }
}

@Composable
private fun ExamList(
    model:IdentityViewModel,language:String,child:String?,offering:JSONObject?,initial:String?,refresh:Int,
    scopeCurrent:Boolean,scroll:ScrollState,detailBack:((() -> Unit)?)->Unit,publish:(NativeTeachingGate?)->Unit={},refreshScope:()->Unit={},staffScopeLabel:String="",
){
    val actor=model.session?.actor
    val offeringId=offering?.getString("id")
    var selected by remember(actor,initial){mutableStateOf(initial)}
    var creating by remember(actor){mutableStateOf(false)}
    var changed by remember(actor){mutableStateOf(0)}
    var notice by remember(actor){mutableStateOf<Int?>(null)}
    var expectedOffering by remember(actor){mutableStateOf<String?>(null)}
    var origin by remember(actor){mutableStateOf<ExamOrigin?>(null)}
    var returning by remember(actor){mutableStateOf<ExamOrigin?>(null)}
    val headingFocus=remember{FocusRequester()}
    val examDetailNestedBack=remember(actor){mutableStateOf<(() -> Unit)?>(null)}
    val id=selected
    val requested=refresh+changed
    var listRevision by remember(actor,child,offeringId){mutableStateOf<Int?>(null)}
    LaunchedEffect(scopeCurrent,requested){if(scopeCurrent)listRevision=requested}
    val revision=listRevision
    var guardianView by remember(actor,child){mutableStateOf("upcoming")}
    val groups=if(child!=null)examGroups else listOf<String?>(null)
    val histories=groups.associateWith{group->
        key(group){
            val path=revision?.let{nativeExamPath(child,offeringId,group)}
            val history=teachingPager(model,path.orEmpty(),offeringId.orEmpty(),revision?:requested,path!=null&&scopeCurrent&&(child==null||group==guardianView),
                mergePages={first,last->nativeExamRows(first+last,offeringId,child!=null,group)}){
                nativeExamRows(it,offeringId,child!=null,group)
            }
            history
        }
    }
    fun nativeExamBrowseCurrent(history:TeachingPageState)=scopeCurrent&&revision==requested&&history.current&&!history.morePending&&!history.moreError
    val examCreateReady=actor?.persona==Persona.Teacher&&offeringId!=null&&offering.optBoolean("canPlan")&&offering.optBoolean("canPublish")&&
        histories[null]?.let(::nativeExamBrowseCurrent)==true
    val latestBack by rememberUpdatedState(detailBack)
    fun returnList(){
        selected=null;expectedOffering=null;creating=false;notice=null;returning=origin;origin=null
    }
    // A read-only exam opened by a notice or report has no in-list opener.
    // Back must unwind to that existing workspace caller, not to the exam list.
    val directGuardianDetail=child!=null&&id!=null&&id==initial&&origin==null
    DisposableEffect(id,creating,directGuardianDetail){
        val owns=(id!=null&&!directGuardianDetail)||creating
        if(owns)latestBack{examDetailNestedBack.value?.invoke()?:returnList()}
        onDispose{if(owns)latestBack(null)}
    }
    notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    if(id!=null){
        val itemPath="/academics/exams/${Uri.encode(id)}"+(child?.let{"?childId=${Uri.encode(it)}"}?:"")
        val read=scheduleRead(if(revision!=null)itemPath else null,revision?:requested,fetch={url->
            val value=model.timetableObject(url)
            if(value.optString("id")!=id)throw HttpFailure(404,"not_found")
            ExamDetailProof(nativeExamRows(listOf(value),expectedOffering,child!=null).single(),revision?:requested)
        },retainConfirmed=true,retainedScope=actor)
        val nativeExamDetailCurrent=scopeCurrent&&(read as? AsyncState.Ready)?.content?.let{it.revision==requested&&it.item.optString("id")==id}==true
        AsyncSurface(read,SkeletonShape.Detail){receipt->
            key(id){ExamDetails(model,receipt.item,language,child!=null,requested,nativeExamDetailCurrent,scroll,publish,{examDetailNestedBack.value=it},{changed++;refreshScope()}){message->
                if(message!=null)notice=message
                changed++
            }}
        }
        return
    }
    if(creating&&offeringId!=null){
        ExamDraftForm(model,offeringId,null,language,::returnList,examCreateReady,requested,publish,{changed++;refreshScope()},staffScopeLabel){created->
            expectedOffering=offeringId;selected=created;creating=false;changed++;notice=R.string.exam_schedule_saved
        }
        return
    }
    if(revision==null)return
    val originGroup=returning?.opener?.substringBefore(':').orEmpty()
    val returnHistory=histories[originGroup.takeUnless{it.isBlank()||it=="staff"||it=="create"}]
    val returnRows=(returnHistory?.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    val returnCurrent=returnHistory?.let(::nativeExamBrowseCurrent)==true
    LaunchedEffect(returnCurrent,returning,returnRows,examCreateReady){
        val using=returning?:return@LaunchedEffect
        val missing=if(using.opener=="create")!examCreateReady else returnRows.none{it.getString("id")==using.opener.substringAfter(':')}
        if(returnCurrent&&missing){
            withFrameNanos{};runCatching{headingFocus.requestFocus()};withFrameNanos{}
            scroll.scrollTo(using.offset.coerceIn(0,scroll.maxValue));returning=null
        }
    }
    if(child!=null)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        FilterChip(guardianView=="upcoming",onClick={guardianView="upcoming"},label={Text(if(language=="de")"Anstehend" else "القادمة")},modifier=Modifier.heightIn(min=48.dp))
        FilterChip(guardianView=="history",onClick={guardianView="history"},label={Text(if(language=="de")"Ergebnisse" else "النتائج")},modifier=Modifier.heightIn(min=48.dp))
    }else Text(stringResource(R.string.exam_overview),Modifier.focusRequester(headingFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(actor?.persona==Persona.Teacher&&offering?.optBoolean("canPlan")==true&&offering.optBoolean("canPublish"))
        SchoolButton(stringResource(R.string.exam_teacher_new),enabled=examCreateReady,variant=SchoolButtonVariant.Primary,
            modifier=examListFocus("create",returning,examCreateReady,scroll){returning=null},onClick={
                if(examCreateReady){origin=ExamOrigin("create",scroll.value);creating=true;notice=null}
            })
    val staffDateRead=scheduleRead(if(child==null)"/school/publishing-options" else null,requested,{url->model.timetableObject(url).getString("schoolDate").also{check(timetableDate(it))}},retainConfirmed=false,retainedScope=actor)
    val staffDate=(staffDateRead as? AsyncState.Ready)?.content
    for((group,history) in histories.filterKeys{child==null||it==guardianView})key(group){
        val current=nativeExamBrowseCurrent(history)
        if(group!=null)Text(examGroupHeading(language,group),Modifier.focusRequester(headingFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
        val retained=(history.state as? AsyncState.WithContent)?.content?.data.orEmpty()
        if(retained.isNotEmpty()&&!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        AsyncSurface(history.state,SkeletonShape.Records){page->
            if(page.data.isEmpty()&&current&&page.nextCursor==null)AsyncSurface<Nothing>(AsyncState.Empty()){}
            val byDay=if(child!=null||staffDate==null)mapOf(null to page.data)else linkedMapOf(
                R.string.exam_teacher_upcoming to page.data.filter{!it.isNull("announcementId")&&it.optString("announcedDate")>=staffDate}.sortedWith(compareBy({it.optString("announcedDate")},{it.optString("announcedTime")})),
                R.string.exam_teacher_history to page.data.filter{!it.isNull("announcementId")&&it.optString("announcedDate")<staffDate}.sortedByDescending{it.optString("announcedDate")+" "+it.optString("announcedTime")},
                R.string.exam_teacher_legacy to page.data.filter{it.isNull("announcementId")})
            for((section,rows) in byDay){
                if(section!=null&&rows.isNotEmpty())Text(stringResource(section),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                if(rows.isNotEmpty())PolishGroup{
                    rows.forEachIndexed{index,row->
                        val rowId=row.getString("id")
                        val opener="${group?:"staff"}:$rowId"
                        key(rowId){
                            if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                            val name=row.getString(if(language=="de")"subjectNameDe" else "subjectNameAr")
                            val title=row.getString("title")
                            val kind=stringResource(examKindLabel(row.getString("kind")))
                            val status=if(row.isNull("announcementId"))R.string.exam_not_announced else R.string.exam_announced
                            val time=row.string(if(!row.isNull("announcementId"))"announcedTime" else "time")
                            val date=if(group!=null)row.string("resultDate")?:row.getString("announcedDate") else row.string("announcedDate")?:row.getString("date")
                            val schedule=familyExamDate(date,time,language)
                            val score=if(row.optString("scheduleGroup")=="results"&&!row.isNull("resultMaxScore"))
                                examPoints(language,examValue(row,"resultScore"),row.getDouble("resultMaxScore")) else null
                            val extras=if(group!=null)listOfNotNull(score,if(row.optString("scheduleGroup")=="pending")if(language=="de")"Ergebnis ausstehend" else "بانتظار النتيجة" else null)
                                else if(row.isNull("announcementId"))listOf(stringResource(status)) else if(row.optBoolean("announcementPending"))listOf(stringResource(R.string.exam_schedule_changes)) else emptyList()
                            PolishRow(title=isolate(title),
                                subtitle=(if(group!=null)listOfNotNull(isolate(name),schedule)+extras else listOfNotNull(kind,schedule)+extras).joinToString(" · "),
                                enabled=current,modifier=examListFocus(opener,returning,current,scroll){returning=null},onClick={
                                    if(current){origin=ExamOrigin(opener,scroll.value);expectedOffering=row.getString("offeringId");selected=rowId;notice=null}
                                })
                        }
                    }
                }
            }
            if(page.nextCursor!=null)Submit(scopeCurrent&&revision==requested&&history.current&&!history.morePending,R.string.staff_more,success=null){history.more()}
            if(history.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        }
    }
}
@Composable
private fun examListFocus(id:String,returning:ExamOrigin?,current:Boolean,scroll:ScrollState,restored:()->Unit):Modifier{
    val focus=remember(id){FocusRequester()}
    LaunchedEffect(returning,current){
        if(current&&returning?.opener==id){
            withFrameNanos{};runCatching{focus.requestFocus()};withFrameNanos{}
            scroll.scrollTo(returning.offset.coerceIn(0,scroll.maxValue));restored()
        }
    }
    return Modifier.focusRequester(focus)
}
private enum class ExamMode(val capability:String){Schedule("canEdit"),Announcement("canAnnounce")}
private data class NativeExamTask(val mode:ExamMode,val item:JSONObject)
private fun nativeExamActionCurrent(baseline:JSONObject,item:JSONObject,current:Boolean,mode:ExamMode):Boolean =
    current&&baseline.getString("id")==item.getString("id")&&baseline.getString("offeringId")==item.getString("offeringId")&&
        baseline.getInt("revision")==item.getInt("revision")&&item.optBoolean(mode.capability)&&
        (mode!=ExamMode.Announcement||baseline.string("announcementId")==item.string("announcementId"))

internal fun formatExamStamp(raw:String,language:String):String=runCatching{
    DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM,FormatStyle.SHORT).withLocale(Locale.forLanguageTag(language))
        .withZone(ZoneId.systemDefault()).format(Instant.parse(raw))
}.getOrDefault(raw)

@Composable
private fun ExamDetails(model:IdentityViewModel,item:JSONObject,language:String,guardian:Boolean,version:Int,current:Boolean,scroll:ScrollState,
    publish:(NativeTeachingGate?)->Unit,nestedBack:((() -> Unit)?)->Unit,reload:()->Unit,updated:(Int?)->Unit){
    val teacher=!guardian&&model.session?.actor?.persona==Persona.Teacher
    var baselineForEdit by remember{mutableStateOf<NativeExamTask?>(null)}
    var marks by remember{mutableStateOf(false)}
    val rosterBack=remember{mutableStateOf<(() -> Unit)?>(null)}
    val title=remember{FocusRequester()}
    var examDetailFocus by remember{mutableStateOf<String?>(null)}
    var restore by remember{mutableStateOf(false)}
    val editFocus=remember{FocusRequester()};val announceFocus=remember{FocusRequester()};val marksFocus=remember{FocusRequester()}
    val maximum=item.getDouble("maxScore")
    val official=item.string("announcedDate")
    val latestNested by rememberUpdatedState(nestedBack)
    fun closeTask(){baselineForEdit=null;restore=true}
    fun closeMarks(){marks=false;restore=true}
    DisposableEffect(baselineForEdit!=null,marks){
        val owned=baselineForEdit!=null||marks
        if(owned)latestNested{if(marks)rosterBack.value?.invoke()?:closeMarks() else closeTask()}
        onDispose{if(owned)latestNested(null)}
    }
    LaunchedEffect(title){withFrameNanos{};runCatching{title.requestFocus()}}
    LaunchedEffect(restore){
        if(restore){
            val request=when(examDetailFocus){
                "edit"->editFocus.takeIf{current&&item.optBoolean("canEdit")}
                "announce"->announceFocus.takeIf{current&&item.optBoolean("canAnnounce")}
                "marks"->marksFocus.takeIf{current&&item.optBoolean("canReview")}
                else->null
            }
            withFrameNanos{};runCatching{(request?:title).requestFocus()};restore=false
        }
    }
    PolishGroup{
        Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(isolate(item.getString("title")),Modifier.focusRequester(title).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
            val subject=item.getString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
            Text((if(guardian)"" else isolate(item.getString("classCode"))+" · ")+isolate(subject)+" · "+stringResource(examKindLabel(item.getString("kind"))))
            if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            if(!guardian&&(official==null||item.optBoolean("announcementPending"))){
                Text(stringResource(R.string.exam_date)+" · "+familyExamDate(item.getString("date"),item.string("time"),language))
                Text(isolate(examRoomLabel(item.optJSONObject("room"),language)))
            }
            if(official!=null){
                val label=if(guardian&&item.optString("scheduleGroup")=="upcoming")examGroupHeading(language,"upcoming") else stringResource(R.string.exam_announced)
                Text(label+" · "+familyExamDate(official,item.string("announcedTime"),language))
                if(!guardian||item.optJSONObject("announcedRoom")!=null)Text(isolate(examRoomLabel(item.optJSONObject("announcedRoom"),language)))
            }else if(!guardian)Text(stringResource(R.string.exam_not_announced))
            if(!guardian&&item.optBoolean("announcementPending"))Text(stringResource(R.string.exam_schedule_changes))
            if(!guardian)Text(stringResource(R.string.academic_maximum)+" · "+isolate(examNumber(language).format(maximum)))
        }
    }
    if(guardian&&item.optString("scheduleGroup")!="upcoming")FamilyExamResult(item,language)
    val task=baselineForEdit
    if(teacher&&task==null&&!marks){
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            if(item.optBoolean("canEdit")&&item.optBoolean("canAnnounce"))SchoolButton(stringResource(R.string.exam_edit),enabled=current,
                modifier=Modifier.focusRequester(editFocus),onClick={examDetailFocus="edit";baselineForEdit=NativeExamTask(ExamMode.Schedule,item)})
            if(item.optBoolean("canAnnounce")&&!item.optBoolean("canEdit"))SchoolButton(stringResource(if(official==null)R.string.exam_teacher_publish else R.string.exam_reschedule),enabled=current,
                modifier=Modifier.focusRequester(announceFocus),onClick={examDetailFocus="announce";baselineForEdit=NativeExamTask(ExamMode.Announcement,item)})
            if(item.optBoolean("canReview"))SchoolButton(stringResource(R.string.exam_marks),enabled=current,modifier=Modifier.focusRequester(marksFocus),
                onClick={examDetailFocus="marks";marks=true})
        }
        TextButton(enabled=current,onClick={updated(null)}){Text(stringResource(R.string.curriculum_refresh))}
    }
    if(teacher&&task!=null){
        val usable=nativeExamActionCurrent(task.item,item,current,task.mode)
        when(task.mode){
            ExamMode.Schedule->ExamDraftForm(model,task.item.getString("offeringId"),task.item,language,::closeTask,usable&&item.optBoolean("canAnnounce"),version,publish,reload,item.getString("classCode")+" · "+item.getString(if(language=="de")"subjectNameDe" else "subjectNameAr")){closeTask();updated(R.string.exam_schedule_saved)}
            ExamMode.Announcement->ExamScheduleReview(model,task.item,language,version,usable,publish,::closeTask,reload){closeTask();updated(R.string.exam_schedule_saved)}
        }
    }
    if(teacher&&marks)ExamMarksScreen(model,item,language,version,current&&item.optBoolean("canReview"),scroll,publish,{rosterBack.value=it},::closeMarks,updated)
}

@Composable
private fun FamilyExamResult(item:JSONObject,language:String){
    PolishGroup{
        Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(stringResource(R.string.exam_result),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            if(item.isNull("resultId"))Text(stringResource(R.string.exam_result_pending))
            else{
                val score=examValue(item,"resultScore")
                val maximum=examValue(item,"resultMaxScore")
                if(maximum==null||maximum<=0.0){AsyncSurface<Nothing>(AsyncState.Forbidden()){};return@Column}
                Text(examPoints(language,score,maximum))
                item.string("resultDate")?.let{if(timetableDate(it))Text(isolate(reportDate(it,language)))}
                item.string("resultPublishedAt")?.let{Text(stringResource(R.string.exam_result_date)+" · "+isolate(formatExamStamp(it,language)))}
                item.string("resultFeedback")?.let{feedback->
                    Text(stringResource(R.string.homework_feedback))
                    Text(isolate(feedback))
                }
            }
        }
    }
}

private data class ExamDraft(val title:String,val date:String,val time:String,val kind:String,val maximum:String,val roomId:String?=null)
private fun JSONObject.examDraft()=ExamDraft(getString("title"),getString("date"),string("time").orEmpty(),getString("kind"),
    BigDecimal.valueOf(getDouble("maxScore")).stripTrailingZeros().toPlainString(),string("roomId"))

private fun matchingNativeExamReceipt(result:JSONObject,item:JSONObject?,draft:ExamDraft):Boolean =
    examUuid.matches(result.optString("id"))&&examUuid.matches(result.optString("announcementId"))&&
        result.optString("announcementId")!=item?.string("announcementId")&&
        result.opt("revision") is Number&&result.optDouble("revision")==((item?.getInt("revision")?:0)+2).toDouble()&&
        (item==null||result.optString("id")==item.getString("id"))&&result.optString("date")==draft.date&&
        result.string("time")==draft.time&&runCatching{Instant.parse(result.getString("announcedAt"))}.isSuccess&&result.optString("change")==if(item?.string("announcementId")==null)"initial" else "reschedule"
private fun nativeExamRoomAllowed(room:String?,base:String?,rooms:List<JSONObject>,current:Boolean):Boolean =
    room==null||room==base||current&&rooms.any{it.getString("id")==room}

@Composable
private fun examRoomRead(model:IdentityViewModel,offering:String,date:String,refresh:Int,enabled:Boolean):AsyncState<VersionedAcademicScope>{
    val path=if(enabled&&timetableDate(date))"/academics/exams/rooms?offeringId=${Uri.encode(offering)}&date=${Uri.encode(date)}" else null
    return scheduleRead(path,refresh,{VersionedAcademicScope(model.records(it),refresh)},retainConfirmed=true,retainedScope=model.session?.actor)
}

private data class ExamOccurrence(val slotId:String,val date:String,val time:String,val room:JSONObject)
private data class ExamOptions(val schoolDate:String,val dates:Set<String>,val occurrences:List<ExamOccurrence>,val revision:Int)
private data class ExamPublishPreview(val draft:ExamDraft,val slotId:String?,val roomLabel:String)
private fun examOptions(value:JSONObject,refresh:Int):ExamOptions{
    val day=value.getString("schoolDate")
    check(timetableDate(day))
    val dates=value.getJSONArray("dates").let{array->(0 until array.length()).map{array.getString(it)}.toSet()}
    check(dates.all(::timetableDate))
    val occurrences=value.getJSONArray("occurrences").let{array->(0 until array.length()).map{index->
        val row=array.getJSONObject(index);val room=row.getJSONObject("room")
        ExamOccurrence(row.getString("slotId"),row.getString("date"),row.getString("time"),room).also{
            check(examUuid.matches(it.slotId)&&it.date in dates&&clockPattern.matches(it.time)&&examUuid.matches(room.getString("id")))
            check(room.getString("code").isNotBlank()&&room.getString("nameDe").isNotBlank()&&room.getString("nameAr").isNotBlank())
        }
    }}
    check(occurrences.map{it.slotId to it.date}.distinct().size==occurrences.size)
    return ExamOptions(day,dates,occurrences,refresh)
}

@Composable
private fun ExamDraftForm(model:IdentityViewModel,offering:String,item:JSONObject?,language:String,cancel:()->Unit,current:Boolean,
    refresh:Int,publish:(NativeTeachingGate?)->Unit,reload:()->Unit,contextLabel:String,saved:(String)->Unit){
    val actor=model.session?.actor
    val baseline=remember{item}
    val initial=remember{baseline?.examDraft()?:ExamDraft("","","","written","")}
    var draft by remember{mutableStateOf(initial)}
    var slotId by remember{mutableStateOf<String?>(null)}
    var manual by remember{mutableStateOf(baseline!=null)}
    var preview by remember{mutableStateOf<ExamPublishPreview?>(null)}
    var unresolved by remember{mutableStateOf(false)}
    val maximum=parseActivityScore(draft.maximum)
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var inFlight by remember{mutableStateOf(false)}
    var notice by remember{mutableStateOf<Int?>(null)}
    var restoreEditor by remember{mutableStateOf(false)}
    val coroutine=rememberCoroutineScope()
    val editor=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(preview!=null){withFrameNanos{};runCatching{editor.requestFocus()}}
    LaunchedEffect(windowFocused,restoreEditor){if(windowFocused&&restoreEditor){withFrameNanos{};restoreEditor=false;runCatching{editor.requestFocus()}}}
    val requestExit=examTaskExit(draft!=initial||preview!=null,inFlight,publish){restoreEditor=true}
    ActiveTask(preventBack=inFlight)
    val path="/academics/exams/schedule-options?offeringId=${Uri.encode(offering)}"+(baseline?.let{"&examId=${Uri.encode(it.getString("id"))}"}?:"")
    val optionsRead=scheduleRead(path.takeIf{current},refresh,{examOptions(model.timetableObject(it),refresh)},retainConfirmed=true,retainedScope=actor)
    val options=(optionsRead as? AsyncState.WithContent)?.content
    val optionsCurrent=current&&(optionsRead as? AsyncState.Ready)?.content?.revision==refresh
    val rooms=examRoomRead(model,offering,draft.date,refresh,current&&manual)
    val choices=(rooms as? AsyncState.WithContent)?.content?.rows.orEmpty()
    val roomCurrent=current&&(rooms as? AsyncState.Ready)?.content?.revision==refresh
    val selected=options?.occurrences?.firstOrNull{it.slotId==slotId&&it.date==draft.date&&it.time==draft.time&&it.room.getString("id")==draft.roomId}
    val previousRoom=initial.roomId.takeIf{initial.date==draft.date}
    val room=selected?.room?:choices.firstOrNull{it.getString("id")==draft.roomId}?:baseline?.optJSONObject("room").takeIf{draft.roomId!=null&&draft.roomId==previousRoom}
    val roomAllowed=if(manual)nativeExamRoomAllowed(draft.roomId,previousRoom,choices,roomCurrent)&&(draft.roomId==null||room!=null) else selected!=null
    val changed=baseline==null||baseline.isNull("announcementId")||baseline.optBoolean("announcementPending")||draft.copy(title=draft.title.trim())!=initial
    val canSave=current&&optionsCurrent&&actor?.persona==Persona.Teacher&&draft.title.isNotBlank()&&draft.date in options?.dates.orEmpty()&&clockPattern.matches(draft.time)&&
        maximum!=null&&maximum>BigDecimal.ZERO&&maximum<=examMaximum&&roomAllowed&&changed
    val ready by rememberUpdatedState(canSave)
    val editable=!inFlight&&!unresolved&&optionsCurrent
    fun choose(occurrence:ExamOccurrence){
        draft=draft.copy(date=occurrence.date,time=occurrence.time,roomId=occurrence.room.getString("id"));slotId=occurrence.slotId;manual=false
    }
    fun chooseDate(day:String){
        val candidates=options?.occurrences.orEmpty().filter{it.date==day}
        if(candidates.size==1)choose(candidates.single())else{
            draft=draft.copy(date=day,time="",roomId=null);slotId=null;manual=candidates.isEmpty()
        }
    }
    PolishEditor(true){
        Text(stringResource(if(baseline==null)R.string.exam_teacher_new else R.string.exam_edit),Modifier.focusRequester(editor).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
        if(preview==null){
            Field(R.string.exam_label,draft.title,editable=editable){draft=draft.copy(title=it.take(200))}
            AsyncSurface(optionsRead,SkeletonShape.List){option->
                PolishDateField(R.string.exam_teacher_day,draft.date,initialMonth=LocalDate.parse(option.schoolDate),clearable=false,
                    allowedDate={it.toString() in option.dates},enabled=editable,adaptiveDialog=true,onChange=::chooseDate)
                val suggestions=option.occurrences.filter{draft.date.isEmpty()||it.date==draft.date}.sortedWith(compareBy({it.date},{it.time})).let{if(draft.date.isEmpty())it.take(3)else it}
                if(suggestions.isNotEmpty()){
                    Text(stringResource(R.string.exam_teacher_occurrence))
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        suggestions.forEach{occurrence->
                            FilterChip(selected=slotId==occurrence.slotId&&draft.date==occurrence.date,enabled=editable,
                                onClick={choose(occurrence)},label={Text(familyExamDate(occurrence.date,occurrence.time,language)+" · "+isolate(examRoomLabel(occurrence.room,language)))})
                        }
                    }
                }
                if(draft.date in option.dates)FilterChip(manual,enabled=editable,onClick={
                    if(!manual){slotId=null;manual=true;draft=draft.copy(time="",roomId=null)}
                },label={Text(stringResource(R.string.exam_teacher_manual))})
                if(manual&&draft.date in option.dates){
                    Field(R.string.exam_time,draft.time,editable=editable){raw->
                        draft=draft.copy(time=raw.take(5).map{if(it.isDigit())it.digitToInt().digitToChar() else it}.joinToString(""))
                    }
                    if(draft.time.isNotBlank()&&!clockPattern.matches(draft.time))Text(stringResource(R.string.exam_time),color=MaterialTheme.colorScheme.error)
                    ExamRoomChoices(rooms,draft.roomId,roomCurrent,editable){draft=draft.copy(roomId=it)}
                }
            }
            if(draft.date.isNotEmpty()&&!roomAllowed&&(manual||slotId!=null))Text(stringResource(R.string.exam_room_unavailable),color=MaterialTheme.colorScheme.error)
            Text(stringResource(R.string.exam_kind))
            FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                for(kind in listOf("oral","written"))FilterChip(draft.kind==kind,enabled=editable,onClick={draft=draft.copy(kind=kind)},label={Text(stringResource(examKindLabel(kind)))})
            }
            ScoreField(R.string.academic_maximum,draft.maximum,enabled=editable,errorMessage=if(draft.maximum.isNotBlank()&&(maximum==null||maximum<=BigDecimal.ZERO||maximum>examMaximum))stringResource(R.string.exam_invalid_maximum) else null){draft=draft.copy(maximum=it)}
        }else{
            val exact=checkNotNull(preview)
            PolishGroup{
                Column(Modifier.testTag("exam-announcement-review").padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(isolate(exact.draft.title)+" · "+stringResource(examKindLabel(exact.draft.kind)))
                    Text(isolate(contextLabel))
                    Text(familyExamDate(exact.draft.date,exact.draft.time,language))
                    Text(isolate(exact.roomLabel))
                    Text(stringResource(R.string.academic_maximum)+" · "+isolate(examNumber(language).format(checkNotNull(parseActivityScore(exact.draft.maximum)))))
                }
            }
        }
        if(!optionsCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        SchoolButton(stringResource(if(preview==null)R.string.exam_teacher_publish else R.string.exam_teacher_confirm),enabled=canSave&&!inFlight,variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
            if(inFlight||!ready)return@SchoolButton
            val exact=preview
            if(exact==null){preview=ExamPublishPreview(draft,slotId,examRoomLabel(room,language));notice=null;return@SchoolButton}
            if(exact.draft!=draft||exact.slotId!=slotId)return@SchoolButton
            val body=JSONObject().put("title",exact.draft.title.trim()).put("date",exact.draft.date).put("time",exact.draft.time)
                .put("kind",exact.draft.kind).put("maxScore",checkNotNull(parseActivityScore(exact.draft.maximum)).toDouble()).put("roomId",exact.draft.roomId?:JSONObject.NULL)
            exact.slotId?.let{body.put("slotId",it)}
            inFlight=true;notice=null
            coroutine.launch{
                try{
                    val verify:(JSONObject)->Unit={check(matchingNativeExamReceipt(it,baseline,exact.draft))}
                    val result=if(baseline==null)model.schoolCommand(attempts,"/academics/exams/publish","POST",body.put("offeringId",offering),verify)
                    else model.schoolCommand(attempts,"/academics/exams/${Uri.encode(baseline.getString("id"))}/publish","PATCH",body.put("revision",baseline.getInt("revision")),verify)
                    if(model.session?.actor==actor)saved(result.getString("id"))
                }catch(cancelled:CancellationException){throw cancelled}
                catch(error:HttpFailure){
                    unresolved=error.status>=500
                    notice=if(error.status==409)R.string.conflict else R.string.generic_error
                    if(error.status in listOf(401,403,404,409))reload()
                }catch(_:Exception){unresolved=true;notice=R.string.generic_error}
                finally{inFlight=false}
            }
        })
        if(preview!=null)TextButton(enabled=!inFlight&&!unresolved,onClick={preview=null}){Text(stringResource(R.string.exam_edit))}
        TextButton(enabled=!inFlight,onClick={requestExit(cancel)}){Text(stringResource(R.string.cancel))}
    }
}

private data class NativeExamScheduleIntent(val revision:Int,val date:String,val time:String?,val room:String?)
private data class NativeExamSchedulePreview(val draft:NativeExamScheduleIntent,val roomLabel:String?)
private fun matchingNativeScheduleReceipt(result:JSONObject,prior:JSONObject,expected:NativeExamScheduleIntent):Boolean =
    examUuid.matches(result.optString("announcementId"))&&result.optString("announcementId")!=prior.string("announcementId")&&
        result.opt("revision") is Number&&result.optDouble("revision")==expected.revision+1.0&&result.optString("date")==expected.date&&result.has("time")&&
        result.string("time")==expected.time&&result.optString("change")==if(prior.string("announcementId")==null)"initial" else "reschedule"

@Composable
internal fun examTaskExit(dirty:Boolean,pending:Boolean,publish:(NativeTeachingGate?)->Unit,onKeep:()->Unit={}):((()->Unit)->Unit){
    var exit by remember{mutableStateOf<(() -> Unit)?>(null)}
    val latestDirty by rememberUpdatedState(dirty)
    val latestPending by rememberUpdatedState(pending)
    val latestPublish by rememberUpdatedState(publish)
    val latestKeep by rememberUpdatedState(onKeep)
    fun request(action:()->Unit){if(!latestPending&&exit==null){if(latestDirty)exit=action else action()}}
    DisposableEffect(dirty,pending){
        latestPublish(NativeTeachingGate(dirty,pending,::request))
        onDispose{latestPublish(null)}
    }
    exit?.let{action->
        val keep=remember{FocusRequester()}
        LaunchedEffect(keep){withFrameNanos{};runCatching{keep.requestFocus()}}
        fun keepEditing(){exit=null;latestKeep()}
        AlertDialog(onDismissRequest=::keepEditing,title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(onClick={exit=null;action()}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(onClick=::keepEditing,modifier=Modifier.focusRequester(keep)){Text(stringResource(R.string.publish_keep_editing))}})
    }
    return ::request
}

@Composable
private fun ExamScheduleReview(model:IdentityViewModel,item:JSONObject,language:String,refresh:Int,current:Boolean,
    publish:(NativeTeachingGate?)->Unit,cancel:()->Unit,reload:()->Unit,saved:()->Unit){
    val actor=model.session?.actor
    val original=remember{NativeExamScheduleIntent(item.getInt("revision"),item.getString("date"),item.string("time"),item.string("roomId"))}
    var draft by remember{mutableStateOf(original)}
    var preview by remember{mutableStateOf<NativeExamSchedulePreview?>(null)}
    var inFlight by remember{mutableStateOf(false)}
    var notice by remember{mutableStateOf<Int?>(null)}
    var restore by remember{mutableStateOf(false)}
    val operation=rememberCoroutineScope()
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val heading=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(preview!=null){withFrameNanos{};runCatching{heading.requestFocus()}}
    LaunchedEffect(windowFocused,restore){if(windowFocused&&restore){withFrameNanos{};restore=false;runCatching{heading.requestFocus()}}}
    val requestExit=examTaskExit(draft!=original||preview!=null,inFlight,publish){restore=true}
    ActiveTask(preventBack=inFlight)
    val rooms=examRoomRead(model,item.getString("offeringId"),draft.date,refresh,current)
    val choices=(rooms as? AsyncState.WithContent)?.content?.rows.orEmpty()
    val roomCurrent=current&&(rooms as? AsyncState.Ready)?.content?.revision==refresh
    val allowedRoom=nativeExamRoomAllowed(draft.room,original.room.takeIf{draft.date==original.date},choices,roomCurrent)
    val room=choices.firstOrNull{it.getString("id")==draft.room}?:item.optJSONObject("room").takeIf{draft.date==original.date&&draft.room==original.room}
    val valid=current&&actor?.persona==Persona.Teacher&&timetableDate(draft.date)&&validClock(draft.time.orEmpty())&&allowedRoom&&(draft.room==null||room!=null)
    val liveValid by rememberUpdatedState(valid)
    PolishEditor(true) {
        Text(stringResource(R.string.exam_review_schedule),Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
        val review=preview
        if(review!=null){
            PolishGroup{
                Column(Modifier.testTag("exam-announcement-review").padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(isolate(item.getString("title"))+" · "+stringResource(examKindLabel(item.getString("kind"))))
                    Text(familyExamDate(review.draft.date,review.draft.time,language))
                    Text(isolate(review.roomLabel?:examRoomLabel(null,language)))
                    Text(stringResource(R.string.academic_maximum)+" · "+isolate(examNumber(language).format(item.getDouble("maxScore"))))
                }
            }
        }else{
            PolishDateField(R.string.exam_date,draft.date,enabled=!inFlight,adaptiveDialog=true){draft=draft.copy(date=it)}
            Field(R.string.exam_time,draft.time.orEmpty(),editable=!inFlight){raw->
                val clock=raw.take(5).map{if(it.isDigit())it.digitToInt().digitToChar() else it}.joinToString("")
                draft=draft.copy(time=clock.takeIf(String::isNotEmpty))
            }
            if(timetableDate(draft.date))ExamRoomChoices(rooms,draft.room,roomCurrent,!inFlight){draft=draft.copy(room=it)}
            if(!allowedRoom)Text(stringResource(R.string.exam_room_unavailable),color=MaterialTheme.colorScheme.error)
        }
        if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        SchoolButton(stringResource(if(review==null)R.string.exam_teacher_publish else R.string.exam_teacher_confirm),
            enabled=valid&&!inFlight,variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
                if(inFlight||!liveValid)return@SchoolButton
                if(review==null){preview=NativeExamSchedulePreview(draft,room?.let{examRoomLabel(it,language)});notice=null;return@SchoolButton}
                if(review.draft!=draft)return@SchoolButton
                val exact=review.draft
                val body=JSONObject().put("revision",exact.revision).put("date",exact.date).put("time",exact.time?:JSONObject.NULL).put("roomId",exact.room?:JSONObject.NULL)
                inFlight=true;notice=null
                operation.launch{
                    try{
                        model.schoolCommand(attempts,"/academics/exams/${Uri.encode(item.getString("id"))}/announce","POST",body){
                            check(matchingNativeScheduleReceipt(it,item,exact))
                        }
                        if(model.session?.actor==actor)saved()
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(problem:HttpFailure){
                        notice=if(problem.status==409)R.string.conflict else R.string.generic_error
                        if(problem.status in listOf(401,403,404,409))reload()
                    }catch(_:Exception){notice=R.string.generic_error}
                    finally{inFlight=false}
                }
            })
        if(review!=null)TextButton(enabled=!inFlight,onClick={preview=null}){Text(stringResource(R.string.exam_edit))}
        TextButton(enabled=!inFlight,onClick={requestExit(cancel)}){Text(stringResource(R.string.cancel))}
    }
}

private fun examRoomLabel(room:JSONObject?,language:String)=if(room==null)if(language=="de")"Raum nicht festgelegt" else "القاعة غير محددة" else room.getString("code")+" · "+room.getString(if(language=="de")"nameDe" else "nameAr")
@Composable
private fun ExamRoomChoices(rooms:AsyncState<VersionedAcademicScope>,selected:String?,current:Boolean,editable:Boolean,change:(String?)->Unit){
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    Text(stringResource(R.string.exam_room))
    FilterChip(selected==null,enabled=editable,onClick={change(null)},label={Text(examRoomLabel(null,language))})
    AsyncSurface(rooms,SkeletonShape.List){snapshot->
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            snapshot.rows.forEach{room->
                FilterChip(selected==room.getString("id"),enabled=current&&editable,
                    onClick={if(current&&editable)change(room.getString("id"))},label={Text(isolate(examRoomLabel(room,language)))})
            }
        }
    }
}
private fun examGroupHeading(language:String,group:String)=if(language=="de")when(group){"upcoming"->"Anstehende Prüfungen";"history"->"Prüfungsergebnisse";else->"Ergebnis ausstehend"} else when(group){"upcoming"->"الامتحانات القادمة";"history"->"نتائج الامتحانات";else->"بانتظار النتيجة"}
private fun familyExamDate(date:String,time:String?,language:String):String{
    val day=java.time.LocalDate.parse(date).format(java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.MEDIUM).withLocale(Locale.forLanguageTag(language)))
    return isolate(if(time.isNullOrBlank())day else "$day · $time")
}
private val examMaximum=BigDecimal("1000000")
private val clockPattern=Regex("(?:[01][0-9]|2[0-3]):[0-5][0-9]")
private fun validClock(time:String)=time.isEmpty()||clockPattern.matches(time)
private fun examKindLabel(kind:String)=if(kind=="oral")R.string.exam_oral else R.string.exam_written
internal fun examValue(record:JSONObject,key:String)=if(record.isNull(key))null else record.getDouble(key)
private fun examNumber(language:String)=NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).apply{maximumFractionDigits=4}

@Composable
internal fun examPoints(language:String,score:Double?,maximum:Double):String{
    if(score==null)return stringResource(R.string.academic_mark_pending)
    val format=examNumber(language)
    return isolate(format.format(score)+" / "+format.format(maximum))
}
