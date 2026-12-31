package de.madrasty.app.academics

import de.madrasty.app.school.studentReference
import android.net.Uri
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.ui.semantics.stateDescription
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.AsyncState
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
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.records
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
import java.text.NumberFormat
import java.util.Locale
import org.json.JSONObject

private fun nativeEvaluationPath(child:String?,offering:String?):String?=when{
    child!=null&&offering==null->"/academics/evaluations?limit=25&childId=${Uri.encode(child)}"
    offering!=null&&child==null->"/academics/evaluations?limit=25&offeringId=${Uri.encode(offering)}"
    else->null
}
private fun nativeEvaluationRows(raw:List<JSONObject>,child:String?,offering:String?):List<JSONObject>{
    val rows=linkedMapOf<String,JSONObject>()
    for(row in raw){
        val id=row.optString("id")
        val prior=rows[id]
        if(!examUuid.matches(id)||!timetableDate(row.optString("periodStart"))||!timetableDate(row.optString("periodEnd"))||
            row.optString("periodStart")>row.optString("periodEnd")||offering!=null&&row.optString("offeringId")!=offering||
            child!=null&&(row.optString("studentId")!=child||row.isNull("publishedId")||row.opt("publishedRevision")!=row.opt("revision")||
                listOf("canEdit","canPublish","hasCorrections").any{row.opt(it)!=false})||
            prior!=null&&listOf("revision","publishedRevision","publishedId","studentId").any{prior.opt(it)!=row.opt(it)})
            throw HttpFailure(404,"not_found")
        if(prior==null)rows[id]=row
    }
    return rows.values.toList()
}
private data class EvaluationOrigin(val opener:String,val offset:Int)
private data class EvaluationClaim(val item:JSONObject,val revision:Int)
private data class EvaluationTarget(val id:String,val offering:String,val pupil:String)

@Composable
fun EvaluationScreen(model:IdentityViewModel,persona:Persona,child:String?,initial:String?,close:()->Unit){
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    val actor=model.session?.actor
    var version by remember(actor){mutableStateOf(0)}
    var evaluationDetailBack by remember(actor){mutableStateOf<(() -> Unit)?>(null)}
    var draftGate by remember(actor){mutableStateOf<NativeTeachingGate?>(null)}
    val passive by rememberUpdatedState(newValue={if(draftGate?.dirty!=true&&draftGate?.pending!=true)version++;Unit})
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)passive()}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(actor,model.attendanceNetworkRevision){if(model.attendanceNetworkRevision>0)passive()}
    val scroll=rememberScrollState()
    fun back(){
        val action=evaluationDetailBack?:close
        val guard=draftGate
        if(guard!=null)guard.requestExit(action)else action()
    }
    BackHandler(onBack=::back)
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val space=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(space),
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            PolishDetailHeader(R.string.evaluation_title,::back,backEnabled=draftGate?.pending!=true)
            Text(stringResource(R.string.academic_evaluation_context),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            if(actor?.persona==persona)key(actor){
                AssessmentScope(model,persona,language,child,initial,version,scroll,draftGate,{it.optBoolean("canGrade")||it.optBoolean("canPublish")}){
                    EvaluationList(model,it,language,version,scroll,{evaluationDetailBack=it},{draftGate=it}){version++}
                }
            }
        }
    }
}

@Composable
private fun EvaluationList(model:IdentityViewModel,scope:AssessmentContext,language:String,version:Int,scroll:ScrollState,
    detailBack:((() -> Unit)?)->Unit,publish:(NativeTeachingGate?)->Unit,refreshScope:()->Unit){
    val actor=model.session?.actor
    val child=scope.child
    val offering=scope.offering
    val offeringId=offering?.getString("id")
    var selected by remember(actor,scope.initial){mutableStateOf(scope.initial)}
    var creating by remember(actor){mutableStateOf(false)}
    var updated by remember(actor){mutableStateOf(0)}
    var message by remember(actor){mutableStateOf<Int?>(null)}
    var target by remember(actor){mutableStateOf<EvaluationTarget?>(null)}
    var origin by remember(actor){mutableStateOf<EvaluationOrigin?>(null)}
    var returning by remember(actor){mutableStateOf<EvaluationOrigin?>(null)}
    val overview=remember{FocusRequester()}
    val evaluationNestedBack=remember(actor){mutableStateOf<(() -> Unit)?>(null)}
    val id=selected
    val revision=version+updated
    var stableRevision by remember(actor,child,offeringId){mutableStateOf<Int?>(null)}
    LaunchedEffect(scope.scopeCurrent,revision){if(scope.scopeCurrent)stableRevision=revision}
    val lease=stableRevision
    val path=lease?.let{nativeEvaluationPath(child,offeringId)}
    val history=teachingPager(model,path.orEmpty(),offeringId.orEmpty(),lease?:revision,path!=null&&scope.scopeCurrent,
        mergePages={first,more->nativeEvaluationRows(first+more,child,offeringId)}){
        nativeEvaluationRows(it,child,offeringId)
    }
    val evaluationBrowseCurrent=scope.scopeCurrent&&lease==revision&&history.current&&!history.morePending&&!history.moreError
    val evaluationCreateReady=actor?.persona==Persona.Teacher&&offeringId!=null&&offering.optBoolean("canGrade")&&evaluationBrowseCurrent
    val latestBack by rememberUpdatedState(detailBack)
    fun returnList(){selected=null;target=null;creating=false;message=null;returning=origin;origin=null}
    DisposableEffect(id,creating){
        val owns=id!=null||creating
        if(owns)latestBack{evaluationNestedBack.value?.invoke()?:returnList()}
        onDispose{if(owns)latestBack(null)}
    }
    message?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    if(id!=null){
        val query=child?.let{"?childId=${Uri.encode(it)}"}.orEmpty()
        val url="/academics/evaluations/${Uri.encode(id)}$query"
        val expected=target?.takeIf{it.id==id}
        val record=scheduleRead(if(lease!=null)url else null,lease?:revision,fetch={request->
            val value=model.timetableObject(request)
            if(value.optString("id")!=id||expected!=null&&value.optString("studentId")!=expected.pupil)throw HttpFailure(404,"not_found")
            EvaluationClaim(nativeEvaluationRows(listOf(value),child,expected?.offering).single(),lease?:revision)
        },retainConfirmed=true,retainedScope=actor)
        val current=scope.scopeCurrent&&(record as? AsyncState.Ready)?.content?.revision==revision
        AsyncSurface(record,SkeletonShape.Detail){receipt->
            key(id){EvaluationDetails(model,receipt.item,language,child!=null,current,revision,publish,{evaluationNestedBack.value=it},{updated++;refreshScope()}){notice->
                if(notice!=null)message=notice
                updated++
            }}
        }
        return
    }
    if(creating&&offeringId!=null){
        EvaluationDraftForm(model,offeringId,null,language,::returnList,evaluationCreateReady,revision,publish,{updated++;refreshScope()}){created,pupil->
            target=EvaluationTarget(created,offeringId,pupil);creating=false;selected=created;message=R.string.saved;updated++
        }
        return
    }
    if(path==null)return
    val rows=(history.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    LaunchedEffect(evaluationBrowseCurrent,returning,rows,evaluationCreateReady){
        val anchor=returning?:return@LaunchedEffect
        val missing=if(anchor.opener=="create")!evaluationCreateReady else rows.none{it.getString("id")==anchor.opener}
        if(evaluationBrowseCurrent&&missing){
            withFrameNanos{};runCatching{overview.requestFocus()};withFrameNanos{}
            scroll.scrollTo(anchor.offset.coerceIn(0,scroll.maxValue));returning=null
        }
    }
    Text(stringResource(R.string.evaluation_overview),Modifier.focusRequester(overview).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(actor?.persona==Persona.Teacher&&offering?.optBoolean("canGrade")==true)
        SchoolButton(stringResource(R.string.evaluation_create),enabled=evaluationCreateReady,variant=SchoolButtonVariant.Primary,
            modifier=evaluationRowFocus("create",returning,evaluationCreateReady,scroll){returning=null},onClick={
                if(evaluationCreateReady){origin=EvaluationOrigin("create",scroll.value);creating=true;message=null}
            })
    if(rows.isNotEmpty()&&!evaluationBrowseCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(history.state,SkeletonShape.Records){page->
        if(page.data.isEmpty()&&evaluationBrowseCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
        val groups=if(child!=null)page.data.groupBy{it.getString("periodStart")+"|"+it.getString("periodEnd")} else mapOf(null to page.data)
        for((period,group)in groups){
            if(period!=null&&group.isNotEmpty()){
                val first=group.first()
                Text(isolate(reportDate(first.getString("periodStart"),language))+" – "+isolate(reportDate(first.getString("periodEnd"),language)),
                    Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            }
            if(group.isNotEmpty())PolishGroup{
                group.forEachIndexed{index,row->
                    val entry=row.getString("id")
                    key(entry){
                        if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                        val subject=row.getString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
                        val dates=isolate(reportDate(row.getString("periodStart"),language))+" – "+isolate(reportDate(row.getString("periodEnd"),language))
                        val status=if(child==null)stringResource(if(row.isNull("publishedId"))R.string.curriculum_draft else R.string.evaluation_published) else null
                        val subtitle=if(child!=null)isolate(subject) else listOfNotNull(isolate(row.getString("studentName")),dates,status).joinToString(" · ")
                        PolishRow(title=isolate(row.getString("title")),subtitle=subtitle,enabled=evaluationBrowseCurrent,
                            modifier=evaluationRowFocus(entry,returning,evaluationBrowseCurrent,scroll){returning=null},onClick={
                                if(evaluationBrowseCurrent){origin=EvaluationOrigin(entry,scroll.value);
                                    target=EvaluationTarget(entry,row.getString("offeringId"),row.getString("studentId"));selected=entry;message=null}
                            })
                    }
                }
            }
        }
        if(page.nextCursor!=null)Submit(scope.scopeCurrent&&lease==revision&&history.current&&!history.morePending,R.string.staff_more,success=null){history.more()}
        if(history.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    }
}
@Composable
private fun evaluationRowFocus(id:String,returning:EvaluationOrigin?,current:Boolean,scroll:ScrollState,restored:()->Unit):Modifier{
    val focus=remember(id){FocusRequester()}
    LaunchedEffect(returning,current){
        if(current&&returning?.opener==id){
            withFrameNanos{};runCatching{focus.requestFocus()};withFrameNanos{}
            scroll.scrollTo(returning.offset.coerceIn(0,scroll.maxValue));restored()
        }
    }
    return Modifier.focusRequester(focus)
}

private data class EvaluationFields(
    val title:String="",val participation:Int?=null,val understanding:Int?=null,val preparation:Int?=null,
    val strengths:String="",val improvements:String="",
){
    val complete get()=title.isNotBlank()&&participation!=null&&understanding!=null&&preparation!=null
    fun body()=JSONObject().put("title",title.trim()).put("participation",participation?:JSONObject.NULL)
        .put("understanding",understanding?:JSONObject.NULL).put("preparation",preparation?:JSONObject.NULL)
        .put("strengths",strengths.trim()).put("improvements",improvements.trim())
    companion object{
        fun read(item:JSONObject)=EvaluationFields(item.getString("title"),item.scale("participation"),
            item.scale("understanding"),item.scale("preparation"),item.getString("strengths"),item.getString("improvements"))
    }
}
private fun JSONObject.scale(name:String):Int?=if(isNull(name))null else getInt(name)

private fun matchingNativeEvaluationDraft(result:JSONObject,item:JSONObject?):Boolean =
    examUuid.matches(result.optString("id"))&&result.opt("revision") is Number&&
        result.optDouble("revision")==(item?.getInt("revision")?.plus(1)?:1).toDouble()&&
        (item==null||result.optString("id")==item.getString("id"))

private fun nativeEvaluationPupils(raw:List<JSONObject>):List<JSONObject>{
    val choices=linkedMapOf<String,JSONObject>()
    for(row in raw){
        val id=row.getString("studentId")
        val enrollment=row.getString("enrollmentId")
        val old=choices[id]
        if(!examUuid.matches(id)||!examUuid.matches(enrollment)||old!=null&&old.getString("enrollmentId")!=enrollment)
            throw HttpFailure(404,"not_found")
        if(old==null)choices[id]=row
    }
    return choices.values.toList()
}
private fun nativeEvaluationPupilAllowed(rows:List<JSONObject>,pupil:String?,enrollment:String?,current:Boolean)=
    current&&pupil!=null&&enrollment!=null&&rows.any{it.getString("studentId")==pupil&&it.getString("enrollmentId")==enrollment}

@Composable
private fun EvaluationDraftForm(model:IdentityViewModel,offering:String,item:JSONObject?,language:String,cancel:()->Unit,current:Boolean,
    version:Int,publish:(NativeTeachingGate?)->Unit,reload:()->Unit,saved:(String,String)->Unit){
    val actor=model.session?.actor
    val baseline=remember{item}
    val original=remember{baseline?.let(EvaluationFields::read)?:EvaluationFields()}
    var fields by remember{mutableStateOf(original)}
    var from by remember{mutableStateOf(baseline?.string("periodStart").orEmpty())}
    var until by remember{mutableStateOf(baseline?.string("periodEnd").orEmpty())}
    var pupil by remember{mutableStateOf(baseline?.string("studentId"))}
    var enrollment by remember{mutableStateOf<String?>(null)}
    var inFlight by remember{mutableStateOf(false)}
    var notice by remember{mutableStateOf<Int?>(null)}
    var restore by remember{mutableStateOf(false)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val coroutine=rememberCoroutineScope()
    val heading=remember{FocusRequester()}
    val window=LocalWindowInfo.current.isWindowFocused
    val dirty=fields!=original||from!=baseline?.string("periodStart").orEmpty()||until!=baseline?.string("periodEnd").orEmpty()||pupil!=baseline?.string("studentId")
    val requestExit=examTaskExit(dirty,inFlight,publish){restore=true}
    ActiveTask(preventBack=inFlight)
    LaunchedEffect(heading){withFrameNanos{};runCatching{heading.requestFocus()}}
    LaunchedEffect(window,restore){if(window&&restore){withFrameNanos{};restore=false;runCatching{heading.requestFocus()}}}
    val dateValid=timetableDate(until)
    val path=if(baseline==null&&dateValid)"/academics/evaluations/roster?offeringId=${Uri.encode(offering)}&date=${Uri.encode(until)}&limit=30" else null
    val options=teachingPager(model,path.orEmpty(),offering,version,path!=null&&current,identity={it.getString("studentId")},
        mergePages={first,last->nativeEvaluationPupils(first+last)},validate=::nativeEvaluationPupils)
    val rows=(options.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    val optionsCurrent=current&&options.current&&!options.morePending&&!options.moreError
    val allowedPupil=baseline!=null||nativeEvaluationPupilAllowed(rows,pupil,enrollment,optionsCurrent)
    val ready=current&&actor?.persona==Persona.Teacher&&fields.title.isNotBlank()&&timetableDate(from)&&dateValid&&from<=until&&pupil!=null&&allowedPupil
    val liveReady by rememberUpdatedState(ready)
    PolishEditor(true){
        Text(stringResource(if(baseline==null)R.string.evaluation_create else R.string.evaluation_edit),
            Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
        if(baseline?.string("publishedId")==null){
            PolishDateField(R.string.evaluation_period_start,from,enabled=!inFlight,adaptiveDialog=true){from=it}
            PolishDateField(R.string.evaluation_period_end,until,enabled=!inFlight,adaptiveDialog=true,
                errorMessage=if(timetableDate(from)&&dateValid&&from>until)stringResource(R.string.history_invalid_range)else null){
                until=it;if(baseline==null){pupil=null;enrollment=null}
            }
        }else{
            Text(stringResource(R.string.evaluation_period_start)+" · "+isolate(reportDate(from,language)))
            Text(stringResource(R.string.evaluation_period_end)+" · "+isolate(reportDate(until,language)))
        }
        if(path!=null&&current)AsyncSurface(options.state,SkeletonShape.Roster){page->
            Text(stringResource(R.string.evaluation_pupil),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            if(page.data.isEmpty()&&optionsCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
            if(optionsCurrent&&!inFlight&&rows.isNotEmpty())PolishScopeSelector(rows.map{
                ScopeOption(it.getString("studentId"),isolate(it.getString("studentName"))+" · "+isolate(it.studentReference()))
            },pupil){id->
                val choice=rows.find{it.getString("studentId")==id}
                if(optionsCurrent&&choice!=null){pupil=id;enrollment=choice.getString("enrollmentId")}
            }
            if(page.nextCursor!=null)Submit(current&&options.current&&!options.morePending&&!inFlight,R.string.staff_more,success=null){options.more()}
            if(options.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        }
        if(!current||pupil!=null&&!allowedPupil)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        EvaluationFieldsEditor(fields,language,true,enabled=!inFlight){fields=it}
        notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        SchoolButton(stringResource(R.string.evaluation_save),enabled=ready&&!inFlight,variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
            if(inFlight||!liveReady)return@SchoolButton
            val student=checkNotNull(pupil)
            val body=fields.body().put("periodStart",from).put("periodEnd",until)
            inFlight=true;notice=null
            coroutine.launch{
                try{
                    val verify:(JSONObject)->Unit={check(matchingNativeEvaluationDraft(it,baseline))}
                    val record=if(baseline==null)model.schoolCommand(attempts,"/academics/evaluations","POST",body.put("offeringId",offering).put("studentId",student),verify)
                    else model.schoolCommand(attempts,"/academics/evaluations/${Uri.encode(baseline.getString("id"))}","PATCH",body.put("revision",baseline.getInt("revision")),verify)
                    if(model.session?.actor==actor)saved(record.getString("id"),student)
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
private fun EvaluationFieldsEditor(value:EvaluationFields,language:String,teacher:Boolean,enabled:Boolean=true,change:(EvaluationFields)->Unit){
    Field(R.string.evaluation_label,value.title,editable=enabled){change(value.copy(title=it.take(200)))}
    EvaluationScale(R.string.evaluation_participation,value.participation,language,teacher,enabled){change(value.copy(participation=it))}
    EvaluationScale(R.string.evaluation_understanding,value.understanding,language,teacher,enabled){change(value.copy(understanding=it))}
    EvaluationScale(R.string.evaluation_preparation,value.preparation,language,teacher,enabled){change(value.copy(preparation=it))}
    AcademicLongField(R.string.evaluation_strengths,value.strengths,6000,enabled=enabled){change(value.copy(strengths=it))}
    AcademicLongField(R.string.evaluation_improvements,value.improvements,6000,enabled=enabled){change(value.copy(improvements=it))}
}

@Composable
internal fun EvaluationScale(label:Int,value:Int?,language:String,teacher:Boolean,enabled:Boolean=true,change:(Int?)->Unit){
    val number=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language))
    Text(stringResource(label))
    val choices: @Composable () -> Unit = {
        FilterChip(value==null,enabled=enabled,onClick={change(null)},label={Text(stringResource(R.string.evaluation_unfilled))})
        for(score in 1..5){
            FilterChip(value==score,enabled=enabled,onClick={change(score)},label={Text(number.format(score))})
        }
    }
    if (teacher) FlowRow(Modifier.testTag("evaluation-scale-$label"),horizontalArrangement = Arrangement.spacedBy(8.dp)) { choices() }
    else choices()
}

@Composable
private fun EvaluationValues(value:EvaluationFields,language:String){
    val number=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language))
    val scores=listOf(R.string.evaluation_participation to value.participation,
        R.string.evaluation_understanding to value.understanding,R.string.evaluation_preparation to value.preparation)
    for((label,score) in scores){
        val text=if(score==null)stringResource(R.string.evaluation_unfilled) else isolate(number.format(score)+" / "+number.format(5))
        Text(stringResource(label)+" · "+text)
    }
    for((label,notes) in listOf(R.string.evaluation_strengths to value.strengths,R.string.evaluation_improvements to value.improvements)){
        if(notes.isNotBlank()){
            Text(stringResource(label),style=MaterialTheme.typography.titleMedium)
            Text(isolate(notes))
        }
    }
}

private enum class EvaluationMode{Draft,Publish,Correct}
private data class NativeEvaluationTask(val mode:EvaluationMode,val original:JSONObject)
private data class NativeEvaluationReview(val fields:EvaluationFields,val reason:String,val revision:Int)

private fun nativeEvaluationDraftCurrent(baseline:JSONObject,item:JSONObject,current:Boolean):Boolean =
    current&&item.optBoolean("canEdit")&&baseline.getString("id")==item.getString("id")&&
        baseline.getString("offeringId")==item.getString("offeringId")&&baseline.getString("studentId")==item.getString("studentId")&&
        baseline.getInt("revision")==item.getInt("revision")

private fun nativeEvaluationActionCurrent(baseline:JSONObject,item:JSONObject,current:Boolean,mode:EvaluationMode):Boolean {
    if(mode==EvaluationMode.Draft)return nativeEvaluationDraftCurrent(baseline,item,current)
    if(!current||!item.optBoolean("canPublish")||baseline.getString("id")!=item.getString("id")||
        baseline.getString("offeringId")!=item.getString("offeringId")||baseline.getString("studentId")!=item.getString("studentId")||
        baseline.getInt("revision")!=item.getInt("revision")||baseline.string("publishedId")!=item.string("publishedId")||
        baseline.opt("publishedRevision")!=item.opt("publishedRevision"))return false
    return if(mode==EvaluationMode.Correct)!item.isNull("publishedId")
    else item.isNull("publishedId")&&listOf("participation","understanding","preparation").all{!item.isNull(it)}
}

private fun validNativeEvaluationHistory(rows:List<JSONObject>,evaluation:JSONObject):Boolean{
    val head=rows.firstOrNull()?:return false
    if(evaluation.isNull("publishedId")||head.optString("id")!=evaluation.optString("publishedId")||
        head.optInt("revision")!=evaluation.optInt("publishedRevision"))return false
    var previous=Int.MAX_VALUE
    val ids=mutableSetOf<String>()
    for(row in rows){
        val revision=row.optInt("revision")
        val id=row.optString("id")
        if(revision<=0||revision>=previous||!examUuid.matches(id)||!ids.add(id))return false
        previous=revision
    }
    return true
}

private fun matchesNativeEvaluationPublication(receipt:JSONObject,baseline:JSONObject,correction:Boolean):Boolean =
    correction==!baseline.isNull("publishedId")&&examUuid.matches(receipt.optString("publicationId"))&&
        receipt.optString("publicationId")!=baseline.string("publishedId")&&receipt.opt("revision") is Number&&
        receipt.optDouble("revision")==baseline.getInt("revision")+(if(correction)1.0 else 0.0)&&
        runCatching{java.time.Instant.parse(receipt.getString("publishedAt"))}.isSuccess

private fun normalizedEvaluationFields(value:EvaluationFields):EvaluationFields =
    value.copy(title=value.title.trim(),strengths=value.strengths.trim(),improvements=value.improvements.trim())

@Composable
private fun EvaluationDetails(model:IdentityViewModel,value:JSONObject,language:String,guardian:Boolean,current:Boolean,version:Int,
    publish:(NativeTeachingGate?)->Unit,nestedBack:((() -> Unit)?)->Unit,reload:()->Unit,update:(Int?)->Unit){
    val actor=model.session?.actor
    val teacher=!guardian&&actor?.persona==Persona.Teacher
    var draftOrReview by remember(actor){mutableStateOf<NativeEvaluationTask?>(null)}
    var history by remember(actor){mutableStateOf(false)}
    var savedRevision by remember(actor){mutableStateOf(value.getInt("revision"))}
    val id=value.getString("id")
    val fields=EvaluationFields.read(value)
    val publication=value.string("publishedId")
    val active=draftOrReview
    val canReadHistory=teacher&&publication!=null&&(history||active?.mode==EvaluationMode.Correct)
    val ready=current&&value.getInt("revision")>=savedRevision
    var historicalLease by remember(actor,id,canReadHistory){mutableStateOf<Int?>(null)}
    LaunchedEffect(ready,version,canReadHistory){if(ready&&canReadHistory)historicalLease=version}
    val historyRevision=historicalLease
    val records=scheduleRead(if(historyRevision!=null&&canReadHistory)"/academics/evaluations/${Uri.encode(id)}/history" else null,
        historyRevision?:version,{VersionedAcademicScope(model.records(it),historyRevision?:version)},retainConfirmed=true,retainedScope=actor)
    val loaded=(records as? AsyncState.WithContent)?.content?.rows.orEmpty()
    val verified=validNativeEvaluationHistory(loaded,value)
    val evaluationHistoryCurrent=ready&&canReadHistory&&verified&&(records as? AsyncState.Ready)?.content?.revision==version
    val previous=loaded.firstOrNull()?.takeIf{evaluationHistoryCurrent}
    val title=remember{FocusRequester()}
    val draftFocus=remember{FocusRequester()};val publishFocus=remember{FocusRequester()};val correctFocus=remember{FocusRequester()}
    val historyFocus=remember{FocusRequester()}
    var evaluationDetailFocus by remember{mutableStateOf<EvaluationMode?>(null)}
    var restore by remember{mutableStateOf(false)}
    val latestBack by rememberUpdatedState(nestedBack)
    fun closeTask(){draftOrReview=null;restore=true}
    DisposableEffect(active!=null){
        if(active!=null)latestBack(::closeTask)
        onDispose{if(active!=null)latestBack(null)}
    }
    LaunchedEffect(title){withFrameNanos{};runCatching{title.requestFocus()}}
    LaunchedEffect(history,active!=null){if(history&&active==null){withFrameNanos{};runCatching{historyFocus.requestFocus()}}}
    LaunchedEffect(restore){
        if(restore){
            val requester=when(evaluationDetailFocus){
                EvaluationMode.Draft->draftFocus.takeIf{nativeEvaluationActionCurrent(value,value,ready,EvaluationMode.Draft)}
                EvaluationMode.Publish->publishFocus.takeIf{nativeEvaluationActionCurrent(value,value,ready,EvaluationMode.Publish)}
                EvaluationMode.Correct->correctFocus.takeIf{nativeEvaluationActionCurrent(value,value,ready,EvaluationMode.Correct)}
                null->null
            }
            withFrameNanos{};runCatching{(requester?:title).requestFocus()};restore=false
        }
    }
    PolishGroup{
        Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(isolate(fields.title),Modifier.focusRequester(title).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
            val subject=value.getString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
            val person=if(teacher)value.getString("studentName") else null
            Text(listOfNotNull(person,value.getString("classCode"),subject).joinToString(" · ",transform=::isolate))
            Text(isolate(reportDate(value.getString("periodStart"),language))+" – "+isolate(reportDate(value.getString("periodEnd"),language)))
            val publishedAt=value.string("publishedAt")
            if(publishedAt!=null)Text(stringResource(R.string.curriculum_published)+" · "+isolate(formatExamStamp(publishedAt,language)))
            else Text(stringResource(R.string.curriculum_draft))
            if(teacher&&publication!=null&&value.optInt("publishedRevision")!=value.getInt("revision"))Text(stringResource(R.string.curriculum_draft_changes))
            if(!ready)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            EvaluationValues(fields,language)
        }
    }
    fun begin(mode:EvaluationMode){
        if(teacher&&nativeEvaluationActionCurrent(value,value,ready,mode)){
            evaluationDetailFocus=mode;draftOrReview=NativeEvaluationTask(mode,value)
        }
    }
    if(teacher&&active==null)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        if(value.optBoolean("canEdit"))SchoolButton(stringResource(R.string.evaluation_edit),enabled=ready,modifier=Modifier.focusRequester(draftFocus),
            onClick={begin(EvaluationMode.Draft)})
        if(value.optBoolean("canPublish")){
            if(publication==null)SchoolButton(stringResource(R.string.evaluation_review),enabled=ready&&fields.complete,modifier=Modifier.focusRequester(publishFocus),
                onClick={begin(EvaluationMode.Publish)})
            else SchoolButton(stringResource(R.string.evaluation_correct),enabled=ready,modifier=Modifier.focusRequester(correctFocus),
                onClick={begin(EvaluationMode.Correct)})
        }
        if(publication!=null){
            val disclosure=stringResource(if(history)R.string.school_section_expanded else R.string.school_section_collapsed)
            TextButton(enabled=ready||history,modifier=Modifier.semantics{stateDescription=disclosure},onClick={history=!history}){
                Text(stringResource(R.string.evaluation_history))
            }
        }
        TextButton(onClick={update(null)}){Text(stringResource(R.string.curriculum_refresh))}
    }
    if(teacher&&active!=null){
        val pinned=active.original
        val taskCurrent=nativeEvaluationActionCurrent(pinned,value,ready,active.mode)
        if(active.mode==EvaluationMode.Draft)EvaluationDraftForm(model,pinned.getString("offeringId"),pinned,language,::closeTask,taskCurrent,version,publish,reload){_,_->
            savedRevision=pinned.getInt("revision")+1;closeTask();update(R.string.saved)
        }
        else EvaluationReview(model,pinned,language,active.mode==EvaluationMode.Correct,previous,
            taskCurrent&&(active.mode!=EvaluationMode.Correct||previous!=null),publish,::closeTask,reload){revision->
            savedRevision=revision;closeTask()
            update(if(active.mode==EvaluationMode.Correct)R.string.evaluation_corrected else R.string.evaluation_published)
        }
    }
    if(canReadHistory){
        if(history&&active==null)Text(stringResource(R.string.evaluation_history),Modifier.focusRequester(historyFocus).focusable().semantics{heading()},
            style=MaterialTheme.typography.titleMedium)
        AsyncSurface(records,SkeletonShape.Records){loaded->
            if(!validNativeEvaluationHistory(loaded.rows,value)&&loaded.revision==version)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            else if(history&&active==null&&validNativeEvaluationHistory(loaded.rows,value)){
                for(entry in loaded.rows)key(entry.getString("id")){
                    PolishGroup{
                        Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                            Text(isolate(entry.getString("title")),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                            Text(isolate(formatExamStamp(entry.getString("publishedAt"),language)))
                            entry.string("actorName")?.let{Text(isolate(it))}
                            EvaluationValues(EvaluationFields.read(entry),language)
                            entry.string("reason")?.let{Text(stringResource(R.string.evaluation_reason));Text(isolate(it))}
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EvaluationReview(
    model:IdentityViewModel,baseline:JSONObject,language:String,correction:Boolean,previous:JSONObject?,current:Boolean,
    publish:(NativeTeachingGate?)->Unit,cancel:()->Unit,refresh:()->Unit,saved:(Int)->Unit,
){
    val actor=model.session?.actor
    val original=remember{normalizedEvaluationFields(EvaluationFields.read(baseline))}
    val revision=remember{baseline.getInt("revision")}
    var fields by remember{mutableStateOf(original)}
    var reason by remember{mutableStateOf("")}
    var reviewed by remember{mutableStateOf<NativeEvaluationReview?>(null)}
    var inFlight by remember{mutableStateOf(false)}
    var notice by remember{mutableStateOf<Int?>(null)}
    var restore by remember{mutableStateOf(false)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val coroutine=rememberCoroutineScope()
    val heading=remember{FocusRequester()}
    val window=LocalWindowInfo.current.isWindowFocused
    val requestExit=examTaskExit(!correction||reviewed!=null||fields!=original||reason.isNotEmpty(),inFlight,publish){restore=true}
    ActiveTask(preventBack=inFlight)
    val normalized=normalizedEvaluationFields(fields)
    val sampled=previous?.let{normalizedEvaluationFields(EvaluationFields.read(it))}
    val differs=sampled!=null&&sampled!=normalized
    val allowed=current&&actor?.persona==Persona.Teacher&&(if(correction)normalized.complete&&reason.isNotBlank()&&differs else original.complete)
    val liveAllowed by rememberUpdatedState(allowed)
    LaunchedEffect(reviewed!=null){withFrameNanos{};runCatching{heading.requestFocus()}}
    LaunchedEffect(window,restore){if(window&&restore){withFrameNanos{};restore=false;runCatching{heading.requestFocus()}}}
    val reviewedNow=reviewed
    PolishEditor(true){
        Text(stringResource(if(correction)R.string.evaluation_correct else R.string.evaluation_review),
            Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
        if(correction&&reviewedNow==null){
            EvaluationFieldsEditor(fields,language,true,enabled=!inFlight){fields=it}
            AcademicLongField(R.string.evaluation_reason,reason,500,enabled=!inFlight){reason=it}
            if(current&&sampled!=null&&reason.isNotBlank()&&!differs)Text(stringResource(R.string.evaluation_correction_unchanged),color=MaterialTheme.colorScheme.error)
        }else{
            val snapshot=reviewedNow?.fields?:original
            PolishGroup{
                Column(Modifier.testTag("evaluation-publication-review").padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    val subject=baseline.getString(if(language=="ar")"subjectNameAr" else "subjectNameDe")
                    Text(isolate(baseline.getString("studentName"))+" · "+isolate(subject))
                    Text(isolate(reportDate(baseline.getString("periodStart"),language))+" – "+isolate(reportDate(baseline.getString("periodEnd"),language)))
                    Text(isolate(snapshot.title),style=MaterialTheme.typography.titleMedium)
                    EvaluationValues(snapshot,language)
                    if(reviewedNow!=null){Text(stringResource(R.string.evaluation_reason));Text(isolate(reviewedNow.reason))}
                }
            }
        }
        if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        notice?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        val action=if(correction){if(reviewedNow==null)R.string.evaluation_review else R.string.evaluation_confirm}else R.string.evaluation_publish
        SchoolButton(stringResource(action),enabled=allowed&&!inFlight,variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
            if(inFlight||!liveAllowed)return@SchoolButton
            if(correction&&reviewedNow==null){reviewed=NativeEvaluationReview(normalized,reason.trim(),revision);notice=null;return@SchoolButton}
            if(reviewedNow!=null&&(reviewedNow.fields!=normalized||reviewedNow.reason!=reason.trim()||reviewedNow.revision!=revision))return@SchoolButton
            val body=JSONObject().put("revision",revision)
            if(reviewedNow!=null)body.put("changes",reviewedNow.fields.body()).put("reason",reviewedNow.reason)
            val suffix=if(correction)"correct" else "publish"
            inFlight=true;notice=null
            coroutine.launch{
                try{
                    val out=model.schoolCommand(attempts,"/academics/evaluations/${Uri.encode(baseline.getString("id"))}/$suffix","POST",body){
                        check(matchesNativeEvaluationPublication(it,baseline,correction))
                    }
                    if(model.session?.actor==actor)saved(out.getInt("revision"))
                }catch(cancelled:CancellationException){throw cancelled}
                catch(error:HttpFailure){
                    notice=if(error.status==409)R.string.conflict else R.string.generic_error
                    if(error.status in listOf(401,403,404,409))refresh()
                }catch(_:Exception){notice=R.string.generic_error}
                finally{inFlight=false}
            }
        })
        if(reviewedNow!=null)TextButton(enabled=!inFlight,onClick={reviewed=null}){Text(stringResource(R.string.evaluation_edit))}
        TextButton(enabled=!inFlight,onClick={requestExit(cancel)}){Text(stringResource(R.string.cancel))}
    }
}
