import {writeFile,readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {resolve,dirname} from "node:path";
import {schoolFixtures,principals,type Principal,type Persona} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {fixtureEmail} from "../support/target";

const principal=process.argv[2] as Principal;
if(!principals.includes(principal))throw new Error("Unrecognized synthetic principal");
const out=resolve(process.argv[3]??"");
if(dirname(out)!==resolve(process.env.RUNNER_TEMP??"invalid"))throw new Error("Fixture secret must remain in runner temp");
const persona:Persona=principal.startsWith("guardian-")?"guardian":["admin","admin-two","office","finance","supervisor"].includes(principal)?"admin":"teacher";
const school=schoolFixtures();
try{
  await school.seed();
  const admin=await school.bearer("admin","admin");
  const calendar=await setUpCalendar(school,admin);
  const token=principal==="admin"?admin:await school.bearer(principal,persona);
  const identity=(await fixtureApi(school,"/auth/session",{token,persona})).payload.data;
  if(!identity.personas.includes(persona))throw new Error("Synthetic actor lacks intended persona");
  const mfa=persona==="admin"?JSON.parse(await readFile("qa/.env.totp-"+school.run+"-"+principal,"utf8")):null;
  const children=persona==="guardian"?(await fixtureApi(school,"/me/children?limit=100",{token,persona})).payload.data.map((x:{id:string})=>x.id):[];
  // Populate real school-wide news and calendar event via domain API.
  const copy={ar:{title:"لقاء أولياء الأمور",body:"هذه بيانات اختبار محلية فقط."},de:{title:"Elternabend",body:"Ausschließlich synthetische Testdaten."}};
  async function publish(path:"/news"|"/events",extra:object){
    const row=(await fixtureApi(school,path,{token:admin,persona:"admin",method:"POST",key:randomUUID(),status:[200,201],body:{audience:{kind:"school"},sourceLocale:"de",copy,...extra}})).payload.data;
    await fixtureApi(school,path+"/"+row.id,{token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{action:"publish",revision:row.revision}});
    return row.id as string;
  }
  const news=await publish("/news",{});
  const event=await publish("/events",{timing:{start:{date:schoolClock.day,time:null},end:null,allDay:true}});
  let thread:string|null=null;
  try{
    const people=(await fixtureApi(school,"/directory?view=all&limit=100",{token,persona})).payload.data as {displayName:string|null;target:{kind:string;id:string}}[];
    const wanted=persona==="teacher"?"Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk":"يوسف عبد الرحمن محمود";
    const person=people.find(p=>p.displayName===wanted);
    if(person){
      thread=(await fixtureApi(school,"/threads",{token,persona,method:"POST",key:randomUUID(),body:{target:person.target}})).payload.data.threadId;
      const id=randomUUID();
      await fixtureApi(school,"/threads/"+thread+"/messages",{token,persona,method:"POST",key:id,status:201,body:{clientMessageId:id,body:"رسالة اختبار محلية · Synthetische Schulnachricht"}}); 
    }
  }catch{console.log("Optional synthetic thread could not be populated");thread=null;}
  const doc={principal,persona,email:fixtureEmail(school.run,principal),password:school.password,accountId:identity.accountId,mfa,children,news,event,thread,day:schoolClock.day,classId:principal==="teacher-other"?calendar.berry.id:calendar.apple.id};
  await writeFile(out,JSON.stringify(doc),{mode:0o600,flag:"wx"});
  console.log("Prepared isolated fixture",principal,"child count",children.length,"thread populated",Boolean(thread));
}finally{await school.close();}
