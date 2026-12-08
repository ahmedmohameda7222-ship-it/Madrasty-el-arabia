import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {activateBrowserPush,prepareBrowserPush,reconcileBrowserPush,pushOnboardingState,dismissPushOnboarding} from "../../apps/web/src/features/comms/push-device";

test("configured browser push respects explicit consent, denied permission, offline recovery and account isolation",async()=>{
  // Controlled browser boundaries only. The real client module, schemas,
  // request construction, hashing and reconciliation execute unchanged.
  const globals=new Map<string,PropertyDescriptor|undefined>();
  function mock(name:string,value:unknown){
    globals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
  }
  const actor={accountId:randomUUID(),sessionId:randomUUID(),persona:"guardian" as const};
  const other={...actor,accountId:randomUUID(),sessionId:randomUUID()};
  const markerKey="madrasty.push.binding";
  const stored=new Map<string,string>(),deviceStore=new Map<string,string>();
  const permission={permission:"denied"};
  const guard=randomUUID();
  const serverKey=Buffer.concat([Buffer.from([4]),Buffer.alloc(64,7)]);
  let subscribed=0,denyPrompt=false,offline=false;
  const calls:{method:string;path:string}[]=[];
  const subscription={
    endpoint:"https://fcm.googleapis.com/fcm/send/qa-never-send",expirationTime:null,
    options:{applicationServerKey:serverKey},
    toJSON:()=>({keys:{p256dh:serverKey.toString("base64url"),auth:Buffer.alloc(16,3).toString("base64url")}}),
    unsubscribe:async()=>true,
  };
  let currentSubscription:typeof subscription|null=null;
  const service={active:{},pushManager:{
    getSubscription:async()=>currentSubscription,
    subscribe:async()=>{
      subscribed++;
      if(denyPrompt)throw new DOMException("controlled permission denied","NotAllowedError");
      currentSubscription=subscription;return subscription;
    },
  }};
  try{
    mock("window",globalThis);
    mock("Notification",permission);
    mock("PushManager",class {});
    mock("document",{cookie:"madrasty-csrf=synthetic"});
    mock("localStorage",{
      getItem:(key:string)=>stored.get(key)??null,setItem:(key:string,value:string)=>stored.set(key,value),
      removeItem:(key:string)=>stored.delete(key),
    });
    mock("navigator",{
      userAgent:"QA Chromium",platform:"Linux",maxTouchPoints:0,
      serviceWorker:{register:async()=>service,ready:Promise.resolve(service),getRegistration:async()=>service},
      clearAppBadge:async()=>undefined,
    });
    mock("indexedDB",{open:()=>{
      const opening:{result:unknown;onsuccess?:()=>void}={result:{
        transaction:()=>{
          const tx:{objectStore:()=>unknown;oncomplete?:()=>void}={objectStore:()=>({
            put:(value:string,key:string)=>deviceStore.set(key,value),
            delete:(key:string)=>deviceStore.delete(key),
          })};
          queueMicrotask(()=>tx.oncomplete?.());return tx;
        },close:()=>undefined,
      }};
      queueMicrotask(()=>opening.onsuccess?.());return opening;
    }});
    mock("fetch",async(path:string,options:RequestInit)=>{
      const method=options.method??"GET";
      assert.match(path,/^\/api\/v1\/me\/push-subscriptions(?:\?|$)/);
      calls.push({method,path});
      if(offline)throw new TypeError("controlled offline network");
      if(method==="PUT"){
        const body=JSON.parse(String(options.body));
        assert.equal(body.sessionId,actor.sessionId);
        assert.equal(body.platform,"web");
        return Response.json({data:{installationId:body.installationId,guard}});
      }
      assert.equal(method,"GET");
      return Response.json({data:path.includes("?")?{enabled:true}:{web:{publicKey:serverKey.toString("base64url")},android:null}});
    });
    const prepare=await prepareBrowserPush(actor,new AbortController().signal);
    assert.ok(prepare);
    assert.equal(subscribed,0,"preparation must never request permission");
    assert.equal(await pushOnboardingState(actor,new AbortController().signal),null);
    assert.equal(await activateBrowserPush(actor,prepare),"denied");
    assert.equal(subscribed,0,"already denied never prompts again");
    assert.equal(calls.filter(c=>c.method==="PUT").length,0);
    permission.permission="default";denyPrompt=true;
    assert.equal(await pushOnboardingState(actor,new AbortController().signal),"offer");
    assert.equal(subscribed,0,"onboarding is an invitation, not an OS prompt");
    assert.equal(await activateBrowserPush(actor,prepare),"denied");
    assert.equal(subscribed,1);
    assert.equal(calls.filter(c=>c.method==="PUT").length,0);
    permission.permission="granted";denyPrompt=false;offline=true;
    await assert.rejects(activateBrowserPush(actor,prepare),/offline/);
    assert.equal(stored.has(markerKey),false);
    assert.equal(deviceStore.has("deliveryGuard"),false);
    offline=false;
    assert.equal(await activateBrowserPush(actor,prepare),"enabled");
    assert.ok(stored.has(markerKey));
    assert.equal(deviceStore.get("deliveryGuard"),guard);
    const before=stored.get(markerKey),subscribeCount=subscribed;
    offline=true;
    await assert.rejects(reconcileBrowserPush(actor),/offline/);
    assert.equal(stored.get(markerKey),before,"transient offline state cannot replace confirmed owner");
    assert.equal(deviceStore.get("deliveryGuard"),guard);
    offline=false;
    assert.equal(await reconcileBrowserPush(actor),true);
    assert.equal(subscribed,subscribeCount,"online recovery does not prompt again");
    const networkCalls=calls.length;
    assert.equal(await reconcileBrowserPush(other),false);
    assert.equal(stored.has(markerKey),false);
    assert.equal(deviceStore.has("deliveryGuard"),false);
    assert.equal(calls.length,networkCalls,"foreign owner is detached before any status/binding call");
    await dismissPushOnboarding(actor);
    assert.equal(await pushOnboardingState(actor,new AbortController().signal),null);
    assert.equal(await pushOnboardingState(other,new AbortController().signal),"offer");
    assert.equal(subscribed,subscribeCount,"different account is never subscribed automatically");
  }finally{
    for(const [name,descriptor] of [...globals].reverse()){
      if(descriptor)Object.defineProperty(globalThis,name,descriptor);
      else Reflect.deleteProperty(globalThis,name);
    }
  }
});
