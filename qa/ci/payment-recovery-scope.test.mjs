import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const root=new URL("../../",import.meta.url),file=path=>new URL(path,root),read=path=>readFileSync(file(path),"utf8");
const actor={accountId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",persona:"admin"};
const invoice="33333333-3333-4333-8333-333333333333",nonce="44444444-4444-4444-8444-444444444444";
const hash=value=>createHash("sha256").update(value).digest("hex");
const helperPath="apps/web/src/features/finance/payment-recovery.ts";
const getHelper=async()=>{assert.ok(existsSync(file(helperPath)),"opaque recovery storage helper must exist");return import(file(helperPath));};
class Storage {
 #values=new Map();
 getItem(key){return this.#values.get(key)??null;}
 setItem(key,value){this.#values.set(key,value);}
 removeItem(key){this.#values.delete(key);}
 entries(){return [...this.#values.entries()];}
}
test("a recovery marker preserves only opaque current session and target key, never payment details",async()=>{
 const h=await getHelper(),storage=new Storage();
 const scope=await h.paymentRecoveryPartition(actor);
 const expected="w05."+hash(actor.accountId+":"+actor.sessionId+":"+actor.persona)+"."+nonce;
 assert.deepEqual(h.readPaymentRecovery(storage,scope),{kind:"empty"});
 assert.deepEqual(h.reservePaymentRecovery(storage,scope,undefined,nonce),{kind:"ready",key:expected});
 assert.equal(storage.entries().length,1);
 assert.deepEqual(storage.entries(),[[scope.storageKey,expected]]);
 assert.ok(!JSON.stringify(storage.entries()).includes(invoice));
 assert.ok(!JSON.stringify(storage.entries()).includes(actor.accountId));
 assert.deepEqual(h.readPaymentRecovery(storage,scope),{kind:"recover",key:expected});
 assert.deepEqual(h.reservePaymentRecovery(storage,scope,undefined,nonce),{kind:"recover",key:expected});
 assert.deepEqual(h.reservePaymentRecovery(storage,scope,expected,nonce),{kind:"ready",key:expected});
 for(const other of [{...actor,sessionId:"55555555-5555-4555-8555-555555555555"},{...actor,accountId:"66666666-6666-4666-8666-666666666666"},{...actor,persona:"teacher"}]){
   const changed=await h.paymentRecoveryPartition(other);
   assert.notEqual(changed.storageKey,scope.storageKey);
   assert.deepEqual(h.readPaymentRecovery(storage,changed),{kind:"empty"});
 }
 const another=await h.paymentRecoveryPartition(actor);
 assert.equal(another.storageKey,scope.storageKey);
 assert.deepEqual(h.readPaymentRecovery(storage,another),{kind:"recover",key:expected});
 assert.equal(h.clearPaymentRecovery(storage,scope,expected+"x"),false);
 assert.equal(h.clearPaymentRecovery(storage,scope,expected),true);
 assert.deepEqual(storage.entries(),[]);
});
test("storage errors and corrupt markers fail closed, never reserve an untracked payment",async()=>{
 const h=await getHelper(),scope=await h.paymentRecoveryPartition(actor),storage=new Storage();
 storage.setItem(scope.storageKey,"wrong-session-or-format");
 assert.deepEqual(h.readPaymentRecovery(storage,scope),{kind:"unavailable"});
 assert.deepEqual(h.reservePaymentRecovery(storage,scope,undefined,nonce),{kind:"unavailable"});
 const broken={getItem(){throw Error("blocked");},setItem(){throw Error("blocked");},removeItem(){throw Error("blocked");}};
 assert.deepEqual(h.reservePaymentRecovery(broken,scope,undefined,nonce),{kind:"unavailable"});
 assert.equal(h.clearPaymentRecovery(broken,scope,"wrong"),false);
});
test("recovered immutable result must match exact live authorized receipt and selected invoice, never imply current balance from stale result",async()=>{
 const h=await getHelper(),allocation="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",receipt="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
 const result={id:receipt,receiptNumber:"QA-1",remainderMinor:0,revision:2,state:"allocated",items:[{invoiceId:invoice,allocationId:allocation,invoiceRevision:3,balanceMinor:6000}]};
 const proof={scope:"staff",id:receipt,receiptNumber:"QA-1",remainderMinor:0,revision:2,state:"allocated",amountMinor:4000,activeMinor:4000,appliedMinor:4000,currency:"EUR",allocations:[{id:allocation,invoiceId:invoice,amountMinor:4000,reversedAt:null}]};
 const current={id:invoice,revision:3,balanceMinor:6000,currency:"EUR"};
 assert.equal(h.recoveredPaymentMatches(result,proof,current),true);
 assert.equal(h.recoveredPaymentMatches(result,proof,{...current,revision:4}),false);
 assert.equal(h.recoveredPaymentMatches(result,proof,{...current,balanceMinor:5000}),false);
 assert.equal(h.recoveredPaymentMatches(result,{...proof,scope:"payer"},current),false);
 assert.equal(h.recoveredPaymentMatches(result,{...proof,revision:3},current),false);
 assert.equal(h.recoveredPaymentMatches(result,{...proof,allocations:[{...proof.allocations[0],invoiceId:nonce}]},current),false);
 assert.equal(h.recoveredPaymentMatches(result,{...proof,allocations:[{...proof.allocations[0],reversedAt:"2026-12-30T00:00:00Z"}]},current),false);
 assert.equal(h.recoveredPaymentMatches(result,{...proof,appliedMinor:3999},current),false);
});
test("recovery endpoint reads only exact current-session finance record and revalidates current receipt and invoice authorization",()=>{
 const route="apps/web/src/app/api/v1/finance/receipts/recovery/route.ts";
 assert.ok(existsSync(file(route)),"GET-only authoritative recovery route must exist");
 const r=read(route),server=read("apps/web/src/server/finance/receipts.ts");
 assert.match(r,/export const GET=api/);assert.match(r,/requireActor\(request,context\)/);
 assert.match(r,/request\.headers\.get\("idempotency-key"\)/);
 assert.doesNotMatch(r,/export const (POST|PATCH|PUT|DELETE)/);
 const recovery=server.slice(server.indexOf("export async function recoverReceiptCommand"),server.indexOf("export async function refundReceipt"));
 assert.match(recovery,/requireReceiptPosting\(tx,actor\)/);
 assert.match(recovery,/currentReceiptRecoveryKey\(actor,key\)/);
 assert.match(server,/actor\.accountId\+":"\+actor\.sessionId\+":"\+actor\.persona/);
 assert.match(server,/if\(key\?\.startsWith\("w05\."\)&&!currentReceiptRecoveryKey\(actor,key\)\)throw new ApiError\("forbidden"\)/);
 assert.match(recovery,/from app\.command_receipt/);
 assert.match(recovery,/operation = 'finance\.receipt\.record'/);
 assert.match(recovery,/account_id = \$\{actor\.accountId\}/);
 assert.match(recovery,/persona = \$\{actor\.persona\}/);
 assert.match(recovery,/requireReceiptPosting\(tx,actor,result\.id,result\.items\.map/);
 assert.doesNotMatch(recovery,/insert into|update app\.|delete from|commitCommand/);
});
test("cross-tab reservation and clear use the same exclusive session lock before any POST",()=>{
 const owner=read("apps/web/src/features/finance/PaymentRecovery.tsx"),screen=read("apps/web/src/features/finance/RecordPayment.tsx");
 assert.match(owner,/navigator\.locks\.request\(partition\.storageKey,\{mode:"exclusive"\}/);
 assert.match(owner,/async function reserve\(/);
 assert.match(owner,/async function complete\(/);
 assert.match(owner,/async function clearRecovered\(/);
 assert.equal((screen.match(/await recovery\.reserve\(\)/g)??[]).length,2);
});
