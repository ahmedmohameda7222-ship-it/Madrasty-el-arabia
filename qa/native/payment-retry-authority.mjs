import assert from "node:assert/strict";
import {request} from "node:https";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const auth="https://127.0.0.1:55425";
const app="https://127.0.0.1:4301";
const paymentMinor=1234;

// No raw responses, tokens, account labels or invoice IDs are returned/logged.
export function boundedJson(url,{ca,method="GET",headers={},body,limit=2500}){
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

export function createPaymentAuthority({invoiceId,baseline,readInvoice,secondInvoice,amount=paymentMinor}){
  const firstMinor=secondInvoice?736:amount;
  const lines=[{invoiceId,baseline,readInvoice,minor:firstMinor}];
  if(secondInvoice)lines.push({...secondInvoice,minor:amount-firstMinor});
  assert.equal(new Set(lines.map(line=>line.invoiceId)).size,lines.length,"Isolated invoice IDs must be distinct");
  const field=(line,row)=>row?.id===line.invoiceId&&Number.isSafeInteger(row?.revision)&&Number.isSafeInteger(row?.balanceMinor)&&Number.isSafeInteger(row?.allocatedMinor)&&Array.isArray(row?.receiptIds);
  for(const line of lines){
    assert.ok(uuid.test(line.invoiceId??"")&&field(line,line.baseline)&&line.baseline.balanceMinor>line.minor&&
      line.baseline.receiptIds.length===0,"Expected valid unpaid isolated invoice baseline");
  }
  let unchanged=false,committed=false;
  return {
    async beforeReject(){
      const rows=await Promise.all(lines.map(line=>line.readInvoice()));
      for(const [index,line] of lines.entries()){
        const row=rows[index],before=line.baseline;
        assert.ok(field(line,row)&&row.revision===before.revision&&row.state===before.state&&
          row.balanceMinor===before.balanceMinor&&row.allocatedMinor===before.allocatedMinor&&row.receiptIds.length===0,
          "An in-flight rejected attempt changed the isolated authoritative invoice");
      }
      unchanged=true;
    },
    async beforeDelivery(){
      assert.ok(unchanged&&!committed,"Expected a previously verified unique held payment rejection");
      const rows=await Promise.all(lines.map(line=>line.readInvoice()));
      for(const [index,line] of lines.entries()){
        const row=rows[index],before=line.baseline;
        assert.ok(field(line,row)&&row.revision===before.revision+1&&row.state==="partial"&&
          row.balanceMinor===before.balanceMinor-line.minor&&row.allocatedMinor===before.allocatedMinor+line.minor&&
          row.receiptIds.length===1&&uuid.test(row.receiptIds[0]??""),
          "Authentic retry did not produce the expected committed invoice before delivery");
      }
      assert.equal(new Set(rows.map(row=>row.receiptIds[0])).size,1,"Expected one shared authoritative receipt across the exact invoice allocations");
      committed=true;
    },
    verify(){assert.ok(unchanged&&committed,"Both independent held authority checkpoints are required");},
  };
}

export async function independentPaymentAuthority({ca,run,password,publishableKey,invoiceId,secondInvoiceId,advanced=false,amount=paymentMinor}){
  assert.ok(/^qa-[a-f0-9]{32}$/.test(run??"")&&typeof password==="string"&&password.length>0&&
    typeof publishableKey==="string"&&publishableKey.startsWith("sb_publishable_")&&uuid.test(invoiceId??""),
    "Expected verified disposable Native QA bindings only");
  assert.ok(advanced?uuid.test(secondInvoiceId??"")&&secondInvoiceId!==invoiceId:secondInvoiceId===undefined,
    "Expected both distinct seeded invoices only for advanced retry");
  const token=await boundedJson(auth+"/auth/v1/token?grant_type=password",{
    ca,method:"POST",headers:{apikey:publishableKey},body:{email:run+".admin@madrasty.invalid",password},limit:12000,
  });
  assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0,"Independent synthetic Admin session unavailable");
  const headers={authorization:"Bearer "+token.access_token,"x-school-persona":"admin"};
  await boundedJson(app+"/api/v1/auth/session",{ca,headers,limit:12000});
  const reader=id=>async()=>(await boundedJson(app+"/api/v1/finance/invoices/"+id,{ca,headers})).data;
  const readInvoice=reader(invoiceId);
  const secondRead=advanced?reader(secondInvoiceId):null;
  const [baseline,secondBaseline]=await Promise.all([readInvoice(),secondRead?.()]);
  return createPaymentAuthority({invoiceId,baseline,readInvoice,amount,
    secondInvoice:secondRead?{invoiceId:secondInvoiceId,baseline:secondBaseline,readInvoice:secondRead}:undefined});
}
