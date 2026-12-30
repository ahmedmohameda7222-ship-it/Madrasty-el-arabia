package de.madrasty.app.academics

import android.net.Uri
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.PolishScopeSelector
import de.madrasty.app.ui.formatSchoolDate
import java.time.Instant
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import de.madrasty.app.ui.ActiveTask
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.focusable
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Submit
import de.madrasty.app.school.records
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.NativeHomeTeachingContext
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.isolate
import org.json.JSONObject

internal data class NativeTeachingGate(val dirty:Boolean,val pending:Boolean,val requestExit:(()->Unit)->Unit)

@Composable
fun TeachingActivityScreen(model:IdentityViewModel,persona:Persona,initialChild:String?,activity:String?,close:()->Unit,openHomework:((String)->Unit)?=null,openLessonAttendance:((String,String)->Unit)?=null,initialContext:NativeHomeTeachingContext?=null){
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    val actor=model.session?.actor
    var refresh by remember(actor){mutableStateOf(0)}
    var gate by remember(actor){mutableStateOf<NativeTeachingGate?>(null)}
    var activityDetailBack by remember(actor){mutableStateOf<(() -> Unit)?>(null)}
    val passiveRefresh by rememberUpdatedState(newValue={if(gate?.dirty!=true&&gate?.pending!=true)refresh++;Unit})
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor){
        val watcher=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)passiveRefresh()}
        lifecycle.addObserver(watcher)
        onDispose{lifecycle.removeObserver(watcher)}
    }
    LaunchedEffect(model.attendanceNetworkRevision){if(model.attendanceNetworkRevision>0)passiveRefresh()}
    fun guardedExit(){
        val current=gate
        val target=activityDetailBack?:close
        if(current!=null)current.requestExit(target)else target()
    }
    val scroll=rememberScrollState()
    BackHandler(onBack=::guardedExit)
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val inset=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=if(gate!=null)640.dp else 760.dp).fillMaxSize().safeDrawingPadding().imePadding()
            .verticalScroll(scroll).padding(inset),verticalArrangement=Arrangement.spacedBy(10.dp)){
            PolishDetailHeader(if(persona==Persona.Guardian||activityDetailBack!=null)R.string.academic_activities else R.string.academic_work,
                ::guardedExit,backEnabled=gate?.pending!=true)
            if(persona==Persona.Guardian)key(actor){FamilyActivities(model,initialChild,activity,language,refresh,scroll){activityDetailBack=it}}
            else key(actor,initialContext){StaffActivityWork(model,activity,language,refresh,gate,{gate=it},scroll,{refresh++},openHomework,openLessonAttendance,initialContext.takeIf{persona==Persona.Teacher}){activityDetailBack=it}}
        }
    }
}

internal data class VersionedAcademicScope(val rows:List<JSONObject>,val revision:Int)

internal suspend fun readAcademicChildCatalog(model:IdentityViewModel,revision:Int):VersionedAcademicScope{
    val seen=mutableSetOf<String>()
    val children=linkedMapOf<String,JSONObject>()
    var next:String?=null
    do{
        val page=decodeData(model.schoolRequest("/me/children?limit=100"+(next?.let{"&cursor=${Uri.encode(it)}"}?:""))){data->
            (data as JSONArray).let{rows->List(rows.length(),rows::getJSONObject)}
        }
        page.data.forEach{row->children.putIfAbsent(row.getString("id"),row)}
        next=page.nextCursor
        if(next!=null)check(seen.add(next))
    }while(next!=null)
    return VersionedAcademicScope(children.values.toList(),revision)
}

private fun nativeActivityChild(items:List<JSONObject>,requested:String?):JSONObject? =
    if(requested==null)items.firstOrNull()else items.firstOrNull{it.getString("id")==requested}

private fun nativeActivityOffering(items:List<JSONObject>,requested:String?):JSONObject? =
    nativeActivityChild(items.filter{it.optBoolean("canGrade")},requested)

@Composable
private fun FamilyActivities(model:IdentityViewModel,initialChild:String?,activity:String?,language:String,refresh:Int,scroll:ScrollState,detailBack:((() -> Unit)?)->Unit){
    val actor=model.session?.actor
    var child by remember(actor,initialChild){mutableStateOf(initialChild)}
    var directChild by remember(actor,initialChild,activity){mutableStateOf(initialChild)}
    val linked=scheduleRead(if(actor==null)null else "/me/children?limit=100",refresh,{readAcademicChildCatalog(model,refresh)},retainConfirmed=true,retainedScope=actor)
    val guardianReady=(linked as? AsyncState.Ready)?.content?.revision==refresh
    AsyncSurface(linked,SkeletonShape.Roster){source->
        val items=source.rows
        val chosen=nativeActivityChild(items,child)
        val current=chosen?.getString("id")
        LaunchedEffect(guardianReady,current,child){
            if(guardianReady&&child==null&&current!=null){
                if(activity!=null&&directChild==null)directChild=current
                child=current
            }
        }
        if(items.isNotEmpty()){
            Text(stringResource(R.string.academic_context),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            chosen?.let{Text(isolate(it.getString("displayName")))}
            if(guardianReady)PolishScopeSelector(items.map{ScopeOption(it.getString("id"),it.getString("displayName"))},current){child=it}
        }
        if(current!=null)key(current){
            ActivityWork(model,language,current,null,refresh,if(current==directChild||child==null&&directChild==null)activity else null,
                scopeCurrent=guardianReady,scroll=scroll,detailBack=detailBack)
        }else if(child!=null&&guardianReady)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
        else if(items.isEmpty()&&guardianReady)AsyncSurface<Nothing>(AsyncState.Empty()){}
    }
}

private enum class WorkMode{Teaching,Activities}

private fun nativeTeachingOffering(items:List<JSONObject>,requested:String?):JSONObject?{
    val choices=items.filter{it.optBoolean("canLog")}
    return if(requested==null)choices.firstOrNull()else choices.firstOrNull{it.getString("id")==requested}
}
private fun nativeTeachingAssignment(items:List<JSONObject>,requested:String?):String? =
    if(requested!=null)items.firstOrNull{it.getString("id")==requested}?.getString("id")
    else items.singleOrNull()?.getString("id")

private fun nativeTeachingRows(items:List<JSONObject>,offering:String):List<JSONObject>{
    if(items.any{it.optString("offeringId")!=offering}||items.map{it.getString("id")}.toSet().size!=items.size)
        throw HttpFailure(404,"not_found")
    return items
}
private fun nativeTeachingReceipt(receipt:JSONObject,previous:JSONObject?):Boolean =
    receipt.optString("id").isNotBlank()&&receipt.optInt("revision",-1)>=0&&
        (previous==null||receipt.optString("id")==previous.getString("id")&&receipt.optInt("revision")>previous.getInt("revision"))

@Composable
private fun StaffActivityWork(model:IdentityViewModel,activity:String?,language:String,refresh:Int,gate:NativeTeachingGate?,publish:(NativeTeachingGate?)->Unit,scroll:ScrollState,refreshScope:()->Unit,openHomework:((String)->Unit)?,openLessonAttendance:((String,String)->Unit)?,initialContext:NativeHomeTeachingContext?,detailBack:((() -> Unit)?)->Unit){
    val actor=model.session?.actor
    var mode by remember(actor){mutableStateOf(if(activity==null)WorkMode.Teaching else WorkMode.Activities)}
    var chosen by remember(actor){mutableStateOf<String?>(null)}
    var activeActivityScope by remember(actor){mutableStateOf<String?>(null)}
    var logChosen by remember(actor,initialContext){mutableStateOf(initialContext?.offeringId)}
    var context by remember(actor,initialContext){mutableStateOf(initialContext)}
    var contextConfirmed by remember(actor,initialContext){mutableStateOf(false)}
    var stableRefresh by remember(actor){mutableIntStateOf(refresh)}
    var summaryRefresh by remember(actor){mutableIntStateOf(0)}
    val available=scheduleRead("/academics/offerings",refresh,{VersionedAcademicScope(model.records(it),refresh)},retainConfirmed=true,retainedScope=actor)
    val subjects=academicRead("/academics/subjects?limit=100",refresh){model.records(it)}
    val baseScopeReady=(available as? AsyncState.Ready)?.content?.revision==refresh
    val candidate=nativeTeachingOffering((available as? AsyncState.WithContent)?.content?.rows.orEmpty(),logChosen)
    val route=context
    val contextual=mode==WorkMode.Teaching&&route!=null
    val contextOffering=route!=null&&candidate!=null&&candidate.optString("id")==route.offeringId&&candidate.optString("classId")==route.classId&&timetableDate(route.date)&&route.date>=candidate.optString("yearStart")&&route.date<candidate.optString("yearEnd")
    val datedPath=if(contextual&&contextOffering&&baseScopeReady&&route!=null)"/academics/teaching-log/assignments?offeringId=${route.offeringId}&date=${route.date}" else null
    val dated=scheduleRead(datedPath,refresh,{VersionedAcademicScope(model.records(it),refresh)},retainedScope=actor)
    val datedRows=(dated as? AsyncState.Ready)?.content?.takeIf{it.revision==refresh}?.rows
    val contextCurrent=contextual&&contextOffering&&baseScopeReady&&datedRows?.count{it.optString("id")==route?.assignmentId}==1
    val contextDenied=contextual&&(baseScopeReady&&!contextOffering||datedRows!=null&&!contextCurrent||dated is AsyncState.Forbidden)
    LaunchedEffect(contextCurrent,contextDenied){if(contextCurrent)contextConfirmed=true else if(contextDenied)contextConfirmed=false}
    val scopeReady=baseScopeReady&&(!contextual||contextCurrent)
    LaunchedEffect(scopeReady,refresh){if(scopeReady)stableRefresh=refresh}
    fun change(action:()->Unit){if(gate!=null)gate.requestExit(action)else action()}
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        FilterChip(mode==WorkMode.Teaching,enabled=gate?.pending!=true,onClick={if(mode!=WorkMode.Teaching)change{mode=WorkMode.Teaching}},
            label={Text(stringResource(R.string.academic_teaching))})
        FilterChip(mode==WorkMode.Activities,enabled=gate?.pending!=true,onClick={if(mode!=WorkMode.Activities)change{mode=WorkMode.Activities}},
            label={Text(stringResource(R.string.academic_activities))})
    }
    val activityChoices=(available as? AsyncState.WithContent)?.content?.rows.orEmpty().filter{it.optBoolean("canGrade")}
    val candidateActivity=nativeActivityOffering(activityChoices,chosen)
    val currentActivityScope=candidateActivity?.getString("id")
    LaunchedEffect(mode,scopeReady,currentActivityScope,chosen){
        if(mode==WorkMode.Activities&&scopeReady&&currentActivityScope!=null){
            activeActivityScope=currentActivityScope
            if(chosen==null&&activity==null)chosen=currentActivityScope
        }
    }
    val lookup=(subjects as? AsyncState.Ready)?.content.orEmpty()
    fun label(option:JSONObject):String{
        val subject=lookup.find{it.getString("id")==option.getString("subjectId")}
        val name=option.string(if(language=="ar")"subjectNameAr" else "subjectNameDe")
            ?:subject?.string(if(language=="ar")"nameAr" else "nameDe")
        return listOfNotNull(name?.let(::isolate),offeringLabel(option,language)).joinToString(" · ")
    }
    if(mode==WorkMode.Teaching)AsyncSurface(available,SkeletonShape.Roster){source->
        val values=source.rows
        val options=values.filter{it.optBoolean("canLog")}
        val currentTeachingOffering=if(contextual){candidate.takeIf{contextOffering&&!contextDenied&&(contextCurrent||contextConfirmed)}}else nativeTeachingOffering(values,logChosen)
        LaunchedEffect(scopeReady,currentTeachingOffering,logChosen){
            if(scopeReady&&logChosen==null&&currentTeachingOffering!=null)logChosen=currentTeachingOffering.getString("id")
        }
        if(options.isEmpty())AsyncSurface<Nothing>(AsyncState.Empty()){}
        else{
            Text(stringResource(R.string.academic_context),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            currentTeachingOffering?.let{Text(label(it),style=MaterialTheme.typography.bodyMedium)}
            if(baseScopeReady&&gate?.pending!=true)PolishScopeSelector(options.map{ScopeOption(it.getString("id"),label(it))},currentTeachingOffering?.getString("id")){id->
                if(id!=logChosen||context!=null)change{context=null;contextConfirmed=false;logChosen=id}
            }
            if(contextDenied||!contextual&&currentTeachingOffering==null&&scopeReady)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            if(contextual&&!contextDenied&&!contextCurrent&&datedPath!=null)AsyncSurface(dated,SkeletonShape.Detail){}
            currentTeachingOffering?.let{item->
                val id=item.getString("id")
                if(scopeReady){
                    PolishGroup{
                        Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                            Text(stringResource(R.string.academic_lesson_follow_up),style=MaterialTheme.typography.titleMedium)
                            key(context?.date){NativeLessonWrapUp(model,item,language,scopeReady,stableRefresh+summaryRefresh,gate?.pending==true||gate?.dirty==true,openAttendance=openLessonAttendance,initialDate=context.takeIf{contextCurrent}?.date)}
                            if(item.optBoolean("canGrade"))SchoolButton(stringResource(R.string.academic_lesson_same_activity),enabled=gate?.pending!=true,onClick={change{chosen=id;mode=WorkMode.Activities}})
                        }
                    }
                }
                if(scopeReady&&item.optBoolean("canPlan")&&gate==null&&openHomework!=null)
                    TextButton(onClick={openHomework(id)}){Text(stringResource(R.string.homework_new))}
                key(actor,id){TeachingLog(model,id,language,stableRefresh,scopeReady,publish,onConfirmed={summaryRefresh++},initialContext=context)}
            }
        }
    }else{
        AsyncSurface(available,SkeletonShape.Roster){
            if(activityChoices.isNotEmpty()){
                Text(stringResource(R.string.academic_context),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                candidateActivity?.let{Text(label(it))}
                if(scopeReady&&gate?.pending!=true)PolishScopeSelector(activityChoices.map{ScopeOption(it.getString("id"),label(it))},currentActivityScope){id->
                    if(id!=chosen)change{chosen=id}
                }
            }
            if(scopeReady&&currentActivityScope==null&&activity==null){
                if(chosen==null)AsyncSurface<Nothing>(AsyncState.Empty()){}
                else AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            }
        }
        val retained=if(gate?.dirty==true||gate?.pending==true)activeActivityScope else null
        val id=currentActivityScope?:retained
        val confirmedActivityScope=scopeReady&&id!=null&&id==currentActivityScope&&actor?.persona==Persona.Teacher
        if(id!=null||activity!=null)key(actor,mode,id){
            ActivityWork(model,language,null,id,refresh,if(chosen==null)activity else null,
                scopeCurrent=confirmedActivityScope,publish=publish,scroll=scroll,detailBack=detailBack,refreshScope=refreshScope)
        }
    }
}


internal data class TeachingPageState(
    val state:AsyncState<WirePage<List<JSONObject>>>,val current:Boolean,val morePending:Boolean,val moreError:Boolean,
    val more:suspend ()->Unit,
)

@Composable
internal fun teachingPager(model:IdentityViewModel,path:String,offering:String,refresh:Int,enabled:Boolean,
    identity:(JSONObject)->String = {it.getString("id")},
    mergePages:(List<JSONObject>,List<JSONObject>)->List<JSONObject> = {first,last->(first+last).distinctBy(identity)},
    validate:(List<JSONObject>)->List<JSONObject> = {nativeTeachingRows(it,offering)},
):TeachingPageState{
    val actor=model.session?.actor
    var retry by remember(actor,path){mutableIntStateOf(0)}
    var state by remember(actor,path){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading(SkeletonShape.Records))}
    var receiptLease by remember(actor,path){mutableStateOf<Pair<Int,Int>?>(null)}
    var confirmedAt by remember(actor,path){mutableStateOf<String?>(null)}
    var morePending by remember(actor,path){mutableStateOf(false)}
    var moreError by remember(actor,path){mutableStateOf(false)}
    val target=refresh to retry
    val latestPath by rememberUpdatedState(path)
    val latestTarget by rememberUpdatedState(target)
    val latestEnabled by rememberUpdatedState(enabled)
    suspend fun read(query:String)=decodeData(model.schoolRequest(query)){value->
        (value as JSONArray).let{rows->validate(List(rows.length(),rows::getJSONObject))}
    }
    fun reload(){retry++}
    LaunchedEffect(path,actor,target,enabled){
        if(!enabled||actor==null)return@LaunchedEffect
        val previous=(state as? AsyncState.WithContent)?.content
        val at=confirmedAt
        val retainedCount=previous?.data?.size?:0
        state=if(previous!=null)AsyncState.Refreshing(previous,at) else AsyncState.InitialLoading(SkeletonShape.Records)
        try{
            var page=read(path)
            val seen=mutableSetOf<String>()
            while(page.nextCursor!=null&&page.data.size<retainedCount){
                val cursor=page.nextCursor?:break
                check(seen.add(cursor))
                val more=read("$path&cursor=${Uri.encode(cursor)}")
                check(more.nextCursor!=cursor)
                page=WirePage(mergePages(page.data,more.data),more.nextCursor)
            }
            if(model.session?.actor!=actor||latestPath!=path||latestTarget!=target||!latestEnabled)return@LaunchedEffect
            confirmedAt=Instant.now().toString();receiptLease=target;state=AsyncState.Ready(page);moreError=false
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor||latestPath!=path||latestTarget!=target||!latestEnabled)return@LaunchedEffect
            receiptLease=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{confirmedAt=null;AsyncState.Forbidden()}
                previous!=null&&at!=null->AsyncState.Stale(previous,at,::reload)
                !model.hasValidatedNetwork()->AsyncState.Offline(::reload)
                else->AsyncState.Error(::reload)
            }
        }
    }
    val current=enabled&&state is AsyncState.Ready&&receiptLease==target
    val shown=if(!enabled)(state as? AsyncState.WithContent)?.content?.let{AsyncState.ReadOnly(it)}?:state else state
    return TeachingPageState(shown,current,morePending,moreError,more@{
        val page=(state as? AsyncState.Ready)?.content?:return@more
        val cursor=page.nextCursor?:return@more
        if(!current||morePending||!latestEnabled)return@more
        morePending=true;moreError=false
        try{
            val more=read("$path&cursor=${Uri.encode(cursor)}")
            if(model.session?.actor==actor&&latestPath==path&&latestTarget==target&&latestEnabled){
                check(more.nextCursor!=cursor)
                state=AsyncState.Ready(WirePage(mergePages(page.data,more.data),more.nextCursor))
            }
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:HttpFailure){
            if(model.session?.actor==actor&&latestPath==path&&latestTarget==target&&latestEnabled){
                if(error.status in listOf(401,403,404)){receiptLease=null;confirmedAt=null;state=AsyncState.Forbidden()}
                else moreError=true
            }
        }catch(_:Exception){if(latestPath==path&&latestTarget==target&&latestEnabled)moreError=true}
        finally{morePending=false}
    })
}

@Composable
private fun TeachingLog(model:IdentityViewModel,offering:String,language:String,refresh:Int,scopeReady:Boolean,publish:(NativeTeachingGate?)->Unit,onConfirmed:()->Unit,initialContext:NativeHomeTeachingContext?=null){
    var editing by remember{mutableStateOf(false)}
    var record by remember{mutableStateOf<JSONObject?>(null)}
    var version by remember{mutableIntStateOf(0)}
    var confirmed by remember{mutableStateOf(false)}
    val focus=remember{FocusRequester()}
    var originalOpener by remember{mutableStateOf<String?>(null)}
    var restoreOpener by remember{mutableStateOf<String?>(null)}
    val latestPublish by rememberUpdatedState(publish)
    val list=teachingPager(model,"/academics/teaching-log?offeringId=$offering&limit=25",offering,refresh+version,scopeReady)
    val rows=(list.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    val sourceCurrent=list.current&&!list.morePending&&(record==null||rows.any{
        it.getString("id")==record?.getString("id")&&it.getInt("revision")==record?.getInt("revision")&&it.optBoolean("canEdit")
    })
    fun end(){
        editing=false;record=null;latestPublish(null);restoreOpener=originalOpener;originalOpener=null
    }
    LaunchedEffect(editing,restoreOpener,list.current,rows){
        val target=restoreOpener?:return@LaunchedEffect
        if(!editing&&list.current&&(target=="new"||rows.none{it.getString("id")==target&&it.optBoolean("canEdit")})){
            withFrameNanos{};restoreOpener=null;runCatching{focus.requestFocus()}
        }
    }
    Text(stringResource(R.string.academic_teaching),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(confirmed)Text(stringResource(R.string.saved),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(editing)key(record?.getString("id")){
        TeachingForm(model,offering,record,language,refresh+version,sourceCurrent,latestPublish,close=::end,
            reload={version++},onSave={end();confirmed=true;version++;onConfirmed()},initialContext=initialContext.takeIf{record==null})
    }else{
        SchoolButton(stringResource(R.string.academic_log_lesson),onClick={record=null;originalOpener="new";editing=true;confirmed=false},
            modifier=Modifier.focusRequester(focus),enabled=sourceCurrent,variant=SchoolButtonVariant.Primary)
        AsyncSurface(list.state,SkeletonShape.Records){items->
            if(items.data.isEmpty())AsyncSurface<Nothing>(AsyncState.Empty()){}
            else PolishGroup{
                Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    items.data.forEachIndexed{index,item->
                        if(index>0)HorizontalDivider()
                        Text(stringResource(R.string.academic_actual_date)+" · "+isolate(formatSchoolDate(item.getString("actualDate"),Locale.forLanguageTag(language))),
                            Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                        item.string("recordedByName")?.let{Text(isolate(it))}
                        plannedTitle(item,language)?.let{Text(stringResource(R.string.academic_plan)+" · "+isolate(it))}
                        item.string("plannedDate")?.let{Text(stringResource(R.string.curriculum_planned)+" · "+isolate(formatSchoolDate(it,Locale.forLanguageTag(language))))}
                        Text(isolate(item.getString("deliveredNotes")))
                        if(item.optBoolean("canEdit"))key(item.getString("id")){
                            val id=item.getString("id")
                            val rowFocus=remember(id){FocusRequester()}
                            LaunchedEffect(restoreOpener,sourceCurrent){
                                if(restoreOpener==id&&sourceCurrent){
                                    withFrameNanos{}
                                    if(runCatching{rowFocus.requestFocus()}.getOrDefault(false))restoreOpener=null
                                }
                            }
                            TextButton(enabled=sourceCurrent,modifier=Modifier.focusRequester(rowFocus),
                                onClick={record=item;originalOpener=id;editing=true;confirmed=false}){
                                Text(stringResource(R.string.curriculum_edit_lesson))
                            }
                        }
                    }
                }
            }
            items.nextCursor?.let{Submit(sourceCurrent&&!list.morePending,R.string.staff_more,success=null){list.more()}}
            if(list.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        }
    }
}

private fun plannedTitle(value:JSONObject,language:String):String?{
    val fields=if(language=="ar")listOf("planTitleAr","planTitleDe") else listOf("planTitleDe","planTitleAr")
    return fields.firstNotNullOfOrNull{key->value.string(key)?.takeIf(String::isNotBlank)}
}

@Composable
private fun TeachingForm(model:IdentityViewModel,offering:String,value:JSONObject?,language:String,readVersion:Int,sourceCurrent:Boolean,
    publish:(NativeTeachingGate?)->Unit,close:()->Unit,reload:()->Unit,onSave:()->Unit,initialContext:NativeHomeTeachingContext?=null){
    val actor=model.session?.actor
    val initialDate=value?.string("actualDate")?:initialContext?.takeIf{it.offeringId==offering}?.date.orEmpty()
    val initialAssignment=value?.string("assignmentId")?:initialContext?.takeIf{it.offeringId==offering}?.assignmentId
    var date by remember{mutableStateOf(initialDate)}
    var notes by remember{mutableStateOf(value?.string("deliveredNotes").orEmpty())}
    var assignment by remember{mutableStateOf(initialAssignment)}
    var lesson by remember{mutableStateOf(value?.string("lessonId"))}
    var publication by remember{mutableStateOf(value?.string("lessonVersionId"))}
    val originalPublication=value?.string("lessonVersionId")
    var inFlight by remember{mutableStateOf(false)}
    var issue by remember{mutableStateOf<Int?>(null)}
    var exit by remember{mutableStateOf<(() -> Unit)?>(null)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val coroutine=rememberCoroutineScope()
    val heading=remember{FocusRequester()}
    LaunchedEffect(heading){withFrameNanos{};runCatching{heading.requestFocus()}}
    val latestPublish by rememberUpdatedState(publish)
    val dirty=date!=initialDate||notes!=value?.string("deliveredNotes").orEmpty()||
        assignment!=initialAssignment||lesson!=value?.string("lessonId")||publication!=originalPublication
    val latestDirty by rememberUpdatedState(dirty)
    fun requestExit(action:()->Unit){
        if(inFlight){issue=R.string.pending;return}
        if(latestDirty)exit=action else action()
    }
    DisposableEffect(dirty,inFlight){
        latestPublish(NativeTeachingGate(dirty,inFlight,::requestExit))
        onDispose{latestPublish(null)}
    }
    ActiveTask(preventBack=inFlight)
    Text(stringResource(if(value==null)R.string.academic_log_lesson else R.string.curriculum_edit_lesson),
        Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
    val assignmentPath=if(timetableDate(date)&&sourceCurrent)"/academics/teaching-log/assignments?offeringId=$offering&date=$date" else null
    val available=scheduleRead(assignmentPath,readVersion,{model.records(it)},retainConfirmed=true,retainedScope=actor)
    val teachers=(available as? AsyncState.WithContent)?.content.orEmpty()
    val datedTeacher=if(available is AsyncState.Ready)nativeTeachingAssignment(teachers,assignment)else null
    val selected=nativeTeachingAssignment(teachers,assignment)
    val plans=teachingPager(model,"/academics/lessons?offeringId=$offering&limit=20",offering,readVersion,sourceCurrent)
    val choices=(plans.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    val cached=choices.find{it.getString("id")==lesson}
    val planRead=scheduleRead(if(sourceCurrent&&lesson!=null&&cached==null)"/academics/lessons/$lesson" else null,
        readVersion,fetch={path->
            val selected=model.timetableObject(path)
            if(selected.getString("offeringId")!=offering||selected.getString("id")!=path.substringAfterLast('/'))throw HttpFailure(404,"not_found")
            selected
        },retainConfirmed=true,retainedScope=actor)
    val actualPlan=cached?:(planRead as? AsyncState.WithContent)?.content
    val planReady=lesson==null||actualPlan!=null&&(if(cached!=null)plans.current&&!plans.morePending else planRead is AsyncState.Ready)
    val currentPlanVersion=actualPlan?.string("publicationId")
    val linkAllowed=publication==null||
        lesson!=null&&(currentPlanVersion==publication||lesson==value?.string("lessonId")&&publication==originalPublication)
    val canSubmit=sourceCurrent&&datedTeacher!=null&&notes.isNotBlank()&&timetableDate(date)&&planReady&&linkAllowed&&(dirty||value==null)
    val ready by rememberUpdatedState(canSubmit)

    PolishDateField(R.string.academic_actual_date,date,enabled=!inFlight){next->date=next;assignment=null}
    if(assignmentPath!=null)AsyncSurface(available,SkeletonShape.Roster){items->
        Text(stringResource(R.string.academic_staff_assignment),Modifier.semantics{heading()})
        if(items.isEmpty())AsyncSurface<Nothing>(AsyncState.Empty()){}
        else{
            val teachers=items.map{ScopeOption(it.getString("id"),it.getString("teacherName"))}
            selected?.let{id->teachers.firstOrNull{it.id==id}?.let{Text(isolate(it.label))}}
            if(available is AsyncState.Ready&&!inFlight)PolishScopeSelector(teachers,selected){assignment=it}
        }
    }
    Text(stringResource(R.string.academic_plan),Modifier.semantics{heading()})
    FilterChip(lesson==null,onClick={lesson=null;publication=null},enabled=!inFlight,label={Text(stringResource(R.string.academic_no_plan))})
    AsyncSurface(plans.state,SkeletonShape.List){page->
        if(page.data.isNotEmpty()&&plans.current&&!inFlight){
            val options=page.data.map{row->
                val title=row.optString(if(language=="ar")"titleAr" else "titleDe").ifBlank{row.optString(if(language=="ar")"titleDe" else "titleAr")}
                ScopeOption(row.getString("id"),title)
            }
            PolishScopeSelector(options,lesson){lesson=it;publication=null}
        }
        if(page.nextCursor!=null)Submit(plans.current&&!inFlight&&!plans.morePending,R.string.staff_more,success=null){plans.more()}
        if(plans.moreError)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    }
    if(lesson!=null){
        if(cached==null)AsyncSurface(planRead,SkeletonShape.Detail){plan->
            val title=plan.optString(if(language=="ar")"titleAr" else "titleDe").ifBlank{plan.optString(if(language=="ar")"titleDe" else "titleAr")}
            Text(isolate(title))
        }else Text(isolate(cached.optString(if(language=="ar")"titleAr" else "titleDe").ifBlank{cached.optString(if(language=="ar")"titleDe" else "titleAr")}))
        if(actualPlan==null&&value!=null)plannedTitle(value,language)?.let{Text(isolate(it))}
    }
    if(currentPlanVersion!=null||publication!=null)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        FilterChip(publication==null,onClick={publication=null},enabled=!inFlight&&planReady,label={Text(stringResource(R.string.academic_draft_plan))})
        if(publication!=null&&publication!=currentPlanVersion)Text(stringResource(R.string.academic_published_plan),style=MaterialTheme.typography.labelMedium)
        if(currentPlanVersion!=null)FilterChip(publication==currentPlanVersion,onClick={publication=currentPlanVersion},
            enabled=!inFlight&&planReady,label={Text(stringResource(R.string.academic_published_plan))})
    }
    AcademicLongField(R.string.academic_delivery_notes,notes,12000,enabled=!inFlight){notes=it}
    if(!sourceCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    issue?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        SchoolButton(stringResource(R.string.school_save),enabled=canSubmit&&!inFlight,
            variant=SchoolButtonVariant.Primary,busy=inFlight,reserveBusy=true,onClick={
                val teacher=datedTeacher
                if(inFlight||!ready||teacher==null)return@SchoolButton
                inFlight=true;issue=null
                val body=JSONObject().put("actualDate",date).put("deliveredNotes",notes.trim()).put("assignmentId",teacher)
                    .put("lessonId",lesson?:JSONObject.NULL).put("lessonVersionId",publication?:JSONObject.NULL)
                coroutine.launch{
                    try{
                        val validate:(JSONObject)->Unit={receipt->check(nativeTeachingReceipt(receipt,value))}
                        if(value==null)model.schoolCommand(attempts,"/academics/teaching-log","POST",body.put("offeringId",offering),validate)
                        else model.schoolCommand(attempts,"/academics/teaching-log/${value.getString("id")}","PATCH",body.put("revision",value.getInt("revision")),validate)
                        if(model.session?.actor==actor)onSave()
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(error:HttpFailure){
                        issue=if(error.status==409)R.string.conflict else R.string.generic_error
                        if(error.status in listOf(401,403,404,409))reload()
                    }catch(_:Exception){issue=R.string.generic_error}
                    finally{inFlight=false}
                }
            })
        TextButton(enabled=!inFlight,onClick={requestExit(close)}){Text(stringResource(R.string.cancel))}
    }
    exit?.let{action->
        val keep=remember{FocusRequester()}
        val focused=LocalWindowInfo.current.isWindowFocused
        LaunchedEffect(focused){if(focused){withFrameNanos{};runCatching{keep.requestFocus()}}}
        AlertDialog(onDismissRequest={exit=null},title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(onClick={exit=null;action()}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(onClick={exit=null},modifier=Modifier.focusRequester(keep)){Text(stringResource(R.string.publish_keep_editing))}})
    }
}
