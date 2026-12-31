package de.madrasty.app.attendance

import de.madrasty.app.school.studentReference
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.platform.LocalWindowInfo
import java.text.NumberFormat
import java.util.Locale
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.SkeletonShape
import java.time.Instant
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.window.DialogProperties
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolSearchField
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.ui.focus.onFocusChanged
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.ui.SchoolSubmit
import de.madrasty.app.school.classLabel
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishScopeSelector
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private val marks = mapOf(
    "" to R.string.attendance_unmarked,
    "present" to R.string.attendance_present,
    "late" to R.string.attendance_late,
    "absent_unexcused" to R.string.attendance_absent_unexcused,
    "absent_excused" to R.string.attendance_absent_excused,
)
private val conflictLabels = mapOf(
    "stale" to R.string.attendance_stale,"locked" to R.string.attendance_locked,
    "arrival_confirmed" to R.string.attendance_arrival,"outside_roster" to R.string.attendance_outside,
)

private data class Confirmation(val approval:Boolean,val sheetId:String,val rows:JSONArray,val approvalRevision:Int?=null)
private data class DailyScopeEdit(val dirty:Boolean=false,val busy:Boolean=false,val unsafe:Boolean=false,val recover:Boolean=false)
private data class DailyRead(val refresh:Int,val retry:Int,val network:Int)

private fun dailyCatalogMatches(value:JSONObject, day:String):Boolean {
    val date=value.optString("date")
    val rows=value.optJSONArray("classes")?:return false
    val ids=List(rows.length()){rows.optJSONObject(it)?.optString("id").orEmpty()}
    return timetableDate(date)&&(day.isEmpty()||day==date)&&ids.all{it.isNotBlank()}&&ids.toSet().size==ids.size
}

private fun dailyRosterMatches(value:JSONObject,classId:String,day:String):Boolean {
    val rows=value.optJSONArray("rows")?:return false
    val ids=List(rows.length()){rows.optJSONObject(it)?.optString("id").orEmpty()}
    return value.optJSONObject("classroom")?.optString("id")==classId&&value.optString("schoolDate")==day&&
        value.optString("state") in setOf("open","approved","unstarted")&&
        (value.optString("state")=="unstarted"||value.optString("id").isNotBlank())&&
        ids.all{it.isNotBlank()}&&ids.toSet().size==ids.size
}

private fun dailyReviewIsCurrent(review:Confirmation,sheet:JSONObject,rows:List<JSONObject>,drafts:Set<String>):Boolean {
    if(review.sheetId!=sheet.optString("id")||sheet.optString("state")!="open"||!sheet.optBoolean("teachingDay"))return false
    val expected=review.rows.tableRows()
    if(expected.map{it.getString("rowId")}.toSet().size!=expected.size)return false
    if(review.approval&&(!sheet.optBoolean("canApprove")||review.approvalRevision!=sheet.optInt("approvalRevision")||
            drafts.isNotEmpty()||expected.size!=rows.size))return false
    if(!review.approval&&(!sheet.optBoolean("canMark")||expected.isEmpty()))return false
    return expected.all{ old->
        val rowId=old.getString("rowId")
        val row=rows.firstOrNull{it.getString("id")==rowId}?:return@all false
        row.getInt("revision")==old.getInt("revision")&&if(review.approval)row.status()!=null
        else row.status()==null&&row.isNull("confirmedArrivalAt")&&rowId !in drafts
    }
}

@Composable
fun DailySheetScreen(model:IdentityViewModel,initialClass:String?=null,initialDate:String?=null,openOffline:()->Unit={},reselection:Int=0,onHistoryContext:(String?,String?)->Unit={_,_->},openHistory:(String?,String?)->Unit) {
    val actor=model.session?.actor ?: return
    if(actor.persona!=Persona.Teacher)return
    val language=if (LocalConfiguration.current.locales[0].language=="de") "de" else "ar"
    var chosen by remember(actor,initialClass) { mutableStateOf(initialClass.orEmpty()) }
    var manualClassSelection by remember(actor,initialClass) { mutableStateOf(initialClass!=null) }
    var day by remember(actor,initialDate) { mutableStateOf(initialDate?.takeIf(::timetableDate).orEmpty()) }
    var input by remember(actor,initialDate) { mutableStateOf(initialDate?.takeIf(::timetableDate).orEmpty()) }
    var edit by remember(actor,chosen,day) { mutableStateOf(DailyScopeEdit()) }
    var proposed by remember(actor,chosen,day) { mutableStateOf<(() -> Unit)?>(null) }
    var previouslyAuthorized by remember(actor,chosen,day) { mutableStateOf<String?>(null) }
    var refresh by remember(actor) { mutableStateOf(0) }
    var retry by remember(actor,day) { mutableStateOf(0) }
    var observedNetwork by remember(actor) { mutableStateOf(model.attendanceNetworkRevision) }
    var classes by remember(actor,day) { mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading()) }
    var confirmedAt by remember(actor,day) { mutableStateOf<String?>(null) }
    var catalogLease by remember(actor,day) { mutableStateOf<DailyRead?>(null) }
    val currentCatalog=DailyRead(refresh,retry,observedNetwork)
    val catalogReady=classes is AsyncState.Ready&&catalogLease==currentCatalog
    fun guardedRefresh(force:Boolean=false) {
        if(force || !edit.dirty && !edit.busy)refresh++
    }
    fun requestScope(action:()->Unit) {
        if(edit.busy)return
        if(edit.dirty)proposed=action else action()
    }
    val resume by rememberUpdatedState(newValue={guardedRefresh(!edit.busy&&edit.recover)})
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor) {
        val observer=LifecycleEventObserver { _,event -> if(event==Lifecycle.Event.ON_RESUME)resume() }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(model.attendanceNetworkRevision,edit.busy,edit.recover) {
        if(observedNetwork!=model.attendanceNetworkRevision&&!edit.busy&&(!edit.dirty||edit.recover))
            observedNetwork=model.attendanceNetworkRevision
    }
    LaunchedEffect(actor,day,currentCatalog) {
        val previous=(classes as? AsyncState.WithContent)?.content
        classes=if(previous!=null)AsyncState.Refreshing(previous,confirmedAt) else AsyncState.InitialLoading(SkeletonShape.Roster)
        val path="/attendance/classes" + if (day.isNotEmpty()) "?date=$day" else ""
        classes=when(val read=loadAccountSurface({retry++}) {model.timetableObject(path)}) {
            is AsyncState.Ready -> if(dailyCatalogMatches(read.content,day)){
                catalogLease=currentCatalog;confirmedAt=Instant.now().toString();read
            }else AsyncState.Forbidden()
            is AsyncState.Error -> if(previous!=null&&confirmedAt!=null)AsyncState.Stale(previous,confirmedAt.orEmpty()){retry++} else read
            else -> read
        }
    }
    val snapshot=(classes as? AsyncState.WithContent)?.content
    val known=snapshot?.getString("date")
    LaunchedEffect(catalogReady,chosen,manualClassSelection,edit.dirty,edit.busy,snapshot) {
        if(catalogReady&&chosen.isEmpty()&&!manualClassSelection&&!edit.dirty&&!edit.busy){
            snapshot?.getJSONArray("classes")?.tableRows()?.singleOrNull()?.let { chosen=it.getString("id") }
        }
    }
    val authorized=snapshot?.getJSONArray("classes")?.tableRows()?.any { it.getString("id")==chosen }==true
    SideEffect { if(catalogReady&&authorized&&known!=null)previouslyAuthorized=known }
    val denied=classes is AsyncState.Forbidden||catalogReady&&!authorized&&previouslyAuthorized==known
    // Keep only an already established exact scope mounted long enough to purge its revoked cache.
    val shownDay=if(authorized)known else previouslyAuthorized?.takeIf{denied}
    fun moveToHistory(classId:String?,rowId:String?,schoolDay:String?) {
        onHistoryContext(classId,schoolDay)
        openHistory(classId,rowId)
    }
    val viewportScroll=rememberScrollState()
    var handledReselection by remember { mutableStateOf(reselection) }
    LaunchedEffect(reselection) {
        if(handledReselection!=reselection) {
            handledReselection=reselection
            viewportScroll.scrollTo(0)
        }
    }
    val controls:@Composable ()->Unit={
        PolishDateField(R.string.attendance_date,input) { if(!edit.busy)input=it }
        Button(enabled=timetableDate(input)&&input!=day&&!edit.busy,onClick={
            val next=input;requestScope {day=next}
        }) { Text(stringResource(R.string.attendance_day_action)) }
        if(day.isNotEmpty())TextButton(enabled=!edit.busy,onClick={requestScope {day="";input=""}}) {
            Text(stringResource(R.string.timetable_current))
        }
        if(known!=null)Text(isolate(known))
        AsyncSurface(classes,SkeletonShape.Roster) { collection->
            val options=collection.getJSONArray("classes").tableRows()
            if(options.isEmpty())AsyncSurface<Nothing>(AsyncState.Empty()){}
            else {
                Text(stringResource(R.string.choose_class),Modifier.semantics { heading() })
                options.find{it.getString("id")==chosen}?.let {
                    Text(classLabel(it,language),style=MaterialTheme.typography.titleMedium)
                }
                if(catalogReady&&!edit.busy)PolishScopeSelector(options.map { ScopeOption(it.getString("id"),classLabel(it,language)) },chosen){
                    if(it!=chosen)requestScope {manualClassSelection=true;chosen=it}
                }
            }
        }
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
            TextButton(enabled=!edit.busy,onClick={requestScope(openOffline)}) {Text(stringResource(R.string.drafts_on_device))}
            TextButton(enabled=!edit.busy,onClick={requestScope {
                moveToHistory(chosen.takeIf{authorized&&catalogReady},null,known?.takeIf{catalogReady}?:day.takeIf(::timetableDate))
            }}) {Text(stringResource(R.string.history_title))}
        }
    }
    if(shownDay!=null&&chosen.isNotEmpty()) {
        key(actor,chosen,shownDay) {
            ActiveSheet(model,chosen,shownDay,language,refresh,observedNetwork,catalogReady&&authorized,denied,
                {row->requestScope{moveToHistory(chosen,row,shownDay)}},controls,viewportScroll,
                onEdit={edit=it},reload=::guardedRefresh)
        }
    } else {
        Column(Modifier.fillMaxSize().verticalScroll(viewportScroll),verticalArrangement=Arrangement.spacedBy(8.dp)) {controls()}
    }
    proposed?.let{action->
        AttendanceScopeDialog(edit.unsafe,{proposed=null},{proposed=null;action()})
    }
}


@Composable
private fun ActiveSheet(
    model: IdentityViewModel,
    classId: String,
    day: String,
    language: String,
    refresh: Int,
    network:Int,
    catalogReady:Boolean,
    catalogDenied:Boolean,
    openHistory: (String) -> Unit,
    viewportHeader: (@Composable () -> Unit)? = null,
    viewportScroll: ScrollState? = null,
    onEdit:(DailyScopeEdit)->Unit,
    reload:(Boolean)->Unit,
) {
    val path="/attendance/classes/$classId/days/$day"
    val attempts=remember { mutableMapOf<String,Pair<String,String>>() }
    val slot=teacherDraftSlot(classId,day)
    val local=remember(slot){AttendanceDraftController(model,slot)}
    val coroutine=rememberCoroutineScope()
    val drafts=local.drafts
    var rosterSearch by remember(path){mutableStateOf("")}
    var openRosterDetails by remember(path){mutableStateOf(setOf<String>())}
    var rosterFilter by remember(path){mutableStateOf("all")}
    LaunchedEffect(slot){local.load()}
    var conflicts by remember { mutableStateOf(emptyMap<String,String>()) }
    var feedback by remember { mutableStateOf<AttendanceFeedback?>(null) }
    var confirmation by remember { mutableStateOf<Confirmation?>(null) }
    var busy by remember { mutableStateOf(false) }
    var sheet by remember(path) { mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading()) }
    var patches by remember(path) { mutableStateOf(emptyMap<String,JSONObject>()) }
    var retry by remember(path) { mutableStateOf(0) }
    var confirmedAt by remember(path) { mutableStateOf<String?>(null) }
    var sheetLease by remember(path) { mutableStateOf<DailyRead?>(null) }
    val currentSheet=DailyRead(refresh,retry,network)
    val denied=catalogDenied||sheet is AsyncState.Forbidden
    val authoritative=catalogReady&&!denied&&sheet is AsyncState.Ready&&sheetLease==currentSheet
    // Loading the encrypted slot completes before its first confirmed roster
    // snapshot is installed. A visible enabled chip must never call edit() with
    // no cache (or a previous read lease's cache), where the controller returns.
    var baselineLease by remember(path){mutableStateOf<DailyRead?>(null)}
    val readySheet=(sheet as? AsyncState.Ready)?.content
    val draftScopeReady=authoritative&&local.ready&&baselineLease==currentSheet&&local.cached?.let{cached->
        readySheet!=null&&!readySheet.isNull("id")&&cached.optString("sheetId")==readySheet.optString("id")&&
            cached.optString("schoolDate")==day&&cached.optJSONObject("classroom")?.optString("id")==classId
    }==true
    val latestDraftScopeReady by rememberUpdatedState(draftScopeReady)
    val latestAuthority by rememberUpdatedState(authoritative)
    val latestEdit by rememberUpdatedState(onEdit)
    val heading=remember(path){FocusRequester()}
    val bulkOpener=remember(path){FocusRequester()}
    val approvalOpener=remember(path){FocusRequester()}
    var restoreReviewFocus by remember(path){mutableStateOf<Boolean?>(null)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val number=remember(language){NumberFormat.getIntegerInstance(Locale.forLanguageTag(language))}
    var saving by remember(path){mutableStateOf(false)}
    var reviewFocused by remember(path){mutableStateOf(false)}
    var bulkFocused by remember(path){mutableStateOf(false)}
    var approvalFocused by remember(path){mutableStateOf(false)}
    var offlinePending by remember(path){mutableStateOf(false)}
    var offlineFailed by remember(path){mutableStateOf(false)}
    val recovering=!denied&&local.cached!=null&&(local.cached?.optBoolean("sync")==true||!authoritative&&(sheet is AsyncState.Error||sheet is AsyncState.Stale))
    SideEffect { latestEdit(DailyScopeEdit(drafts.isNotEmpty(),busy||offlinePending,local.failed||offlineFailed,recovering)) }
    LaunchedEffect(restoreReviewFocus,windowFocused,denied) {
        val approval=restoreReviewFocus?:return@LaunchedEffect
        if(!windowFocused)return@LaunchedEffect
        withFrameNanos{}
        restoreReviewFocus=null
        val focus=if(approval)approvalOpener else bulkOpener
        if(!runCatching{focus.requestFocus()}.getOrDefault(false))runCatching{heading.requestFocus()}
    }
    fun closeReview(){
        if(reviewFocused)restoreReviewFocus=confirmation?.approval
        reviewFocused=false
        confirmation=null
    }
    fun patch(rows:List<JSONObject>){
        val known=(sheet as? AsyncState.WithContent)?.content?.getJSONArray("rows")?.tableRows()?.map{it.getString("id")}?.toSet()
        if(known==null||rows.any{it.getString("id") !in known}){reload(false);return}
        val updates=rows.filter{(patches[it.getString("id")]?.getInt("revision")?:0)<it.getInt("revision")}
        patches=patches+updates.associateBy{it.getString("id")}
    }
    val openSheet=(sheet as? AsyncState.WithContent)?.content?.takeIf{it.getString("state")=="open"&&!denied}
    val editTask=openSheet?.optBoolean("canMark")==true
    if(editTask||busy||confirmation!=null||drafts.isNotEmpty()){
        ActiveTask(preventBack=busy||drafts.isNotEmpty())
    }
    val opened=openSheet?.getString("id")
    WatchAttendance(model,path,opened,::patch,{reload(false)})
    LaunchedEffect(denied,local.ready) {
        if(denied&&local.ready){local.purge();patches=emptyMap();conflicts=emptyMap();closeReview()}
    }
    fun discard(id:String) { coroutine.launch{local.edit{it-id}};conflicts=conflicts-id }
    fun discardChoice(id:String){if(latestDraftScopeReady)discard(id)}
    fun select(row:JSONObject,status:String?) {
        if(!latestDraftScopeReady)return
        val id=row.getString("id")
        if (row.status()==status) discard(id)
        else {
            coroutine.launch{local.edit{it+(id to DraftChange(status,row.getInt("revision")))}}
            conflicts=conflicts-id
        }
    }
    suspend fun submit(save:Boolean=false,action:suspend ()->Unit) {
        if (busy||!latestAuthority) return
        busy=true;saving=save
        latestEdit(DailyScopeEdit(drafts.isNotEmpty(),true,local.failed))
        feedback=null
        try { action() }
        catch (error:CancellationException) { throw error }
        catch (error:HttpFailure) {
            if (error.status in listOf(401,403,404,409)) reload(true)
            feedback=AttendanceFeedback(when(error.code){
                "closed_day" -> R.string.attendance_closed
                "attendance_incomplete" -> R.string.attendance_incomplete
                "stale_revision","conflict" -> R.string.conflict
                else -> R.string.generic_error
            })
        }
        catch (_:Exception) { feedback=AttendanceFeedback(R.string.generic_error) }
        finally {closeReview();busy=false;saving=false;latestEdit(DailyScopeEdit(local.drafts.isNotEmpty(),false,local.failed,recovering))}
    }
    fun apply(response:JSONObject){
        conflicts=response.getJSONArray("conflicts").tableRows().associate{it.getString("rowId") to it.getString("reason")}
        val locked=response.getJSONArray("skippedLocked").length()
        feedback=when {
            conflicts.isNotEmpty()->AttendanceFeedback(R.string.attendance_conflicts)
            locked>0->AttendanceFeedback(R.string.attendance_skipped,locked)
            else->AttendanceFeedback(R.string.saved)
        }
        reload(true)
    }

    LaunchedEffect(path,currentSheet,local.ready,catalogDenied) {
        if(!local.ready||catalogDenied)return@LaunchedEffect
        val previous=(sheet as? AsyncState.WithContent)?.content
        sheet=if(previous!=null)AsyncState.Refreshing(previous,confirmedAt) else AsyncState.InitialLoading(SkeletonShape.Roster)
        val read=loadAccountSurface({retry++}) {model.timetableObject(path)}
        sheet=when(read){
            is AsyncState.Ready -> if(dailyRosterMatches(read.content,classId,day)){
                confirmedAt=Instant.now().toString();sheetLease=currentSheet;read
            }else AsyncState.Forbidden()
            is AsyncState.Error->if(previous!=null&&confirmedAt!=null)AsyncState.Stale(previous,confirmedAt.orEmpty()){retry++} else read
            else->read
        }
    }
    // Priming the unchanged scoped draft can follow a confirmed read, but only the
    // exact current lease authorizes a network replay or an explicit edit.
    LaunchedEffect(authoritative,sheetLease,local.ready){
        val read=(sheet as? AsyncState.Ready)?.content?:return@LaunchedEffect
        if(!authoritative||!local.ready||!dailyRosterMatches(read,classId,day))return@LaunchedEffect
        val lease=sheetLease?:return@LaunchedEffect
        baselineLease=null
        local.baseline(read)
        if(sheetLease!=lease||!latestAuthority)return@LaunchedEffect
        baselineLease=lease
        if(local.cached?.optBoolean("sync")==true){
            // Recompose the new authority before trying the original send owner.
            submit {
                val delivered=local.send(read,true)
                delivered.changes?.let(::apply)
                if(delivered.queued)feedback=AttendanceFeedback(R.string.offline_queued)
            }
        }
    }
    val saveAction:@Composable (JSONObject)->Unit={value->
        SchoolButton(stringResource(R.string.attendance_save),modifier=Modifier.fillMaxWidth(),
            variant=SchoolButtonVariant.Primary,busy=saving,reserveBusy=true,
            enabled=draftScopeReady&&!busy&&drafts.isNotEmpty(),onClick={coroutine.launch{
                if(!latestDraftScopeReady)return@launch
                submit(save=true) {
                    val delivered=local.send(value,false)
                    delivered.changes?.let(::apply)
                    if(delivered.queued)feedback=AttendanceFeedback(R.string.offline_queued)
                }
            }})
    }
    val sheetContent: @Composable () -> Unit = {
        val cached=local.cached
        if(denied){
            AsyncSurface<Nothing>(AsyncState.Forbidden(),SkeletonShape.Roster){}
        } else if((sheet is AsyncState.Error||sheet is AsyncState.Stale)&&cached!=null&&
            cached.optString("schoolDate")==day&&cached.optJSONObject("classroom")?.optString("id")==classId){
            AsyncSurface<Nothing>(AsyncState.Offline{if(!offlinePending&&!busy)reload(true)},SkeletonShape.OfflineRoster){}
            CachedAttendanceEditor(model,slot,cached,language,onStorageStatus={pending,failed->
                offlinePending=pending;offlineFailed=failed
                latestEdit(DailyScopeEdit(local.drafts.isNotEmpty(),pending,failed,true))
            }){local.updatedOffline(it)}
        } else AsyncSurface(sheet,SkeletonShape.Roster) { value ->
            val room=value.getJSONObject("classroom")
            HorizontalDivider()
            Text(classLabel(room,language),Modifier.focusRequester(heading).focusable().semantics { heading() },style=MaterialTheme.typography.titleLarge)
            Text(isolate(day))
            TextButton(enabled=!busy&&drafts.isEmpty(),onClick={reload(false)}) { Text(stringResource(R.string.attendance_refresh)) }
            val state=value.getString("state")
            val teaching=value.getBoolean("teachingDay")
            val canMark=value.getBoolean("canMark")
            val canApprove=value.getBoolean("canApprove")
            if (!teaching) {
                Text(stringResource(R.string.attendance_closed))
                if(!value.isNull("closedReason"))Text(isolate(value.getString("closedReason")))
            }
            if (state=="unstarted") {
                Text(stringResource(R.string.attendance_unstarted))
                if (canMark||canApprove) SchoolSubmit(authoritative&&!busy,R.string.attendance_open,success=null) {
                    submit {
                        model.schoolCommand(attempts,"$path/open","POST",JSONObject()) { receipt->
                            check(dailyRosterMatches(receipt,classId,day)&&receipt.optString("state") in setOf("open","approved"))
                        }
                        reload(true)
                    }
                }
            }
            if (state!="unstarted") {
                val id=value.getString("id")
                val editable=state=="open"&&teaching&&canMark
                Text(stringResource(if(state=="approved")R.string.attendance_approved else R.string.attendance_draft),style=MaterialTheme.typography.titleLarge)
                if(!editable&&drafts.isNotEmpty())Text(stringResource(R.string.offline_closed_drafts))
                if(local.failed)Text(stringResource(R.string.offline_storage_failed))
                if (state=="approved"&&!value.isNull("approvedAt")) Text(isolate(value.getString("approvedAt")))
                if (state=="open"&&teaching&&!canMark&&!canApprove) Text(stringResource(R.string.read_only))
                val rows=value.getJSONArray("rows").tableRows().map { row ->
                    patches[row.getString("id")]?.takeIf{it.getInt("revision")>row.getInt("revision")}?:row
                }
                val counts=rows.groupingBy{it.status().orEmpty()}.eachCount()
                val polished = model.session?.actor?.persona == Persona.Teacher
                if (polished) {
                    PolishGroup {
                        FlowRow(Modifier.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            marks.forEach { (status, label) ->
                                Text("${stringResource(label)} · ${number.format(counts[status] ?: 0)}", style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                } else marks.forEach { (status,label) -> Text("${stringResource(label)} · ${counts[status]?:0}") }
                val bulk=rows.filter { it.status()==null&&it.getString("id") !in drafts&&it.isNull("confirmedArrivalAt") }
                val missing=drafts.keys-rows.map{it.getString("id")}.toSet()
                val search=rosterSearch.trim()
                val visibleRows=rows.filter{row->
                    val rowId=row.getString("id")
                    val localDraft=drafts[rowId]
                    val status=if(localDraft==null)row.status() else localDraft.status
                    if(rowId in openRosterDetails||rowId in conflicts||localDraft!=null&&localDraft.revision!=row.getInt("revision"))true
                    else (search.isEmpty()||row.getString("displayName").contains(search,ignoreCase=true)||row.studentReference().contains(search,ignoreCase=true)||row.getString("studentNumber").contains(search,ignoreCase=true))&&
                        (rosterFilter=="all"||(rosterFilter=="unmarked"&&status==null)||(rosterFilter=="absent"&&status in setOf("absent_excused","absent_unexcused")))
                }
                SchoolSearchField(R.string.attendance_roster_search,rosterSearch,{rosterSearch=it.take(100)},enabled=!busy&&confirmation==null)
                FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    for((filter,label) in listOf("all" to R.string.attendance_all_rows,"unmarked" to R.string.attendance_unmarked,"absent" to R.string.attendance_absent_rows))
                        FilterChip(selected=rosterFilter==filter,onClick={rosterFilter=filter},enabled=!busy&&confirmation==null,label={Text(stringResource(label))})
                }
                Text(stringResource(R.string.attendance_shown_rows,number.format(visibleRows.size),number.format(rows.size)),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                if((rosterSearch.isNotBlank()||rosterFilter!="all")&&openRosterDetails.isNotEmpty())Text(stringResource(R.string.attendance_open_details_visible),style=MaterialTheme.typography.bodySmall)
                if(visibleRows.isEmpty())Text(stringResource(R.string.attendance_no_match))
                visibleRows.forEach { row ->
                    val rowId=row.getString("id")
                    key(rowId) {
                        val draft=drafts[rowId]
                        val reason=conflicts[rowId] ?: if (draft!=null&&draft.revision!=row.getInt("revision")) "stale" else null
                        val locked=row.getBoolean("locked")
                        val arrived=!row.isNull("confirmedArrivalAt")
                        HorizontalDivider()
                        BoxWithConstraints(Modifier.fillMaxWidth().testTag("attendance-row-layout-$rowId")) {
                            val wide=maxWidth>=560.dp&&LocalDensity.current.fontScale<1.4f
                            val identity: @Composable () -> Unit = {
                                if(wide) Column(verticalArrangement=Arrangement.spacedBy(4.dp)) {
                                    Text(isolate(row.getString("displayName")),style=MaterialTheme.typography.titleMedium)
                                    Text(isolate(row.studentReference()),style=MaterialTheme.typography.bodySmall)
                                } else Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically) {
                                    Text(isolate(row.getString("displayName")),Modifier.weight(1f),style=MaterialTheme.typography.titleMedium)
                                    Text(isolate(row.studentReference()),style=MaterialTheme.typography.bodySmall)
                                }
                            }
                            val markContent: @Composable () -> Unit = {
                                if(editable&&!locked&&!arrived){
                                    val selected=if(draft==null)row.status() else draft.status
                                    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                                        marks.forEach { (status,label) ->
                                            val requested=status.takeIf(String::isNotEmpty)
                                            FilterChip(selected==requested,enabled=draftScopeReady&&!busy,onClick={select(row,requested)},
                                                modifier=Modifier.heightIn(min=48.dp).testTag("attendance-mark-$rowId-$status"),label={Text(stringResource(label))})
                                        }
                                    }
                                }else Text(stringResource(marks.getValue(row.status().orEmpty())))
                            }
                            if(wide) Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(16.dp),verticalAlignment=Alignment.Top) {
                                Column(Modifier.weight(0.9f).testTag("attendance-row-identity-$rowId")) { identity() }
                                Column(Modifier.weight(1.1f).testTag("attendance-row-mark-$rowId")) { markContent() }
                            } else Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                                Column(Modifier.fillMaxWidth().testTag("attendance-row-identity-$rowId")) { identity() }
                                Column(Modifier.fillMaxWidth().testTag("attendance-row-mark-$rowId")) { markContent() }
                            }
                        }
                        if(state=="approved")TextButton(enabled=authoritative&&!busy,onClick={openHistory(rowId)}){Text(stringResource(R.string.history_detail))}
                        if(locked)Text(stringResource(R.string.attendance_locked))
                        if(arrived)Text(stringResource(R.string.attendance_arrival))
                        if(locked||editable)key(rowId) {
                            AttendanceRowDetails(model,rowId,id,editable&&!arrived,row.getInt("revision"),
                                scopeReady=authoritative,canOpen=locked||!arrived,inheritedBusy=busy,onDispatch={run->submit(action=run)},onOpenChange={open->
                                    openRosterDetails=if(open)openRosterDetails+rowId else openRosterDetails-rowId
                                    if(!open&&(rosterSearch.isNotBlank()||rosterFilter!="all"))coroutine.launch{withFrameNanos{};runCatching{heading.requestFocus()}}
                                }) { changed ->
                                discard(rowId)
                                patch(listOf(changed))
                                reload(true)
                            }
                        }
                        if(reason!=null){
                            Text(stringResource(conflictLabels.getValue(reason))+" · "+stringResource(marks.getValue(row.status().orEmpty())))
                            TextButton(enabled=draftScopeReady&&!busy,onClick={discardChoice(rowId)}) {Text(stringResource(R.string.attendance_use_server))}
                            if(draft!=null&&editable&&!locked&&!arrived)TextButton(enabled=draftScopeReady&&!busy,onClick={select(row,draft.status)}) {
                                Text(stringResource(R.string.attendance_reapply))
                            }
                        }
                    }
                }
                missing.forEach { rowId ->
                    Text(stringResource(R.string.attendance_outside))
                    TextButton(enabled=draftScopeReady&&!busy,onClick={discardChoice(rowId)}) {Text(stringResource(R.string.attendance_use_server))}
                }
                if((editable||canApprove)&&(rosterSearch.isNotBlank()||rosterFilter!="all"))Text(stringResource(R.string.attendance_filter_scope),style=MaterialTheme.typography.bodySmall)
                if(editable){
                    if (viewportHeader == null) saveAction(value)
                    TextButton(enabled=draftScopeReady&&!busy&&bulk.isNotEmpty(),modifier=Modifier.focusRequester(bulkOpener).onFocusChanged{bulkFocused=it.isFocused},onClick={if(latestDraftScopeReady){reviewFocused=bulkFocused;confirmation=Confirmation(false,id,reviewedRows(bulk))}}) {
                        Text(stringResource(R.string.attendance_mark_all))
                    }
                }
                if(canApprove){
                    TextButton(enabled=draftScopeReady&&!busy&&(counts[""]?:0)==0&&drafts.isEmpty(),modifier=Modifier.focusRequester(approvalOpener).onFocusChanged{approvalFocused=it.isFocused},onClick={
                        if(latestDraftScopeReady){reviewFocused=approvalFocused;confirmation=Confirmation(true,id,reviewedRows(rows),value.getInt("approvalRevision"))}
                    }) {Text(stringResource(R.string.attendance_approve))}
                }
                confirmation?.let { request ->
                    val reviewReady=draftScopeReady&&dailyReviewIsCurrent(request,value,rows,drafts.keys)
                    AttendanceConfirmationDialog(
                        approval=request.approval,
                        busy=busy,
                        affectedCount=request.rows.length(),
                        canConfirm=reviewReady,
                        onDismiss=::closeReview,
                        onConfirm={coroutine.launch {
                            val effective=rows.map{row->patches[row.getString("id")]?.takeIf{it.getInt("revision")>row.getInt("revision")}?:row}
                            if(!latestDraftScopeReady||!dailyReviewIsCurrent(request,value,effective,local.drafts.keys))return@launch
                            submit {
                                if(request.approval){
                                    val payload=JSONObject().put("approvalRevision",request.approvalRevision).put("expectedRows",request.rows)
                                    model.schoolCommand(attempts,"/attendance/sheets/$id/approve","POST",payload) { receipt->
                                        check(dailyRosterMatches(receipt,classId,day)&&receipt.optString("id")==id&&receipt.optString("state")=="approved")
                                    }
                                    feedback=AttendanceFeedback(R.string.attendance_approved)
                                    reload(true)
                                }else{
                                    val payload=JSONObject().put("rows",request.rows)
                                    apply(model.schoolCommand(attempts,"/attendance/sheets/$id/mark-present","POST",payload))
                                }
                            }
                        }},
                    )
                }
            }
        }
    }
    if (viewportHeader == null) {
        sheetContent()
        feedback?.let { AttendanceStatus(it) }
    } else {
        Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f).verticalScroll(viewportScroll ?: rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                viewportHeader()
                sheetContent()
            }
            val value = (sheet as? AsyncState.WithContent)?.content
            if (!denied&&value?.optString("state") == "open" && value.optBoolean("teachingDay") && value.optBoolean("canMark")) saveAction(value)
            feedback?.let { AttendanceStatus(it) }
        }
    }
}

@Composable
private fun AttendanceStatus(result: AttendanceFeedback) {
    Text(result.count?.let { stringResource(result.label, it) } ?: stringResource(result.label),
        Modifier.semantics { liveRegion = LiveRegionMode.Polite })
}

private data class AttendanceFeedback(val label:Int,val count:Int?=null)
private fun reviewedRows(rows:List<JSONObject>)=JSONArray(rows.map{
    JSONObject().put("rowId",it.getString("id")).put("revision",it.getInt("revision"))
})
private fun JSONObject.status()=if(isNull("status"))null else getString("status")


/** Resolve resources in the active interface locale before entering the dialog window. */
@Composable
internal fun AttendanceConfirmationDialog(
    approval:Boolean,
    busy:Boolean,
    onDismiss:()->Unit,
    onConfirm:()->Unit,
    canConfirm:Boolean=true,
    affectedCount:Int?=null,
){
    val label=stringResource(if(approval)R.string.attendance_confirm_approval else R.string.attendance_confirm_bulk)
    val cancel=stringResource(R.string.cancel)
    val conflictLabel=stringResource(R.string.conflict)
    val affectedLabel=if(affectedCount!=null)stringResource(R.string.attendance_affected_count,affectedCount)else null
    val scopeLabel=stringResource(R.string.attendance_filter_scope)
    AlertDialog(
        onDismissRequest={if(!busy)onDismiss()},
        properties=DialogProperties(dismissOnBackPress=!busy,dismissOnClickOutside=!busy),
        title={Text(label)},
        text=if(!canConfirm&&!busy) {{Text(conflictLabel)}} else if(affectedLabel!=null) {{Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(affectedLabel)
            Text(scopeLabel)
        }}} else null,
        confirmButton={SchoolButton(label,onClick=onConfirm,variant=SchoolButtonVariant.Primary,busy=busy,reserveBusy=true,enabled=canConfirm)},
        dismissButton={TextButton(enabled=!busy,onClick=onDismiss){Text(cancel)}},
    )
}


@Composable
private fun AttendanceScopeDialog(unsafe:Boolean,cancel:()->Unit,apply:()->Unit){
    AlertDialog(
        onDismissRequest=cancel,
        title={Text(stringResource(R.string.attendance_keep_draft_title))},
        text={Text(stringResource(if(unsafe)R.string.offline_storage_failed else R.string.attendance_keep_draft_text))},
        dismissButton={TextButton(onClick=cancel){Text(stringResource(R.string.publish_keep_editing))}},
        confirmButton={if(!unsafe)TextButton(onClick=apply){Text(stringResource(R.string.attendance_keep_draft_action))}},
    )
}
