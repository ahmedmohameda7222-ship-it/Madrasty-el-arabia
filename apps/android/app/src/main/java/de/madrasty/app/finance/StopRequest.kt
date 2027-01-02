package de.madrasty.app.finance

import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.Instant
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.UUID

internal typealias StopRequestLocalExit=(leave:()->Unit)->Unit
internal typealias StopRequestExternalExit=(proceed:()->Unit,cancel:()->Unit)->Unit
private data class PendingStopRequestExit(val leave:()->Unit,val proceed:()->Unit,val cancel:()->Unit)

@Composable
internal fun StopRequest(model:IdentityViewModel,student:String?,open:(String)->Unit,updated:()->Unit,close:()->Unit,
    registerExit:(StopRequestLocalExit?)->Unit,reportBusy:(Boolean)->Unit,registerExternalExit:(StopRequestExternalExit?)->Unit){
    val actor=model.session?.actor
    val version=model.attendanceNetworkRevision
    var loadedVersion by remember(actor){mutableStateOf<Int?>(null)}
    var confirmedAt by remember(actor){mutableStateOf<String?>(null)}
    var retry by remember(actor){mutableIntStateOf(0)}
    var state by remember(actor){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    val again={retry++;Unit}
    LaunchedEffect(actor,version,retry){
        val previous=(state as? AsyncState.WithContent)?.content
        val at=confirmedAt
        if(actor==null){state=AsyncState.Forbidden();return@LaunchedEffect}
        if(previous!=null)state=AsyncState.Refreshing(previous,at)
        try{
            val response=model.financeObject("/enrollment-stops/options")
            if(model.session?.actor!=actor)return@LaunchedEffect
            loadedVersion=version;confirmedAt=Instant.now().toString();state=AsyncState.Ready(response)
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor)return@LaunchedEffect
            loadedVersion=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{confirmedAt=null;AsyncState.Forbidden()}
                previous!=null&&at!=null->AsyncState.Stale(previous,at,again)
                !model.hasValidatedNetwork()->AsyncState.Offline(again)
                else->AsyncState.Error(again)
            }
        }
    }
    val optionsCurrent=state is AsyncState.Ready&&loadedVersion==version
    AsyncSurface(state,SkeletonShape.Records){options->
        RequestForm(model,student,options.getString("schoolMonth"),optionsCurrent,version,open,updated,close,registerExit,reportBusy,registerExternalExit)
    }
}

@Composable
private fun RequestForm(model:IdentityViewModel,initial:String?,todayMonth:String,optionsCurrent:Boolean,version:Int,open:(String)->Unit,
    updated:()->Unit,close:()->Unit,registerExit:(StopRequestLocalExit?)->Unit,reportBusy:(Boolean)->Unit,
    registerExternalExit:(StopRequestExternalExit?)->Unit){
    val actor=model.session?.actor
    val scope=rememberCoroutineScope()
    var baseline by remember(actor,initial){mutableStateOf(initial)}
    var student by remember(actor,initial){mutableStateOf(initial)}
    var saved by remember(actor,initial){mutableStateOf<JSONObject?>(null)}
    var busy by remember(actor,initial){mutableStateOf(false)}
    var issue by remember(actor,initial){mutableStateOf<Int?>(null)}
    var denied by remember(actor,initial){mutableStateOf(false)}
    var confirmDiscard by remember(actor,initial){mutableStateOf(false)}
    var externalExit by remember(actor,initial){mutableStateOf<PendingStopRequestExit?>(null)}
    val attempts=remember(actor,initial){mutableMapOf<String,Pair<String,String>>()}
    val stopKeepFocus=remember(actor){FocusRequester()}
    val pickerFocus=remember(actor){FocusRequester()}
    val requestReceiptFocus=remember(actor){FocusRequester()}
    val issueFocus=remember(actor){FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    var restorePicker by remember(actor){mutableStateOf(false)}
    val exitHandler=rememberUpdatedState<(leave:()->Unit,proceed:()->Unit,cancel:()->Unit)->Unit>({leave,proceed,cancel->
        if(busy)cancel()
        else if(saved==null&&student!=baseline){
            externalExit?.cancel?.invoke()
            externalExit=PendingStopRequestExit(leave,proceed,cancel);confirmDiscard=true
        }else{leave();proceed()}
    })
    DisposableEffect(actor,initial){
        registerExit{leave->exitHandler.value(leave,{},{})}
        registerExternalExit{proceed,cancel->exitHandler.value(close,proceed,cancel)}
        onDispose{
            externalExit?.cancel?.invoke()
            registerExit(null);registerExternalExit(null)
        }
    }
    DisposableEffect(busy){
        reportBusy(busy)
        onDispose{reportBusy(false)}
    }
    LaunchedEffect(saved,issue,windowFocused){
        if(windowFocused&&(saved!=null||issue!=null)){
            withFrameNanos{}
            if(saved!=null)requestReceiptFocus.requestFocus()else issueFocus.requestFocus()
        }
    }
    LaunchedEffect(restorePicker,windowFocused){
        if(restorePicker&&windowFocused){withFrameNanos{};if(pickerFocus.requestFocus())restorePicker=false}
    }
    val receipt=saved
    if(receipt!=null){
        FinanceDocumentGroup {
            Text(stringResource(R.string.stop_notice_saved),Modifier.focusRequester(requestReceiptFocus).focusable()
                .semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.titleLarge)
            StopMonths(receipt.getString("lastAttendanceMonth"),receipt.getString("startMonth"),receipt.getString("endMonthExclusive"))
            TextButton(onClick={open(receipt.getString("id"))}){Text(stringResource(R.string.stop_open_request))}
            TextButton(onClick={saved=null;baseline=student;restorePicker=true}){Text(stringResource(R.string.stop_new_request))}
        }
        return
    }
    val begins=nextStopMonth(todayMonth)
    val ends=begins?.let(::nextStopMonth)
    val chosen=student
    val safelyEditable=optionsCurrent&&!busy&&!denied
    issue?.let{Text(stringResource(it),Modifier.focusRequester(issueFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
    Text(stringResource(R.string.stop_child),Modifier.focusRequester(pickerFocus).focusable(),style=MaterialTheme.typography.titleMedium)
    val pupils=key(actor,version){
        academicPages(model,"/me/children?limit=50",version,preservePagination=true){items->
            FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                for(child in items){
                    val id=child.getString("id")
                    FilterChip(id==chosen,onClick={student=id;issue=null},enabled=safelyEditable,label={
                        Text(isolate(child.getString("displayName"))+" · "+isolate(child.getString("studentNumber")))
                    })
                }
            }
        }
    }
    val confirmedChild=chosen!=null&&pupils?.any{it.optString("id")==chosen}==true
    if(begins!=null&&ends!=null)FinanceDocumentGroup{
        StopMonths(todayMonth,begins,ends)
        Text(stringResource(R.string.stop_next_month_only))
    }
    val enabled=safelyEditable&&confirmedChild&&begins!=null&&ends!=null
    SchoolButton(stringResource(R.string.stop_submit),modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary,
        enabled=enabled,busy=busy,reserveBusy=true,onClick={
            if(!enabled||busy||actor==null||!optionsCurrent||!confirmedChild)return@SchoolButton
            val proposal=JSONObject().put("studentId",chosen).put("lastAttendanceMonth", todayMonth)
                .put("duration", "one_month").put("reason","Teilnahmepause")
            val methodPath="POST:/enrollment-stops"
            val encoded=proposal.toString()
            val idempotency=attempts[methodPath]?.takeIf{it.first==encoded}?.second?:UUID.randomUUID().toString()
            attempts[methodPath]=encoded to idempotency
            busy=true;issue=null
            scope.launch{
                try{
                    val result=model.schoolCommand(attempts,"/enrollment-stops","POST",proposal)
                    if(model.session?.actor!=actor)return@launch
                    if(result.optString("studentId")!=chosen||result.optString("lastAttendanceMonth")!=todayMonth
                        ||result.optString("duration")!="one_month"||result.optString("startMonth")!=begins||result.optString("endMonthExclusive")!=ends
                        ||result.optString("state")!="approved"||result.optBoolean("canDecide",true)||result.optBoolean("canWithdraw",true)
                        ||runCatching{UUID.fromString(result.optString("id"))}.isFailure){
                        attempts[methodPath]=encoded to idempotency
                        throw IllegalStateException("Invalid stop request receipt")
                    }
                    baseline=chosen;saved=result;updated()
                }catch(cancelled:CancellationException){throw cancelled}
                catch(error:HttpFailure){
                    if(model.session?.actor!=actor)return@launch
                    denied=error.status in listOf(401,403,404)
                    issue=if(denied)R.string.forbidden else if(error.status==409)R.string.stop_stale else R.string.generic_error
                }catch(_:Exception){
                    if(model.session?.actor==actor)issue=if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline
                }finally{busy=false}
            }
        })
    if(confirmDiscard){
        // Resolve labels from the owning interface before opening the dialog window.
        val discardTitle=stringResource(R.string.publish_unsaved_changes)
        val keepLabel=stringResource(R.string.publish_keep_editing)
        val discardLabel=stringResource(R.string.publish_discard_changes)
        fun keep(){
            confirmDiscard=false
            val exit=externalExit;externalExit=null;exit?.cancel?.invoke();restorePicker=true
        }
        AlertDialog(onDismissRequest=::keep,title={Text(discardTitle)},
            dismissButton={
                val modalFocused=LocalWindowInfo.current.isWindowFocused
                LaunchedEffect(modalFocused){if(modalFocused){withFrameNanos{};stopKeepFocus.requestFocus()}}
                TextButton(onClick=::keep,modifier=Modifier.focusRequester(stopKeepFocus)){Text(keepLabel)}
            },
            confirmButton={
                SchoolButton(discardLabel,{
                    val exit=externalExit;externalExit=null;confirmDiscard=false;exit?.leave?.invoke();exit?.proceed?.invoke()
                },variant=SchoolButtonVariant.Destructive)
            })
    }
}

internal fun nextStopMonth(month: String): String? =
    if (validBillingMonth(month)) YearMonth.parse(month).plusMonths(1).takeIf { it.year <= 9999 }?.toString() else null

@Composable
internal fun stopMonthLabel(month:String):String {
    val locale=LocalConfiguration.current.locales[0]
    return runCatching { YearMonth.parse(month).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale)) }.getOrDefault(month)
}

@Composable
internal fun StopMonths(last: String, start: String, end: String?) {
    Text(stringResource(R.string.stop_last) + " · " + isolate(stopMonthLabel(last)))
    Text(stringResource(R.string.stop_start) + " · " + isolate(stopMonthLabel(start)))
    if (end == null) Text(stringResource(R.string.stop_indefinite))
    else Text(stringResource(R.string.stop_end) + " · " + isolate(stopMonthLabel(end)))
}
