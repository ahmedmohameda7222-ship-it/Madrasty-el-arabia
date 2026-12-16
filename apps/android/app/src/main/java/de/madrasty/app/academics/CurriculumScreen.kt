package de.madrasty.app.academics

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ActiveTask
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.ui.graphics.Color
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.records
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.LocalGuardianSelection
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.PolishScopeSelector
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolSubmit
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.isolate
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private data class NativeCurriculumGroup(val id:String,val className:JSONObject,var current:Boolean,val subjects:MutableList<JSONObject>)

private fun guardianCurriculumChild(items:List<ScopeOption>,requested:String?,remembered:String?):ScopeOption? =
    if(requested!=null)items.firstOrNull{it.id==requested}
    else items.firstOrNull{it.id==remembered}?:items.firstOrNull()

private fun nativeCurriculumGroups(items:List<JSONObject>):List<NativeCurriculumGroup>{
    val groups=linkedMapOf<String,NativeCurriculumGroup>()
    val ids=mutableSetOf<String>()
    for(item in items){
        if(!ids.add(item.getString("id"))||!item.has("currentEnrollment")||item.opt("currentEnrollment") !is Boolean||
            listOf("canPlan","canPublish","canLog","canGrade").any{item.optBoolean(it)})throw HttpFailure(404,"not_found")
        val id=item.getString("yearId")+"/"+item.getString("classId")
        val existing=groups[id]
        val current=item.getBoolean("currentEnrollment")
        if(existing==null)groups[id]=NativeCurriculumGroup(id,item,current,mutableListOf(item))
        else{
            if(listOf("classCode","yearStart","yearEnd").any{item.getString(it)!=existing.className.getString(it)})
                throw HttpFailure(404,"not_found")
            existing.current=existing.current||current
            existing.subjects.add(item)
        }
    }
    return groups.values.toList()
}

private fun nativeCurriculumGroup(groups:List<NativeCurriculumGroup>,requested:String?):NativeCurriculumGroup? =
    if(requested!=null)groups.firstOrNull{it.id==requested}else groups.firstOrNull{it.current}?:groups.firstOrNull()

private fun confirmedCurriculumLesson(value:JSONObject,lesson:String,offering:String?):JSONObject{
    if(value.optString("id")!=lesson||offering!=null&&value.optString("offeringId")!=offering)throw HttpFailure(404,"not_found")
    return value
}

private fun nativeGuardianHistoryRows(items:List<JSONObject>,offering:String):List<JSONObject>{
    val published=linkedMapOf<String,JSONObject>()
    for(row in items){
        val id=row.optString("id")
        val publication=row.optString("publicationId")
        val revision=row.optInt("publishedRevision",-1)
        val publishedAt=row.optString("publishedAt")
        if(id.isBlank()||row.optString("offeringId")!=offering||publication.isBlank()||revision<1||
            row.opt("publishedRevision") !is Number||row.optDouble("publishedRevision")!=revision.toDouble()||
            runCatching{Instant.parse(publishedAt)}.isFailure||row.opt("canEdit")!=false||row.opt("canPublish")!=false||
            listOf("plannedDate","latestDeliveryDate").any{field->row.string(field)?.let{!timetableDate(it)}==true})
            throw HttpFailure(404,"not_found")
        val previous=published[id]
        if(previous!=null&&(previous.getString("publicationId")!=publication||previous.getInt("publishedRevision")!=revision))
            throw HttpFailure(404,"not_found")
        if(previous==null)published[id]=row
    }
    return published.values.toList()
}

private data class GuardianHistoryLease(val offering:String,val revision:Int)

private fun guardianHistoryLeaseFor(previous:GuardianHistoryLease?,offering:String?,revision:Int,current:Boolean):GuardianHistoryLease? =
    if(current&&offering!=null)GuardianHistoryLease(offering,revision)else previous?.takeIf{it.offering==offering}

private data class LessonDetailRevision(val value:JSONObject,val revision:Int)

private fun nativeGuardianLessonPublished(value:JSONObject):Boolean{
    val draft=value.optDouble("revision")
    val published=value.optDouble("publishedRevision")
    return value.opt("revision") is Number&&value.opt("publishedRevision") is Number&&draft.isFinite()&&
        draft>=1&&draft==draft.toInt().toDouble()&&published==draft&&
        !value.string("publicationId").isNullOrBlank()&&value.string("publishedAt")?.let{runCatching{Instant.parse(it)}.isSuccess}==true&&
        value.opt("canEdit")==false&&value.opt("canPublish")==false
}

private fun matchingNativeLessonDraft(value:JSONObject,id:String?,baseRevision:Int?):Boolean {
    val received=value.string("id")
    val revision=value.optDouble("revision")
    return value.opt("id") is String&&!received.isNullOrBlank()&&value.opt("revision") is Number&&
        if(id==null)revision==1.0 else baseRevision!=null&&received==id&&revision==baseRevision+1.0
}

private fun matchingNativeLessonPublication(value:JSONObject,baseline:JSONObject):Boolean{
    val id=value.string("publicationId")
    return value.opt("publicationId") is String&&!id.isNullOrBlank()&&id!=baseline.string("publicationId")&&
        value.opt("revision") is Number&&value.optDouble("revision")==baseline.getInt("revision").toDouble()&&
        value.string("publishedAt")?.let{runCatching{Instant.parse(it)}.isSuccess}==true
}

private fun nativeLessonReviewCurrent(review:JSONObject,live:JSONObject,current:Boolean,teacher:Boolean):Boolean =
    teacher&&current&&review.getString("id")==live.getString("id")&&review.getString("offeringId")==live.getString("offeringId")&&
        review.getInt("revision")==live.getInt("revision")&&review.string("publicationId")==live.string("publicationId")&&
        live.optBoolean("canPublish")&&live.optInt("publishedRevision",-1)!=live.getInt("revision")

private data class CurriculumBrowseAnchor(val opener:String,val offset:Int,val scope:String?=null)

@Composable
private fun curriculumRowFocus(id:String,returning:CurriculumBrowseAnchor?,current:Boolean,scroll:ScrollState,restored:()->Unit):Modifier{
    val requester=remember(id){FocusRequester()}
    LaunchedEffect(returning,current){
        if(current&&returning?.opener==id){
            withFrameNanos{};runCatching{requester.requestFocus()};withFrameNanos{}
            scroll.scrollTo(returning.offset.coerceIn(0,scroll.maxValue));restored()
        }
    }
    return Modifier.focusRequester(requester)
}

@Composable
fun CurriculumScreen(model:IdentityViewModel,persona:Persona,initialChild:String?,initialLesson:String?,close:()->Unit){
    val actor=model.session?.actor
    val guardian=persona==Persona.Guardian
    var refresh by remember(actor){mutableStateOf(0)}
    var curriculumDetailBack by remember(actor){mutableStateOf<(() -> Unit)?>(null)}
    var curriculumGate by remember(actor){mutableStateOf<NativeTeachingGate?>(null)}
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)refresh++}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(actor,model.attendanceNetworkRevision){if(guardian&&model.attendanceNetworkRevision>0)refresh++}
    val scroll=rememberScrollState()
    fun returnToCaller(){
        val destination=curriculumDetailBack?:close
        val gate=curriculumGate
        if(gate!=null)gate.requestExit(destination)else destination()
    }
    BackHandler(onBack=::returnToCaller)
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val padding=if(!guardian)20.dp else when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=if(guardian)760.dp else Dp.Infinity).fillMaxSize().safeDrawingPadding().imePadding()
            .verticalScroll(scroll).padding(padding),verticalArrangement=Arrangement.spacedBy(8.dp)){
            if(guardian){
                PolishDetailHeader(R.string.curriculum_title,::returnToCaller)
                key(actor){GuardianCurriculum(model,initialChild,initialLesson,refresh,scroll){curriculumDetailBack=it}}
            }else{
                if(curriculumDetailBack!=null)PolishDetailHeader(R.string.curriculum_title,::returnToCaller,backEnabled=curriculumGate?.pending!=true)
                else{
                    TextButton(enabled=curriculumGate?.pending!=true,onClick=::returnToCaller){Text(stringResource(R.string.back))}
                    Text(stringResource(R.string.curriculum_title),style=MaterialTheme.typography.headlineMedium)
                }
                CurriculumCatalog(model,persona,null,initialLesson,refresh,scopeReady=true,scroll=scroll,
                    detailBack={curriculumDetailBack=it},gate=curriculumGate,publishGate={curriculumGate=it})
            }
        }
    }
}

@Composable
private fun GuardianCurriculum(model:IdentityViewModel,initialChild:String?,initialLesson:String?,refresh:Int,
    scroll:ScrollState,detailBack:((() -> Unit)?)->Unit){
    val actor=model.session?.actor
    val shared=LocalGuardianSelection.current
    var requested by remember(actor,initialChild){mutableStateOf(initialChild)}
    var switched by remember(actor,initialChild){mutableStateOf(false)}
    var directChild by remember(actor,initialChild,initialLesson){mutableStateOf(initialChild)}
    val links=scheduleRead(if(actor==null)null else "/me/children?limit=100",refresh,
        {readAcademicChildCatalog(model,refresh)},retainConfirmed=true,retainedScope=actor)
    val childReady=(links as? AsyncState.Ready)?.content?.revision==refresh
    AsyncSurface(links,SkeletonShape.Roster){result->
        val choices=result.rows.map{ScopeOption(it.getString("id"),it.getString("displayName"))}
        val active=guardianCurriculumChild(choices,requested,shared.id)
        val id=active?.id
        val childRefused=childReady&&requested!=null&&id==null
        LaunchedEffect(childReady,id,shared.id){
            if(childReady&&id!=null){
                if(directChild==null&&!switched&&initialLesson!=null)directChild=id
                if(shared.id!=id)shared.remember(id)
            }
        }
        LaunchedEffect(id){if(switched&&id!=null)scroll.scrollTo(0)}
        if(choices.isNotEmpty())GuardianChildPicker(choices,id,stringResource(R.string.nav_children),enabled=childReady){next->
            if(childReady&&id!=next&&choices.any{it.id==next}){requested=next;switched=true}
        }
        if(childRefused)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else if(id!=null)key(id){
            val initial=if(!switched&&(directChild==null||id==directChild))initialLesson else null
            CurriculumCatalog(model,Persona.Guardian,id,initial,refresh,scopeReady=childReady,scroll=scroll,detailBack=detailBack)
        }else if(childReady)AsyncSurface<Nothing>(AsyncState.Empty()){}
    }
}

private data class TeacherNativeCreateScope(val offering:String,val subject:String,val units:List<JSONObject>)
private data class TeacherProgramLease(val offering:String,val subject:String,val revision:Int)

private fun nativeTeacherCurriculumChoice(items:List<JSONObject>,requested:String?):JSONObject? =
    if(requested!=null)items.firstOrNull{it.getString("id")==requested}else items.firstOrNull()

private fun nativeTeacherOfferings(items:List<JSONObject>):List<JSONObject>{
    if(items.any{it.optString("id").isBlank()||it.optString("subjectId").isBlank()||it.opt("canPlan") !is Boolean}||
        items.map{it.getString("id")}.toSet().size!=items.size)throw HttpFailure(404,"not_found")
    return items
}

private fun exactTeacherCurriculumSubject(item:JSONObject,requested:String):JSONObject{
    if(item.optString("id")!=requested||item.opt("archived") !is Boolean)throw HttpFailure(404,"not_found")
    return item
}

private fun nativeTeacherCurriculumRows(rows:List<JSONObject>,offering:String):List<JSONObject>{
    val versions=linkedMapOf<String,JSONObject>()
    for(row in rows){
        val id=row.optString("id")
        val revision=row.optInt("revision",-1)
        if(id.isBlank()||row.optString("offeringId")!=offering||row.opt("revision") !is Number||revision<1||row.optDouble("revision")!=revision.toDouble())
            throw HttpFailure(404,"not_found")
        val previous=versions[id]
        if(previous!=null&&previous.getInt("revision")!=revision)throw HttpFailure(404,"not_found")
        if(previous==null)versions[id]=row
    }
    return versions.values.toList()
}

private fun teacherLease(previous:TeacherProgramLease?,offering:String?,subject:String?,revision:Int,current:Boolean):TeacherProgramLease? =
    if(current&&offering!=null&&subject!=null)TeacherProgramLease(offering,subject,revision)
    else previous?.takeIf{it.offering==offering&&it.subject==subject}

@Composable
private fun CurriculumCatalog(model:IdentityViewModel,persona:Persona,child:String?,initialLesson:String?,refresh:Int,
    scopeReady:Boolean,scroll:ScrollState,detailBack:((() -> Unit)?)->Unit={},gate:NativeTeachingGate?=null,
    publishGate:(NativeTeachingGate?)->Unit={},
){
    val actor=model.session?.actor
    if(actor?.persona!=persona)return
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    val query=child?.let{"?childId=${Uri.encode(it)}"}.orEmpty()
    val filter=child?.let{"&childId=${Uri.encode(it)}"}.orEmpty()
    var changed by remember(actor,child){mutableStateOf(0)}
    var subjectId by remember(actor,child){mutableStateOf<String?>(null)}
    var offeringId by remember(actor,child){mutableStateOf<String?>(null)}
    var enrollment by remember(actor,child){mutableStateOf<String?>(null)}
    var lessonId by remember(actor,child,initialLesson){mutableStateOf(initialLesson)}
    var subjectMode by remember(actor,child){mutableStateOf<SubjectMode?>(null)}
    var createLesson by remember(actor,child){mutableStateOf(false)}
    val teacherCatalog=persona==Persona.Teacher&&child==null
    var teacherCreateScope by remember(actor){mutableStateOf<TeacherNativeCreateScope?>(null)}
    var teacherProgramLease by remember(actor){mutableStateOf<TeacherProgramLease?>(null)}
    var teacherCurriculumOrigin by remember(actor){mutableStateOf<CurriculumBrowseAnchor?>(null)}
    var teacherReturn by remember(actor){mutableStateOf<CurriculumBrowseAnchor?>(null)}
    val teacherHeading=remember(actor){FocusRequester()}
    var overviewOrigin by remember(actor,child){mutableStateOf<CurriculumBrowseAnchor?>(null)}
    var returnOrigin by remember(actor,child){mutableStateOf<CurriculumBrowseAnchor?>(null)}
    var historyReturn by remember(actor,child){mutableStateOf<CurriculumBrowseAnchor?>(null)}
    var guardianHistoryLease by remember(actor,child){mutableStateOf<GuardianHistoryLease?>(null)}
    var overviewLessonOffering by remember(actor,child){mutableStateOf<String?>(null)}
    val heading=remember{FocusRequester()}
    val requested=refresh+changed
    var securedRevision by remember(actor,child){mutableStateOf<Int?>(null)}
    LaunchedEffect(child,scopeReady,requested){if(child!=null&&scopeReady)securedRevision=requested}
    val guardianRevision=securedRevision
    val guardianOfferings=if(child!=null)scheduleRead(if(guardianRevision==null)null else "/academics/offerings$query",
        guardianRevision?:requested,fetch={path->
            val rows=model.records(path);nativeCurriculumGroups(rows);VersionedAcademicScope(rows,guardianRevision?:requested)
        },retainConfirmed=true,retainedScope=actor) else null
    val guardianOfferingsCurrent=child!=null&&scopeReady&&(guardianOfferings as? AsyncState.Ready)?.content?.revision==requested
    val offerings=if(child==null&&!teacherCatalog)academicRead("/academics/offerings",requested){model.records(it)}else null
    val teacherSubjects=if(teacherCatalog)teachingPager(model,"/academics/subjects?limit=30","",requested,true,
        validate={items->
            if(items.any{it.optString("id").isBlank()}||items.map{it.getString("id")}.toSet().size!=items.size)
                throw HttpFailure(404,"not_found")
            items
        })else null
    val teacherCatalogCurrent=teacherSubjects!=null&&teacherSubjects.current&&!teacherSubjects.morePending
    val teacherSubjectRows=(teacherSubjects?.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    val teacherSubject=nativeTeacherCurriculumChoice(teacherSubjectRows,subjectId)
    val teacherSubjectId=teacherSubject?.getString("id")
    val teacherSubjectDetail=if(teacherCatalog)scheduleRead(teacherSubjectId?.let{"/academics/subjects/${Uri.encode(it)}"},requested,
        fetch={path->VersionedAcademicScope(listOf(exactTeacherCurriculumSubject(model.timetableObject(path),teacherSubjectId.orEmpty())),requested)},
        retainConfirmed=true,retainedScope=actor)else null
    val teacherSubjectCurrent=teacherCatalogCurrent&&teacherSubjectId!=null&&
        (teacherSubjectDetail as? AsyncState.Ready)?.content?.revision==requested
    val teacherOffers=if(teacherCatalog)scheduleRead("/academics/offerings",requested,
        fetch={path->VersionedAcademicScope(nativeTeacherOfferings(model.records(path)),requested)},retainConfirmed=true,retainedScope=actor)else null
    val teacherOfferRows=(teacherOffers as? AsyncState.WithContent)?.content?.rows.orEmpty()
    val teacherOptions=teacherOfferRows.filter{it.getString("subjectId")==teacherSubjectId}
    val teacherOffering=nativeTeacherCurriculumChoice(teacherOptions,offeringId)
    val teacherOfferingId=teacherOffering?.getString("id")
    val teacherOfferingCurrent=teacherSubjectCurrent&&(teacherOffers as? AsyncState.Ready)?.content?.revision==requested
    val teacherProgramReady=teacherOfferingCurrent&&teacherOfferingId!=null
    val staffLease=teacherLease(teacherProgramLease,teacherOfferingId,teacherSubjectId,requested,teacherProgramReady)
    LaunchedEffect(teacherProgramReady,teacherOfferingId,teacherSubjectId,requested){
        if(teacherProgramReady)teacherProgramLease=staffLease
    }
    val teacherPath=staffLease?.let{"/academics/lessons?limit=25&offeringId=${Uri.encode(it.offering)}"}
    val teacherProgram=if(teacherCatalog)teachingPager(model,teacherPath.orEmpty(),staffLease?.offering.orEmpty(),staffLease?.revision?:requested,
        teacherPath!=null,mergePages={first,last->nativeTeacherCurriculumRows(first+last,staffLease?.offering.orEmpty())}){
        nativeTeacherCurriculumRows(it,staffLease?.offering.orEmpty())
    }else null
    val teacherLessonCurrent=teacherProgramReady&&staffLease?.revision==requested&&teacherProgram!=null&&teacherProgram.current&&!teacherProgram.morePending
    val teacherPlanAllowed=teacherOffering?.optBoolean("canPlan")==true&&
        (teacherSubjectDetail as? AsyncState.Ready)?.content?.rows?.singleOrNull()?.optBoolean("archived")==false
    val teacherCanPlan=teacherLessonCurrent&&teacherPlanAllowed
    val teacherScopeKey=if(teacherSubjectId==null||teacherOfferingId==null)null else "$teacherSubjectId:$teacherOfferingId"
    val currentLesson=lessonId
    fun closeLesson(){
        lessonId=null;overviewLessonOffering=null
        if(teacherCatalog){teacherReturn=teacherCurriculumOrigin;teacherCurriculumOrigin=null}
        else if(offeringId==null){returnOrigin=overviewOrigin;overviewOrigin=null}
    }
    fun closeOffering(){offeringId=null;returnOrigin=overviewOrigin;overviewOrigin=null;historyReturn=null}
    val currentGuardianRows=(guardianOfferings as? AsyncState.WithContent)?.content?.rows.orEmpty()
    val chosenGuardian=currentGuardianRows.firstOrNull{it.getString("id")==offeringId}
    val historyRevoked=child!=null&&offeringId!=null&&(guardianOfferings is AsyncState.Forbidden||guardianOfferingsCurrent&&chosenGuardian==null)
    val historyScopeReady=child!=null&&chosenGuardian!=null&&guardianOfferingsCurrent
    val lease=guardianHistoryLeaseFor(guardianHistoryLease,offeringId,requested,historyScopeReady)
    LaunchedEffect(historyScopeReady,offeringId,requested){if(historyScopeReady)guardianHistoryLease=lease}
    val historyPath=if(child!=null&&!historyRevoked&&lease!=null)
        "/academics/lessons?limit=25&offeringId=${Uri.encode(lease.offering)}$filter" else null
    val historyScope=lease?.offering.orEmpty()
    val history=teachingPager(model,historyPath.orEmpty(),historyScope,lease?.revision?:requested,historyPath!=null,
        mergePages={first,last->nativeGuardianHistoryRows(first+last,historyScope)}){
        nativeGuardianHistoryRows(it,historyScope)
    }
    val historyCurrent=historyScopeReady&&!historyRevoked&&lease?.revision==requested&&history.current&&!history.morePending
    val latestDetailBack by rememberUpdatedState(detailBack)
    val currentBack=when{
        currentLesson!=null->::closeLesson
        child!=null&&offeringId!=null->::closeOffering
        else->null
    }
    DisposableEffect(child,currentLesson,offeringId){
        if(currentBack!=null)latestDetailBack(currentBack)
        onDispose{if(currentBack!=null)latestDetailBack(null)}
    }
    fun changeCurriculum(action:()->Unit){if(gate!=null)gate.requestExit(action)else action()}
    if(currentLesson!=null){
        val path="/academics/lessons/${Uri.encode(currentLesson)}$query"
        val leaseRevision=if(child==null)requested else guardianRevision
        val detail=scheduleRead(if(leaseRevision==null||historyRevoked)null else path,leaseRevision?:requested,
            fetch={url->
                val value=confirmedCurriculumLesson(model.timetableObject(url),currentLesson,overviewLessonOffering)
                if(child!=null&&!nativeGuardianLessonPublished(value))throw HttpFailure(404,"not_found")
                LessonDetailRevision(value,leaseRevision?:requested)
            },retainConfirmed=true,retainedScope=actor)
        val detailCurrent=(child==null||scopeReady)&&(detail as? AsyncState.Ready)?.content?.revision==requested
        if(historyRevoked)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else AsyncSurface(detail,SkeletonShape.Detail){receipt->
            val value=receipt.value
            val visibleOfferings=when{
                teacherCatalog->teacherOfferRows
                child!=null->currentGuardianRows
                else->(offerings as? AsyncState.Ready)?.content.orEmpty()
            }
            val context=visibleOfferings.find{it.getString("id")==value.getString("offeringId")}
            key(currentLesson){CurriculumLessonDetail(model,value,context,language,detailCurrent,publishGate){changed++}}
        }
        return
    }

    if(child!=null&&offeringId!=null){
        GuardianOfferingHistory(chosenGuardian,guardianOfferings,history,historyCurrent,historyRevoked,language,scroll,
            historyReturn,restored={historyReturn=null},refresh={changed++}){value,opener->
                if(historyCurrent&&chosenGuardian!=null){
                    historyReturn=CurriculumBrowseAnchor(opener,scroll.value)
                    overviewLessonOffering=chosenGuardian.getString("id");lessonId=value.getString("id")
                }
            }
        return
    }

    if(child!=null&&guardianOfferings!=null){
        val groups=nativeCurriculumGroups(currentGuardianRows)
        val active=nativeCurriculumGroup(groups,enrollment)
        val suffix=if(language=="de")"De" else "Ar"
        fun title(label:JSONObject):String=label.optString("subjectName$suffix")
            .ifBlank{label.optString(if(suffix=="De")"subjectNameAr" else "subjectNameDe")}
            .ifBlank{label.getString("classCode")}
        fun preview(item:JSONObject):String{
            val translated=item.optString("title$suffix")
            val source=if(item.optString("sourceLanguage")=="de")"De" else "Ar"
            return listOf(translated.ifBlank{item.optString("title$source")},reportDate(item.getString("date"),language),
                lessonLocationLabel(item.optJSONObject("location"),language)).filter(String::isNotBlank).joinToString(" · ",transform=::isolate)
        }
        val allOpeners=active?.subjects.orEmpty().flatMap{item->
            val id=item.getString("id")
            listOfNotNull("$id-history",item.optJSONObject("lastTaught")?.let{"$id-last"},item.optJSONObject("nextPlanned")?.let{"$id-next"})
        }
        LaunchedEffect(returnOrigin,guardianOfferingsCurrent,allOpeners,chosenGuardian?.getString("id")){
            val target=returnOrigin?:return@LaunchedEffect
            if(guardianOfferingsCurrent&&chosenGuardian==null&&target.opener !in allOpeners){
                withFrameNanos{};runCatching{heading.requestFocus()};withFrameNanos{}
                scroll.scrollTo(target.offset.coerceIn(0,scroll.maxValue));returnOrigin=null
            }
        }
        AsyncSurface(guardianOfferings,SkeletonShape.Roster){
                val offeringScopeReady=guardianOfferingsCurrent&&active!=null
                Text(stringResource(R.string.curriculum_offering),Modifier.focusRequester(heading).focusable().semantics{heading()},
                    style=MaterialTheme.typography.titleMedium)
                active?.className?.let{Text(offeringLabel(it,language))}
                if(guardianOfferingsCurrent&&groups.isNotEmpty()&&(groups.size>1||active==null)){
                    PolishScopeSelector(groups.map{ScopeOption(it.id,offeringLabel(it.className,language))},active?.id){id->
                        if(guardianOfferingsCurrent&&groups.any{it.id==id})enrollment=id
                    }
                }
                if(!guardianOfferingsCurrent&&currentGuardianRows.isNotEmpty())
                    Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                if(active==null&&guardianOfferingsCurrent){
                    if(enrollment==null)AsyncSurface<Nothing>(AsyncState.Empty()){}
                    else AsyncSurface<Nothing>(AsyncState.Forbidden()){}
                }else active?.subjects?.forEach{item->
                    val id=item.getString("id")
                    key(id){
                        Text(isolate(title(item)),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                        PolishGroup{
                            listOf(Triple("last",R.string.curriculum_recent_lesson,R.string.curriculum_no_recent),
                                Triple("next",R.string.curriculum_upcoming_lesson,R.string.curriculum_no_upcoming)).forEachIndexed{index,(kind,label,empty)->
                                if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                                val lesson=item.optJSONObject(if(kind=="last")"lastTaught" else "nextPlanned")
                                val opener="$id-$kind"
                                if(lesson!=null)PolishRow(title=stringResource(label),subtitle=preview(lesson),enabled=offeringScopeReady,
                                    modifier=curriculumRowFocus(opener,returnOrigin,offeringScopeReady,scroll){returnOrigin=null},onClick={
                                        if(offeringScopeReady){
                                            overviewOrigin=CurriculumBrowseAnchor(opener,scroll.value);overviewLessonOffering=id;lessonId=lesson.getString("id")
                                        }
                                    })
                                else ListItem(headlineContent={Text(stringResource(label))},supportingContent={Text(stringResource(empty))},
                                    colors=ListItemDefaults.colors(containerColor=Color.Transparent))
                            }
                            HorizontalDivider(Modifier.padding(horizontal=16.dp))
                            val opener="$id-history"
                            PolishRow(title=stringResource(R.string.curriculum_history),enabled=offeringScopeReady,
                                modifier=curriculumRowFocus(opener,returnOrigin,offeringScopeReady,scroll){returnOrigin=null},onClick={
                                    if(offeringScopeReady){overviewOrigin=CurriculumBrowseAnchor(opener,scroll.value);offeringId=id}
                                })
                        }
                    }
                }
        }
        return
    }

    if(teacherCatalog&&teacherSubjects!=null&&teacherProgram!=null&&teacherOffers!=null){
        val activeDraft=teacherCreateScope
        val subjectLost=teacherCatalogCurrent&&subjectId!=null&&teacherSubject==null
        val offeringLost=teacherOfferingCurrent&&offeringId!=null&&teacherOffering==null
        val displayedLessons=(teacherProgram.state as? AsyncState.WithContent)?.content?.data.orEmpty()
        val matchingTeacherReturn=teacherReturn?.takeIf{teacherScopeKey!=null&&it.scope==teacherScopeKey}
        LaunchedEffect(teacherReturn,teacherLessonCurrent,displayedLessons,activeDraft,teacherScopeKey){
            val target=teacherReturn?:return@LaunchedEffect
            if(activeDraft!=null||!teacherLessonCurrent)return@LaunchedEffect
            if(matchingTeacherReturn==null){teacherReturn=null;return@LaunchedEffect}
            val missing=if(target.opener=="teacher-curriculum-create")!teacherCanPlan else
                displayedLessons.none{"curriculum-teacher-lesson-${it.getString("id")}"==target.opener}
            if(missing){
                withFrameNanos{};runCatching{teacherHeading.requestFocus()};withFrameNanos{}
                scroll.scrollTo(target.offset.coerceIn(0,scroll.maxValue));teacherReturn=null
            }
        }
        Text(stringResource(R.string.curriculum_subject),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        AsyncSurface(teacherSubjects.state,SkeletonShape.Roster){page->
            if(page.data.isEmpty()&&teacherCatalogCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
            if(page.data.isNotEmpty()){
                teacherSubject?.let{Text(isolate(it.getString(if(language=="ar")"nameAr" else "nameDe")))}
                if(teacherCatalogCurrent&&gate?.pending!=true)PolishScopeSelector(page.data.map{item->
                    ScopeOption(item.getString("id"),item.getString(if(language=="ar")"nameAr" else "nameDe"))
                },teacherSubjectId){id->
                    if(id!=subjectId&&page.data.any{it.getString("id")==id})changeCurriculum{
                        subjectId=id;offeringId=null;teacherCreateScope=null
                    }
                }
            }
            if(page.nextCursor!=null)Submit(teacherCatalogCurrent&&gate?.pending!=true,R.string.staff_more,success=null){teacherSubjects.more()}
            if(teacherSubjects.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        }
        if(subjectLost)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        if(teacherSubjectId!=null&&teacherSubjectDetail!=null)AsyncSurface(teacherSubjectDetail,SkeletonShape.Detail){confirmed->
            val item=confirmed.rows.single()
            if(item.getBoolean("archived"))Text(stringResource(R.string.curriculum_archived))
            item.getString(if(language=="ar")"descriptionAr" else "descriptionDe").takeIf(String::isNotBlank)?.let{Text(isolate(it))}
        }
        if(teacherSubjectId!=null||activeDraft!=null){
            Text(stringResource(R.string.curriculum_lessons),Modifier.focusRequester(teacherHeading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
            if(teacherSubjectId!=null)AsyncSurface(teacherOffers,SkeletonShape.Roster){
                teacherOffering?.let{Text(offeringLabel(it,language))}
                if(teacherOfferingCurrent&&teacherOptions.isNotEmpty()&&gate?.pending!=true)
                    PolishScopeSelector(teacherOptions.map{ScopeOption(it.getString("id"),offeringLabel(it,language))},teacherOfferingId){id->
                        if(id!=offeringId&&teacherOptions.any{it.getString("id")==id})changeCurriculum{offeringId=id;teacherCreateScope=null}
                    }
                if(teacherOfferingCurrent&&teacherOptions.isEmpty()&&offeringId==null)AsyncSurface<Nothing>(AsyncState.Empty()){}
            }
            if(offeringLost)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            if(activeDraft!=null){
                val currentTeacherCreate=teacherCanPlan&&teacherOfferingId==activeDraft.offering&&teacherSubjectId==activeDraft.subject
                fun finishCreate(){teacherCreateScope=null;teacherReturn=teacherCurriculumOrigin;teacherCurriculumOrigin=null}
                key(activeDraft.offering){
                    LessonForm(model,activeDraft.offering,language,null,activeDraft.units,currentTeacherCreate,publishGate,
                        {changed++},::finishCreate){id->
                        overviewLessonOffering=activeDraft.offering
                        // Keep the original create opener for the later lesson Back.
                        teacherCreateScope=null;lessonId=id;changed++
                    }
                }
            }else if(teacherOffering!=null){
                if(teacherOffering.optBoolean("canPlan"))SchoolButton(stringResource(R.string.curriculum_new_lesson),
                    enabled=teacherCanPlan,variant=SchoolButtonVariant.Primary,
                    modifier=curriculumRowFocus("teacher-curriculum-create",matchingTeacherReturn,teacherCanPlan,scroll){teacherReturn=null},onClick={
                        if(teacherCanPlan&&teacherSubjectId!=null&&teacherOfferingId!=null){
                            teacherCurriculumOrigin=CurriculumBrowseAnchor("teacher-curriculum-create",scroll.value,teacherScopeKey)
                            teacherCreateScope=TeacherNativeCreateScope(teacherOfferingId,teacherSubjectId,displayedLessons)
                        }
                    })
                if(!teacherLessonCurrent&&displayedLessons.isNotEmpty())Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                AsyncSurface(teacherProgram.state,SkeletonShape.Records){page->
                    if(page.data.isEmpty()&&teacherLessonCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
                    else if(page.data.isNotEmpty())PolishGroup{
                        page.data.forEachIndexed{index,item->
                            val id=item.getString("id")
                            val opener="curriculum-teacher-lesson-$id"
                            val local=lessonText(item,language)
                            val status=when{
                                item.string("publishedAt")==null->R.string.curriculum_draft
                                item.optInt("publishedRevision",-1)!=item.getInt("revision")->R.string.curriculum_draft_changes
                                else->R.string.curriculum_published
                            }
                            val subtitle=listOfNotNull(item.string("plannedDate")?.let{isolate(reportDate(it,language))},stringResource(status)).joinToString(" · ")
                            key(id){
                                if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                                PolishRow(title=isolate(local.title),subtitle=subtitle,enabled=teacherLessonCurrent,
                                    modifier=curriculumRowFocus(opener,matchingTeacherReturn,teacherLessonCurrent,scroll){teacherReturn=null},onClick={
                                        if(teacherLessonCurrent){
                                            teacherCurriculumOrigin=CurriculumBrowseAnchor(opener,scroll.value,teacherScopeKey)
                                            overviewLessonOffering=teacherOfferingId;lessonId=id
                                        }
                                    })
                            }
                        }
                    }
                    if(page.nextCursor!=null)Submit(teacherLessonCurrent,R.string.staff_more,success=null){teacherProgram.more()}
                    if(teacherProgram.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
                }
            }
        }
        return
    }

    val selected=academicPages(model,"/academics/subjects?limit=30$filter",refresh+changed){items->
        val active=subjectId?:items.firstOrNull()?.getString("id")
        items.forEach{value->
            val id=value.getString("id")
            FilterChip(active==id,onClick={changeCurriculum{subjectId=id;offeringId=null;createLesson=false;subjectMode=null}},
                label={Text(isolate(value.getString(if(language=="ar")"nameAr" else "nameDe")))})
        }
    }
    if(persona==Persona.Admin)TextButton(onClick={subjectMode=SubjectMode.New}){Text(stringResource(R.string.curriculum_new_subject))}
    if(subjectMode==SubjectMode.New)SubjectForm(model,null,{subjectMode=null}){subjectId=it;offeringId=null;subjectMode=null;changed++}
    val active=subjectId?:selected?.firstOrNull()?.getString("id")
    if(active!=null&&selected?.any{it.getString("id")==active}==true){
        val detail=academicRead("/academics/subjects/$active$query",refresh+changed){model.timetableObject(it)}
        AsyncSurface(detail){value->
            Text(isolate(value.getString(if(language=="ar")"nameAr" else "nameDe")),style=MaterialTheme.typography.titleLarge)
            if(value.getBoolean("archived"))Text(stringResource(R.string.curriculum_archived))
            val summary=value.getString(if(language=="ar")"descriptionAr" else "descriptionDe")
            if(summary.isNotEmpty())Text(isolate(summary))
            if(persona==Persona.Admin&&subjectMode==null){
                TextButton(onClick={subjectMode=SubjectMode.Edit}){Text(stringResource(R.string.curriculum_edit_subject))}
            }
            if(subjectMode==SubjectMode.Edit)key(active){
                SubjectForm(model,value,{subjectMode=null}){subjectMode=null;changed++}
            }
        }
        offerings?.let{result->AsyncSurface(result){items->
            val eligible=items.filter{it.getString("subjectId")==active}
            val selectedOffering=eligible.find{it.getString("id")==offeringId}?:eligible.firstOrNull()
            Text(stringResource(R.string.curriculum_offering),style=MaterialTheme.typography.titleMedium)
            if(eligible.isEmpty())Text(stringResource(R.string.empty))
            eligible.forEach{option->
                val id=option.getString("id")
                FilterChip(selectedOffering?.getString("id")==id,onClick={changeCurriculum{offeringId=id;createLesson=false}},
                    label={Text(offeringLabel(option,language))})
            }
            if(selectedOffering!=null)key(selectedOffering.getString("id")){
                val exactOffering=selectedOffering.getString("id")
                OfferingLessons(model,selectedOffering,refresh+changed,filter,language,createLesson,{createLesson=it},
                    {overviewLessonOffering=exactOffering;lessonId=it},offerings is AsyncState.Ready,publishGate,{changed++}){
                    createLesson=false;overviewLessonOffering=exactOffering;lessonId=it;changed++
                }
            }
        }}
    }
}

@Composable
private fun GuardianOfferingHistory(offering:JSONObject?,scopeResult:AsyncState<VersionedAcademicScope>?,
    history:TeachingPageState,historyCurrent:Boolean,revoked:Boolean,language:String,
    scroll:ScrollState,historyReturn:CurriculumBrowseAnchor?,restored:()->Unit,refresh:()->Unit,open:(JSONObject,String)->Unit){
    val heading=remember{FocusRequester()}
    val scope=offering?.optString("id")
    var firstFocus by remember(scope){mutableStateOf(false)}
    val rows=(history.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    LaunchedEffect(historyCurrent,historyReturn,rows){
        if(!historyCurrent)return@LaunchedEffect
        val anchor=historyReturn
        if(anchor==null&&!firstFocus){withFrameNanos{};firstFocus=runCatching{heading.requestFocus()}.getOrDefault(false)}
        else if(anchor!=null&&rows.none{"curriculum-history-row-${it.getString("id")}"==anchor.opener}){
            withFrameNanos{};runCatching{heading.requestFocus()};withFrameNanos{}
            scroll.scrollTo(anchor.offset.coerceIn(0,scroll.maxValue));restored();firstFocus=true
        }
    }
    val suffix=if(language=="de")"De" else "Ar"
    val title=offering?.optString("subjectName$suffix")?.takeIf(String::isNotBlank)
        ?:offering?.optString(if(suffix=="De")"subjectNameAr" else "subjectNameDe")?.takeIf(String::isNotBlank)
        ?:stringResource(R.string.curriculum_history)
    Text(isolate(title),Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(!revoked&&offering!=null)Text(offeringLabel(offering,language),style=MaterialTheme.typography.bodyMedium)
    if(!revoked&&offering!=null)TextButton(enabled=!history.morePending&&history.state !is AsyncState.Refreshing,onClick=refresh){
        Text(stringResource(R.string.curriculum_refresh))
    }
    if(revoked){AsyncSurface<Nothing>(AsyncState.Forbidden()){};return}
    if(offering==null&&rows.isEmpty()&&(scopeResult is AsyncState.Error||scopeResult is AsyncState.Offline)){
        AsyncSurface(scopeResult,SkeletonShape.Records){}
        return
    }
    if(!historyCurrent&&rows.isNotEmpty())Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(history.state,SkeletonShape.Records){page->
        if(page.data.isEmpty()&&historyCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
        else if(page.data.isNotEmpty())PolishGroup{
            page.data.forEachIndexed{index,value->
                val id=value.getString("id")
                val opener="curriculum-history-row-$id"
                key(id){
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    val planned=value.string("plannedDate")
                    val delivered=value.string("latestDeliveryDate")
                    val location=lessonLocationLabel(value.optJSONObject(if(delivered!=null)"deliveryLocation" else "plannedLocation"),language)
                    val plannedLabel=planned?.let{stringResource(R.string.curriculum_planned)+" · "+isolate(reportDate(it,language))}
                    val deliveredLabel=delivered?.let{stringResource(R.string.curriculum_delivery)+" · "+isolate(reportDate(it,language))}
                        ?:stringResource(R.string.curriculum_delivery_pending)
                    PolishRow(title=isolate(lessonText(value,language).title),subtitle=listOfNotNull(plannedLabel,deliveredLabel,isolate(location)).joinToString("\n"),
                        modifier=curriculumRowFocus(opener,historyReturn,historyCurrent,scroll){restored();firstFocus=true},
                        enabled=historyCurrent,onClick={if(historyCurrent)open(value,opener)})
                }
            }
        }
        if(page.nextCursor!=null)Submit(historyCurrent&&!history.morePending,R.string.staff_more,success=null){history.more()}
        if(history.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    }
}

@Composable
private fun OfferingLessons(
    model:IdentityViewModel,offering:JSONObject,refresh:Int,filter:String,language:String,
    creating:Boolean,setCreating:(Boolean)->Unit,open:(String)->Unit,current:Boolean,publishGate:(NativeTeachingGate?)->Unit,
    reload:()->Unit,saved:(String)->Unit,
){
    val offeringId=offering.getString("id")
    val path="/academics/lessons?limit=25&offeringId=$offeringId$filter"
    val items=academicPages(model,path,refresh){rows->
        rows.forEach{lesson->
            TextButton(enabled=current,onClick={if(current)open(lesson.getString("id"))}){Text(isolate(lessonText(lesson,language).title))}
            lesson.string("plannedDate")?.let{Text(isolate(it))}
        }
    }
    if(offering.getBoolean("canPlan")){
        if(creating)LessonForm(model,offeringId,language,null,items.orEmpty(),current,publishGate,reload,{setCreating(false)},saved)
        else TextButton(enabled=current,onClick={if(current)setCreating(true)}){Text(stringResource(R.string.curriculum_new_lesson))}
    }
}

private enum class SubjectMode{New,Edit}

@Composable
private fun SubjectForm(model:IdentityViewModel,value:JSONObject?,cancel:()->Unit,saved:(String)->Unit){
    ActiveTask()
    var code by remember{mutableStateOf(value?.getString("code").orEmpty())}
    var ar by remember{mutableStateOf(value?.getString("nameAr").orEmpty())}
    var de by remember{mutableStateOf(value?.getString("nameDe").orEmpty())}
    var arInfo by remember{mutableStateOf(value?.getString("descriptionAr").orEmpty())}
    var deInfo by remember{mutableStateOf(value?.getString("descriptionDe").orEmpty())}
    var archived by remember{mutableStateOf(value?.optBoolean("archived")==true)}
    val baseRevision=remember{value?.getInt("revision")}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    if(value==null)Field(R.string.curriculum_code,code){code=it.uppercase(java.util.Locale.ROOT).take(24)}
    Field(R.string.curriculum_name_ar,ar){ar=it.take(160)}
    Field(R.string.curriculum_name_de,de){de=it.take(160)}
    AcademicLongField(R.string.curriculum_description_ar,arInfo,3000){arInfo=it}
    AcademicLongField(R.string.curriculum_description_de,deInfo,3000){deInfo=it}
    if(value!=null)FilterChip(archived,onClick={archived=!archived},label={Text(stringResource(R.string.curriculum_archive))})
    SchoolSubmit(ar.isNotBlank()&&de.isNotBlank()&&Regex("[A-Z][A-Z0-9_]{1,23}").matches(code)){
        val body=JSONObject().put("nameAr",ar.trim()).put("nameDe",de.trim())
            .put("descriptionAr",arInfo.trim()).put("descriptionDe",deInfo.trim())
        val result=if(value==null)model.schoolCommand(attempts,"/academics/subjects","POST",body.put("code",code))
        else model.schoolCommand(attempts,"/academics/subjects/${value.getString("id")}","PATCH",
            body.put("archived",archived).put("revision",baseRevision))
        saved(result.getString("id"))
    }
    TextButton(onClick=cancel){Text(stringResource(R.string.cancel))}
}

private data class LessonDraft(
    val unit:String?,val order:String,val planned:String,val language:String,
    val titleAr:String,val bodyAr:String,val titleDe:String,val bodyDe:String,
){
    fun firstInvalid():String?=when{
        (order.toIntOrNull()?:-1) !in 0..10000->"sortOrder"
        planned.isNotBlank()&&!timetableDate(planned)->"plannedDate"
        titleAr.isBlank()&&(language=="ar"||bodyAr.isNotBlank())->"titleAr"
        bodyAr.isBlank()&&(language=="ar"||titleAr.isNotBlank())->"bodyAr"
        titleDe.isBlank()&&(language=="de"||bodyDe.isNotBlank())->"titleDe"
        bodyDe.isBlank()&&(language=="de"||titleDe.isNotBlank())->"bodyDe"
        else->null
    }
    val ready get()=firstInvalid()==null
    fun body()=JSONObject().put("unitId",unit?:JSONObject.NULL).put("sortOrder",order.toInt())
        .put("plannedDate",planned.takeIf(String::isNotBlank)?:JSONObject.NULL).put("sourceLanguage",language)
        .put("titleAr",titleAr.trim()).put("bodyAr",bodyAr.trim()).put("titleDe",titleDe.trim()).put("bodyDe",bodyDe.trim())

    companion object{
        fun of(value:JSONObject?,language:String)=LessonDraft(
            value?.string("unitId"),value?.optInt("sortOrder")?.toString()?:"0",value?.string("plannedDate").orEmpty(),
            value?.string("sourceLanguage")?:language,value?.string("titleAr").orEmpty(),value?.string("bodyAr").orEmpty(),
            value?.string("titleDe").orEmpty(),value?.string("bodyDe").orEmpty(),
        )
    }
}

@Composable
private fun CurriculumLessonField(label:Int,value:String,modifier:Modifier,enabled:Boolean,error:Boolean,lines:Int,
    direction:TextDirection,keyboard:KeyboardType=KeyboardType.Text,change:(String)->Unit){
    val errorText=stringResource(R.string.curriculum_invalid_draft)
    OutlinedTextField(value,change,modifier.fillMaxWidth().heightIn(min=48.dp),enabled=enabled,isError=error,
        label={Text(stringResource(label))},supportingText=if(error){{Text(errorText)}}else null,
        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=direction),singleLine=lines==1,minLines=lines,
        maxLines=if(lines==1)1 else 12,shape=SchoolInputShape(),keyboardOptions=KeyboardOptions(keyboardType=keyboard))
}

@Composable
private fun LessonForm(model:IdentityViewModel,offering:String,language:String,value:JSONObject?,units:List<JSONObject>,
    current:Boolean,publishGate:(NativeTeachingGate?)->Unit,reload:()->Unit,cancel:()->Unit,saved:(String)->Unit){
    val actor=model.session?.actor
    val original=remember{LessonDraft.of(value,language)}
    var editor by remember{mutableStateOf(original)}
    val baseRevision=remember{value?.getInt("revision")}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var inFlight by remember{mutableStateOf(false)}
    var notice by remember{mutableStateOf<Int?>(null)}
    var invalid by remember{mutableStateOf<String?>(null)}
    var exit by remember{mutableStateOf<(() -> Unit)?>(null)}
    var restoreEditor by remember{mutableStateOf(false)}
    val latestPublish by rememberUpdatedState(publishGate)
    val ready by rememberUpdatedState(current)
    val dirty=editor!=original
    val latestDirty by rememberUpdatedState(dirty)
    val formScope=rememberCoroutineScope()
    val title=remember{FocusRequester()}
    val summary=remember{FocusRequester()}
    val refs=remember{listOf("sortOrder","plannedDate","titleAr","bodyAr","titleDe","bodyDe").associateWith{FocusRequester()}}
    val focused=LocalWindowInfo.current.isWindowFocused
    fun requestExit(action:()->Unit){
        if(inFlight||exit!=null)return
        if(latestDirty)exit=action else action()
    }
    DisposableEffect(dirty,inFlight){
        latestPublish(NativeTeachingGate(dirty,inFlight,::requestExit))
        onDispose{latestPublish(null)}
    }
    ActiveTask(preventBack=inFlight)
    LaunchedEffect(title){withFrameNanos{};runCatching{title.requestFocus()}}
    LaunchedEffect(invalid,notice){
        if(notice!=null){withFrameNanos{};runCatching{(refs[invalid]?:summary).requestFocus()}}
    }
    LaunchedEffect(focused,restoreEditor){
        if(focused&&restoreEditor){withFrameNanos{};restoreEditor=false;runCatching{(refs[invalid]?:title).requestFocus()}}
    }
    Text(stringResource(if(value==null)R.string.curriculum_new_lesson else R.string.curriculum_edit_lesson),
        Modifier.focusRequester(title).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    val choices=units.filter{it.optString("offeringId")==offering}.distinctBy{it.getString("unitId")}
    if(value==null&&choices.isNotEmpty()){
        Text(stringResource(R.string.curriculum_unit),Modifier.semantics{heading()})
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            FilterChip(editor.unit==null,enabled=!inFlight,onClick={editor=editor.copy(unit=null)},label={Text(stringResource(R.string.curriculum_new_unit))})
            choices.forEach{unit->
                val id=unit.getString("unitId")
                FilterChip(editor.unit==id,enabled=!inFlight,onClick={editor=editor.copy(unit=id)},label={Text(isolate(lessonText(unit,language).title))})
            }
        }
    }
    CurriculumLessonField(R.string.curriculum_order,editor.order,Modifier.focusRequester(refs.getValue("sortOrder")),!inFlight,
        invalid=="sortOrder",1,TextDirection.Ltr,KeyboardType.Number){editor=editor.copy(order=it.take(5))}
    PolishDateField(R.string.curriculum_planned,editor.planned,enabled=!inFlight,adaptiveDialog=true,
        modifier=Modifier.focusRequester(refs.getValue("plannedDate")),restoreFocus=refs.getValue("plannedDate"),
        errorMessage=if(invalid=="plannedDate")stringResource(R.string.curriculum_invalid_draft)else null){editor=editor.copy(planned=it)}
    LanguageOptions(editor.language,enabled=!inFlight){editor=editor.copy(language=it)}
    CurriculumLessonField(R.string.curriculum_title_ar,editor.titleAr,Modifier.focusRequester(refs.getValue("titleAr")),!inFlight,
        invalid=="titleAr",1,TextDirection.Rtl){editor=editor.copy(titleAr=it.take(200))}
    CurriculumLessonField(R.string.curriculum_body_ar,editor.bodyAr,Modifier.focusRequester(refs.getValue("bodyAr")),!inFlight,
        invalid=="bodyAr",4,TextDirection.Rtl){editor=editor.copy(bodyAr=it.take(12000))}
    CurriculumLessonField(R.string.curriculum_title_de,editor.titleDe,Modifier.focusRequester(refs.getValue("titleDe")),!inFlight,
        invalid=="titleDe",1,TextDirection.Ltr){editor=editor.copy(titleDe=it.take(200))}
    CurriculumLessonField(R.string.curriculum_body_de,editor.bodyDe,Modifier.focusRequester(refs.getValue("bodyDe")),!inFlight,
        invalid=="bodyDe",4,TextDirection.Ltr){editor=editor.copy(bodyDe=it.take(12000))}
    if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    notice?.let{Text(stringResource(it),Modifier.focusRequester(summary).focusable().semantics{liveRegion=LiveRegionMode.Polite},
        color=MaterialTheme.colorScheme.error)}
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        SchoolButton(stringResource(R.string.school_save),enabled=current&&!inFlight&&exit==null,busy=inFlight,reserveBusy=true,
            variant=SchoolButtonVariant.Primary,onClick={
                if(inFlight||!ready||exit!=null||actor?.persona!=Persona.Teacher)return@SchoolButton
                if(!editor.ready){
                    val field=editor.firstInvalid()
                    invalid=field;notice=R.string.curriculum_invalid_draft
                    formScope.launch{withFrameNanos{};runCatching{(refs[field]?:summary).requestFocus()}}
                    return@SchoolButton
                }
                val body=editor.body()
                val id=value?.getString("id")
                inFlight=true;notice=null;invalid=null
                formScope.launch{
                    try{
                        val verified:(JSONObject)->Unit={result->check(matchingNativeLessonDraft(result,id,baseRevision))}
                        val result=if(id==null)model.schoolCommand(attempts,"/academics/lessons","POST",body.put("offeringId",offering),verified)
                            else model.schoolCommand(attempts,"/academics/lessons/${Uri.encode(id)}","PATCH",body.put("revision",baseRevision),verified)
                        if(model.session?.actor==actor)saved(result.getString("id"))
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(error:HttpFailure){
                        invalid=error.fields.keys.firstOrNull{it in refs}
                        notice=if(error.status==409)R.string.conflict else if(invalid!=null)R.string.curriculum_invalid_draft else R.string.generic_error
                        if(error.status in listOf(401,403,404,409))reload()
                    }catch(_:Exception){notice=R.string.generic_error}
                    finally{inFlight=false}
                }
            })
        TextButton(enabled=!inFlight,onClick={requestExit(cancel)}){Text(stringResource(R.string.cancel))}
    }
    exit?.let{action->
        val keep=remember{FocusRequester()}
        val dialogFocused=LocalWindowInfo.current.isWindowFocused
        fun keepEditing(){exit=null;restoreEditor=true}
        LaunchedEffect(dialogFocused){if(dialogFocused){withFrameNanos{};runCatching{keep.requestFocus()}}}
        AlertDialog(onDismissRequest=::keepEditing,title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(onClick={exit=null;action()}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(onClick=::keepEditing,modifier=Modifier.focusRequester(keep)){Text(stringResource(R.string.publish_keep_editing))}})
    }
}

@Composable
private fun CurriculumLessonDetail(model:IdentityViewModel,value:JSONObject,context:JSONObject?,language:String,current:Boolean,
    publishGate:(NativeTeachingGate?)->Unit,changed:()->Unit){
    val actor=model.session?.actor
    val teacher=actor?.persona==Persona.Teacher
    val id=value.getString("id")
    val revision=value.getInt("revision")
    var editing by remember(actor,id){mutableStateOf<JSONObject?>(null)}
    var reviewBaseline by remember(actor,id){mutableStateOf<JSONObject?>(null)}
    var previewLanguage by remember(actor,id){mutableStateOf(language)}
    var notice by remember(actor,id){mutableStateOf<Int?>(null)}
    var reviewNotice by remember(actor,id){mutableStateOf<Int?>(null)}
    var publicationInFlight by remember(actor,id){mutableStateOf(false)}
    var restoreEdit by remember(actor,id){mutableStateOf(false)}
    var restorePublish by remember(actor,id){mutableStateOf(false)}
    val latestPublish by rememberUpdatedState(publishGate)
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val scope=rememberCoroutineScope()
    val heading=remember{FocusRequester()}
    val editOpener=remember{FocusRequester()}
    val publishOpener=remember{FocusRequester()}
    val previewOpen=reviewBaseline!=null
    val editAllowed=teacher&&current&&value.optBoolean("canEdit")
    val publishAllowed=teacher&&current&&value.optBoolean("canPublish")&&value.optInt("publishedRevision")!=revision
    val canReview=reviewBaseline?.let{nativeLessonReviewCurrent(it,value,current,teacher)}==true
    val reviewReady by rememberUpdatedState(canReview)
    if(previewOpen){
        DisposableEffect(publicationInFlight){
            val gate=NativeTeachingGate(false,publicationInFlight){if(!publicationInFlight)it()}
            latestPublish(gate)
            onDispose{latestPublish(null)}
        }
        ActiveTask(preventBack=publicationInFlight)
    }
    LaunchedEffect(heading,current){if(current&&!restoreEdit&&!restorePublish){withFrameNanos{};runCatching{heading.requestFocus()}}}
    val visible=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(visible,restoreEdit,restorePublish){
        if(visible&&(restoreEdit||restorePublish)){
            withFrameNanos{}
            val target=if(restoreEdit&&editAllowed)editOpener else if(restorePublish&&publishAllowed)publishOpener else heading
            runCatching{target.requestFocus()};restoreEdit=false;restorePublish=false
        }
    }
    if(context!=null)Text(offeringLabel(context,language))
    AcademicLessonBody(value,language,Modifier.focusRequester(heading).focusable().semantics{heading()})
    value.string("plannedDate")?.let{
        Text(stringResource(R.string.curriculum_planned)+" · "+isolate(reportDate(it,language))+" · "+isolate(lessonLocationLabel(value.optJSONObject("plannedLocation"),language)))
    }
    val publication=value.string("publishedAt")
    if(publication==null&&teacher)Text(stringResource(R.string.curriculum_draft))
    if(publication!=null){
        val localized=runCatching{DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM).withLocale(Locale.forLanguageTag(language))
            .withZone(ZoneId.systemDefault()).format(Instant.parse(publication))}.getOrDefault(publication)
        Text(stringResource(R.string.curriculum_published)+" · "+isolate(localized))
        if(teacher&&value.optInt("publishedRevision")!=revision)Text(stringResource(R.string.curriculum_draft_changes))
    }
    val delivered=value.string("latestDeliveryDate")
    if(delivered==null)Text(stringResource(R.string.curriculum_delivery_pending))
    else Text(stringResource(R.string.curriculum_delivery)+" · "+isolate(reportDate(delivered,language))+" · "+isolate(lessonLocationLabel(value.optJSONObject("deliveryLocation"),language)))
    if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    val editingBaseline=editing
    if(teacher&&editingBaseline!=null){
        val editCurrent=editAllowed&&editingBaseline.getInt("revision")==revision&&editingBaseline.getString("id")==id&&
            editingBaseline.getString("offeringId")==value.getString("offeringId")
        fun closeEdit(){editing=null;restoreEdit=true}
        LessonForm(model,editingBaseline.getString("offeringId"),language,editingBaseline,emptyList(),editCurrent,publishGate,changed,::closeEdit){
            closeEdit();notice=R.string.saved;changed()
        }
    }else if(teacher&&value.optBoolean("canEdit")){
        TextButton(enabled=editAllowed&&!publicationInFlight,modifier=Modifier.focusRequester(editOpener),onClick={
            if(editAllowed&&!publicationInFlight){editing=value;notice=null}
        }){Text(stringResource(R.string.curriculum_edit_lesson))}
    }
    if(teacher&&editing==null&&value.optBoolean("canPublish")&&value.optInt("publishedRevision")!=revision){
        TextButton(enabled=publishAllowed&&!publicationInFlight,modifier=Modifier.focusRequester(publishOpener),onClick={
            if(publishAllowed&&!publicationInFlight){reviewBaseline=value;previewLanguage=language;reviewNotice=null;notice=null}
        }){Text(stringResource(R.string.curriculum_preview))}
    }
    val baseline=reviewBaseline
    if(baseline!=null){
        val previewFocus=remember{FocusRequester()}
        val windowFocused=LocalWindowInfo.current.isWindowFocused
        fun closePreview(){if(!publicationInFlight){reviewBaseline=null;reviewNotice=null;restorePublish=true}}
        LaunchedEffect(windowFocused){if(windowFocused){withFrameNanos{};runCatching{previewFocus.requestFocus()}}}
        AlertDialog(onDismissRequest=::closePreview,properties=DialogProperties(dismissOnBackPress=!publicationInFlight,dismissOnClickOutside=!publicationInFlight),
            title={Text(stringResource(R.string.curriculum_preview),Modifier.focusRequester(previewFocus).focusable().semantics{heading()})},
            text={
                val height=(LocalConfiguration.current.screenHeightDp*.55f).coerceIn(152f,460f).dp
                Column(Modifier.heightIn(max=height).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    LanguageOptions(previewLanguage,enabled=!publicationInFlight,label=R.string.curriculum_preview_language){previewLanguage=it}
                    AcademicLessonBody(baseline,previewLanguage)
                    baseline.string("plannedDate")?.let{Text(stringResource(R.string.curriculum_planned)+" · "+isolate(reportDate(it,language)))}
                    if(!canReview)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                    reviewNotice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
                }
            },
            confirmButton={
                SchoolButton(stringResource(R.string.curriculum_publish),enabled=canReview&&!publicationInFlight,
                    busy=publicationInFlight,reserveBusy=true,variant=SchoolButtonVariant.Primary,onClick={
                        if(publicationInFlight||!reviewReady)return@SchoolButton
                        publicationInFlight=true;reviewNotice=null
                        scope.launch{
                            try{
                                model.schoolCommand(attempts,"/academics/lessons/${Uri.encode(baseline.getString("id"))}/publish","POST",
                                    JSONObject().put("revision",baseline.getInt("revision"))){
                                    check(matchingNativeLessonPublication(it,baseline))
                                }
                                if(model.session?.actor==actor){reviewBaseline=null;notice=R.string.curriculum_live;changed();restorePublish=true}
                            }catch(cancelled:CancellationException){throw cancelled}
                            catch(error:HttpFailure){
                                reviewNotice=if(error.status==409)R.string.conflict else R.string.generic_error
                                if(error.status in listOf(401,403,404,409))changed()
                            }catch(_:Exception){reviewNotice=R.string.generic_error}
                            finally{publicationInFlight=false}
                        }
                    })
            },
            dismissButton={TextButton(enabled=!publicationInFlight,onClick=::closePreview){Text(stringResource(R.string.cancel))}})
    }
    notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    TextButton(enabled=!publicationInFlight&&editing==null,onClick=changed){Text(stringResource(R.string.curriculum_refresh))}
}

@Composable
private fun LanguageOptions(language:String,enabled:Boolean=true,label:Int=R.string.curriculum_source,choose:(String)->Unit){
    Text(stringResource(label),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        FilterChip(language=="ar",enabled=enabled,onClick={choose("ar")},label={Text(stringResource(R.string.language_ar))})
        FilterChip(language=="de",enabled=enabled,onClick={choose("de")},label={Text(stringResource(R.string.language_de))})
    }
}
@Composable
private fun AcademicLessonBody(value:JSONObject,language:String,headingModifier:Modifier=Modifier){
    val displayed=lessonText(value,language)
    if(displayed.language!=language)Text(stringResource(if(displayed.language=="ar")R.string.curriculum_original_ar else R.string.curriculum_original_de))
    val direction=if(displayed.language=="ar")TextDirection.Rtl else TextDirection.Ltr
    Text(displayed.title,headingModifier,style=MaterialTheme.typography.titleLarge.copy(textDirection=direction))
    Text(displayed.body,style=MaterialTheme.typography.bodyLarge.copy(textDirection=direction))
}
@Composable
internal fun AcademicLongField(label:Int,value:String,max:Int,enabled:Boolean=true,change:(String)->Unit){
    OutlinedTextField(value,{change(it.take(max))},Modifier.fillMaxWidth(),enabled=enabled,label={Text(stringResource(label))},minLines=3,shape=SchoolInputShape())
}
private fun lessonLocationLabel(value:JSONObject?,language:String):String{
    val room=value?.optJSONObject("room")?:return if(language=="de")"Raum nicht bekannt" else "القاعة غير معروفة"
    fun time(minutes:Int)=minutes.div(60).toString().padStart(2,'0')+":"+minutes.rem(60).toString().padStart(2,'0')
    return room.getString("code")+" · "+room.getString(if(language=="de")"nameDe" else "nameAr")+" · "+time(value.getInt("start"))+"–"+time(value.getInt("end"))+" ("+(if(language=="de")"laut Stundenplan" else "حسب الجدول")+")"
}
private data class LessonText(val title:String,val body:String,val language:String)
private fun lessonText(value:JSONObject,language:String):LessonText{
    val key=if(language=="ar")"Ar" else "De"
    val displayed=if(value.getString("title$key").isNotBlank())language else value.getString("sourceLanguage")
    val suffix=if(displayed=="ar")"Ar" else "De"
    return LessonText(value.getString("title$suffix"),value.getString("body$suffix"),displayed)
}
internal fun offeringLabel(value:JSONObject,language:String)=isolate(value.getString("classCode"))+" · "+
    isolate(value.getString(if(language=="ar")"classNameAr" else "classNameDe"))+" · "+
    isolate(value.getString("yearStart")+" – "+value.getString("yearEnd"))
internal fun JSONObject.string(key:String)=if(isNull(key))null else optString(key)

@Composable
internal fun <T> academicRead(path:String,refresh:Int,read:suspend (String)->T):AsyncState<T>{
    var retry by remember{mutableStateOf(0)}
    var state by remember(path){mutableStateOf<AsyncState<T>>(AsyncState.InitialLoading())}
    LaunchedEffect(path,refresh,retry){state=loadAccountSurface({retry++}){read(path)}}
    return state
}
private suspend fun IdentityViewModel.curriculumPage(path:String)=decodeData(schoolRequest(path)){
    val rows=it as JSONArray
    List(rows.length(),rows::getJSONObject)
}
@Composable
internal fun academicPages(
    model:IdentityViewModel,path:String,refresh:Int,emptyMessage:String?=null,preservePagination:Boolean=false,
    restoredCount:Int=0,onPageCount:((Int)->Unit)?=null,render:@Composable (List<JSONObject>)->Unit,
):List<JSONObject>?{
    var retry by remember{mutableStateOf(0)}
    val actor=model.session?.actor
    var state by remember(path,actor){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading())}
    var refreshing by remember(path,actor){mutableStateOf(false)}
    LaunchedEffect(path,actor,refresh,retry){
        val loaded=if(preservePagination)maxOf((state as? AsyncState.Ready)?.content?.data?.size?:0,restoredCount) else 0
        refreshing=true
        try{
            state=loadAccountSurface({retry++}){
                var page=model.curriculumPage(path)
                while(preservePagination&&page.data.size<loaded&&page.nextCursor!=null){
                    val cursor=page.nextCursor!!
                    val next=model.curriculumPage("$path&cursor=${Uri.encode(cursor)}")
                    check(next.nextCursor!=cursor){"Pagination cursor did not advance"}
                    page=WirePage(page.data+next.data,next.nextCursor)
                }
                page
            }
            (state as? AsyncState.Ready)?.content?.let{onPageCount?.invoke(it.data.size)}
        }finally{refreshing=false}
    }
    AsyncSurface(state){page->
        if(page.data.isEmpty())Text(emptyMessage?:stringResource(R.string.empty))
        render(page.data)
        page.nextCursor?.let{cursor->
            Submit(!preservePagination||!refreshing,R.string.staff_more,success=null){
                try{
                    val next=model.curriculumPage("$path&cursor=${Uri.encode(cursor)}")
                    if((state as? AsyncState.Ready)?.content==page){
                        val combined=page.data+next.data
                        state=AsyncState.Ready(WirePage(combined,next.nextCursor))
                        onPageCount?.invoke(combined.size)
                    }
                }catch(error:HttpFailure){
                    if(error.status in listOf(401,403,404))state=AsyncState.Forbidden()
                    throw error
                }
            }
        }
    }
    return (state as? AsyncState.Ready)?.content?.data
}
