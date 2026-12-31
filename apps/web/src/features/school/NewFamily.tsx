"use client";
import { studentDetailFields,studentMetadataFormValue,studentMetadataMultiline, type StudentMetadataKey } from "./StudentMetadataFields";
import { NativeActionGroup, NativeButton, NativeChoiceRow, NativeScopeSelect, NativeStepCaption } from "../../ui/NativeControls";
import { useEffect,useLayoutEffect,useRef,useState,type FormEvent,type RefObject } from "react";
import { z } from "zod";
import {
  createFamilyInput, createFamilyChildInput, createdFamilySchema, studentSchema,
  schoolClassSchema, yearSchema, familySituation, familyRelationship, type Locale, type Guardian, type Student,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { ExistingPersonPicker } from "./FamilyPeople";
import { Icon } from "@/ui/Icon";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {ActiveTask} from "@/ui/ScreenMode";

type Classroom = z.infer<typeof schoolClassSchema>;
type Relation = z.infer<typeof familyRelationship>;
type LinkDraft = {state:"none"|"pending"|"approved";relationship:Relation};
type ChildDraft = { key:number; name:string; classId:string; birthDate:string; existingId?:string; links:Record<number,LinkDraft>; payer?:number; metadata:Partial<Record<StudentMetadataKey,string>> };
type AdultDraft = {key:number;name:string;email:string;phone:string;address:string;birthDate:string;language:Locale;existingId?:string};
const yearList = yearSchema.array();
const classList = schoolClassSchema.array();
let sequence = 0;
const childDraft = (): ChildDraft => ({ key: ++sequence, name: "", classId: "", birthDate:"",links:{},metadata:{} });
const adultDraft=(language:Locale):AdultDraft=>({key:++sequence,name:"",email:"",phone:"",address:"",birthDate:"",language});

const copy = {
  de: {
    newFamily: "Neue Familie hinzufügen", familyDetails: "Sorgeberechtigte", second: "Weitere sorgeberechtigte Person",
    children: "Kinder", child: "Kind", another: "Weiteres Kind hinzufügen",
    name: "Name", email: "E-Mail-Adresse", phone: "Telefonnummer", language: "Sprache für Mitteilungen",
    year: "Schuljahr für die Klassenauswahl", choose: "Auswählen", classroom: "Klasse (optional)",
    noClass: "Noch keine Klasse", save: "Familie und Kinder speichern", cancel: "Abbrechen",
    saved: "Die Familie mit ihren Kindern wurde gespeichert.", addChild: "Kind zur Familie hinzufügen",
    singleHint: "Mindestens eine sorgeberechtigte Person und ein Kind sind erforderlich.",
  },
  ar: {
    newFamily: "إضافة أسرة جديدة", familyDetails: "أولياء الأمور", second: "إضافة ولي أمر ثانٍ",
    children: "الأطفال", child: "طفل", another: "إضافة طفل آخر",
    name: "الاسم", email: "البريد الإلكتروني", phone: "رقم الهاتف", language: "لغة التواصل",
    year: "السنة الدراسية لاختيار الفصل", choose: "اختر", classroom: "الفصل (اختياري)",
    noClass: "بدون فصل حاليًا", save: "حفظ الأسرة والأطفال", cancel: "إلغاء",
    saved: "تم حفظ الأسرة والأطفال.", addChild: "إضافة طفل للأسرة",
    singleHint: "لازم ولي أمر واحد وطفل واحد على الأقل.",
  },
} as const;

export function useClasses(locale: Locale,autoSelectYear=false) {
  const [years, setYears] = useState<z.infer<typeof yearList>>([]);
  const [yearId, setYearId] = useState("");
  const yearExplicit=useRef(false),yearChoice=useRef("");
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [yearError,setYearError]=useState(""),[classError,setClassError]=useState("");
  const [readingYears,setReadingYears]=useState(true),[readingClasses,setReadingClasses]=useState(false);
  const [yearRequest,reloadYears]=useState(0),[classRequest,reloadClasses]=useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    requestApi("/school/years", yearList, { signal: ctrl.signal })
      .then(({data}) => {
        if(ctrl.signal.aborted)return;
        setYears(data);
        const activeYears=data.filter(year=>year.state==="active");
        if(autoSelectYear&&activeYears.length===1&&!yearExplicit.current&&!yearChoice.current){
          yearChoice.current=activeYears[0].id;setYearId(yearChoice.current);setReadingClasses(true);
        }
      })
      .catch(error => {if(!ctrl.signal.aborted)setYearError(message(locale,error));})
      .finally(()=>{if(!ctrl.signal.aborted)setReadingYears(false);});
    return () => ctrl.abort();
  }, [yearRequest,autoSelectYear]);
  useEffect(() => {
    if (!yearId) return;
    const ctrl = new AbortController();
    requestApi(`/school/classes?yearId=${encodeURIComponent(yearId)}&limit=100`, classList, { signal: ctrl.signal })
      .then(({data}) => {if(!ctrl.signal.aborted)setClasses(data);})
      .catch(error => {if(!ctrl.signal.aborted)setClassError(message(locale,error));})
      .finally(()=>{if(!ctrl.signal.aborted)setReadingClasses(false);});
    return () => ctrl.abort();
  }, [yearId,classRequest]);
  const chooseYear=(id:string)=>{yearExplicit.current=true;if(id===yearId)return;yearChoice.current=id;setYearId(id);setClasses([]);setClassError("");setReadingClasses(!!id);};
  const retryYears=()=>{setYearError("");setReadingYears(true);reloadYears(value=>value+1);};
  const retryClasses=()=>{setClassError("");setReadingClasses(true);reloadClasses(value=>value+1);};
  return {years,yearId,classes,problem:yearError||classError,chooseYear,readingYears,readingClasses,yearError,classError,retryYears,retryClasses};
}
const message=(locale:Locale,error:unknown)=>error instanceof ApiResponseError ? localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];

export function YearPicker({locale,value,options,onChange}:{locale:Locale;value:string;options:z.infer<typeof yearList>;onChange:(v:string)=>void}) {
  const t=copy[locale];
  return <label>{t.year}<NativeScopeSelect value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">{t.choose}</option>{options.filter(y=>y.state!=="closed").map(y=><option key={y.id} value={y.id}>{y.startsOn} – {y.endsExclusive}</option>)}
  </NativeScopeSelect></label>;
}
export function ClassPicker({locale,classes,value,onChange,disabled}:{locale:Locale;classes:Classroom[];value:string;onChange:(v:string)=>void;disabled:boolean}) {
  const t=copy[locale];
  return <label>{t.classroom}<NativeScopeSelect value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>
    <option value="">{t.noClass}</option>
    {classes.map(item=><option value={item.id} key={item.id}>{item.code} · {locale==="ar"?item.nameAr:item.nameDe}</option>)}
  </NativeScopeSelect></label>;
}

export const situationNames={de:{unknown:"Keine Angabe",together:"Zusammenlebend",separated:"Getrennt lebend",divorced:"Geschieden",single:"Alleinerziehend",other:"Andere Situation"},ar:{unknown:"بدون تحديد",together:"يعيشان معًا",separated:"منفصلان",divorced:"مطلقان",single:"ولي أمر واحد",other:"وضع آخر"}} as const;
export const relationNames={de:{unspecified:"Keine Angabe",father:"Vater",mother:"Mutter",legal:"Gesetzliche Vertretung",other:"Andere Bezugsperson"},ar:{unspecified:"بدون تحديد",father:"الأب",mother:"الأم",legal:"الوصي القانوني",other:"شخص مسؤول آخر"}} as const;
const wizardCopy={
 de:{family:"Familienname",situation:"Familiensituation (optional)",privacy:"Die Familiensituation ändert keine Zugriffsrechte. Nur berechtigte Schulverwaltung sieht diese Angabe.",steps:["Familie und Personen","Zuordnung und Prüfung"],next:"Weiter",back:"Zurück",birth:"Geburtsdatum (optional)",address:"Notfalladresse (optional)",existing:"Vorhandene Person wählen",newPerson:"Neue Person",remove:"Entfernen",adult:"Person",link:"Zugang zum Kind",none:"Nicht neu verknüpfen",pending:"Zur Prüfung",approved:"Bestätigter Zugang",relation:"Beziehung zum Kind",linkHelp:"Nur ausdrücklich bestätigte Verknüpfungen erlauben den Zugriff auf Kinderdaten. Bestehende Rechte werden hier nicht widerrufen.",payer:"Zahlungsverantwortung",later:"Später festlegen",payerHelp:"Zahler können später in den Buchhaltungseinstellungen geändert werden. Für neue Kinder gilt die Auswahl ab dem aktuellen Schulmonat.",invalidLink:"Bitte bestätigen Sie mindestens eine berechtigte Person pro Kind und wählen Sie die Beziehung.",invalidPerson:"Bitte prüfen Sie Namen, E-Mail-Adressen und doppelte Personen.",review:"Bitte prüfen Sie die Namen, Klassen und Zugriffsrechte.",confirm:"Ich habe die Angaben und Berechtigungen geprüft.",noInvite:"Einladungen werden nicht automatisch versendet. Sie können sie nach dem Speichern vorbereiten.",existingHint:"Ein vorhandener Datensatz wird verwendet, nicht überschrieben.",emailOptional:"E-Mail-Adresse (für ein Konto erforderlich)",count:"Schritt",selected:"Ausgewählt",create:"Weitere Person hinzufügen"},
 ar:{family:"اسم الأسرة",situation:"الوضع الأسري (اختياري)",privacy:"الوضع الأسري لا يغيّر صلاحيات الوصول. يراه فقط مسؤولو شؤون الطلاب المصرح لهم.",steps:["الأسرة والأشخاص","الروابط والمراجعة"],next:"التالي",back:"السابق",birth:"تاريخ الميلاد (اختياري)",address:"عنوان الطوارئ (اختياري)",existing:"اختيار شخص موجود",newPerson:"شخص جديد",remove:"إزالة",adult:"ولي أمر",link:"الوصول إلى بيانات الطفل",none:"عدم إنشاء رابط جديد",pending:"بانتظار المراجعة",approved:"وصول معتمد",relation:"العلاقة بالطفل",linkHelp:"فقط الروابط المعتمدة صراحةً تسمح بالوصول إلى بيانات الطفل. الصلاحيات الحالية لا تُلغى هنا.",payer:"مسؤول السداد",later:"تحديد لاحقًا",payerHelp:"يمكن تغيير مسؤول السداد لاحقًا من إعدادات الحسابات. اختيار الطفل الجديد يبدأ من شهر المدرسة الحالي.",invalidLink:"اعتمد ولي أمر واحدًا على الأقل لكل طفل وحدد العلاقة.",invalidPerson:"راجع الأسماء والبريد الإلكتروني وتكرار الأشخاص.",review:"راجع الأسماء والفصول وصلاحيات الوصول.",confirm:"راجعت البيانات والصلاحيات.",noInvite:"لن تُرسل الدعوات تلقائيًا. يمكنك تجهيزها بعد الحفظ.",existingHint:"سيُستخدم السجل الموجود دون استبدال بياناته.",emailOptional:"البريد الإلكتروني (مطلوب للحساب)",count:"الخطوة",selected:"تم الاختيار",create:"إضافة ولي أمر آخر"},
} as const;
export function NewFamilyForm({locale,saved,cancel,financeIssue=false,flight,onDirty,requestExit}:{
 locale:Locale;saved:(guardianId:string,familyId?:string)=>void;cancel:()=>void;financeIssue?:boolean;
 flight:RefObject<symbol|null>;onDirty:(dirty:boolean)=>void;
 requestExit:(origin:HTMLElement|null,commit:()=>void,close?:boolean,local?:{dirty:()=>boolean;clear:()=>void})=>void;
}){
 const t=copy[locale],w=wizardCopy[locale],labels=dictionary(locale),ar=locale==="ar",command=useAdminCommand(),school=useClasses(locale,true);
 const [step,setStep]=useState(0),[familyName,setFamilyName]=useState(""),[situation,setSituation]=useState<z.infer<typeof familySituation>>("unknown");
 const [adults,setAdults]=useState<AdultDraft[]>(()=>[adultDraft(locale)]),[children,setChildren]=useState<ChildDraft[]>(()=>[childDraft()]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false);
 const [picker,setPicker]=useState<{kind:"guardian"|"student";key:number}>();
 const [created,setCreated]=useState<z.infer<typeof createdFamilySchema>>();
 const ownFlight=useRef<symbol|null>(null),stageHeading=useRef<HTMLHeadingElement>(null),feedback=useRef<HTMLParagraphElement>(null);
 const pickerOpener=useRef<HTMLElement|null>(null),pickerSurface=useRef<HTMLDivElement>(null),pickerRestoring=useRef(false);
 const adultValues=(person:AdultDraft)=>!!(person.existingId||person.name.trim()||person.email.trim()||person.phone.trim()||person.birthDate||person.address.trim()||person.language!==locale);
 const childValues=(person:ChildDraft)=>!!(person.existingId||person.name.trim()||person.birthDate||person.classId||person.payer!==undefined||
   Object.values(person.links).some(link=>link.state!=="none")||Object.values(person.metadata).some(v=>v?.trim()));
 useLayoutEffect(()=>{
   onDirty(!created&&(!!familyName.trim()||situation!=="unknown"||adults.length!==1||children.length!==1||
     adults.some(adultValues)||children.some(childValues)||confirmed));
 },[familyName,situation,adults,children,confirmed,created,onDirty,locale]);
 useLayoutEffect(()=>{stageHeading.current?.focus();},[step]);
 useLayoutEffect(()=>{
   if(picker)pickerSurface.current?.querySelector<HTMLInputElement>("input[type=search]")?.focus({preventScroll:true});
   else if(pickerRestoring.current){pickerRestoring.current=false;const origin=pickerOpener.current;(origin?.isConnected?origin:stageHeading.current)?.focus({preventScroll:true});}
 },[picker]);
 useLayoutEffect(()=>{if(!busy&&(error||created))feedback.current?.focus({preventScroll:!error});},[error,created,busy]);
 useEffect(()=>()=>{if(flight.current===ownFlight.current)flight.current=null;ownFlight.current=null;},[flight]);
 function returnPickerFocus(){pickerRestoring.current=true;setPicker(undefined);}
 function openPicker(kind:"guardian"|"student",key:number,opener:HTMLElement){
   if(busy||created)return;
   if(picker?.kind===kind&&picker.key===key){returnPickerFocus();return;}
   pickerOpener.current=opener;setPicker({kind,key});
 }
 function protectFields(origin:HTMLElement|null,dirty:boolean,commit:()=>void){
   requestExit(origin,commit,false,{dirty:()=>dirty,clear:()=>{}});
 }

 const updateAdult=(key:number,patch:Partial<AdultDraft>)=>{setConfirmed(false);setAdults(rows=>rows.map(row=>row.key===key?{...row,...patch}:row));};
 const updateChild=(key:number,patch:Partial<ChildDraft>)=>{setConfirmed(false);setChildren(rows=>rows.map(row=>row.key===key?{...row,...patch}:row));};
 const removeAdult=(key:number)=>{setAdults(rows=>rows.filter(r=>r.key!==key));setChildren(rows=>rows.map(c=>{const links={...c.links};delete links[key];return {...c,links,payer:c.payer===key?undefined:c.payer};}));};
 const choose=(person:Student|Guardian)=>{
   if(!picker||busy||created)return;
   const source=picker;
   const origin=document.activeElement instanceof HTMLElement?document.activeElement:null;
   const adult=adults.find(row=>row.key===source.key),child=children.find(row=>row.key===source.key);
   if(source.kind==="guardian"&&adult&&"contactEmail" in person){
     protectFields(origin,!adult.existingId&&adultValues(adult),()=>{
       updateAdult(source.key,{existingId:person.id,name:person.displayName,email:person.contactEmail??"",phone:person.contactPhone??"",language:person.correspondenceLocale,birthDate:"",address:""});
       returnPickerFocus();
     });
   }else if(source.kind==="student"&&child&&"studentNumber" in person){
     protectFields(origin,!child.existingId&&childValues(child),()=>{
       updateChild(source.key,{existingId:person.id,name:person.displayName,classId:"",birthDate:"",payer:undefined,links:{},metadata:{}});
       returnPickerFocus();
     });
   }
 };
 const pickerPanel=(kind:"guardian"|"student",key:number,exclude:string[])=>picker?.kind===kind&&picker.key===key&&
   <div role="region" aria-label={w.existing} ref={pickerSurface} id={`family-wizard-${kind}-${key}`} onKeyDown={event=>{
     if(event.key==="Escape"&&!event.defaultPrevented){event.preventDefault();event.stopPropagation();returnPickerFocus();}
   }}><ExistingPersonPicker locale={locale} kind={kind} exclude={exclude} disabled={busy} select={choose}/>
   <NativeButton type="button" onClick={returnPickerFocus}>{labels.close}</NativeButton></div>;
 const linkOf=(c:ChildDraft,a:AdultDraft):LinkDraft=>c.links[a.key]??{state:"none",relationship:"unspecified"};
 const updateLink=(c:ChildDraft,a:AdultDraft,patch:Partial<LinkDraft>)=>{
   const link={...linkOf(c,a),...patch};updateChild(c.key,{links:{...c.links,[a.key]:link},payer:c.payer===a.key&&link.state!=="approved"?undefined:c.payer});
 };
 const input=()=>createFamilyInput.safeParse({displayName:familyName,situation,
   guardians:adults.map(a=>({displayName:a.name,contactEmail:a.email.trim()||null,contactPhone:a.phone.trim()||null,correspondenceLocale:a.language,existingId:a.existingId,birthDate:a.existingId?undefined:a.birthDate||null,emergencyAddress:a.existingId?undefined:a.address.trim()||null})),
   children:children.map(c=>({displayName:c.name,existingId:c.existingId,classId:c.existingId?undefined:c.classId||null,birthDate:c.existingId?undefined:c.birthDate||null,...(c.existingId?{}:Object.fromEntries(Object.entries(c.metadata).map(([key,value])=>[key,studentMetadataFormValue(key as StudentMetadataKey,value??"")]))),
    guardianLinks:adults.flatMap((a,i)=>{const l=linkOf(c,a);return l.state==="none"?[]:[{guardianIndex:i,relationship:l.relationship,approved:l.state==="approved"}];}),
    payerGuardianIndex:financeIssue&&!c.existingId&&c.payer!==undefined?adults.findIndex(a=>a.key===c.payer):undefined}))});
 const classSelectionValid=children.every(child=>!child.classId||!!school.yearId&&!school.readingYears&&!school.readingClasses&&!school.yearError&&!school.classError&&school.classes.some(c=>c.id===child.classId));
 const linksValid=children.every(child=>adults.some(adult=>linkOf(child,adult).state==="approved")&&adults.every(adult=>linkOf(child,adult).state==="none"||linkOf(child,adult).relationship!=="unspecified"));
 const submit=async(event:FormEvent<HTMLFormElement>)=>{
   event.preventDefault();
   if(flight.current||created)return;
   setError("");setPicker(undefined);
   const emails=adults.map(adult=>adult.email.trim().toLowerCase()).filter(Boolean);
   if(!familyName.trim()||new Set(emails).size!==emails.length||adults.some(adult=>!adult.name.trim())||children.some(child=>!child.name.trim())){setError(w.invalidPerson);return;}
   if(!classSelectionValid){setError(ar?"اختيار الفصل غير مؤكد. راجع الفصل قبل الحفظ.":"Die Klassenauswahl ist nicht bestätigt. Bitte prüfen.");return;}
   if(step===0){setStep(1);setConfirmed(false);return;}
   if(!linksValid){setError(w.invalidLink);return;}
   if(!confirmed||flight.current)return;
   const parsed=input();if(!parsed.success){setError(labels["error.validation"]);return;}
   const token=Symbol();flight.current=token;ownFlight.current=token;setBusy(true);
   try{
     const response=await command("/school/families","POST",parsed.data,createdFamilySchema);
     if(flight.current!==token)return;
     // A confirmed family must not be re-created if an existing sibling
     // editor defers navigation after this successful write.
     flight.current=null;ownFlight.current=null;setBusy(false);onDirty(false);
     setCreated(response);
   }catch(error){if(flight.current===token)setError(message(locale,error));}
   finally{if(flight.current===token){flight.current=null;ownFlight.current=null;setBusy(false);}}
 };
 return <section className="family-wizard auth-card" aria-labelledby="family-wizard-title">
  <ActiveTask/>
  <h1 id="family-wizard-title">{t.newFamily}</h1>
  {created?<div className="auth-form">
    <p ref={feedback} tabIndex={-1} role="status" className="notice">{t.saved}</p>
    <h2>{ar?"الأطفال المسجلون في الأسرة":"Erfasste Kinder der Familie"}</h2>
    <ul className="group-list family-list" aria-label={ar?"نتيجة التسجيل":"Registrierungsergebnis"}>
      {created.children.map(child=>{const outcome=created.registrationResults?.find(row=>row.studentId===child.id);return <li key={child.id} className="family-list-row"><span className="family-row-label">
        <strong><bdi>{child.displayName}</bdi></strong><small><bdi dir="ltr">{child.officialNumber??child.studentNumber}</bdi></small>
        <small>{outcome?.placement?<><bdi>{outcome.placement.code} · {ar?outcome.placement.nameAr:outcome.placement.nameDe}</bdi> · <bdi dir="ltr">{outcome.placement.effectiveFrom}</bdi></>:child.currentClass?<bdi>{child.currentClass.code} · {ar?child.currentClass.nameAr:child.currentClass.nameDe}</bdi>:
          outcome?(ar?"لم يُنشأ قيد جديد في هذا التسجيل":"Keine neue Einschreibung bei dieser Registrierung"):(ar?"راجع القيد في ملف الأسرة":"Einschreibung im Familienprofil prüfen")}</small>
        {outcome&&<><small>{outcome.profile==="created"?(ar?"ملف جديد":"Profil angelegt"):(ar?"ملف موجود":"Vorhandenes Profil")} · {ar?"روابط معتمدة":"Bestätigte Verknüpfungen"}: {outcome.approvedLinks} · {ar?"قيد المراجعة":"Ausstehend"}: {outcome.pendingLinks}</small>
        <small>{outcome.payer==="designated"?(ar?"تم تحديد مسؤول السداد":"Zahler festgelegt"):(ar?"لم يُحدد مسؤول سداد ضمن هذا التسجيل":"Kein Zahler in dieser Registrierung festgelegt")}</small>
        <small>{ar?"لم تصدر رسوم ولم ترسل دعوة في هذا التسجيل":"Bei dieser Registrierung keine Gebühren ausgestellt und keine Einladung gesendet"}</small></>}
      </span></li>;})}
    </ul>
    <p className="family-hint">{ar?"افتح ملف الأسرة لتجهيز الدعوة أو تصحيح البريد أو إضافة طفل أو مراجعة الرسوم.":"Öffnen Sie das Familienprofil, um eine Einladung vorzubereiten, die E-Mail zu korrigieren, ein Kind hinzuzufügen oder Gebühren zu prüfen."}</p>
    <p className="family-hint">{w.noInvite}</p>
    <NativeButton variant="primary" onClick={()=>saved(created.guardianIds[0],created.familyId)}>{ar?"فتح ملف الأسرة":"Familie öffnen"}</NativeButton>
  </div>:<>
  <NativeStepCaption label={w.count} current={step+1} total={w.steps.length} title={w.steps[step]??""}/>
  <ol className="family-step-track" aria-label={w.count} style={{gridTemplateColumns:"repeat(2,minmax(0,1fr))"}}>{w.steps.map((label,i)=><li key={i} data-current={i===step} data-done={i<step} aria-current={i===step?"step":undefined}><span>{i+1}</span><small>{label}</small></li>)}</ol>
  <form className="auth-form" onSubmit={submit} aria-busy={busy}>
  <h2 tabIndex={-1} ref={stageHeading}>{w.steps[step]}</h2>
  <fieldset className="family-group-fields" disabled={busy}>
  {step===0&&<>
   <label>{w.family}<input autoComplete="off" dir="auto" value={familyName} required maxLength={200} onChange={e=>setFamilyName(e.target.value)}/></label>
   <label>{w.situation}<select value={situation} onChange={e=>setSituation(familySituation.parse(e.target.value))}>{familySituation.options.map(v=><option key={v} value={v}>{situationNames[locale][v]}</option>)}</select></label>
   <p className="family-hint">{w.privacy}</p>

   {adults.map((adult,i)=><fieldset className="family-fieldset auth-form" key={adult.key}>
    <legend>{w.adult} {i+1}</legend>
    <div className="family-mode-row"><button type="button" className="plain-button" aria-expanded={picker?.kind==="guardian"&&picker.key===adult.key}
       aria-controls={picker?.kind==="guardian"&&picker.key===adult.key?`family-wizard-guardian-${adult.key}`:undefined}
       onClick={event=>openPicker("guardian",adult.key,event.currentTarget)}>{w.existing}</button>
      {adult.existingId&&<button type="button" className="plain-button" onClick={()=>updateAdult(adult.key,{...adultDraft(locale),key:adult.key,existingId:undefined})}>{w.newPerson}</button>}</div>
    {pickerPanel("guardian",adult.key,adults.flatMap(a=>a.existingId?[a.existingId]:[]))}
    {adult.existingId?<p className="family-hint"><bdi>{adult.name}</bdi> · {w.existingHint}</p>:<>
     <label>{t.name}<input dir="auto" name={"guardian"+(i+1)+"Name"} value={adult.name} required maxLength={200} onChange={e=>updateAdult(adult.key,{name:e.target.value})}/></label>
     <label>{w.emailOptional}<input name={"guardian"+(i+1)+"Email"} type="email" dir="ltr" value={adult.email} onChange={e=>updateAdult(adult.key,{email:e.target.value})}/></label>
     <label>{t.phone} {locale==="ar"?"(اختياري)":"(optional)"}<input type="tel" dir="ltr" value={adult.phone} maxLength={48} onChange={e=>updateAdult(adult.key,{phone:e.target.value})}/></label>
     <details className="auth-form" onInvalid={event=>{event.currentTarget.open=true;}}>
      <summary>{locale==="ar"?"بيانات إضافية (اختياري)":"Weitere Angaben (optional)"}</summary>
     <label>{w.birth}<input type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)} value={adult.birthDate} onChange={e=>updateAdult(adult.key,{birthDate:e.target.value})}/></label>
     <label>{w.address}<textarea value={adult.address} maxLength={500} onChange={e=>updateAdult(adult.key,{address:e.target.value})}/></label>
     <label>{t.language}<select value={adult.language} onChange={e=>updateAdult(adult.key,{language:e.target.value as Locale})}><option value="ar">العربية</option><option value="de">Deutsch</option></select></label>
     </details>
    </>}
    {adults.length>1&&<button type="button" className="plain-button" onClick={event=>protectFields(event.currentTarget,adultValues(adult),()=>{setPicker(undefined);removeAdult(adult.key);stageHeading.current?.focus();})}>{w.remove} · {w.adult} {i+1}</button>}
   </fieldset>)}
   {adults.length<8&&<button type="button" className="plain-button" onClick={()=>setAdults(rows=>[...rows,adultDraft(locale)])}><Icon name="plus"/>{w.create}</button>}

    <YearPicker locale={locale} value={school.yearId} options={school.years} onChange={id=>{if(id===school.yearId)return;protectFields(document.activeElement instanceof HTMLElement?document.activeElement:null,
       children.some(child=>!!child.classId),()=>{school.chooseYear(id);setChildren(rows=>rows.map(c=>({...c,classId:""})));});}}/>
    {children.map((child,i)=><fieldset className="family-fieldset auth-form" key={child.key}>
      <legend>{t.child} {i+1}</legend>
      <div className="family-mode-row"><button type="button" className="plain-button" aria-expanded={picker?.kind==="student"&&picker.key===child.key}
       aria-controls={picker?.kind==="student"&&picker.key===child.key?`family-wizard-student-${child.key}`:undefined}
       onClick={event=>openPicker("student",child.key,event.currentTarget)}>{w.existing}</button>
      {child.existingId&&<button type="button" className="plain-button" onClick={()=>updateChild(child.key,{name:"",existingId:undefined,classId:"",birthDate:"",links:{},metadata:{}})}>{w.newPerson}</button>}</div>
      {pickerPanel("student",child.key,children.flatMap(c=>c.existingId?[c.existingId]:[]))}
      {child.existingId?<p className="family-hint"><bdi>{child.name}</bdi> · {w.existingHint}</p>:<>
        <label>{t.name}<input dir="auto" name={"child"+(i+1)+"Name"} value={child.name} required maxLength={200} onChange={e=>updateChild(child.key,{name:e.target.value})}/></label>
        <ClassPicker locale={locale} classes={school.classes} disabled={!school.yearId||school.readingClasses||!!school.classError} value={child.classId} onChange={v=>updateChild(child.key,{classId:v})}/>
        <label>{w.birth}<input type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)} value={child.birthDate} onChange={e=>updateChild(child.key,{birthDate:e.target.value})}/></label>
        <details><summary>{ar?"بيانات الطالب الإضافية (اختياري)":"Weitere Schülerdaten (optional)"}</summary><div className="auth-form">{studentDetailFields.map(({key,max,de,ar:labelAr})=><label key={key}>{ar?labelAr:de}{studentMetadataMultiline(key)?<textarea aria-label={ar?labelAr:de} maxLength={max} value={child.metadata[key]??""} onChange={e=>updateChild(child.key,{metadata:{...child.metadata,[key]:e.target.value}})}/>:<input dir={key==="officialNumber"?"ltr":"auto"} maxLength={max} value={child.metadata[key]??""} onChange={e=>updateChild(child.key,{metadata:{...child.metadata,[key]:e.target.value}})}/>}</label>)}</div></details>
      </>}
      {children.length>1&&<button type="button" className="plain-button" onClick={event=>protectFields(event.currentTarget,childValues(child),()=>{
        setPicker(undefined);setChildren(rows=>rows.filter(c=>c.key!==child.key));stageHeading.current?.focus();
      })}>{w.remove} · {t.child} {i+1}</button>}
    </fieldset>)}
    {children.length<25&&<button type="button" className="plain-button" onClick={()=>setChildren(rows=>[...rows,childDraft()])}><Icon name="plus"/>{t.another}</button>}
  </>}
  {step===1&&<>
   <p className="family-hint">{w.linkHelp}</p>
   {children.map(child=><fieldset className="auth-form family-fieldset" key={child.key}><legend><bdi>{child.name}</bdi></legend>
    {adults.map(adult=>{const link=linkOf(child,adult);return <div className="family-link-options" key={adult.key}><strong><bdi>{adult.name}</bdi></strong>
      <label>{w.link}<select value={link.state} onChange={e=>updateLink(child,adult,{state:e.target.value as LinkDraft["state"]})}><option value="none">{w.none}</option><option value="pending">{w.pending}</option><option value="approved">{w.approved}</option></select></label>
      {link.state!=="none"&&<label>{w.relation}<select value={link.relationship} onChange={e=>updateLink(child,adult,{relationship:familyRelationship.parse(e.target.value)})}>{familyRelationship.options.map(r=><option key={r} value={r}>{relationNames[locale][r]}</option>)}</select></label>}
    </div>;})}
    {financeIssue&&!child.existingId&&<><label>{w.payer}<select value={child.payer??""} onChange={e=>updateChild(child.key,{payer:e.target.value?Number(e.target.value):undefined})}><option value="">{w.later}</option>{adults.filter(a=>linkOf(child,a).state==="approved").map(a=><option key={a.key} value={a.key}>{a.name}</option>)}</select></label><small>{w.payerHelp}</small></>}
   </fieldset>)}

    <h3><bdi>{familyName}</bdi></h3><p className="family-hint">{w.review}</p>
    {children.map(child=><div key={child.key} className="family-review-card"><strong><bdi>{child.name}</bdi></strong><small><bdi>{child.existingId?w.selected:(school.classes.find(c=>c.id===child.classId)?.[locale==="ar"?"nameAr":"nameDe"]??t.noClass)}</bdi></small>
      {!child.existingId&&studentDetailFields.filter(({key})=>child.metadata[key]?.trim()).map(({key,de,ar:labelAr})=><small key={key}>{ar?labelAr:de} · <bdi>{child.metadata[key]}</bdi></small>)}
      {adults.map(adult=>{const l=linkOf(child,adult);return <div key={adult.key} className="family-review-line"><bdi>{adult.name}</bdi><span>{l.state==="none"?w.none:(relationNames[locale][l.relationship]+" · "+w[l.state])}{child.payer===adult.key?" · "+w.payer:""}</span></div>;})}</div>)}
    <p className="family-hint">{w.noInvite}</p><NativeChoiceRow checked={confirmed} disabled={!linksValid||!classSelectionValid} onChange={e=>setConfirmed(e.target.checked)}>{w.confirm}</NativeChoiceRow>
  </>}
  </fieldset>
  {step===0&&(school.readingYears||school.readingClasses)&&<p role="status">{labels.loading}</p>}
  {step===0&&school.yearError&&<AsyncSurface locale={locale} state={{kind:"error",message:school.yearError,retry:school.retryYears}}/>}
  {step===0&&school.classError&&<AsyncSurface locale={locale} state={{kind:"error",message:school.classError,retry:school.retryClasses}}/>}
  {!classSelectionValid&&!busy&&<p role="status">{ar?"اختيار الفصل غير مؤكد. راجع الفصل قبل الحفظ.":"Die Klassenauswahl ist nicht bestätigt. Bitte prüfen."}</p>}
  {error&&<p ref={feedback} tabIndex={-1} role="alert" className="notice">{error}</p>}
  <NativeActionGroup className="family-wizard-actions"><NativeButton type="button" disabled={busy} onClick={()=>{
    if(flight.current)return;
    if(step===0){cancel();return;}
    setPicker(undefined);setError("");setStep(step-1);
  }}>{step===0?t.cancel:w.back}</NativeButton>
  <NativeButton type="submit" variant="primary" busy={busy} busyLabel={labels.pending} disabled={!classSelectionValid||step===1&&(!confirmed||!linksValid)}>{step===1?t.save:w.next}</NativeButton></NativeActionGroup>
  </form></>}
 </section>;
}

export function AddFamilyChildForm({locale,guardianId,saved,ready,flight,onDirty}:{
 locale:Locale;guardianId:string;saved:()=>void;ready:boolean;flight:RefObject<symbol|null>;onDirty:(dirty:boolean)=>void;
}){
 const t=copy[locale],labels=dictionary(locale),ar=locale==="ar",command=useAdminCommand(),school=useClasses(locale);
 const [name,setName]=useState(""),[classId,setClassId]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[receipt,setReceipt]=useState("");
 const ownFlight=useRef<symbol|null>(null),feedback=useRef<HTMLParagraphElement>(null),dirtyCallback=useRef(onDirty);
 useLayoutEffect(()=>{dirtyCallback.current=onDirty;},[onDirty]);
 useLayoutEffect(()=>{if(!busy&&(error||receipt))feedback.current?.focus({preventScroll:!error});},[error,receipt,busy]);
 useEffect(()=>()=>{if(flight.current===ownFlight.current)flight.current=null;ownFlight.current=null;dirtyCallback.current(false);},[flight]);
 async function submit(event:FormEvent<HTMLFormElement>){
   event.preventDefault();
   if(!ready||flight.current)return;
   const validated=createFamilyChildInput.safeParse({displayName:name,classId:classId||null});
   if(!validated.success){setError(labels["error.validation"]);return;}
   const token=Symbol();flight.current=token;ownFlight.current=token;setBusy(true);setError("");setReceipt("");
   try{
     await command(`/school/families/${guardianId}/children`,"POST",validated.data,studentSchema);
     if(flight.current!==token)return;
     setName("");setClassId("");onDirty(false);
     setReceipt(ar?"تم تسجيل الطفل.":"Kind hinzugefügt.");saved();
   }catch(error){if(flight.current===token)setError(message(locale,error));}
   finally{if(flight.current===token){flight.current=null;ownFlight.current=null;setBusy(false);}}
 }
 return <form className="auth-form family-guardian-legacy" onSubmit={submit} aria-busy={busy}>
   <h2>{t.addChild}</h2>
   <fieldset className="family-group-fields" disabled={busy}>
     <label>{t.name}<input dir="auto" value={name} required maxLength={200} onChange={event=>{
       setName(event.target.value);onDirty(!!event.target.value.trim()||!!classId);setReceipt("");
     }}/></label>
     <YearPicker locale={locale} value={school.yearId} options={school.years}
       onChange={id=>{school.chooseYear(id);setClassId("");onDirty(!!name.trim());}}/>
     <ClassPicker locale={locale} classes={school.classes} disabled={!school.yearId||school.readingClasses||!!school.classError}
       value={classId} onChange={id=>{setClassId(id);onDirty(!!name.trim()||!!id);}}/>
   </fieldset>
   {(school.readingYears||school.readingClasses)&&<p role="status">{labels.loading}</p>}
   {school.yearError&&<AsyncSurface locale={locale} state={{kind:"error",message:school.yearError,retry:school.retryYears}}/>}
   {school.classError&&<AsyncSurface locale={locale} state={{kind:"error",message:school.classError,retry:school.retryClasses}}/>}
   {error&&<p ref={feedback} tabIndex={-1} role="alert" className="notice">{error}</p>}
   {receipt&&!error&&<p ref={feedback} tabIndex={-1} role="status" className="notice">{receipt}</p>}
   <NativeButton type="submit" variant="primary" busy={busy} disabled={!ready} busyLabel={labels.pending}>{t.addChild}</NativeButton>
 </form>;
}
