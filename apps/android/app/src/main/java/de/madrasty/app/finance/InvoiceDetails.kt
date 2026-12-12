package de.madrasty.app.finance

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolSubmit
import de.madrasty.app.ui.SkeletonRegion
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.style.TextAlign
import de.madrasty.app.ui.formatMoney
import de.madrasty.app.ui.formatSchoolDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
import de.madrasty.app.comms.StartConversation
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.isolate
import org.json.JSONObject

@Composable
internal fun InvoiceDetails(
    model: IdentityViewModel, id: String?, student: String?, period: String?,
    open: (String) -> Unit, thread: (String) -> Unit, receipt: (String) -> Unit, payment: ((String) -> Unit)?, close: () -> Unit, issue: (() -> Unit)? = null, overview: ((String?,String?) -> Unit)? = null,
    initialState:String="",openFromList:((String,String?,String?,String)->Unit)?=null,family:String?=null,automaticBilling:(()->Unit)?=null,
    retainListContext:((String?,String?,String)->Unit)?=null,
) {
    val guardian=model.session?.actor?.persona == Persona.Guardian
    FinancePage(if(guardian&&id!=null) R.string.parent_invoice_detail else if(guardian) R.string.parent_finance else R.string.fee_invoices, close, compact = guardian) {
        if (id != null) {
            var refresh by remember(id) { mutableIntStateOf(0) }
            val details = academicRead("/finance/invoices/$id", model.attendanceNetworkRevision + refresh) { model.financeObject(it) }
            AsyncSurface(details,SkeletonShape.Detail) { item ->
                InvoiceDocument(model, item, thread, receipt, payment)
                key(item.getInt("revision")) { InvoiceCorrectionPanel(model, item, open) { refresh++ } }
            }
        } else {
            if(issue!=null) Button(onClick=issue){Text(stringResource(R.string.fee_issue))}
            if(automaticBilling!=null)TextButton(onClick=automaticBilling){Text(stringResource(R.string.finance_auto))}
            InvoiceList(model, student, period, open, payment,overview,initialState,openFromList,family,retainListContext)
        }
    }
}

@Composable
private fun InvoiceList(model: IdentityViewModel, student: String?, period: String?, open: (String) -> Unit, payment: ((String) -> Unit)?,overview:((String?,String?)->Unit)?=null,initialState:String="",openFromList:((String,String?,String?,String)->Unit)?=null,family:String?=null,retainListContext:((String?,String?,String)->Unit)?=null) {
    var month by remember(period) { mutableStateOf(period.orEmpty()) }
    var selectedStudent by remember(student) { mutableStateOf(student) }
    var state by remember(initialState) { mutableStateOf(initialState) }
    fun retainCaller(){retainListContext?.invoke(selectedStudent,month.takeIf(::validBillingMonth),state)}
    if(overview!=null)ParentFinanceTabs(false){overview(selectedStudent,month.takeIf(::validBillingMonth))}
    val guardian=model.session?.actor?.persona==Persona.Guardian
    if(guardian)FinanceMonthPicker(month){month=it}else Field(R.string.fee_month, month) { month = financeDigits(it).take(7) }
    var showFilters by remember { mutableStateOf(false) }
    if(guardian) Box{
        val statuses=mapOf("" to R.string.fee_all_states,"open" to R.string.parent_finance_open,"unpaid" to R.string.fee_unpaid,"partial" to R.string.fee_partial,"paid" to R.string.fee_paid,"cancelled" to R.string.fee_cancelled)
        TextButton(onClick={showFilters=true}){Text(stringResource(statuses[state]?:R.string.fee_all_states)+" ▾")}
        DropdownMenu(expanded=showFilters,onDismissRequest={showFilters=false}){statuses.forEach{(key,title)->DropdownMenuItem(text={Text(stringResource(title))},onClick={state=key;showFilters=false})}}
    } else TextButton(onClick = { showFilters = !showFilters }) { Text(stringResource(R.string.finance_filters)) }
    if (!guardian && showFilters) FlowRow {
        FilterChip(state.isEmpty(), { state = "" }, label = { Text(stringResource(R.string.fee_all_states)) })
        for ((key, title) in invoiceStates) {
            FilterChip(state == key, { state = key }, label = { Text(stringResource(title)) })
        }
    }
    if(guardian)FinanceScopePicker(model,selectedStudent){selectedStudent=it}
    val filter = buildString {
        if(!guardian)family?.let{append("&familyId=").append(android.net.Uri.encode(it))}
        selectedStudent?.let { append("&studentId=").append(it) }
        if (validBillingMonth(month)) append("&period=").append(month)
        if (state.isNotEmpty()) append("&state=").append(state)
    }
    SkeletonRegion(SkeletonShape.Records) {
        academicPages(model, "/finance/invoices?limit=25$filter", model.attendanceNetworkRevision) { rows ->
            if (model.session?.actor?.persona == Persona.Guardian && rows.isNotEmpty()) {
                PolishGroup {
                    rows.forEachIndexed { index, item ->
                        if (index > 0) HorizontalDivider()
                        ParentInvoiceRow(item){val id=item.getString("id");if(openFromList!=null)openFromList(id,selectedStudent,month.takeIf(::validBillingMonth),state)else open(id)}
                    }
                }
            } else for (item in rows) {
                HorizontalDivider()
                val stateLabel = invoiceStates.getValue(item.getString("state"))
                FinanceRecordRow(
                    title = isolate(item.getString("studentName")),
                    subtitle = isolate(item.getString("period")) + " · " + isolate(item.getString("invoiceNumber")),
                    amount = financeMoney(item.getLong("balanceMinor").takeIf { it > 0L } ?: item.getLong("totalMinor"), item.getString("currency")),
                    status = stringResource(stateLabel),
                    onClick = { retainCaller(); open(item.getString("id")) },
                )
                if (payment != null && item.getLong("balanceMinor") > 0L && item.getString("state") != "cancelled") {
                    TextButton(onClick = { retainCaller(); payment(item.getString("id")) }) { Text(stringResource(R.string.receipt_record)) }
                }
            }
        }
    }
}

@Composable
private fun InvoiceDocument(model: IdentityViewModel, item: JSONObject, thread: (String) -> Unit, receipt: (String) -> Unit, payment: ((String) -> Unit)?) {
    val currency = item.getString("currency")
    val guardian = model.session?.actor?.persona == Persona.Guardian
    var snapshot by remember(item.getString("id")) { mutableStateOf(false) }
    val status = stringResource(invoiceStates.getValue(item.getString("state")))
    val kind = if (item.optString("pricingSource") == "custom_monthly") R.string.fee_custom_monthly else if (item.getString("kind") == "monthly") R.string.fee_monthly else R.string.fee_manual
    val payable=item.getLong("balanceMinor")>0L&&item.getString("state")!="cancelled"
    if (guardian) {
        val locale=LocalConfiguration.current.locales[0]
        fun amount(key:String)=isolate(formatMoney(item.getLong(key),currency,locale))
        val date=isolate(formatSchoolDate(item.getString("dueDate"),locale))
        val period=isolate(YearMonth.parse(item.getString("period")).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale)))
        PolishGroup {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(stringResource(R.string.parent_invoice_balance), style = MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.onSurfaceVariant)
                Text(amount("balanceMinor"), style = MaterialTheme.typography.headlineMedium)
                FlowRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                    Text(status, style = MaterialTheme.typography.bodySmall)
                    Text(stringResource(R.string.parent_invoice_due)+" "+date,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            FinancePdfButton(model,"invoices",item.getString("id"),item.getString("invoiceNumber"),grouped=true)
        }
        InvoiceSectionHeading(R.string.parent_invoice_positions)
        PolishGroup {
            item.financeRows("lines").forEachIndexed{index,line->
                if(index>0)HorizontalDivider(Modifier.padding(horizontal=14.dp))
                InvoiceValueRow(isolate(line.getString(if(locale.language=="ar")"titleAr" else "titleDe")),isolate(formatMoney(line.getLong("amountMinor"),currency,locale)))
            }
            HorizontalDivider(Modifier.padding(horizontal=14.dp))
            InvoiceValueRow(stringResource(R.string.parent_invoice_total),amount("totalMinor"),true)
            HorizontalDivider(Modifier.padding(horizontal=14.dp))
            InvoiceValueRow(stringResource(R.string.parent_invoice_allocated),amount("allocatedMinor"))
        }
        val instructions=item.optJSONObject("paymentInstructions")
        if(payable&&instructions!=null){
            InvoiceSectionHeading(R.string.finance_transfer)
            FinanceDocumentGroup { TransferDetails(instructions,showTitle=false) }
        }else if(payable){
            Text(stringResource(R.string.parent_invoice_cash),style=MaterialTheme.typography.bodySmall)
        }
        InvoiceSectionHeading(R.string.parent_invoice_information)
        PolishGroup {
            InvoiceIdentityRow(stringResource(R.string.parent_invoice_student),isolate(item.getString("studentName"))+" · "+isolate(item.getString("studentNumber")))
            HorizontalDivider(Modifier.padding(horizontal=14.dp))
            InvoiceIdentityRow(stringResource(R.string.parent_invoice_number),isolate(item.getString("invoiceNumber")))
            HorizontalDivider(Modifier.padding(horizontal=14.dp))
            InvoiceIdentityRow(stringResource(R.string.fee_payer),isolate(item.getString("payerName")))
            HorizontalDivider(Modifier.padding(horizontal=14.dp))
            InvoiceIdentityRow(stringResource(R.string.fee_month),period+" · "+stringResource(kind))
        }
        ConfirmedAt(item.getString("issuedAt"))
    } else {
        Text(isolate(item.getString("studentName")), style = MaterialTheme.typography.titleLarge)
        FinanceBalanceCard(stringResource(R.string.fee_balance), financeMoney(item.getLong("balanceMinor"),currency))
        Text(isolate(item.getString("invoiceNumber")), style = MaterialTheme.typography.bodyMedium)
        FinancePdfButton(model,"invoices",item.getString("id"),item.getString("invoiceNumber"))
        Text(pupilFinanceLabel(item))
        Text(isolate(item.getString("period")) + " · " + stringResource(kind))
        Text(stringResource(R.string.fee_payer) + " · " + isolate(item.getString("payerName")))
        Text(stringResource(R.string.fee_due) + " · " + isolate(item.getString("dueDate")))
        Text(status)
        ConfirmedAt(item.getString("issuedAt"))
        FeeLineSummary(item.financeRows("lines"), currency)
        Text(stringResource(R.string.fee_total) + " · " + financeMoney(item.getLong("totalMinor"), currency))
        Text(stringResource(R.string.fee_allocated) + " · " + financeMoney(item.getLong("allocatedMinor"), currency))
        item.optJSONObject("paymentInstructions")?.let { TransferDetails(it) }
    }
    if(!guardian){
        TextButton(onClick = { snapshot = !snapshot }) { Text(stringResource(R.string.fee_snapshot)) }
        if (snapshot) item.optJSONObject("issueInstructions")?.let { TransferDetails(it) }
    }
    val receipts = item.getJSONArray("receiptIds")
    for (index in 0 until receipts.length()) {
        TextButton(onClick = { receipt(receipts.getString(index)) }) { Text(stringResource(R.string.receipt_open) + " " + (index + 1)) }
    }
    if (payment != null && item.getLong("balanceMinor") > 0L) {
        TextButton(onClick = { payment(item.getString("id")) }) { Text(stringResource(R.string.receipt_record)) }
    }
    if (item.getBoolean("canInquire")) {
        StartConversation(model, "office", "accounts", "invoice", item.getString("id"), R.string.fee_ask, thread)
    }
}

@Composable
private fun InvoiceSectionHeading(label:Int){
    Text(stringResource(label),modifier=Modifier.padding(start=4.dp,top=10.dp),style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun InvoiceValueRow(label:String,value:String,total:Boolean=false){
    Row(Modifier.fillMaxWidth().heightIn(min=56.dp).padding(horizontal=12.dp,vertical=8.dp),horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment=Alignment.CenterVertically){
        Text(label,Modifier.weight(1f),style=MaterialTheme.typography.bodyMedium)
        Text(value,Modifier.weight(.8f),style=if(total)MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyMedium,textAlign=TextAlign.End,color=if(total)MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun InvoiceIdentityRow(label:String,value:String){
    Column(Modifier.fillMaxWidth().padding(horizontal=14.dp,vertical=10.dp),verticalArrangement=Arrangement.spacedBy(3.dp)){
        Text(label,style=MaterialTheme.typography.bodyMedium)
        SelectionContainer { Text(value,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}

private val invoiceStates = mapOf(
    "unpaid" to R.string.fee_unpaid, "partial" to R.string.fee_partial,
    "paid" to R.string.fee_paid, "cancelled" to R.string.fee_cancelled,
)

@Composable
private fun InvoiceCorrectionPanel(model: IdentityViewModel, item: JSONObject, openInvoice: (String) -> Unit, refresh: () -> Unit) {
    val options = item.optJSONObject("correction") ?: return
    var expanded by remember { mutableStateOf(false) }
    var reason by remember { mutableStateOf("") }
    val attempts = remember { mutableMapOf<String, Pair<String, String>>() }
    TextButton(onClick = { expanded = !expanded }) { Text(stringResource(R.string.finance_invoice_correction)) }
    if (!expanded) return
    if(options.optBoolean("canCancel")||options.optBoolean("canReissue"))ActiveTask()
    options.optString("reason").takeIf { !options.isNull("reason") && it.isNotBlank() }?.let { Text(isolate(it)) }
    options.optString("replacementId").takeIf { !options.isNull("replacementId") && it.isNotBlank() }?.let { id ->
        TextButton(onClick = { openInvoice(id) }) { Text(stringResource(R.string.finance_replacement_open)) }
    }
    if (options.optBoolean("canCancel")) {
        Text(stringResource(R.string.finance_cancel_hint))
        Field(R.string.receipt_reason, reason) { reason = it.take(500) }
        SchoolSubmit(reason.trim().length >= 3, R.string.finance_cancel_invoice, success = null) {
            model.schoolCommand(attempts, "/finance/invoices/${item.getString("id")}/corrections", "POST",
                JSONObject().put("kind", "cancel").put("revision", item.getInt("revision")).put("reason", reason.trim()))
            refresh()
        }
    }
    if (options.optBoolean("canReissue")) {
        Text(stringResource(R.string.finance_reissue_hint))
        SchoolSubmit(true, R.string.finance_reissue_invoice, success = null) {
            val result = model.schoolCommand(attempts, "/finance/invoices/${item.getString("id")}/corrections", "POST",
                JSONObject().put("kind", "reissue").put("revision", item.getInt("revision")))
            openInvoice(result.getString("id"))
        }
    }
}
