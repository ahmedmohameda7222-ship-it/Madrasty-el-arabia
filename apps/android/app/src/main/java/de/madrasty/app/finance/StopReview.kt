package de.madrasty.app.finance

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SkeletonShape
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.util.UUID

import de.madrasty.app.ui.ActiveTask
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import de.madrasty.app.school.Field
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.isolate
import org.json.JSONArray
import org.json.JSONObject

@Composable
internal fun StopReview(model:IdentityViewModel,id:String?,open:(String)->Unit,invoice:(String)->Unit,
    receipt:(String)->Unit,close:()->Unit,browse:NativeStopBrowse=remember(model.session?.actor){NativeStopBrowse("open")},
    registerReviewExternalExit:(StopRequestExternalExit?)->Unit={}){
    val actor=model.session?.actor
    var refresh by remember(actor,id){mutableIntStateOf(0)}
    var message by remember(actor,id){mutableStateOf<Int?>(null)}
    var detailReviewBusy by remember(actor,id){mutableStateOf(false)}
    var detailReviewExit by remember(actor,id){mutableStateOf<(() -> Unit)?>(null)}
    val queueScroll=remember(actor,id){ScrollState(0)}
    val queueHeading=remember(actor,id){FocusRequester()}
    val postReceiptFocus=remember(actor,id){FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(message,windowFocused){
        if(message!=null&&windowFocused){withFrameNanos{};postReceiptFocus.requestFocus()}
    }
    fun back(){
        if(!detailReviewBusy)detailReviewExit?.invoke()?:close()
    }
    FinancePage(R.string.stop_review_title,::back,contentScroll=queueScroll.takeIf{id==null},
        headingModifier=if(id==null)Modifier.focusRequester(queueHeading).focusable()else Modifier,backEnabled=!detailReviewBusy){
        if(id==null)ReviewQueue(model,browse,queueScroll,queueHeading,open,close)
        else{
            val version=refresh+model.attendanceNetworkRevision
            val (detailLoadedVersion,read)=NativeStopDetailRead(model,id,version,"/finance/stop-reviews")
            val detailReady=read is AsyncState.Ready&&detailLoadedVersion==version
            if(read !is AsyncState.Forbidden)message?.let{
                Text(stringResource(it),Modifier.focusRequester(postReceiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
            }
            AsyncSurface(read,SkeletonShape.Detail){item->
                key(actor,id){ReviewDocument(model,item,detailReady,invoice,receipt,onRefresh={refresh++},
                    updated={label->message=label;refresh++},reportBusy={detailReviewBusy=it},registerExit={detailReviewExit=it},
                    registerReviewExternalExit=registerReviewExternalExit)}
            }
        }
    }
}

@Composable
private fun ReviewQueue(model:IdentityViewModel,browse:NativeStopBrowse,scroll:ScrollState,heading:FocusRequester,
    open:(String)->Unit,close:()->Unit){
    StopFinanceRows(model,"/finance/stop-reviews?limit=25",null,model.attendanceNetworkRevision,browse,scroll,heading,reviewStates,
        open,close,title={row->pupilFinanceLabel(row)+" · "+isolate(row.getString("invoiceNumber"))}){row->
        isolate(row.getString("period"))+" · "+stringResource(R.string.stop_original_paid)+" "+
            financeMoney(row.getLong("originalAllocatedMinor"),row.getString("currency"))
    }
}

private data class NativeReviewSelection(val revision:Int,val receiptId:String?=null)
private data class NativeReviewDeferredExit(val proceed:()->Unit,val cancel:()->Unit)

@Composable
private fun ReviewDocument(model:IdentityViewModel,review:JSONObject,detailReady:Boolean,invoice:(String)->Unit,receipt:(String)->Unit,
    onRefresh:()->Unit,updated:(Int)->Unit,reportBusy:(Boolean)->Unit,registerExit:((()->Unit)?)->Unit,
    registerReviewExternalExit:(StopRequestExternalExit?)->Unit){
    val actor=model.session?.actor
    val reviewId=review.getString("id")
    val currency=review.getString("currency")
    val funds=review.financeRows("funds")
    val evidence=review.financeRows("evidence")
    var task by remember(actor,reviewId){mutableStateOf<NativeReviewSelection?>(null)}
    var taskDirty by remember(actor,reviewId){mutableStateOf(false)}
    var busy by remember(actor,reviewId){mutableStateOf(false)}
    var issue by remember(actor,reviewId){mutableStateOf<Int?>(null)}
    var conflict by remember(actor,reviewId){mutableStateOf(false)}
    var denied by remember(actor,reviewId){mutableStateOf(false)}
    var confirmDiscard by remember(actor,reviewId){mutableStateOf(false)}
    var externalExit by remember(actor,reviewId){mutableStateOf<NativeReviewDeferredExit?>(null)}
    var returnToDocument by remember(actor,reviewId){mutableStateOf(false)}
    var returnToTask by remember(actor,reviewId){mutableStateOf(false)}
    val attempts=remember(actor,reviewId){mutableMapOf<String,Pair<String,String>>()}
    val documentHeading=remember{FocusRequester()}
    val taskHeading=remember{FocusRequester()}
    val taskKeepFocus=remember{FocusRequester()}
    val issueFocus=remember{FocusRequester()}
    val scope=rememberCoroutineScope()
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val selected=task
    val liveFund=selected?.receiptId?.let{id->funds.firstOrNull{it.getString("receiptId")==id}}
    val liveMaximum=liveFund?.let{fund->
        val active=fund.getLong("activeMinor")
        minOf(fund.getLong("unmatchedMinor"), fund.getLong("sourceMinor") - active - fund.getLong("refundedMinor")).coerceAtLeast(0)
    }?:0L
    val staleRevision=selected!=null&&selected.revision!=review.getInt("revision")
    val taskWriteAllowed=selected!=null&&detailReady&&review.getBoolean("canPost")&&!staleRevision&&!conflict&&!denied
        &&(selected.receiptId==null||liveMaximum>0)
    val taskProblem=if(conflict||staleRevision)R.string.stop_stale else issue
    fun closeTask(restore:Boolean){
        task=null;taskDirty=false;issue=null;conflict=false
        returnToDocument=restore
    }
    fun selectReviewTask(receiptId:String?=null){
        if(task==null&&!busy&&detailReady&&review.getBoolean("canPost")&&!denied){
            task=NativeReviewSelection(review.getInt("revision"),receiptId);issue=null;conflict=false;taskDirty=false
        }
    }
    val stopReviewTaskGuard=rememberUpdatedState<StopRequestExternalExit>({proceed,cancel->
        if(busy)cancel()
        else if(taskDirty){
            externalExit?.cancel?.invoke()
            externalExit=NativeReviewDeferredExit(proceed,cancel);confirmDiscard=true
        }else{closeTask(false);proceed()}
    })
    if(selected!=null){
        ActiveTask()
        DisposableEffect(actor,reviewId){
            registerExit{stopReviewTaskGuard.value({returnToDocument=true},{})}
            registerReviewExternalExit{proceed,cancel->stopReviewTaskGuard.value(proceed,cancel)}
            onDispose{externalExit?.cancel?.invoke();registerExit(null);registerReviewExternalExit(null)}
        }
    }
    DisposableEffect(busy){
        reportBusy(busy)
        onDispose{reportBusy(false)}
    }
    LaunchedEffect(task,windowFocused,returnToDocument,returnToTask){
        if(windowFocused){
            withFrameNanos{}
            if(task!=null){if(taskHeading.requestFocus())returnToTask=false}
            else if(returnToDocument&&documentHeading.requestFocus())returnToDocument=false
        }
    }
    LaunchedEffect(taskProblem,windowFocused){
        if(taskProblem!=null&&windowFocused){withFrameNanos{};issueFocus.requestFocus()}
    }
    fun submit(prepared:JSONObject){
        val selection=task?:return
        if(!taskWriteAllowed||busy||actor==null||!review.getBoolean("canPost")
            ||prepared.getInt("revision")!=review.getInt("revision")||selection.revision!=review.getInt("revision"))return
        val refund=selection.receiptId!=null
        if(refund&&(!prepared.getBoolean("verified")||prepared.getString("receiptId")!=selection.receiptId||
                    prepared.getLong("amountMinor")>liveMaximum||prepared.getLong("amountMinor")<=0))return
        val method=if(refund)"POST" else "PATCH"
        val path="/finance/stop-reviews/$reviewId"+if(refund)"/refunds" else ""
        val attemptId="$method:$path"
        val wire=prepared.toString()
        val idempotency=attempts[attemptId]?.takeIf{it.first==wire}?.second?:UUID.randomUUID().toString()
        attempts[attemptId]=wire to idempotency
        val expected=if(prepared.optString("resolution")=="waive")"waived" else "retained"
        busy=true;issue=null
        scope.launch{
            try{
                val result=model.schoolCommand(attempts,path,method,prepared)
                if(model.session?.actor!=actor)return@launch
                if(result.optInt("revision")<=selection.revision||
                    (if(refund)runCatching{UUID.fromString(result.optString("refundId"))}.isFailure
                     else result.optString("id")!=reviewId||result.optString("state")!=expected||
                         result.optString("stopId")!=review.optString("stopId")||result.optString("invoiceId")!=review.optString("invoiceId"))){
                    attempts[attemptId]=wire to idempotency
                    throw IllegalStateException("Invalid review receipt")
                }
                closeTask(false)
                updated(if(refund)R.string.stop_refund_saved else reviewStates.getValue(expected))
            }catch(cancelled:CancellationException){throw cancelled}
            catch(error:HttpFailure){
                if(model.session?.actor!=actor)return@launch
                if(error.status==409){conflict=true;onRefresh()}
                else{
                    denied=error.status in listOf(401,403,404)
                    issue=if(denied)R.string.forbidden else R.string.generic_error
                    if(denied)onRefresh()
                }
            }catch(_:Exception){
                if(model.session?.actor==actor)issue=if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline
            }finally{busy=false}
        }
    }
    Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        Column(Modifier.widthIn(max=760.dp).fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp)){
            FinanceDocumentGroup {
                Text(pupilFinanceLabel(review),modifier=Modifier.focusRequester(documentHeading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                TextButton(onClick={invoice(review.getString("invoiceId"))},enabled=selected==null&&detailReady){Text(isolate(review.getString("invoiceNumber")))}
                Text(stringResource(reviewStates.getValue(review.getString("state")))+" · "+isolate(review.getString("period")))
                ConfirmedAt(review.string("resolvedAt")?:review.getString("openedAt"))
                ReviewMoney(R.string.stop_original,review.getLong("originalMinor"),currency)
                ReviewMoney(R.string.stop_collectible,review.getLong("collectibleMinor"),currency)
                ReviewMoney(R.string.stop_original_paid,review.getLong("originalAllocatedMinor"),currency)
                ReviewMoney(R.string.stop_active_paid,review.getLong("currentAllocatedMinor"),currency)
                review.string("reason")?.let{Text(stringResource(R.string.stop_finance_reason)+" · "+isolate(it))}
                review.string("adjustmentId")?.let{Text(stringResource(R.string.stop_adjustment)+" · "+isolate(it))}
            }
            for(fund in funds){
                val receiptId=fund.getString("receiptId")
                val active=fund.getLong("activeMinor")
                val available=minOf(fund.getLong("unmatchedMinor"), fund.getLong("sourceMinor") - active - fund.getLong("refundedMinor")).coerceAtLeast(0)
                FinanceDocumentGroup {
                    TextButton(onClick={receipt(receiptId)},enabled=selected==null&&detailReady){
                        Text(stringResource(R.string.stop_original_receipt)+" · "+isolate(fund.getString("receiptNumber")))
                    }
                    ReviewMoney(R.string.stop_original_paid,fund.getLong("sourceMinor"),currency)
                    ReviewMoney(R.string.stop_active_paid,active,currency)
                    ReviewMoney(R.string.stop_available,available,currency)
                    if(review.getBoolean("canPost")&&active>0)Text(stringResource(R.string.stop_unapply_help))
                    if(selected==null&&review.getBoolean("canPost")&&available>0)
                        SchoolButton(stringResource(R.string.stop_refund),{selectReviewTask(receiptId)},enabled=detailReady&&!denied)
                }
            }
            if(selected==null&&review.getBoolean("canPost"))SchoolButton(stringResource(R.string.stop_review_title),{selectReviewTask()},
                variant=SchoolButtonVariant.Primary,enabled=detailReady&&!denied)
            else if(!review.getBoolean("canPost")&&evidence.isNotEmpty())FinanceDocumentGroup{
                for(proof in evidence)Text(proofLabel(proof,currency))
            }
            if(selected!=null)Column(Modifier.widthIn(max=640.dp).fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp)){
                val caption=if(selected.receiptId!=null)R.string.stop_refund else R.string.stop_review_title
                Text(stringResource(caption),Modifier.focusRequester(taskHeading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                taskProblem?.let{Text(stringResource(it),Modifier.focusRequester(issueFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
                if(detailReady&&!review.getBoolean("canPost")&&taskProblem==null)Text(stringResource(R.string.read_only))
                if(selected.receiptId!=null)RefundEditor(currency,selected.receiptId,liveMaximum,selected.revision,
                    taskWriteAllowed,busy,dirty={taskDirty=it},submit=::submit)
                else ResolutionEditor(review,funds,evidence,selected.revision,taskWriteAllowed,busy,dirty={taskDirty=it},submit=::submit)
                TextButton(onClick={stopReviewTaskGuard.value({returnToDocument=true},{})},enabled=!busy){Text(stringResource(R.string.back))}
            }
        }
    }
    if(confirmDiscard){
        val taskKeepFocus=remember{FocusRequester()}
        fun keep(){
            confirmDiscard=false
            val exit=externalExit;externalExit=null;exit?.cancel?.invoke();returnToTask=true
        }
        AlertDialog(onDismissRequest=::keep,title={Text(stringResource(R.string.publish_unsaved_changes))},
            dismissButton={
                val modalFocused=LocalWindowInfo.current.isWindowFocused
                LaunchedEffect(modalFocused){if(modalFocused){withFrameNanos{};taskKeepFocus.requestFocus()}}
                TextButton(onClick=::keep,modifier=Modifier.focusRequester(taskKeepFocus)){Text(stringResource(R.string.publish_keep_editing))}
            },
            confirmButton={SchoolButton(stringResource(R.string.publish_discard_changes),{
                val exit=externalExit;externalExit=null;confirmDiscard=false;closeTask(true);exit?.proceed?.invoke()
            },variant=SchoolButtonVariant.Destructive)})
    }
}

@Composable
private fun RefundEditor(currency:String,receipt:String,available:Long,revision:Int,enabled:Boolean,busy:Boolean,
    dirty:(Boolean)->Unit,submit:(JSONObject)->Unit){
    var reference by remember(receipt){mutableStateOf("")}
    var date by remember(receipt){mutableStateOf("")}
    var amount by remember(receipt){mutableStateOf("")}
    var verified by remember(receipt){mutableStateOf(false)}
    var preview by remember(receipt){mutableStateOf<JSONObject?>(null)}
    var returnToForm by remember(receipt){mutableStateOf(false)}
    val prepared=preview
    val previewFocus=remember{FocusRequester()}
    val refundFormFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    SideEffect{dirty(prepared!=null||reference.isNotEmpty()||date.isNotEmpty()||amount.isNotEmpty()||verified)}
    LaunchedEffect(prepared,windowFocused){if(prepared!=null&&windowFocused){withFrameNanos{};previewFocus.requestFocus()}}
    LaunchedEffect(returnToForm,prepared,windowFocused){
        if(returnToForm&&prepared==null&&windowFocused){withFrameNanos{};if(refundFormFocus.requestFocus())returnToForm=false}
    }
    Text(stringResource(R.string.stop_refund_help),if(prepared==null)Modifier.focusRequester(refundFormFocus).focusable()else Modifier)
    if(prepared!=null){
        FinanceDocumentGroup {
            Text(stringResource(R.string.fee_preview),Modifier.focusRequester(previewFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
            Text(isolate(prepared.getString("externalRefundRef"))+" · "+isolate(prepared.getString("refundedDate")))
            Text(financeMoney(prepared.getLong("amountMinor"),currency))
            Text(stringResource(R.string.stop_verify_refund))
        }
        val capCurrent=prepared.getLong("amountMinor")<=available
        if(!capCurrent)Text(stringResource(R.string.stop_stale))
        TextButton(onClick={returnToForm=true;preview=null},enabled=!busy){Text(stringResource(R.string.fee_edit))}
        SchoolButton(stringResource(R.string.receipt_confirm),{submit(prepared)},modifier=Modifier.fillMaxWidth(),
            variant=SchoolButtonVariant.Primary,enabled=enabled&&capCurrent,busy=busy,reserveBusy=true)
    }else{
        val editable=enabled&&!busy
        Field(R.string.stop_refund_reference,reference,editable){reference=it.take(160)}
        Field(R.string.stop_refund_date,date,editable){date=financeDigits(it).take(10)}
        OutlinedTextField(amount,{amount=it.take(24)},Modifier.fillMaxWidth(),enabled=editable,singleLine=true,
            label={Text(stringResource(R.string.stop_refund_amount))},shape=SchoolInputShape(),
            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal))
        FilterChip(verified,{verified=!verified},enabled=editable,label={Text(stringResource(R.string.stop_verify_refund))})
        val minor=financeMinor(amount,currency,available)
        val ref=reference.trim()
        val valid=verified&&minor!=null&&validFinanceDate(date)&&ref.isNotEmpty()
            &&ref.none{it.isISOControl()||Character.getType(it)==Character.FORMAT.toInt()}
        SchoolButton(stringResource(R.string.fee_preview),{
            if(editable&&valid)preview=JSONObject().put("receiptId",receipt).put("externalRefundRef",ref)
                .put("refundedDate",date).put("amountMinor",minor).put("verified",true).put("revision",revision)
        },modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary,enabled=editable&&valid)
    }
}

@Composable
private fun ResolutionEditor(review:JSONObject,funds:List<JSONObject>,evidence:List<JSONObject>,revision:Int,enabled:Boolean,busy:Boolean,
    dirty:(Boolean)->Unit,submit:(JSONObject)->Unit){
    val currency=review.getString("currency")
    val refunds=evidence.filter{it.getString("kind")=="refund"}.map{it.getString("id")}.toSet()
    val initialProof=remember{refunds}
    var retain by remember{mutableStateOf(false)}
    var selected by remember{mutableStateOf(initialProof)}
    var reason by remember{mutableStateOf("")}
    var preview by remember{mutableStateOf<JSONObject?>(null)}
    var returnToForm by remember{mutableStateOf(false)}
    val prepared=preview
    val previewFocus=remember{FocusRequester()}
    val resolutionFormFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    SideEffect{dirty(prepared!=null||retain||reason.isNotEmpty()||selected!=initialProof)}
    LaunchedEffect(prepared,windowFocused){if(prepared!=null&&windowFocused){withFrameNanos{};previewFocus.requestFocus()}}
    LaunchedEffect(returnToForm,prepared,windowFocused){
        if(returnToForm&&prepared==null&&windowFocused){withFrameNanos{};if(resolutionFormFocus.requestFocus())returnToForm=false}
    }
    val manual = review.getString("kind") == "manual"
    val action=if(retain)R.string.stop_retain_manual else R.string.stop_waive
    val documented = evidence.filter { it.getString("id") in selected }.groupBy { it.getString("receiptId") }
    val disposed = funds.all { source ->
        source.getLong("sourceMinor") == (documented[source.getString("receiptId")]?.sumOf { it.getLong("amountMinor") } ?: 0L)
    }
    val current = review.getLong("currentAllocatedMinor")
    val eligible = if (retain) manual && current == review.getLong("originalAllocatedMinor") && refunds.isEmpty()
        else disposed && current == 0L && selected.size <= 100
    val enteredProofIds=if(retain)emptySet() else if(prepared!=null)buildSet{
        prepared.string("receiptOrAdjustmentRef")?.let{add(it)}
        prepared.optJSONArray("references")?.let{refs->for(index in 0 until refs.length())add(refs.getString(index))}
    }else selected
    val evidenceStillAvailable=enteredProofIds.all{id->evidence.any{it.getString("id")==id}}
    if(prepared!=null){
        FinanceDocumentGroup {
            Text(stringResource(action),Modifier.focusRequester(previewFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
            Text(isolate(prepared.getString("reason")))
            if(!retain)for(proof in evidence.filter{it.getString("id") in selected})Text(proofLabel(proof,currency))
        }
        if(!evidenceStillAvailable)Text(stringResource(R.string.stop_stale))
        TextButton(onClick={returnToForm=true;preview=null},enabled=!busy){Text(stringResource(R.string.fee_edit))}
        SchoolButton(stringResource(R.string.stop_confirm_resolution),{if(eligible&&evidenceStillAvailable)submit(prepared)},modifier=Modifier.fillMaxWidth(),
            variant=SchoolButtonVariant.Primary,enabled=enabled&&eligible&&evidenceStillAvailable,busy=busy,reserveBusy=true)
        return
    }
    val editable=enabled&&!busy
    if(manual){
        FilterChip(!retain,{retain=false},enabled=editable,modifier=Modifier.focusRequester(resolutionFormFocus),label={Text(stringResource(R.string.stop_waive))})
        FilterChip(retain,{retain=true},enabled=editable,label={Text(stringResource(R.string.stop_retain_manual))})
    }else Text(stringResource(action),Modifier.focusRequester(resolutionFormFocus).focusable())
    if(!retain)for(proof in evidence){
        val id=proof.getString("id")
        FilterChip(id in selected,{selected=if(id in selected)selected-id else selected+id},enabled=editable&&id !in refunds,
            label={Text(proofLabel(proof,currency))})
    }
    if(!retain&&!eligible)Text(stringResource(R.string.stop_proof_required))
    Field(R.string.stop_finance_reason,reason,editable){reason=it.take(800)}
    SchoolButton(stringResource(R.string.fee_preview),{
        if(editable&&eligible&&evidenceStillAvailable&&reason.trim().length>=3){
            val input=JSONObject().put("resolution",if(retain)"retain_manual" else "waive").put("reason",reason.trim()).put("revision",revision)
            if(!retain){
                val ids=selected.sorted()
                ids.firstOrNull()?.let{input.put("receiptOrAdjustmentRef",it)}
                if(ids.size>1)input.put("references",JSONArray(ids.drop(1)))
            }
            preview=input
        }
    },modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary,enabled=editable&&eligible&&evidenceStillAvailable&&reason.trim().length>=3)
}

@Composable
private fun ReviewMoney(label: Int, value: Long, currency: String) {
    Text(stringResource(label) + " · " + financeMoney(value, currency))
}

@Composable
private fun proofLabel(proof: JSONObject, currency: String): String {
    val kind = if (proof.getString("kind") == "refund") R.string.stop_refund_proof else R.string.stop_reallocation
    return stringResource(kind) + " · " + isolate(proof.getString("reference")) + " · " + financeMoney(proof.getLong("amountMinor"), currency)
}

private val reviewStates = mapOf("open" to R.string.stop_open, "waived" to R.string.stop_waived, "retained" to R.string.stop_retained)
