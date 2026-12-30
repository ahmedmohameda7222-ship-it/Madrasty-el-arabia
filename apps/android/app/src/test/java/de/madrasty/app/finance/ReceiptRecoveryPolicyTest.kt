package de.madrasty.app.finance

import org.junit.Test

class ReceiptRecoveryPolicyTest {
    private class Memory:ReceiptRecoveryPreferences{
        val data=mutableMapOf<String,String>()
        var commit=true
        override fun slots(prefix:String)=data.keys.filter{it.startsWith(prefix)}.toSet()
        override fun read(slot:String)=data[slot]
        override fun write(slot:String,key:String)=if(commit){data[slot]=key;true}else false
        override fun remove(slot:String)=if(commit){data.remove(slot);true}else false
    }
    private val hash=receiptHash("account:session:admin")
    private val invoice="11111111-1111-4111-8111-111111111111"
    private val invoice2="22222222-2222-4222-8222-222222222222"
    private val receipt="33333333-3333-4333-8333-333333333333"
    private val allocation="44444444-4444-4444-8444-444444444444"
    private val simple=ReceiptRecoveryScope(hash,invoice,ReceiptRecoveryMode.Simple)
    private val advanced=ReceiptRecoveryScope(hash,invoice,ReceiptRecoveryMode.Advanced)
    private val generic=ReceiptRecoveryScope(hash,null,ReceiptRecoveryMode.Advanced)
    private val otherInvoice=ReceiptRecoveryScope(hash,invoice2,ReceiptRecoveryMode.Simple)
    private val original=RecoveryOriginal(receipt,"R-1",2,"allocated",0,listOf(RecoveryItem(allocation,invoice,3,2000)))
    private val live=RecoveryReceipt(receipt,"R-1",2,"allocated",0,"staff",true,"EUR",1000,1000,1000,listOf(RecoveryAllocation(allocation,invoice,1000,false)))

    @Test fun mountedExactReplayAndOpaqueProcessRecovery(){
        val memory=Memory();val store=DurableReceiptRecovery(memory)
        val attempt=MountedReceiptAttempt(store,simple,listOf(simple,advanced))
        val key=attempt.keyFor("private exact financial intent")
        check(simple.keyValid(key)&&key.length==105)
        check(attempt.keyFor("private exact financial intent")==key)
        check(runCatching{attempt.keyFor("different intent")}.isFailure)
        check(memory.data==mapOf(simple.slot to key)&&!memory.data.toString().contains(invoice))
        val recreated=DurableReceiptRecovery(memory)
        val found=checkNotNull(recreated.pending(listOf(simple,advanced)))
        check(found.key==key&&found.scope==simple)
        check(runCatching{MountedReceiptAttempt(recreated,simple,listOf(simple,advanced)).keyFor("fresh body")}.isFailure)
        check(runCatching{recreated.begin(otherInvoice,listOf(otherInvoice))}.isFailure)
        check(runCatching{recreated.pending(listOf(otherInvoice))}.isFailure)
        val fromHistory=checkNotNull(recreated.pending(listOf(generic)))
        check(fromHistory.key==key&&fromHistory.scope==generic&&fromHistory.slot==simple.slot)
        val anotherSession=simple.copy(actorHash=receiptHash("account:new-session:admin"))
        check(recreated.pending(listOf(anotherSession))==null)
        check(verifiedRecoveryReceipt(original,live,fromHistory.scope))
        check(!recreated.clear(fromHistory.copy(key=generic.prefix+"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")))
        check(recreated.clear(fromHistory)&&memory.data.isEmpty())
    }
    @Test fun failedPersistenceAndAmbiguousRejectionRemainFailClosed(){
        val memory=Memory();val store=DurableReceiptRecovery(memory)
        val failed=MountedReceiptAttempt(store,simple,listOf(simple,advanced));memory.commit=false
        check(runCatching{failed.keyFor("body")}.isFailure&&memory.data.isEmpty())
        memory.commit=true
        val attempt=MountedReceiptAttempt(store,simple,listOf(simple,advanced));attempt.keyFor("body")
        check(!attempt.definiteRejection(429,"rate_limited"));attempt.keyFor("body")
        check(!attempt.definiteRejection(409,"stale_revision"));check(store.pending(listOf(simple,advanced))!=null)
        check(attempt.confirmed())
        val definite=MountedReceiptAttempt(store,simple,listOf(simple,advanced));definite.keyFor("body")
        check(definite.definiteRejection(409,"stale_revision")&&memory.data.isEmpty())
        val conflict=MountedReceiptAttempt(store,simple,listOf(simple,advanced));conflict.keyFor("body")
        check(!conflict.definiteRejection(409,"idempotency_conflict"));memory.commit=false
        check(!conflict.confirmed()&&store.pending(listOf(simple,advanced))!=null)
    }
    @Test fun exactProofAndNegativeAuthorityRevisionAllocationCases(){
        check(verifiedRecoveryReceipt(original,live,simple))
        for(bad in listOf(live.copy(canPost=false),live.copy(scope="payer"),live.copy(currency="eur"),live.copy(id=invoice2),live.copy(number="other"),
            live.copy(revision=3),live.copy(state="voided"),live.copy(remainder=1),live.copy(active=999),live.copy(applied=999),
            live.copy(allocations=emptyList()),live.copy(allocations=listOf(live.allocations.single().copy(reversed=true))),
            live.copy(allocations=listOf(live.allocations.single().copy(invoiceId=invoice2))),
            live.copy(allocations=listOf(live.allocations.single().copy(amount=999)))))
            check(!verifiedRecoveryReceipt(original,bad,simple))
        check(!verifiedRecoveryReceipt(original,live,otherInvoice))
        check(!verifiedRecoveryReceipt(original.copy(items=original.items+original.items),live,generic))
        check(!verifiedRecoveryReceipt(original.copy(items=listOf(original.items.single().copy(invoiceRevision=0))),live,generic))
        val empty=original.copy(revision=1,state="needs_matching",remainder=1000,items=emptyList())
        val emptyLive=live.copy(revision=1,state="needs_matching",remainder=1000,applied=0,allocations=emptyList())
        check(verifiedRecoveryReceipt(empty,emptyLive,generic))
        check(!verifiedRecoveryReceipt(empty,emptyLive,simple))
        check(!verifiedRecoveryReceipt(empty,emptyLive,advanced))
    }
}
