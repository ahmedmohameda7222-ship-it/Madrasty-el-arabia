package de.madrasty.app.academics

import de.madrasty.app.school.studentReference
import android.net.Uri
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.school.Submit
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.timetableDate
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.SkeletonRegion
import de.madrasty.app.ui.SkeletonShape
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.SchoolSubmit
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.school.records
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.isolate
import java.math.BigDecimal
import java.text.NumberFormat
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private class GradeExitState {
    val dirty = mutableStateMapOf<String, Boolean>()
    val pending = mutableStateMapOf<String, Boolean>()
    var activeEditor by mutableStateOf<String?>(null)
    var leaveEditor:(()->Unit)?=null
}

private data class NativeGradebookOrigin(val opener:String,val classId:String?,val offset:Int)
private data class NativeGradebookSelection(val id:String,val classId:String,val offeringId:String)
private data class GradebookItemProof(val item:JSONObject,val revision:Int)
private data class NativeGradebookClass(val rooms:List<JSONObject>,val picked:JSONObject?,val refused:Boolean)
private data class GradebookPickerLease(val classId:String?,val version:Int)

private fun nativeGradebookClass(offerings:List<JSONObject>,requested:String?):NativeGradebookClass {
    val rooms=offerings.filter{it.optBoolean("canGrade")}.distinctBy{it.getString("classId")}
    val picked=rooms.find{it.getString("classId")==requested}
    return NativeGradebookClass(rooms,picked,requested!=null&&picked==null)
}
private fun nativeGradebookInboxPath(classId:String?,current:Boolean,refused:Boolean,correctionsOnly:Boolean=false):String?{
    if(!current||refused)return null
    return "/academics/grading?limit=25"+(classId?.let{"&classId="+Uri.encode(it)}?:"")+(if(correctionsOnly)"&correctionsOnly=1" else "")
}
private fun nativeGradebookInboxRows(raw:List<JSONObject>,classId:String?,correctionsOnly:Boolean=false):List<JSONObject>{
    val rows=linkedMapOf<String,JSONObject>()
    for(row in raw){
        val id=row.optString("homeworkId")
        val previous=rows[id]
        if(correctionsOnly&&(row.optJSONObject("workspaceCounts")?.optInt("toGrade",0)?:0)<=0)throw HttpFailure(404,"not_found")
        val issue=row.optString("issuedOn");val due=row.optString("dueOn")
        // The server grants historical inbox rows at the assignment issue date, not today's course filter date.
        if(!examUuid.matches(id)||classId!=null&&row.optString("classId")!=classId||!timetableDate(issue)||!timetableDate(due)||issue>due||
            row.optInt("graded",-1)<0||row.optInt("total",-1)<row.optInt("graded",-1)||
            previous!=null&&listOf("classId","offeringId","title","issuedOn","dueOn","graded","total","canEdit").any{previous.opt(it)!=row.opt(it)})
            throw HttpFailure(404,"not_found")
        if(previous==null)rows[id]=row
    }
    return rows.values.toList()
}
private fun nativeGradebookRecordMatches(record:JSONObject,id:String,classId:String?,selection:NativeGradebookSelection?):Boolean =
    examUuid.matches(id)&&record.optString("id")==id&&(classId==null||classId==record.optString("classId"))&&
        (selection==null||selection.id==id&&selection.classId==record.optString("classId")&&selection.offeringId==record.optString("offeringId"))

@Composable
fun GradebookScreen(model:IdentityViewModel,initial:String?,openHomework:(String)->Unit,close:()->Unit,homeworkWorkspace:Boolean=false,correctionsOnly:Boolean=false){
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    val actor=model.session?.actor
    val teacher=actor?.persona==Persona.Teacher
    var selected by remember(actor,initial){mutableStateOf(initial)}
    var classId by remember(actor){mutableStateOf<String?>(null)}
    var version by remember(actor){mutableStateOf(0)}
    val scroll=key(actor){rememberScrollState()}
    val exit=remember(actor,selected){GradeExitState()}
    var confirmExit by remember(actor,selected){mutableStateOf<(() -> Unit)?>(null)}
    var gradebookSelection by remember(actor){mutableStateOf<NativeGradebookSelection?>(null)}
    var gradebookOrigin by remember(actor){mutableStateOf<NativeGradebookOrigin?>(null)}
    var gradebookReturn by remember(actor){mutableStateOf<NativeGradebookOrigin?>(null)}
    val refresh by rememberUpdatedState(newValue={if(exit.pending.isEmpty()&&exit.dirty.isEmpty())version++;Unit})
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor){
        val listener=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)refresh()}
        lifecycle.addObserver(listener)
        onDispose{lifecycle.removeObserver(listener)}
    }
    LaunchedEffect(actor,model.attendanceNetworkRevision){if(model.attendanceNetworkRevision>0)refresh()}
    fun requestExit(action:()->Unit){
        if(exit.pending.isNotEmpty())return
        if(exit.dirty.isEmpty())action() else confirmExit=action
    }
    val back:()->Unit={
        val nested=exit.leaveEditor
        if(nested!=null)nested() else requestExit{
            if(selected!=null&&homeworkWorkspace&&!correctionsOnly&&initial!=null)close()
            else if(selected!=null){selected=null;gradebookSelection=null;gradebookReturn=gradebookOrigin;gradebookOrigin=null;version++}
            else close()
        }
    }
    BackHandler(onBack=back)
    confirmExit?.let{action->
        val prompt=stringResource(R.string.publish_unsaved_changes)
        val discardLabel=stringResource(R.string.publish_discard_changes)
        val cancelLabel=stringResource(R.string.cancel)
        val keep=remember{FocusRequester()}
        LaunchedEffect(keep){withFrameNanos{};runCatching{keep.requestFocus()}}
        AlertDialog(onDismissRequest={confirmExit=null},text={Text(prompt)},
            confirmButton={TextButton(enabled=exit.pending.isEmpty(),onClick={if(exit.pending.isEmpty()){confirmExit=null;action()}}){Text(discardLabel)}},
            dismissButton={TextButton(onClick={confirmExit=null},modifier=Modifier.focusRequester(keep)){Text(cancelLabel)}})
    }
    val catalog=scheduleRead(if(teacher)"/academics/offerings" else null,version,{VersionedAcademicScope(model.records(it),version)},retainConfirmed=true,retainedScope=actor)
    val choices=(catalog as? AsyncState.WithContent)?.content?.rows.orEmpty()
    val gradebookScope=nativeGradebookClass(choices,classId)
    val gradebookScopeCurrent=teacher&&(catalog as? AsyncState.Ready)?.content?.revision==version
    val refused=gradebookScopeCurrent&&gradebookScope.refused
    var lease by remember(actor){mutableStateOf<GradebookPickerLease?>(null)}
    LaunchedEffect(gradebookScopeCurrent,refused,classId,version){
        if(gradebookScopeCurrent&&!refused)lease=GradebookPickerLease(classId,version)
    }
    val confirmed=lease?.takeIf{it.classId==classId&&!refused}
    val inboxPath=if(homeworkWorkspace&&!correctionsOnly&&initial!=null)null else nativeGradebookInboxPath(classId,confirmed!=null,refused,correctionsOnly)
    val history=teachingPager(model,inboxPath.orEmpty(),classId.orEmpty(),confirmed?.version?:version,inboxPath!=null&&gradebookScopeCurrent,
        identity={it.getString("homeworkId")},mergePages={first,next->nativeGradebookInboxRows(first+next,classId,correctionsOnly)},validate={nativeGradebookInboxRows(it,classId,correctionsOnly)})
    val gradebookBrowseCurrent=gradebookScopeCurrent&&!refused&&confirmed?.version==version&&history.current&&!history.morePending&&!history.moreError
    val id=selected
    val fontScale=LocalDensity.current.fontScale
    BoxWithConstraints(Modifier.fillMaxSize(),contentAlignment=Alignment.TopCenter){
        val wide=maxWidth>=600.dp&&fontScale<1.4f
        val space=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=820.dp).fillMaxSize().safeDrawingPadding().imePadding().padding(space),
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            val title=if(id==null&&homeworkWorkspace)R.string.homework_title else if(id==null)R.string.gradebook_title else R.string.gradebook_sheet
            PolishDetailHeader(title,back,backEnabled=exit.pending.isEmpty())
            if(teacher&&id==null&&!homeworkWorkspace)Text(stringResource(R.string.academic_grades_context),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            if(!teacher)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            else if(id==null){
                Column(Modifier.weight(1f).verticalScroll(scroll),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    GradingInbox(language,version,classId,catalog,gradebookScope,gradebookScopeCurrent,refused,inboxPath!=null,history,gradebookBrowseCurrent,
                        wide,scroll,gradebookReturn,{gradebookReturn=null},correctionsOnly=correctionsOnly,changeClass={next->
                            if(gradebookScopeCurrent&&next!=classId&&(next==null||gradebookScope.rooms.any{it.getString("classId")==next})){
                                classId=next;gradebookOrigin=null;gradebookReturn=null
                            }
                        },open={entry,measured->
                            if(gradebookBrowseCurrent){
                                val work=entry.getString("homeworkId")
                                gradebookOrigin=measured
                                gradebookSelection=NativeGradebookSelection(work,entry.getString("classId"),entry.getString("offeringId"))
                                selected=work
                            }
                        })
                }
            }else{
                de.madrasty.app.ui.ActiveTask()
                val enough=gradebookScopeCurrent&&!refused&&examUuid.matches(id)
                var detailLease by remember(actor,id,classId){mutableStateOf<Int?>(null)}
                LaunchedEffect(enough,version){if(enough)detailLease=version}
                val attempted=detailLease
                val expected=gradebookSelection
                val record=scheduleRead(attempted?.let{"/academics/homework/${Uri.encode(id)}"},attempted?:version,fetch={request->
                    val value=model.timetableObject(request)
                    if(!nativeGradebookRecordMatches(value,id,classId,expected))throw HttpFailure(404,"not_found")
                    GradebookItemProof(value,attempted?:version)
                },retainConfirmed=true,retainedScope=actor)
                val gradebookItemCurrent=enough&&(record as? AsyncState.Ready)?.content?.revision==version
                when{
                    refused||!examUuid.matches(id)->AsyncSurface<Nothing>(AsyncState.Forbidden()){}
                    attempted==null->AsyncSurface(catalog,SkeletonShape.Roster){}
                    else->AsyncSurface(record,SkeletonShape.Roster){item->
                        key(id){GradeRoster(model,item.item,language,version,Modifier.weight(1f),exit,gradebookItemCurrent,::requestExit,correctionsOnly=correctionsOnly){requestExit{openHomework(id)}}}
                    }
                }
            }
        }
    }
}

@Composable
private fun GradingInbox(language:String,version:Int,classId:String?,catalog:AsyncState<VersionedAcademicScope>,scope:NativeGradebookClass,
    ready:Boolean,refused:Boolean,started:Boolean,history:TeachingPageState,current:Boolean,wide:Boolean,scroll:ScrollState,
    returning:NativeGradebookOrigin?,restored:()->Unit,correctionsOnly:Boolean=false,changeClass:(String?)->Unit,open:(JSONObject,NativeGradebookOrigin)->Unit){
    val overview=remember{FocusRequester()}
    val rows=(history.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    LaunchedEffect(classId){if(returning==null&&scroll.value>0)scroll.scrollTo(0)}
    LaunchedEffect(current,refused,returning,rows,version){
        val anchor=returning?:return@LaunchedEffect
        if(anchor.classId!=classId){restored();return@LaunchedEffect}
        if(refused||current&&rows.none{it.getString("homeworkId")==anchor.opener}){
            withFrameNanos{};runCatching{overview.requestFocus()};withFrameNanos{}
            scroll.scrollTo(anchor.offset.coerceIn(0,scroll.maxValue));restored()
        }
    }
    Text(stringResource(R.string.gradebook_title),Modifier.focusRequester(overview).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    AsyncSurface(catalog,SkeletonShape.Records){
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            FilterChip(classId==null,enabled=ready,onClick={changeClass(null)},label={Text(stringResource(R.string.gradebook_all_classes))})
            scope.rooms.forEach{room->
                val id=room.getString("classId")
                key(id){FilterChip(classId==id,enabled=ready,onClick={changeClass(id)},label={Text(offeringLabel(room,language))})}
            }
        }
    }
    if(refused)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
    if(!started)return
    if(rows.isNotEmpty()&&!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(history.state,SkeletonShape.Queue){page->
        if(page.data.isEmpty()&&current){if(correctionsOnly)Text(if(language=="ar")"لا توجد واجبات للتصحيح" else "Keine Hausaufgaben zur Korrektur")else AsyncSurface<Nothing>(AsyncState.Empty()){} }
        if(page.data.isNotEmpty())PolishGroup{
            page.data.forEachIndexed{index,row->
                val id=row.getString("homeworkId")
                key(id){
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    val name=row.getString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
                    val progress=gradedCountText(language,row.getInt("graded"),row.getInt("total"))
                    val due=reportDate(row.getString("dueOn"),language)
                    val workspaceCounts=row.optJSONObject("workspaceCounts")?.let{(if(language=="ar")"تم التسليم" else "Abgegeben")+": "+it.getInt("submitted")+" · "+(if(language=="ar")"تم التقييم" else "Bewertet")+": "+it.getInt("graded")}
                    val counts=row.optJSONObject("submissionCounts")?.let{stringResource(R.string.gradebook_submission_to_grade)+" · "+it.getInt("toGrade")+" · "+stringResource(R.string.gradebook_submission_missing)+" · "+it.getInt("notReceived")+" · "+stringResource(R.string.homework_submission_unknown)+" · "+it.getInt("unknown")}
                    val access=if(!row.optBoolean("canEdit"))stringResource(R.string.read_only)else null
                    PolishRow(title=isolate(row.getString("title")),
                        subtitle=listOfNotNull(isolate(row.getString("classCode"))+" · "+isolate(name),isolate(due),progress.takeIf{!wide},workspaceCounts,counts,access).joinToString(" · "),
                        trailing=if(wide){ {GradedCount(language,row.getInt("graded"),row.getInt("total"))} }else null,
                        enabled=current,modifier=gradebookRowFocus(id,classId,returning,current,scroll,restored),onClick={
                            if(current)open(row,NativeGradebookOrigin(id,classId,scroll.value))
                        })
                }
            }
        }
        if(page.nextCursor!=null)Submit(ready&&history.current&&!history.morePending,R.string.staff_more,success=null){history.more()}
        if(history.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    }
}
@Composable
private fun gradebookRowFocus(id:String,classId:String?,previous:NativeGradebookOrigin?,current:Boolean,scroll:ScrollState,restored:()->Unit):Modifier{
    val focus=remember(id){FocusRequester()}
    LaunchedEffect(previous,current){
        if(current&&previous?.opener==id&&previous.classId==classId){
            withFrameNanos{};runCatching{focus.requestFocus()};withFrameNanos{}
            scroll.scrollTo(previous.offset.coerceIn(0,scroll.maxValue));restored()
        }
    }
    return Modifier.focusRequester(focus)
}

private data class HomeworkScoreDraft(val raw:String,val previous:Double?,val revision:Int,val visible:Boolean,val student:String,val roster:String,val reason:String=""){
    val score get()=homeworkMark(raw)
    val valid get()=(raw.isBlank()||score!=null)&&(!visible||reason.isNotBlank())
}
private fun scoreDraft(row:JSONObject)=HomeworkScoreDraft(
    gradeNumber(row,"score")?.let{BigDecimal.valueOf(it).stripTrailingZeros().toPlainString()}.orEmpty(),
    gradeNumber(row,"score"),row.getInt("revision"),row.getBoolean("visible"),row.getString("studentId"),row.getString("rosterId"),
)

private data class NativeGradeIntent(val student:String,val roster:String,val revision:Int,val visible:Boolean,val committed:Boolean)
private fun nativeGradeDraftMatches(draft:HomeworkScoreDraft,row:JSONObject?,current:Boolean):Boolean =
    current&&row!=null&&row.optBoolean("canEdit")&&draft.student==row.getString("studentId")&&draft.roster==row.getString("rosterId")&&
        draft.revision==row.getInt("revision")&&draft.visible==row.getBoolean("visible")&&draft.previous==gradeNumber(row,"score")
private fun rebaseNativeGrade(draft:HomeworkScoreDraft,row:JSONObject):HomeworkScoreDraft? =
    if(draft.student==row.getString("studentId")&&draft.roster==row.getString("rosterId"))scoreDraft(row).copy(raw=draft.raw,reason=draft.reason)else null
private fun verifiedNativeGradeRows(raw:List<JSONObject>):List<JSONObject>{
    val pupils=linkedMapOf<String,JSONObject>()
    val used=mutableMapOf<String,String>()
    for(row in raw){
        val student=row.optString("studentId");val roster=row.optString("rosterId")
        val prior=pupils[student]
        if(!examUuid.matches(student)||!examUuid.matches(roster)||used[roster]?.let{it!=student}==true||
            prior!=null&&listOf("rosterId","revision","score","feedback","visible","canEdit","joinedOn","corrected").any{prior.opt(it)!=row.opt(it)}||prior!=null&&prior.optJSONObject("submission")?.toString()!=row.optJSONObject("submission")?.toString())
            throw HttpFailure(404,"not_found")
        if(prior==null){pupils[student]=row;used[roster]=student}
    }
    return pupils.values.toList()
}
private fun matchingNativeHomeworkGrade(receipt:JSONObject,expected:NativeGradeIntent):Boolean =
    receipt.optString("studentId")==expected.student&&receipt.optString("rosterId")==expected.roster&&
    receipt.opt("changed")==expected.committed&&receipt.opt("correction")== (expected.committed&&expected.visible)&&
    receipt.opt("revision") is Number&&receipt.optDouble("revision")==expected.revision+(if(expected.committed)1.0 else 0.0)

private fun matchingNativeHomeworkBatch(result:JSONObject,claims:List<NativeGradeIntent>):Boolean{
    val remaining=claims.associateBy{it.student}.toMutableMap()
    val rows=result.optJSONArray("rows")?:return false
    val count=result.optInt("graded",-1)
    if(rows.length()!=remaining.size||claims.size!=remaining.size||result.optInt("changedCount",-1)!=claims.count{it.committed}||
        count<0||result.optInt("total",-1)<count)return false
    for(index in 0..<rows.length()){
        val row=rows.optJSONObject(index)?:return false
        val expected=remaining.remove(row.optString("studentId"))?:return false
        if(!matchingNativeHomeworkGrade(row,expected))return false
    }
    return remaining.isEmpty()
}
private fun verifiedNativeGradeHistory(rows:List<JSONObject>,revision:Int):Boolean{
    var previous=revision.toLong()+1
    return rows.all{row->
        val value=row.optInt("revision",0).toLong()
        (value in 1..<previous).also{if(it)previous=value}
    }
}

@Composable
private fun GradeRoster(
    model: IdentityViewModel,
    homework: JSONObject,
    language: String,
    version: Int,
    modifier: Modifier,
    exit: GradeExitState,
    current:Boolean,
    requestExit:(()->Unit)->Unit,
    correctionsOnly:Boolean=false,
    openHomework: () -> Unit,
) {
    val id=homework.getString("id")
    val path="/academics/homework/$id/grades"
    val actor=model.session?.actor
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var updated by remember{mutableStateOf(0)}
    val requested=version+updated
    var confirmed by remember(actor,id){mutableStateOf<Int?>(null)}
    LaunchedEffect(current,requested){if(current&&actor?.persona==Persona.Teacher)confirmed=requested}
    val history=teachingPager(model,"$path?limit=35",id,confirmed?:requested,current&&confirmed!=null,
        identity={it.getString("studentId")},mergePages={a,b->verifiedNativeGradeRows(a+b)},validate=::verifiedNativeGradeRows)
    val rows=(history.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    val nativeGradeRosterCurrent=current&&confirmed==requested&&history.current&&!history.morePending&&!history.moreError
    val canWrite by rememberUpdatedState(nativeGradeRosterCurrent&&homework.optBoolean("canGrade"))
    val fullTotals=scheduleRead(if(current&&actor?.persona==Persona.Teacher)"/academics/homework/$id/submission/summary" else null,requested,
        fetch={model.timetableObject(it)},retainConfirmed=false,retainedScope=actor)
    var drafts by remember{mutableStateOf(emptyMap<String,HomeworkScoreDraft>())}
    val hasBulkDrafts = drafts.isNotEmpty()
    DisposableEffect(exit, hasBulkDrafts) {
        if (hasBulkDrafts) exit.dirty["bulk"] = true
        onDispose { exit.dirty.remove("bulk") }
    }
    var problems by remember{mutableStateOf(emptyMap<String,Int>())}
    var count by remember{mutableStateOf<Pair<Int,Int>?>(null)}
    var advanceStudent by remember(actor,id){mutableStateOf<String?>(null)}
    var nativeGradeFilter by remember(actor,id){mutableStateOf(if(correctionsOnly)"received" else "all")}
    val bulkScope=rememberCoroutineScope()
    val bulkFocus=LocalFocusManager.current
    val bulkKeyboard=LocalSoftwareKeyboardController.current
    var bulkFailure by remember(actor,id){mutableStateOf<Int?>(null)}

    val receivedCount=rows.count{it.isNull("score")&&it.optJSONObject("submission")?.optString("state")=="received"}
    val notReceivedCount=rows.count{it.optJSONObject("submission")?.optString("state")=="not_received"}
    val unknownCount=rows.count{it.optJSONObject("submission")?.optString("state") !in listOf("received","not_received")}
    val pendingCount=rows.count{it.has("score")&&it.isNull("score")}
    val gradedCount=rows.count{it.has("score")&&!it.isNull("score")}

    // A next target is queued only after a successful validated receipt. The
    // updated roster must still authorize it and have no imported bulk draft.
    LaunchedEffect(advanceStudent,nativeGradeRosterCurrent,history.state){
        val target=advanceStudent?:return@LaunchedEffect
        if(history.state is AsyncState.Forbidden||history.state is AsyncState.Error||history.state is AsyncState.Offline||
            nativeGradeRosterCurrent&&rows.none{it.getString("studentId")==target&&it.optBoolean("canEdit")&&it.has("score")&&it.isNull("score")&&it.optJSONObject("submission")?.optString("state")!="not_received"&&target !in drafts})advanceStudent=null
    }
    fun choose(student:String,draft:HomeworkScoreDraft?){
        drafts=if(draft==null||(draft.raw.isBlank()||draft.score!=null)&&draft.score==draft.previous)drafts-student
        else drafts+(student to draft)
        problems=problems-student
    }
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(isolate(homework.getString("title")), style = MaterialTheme.typography.titleLarge)
            if(!canWrite)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            TextButton(enabled=current,onClick = openHomework) { Text(stringResource(R.string.gradebook_homework)) }
            TextButton(onClick={updated++;count=null}){Text(stringResource(R.string.curriculum_refresh))}
            count?.let{GradedCount(language,it.first,it.second)}
            if(nativeGradeRosterCurrent&&exit.activeEditor==null){
                Text(stringResource(R.string.gradebook_loaded_score_context))
                (fullTotals as? AsyncState.Ready)?.content?.let{totals->
                    Text(stringResource(R.string.gradebook_full_roster)+" · "+stringResource(R.string.gradebook_submission_to_grade)+" · "+totals.getInt("toGrade")+" · "+stringResource(R.string.gradebook_submission_missing)+" · "+totals.getInt("notReceived")+" · "+stringResource(R.string.gradebook_filter_graded)+" · "+totals.getInt("graded")+" · "+stringResource(R.string.homework_submission_unknown)+" · "+totals.getInt("unknown"))
                }
                val counts=listOf(Triple("all",R.string.gradebook_filter_all,rows.size),Triple("pending",R.string.gradebook_filter_pending,pendingCount),Triple("graded",R.string.gradebook_filter_graded,gradedCount),Triple("received",R.string.gradebook_submission_to_grade,receivedCount),Triple("not_received",R.string.gradebook_submission_missing,notReceivedCount),Triple("unknown",R.string.homework_submission_unknown,unknownCount))
                FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    counts.forEach{(kind,label,count)->FilterChip(nativeGradeFilter==kind,enabled=exit.pending.isEmpty(),onClick={nativeGradeFilter=kind},label={Text(stringResource(label)+" · "+NumberFormat.getIntegerInstance(Locale.forLanguageTag(language)).format(count))})}
                }
                if(nativeGradeFilter!="all"&&drafts.isNotEmpty())Text(stringResource(R.string.gradebook_filter_drafts_visible))
            }
            SkeletonRegion(SkeletonShape.Roster) {
                AsyncSurface(history.state,SkeletonShape.Records){page->
                    if(page.data.isEmpty()&&nativeGradeRosterCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
                    val visibleRows=page.data.filter{row->
                        val student=row.getString("studentId")
                        nativeGradeFilter=="all"||student in drafts||advanceStudent==student||exit.activeEditor=="$path/$student"||
                            (nativeGradeFilter=="pending"&&row.has("score")&&row.isNull("score"))||
                            (nativeGradeFilter=="graded"&&row.has("score")&&!row.isNull("score"))||
                            (nativeGradeFilter=="received"&&row.isNull("score")&&row.optJSONObject("submission")?.optString("state")=="received")||
                            (nativeGradeFilter=="not_received"&&row.optJSONObject("submission")?.optString("state")=="not_received")||
                            (nativeGradeFilter=="unknown"&&row.optJSONObject("submission")?.optString("state") !in listOf("received","not_received"))
                    }
                    if(visibleRows.isEmpty()&&page.data.isNotEmpty())Text(stringResource(R.string.gradebook_filter_no_match),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                    visibleRows.forEach{row->
                        val student=row.getString("studentId")
                        key(student){
                            val draft=drafts[student]
                            val ready=canWrite&&exit.pending.isEmpty()&&exit.activeEditor==null&&(draft==null||nativeGradeDraftMatches(draft,row,true))
                            HorizontalDivider()
                            TeacherGradeIdentity(
                                name=row.getString("studentName"),
                                number=row.studentReference(),
                                scoreText=formatHomeworkMark(language,gradeNumber(row,"score")),submissionState=row.optJSONObject("submission")?.optString("state")?:"unknown",
                                raw=draft?.raw?:scoreDraft(row).raw,
                                editable=row.getBoolean("canEdit"),enabled=ready,
                            ){choose(student,(draft?:scoreDraft(row)).copy(raw=it))}
                            if(row.getBoolean("canEdit")){
                                if(draft?.visible==true)AcademicLongField(R.string.gradebook_reason,draft.reason,500,enabled=ready){
                                    choose(student,draft.copy(reason=it))
                                }
                                if(draft!=null&&!nativeGradeDraftMatches(draft,row,canWrite)){
                                    Text(stringResource(R.string.gradebook_stale),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                                    TextButton(enabled=canWrite&&exit.pending.isEmpty()&&exit.activeEditor==null,onClick={
                                        rebaseNativeGrade(draft,row)?.let{choose(student,it)}
                                    }){Text(stringResource(R.string.gradebook_reapply))}
                                    TextButton(enabled=exit.pending.isEmpty(),onClick={requestExit{choose(student,null)}}){Text(stringResource(R.string.cancel))}
                                }
                            }
                            problems[student]?.let{Text(stringResource(it))}
                            val nextStudent=page.data.dropWhile{it.getString("studentId")!=student}.drop(1).firstOrNull{
                                it.optBoolean("canEdit")&&it.has("score")&&it.isNull("score")&&it.optJSONObject("submission")?.optString("state")!="not_received"&&it.getString("studentId") !in drafts
                            }?.getString("studentId")
                            GradeIndividually(model,"$path/$student",row,language,exit,canWrite,requestExit,{updated++},
                                nextStudent=nextStudent,autoOpen=advanceStudent==student&&nativeGradeRosterCurrent,
                                consumed={advanceStudent=null}){next->choose(student,null);if(next!=null&&nativeGradeFilter=="graded")nativeGradeFilter="all";advanceStudent=next;updated++}
                            val submission=row.optJSONObject("submission")
                            val submissionState=submission?.optString("state")
                            var showSubmissionOptions by remember(student,submissionState){mutableStateOf(false)}
                            if(submission!=null&&row.optBoolean("canEdit")){
                                TextButton(enabled=ready&&!hasBulkDrafts,modifier=Modifier.testTag("submission-options-$student"),onClick={showSubmissionOptions=!showSubmissionOptions}){Text(if(language=="ar")"تغيير حالة التسليم" else "Abgabestatus ändern")}
                                if(showSubmissionOptions)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                    listOf("received" to R.string.gradebook_submission_record_received,"not_received" to R.string.gradebook_submission_record_missing).forEach{(state,label)->
                                        TextButton(enabled=ready&&!hasBulkDrafts&&submissionState!=state,onClick={
                                            if(!canWrite||exit.pending.isNotEmpty()||hasBulkDrafts||exit.activeEditor!=null)return@TextButton
                                            val revision=submission.getInt("revision")
                                            exit.pending["submission"]=true;bulkFailure=null
                                            bulkScope.launch{
                                                try{
                                                    model.schoolCommand(attempts,"/academics/homework/$id/submission/$student","PATCH",JSONObject().put("state",state).put("revision",revision)){
                                                        check(it.getString("studentId")==student&&it.getString("rosterId")==row.getString("rosterId")&&it.getString("state")==state&&it.getInt("revision")==revision+1&&it.getBoolean("changed"))
                                                    }
                                                    if(model.session?.actor==actor)updated++
                                                }catch(cancelled:CancellationException){throw cancelled}
                                                catch(error:HttpFailure){if(model.session?.actor==actor){bulkFailure=if(error.status==409)R.string.conflict else R.string.generic_error;if(error.status in listOf(401,403,404,409))updated++}}
                                                catch(_:Exception){if(model.session?.actor==actor)bulkFailure=R.string.generic_error}
                                                finally{exit.pending.remove("submission")}
                                            }
                                        }){Text(stringResource(label))}
                                    }
                                }
                            }
                        }
                    }
                    if(page.nextCursor!=null)Submit(current&&confirmed==requested&&history.current&&!history.morePending&&exit.pending.isEmpty(),R.string.staff_more,success=null){history.more()}
                    if(history.moreError)Text(stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error)
                }
            }
        }
        // The bulk command owns one pending flag from click through validated
        // response. The same flag drives the action, exit guard and draft lock.
        if(homework.optBoolean("canGrade")&&(drafts.isNotEmpty()||exit.pending["bulk"]==true)){
            SchoolButton(label=stringResource(R.string.gradebook_bulk),variant=SchoolButtonVariant.Primary,
                enabled=canWrite&&exit.pending.isEmpty()&&exit.activeEditor==null&&drafts.isNotEmpty()&&drafts.size<=1000,
                busy=exit.pending["bulk"]==true,reserveBusy=true,onClick={
                if(!canWrite||exit.pending.isNotEmpty()||exit.activeEditor!=null||drafts.isEmpty()||drafts.size>1000)return@SchoolButton
                val candidates=drafts.entries.toList()
                val invalid=candidates.filterNot{entry->entry.value.valid&&nativeGradeDraftMatches(entry.value,rows.find{it.getString("studentId")==entry.key},canWrite)}
                if(invalid.isNotEmpty()){
                    problems=invalid.associate{it.key to R.string.gradebook_invalid}
                    bulkFailure=R.string.generic_error
                    return@SchoolButton
                }
                val payload=JSONArray()
                for((student,draft) in candidates){
                    val row=JSONObject().put("studentId",student).put("revision",draft.revision).put("score",draft.score?:JSONObject.NULL)
                    if(draft.reason.isNotBlank())row.put("reasonIfCorrection",draft.reason.trim())
                    payload.put(row)
                }
                val expected=candidates.map{(_,draft)->NativeGradeIntent(draft.student,draft.roster,draft.revision,draft.visible,draft.score!=draft.previous)}
                bulkFailure=null
                // Saving ends data entry. Keep the actual footer accessible as
                // the IME closes and never expose a second enabled save action.
                exit.pending["bulk"] = true
                bulkFocus.clearFocus()
                bulkKeyboard?.hide()
                bulkScope.launch{
                    try{
                        val posted=model.schoolCommand(attempts,"$path/bulk","POST",JSONObject().put("rows",payload)){check(matchingNativeHomeworkBatch(it,expected))}
                        if(model.session?.actor!=actor)return@launch
                        val committed=candidates.associate{it.key to it.value}
                        drafts=drafts.filter{(student,draft)->draft!=committed[student]};problems=emptyMap()
                        count=posted.getInt("graded") to posted.getInt("total")
                        updated++
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(error:HttpFailure){
                        if(model.session?.actor!=actor)return@launch
                        problems=error.fields.entries.mapNotNull{(key,message)->
                            val matching=gradeErrorField.matchEntire(key)?.groupValues?.get(1)?:return@mapNotNull null
                            val student=matching.toIntOrNull()?.let{candidates.getOrNull(it)?.key}?:matching
                            student to if(message=="error.staleRevision")R.string.conflict else R.string.gradebook_invalid
                        }.toMap()
                        bulkFailure=if(error.status==409)R.string.conflict else R.string.generic_error
                        if(error.status in listOf(401,403,404,409))updated++
                    }catch(_:Exception){if(model.session?.actor==actor)bulkFailure=R.string.generic_error}
                    finally {
                        exit.pending.remove("bulk")
                    }
                }
            })
        }
        bulkFailure?.let{failure->Text(stringResource(failure),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
    }
}
@Composable
internal fun TeacherGradeIdentity(name:String,number:String,scoreText:String,raw:String,editable:Boolean,enabled:Boolean=true,submissionState:String?=null,change:(String)->Unit){
    PolishGroup {
        Column(Modifier.fillMaxWidth().heightIn(min=56.dp).padding(horizontal=12.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
            Text(isolate(name),Modifier.fillMaxWidth(),style=MaterialTheme.typography.titleMedium)
            Text(isolate(number),style=MaterialTheme.typography.bodySmall)
            if(submissionState!=null)Text(stringResource(homeworkSubmissionLabel(submissionState)),color=if(submissionState=="received")MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            Text(scoreText,style=MaterialTheme.typography.bodyMedium)
            if(editable)ScoreField(R.string.homework_score,raw,Modifier.align(Alignment.End).widthIn(max=140.dp).heightIn(min=48.dp),studentNumber=number,enabled=enabled,changed=change)
        }
    }
}

private val gradeErrorField=Regex("rows\\.([^.]+)(?:\\..*)?")

private data class FeedbackDraft(val score:HomeworkScoreDraft,val raw:String,val previous:String?)

@Composable
private fun GradeIndividually(model:IdentityViewModel,path:String,row:JSONObject,language:String,exit:GradeExitState,current:Boolean,requestExit:(()->Unit)->Unit,reload:()->Unit,
    nextStudent:String?,autoOpen:Boolean,consumed:()->Unit,changed:(String?)->Unit){
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var editor by remember{mutableStateOf<FeedbackDraft?>(null)}
    var showHistory by remember{mutableStateOf(false)}
    var acknowledged by remember{mutableStateOf(false)}
    row.string("feedback")?.let{Text(isolate(it))}
    val draft=editor
    val actor=model.session?.actor
    val openFocus=remember{FocusRequester()}
    val draftFocus=remember{FocusRequester()}
    var restore by remember{mutableStateOf(false)}
    fun closeEditor(){editor=null;exit.activeEditor=null;restore=true}
    val hasChanges = draft != null && (
        draft.score.score != draft.score.previous ||
        !draft.score.valid ||
        draft.raw.trim().takeIf(String::isNotEmpty) != draft.previous ||
        draft.score.reason.isNotBlank()
    )
    DisposableEffect(exit,path){
        onDispose{if(exit.activeEditor==path){exit.activeEditor=null;exit.leaveEditor=null}}
    }
    DisposableEffect(exit, path, hasChanges) {
        if (hasChanges) exit.dirty[path] = true
        onDispose { exit.dirty.remove(path) }
    }
    DisposableEffect(path,draft!=null,hasChanges){
        if(draft!=null)exit.leaveEditor={
            if(exit.pending.isEmpty()){
                if(hasChanges)requestExit(::closeEditor)else closeEditor()
            }
        }
        onDispose{if(draft!=null)exit.leaveEditor=null}
    }
    LaunchedEffect(draft!=null){if(draft!=null){withFrameNanos{};runCatching{draftFocus.requestFocus()}}}
    LaunchedEffect(restore,current){if(restore&&current){withFrameNanos{};runCatching{openFocus.requestFocus()};restore=false}}
    val currentDraft=draft!=null&&nativeGradeDraftMatches(draft.score,row,current)&&draft.previous==row.string("feedback")
    val available=current&&exit.pending.isEmpty()&&(exit.activeEditor==null||exit.activeEditor==path)
    LaunchedEffect(autoOpen,available){
        if(autoOpen&&available&&draft==null&&row.getBoolean("canEdit")&&row.has("score")&&row.isNull("score")){
            val before=row.string("feedback")
            exit.activeEditor=path
            editor=FeedbackDraft(scoreDraft(row),before.orEmpty(),before)
            acknowledged=false
            consumed()
        }
    }
    if(row.getBoolean("canEdit")||draft!=null){
        if(draft==null)SchoolButton(stringResource(R.string.gradebook_individual),enabled=available,variant=SchoolButtonVariant.Primary,modifier=Modifier.focusRequester(openFocus).semantics{contentDescription=row.getString("studentName")},onClick={
            if(!available)return@SchoolButton
            val before=row.string("feedback")
            exit.activeEditor=path
            editor=FeedbackDraft(scoreDraft(row),before.orEmpty(),before)
            acknowledged=false
        })
        else{
            de.madrasty.app.ui.ActiveTask(preventBack=exit.pending[path]==true)
            if(!currentDraft)Text(stringResource(R.string.gradebook_stale),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            val focusManager=LocalFocusManager.current
            val keyboard=LocalSoftwareKeyboardController.current
            ScoreField(R.string.homework_score, draft.score.raw, modifier=Modifier.focusRequester(draftFocus).heightIn(min=48.dp), studentNumber = row.studentReference(),enabled=available&&currentDraft) {editor=draft.copy(score=draft.score.copy(raw=it))}
            AcademicLongField(R.string.homework_feedback,draft.raw,3000,enabled=available&&currentDraft){editor=draft.copy(raw=it)}
            if(draft.score.visible)AcademicLongField(R.string.gradebook_reason,draft.score.reason,500,enabled=available&&currentDraft){
                editor=draft.copy(score=draft.score.copy(reason=it))
            }
            val proposedScore=draft.score.score
            val feedback=draft.raw.trim().takeIf(String::isNotEmpty)
            val scoreChanged=proposedScore!=draft.score.previous
            val feedbackChanged=feedback!=draft.previous
            val saveReady=available&&currentDraft&&draft.score.valid&&(scoreChanged||feedbackChanged)
            suspend fun saveIndividual(advance:Boolean){
                if(!currentDraft||exit.pending.isNotEmpty()||exit.activeEditor!=path)return
                // Save is an explicit end to text entry. Do not leave an
                // editor focused where it can reopen the IME over pending actions.
                focusManager.clearFocus()
                keyboard?.hide()
                val body=JSONObject().put("revision",draft.score.revision)
                if(scoreChanged)body.put("score",proposedScore?:JSONObject.NULL)
                if(feedbackChanged)body.put("feedback",feedback?:JSONObject.NULL)
                if(draft.score.reason.isNotBlank())body.put("reasonIfCorrection",draft.score.reason.trim())
                exit.pending[path] = true
                try{
                    val proof=NativeGradeIntent(draft.score.student,draft.score.roster,draft.score.revision,draft.score.visible,scoreChanged||feedbackChanged)
                    model.schoolCommand(attempts,path,"PATCH",body){check(matchingNativeHomeworkGrade(it,proof))}
                    if(model.session?.actor!=actor)return
                    val next=if(advance)nextStudent else null
                    if(editor==draft){closeEditor();if(next!=null)restore=false}
                    acknowledged=true;changed(next)
                }catch(error:HttpFailure){
                    if(error.status in listOf(401,403,404,409))reload()
                    throw error
                } finally {
                    exit.pending.remove(path)
                }
            }
            SchoolSubmit(saveReady,success=null){saveIndividual(false)}
            if(nextStudent!=null)Submit(saveReady,label=R.string.gradebook_save_next,success=null,variant=SchoolButtonVariant.Secondary){saveIndividual(true)}
            if(!currentDraft)TextButton(enabled=available&&row.optBoolean("canEdit"),onClick={
                val refreshed=rebaseNativeGrade(draft.score,row)
                if(refreshed!=null)editor=FeedbackDraft(refreshed,draft.raw,row.string("feedback"))
            }){Text(stringResource(R.string.gradebook_reapply))}
            TextButton(enabled=exit.pending[path]!=true,onClick={if(hasChanges)requestExit(::closeEditor)else closeEditor()}){Text(stringResource(R.string.cancel))}
        }
    }
    if(acknowledged)Text(stringResource(R.string.saved))
    if(row.getBoolean("corrected")){
        TextButton(onClick={showHistory=!showHistory}){Text(stringResource(R.string.academic_correction_history))}
        if(showHistory)GradeHistory(model,path,language,row.getInt("revision"),current)
    }
}

@Composable
private fun GradeHistory(model:IdentityViewModel,path:String,language:String,revision:Int,current:Boolean){
    val actor=model.session?.actor
    var last by remember(path,actor){mutableStateOf<Int?>(null)}
    LaunchedEffect(current,revision){if(current)last=revision}
    val requested=last
    val read=scheduleRead(if(requested!=null)path else null,requested?:revision,{VersionedAcademicScope(model.records(it),requested?:revision)},retainConfirmed=true,retainedScope=actor)
    if(!current)Text(stringResource(R.string.read_only))
    AsyncSurface(read,SkeletonShape.Records){record->
        val items=record.rows
        if(!verifiedNativeGradeHistory(items,revision)){AsyncSurface<Nothing>(AsyncState.Forbidden()){};return@AsyncSurface}
        if(items.isEmpty())AsyncSurface<Nothing>(AsyncState.Empty()){}
        for(entry in items){
            Text(isolate(formatExamStamp(entry.getString("occurredAt"),language)))
            entry.string("actorName")?.let{Text(isolate(it))}
            Text(stringResource(R.string.gradebook_before)+" · "+formatHomeworkMark(language,gradeNumber(entry,"previousScore")))
            entry.string("previousFeedback")?.let{Text(isolate(it))}
            Text(stringResource(R.string.gradebook_after)+" · "+formatHomeworkMark(language,gradeNumber(entry,"score")))
            entry.string("feedback")?.let{Text(isolate(it))}
            Text(isolate(entry.getString("reason")))
        }
    }
}

private val numberPattern=Regex("[0-9]+(?:\\.[0-9]+)?")
private fun homeworkMark(raw:String):Double?{
    val normalized=buildString{
        for(char in raw.trim())when(char){
            in '٠'..'٩'->append(char-'٠')
            in '۰'..'۹'->append(char-'۰')
            ',', '٫'->append('.')
            else->append(char)
        }
    }
    if(!numberPattern.matches(normalized))return null
    val amount=normalized.toBigDecimalOrNull()?:return null
    if(amount>BigDecimal.valueOf(20)||amount.multiply(BigDecimal.valueOf(2)).stripTrailingZeros().scale()>0)return null
    return amount.toDouble()
}
private fun gradeNumber(item:JSONObject,key:String):Double?=if(item.isNull(key))null else item.getDouble(key)
@Composable
private fun formatHomeworkMark(language:String,score:Double?):String{
    if(score==null)return stringResource(R.string.academic_mark_pending)
    val fmt=NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).apply{maximumFractionDigits=1}
    return isolate(fmt.format(score)+" / "+fmt.format(20))
}
@Composable
private fun gradedCountText(language:String,graded:Int,total:Int):String{
    val fmt=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language))
    return stringResource(R.string.gradebook_graded)+" · "+isolate(fmt.format(graded)+" / "+fmt.format(total))
}
@Composable
private fun GradedCount(language:String,graded:Int,total:Int){Text(gradedCountText(language,graded,total))}
