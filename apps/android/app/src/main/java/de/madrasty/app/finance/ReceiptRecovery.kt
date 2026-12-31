package de.madrasty.app.finance

import android.content.Context
import android.net.Uri
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.SchoolPartition
import org.json.JSONObject
import java.util.Locale

internal fun recoveryScopes(actor:SchoolPartition,invoiceId:String?):List<ReceiptRecoveryScope>{
    val hash=receiptHash("${actor.accountId}:${actor.sessionId}:${actor.persona.name.lowercase(Locale.ROOT)}")
    return if(invoiceId==null)listOf(ReceiptRecoveryScope(hash,null,ReceiptRecoveryMode.Advanced)) else
        ReceiptRecoveryMode.entries.map{ReceiptRecoveryScope(hash,invoiceId,it)}
}
internal fun receiptRecoveryStore(context:Context):DurableReceiptRecovery{
    // No actor identifier, invoice identifier, auth token, amount or reference
    // is persisted. Android app backup is disabled by the existing manifest.
    val prefs=context.applicationContext.getSharedPreferences("receipt_recovery_v1",Context.MODE_PRIVATE)
    return DurableReceiptRecovery(object:ReceiptRecoveryPreferences{
        override fun slots(prefix:String)=prefs.all.keys.filter{it.startsWith(prefix)}.toSet()
        override fun read(slot:String)=prefs.getString(slot,null)
        override fun write(slot:String,key:String)=prefs.edit().putString(slot,key).commit()
        override fun remove(slot:String)=prefs.edit().remove(slot).commit()
    })
}
private fun JSONObject.text(key:String)=(get(key) as? String)?:error("Invalid receipt proof")
private fun JSONObject.integer(key:String):Long=when(val value=get(key)){
    is Int->value.toLong();is Long->value;else->error("Invalid receipt proof")
}
private fun JSONObject.rows(key:String):List<JSONObject>{val list=getJSONArray(key);check(list.length()<=100);return List(list.length(),list::getJSONObject)}
private fun parseOriginal(data:JSONObject)=RecoveryOriginal(data.text("id"),data.text("receiptNumber"),data.integer("revision"),data.text("state"),
    data.integer("remainderMinor"),data.rows("items").map{RecoveryItem(it.text("allocationId"),it.text("invoiceId"),it.integer("invoiceRevision"),it.integer("balanceMinor"))})
private fun parseReceipt(data:JSONObject)=RecoveryReceipt(data.text("id"),data.text("receiptNumber"),data.integer("revision"),data.text("state"),
    data.integer("remainderMinor"),data.text("scope"),data.get("canPost")==true,data.text("currency"),data.integer("amountMinor"),data.integer("activeMinor"),data.integer("appliedMinor"),
    data.rows("allocations").map{check(it.has("reversedAt"));RecoveryAllocation(it.text("id"),it.text("invoiceId"),it.integer("amountMinor"),!it.isNull("reversedAt"))})

internal suspend fun IdentityViewModel.postRecoverableReceipt(attempt:MountedReceiptAttempt,input:JSONObject,accountCurrent:()->Boolean):JSONObject{
    check(accountCurrent()&&session?.offlineOnly==false)
    val key=attempt.keyFor(input.toString()) // synchronous durable write before network
    check(accountCurrent()&&session?.offlineOnly==false)
    return decodeData(schoolRequest("/finance/receipts",input,"POST",key)){it as JSONObject}.data.also{check(accountCurrent())}
}
internal suspend fun IdentityViewModel.recoverReceipt(ticket:ReceiptRecoveryTicket,accountCurrent:()->Boolean):RecoveryOriginal{
    check(accountCurrent()&&session?.offlineOnly==false)
    check(recoveryScopes(checkNotNull(session).actor,ticket.scope.invoiceId).first().actorHash==ticket.scope.actorHash)
    val original=parseOriginal(decodeData(schoolRequest("/finance/receipts/recovery",null,"GET",ticket.key)){it as JSONObject}.data)
    check(accountCurrent()&&original.id.matches(recoveryUuid))
    val receipt=parseReceipt(financeObject("/finance/receipts/${Uri.encode(original.id)}"))
    check(accountCurrent()&&verifiedRecoveryReceipt(original,receipt,ticket.scope))
    if(ticket.scope.mode==ReceiptRecoveryMode.Simple){
        val item=original.items.single()
        val invoice=financeObject("/finance/invoices/${Uri.encode(item.invoiceId)}")
        check(accountCurrent()&&invoice.text("id")==item.invoiceId&&invoice.integer("revision")==item.invoiceRevision&&invoice.integer("balanceMinor")==item.balance&&invoice.text("currency")==receipt.currency)
    }
    check(accountCurrent())
    return original
}
