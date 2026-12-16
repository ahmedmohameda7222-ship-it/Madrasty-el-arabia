package de.madrasty.app.finance

import de.madrasty.app.ui.ActiveTask
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.focusable
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.AsyncState
import kotlinx.coroutines.CancellationException
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.academics.string
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.formatSchoolDate
import de.madrasty.app.ui.Persona
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.UUID

private data class ReceiptDetailSnapshot(val item:JSONObject,val version:Int)
private enum class ReceiptTask(val label:Int){ Correction(R.string.receipt_allocations), Refund(R.string.finance_refund_action) }
private data class ReceiptClaim(val endpoint:String,val input:JSONObject,val message:Int)
private data class ReceiptProof(val claim:ReceiptClaim,val response:JSONObject)
internal typealias ReceiptExternalExit=(proceed:()->Unit,cancel:()->Unit)->Unit
private data class ReceiptExitRequest(val proceed:()->Unit,val cancel:(()->Unit)?=null)

private fun nativeReceiptScoped(item:JSONObject,id:String,guardian:Boolean) =
    item.optString("id")==id && item.optString("scope")==if(guardian)"payer" else "staff"

@Composable
internal fun ReceiptDetails(model: IdentityViewModel, id: String, invoice: (String) -> Unit, close: () -> Unit,registerExit:(ReceiptExternalExit?)->Unit={}) {
    val actor=model.session?.actor ?: return
    val guardian=actor.persona==Persona.Guardian
    key(actor,id){
        var refresh by remember { mutableIntStateOf(0) }
        var notice by remember { mutableStateOf<Int?>(null) }
        var task by remember { mutableStateOf<ReceiptTask?>(null) }
        var reviewedOrigin by remember { mutableStateOf<JSONObject?>(null) }
        var dirty by remember { mutableStateOf(false) }
        var busy by remember { mutableStateOf(false) }
        var discardReceiptDestination by remember { mutableStateOf<ReceiptExitRequest?>(null) }
        var deferredReceiptExit by remember{mutableStateOf<ReceiptExitRequest?>(null)}
        val keepEditing=remember{FocusRequester()}
        val refundsOpener=remember{FocusRequester()}
        val correctionsOpener=remember{FocusRequester()}
        val documentHeading=remember{FocusRequester()}
        var returnFocus by remember{mutableStateOf<ReceiptTask?>(null)}
        fun stopTask(){returnFocus=task;task=null;reviewedOrigin=null;dirty=false}
        fun requestExit(destination:()->Unit){
            if(!busy&&discardReceiptDestination==null){
                if(dirty)discardReceiptDestination=ReceiptExitRequest(destination) else destination()
            }
        }
        fun requestExternal(proceed:()->Unit,cancel:()->Unit){
            val request=ReceiptExitRequest(proceed,cancel)
            if(busy||discardReceiptDestination!=null){
                deferredReceiptExit?.cancel?.invoke()
                deferredReceiptExit=request
            }else if(dirty)discardReceiptDestination=request else proceed()
        }
        fun cancelDiscard(){
            discardReceiptDestination?.cancel?.invoke()
            discardReceiptDestination=null
        }
        val external by rememberUpdatedState<ReceiptExternalExit>(::requestExternal)
        DisposableEffect(Unit){
            registerExit{proceed,cancel->external(proceed,cancel)}
            onDispose{
                registerExit(null)
                deferredReceiptExit?.cancel?.invoke()
                discardReceiptDestination?.cancel?.invoke()
            }
        }
        LaunchedEffect(busy,discardReceiptDestination,deferredReceiptExit){
            if(!busy&&discardReceiptDestination==null){
                val deferred=deferredReceiptExit
                deferredReceiptExit=null
                if(deferred!=null)requestExternal(deferred.proceed,requireNotNull(deferred.cancel))
            }
        }
        val path="/finance/receipts/$id"
        val version=refresh+model.attendanceNetworkRevision
        val read=scheduleRead(path,version,{ route->
            val snapshot=model.financeObject(route)
            check(model.session?.actor==actor&&nativeReceiptScoped(snapshot,id,guardian))
            ReceiptDetailSnapshot(snapshot,version)
        },retainConfirmed=true,retainedScope=actor)
        val active=task
        if(active!=null){
            ActiveTask(preventBack=busy)
            BackHandler { requestExit(::stopTask) }
        }
        if(discardReceiptDestination!=null){
            LaunchedEffect(keepEditing){withFrameNanos{};runCatching{keepEditing.requestFocus()}}
            AlertDialog(onDismissRequest=::cancelDiscard,text={Text(stringResource(R.string.publish_unsaved_changes))},
                confirmButton={TextButton(enabled=!busy,onClick={val go=discardReceiptDestination;discardReceiptDestination=null;go?.proceed?.invoke()}){
                    Text(stringResource(R.string.publish_discard_changes))}},
                dismissButton={TextButton(modifier=Modifier.focusRequester(keepEditing),onClick=::cancelDiscard){
                    Text(stringResource(R.string.cancel))}})
        }
        FinancePage(R.string.receipt_title,{if(active==null)close() else requestExit(::stopTask)},compact=guardian,backEnabled=!busy){
            notice?.let { Text(stringResource(it),Modifier.testTag("receipt-operation-result").semantics{liveRegion=LiveRegionMode.Polite}) }
            val origin=reviewedOrigin
            if(active!=null&&origin!=null){
                val fresh=(read as? AsyncState.Ready)?.content
                val current=fresh?.version==version&&fresh.item.optBoolean("canPost")&&fresh.item.optString("state")!="voided"&&fresh.item.optInt("revision")==origin.optInt("revision")
                ReceiptTaskEditor(model,origin,active,path,current,{model.session?.actor==actor},
                    {refresh++},{dirty=it},{busy=it},{requestExit(::stopTask)}){ notice=it;stopTask();refresh++ }
            }else AsyncSurface(read){ snapshot->
                val item=snapshot.item
                val current=read is AsyncState.Ready&&snapshot.version==version
                if(current) FinancePdfButton(model,"receipts",item.getString("id"),item.getString("receiptNumber"))
                ReceiptDocument(item,invoice,documentHeading)
                val returning=returnFocus
                if(current&&returning!=null)LaunchedEffect(returning,item.optInt("revision")){
                    withFrameNanos{}
                    val opener=if(returning==ReceiptTask.Refund)refundsOpener else correctionsOpener
                    if(!runCatching{opener.requestFocus()}.getOrDefault(false))runCatching{documentHeading.requestFocus()}
                    returnFocus=null
                }
                if(current&&!guardian&&item.optBoolean("canPost")&&item.optString("state")!="voided"){
                    fun start(selected:ReceiptTask){notice=null;reviewedOrigin=item;task=selected}
                    if(item.getLong("activeMinor")>0L) TextButton(modifier=Modifier.focusRequester(refundsOpener),onClick={start(ReceiptTask.Refund)}){
                        Text(stringResource(R.string.finance_refund_action))
                    }
                    if(receiptActions(item).isNotEmpty()) TextButton(modifier=Modifier.focusRequester(correctionsOpener),onClick={start(ReceiptTask.Correction)}){
                        Text(stringResource(R.string.receipt_allocations))
                    }
                }
            }
        }
    }
}

@Composable
private fun ReceiptDocument(item: JSONObject, invoice: (String) -> Unit, documentHeading:FocusRequester) {
    val currency = item.getString("currency")
    val staff = item.getString("scope") == "staff"
    val locale=Locale.forLanguageTag(if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar")
    fun displayDate(value:String)=isolate(formatSchoolDate(value,locale))
    if (!staff) {
        FinanceDocumentGroup {
            Text(stringResource(R.string.receipt_total),Modifier.focusRequester(documentHeading).focusable().semantics{heading()}, style = MaterialTheme.typography.labelLarge)
            Text(financeMoney(item.getLong("amountMinor"), currency), style = MaterialTheme.typography.headlineSmall)
            SelectionContainer { Text(isolate(item.getString("receiptNumber")), style = MaterialTheme.typography.titleMedium) }
            Text(stringResource(receiptMethodLabel(item.getString("method"))) + " · " + displayDate(item.getString("receivedDate")))
            ConfirmedAt(item.getString("recordedAt"))
            HorizontalDivider()
            MoneyFact(R.string.fee_allocated, item.getLong("appliedMinor"), currency)
        }
    } else FinanceDocumentGroup {
        SelectionContainer { Text(isolate(item.getString("receiptNumber")),Modifier.focusRequester(documentHeading).focusable().semantics{heading()},
            style=MaterialTheme.typography.titleLarge) }
        Text(stringResource(receiptMethodLabel(item.getString("method")))+" · "+displayDate(item.getString("receivedDate")))
        ConfirmedAt(item.getString("recordedAt"))
        HorizontalDivider()
        MoneyFact(R.string.receipt_total,item.getLong("amountMinor"),currency)
        MoneyFact(R.string.fee_allocated,item.getLong("appliedMinor"),currency)
        MoneyFact(R.string.receipt_active,item.getLong("activeMinor"),currency)
        MoneyFact(R.string.receipt_remainder,item.getLong("remainderMinor"),currency)
        Text(stringResource(receiptStateLabel(item.getString("state"))))
        SelectionContainer { Text(isolate(item.getString("externalReceiptRef"))) }
        item.string("suggestedInvoiceId")?.let { id ->
            TextButton(onClick={invoice(id)}){Text(stringResource(R.string.receipt_suggested_invoice))}
        }
    }
    item.optJSONArray("refunds")?.let { refunds ->
        for (index in 0 until refunds.length()) {
            val refund = refunds.getJSONObject(index)
            Text(stringResource(R.string.finance_report_refund)+" · "+displayDate(refund.getString("refundedDate"))+" · "+financeMoney(refund.getLong("amountMinor"),currency))
        }
    }
    Text(stringResource(R.string.receipt_allocations),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
    for (entry in item.financeRows("allocations")) {
        HorizontalDivider()
        TextButton(onClick = { invoice(entry.getString("invoiceId")) }) { Text(receiptInvoiceLabel(entry)) }
        Text(financeMoney(entry.getLong("amountMinor"), currency))
        ConfirmedAt(entry.getString("postedAt"))
        entry.string("reversedAt")?.let { reversed ->
            Text(stringResource(R.string.receipt_corrected))
            ConfirmedAt(reversed)
        }
        entry.string("reason")?.let { Text(isolate(it)) }
    }
    if (staff) {
        var showHistory by remember { mutableStateOf(false) }
        val historyExpanded=stringResource(R.string.receipt_history_expanded)
        val historyCollapsed=stringResource(R.string.receipt_history_collapsed)
        TextButton(onClick = { showHistory = !showHistory },modifier=Modifier.semantics{
            stateDescription=if(showHistory)historyExpanded else historyCollapsed
        }) { Text(stringResource(R.string.receipt_history)) }
        if (showHistory) for (row in item.financeRows("history")) {
            val kind = when (row.getString("kind")) {
                "record" -> R.string.receipt_recorded
                "allocate" -> R.string.receipt_allocated_event
                "unapply" -> R.string.receipt_unapplied
                "refund" -> R.string.finance_report_refund
                else -> R.string.receipt_voided
            }
            Text(stringResource(kind))
            ConfirmedAt(row.getString("postedAt"))
            row.string("reason")?.let { Text(isolate(it)) }
        }
    }
}

@Composable
private fun MoneyFact(label: Int, minor: Long, currency: String) {
    Text(stringResource(label) + " · " + financeMoney(minor, currency))
}

private enum class ReceiptAction(val title: Int, val endpoint: String, val kind: String) {
    Allocate(R.string.receipt_allocate, "allocations", "allocate"),
    Unapply(R.string.receipt_unapply, "reversals", "unapply"),
    Void(R.string.receipt_void, "reversals", "void_receipt"),
}

private data class ApplyRow(val invoice: JSONObject, val amount: String)
private data class LedgerPreview(val input: JSONObject, val balances: List<BalanceChange>, val remainder: Long)
private data class BalanceChange(val invoiceNumber: String, val before: Long, val after: Long)

private fun receiptActions(item:JSONObject)=buildList{
    if(item.getLong("remainderMinor")>0L) add(ReceiptAction.Allocate)
    if(item.financeRows("allocations").any{it.isNull("reversedAt")}) add(ReceiptAction.Unapply)
    if(item.financeRows("refunds").isEmpty()) add(ReceiptAction.Void)
}

internal fun nativeReceiptActionMatches(posted:JSONObject,before:JSONObject,input:JSONObject,endpoint:String):Boolean{
    if(posted.optString("id")!=before.optString("id")||posted.optInt("revision")!=before.getInt("revision")+1)return false
    val items=posted.financeRows("items")
    if(endpoint=="allocations"){
        val lines=input.financeRows("lines")
        val remainder=before.getLong("remainderMinor")-lines.sumOf{it.getLong("amountMinor")}
        return posted.optLong("remainderMinor",-1L)==remainder&&posted.optString("state")== (if(remainder==0L)"allocated" else "needs_matching")&&
            items.size==lines.size&&items.map{it.optString("invoiceId")}.toSet().size==lines.size&&items.all{row->
                row.optString("allocationId").isNotBlank()&&lines.any{it.getString("invoiceId")==row.optString("invoiceId")&&it.getInt("invoiceRevision")+1==row.optInt("invoiceRevision")}
            }
    }
    val voided=input.optString("kind")=="void_receipt"
    val ids=input.optJSONArray("allocationIds")?.let{a->(0 until a.length()).map{a.getString(it)}.toSet()}.orEmpty()
    val rows=before.financeRows("allocations").filter{it.isNull("reversedAt")&&(voided||it.getString("id") in ids)}
    val remainder=if(voided)0L else before.getLong("remainderMinor")+rows.sumOf{it.getLong("amountMinor")}
    return (voided||ids==rows.map{it.getString("id")}.toSet())&&posted.optLong("remainderMinor",-1L)==remainder&&
        posted.optString("state")== (if(voided)"voided" else if(remainder!=0L)"needs_matching" else "allocated")&&
        items.size==rows.size&&items.map{it.optString("allocationId")}.toSet().size==rows.size&&items.all{postedRow->
            rows.any{it.getString("id")==postedRow.optString("allocationId")&&it.getString("invoiceId")==postedRow.optString("invoiceId")}
        }
}

internal fun nativeReceiptReadback(after:JSONObject,posted:JSONObject,input:JSONObject,endpoint:String):Boolean =
    after.optString("id")==posted.optString("id")&&after.optInt("revision")==posted.optInt("revision")&&
        after.optString("state")==posted.optString("state")&&after.optLong("remainderMinor",-1L)==posted.optLong("remainderMinor",-2L)&&
        posted.financeRows("items").all{row->after.financeRows("allocations").any{entry->
            row.optString("allocationId")==entry.getString("id")&&row.optString("invoiceId")==entry.getString("invoiceId")&&
                if(endpoint=="reversals") !entry.isNull("reversedAt") else entry.isNull("reversedAt")&&input.financeRows("lines").any{
                    it.getString("invoiceId")==entry.getString("invoiceId")&&it.getLong("amountMinor")==entry.getLong("amountMinor")
                }
        }}

internal fun nativeRefundReadback(after:JSONObject,before:JSONObject,input:JSONObject,result:JSONObject):Boolean{
    val amount=input.getLong("amountMinor")
    val allocated=before.financeRows("allocations").find{it.getString("id")==input.optString("allocationId")&&it.isNull("reversedAt")}
    val delta=if(allocated==null)1 else if(amount==allocated.getLong("amountMinor"))2 else 3
    val id=result.optString("id")
    return id.isNotBlank()&&after.optString("id")==before.getString("id")&&result.optInt("revision")==before.getInt("revision")+delta&&
        after.optInt("revision")==result.optInt("revision")&&after.optLong("activeMinor",-1L)==before.getLong("activeMinor")-amount&&
        after.financeRows("refunds").any{it.getString("id")==id&&it.getLong("amountMinor")==amount&&it.getString("refundedDate")==input.getString("refundedDate")}
}

@Composable
private fun ReceiptTaskEditor(model:IdentityViewModel,item:JSONObject,task:ReceiptTask,path:String,current:Boolean,accountCurrent:()->Boolean,
    refresh:()->Unit,onDirty:(Boolean)->Unit,onBusy:(Boolean)->Unit,exit:()->Unit,changed:(Int)->Unit){
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val heading=remember{FocusRequester()}
    var busy by remember{mutableStateOf(false)}
    var retryingWrite by remember{mutableStateOf(false)}
    var proof by remember{mutableStateOf<ReceiptProof?>(null)}
    var frozenReceiptAction by remember{mutableStateOf<ReceiptClaim?>(null)}
    var mismatch by remember{mutableStateOf(false)}
    var error by remember{mutableStateOf<Int?>(null)}
    fun pending(value:Boolean){busy=value;onBusy(value)}
    fun lockDirty(value:Boolean){onDirty(value||proof!=null||frozenReceiptAction!=null||mismatch)}
    LaunchedEffect(heading){withFrameNanos{};runCatching{heading.requestFocus()}}
    suspend fun verifyReceiptProof(expected:ReceiptProof){
        try{
            val after=model.financeObject(path)
            if(!accountCurrent())return
            val claim=expected.claim
            val posted=expected.response
            if(after.optInt("revision")<posted.optInt("revision")){
                error=R.string.receipt_change_proof_pending;return
            }
            val match=nativeReceiptScoped(after,item.getString("id"),false)&&if(claim.endpoint=="refunds")
                nativeRefundReadback(after,item,claim.input,posted) else nativeReceiptReadback(after,posted,claim.input,claim.endpoint)
            if(!match){mismatch=true;proof=null;error=R.string.receipt_change_proof_mismatch;return}
            changed(claim.message)
        }catch(cancel:CancellationException){throw cancel}
        catch(_:Exception){if(accountCurrent()) error=R.string.receipt_change_proof_pending}
    }
    suspend fun post(claim:ReceiptClaim){
        if(!accountCurrent()||(!current&&frozenReceiptAction==null))return
        frozenReceiptAction=claim;lockDirty(true);error=null
        try{
            val result=model.schoolCommand(attempts,"$path/${claim.endpoint}","POST",claim.input)
            if(!accountCurrent())return
            frozenReceiptAction=null
            if(claim.endpoint!="refunds"&&!nativeReceiptActionMatches(result,item,claim.input,claim.endpoint)||
                claim.endpoint=="refunds"&&(result.optString("id").isBlank()||result.optInt("revision")<=item.getInt("revision"))){
                mismatch=true;error=R.string.receipt_change_proof_mismatch;return
            }
            val seen=ReceiptProof(claim,result)
            proof=seen;verifyReceiptProof(seen)
        }catch(cancel:CancellationException){throw cancel}
        catch(failure:HttpFailure){
            if(!accountCurrent())return
            if(failure.status<500)frozenReceiptAction=null
            error=if(failure.status==409)R.string.receipt_stale else R.string.fee_save_failed
            if(failure.status==409)refresh()
        }catch(_:Exception){if(accountCurrent())error=R.string.fee_save_failed}
    }
    FinanceDocumentGroup{
        Text(stringResource(task.label),Modifier.focusRequester(heading).focusable().semantics{this.heading()},style=MaterialTheme.typography.titleLarge)
        error?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        val confirmed=proof
        val replay=frozenReceiptAction
        if(confirmed!=null) Submit(!busy,R.string.receipt_proof_retry,success=null,onPendingChange=::pending){
            val proof=confirmed;verifyReceiptProof(proof)
        }
        if(replay!=null||retryingWrite) Submit(!busy&&replay!=null,R.string.retry,success=null,onPendingChange={retryingWrite=it;pending(it)}){replay?.let{post(it)}}
        if(!mismatch&&confirmed==null||busy){
            if(!current){
                Text(stringResource(R.string.receipt_stale),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                TextButton(enabled=!busy,onClick=refresh){Text(stringResource(R.string.retry))}
            }
            val editable=current&&!busy&&replay==null&&confirmed==null&&!mismatch
            if(task==ReceiptTask.Refund) ReceiptRefundPanel(model,item,editable,::lockDirty,::pending,::post)
            else ReceiptActions(model,item,editable,::lockDirty,::pending,::post)
        }
        TextButton(enabled=!busy,onClick=exit){Text(stringResource(R.string.back))}
    }
}

@Composable
private fun ReceiptActions(model:IdentityViewModel,item:JSONObject,enabled:Boolean,dirty:(Boolean)->Unit,onPending:(Boolean)->Unit,post:suspend(ReceiptClaim)->Unit){
    val open=item.getLong("remainderMinor")
    val currency=item.getString("currency")
    val active=item.financeRows("allocations").filter{it.isNull("reversedAt")}
    var action by remember{mutableStateOf<ReceiptAction?>(null)}
    var proposal by remember{mutableStateOf<LedgerPreview?>(null)}
    var drafts by remember{mutableStateOf(listOf<ApplyRow>())}
    var ids by remember(action){mutableStateOf(emptySet<String>())}
    var reason by remember(action){mutableStateOf("")}
    val current=action
    val reviewed=proposal
    LaunchedEffect(proposal,drafts,ids,reason){dirty(proposal!=null||drafts.isNotEmpty()||ids.isNotEmpty()||reason.isNotBlank())}
    if(current!=null&&reviewed!=null){
        Text(stringResource(current.title),style=MaterialTheme.typography.titleMedium)
        for(row in reviewed.balances){
            Text(isolate(row.invoiceNumber))
            MoneyFact(R.string.receipt_balance_before,row.before,currency)
            MoneyFact(R.string.receipt_balance_after,row.after,currency)
        }
        MoneyFact(R.string.receipt_remainder,reviewed.remainder,currency)
        reviewed.input.optString("reason").takeIf{it.isNotEmpty()}?.let{Text(isolate(it))}
        if(current!=ReceiptAction.Allocate)Text(stringResource(R.string.receipt_no_external_refund))
        TextButton(enabled=enabled,onClick={proposal=null}){Text(stringResource(R.string.fee_edit))}
        Submit(enabled,R.string.receipt_confirm,success=null,onPendingChange=onPending){
            post(ReceiptClaim(current.endpoint,reviewed.input,if(current==ReceiptAction.Allocate)R.string.receipt_allocated_event else R.string.receipt_corrected))
        }
    }else{
        for(choice in receiptActions(item)){
            FilterChip(current==choice,{action=choice},enabled=enabled&&(current==null||current==choice||drafts.isEmpty()&&ids.isEmpty()&&reason.isBlank()),
                label={Text(stringResource(choice.title))})
        }
        when(current){
            ReceiptAction.Allocate -> AllocationEditor(model,item.getInt("revision"),currency,open,item.financeRows("allocations").firstOrNull()?.getString("invoiceId")?:item.string("suggestedInvoiceId"),drafts,{drafts=it;dirty(it.isNotEmpty())},enabled){proposal=it;dirty(true)}
            ReceiptAction.Unapply,ReceiptAction.Void ->
                ReversalEditor(current,item.getInt("revision"),currency,open,active,ids,{ids=it;dirty(it.isNotEmpty()||reason.isNotBlank())},reason,{reason=it;dirty(it.isNotBlank()||ids.isNotEmpty())},enabled){proposal=it;dirty(true)}
            null -> Unit
        }
    }
}

@Composable
private fun AllocationEditor(
    model: IdentityViewModel, revision: Int, currency: String, remainder: Long, payerAnchor: String?,
    drafts: List<ApplyRow>, change: (List<ApplyRow>) -> Unit, enabled:Boolean, preview: (LedgerPreview) -> Unit,
) {
    val amounts = drafts.map { financeMinor(it.amount, currency, it.invoice.getLong("balanceMinor")) }
    val total = amounts.sumOf { it ?: 0L }
    for ((index, row) in drafts.withIndex()) {
        Text(receiptInvoiceLabel(row.invoice))
        MoneyFact(R.string.fee_balance, row.invoice.getLong("balanceMinor"), currency)
        Field(R.string.receipt_allocation_amount, row.amount,editable=enabled) { value ->
            change(drafts.mapIndexed { i, item -> if (i == index) item.copy(amount = value.take(24)) else item })
        }
        TextButton(enabled=enabled,onClick = { change(drafts.filterIndexed { i, _ -> i != index }) }) { Text(stringResource(R.string.fee_remove_line)) }
    }
    if (enabled&&drafts.size < 100) ReceiptInvoicePicker(model, currency, drafts.map { it.invoice.getString("id") }.toSet(), payerAnchor = payerAnchor ?: drafts.firstOrNull()?.invoice?.getString("id")) { candidate ->
        val default = minOf(candidate.getLong("balanceMinor"), (remainder - total).coerceAtLeast(0))
        change(drafts + ApplyRow(candidate, financePlainAmount(default, currency)))
    }
    Button(enabled = enabled&&drafts.isNotEmpty() && amounts.none { it == null } && total <= remainder, onClick = {
        val lines = JSONArray()
        val balances = drafts.mapIndexed { index, one ->
            val amount = requireNotNull(amounts[index])
            val before = one.invoice.getLong("balanceMinor")
            lines.put(JSONObject().put("invoiceId", one.invoice.getString("id"))
                .put("invoiceRevision", one.invoice.getInt("revision")).put("amountMinor", amount))
            BalanceChange(one.invoice.getString("invoiceNumber"), before, before - amount)
        }
        preview(LedgerPreview(JSONObject().put("lines", lines).put("revision", revision), balances, remainder - total))
    }) { Text(stringResource(R.string.fee_preview)) }
}

@Composable
private fun ReversalEditor(
    action: ReceiptAction, revision: Int, currency: String, remainder: Long, active: List<JSONObject>,
    ids: Set<String>, select: (Set<String>) -> Unit, reason: String, explain: (String) -> Unit, enabled:Boolean, preview: (LedgerPreview) -> Unit,
) {
    if (action == ReceiptAction.Unapply) for (row in active) {
        val id = row.getString("id")
        FilterChip(id in ids, { select(if (id in ids) ids - id else if (ids.size < 100) ids + id else ids) }, enabled=enabled,label = {
            Text(receiptInvoiceLabel(row) + " · " + financeMoney(row.getLong("amountMinor"), currency))
        })
    }
    Field(R.string.receipt_reason, reason,editable=enabled) { explain(it.take(500)) }
    Text(stringResource(R.string.receipt_no_external_refund))
    Button(enabled = enabled&&reason.trim().length >= 3 && (action == ReceiptAction.Void || ids.isNotEmpty()), onClick = {
        val rows = if (action == ReceiptAction.Void) active else active.filter { it.getString("id") in ids }
        val balances = rows.groupBy { it.getString("invoiceId") }.values.map { group ->
            val first = group.first()
            val before = first.optLong("invoiceBalanceMinor")
            BalanceChange(first.getString("invoiceNumber"), before, before + group.sumOf { it.getLong("amountMinor") })
        }
        val input = JSONObject().put("kind", action.kind).put("revision", revision).put("reason", reason.trim())
        if (action == ReceiptAction.Unapply) input.put("allocationIds", JSONArray(ids.toList().sorted()))
        val after = if (action == ReceiptAction.Void) 0 else remainder + rows.sumOf { it.getLong("amountMinor") }
        preview(LedgerPreview(input, balances, after))
    }) { Text(stringResource(R.string.fee_preview)) }
}

@Composable
private fun ReceiptRefundPanel(model:IdentityViewModel,item:JSONObject,enabled:Boolean,dirty:(Boolean)->Unit,onPending:(Boolean)->Unit,post:suspend(ReceiptClaim)->Unit){
    val actor=model.session?.actor ?: return
    val optionsVersion=model.attendanceNetworkRevision
    val options=scheduleRead("/finance/receipt-options",optionsVersion,{ route ->
        val setup=model.financeObject(route)
        check(model.session?.actor==actor)
        ReceiptDetailSnapshot(setup,optionsVersion)
    },retainConfirmed=true,retainedScope=actor)
    val optionSnapshot=(options as? AsyncState.WithContent)?.content
    val today=optionSnapshot?.item?.getString("schoolDate").orEmpty()
    val edit=enabled&&options is AsyncState.Ready&&optionSnapshot!=null&&optionSnapshot.version==optionsVersion
    val currency=item.getString("currency")
    val active=item.financeRows("allocations").filter{it.isNull("reversedAt")}
    val initially=active.firstOrNull()?.getString("id")
    var selection by remember{mutableStateOf(initially)}
    val target=active.firstOrNull{it.getString("id")==selection}
    val maximum=target?.getLong("amountMinor")?:item.getLong("remainderMinor")
    val default=financePlainAmount(maximum,currency)
    var amount by remember(selection){mutableStateOf(default)}
    var dateDraft by remember{mutableStateOf<String?>(null)}
    var reason by remember{mutableStateOf("")}
    var bankReference by remember{mutableStateOf("")}
    val cashReference=remember{"CASH-REFUND-"+UUID.randomUUID()}
    val date=dateDraft?:today
    fun changed(nextSelection:String?=selection){
        dirty(nextSelection!=initially||amount!=default||dateDraft!=null||reason.isNotBlank()||bankReference.isNotBlank())
    }
    val bank=item.getString("method")=="bank"
    AsyncSurface(options){
        Text(stringResource(R.string.finance_refund_hint))
        for(entry in active){
            val id=entry.getString("id")
            FilterChip(selection==id,{changed(nextSelection=id);selection=id},enabled=edit,label={Text(receiptInvoiceLabel(entry))})
        }
        if(item.getLong("remainderMinor")>0L)FilterChip(selection==null,{changed(nextSelection=null);selection=null},enabled=edit,label={Text(stringResource(R.string.receipt_remainder))})
        Field(R.string.finance_amount,amount,editable=edit){amount=it.take(24);changed()}
        Field(R.string.receipt_date,date,editable=edit){dateDraft=financeDigits(it).take(10).takeUnless{value->value==today};changed()}
        Field(R.string.receipt_reason,reason,editable=edit){reason=it.take(500);changed()}
        if(bank)Field(R.string.receipt_reference,bankReference,editable=edit){bankReference=it.take(160);changed()}
    }
    val reference=if(bank)bankReference.trim() else cashReference
    val minor=financeMinor(amount,currency,maximum)
    val ready=edit&&minor!=null&&minor>0L&&validFinanceDate(date)&&date>=item.getString("receivedDate")&&date<=today&&
        reason.trim().length>=3&&reference.isNotEmpty()&&reference.none{it.isISOControl()||Character.getType(it)==Character.FORMAT.toInt()}
    Submit(ready,R.string.finance_refund_confirm,success=null,onPendingChange=onPending){
        val input=JSONObject().put("revision",item.getInt("revision")).put("amountMinor",minor)
            .put("refundedDate",date).put("externalRefundRef",reference).put("reason",reason.trim()).put("verified",true)
        selection?.let{input.put("allocationId",it)}
        post(ReceiptClaim("refunds",input,R.string.finance_refund_saved))
    }
}
