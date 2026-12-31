package de.madrasty.app.academics

import de.madrasty.app.school.studentReference
import android.net.Uri
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Submit
import de.madrasty.app.school.records
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishEditor
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.isolate
import java.math.BigDecimal
import java.text.NumberFormat
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private data class ToPublish(val student:String,val name:String,val score:Double,val revision:Int,val result:String,val enrollment:String)
private data class ReviewedBatch(val exam:String,val revision:Int,val maximum:Double,val entries:List<ToPublish>)
private data class NativeExamMarkLease(val exam:String,val revision:Int,val maximum:Double,val row:JSONObject)
private data class NativeExamDraft(val points:String,val feedback:String,val reason:String)
private data class NativeExamCorrection(val score:Double,val feedback:String?,val reason:String,val rowRevision:Int,val examRevision:Int)

private fun sameNativeExamRow(a:JSONObject,b:JSONObject):Boolean = listOf(
    "studentId","enrollmentId","revision","resultId","score","feedback","publishedId","publishedRevision",
    "publishedScore","publishedMaxScore","canMark","canCorrect","eligible","readyToPublish",
).all{a.opt(it)==b.opt(it)}

private fun nativeExamRosterRows(raw:List<JSONObject>):List<JSONObject>{
    val rows=linkedMapOf<String,JSONObject>()
    for(row in raw){
        val id=row.getString("studentId")
        val old=rows[id]
        if(!examUuid.matches(id)||!examUuid.matches(row.getString("enrollmentId"))||
            old!=null&&!sameNativeExamRow(old,row)||
            row.optBoolean("readyToPublish")&&(row.isNull("resultId")||!row.isNull("publishedId")||row.isNull("score"))||
            !row.isNull("publishedId")&&(row.isNull("resultId")||row.isNull("publishedRevision")||row.isNull("publishedMaxScore")))
            throw HttpFailure(404,"not_found")
        if(old==null)rows[id]=row
    }
    return rows.values.toList()
}

private fun publicationChoice(row:JSONObject):ToPublish?{
    if(!row.optBoolean("readyToPublish")||!row.isNull("publishedId"))return null
    val result=row.string("resultId")?:return null
    val score=examValue(row,"score")?:return null
    return ToPublish(row.getString("studentId"),row.getString("studentName"),score,row.getInt("revision"),result,row.getString("enrollmentId"))
}

private fun nativeExamBatchCurrent(review:ReviewedBatch,exam:JSONObject,rows:List<JSONObject>,current:Boolean):Boolean =
    current&&exam.optBoolean("canPublish")&&review.exam==exam.getString("id")&&review.revision==exam.getInt("revision")&&
        review.maximum==exam.getDouble("maxScore")&&review.entries.size in 1..1000&&review.entries.map{it.student}.distinct().size==review.entries.size&&
        review.entries.all{picked->rows.any{publicationChoice(it)==picked}}

private fun matchingNativeExamBatch(receipt:JSONObject,review:ReviewedBatch):Boolean{
    if(!examUuid.matches(receipt.optString("batchId")))return false
    val rows=receipt.optJSONArray("rows")?:return false
    val expected=review.entries.associateBy{it.student}.toMutableMap()
    if(expected.size!=review.entries.size||rows.length()!=expected.size)return false
    val seen=mutableSetOf<String>()
    for(index in 0..<rows.length()){
        val row=rows.optJSONObject(index)?:return false
        val pick=expected.remove(row.optString("studentId"))?:return false
        val publication=row.optString("publicationId")
        if(!examUuid.matches(publication)||!seen.add(publication)||row.optString("resultId")!=pick.result||
            row.opt("revision") !is Number||row.optDouble("revision")!=pick.revision+1.0)return false
    }
    return expected.isEmpty()
}

private fun nativeExamMarkCurrent(baseline:NativeExamMarkLease,exam:JSONObject,row:JSONObject?,current:Boolean):Boolean =
    current&&row!=null&&baseline.exam==exam.getString("id")&&baseline.revision==exam.getInt("revision")&&
        baseline.maximum==exam.getDouble("maxScore")&&sameNativeExamRow(baseline.row,row)&&
        row.optBoolean(if(row.isNull("publishedId"))"canMark" else "canCorrect")

private fun matchingNativeExamMark(receipt:JSONObject,row:JSONObject):Boolean =
    examUuid.matches(receipt.optString("resultId"))&&receipt.opt("revision") is Number&&receipt.optDouble("revision")==row.getInt("revision")+1.0&&
        (row.isNull("resultId")||receipt.optString("resultId")==row.getString("resultId"))

private fun matchingNativeExamCorrection(receipt:JSONObject,row:JSONObject):Boolean =
    !row.isNull("resultId")&&!row.isNull("publishedId")&&receipt.optString("resultId")==row.getString("resultId")&&
        receipt.optString("studentId")==row.getString("studentId")&&examUuid.matches(receipt.optString("batchId"))&&
        examUuid.matches(receipt.optString("publicationId"))&&receipt.optString("publicationId")!=row.getString("publishedId")&&
        receipt.opt("revision") is Number&&receipt.optDouble("revision")==row.getInt("revision")+1.0

@Composable
internal fun ExamMarksScreen(model:IdentityViewModel,exam:JSONObject,language:String,version:Int,current:Boolean,scroll:ScrollState,
    publish:(NativeTeachingGate?)->Unit,backTask:((() -> Unit)?)->Unit,close:()->Unit,changed:(Int?)->Unit){
    val actor=model.session?.actor
    val id=exam.getString("id")
    val maximum=exam.getDouble("maxScore")
    val path="/academics/exams/${Uri.encode(id)}"
    var selection by remember(actor,id){mutableStateOf(emptyMap<String,ToPublish>())}
    var review by remember(actor,id){mutableStateOf<ReviewedBatch?>(null)}
    var edit by remember(actor,id){mutableStateOf<NativeExamMarkLease?>(null)}
    var updated by remember(actor,id){mutableStateOf(0)}
    var lastLease by remember(actor,id){mutableStateOf<Int?>(null)}
    var returnFocus by remember{mutableStateOf<String?>(null)}
    var opener by remember{mutableStateOf<String?>(null)}
    var openerOffset by remember{mutableStateOf(0)}
    val heading=remember{FocusRequester()}
    val batchFocus=remember{FocusRequester()}
    val request=version+updated
    val ready=current&&actor?.persona==Persona.Teacher
    LaunchedEffect(ready,request){if(ready)lastLease=request}
    val history=teachingPager(model,"$path/marks?limit=30",id,lastLease?:request,ready&&lastLease!=null,
        identity={it.getString("studentId")},mergePages={first,more->nativeExamRosterRows(first+more)},validate=::nativeExamRosterRows)
    val rows=(history.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    val nativeExamRosterCurrent=ready&&lastLease==request&&history.current&&!history.morePending&&!history.moreError
    val planned=ReviewedBatch(id,exam.getInt("revision"),maximum,selection.values.toList())
    val batchReady=nativeExamBatchCurrent(planned,exam,rows,nativeExamRosterCurrent)
    val selected=edit
    val reviewed=review
    val latestBack by rememberUpdatedState(backTask)
    fun restore(){returnFocus=opener;opener=null}
    fun closeReview(){review=null;restore()}
    fun closeEdit(){edit=null;restore()}
    fun refresh(){updated++;changed(null)}
    DisposableEffect(selected!=null,reviewed!=null){
        val owned=selected!=null||reviewed!=null
        if(owned)latestBack{if(reviewed!=null)closeReview() else closeEdit()}
        onDispose{if(owned)latestBack(null)}
    }
    ActiveTask()
    LaunchedEffect(heading){withFrameNanos{};runCatching{heading.requestFocus()}}
    LaunchedEffect(returnFocus,rows,nativeExamRosterCurrent,batchReady){
        val target=returnFocus?:return@LaunchedEffect
        val row=rows.firstOrNull{it.getString("studentId")==target}
        val available=if(target=="batch")batchReady else nativeExamRosterCurrent&&row?.optBoolean(if(row.isNull("publishedId"))"canMark" else "canCorrect")==true
        if(!available||target=="batch"){
            withFrameNanos{};runCatching{(if(available)batchFocus else heading).requestFocus()};withFrameNanos{}
            scroll.scrollTo(openerOffset.coerceIn(0,scroll.maxValue));returnFocus=null
        }
    }
    Text(stringResource(R.string.exam_marks),Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(reviewed!=null){
        ExamBatchReview(model,path,reviewed,language,nativeExamBatchCurrent(reviewed,exam,rows,nativeExamRosterCurrent),publish,::closeReview,::refresh){
            selection=emptyMap();closeReview();updated++;changed(R.string.exam_results_published)
        }
        return
    }
    if(selected!=null){
        val student=selected.row.getString("studentId")
        ExamMarkForm(model,path,selected,language,nativeExamMarkCurrent(selected,exam,rows.firstOrNull{it.getString("studentId")==student},nativeExamRosterCurrent),
            publish,::closeEdit,::refresh){notice->
            selection=selection-student;closeEdit();updated++;changed(notice)
        }
        return
    }
    TextButton(onClick=close){Text(stringResource(R.string.exam_back_to_detail))}
    if(selection.isNotEmpty()){
        val amount=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language)).format(selection.size)
        SchoolButton(stringResource(R.string.exam_batch_review)+" · "+isolate(amount),enabled=batchReady,modifier=Modifier.focusRequester(batchFocus),
            onClick={if(batchReady){opener="batch";openerOffset=scroll.value;review=planned}})
        if(!batchReady)TextButton(onClick={selection=emptyMap()}){Text(stringResource(R.string.cancel))}
    }
    if(rows.isNotEmpty()&&!nativeExamRosterCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(history.state,SkeletonShape.Roster){page->
        if(page.data.isEmpty()&&nativeExamRosterCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
        for(row in page.data){
            val student=row.getString("studentId")
            key(student){
                val score=examValue(row,"score")
                val published=!row.isNull("publishedId")
                val candidate=publicationChoice(row)
                val focus=remember{FocusRequester()}
                LaunchedEffect(returnFocus,nativeExamRosterCurrent){
                    if(returnFocus==student&&nativeExamRosterCurrent){
                        withFrameNanos{};runCatching{focus.requestFocus()};withFrameNanos{}
                        scroll.scrollTo(openerOffset.coerceIn(0,scroll.maxValue));returnFocus=null
                    }
                }
                PolishGroup{
                    Column(Modifier.testTag("exam-mark-row-$student").padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                        Text(isolate(row.getString("studentName"))+" · "+isolate(row.studentReference()),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                        Text(stringResource(if(published)R.string.exam_result else R.string.exam_result_pending))
                        Text(examPoints(language,if(published)examValue(row,"publishedScore") else score,examValue(row,"publishedMaxScore")?:maximum))
                        row.string("feedback")?.let{Text(isolate(it))}
                        if(!published&&candidate==null&&score!=null)Text(stringResource(R.string.exam_revisit_score))
                        if(exam.optBoolean("canPublish")&&candidate!=null){
                            val checked=selection[student]==candidate
                            FilterChip(checked,enabled=nativeExamRosterCurrent,
                                onClick={if(nativeExamRosterCurrent)selection=if(checked)selection-student else selection+(student to candidate)},
                                label={Text(stringResource(R.string.exam_include)+" · "+isolate(row.getString("studentName")))})
                        }
                        if(row.optBoolean(if(published)"canCorrect" else "canMark"))SchoolButton(
                            stringResource(if(published)R.string.exam_correct else R.string.exam_enter_mark),enabled=nativeExamRosterCurrent,
                            modifier=Modifier.focusRequester(focus),onClick={
                                if(nativeExamRosterCurrent){opener=student;openerOffset=scroll.value;edit=NativeExamMarkLease(id,exam.getInt("revision"),maximum,row)}
                            })
                        if(published)ExamHistory(model,path,row,language,nativeExamRosterCurrent)
                    }
                }
            }
        }
        if(page.nextCursor!=null)Submit(ready&&lastLease==request&&history.current&&!history.morePending,R.string.staff_more,success=null){history.more()}
        if(history.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    }
}

@Composable
private fun ExamBatchReview(model:IdentityViewModel,path:String,review:ReviewedBatch,language:String,current:Boolean,
    publish:(NativeTeachingGate?)->Unit,cancel:()->Unit,reload:()->Unit,saved:()->Unit){
    val actor=model.session?.actor
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var inFlight by remember{mutableStateOf(false)}
    var notice by remember{mutableStateOf<Int?>(null)}
    val coroutine=rememberCoroutineScope()
    val heading=remember{FocusRequester()}
    var restore by remember{mutableStateOf(false)}
    val window=LocalWindowInfo.current.isWindowFocused
    val requestExit=examTaskExit(true,inFlight,publish){restore=true}
    val isCurrent by rememberUpdatedState(current&&actor?.persona==Persona.Teacher)
    ActiveTask(preventBack=inFlight)
    LaunchedEffect(heading){withFrameNanos{};runCatching{heading.requestFocus()}}
    LaunchedEffect(window,restore){if(window&&restore){withFrameNanos{};restore=false;runCatching{heading.requestFocus()}}}
    PolishEditor(true){
        Text(stringResource(R.string.exam_batch_review),Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
        review.entries.forEach{row->Text(isolate(row.name)+" · "+examPoints(language,row.score,review.maximum),Modifier.testTag("exam-reviewed-pupil-${row.student}"))}
        if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        SchoolButton(stringResource(R.string.exam_publish_results),enabled=isCurrent&&!inFlight,variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
            if(inFlight||!isCurrent)return@SchoolButton
            val rows=JSONArray()
            review.entries.forEach{rows.put(JSONObject().put("studentId",it.student).put("revision",it.revision))}
            val body=JSONObject().put("revision",review.revision).put("reviewedRows",rows)
            inFlight=true;notice=null
            coroutine.launch{
                try{
                    model.schoolCommand(attempts,"$path/results/publish","POST",body){check(matchingNativeExamBatch(it,review))}
                    if(model.session?.actor==actor)saved()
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

@Composable
private fun ExamMarkForm(model:IdentityViewModel,path:String,lease:NativeExamMarkLease,language:String,current:Boolean,
    publish:(NativeTeachingGate?)->Unit,cancel:()->Unit,reload:()->Unit,saved:(Int)->Unit){
    val actor=model.session?.actor
    val row=lease.row
    val student=Uri.encode(row.getString("studentId"))
    val published=!row.isNull("publishedId")
    val initial=remember{
        NativeExamDraft(examValue(row,"score")?.let{BigDecimal.valueOf(it).stripTrailingZeros().toPlainString()}.orEmpty(),row.string("feedback").orEmpty(),"")
    }
    var draft by remember{mutableStateOf(initial)}
    var review by remember{mutableStateOf<NativeExamCorrection?>(null)}
    var inFlight by remember{mutableStateOf(false)}
    var notice by remember{mutableStateOf<Int?>(null)}
    var restore by remember{mutableStateOf(false)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val coroutine=rememberCoroutineScope()
    val focus=remember{FocusRequester()}
    val window=LocalWindowInfo.current.isWindowFocused
    val requestExit=examTaskExit(draft!=initial||review!=null,inFlight,publish){restore=true}
    ActiveTask(preventBack=inFlight)
    LaunchedEffect(review!=null){withFrameNanos{};runCatching{focus.requestFocus()}}
    LaunchedEffect(window,restore){if(window&&restore){withFrameNanos{};restore=false;runCatching{focus.requestFocus()}}}
    val points=parseActivityScore(draft.points)?.toDouble()
    val within=points!=null&&points<=lease.maximum
    val feedback=draft.feedback.trim().takeIf(String::isNotEmpty)
    val correction=if(published&&within&&draft.reason.isNotBlank()&&
        (points!=examValue(row,"publishedScore")||feedback!=row.string("feedback")||lease.maximum!=examValue(row,"publishedMaxScore")))
        NativeExamCorrection(checkNotNull(points),feedback,draft.reason.trim(),row.getInt("revision"),lease.revision) else null
    val allow=current&&actor?.persona==Persona.Teacher&&(if(published)correction!=null else within||draft.points.isBlank())
    val allowed by rememberUpdatedState(allow)
    PolishEditor(true){
        Text(stringResource(if(published)R.string.exam_review_correction else R.string.exam_enter_mark)+" · "+isolate(row.getString("studentName")),
            Modifier.focusRequester(focus).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
        val reviewed=review
        if(reviewed==null){
            ScoreField(R.string.academic_score,draft.points,enabled=!inFlight,
                errorMessage=if(draft.points.isNotBlank()&&!within)stringResource(R.string.exam_invalid_score) else null){draft=draft.copy(points=it)}
            Text(stringResource(R.string.academic_maximum)+" · "+isolate(NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).format(lease.maximum)))
            AcademicLongField(R.string.homework_feedback,draft.feedback,3000,enabled=!inFlight){draft=draft.copy(feedback=it)}
            if(published)AcademicLongField(R.string.evaluation_reason,draft.reason,500,enabled=!inFlight){draft=draft.copy(reason=it)}
        }else{
            Text(examPoints(language,reviewed.score,lease.maximum))
            reviewed.feedback?.let{Text(isolate(it))}
            Text(isolate(reviewed.reason))
        }
        if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        val action=if(!published)R.string.school_save else if(reviewed==null)R.string.exam_review_correction else R.string.evaluation_confirm
        SchoolButton(stringResource(action),enabled=allow&&!inFlight,variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
            if(inFlight||!allowed)return@SchoolButton
            if(published&&reviewed==null){review=correction;notice=null;return@SchoolButton}
            if(published&&reviewed!=correction)return@SchoolButton
            val body=JSONObject().put("revision",row.getInt("revision")).put("score",(reviewed?.score?:points)?:JSONObject.NULL)
                .put("feedback",(reviewed?.feedback?:feedback)?:JSONObject.NULL)
            inFlight=true;notice=null
            coroutine.launch{
                try{
                    if(reviewed!=null)model.schoolCommand(attempts,"$path/results/$student/correct","POST",
                        body.put("reason",reviewed.reason).put("examRevision",reviewed.examRevision)){check(matchingNativeExamCorrection(it,row))}
                    else model.schoolCommand(attempts,"$path/marks/$student","PUT",body){check(matchingNativeExamMark(it,row))}
                    if(model.session?.actor==actor)saved(if(published)R.string.exam_correction_saved else R.string.exam_mark_saved)
                }catch(cancelled:CancellationException){throw cancelled}
                catch(error:HttpFailure){
                    notice=if(error.status==409)R.string.conflict else R.string.generic_error
                    if(error.status in listOf(401,403,404,409))reload()
                }catch(_:Exception){notice=R.string.generic_error}
                finally{inFlight=false}
            }
        })
        if(reviewed!=null)TextButton(enabled=!inFlight,onClick={review=null}){Text(stringResource(R.string.exam_edit))}
        TextButton(enabled=!inFlight,onClick={requestExit(cancel)}){Text(stringResource(R.string.cancel))}
    }
}

@Composable
private fun ExamHistory(model:IdentityViewModel,path:String,row:JSONObject,language:String,current:Boolean){
    var show by remember{mutableStateOf(false)}
    TextButton(enabled=current||show,onClick={show=!show}){Text(stringResource(R.string.exam_result_history))}
    if(!show)return
    val revision=row.getInt("revision")
    val lease=remember{mutableStateOf<Int?>(null)}
    LaunchedEffect(current,revision){if(current)lease.value=revision}
    val student=Uri.encode(row.getString("studentId"))
    val requested=lease.value
    val records=scheduleRead(if(requested!=null)"$path/results/$student/history" else null,requested?:revision,
        {VersionedAcademicScope(model.records(it),requested?:revision)},retainConfirmed=true,retainedScope=model.session?.actor)
    if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(records,SkeletonShape.List){result->
        val items=result.rows
        if(items.isEmpty())AsyncSurface<Nothing>(AsyncState.Empty()){}
        else if(items.map{it.getString("publicationId")}.distinct().size!=items.size||
            result.revision==revision&&(items.first().getString("publicationId")!=row.getString("publishedId")||
                items.first().getInt("revision")!=row.getInt("publishedRevision")))
            AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else for(entry in items){
            HorizontalDivider()
            Text(examPoints(language,entry.getDouble("score"),entry.getDouble("maxScore")))
            Text(isolate(formatExamStamp(entry.getString("occurredAt"),language)))
            entry.string("actorName")?.let{Text(isolate(it))}
            entry.string("feedback")?.let{Text(isolate(it))}
            entry.string("reason")?.let{Text(isolate(it))}
        }
    }
}
