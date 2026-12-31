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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishModalSheet
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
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
import de.madrasty.app.school.records
import de.madrasty.app.school.scheduleRead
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

private fun nativePayerPreviewMatches(rows:List<JSONObject>,filters:ReportFilters):Boolean=
    rows.size<=3&&rows.map{it.optString("id")}.distinct().size==rows.size&&rows.all{item->
        item.optString("id").isNotBlank()&&item.optString("state") in setOf("unpaid","partial")&&item.optLong("balanceMinor")>0&&
            (filters.student==null||item.optString("studentId")==filters.student)&&
            (filters.period.isBlank()||item.optString("period")==filters.period)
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
    retainedHistory:Boolean=false,openHistoryDocument:((String,Boolean,String?,String?)->Unit)?=null,
) {
    val actor=model.session?.actor
    val expectedReportScope=if(staff)"staff" else "payer"
    var filters by remember(actor,staff,initialStudent,initialPeriod) {
        mutableStateOf(ReportFilters(student=initialStudent,period=retainedMonth ?: initialPeriod.orEmpty()))
    }
    var draft by remember(actor,staff,initialStudent,initialPeriod) { mutableStateOf(filters) }
    var version by remember(actor) { mutableIntStateOf(0) }
    var showFilters by remember(actor) { mutableStateOf(false) }
    var restoreFilters by remember(actor){mutableStateOf(false)}
    var applied by remember(actor){mutableStateOf(false)}
    val filterTrigger=remember{FocusRequester()}
    fun closeFilters(){showFilters=false;restoreFilters=true}
    val read = financeSummaryRead(model, "/finance/reports/summary?${filters.query()}", version)
    val reportCurrent=read is AsyncState.Ready
    val confirmedData=(read as? AsyncState.WithContent)?.content?.takeIf{it.optString("scope")==expectedReportScope}
    LaunchedEffect(restoreFilters,showFilters){
        if(restoreFilters&&!showFilters){withFrameNanos{};if(runCatching{filterTrigger.requestFocus()}.getOrDefault(false))restoreFilters=false}
    }
    FinancePage(if (staff) R.string.finance_report_title else R.string.parent_finance, close, compact = !staff) {
        if(!staff){
            ParentFinanceTabs(true){(switchInvoices?:openInvoices)(filters.student,filters.period.ifBlank{null})}
            FinanceMonthPicker(filters.period){value->draft=draft.copy(period=value);filters=draft;if(filters.student==initialStudent)retainMonth?.invoke(value);version++}
            FinanceScopePicker(model,filters.student){student->draft=draft.copy(student=student);filters=draft;version++}
        }
        if(staff){
            SchoolButton(stringResource(R.string.finance_filters),modifier=Modifier.focusRequester(filterTrigger),
                onClick={draft=filters;showFilters=true})
            if(applied&&reportCurrent&&confirmedData!=null)Text(stringResource(R.string.finance_report_updated),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        }
        if(staff && openBilling!=null){
            val billing=academicRead("/finance/automatic-billing",version){model.financeObject(it)}
            AsyncSurface(billing){settings->
                val issues=settings.optJSONArray("payerIssues")
                val count=issues?.length()?:0
                if(count>0) Column{
                    TextButton(onClick=openBilling){Text(stringResource(R.string.finance_payer_issues,count))}
                    val missing=(0 until count).count{issues?.optJSONObject(it)?.optString("reason")=="payer_missing"}
                    val unreachable=(0 until count).count{issues?.optJSONObject(it)?.optString("reason")=="payer_unreachable"}
                    if(missing>0)Text(stringResource(R.string.finance_payer_missing)+" · "+missing,style=MaterialTheme.typography.bodySmall)
                    if(unreachable>0)Text(stringResource(R.string.finance_payer_unreachable)+" · "+unreachable,style=MaterialTheme.typography.bodySmall)
                    Text(stringResource(R.string.finance_payer_issue_hint),style=MaterialTheme.typography.bodySmall)
                }
            }
        }
        AsyncSurface(read,SkeletonShape.Finance) { data ->
            if(data.optString("scope")!=expectedReportScope){
                AsyncSurface<JSONObject>(AsyncState.Forbidden(),SkeletonShape.Finance){}
                return@AsyncSurface
            }
            if (data.getString("scope") == "payer") {
                FinancePayerSummary(data.financeRows("totals"))
                Text(stringResource(R.string.finance_recent_open),style=MaterialTheme.typography.titleMedium)
                val previewPath="/finance/invoices?limit=3&state=open"+(filters.student?.let{"&studentId="+Uri.encode(it)}?:"")+(filters.period.takeIf(::validBillingMonth)?.let{"&period="+Uri.encode(it)}?:"")
                val preview=scheduleRead(previewPath,version+model.attendanceNetworkRevision,{path->
                    model.records(path).also{check(nativePayerPreviewMatches(it,filters))}
                },retainConfirmed=true,retainedScope=actor)
                AsyncSurface(preview,SkeletonShape.Records){items->
                    if(items.isEmpty())Text(stringResource(R.string.finance_preview_empty),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                    else PolishGroup{items.forEachIndexed{index,item->
                        if(index>0)HorizontalDivider()
                        key(item.getString("id")){
                            ParentInvoiceRow(item){
                                val id=item.getString("id")
                                if(model.session?.actor==actor){
                                    if(openPreviewInvoice!=null)openPreviewInvoice(id,filters.student,filters.period.ifBlank{null})else openInvoice(id)
                                }
                            }
                        }
                    }}
                }
                SchoolButton(stringResource(R.string.finance_my_invoices),onClick={ (switchInvoices?:openInvoices)(filters.student,filters.period.ifBlank{null}) })
                var showHistory by remember(actor,filters.student,filters.period) { mutableStateOf(retainedHistory) }
                val historyState=stringResource(if(showHistory)R.string.school_section_expanded else R.string.school_section_collapsed)
                TextButton(onClick={showHistory=!showHistory},
                    modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).semantics{stateDescription=historyState}){
                    Text(stringResource(R.string.finance_invoice_history))
                }
                if(showHistory){
                    val query=filters.copy(asOf=data.getString("asOf")).query(data.getString("cutoff"))
                    val historyInvoice:(String)->Unit={id->if(model.session?.actor==actor){
                        if(openHistoryDocument!=null)openHistoryDocument(id,false,filters.student,filters.period.ifBlank{null})else openInvoice(id)
                    }}
                    val historyReceipt:(String)->Unit={id->if(model.session?.actor==actor){
                        if(openHistoryDocument!=null)openHistoryDocument(id,true,filters.student,filters.period.ifBlank{null})else openReceipt(id)
                    }}
                    if(data.getBoolean("canExport"))ExportStatement(model,data.getString("asOf"),query,current=reportCurrent)
                    academicPages(model,"/finance/reports/statement?limit=25&$query",version,preservePagination=true){rows->
                        if(rows.isNotEmpty())PolishGroup{
                            rows.forEachIndexed{index,row->
                                if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                                key(row.getString("kind"),row.getString("id")){
                                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                        ReportLine(row,historyInvoice,historyReceipt,null)
                                    }
                                }
                            }
                        }
                    }
                }
                val locale=LocalConfiguration.current.locales[0]
                val asOf=data.getString("asOf")
                val visibleDate=runCatching{LocalDate.parse(asOf).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))}.getOrDefault(asOf)
                Text(stringResource(R.string.finance_report_asof)+" · "+isolate(visibleDate),style=MaterialTheme.typography.bodySmall)
                if(reportCurrent)ConfirmedAt(data.getString("cutoff"))
                return@AsyncSurface
            }
            if (filters.student != null) {
                Text(stringResource(R.string.finance_report_selected))
                TextButton(onClick = {
                    filters = filters.copy(student = null)
                    draft = filters
                    version++
                }) { Text(stringResource(R.string.finance_report_all_pupils)) }
            }
            ReportResults(model, data, filters, version, openInvoice, openReceipt, openMatching, current=reportCurrent, showConfirmation=reportCurrent, focus = { selected ->
                filters = selected
                draft = selected
                version++
            })
        }
    }
    if(staff&&showFilters){
        val draftClassRead=if(draft.period!=filters.period)financeSummaryRead(model,"/finance/reports/summary?${ReportFilters(period=draft.period).query()}",0) else null
        val classData=(draftClassRead as? AsyncState.WithContent)?.content?.takeIf{it.optString("scope")=="staff"}?:confirmedData?.takeIf{draftClassRead==null}
        val schoolDate=confirmedData?.string("schoolDate")
        PolishModalSheet(onDismiss={closeFilters()},allowPartial=true,expandEssentialOnOpen=true){
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement=Arrangement.spacedBy(12.dp)){
                Text(stringResource(R.string.finance_filters),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                if(draftClassRead!=null&&classData==null)AsyncSurface(draftClassRead,SkeletonShape.Settings){}
                ReportForm(draft,{draft=it},classData,schoolDate)
                if(draft.student!=null)SchoolButton(stringResource(R.string.finance_report_all_pupils),onClick={draft=draft.copy(student=null)})
                FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    SchoolButton(stringResource(R.string.cancel),onClick={closeFilters()})
                    SchoolButton(stringResource(R.string.finance_report_apply),variant=SchoolButtonVariant.Primary,enabled=draft.valid(schoolDate),onClick={
                        if(draft.valid(schoolDate)){filters=draft;version++;applied=true;closeFilters()}
                    })
                }
            }
        }
    }
}

@Composable
private fun ReportForm(draft:ReportFilters, edit:(ReportFilters)->Unit,data:JSONObject?,schoolDate:String?){
    FinanceMonthPicker(draft.period,label=R.string.finance_report_period){if(it!=draft.period)edit(draft.copy(period=it,classId=null))}
    val classes=data?.financeRows("classes").orEmpty()
    if(classes.isNotEmpty()){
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
    val asOfFocus=remember{FocusRequester()}
    val fromFocus=remember{FocusRequester()}
    val throughFocus=remember{FocusRequester()}
    val last=schoolDate?.let{runCatching{LocalDate.parse(it)}.getOrNull()}
    val from=draft.dateFrom.takeIf(::validFinanceDate)?.let(LocalDate::parse)
    val through=draft.dateThrough.takeIf(::validFinanceDate)?.let(LocalDate::parse)
    val badRange=from!=null&&through!=null&&from>through
    PolishDateField(R.string.finance_report_asof,draft.asOf,initialMonth=last,
        allowedDate={last==null||it<=last},adaptiveDialog=true,restoreFocus=asOfFocus,modifier=Modifier.focusRequester(asOfFocus)){edit(draft.copy(asOf=it))}
    PolishDateField(R.string.finance_report_received_from,draft.dateFrom,initialMonth=through?:last,
        allowedDate={through==null||it<=through},adaptiveDialog=true,restoreFocus=fromFocus,modifier=Modifier.focusRequester(fromFocus)){edit(draft.copy(dateFrom=it))}
    PolishDateField(R.string.finance_report_received_through,draft.dateThrough,initialMonth=from?:last,
        allowedDate={from==null||it>=from},errorMessage=if(badRange)stringResource(R.string.finance_report_invalid_range) else null,
        adaptiveDialog=true,restoreFocus=throughFocus,modifier=Modifier.focusRequester(throughFocus)){edit(draft.copy(dateThrough=it))}

}

@Composable
private fun ReportResults(
    model: IdentityViewModel, data: JSONObject, filters: ReportFilters, version: Int, openInvoice: (String) -> Unit,
    openReceipt: (String) -> Unit, openMatching: () -> Unit,current:Boolean,showConfirmation:Boolean,focus:(ReportFilters)->Unit,
) {
    val asOf = data.getString("asOf")
    val cutoff = data.getString("cutoff")
    val query = filters.copy(asOf = asOf).query(cutoff)
    val locale=LocalConfiguration.current.locales[0]
    val localDate=runCatching{LocalDate.parse(asOf).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))}.getOrDefault(asOf)
    Text(stringResource(R.string.finance_report_asof)+" · "+isolate(localDate))
    if (showConfirmation) ConfirmedAt(cutoff)
    val totals=data.financeRows("totals")
    val filtered=filters!=ReportFilters()
    if(totals.isEmpty())Text(stringResource(if(filtered)R.string.finance_report_filtered_empty else R.string.empty),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    for(total in totals)key(total.getString("currency")){
        ReportTotals(total,{focus(filters.copy(status="overdue",asOf=asOf))},openMatching,current)
    }
    if (data.getString("scope") == "staff" && filters.student == null && filters.classId == null) {
        Text(stringResource(R.string.finance_report_school_scope))
    }
    HorizontalDivider()
    Text(stringResource(R.string.finance_report_statement), style = MaterialTheme.typography.titleLarge)
    if (data.getBoolean("canExport")) ExportStatement(model, asOf, query, current=current)
    SkeletonRegion(SkeletonShape.Records) {
        academicPages(model, "/finance/reports/statement?limit=25&$query", version,emptyMessage=if(filtered)stringResource(R.string.finance_report_filtered_empty) else null,preservePagination=true) { rows ->
            if(rows.isNotEmpty())PolishGroup {
                rows.forEachIndexed { index, row ->
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    key(row.getString("kind"),row.getString("id")) {
                        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                            ReportLine(row, openInvoice, openReceipt, if(current&&filters.student == null) ({ id -> focus(filters.copy(student = id,asOf=asOf)) }) else null)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ReportTotals(row:JSONObject,overdue:()->Unit,matching:()->Unit,current:Boolean){
    HorizontalDivider()
    val currency = row.getString("currency")
    Text(isolate(currency), style = MaterialTheme.typography.titleMedium)
    var showDetails by remember { mutableStateOf(false) }
    val primaryField = "outstandingMinor"
    val keyFields = setOf("collectibleMinor", "appliedMinor", primaryField, "overdueMinor")
    val primaryLabel=totalLabels.getValue(primaryField)
    if(!row.isNull(primaryField))FinanceBalanceCard(stringResource(primaryLabel),financeDisplayMoney(row.getLong(primaryField),currency), primaryMetric = true)
    for ((field, label) in totalLabels.filterKeys { it in keyFields && it != primaryField }) {
        if (!row.isNull(field)) PolishGroup {
            Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                Text(stringResource(label),style=MaterialTheme.typography.bodySmall)
                Text(financeDisplayMoney(row.getLong(field),currency),
                    style=MaterialTheme.typography.headlineSmall.copy(fontSize=24.sp,lineHeight=32.sp,fontFeatureSettings="tnum"))
            }
        }
    }
    val detailsState=stringResource(if(showDetails)R.string.school_section_expanded else R.string.school_section_collapsed)
    TextButton(onClick={showDetails=!showDetails},modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).semantics{stateDescription=detailsState}){Text(stringResource(R.string.finance_more_details))}
    if (showDetails) {
        Text(stringResource(R.string.finance_report_invoices, row.getLong("invoiceCount")))
        for ((field, label) in totalLabels.filterKeys { it !in keyFields }) {
            if (!row.isNull(field)) Text(stringResource(label) + " · " + financeDisplayMoney(row.getLong(field), currency))
        }
        Text(stringResource(R.string.finance_report_receipts, row.getLong("receiptCount")))
    }
    val late = row.getLong("overdueCount")
    if (late > 0) TextButton(onClick = overdue,enabled=current) { Text(stringResource(R.string.finance_report_late_queue, late)) }
    val unmatched = row.optLong("matchingCount", 0)
    if (unmatched > 0) TextButton(onClick = matching,enabled=current) { Text(stringResource(R.string.finance_report_matching_queue, unmatched)) }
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
    Text(stringResource(kind) + " · " + financeDisplayMoney(row.getLong("amountMinor"), currency), style = MaterialTheme.typography.titleMedium)
    row.string("studentId")?.let { id ->
        val identity = listOfNotNull(row.string("studentName"), row.string("studentNumber"), row.string("classCode"))
            .joinToString(" · ", transform = ::isolate)
        if (focus != null) TextButton(onClick = { focus(id) }) { Text(identity) } else Text(identity)
    }
    val stateLabel = reportStatuses[state] ?: receiptStateLabel(state)
    Text(stringResource(stateLabel) + " · " + stringResource(R.string.finance_report_balance) + " · " + financeDisplayMoney(row.getLong("balanceMinor"), currency))
    row.string("invoiceId")?.let { id ->
        TextButton(onClick = { invoice(id) }) { Text(isolate(row.getString("invoiceNumber"))) }
    }
    row.string("receiptId")?.let { id ->
        TextButton(onClick = { receipt(id) }) { Text(isolate(row.getString("receiptNumber"))) }
    }
    val locale=LocalConfiguration.current.locales[0]
    row.string("period")?.let{period->
        Text(isolate(runCatching{java.time.YearMonth.parse(period).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))}.getOrDefault(period)))
    }
    row.string("receivedDate")?.let{received->
        Text(isolate(runCatching{LocalDate.parse(received).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))}.getOrDefault(received)))
    }
    ConfirmedAt(row.getString("occurredAt"))
}

private data class NativeReportExport(val scope:String,val path:String)
@Composable
private fun ExportStatement(model:IdentityViewModel,asOf:String,query:String,current:Boolean){
    val context=LocalContext.current
    val scope=rememberCoroutineScope()
    val actor=model.session?.actor
    val path="/finance/reports/export?$query"
    val key="$asOf|$path"
    val latestScope by rememberUpdatedState(key)
    val stillCurrent by rememberUpdatedState(current)
    var request by remember(actor){mutableStateOf<NativeReportExport?>(null)}
    var message by remember(actor,key){mutableStateOf<Int?>(null)}
    fun reportExportCurrent(claim:NativeReportExport)=actor!=null&&model.session?.actor==actor&&stillCurrent&&
        claim.scope==latestScope&&request===claim
    val create=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")){uri->
        val claim=request
        if(uri==null||claim==null||!reportExportCurrent(claim))request=null
        else scope.launch{
            try{
                if(!reportExportCurrent(claim))return@launch
                val contents=model.schoolRequest(claim.path)
                if(!reportExportCurrent(claim))return@launch
                withContext(Dispatchers.IO){
                    require(contents.removePrefix("\uFEFF").startsWith("\"row_type\","))
                    require(reportExportCurrent(claim))
                    requireNotNull(context.contentResolver.openOutputStream(uri,"w")).use{stream->stream.write(contents.toByteArray(Charsets.UTF_8))}
                }
                if(reportExportCurrent(claim))message=R.string.saved
            }catch(cancelled:CancellationException){throw cancelled}
            catch(_:Exception){if(reportExportCurrent(claim))message=R.string.finance_report_export_failed}
            finally{if(request===claim)request=null}
        }
    }
    SchoolButton(
        label=stringResource(R.string.finance_report_export),variant=SchoolButtonVariant.Primary,
        enabled=current&&actor!=null,busy=request!=null,reserveBusy = true,busyLabel=stringResource(R.string.loading),
        onClick={
            if(current&&actor!=null&&model.session?.actor==actor&&request==null){
                message=null;request=NativeReportExport(key,path)
                runCatching{create.launch("madrasty-finance-$asOf.csv")}.onFailure{request=null;message=R.string.finance_report_export_failed}
            }
        },
    )
    message?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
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
