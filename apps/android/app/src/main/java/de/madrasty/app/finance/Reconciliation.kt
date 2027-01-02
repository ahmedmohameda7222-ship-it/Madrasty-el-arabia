package de.madrasty.app.finance

import androidx.compose.runtime.*
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.SchoolPartition

private data class NativeCashbookReturn(val receiptId:String,val month:String,val account:String,val expires:Long)
private object CashbookReturnMemory{
    private val entries=linkedMapOf<SchoolPartition,NativeCashbookReturn>()
    fun load(key:SchoolPartition)=entries[key]?.takeIf{it.expires>System.currentTimeMillis()}
    fun remember(key:SchoolPartition,receiptId:String,month:String,account:String){
        if(!validBillingMonth(month)||account !in setOf("cash","bank"))return
        entries.remove(key);entries.entries.removeAll{it.value.expires<=System.currentTimeMillis()}
        if(entries.size>=10)entries.keys.firstOrNull()?.let{entries.remove(it)}
        entries[key]=NativeCashbookReturn(receiptId,month,account,System.currentTimeMillis()+15*60_000)
    }
    fun consume(key:SchoolPartition,anchor:NativeCashbookReturn){if(entries[key]===anchor)entries.remove(key)}
}

/** Kasse & Bank is the single browsing surface. A historical receipt can still
 * be opened directly by its authenticated identifier from movement details. */
@Composable
internal fun Reconciliation(model:IdentityViewModel,open:(String)->Unit,close:()->Unit,initialMonth:String?=null) {
    val actor=model.session?.actor?:return
    val cashbookReturn=remember(actor,initialMonth){CashbookReturnMemory.load(actor)}
    var cashbookMonth by remember(actor,initialMonth){mutableStateOf(cashbookReturn?.month?:initialMonth?.takeIf(::validBillingMonth).orEmpty())}
    val account=remember(actor,initialMonth){cashbookReturn?.account?:"cash"}
    var cashbookGate by remember(actor){mutableStateOf<NativeCashbookGate?>(null)}
    LaunchedEffect(actor,cashbookReturn){if(cashbookReturn!=null)CashbookReturnMemory.consume(actor,cashbookReturn)}
    FinancePage(R.string.finance_cash_bank,{cashbookGate?.exit?.invoke(close)?:close()},backEnabled=cashbookGate?.busy!=true){
        CashbookPanel(model,openReceipt={receiptId,shownMonth,shownAccount->
            if(actor==model.session?.actor){CashbookReturnMemory.remember(actor,receiptId,shownMonth,shownAccount);open(receiptId)}
        },onTaskGate={cashbookGate=it},month=cashbookMonth,onMonthChange={cashbookMonth=it},initialAccount=account)
    }
}
