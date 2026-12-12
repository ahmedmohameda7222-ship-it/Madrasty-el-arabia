import assert from "node:assert/strict";
import {boundedJson} from "./payment-retry-authority.mjs";

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const path=/^\/api\/v1\/news\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
export const newsTitle="Synthetische Klassenmitteilung zur Wiederholung";
export const schoolwideNewsTitle="Synthetische Schulmitteilung zur Wiederholung";
export const newsBody="Ein isolierter Android-Test für die Veröffentlichung eines Entwurfs.";

export function createNewsRetryGate({readTarget,verifyDraft,verifyPublished,barrier,holdConfirmed=false}){
  let selected,identity,rejected=false,confirmed=false,delivered=false,invalid=false,creates=0;
  let attempts=0;
  const statuses=[];
  async function select(url){
    const id=path.exec(url)?.[1];
    const expected=await readTarget().catch(()=>null);
    if(!id||!uuid.test(expected??"")||id!==expected){
      invalid=true;
      throw Error("Unexpected isolated News write route");
    }
    selected=id;
  }
  return {
    async selectIdentity(url){await select(url);return true;},
    observeIdentity({keySha256,bodySha256}){
      assert.ok([keySha256,bodySha256].every(value=>/^[a-f0-9]{64}$/.test(value)));
      if(!identity)identity={keySha256,bodySha256};
      else if(identity.keySha256!==keySha256||identity.bodySha256!==bodySha256){
        invalid=true;
        throw Error("Explicit retry changed the isolated News command");
      }
    },
    async beforeForward({method,url}){
      if(method==="POST"&&url==="/api/v1/news"){
        if(++creates!==1){invalid=true;throw Error("Duplicate isolated News draft creation");}
        return;
      }
      if(method!=="PATCH"||!url?.startsWith("/api/v1/news/"))return;
      await select(url);
      assert.ok(identity,"Missing bounded isolated News command identity");
      attempts++;
      if(attempts===1){
        const deadline=performance.now()+8000;
        await verifyDraft(selected);
        await barrier("held","reject",deadline);
        rejected=true;
        throw Error("First isolated News publication rejected before forwarding");
      }
      if(attempts!==2||!rejected){invalid=true;throw Error("Duplicate isolated News publication");}
      const deadline=performance.now()+8000;
      await verifyDraft(selected);
      await barrier("retry-held","submit",deadline);
    },
    observeStatus({method,url,status}){
      if(method==="POST"&&url==="/api/v1/news")statuses.push(status);
      if(method==="PATCH"&&selected&&path.exec(url)?.[1]===selected)statuses.push(status);
    },
    async beforeDelivery({method,url,status}){
      if(method!=="PATCH"||!selected||path.exec(url)?.[1]!==selected||status!==200)return;
      assert.ok(rejected&&attempts===2&&!confirmed);
      await verifyPublished(selected);
      if(holdConfirmed)await barrier("committed-held","deliver",performance.now()+8000);
      confirmed=true;
    },
    observeDelivery({method,url,status},state){
      if(method==="PATCH"&&selected&&path.exec(url)?.[1]===selected&&status===200)delivered=state==="forwarded";
    },
    verify(){
      assert.ok(!invalid&&creates===1&&attempts===2&&rejected&&confirmed&&delivered,"Incomplete isolated News publication proof");
      assert.deepEqual(statuses,[201,200],"Expected one draft and one authoritative publish only");
    },
  };
}

export async function independentNewsAuthority({ca,run,password,publishableKey,classId,scope="class"}){
  assert.ok(scope==="class"||scope==="school");
  const persona=scope==="school"?"admin":"teacher";
  const expectedTitle=scope==="school"?schoolwideNewsTitle:newsTitle;
  assert.ok(/^qa-[a-f0-9]{32}$/.test(run??"")&&typeof password==="string"&&password.length>0&&
    typeof publishableKey==="string"&&publishableKey.startsWith("sb_publishable_")&&(scope==="class"?uuid.test(classId??""):classId===undefined),
    "Expected verified disposable Native QA News fixture");
  const token=await boundedJson("https://127.0.0.1:55425/auth/v1/token?grant_type=password",{
    ca,method:"POST",headers:{apikey:publishableKey},body:{email:run+"."+persona+"@madrasty.invalid",password},limit:12000});
  assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0);
  const headers={authorization:"Bearer "+token.access_token,"x-school-persona":persona};
  const read=async(route,limit)=> (await boundedJson("https://127.0.0.1:4301/api/v1"+route,{ca,headers,limit})).data;
  await read("/auth/session",12000);
  const checkedRead=async(label,route)=>{
    const started=performance.now();
    try{return await read(route);}
    catch(error){
      // These are fixed stage names and a duration. Never log the request,
      // provider data, auth headers, or the underlying exception.
      console.error("Native News independent authority read failed: "+label+
        " after "+Math.round(performance.now()-started)+"ms");
      throw error;
    }
  };
  const rows=async(view)=>await checkedRead(view,"/news?limit=60&view="+view+(scope==="class"?"&classId="+classId:""));
  const matches=row=>row?.copy?.de?.title===expectedTitle;
  let revision;
  async function check(id,state){
    assert.ok(uuid.test(id??""));
    const [item,managed,feed]=await Promise.all([checkedRead("detail","/news/"+id),rows("managed"),rows("feed")]);
    assert.ok(item?.id===id&&item.state===state&&item.sourceLocale==="de"&&item.audience?.kind===scope&&
      (scope==="class"?item.audience?.classId===classId:!Object.hasOwn(item.audience,"classId"))&&matches(item)&&item.copy.de.body===newsBody&&Number.isSafeInteger(item.revision),
      "Unexpected authoritative scoped Native News detail");
    const managedMatches=managed.filter(matches),feedMatches=feed.filter(matches);
    assert.ok(managedMatches.length===1&&managedMatches[0].id===id,"Expected one scoped managed News record");
    if(state==="draft"){
      assert.equal(feedMatches.length,0,"Draft was published prematurely");
      assert.ok(item.publishedAt===null);
      if(revision===undefined)revision=item.revision;
      assert.equal(item.revision,revision,"Rejected attempt changed the confirmed News revision");
    }else{
      assert.ok(revision!==undefined&&item.revision===revision+1&&typeof item.publishedAt==="string"&&
        feedMatches.length===1&&feedMatches[0].id===id,"Explicit retry did not publish exactly one scoped News revision");
    }
  }
  const verify=async(id,state)=>{
    try{await check(id,state);}
    catch(error){
      if(error instanceof assert.AssertionError)console.error("Native News independent "+state+" authority assertion failed");
      throw error;
    }
  };
  return {verifyDraft:id=>verify(id,"draft"),verifyPublished:id=>verify(id,"published")};
}
