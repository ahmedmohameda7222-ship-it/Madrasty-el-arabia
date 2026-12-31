package de.madrasty.app.finance

import android.net.Uri
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolInputShape
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.collect
import org.json.JSONArray
import java.time.Instant
import java.util.UUID

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.academics.string
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.isolate
import org.json.JSONObject

internal class NativeStopBrowse(initialStatus:String="") {
    var visited=false
    var ready=false
    var state by mutableStateOf(initialStatus)
    var depth=0
    var offset=0
    var rowId:String?=null
}

@Composable
internal fun StopQueue(model: IdentityViewModel,id:String?,student:String?,staff:Boolean,open:(String)->Unit,close:()->Unit,
    browse:NativeStopBrowse=remember(model.session?.actor,student,staff){NativeStopBrowse()},
    registerStopRequestExit:(StopRequestExternalExit?)->Unit={}){
    val actor=model.session?.actor
    var refresh by remember(actor,id) { mutableIntStateOf(0) }
    var notice by remember(actor,id) { mutableStateOf<Int?>(null) }
    var decisionBusy by remember(actor,id) { mutableStateOf(false) }
    var decisionExit by remember(actor,id){mutableStateOf<(() -> Unit)?>(null)}
    val stopReceiptFocus=remember(actor,id){FocusRequester()}
    var directChildRequest by remember(actor,id,student,staff){mutableStateOf(id==null&&!staff&&student!=null&&!browse.visited)}
    var requestOpen by remember(actor,id,student,staff){mutableStateOf(directChildRequest)}
    var requestBusy by remember(actor,id,student){mutableStateOf(false)}
    var requestExit by remember(actor,id,student){mutableStateOf<StopRequestLocalExit?>(null)}
    var restoreOpener by remember(actor,id,student){mutableStateOf(false)}
    val rowScroll=remember(actor,id,student){ScrollState(0)}
    val opener=remember(actor,id,student){FocusRequester()}
    val rowsHeading=remember(actor,id,student){FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val requestVisible=id==null&&requestOpen
    if(requestVisible)ActiveTask()
    LaunchedEffect(requestVisible){if(requestVisible){browse.visited=true;browse.ready=false}}
    fun closeRequest(){
        requestOpen=false;browse.visited=true
        if(directChildRequest)close() else restoreOpener=true
    }
    fun showHistory(){
        requestOpen=false;browse.visited=true;restoreOpener=true
        directChildRequest=false
    }
    fun back(){
        if(requestBusy||decisionBusy)return
        if(requestVisible)requestExit?.invoke(::closeRequest)?:closeRequest()
        else if(id!=null)decisionExit?.invoke()?:close()
        else close()
    }
    LaunchedEffect(requestVisible,restoreOpener,windowFocused){
        if(!requestVisible&&restoreOpener&&windowFocused){withFrameNanos{};if(opener.requestFocus())restoreOpener=false}
    }
    LaunchedEffect(notice,windowFocused){
        if(notice!=null&&windowFocused){withFrameNanos{};stopReceiptFocus.requestFocus()}
    }
    FinancePage(if(requestVisible)R.string.stop_new_request else if(staff)R.string.stop_staff_queue else R.string.stop_title,::back,
        contentScroll=rowScroll.takeIf{id==null&&!requestOpen},backEnabled=!requestBusy&&!decisionBusy,
        headingModifier=if(id==null&&!requestOpen)Modifier.focusRequester(rowsHeading).focusable()else Modifier){
        if(id==null){
            if(requestVisible&&!staff){
                // History belongs to the routed child, even if an unfinished
                // request selected a sibling. Use the same dirty/busy exit owner.
                if(student!=null)SchoolButton(stringResource(R.string.stop_view_requests),{
                    if(!requestBusy)requestExit?.invoke(::showHistory)?:showHistory()
                },enabled=!requestBusy,variant=SchoolButtonVariant.Secondary)
                StopRequest(model,student,open,updated={refresh++},close=::closeRequest,
                    registerExit={requestExit=it},reportBusy={requestBusy=it},registerExternalExit=registerStopRequestExit)
            }else{
                if(!staff)SchoolButton(stringResource(R.string.stop_new_request),{requestOpen=true},modifier=Modifier.focusRequester(opener),
                    variant=SchoolButtonVariant.Primary)
                StopFinanceRows(model,"/enrollment-stops?limit=25",student,refresh+model.attendanceNetworkRevision,
                    browse,rowScroll,rowsHeading,stopStates,open,close,title={pupilFinanceLabel(it)}){row->
                    val start=stringResource(R.string.stop_start)+" "+isolate(row.getString("startMonth"))
                    val end=row.string("endMonthExclusive")?.let{stringResource(R.string.stop_end)+" "+isolate(it)}?:stringResource(R.string.stop_indefinite)
                    start+" · "+end
                }
            }
        }else{
            val version=refresh+model.attendanceNetworkRevision
            val (detailLoadedVersion,detail)=NativeStopDetailRead(model,id,version)
            if(detail !is AsyncState.Forbidden)notice?.let{
                Text(stringResource(it),Modifier.focusRequester(stopReceiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
            }
            val detailReady=detailLoadedVersion==version&&detail is AsyncState.Ready
            AsyncSurface(detail,SkeletonShape.Detail){item->
                Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
                    Column(Modifier.widthIn(max=760.dp).fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp)){
                        StopDetail(item)
                        key(actor,id){
                            NativeStopDecision(model,item,detailReady,onRefresh={refresh++},
                                updated={message->notice=message;refresh++},reportBusy={decisionBusy=it},registerExit={decisionExit=it},
                                registerDecisionExternalExit=registerStopRequestExit)
                        }
                    }
                }
            }
        }
    }
}

private suspend fun IdentityViewModel.stopPage(path:String):WirePage<List<JSONObject>> =
    decodeData(schoolRequest(path)){
        val array=it as JSONArray
        List(array.length(),array::getJSONObject)
    }

@Composable
internal fun StopFinanceRows(model:IdentityViewModel,endpoint:String,student:String?,version:Int,browse:NativeStopBrowse,
    scroll:ScrollState,heading:FocusRequester,states:Map<String,Int>,open:(String)->Unit,close:()->Unit,
    title:@Composable (JSONObject)->String,details:@Composable (JSONObject)->String){
    val actor=model.session?.actor
    val selected=browse.state
    val filter=(student?.let{"&studentId=${Uri.encode(it)}"}.orEmpty())+(selected.takeIf{it.isNotEmpty()}?.let{"&status=${Uri.encode(it)}"}.orEmpty())
    val path=endpoint+filter
    val activeQuery by rememberUpdatedState(path)
    val activeVersion by rememberUpdatedState(version)
    var state by remember(actor,path){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading())}
    var confirmedAt by remember(actor,path){mutableStateOf<String?>(null)}
    var retry by remember(actor,path){mutableIntStateOf(0)}
    var paging by remember(actor,path){mutableStateOf(false)}
    var moreError by remember(actor,path){mutableStateOf(false)}
    var restoreOffset by remember(actor,path){mutableStateOf(browse.offset.takeIf{it>0})}
    val scope=rememberCoroutineScope()
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val reload={retry++;Unit}
    fun select(next:String){
        if(next==browse.state)return
        browse.state=next;browse.depth=0;browse.offset=0;browse.rowId=null;browse.ready=false
        scope.launch{scroll.scrollTo(0)}
    }
    LaunchedEffect(actor,path,version,retry){
        val prior=(state as? AsyncState.WithContent)?.content
        val at=confirmedAt
        browse.ready=false
        if(actor==null){state=AsyncState.Forbidden(close);return@LaunchedEffect}
        if(prior!=null)state=AsyncState.Refreshing(prior,at)
        moreError=false
        try{
            var page=model.stopPage(path)
            while(page.data.size<browse.depth&&page.nextCursor!=null){
                val cursor=page.nextCursor!!
                val next=model.stopPage("$path&cursor=${Uri.encode(cursor)}")
                check(next.nextCursor!=cursor)
                page=WirePage(page.data+next.data,next.nextCursor)
            }
            if(model.session?.actor!=actor||activeQuery!=path||activeVersion!=version)return@LaunchedEffect
            confirmedAt=Instant.now().toString();state=AsyncState.Ready(page);browse.depth=page.data.size;browse.ready=true;browse.visited=true
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor||activeQuery!=path||activeVersion!=version)return@LaunchedEffect
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{
                    browse.depth=0;browse.offset=0;browse.rowId=null;confirmedAt=null
                    AsyncState.Forbidden(close)
                }
                prior!=null&&at!=null->AsyncState.Stale(prior,at,reload)
                !model.hasValidatedNetwork()->AsyncState.Offline(reload)
                else->AsyncState.Error(reload)
            }
        }
    }
    if(state !is AsyncState.Forbidden)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        FilterChip(selected.isEmpty(),{select("")},label={Text(stringResource(R.string.fee_all_states))})
        for((status,label) in states)FilterChip(selected==status,{select(status)},label={Text(stringResource(label))})
    }
    val ready=state is AsyncState.Ready
    LaunchedEffect(scroll,ready,restoreOffset){
        if(ready){
            restoreOffset?.let{offset->withFrameNanos{};scroll.scrollTo(offset);restoreOffset=null}
            snapshotFlow{scroll.value}.collect{browse.offset=it}
        }
    }
    AsyncSurface(state,SkeletonShape.Queue){page->
        val requested=browse.rowId
        LaunchedEffect(requested,ready,windowFocused,page){
            if(requested!=null&&ready&&windowFocused&&page.data.none{it.optString("id")==requested}){
                withFrameNanos{};if(heading.requestFocus())browse.rowId=null
            }
        }
        if(page.data.isEmpty()){
            Text(stringResource(if(selected.isEmpty()&&student==null)R.string.empty else R.string.filtered_empty))
            if(selected.isNotEmpty())TextButton(onClick={select("")}){Text(stringResource(R.string.fee_all_states))}
        }else PolishGroup {
            page.data.forEachIndexed{index,row->
                val rowId=row.getString("id")
                key(rowId){
                    val returnFocus=remember{FocusRequester()}
                    LaunchedEffect(browse.rowId,windowFocused,ready){
                        if(browse.rowId==rowId&&windowFocused&&ready){
                            withFrameNanos{};if(returnFocus.requestFocus())browse.rowId=null
                        }
                    }
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    val label=states.getValue(row.getString("state"))
                    PolishRow(title=title(row),subtitle=stringResource(label)+" · "+details(row),
                        modifier=Modifier.focusRequester(returnFocus),enabled=ready,
                        trailing={Icon(painterResource(R.drawable.ic_chevron_end),null,Modifier.size(16.dp))},
                        onClick={browse.offset=scroll.value;browse.rowId=rowId;open(rowId)})
                }
            }
        }
        page.nextCursor?.let{cursor->
            SchoolButton(stringResource(R.string.staff_more),modifier=Modifier.fillMaxWidth(),enabled=ready,busy=paging,reserveBusy=true,onClick={
                val before=state
                if(!paging&&before is AsyncState.Ready){
                    paging=true;moreError=false
                    scope.launch{
                        try{
                            val next=model.stopPage("$path&cursor=${Uri.encode(cursor)}")
                            check(next.nextCursor!=cursor)
                            if(model.session?.actor==actor&&state===before&&activeQuery==path&&activeVersion==version){
                                val merged=WirePage(page.data+next.data,next.nextCursor)
                                state=AsyncState.Ready(merged);browse.depth=merged.data.size
                            }
                        }catch(cancelled:CancellationException){throw cancelled}
                        catch(error:Exception){
                            if(model.session?.actor==actor&&state===before&&activeQuery==path&&activeVersion==version){
                                if(error is HttpFailure&&error.status in listOf(401,403,404)){
                                    state=AsyncState.Forbidden(close);browse.ready=false;browse.depth=0;browse.offset=0;browse.rowId=null
                                }else moreError=true
                            }
                        }finally{paging=false}
                    }
                }
            })
        }
        if(moreError)Text(stringResource(if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline))
    }
}

@Composable
internal fun NativeStopDetailRead(model:IdentityViewModel,id:String,version:Int,endpoint:String="/enrollment-stops"):Pair<Int?,AsyncState<JSONObject>> {
    val actor=model.session?.actor
    var state by remember(actor,id){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    var readVersion by remember(actor,id){mutableStateOf<Int?>(null)}
    var confirmedAt by remember(actor,id){mutableStateOf<String?>(null)}
    var retry by remember(actor,id){mutableIntStateOf(0)}
    val reload={retry++;Unit}
    LaunchedEffect(actor,id,version,retry){
        val previous=(state as? AsyncState.WithContent)?.content
        val at=confirmedAt
        if(actor==null){state=AsyncState.Forbidden();readVersion=null;confirmedAt=null;return@LaunchedEffect}
        if(previous!=null)state=AsyncState.Refreshing(previous,at)
        try{
            val item=model.financeObject("$endpoint/${Uri.encode(id)}")
            if(model.session?.actor!=actor)return@LaunchedEffect
            if(item.optString("id")!=id)throw HttpFailure(404,null)
            readVersion=version;confirmedAt=Instant.now().toString();state=AsyncState.Ready(item)
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor)return@LaunchedEffect
            readVersion=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{confirmedAt=null;AsyncState.Forbidden()}
                previous!=null&&at!=null->AsyncState.Stale(previous,at,reload)
                !model.hasValidatedNetwork()->AsyncState.Offline(reload)
                else->AsyncState.Error(reload)
            }
        }
    }
    return readVersion to state
}

@Composable
private fun StopDetail(item:JSONObject){
    FinanceDocumentGroup {
        Text(pupilFinanceLabel(item),style=MaterialTheme.typography.titleLarge,modifier=Modifier.semantics{heading()})
        Text(stringResource(stopStates.getValue(item.getString("state"))),style=MaterialTheme.typography.labelLarge)
        StopMonths(item.getString("lastAttendanceMonth"),item.getString("startMonth"),item.string("endMonthExclusive"))
        Text(stringResource(R.string.stop_reason)+" · "+isolate(item.getString("reason")),style=MaterialTheme.typography.bodyLarge)
        item.string("note")?.let{Text(stringResource(R.string.stop_note)+" · "+isolate(it),style=MaterialTheme.typography.bodyLarge)}
        ConfirmedAt(item.string("resolvedAt")?:item.getString("createdAt"))
    }
}

private data class StopDecisionSelection(val operation:String,val revision:Int)
private data class DeferredStopDecisionExit(val proceed:()->Unit,val cancel:()->Unit)
private fun canChoose(item:JSONObject,operation:String):Boolean=when(operation){
    "withdraw"->item.getBoolean("canWithdraw")
    "approve","reject"->item.getBoolean("canDecide")
    else->false
}

@Composable
private fun NativeStopDecision(model:IdentityViewModel,item:JSONObject,detailReady:Boolean,onRefresh:()->Unit,updated:(Int)->Unit,
    reportBusy:(Boolean)->Unit,registerExit:((()->Unit)?)->Unit,registerDecisionExternalExit:(StopRequestExternalExit?)->Unit){
    val actor=model.session?.actor
    val id=item.getString("id")
    val attempts=remember(actor,id){mutableMapOf<String,Pair<String,String>>()}
    var selection by remember(actor,id){mutableStateOf<StopDecisionSelection?>(null)}
    var note by remember(actor,id){mutableStateOf("")}
    var issue by remember(actor,id){mutableStateOf<Int?>(null)}
    var noteIssue by remember(actor,id){mutableStateOf(false)}
    var pending by remember(actor,id){mutableStateOf(false)}
    var conflict by remember(actor,id){mutableStateOf(false)}
    var denied by remember(actor,id){mutableStateOf(false)}
    var confirmDecisionDiscard by remember(actor,id){mutableStateOf(false)}
    var external by remember(actor,id){mutableStateOf<DeferredStopDecisionExit?>(null)}
    var origin by remember(actor,id){mutableStateOf<String?>(null)}
    var restoreOrigin by remember(actor,id){mutableStateOf(false)}
    var restoreDecisionInput by remember(actor,id){mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    val decisionControlFocus=remember{FocusRequester()}
    val withdrawFocus=remember{FocusRequester()}
    val approveFocus=remember{FocusRequester()}
    val rejectFocus=remember{FocusRequester()}
    val decisionHeading=remember{FocusRequester()}
    val decisionIssue=remember{FocusRequester()}
    val noteFocus=remember{FocusRequester()}
    val decisionKeepFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val selected=selection
    val revisionConflict=selected!=null&&selected.revision!=item.getInt("revision")
    val canStart=detailReady&&!denied
    val canSubmit=selected!=null&&canStart&&!revisionConflict&&!conflict&&canChoose(item,selected.operation)
    val problem=if(conflict||revisionConflict)R.string.stop_stale else issue
    fun dismissSelection(restore:Boolean){selection=null;note="";issue=null;noteIssue=false;conflict=false;restoreOrigin=restore}
    val externalHandler=rememberUpdatedState<StopRequestExternalExit>({proceed,cancel->
        if(pending)cancel()
        else if(note.isNotBlank()){
            external?.cancel?.invoke();external=DeferredStopDecisionExit(proceed,cancel);confirmDecisionDiscard=true
        }else{dismissSelection(false);proceed()}
    })
    if(selected!=null){
        ActiveTask()
        DisposableEffect(actor,id){
            registerExit{externalHandler.value({restoreOrigin=true},{})}
            registerDecisionExternalExit{proceed,cancel->externalHandler.value(proceed,cancel)}
            onDispose{
                external?.cancel?.invoke();registerExit(null);registerDecisionExternalExit(null)
            }
        }
    }
    DisposableEffect(pending){
        reportBusy(pending)
        onDispose{reportBusy(false)}
    }
    LaunchedEffect(selection,windowFocused){
        if(selection!=null&&windowFocused){withFrameNanos{};decisionHeading.requestFocus()}
    }
    LaunchedEffect(selection,restoreOrigin,windowFocused,detailReady){
        if(selection==null&&restoreOrigin&&windowFocused&&detailReady){
            withFrameNanos{}
            val opener=when(origin){
                "withdraw"->withdrawFocus.takeIf{item.getBoolean("canWithdraw")}
                "approve"->approveFocus.takeIf{item.getBoolean("canDecide")}
                "reject"->rejectFocus.takeIf{item.getBoolean("canDecide")}
                else->null
            }
            if(opener?.requestFocus()==true||decisionControlFocus.requestFocus())restoreOrigin=false
        }
    }
    LaunchedEffect(restoreDecisionInput,windowFocused){
        if(restoreDecisionInput&&windowFocused&&selection!=null){
            withFrameNanos{}
            val focus=if(selected?.operation!="withdraw"&&canSubmit)noteFocus else decisionHeading
            if(focus.requestFocus())restoreDecisionInput=false
        }
    }
    LaunchedEffect(problem,noteIssue,windowFocused){
        if(problem!=null&&windowFocused){
            withFrameNanos{}
            if(noteIssue&&canSubmit)noteFocus.requestFocus()else decisionIssue.requestFocus()
        }
    }
    fun begin(operation:String){
        if(!pending&&canStart&&canChoose(item,operation)){
            origin=operation;selection=StopDecisionSelection(operation,item.getInt("revision"))
            note="";issue=null;conflict=false;noteIssue=false
        }
    }
    if(problem!=null)Text(stringResource(problem),Modifier.focusRequester(decisionIssue).focusable().semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    if(selected==null){
        if(item.getBoolean("canWithdraw")||item.getBoolean("canDecide"))Column(
            Modifier.focusRequester(decisionControlFocus).focusable().fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp)){
            if(item.getBoolean("canWithdraw"))SchoolButton(stringResource(R.string.stop_withdraw),{begin("withdraw")},
                modifier=Modifier.focusRequester(withdrawFocus),enabled=canStart)
            if(item.getBoolean("canDecide")){
                SchoolButton(stringResource(R.string.stop_approve),{begin("approve")},modifier=Modifier.focusRequester(approveFocus),
                    variant=SchoolButtonVariant.Primary,enabled=canStart)
                SchoolButton(stringResource(R.string.stop_reject),{begin("reject")},modifier=Modifier.focusRequester(rejectFocus),enabled=canStart)
            }
        }else Text(stringResource(R.string.read_only),Modifier.focusRequester(decisionControlFocus).focusable())
        return
    }
    val operation=selected.operation
    val withdraw=operation=="withdraw"
    val headingRes=when(operation){"withdraw"->R.string.stop_withdraw;"approve"->R.string.stop_approve;else->R.string.stop_reject}
    fun confirm(){
        if(!canSubmit||pending||actor==null||selected.revision!=item.getInt("revision")||!canChoose(item,selected.operation))return
        val path="/enrollment-stops/${item.getString("id")}"
        val commandPath=if(withdraw)path else path+"/decision"
        val method=if(withdraw)"PATCH" else "POST"
        val payload=JSONObject().put("revision",selected.revision)
        if(withdraw)payload.put("action","withdraw")
        else{
            payload.put("decision",operation)
            if(note.isNotBlank())payload.put("note",note.trim())
        }
        val attemptId="$method:$commandPath"
        val wire=payload.toString()
        val idempotency=attempts[attemptId]?.takeIf{it.first==wire}?.second?:UUID.randomUUID().toString()
        attempts[attemptId]=wire to idempotency
        val expected=when(operation){"withdraw"->"withdrawn";"approve"->"approved";else->"rejected"}
        pending=true;issue=null;noteIssue=false
        scope.launch{
            try{
                val result=model.schoolCommand(attempts,commandPath,method,payload)
                if(model.session?.actor!=actor)return@launch
                if(result.optString("id")!=item.getString("id")||result.optString("studentId")!=item.getString("studentId")
                    ||result.optString("state")!=expected||result.optInt("revision")<=selected.revision){
                    attempts[attemptId]=wire to idempotency
                    throw IllegalStateException("Invalid stop decision receipt")
                }
                dismissSelection(false);updated(stopStates.getValue(expected))
            }catch(cancelled:CancellationException){throw cancelled}
            catch(error:HttpFailure){
                if(model.session?.actor!=actor)return@launch
                if(error.status==409){conflict=true;onRefresh()}
                else{
                    denied=error.status in listOf(401,403,404)
                    noteIssue=!withdraw&&error.fields.containsKey("note")
                    issue=if(denied)R.string.forbidden else R.string.generic_error
                    if(denied)onRefresh()
                }
            }catch(_:Exception){
                if(model.session?.actor==actor)issue=if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline
            }finally{pending=false}
        }
    }
    Column(Modifier.widthIn(max=640.dp).fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Text(stringResource(headingRes),Modifier.focusRequester(decisionHeading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
        if(!withdraw)OutlinedTextField(note,{note=it.take(800);noteIssue=false;issue=null},Modifier.focusRequester(noteFocus).fillMaxWidth(),
            label={Text(stringResource(R.string.stop_note))},enabled=!pending&&canSubmit,isError=noteIssue,minLines=3,maxLines=5,shape=SchoolInputShape())
        SchoolButton(stringResource(R.string.receipt_confirm),::confirm,modifier=Modifier.fillMaxWidth(),
            variant=if(operation=="approve")SchoolButtonVariant.Primary else SchoolButtonVariant.Destructive,
            enabled=canSubmit,busy=pending,reserveBusy=true)
        TextButton(onClick={externalHandler.value({restoreOrigin=true},{})},enabled=!pending){Text(stringResource(R.string.fee_edit))}
    }
    if(confirmDecisionDiscard){
        fun keep(){
            confirmDecisionDiscard=false
            val exit=external;external=null;exit?.cancel?.invoke()
            restoreDecisionInput=true
        }
        AlertDialog(onDismissRequest=::keep,title={Text(stringResource(R.string.publish_unsaved_changes))},
            dismissButton={
                val modalFocused=LocalWindowInfo.current.isWindowFocused
                LaunchedEffect(modalFocused){if(modalFocused){withFrameNanos{};decisionKeepFocus.requestFocus()}}
                TextButton(onClick=::keep,modifier=Modifier.focusRequester(decisionKeepFocus)){Text(stringResource(R.string.publish_keep_editing))}
            },
            confirmButton={SchoolButton(stringResource(R.string.publish_discard_changes),{
                val exit=external;external=null;confirmDecisionDiscard=false;dismissSelection(true);exit?.proceed?.invoke()
            },variant=SchoolButtonVariant.Destructive)})
    }
}

internal val stopStates = mapOf("pending" to R.string.stop_pending, "withdrawn" to R.string.stop_withdrawn,
    "approved" to R.string.stop_approved, "rejected" to R.string.stop_rejected)
