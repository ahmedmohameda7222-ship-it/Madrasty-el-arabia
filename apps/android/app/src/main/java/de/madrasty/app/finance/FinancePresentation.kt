package de.madrasty.app.finance

import de.madrasty.app.ui.PolishModalSheet
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.runtime.withFrameNanos
import de.madrasty.app.ui.Persona
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.TextButton
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.records
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.isolate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.time.Month
import java.text.NumberFormat
import java.util.Currency
import androidx.compose.material3.Card
import androidx.compose.material3.ListItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.ui.PolishGroup
import org.json.JSONObject

@Composable
internal fun FinanceBalanceCard(label: String, amount: String, primaryMetric: Boolean = false) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(label, style = MaterialTheme.typography.labelLarge)
            val numberStyle = if (primaryMetric) MaterialTheme.typography.displaySmall else MaterialTheme.typography.headlineSmall
            Text(isolate(amount), style = numberStyle.copy(fontFeatureSettings = "tnum"))
        }
    }
}

@Composable
internal fun FinanceRecordRow(title: String, subtitle: String, amount: String, status: String, modifier:Modifier=Modifier,onClick: () -> Unit) {
    BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
        val compact = maxWidth <= 400.dp
        ListItem(
            modifier = modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick),
            headlineContent = { Text(title) },
            supportingContent = {
                if (compact) {
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(subtitle, modifier = Modifier.weight(1f))
                        FinanceRecordAmount(amount, status)
                    }
                } else Text(subtitle)
            },
            trailingContent = if (compact) null else {{ FinanceRecordAmount(amount, status) }},
        )
    }
}

@Composable
private fun FinanceRecordAmount(amount: String, status: String) {
    Column(horizontalAlignment = Alignment.End) {
        Text(isolate(amount), style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), textAlign = TextAlign.End)
        Text(status, style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.End)
    }
}

@Composable
internal fun FinancePayerSummary(totals: List<JSONObject>, onInvoices: (() -> Unit)? = null) {
    if (totals.isEmpty()) {
        Text(stringResource(R.string.finance_no_invoices), style = MaterialTheme.typography.titleMedium)
        Text(stringResource(R.string.finance_no_invoices_hint), style = MaterialTheme.typography.bodyMedium)
    }
    val locale=LocalConfiguration.current.locales[0]
    for (total in totals) {
        val currency = total.getString("currency")
        fun money(key:String)=isolate(de.madrasty.app.ui.formatMoney(total.getLong(key),currency,locale))
        PolishGroup {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.parent_invoice_balance), style = MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.onSurfaceVariant)
                Text(money("outstandingMinor"),modifier=Modifier.testTag("finance-outstanding"),style = MaterialTheme.typography.headlineMedium)
                HorizontalDivider()
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                    Text(stringResource(R.string.finance_fees_total),modifier=Modifier.weight(1f))
                    Text(money("collectibleMinor"),modifier=Modifier.testTag("finance-collectible"),style=MaterialTheme.typography.bodyMedium)
                }
                HorizontalDivider()
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                    Text(stringResource(R.string.fee_paid),modifier=Modifier.weight(1f))
                    Text(money("appliedMinor"),modifier=Modifier.testTag("finance-applied"),style=MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
    if(onInvoices!=null)Button(onClick = onInvoices, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.finance_my_invoices)) }
}

@Composable
internal fun ParentFinanceTabs(overview:Boolean,switch:()->Unit){
    if (de.madrasty.app.ui.LocalScreenMode.current?.showsNavigation == false) return
    androidx.compose.material3.TabRow(selectedTabIndex=if(overview)0 else 1){
        androidx.compose.material3.Tab(selected=overview,onClick={if(!overview)switch()},text={Text(stringResource(R.string.parent_finance_overview))})
        androidx.compose.material3.Tab(selected=!overview,onClick={if(overview)switch()},text={Text(stringResource(R.string.fee_invoices))})
    }
}

@Composable
internal fun ParentInvoiceRow(item:JSONObject,modifier:Modifier=Modifier,showStudent:Boolean=true,onClick:()->Unit){
    val locale=LocalConfiguration.current.locales[0]
    val state=item.getString("state")
    val status=when(state){"paid"->R.string.fee_paid;"partial"->R.string.fee_partial;"cancelled"->R.string.fee_cancelled;else->R.string.fee_unpaid}
    val currency=item.getString("currency")
    val period=YearMonth.parse(item.getString("period")).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))
    val money=NumberFormat.getCurrencyInstance(locale).apply{
        this.currency=Currency.getInstance(currency)
        minimumFractionDigits=this.currency.defaultFractionDigits.coerceAtLeast(0)
        maximumFractionDigits=minimumFractionDigits
    }
    fun amount(key:String)=isolate(money.format(java.math.BigDecimal(financePlainAmount(item.getLong(key),currency))))
    val reference=(if(showStudent)isolate(period)+" · " else "")+isolate(item.getString("invoiceNumber"))
    val due=if(item.getLong("balanceMinor")>0L&&state!="cancelled")"\n"+stringResource(R.string.parent_invoice_due)+" "+isolate(de.madrasty.app.ui.formatSchoolDate(item.getString("dueDate"),locale))else ""
    PolishRow(title=isolate(if(showStudent)item.getString("studentName") else period),modifier=modifier,subtitle=reference+"\n"+stringResource(status)+due,trailing={
        Column(Modifier.widthIn(max=120.dp),horizontalAlignment=Alignment.End,verticalArrangement=Arrangement.spacedBy(3.dp)){
            Text(stringResource(R.string.parent_invoice_total),style=MaterialTheme.typography.labelSmall,textAlign=TextAlign.End)
            Text(amount("totalMinor"),modifier=Modifier.testTag("payer-invoice-total"),style=MaterialTheme.typography.titleSmall.copy(fontFeatureSettings="tnum"),textAlign=TextAlign.End)
            if(state=="partial"){
                Text(stringResource(R.string.parent_invoice_allocated)+" · "+amount("allocatedMinor"),style=MaterialTheme.typography.labelSmall,textAlign=TextAlign.End)
                Text(stringResource(R.string.parent_finance_open)+" · "+amount("balanceMinor"),modifier=Modifier.testTag("payer-invoice-remainder"),style=MaterialTheme.typography.labelSmall,textAlign=TextAlign.End)
            }
        }
    },onClick=onClick)
}

@Composable
internal fun FinanceMonthPicker(value:String,defaultPeriod:String?=null,enabled:Boolean=true,label:Int=R.string.finance_choose_month,allowed:(String)->Boolean={true},onChange:(String)->Unit){
    val locale=LocalConfiguration.current.locales[0]
    val selected=runCatching{YearMonth.parse(value)}.getOrNull()
    // Resolve labels in the owning screen's locale, not the separate dialog window.
    val allMonthsLabel=stringResource(R.string.finance_all_months)
    val chooseLabel=stringResource(label)
    val closeLabel=stringResource(R.string.close)
    var open by remember{mutableStateOf(false)}
    var year by remember{mutableStateOf(selected?.year?:YearMonth.now().year)}
    OutlinedButton(enabled=enabled,onClick={year=selected?.year?:YearMonth.now().year;open=true},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).testTag("finance-month-open")){
        Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.Start){
            Text(chooseLabel,style=MaterialTheme.typography.labelLarge)
            Text(selected?.format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))?:allMonthsLabel)
        }
    }
    LaunchedEffect(enabled){if(!enabled)open=false}
    if(open&&enabled)PolishModalSheet(onDismiss={open=false}){
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Row(Modifier.fillMaxWidth(),Arrangement.SpaceBetween,Alignment.CenterVertically){
                Text(chooseLabel,Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
                TextButton(onClick={open=false},modifier=Modifier.heightIn(min=48.dp)){Text(closeLabel)}
            }
            if(defaultPeriod==null)TextButton(onClick={open=false;onChange("")},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).testTag("finance-month-reset")){Text(allMonthsLabel)}
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
                TextButton(enabled=year>1,onClick={year--}){Text("−")}
                Text(year.toString(),style=MaterialTheme.typography.titleLarge)
                TextButton(enabled=year<9999,onClick={year++}){Text("+")}
            }
            Column(Modifier.heightIn(max=288.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Month.values().toList().chunked(3).forEach{months->
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(4.dp)){
                        months.forEach{month->
                            val current = selected?.year == year && selected.monthValue == month.value
                            FilterChip(
                                selected = current,
                                enabled = allowed(YearMonth.of(year, month.value).toString()),
                                onClick = { open = false; onChange(YearMonth.of(year, month.value).toString()) },
                                modifier = Modifier.weight(1f).heightIn(min=48.dp).testTag("finance-month-choice-"+month.value),
                                leadingIcon = if (current) { { androidx.compose.material3.RadioButton(selected = true, onClick = null) } } else null,
                                label = { Text(month.getDisplayName(TextStyle.SHORT, locale)) },
                            )
                        }
                    }
                }
            }
        }
    }
}

// Match the web payer filter: the authorized invoice list, not the general
// child directory, supplies historic payer entitlements and display names.
@Composable
internal fun FinanceScopePicker(model:IdentityViewModel,student:String?,onChange:(String?)->Unit){
    val payerOptionActor=model.session?.actor?.takeIf{it.persona==Persona.Guardian}?:return
    var open by remember(payerOptionActor){mutableStateOf(false)}
    var restore by remember(payerOptionActor){mutableStateOf(false)}
    val financeScopeFocus=remember{FocusRequester()}
    val title=stringResource(R.string.parent_finance_scope)
    val all=stringResource(R.string.parent_finance_all_children)
    val selectedName=if(student==null)all else {
        val read=academicRead("/finance/invoices?limit=1&studentId="+android.net.Uri.encode(student),model.attendanceNetworkRevision){model.records(it)}
        (read as? AsyncState.Ready)?.content?.firstOrNull()?.takeIf{it.optString("studentId")==student}?.getString("studentName")?.let(::isolate)
            ?:stringResource(R.string.parent_finance_selected_child)
    }
    fun finishScope(){open=false;restore=true}
    LaunchedEffect(restore,open){
        if(restore&&!open){withFrameNanos{};if(runCatching{financeScopeFocus.requestFocus()}.getOrDefault(false))restore=false}
    }
    PolishGroup{
        PolishRow(title=title,subtitle=selectedName,modifier=Modifier.focusRequester(financeScopeFocus),onClick={open=true})
    }
    if(open)PolishModalSheet(onDismiss={finishScope()},allowPartial=true,expandEssentialOnOpen=true){
        Column(Modifier.fillMaxWidth().padding(16.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Row(Modifier.fillMaxWidth(),Arrangement.SpaceBetween,Alignment.CenterVertically){
                Text(title,Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleLarge)
                TextButton(onClick={finishScope()},modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.close))}
            }
            PolishGroup{
                Column(Modifier.selectableGroup()){
                    PolishRow(title=all,selected=student==null,onClick={if(model.session?.actor==payerOptionActor){onChange(null);finishScope()}})
                    academicPages(model,"/finance/invoices?limit=100",model.attendanceNetworkRevision,preservePagination=true){rows->
                        rows.distinctBy{it.getString("studentId")}.forEach{item->
                            val id=item.getString("studentId")
                            HorizontalDivider(Modifier.padding(horizontal=16.dp))
                            PolishRow(title=isolate(item.getString("studentName")),selected=student==id,onClick={
                                if(model.session?.actor==payerOptionActor){onChange(id);finishScope()}
                            })
                        }
                    }
                }
            }
        }
    }
}
