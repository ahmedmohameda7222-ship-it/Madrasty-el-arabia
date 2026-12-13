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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.Modifier
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.material3.TextButton
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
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
private fun AutomaticIssueTimePicker(value:String,onChange:(String)->Unit){
    var visible by remember{mutableStateOf(false)}
    val timeLabel=stringResource(R.string.finance_auto_issue_time)
    val chooseLabel=stringResource(R.string.choose)
    val cancelLabel=stringResource(R.string.cancel)
    OutlinedButton(onClick={visible=true},modifier=Modifier.fillMaxWidth().testTag("automatic-issue-time")){
        Text(timeLabel+" · "+isolate(value))
    }
    if(visible){
        val initial=java.time.LocalTime.parse(value)
        val state=rememberTimePickerState(initialHour=initial.hour,initialMinute=initial.minute,is24Hour=true)
        AlertDialog(onDismissRequest={visible=false},title={Text(timeLabel)},
            text={TimePicker(state=state)},
            confirmButton={TextButton(onClick={
                onChange(String.format(java.util.Locale.ROOT,"%02d:%02d",state.hour,state.minute));visible=false
            },modifier=Modifier.testTag("automatic-issue-time-confirm")){Text(chooseLabel)}},
            dismissButton={TextButton(onClick={visible=false}){Text(cancelLabel)}})
    }
}

@Composable
internal fun AutomaticBillingPanel(model:IdentityViewModel){
    var refresh by remember{mutableIntStateOf(0)}
    val state=academicRead("/finance/automatic-billing",refresh){model.financeObject(it)}
    Text(stringResource(R.string.finance_auto),style=MaterialTheme.typography.titleMedium)
    AsyncSurface(state){data->
        key(data.getInt("revision")){
            val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
            val current=data.getString("schoolMonth")
            var enabled by remember{mutableStateOf(data.getBoolean("enabled"))}
            val storedStart=data.getString("startMonth")
            var start by remember{mutableStateOf(storedStart)}
            val storedDay=data.getInt("issueDay")
            val storedTime=data.getString("issueTime")
            var issueDay by remember{mutableStateOf(storedDay.toString())}
            var issueTime by remember{mutableStateOf(storedTime)}
            val validDay=issueDay.toIntOrNull()?.let{it in 1..31}==true
            val validTime=Regex("^(?:[01][0-9]|2[0-3]):[0-5][0-9]$").matches(issueTime)
            val zone=data.getString("timezone")
            SchoolToggleRow(stringResource(R.string.finance_auto_enabled),enabled,asSwitch=true){enabled=it}
            Field(R.string.finance_auto_start,start){start=financeDigits(it).take(7)}
            Field(R.string.finance_auto_issue_day,issueDay){issueDay=financeDigits(it).take(2)}
            AutomaticIssueTimePicker(issueTime){issueTime=it}
            Text(stringResource(R.string.finance_auto_timezone,isolate(zone)))
            if(!data.isNull("nextIssueAt")){
                val locale=LocalConfiguration.current.locales[0]
                val date=java.time.Instant.parse(data.getString("nextIssueAt")).atZone(java.time.ZoneId.of(zone))
                val formatted=date.format(java.time.format.DateTimeFormatter.ofLocalizedDateTime(java.time.format.FormatStyle.MEDIUM,java.time.format.FormatStyle.SHORT).withLocale(locale))
                Text(stringResource(R.string.finance_auto_next,isolate(formatted)))
            }
            if(enabled&&start<=current)Text(stringResource(R.string.finance_auto_catchup))
            if(!data.isNull("dueDay")){
                val due=data.getInt("dueDay")
                Text(stringResource(if((issueDay.toIntOrNull()?:0)>due) R.string.finance_auto_due_next else R.string.finance_auto_due,due))
            }
            if(data.getInt("missingPayers")>0)Text(stringResource(R.string.finance_auto_missing,data.getInt("missingPayers")))
            val issues=data.optJSONArray("payerIssues")
            if(issues!=null&&issues.length()>0){
                var showIssues by remember { mutableStateOf(false) }
                TextButton(onClick={showIssues=!showIssues}) {Text(stringResource(R.string.finance_payer_issues,issues.length()))}
                if(showIssues){
                    Text(stringResource(R.string.finance_payer_issue_hint))
                    for(index in 0 until issues.length()){
                        val issue=issues.getJSONObject(index)
                        Text(isolate(issue.getString("studentName"))+" · "+isolate(issue.getString("studentNumber")))
                        Text(stringResource(if(issue.getString("reason")=="payer_missing") R.string.finance_payer_missing else R.string.finance_payer_unreachable))
                    }
                }
            }
            Submit(validBillingMonth(start)&&(start==storedStart||start>=current)&&validDay&&validTime&&(enabled!=data.getBoolean("enabled")||start!=storedStart||issueDay.toIntOrNull()!=storedDay||issueTime!=storedTime),modifier=Modifier.testTag("automatic-billing-save")){
                model.schoolCommand(attempts,"/finance/automatic-billing","PUT",JSONObject().put("enabled",enabled).put("startMonth",start).put("issueDay",issueDay.toInt()).put("issueTime",issueTime).put("revision",data.getInt("revision")))
                refresh++
            }
        }
    }
    HorizontalDivider()
}

@Composable
internal fun CashbookPanel(model:IdentityViewModel){
    var month by remember{mutableStateOf("")}
    var refresh by remember{mutableIntStateOf(0)}
    Field(R.string.cashbook_month,month){month=financeDigits(it).take(7)}
    val read=academicRead("/finance/cashbook"+if(validBillingMonth(month))"?month=$month" else "",refresh){model.financeObject(it)}
    AsyncSurface(read){data->
        val currency=data.getString("currency")
        FinanceBalanceCard(stringResource(R.string.cashbook_balance),financeMoney(data.getLong("balanceMinor"),currency), primaryMetric = true)
        PolishGroup {
            Column(Modifier.fillMaxWidth().padding(16.dp)) {
                Text(isolate(data.getString("month")))
                for((field,label) in listOf("incomeMinor" to R.string.cashbook_income,"expenseMinor" to R.string.cashbook_expense,"depositsMinor" to R.string.cashbook_deposit)) {
                    Text(stringResource(label)+" · "+financeMoney(data.getLong(field),currency))
                }
            }
        }
        if(data.getBoolean("canPost")){
            val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
            val kinds=mapOf("income" to R.string.cashbook_income,"donation" to R.string.cashbook_donation,"expense" to R.string.cashbook_expense,"bank_deposit" to R.string.cashbook_deposit)
            var kind by remember{mutableStateOf("expense")}
            var day by remember{mutableStateOf(data.getString("schoolDate"))}
            var amount by remember{mutableStateOf("")}
            var reason by remember{mutableStateOf("")}
            var addMovement by remember{mutableStateOf(false)}
            Button(onClick={addMovement=!addMovement}){Text(stringResource(if(addMovement) R.string.fee_edit else R.string.finance_new_movement))}
            if (addMovement) {
            ActiveTask()
            PolishGroup {
                for((wire,label) in kinds) PolishRow(title=stringResource(label),selected=kind==wire,onClick={kind=wire})
            }
            Field(R.string.receipt_date,day){day=financeDigits(it).take(10)}
            Field(R.string.finance_amount,amount){amount=it.take(24)}
            Field(R.string.cashbook_description,reason){reason=it.take(500)}
            val minor=financeMinor(amount,currency,100_000_000_000_000)
            val outgoing=kind=="expense"||kind=="bank_deposit"
            if(outgoing) Text(stringResource(R.string.cashbook_balance)+" · "+financeMoney(data.getLong("balanceMinor"),currency))
            Submit(minor!=null&&(!outgoing||minor<=data.getLong("balanceMinor"))&&validFinanceDate(day)&&day<=data.getString("schoolDate")&&reason.trim().length>=3){
                model.schoolCommand(attempts,"/finance/cashbook","POST",JSONObject().put("date",day).put("kind",kind).put("amountMinor",minor).put("description",reason.trim()))
                amount="";reason="";addMovement=false;refresh++
            }
            }
        }
        var search by remember { mutableStateOf("") }
        var channel by remember { mutableStateOf("") }
        Field(R.string.finance_ledger_search,search){search=it.take(100)}
        val channels=mapOf("" to R.string.fee_all_states,"cash" to R.string.finance_ledger_cash,"bank" to R.string.finance_ledger_bank,"transfer" to R.string.finance_ledger_transfer)
        FlowRow { for((wire,label) in channels) FilterChip(channel==wire,{channel=wire},label={Text(stringResource(label))}) }
        val filter=if(channel.isEmpty()) "" else "&channel=$channel"
        academicPages(model,"/finance/ledger?limit=25&month=${data.getString("month")}&q=${Uri.encode(search.trim())}$filter",refresh){rows->
        for(entry in rows) key(entry.getString("id")){
            HorizontalDivider()
            if(!entry.isNull("reversalOf"))Text(stringResource(R.string.cashbook_correction))
            Text(isolate(entry.getString("description"))+" · "+isolate(entry.getString("date")))
            val entryCurrency=entry.getString("currency")
            Text(stringResource(channels.getValue(entry.getString("channel")))+" · "+financeMoney(entry.getLong("signedMinor"),entryCurrency))
            if(data.getBoolean("canPost")&&entry.optBoolean("canReverse"))CashMovementCorrection(model,entry,entryCurrency){refresh++}
        }
        }
    }
}

@Composable
private fun CashMovementCorrection(model:IdentityViewModel,entry:JSONObject,currency:String,changed:()->Unit){
    var open by remember{mutableStateOf(false)}
    var reason by remember{mutableStateOf("")}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    if(!open)TextButton(onClick={open=true}){Text(stringResource(R.string.cashbook_correct))}
    else{
        ActiveTask()
        Text(stringResource(R.string.cashbook_correction_hint))
        Text(financeMoney(-entry.getLong("signedMinor"),currency))
        Field(R.string.cashbook_correction_reason,reason){reason=it.take(500)}
        Submit(reason.trim().length>=3,R.string.cashbook_correction_confirm){
            model.schoolCommand(attempts,"/finance/cashbook/reversals","POST",JSONObject().put("movementId",entry.getString("id")).put("reason",reason.trim()))
            open=false;reason="";changed()
        }
        TextButton(onClick={open=false;reason=""}){Text(stringResource(R.string.cashbook_cancel_correction))}
    }
}
