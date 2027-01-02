package de.madrasty.app.finance

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolButton
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import de.madrasty.app.ui.SchoolToggleRow
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.focusable
import androidx.compose.material3.HorizontalDivider
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.SchoolSearchField
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonRegion
import de.madrasty.app.ui.formatSchoolDate
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.school.scheduleRead
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.material3.TextButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.string
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

@Composable
internal fun FinancePdfButton(model:IdentityViewModel,kind:String,id:String,number:String,grouped:Boolean=false){
    val context=LocalContext.current
    val scope=rememberCoroutineScope()
    val actor=model.session?.actor
    val locale=if(LocalConfiguration.current.locales[0].language=="ar")"ar" else "de"
    var busy by remember(actor,id){mutableStateOf(false)}
    var message by remember(actor,id){mutableStateOf<Int?>(null)}
    val save=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")){uri->
        if(uri==null||actor==null){busy=false}else scope.launch{
            try{
                if(model.session?.actor!=actor)return@launch
                val bytes=model.schoolFinancePdf("/finance/$kind/$id/pdf?locale=$locale")
                if(model.session?.actor!=actor)return@launch
                withContext(Dispatchers.IO){requireNotNull(context.contentResolver.openOutputStream(uri,"w")).use{it.write(bytes)}}
                message=R.string.saved
            }catch(c:CancellationException){throw c}catch(_:Exception){message=R.string.finance_report_export_failed}finally{busy=false}
        }
    }
    val download={message=null;busy=true;save.launch(number.replace(Regex("[^A-Za-z0-9_.-]"),"_")+".pdf")}
    SchoolButton(
        label=stringResource(if(grouped) R.string.parent_invoice_pdf else R.string.finance_pdf),
        onClick=download,modifier=if(grouped) Modifier.fillMaxWidth() else Modifier,busy=busy,reserveBusy=true,
    )
    message?.let{Text(stringResource(it))}
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AutomaticIssueTimePicker(value:String,enabled:Boolean,onChange:(String)->Unit){
    val focus=remember{FocusRequester()}
    var visible by remember{mutableStateOf(false)}
    val timeLabel=stringResource(R.string.finance_auto_issue_time)
    val chooseLabel=stringResource(R.string.choose)
    val cancelLabel=stringResource(R.string.cancel)
    OutlinedButton(enabled=enabled,onClick={visible=true},modifier=Modifier.fillMaxWidth().focusRequester(focus).testTag("automatic-issue-time")){
        Text(timeLabel+" · "+isolate(value))
    }
    var returning by remember { mutableStateOf(false) }
    fun closeTime(){visible=false;returning=true}
    LaunchedEffect(enabled){if(!enabled)visible=false}
    LaunchedEffect(returning,enabled){if(returning&&enabled){withFrameNanos{};runCatching{focus.requestFocus()};returning=false}}
    if(visible&&enabled){
        val initial=runCatching{java.time.LocalTime.parse(value)}.getOrDefault(java.time.LocalTime.MIDNIGHT)
        val state=rememberTimePickerState(initialHour=initial.hour,initialMinute=initial.minute,is24Hour=true)
        AlertDialog(onDismissRequest={closeTime()},title={Text(timeLabel)},
            text={TimePicker(state=state)},
            confirmButton={TextButton(onClick={
                onChange(String.format(java.util.Locale.ROOT,"%02d:%02d",state.hour,state.minute));closeTime()
            },modifier=Modifier.testTag("automatic-issue-time-confirm")){Text(chooseLabel)}},
            dismissButton={TextButton(onClick={closeTime()}){Text(cancelLabel)}})
    }
}

private data class AutomaticBillingSnapshot(val value:JSONObject,val version:Int)

@Composable
internal fun AutomaticBillingPanel(model:IdentityViewModel,editing:Boolean,refresh:Int,accountCurrent:()->Boolean,
    browseLatest:Boolean,editFocus:FocusRequester,restoreFocus:Boolean,onFocusRestored:()->Unit,open:()->Unit,
    dirty:(Boolean)->Unit,pending:(Boolean)->Unit,saved:()->Unit){
    val state=scheduleRead("/finance/automatic-billing",refresh,{AutomaticBillingSnapshot(model.financeObject(it),refresh)},
        retainConfirmed=true,retainedScope=model.session?.actor)
    val ready=accountCurrent()&&browseLatest&&(state as? AsyncState.Ready)?.content?.version==refresh
    if(!editing)Text(stringResource(R.string.finance_auto),style=MaterialTheme.typography.titleMedium)
    LaunchedEffect(restoreFocus,ready,editing){
        if(restoreFocus&&ready&&!editing){withFrameNanos{};if(runCatching{editFocus.requestFocus()}.getOrDefault(false))onFocusRestored()}
    }
    AsyncSurface(state,SkeletonShape.Settings){snapshot->
        val data=snapshot.value
        if(editing)AutomaticBillingEditor(model,data,ready,accountCurrent,dirty,pending,saved)
        else FinanceDocumentGroup {
            val locale=LocalConfiguration.current.locales[0]
            val start=java.time.YearMonth.parse(data.getString("startMonth")).format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",locale))
            Text(stringResource(if(data.getBoolean("enabled"))R.string.finance_auto_enabled else R.string.fee_auto_off))
            Text(stringResource(R.string.finance_auto_start)+" · "+isolate(start))
            Text(stringResource(R.string.finance_auto_issue_day)+" · "+isolate(data.getString("issueDay")))
            AutomaticBillingTerms(data,data.getInt("issueDay"),catchup=false)
            if(data.getInt("missingPayers")>0)Text(stringResource(R.string.finance_auto_missing,data.getInt("missingPayers")))
            val unreachable=(data.optJSONArray("payerIssues")?.let{issues->(0 until issues.length()).count{issues.getJSONObject(it).optString("reason")=="payer_unreachable"}}?:0)
            if(unreachable>0)Text(stringResource(R.string.fee_notifications_unreachable,unreachable))
            var showTime by remember{mutableStateOf(false)}
            SchoolButton(stringResource(R.string.fee_schedule_details),onClick={showTime=!showTime})
            if(showTime)Text(stringResource(R.string.finance_auto_issue_time)+" · "+isolate(data.getString("issueTime")))
            SchoolButton(stringResource(R.string.fee_edit_billing),onClick=open,enabled=ready,
                modifier=Modifier.focusRequester(editFocus).testTag("automatic-billing-edit"))
        }
    }
}

@Composable
private fun AutomaticBillingTerms(data:JSONObject,selectedDay:Int,catchup:Boolean){
    val zone=data.getString("timezone")
    Text(stringResource(R.string.finance_auto_timezone,isolate(zone)))
    if(!data.isNull("nextIssueAt")){
        val locale=LocalConfiguration.current.locales[0]
        val instant=data.getString("nextIssueAt")
        val local=runCatching{java.time.Instant.parse(instant).atZone(java.time.ZoneId.of(zone))
            .format(java.time.format.DateTimeFormatter.ofLocalizedDateTime(java.time.format.FormatStyle.MEDIUM,java.time.format.FormatStyle.SHORT).withLocale(locale))}
            .getOrDefault(instant)
        Text(stringResource(R.string.finance_auto_next,isolate(local)))
    }
    if(catchup)Text(stringResource(R.string.finance_auto_catchup))
    if(!data.isNull("dueDay")){
        val due=data.getInt("dueDay")
        Text(stringResource(if(selectedDay>due)R.string.finance_auto_due_next else R.string.finance_auto_due,due))
    }
}

@Composable
private fun AutomaticBillingEditor(model:IdentityViewModel,data:JSONObject,current:Boolean,accountCurrent:()->Boolean,
    dirty:(Boolean)->Unit,pending:(Boolean)->Unit,saved:()->Unit){
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val schoolMonth=data.getString("schoolMonth")
    val revision=data.getInt("revision")
    val initialRevision=remember{revision}
    val initialEnabled=remember{data.getBoolean("enabled")}
    val initialStart=remember{data.getString("startMonth")}
    val initialDay=remember{data.getInt("issueDay")}
    val initialTime=remember{data.getString("issueTime")}
    var enabled by remember{mutableStateOf(initialEnabled)}
    var start by remember{mutableStateOf(initialStart)}
    var issueDay by remember{mutableStateOf(initialDay.toString())}
    var issueTime by remember{mutableStateOf(initialTime)}
    var busy by remember{mutableStateOf(false)}
    val editable=current&&!busy&&revision==initialRevision
    val changed=enabled!=initialEnabled||start!=initialStart||issueDay!=initialDay.toString()||issueTime!=initialTime
    val validDay=issueDay.toIntOrNull()?.let{it in 1..31}==true
    val validTime=Regex("^(?:[01][0-9]|2[0-3]):[0-5][0-9]$").matches(issueTime)
    val catchup=enabled&&start<=schoolMonth
    var acknowledged by remember(enabled,start,issueDay,issueTime){mutableStateOf(false)}
    SideEffect{dirty(changed)}
    FinanceDocumentGroup {
        if(revision!=initialRevision)Text(stringResource(R.string.conflict))
        SchoolToggleRow(stringResource(R.string.finance_auto_enabled),enabled,asSwitch=true,enabled=editable){enabled=it}
        FinanceMonthPicker(start,defaultPeriod=schoolMonth,enabled=editable,label=R.string.finance_auto_start,
            allowed={it==initialStart||it>=schoolMonth}){start=it}
        FeeNumericField(R.string.finance_auto_issue_day,issueDay,editable=editable,errorMessage=if(!validDay)stringResource(R.string.fee_day_invalid) else null){issueDay=financeDigits(it).take(2)}
        AutomaticIssueTimePicker(issueTime,enabled=editable){issueTime=it}
        AutomaticBillingTerms(data,issueDay.toIntOrNull()?:initialDay,catchup=catchup)
        if(catchup)SchoolToggleRow(stringResource(R.string.fee_auto_catchup_ack),acknowledged,asSwitch=false,enabled=editable){acknowledged=it}
        val valid=editable&&changed&&validBillingMonth(start)&&(start==initialStart||start>=schoolMonth)&&validDay&&validTime&&(!catchup||acknowledged)
        Submit(valid,success=null,modifier=Modifier.testTag("automatic-billing-save"),failureLabel=R.string.fee_save_failed,onPendingChange={busy=it;pending(it)}){
            check(accountCurrent())
            val input=JSONObject().put("enabled",enabled).put("startMonth",start)
                .put("issueDay",issueDay.toInt()).put("issueTime",issueTime).put("revision",revision)
            model.schoolCommand(attempts,"/finance/automatic-billing","PUT",input){receipt->
                check(accountCurrent()&&receipt.getInt("revision")==revision+1&&receipt.getBoolean("enabled")==input.getBoolean("enabled")&&
                    receipt.getString("startMonth")==input.getString("startMonth")&&receipt.getInt("issueDay")==input.getInt("issueDay")&&
                    receipt.getString("issueTime")==input.getString("issueTime"))
            }
            saved()
        }
    }
}

internal data class NativeCashbookGate(val busy:Boolean,val exit:(()->Unit)->Unit)
private data class NativeCashbookSnapshot(val body:JSONObject,val version:Int)
private data class NativeCashClaim(val input:JSONObject,val path:String,val actorId:String,val currency:String,val kind:String,
    val signedMinor:Long,val description:String,val month:String,val date:String?=null,val reversalOf:String?=null)
private data class NativeCashProof(val id:String,val claim:NativeCashClaim)
private data class NativeCashConfirmation(val description:String,val date:String,val signedMinor:Long,val currency:String)

private fun nativeCashLedgerMatches(rows:List<JSONObject>,month:String,channel:String)=
    rows.map{it.optString("id")}.toSet().size==rows.size&&rows.all{entry->
        entry.optString("id").isNotBlank()&&entry.optString("date").startsWith(month+"-")&&
            entry.optString("channel") in setOf("cash","bank","transfer")&&(when(channel){"cash_account"->entry.optString("channel") in setOf("cash","transfer");"bank_account"->entry.optString("channel") in setOf("bank","transfer");else->entry.optString("channel")==channel})
    }
private fun nativeCashEntryMatches(row:JSONObject,proof:NativeCashProof):Boolean{
    val claim=proof.claim
    return row.optString("id")==proof.id&&row.optString("actorId")==claim.actorId&&row.optString("kind")==claim.kind&&
        row.optLong("signedMinor")==claim.signedMinor&&(claim.date==null||row.optString("date")==claim.date)&&
        row.string("reversalOf")==claim.reversalOf&&row.optString("description")==claim.description
}

@Composable
internal fun CashbookPanel(model:IdentityViewModel,openReceipt:(String,String,String)->Unit,onTaskGate:(NativeCashbookGate?)->Unit,month:String,onMonthChange:(String)->Unit,initialAccount:String="cash"){
    val actor=model.session?.actor?:return
    var refresh by remember(actor){mutableIntStateOf(0)}
    var account by remember(actor,initialAccount){mutableStateOf(if(initialAccount=="bank")"bank" else "cash")}
    var activeEditor by remember(actor){mutableStateOf<String?>(null)}
    var selectedMovement by remember(actor){mutableStateOf<JSONObject?>(null)}
    var restore by remember(actor){mutableStateOf<String?>(null)}
    var confirmed by remember(actor){mutableStateOf<NativeCashConfirmation?>(null)}
    val editorOrigin=remember{FocusRequester()}
    val headingFocus=remember{FocusRequester()}
    val read=scheduleRead("/finance/cashbook"+if(validBillingMonth(month))"?month=$month" else "",refresh,{path->
        NativeCashbookSnapshot(model.financeObject(path),refresh)
    },retainConfirmed=true,retainedScope=actor)
    val cashbookCurrent=(read as? AsyncState.Ready)?.content?.version==refresh&&model.session?.actor==actor
    AsyncSurface(read,SkeletonShape.Finance){snapshot->
        val data=snapshot.body
        val currency=data.getString("currency")
        val shownMonth=data.getString("month")
        if(month.isNotBlank()&&month!=shownMonth){AsyncSurface<JSONObject>(AsyncState.Error({refresh++}),SkeletonShape.Finance){};return@AsyncSurface}
        val schoolDate=data.getString("schoolDate")
        val locale=LocalConfiguration.current.locales[0]
        val maxMonth=schoolDate.take(7)
        FinanceMonthPicker(shownMonth,defaultPeriod=maxMonth,enabled=activeEditor==null,label=R.string.cashbook_month,allowed={it<=maxMonth}){onMonthChange(it);confirmed=null}
        androidx.compose.material3.TabRow(selectedTabIndex=if(account=="cash")0 else 1){
            for((value,label) in listOf("cash" to R.string.finance_ledger_cash,"bank" to R.string.finance_ledger_bank)){
                androidx.compose.material3.Tab(selected=account==value,onClick={account=value;confirmed=null},enabled=activeEditor==null,text={Text(stringResource(label))})
            }
        }
        if(account=="cash"){
        FinanceBalanceCard(stringResource(R.string.cashbook_period_balance),financeDisplayMoney(data.getLong("closingMinor"),currency),primaryMetric=true)
        FinanceDocumentGroup{
            Text(isolate(YearMonth.parse(shownMonth).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))),
                Modifier.focusRequester(headingFocus).focusable().semantics{heading()})
            for((field,label) in listOf("incomeMinor" to R.string.cashbook_income,"expenseMinor" to R.string.cashbook_expense)){
                Text(stringResource(label)+" · "+financeDisplayMoney(data.getLong(field),currency))
            }
            var details by remember(actor,shownMonth){mutableStateOf(false)}
            val disclosureState=stringResource(if(details)R.string.school_section_expanded else R.string.school_section_collapsed)
            SchoolButton(stringResource(R.string.cashbook_period_details),onClick={details=!details},
                modifier=Modifier.semantics{stateDescription=disclosureState})
            if(details)for((field,label) in listOf("openingMinor" to R.string.cashbook_opening_period,"depositsMinor" to R.string.cashbook_deposit,"refundsMinor" to R.string.finance_report_refunded,"correctionsMinor" to R.string.cashbook_correction)){
                Text(stringResource(label)+" · "+financeDisplayMoney(data.getLong(field),currency))
            }
        }
        } else FinanceDocumentGroup{
            Text(stringResource(R.string.cashbook_recorded_bank),style=MaterialTheme.typography.titleMedium)
            Text(stringResource(R.string.cashbook_recorded_bank_hint),style=MaterialTheme.typography.bodySmall)
            val bank=data.optJSONObject("recordedBank")
            val inflow=bank?.optLong("inflowMinor",-1)?:-1
            val outflow=bank?.optLong("outflowMinor",-1)?:-1
            val net=bank?.optLong("netMinor",Long.MIN_VALUE)?:Long.MIN_VALUE
            if(inflow in 0..9007199254740991L&&outflow in 0..9007199254740991L&&net==inflow-outflow){
                for((label,value) in listOf(R.string.cashbook_bank_inflow to inflow,R.string.cashbook_bank_outflow to outflow,R.string.cashbook_bank_net to net)){
                    Text(stringResource(label)+" · "+financeDisplayMoney(value,currency))
                }
            }else Text(stringResource(R.string.cashbook_bank_totals_unavailable))
        }
        if(account=="bank")data.optJSONObject("bankReconciliation")?.let{bankStatus->
            val bankScope=bankStatus.optJSONObject("current")
            val latest=bankStatus.optJSONObject("latest")
            FinanceDocumentGroup{
                Text(stringResource(R.string.bank_statement_title),style=MaterialTheme.typography.titleMedium)
                Text(stringResource(R.string.bank_statement_hint),style=MaterialTheme.typography.bodySmall)
                if(latest!=null){
                    val declaredCurrency=latest.getString("currency")
                    Text(isolate(latest.getString("maskedIban"))+" · "+isolate(formatSchoolDate(latest.getString("periodEnd"),locale)))
                    Text(stringResource(R.string.bank_statement_reference)+" · "+isolate(latest.getString("statementReference")))
                    for((field,label) in listOf("openingMinor" to R.string.bank_statement_opening,"closingMinor" to R.string.bank_statement_closing,"recordedNetMinor" to R.string.bank_statement_saved_net,"varianceMinor" to R.string.bank_statement_variance))Text(stringResource(label)+" · "+financeDisplayMoney(latest.getLong(field),declaredCurrency))
                    val same=bankScope!=null&&listOf("bankVersionId","currency","periodEnd","ledgerFingerprint").all{latest.optString(it)==bankScope.optString(it)}
                    Text(stringResource(if(!same)R.string.bank_statement_stale else if(latest.getLong("varianceMinor")==0L)R.string.bank_statement_matched else R.string.bank_statement_difference),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                }
                if(bankScope==null)Text(stringResource(R.string.bank_statement_unattributed))
                else if(bankScope.optBoolean("canDeclare")&&activeEditor==null)TextButton(enabled=cashbookCurrent,onClick={selectedMovement=null;activeEditor="bank-declaration";confirmed=null}){Text(stringResource(R.string.bank_statement_new))}
            }
        }
        confirmed?.let{entry->FinanceDocumentGroup{
            Text(stringResource(R.string.cashbook_saved_verified),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            Text(isolate(entry.description)+" · "+isolate(formatSchoolDate(entry.date,locale))+" · "+financeDisplayMoney(entry.signedMinor,entry.currency))
        }}
        val editor=activeEditor
        if(account=="cash"&&data.getBoolean("canPost")&&editor==null)SchoolButton(stringResource(R.string.finance_new_movement),
            enabled=cashbookCurrent,variant=SchoolButtonVariant.Primary,
            modifier=if(restore=="new")Modifier.focusRequester(editorOrigin) else Modifier,
            onClick={selectedMovement=null;activeEditor="new";confirmed=null})
        if(editor=="bank-declaration")key(editor){
            NativeBankStatementEditor(model,data,cashbookCurrent,{model.session?.actor==actor},onTaskGate,{refresh++}){saved->activeEditor=null;selectedMovement=null;if(saved)refresh++}
        }else if(editor!=null)key(editor){
            NativeCashbookEditor(model,data,selectedMovement,cashbookCurrent&&data.getBoolean("canPost"),{model.session?.actor==actor},
                onTaskGate=onTaskGate,closed={saved->
                    restore=editor;activeEditor=null;selectedMovement=null
                    if(saved!=null){confirmed=saved;refresh++}
                })
        }
        var search by remember(actor,shownMonth,account){mutableStateOf("")}
        var transfersOnly by remember(actor,shownMonth,account){mutableStateOf(false)}
        val channel=if(transfersOnly)"transfer" else if(account=="cash")"cash_account" else "bank_account"
        SchoolSearchField(R.string.finance_ledger_search,search,{search=it.take(100)},enabled=editor==null)
        val channels=mapOf("cash" to R.string.finance_ledger_cash,"bank" to R.string.finance_ledger_bank,"transfer" to R.string.finance_ledger_transfer)
        SchoolToggleRow(stringResource(R.string.cashbook_transfers_only),transfersOnly,asSwitch=false,enabled=editor==null){transfersOnly=it}
        val filter="&channel=$channel"
        val empty=if(search.isNotBlank()||transfersOnly)stringResource(R.string.cashbook_filtered_empty) else null
        SkeletonRegion(SkeletonShape.Records){
            val rows=academicPages(model,"/finance/ledger?limit=25&month=$shownMonth&q=${Uri.encode(search.trim())}$filter",refresh,
                emptyMessage=empty,preservePagination=true){items->
                if(!nativeCashLedgerMatches(items,shownMonth,channel)){
                    Text(stringResource(R.string.generic_error));SchoolButton(stringResource(R.string.retry),onClick={refresh++})
                }else if(items.isNotEmpty())PolishGroup{
                    Column{
                        items.forEachIndexed{index,entry->
                            val id=entry.getString("id")
                            key(id){
                                if(index>0)HorizontalDivider()
                                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                                    if(!entry.isNull("reversalOf"))Text(stringResource(R.string.cashbook_correction),style=MaterialTheme.typography.titleMedium)
                                    Text((if(!entry.isNull("receiptId"))stringResource(R.string.cashbook_receipt_reference)+" · " else "")+isolate(entry.getString("description"))+" · "+isolate(formatSchoolDate(entry.getString("date"),locale)))
                                    val signed=entry.getLong("signedMinor")
                                    val entryChannel=entry.getString("channel")
                                    val direction=if(entryChannel=="transfer")stringResource(if(signed<0)R.string.cashbook_to_bank else R.string.cashbook_to_cash) else stringResource(channels.getValue(entryChannel))
                                    Text(direction, style=MaterialTheme.typography.bodySmall)
                                    Text(financeDisplayMoney(if(entryChannel=="transfer"&&account=="bank")-signed else signed,entry.getString("currency")),style=MaterialTheme.typography.titleMedium)
                                    if(editor==null)entry.string("receiptId")?.let{receiptId->
                                        TextButton(onClick={openReceipt(receiptId,shownMonth,account)}){Text(stringResource(R.string.receipt_open))}
                                    }
                                    if(editor==null&&data.getBoolean("canPost")&&entry.optBoolean("canReverse")){
                                        TextButton(enabled=cashbookCurrent,modifier=if(restore==id)Modifier.focusRequester(editorOrigin) else Modifier,
                                            onClick={selectedMovement=entry;activeEditor=id;confirmed=null}){Text(stringResource(R.string.cashbook_correct))}
                                    }
                                }
                            }
                        }
                    }
                }
            }
            LaunchedEffect(restore,rows,cashbookCurrent){
                val target=restore
                if(target!=null&&cashbookCurrent&&(target=="new"||rows!=null)){
                    withFrameNanos{}
                    val canRestore=target=="new"||rows?.any{it.optString("id")==target&&it.optBoolean("canReverse")}==true
                    runCatching{(if(canRestore)editorOrigin else headingFocus).requestFocus()}
                    restore=null
                }
            }
        }
    }
}

private fun statementMinor(value:String,currency:String):Long?{
    val normalized=value.trim().map{character->character.digitToIntOrNull()?.toString()?:character.toString()}.joinToString("")
    val negative=normalized.startsWith("-")
    val magnitude=if(negative)normalized.drop(1)else normalized
    if(magnitude.matches(Regex("0+([.,٫]0+)?")))return 0L
    return financeMinor(magnitude,currency,100_000_000_000_000L)?.let{if(negative)-it else it}
}

@Composable
private fun NativeBankStatementEditor(model:IdentityViewModel,data:JSONObject,current:Boolean,accountCurrent:()->Boolean,onTaskGate:(NativeCashbookGate?)->Unit,refresh:()->Unit,closed:(Boolean)->Unit){
    val scope=data.optJSONObject("bankReconciliation")?.optJSONObject("current")
    val currency=data.getString("currency")
    var opening by remember{mutableStateOf("")};var closing by remember{mutableStateOf("")};var reference by remember{mutableStateOf("")}
    var attested by remember{mutableStateOf(false)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf<Int?>(null)}
    var frozen by remember{mutableStateOf<JSONObject?>(null)};var proof by remember{mutableStateOf<String?>(null)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()} ; var discard by remember{mutableStateOf<(() -> Unit)?>(null)}
    val dirty=rememberUpdatedState(opening.isNotBlank()||closing.isNotBlank()||reference.isNotBlank()||attested||frozen!=null||proof!=null)
    val waiting=rememberUpdatedState(busy)
    val gate:(()->Unit)->Unit={destination->if(!waiting.value){if(dirty.value)discard=destination else destination()}}
    DisposableEffect(busy){onTaskGate(NativeCashbookGate(busy,gate));onDispose{onTaskGate(null)}}
    ActiveTask(preventBack=busy)
    discard?.let{destination->AlertDialog(onDismissRequest={discard=null},text={Text(stringResource(R.string.publish_unsaved_changes))},
        confirmButton={TextButton(enabled=!busy,onClick={discard=null;destination()}){Text(stringResource(R.string.publish_discard_changes))}},dismissButton={TextButton(onClick={discard=null}){Text(stringResource(R.string.cancel))}})}
    FinanceDocumentGroup{
        Text(stringResource(R.string.bank_statement_new),style=MaterialTheme.typography.titleLarge)
        if(scope==null||!scope.optBoolean("canDeclare")){Text(stringResource(R.string.bank_statement_unattributed));TextButton(onClick={gate{closed(false)}}){Text(stringResource(R.string.back))};return@FinanceDocumentGroup}
        Text(isolate(scope.getString("maskedIban"))+" · "+isolate(scope.getString("periodEnd")))
        Text(stringResource(R.string.cashbook_bank_net)+" · "+financeMoney(scope.getLong("recordedNetMinor"),currency))
        val editable=current&&!busy&&frozen==null&&proof==null
        Field(R.string.bank_statement_opening,opening,editable=editable){opening=it.take(24)}
        Field(R.string.bank_statement_closing,closing,editable=editable){closing=it.take(24)}
        Field(R.string.bank_statement_reference,reference,editable=editable){reference=it.take(160)}
        SchoolToggleRow(stringResource(R.string.bank_statement_attest),attested,enabled=editable){attested=it}
        val start=statementMinor(opening,currency);val end=statementMinor(closing,currency)
        if(start!=null&&end!=null)Text(stringResource(R.string.bank_statement_variance)+" · "+financeMoney(end-start-scope.getLong("recordedNetMinor"),currency))
        error?.let{Text(stringResource(it),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
        val path="/finance/cashbook/bank-reconciliation"
        Submit(current&&!busy&&(frozen!=null||proof!=null||start!=null&&end!=null&&reference.trim().length>=3&&attested),if(proof!=null)R.string.cashbook_proof_retry else if(frozen!=null)R.string.cashbook_proof_retry else R.string.school_save,success=null,onPendingChange={busy=it}){
            if(!accountCurrent())return@Submit
            val action=frozen?:JSONObject().put("month",data.getString("month")).put("bankVersionId",scope.getString("bankVersionId")).put("expectedRevision",scope.getInt("revision")).put("ledgerFingerprint",scope.getString("ledgerFingerprint")).put("periodEnd",scope.getString("periodEnd")).put("openingMinor",requireNotNull(start)).put("closingMinor",requireNotNull(end)).put("statementReference",reference.trim()).put("attested",true)
            frozen=action;error=null
            val op="POST:$path";val attempt=attempts[op]?: (action.toString() to java.util.UUID.randomUUID().toString());attempts[op]=attempt
            try{
                val id=proof?:model.schoolCommand(attempts,path,"POST",action).getString("id").also{proof=it}
                if(!accountCurrent())return@Submit
                val verified=model.financeObject("/finance/cashbook?month="+data.getString("month")).optJSONObject("bankReconciliation")?.optJSONObject("latest")
                if(!accountCurrent())return@Submit
                if(verified!=null&&verified.optString("id")==id&&verified.optLong("openingMinor")==action.getLong("openingMinor")&&verified.optLong("closingMinor")==action.getLong("closingMinor")&&verified.optString("bankVersionId")==action.getString("bankVersionId")&&verified.optString("statementReference")==action.getString("statementReference")){closed(true)}else error=R.string.cashbook_proof_pending
            }catch(c:CancellationException){throw c}catch(failure:HttpFailure){if(accountCurrent()){if(proof!=null||failure.status>=500||failure.status in setOf(408,429)){attempts[op]=attempt;error=R.string.cashbook_uncertain}else{frozen=null;attested=false;error=R.string.fee_save_failed;refresh()}}}catch(_:Exception){if(accountCurrent()){attempts[op]=attempt;error=R.string.cashbook_uncertain}}
        }
        TextButton(enabled=!busy,onClick={gate{closed(false)}}){Text(stringResource(R.string.cancel))}
    }
}

@Composable
private fun NativeCashbookEditor(model:IdentityViewModel,data:JSONObject,entry:JSONObject?,current:Boolean,accountCurrent:()->Boolean,
    onTaskGate:(NativeCashbookGate?)->Unit,closed:(NativeCashConfirmation?)->Unit){
    val actor=model.session?.actor?:return
    val kinds=linkedMapOf("income" to R.string.cashbook_income,"donation" to R.string.cashbook_donation,"expense" to R.string.cashbook_expense,"bank_deposit" to R.string.cashbook_deposit)
    val currency=data.getString("currency")
    val initialDay=remember{data.getString("schoolDate")}
    var kind by remember{mutableStateOf("expense")}
    var date by remember{mutableStateOf(initialDay)}
    var amount by remember{mutableStateOf("")}
    var description by remember{mutableStateOf("")}
    var busy by remember{mutableStateOf(false)}
    var cashProof by remember{mutableStateOf<NativeCashProof?>(null)}
    var frozenCashAction by remember{mutableStateOf<NativeCashClaim?>(null)}
    var mismatch by remember{mutableStateOf(false)}
    var error by remember{mutableStateOf<Int?>(null)}
    var discardCashDestination by remember{mutableStateOf<(() -> Unit)?>(null)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val cashEditorFocus=remember{FocusRequester()}
    val keepEditFocus=remember{FocusRequester()}
    val dirty=description.isNotBlank()||amount.isNotBlank()||kind!="expense"||date!=initialDay||cashProof!=null||frozenCashAction!=null||mismatch
    val wait=rememberUpdatedState(busy)
    val incomplete=rememberUpdatedState(dirty)
    val gate:(()->Unit)->Unit={destination->if(!wait.value){if(incomplete.value)discardCashDestination=destination else destination()}}
    DisposableEffect(busy){
        onTaskGate(NativeCashbookGate(busy,gate))
        onDispose{onTaskGate(null)}
    }
    ActiveTask(preventBack=busy)
    LaunchedEffect(cashEditorFocus){withFrameNanos{};runCatching{cashEditorFocus.requestFocus()}}
    if(discardCashDestination!=null){
        LaunchedEffect(keepEditFocus){withFrameNanos{};runCatching{keepEditFocus.requestFocus()}}
        AlertDialog(onDismissRequest={discardCashDestination=null},text={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(enabled=!busy,onClick={if(!busy){val leave=discardCashDestination;discardCashDestination=null;leave?.invoke()}}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(modifier=Modifier.focusRequester(keepEditFocus),onClick={discardCashDestination=null}){Text(stringResource(R.string.cancel))}})
    }
    suspend fun verifyNativeCash(proof:NativeCashProof){
        val claim=proof.claim
        try{
            var snapshot=model.financeObject("/finance/cashbook?month="+claim.month)
            if(!accountCurrent())return
            var match=snapshot.financeRows("entries").firstOrNull{it.optString("id")==proof.id}
            if(match==null&&claim.reversalOf!=null&&snapshot.optString("schoolDate").take(7)!=claim.month){
                snapshot=model.financeObject("/finance/cashbook")
                if(!accountCurrent())return
                match=snapshot.financeRows("entries").firstOrNull{it.optString("id")==proof.id}
            }
            if(match==null){error=R.string.cashbook_proof_pending;return}
            if(snapshot.optString("currency")!=claim.currency||!nativeCashEntryMatches(match,proof)){
                mismatch=true;cashProof=null;error=R.string.cashbook_proof_mismatch;return
            }
            cashProof=null;frozenCashAction=null;closed(NativeCashConfirmation(match.getString("description"),match.getString("date"),match.getLong("signedMinor"),claim.currency))
        }catch(c:CancellationException){throw c}
        catch(_:Exception){if(accountCurrent())error=R.string.cashbook_proof_pending}
    }
    FinanceDocumentGroup{
        Text(stringResource(if(entry==null)R.string.finance_new_movement else R.string.cashbook_correct),
            Modifier.focusRequester(cashEditorFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
        error?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        val proof=cashProof
        if(proof!=null||mismatch){
            if(proof!=null)Submit(!busy,R.string.cashbook_proof_retry,success=null,onPendingChange={busy=it}){verifyNativeCash(proof)}
            TextButton(enabled=!busy,onClick={gate{closed(null)}}){Text(stringResource(R.string.back))}
        }else{
            val editable=current&&!busy&&frozenCashAction==null
            val minor=financeMinor(amount,currency,100_000_000_000_000L)
            val outgoing=kind=="expense"||kind=="bank_deposit"
            if(entry==null){
                PolishGroup{for((wire,label) in kinds)PolishRow(title=stringResource(label),selected=kind==wire,enabled=editable,onClick={kind=wire})}
                val today=LocalDate.parse(data.getString("schoolDate"))
                PolishDateField(R.string.receipt_date,date,initialMonth=today,enabled=editable,clearable=false,adaptiveDialog=true,
                    allowedDate={it>=LocalDate.of(1900,1,1)&&it<=today}){date=it}
                FeeNumericField(R.string.finance_amount,amount,editable=editable,decimal=true){amount=it.take(24)}
                if(outgoing)Text(stringResource(R.string.cashbook_balance)+" · "+financeMoney(data.getLong("balanceMinor"),currency))
            }else{
                Text(stringResource(R.string.cashbook_correction_hint))
                Text(financeMoney(-entry.getLong("signedMinor"),entry.getString("currency")))
            }
            Field(if(entry==null)R.string.cashbook_description else R.string.cashbook_correction_reason,description,editable=editable){description=it.take(500)}
            val validMovement=validFinanceDate(date)&&date>="1900-01-01"&&date<=data.getString("schoolDate")&&minor!=null&&(!outgoing||minor<=data.getLong("balanceMinor"))
            val allowed=current&&!busy&&(frozenCashAction!=null||description.trim().length>=3&&(if(entry==null)validMovement else entry.optBoolean("canReverse")))
            Submit(allowed,if(entry==null)R.string.school_save else R.string.cashbook_correction_confirm,success=null,
                onPendingChange={busy=it},failureLabel=R.string.fee_save_failed){
                if(!accountCurrent())return@Submit
                val claim=frozenCashAction?:if(entry==null){
                    val value=requireNotNull(minor)
                    NativeCashClaim(JSONObject().put("date",date).put("kind",kind).put("amountMinor",value).put("description",description.trim()),
                        "/finance/cashbook",actor.accountId,currency,kind,if(outgoing)-value else value,description.trim(),date.take(7),date)
                }else NativeCashClaim(JSONObject().put("movementId",entry.getString("id")).put("reason",description.trim()),
                    "/finance/cashbook/reversals",actor.accountId,entry.getString("currency"),"void",-entry.getLong("signedMinor"),
                    description.trim(),data.getString("schoolDate").take(7),reversalOf=entry.getString("id"))
                error=null
                try{
                    val receipt=model.schoolCommand(attempts,claim.path,"POST",claim.input)
                    if(accountCurrent()){
                        val id=receipt.optString("id")
                        frozenCashAction=null
                        if(id.isBlank()){mismatch=true;error=R.string.cashbook_proof_mismatch}
                        else{
                            val confirmation=NativeCashProof(id,claim);cashProof=confirmation;verifyNativeCash(confirmation)
                        }
                    }
                }catch(c:CancellationException){throw c}
                catch(failure:HttpFailure){
                    if(accountCurrent()){
                        if(failure.status>=500||failure.status in setOf(408,429)){frozenCashAction=claim;error=R.string.cashbook_uncertain}
                        else{frozenCashAction=null;error=R.string.fee_save_failed}
                    }
                }catch(_:Exception){if(accountCurrent()){frozenCashAction=claim;error=R.string.cashbook_uncertain}}
            }
            TextButton(enabled=!busy,onClick={gate{closed(null)}}){Text(stringResource(R.string.cancel))}
        }
    }
}
