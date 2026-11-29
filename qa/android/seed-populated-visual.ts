import {writeFile,readFile} from "node:fs/promises";
import {invoiceDetail,invoicePreview,invoiceBatch} from "../../packages/contracts/src/finance/invoices";
import {receiptMutation} from "../../packages/contracts/src/finance/receipts";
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

  const ids=calendar.ids;
  const teacher=principal==="teacher"?token:await school.bearer("teacher","teacher");
  const parent=principal==="guardian-ar"?token:await school.bearer("guardian-ar","guardian");
  const tw=(method:"POST"|"PATCH"|"PUT",body:unknown,status:number|number[]=200)=>({token:teacher,persona:"teacher" as const,method,body,status,key:randomUUID()});
  const offeringId=calendar.offering.offeringId;
  const lesson=(await fixtureApi(school,"/academics/lessons",tw("POST",{offeringId,unitId:null,sortOrder:10,plannedDate:schoolClock.day,sourceLanguage:"de",titleAr:"درس الفقه",bodyAr:"محتوى تجريبي للدراسة",titleDe:"Fiqh-Unterricht",bodyDe:"Synthetischer Unterricht für die visuelle Prüfung."},201))).payload.data;
  await fixtureApi(school,"/academics/lessons/"+lesson.id+"/publish",tw("POST",{revision:lesson.revision}));
  const homework=(await fixtureApi(school,"/academics/homework",tw("POST",{offeringId,title:"الواجب · Hausaufgabe",instructions:"Übungsaufgabe · اقرأ الدرس",lessonId:lesson.id,issuedOn:schoolClock.day,dueOn:schoolClock.homeworkDue},201))).payload.data;
  const roster=(await fixtureApi(school,"/academics/homework/"+homework.id+"/grades",{token:teacher,persona:"teacher"})).payload.data;
  for(const [id,score] of [[ids.ahmed,5.5],[ids.omar,0]] as const){
    const row=roster.find((x:{studentId:string})=>x.studentId===id);if(!row)throw Error("Missing grade row");
    await fixtureApi(school,"/academics/homework/"+homework.id+"/grades/"+id,tw("PATCH",{revision:row.revision,score}));
  }
  const exam=(await fixtureApi(school,"/academics/exams",tw("POST",{offeringId,date:schoolClock.day,time:"11:00",kind:"oral",title:"اختبار شفوي · Mündliche Prüfung",maxScore:25},201))).payload.data;
  const announced=(await fixtureApi(school,"/academics/exams/"+exam.id+"/announce",tw("POST",{revision:exam.revision,date:schoolClock.day,time:"11:00"}))).payload.data;
  const marks=(await fixtureApi(school,"/academics/exams/"+exam.id+"/marks",{token:teacher,persona:"teacher"})).payload.data;
  const pupil=marks.find((x:{studentId:string})=>x.studentId===ids.ahmed);if(!pupil)throw Error("Missing exam row");
  const mark=(await fixtureApi(school,"/academics/exams/"+exam.id+"/marks/"+ids.ahmed,tw("PUT",{revision:pupil.revision,score:21.5,feedback:"QA Ergebnis"}))).payload.data;
  await fixtureApi(school,"/academics/exams/"+exam.id+"/results/publish",tw("POST",{revision:announced.revision,reviewedRows:[{studentId:ids.ahmed,revision:mark.revision}]}));
  const evaluation=(await fixtureApi(school,"/academics/evaluations",tw("POST",{offeringId,studentId:ids.ahmed,title:"تقييم دوري · Lernentwicklung",strengths:"QA Stärken",improvements:"QA Lernziel",participation:4,understanding:5,preparation:3,periodStart:schoolClock.startsOn,periodEnd:schoolClock.day},201))).payload.data;
  await fixtureApi(school,"/academics/evaluations/"+evaluation.id+"/publish",tw("POST",{revision:evaluation.revision}));
  const sheetPath="/attendance/classes/"+calendar.apple.id+"/days/"+schoolClock.day;
  const sheet=(await fixtureApi(school,sheetPath+"/open",{token:teacher,persona:"teacher",method:"POST",key:randomUUID()})).payload.data;
  await fixtureApi(school,"/children/"+ids.ahmed+"/attendance/excuses",{token:parent,persona:"guardian",method:"POST",key:randomUUID(),status:[200,201],body:{schoolDate:schoolClock.day,reason:"QA Entschuldigung · عذر تجريبي"}});
  const updated=(await fixtureApi(school,sheetPath,{token:teacher,persona:"teacher"})).payload.data;
  await fixtureApi(school,"/attendance/sheets/"+sheet.id+"/mark-present",{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),body:{rows:updated.rows.map((row:{id:string,revision:number})=>({rowId:row.id,revision:row.revision}))}});
  const final=(await fixtureApi(school,sheetPath,{token:teacher,persona:"teacher"})).payload.data;
  await fixtureApi(school,"/attendance/sheets/"+sheet.id+"/approve",{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),body:{approvalRevision:final.approvalRevision,expectedRows:final.rows.map(({id,revision}:{id:string,revision:number})=>({rowId:id,revision}))}});
  const attendanceRow=final.rows.find((row:{studentId:string})=>row.studentId===ids.ahmed)?.id;
  const family=(await fixtureApi(school,"/school/families",{token:admin,persona:"admin",method:"POST",status:201,key:randomUUID(),body:{displayName:"أسرة تجريبية · QA Familie",situation:"separated",guardians:[{displayName:"QA Parent",contactEmail:null,contactPhone:null,correspondenceLocale:"ar"}],children:[{displayName:"QA Child",guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]}})).payload.data;
  const finance=await school.bearer("finance","admin");
  const clock=schoolClock;
  const send=async(path:string,name:string,body:unknown,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,{token:finance,persona:"admin",method,key:school.run+".native-populated-"+name,body,status:[200,201]})).payload.data;
  const pupilChoices = [
    [ids.ahmed,"Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk"],
    [ids.omar,"سلمى عبد الرحمن محمد"],
    [ids.other,"أمينة"],
  ] as const;
  for(const [id,name] of pupilChoices){
    const path="/finance/children/"+id+"/payer";
    const profile=(await fixtureApi(school,path,{token:finance,persona:"admin"})).payload.data;
    const guardian=profile.choices.find((one:{displayName:string})=>one.displayName===name);
    if(!guardian?.id)throw Error('Missing fixture payer');
    const active=[...profile.designations].filter((x:{effectiveFromMonth:string})=>x.effectiveFromMonth<=clock.month).sort((a:{effectiveFromMonth:string},b:{effectiveFromMonth:string})=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth))[0];
    if(active?.guardianId!==guardian.id)await send(path,"payer-"+id,{guardianId:guardian.id,effectiveFromMonth:clock.month,revision:profile.revision},"PUT");
  }
  const cases=[
    {pupil:ids.ahmed,amount:3200,paid:3200,label:"A",ar:"رحلة مدرسية",de:"Schulausflug"},
    {pupil:ids.omar,amount:3200,paid:1200,label:"B",ar:"كتب مدرسية",de:"Schulbücher"},
    {pupil:ids.ahmed,amount:5100,paid:0,label:"C",ar:"مواد تعليمية",de:"Lernmaterial"},
    {pupil:ids.other,amount:7000,paid:0,label:"D",ar:"نشاط مدرسي",de:"Schulaktivität"},
    {pupil:ids.ahmed,amount:1700,paid:0,label:"E",ar:"أدوات مدرسية",de:"Schulbedarf"},
  ];
  const records=[];
  for(const row of cases){
    const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview-"+row.label,{kind:"manual",period:clock.month,studentIds:[row.pupil],chargeSourceId:randomUUID(),lineItems:[{titleAr:row.ar,titleDe:row.de,amountMinor:row.amount}]}));
    if(preview.rows[0]?.outcome!=="ready")throw Error("Fixture preview not ready");
    const batch=invoiceBatch.parse(await send("/finance/invoice-batches","issue-"+row.label,{previewId:preview.previewId,revision:preview.revision}));
    if(batch.issuedIds.length!==1)throw Error('Expected single issued invoice');
    const id=batch.issuedIds[0];
    let invoice=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+id,{token:finance,persona:"admin"})).payload.data);
    let receiptId:string|undefined;
    if(row.paid){
      const receipt=receiptMutation.parse(await send("/finance/receipts","receipt-"+row.label,{externalReceiptRef:school.run+"-VISUAL-"+row.label,method:"cash",receivedDate:clock.day,currency:invoice.currency,amountMinor:row.paid,verified:true,allocations:[{invoiceId:id,invoiceRevision:invoice.revision,amountMinor:row.paid}]}));
      receiptId=receipt.id;
      invoice=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+id,{token:finance,persona:"admin"})).payload.data);
    }
    if(invoice.balanceMinor!==row.amount-row.paid||invoice.allocatedMinor!==row.paid)throw Error("Unexpected synthetic invoice balance");
    records.push({invoice,receiptId,label:row.label});
  }
  await send("/finance/cashbook","donation",{kind:"donation",date:clock.day,amountMinor:5000,description:"QA Spende – تبرع تجريبي"});
  await send("/finance/cashbook","expense",{kind:"expense",date:clock.day,amountMinor:1000,description:"QA Material – أدوات مدرسية"});

  const visibleInvoices=[];
  if(persona!=="teacher")for(const item of records){
    const result=await fixtureApi(school,"/finance/invoices/"+item.invoice.id,{token,persona,status:[200,403,404]});
    if(result.response.status===200){
      // A payer receives a public receipt ID distinct from the internal staff receipt ID.
      const visible=invoiceDetail.parse(result.payload.data);
      const receipt=visible.receiptIds[0]??null;
      if(receipt)await fixtureApi(school,"/finance/receipts/"+receipt,{token,persona});
      if(item.receiptId&&!receipt)throw Error("Paid fixture invoice must expose an authorized receipt");
      visibleInvoices.push({id:visible.id,student:visible.studentId,state:visible.state,receipt});
    }
  }
  const visibleAcademics=[];
  if(persona==="teacher"||persona==="guardian"){
    for(const child of persona==="guardian"?children:[ids.ahmed]){
      if(child!==ids.ahmed&&child!==ids.omar)continue;
      const item:Record<string,string>={child};
      for(const [kind,id] of [["lessons",lesson.id],["homework",homework.id],["exams",exam.id],["evaluations",evaluation.id]]){
        const result=await fixtureApi(school,"/academics/"+kind+"/"+id+(persona==="guardian"?"?childId="+child:""),{token,persona,status:[200,403,404]});
        if(result.response.status===200)item[kind]=id;
      }
      visibleAcademics.push(item);
    }
  }
  const queues=persona==="admin"?(await fixtureApi(school,"/school/work-queues",{token,persona})).payload.data:undefined;
  const populated={attendanceRow,attendanceChild:ids.ahmed,familyGuardian:family.guardianIds[0],familyStudent:family.children[0].id,visibleInvoices,visibleAcademics,queues:queues?.queues.filter((q:{state:string})=>q.state==="ready").map((q:{key:string,filters:{asOf:string}})=>({key:q.key,asOf:q.filters.asOf}))??[]};
  const doc={populated,principal,persona,email:fixtureEmail(school.run,principal),password:school.password,accountId:identity.accountId,mfa,children,news,event,thread,day:schoolClock.day,classId:principal==="teacher-other"?calendar.berry.id:calendar.apple.id};
  await writeFile(out,JSON.stringify(doc),{mode:0o600,flag:"wx"});
  console.log("Prepared isolated fixture",principal,"child count",children.length,"thread populated",Boolean(thread));
}finally{await school.close();}
