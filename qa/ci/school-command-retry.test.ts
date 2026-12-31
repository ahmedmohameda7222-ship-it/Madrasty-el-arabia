import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { useSchoolCommand } from "../../apps/web/src/api/commands";
import { ApiResponseError } from "../../apps/web/src/api/client";

const requireWeb = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const React = requireWeb("react");
const { renderToStaticMarkup } = requireWeb("react-dom/server");
const { z } = requireWeb("zod");

// Mount the actual hook using React, then exercise actual requestApi with only the HTTP edge substituted.
// A synthetic document carries no real session or personal data.
function mountCommand(persona: "admin" | "teacher") {
  let command: ReturnType<typeof useSchoolCommand> | undefined;
  function Probe() { command = useSchoolCommand(persona); return null; }
  renderToStaticMarkup(React.createElement(Probe));
  assert.ok(command);
  return command;
}

test("school command preserves an exact ambiguous payment attempt, rotates after definite failure or success, and never reuses a key for changed bodies", async () => {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalFetch=globalThis.fetch;
  Object.defineProperty(globalThis,"document",{configurable:true,value:{cookie:"madrasty-csrf=synthetic"}});
  const seen: { key: string; body: string; persona: string }[]=[];
  let status: number | "network"=408;
  globalThis.fetch=async (_url, options) => {
    const headers=new Headers(options?.headers);
    seen.push({key:headers.get("Idempotency-Key")!,body:String(options?.body),persona:headers.get("X-School-Persona")!});
    if(status==="network") throw new TypeError("synthetic response lost");
    return new Response(JSON.stringify(status===201?{data:{receiptId:"synthetic"}}:{error:{code:"unavailable",messageKey:"error.unavailable"}}),{status,headers:{"Content-Type":"application/json"}});
  };
  try {
    const command=mountCommand("admin");
    const response=z.object({receiptId:z.string()});
    const payload={amountMinor:4000,reference:"fixture-1"};
    const pay=(body=payload)=>command("/finance/receipts","POST",body,response);
    for (const ambiguous of [408,429,"network",503] as const) {
      status=ambiguous;
      await assert.rejects(pay(),ambiguous==="network"?TypeError:ApiResponseError);
    }
    assert.equal(new Set(seen.map(row=>row.key)).size,1,"408/429/network/503 must retain the identical attempt key");
    assert.ok(seen.every(row=>row.body===JSON.stringify(payload)&&row.persona==="admin"&&row.key));
    status=422;await assert.rejects(pay(),ApiResponseError);
    assert.equal(seen.at(-1)?.key,seen[0].key);
    status=408;await assert.rejects(pay(),ApiResponseError);
    const replacement=seen.at(-1)?.key;assert.notEqual(replacement,seen[0].key,"definite rejection releases the prior key");
    const changed={amountMinor:6000,reference:"fixture-2"};
    await assert.rejects(pay(changed),ApiResponseError);
    const changedKey=seen.at(-1)?.key;assert.notEqual(changedKey,replacement,"changed body is a separate attempt");
    status=201;await pay(changed);
    assert.equal(seen.at(-1)?.key,changedKey,"successful retry retains key until receipt response");
    await pay(changed);assert.notEqual(seen.at(-1)?.key,changedKey,"confirmed success releases the old attempt");
    const otherPersona=mountCommand("teacher");
    await otherPersona("/finance/receipts","POST",changed,response);
    assert.equal(seen.at(-1)?.persona,"teacher");assert.notEqual(seen.at(-1)?.key,changedKey);
  } finally {
    globalThis.fetch=originalFetch;
    if(previousDocument) Object.defineProperty(globalThis,"document",previousDocument);else Reflect.deleteProperty(globalThis,"document");
  }
});

test("same-sized selected private files never share an ambiguous grant attempt; exact retry keeps its key",async()=>{
  const previousDocument=Object.getOwnPropertyDescriptor(globalThis,"document"),originalFetch=globalThis.fetch;
  Object.defineProperty(globalThis,"document",{configurable:true,value:{cookie:"madrasty-csrf=synthetic"}});
  const first=new File(["alpha"],"first.pdf",{type:"application/pdf"});
  const replacement=new File(["omega"],"replacement.pdf",{type:"application/pdf"});
  assert.equal(first.size,replacement.size);
  assert.notEqual(await first.text(),await replacement.text());
  const firstKey=crypto.randomUUID(),replacementKey=crypto.randomUUID(),seen:{key:string|null;body:string}[]=[];
  let lost=true;
  globalThis.fetch=async (_url,options)=>{
    seen.push({key:new Headers(options?.headers).get("Idempotency-Key"),body:String(options?.body)});
    if(lost)throw new TypeError("synthetic grant response lost");
    return new Response(JSON.stringify({data:{receiptId:"synthetic"}}),{status:201,headers:{"Content-Type":"application/json"}});
  };
  try{
    const command=mountCommand("teacher"),schema=z.object({receiptId:z.string()});
    const issue=(file:File,key:string)=>command("/documents/homework","POST",{scopeId:"synthetic",schoolDate:"2026-12-31",mime:file.type,bytes:file.size},schema,key);
    await assert.rejects(issue(first,firstKey),TypeError);
    await assert.rejects(issue(first,firstKey),TypeError);
    lost=false;await issue(replacement,replacementKey);
    await issue(replacement,replacementKey);
    assert.deepEqual(seen.map(row=>row.key),[firstKey,firstKey,replacementKey,replacementKey]);
    assert.equal(new Set(seen.map(row=>row.body)).size,1,"equal-size replacement metadata is identical");
    assert.ok(seen.every(row=>!row.body.includes("alpha")&&!row.body.includes("omega")&&!row.body.includes(".pdf")));
  }finally{globalThis.fetch=originalFetch;if(previousDocument)Object.defineProperty(globalThis,"document",previousDocument);else Reflect.deleteProperty(globalThis,"document");}
});
