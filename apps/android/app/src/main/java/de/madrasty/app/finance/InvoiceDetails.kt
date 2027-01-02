package de.madrasty.app.finance

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SkeletonRegion
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.SideEffect
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.SchoolInputShape
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.PolishModalSheet
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import android.net.Uri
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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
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
import de.madrasty.app.ui.SchoolSearchField
import kotlinx.coroutines.delay
import de.madrasty.app.comms.StartConversation
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.isolate
import org.json.JSONObject

private data class NativeInvoiceBrowseKey(val actorId:String,val session:String,val persona:Persona,val family:String?,
    val student:String?,val period:String?,val state:String,val query:String="")
private data class NativeInvoiceBrowseReturn(val id:String,val offset:Int,val materializedCount:Int,val payment:Boolean,val expiry:Long)
private object NativeInvoiceBrowseMemory{
    private val entries=linkedMapOf<NativeInvoiceBrowseKey,NativeInvoiceBrowseReturn>()
    fun take(key:NativeInvoiceBrowseKey):NativeInvoiceBrowseReturn?=entries[key]?.takeIf{it.expiry>System.currentTimeMillis()}
    fun store(key:NativeInvoiceBrowseKey,id:String,offset:Int,count:Int,payment:Boolean){
        entries.remove(key)
        entries.entries.removeAll{it.value.expiry<=System.currentTimeMillis()}
        if(entries.size>=12)entries.keys.firstOrNull()?.let{entries.remove(it)}
        entries[key]=NativeInvoiceBrowseReturn(id,offset.coerceAtLeast(0),count.coerceAtLeast(0).coerceAtMost(100),payment,System.currentTimeMillis()+15*60_000)
    }
    fun consume(key:NativeInvoiceBrowseKey,returnValue:NativeInvoiceBrowseReturn){if(entries[key]===returnValue)entries.remove(key)}
}
private fun nativeInvoiceListMatches(items:List<JSONObject>,period:String?,student:String?,state:String,query:String=""):Boolean=
    items.map{it.optString("id")}.toSet().size==items.size&&items.all{item->
        item.optString("id").isNotBlank()&&item.optString("state") in invoiceStates.keys&&
            (student==null||item.optString("studentId")==student)&&(period==null||item.optString("period")==period)&&
            (query.isBlank()||(listOf("studentName","studentNumber","invoiceNumber","payerName").map(item::optString)+(item.optJSONArray("familyNames")?.let{a->(0 until a.length()).map(a::getString)}.orEmpty())).any{it.lowercase().contains(query.lowercase())})&&
            when(state){""->true;"open"->item.optString("state") in setOf("unpaid","partial");"applied"->item.optLong("allocatedMinor",0)>0;else->item.optString("state")==state}
    }

private data class NativeInvoiceDocumentSnapshot(val invoice:JSONObject,val version:Int)
private data class NativeInvoiceCorrectionStage(val busy:Boolean=false,val dirty:Boolean=false,val editing:Boolean=false)
private fun nativeInvoiceCorrectionMatches(changed:JSONObject,id:String,revision:Int,kind:String):Boolean=
    if(kind=="cancel")changed.optString("id")==id&&changed.optInt("revision")==revision+1
    else kind=="reissue"&&changed.optString("id").isNotBlank()&&changed.optString("id")!=id&&changed.optInt("revision")==1

@Composable
internal fun InvoiceDetails(
    model: IdentityViewModel, id: String?, student: String?, period: String?,
    open: (String) -> Unit, thread: (String) -> Unit, receipt: (String) -> Unit, payment: ((String) -> Unit)?, close: () -> Unit, issue: (() -> Unit)? = null, overview: ((String?,String?) -> Unit)? = null,
    initialState:String="",openFromList:((String,String?,String?,String)->Unit)?=null,family:String?=null,automaticBilling:(()->Unit)?=null,
    retainListContext:((String?,String?,String,String)->Unit)?=null,initialQuery:String="",issueForMonth:((String)->Unit)?=null,openFamilyBrowse:((String)->Unit)?=null,
) {
    val actor=model.session?.actor?:return
    val guardian=actor.persona==Persona.Guardian
    var correctionStage by remember(actor,id){mutableStateOf(NativeInvoiceCorrectionStage())}
    var confirmDocumentDiscard by remember(actor,id){mutableStateOf(false)}
    val documentBack:()->Unit={if(!correctionStage.busy){if(correctionStage.dirty)confirmDocumentDiscard=true else close()}}
    if(confirmDocumentDiscard){
        val keepFocus=remember{FocusRequester()}
        LaunchedEffect(keepFocus){withFrameNanos{};runCatching{keepFocus.requestFocus()}}
        AlertDialog(onDismissRequest={confirmDocumentDiscard=false},
            text={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(enabled=!correctionStage.busy,onClick={if(!correctionStage.busy){confirmDocumentDiscard=false;close()}}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(modifier=Modifier.focusRequester(keepFocus),onClick={confirmDocumentDiscard=false}){Text(stringResource(R.string.cancel))}})
    }
    val invoiceListScroll=rememberScrollState()
    val invoiceListHeading=remember{FocusRequester()}
    FinancePage(if(guardian&&id!=null) R.string.parent_invoice_detail else if(guardian) R.string.parent_finance else R.string.fee_invoices, documentBack, compact = guardian,backEnabled=!correctionStage.busy,
        contentScroll=if(id==null)invoiceListScroll else null,
        headingModifier=if(id==null)Modifier.focusRequester(invoiceListHeading).focusable() else Modifier){
        if(id!=null){
            var refresh by remember(actor,id){mutableIntStateOf(0)}
            val version=model.attendanceNetworkRevision+refresh
            val details=scheduleRead("/finance/invoices/${Uri.encode(id)}",version,{path->
                NativeInvoiceDocumentSnapshot(model.financeObject(path),version)
            },retainConfirmed=true,retainedScope=actor)
            val documentCurrent=(details as? AsyncState.Ready)?.content?.version==version&&model.session?.actor==actor
            AsyncSurface(details,SkeletonShape.Detail){snapshot->
                val item=snapshot.invoice
                if(item.optString("id")!=id)AsyncSurface<JSONObject>(AsyncState.Error({refresh++}),SkeletonShape.Detail){}
                else{
                    val documentActions=documentCurrent&&!correctionStage.editing
                    InvoiceDocument(model,item,thread,receipt,payment,current=documentActions)
                    if(!guardian)key(id){InvoiceCorrectionPanel(model,item,open,documentCurrent,{model.session?.actor==actor},
                        updateStage={correctionStage=it},refresh={refresh++})}
                }
            }
        } else {
            if(issueForMonth==null&&issue!=null)Button(onClick=issue){Text(stringResource(R.string.fee_issue))}
            InvoiceList(model,student,period,open,payment,overview,initialState,openFromList,family,retainListContext,invoiceListScroll,invoiceListHeading,initialQuery,issueForMonth,openFamilyBrowse,automaticBilling)
        }
    }
}

@Composable
private fun InvoiceList(model:IdentityViewModel,student:String?,period:String?,open:(String)->Unit,payment:((String)->Unit)?,
    overview:((String?,String?)->Unit)?,initialState:String,openFromList:((String,String?,String?,String)->Unit)?,
    family:String?,retainListContext:((String?,String?,String,String)->Unit)?,invoiceListScroll:ScrollState,invoiceListHeading:FocusRequester,initialQuery:String,issueForMonth:((String)->Unit)?,openFamilyBrowse:((String)->Unit)?,automaticBilling:(()->Unit)?){
    val actor=model.session?.actor?:return
    val guardian=actor.persona==Persona.Guardian
    val payerInvoiceListActions=linkedMapOf("" to R.string.fee_all_states,"open" to R.string.parent_finance_open).apply{putAll(invoiceStates);if(!guardian)put("applied",R.string.finance_applied_filter)}
    var month by remember(actor,period){mutableStateOf(period.orEmpty())}
    var selectedStudent by remember(actor,student){mutableStateOf(student)}
    var state by remember(actor,initialState){mutableStateOf(initialState.takeIf{it in payerInvoiceListActions}.orEmpty())}
    var search by remember(actor,initialQuery){mutableStateOf(if(guardian)"" else initialQuery.take(100))}
    var query by remember(actor,initialQuery){mutableStateOf(if(guardian)"" else initialQuery.trim().take(100))}
    LaunchedEffect(search,guardian){if(!guardian){delay(220);query=search.trim()}}
    val currentMonth=month.takeIf(::validBillingMonth)
    if(!guardian&&currentMonth==null){
        val current=academicRead("/finance/overview",model.attendanceNetworkRevision){model.financeObject(it)}
        AsyncSurface(current,SkeletonShape.Card){data->
            val schoolMonth=data.optString("schoolMonth")
            if(validBillingMonth(schoolMonth))LaunchedEffect(schoolMonth){month=schoolMonth}
            else Text(stringResource(R.string.generic_error))
        }
        return
    }
    fun retainCaller(){retainListContext?.invoke(selectedStudent,currentMonth,state,query)}
    if(!guardian){
        if(issueForMonth!=null&&currentMonth!=null)SchoolButton(stringResource(R.string.finance_invoice_add),variant=SchoolButtonVariant.Primary,onClick={retainCaller();issueForMonth(currentMonth)})
        SchoolSearchField(R.string.finance_invoice_search,search,{search=it.take(100)},onClear={search="";query=""},placeholderOnly=true)
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            listOf("" to R.string.finance_invoice_all,"open" to R.string.finance_invoice_open,"paid" to R.string.fee_paid).forEach{(key,label)->
                androidx.compose.material3.FilterChip(selected=state==key,onClick={state=key},label={Text(stringResource(label))})
            }
        }
    }
    if(overview!=null)ParentFinanceTabs(false){overview(selectedStudent,currentMonth)}
    if(guardian)FinanceMonthPicker(month){month=it}
    var showFilters by remember(actor){mutableStateOf(false)}
    var filterReturning by remember(actor){mutableStateOf(false)}
    var draftInvoiceMonth by remember(actor){mutableStateOf(month)}
    var draftState by remember(actor){mutableStateOf(state)}
    val invoiceFilterFocus=remember{FocusRequester()}
    fun closeFilters(){showFilters=false;filterReturning=true}
    val filtersLabel=stringResource(if(guardian)R.string.parent_finance_open else R.string.finance_filters)
    SchoolButton(if(guardian)stringResource(payerInvoiceListActions.getValue(state)) else filtersLabel+" · "+(currentMonth?.let{YearMonth.parse(it).format(DateTimeFormatter.ofPattern("MMMM yyyy",LocalConfiguration.current.locales[0]))}?:"")+(if(state !in setOf("","open","paid"))" · "+stringResource(payerInvoiceListActions.getValue(state)) else ""),
        modifier=Modifier.focusRequester(invoiceFilterFocus),onClick={draftInvoiceMonth=month;draftState=state;showFilters=true})
    LaunchedEffect(showFilters,filterReturning){
        if(!showFilters&&filterReturning){withFrameNanos{};if(runCatching{invoiceFilterFocus.requestFocus()}.getOrDefault(false))filterReturning=false}
    }
    if(guardian)FinanceScopePicker(model,selectedStudent){selectedStudent=it}
    if(showFilters)PolishModalSheet(onDismiss={closeFilters()},allowPartial=true,expandEssentialOnOpen=true){
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(stringResource(if(guardian)R.string.fee_all_states else R.string.finance_filters),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
            if(!guardian)FinanceMonthPicker(draftInvoiceMonth){draftInvoiceMonth=it}
            PolishGroup{
                Column(Modifier.selectableGroup()){
                    payerInvoiceListActions.forEach{(value,title)->
                        PolishRow(title=stringResource(title),selected=draftState==value,onClick={draftState=value})
                    }
                }
            }
            if(!guardian&&openFamilyBrowse!=null&&currentMonth!=null)SchoolButton(stringResource(R.string.finance_invoice_families),onClick={closeFilters();retainCaller();openFamilyBrowse(currentMonth)})
            if(!guardian&&automaticBilling!=null)SchoolButton(stringResource(R.string.finance_auto),onClick={closeFilters();retainCaller();automaticBilling()})
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                SchoolButton(stringResource(R.string.cancel),onClick={closeFilters()})
                SchoolButton(stringResource(R.string.finance_report_apply),variant=SchoolButtonVariant.Primary,
                    enabled=guardian&&draftInvoiceMonth.isBlank()||validBillingMonth(draftInvoiceMonth),
                    onClick={if(guardian&&draftInvoiceMonth.isBlank()||validBillingMonth(draftInvoiceMonth)){month=draftInvoiceMonth;state=draftState;closeFilters()}})
            }
        }
    }
    val selectedFamily=if(guardian)null else family
    val filter=buildString{
        selectedFamily?.let{append("&familyId=").append(Uri.encode(it))}
        selectedStudent?.let{append("&studentId=").append(Uri.encode(it))}
        currentMonth?.let{append("&period=").append(Uri.encode(it))}
        if(state.isNotEmpty())append("&state=").append(Uri.encode(state))
        if(!guardian&&query.isNotBlank())append("&q=").append(Uri.encode(query))
    }
    val browseKey=NativeInvoiceBrowseKey(actor.accountId,actor.sessionId,actor.persona,selectedFamily,selectedStudent,currentMonth,state,query)
    val restoreInvoice=remember(browseKey){NativeInvoiceBrowseMemory.take(browseKey)}
    val invoiceActionFocus=remember{FocusRequester()}
    var positioned by remember(browseKey){mutableStateOf(false)}
    var retry by remember(browseKey){mutableIntStateOf(0)}
    val filtered=selectedFamily!=null||selectedStudent!=null||currentMonth!=null||state.isNotEmpty()||query.isNotBlank()
    val empty=if(filtered)stringResource(R.string.finance_invoice_filtered_empty) else null
    SkeletonRegion(SkeletonShape.Records){
        val loaded=academicPages(model,"/finance/invoices?limit=25$filter",model.attendanceNetworkRevision+retry,
            emptyMessage=empty,preservePagination=true,restoredCount=restoreInvoice?.materializedCount?:0){items->
            if(!nativeInvoiceListMatches(items,currentMonth,selectedStudent,state,query)){
                Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                SchoolButton(stringResource(R.string.retry),onClick={retry++})
            }else if(items.isNotEmpty())PolishGroup{
                Column{
                    val locale=LocalConfiguration.current.locales[0]
                    items.forEachIndexed{index,item->
                        if(index>0)HorizontalDivider()
                        val id=item.getString("id")
                        key(id){
                            val capture:(Boolean)->Unit={isPayment->NativeInvoiceBrowseMemory.store(browseKey,id,invoiceListScroll.value,items.size,isPayment)}
                            val rowFocus=if(restoreInvoice?.id==id&&!restoreInvoice.payment)Modifier.focusRequester(invoiceActionFocus) else Modifier
                            val openDocument:()->Unit={
                                if(model.session?.actor==actor){
                                    capture(false)
                                    if(guardian&&openFromList!=null)openFromList(id,selectedStudent,currentMonth,state)
                                    else {retainCaller();open(id)}
                                }
                            }
                            if(guardian)ParentInvoiceRow(item,modifier=rowFocus,onClick=openDocument)
                            else{
                                val stateLabel=invoiceStates.getValue(item.getString("state"))
                                val displayedPeriod=YearMonth.parse(item.getString("period")).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))
                                val unit=item.getString("currency")
                                val families=item.optJSONArray("familyNames")?.let{names->(0 until names.length()).map(names::getString)}.orEmpty()
                                val familyLine=if(families.isNotEmpty())families.joinToString(" · "){isolate(it)} else isolate(item.getString("payerName"))
                                val due=if(item.getLong("balanceMinor")>0L&&item.getString("state")!="cancelled")"\n"+stringResource(R.string.parent_invoice_due)+" · "+isolate(formatSchoolDate(item.getString("dueDate"),locale)) else ""
                                val amounts=stringResource(R.string.fee_total)+" · "+financeDisplayMoney(item.getLong("totalMinor"),unit)+"\n"+stringResource(R.string.fee_allocated)+" · "+financeDisplayMoney(item.getLong("allocatedMinor"),unit)
                                FinanceRecordRow(title=isolate(item.getString("studentName")),
                                    subtitle=isolate(item.getString("studentNumber"))+" · "+isolate(item.getString("invoiceNumber"))+"\n"+familyLine+"\n"+isolate(displayedPeriod)+due+"\n"+amounts,
                                    amount=financeDisplayMoney(item.getLong("balanceMinor"),unit),
                                    status=stringResource(R.string.fee_balance)+" · "+stringResource(stateLabel),modifier=rowFocus,onClick=openDocument)
                                if(payment!=null&&item.getLong("balanceMinor")>0L&&item.getString("state")!="cancelled"){
                                    val payFocus=if(restoreInvoice?.id==id&&restoreInvoice.payment)Modifier.focusRequester(invoiceActionFocus) else Modifier
                                    TextButton(modifier=payFocus,onClick={
                                        if(model.session?.actor==actor){capture(true);retainCaller();payment(id)}
                                    }){Text(stringResource(R.string.receipt_record))}
                                }
                            }
                        }
                    }
                }
            }
        }
        LaunchedEffect(loaded,positioned){
            if(!positioned&&loaded!=null&&nativeInvoiceListMatches(loaded,currentMonth,selectedStudent,state,query)){
                withFrameNanos{}
                invoiceListScroll.scrollTo((restoreInvoice?.offset?:0).coerceAtMost(invoiceListScroll.maxValue))
                if(restoreInvoice!=null){
                    val row=loaded.firstOrNull{it.optString("id")==restoreInvoice.id}
                    val available=row!=null&&(!restoreInvoice.payment||payment!=null&&row.optLong("balanceMinor")>0L&&row.optString("state")!="cancelled")
                    val target=if(available)invoiceActionFocus else invoiceListHeading
                    runCatching{target.requestFocus()};NativeInvoiceBrowseMemory.consume(browseKey,restoreInvoice)
                }
                positioned=true
            }
        }
    }
}

@Composable
private fun InvoiceDocument(model:IdentityViewModel,item:JSONObject,thread:(String)->Unit,receipt:(String)->Unit,payment:((String)->Unit)?,current:Boolean) {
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
                    Text(stringResource(R.string.parent_invoice_due)+" "+date,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if(current)FinancePdfButton(model,"invoices",item.getString("id"),item.getString("invoiceNumber"),grouped=true)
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
        if(current&&payable&&instructions!=null){
            InvoiceSectionHeading(R.string.finance_transfer)
            FinanceDocumentGroup { TransferDetails(instructions,showTitle=false) }
        }else if(current&&payable){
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
        if(current&&payment!=null&&payable)SchoolButton(stringResource(R.string.receipt_record),variant=SchoolButtonVariant.Primary,onClick={payment(item.getString("id"))})
        Text(isolate(item.getString("invoiceNumber")), style = MaterialTheme.typography.bodyMedium)
        if(current)FinancePdfButton(model,"invoices",item.getString("id"),item.getString("invoiceNumber"))
        Text(pupilFinanceLabel(item))
        Text(isolate(item.getString("period")) + " · " + stringResource(kind))
        Text(stringResource(R.string.fee_payer) + " · " + isolate(item.getString("payerName")))
        Text(stringResource(R.string.fee_due) + " · " + isolate(formatSchoolDate(item.getString("dueDate"),LocalConfiguration.current.locales[0])))
        Text(status)
        ConfirmedAt(item.getString("issuedAt"))
        FeeLineSummary(item.financeRows("lines"), currency)
        Text(stringResource(R.string.fee_total) + " · " + financeMoney(item.getLong("totalMinor"), currency))
        Text(stringResource(R.string.fee_allocated) + " · " + financeMoney(item.getLong("allocatedMinor"), currency))
        if(current)item.optJSONObject("paymentInstructions")?.let{TransferDetails(it)}
    }
    if(!guardian)item.optJSONObject("issueInstructions")?.let{original->
        TextButton(onClick={snapshot=!snapshot}){Text(stringResource(R.string.fee_snapshot))}
        if(snapshot)FinanceDocumentGroup{TransferDetails(original,showTitle=false,copyAllowed=false)}
    }
    val receipts=item.getJSONArray("receiptIds")
    (0 until receipts.length()).map{receipts.getString(it)}.distinct().forEachIndexed{index,id->
        TextButton(enabled=current,onClick={receipt(id)}){Text(stringResource(R.string.receipt_open)+" "+(index+1))}
    }

    if(current&&item.getBoolean("canInquire")){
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
private fun InvoiceCorrectionPanel(model:IdentityViewModel,item:JSONObject,openInvoice:(String)->Unit,current:Boolean,
    accountCurrent:()->Boolean,updateStage:(NativeInvoiceCorrectionStage)->Unit,refresh:()->Unit){
    val options=item.optJSONObject("correction")?:return
    val id=item.getString("id")
    val itemRevision=item.getInt("revision")
    val latestRevision by rememberUpdatedState(itemRevision)
    val latestCurrent by rememberUpdatedState(current)
    val coroutine=rememberCoroutineScope()
    val invoiceCorrectionFocus=remember{FocusRequester()}
    val launchFocus=remember{FocusRequester()}
    val discardFocus=remember{FocusRequester()}
    var expanded by remember{mutableStateOf(false)}
    var restore by remember{mutableStateOf(false)}
    var askDiscard by remember{mutableStateOf(false)}
    var closeAfterDiscard by remember{mutableStateOf(true)}
    var reason by remember{mutableStateOf("")}
    var baseline by remember{mutableIntStateOf(itemRevision)}
    var busyAction by remember{mutableStateOf<String?>(null)}
    var reply by remember{mutableStateOf<Int?>(null)}
    var error by remember{mutableStateOf<Int?>(null)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val dirty=reason.isNotBlank()
    val busy=busyAction!=null
    val outdated=dirty&&baseline!=itemRevision
    val takeAction=options.optBoolean("canCancel")||options.optBoolean("canReissue")
    val editing=expanded&&(takeAction||dirty||busy)
    SideEffect{updateStage(NativeInvoiceCorrectionStage(busy,dirty,editing))}
    LaunchedEffect(expanded,restore){
        withFrameNanos{}
        if(expanded)runCatching{invoiceCorrectionFocus.requestFocus()}
        else if(restore){runCatching{launchFocus.requestFocus()};restore=false}
    }
    fun discardCorrection(close:Boolean){
        reason="";baseline=itemRevision;reply=null;error=null;askDiscard=false
        if(close){expanded=false;restore=true}
    }
    if(askDiscard){
        LaunchedEffect(discardFocus){withFrameNanos{};runCatching{discardFocus.requestFocus()}}
        AlertDialog(onDismissRequest={askDiscard=false},text={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(enabled=!busy,onClick={if(!busy)discardCorrection(closeAfterDiscard)}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(modifier=Modifier.focusRequester(discardFocus),onClick={askDiscard=false}){Text(stringResource(R.string.cancel))}})
    }
    TextButton(enabled=!busy,modifier=Modifier.focusRequester(launchFocus),onClick={
        if(!expanded){baseline=itemRevision;expanded=true}
        else if(dirty){closeAfterDiscard=true;askDiscard=true}else discardCorrection(true)
    }){Text(stringResource(R.string.finance_invoice_correction))}
    if(!expanded)return
    if(editing)ActiveTask(preventBack=busy)
    val editable=current&&!outdated&&!busy
    fun submit(kind:String){
        if(busyAction!=null||!current||outdated||!accountCurrent()||
            (kind=="cancel"&&(!options.optBoolean("canCancel")||reason.trim().length !in 3..500))||
            (kind=="reissue"&&(!options.optBoolean("canReissue")||dirty)))return
        val revision=if(dirty)baseline else itemRevision
        busyAction=kind;reply=null;error=null
        val input=JSONObject().put("kind",kind).put("revision",revision)
        if(kind=="cancel")input.put("reason",reason.trim())
        coroutine.launch{
            try{
                check(accountCurrent()&&latestCurrent&&latestRevision==revision)
                val result=model.schoolCommand(attempts,"/finance/invoices/$id/corrections","POST",input){changed->
                    check(accountCurrent()&&nativeInvoiceCorrectionMatches(changed,id,revision,kind))
                }
                if(!accountCurrent())return@launch
                if(kind=="reissue"){
                    val source=model.financeObject("/finance/invoices/$id")
                    val replacement=result.getString("id")
                    check(accountCurrent()&&source.optString("id")==id&&source.optInt("revision")==revision+1&&
                        source.optJSONObject("correction")?.optString("replacementId")==replacement)
                    openInvoice(replacement)
                }else{
                    baseline=result.getInt("revision");reason="";reply=R.string.finance_invoice_cancelled_notice;refresh()
                }
            }catch(e:CancellationException){throw e}
            catch(e:HttpFailure){
                if(accountCurrent()){error=if(e.status==409)R.string.conflict else R.string.fee_save_failed;if(e.status==409)refresh()}
            }catch(_:Exception){if(accountCurrent())error=R.string.fee_save_failed}
            finally{busyAction=null}
        }
    }
    FinanceDocumentGroup{
        Text(stringResource(R.string.finance_invoice_correction),Modifier.focusRequester(invoiceCorrectionFocus).focusable().semantics{heading()},
            style=MaterialTheme.typography.titleLarge)
        options.optString("reason").takeIf{!options.isNull("reason")&&it.isNotBlank()}?.let{Text(isolate(it))}
        options.optString("replacementId").takeIf{!options.isNull("replacementId")&&it.isNotBlank()}?.let{replacement->
            TextButton(enabled=editable&&!dirty,onClick={if(accountCurrent()&&!dirty)openInvoice(replacement)}){Text(stringResource(R.string.finance_replacement_open))}
        }
        if(outdated){
            Text(stringResource(R.string.conflict),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            SchoolButton(stringResource(R.string.fee_payer_reload),enabled=current&&!busy,onClick={closeAfterDiscard=false;askDiscard=true})
        }
        if(options.optBoolean("canCancel")||dirty){
            Text(stringResource(R.string.finance_cancel_hint))
            val invalid=dirty&&reason.trim().length<3
            OutlinedTextField(reason,{if(reason.isBlank())baseline=itemRevision;reason=it.take(500)},modifier=Modifier.fillMaxWidth(),
                label={Text(stringResource(R.string.receipt_reason))},shape=SchoolInputShape(),minLines=3,maxLines=6,
                enabled=editable&&options.optBoolean("canCancel"),isError=invalid,
                supportingText=if(invalid){{Text(stringResource(R.string.finance_invoice_reason_invalid))}}else null)
            SchoolButton(stringResource(R.string.finance_cancel_invoice),variant=SchoolButtonVariant.Destructive,
                enabled=editable&&options.optBoolean("canCancel")&&reason.trim().length>=3,busy=busyAction=="cancel",reserveBusy=true,onClick={submit("cancel")})
        }
        if(options.optBoolean("canReissue")){
            Text(stringResource(R.string.finance_reissue_hint))
            SchoolButton(stringResource(R.string.finance_reissue_invoice),variant=SchoolButtonVariant.Primary,
                enabled=editable&&!dirty,busy=busyAction=="reissue",reserveBusy=true,onClick={submit("reissue")})
        }
        reply?.let{Text(stringResource(it)+" · "+isolate(item.getString("invoiceNumber")),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
        error?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
    }
}
