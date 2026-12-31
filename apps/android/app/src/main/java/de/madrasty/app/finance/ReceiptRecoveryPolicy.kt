package de.madrasty.app.finance

import java.security.MessageDigest
import java.util.UUID

internal fun receiptHash(value:String):String=MessageDigest.getInstance("SHA-256")
    .digest(value.toByteArray(Charsets.UTF_8)).joinToString(""){"%02x".format(it.toInt() and 255)}

internal enum class ReceiptRecoveryMode { Simple, Advanced }
internal data class ReceiptRecoveryScope(val actorHash:String,val invoiceId:String?,val mode:ReceiptRecoveryMode){
    val slotPrefix="receipt-w05-$actorHash-"
    val slot=slotPrefix+receiptHash("$actorHash:${invoiceId?:"-"}:${mode.name}")
    val prefix="w05.$actorHash."
    fun keyValid(key:String)=key.startsWith(prefix)&&key.removePrefix(prefix)
        .matches(Regex("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"))
}
internal data class ReceiptRecoveryTicket(val scope:ReceiptRecoveryScope,val key:String,val slot:String=scope.slot)

// Storage is intentionally limited to an opaque key under a hashed scope.
internal interface ReceiptRecoveryPreferences{
    fun slots(prefix:String):Set<String>
    fun read(slot:String):String?
    fun write(slot:String,key:String):Boolean
    fun remove(slot:String):Boolean
}
internal class DurableReceiptRecovery(private val preferences:ReceiptRecoveryPreferences){
    companion object {private val lock=Any()}
    private fun read(scope:ReceiptRecoveryScope,slot:String=scope.slot):ReceiptRecoveryTicket?=preferences.read(slot)?.let{
        check(slot.startsWith(scope.slotPrefix)&&slot.removePrefix(scope.slotPrefix).matches(Regex("[0-9a-f]{64}"))&&scope.keyValid(it))
        ReceiptRecoveryTicket(scope,it,slot)
    }
    fun pending(scopes:List<ReceiptRecoveryScope>):ReceiptRecoveryTicket?=synchronized(lock){
        val prefix=scopes.first().slotPrefix
        check(scopes.all{it.slotPrefix==prefix})
        val slots=preferences.slots(prefix)
        check(slots.size<=1)
        val slot=slots.singleOrNull()?:return@synchronized null
        // The general payment/history entry may resolve any same-session
        // immutable receipt; an unrelated selected invoice must not claim it.
        val scope=scopes.singleOrNull{it.slot==slot}?:scopes.singleOrNull{it.invoiceId==null}?:error("Other receipt recovery pending")
        checkNotNull(read(scope,slot))
    }
    fun begin(scope:ReceiptRecoveryScope,routeScopes:List<ReceiptRecoveryScope>):ReceiptRecoveryTicket=synchronized(lock){
        check(scope in routeScopes&&preferences.slots(scope.slotPrefix).isEmpty())
        val key=scope.prefix+UUID.randomUUID().toString()
        check(preferences.write(scope.slot,key))
        check(read(scope)?.key==key)
        ReceiptRecoveryTicket(scope,key)
    }
    fun requireCurrent(ticket:ReceiptRecoveryTicket)=synchronized(lock){check(read(ticket.scope,ticket.slot)==ticket)}
    fun clear(ticket:ReceiptRecoveryTicket):Boolean=synchronized(lock){
        if(read(ticket.scope,ticket.slot)!=ticket)return@synchronized false
        preferences.remove(ticket.slot)&&read(ticket.scope,ticket.slot)==null
    }
}

// Original intent is kept only in the mounted screen. After recreation, the
// opaque key permits a signed read, never a new POST or reconstructed body.
internal class MountedReceiptAttempt(private val store:DurableReceiptRecovery,private val scope:ReceiptRecoveryScope,
    private val routeScopes:List<ReceiptRecoveryScope>){
    private var ticket:ReceiptRecoveryTicket?=null
    private var intent:String?=null
    private var attempts=0
    fun keyFor(serialized:String):String{
        val existing=ticket
        val next=if(existing==null){store.begin(scope,routeScopes).also{ticket=it;intent=serialized}}
        else{check(intent==serialized);store.requireCurrent(existing);existing}
        attempts++
        return next.key
    }
    fun confirmed():Boolean{
        val current=ticket?:return false
        if(!store.clear(current))return false
        ticket=null;intent=null;attempts=0
        return true
    }
    // A denial after an earlier uncertain send does not prove that the original
    // write failed. Preserve the recovery key even when authority has changed.
    fun definiteRejection(status:Int,code:String?):Boolean=
        attempts==1&&status in setOf(400,401,403,404,409,422)&&
        code in setOf("validation","unauthenticated","forbidden","not_found","stale_revision","conflict","invalid_idempotency_key")&&runCatching{confirmed()}.getOrDefault(false)
}
internal data class RecoveryItem(val allocationId:String,val invoiceId:String,val invoiceRevision:Long,val balance:Long)
internal data class RecoveryOriginal(val id:String,val number:String,val revision:Long,val state:String,val remainder:Long,val items:List<RecoveryItem>)
internal data class RecoveryAllocation(val allocationId:String,val invoiceId:String,val amount:Long,val reversed:Boolean)
internal data class RecoveryReceipt(val id:String,val number:String,val revision:Long,val state:String,val remainder:Long,
    val scope:String,val canPost:Boolean,val currency:String,val amount:Long,val active:Long,val applied:Long,val allocations:List<RecoveryAllocation>)
internal val recoveryUuid=Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
internal fun verifiedRecoveryReceipt(original:RecoveryOriginal,live:RecoveryReceipt,scope:ReceiptRecoveryScope):Boolean{
    if(!original.id.matches(recoveryUuid)||original.number.isBlank()||original.remainder<0||original.items.size>100||
        original.revision!=(if(original.items.isEmpty())1L else 2L)||original.state!=(if(original.remainder>0)"needs_matching" else "allocated"))return false
    if(original.items.any{!it.allocationId.matches(recoveryUuid)||!it.invoiceId.matches(recoveryUuid)||it.invoiceRevision<=0||it.balance<0}||
        original.items.map{it.allocationId}.toSet().size!=original.items.size||original.items.map{it.invoiceId}.toSet().size!=original.items.size)return false
    if(scope.mode==ReceiptRecoveryMode.Simple&&(scope.invoiceId==null||original.items.singleOrNull()?.invoiceId!=scope.invoiceId||original.remainder!=0L))return false
    if(scope.mode==ReceiptRecoveryMode.Advanced&&scope.invoiceId!=null&&original.items.none{it.invoiceId==scope.invoiceId})return false
    if(live.scope!="staff"||!live.canPost||!live.currency.matches(Regex("[A-Z]{3}"))||live.id!=original.id||live.number!=original.number||live.revision!=original.revision||
        live.state!=original.state||live.remainder!=original.remainder||live.amount<=0||live.active!=live.amount||live.applied<0||
        live.remainder>live.active||live.applied!=live.active-live.remainder||live.allocations.any{it.reversed||it.amount<=0})return false
    if(live.allocations.size!=original.items.size||live.allocations.map{it.allocationId to it.invoiceId}.toSet()!=original.items.map{it.allocationId to it.invoiceId}.toSet())return false
    return runCatching{live.allocations.fold(0L){sum,row->Math.addExact(sum,row.amount)}==live.applied}.getOrDefault(false)
}
