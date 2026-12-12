import assert from "node:assert/strict";
import {request} from "node:https";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const auth="https://127.0.0.1:55425";
const app="https://127.0.0.1:4301";
const paymentMinor=1234;

// No raw responses, tokens, account labels or invoice IDs are returned/logged.
function boundedJson(url,{ca,method="GET",headers={},body,limit=2500}){
  return new Promise((resolve,reject)=>{
    const wire=body===undefined?undefined:JSON.stringify(body);
    const handle=request(url,{ca,method,headers:wire?{...headers,"content-type":"application/json","content-length":Buffer.byteLength(wire)}:headers},res=>{
      let value="";
      res.setEncoding("utf8");
      res.on("data",chunk=>{
        value+=chunk;
        if(value.length>32_768)handle.destroy();
      });
      res.on("aborted",()=>reject(Error("Independent isolated receipt read was aborted")));
      res.on("error",()=>reject(Error("Independent isolated receipt response failed")));
      res.on("end",()=>{
        if(res.statusCode!==200)return reject(Error("Independent isolated receipt authority returned non-200"));
        try{resolve(JSON.parse(value));}catch{reject(Error("Independent isolated receipt authority returned invalid JSON"));}
      });
    });
    const timer=setTimeout(()=>handle.destroy(),limit);
    handle.on("close",()=>clearTimeout(timer));
    handle.on("error",()=>reject(Error("Independent isolated receipt authority transport failed")));
    handle.end(wire);
  });
}

export function createPaymentAuthority({invoiceId,baseline,readInvoice}){
  assert.ok(uuid.test(invoiceId??""),"Expected the isolated seeded invoice");
  const field=row=>row?.id===invoiceId&&Number.isSafeInteger(row?.revision)&&Number.isSafeInteger(row?.balanceMinor)&&Number.isSafeInteger(row?.allocatedMinor)&&Array.isArray(row?.receiptIds);
  assert.ok(field(baseline)&&baseline.balanceMinor>paymentMinor&&baseline.receiptIds.length===0,"Expected valid unpaid isolated invoice baseline");
  let unchanged=false,committed=false;
  return {
    async beforeReject(){
      const row=await readInvoice();
      assert.ok(field(row)&&row.revision===baseline.revision&&row.state===baseline.state&&
        row.balanceMinor===baseline.balanceMinor&&row.allocatedMinor===baseline.allocatedMinor&&row.receiptIds.length===0,
        "An in-flight rejected attempt changed the isolated authoritative invoice");
      unchanged=true;
    },
    async beforeDelivery(){
      assert.ok(unchanged&&!committed,"Expected a previously verified unique held payment rejection");
      const row=await readInvoice();
      assert.ok(field(row)&&row.revision===baseline.revision+1&&row.state==="partial"&&
        row.balanceMinor===baseline.balanceMinor-paymentMinor&&row.allocatedMinor===baseline.allocatedMinor+paymentMinor&&
        row.receiptIds.length===1&&uuid.test(row.receiptIds[0]??""),
        "Authentic retry did not produce the expected committed invoice before delivery");
      committed=true;
    },
    verify(){assert.ok(unchanged&&committed,"Both independent held authority checkpoints are required");},
  };
}

export async function independentPaymentAuthority({ca,run,password,publishableKey,invoiceId}){
  assert.ok(/^qa-[a-f0-9]{32}$/.test(run??"")&&typeof password==="string"&&password.length>0&&
    typeof publishableKey==="string"&&publishableKey.startsWith("sb_publishable_")&&uuid.test(invoiceId??""),
    "Expected verified disposable Native QA bindings only");
  const token=await boundedJson(auth+"/auth/v1/token?grant_type=password",{
    ca,method:"POST",headers:{apikey:publishableKey},body:{email:run+".admin@madrasty.invalid",password},limit:12000,
  });
  assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0,"Independent synthetic Admin session unavailable");
  const headers={authorization:"Bearer "+token.access_token,"x-school-persona":"admin"};
  await boundedJson(app+"/api/v1/auth/session",{ca,headers,limit:12000});
  const readInvoice=async()=>(await boundedJson(app+"/api/v1/finance/invoices/"+invoiceId,{ca,headers})).data;
  return createPaymentAuthority({invoiceId,baseline:await readInvoice(),readInvoice});
}
