package de.madrasty.app.finance

import de.madrasty.app.ui.SkeletonRegion
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.runtime.key
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
import de.madrasty.app.academics.string
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.records
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException

private data class ReportFilters(
    val period: String = "", val classId: String? = null, val student: String? = null,
    val asOf: String = "", val dateFrom: String = "", val dateThrough: String = "", val status: String = "",
) {
    fun query(cutoff: String? = null): String =
        listOf("period" to period, "classId" to classId, "studentId" to student, "asOf" to asOf,
            "receivedFrom" to dateFrom, "receivedThrough" to dateThrough, "status" to status, "cutoff" to cutoff)
            .mapNotNull { (key, value) -> value?.takeIf { it.isNotBlank() }?.let { "$key=${Uri.encode(it)}" } }
            .joinToString("&")

    fun valid(today: String?): Boolean =
        (period.isEmpty() || validBillingMonth(period)) && (asOf.isEmpty() || validFinanceDate(asOf) && (today == null || asOf <= today)) &&
            (dateFrom.isEmpty() || validFinanceDate(dateFrom)) && (dateThrough.isEmpty() || validFinanceDate(dateThrough)) &&
            (dateFrom.isEmpty() || dateThrough.isEmpty() || dateFrom <= dateThrough)
}

/** Retain confirmed summaries only within the same active actor and exact filter query. */
@Composable
private fun financeSummaryRead(model: IdentityViewModel, path: String, version: Int): AsyncState<JSONObject> {
    val actor = model.session?.actor
    var retry by remember(model, actor, path) { mutableIntStateOf(0) }
    var state by remember(model, actor, path) { mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading()) }
    LaunchedEffect(model, actor, path, version, retry) {
        if (actor == null) {
            state = AsyncState.Forbidden()
            return@LaunchedEffect
        }
        val last = (state as? AsyncState.WithContent)?.content
        val confirmedAt = last?.optString("cutoff")?.takeIf { it.isNotBlank() }
        val again: () -> Unit = { retry++ }
        fun failure(transient: Boolean): AsyncState<JSONObject> =
            if (transient && last != null && confirmedAt != null) AsyncState.Stale(last, confirmedAt, again)
            else AsyncState.Error(again)
        state = if (last == null) AsyncState.InitialLoading() else AsyncState.Refreshing(last, confirmedAt)
        state = try {
            AsyncState.Ready(model.financeObject(path))
        } catch (error: CancellationException) {
            throw error
        } catch (error: HttpFailure) {
            if (error.status in setOf(401, 403, 404)) AsyncState.Forbidden()
            else failure(error.status in 500..599 || error.status in setOf(408, 429))
        } catch (_: IOException) {
            failure(true)
        } catch (_: Exception) {
            failure(false)
        }
    }
    return state
}

@Composable
internal fun FinanceReports(
    model: IdentityViewModel, initialStudent: String?, staff: Boolean,
    openInvoice: (String) -> Unit, openReceipt: (String) -> Unit, openMatching: () -> Unit, close: () -> Unit, openInvoices: (String?, String?) -> Unit,
    openBilling: (() -> Unit)? = null, initialPeriod:String?=null, switchInvoices:((String?,String?)->Unit)?=null,
    openPreviewInvoice:((String,String?,String?)->Unit)?=null,
    retainedMonth: String? = null, retainMonth: ((String) -> Unit)? = null,
) {
    var filters by remember(initialStudent,initialPeriod) {
        mutableStateOf(ReportFilters(student=initialStudent,period=retainedMonth ?: initialPeriod.orEmpty()))
    }
    var draft by remember(initialStudent,initialPeriod) { mutableStateOf(filters) }
    var version by remember { mutableIntStateOf(0) }
    var showFilters by remember { mutableStateOf(false) }
    val read = financeSummaryRead(model, "/finance/reports/summary?${filters.query()}", version)
    FinancePage(if (staff) R.string.finance_report_title else R.string.parent_finance, close, compact = !staff) {
        if(!staff){
            ParentFinanceTabs(true){(switchInvoices?:openInvoices)(filters.student,filters.period.ifBlank{null})}
            FinanceMonthPicker(filters.period){value->draft=draft.copy(period=value);filters=draft;if(filters.student==initialStudent)retainMonth?.invoke(value);version++}
            FinanceScopePicker(model,filters.student){student->draft=draft.copy(student=student);filters=draft;version++}
        }
        if(staff && openBilling!=null){
            val billing=academicRead("/finance/automatic-billing",version){model.financeObject(it)}
            AsyncSurface(billing){settings->
                val count=settings.optJSONArray("payerIssues")?.length()?:0
                if(count>0) TextButton(onClick=openBilling){Text(stringResource(R.string.finance_payer_issues,count))}
            }
        }
        AsyncSurface(read,SkeletonShape.Finance) { data ->
            if (data.getString("scope") == "payer") {
                FinancePayerSummary(data.financeRows("totals"))
                Text(stringResource(R.string.finance_recent_open),style=MaterialTheme.typography.titleMedium)
                val previewPath="/finance/invoices?limit=3&state=open"+(filters.student?.let{"&studentId="+Uri.encode(it)}?:"")+(filters.period.takeIf(::validBillingMonth)?.let{"&period="+Uri.encode(it)}?:"")
                val preview=academicRead(previewPath,version+model.attendanceNetworkRevision){model.records(it)}
                AsyncSurface(preview,SkeletonShape.Records){items->
                    if(items.isEmpty())Text(stringResource(R.string.finance_preview_empty))
                    else PolishGroup{items.forEachIndexed{index,item->
                        if(index>0)HorizontalDivider()
                        ParentInvoiceRow(item){val id=item.getString("id");if(openPreviewInvoice!=null)openPreviewInvoice(id,filters.student,filters.period.ifBlank{null})else openInvoice(id)}
                    }}
                }
                TextButton(onClick={ (switchInvoices?:openInvoices)(filters.student, filters.period.ifBlank{null}) }){Text(stringResource(R.string.finance_my_invoices))}
                var showHistory by remember { mutableStateOf(false) }
                val historyState=stringResource(if(showHistory)R.string.school_section_expanded else R.string.school_section_collapsed)
                TextButton(onClick = { showHistory = !showHistory },
                    modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).semantics{stateDescription=historyState}) {
                    Text(stringResource(R.string.finance_invoice_history))
                }
                if (showHistory) {
                    val query = filters.copy(asOf = data.getString("asOf")).query(data.getString("cutoff"))
                    if (data.getBoolean("canExport")) ExportStatement(model, data.getString("asOf"), query)
                    academicPages(model, "/finance/reports/statement?limit=25&$query", version) { rows ->
                        for (row in rows) ReportLine(row, openInvoice, openReceipt, null)
                    }
                }
                return@AsyncSurface
            }
            TextButton(onClick = { showFilters = !showFilters }) { Text(stringResource(R.string.finance_filters)) }
            if (showFilters) {
                ReportForm(draft, { draft = it }, data, staff)
                Button(onClick = { filters = draft; version++; showFilters = false }, enabled = draft.valid(data.getString("schoolDate"))) {
                    Text(stringResource(R.string.finance_report_apply))
                }
            }
            if (filters.student != null) {
                Text(stringResource(R.string.finance_report_selected))
                TextButton(onClick = {
                    filters = filters.copy(student = null)
                    draft = filters
                    version++
                }) { Text(stringResource(R.string.finance_report_all_pupils)) }
            }
            ReportResults(model, data, filters, version, openInvoice, openReceipt, openMatching, showConfirmation = read !is AsyncState.Stale, focus = { selected ->
                filters = selected
                draft = selected
                version++
            })
        }
    }
}

@Composable
private fun ReportForm(draft: ReportFilters, edit: (ReportFilters) -> Unit, data: JSONObject, staff: Boolean) {
    Field(R.string.finance_report_period, draft.period) { edit(draft.copy(period = financeDigits(it).take(7), classId = null)) }
    val classes = data.financeRows("classes")
    if (staff && classes.isNotEmpty()) {
        Text(stringResource(R.string.finance_report_class))
        val ar = LocalConfiguration.current.locales[0].language == "ar"
        FlowRow {
            FilterChip(draft.classId == null, { edit(draft.copy(classId = null)) }, label = { Text(stringResource(R.string.fee_all_classes)) })
            for (item in classes) {
                val id = item.getString("id")
                FilterChip(draft.classId == id, { edit(draft.copy(classId = id)) }, label = {
                    Text(isolate(item.getString("code")) + " · " + isolate(item.getString(if (ar) "nameAr" else "nameDe")) +
                        " · " + isolate(item.getString("yearStart").take(4)))
                })
            }
        }
    }
    FlowRow {
        FilterChip(draft.status.isEmpty(), { edit(draft.copy(status = "")) }, label = { Text(stringResource(R.string.fee_all_states)) })
        for ((key, label) in reportStatuses) {
            FilterChip(draft.status == key, { edit(draft.copy(status = key)) }, label = { Text(stringResource(label)) })
        }
    }
    Field(R.string.finance_report_asof, draft.asOf) { edit(draft.copy(asOf = financeDigits(it).take(10))) }
    Field(R.string.finance_report_received_from, draft.dateFrom) { edit(draft.copy(dateFrom = financeDigits(it).take(10))) }
    Field(R.string.finance_report_received_through, draft.dateThrough) { edit(draft.copy(dateThrough = financeDigits(it).take(10))) }
}

@Composable
private fun ReportResults(
    model: IdentityViewModel, data: JSONObject, filters: ReportFilters, version: Int, openInvoice: (String) -> Unit,
    openReceipt: (String) -> Unit, openMatching: () -> Unit, showConfirmation: Boolean, focus: (ReportFilters) -> Unit,
) {
    val asOf = data.getString("asOf")
    val cutoff = data.getString("cutoff")
    val query = filters.copy(asOf = asOf).query(cutoff)
    Text(stringResource(R.string.finance_report_asof) + " · " + isolate(asOf))
    if (showConfirmation) ConfirmedAt(cutoff)
    for (total in data.financeRows("totals")) {
        ReportTotals(total, { focus(filters.copy(status = "overdue", asOf = asOf)) }, openMatching)
    }
    if (data.getString("scope") == "staff" && filters.student == null && filters.classId == null) {
        Text(stringResource(R.string.finance_report_school_scope))
    }
    HorizontalDivider()
    Text(stringResource(R.string.finance_report_statement), style = MaterialTheme.typography.titleLarge)
    if (data.getBoolean("canExport")) ExportStatement(model, asOf, query)
    SkeletonRegion(SkeletonShape.Records) {
        academicPages(model, "/finance/reports/statement?limit=25&$query", version) { rows ->
            if(rows.isNotEmpty())PolishGroup {
                rows.forEachIndexed { index, row ->
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    key(row.getString("kind"),row.getString("id")) {
                        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                            ReportLine(row, openInvoice, openReceipt, if (filters.student == null) ({ id -> focus(filters.copy(student = id)) }) else null)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ReportTotals(row: JSONObject, overdue: () -> Unit, matching: () -> Unit) {
    HorizontalDivider()
    val currency = row.getString("currency")
    Text(isolate(currency), style = MaterialTheme.typography.titleMedium)
    var showDetails by remember { mutableStateOf(false) }
    val primaryField = "outstandingMinor"
    val keyFields = setOf("collectibleMinor", "appliedMinor", primaryField, "overdueMinor")
    val primaryLabel=totalLabels.getValue(primaryField)
    if(!row.isNull(primaryField))FinanceBalanceCard(stringResource(primaryLabel),financeMoney(row.getLong(primaryField),currency), primaryMetric = true)
    for ((field, label) in totalLabels.filterKeys { it in keyFields && it != primaryField }) {
        if (!row.isNull(field)) PolishGroup {
            Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                Text(stringResource(label),style=MaterialTheme.typography.bodySmall)
                Text(financeMoney(row.getLong(field),currency),
                    style=MaterialTheme.typography.headlineSmall.copy(fontSize=24.sp,lineHeight=32.sp,fontFeatureSettings="tnum"))
            }
        }
    }
    TextButton(onClick = { showDetails = !showDetails }) { Text(stringResource(R.string.finance_more_details)) }
    if (showDetails) {
        Text(stringResource(R.string.finance_report_invoices, row.getLong("invoiceCount")))
        for ((field, label) in totalLabels.filterKeys { it !in keyFields }) {
            if (!row.isNull(field)) Text(stringResource(label) + " · " + financeMoney(row.getLong(field), currency))
        }
        Text(stringResource(R.string.finance_report_receipts, row.getLong("receiptCount")))
    }
    val late = row.getLong("overdueCount")
    if (late > 0) TextButton(onClick = overdue) { Text(stringResource(R.string.finance_report_late_queue, late)) }
    val unmatched = row.optLong("matchingCount", 0)
    if (unmatched > 0) TextButton(onClick = matching) { Text(stringResource(R.string.finance_report_matching_queue, unmatched)) }
}

@Composable
private fun ReportLine(row: JSONObject, invoice: (String) -> Unit, receipt: (String) -> Unit, focus: ((String) -> Unit)?) {
    val currency = row.getString("currency")
    val kind = when (row.getString("kind")) {
        "invoice" -> R.string.finance_report_invoice
        "allocation" -> R.string.receipt_allocate
        "reversal" -> R.string.receipt_unapplied
        "void_receipt" -> R.string.receipt_voided
        "adjustment" -> R.string.finance_report_adjustment
        "refund" -> R.string.finance_report_refund
        else -> R.string.receipt_title
    }
    val state = row.getString("state")
    Text(stringResource(kind) + " · " + financeMoney(row.getLong("amountMinor"), currency), style = MaterialTheme.typography.titleMedium)
    row.string("studentId")?.let { id ->
        val identity = listOfNotNull(row.string("studentName"), row.string("studentNumber"), row.string("classCode"))
            .joinToString(" · ", transform = ::isolate)
        if (focus != null) TextButton(onClick = { focus(id) }) { Text(identity) } else Text(identity)
    }
    val stateLabel = reportStatuses[state] ?: receiptStateLabel(state)
    Text(stringResource(stateLabel) + " · " + stringResource(R.string.finance_report_balance) + " · " + financeMoney(row.getLong("balanceMinor"), currency))
    row.string("invoiceId")?.let { id ->
        TextButton(onClick = { invoice(id) }) { Text(isolate(row.getString("invoiceNumber"))) }
    }
    row.string("receiptId")?.let { id ->
        TextButton(onClick = { receipt(id) }) { Text(isolate(row.getString("receiptNumber"))) }
    }
    row.string("period")?.let { Text(isolate(it)) }
    row.string("receivedDate")?.let { Text(isolate(it)) }
    ConfirmedAt(row.getString("occurredAt"))
}

@Composable
private fun ExportStatement(model: IdentityViewModel, asOf: String, query: String) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val actor = model.session?.actor
    var request by remember(actor) { mutableStateOf<String?>(null) }
    var message by remember(actor) { mutableStateOf<Int?>(null) }
    val create = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
        val path = request
        if (uri == null || path == null || actor == null) {
            request = null
        } else scope.launch {
            try {
                if (model.session?.actor != actor) return@launch
                val contents = model.schoolRequest(path)
                if (model.session?.actor != actor) return@launch
                withContext(Dispatchers.IO) {
                    require(contents.removePrefix("\uFEFF").startsWith("\"row_type\","))
                    requireNotNull(context.contentResolver.openOutputStream(uri, "w")).use { stream ->
                        stream.write(contents.toByteArray(Charsets.UTF_8))
                    }
                }
                message = R.string.saved
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                message = R.string.finance_report_export_failed
            } finally {
                request = null
            }
        }
    }
    SchoolButton(
        label = stringResource(R.string.finance_report_export),
        variant = SchoolButtonVariant.Primary,
        busy = request != null,
        reserveBusy = true,
        busyLabel = stringResource(R.string.loading),
        onClick = {
            message = null
            request = "/finance/reports/export?$query"
            create.launch("madrasty-finance-$asOf.csv")
        },
    )
    message?.let { Text(stringResource(it)) }
}

private val reportStatuses = mapOf("unpaid" to R.string.fee_unpaid, "partial" to R.string.fee_partial,
    "paid" to R.string.fee_paid, "cancelled" to R.string.fee_cancelled, "overdue" to R.string.finance_report_status_late)

private val totalLabels = mapOf(
    "billedMinor" to R.string.finance_report_billed, "collectibleMinor" to R.string.finance_report_collectible,
    "appliedMinor" to R.string.fee_allocated, "outstandingMinor" to R.string.finance_report_outstanding,
    "overdueMinor" to R.string.finance_report_overdue, "receivedMinor" to R.string.finance_report_received,
    "netReceivedMinor" to R.string.finance_report_net, "matchedReceivedMinor" to R.string.finance_report_matched,
    "reversedMinor" to R.string.finance_report_reversed, "voidedMinor" to R.string.finance_report_voided,
    "refundedMinor" to R.string.finance_report_refunded, "unmatchedMinor" to R.string.receipt_remainder,
)
