package de.madrasty.app.finance

import androidx.compose.runtime.key
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.LocalScreenMode
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.PolishModalSheet
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SkeletonRegion
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.formatSchoolDate
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.SchoolPartition
import de.madrasty.app.ui.isolate
import org.json.JSONObject

private val reconciliationStates=listOf("needs_matching","allocated","voided")
private data class ReconciliationBrowseAnchor(val id:String,val status:String,val offset:Int,val pageSize:Int,val expires:Long)
private object ReconciliationBrowseMemory{
    private val entries=linkedMapOf<Pair<SchoolPartition,String?>,ReconciliationBrowseAnchor>()
    fun load(key:Pair<SchoolPartition,String?>)=entries[key]?.takeIf{it.expires>System.currentTimeMillis()}
    fun remember(key:Pair<SchoolPartition,String?>,id:String,status:String,offset:Int,loaded:Int){
        entries.remove(key);entries.entries.removeAll{it.value.expires<=System.currentTimeMillis()}
        if(entries.size>=10)entries.keys.firstOrNull()?.let{entries.remove(it)}
        entries[key]=ReconciliationBrowseAnchor(id,status,offset,loaded.coerceAtMost(100),System.currentTimeMillis()+15*60_000)
    }
    fun consume(key:Pair<SchoolPartition,String?>,anchor:ReconciliationBrowseAnchor){if(entries[key]===anchor)entries.remove(key)}
}
private data class NativeCashbookReturn(val receiptId:String,val month:String,val expires:Long)
private object CashbookReturnMemory{
    private val entries=linkedMapOf<Pair<SchoolPartition,String?>,NativeCashbookReturn>()
    fun load(key:Pair<SchoolPartition,String?>)=entries[key]?.takeIf{it.expires>System.currentTimeMillis()}
    fun remember(key:Pair<SchoolPartition,String?>,receiptId:String,month:String){
        if(!validBillingMonth(month))return
        entries.remove(key);entries.entries.removeAll{it.value.expires<=System.currentTimeMillis()}
        if(entries.size>=10)entries.keys.firstOrNull()?.let{entries.remove(it)}
        entries[key]=NativeCashbookReturn(receiptId,month,System.currentTimeMillis()+15*60_000)
    }
    fun consume(key:Pair<SchoolPartition,String?>,anchor:NativeCashbookReturn){if(entries[key]===anchor)entries.remove(key)}
}
private fun nativeReceiptRowsMatch(rows:List<JSONObject>,filter:String):Boolean=
    rows.map{it.optString("id")}.toSet().size==rows.size&&rows.all{row->
        row.optString("id").isNotBlank()&&row.optString("state") in reconciliationStates&&
            (filter.isEmpty()||row.optString("state")==filter)
    }

@Composable
internal fun Reconciliation(model:IdentityViewModel,initial:String?,canPost:Boolean,
    record:()->Unit,open:(String)->Unit,close:()->Unit,review:()->Unit) {
    val actor=model.session?.actor?:return
    val route=actor to initial
    val browseAnchor=remember(route){ReconciliationBrowseMemory.load(route)}
    val cashbookReturn=remember(route){CashbookReturnMemory.load(route)}
    var state by remember(route){mutableStateOf(browseAnchor?.status?:initial?.takeIf{it in reconciliationStates}.orEmpty())}
    var cashbook by remember(route){mutableStateOf(cashbookReturn!=null||browseAnchor==null&&initial==null)}
    var cashbookMonth by remember(route){mutableStateOf(cashbookReturn?.month.orEmpty())}
    LaunchedEffect(route,cashbookReturn){if(cashbookReturn!=null)CashbookReturnMemory.consume(route,cashbookReturn)}
    var showOptions by remember(route){mutableStateOf(false)}
    var cashbookGate by remember(route){mutableStateOf<NativeCashbookGate?>(null)}
    var showFilters by remember(route){mutableStateOf(false)}
    var filterReturn by remember(route){mutableStateOf(false)}
    var restoreReady by remember(route,state){mutableStateOf(false)}
    var retry by remember(route,state){mutableIntStateOf(0)}
    val receiptFilterFocus=remember{FocusRequester()}
    val receiptRowFocus=remember{FocusRequester()}
    val headingFocus=remember{FocusRequester()}
    val scroll=rememberScrollState()
    LaunchedEffect(showFilters,filterReturn){
        if(!showFilters&&filterReturn){withFrameNanos{};if(runCatching{receiptFilterFocus.requestFocus()}.getOrDefault(false))filterReturn=false}
    }
    FinancePage(R.string.finance_cash_bank,{if(cashbook)cashbookGate?.exit?.invoke(close)?:close() else close()},backEnabled=cashbookGate?.busy!=true,contentScroll=if(cashbook)null else scroll,
        headingModifier=Modifier.focusRequester(headingFocus).focusable()){
        if(LocalScreenMode.current?.showsNavigation!=false)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),modifier=Modifier.selectableGroup()){
            FilterChip(!cashbook,{cashbook=false},label={Text(stringResource(R.string.finance_payment_history))})
            FilterChip(cashbook,{cashbook=true},label={Text(stringResource(R.string.cashbook_title))})
        }
        if(cashbook){CashbookPanel(model,openReceipt={receiptId,shownMonth->
            if(actor==model.session?.actor){CashbookReturnMemory.remember(route,receiptId,shownMonth);open(receiptId)}
        },onTaskGate={cashbookGate=it},month=cashbookMonth,onMonthChange={cashbookMonth=it},onOpenMatching={state="needs_matching";cashbook=false})}else{
            val receiptOptionsState=stringResource(if(showOptions)R.string.school_section_expanded else R.string.school_section_collapsed)
            TextButton(onClick={showOptions=!showOptions},modifier=Modifier.semantics{stateDescription=receiptOptionsState}){
                Text(stringResource(R.string.finance_more_details))
            }
            if(showOptions){
                if(canPost)TextButton(onClick=record){Text(stringResource(R.string.receipt_special))}
                TextButton(onClick=review){Text(stringResource(R.string.stop_review_title))}
            }
            val stateLabel=if(state.isEmpty())R.string.receipt_all else receiptStateLabel(state)
            SchoolButton(stringResource(R.string.finance_filters)+" · "+stringResource(stateLabel),
                modifier=Modifier.focusRequester(receiptFilterFocus),onClick={showFilters=true})
            fun finishFilter(){showFilters=false;filterReturn=true}
            if(showFilters)PolishModalSheet(onDismiss={finishFilter()},allowPartial=true,expandEssentialOnOpen=true){
                Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(stringResource(R.string.finance_filters),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    PolishGroup{
                        Column(Modifier.selectableGroup()){
                            PolishRow(title=stringResource(R.string.receipt_all),selected=state.isEmpty(),onClick={state="";finishFilter()})
                            for(option in reconciliationStates)PolishRow(title=stringResource(receiptStateLabel(option)),selected=state==option,onClick={state=option;finishFilter()})
                        }
                    }
                    TextButton(onClick={finishFilter()}){Text(stringResource(R.string.close))}
                }
            }
            val filter=if(state.isEmpty())"" else "&state=$state"
            val restored=browseAnchor?.takeIf{it.status==state}
            val empty=if(state.isEmpty())null else stringResource(R.string.receipt_filter_empty)
            val locale=LocalConfiguration.current.locales[0]
            SkeletonRegion(SkeletonShape.Records){
                val loaded=academicPages(model,"/finance/receipts?limit=25$filter",model.attendanceNetworkRevision+retry,
                    emptyMessage=empty,preservePagination=true,restoredCount=restored?.pageSize?:0){rows->
                    if(!nativeReceiptRowsMatch(rows,state)){
                        Text(stringResource(R.string.generic_error))
                        SchoolButton(stringResource(R.string.retry),onClick={retry++})
                    }else if(rows.isNotEmpty())PolishGroup{
                        rows.forEachIndexed{index,row->
                            val id=row.getString("id")
                            key(id){
                                if(index>0)HorizontalDivider()
                                val currency=row.getString("currency")
                                val status=row.getString("state")
                                val description=buildList{
                                    add(isolate(formatSchoolDate(row.getString("receivedDate"),locale))+" · "+stringResource(receiptMethodLabel(row.getString("method"))))
                                    if(status!="voided"&&row.getLong("remainderMinor")>0) add(stringResource(R.string.receipt_remainder)+" · "+financeMoney(row.getLong("remainderMinor"),currency))
                                    if(status!="voided"&&row.getLong("activeMinor")!=row.getLong("amountMinor"))add(stringResource(R.string.receipt_active)+" · "+financeMoney(row.getLong("activeMinor"),currency))
                                }
                                FinanceRecordRow(title=isolate(row.getString("receiptNumber")),subtitle=description.joinToString("\n"),
                                    amount=financeMoney(row.getLong("amountMinor"),currency),status=stringResource(receiptStateLabel(status)),
                                    modifier=if(restored?.id==id)Modifier.focusRequester(receiptRowFocus) else Modifier,onClick={
                                        if(actor==model.session?.actor){ReconciliationBrowseMemory.remember(route,id,state,scroll.value,rows.size);open(id)}
                                    })
                            }
                        }
                    }
                }
                LaunchedEffect(loaded,restoreReady,state){
                    if(!restoreReady&&loaded!=null&&nativeReceiptRowsMatch(loaded,state)){
                        withFrameNanos{}
                        scroll.scrollTo((restored?.offset?:0).coerceAtMost(scroll.maxValue))
                        if(restored!=null){
                            val target=if(loaded.any{it.optString("id")==restored.id})receiptRowFocus else headingFocus
                            runCatching{target.requestFocus()}
                            ReconciliationBrowseMemory.consume(route,restored)
                        }
                        restoreReady=true
                    }
                }
            }
        }
    }
}
