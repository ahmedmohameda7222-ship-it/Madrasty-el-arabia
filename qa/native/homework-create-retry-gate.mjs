import assert from "node:assert/strict";
import {boundedJson} from "./payment-retry-authority.mjs";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const day=/^\d{4}-\d{2}-\d{2}$/;
const create="/api/v1/academics/homework";
const app="https://127.0.0.1:4301";
const auth="https://127.0.0.1:55425";
export const homeworkRetryTitle="Synthetische Hausaufgabe zur Wiederholung";
export const homeworkRetryInstructions="Isolierte Aufgabenstellung für den bestätigten Android Schreibvorgang.";

export function createHomeworkCreateRetryGate({binding,authority,barrier}){
  let identity,identities=0,attempts=0,rejected=false,confirmed=false,delivered=false,invalid=false;
  const statuses=[];
  const fail=message=>{invalid=true;throw Error(message);};
  return {
    validate(body){
      const fix=binding();
      assert.ok(fix&&uuid.test(fix.offering)&&day.test(fix.day),"Unsigned Homework scope");
      try{assert.deepEqual(body,{offeringId:fix.offering,title:homeworkRetryTitle,instructions:homeworkRetryInstructions,
        issuedOn:fix.day,dueOn:fix.day,lessonId:null});}
      catch{fail("Unexpected exact Homework create body");}
    },
    observeIdentity(value){
      if(![value.keySha256,value.bodySha256].every(x=>/^[a-f0-9]{64}$/.test(x)))fail("Invalid Homework command identity");
      identities++;
      if(!identity)identity=value;
      else if(value.keySha256!==identity.keySha256||value.bodySha256!==identity.bodySha256)
        fail("Homework explicit retry changed its command identity");
    },
    async beforeForward({method,url}){
      if(["GET","HEAD","OPTIONS"].includes(method))return;
      if(method!=="POST"||url!==create){
        if(/^[/]api[/]v1[/](?:academics|school|news|events|attendance|staff)(?:[/\x3f]|$)/.test(url))
          fail("Unexpected collateral write during Homework create test");
        return; // Real auth/session lifecycle is not a school command.
      }
      attempts++;
      if(identities!==attempts||attempts>2)fail("Unexpected duplicate Homework create");
      // First hold includes actual duplicate touch + raster. It must stay
      // inside the 10s socket read timeout; later retry also spans delivery.
      const deadline=performance.now()+(attempts===1?9000:8000);
      if(attempts===1){
        await authority().absent();
        await barrier("held","reject",deadline);
        rejected=true;
        throw Error("Intentional first Homework rejection before forwarding");
      }
      if(!rejected)fail("Homework retry preceded rejection");
      await authority().absent();
      await barrier("retry-held","submit",deadline);
    },
    observeStatus({method,url,status}){
      if(method==="POST"&&url===create)statuses.push(status);
    },
    async beforeDelivery({method,url,status}){
      if(method!=="POST"||url!==create||status!==201)return;
      if(!rejected||attempts!==2||confirmed)fail("Unexpected Homework confirmation ordering");
      const deadline=performance.now()+8000;
      await authority().confirmed();
      await barrier("authoritative","deliver",deadline);
      confirmed=true;
    },
    observeDelivery({method,url,status},state){
      if(method==="POST"&&url===create&&status===201)delivered=state==="forwarded";
    },
    verify(){
      assert.ok(!invalid&&identities===2&&attempts===2&&rejected&&confirmed&&delivered,"Incomplete exact Homework lifecycle");
      assert.deepEqual(statuses,[201],"Expected one authoritative provider Homework create");
    },
  };
}

export async function independentHomeworkCreateAuthority({ca,run,password,publishableKey,fixture}){
  assert.ok(/^qa-[a-f0-9]{32}$/.test(run)&&typeof password==="string"&&password.length>0&&publishableKey.startsWith("sb_publishable_"));
  const {offering,classId,child,outsider,day:issuedOn}=fixture;
  assert.ok([offering,classId,child,outsider].every(x=>uuid.test(x))&&child!==outsider&&day.test(issuedOn));
  async function signed(principal,persona,scope){
    const token=await boundedJson(auth+"/auth/v1/token?grant_type=password",{ca,method:"POST",
      headers:{apikey:publishableKey},body:{email:run+"."+principal+"@madrasty.invalid",password},limit:12000});
    assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0);
    const headers={authorization:"Bearer "+token.access_token,"x-school-persona":persona};
    await boundedJson(app+"/api/v1/auth/session",{ca,headers,limit:12000});
    const route=app+create+"?"+new URLSearchParams({limit:"25",...scope});
    await boundedJson(route,{ca,headers,limit:12000}); // cold setup only, prior to any held action
    return async()=> (await boundedJson(route,{ca,headers})).data.filter(row=>row.title===homeworkRetryTitle);
  }
  const [teacher,parent,unrelated]=await Promise.all([
    signed("teacher","teacher",{offeringId:offering}),
    signed("guardian-ar","guardian",{childId:child}),
    signed("guardian-other","guardian",{childId:outsider}),
  ]);
  let id;
  async function readAll(){
    try{return await Promise.all([teacher(),parent(),unrelated()]);}
    catch{console.error("Native Homework independent class/parent/outsider result read failed");throw Error("Homework independent read failed");}
  }
  return {
    async absent(){
      const rows=await readAll();
      assert.deepEqual(rows,[[],[],[]],"Unexpected Homework before actual provider confirmation");
    },
    async confirmed(){
      const [editor,visible,hidden]=await readAll();
      if(editor.length!==1||visible.length!==1||hidden.length!==0)throw Error("Incorrect authorized Homework result cardinality");
      const row=editor[0];
      if(!uuid.test(row.id)||row.offeringId!==offering||row.classId!==classId||row.instructions!==homeworkRetryInstructions||
        row.issuedOn!==issuedOn||row.dueOn!==issuedOn||row.lessonId!==null||row.revision!==1||visible[0].id!==row.id||
        visible[0].title!==homeworkRetryTitle||visible[0].instructions!==homeworkRetryInstructions||id&&id!==row.id)
        throw Error("Incorrect exact signed Homework state");
      id=row.id;
    },
  };
}
