package de.madrasty.app.finance

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ActiveTask
import android.net.Uri
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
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
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.isolate
import org.json.JSONObject
import org.json.JSONArray
import java.util.UUID

@Composable
internal fun RecordPayment(
    model: IdentityViewModel, invoiceId: String?, openReceipt: (String) -> Unit, openQueue: () -> Unit, close: () -> Unit,
) {
    ActiveTask()
    var pending by remember(invoiceId) { mutableStateOf(false) }
    var dirty by remember(invoiceId) { mutableStateOf(false) }
    var discard by remember(invoiceId) { mutableStateOf<(() -> Unit)?>(null) }
    fun requestExit(action: () -> Unit) {
        if(pending)return
        if(dirty)discard=action else action()
    }
    FinancePage(R.string.receipt_record, { requestExit(close) }) {
        if(invoiceId == null) TextButton(enabled = !pending, onClick = { requestExit(openQueue) }) { Text(stringResource(R.string.receipt_queue)) }
        var advanced by remember(invoiceId) { mutableStateOf(false) }
        val options = academicRead("/finance/receipt-options", 0) { model.financeObject(it) }
        AsyncSurface(options) { setup ->
            if (invoiceId == null) PaymentForm(model,setup,null,openReceipt,pending,{pending=it},{dirty=it})
            else {
                val invoice = academicRead("/finance/invoices/$invoiceId", 0) { model.financeObject(it) }
                AsyncSurface(invoice) { selected ->
                    if(advanced) PaymentForm(model,setup,selected,openReceipt,pending,{pending=it},{dirty=it})
                    else SimpleInvoicePayment(model,setup,selected,openReceipt,pending,{pending=it},{dirty=it}){requestExit{advanced=true}}
                }
            }
        }
    }
    discard?.let { action ->
        // The separate Android dialog window must not override app language.
        val prompt=stringResource(R.string.publish_unsaved_changes)
        val confirm=stringResource(R.string.publish_discard_changes)
        val cancel=stringResource(R.string.cancel)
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
            dismissButton={TextButton(onClick={discard=null}){Text(cancel)}},
        )
    }
}


@Composable
private fun SimpleInvoicePayment(model: IdentityViewModel, setup: JSONObject, initial: JSONObject, openReceipt: (String) -> Unit, pending: Boolean, onPending: (Boolean) -> Unit, onDirty: (Boolean) -> Unit, openAdvanced: () -> Unit) {
    val currency=initial.getString("currency")
    val today=setup.getString("schoolDate")
    val outstanding=initial.getLong("balanceMinor")
    val attempts=remember(initial.getString("id")){mutableMapOf<String,Pair<String,String>>()}
    val initialMethod=if(setup.getBoolean("cashEnabled"))"cash" else "bank"
    val initialAmount=financePlainAmount(outstanding,currency)
    var method by remember {mutableStateOf(initialMethod)}
    var date by remember(today){mutableStateOf(today)}
    var reference by remember {mutableStateOf("")}
    val cashReference=remember(initial.getString("id")){"CASH-"+UUID.randomUUID()}
    var amount by remember(initial.getString("id")){mutableStateOf(initialAmount)}
    var result by remember(initial.getString("id")){mutableStateOf<JSONObject?>(null)}
    val receipt=result
    val unavailable=outstanding<=0L||initial.getString("state")=="cancelled"||currency!=setup.getString("currency")
    SideEffect{onDirty(receipt==null&&!unavailable&&(amount!=initialAmount||date!=today||method!=initialMethod||reference.isNotEmpty()))}
    if(receipt!=null){
        Text(stringResource(R.string.receipt_recorded))
        val items=receipt.optJSONArray("items")
        val item=(0 until (items?.length()?:0)).mapNotNull{items?.optJSONObject(it)}.firstOrNull{it.optString("invoiceId")==initial.getString("id")}
        item?.let{
            val balance=it.getLong("balanceMinor")
            FinanceBalanceCard(stringResource(if(balance==0L)R.string.fee_paid else R.string.fee_partial),financeMoney(balance,currency))
        }
        TextButton(onClick={openReceipt(receipt.getString("id"))}){Text(stringResource(R.string.receipt_open))}
        return
    }
    if(unavailable){
        Text(stringResource(R.string.receipt_simple_unavailable))
        return
    }
    Text(receiptInvoiceLabel(initial))
    FinanceBalanceCard(stringResource(R.string.fee_balance),financeMoney(outstanding,currency))
    val focus=LocalFocusManager.current
    val keyboard=LocalSoftwareKeyboardController.current
    OutlinedTextField(amount,{amount=it.take(24)},modifier=Modifier.fillMaxWidth(),
        label={Text(stringResource(R.string.receipt_received_amount))},singleLine=true,shape=SchoolInputShape(),
        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal,imeAction=ImeAction.Done),
        keyboardActions=KeyboardActions(onDone={focus.clearFocus()}))
    val minor=financeMinor(amount,currency,minOf(outstanding,20_000_000_000_000L))
    if(minor==null||minor<=0L)Text(stringResource(R.string.receipt_simple_invalid_amount))
    if(setup.getBoolean("cashEnabled")){
        FlowRow {
            FilterChip(method=="cash",{method="cash"},label={Text(stringResource(R.string.receipt_cash))})
            FilterChip(method=="bank",{method="bank"},label={Text(stringResource(R.string.receipt_bank))})
        }
    }else Text(stringResource(R.string.receipt_bank))
    val ref=if(method=="cash")cashReference else reference.trim()
    val refValid=ref.isNotEmpty()&&ref.none{it.isISOControl()||Character.getType(it)==Character.FORMAT.toInt()}
    if(method=="bank"){
        Field(R.string.receipt_reference,reference){reference=it.take(160)}
        if(!refValid)Text(stringResource(R.string.receipt_simple_invalid_reference))
    }
    Field(R.string.receipt_date,date){date=financeDigits(it).take(10)}
    val dateValid=validFinanceDate(date)&&date>="1900-01-01"&&date<=today
    if(!dateValid)Text(stringResource(R.string.receipt_simple_invalid_date))
    val ready=minor!=null&&minor>0L&&refValid&&dateValid
    SchoolSubmit(ready,R.string.receipt_confirm_payment,success=null,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
        // A confirmed touch must not return focus to the amount field and
        // reopen the IME when the button becomes disabled during the write.
        focus.clearFocus(force=true)
        keyboard?.hide()
        val input=JSONObject().put("externalReceiptRef",ref).put("receivedDate",date).put("method",method).put("currency",currency).put("amountMinor",minor).put("verified",true)
            .put("allocations",JSONArray().put(JSONObject().put("invoiceId",initial.getString("id")).put("invoiceRevision",initial.getInt("revision")).put("amountMinor",minor)))
        onPending(true)
        try { result=model.schoolCommand(attempts,"/finance/receipts","POST",input) }
        finally { onPending(false) }
    }
    TextButton(enabled=!pending,onClick=openAdvanced){Text(stringResource(R.string.receipt_simple_advanced))}
}

@Composable
private fun PaymentForm(model: IdentityViewModel, setup: JSONObject, initial: JSONObject?, openReceipt: (String) -> Unit, pending: Boolean, onPending: (Boolean) -> Unit, onDirty: (Boolean) -> Unit) {
    val currency=setup.getString("currency")
    val today=setup.getString("schoolDate")
    val attempts=remember { mutableMapOf<String,Pair<String,String>>() }
    val initialMethod=if(setup.getBoolean("cashEnabled"))"cash" else "bank"
    val initialAmount=initial?.getLong("balanceMinor")?.takeIf{it>0L}?.let{financePlainAmount(it,currency)}?:""
    var method by remember { mutableStateOf(initialMethod) }
    var date by remember(today) { mutableStateOf(today) }
    var reference by remember { mutableStateOf("") }
    var cashReference by remember { mutableStateOf("CASH-"+UUID.randomUUID()) }
    var rows by remember(initial) { mutableStateOf(initial?.takeIf{it.getLong("balanceMinor")>0L}?.let{listOf(it to financePlainAmount(it.getLong("balanceMinor"),currency))}?:emptyList()) }
    var amount by remember(initial) { mutableStateOf(initialAmount) }
    var amountEdited by remember(initial) { mutableStateOf(false) }
    var verified by remember { mutableStateOf(false) }
    var choose by remember { mutableStateOf(false) }
    var payerAnchor by remember { mutableStateOf<String?>(null) }
    var review by remember { mutableStateOf<JSONObject?>(null) }
    var result by remember { mutableStateOf<JSONObject?>(null) }
    fun updateRows(next: List<Pair<JSONObject,String>>) {
        rows=next
        if(!amountEdited){
            val values=next.map { financeMinor(it.second,currency,it.first.getLong("balanceMinor")) }
            amount=if(next.isNotEmpty()&&values.all{it!=null}) financePlainAmount(values.filterNotNull().sum(),currency) else ""
        }
    }
    val prepared=review
    val initialAllocation=if(initialAmount.isEmpty())rows.isEmpty() else rows.size==1&&
        rows[0].first.getString("id")==initial?.getString("id")&&rows[0].second==initialAmount
    SideEffect{onDirty(result==null&&(prepared!=null||amount!=initialAmount||date!=today||method!=initialMethod||
        reference.isNotEmpty()||verified||!initialAllocation))}
    result?.let { receipt ->
        Text(isolate(receipt.getString("receiptNumber"))+" · "+stringResource(receiptStateLabel(receipt.getString("state"))))
        TextButton(onClick={openReceipt(receipt.getString("id"))}) {Text(stringResource(R.string.receipt_open))}
    }
    if(prepared!=null){
        Text(stringResource(receiptMethodLabel(method))+" · "+isolate(date))
        FinanceBalanceCard(stringResource(R.string.receipt_total),financeMoney(prepared.getLong("amountMinor"),currency))
        for((invoice,value) in rows){Text(receiptInvoiceLabel(invoice));Text(isolate(value))}
        TextButton(enabled=!pending,onClick={review=null}) {Text(stringResource(R.string.fee_edit))}
        SchoolSubmit(true,R.string.receipt_confirm,success=null,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
            onPending(true)
            try {
                result=model.schoolCommand(attempts,"/finance/receipts","POST",prepared)
                review=null;reference="";cashReference="CASH-"+UUID.randomUUID();amount="";amountEdited=false;verified=false;rows=emptyList();payerAnchor=null
            } finally { onPending(false) }
        }
        return
    }
    Field(R.string.receipt_total,amount){amountEdited=true;amount=it.take(24)}
    if(setup.getBoolean("cashEnabled")){
        FlowRow {
            FilterChip(method=="cash",{method="cash"},label={Text(stringResource(R.string.receipt_cash))})
            FilterChip(method=="bank",{method="bank"},label={Text(stringResource(R.string.receipt_bank))})
        }
    }else Text(stringResource(R.string.receipt_bank))
    if(method=="bank")Field(R.string.receipt_reference,reference){reference=it.take(160)}
    Field(R.string.receipt_date,date){date=financeDigits(it).take(10)}
    for((index,row) in rows.withIndex()){
        Text(receiptInvoiceLabel(row.first))
        Field(R.string.receipt_allocation_amount,row.second){value->updateRows(rows.mapIndexed{i,r->if(i==index)r.first to value.take(24) else r})}
        TextButton(onClick={updateRows(rows.filterIndexed{i,_->i!=index})}){Text(stringResource(R.string.fee_remove_line))}
    }
    TextButton(onClick={val anchor=rows.firstOrNull()?.first?.getString("id");choose=payerAnchor!=anchor||!choose;payerAnchor=anchor}){Text(stringResource(R.string.receipt_optional_invoice))}
    if(rows.isNotEmpty())TextButton(onClick={val id=rows.first().first.getString("id");choose=!choose||payerAnchor!=id;payerAnchor=id}){Text(stringResource(R.string.receipt_same_payer))}
    if(choose)androidx.compose.runtime.key(payerAnchor){ReceiptInvoicePicker(model,currency,rows.map{it.first.getString("id")}.toSet(),payerAnchor = payerAnchor){ invoice->
        updateRows(rows+(invoice to financePlainAmount(invoice.getLong("balanceMinor"),currency)))
        choose=false
    }}
    FilterChip(verified,{verified=!verified},label={Text(stringResource(R.string.receipt_confirmed_external))})
    val allocations=rows.map{(invoice,value)->financeMinor(value,currency,invoice.getLong("balanceMinor"))}
    val minor=financeMinor(amount,currency,100_000_000_000_000)
    val ref=if(method=="cash")cashReference else reference.trim()
    val ready=minor!=null&&verified&&ref.isNotEmpty()&&ref.none{it.isISOControl()||Character.getType(it)==Character.FORMAT.toInt()}&&validFinanceDate(date)&&date>="1900-01-01"&&date<=today&&allocations.all{it!=null}&&allocations.filterNotNull().sum()<=minor
    SchoolButton(stringResource(R.string.fee_preview),enabled=ready,variant=SchoolButtonVariant.Primary,modifier=Modifier.fillMaxWidth(),onClick={
        val input=JSONObject().put("externalReceiptRef",ref).put("receivedDate",date).put("method",method).put("currency",currency).put("amountMinor",minor).put("verified",true)
        if(rows.isNotEmpty())input.put("allocations",JSONArray().apply{rows.forEachIndexed{i,row->put(JSONObject().put("invoiceId",row.first.getString("id")).put("invoiceRevision",row.first.getInt("revision")).put("amountMinor",allocations[i]))}})
        review=input;result=null;choose=false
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
