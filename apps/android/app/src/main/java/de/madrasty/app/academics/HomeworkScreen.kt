package de.madrasty.app.academics

import de.madrasty.app.documents.SelectedScopedDocument
import de.madrasty.app.documents.ScopedAttachmentPicker
import de.madrasty.app.documents.ScopedAttachmentDownload
import de.madrasty.app.documents.stageScopedDocument

import android.net.Uri
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.school.Submit
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.LocalGuardianSelection
import de.madrasty.app.ui.PolishScopeSelector
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.fillMaxWidth
import de.madrasty.app.ui.SkeletonShape
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.comms.HomeworkConversation
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.records
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Notice
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.isolate
import java.text.NumberFormat
import java.util.Locale
import org.json.JSONObject

private fun guardianHomeworkGroups(rows:List<JSONObject>):List<Pair<String,List<JSONObject>>> {
    val priority=Comparator<JSONObject>{a,b->
        val pendingA=a.isNull("score")
        val pendingB=b.isNull("score")
        if(pendingA!=pendingB){if(pendingA)-1 else 1}
        else{
            val byDate=if(pendingA)a.getString("dueOn").compareTo(b.getString("dueOn"))
                else b.getString("dueOn").compareTo(a.getString("dueOn"))
            if(byDate!=0)byDate else a.getString("id").compareTo(b.getString("id"))
        }
    }
    return rows.groupBy{it.getString("subjectId")}.map{(id,group)->id to group.sortedWith(priority)}
        .sortedWith{a,b->priority.compare(a.second.first(),b.second.first()).takeIf{it!=0}?:a.first.compareTo(b.first)}
}

private fun homeworkChildChoice(items:List<ScopeOption>,requested:String?,remembered:String?):ScopeOption? =
    if(requested!=null)items.firstOrNull{it.id==requested}else items.firstOrNull{it.id==remembered}?:items.firstOrNull()

private fun homeworkStaffChoice(items:List<JSONObject>,requested:String?):JSONObject? {
    val scope=items.filter{it.optBoolean("canPlan")||it.optBoolean("canGrade")}
    return if(requested!=null)scope.firstOrNull{it.getString("id")==requested}else scope.firstOrNull()
}
private fun nativeHomeworkPath(child:String?,offering:String?):String? = when{
    child!=null&&offering==null->"/academics/homework?limit=25&childId=${Uri.encode(child)}"
    offering!=null&&child==null->"/academics/homework?limit=25&offeringId=${Uri.encode(offering)}"
    else->null
}
private fun nativeHomeworkRows(rows:List<JSONObject>,offering:String?,guardian:Boolean):List<JSONObject>{
    val accepted=linkedMapOf<String,JSONObject>()
    for(row in rows){
        val id=row.optString("id")
        val previous=accepted[id]
        if(id.isBlank()||offering!=null&&row.optString("offeringId")!=offering||
            guardian&&(row.opt("canEdit")!=false||row.opt("canGrade")!=false||!row.isNull("rosterCount"))||
            !timetableDate(row.optString("dueOn"))||previous!=null&&previous.optInt("revision")!=row.optInt("revision"))
            throw HttpFailure(404,"not_found")
        if(previous==null)accepted[id]=row
    }
    return accepted.values.toList()
}
private data class HomeworkOrigin(val opener:String,val offset:Int)
private data class HomeworkDetailProof(val item:JSONObject,val revision:Int)

@Composable
fun HomeworkScreen(
    model:IdentityViewModel,persona:Persona,initialChild:String?,initialWork:String?,openLesson:(String?,String)->Unit,openGrades:(String)->Unit,openThread:(String)->Unit,close:()->Unit,
    initialOffering:String?=null,initialCreate:Boolean=false,
){
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    val actor=model.session?.actor
    var refresh by remember(actor){mutableStateOf(0)}
    var homeworkDetailBack by remember(actor){mutableStateOf<(() -> Unit)?>(null)}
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
        val action=homeworkDetailBack?:close
        val guard=draftGate
        if(guard!=null)guard.requestExit(action)else action()
    }
    BackHandler(onBack=::returnHome)
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val spacing=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(spacing),
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            PolishDetailHeader(R.string.homework_title,::returnHome,backEnabled=draftGate?.pending!=true)
            if(actor?.persona==persona)key(actor){
                if(persona==Persona.Guardian)FamilyHomework(model,language,initialChild,initialWork,refresh,openLesson,openThread,scroll){homeworkDetailBack=it}
                else if(persona==Persona.Teacher)StaffHomework(model,language,initialWork,refresh,openLesson,openGrades,scroll,
                    draftGate,{draftGate=it},{refresh++},initialOffering=initialOffering,initialCreate=initialCreate){homeworkDetailBack=it}
            }
        }
    }
}

@Composable
private fun FamilyHomework(model:IdentityViewModel,language:String,initialChild:String?,initialWork:String?,refresh:Int,
    openLesson:(String?,String)->Unit,openThread:(String)->Unit,scroll:ScrollState,detailBack:((() -> Unit)?)->Unit){
    val actor=model.session?.actor
    val remembered=LocalGuardianSelection.current
    var requested by remember(actor,initialChild){mutableStateOf(initialChild)}
    var originalChild by remember(actor,initialChild,initialWork){mutableStateOf(initialChild)}
    var switched by remember(actor,initialChild){mutableStateOf(false)}
    val linked=scheduleRead("/me/children?limit=100",refresh,{readAcademicChildCatalog(model,refresh)},retainConfirmed=true,retainedScope=actor)
    val current=(linked as? AsyncState.Ready)?.content?.revision==refresh
    AsyncSurface(linked,SkeletonShape.Roster){result->
        val choices=result.rows.map{ScopeOption(it.getString("id"),it.getString("displayName"))}
        val id=homeworkChildChoice(choices,requested,remembered.id)?.id
        LaunchedEffect(current,id,remembered.id){
            if(current&&id!=null){
                if(!switched&&originalChild==null&&initialWork!=null)originalChild=id
                if(remembered.id!=id)remembered.remember(id)
            }
        }
        LaunchedEffect(id){if(switched&&id!=null)scroll.scrollTo(0)}
        if(choices.isNotEmpty())GuardianChildPicker(choices,id,stringResource(R.string.nav_children),enabled=current){next->
            if(current&&id!=next&&choices.any{it.id==next}){requested=next;switched=true}
        }
        if(id!=null)key(id){
            HomeworkList(model,language,id,null,if(!switched&&(originalChild==null||id==originalChild))initialWork else null,refresh,
                openLesson,{},openThread,scopeCurrent=current,scroll=scroll,detailBack=detailBack)
        }else if(current&&requested!=null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else if(current)AsyncSurface<Nothing>(AsyncState.Empty()){}
    }
}

@Composable
private fun StaffHomework(model:IdentityViewModel,language:String,initial:String?,refresh:Int,openLesson:(String?,String)->Unit,
    openGrades:(String)->Unit,scroll:ScrollState,gate:NativeTeachingGate?,publish:(NativeTeachingGate?)->Unit,refreshScope:()->Unit,
    initialOffering:String?=null,initialCreate:Boolean=false,detailBack:((() -> Unit)?)->Unit){
    val actor=model.session?.actor
    var selected by remember(actor,initialOffering){mutableStateOf(initialOffering)}
    var createConsumed by remember(actor,initialOffering){mutableStateOf(false)}
    var retained by remember(actor){mutableStateOf<JSONObject?>(null)}
    val available=scheduleRead("/academics/offerings",refresh,{VersionedAcademicScope(model.records(it),refresh)},retainConfirmed=true,retainedScope=actor)
    val subjects=academicRead("/academics/subjects?limit=100",refresh){model.records(it)}
    val options=(available as? AsyncState.WithContent)?.content?.rows.orEmpty().filter{it.optBoolean("canPlan")||it.optBoolean("canGrade")}
    val current=(available as? AsyncState.Ready)?.content?.revision==refresh
    val active=homeworkStaffChoice(options,selected)
    val id=active?.getString("id")
    LaunchedEffect(current,id){
        if(current&&active!=null){
            retained=active
            if(initial==null&&selected==null)selected=id
        }
    }
    AsyncSurface(available,SkeletonShape.Roster){
        val names=(subjects as? AsyncState.Ready)?.content.orEmpty()
        fun label(item:JSONObject):String{
            val subject=names.firstOrNull{it.getString("id")==item.getString("subjectId")}
            val name=subject?.optString(if(language=="ar")"nameAr" else "nameDe")
            return listOfNotNull(name?.let(::isolate),offeringLabel(item,language)).joinToString(" · ")
        }
        if(options.isNotEmpty()){
            Text(stringResource(R.string.academic_context),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            active?.let{Text(label(it),Modifier.testTag("homework-selected-course-${it.getString("id")}"))}
            if(current&&gate?.pending!=true)PolishScopeSelector(options.map{ScopeOption(it.getString("id"),label(it))},id){choice->
                if(choice!=id&&options.any{it.getString("id")==choice}){
                    val action={createConsumed=true;selected=choice}
                    if(gate!=null)gate.requestExit(action)else action()
                }
            }
        }
        if(current&&(active==null&&selected!=null||initialCreate&&!createConsumed&&active?.optBoolean("canPlan")!=true))AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else if(current&&options.isEmpty()&&initial==null)Notice(stringResource(R.string.homework_no_assignment))
    }
    val offer=active?:retained?.takeIf{gate?.dirty==true||gate?.pending==true}
    if(offer!=null||selected==null&&initial!=null)key(offer?.getString("id")){
        HomeworkList(model,language,null,offer,if(selected==null)initial else null,refresh,openLesson,openGrades,{},
            scopeCurrent=current&&(offer==null||offer.getString("id")==id),scroll=scroll,
            detailBack=detailBack,publish=publish,refreshScope=refreshScope,
            initialCreate=initialCreate&&!createConsumed&&offer?.getString("id")==initialOffering,consumeCreate={createConsumed=true})
    }
}

@Composable
private fun HomeworkList(
    model:IdentityViewModel,language:String,child:String?,offering:JSONObject?,initial:String?,refresh:Int,openLesson:(String?,String)->Unit,openGrades:(String)->Unit,openThread:(String)->Unit,
    scopeCurrent:Boolean,scroll:ScrollState,detailBack:((() -> Unit)?)->Unit,publish:(NativeTeachingGate?)->Unit={},refreshScope:()->Unit={},
    initialCreate:Boolean=false,consumeCreate:()->Unit={},
){
    val actor=model.session?.actor
    val offeringId=offering?.getString("id")
    var work by remember(actor,initial){mutableStateOf(initial)}
    var collapsed by remember(actor,child){mutableStateOf(setOf<String>())}
    var subjectFilter by remember(actor,child){mutableStateOf("")}
    var adding by remember(actor){mutableStateOf(false)}
    var version by remember(actor){mutableStateOf(0)}
    var saved by remember(actor){mutableStateOf<Int?>(null)}
    var expectedOffering by remember(actor){mutableStateOf<String?>(null)}
    var origin by remember(actor){mutableStateOf<HomeworkOrigin?>(null)}
    var returning by remember(actor){mutableStateOf<HomeworkOrigin?>(null)}
    val title=remember{FocusRequester()}
    val id=work
    val requested=refresh+version
    var listRevision by remember(actor,child,offeringId){mutableStateOf<Int?>(null)}
    LaunchedEffect(scopeCurrent,requested){if(scopeCurrent)listRevision=requested}
    val path=listRevision?.let{nativeHomeworkPath(child,offeringId)}
    val history=teachingPager(model,path.orEmpty(),offeringId.orEmpty(),listRevision?:requested,path!=null,
        mergePages={first,last->nativeHomeworkRows(first+last,offeringId,child!=null)}){nativeHomeworkRows(it,offeringId,child!=null)}
    val homeworkCurrent=scopeCurrent&&listRevision==requested&&history.current&&!history.morePending
    val homeworkCreateReady=actor?.persona==Persona.Teacher&&offeringId!=null&&offering.optBoolean("canPlan")&&homeworkCurrent
    val schoolDay=scheduleRead(child?.takeIf{scopeCurrent}?.let{"/school/timetable?view=today&childId=${Uri.encode(it)}"},requested,{model.timetableObject(it)},retainedScope=actor)
    val familySchoolDay=if(scopeCurrent)(schoolDay as? AsyncState.Ready)?.content?.string("date")?.takeIf(::timetableDate)else null

    var createConsumed by remember(actor,offeringId){mutableStateOf(false)}
    LaunchedEffect(initialCreate,homeworkCreateReady){
        if(initialCreate&&homeworkCreateReady&&!createConsumed&&work==null){
            createConsumed=true;consumeCreate();adding=true;saved=null
        }
    }
    val latestBack by rememberUpdatedState(detailBack)
    fun returnList(){
        work=null;expectedOffering=null;adding=false;saved=null;returning=origin;origin=null
    }
    DisposableEffect(id,adding){
        val owns=id!=null||adding
        if(owns)latestBack(::returnList)
        onDispose{if(owns)latestBack(null)}
    }
    saved?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    if(id!=null){
        val itemPath="/academics/homework/${Uri.encode(id)}"+(child?.let{"?childId=${Uri.encode(it)}"}?:"")
        val stable=listRevision
        val read=scheduleRead(if(stable!=null)itemPath else null,stable?:requested,fetch={url->
            val value=model.timetableObject(url)
            if(value.optString("id")!=id)throw HttpFailure(404,"not_found")
            HomeworkDetailProof(nativeHomeworkRows(listOf(value),expectedOffering,child!=null).single(),stable?:requested)
        },retainConfirmed=true,retainedScope=actor)
        val detailCurrent=scopeCurrent&&(read as? AsyncState.Ready)?.content?.revision==requested
        AsyncSurface(read,SkeletonShape.Detail){receipt->
            key(id){HomeworkDetails(model,receipt.item,language,child,openLesson,openGrades,openThread,detailCurrent,publish,{version++;refreshScope()}){changed->
                version++;saved=if(changed)R.string.saved else R.string.homework_unchanged
            }}
        }
        return
    }
    if(adding&&offeringId!=null){
        HomeworkForm(model,offeringId,language,null,::returnList,homeworkCreateReady,publish,{version++;refreshScope()},
            offeringCaption=offering?.let{offeringLabel(it,language)}){created,_->
            expectedOffering=offeringId;work=created;adding=false;version++;saved=R.string.saved
        }
        return
    }
    if(path==null)return
    val rows=(history.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    LaunchedEffect(homeworkCurrent,returning,rows,homeworkCreateReady){
        val previous=returning?:return@LaunchedEffect
        val missing=if(previous.opener=="create")!homeworkCreateReady else rows.none{it.getString("id")==previous.opener}
        if(homeworkCurrent&&missing){
            withFrameNanos{};runCatching{title.requestFocus()};withFrameNanos{}
            scroll.scrollTo(previous.offset.coerceIn(0,scroll.maxValue));returning=null
        }
    }
    Text(stringResource(R.string.homework_title),Modifier.focusRequester(title).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(actor?.persona==Persona.Teacher&&offering?.optBoolean("canPlan")==true)
        SchoolButton(stringResource(R.string.homework_new),enabled=homeworkCreateReady,variant=SchoolButtonVariant.Primary,
            modifier=homeworkFocus("create",returning,homeworkCreateReady,scroll){returning=null},onClick={
                if(homeworkCreateReady){origin=HomeworkOrigin("create",scroll.value);adding=true;saved=null}
            })
    if(rows.isNotEmpty()&&!homeworkCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(history.state,SkeletonShape.Records){page->
        if(page.data.isEmpty()&&homeworkCurrent){
            if(actor?.persona==Persona.Teacher&&offeringId!=null)Notice(stringResource(R.string.homework_no_class_entries))
            else AsyncSurface<Nothing>(AsyncState.Empty()){}
        }
        fun open(item:JSONObject){
            if(!homeworkCurrent)return
            val key=item.getString("id");origin=HomeworkOrigin(key,scroll.value);expectedOffering=offeringId;work=key;saved=null
        }
        // Preserve the approved subject disclosure; prioritize the actual
        // unassessed work by due date; recorded submissions are distinct from grades.
        if(child!=null){
            if(page.nextCursor!=null)Text(if(language=="ar")"لا تزال هناك واجبات أخرى." else "Weitere Aufgaben sind verfügbar.",style=MaterialTheme.typography.bodySmall)
            if(page.data.isNotEmpty()){
                val subjectChoices=listOf(ScopeOption("",if(language=="ar")"كل المواد" else "Alle Fächer"))+guardianHomeworkGroups(page.data).map{(subjectId,items)->ScopeOption(subjectId,items.first().getString(if(language=="ar")"subjectNameAr" else "subjectNameDe"))}
                PolishScopeSelector(subjectChoices,subjectFilter){subjectFilter=it}
            }
            listOf("today","past","upcoming","unassessed","received","assessed").forEach{kind->
                val phase=page.data.filter{row->(subjectFilter.isEmpty()||row.getString("subjectId")==subjectFilter)&& (if(!row.isNull("score"))"assessed" else if(row.optJSONObject("submission")?.optString("state")=="received")"received" else if(familySchoolDay==null)"unassessed" else if(row.getString("dueOn")==familySchoolDay)"today" else if(row.getString("dueOn")<familySchoolDay)"past" else "upcoming")==kind}
                if(phase.isNotEmpty())Text(when(kind){"today"->if(language=="ar")"المطلوب اليوم" else "Heute fällig";"past"->if(language=="ar")"مواعيد مضت" else "Vergangene Abgabetermine";"upcoming"->if(language=="ar")"الواجبات القادمة" else "Kommende Aufgaben";"assessed"->stringResource(R.string.homework_assessed_history);"received"->stringResource(R.string.homework_received_pending);else->if(language=="ar")"الواجبات المفتوحة" else "Offene Aufgaben"},
                    Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                guardianHomeworkGroups(phase).forEach{(subjectId,group)->
            val subject=group.first().getString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
            val groupKey=kind+":"+subjectId
            val expanded=groupKey !in collapsed
            val disclosure=stringResource(if(expanded)R.string.school_section_expanded else R.string.school_section_collapsed)
            val arrow=if(expanded)"⌄" else if(LocalLayoutDirection.current==LayoutDirection.Rtl)"‹" else "›"
            TextButton(onClick={collapsed=if(expanded)collapsed+groupKey else collapsed-groupKey},
                modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).semantics{stateDescription=disclosure;heading()}){
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                    Box(Modifier.weight(1f)){Text(isolate(subject)+" · "+NumberFormat.getIntegerInstance(Locale.forLanguageTag(language)).format(group.size))}
                    Text(arrow,Modifier.clearAndSetSemantics{})
                }
            }
            if(expanded)PolishGroup{
                group.forEachIndexed{index,item->
                    val key=item.getString("id")
                    key(key){
                        if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                        val date=reportDate(item.getString("dueOn"),language)
                        val score=if(item.isNull("score"))stringResource(R.string.academic_mark_pending)else{
                            val formatter=NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).apply{maximumFractionDigits=1}
                            formatter.format(item.getDouble("score"))+" / "+formatter.format(20)
                        }
                        val dueContext=if(item.isNull("score")&&familySchoolDay!=null)when{
                            item.getString("dueOn")<familySchoolDay->stringResource(R.string.homework_due_passed)
                            item.getString("dueOn")==familySchoolDay->stringResource(R.string.homework_due_today)
                            else->stringResource(R.string.homework_due_upcoming)
                        }else null
                        PolishRow(title=isolate(item.getString("title")),subtitle=listOfNotNull(isolate(date),isolate(score),dueContext,stringResource(homeworkSubmissionLabel(item.optJSONObject("submission")?.optString("state")))).joinToString(" · "),enabled=homeworkCurrent,
                            modifier=homeworkFocus(key,returning,homeworkCurrent,scroll){returning=null},onClick={open(item)})
                    }
                }
            }
                }
            }
        }else if(page.data.isNotEmpty())PolishGroup {
            page.data.forEachIndexed{index,item->
                val key=item.getString("id")
                key(key){
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    PolishRow(title=isolate(item.getString("title")),
                        subtitle=isolate(item.getString(if(language=="ar")"subjectNameAr" else "subjectNameDe"))+" · "+isolate(reportDate(item.getString("dueOn"),language)),
                        enabled=homeworkCurrent,modifier=homeworkFocus(key,returning,homeworkCurrent,scroll){returning=null},onClick={open(item)})
                }
            }
        }
        if(page.nextCursor!=null)Submit(homeworkCurrent,R.string.staff_more,success=null){history.more()}
        if(history.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    }
}

@Composable
private fun homeworkFocus(id:String,returning:HomeworkOrigin?,current:Boolean,scroll:ScrollState,restored:()->Unit):Modifier{
    val focus=remember(id){FocusRequester()}
    LaunchedEffect(returning,current){
        if(current&&returning?.opener==id){
            withFrameNanos{};runCatching{focus.requestFocus()};withFrameNanos{}
            scroll.scrollTo(returning.offset.coerceIn(0,scroll.maxValue));restored()
        }
    }
    return Modifier.focusRequester(focus)
}

private data class NativeHomeworkActions(val lesson:Boolean,val conversation:Boolean,val grade:Boolean,val edit:Boolean)
private fun nativeHomeworkActions(item:JSONObject,child:String?,teacher:Boolean,current:Boolean) =
    NativeHomeworkActions(current&&item.string("lessonId")!=null,current&&child!=null&&!teacher,
        current&&child==null&&teacher&&item.optBoolean("canGrade"),current&&child==null&&teacher&&item.optBoolean("canEdit"))

private fun nativeHomeworkEditCurrent(baseline:JSONObject,item:JSONObject,current:Boolean,teacher:Boolean):Boolean =
    current&&teacher&&item.optBoolean("canEdit")&&baseline.getString("id")==item.getString("id")&&
        baseline.getString("offeringId")==item.getString("offeringId")&&baseline.getInt("revision")==item.getInt("revision")

@Composable
private fun HomeworkDetails(
    model:IdentityViewModel,item:JSONObject,language:String,child:String?,openLesson:(String?,String)->Unit,openGrades:(String)->Unit,
    openThread:(String)->Unit,current:Boolean,publish:(NativeTeachingGate?)->Unit,reload:()->Unit,changed:(Boolean)->Unit,
){
    val actor=model.session?.actor
    val teacher=actor?.persona==Persona.Teacher
    val id=item.getString("id")
    var editing by remember(actor,id){mutableStateOf<JSONObject?>(null)}
    var contactPending by remember(actor,id){mutableStateOf(false)}
    var restore by remember(actor,id){mutableStateOf(false)}
    var firstFocus by remember(actor,id){mutableStateOf(false)}
    val heading=remember{FocusRequester()}
    val editOpener=remember{FocusRequester()}
    val latestPublish by rememberUpdatedState(publish)
    val actions=nativeHomeworkActions(item,child,teacher,current&&!contactPending&&editing==null)
    LaunchedEffect(current,restore,actions.edit){
        if(restore){
            withFrameNanos{};runCatching{(if(actions.edit)editOpener else heading).requestFocus()};restore=false
        }else if(current&&!firstFocus){withFrameNanos{};firstFocus=runCatching{heading.requestFocus()}.getOrDefault(false)}
    }
    DisposableEffect(actor,id){
        onDispose{if(contactPending)latestPublish(null)}
    }
    if(contactPending)ActiveTask(preventBack=true)
    PolishGroup {
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(isolate(item.getString("title")),Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
            val schoolClass=item.getString(if(language=="ar")"classNameAr" else "classNameDe")
            val subject=item.getString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
            Text(listOf(subject,item.getString("classCode"),schoolClass,
                reportDate(item.getString("yearStart"),language)+" – "+reportDate(item.getString("yearEnd"),language))
                .joinToString(" · ",transform=::isolate))
            Text(stringResource(R.string.homework_issued)+" · "+isolate(reportDate(item.getString("issuedOn"),language)))
            Text(stringResource(R.string.homework_due)+" · "+isolate(reportDate(item.getString("dueOn"),language)))
            Text(stringResource(R.string.homework_instructions),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            Text(isolate(item.getString("instructions")),style=MaterialTheme.typography.bodyLarge)
            if(current)item.optJSONObject("document")?.let{ScopedAttachmentDownload(model,language,"homework",id,child,it)}
        }
    }
    if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(actions.lesson)item.string("lessonId")?.let{lesson->
        TextButton(onClick={openLesson(child,lesson)}){Text(stringResource(R.string.homework_open_lesson))}
    }
    if(child!=null){
        Text(stringResource(homeworkSubmissionLabel(item.optJSONObject("submission")?.optString("state"))),style=MaterialTheme.typography.bodyMedium)
        FamilyHomeworkResult(item,language)
        if(actions.conversation||contactPending&&current)HomeworkConversation(model,id,current=current,onPending={pending->
            contactPending=pending
            if(pending)latestPublish(NativeTeachingGate(false,true){})else latestPublish(null)
        },open=openThread)
    }else if(item.opt("rosterCount") is Number){
        val count=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language)).format(item.getInt("rosterCount"))
        Text(stringResource(R.string.homework_roster)+" · "+isolate(count))
    }
    if(actions.grade)TextButton(onClick={openGrades(id)}){Text(stringResource(R.string.gradebook_sheet))}
    val editBaseline=editing
    if(teacher&&editBaseline!=null){
        fun closeEdit(){editing=null;restore=true}
        HomeworkForm(model,editBaseline.getString("offeringId"),language,item=editBaseline,cancel=::closeEdit,
            current=nativeHomeworkEditCurrent(editBaseline,item,current,teacher),publish=publish,reload=reload){_,didChange->closeEdit();changed(didChange)}
    }else if(teacher&&item.optBoolean("canEdit"))TextButton(enabled=actions.edit,modifier=Modifier.focusRequester(editOpener),
        onClick={if(actions.edit)editing=item}){Text(stringResource(R.string.homework_edit))}
    TextButton(enabled=!contactPending&&editing==null,onClick=reload){Text(stringResource(R.string.curriculum_refresh))}
}

@Composable
private fun FamilyHomeworkResult(item:JSONObject,language:String){
    item.string("joinedOn")?.let{Text(stringResource(R.string.homework_joined)+" · "+isolate(reportDate(it,language)))}
    if(item.optBoolean("addedLater"))Text(stringResource(R.string.homework_added_later))
    if(item.isNull("score"))Text(stringResource(R.string.academic_mark_pending))
    else{
        val format=NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).apply{maximumFractionDigits=1}
        Text(stringResource(R.string.homework_score)+" · "+isolate(format.format(item.getDouble("score"))))
    }
    item.string("feedback")?.takeIf(String::isNotBlank)?.let{feedback->
        Text(stringResource(R.string.homework_feedback),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        Text(isolate(feedback))
    }
}

private fun matchingNativeHomeworkReceipt(output:JSONObject,offering:String,body:JSONObject,original:JSONObject?):Boolean{
    if(output.optString("id").isBlank()||output.optString("offeringId")!=offering)return false
    fun matches(row:JSONObject)=listOf("title","instructions","issuedOn","dueOn","lessonId").all{row.string(it)==body.string(it)}
    val base=original?.optInt("revision",-1)
    if(body.has("documentId")&&output.optJSONObject("document")?.optString("id")!=body.string("documentId"))return false
    val revision=if(original==null)1 else (base?:-1)+(if(matches(original)&&!body.has("documentId"))0 else 1)
    return matches(output)&&output.opt("revision") is Number&&output.optDouble("revision")==revision.toDouble()&&
        (original==null||output.optString("id")==original.optString("id"))
}

@Composable
private fun HomeworkForm(model:IdentityViewModel,offering:String,language:String,item:JSONObject?,cancel:()->Unit,
    current:Boolean=true,publish:(NativeTeachingGate?)->Unit={},reload:()->Unit={},offeringCaption:String?=null,saved:(String,Boolean)->Unit){
    val actor=model.session?.actor
    var title by remember{mutableStateOf(item?.string("title").orEmpty())}
    var instructions by remember{mutableStateOf(item?.string("instructions").orEmpty())}
    var issue by remember{mutableStateOf(item?.string("issuedOn").orEmpty())}
    var due by remember{mutableStateOf(item?.string("dueOn").orEmpty())}
    var initialIssue by remember{mutableStateOf(item?.string("issuedOn").orEmpty())}
    var initialDue by remember{mutableStateOf(item?.string("dueOn").orEmpty())}
    var dateEdited by remember{mutableStateOf(false)}
    var lesson by remember{mutableStateOf(item?.string("lessonId"))}
    var attachment by remember(actor){mutableStateOf<SelectedScopedDocument?>(null)}
    var removedDocument by remember(actor){mutableStateOf(false)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var inFlight by remember{mutableStateOf(false)}
    var exit by remember{mutableStateOf<(() -> Unit)?>(null)}
    var notice by remember{mutableStateOf<Int?>(null)}
    val coroutine=rememberCoroutineScope()
    val editorHeading=remember{FocusRequester()}
    var restoreEditor by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(editorHeading){withFrameNanos{};runCatching{editorHeading.requestFocus()}}
    LaunchedEffect(windowFocused,restoreEditor){
        if(windowFocused&&restoreEditor){withFrameNanos{};restoreEditor=false;runCatching{editorHeading.requestFocus()}}
    }
    val latestPublish by rememberUpdatedState(publish)
    val dirty=title!=item?.string("title").orEmpty()||instructions!=item?.string("instructions").orEmpty()||
        issue!=initialIssue||due!=initialDue||lesson!=item?.string("lessonId")||attachment!=null||removedDocument
    val latestDirty by rememberUpdatedState(dirty)
    fun requestExit(action:()->Unit){if(!inFlight&&exit==null){if(latestDirty)exit=action else action()}}
    DisposableEffect(dirty,inFlight){
        latestPublish(NativeTeachingGate(dirty,inFlight,::requestExit))
        onDispose{latestPublish(null)}
    }
    val schoolDay=scheduleRead("/school/timetable?view=today".takeIf{item==null&&current&&!dateEdited},0,{model.timetableObject(it)},retainedScope=actor)
    val today=(schoolDay as? AsyncState.Ready)?.content?.string("date")?.takeIf(::timetableDate)
    val plans=teachingPager(model,"/academics/lessons?offeringId=${Uri.encode(offering)}&limit=20",offering,0,current)
    val planPage=(plans.state as? AsyncState.Ready)?.content
    val choices=(plans.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    val available=plans.current&&!plans.morePending
    val nextDate=if(today!=null&&available&&!plans.moreError&&planPage!=null&&planPage.nextCursor==null&&choices.all{it.optString("offeringId")==offering})
        choices.filter{it.has("latestDeliveryDate")&&it.isNull("latestDeliveryDate")}.mapNotNull{it.string("plannedDate")?.takeIf{date->timetableDate(date)&&date>today}}.minOrNull()
        else null
    LaunchedEffect(today,nextDate,current){
        if(item==null&&current&&!dateEdited&&today!=null){
            if(issue.isBlank()){issue=today;initialIssue=today}
            if(due.isBlank()&&nextDate!=null){due=nextDate;initialDue=nextDate}
        }
    }
    ActiveTask(preventBack=inFlight)
    PolishGroup{
        Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(stringResource(if(item==null)R.string.homework_new else R.string.homework_edit),
                Modifier.focusRequester(editorHeading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
            if(item==null&&offeringCaption!=null)Text(offeringCaption)
            Field(R.string.homework_label,title,editable=!inFlight){title=it.take(200)}
            AcademicLongField(R.string.homework_instructions,instructions,12000,enabled=!inFlight){instructions=it}
            PolishDateField(R.string.homework_issued,issue,enabled=!inFlight,adaptiveDialog=true){dateEdited=true;issue=it}
            PolishDateField(R.string.homework_due,due,enabled=!inFlight,adaptiveDialog=true,
                errorMessage=if(timetableDate(issue)&&timetableDate(due)&&issue>due)stringResource(R.string.history_invalid_range)else null){dateEdited=true;due=it}
            TextButton(enabled=!inFlight,onClick={lesson=null}){Text(stringResource(R.string.academic_no_plan))}
            if(item==null&&today!=null)Text(if(language=="ar")"يمكن تعديل التاريخين المقترحين." else "Die vorgeschlagenen Daten können geändert werden.")
            if(timetableDate(issue)){
                Text(stringResource(R.string.homework_family_visibility)+" · "+isolate(reportDate(issue,language)),style=MaterialTheme.typography.titleMedium)
                Text(stringResource(R.string.homework_family_visibility_explanation),style=MaterialTheme.typography.bodyMedium)
            }

            AsyncSurface(plans.state,SkeletonShape.List){page->
                if(available&&!inFlight&&choices.isNotEmpty())PolishScopeSelector(choices.map{entry->
                    val label=entry.getString(if(language=="ar")"titleAr" else "titleDe").ifBlank{entry.getString(if(language=="ar")"titleDe" else "titleAr")}
                    ScopeOption(entry.getString("id"),label)
                },lesson){key->if(available&&choices.any{it.getString("id")==key})lesson=key}
                if(page.nextCursor!=null)Submit(available&&!inFlight,R.string.staff_more,success=null){plans.more()}
                if(plans.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            }
            ScopedAttachmentPicker(model,language,attachment,if(removedDocument)null else item?.optJSONObject("document"),current&&!inFlight,{attachment=it},{removedDocument=item?.optJSONObject("document")!=null})
            val linkAllowed=lesson==null||lesson==item?.string("lessonId")||available&&choices.any{it.getString("id")==lesson}
            val canSave=current&&actor?.persona==Persona.Teacher&&title.isNotBlank()&&instructions.isNotBlank()&&timetableDate(issue)&&timetableDate(due)&&issue<=due&&linkAllowed
            val ready by rememberUpdatedState(canSave)
            if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
            SchoolButton(stringResource(R.string.homework_save),enabled=canSave&&!inFlight&&exit==null,variant=SchoolButtonVariant.Primary,
                busy=inFlight,reserveBusy=true,onClick={
                    if(inFlight||!ready||exit!=null)return@SchoolButton
                    val body=JSONObject().put("title",title.trim()).put("instructions",instructions.trim())
                        .put("issuedOn",issue).put("dueOn",due).put("lessonId",lesson?:JSONObject.NULL)
                    inFlight=true;notice=null
                    coroutine.launch{
                        try{
                            val doc=attachment?.let{stageScopedDocument(model,"homework",offering,issue,it)}
                            if(doc!=null)body.put("documentId",doc) else if(removedDocument)body.put("documentId",JSONObject.NULL)
                            check(model.session?.actor==actor)
                            val verify:(JSONObject)->Unit={check(matchingNativeHomeworkReceipt(it,offering,body,item))}
                            val result=if(item==null)model.schoolCommand(attempts,"/academics/homework","POST",body.put("offeringId",offering),verify)
                            else model.schoolCommand(attempts,"/academics/homework/${Uri.encode(item.getString("id"))}","PATCH",body.put("revision",item.getInt("revision")),verify)
                            if(model.session?.actor==actor)saved(result.getString("id"),item==null||result.getInt("revision")!=item.getInt("revision"))
                        }catch(cancelled:CancellationException){throw cancelled}
                        catch(error:HttpFailure){
                            notice=if(error.status==409)R.string.conflict else R.string.generic_error
                            if(error.status in listOf(401,403,404,409))reload()
                        }catch(_:Exception){notice=R.string.generic_error}
                        finally{inFlight=false}
                    }
                })
            TextButton(enabled=!inFlight,onClick={requestExit(cancel)}){Text(stringResource(R.string.cancel))}
        }
    }
    exit?.let{action->
        val keep=remember{FocusRequester()}
        LaunchedEffect(keep){withFrameNanos{};runCatching{keep.requestFocus()}}
        fun keepEditing(){exit=null;restoreEditor=true}
        AlertDialog(onDismissRequest=::keepEditing,title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(onClick={exit=null;action()}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(onClick=::keepEditing,modifier=Modifier.focusRequester(keep)){Text(stringResource(R.string.publish_keep_editing))}})
    }
}
