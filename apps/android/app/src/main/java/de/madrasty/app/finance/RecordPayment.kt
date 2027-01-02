package de.madrasty.app.finance

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.Submit
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.foundation.focusable
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.heading
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.LocalDate
import android.net.Uri
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.platform.LocalConfiguration
import de.madrasty.app.ui.formatSchoolDate
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.ui.SchoolSubmit
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.isolate
import org.json.JSONObject
import org.json.JSONArray
import java.util.UUID

private data class NativePaymentClaim(val input:JSONObject,val invoiceId:String,val invoiceRevision:Int,val balance:Long)
private data class NativePaymentProof(val posted:JSONObject,val claim:NativePaymentClaim)
private data class NativeSelectedPayment(val snapshot:JSONObject,val version:Int)
private fun nativeSimplePostingMatches(posted:JSONObject,claim:NativePaymentClaim):Boolean{
    val items=posted.optJSONArray("items")?:return false
    val row=items.optJSONObject(0)?:return false
    return posted.optString("id").isNotBlank()&&posted.optInt("revision")==2&&posted.optString("state")=="allocated"&&
        posted.optLong("remainderMinor")==0L&&items.length()==1&&row.optString("invoiceId")==claim.invoiceId&&
        row.optInt("invoiceRevision")==claim.invoiceRevision+1&&row.optLong("balanceMinor")==claim.balance-claim.input.getLong("amountMinor")
}
private fun nativeSimpleReceiptMatches(receipt:JSONObject,proof:NativePaymentProof):Boolean{
    val intent=proof.claim.input
    val expected=proof.posted.getJSONArray("items").getJSONObject(0)
    val amount=intent.getLong("amountMinor")
    val allocations=receipt.optJSONArray("allocations")?:return false
    val active=(0 until allocations.length()).mapNotNull(allocations::optJSONObject).filter{it.isNull("reversedAt")}
    return receipt.optString("scope")=="staff"&&receipt.optBoolean("canPost")&&receipt.optString("id")==proof.posted.optString("id")&&
        receipt.optString("receiptNumber")==proof.posted.optString("receiptNumber")&&receipt.optInt("revision")==proof.posted.optInt("revision")&&
        receipt.optString("state")=="allocated"&&receipt.optLong("remainderMinor",-1)==0L&&
        receipt.optString("externalReceiptRef")==intent.getString("externalReceiptRef")&&receipt.optString("method")==intent.getString("method")&&
        receipt.optString("receivedDate")==intent.getString("receivedDate")&&receipt.optString("currency")==intent.getString("currency")&&
        receipt.optLong("activeMinor")==amount&&receipt.optLong("amountMinor")==amount&&receipt.optLong("appliedMinor")==amount&&
        active.singleOrNull()?.let{entry->
            entry.optString("id")==expected.optString("allocationId")&&entry.optString("invoiceId")==claimInvoiceId(proof)&&entry.optLong("amountMinor")==amount
        }==true
}
private fun claimInvoiceId(proof:NativePaymentProof)=proof.claim.invoiceId

@Composable
internal fun RecordPayment(
    model: IdentityViewModel, invoiceId: String?, openReceipt: (String) -> Unit, openQueue: () -> Unit, close: () -> Unit,
) {
    val actor=model.session?.actor?:return
    var pending by remember(actor,invoiceId) { mutableStateOf(false) }
    var dirty by remember(invoiceId) { mutableStateOf(false) }
    var discard by remember(invoiceId) { mutableStateOf<(() -> Unit)?>(null) }
    var paymentRefresh by remember(actor,invoiceId){mutableIntStateOf(0)}
    val context=LocalContext.current
    val recoveryStore=remember(actor){receiptRecoveryStore(context)}
    val recoveryScopes=remember(actor,invoiceId){recoveryScopes(actor,invoiceId)}
    val recoveryLookup=remember(actor,invoiceId){runCatching{recoveryStore.pending(recoveryScopes)}}
    ActiveTask(preventBack=pending)
    fun requestExit(action: () -> Unit) {
        if(pending)return
        if(dirty)discard=action else action()
    }
    FinancePage(R.string.receipt_record,{requestExit(close)},backEnabled=!pending){
        if(recoveryLookup.isFailure){
            Text(stringResource(R.string.receipt_recovery_review),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            TextButton(enabled=!pending,onClick={requestExit(openQueue)}){Text(stringResource(R.string.finance_cash_bank))}
        }else if(recoveryLookup.getOrNull()!=null){
            ReceiptRecoveryPanel(model,recoveryStore,checkNotNull(recoveryLookup.getOrNull()),{model.session?.actor==actor},pending,{pending=it},openReceipt,{requestExit(openQueue)})
        }else{
        var advanced by remember(invoiceId) { mutableStateOf(false) }
        val options=scheduleRead("/finance/receipt-options",paymentRefresh,{path->NativeSelectedPayment(model.financeObject(path),paymentRefresh)},
            retainConfirmed=true,retainedScope=actor)
        val setupReady=(options as? AsyncState.Ready)?.content?.version==paymentRefresh
        AsyncSurface(options,SkeletonShape.Settings){settings->
            if(invoiceId==null)PaymentForm(model,settings.snapshot,null,openReceipt,pending,{pending=it},{dirty=it},
                paymentCurrent=setupReady,accountCurrent={model.session?.actor==actor},recoveryStore=recoveryStore,recoveryScopes=recoveryScopes)
            else{
                val invoice=scheduleRead("/finance/invoices/${Uri.encode(invoiceId)}",paymentRefresh,{
                    NativeSelectedPayment(model.financeObject(it),paymentRefresh)
                },retainConfirmed=true,retainedScope=actor)
                AsyncSurface(invoice,SkeletonShape.Detail){detail->
                    val selected=detail.snapshot
                    if(selected.optString("id")!=invoiceId)AsyncSurface<JSONObject>(AsyncState.Error({paymentRefresh++}),SkeletonShape.Detail){}
                    else if(advanced)key(invoiceId){
                        val paymentCurrent=setupReady&&(invoice as? AsyncState.Ready)?.content?.version==paymentRefresh&&model.session?.actor==actor
                        PaymentForm(model,settings.snapshot,selected,openReceipt,pending,{pending=it},{dirty=it},paymentCurrent,{model.session?.actor==actor},recoveryStore,recoveryScopes)
                    }
                    else key(invoiceId){
                        val paymentCurrent=setupReady&&(invoice as? AsyncState.Ready)?.content?.version==paymentRefresh&&model.session?.actor==actor
                        SimpleInvoicePayment(model,settings.snapshot,selected,openReceipt,pending,{pending=it},{dirty=it},
                            paymentCurrent=paymentCurrent,accountCurrent={model.session?.actor==actor},reload={paymentRefresh++},
                            openAdvanced={requestExit{advanced=true}},recoveryStore=recoveryStore,recoveryScopes=recoveryScopes)
                    }
                }
            }
        }
        }
    }

    discard?.let { action ->
        // The separate Android dialog window must not override app language.
        val prompt=stringResource(R.string.publish_unsaved_changes)
        val confirm=stringResource(R.string.publish_discard_changes)
        val cancel=stringResource(R.string.publish_keep_editing)
        val safeFocus=remember{FocusRequester()}
        LaunchedEffect(safeFocus){withFrameNanos{};runCatching{safeFocus.requestFocus()}}
        AlertDialog(
            onDismissRequest={discard=null},
            text={Text(prompt)},
            confirmButton={TextButton(enabled=!pending,onClick={
                if(!pending){
                    discard=null
                    dirty=false
                    action()
                }
            }){Text(confirm)}},
            dismissButton={TextButton(modifier=Modifier.focusRequester(safeFocus),onClick={discard=null}){Text(cancel)}},
        )
    }
}


@Composable
private fun ReceiptRecoveryPanel(model:IdentityViewModel,store:DurableReceiptRecovery,ticket:ReceiptRecoveryTicket,
    accountCurrent:()->Boolean,pending:Boolean,onPending:(Boolean)->Unit,openReceipt:(String)->Unit,openHistory:()->Unit){
    var result by remember(ticket){mutableStateOf<RecoveryOriginal?>(null)}
    var checked by remember(ticket){mutableStateOf(false)}
    suspend fun verify(){
        if(!accountCurrent())return
        onPending(true)
        try{
            store.requireCurrent(ticket)
            val original=model.recoverReceipt(ticket,accountCurrent)
            if(accountCurrent()&&store.clear(ticket))result=original
        }catch(error:CancellationException){throw error}
        catch(_:Exception){/* Unknown or denied result remains locked for history review. */}
        finally{if(accountCurrent()){checked=true;onPending(false)}}
    }
    LaunchedEffect(ticket){verify()}
    val recovered=result
    if(recovered!=null){
        Text(stringResource(R.string.receipt_recovery_confirmed),Modifier.semantics{heading();liveRegion=LiveRegionMode.Polite})
        Text(isolate(recovered.number)+" · "+stringResource(receiptStateLabel(recovered.state)))
        TextButton(onClick={if(accountCurrent())openReceipt(recovered.id)}){Text(stringResource(R.string.receipt_open))}
    }else{
        Text(stringResource(if(checked)R.string.receipt_recovery_review else R.string.receipt_recovery_checking),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        if(checked)Submit(!pending,R.string.receipt_proof_retry,success=null,onPendingChange=onPending){verify()}
        TextButton(enabled=!pending,onClick={if(accountCurrent())openHistory()}){Text(stringResource(R.string.finance_cash_bank))}
    }
}

@Composable
private fun SimpleInvoicePayment(model:IdentityViewModel,setup:JSONObject,initial:JSONObject,openReceipt:(String)->Unit,pending:Boolean,
    onPending:(Boolean)->Unit,onDirty:(Boolean)->Unit,paymentCurrent:Boolean,accountCurrent:()->Boolean,reload:()->Unit,openAdvanced:()->Unit,
    recoveryStore:DurableReceiptRecovery,recoveryScopes:List<ReceiptRecoveryScope>){
    val currency=initial.getString("currency")
    val today=setup.getString("schoolDate")
    val outstanding=initial.getLong("balanceMinor")
    val invoiceId=initial.getString("id")
    val activeRevision=initial.getInt("revision")
    val activeRead by rememberUpdatedState(paymentCurrent)
    val initialMethod=if(setup.getBoolean("cashEnabled"))"cash" else "bank"
    val initialAmount=financePlainAmount(outstanding,currency)
    val attempt=remember(recoveryStore,recoveryScopes){MountedReceiptAttempt(recoveryStore,recoveryScopes.single{it.mode==ReceiptRecoveryMode.Simple},recoveryScopes)}
    val formScope=rememberCoroutineScope()
    var posting by remember(invoiceId){mutableStateOf(false)}
    var baseline by remember(invoiceId){mutableIntStateOf(activeRevision)}
    var method by remember{mutableStateOf(initialMethod)}
    var date by remember{mutableStateOf(today)}
    var showDate by remember{mutableStateOf(false)}
    val displayLocale=LocalConfiguration.current.locales[0]
    val de=displayLocale.language=="de"
    var reference by remember{mutableStateOf("")}
    val cashReference=remember(invoiceId){"CASH-"+UUID.randomUUID()}
    var amount by remember(invoiceId){mutableStateOf(initialAmount)}
    var result by remember(invoiceId){mutableStateOf<JSONObject?>(null)}
    var pendingProof by remember(invoiceId){mutableStateOf<NativePaymentProof?>(null)}
    var freezeAttempt by remember(invoiceId){mutableStateOf<NativePaymentClaim?>(null)}
    var ambiguous by remember(invoiceId){mutableStateOf(false)}
    var reloadRequired by remember(invoiceId){mutableStateOf(false)}
    var message by remember(invoiceId){mutableStateOf<Int?>(null)}
    val confirmedReceiptFocus=remember{FocusRequester()}
    val unavailable=outstanding<=0L||initial.getString("state")=="cancelled"||currency!=setup.getString("currency")
    val originalChanged=activeRevision!=baseline
    val editing=!(pending||!paymentCurrent||freezeAttempt!=null||pendingProof!=null||ambiguous)
    SideEffect{onDirty(result==null&&(pendingProof!=null||freezeAttempt!=null||ambiguous||!unavailable&&
        (amount!=initialAmount||date!=today||method!=initialMethod||reference.isNotEmpty())))}
    suspend fun verifyRecorded(proof:NativePaymentProof){
        if(!accountCurrent())return
        try{
            val receipt=model.financeObject("/finance/receipts/${Uri.encode(proof.posted.getString("id"))}")
            if(!accountCurrent())return
            if(!nativeSimpleReceiptMatches(receipt,proof)){
                pendingProof=null;freezeAttempt=null;ambiguous=true;message=R.string.receipt_proof_mismatch;return
            }
            check(attempt.confirmed())
            pendingProof=null;freezeAttempt=null;message=null;result=proof.posted
        }catch(cancelled:CancellationException){throw cancelled}
        catch(_:Exception){if(accountCurrent()){pendingProof=proof;freezeAttempt=null;message=R.string.receipt_proof_retry_info}}
    }
    val receipt=result
    if(receipt!=null){
        LaunchedEffect(receipt){withFrameNanos{};runCatching{confirmedReceiptFocus.requestFocus()}}
        Text(stringResource(R.string.receipt_recorded),Modifier.focusRequester(confirmedReceiptFocus).focusable().semantics{heading();liveRegion=LiveRegionMode.Polite})
        val balance=receipt.getJSONArray("items").getJSONObject(0).getLong("balanceMinor")
        Text(isolate(receipt.getString("receiptNumber"))+" · "+stringResource(if(balance==0L)R.string.fee_paid else R.string.fee_partial))
        FinanceBalanceCard(if(de)"Nach dieser Zahlung offen" else "المتبقي بعد هذه الدفعة",financeMoney(balance,currency))
        SchoolButton(stringResource(R.string.receipt_open),onClick={if(accountCurrent())openReceipt(receipt.getString("id"))},modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary)
        return
    }
    val awaiting=pendingProof
    if(awaiting!=null||ambiguous){
        message?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
        if(awaiting!=null)Submit(!pending,R.string.receipt_proof_retry,success=null,onPendingChange=onPending){
            verifyRecorded(awaiting)
        }
        return
    }
    if(unavailable&&freezeAttempt==null){Text(stringResource(R.string.receipt_simple_unavailable));return}
    Text(receiptInvoiceLabel(initial))
    FinanceBalanceCard(stringResource(R.string.fee_balance),financeMoney(outstanding,currency))
    val focus=LocalFocusManager.current
    val keyboard=LocalSoftwareKeyboardController.current
    val minor=financeMinor(amount,currency,minOf(outstanding,20_000_000_000_000L))
    OutlinedTextField(amount,{amount=it.take(24)},modifier=Modifier.fillMaxWidth(),enabled=editing,
        label={Text(stringResource(R.string.receipt_received_amount))},singleLine=true,shape=SchoolInputShape(),
        isError=minor==null,supportingText=if(minor==null){{Text(stringResource(R.string.receipt_simple_invalid_amount))}}else null,
        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal,imeAction=ImeAction.Done),
        keyboardActions=KeyboardActions(onDone={focus.clearFocus()}))
    Text(if(de)"Zahlungsart" else "طريقة الدفع",style=MaterialTheme.typography.labelLarge)
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
        if(setup.getBoolean("cashEnabled")) SchoolButton(if(de)"Bar" else "نقدًا",onClick={method="cash"},enabled=editing,
            modifier=Modifier.weight(1f).semantics{selected=method=="cash"},variant=if(method=="cash")SchoolButtonVariant.Primary else SchoolButtonVariant.Secondary)
        SchoolButton(if(de)"Überweisung" else "تحويل بنكي",onClick={method="bank"},enabled=editing,
            modifier=Modifier.weight(1f).semantics{selected=method=="bank"},variant=if(method=="bank")SchoolButtonVariant.Primary else SchoolButtonVariant.Secondary)
    }
    LaunchedEffect(setup.getBoolean("cashEnabled"),pending,freezeAttempt){
        if(!setup.getBoolean("cashEnabled")&&!pending&&freezeAttempt==null)method="bank"
    }
    val ref=if(method=="cash")cashReference else reference.trim()
    val refValid=ref.isNotEmpty()&&ref.none{it.isISOControl()||Character.getType(it)==Character.FORMAT.toInt()}
    if(method=="bank")Field(R.string.receipt_reference,reference,editable=editing,
        errorMessage=if(!refValid)stringResource(R.string.receipt_simple_invalid_reference) else null){reference=it.take(160)}
    val dateValid=validFinanceDate(date)&&date>="1900-01-01"&&date<=today
    val earliest=LocalDate.of(1900,1,1)
    val latest=LocalDate.parse(today)
    SchoolButton(stringResource(R.string.receipt_date)+" · "+(if(date==today)if(de)"Heute" else "اليوم" else isolate(formatSchoolDate(date,displayLocale))),onClick={showDate=!showDate},enabled=editing,modifier=Modifier.fillMaxWidth())
    if(showDate)PolishDateField(R.string.receipt_date,date,initialMonth=latest,enabled=editing,clearable=false,adaptiveDialog=true,
        allowedDate={it>=earliest&&it<=latest},errorMessage=if(!dateValid)stringResource(R.string.receipt_simple_invalid_date) else null){date=it}
    if(minor!=null)Row(Modifier.fillMaxWidth().padding(vertical=8.dp),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
        Text(if(de)"Danach offen" else "المتبقي بعد السداد",modifier=Modifier.weight(1f),style=MaterialTheme.typography.bodyMedium)
        Text(isolate(financeMoney(outstanding-minor,currency)),style=MaterialTheme.typography.titleMedium,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    }
    message?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    if(freezeAttempt==null&&(reloadRequired||originalChanged)){
        TextButton(enabled=!pending,onClick={
            if(originalChanged&&paymentCurrent){baseline=activeRevision;reloadRequired=false;message=null}
            else{reload();reloadRequired=false}
        }){Text(stringResource(if(originalChanged)R.string.receipt_accept_updated_invoice else R.string.retry))}
    }
    val validForm=minor!=null&&minor>0L&&refValid&&dateValid&&(method!="cash"||setup.getBoolean("cashEnabled"))
    val ready=!pending&&!posting&&paymentCurrent&&(freezeAttempt!=null||!originalChanged&&!reloadRequired&&validForm&&!unavailable)
    val actionLabel=if(freezeAttempt==null)R.string.receipt_confirm_payment else R.string.receipt_retry_same_payment
    // Keep confirmation and proof under the selected invoice's mounted form,
    // not the composable button whose pending presentation changes immediately.
    SchoolButton(stringResource(actionLabel),enabled=ready,busy=posting,reserveBusy=true,variant=SchoolButtonVariant.Primary,
        modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),onClick={
        if(posting||!ready)return@SchoolButton
        if(!accountCurrent()||!activeRead){reloadRequired=true;message=R.string.conflict;return@SchoolButton}
        val claim=freezeAttempt?:NativePaymentClaim(JSONObject().put("externalReceiptRef",ref).put("receivedDate",date)
            .put("method",method).put("currency",currency).put("amountMinor",minor).put("verified",true)
            .put("allocations",JSONArray().put(JSONObject().put("invoiceId",invoiceId).put("invoiceRevision",initial.getInt("revision")).put("amountMinor",minor))),
            invoiceId,initial.getInt("revision"),outstanding)
        posting=true;onPending(true);message=null
        formScope.launch{
            try{
                // Keyboard housekeeping must not block a verified financial action.
                runCatching{focus.clearFocus(force=true);keyboard?.hide()}
                if(!accountCurrent()||!activeRead){if(accountCurrent()){reloadRequired=true;message=R.string.conflict};return@launch}
                val posted=model.postRecoverableReceipt(attempt,claim.input,accountCurrent)
                if(accountCurrent()){
                    if(!nativeSimplePostingMatches(posted,claim)){
                        freezeAttempt=null;ambiguous=true;message=R.string.receipt_proof_mismatch
                    }else{
                        verifyRecorded(NativePaymentProof(posted,claim))
                    }
                }
            }catch(error:CancellationException){throw error}
            catch(error:HttpFailure){
                if(accountCurrent()){
                    if(error.status>=500||error.status in setOf(408,429)){freezeAttempt=claim;message=R.string.receipt_uncertain_info}
                    else if(attempt.definiteRejection(error.status,error.code)){freezeAttempt=null;reloadRequired=error.status==409;message=if(reloadRequired)R.string.conflict else R.string.fee_save_failed}
                    else{freezeAttempt=null;ambiguous=true;message=R.string.receipt_recovery_review}
                }
            }catch(_:Exception){if(accountCurrent()){freezeAttempt=claim;message=R.string.receipt_uncertain_info}}
            finally{posting=false;onPending(false)}
        }
    })
    if(freezeAttempt==null)SchoolButton(if(de)"Mehrere Rechnungen bezahlen" else "سداد عدة فواتير",onClick=openAdvanced,enabled=!pending,modifier=Modifier.fillMaxWidth())
}

private data class NativeAdvancedAllocation(val invoiceId:String,val revision:Int,val originalBalance:Long,val allocated:Long,val label:String)
private data class NativeAdvancedReview(val intent:JSONObject,val rows:List<NativeAdvancedAllocation>){
    val assigned:Long get()=rows.sumOf{it.allocated}
}
private data class NativeAdvancedPaymentProof(val posted:JSONObject,val review:NativeAdvancedReview)

private fun nativeAdvancedPostingMatches(posted:JSONObject,review:NativeAdvancedReview):Boolean{
    val remainder=review.intent.getLong("amountMinor")-review.assigned
    val items=posted.optJSONArray("items")?.let{list->(0 until list.length()).mapNotNull(list::optJSONObject)}?:return false
    return posted.optString("id").isNotBlank()&&posted.optLong("remainderMinor",-1)==remainder&&
        remainder==0L&&review.rows.isNotEmpty()&&posted.optString("state")=="allocated"
        &&posted.optInt("revision")==(if(review.rows.isEmpty())1 else 2)
        &&items.size==review.rows.size&&items.map{it.optString("invoiceId")}.toSet().size==items.size&&
        items.map{it.optString("allocationId")}.toSet().size==items.size&&items.all{entry->
            val expected=review.rows.firstOrNull{it.invoiceId==entry.optString("invoiceId")}
            expected!=null&&entry.optString("allocationId").isNotBlank()&&entry.optInt("invoiceRevision")==expected.revision+1&&
                entry.optLong("balanceMinor",-1)==expected.originalBalance-expected.allocated
        }
}
private fun nativeAdvancedProofMatches(receipt:JSONObject,proof:NativeAdvancedPaymentProof):Boolean{
    val posted=proof.posted
    val intent=proof.review.intent
    val amount=intent.getLong("amountMinor")
    if(receipt.optString("scope")!="staff"||!receipt.optBoolean("canPost")||receipt.optString("id")!=posted.getString("id")||
        receipt.optString("receiptNumber")!=posted.getString("receiptNumber")||receipt.optInt("revision")!=posted.getInt("revision")||
        receipt.optString("state")!=posted.getString("state")||receipt.optLong("remainderMinor",-1)!=posted.getLong("remainderMinor")||
        receipt.optString("externalReceiptRef")!=intent.getString("externalReceiptRef")||receipt.optString("method")!=intent.getString("method")||
        receipt.optString("receivedDate")!=intent.getString("receivedDate")||receipt.optString("currency")!=intent.getString("currency")||
        receipt.optLong("amountMinor")!=amount||receipt.optLong("activeMinor")!=amount||receipt.optLong("appliedMinor")!=proof.review.assigned)return false
    val active=receipt.financeRows("allocations").filter{it.isNull("reversedAt")}
    return active.size==proof.review.rows.size&&proof.review.rows.all{expected->
        val allocation=posted.financeRows("items").firstOrNull{it.optString("invoiceId")==expected.invoiceId}?.optString("allocationId")
        !allocation.isNullOrBlank()&&active.any{record->record.optString("id")==allocation&&record.optString("invoiceId")==expected.invoiceId&&
            record.optLong("amountMinor")==expected.allocated}
    }
}

@Composable
private fun PaymentForm(model:IdentityViewModel,setup:JSONObject,initial:JSONObject?,openReceipt:(String)->Unit,pending:Boolean,
    onPending:(Boolean)->Unit,onDirty:(Boolean)->Unit,paymentCurrent:Boolean,accountCurrent:()->Boolean,
    recoveryStore:DurableReceiptRecovery,recoveryScopes:List<ReceiptRecoveryScope>){
    val currency=setup.getString("currency")
    val initialCurrency=remember{currency}
    val activeRead by rememberUpdatedState(paymentCurrent&&currency==initialCurrency)
    val today=setup.getString("schoolDate")
    val attempt=remember(recoveryStore,recoveryScopes){MountedReceiptAttempt(recoveryStore,recoveryScopes.single{it.mode==ReceiptRecoveryMode.Advanced},recoveryScopes)}
    val initialMethod=if(setup.getBoolean("cashEnabled"))"cash" else "bank"
    val initialAmount=initial?.takeIf{it.optString("currency")==currency&&it.optString("state")!="cancelled"}
        ?.getLong("balanceMinor")?.takeIf{it>0L}?.let{financePlainAmount(it,currency)}?:""
    var method by remember{mutableStateOf(initialMethod)}
    var date by remember{mutableStateOf(today)}
    var reference by remember{mutableStateOf("")}
    var cashReference by remember{mutableStateOf("CASH-"+UUID.randomUUID())}
    var rows by remember{mutableStateOf(if(initial!=null&&initialAmount.isNotBlank())listOf(initial to initialAmount) else emptyList())}
    var amount by remember{mutableStateOf(initialAmount)}
    var amountEdited by remember{mutableStateOf(false)}
    var verified by remember{mutableStateOf(false)}
    var choose by remember{mutableStateOf(false)}
    var payerAnchor by remember{mutableStateOf<String?>(null)}
    var reviewed by remember{mutableStateOf<NativeAdvancedReview?>(null)}
    var frozenReview by remember{mutableStateOf<NativeAdvancedReview?>(null)}
    var proofPending by remember{mutableStateOf<NativeAdvancedPaymentProof?>(null)}
    var uncertain by remember{mutableStateOf(false)}
    var needsRefresh by remember{mutableStateOf(false)}
    var nativePaymentError by remember{mutableStateOf<Int?>(null)}
    var result by remember{mutableStateOf<JSONObject?>(null)}
    val advancedReceiptFocus=remember{FocusRequester()}
    val reviewFocus=remember{FocusRequester()}
    val min=LocalDate.of(1900,1,1)
    val max=LocalDate.parse(today)
    val currentAnchor=rows.firstOrNull()?.first?.getString("id")
    fun updateRows(next:List<Pair<JSONObject,String>>){
        rows=next
        if(!amountEdited){
            val values=next.map{financeMinor(it.second,currency,minOf(it.first.getLong("balanceMinor"),20_000_000_000_000L))}
            amount=if(next.isNotEmpty()&&values.all{it!=null})financePlainAmount(values.filterNotNull().sum(),currency) else ""
        }
    }
    val prepared=reviewed
    val initialAllocation=if(initialAmount.isEmpty())rows.isEmpty() else rows.size==1&&
        rows[0].first.getString("id")==initial?.getString("id")&&rows[0].second==initialAmount
    SideEffect{onDirty(result==null&&(prepared!=null||frozenReview!=null||proofPending!=null||uncertain||
        amount!=initialAmount||date!=today||method!=initialMethod||reference.isNotEmpty()||verified||!initialAllocation))}
    LaunchedEffect(setup.getBoolean("cashEnabled"),pending,prepared){
        if(!setup.getBoolean("cashEnabled")&&!pending&&prepared==null)method="bank"
    }
    LaunchedEffect(prepared){if(prepared!=null){withFrameNanos{};runCatching{reviewFocus.requestFocus()}}}
    fun reset(){
        result=null;reviewed=null;frozenReview=null;proofPending=null;reference="";payerAnchor=null;amount="";
        cashReference="CASH-"+UUID.randomUUID();amountEdited=false;verified=false;rows=emptyList()
    }
    suspend fun verifyAdvancedReceipt(proof:NativeAdvancedPaymentProof){
        if(!accountCurrent())return
        try{
            val actual=model.financeObject("/finance/receipts/${Uri.encode(proof.posted.getString("id"))}")
            if(!accountCurrent())return
            if(!nativeAdvancedProofMatches(actual,proof)){
                proofPending=null;frozenReview=null;uncertain=true;nativePaymentError=R.string.receipt_proof_mismatch
            }else{
                check(attempt.confirmed())
                proofPending=null;frozenReview=null;nativePaymentError=null;reviewed=null;result=proof.posted
            }
        }catch(error:CancellationException){throw error}
        catch(_:Exception){if(accountCurrent()){proofPending=proof;frozenReview=null;nativePaymentError=R.string.receipt_proof_retry_info}}
    }
    suspend fun refreshAllocations(){
        if(!accountCurrent()||!activeRead)return
        val snapshot=rows
        val updated=mutableListOf<Pair<JSONObject,String>>()
        for((candidate,value) in snapshot){
            val id=candidate.getString("id")
            val fresh=model.financeObject("/finance/invoices/${Uri.encode(id)}")
            if(!accountCurrent())return
            check(fresh.optString("id")==id)
            updated.add(fresh to value)
        }
        if(accountCurrent()){rows=updated;needsRefresh=false;nativePaymentError=null}
    }
    nativePaymentError?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    val confirmed=result
    if(confirmed!=null){
        LaunchedEffect(confirmed){withFrameNanos{};runCatching{advancedReceiptFocus.requestFocus()}}
        Text(isolate(confirmed.getString("receiptNumber"))+" · "+stringResource(receiptStateLabel(confirmed.getString("state"))),
            Modifier.focusRequester(advancedReceiptFocus).focusable().semantics{heading();liveRegion=LiveRegionMode.Polite})
        TextButton(onClick={if(accountCurrent())openReceipt(confirmed.getString("id"))}){Text(stringResource(R.string.receipt_open))}
        TextButton(onClick={reset()}){Text(stringResource(R.string.receipt_record))}
        return
    }
    val proof=proofPending
    if(proof!=null||uncertain){
        if(proof!=null)Submit(!pending,R.string.receipt_proof_retry,success=null,onPendingChange=onPending){verifyAdvancedReceipt(proof)}
        return
    }
    if(prepared!=null){
        val review=frozenReview?:prepared
        Text(stringResource(R.string.fee_preview),Modifier.focusRequester(reviewFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
        Text(stringResource(receiptMethodLabel(review.intent.getString("method")))+" · "+isolate(review.intent.getString("receivedDate")))
        if(review.intent.getString("method")=="bank")Text(stringResource(R.string.receipt_reference)+" · "+isolate(review.intent.getString("externalReceiptRef")))
        FinanceBalanceCard(stringResource(R.string.receipt_total),financeMoney(review.intent.getLong("amountMinor"),currency))
        for(line in review.rows){Text(line.label);Text(financeMoney(line.allocated,currency))}
        TextButton(enabled=!pending&&frozenReview==null,onClick={reviewed=null}){Text(stringResource(R.string.fee_edit))}
        val allowed=paymentCurrent&&currency==initialCurrency&&(frozenReview!=null||
            review.intent.getString("receivedDate")<=today&&(review.intent.getString("method")!="cash"||setup.getBoolean("cashEnabled")))
        Submit(allowed&&!pending,if(frozenReview==null)R.string.receipt_confirm else R.string.receipt_retry_same_payment,success=null,
            modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),onPendingChange=onPending){
            if(!accountCurrent()||!activeRead)return@Submit
            onPending(true);nativePaymentError=null
            try{
                val posted=model.postRecoverableReceipt(attempt,review.intent,accountCurrent)
                if(!accountCurrent())return@Submit
                if(!nativeAdvancedPostingMatches(posted,review)){
                    frozenReview=null;uncertain=true;nativePaymentError=R.string.receipt_proof_mismatch
                }else{
                    // Keep the reviewing Submit mounted while verifying the posted receipt.
                    verifyAdvancedReceipt(NativeAdvancedPaymentProof(posted,review))
                }
            }catch(error:CancellationException){throw error}
            catch(error:HttpFailure){
                if(accountCurrent()){
                    if(error.status>=500||error.status in setOf(408,429)){frozenReview=review;nativePaymentError=R.string.receipt_uncertain_info}
                    else if(attempt.definiteRejection(error.status,error.code)){
                        frozenReview=null
                        if(error.status==409){reviewed=null;needsRefresh=true;nativePaymentError=R.string.conflict}
                        else nativePaymentError=R.string.fee_save_failed
                    }else{frozenReview=null;uncertain=true;nativePaymentError=R.string.receipt_recovery_review}
                }
            }catch(_:Exception){if(accountCurrent()){frozenReview=review;nativePaymentError=R.string.receipt_uncertain_info}}
            finally{onPending(false)}
        }
        return
    }
    val editable=!pending&&paymentCurrent&&initialCurrency==currency
    if(needsRefresh)Submit(editable,R.string.retry,success=null,onPendingChange=onPending){refreshAllocations()}
    FeeNumericField(R.string.receipt_total,amount,editable=editable,decimal=true){amountEdited=true;amount=it.take(24)}
    if(setup.getBoolean("cashEnabled"))FlowRow{
        FilterChip(method=="cash",{method="cash"},enabled=editable,label={Text(stringResource(R.string.receipt_cash))})
        FilterChip(method=="bank",{method="bank"},enabled=editable,label={Text(stringResource(R.string.receipt_bank))})
    }else Text(stringResource(R.string.receipt_bank))
    if(method=="bank")Field(R.string.receipt_reference,reference,editable=editable){reference=it.take(160)}
    PolishDateField(R.string.receipt_date,date,initialMonth=max,enabled=editable,clearable=false,adaptiveDialog=true,allowedDate={it>=min&&it<=max}){
        date=it
    }
    for((index,row) in rows.withIndex())key(row.first.getString("id")){
        FinanceDocumentGroup{
            Text(receiptInvoiceLabel(row.first))
            FeeNumericField(R.string.receipt_allocation_amount,row.second,editable=editable,decimal=true){value->
                updateRows(rows.mapIndexed{i,existing->if(i==index)existing.first to value.take(24) else existing})
            }
            TextButton(enabled=editable,onClick={choose=false;updateRows(rows.filterIndexed{i,_->i!=index})}){Text(stringResource(R.string.fee_remove_line))}
        }
    }
    TextButton(enabled=editable&&rows.size<100,onClick={choose=payerAnchor!=currentAnchor||!choose;payerAnchor=currentAnchor}){Text(stringResource(R.string.receipt_optional_invoice))}
    if(choose&&payerAnchor==currentAnchor&&editable)key(payerAnchor){
        ReceiptInvoicePicker(model,currency,rows.map{it.first.getString("id")}.toSet(),payerAnchor = payerAnchor){invoice->
            val id=invoice.getString("id")
            if(accountCurrent()&&payerAnchor==rows.firstOrNull()?.first?.getString("id")&&rows.none{it.first.getString("id")==id}&&rows.size<100&&
                invoice.getString("currency")==currency&&invoice.optLong("balanceMinor")>0&&invoice.optString("state")!="cancelled"){
                updateRows(rows+(invoice to financePlainAmount(invoice.getLong("balanceMinor"),currency)));choose=false
            }
        }
    }
    FilterChip(verified,{verified=!verified},enabled=editable,label={Text(stringResource(R.string.receipt_confirmed_external))})
    val allocations=rows.map{(invoice,value)->financeMinor(value,currency,minOf(invoice.getLong("balanceMinor"),20_000_000_000_000L))}
    val totalAssigned=allocations.filterNotNull().sum()
    val minor=financeMinor(amount,currency,100_000_000_000_000L)
    val ref=if(method=="cash")cashReference else reference.trim()
    val dateValid=validFinanceDate(date)&&date>=min.toString()&&date<=today
    val validRows=rows.isNotEmpty()&&rows.size<=100&&rows.all{(invoice,_)->invoice.getString("currency")==currency&&invoice.optString("state")!="cancelled"}
    val ready=editable&&!needsRefresh&&minor!=null&&verified&&(method!="cash"||setup.getBoolean("cashEnabled"))&&ref.isNotEmpty()&&
        ref.none{it.isISOControl()||Character.getType(it)==Character.FORMAT.toInt()}&&dateValid&&validRows&&allocations.all{it!=null}&&totalAssigned==minor
    if(minor!=null&&totalAssigned!=minor)Text(stringResource(R.string.receipt_exact_allocation),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    SchoolButton(stringResource(R.string.fee_preview),enabled=ready,variant=SchoolButtonVariant.Primary,modifier=Modifier.fillMaxWidth(),onClick={
        if(ready){
            val input=JSONObject().put("externalReceiptRef",ref).put("receivedDate",date).put("method",method).put("currency",currency).put("amountMinor",minor).put("verified",true)
            val exact=rows.mapIndexed{index,row->NativeAdvancedAllocation(row.first.getString("id"),row.first.getInt("revision"),
                row.first.getLong("balanceMinor"),requireNotNull(allocations[index]),receiptInvoiceLabel(row.first))}
            if(exact.isNotEmpty())input.put("allocations",JSONArray().apply{exact.forEach{row->
                put(JSONObject().put("invoiceId",row.invoiceId).put("invoiceRevision",row.revision).put("amountMinor",row.allocated))
            }})
            reviewed=NativeAdvancedReview(input,exact);nativePaymentError=null;choose=false
        }
    })
}

@Composable
internal fun ReceiptInvoicePicker(
    model: IdentityViewModel, currency: String, excluded: Set<String> = emptySet(), payerAnchor: String? = null, pick: (JSONObject) -> Unit,
) {
    var month by remember { mutableStateOf("") }
    var value by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    Field(R.string.receipt_invoice_search, value) { value = it.take(100) }
    Field(R.string.fee_month, month) { month = financeDigits(it).take(7) }
    Button(onClick = { search = value.trim() }) { Text(stringResource(R.string.fee_search)) }
    val byMonth = if (validBillingMonth(month)) "&period=$month" else ""
    val byPayer = payerAnchor?.let { "&payerInvoice=${Uri.encode(it)}" } ?: ""
    academicPages(model, "/finance/invoices?limit=20&q=${Uri.encode(search)}&state=open$byMonth$byPayer", model.attendanceNetworkRevision) { rows ->
        for (row in rows.filter { it.getString("currency") == currency && it.getLong("balanceMinor") > 0L && it.getString("id") !in excluded }) {
            HorizontalDivider()
            Text(receiptInvoiceLabel(row))
            Text(isolate(row.getString("payerName")))
            Text(financeMoney(row.getLong("balanceMinor"), currency))
            TextButton(onClick = { pick(row) }) { Text(stringResource(R.string.receipt_choose_invoice)) }
        }
    }
}

internal fun receiptInvoiceLabel(row: JSONObject): String =
    pupilFinanceLabel(row) + " · " + isolate(row.getString("invoiceNumber")) + " · " + isolate(row.getString("period"))

internal fun receiptMethodLabel(method: String) = if (method == "cash") R.string.receipt_cash else R.string.receipt_bank
internal fun receiptStateLabel(state: String) = when (state) {
    "needs_matching" -> R.string.receipt_needs_matching
    "voided" -> R.string.receipt_voided
    else -> R.string.receipt_allocated_status
}
