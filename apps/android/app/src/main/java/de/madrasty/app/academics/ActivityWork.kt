package de.madrasty.app.academics

import de.madrasty.app.school.studentReference
import android.net.Uri
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.formatSchoolDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ActiveTask
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.records
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import java.math.BigDecimal
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import org.json.JSONObject

private data class ActivityBrowseOrigin(val id:String?,val offset:Int)

private fun nativeActivityPath(child:String?,offering:String?):String? = when{
    child!=null&&offering==null->"/academics/activities?limit=30&childId=${Uri.encode(child)}"
    child==null&&offering!=null->"/academics/activities?limit=30&offeringId=${Uri.encode(offering)}"
    else->null
}

private fun nativeActivityRows(rows:List<JSONObject>,offering:String?):List<JSONObject>{
    if(rows.any{row->row.optString("id").isBlank()||row.optString("title").isBlank()||row.optString("offeringId").isBlank()||
            offering!=null&&row.optString("offeringId")!=offering||
            !timetableDate(row.optString("date"))||!row.optDouble("maxScore").isFinite()||
            !row.isNull("score")&&!row.optDouble("score").isFinite()}||
        rows.map{it.getString("id")}.toSet().size!=rows.size)throw HttpFailure(404,"not_found")
    return rows
}

private fun nativeActivityReceipt(value:JSONObject,offering:String,date:String,title:String,maximum:BigDecimal):Boolean{
    val received=value.optDouble("maxScore")
    return value.optString("id").isNotBlank()&&value.optString("offeringId")==offering&&
        value.optString("date")==date&&value.optString("title")==title&&
        received.isFinite()&&BigDecimal.valueOf(received).compareTo(maximum)==0
}

private data class ActivityDetailReceipt(val value:JSONObject,val revision:Int)

private fun nativeActivityDetail(value:JSONObject,activityId:String,offering:String?):JSONObject{
    if(value.optString("id")!=activityId)throw HttpFailure(404,"not_found")
    return nativeActivityRows(listOf(value),offering).single()
}

@Composable
internal fun ActivityWork(model:IdentityViewModel,language:String,child:String?,offering:String?,refresh:Int,initial:String?=null,
    scopeCurrent:Boolean,publish:(NativeTeachingGate?)->Unit={},scroll:ScrollState,detailBack:((() -> Unit)?)->Unit,
    refreshScope:()->Unit={},
){
    val actor=model.session?.actor
    var selected by remember(actor,initial){mutableStateOf(initial)}
    var activityDetailOffering by remember(actor,child,offering,initial){mutableStateOf<String?>(null)}
    var creating by remember(actor){mutableStateOf(false)}
    var updated by remember(actor){mutableStateOf(0)}
    var activityBrowseOrigin by remember(actor,child,offering){mutableStateOf<ActivityBrowseOrigin?>(null)}
    var restore by remember(actor,child,offering){mutableStateOf<ActivityBrowseOrigin?>(null)}
    var savedNotice by remember(actor){mutableStateOf(false)}
    val opener=remember{FocusRequester()}
    val heading=remember{FocusRequester()}
    val listPath=nativeActivityPath(child,offering)
    val list=teachingPager(model,listPath.orEmpty(),offering.orEmpty(),refresh+updated,listPath!=null&&scopeCurrent){
        nativeActivityRows(it,offering)
    }
    val canOpen=list.current&&!list.morePending
    val canCreate=actor?.persona==Persona.Teacher&&child==null&&offering!=null&&canOpen
    val id=selected
    fun closeActivity(){
        selected=null;activityDetailOffering=null;restore=activityBrowseOrigin;activityBrowseOrigin=null
    }
    fun returnFromCreate(){
        creating=false;restore=activityBrowseOrigin;activityBrowseOrigin=null
    }
    val latestDetailBack by rememberUpdatedState(detailBack)
    DisposableEffect(id){
        if(id!=null)latestDetailBack(::closeActivity)
        onDispose{if(id!=null)latestDetailBack(null)}
    }
    if(id!=null)key(id){
        val path="/academics/activities/${Uri.encode(id)}"+(child?.let{"?childId=${Uri.encode(it)}"}?:"")
        val directTeacher=actor?.persona==Persona.Teacher&&child==null&&activityDetailOffering==null&&initial==id
        val authorityReady=scopeCurrent||directTeacher
        val revision=refresh+updated
        var readRevision by remember(actor,path,activityDetailOffering){mutableStateOf<Int?>(null)}
        LaunchedEffect(authorityReady,revision){if(authorityReady)readRevision=revision}
        val requested=readRevision
        val detail=scheduleRead(if(requested==null)null else path,requested?:revision,fetch={url->
            ActivityDetailReceipt(nativeActivityDetail(model.timetableObject(url),id,activityDetailOffering),requested?:revision)
        },retainConfirmed=true,retainedScope=actor)
        val detailCurrent=authorityReady&&(detail as? AsyncState.Ready)?.content?.revision==revision
        val detailHeading=remember{FocusRequester()}
        var headingFocused by remember{mutableStateOf(false)}
        LaunchedEffect(detailCurrent){
            if(detailCurrent&&!headingFocused){withFrameNanos{};headingFocused=runCatching{detailHeading.requestFocus()}.getOrDefault(false)}
        }
        AsyncSurface(detail,SkeletonShape.Detail){record->
            val item=record.value
            val max=item.getDouble("maxScore")
            Text(isolate(item.getString("title")),Modifier.focusRequester(detailHeading).focusable().semantics{heading()},
                style=MaterialTheme.typography.titleLarge)
            val subject=item.getString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
            val date=formatSchoolDate(item.getString("date"),Locale.forLanguageTag(language))
            Text(listOf(item.getString("classCode"),subject,date).joinToString(" · ",transform=::isolate))
            if(!detailCurrent&&detail is AsyncState.Ready)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            if(child!=null)Text(activityScore(language,readScore(item,"score"),max))
            else if(actor?.persona==Persona.Teacher)ActivityRoster(model,item,language,revision,detailCurrent,publish,
                reverifyDetail={updated++;refreshScope()})
        }
    }
    if(id!=null)return
    if(listPath==null)return
    if(creating&&offering!=null){
        NewActivityForm(model,offering,canCreate,publish,::returnFromCreate,reload={updated++;refreshScope()}){created->
            activityDetailOffering=offering;selected=created;creating=false;savedNotice=true;updated++
        }
        return
    }
    if(!scopeCurrent&&list.state !is AsyncState.WithContent)return
    val currentRows=(list.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    LaunchedEffect(restore,canOpen,currentRows,canCreate){
        val target=restore?:return@LaunchedEffect
        if(!canOpen||target.id!=null&&currentRows.any{it.getString("id")==target.id})return@LaunchedEffect
        withFrameNanos{}
        val request=if(target.id==null&&canCreate)opener else heading
        runCatching{request.requestFocus()}
        withFrameNanos{}
        scroll.scrollTo(target.offset.coerceIn(0,scroll.maxValue));restore=null
    }
    Text(stringResource(R.string.academic_activities),
        Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(savedNotice)Text(stringResource(R.string.saved),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(child==null&&offering!=null)SchoolButton(stringResource(R.string.academic_new_activity),
        modifier=Modifier.focusRequester(opener),enabled=canCreate,variant=SchoolButtonVariant.Primary,onClick={
            if(canCreate){activityBrowseOrigin=ActivityBrowseOrigin(null,scroll.value);creating=true;savedNotice=false}
        })
    AsyncSurface(list.state,SkeletonShape.Records){page->
        if(page.data.isEmpty()&&list.current)AsyncSurface<Nothing>(AsyncState.Empty(filtered=true)){}
        else if(page.data.isNotEmpty())PolishGroup{
            page.data.forEachIndexed{index,item->
                val rowId=item.getString("id")
                key(rowId){
                    val rowFocus=remember{FocusRequester()}
                    LaunchedEffect(canOpen,restore){
                        val target=restore
                        if(canOpen&&target?.id==rowId){
                            withFrameNanos{};runCatching{rowFocus.requestFocus()};withFrameNanos{}
                            scroll.scrollTo(target.offset.coerceIn(0,scroll.maxValue));restore=null
                        }
                    }
                    if(index>0)HorizontalDivider()
                    TextButton(enabled=canOpen,modifier=Modifier.fillMaxWidth().heightIn(min=64.dp).focusRequester(rowFocus),
                        onClick={if(canOpen){activityBrowseOrigin=ActivityBrowseOrigin(rowId,scroll.value);activityDetailOffering=offering;selected=rowId}}){
                        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            Text(isolate(item.getString("title")),style=MaterialTheme.typography.titleMedium)
                            val date=formatSchoolDate(item.getString("date"),Locale.forLanguageTag(language))
                            val subject=item.optString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
                            Text(listOf(subject,date).filter(String::isNotBlank).joinToString(" · ",transform=::isolate),
                                style=MaterialTheme.typography.bodyMedium)
                            if(child!=null)Text(activityScore(language,readScore(item,"score"),item.getDouble("maxScore")),
                                style=MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
        if(page.nextCursor!=null)Submit(canOpen,R.string.staff_more,success=null){list.more()}
        if(list.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    }
}

@Composable
private fun NewActivityForm(model:IdentityViewModel,offering:String,scopeCurrent:Boolean,publish:(NativeTeachingGate?)->Unit,
    close:()->Unit,reload:()->Unit,saved:(String)->Unit){
    val actor=model.session?.actor
    var title by remember{mutableStateOf("")}
    var date by remember{mutableStateOf("")}
    var max by remember{mutableStateOf("")}
    var inFlight by remember{mutableStateOf(false)}
    var exit by remember{mutableStateOf<(() -> Unit)?>(null)}
    var issue by remember{mutableStateOf<Int?>(null)}
    val heading=remember{FocusRequester()}
    val cancel=remember{FocusRequester()}
    var restoreKeep by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val coroutine=rememberCoroutineScope()
    val latestPublish by rememberUpdatedState(publish)
    val dirty=title.isNotEmpty()||date.isNotEmpty()||max.isNotEmpty()
    val latestDirty by rememberUpdatedState(dirty)
    fun requestExit(action:()->Unit){
        if(inFlight||exit!=null)return
        if(latestDirty)exit=action else action()
    }
    DisposableEffect(dirty,inFlight){
        latestPublish(NativeTeachingGate(dirty,inFlight,::requestExit))
        onDispose{latestPublish(null)}
    }
    ActiveTask(preventBack=inFlight)
    BackHandler{requestExit(close)}
    LaunchedEffect(heading){withFrameNanos{};runCatching{heading.requestFocus()}}
    LaunchedEffect(windowFocused,restoreKeep){
        if(windowFocused&&restoreKeep){withFrameNanos{};restoreKeep=false;runCatching{cancel.requestFocus()}}
    }
    Text(stringResource(R.string.academic_new_activity),Modifier.focusRequester(heading).focusable().semantics{heading()},
        style=MaterialTheme.typography.titleLarge)
    val maximum=parseActivityScore(max)
    val maxValid=maximum!=null&&maximum>BigDecimal.ZERO&&maximum<=maximumActivityScore
    val canSubmit=scopeCurrent&&actor?.persona==Persona.Teacher&&title.isNotBlank()&&timetableDate(date)&&maxValid
    val ready by rememberUpdatedState(canSubmit)
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    Field(R.string.academic_activity_name,title,editable=!inFlight){title=it.take(200)}
    PolishDateField(R.string.academic_actual_date,date,enabled=!inFlight,adaptiveDialog=true){date=it}
    ScoreField(R.string.academic_maximum,max,modifier=Modifier.fillMaxWidth(),enabled=!inFlight,
        errorMessage=if(max.isNotBlank()&&!maxValid)stringResource(R.string.academic_invalid_maximum)else null){max=it}
    if(!scopeCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    issue?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        SchoolButton(stringResource(R.string.school_save),enabled=canSubmit&&!inFlight&&exit==null,
            variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
                val amount=maximum
                if(inFlight||!ready||exit!=null||amount==null)return@SchoolButton
                val intendedDate=date;val intendedTitle=title.trim()
                val body=JSONObject().put("offeringId",offering).put("title",intendedTitle).put("date",intendedDate).put("maxScore",amount.toDouble())
                inFlight=true;issue=null
                coroutine.launch{
                    try{
                        val receipt=model.schoolCommand(attempts,"/academics/activities","POST",body){
                            check(nativeActivityReceipt(it,offering,intendedDate,intendedTitle,amount))
                        }
                        if(model.session?.actor==actor)saved(receipt.getString("id"))
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(error:HttpFailure){
                        issue=if(error.status==409)R.string.conflict else R.string.generic_error
                        if(error.status in listOf(401,403,404,409))reload()
                    }catch(_:Exception){issue=R.string.generic_error}
                    finally{inFlight=false}
                }
            })
        TextButton(enabled=!inFlight,modifier=Modifier.focusRequester(cancel),onClick={requestExit(close)}){Text(stringResource(R.string.cancel))}
    }
    exit?.let{action->
        val keep=remember{FocusRequester()}
        val focused=LocalWindowInfo.current.isWindowFocused
        fun keepEditing(){exit=null;restoreKeep=true}
        LaunchedEffect(focused){if(focused){withFrameNanos{};runCatching{keep.requestFocus()}}}
        AlertDialog(onDismissRequest=::keepEditing,title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(onClick={exit=null;action()}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(onClick=::keepEditing,modifier=Modifier.focusRequester(keep)){Text(stringResource(R.string.publish_keep_editing))}})
    }
}

private data class NativeActivityMark(val student:String,val name:String,val number:String,val revision:Int,
    val score:Double?,val markId:String?,val visible:Boolean)

private fun nativeActivityMark(row:JSONObject):NativeActivityMark =
    NativeActivityMark(row.getString("studentId"),row.getString("studentName"),row.studentReference(),
        row.getInt("revision"),readScore(row,"score"),row.string("markId"),row.getBoolean("visible"))

private fun nativeActivityRoster(rows:List<JSONObject>):List<JSONObject>{
    val pupils=runCatching{rows.map(::nativeActivityMark)}.getOrElse{throw HttpFailure(404,"not_found")}
    if(pupils.any{it.student.isBlank()||it.name.isBlank()||it.revision<1||it.score?.isFinite()==false}||
        pupils.map{it.student}.toSet().size!=pupils.size)throw HttpFailure(404,"not_found")
    return rows
}

private fun sameNativeActivityMark(current:NativeActivityMark,previous:NativeActivityMark):Boolean =
    current.student==previous.student&&current.revision==previous.revision&&current.score==previous.score&&
        current.markId==previous.markId&&current.visible==previous.visible

private data class NativeActivityMarkScore(val valid:Boolean,val points:Double?)

private fun nativeActivityMarkScore(raw:String,maximum:Double):NativeActivityMarkScore{
    if(raw.isBlank())return NativeActivityMarkScore(true,null)
    val points=parseActivityScore(raw)?.toDouble()
    return NativeActivityMarkScore(points!=null&&points.isFinite()&&points in 0.0..maximum,points)
}

private fun matchingNativeActivityMark(value:JSONObject,previous:NativeActivityMark,expected:Double?):Boolean{
    if(!value.has("score")||!value.has("markId")||
        !value.isNull("score")&&value.opt("score") !is Number||!value.isNull("markId")&&value.opt("markId") !is String||
        value.opt("revision") !is Number||value.opt("changed") !is Boolean||value.opt("correction") !is Boolean||
        readScore(value,"score")!=expected)return false
    val markId=value.string("markId")
    val revision=value.optDouble("revision")
    val changed=value.getBoolean("changed")
    val correction=value.getBoolean("correction")
    if(expected==previous.score)return !changed&&!correction&&revision==previous.revision.toDouble()&&markId==previous.markId
    return changed&&correction==(previous.markId!=null)&&revision==previous.revision+1.0&&
        !markId.isNullOrBlank()&&(previous.markId==null||markId==previous.markId)
}

@Composable
private fun ActivityRoster(model:IdentityViewModel,value:JSONObject,language:String,refresh:Int,detailCurrent:Boolean,
    publish:(NativeTeachingGate?)->Unit,reverifyDetail:()->Unit){
    val actor=model.session?.actor
    val activity=value.getString("id")
    val maximum=value.getDouble("maxScore")
    var version by remember(actor,activity){mutableStateOf(0)}
    var lastDetailRevision by remember(actor,activity){mutableStateOf<Int?>(null)}
    var activeMark by remember(actor,activity){mutableStateOf<NativeActivityMark?>(null)}
    var restoreStudent by remember(actor,activity){mutableStateOf<String?>(null)}
    var pending by remember(actor,activity){mutableStateOf(false)}
    var notice by remember(actor,activity){mutableStateOf<Int?>(null)}
    val heading=remember{FocusRequester()}
    LaunchedEffect(detailCurrent,refresh){if(detailCurrent)lastDetailRevision=refresh}
    val list=teachingPager(model,"/academics/activities/${Uri.encode(activity)}/marks?limit=30","",
        (lastDetailRevision?:refresh)+version,lastDetailRevision!=null,identity={it.getString("studentId")},validate=::nativeActivityRoster)
    val rows=(list.state as? AsyncState.WithContent)?.content?.data.orEmpty().map(::nativeActivityMark)
    val rosterCurrent=detailCurrent&&lastDetailRevision==refresh&&list.current&&!list.morePending
    val pinned=activeMark?.takeIf{selected->rows.none{it.student==selected.student}}
    LaunchedEffect(list.state){
        if(list.state is AsyncState.Forbidden){activeMark=null;restoreStudent=null;pending=false}
    }
    LaunchedEffect(rosterCurrent,restoreStudent,activeMark,rows){
        val target=restoreStudent?:return@LaunchedEffect
        if(rosterCurrent&&activeMark==null&&rows.none{it.student==target}){
            withFrameNanos{};runCatching{heading.requestFocus()};restoreStudent=null
        }
    }
    Text(stringResource(R.string.academic_roster),Modifier.focusRequester(heading).focusable().semantics{heading()},
        style=MaterialTheme.typography.titleMedium)
    TextButton(enabled=detailCurrent&&!pending&&list.state !is AsyncState.Refreshing,onClick={if(!pending)version++}){
        Text(stringResource(R.string.curriculum_refresh))
    }
    notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    if(!detailCurrent&&rows.isNotEmpty())Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(list.state,SkeletonShape.Roster){page->
        val displayed=if(pinned!=null)rows+pinned else rows
        if(displayed.isEmpty()&&rosterCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
        else if(displayed.isNotEmpty())PolishGroup{
            displayed.forEachIndexed{index,row->
                val student=row.student
                key(student){
                    val opener=remember{FocusRequester()}
                    val editable=rosterCurrent&&value.optBoolean("canEdit")
                    LaunchedEffect(restoreStudent,editable,activeMark,rosterCurrent){
                        if(restoreStudent==student&&activeMark==null&&rosterCurrent){
                            withFrameNanos{}
                            if(!editable||!runCatching{opener.requestFocus()}.getOrDefault(false))runCatching{heading.requestFocus()}
                            restoreStudent=null
                        }
                    }
                    if(index>0)HorizontalDivider()
                    Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                        Text(isolate(row.name)+" · "+isolate(row.number),style=MaterialTheme.typography.titleMedium)
                        Text(activityScore(language,row.score,maximum),style=MaterialTheme.typography.bodyMedium)
                        val original=activeMark
                        if(original?.student==student){
                            val marksReady=editable&&pinned?.student!=student&&sameNativeActivityMark(row,original)
                            fun leave(){activeMark=null;restoreStudent=student;pending=false}
                            ActivityMarkEditor(model,activity,original,maximum,marksReady,publish,::leave,{pending=it},
                                reverify={version++;reverifyDetail()}){changed->
                                leave();notice=if(changed)R.string.saved else R.string.academic_mark_unchanged;version++
                            }
                        }else if(original==null&&value.optBoolean("canEdit")){
                            TextButton(enabled=editable,modifier=Modifier.focusRequester(opener),onClick={
                                if(editable){activeMark=row;notice=null}
                            }){Text(stringResource(R.string.academic_edit_mark))}
                        }
                        ActivityMarkHistory(model,activity,row,language,maximum,current=rosterCurrent&&original==null)
                    }
                }
            }
        }
        if(page.nextCursor!=null)Submit(rosterCurrent&&activeMark==null,R.string.staff_more,success=null){list.more()}
        if(list.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    }
}

private data class MarkDraft(val raw:String,val reason:String="")

@Composable
private fun ActivityMarkEditor(model:IdentityViewModel,activity:String,row:NativeActivityMark,maximum:Double,current:Boolean,
    publish:(NativeTeachingGate?)->Unit,cancel:()->Unit,onPending:(Boolean)->Unit,reverify:()->Unit,saved:(Boolean)->Unit){
    val actor=model.session?.actor
    val seed=row.score?.let{BigDecimal.valueOf(it).stripTrailingZeros().toPlainString()}.orEmpty()
    var draft by remember(actor,activity,row.student){mutableStateOf(MarkDraft(seed))}
    var inFlight by remember{mutableStateOf(false)}
    var notice by remember{mutableStateOf<Int?>(null)}
    var exit by remember{mutableStateOf<(() -> Unit)?>(null)}
    var restoreEditor by remember{mutableStateOf(false)}
    val editor=remember{FocusRequester()}
    val coroutine=rememberCoroutineScope()
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val latestPublish by rememberUpdatedState(publish)
    val dirty=draft.raw!=seed||draft.reason.isNotEmpty()
    val latestDirty by rememberUpdatedState(dirty)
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
    LaunchedEffect(editor){withFrameNanos{};runCatching{editor.requestFocus()}}
    LaunchedEffect(focused,restoreEditor){
        if(focused&&restoreEditor){withFrameNanos{};restoreEditor=false;runCatching{editor.requestFocus()}}
    }
    val score=nativeActivityMarkScore(draft.raw,maximum)
    val correction=score.valid&&score.points!=row.score&&(row.visible||row.markId!=null)
    val allowed=current&&actor?.persona==Persona.Teacher&&score.valid&&(!correction||draft.reason.isNotBlank())
    val ready by rememberUpdatedState(allowed)
    ScoreField(R.string.academic_score,draft.raw,Modifier.fillMaxWidth().focusRequester(editor),studentNumber=row.number,
        enabled=!inFlight,errorMessage=if(score.valid)null else stringResource(R.string.academic_invalid_score)){draft=draft.copy(raw=it)}
    if(correction)AcademicLongField(R.string.academic_mark_reason,draft.reason,500,enabled=!inFlight){draft=draft.copy(reason=it)}
    if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        SchoolButton(stringResource(R.string.school_save),enabled=allowed&&!inFlight&&exit==null,
            variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
                if(inFlight||!ready||exit!=null)return@SchoolButton
                val expected=score.points
                val body=JSONObject().put("revision",row.revision).put("score",expected?:JSONObject.NULL)
                if(correction)body.put("reasonIfCorrection",draft.reason.trim())
                inFlight=true;notice=null;onPending(true)
                coroutine.launch{
                    try{
                        val result=model.schoolCommand(attempts,"/academics/activities/${Uri.encode(activity)}/marks/${Uri.encode(row.student)}","PUT",body){
                            check(matchingNativeActivityMark(it,row,expected))
                        }
                        if(model.session?.actor==actor)saved(result.getBoolean("changed"))
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(error:HttpFailure){
                        notice=if(error.status==409)R.string.conflict else R.string.generic_error
                        if(error.status in listOf(401,403,404,409))reverify()
                    }catch(_:Exception){notice=R.string.generic_error}
                    finally{inFlight=false;onPending(false)}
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
private fun ActivityMarkHistory(model:IdentityViewModel,activity:String,row:NativeActivityMark,language:String,maximum:Double,current:Boolean){
    var open by remember{mutableStateOf(false)}
    if(row.revision<=2)return
    TextButton(enabled=current,onClick={open=!open}){Text(stringResource(R.string.academic_correction_history))}
    if(open)ActivityCorrections(model,activity,row,language,maximum,current)
}

@Composable
private fun ActivityCorrections(model:IdentityViewModel,activity:String,row:NativeActivityMark,language:String,maximum:Double,current:Boolean){
    val actor=model.session?.actor
    val path="/academics/activities/${Uri.encode(activity)}/marks/${Uri.encode(row.student)}"
    var lastRevision by remember(actor,path){mutableStateOf<Int?>(null)}
    LaunchedEffect(current,row.revision){if(current)lastRevision=row.revision}
    val confirmed=lastRevision
    val results=scheduleRead(if(confirmed==null)null else path,confirmed?:row.revision,fetch={url->
        val records=model.records(url)
        val revisions=records.map{it.getInt("revision")}
        if(revisions.any{it<3||it>(confirmed?:row.revision)}||revisions.zipWithNext().any{(previous,next)->previous<=next})
            throw HttpFailure(404,"not_found")
        records
    },retainConfirmed=true,retainedScope=actor)
    AsyncSurface(results,SkeletonShape.Records){items->
        if(items.isEmpty()&&current&&results is AsyncState.Ready)AsyncSurface<Nothing>(AsyncState.Empty()){}
        else if(items.isNotEmpty())PolishGroup{
            val dateFormat=DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM)
                .withLocale(Locale.forLanguageTag(language)).withZone(ZoneId.systemDefault())
            items.forEachIndexed{index,entry->
                key(entry.getInt("revision")){
                    if(index>0)HorizontalDivider()
                    Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                        Text(activityScore(language,readScore(entry,"previousScore"),maximum)+" → "+activityScore(language,readScore(entry,"score"),maximum))
                        val recorded=entry.getString("occurredAt")
                        val date=isolate(runCatching{dateFormat.format(Instant.parse(recorded))}.getOrDefault(recorded))
                        entry.string("actorName")?.let{Text(isolate(it)+" · "+date)}?:Text(date)
                        Text(isolate(entry.getString("reason")))
                    }
                }
            }
        }
    }
}

@Composable
internal fun ScoreField(
    label: Int,
    content: String,
    modifier: Modifier = Modifier,
    studentNumber: String? = null,
    enabled:Boolean=true,
    errorMessage:String?=null,
    changed: (String) -> Unit,
) {
    val context = if (studentNumber == null) Modifier else Modifier.semantics {
        contentDescription = isolate(studentNumber)
    }
    OutlinedTextField(content,{changed(it.take(24))},label={Text(stringResource(label))},shape=SchoolInputShape(),enabled=enabled,isError=errorMessage!=null,
        supportingText=errorMessage?.let{message->{Text(message)}},
        modifier=modifier.then(context).heightIn(min=48.dp),
        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr,fontFeatureSettings="tnum"),
        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal),singleLine=true)
}
private val maximumActivityScore=BigDecimal("1000000")
private val decimalScore=Regex("[0-9]+(?:\\.[0-9]{1,4})?")
internal fun parseActivityScore(text:String):BigDecimal?{
    val normalized=buildString{
        for(char in text.trim())when(char){
            in '٠'..'٩'->append(char-'٠')
            in '۰'..'۹'->append(char-'۰')
            ',', '٫'->append('.')
            '٬'->Unit
            else->append(char)
        }
    }
    return if(decimalScore.matches(normalized))normalized.toBigDecimalOrNull() else null
}
private fun readScore(value:JSONObject,key:String):Double?=if(value.isNull(key))null else value.getDouble(key)

@Composable
private fun activityScore(language:String,value:Double?,maximum:Double):String{
    if(value==null)return stringResource(R.string.academic_mark_pending)
    val formatter=NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).apply{maximumFractionDigits=4}
    return isolate(formatter.format(value)+" / "+formatter.format(maximum))
}
