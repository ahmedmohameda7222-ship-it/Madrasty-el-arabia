"use client";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {useRouter} from "next/navigation";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeActionGroup,NativeButton} from "@/ui/NativeControls";
import { useEffect,useLayoutEffect,useRef,useState,type FormEvent,type MouseEvent as ReactMouseEvent } from "react";
import { z } from "zod";
import {
  adminOperationalCapabilities, directStaffAccountInput, directStaffAccountSchema,
  newPasswordMinimum, newPasswordMaximum, newPasswordSchema, schoolClassSchema, yearSchema, type Locale,
} from "@madrasty/contracts";
import { useAdminCommand } from "@/api/commands";
import { ApiResponseError, requestApi } from "@/api/client";
import { dictionary, localizedError } from "@/i18n";
import styles from "./StaffWorkspace.module.css";
import {PasswordField} from "@/features/identity/PasswordField";

const copy={
  ar:{teacher:"إضافة مدرس",admin:"إضافة مسؤول إداري",name:"الاسم",email:"البريد الإلكتروني",
    password:"كلمة المرور",passwordHint:"كلمة المرور هذه ثابتة، غير مؤقتة، ويمكن تغييرها بعدين من إعدادات الحساب.",
    phone:"الهاتف (اختياري)",language:"اللغة",permissions:"صلاحيات الإدارة",save:"إنشاء الحساب",cancel:"إلغاء",
    year:"السنة الدراسية",class:"الفصل (اختياري)",noClass:"بدون فصل حاليًا",
    select:"اختر",assigning:"الفصل",assignmentUnavailable:"تعذّر التحقق من الفصل المختار. أعد تحميل الفصول أو اختر إنشاء الحساب دون فصل.",withoutAssignment:"إنشاء الحساب دون فصل",assignmentLater:"يمكن إنشاء الحساب دون فصل، ثم إكمال تكليف المدرس من الفصول والتكليفات.",emptyYears:"لا توجد سنة دراسية متاحة.",emptyClasses:"لا توجد فصول متاحة لهذه السنة.",
  },
  de:{teacher:"Lehrkraft hinzufügen",admin:"Admin hinzufügen",name:"Name",email:"E-Mail-Adresse",
    password:"Passwort",passwordHint:"Dieses Passwort ist dauerhaft, nicht temporär. Es kann später vom Kontoinhaber geändert werden.",
    phone:"Telefon (optional)",language:"Sprache",permissions:"Admin-Berechtigungen",save:"Konto erstellen",cancel:"Abbrechen",
    year:"Schuljahr",class:"Klasse (optional)",noClass:"Noch keiner Klasse zugeordnet",
    select:"Auswählen",assigning:"Klasse",assignmentUnavailable:"Die gewählte Klasse konnte nicht bestätigt werden. Laden Sie die Klassen erneut oder wählen Sie ausdrücklich ein Konto ohne Klasse.",withoutAssignment:"Konto ohne Klasse",assignmentLater:"Das Konto kann ohne Klasse erstellt werden. Ergänzen Sie die Zuordnung anschließend unter Klassen und Zuordnungen.",emptyYears:"Kein Schuljahr verfügbar.",emptyClasses:"Keine Klassen für dieses Schuljahr verfügbar.",
  },
} as const;
const grants:Record<string,[string,string]>={
  "school.manage":["إدارة المدرسة والفصول","Schule und Klassen"],
  "students.manage":["الأطفال والأسر","Schüler und Familien"],
  "staff.invite":["إضافة المدرسين","Lehrkräfte hinzufügen"],
  "attendance.supervise":["الإشراف على الحضور","Anwesenheit beaufsichtigen"],
  "academics.supervise":["الإشراف الأكاديمي","Unterricht beaufsichtigen"],
  "comms.publish":["الإعلانات","Mitteilungen"],
  "finance.read":["عرض الحسابات","Gebühren einsehen"],
  "finance.issue":["الفواتير","Rechnungen erstellen"],
  "finance.post":["المدفوعات","Zahlungen erfassen"],
  "finance.export":["التصدير المالي","Abrechnungen exportieren"],
  "bank.configure":["إعداد البنك","Zahlungskonto konfigurieren"],
};
const yearList=yearSchema.array(), classList=schoolClassSchema.array();
type Year=z.infer<typeof yearSchema>;
type Classroom=z.infer<typeof schoolClassSchema>;
type OptionalRead<T>={kind:"loading"}|{kind:"ready";data:T[]}|{kind:"error";message:string};
type ProvisionField="displayName"|"email"|"password"|"confirmPassword"|"workPhone"|"locale";
type ProvisionNavigator=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
type ProvisionNavigate=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
const provisionFields:ProvisionField[]=["displayName","email","password","confirmPassword","workPhone","locale"];
export type StaffProvisionReceipt=z.infer<typeof directStaffAccountSchema>&{displayName:string;classId?:string;yearId?:string};
export function DirectStaffForm({locale,role,canCreateAdmin,canAssignClasses=true,standalone=false,saved,cancel}:{
  locale:Locale;role:"teacher"|"admin";canCreateAdmin:boolean;canAssignClasses?:boolean;standalone?:boolean;
  saved:(receipt:StaffProvisionReceipt)=>void;cancel:()=>void;
}){
  const t=copy[locale],command=useAdminCommand(),router=useRouter();
  const Heading=standalone?"h1":"h2";
  const [yearRead,setYearRead]=useState<OptionalRead<Year>>({kind:"loading"});
  const [classRead,setClassRead]=useState<OptionalRead<Classroom>&{yearId:string}>({kind:"loading",yearId:""});
  const [yearAttempt,retryYears]=useState(0),[classAttempt,retryClasses]=useState(0);
  const [yearId,setYearId]=useState(""),[classId,setClassId]=useState("");
  const availableYears=yearRead.kind==="ready"?yearRead.data.filter(year=>year.state!=="closed"):[];
  const activeClasses=classRead.kind==="ready"&&classRead.yearId===yearId?classRead.data:[];
  const classReady=!!yearId&&classRead.kind==="ready"&&classRead.yearId===yearId;
  const assignmentBlocked=role==="teacher"&&canAssignClasses&&!!classId&&(!classReady||!activeClasses.some(item=>item.id===classId)||yearRead.kind!=="ready"||!availableYears.some(year=>year.id===yearId));
  const assignmentReading=yearRead.kind==="loading"||!!yearId&&(classRead.yearId!==yearId||classRead.kind==="loading");
  const assignmentError=(error:unknown)=>error instanceof ApiResponseError
    ?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];
  const [busy,setBusy]=useState(false),[problem,setProblem]=useState("");
  const [hydrated,setHydrated]=useState(false);
  const [problemField,setProblemField]=useState<ProvisionField>();
  const [discard,setDiscard]=useState<{commit:()=>void}>();
  const operationActive=useRef(false),dirtyRef=useRef(false),discardCommitted=useRef(false);
  const discardOpener=useRef<HTMLElement>(null),detachGuard=useRef<(()=>void)|undefined>(undefined);
  const discardLabel=locale==="ar"?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
  useEffect(()=>setHydrated(true),[]);
  function requestExit(commit:()=>void,origin:HTMLElement|null){
    if(operationActive.current)return;
    if(!dirtyRef.current){commit();return;}
    discardCommitted.current=false;
    discardOpener.current=origin;
    setDiscard(value=>value??{commit});
  }
  const requestCancel=(event:ReactMouseEvent<HTMLButtonElement>)=>requestExit(cancel,event.currentTarget);
  useEffect(()=>{
    const guarded=()=>dirtyRef.current||operationActive.current;
    const unload=(event:BeforeUnloadEvent)=>{if(guarded()){event.preventDefault();event.returnValue="";}};
    const link=(event:MouseEvent)=>{
      if(!guarded()||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const target=new URL(anchor.href);
      if(target.origin!==window.location.origin||target.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      const href=target.pathname+target.search+target.hash;
      requestExit(()=>{if(anchor.classList.contains("more-back-link"))router.replace(href);else router.push(href)},anchor);
    };
    const navigation=(window as Window&{navigation?:ProvisionNavigator}).navigation;
    const traverse=(raw:Event)=>{
      const event=raw as ProvisionNavigate;
      if(!guarded()||event.navigationType!=="traverse"||!event.cancelable||!event.destination?.sameDocument||!event.destination.key)return;
      const key=event.destination.key;
      event.preventDefault();
      requestExit(()=>{const t=navigation?.traverseTo(key);void t?.committed.catch(()=>undefined);void t?.finished.catch(()=>undefined)},document.activeElement instanceof HTMLElement?document.activeElement:null);
    };
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    navigation?.addEventListener("navigate",traverse);
    const clear=()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);navigation?.removeEventListener("navigate",traverse)};
    detachGuard.current=clear;
    return()=>{clear();detachGuard.current=undefined;};
  },[router]);

  const rejectField=(field:ProvisionField|undefined,text:string)=>{setProblemField(field);setProblem(text);};
  const fieldId=(name:ProvisionField)=>name==="password"?"staff-account-password":name==="confirmPassword"?"staff-confirm-password":`staff-provision-${name}`;
  function field(name:ProvisionField,description?:string){
    return {id:fieldId(name),"aria-invalid":problemField===name,"aria-describedby":
      [description,problemField===name?"staff-provision-field-error":undefined].filter(Boolean).join(" ")||undefined};
  }
  const fieldProblem=(name:ProvisionField)=>problem&&problemField===name?<span className={styles.error} id="staff-provision-field-error" role="alert">{problem}</span>:null;
  useLayoutEffect(()=>{
    if(!busy&&problem)document.getElementById(problemField?fieldId(problemField):"staff-provision-error")?.focus({preventScroll:true});
  },[busy,problem,problemField]);

  useEffect(()=>{
    if(role!=="teacher"||!canAssignClasses)return;
    const controller=new AbortController();
    requestApi("/school/years",yearList,{signal:controller.signal}).then(({data})=>{
      if(controller.signal.aborted)return;
      setYearRead({kind:"ready",data});
      const active=data.find(y=>y.state==="active")??data.find(y=>y.state!=="closed");
      if(active)setYearId(current=>current||active.id);
    }).catch(e=>{if(!controller.signal.aborted)setYearRead({kind:"error",message:assignmentError(e)});});
    return()=>controller.abort();
  },[role,canAssignClasses,locale,yearAttempt]);
  useEffect(()=>{
    if(!yearId||role!=="teacher"||!canAssignClasses)return;
    const controller=new AbortController();
    requestApi(`/school/classes?yearId=${encodeURIComponent(yearId)}&limit=100`,classList,{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setClassRead({kind:"ready",yearId,data});})
      .catch(e=>{if(!controller.signal.aborted)setClassRead({kind:"error",yearId,message:assignmentError(e)});});
    return()=>controller.abort();
  },[yearId,role,canAssignClasses,locale,classAttempt]);
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(!hydrated||operationActive.current)return;
    if(assignmentBlocked){rejectField(undefined,t.assignmentUnavailable);return;}
    if(role==="admin"&&!canCreateAdmin){setProblem(dictionary(locale)["error.forbidden"]);return;}
    const data=new FormData(event.currentTarget);
    if(data.get("password")!==data.get("confirmPassword")){rejectField("confirmPassword",dictionary(locale)["password.mismatch"]);return;}
    if(!newPasswordSchema.safeParse(data.get("password")).success){rejectField("password",dictionary(locale)["password.requirements"]);return;}
    const parsed=directStaffAccountInput.safeParse({
      role,displayName:data.get("displayName"),email:data.get("email"),password:data.get("password"),
      workPhone:data.get("workPhone")||null,correspondenceLocale:data.get("locale"),
      capabilities:role==="admin"?[...adminOperationalCapabilities]:[],
      ...(role==="teacher"&&canAssignClasses&&classId&&activeClasses.some(item=>item.id===classId)?{
        assignment:{classId,kind:"primary",subjectId:null},
      }:{}),
    });
    if(!parsed.success){
      const ids=parsed.error.issues.map(issue=>issue.path[0]);
      rejectField(provisionFields.find(name=>ids.includes(name)),dictionary(locale)["error.validation"]);return;
    }
    operationActive.current=true;setBusy(true);setProblem("");setProblemField(undefined);
    void command("/staff/provision","POST",parsed.data,directStaffAccountSchema).then(receipt=>{
      if(receipt.role!==role)throw new Error("Unconfirmed staff provisioning receipt");
      dirtyRef.current=false;
      saved({...receipt,displayName:parsed.data.displayName,classId:parsed.data.assignment?.classId,yearId:parsed.data.assignment?yearId:undefined});
    })
      .catch(error=>rejectField(error instanceof ApiResponseError&&error.code==="validation"?provisionFields.find(name=>name in (error.fields??{})):undefined,
        error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"]))
      .finally(()=>{operationActive.current=false;setBusy(false);});
  };
  return <section className={styles.card} aria-label={role==="teacher"?t.teacher:t.admin}>
    <div className={styles.cardHeader}><Heading id="staff-provision-title" tabIndex={-1} className={styles.provisionTitle}>{role==="teacher"?t.teacher:t.admin}</Heading></div>
    <form className={`${styles.stack} ${styles.provisionForm}`} method="post" onSubmit={submit} aria-busy={busy} onChange={()=>{dirtyRef.current=true;setProblem("");setProblemField(undefined);}}>
      <ActiveTask/>
      <fieldset disabled={!hydrated||busy} className={styles.provisionFields}>
      <label className={styles.field}>{t.name}<input {...field("displayName")} className={styles.input} name="displayName" maxLength={200} required/>{fieldProblem("displayName")}</label>
      <label className={styles.field}>{t.email}<input {...field("email")} className={styles.input} name="email" type="email" dir="ltr" required autoComplete="off"/>{fieldProblem("email")}</label>
      <div className={styles.field}><label htmlFor="staff-account-password">{t.password}</label><PasswordField locale={locale} className={styles.input} {...field("password","staff-password-requirements")} name="password" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} autoComplete="new-password" required/>{fieldProblem("password")}</div>
      <p id="staff-password-requirements" className={styles.muted}>{dictionary(locale)["password.requirements"]}</p>
      <div className={styles.field}><label htmlFor="staff-confirm-password">{locale==="ar"?"تأكيد كلمة المرور":"Passwort bestätigen"}</label><PasswordField locale={locale} className={styles.input} {...field("confirmPassword")} name="confirmPassword" minLength={newPasswordMinimum} maxLength={newPasswordMaximum} autoComplete="new-password" required/>{fieldProblem("confirmPassword")}</div>
      <p className={styles.muted}>{t.passwordHint}</p>
      <div className={styles.twoCols}>
        <label className={styles.field}>{t.phone}<input {...field("workPhone")} className={styles.input} name="workPhone" type="tel" dir="ltr" maxLength={48}/>{fieldProblem("workPhone")}</label>
        <label className={styles.field}>{t.language}<select {...field("locale")} className={styles.select} name="locale" defaultValue={locale}>
          <option value="ar">العربية</option><option value="de">Deutsch</option>
        </select>{fieldProblem("locale")}</label>
      </div>
      {role==="teacher"&&canAssignClasses&&<>
        <hr className={styles.rule}/>
        <h3 className={styles.cardTitle}>{t.assigning}</h3>
        <div className={styles.stack} aria-busy={assignmentReading}>
          <div className={styles.twoCols}>
            <label className={styles.field}>{t.year}<select className={styles.select} value={yearId}
              disabled={yearRead.kind!=="ready"||availableYears.length===0}
              onChange={e=>{const nextYear=e.target.value;if(nextYear===yearId)return;setYearId(nextYear);setClassId("");setClassRead({kind:"loading",yearId:nextYear});}}>
              <option value="">{t.select}</option>{availableYears.map(y=>
                <option key={y.id} value={y.id}>{y.startsOn} – {y.endsExclusive}</option>)}
            </select></label>
            <label className={styles.field}>{t.class}<select className={styles.select} value={classReady?classId:""}
              onChange={e=>setClassId(e.target.value)} disabled={!classReady||activeClasses.length===0}>
              <option value="">{t.noClass}</option>{activeClasses.map(c=><option key={c.id} value={c.id}>{c.code} · {locale==="ar"?c.nameAr:c.nameDe}</option>)}
            </select></label>
          </div>
          {yearRead.kind==="error"&&<div className={styles.stack}><p className={styles.error} role="alert">{yearRead.message}</p>
            <NativeButton onClick={()=>{setYearRead({kind:"loading"});retryYears(n=>n+1)}}>{dictionary(locale).retry}</NativeButton>
          </div>}
          {classRead.kind==="error"&&classRead.yearId===yearId&&<div className={styles.stack}><p className={styles.error} role="alert">{classRead.message}</p>
            <NativeButton onClick={()=>{setClassRead({kind:"loading",yearId});retryClasses(n=>n+1)}}>{dictionary(locale).retry}</NativeButton>
          </div>}
          {yearRead.kind==="ready"&&availableYears.length===0&&<p className={styles.muted} role="status">{t.emptyYears}</p>}
          {classReady&&activeClasses.length===0&&<p className={styles.muted} role="status">{t.emptyClasses}</p>}
        </div>
        {assignmentReading&&<p className={styles.muted} role="status">{dictionary(locale).loading}</p>}
        {!classId&&<p className={styles.muted}>{t.assignmentLater}</p>}
        {assignmentBlocked&&<div className={styles.stack}>
          <p className={styles.error} role="alert">{t.assignmentUnavailable}</p>
          <NativeButton onClick={()=>{setClassId("");setProblem("");}}>{t.withoutAssignment}</NativeButton>
        </div>}
      </>}
      {role==="admin"&&canCreateAdmin&&<fieldset className={styles.details}><legend>{t.permissions}</legend>
        <p className={styles.muted}>{locale==="ar"?"كل صلاحيات الإدارة التشغيلية متاحة تلقائيًا. يدير مدير المدرسة الرئيسي أدوار الإدارة.":"Alle operativen Admin-Berechtigungen werden automatisch vergeben. Die Admin-Rollenverwaltung bleibt dem Hauptadmin vorbehalten."}</p>
        <ul>{adminOperationalCapabilities.map(key=><li key={key}>{grants[key][locale==="ar"?0:1]}</li>)}</ul>
      </fieldset>}
      </fieldset>
      {problem&&!problemField&&<p className={styles.error} id="staff-provision-error" tabIndex={-1} role="alert">{problem}</p>}
      <NativeActionGroup className={styles.actions}>
        <NativeButton className={styles.primary} type="submit" variant="primary" disabled={!hydrated||assignmentBlocked} busy={busy} busyLabel={dictionary(locale).pending}>{t.save}</NativeButton>
        <NativeButton className={styles.secondary} disabled={!hydrated||busy} onClick={requestCancel}>{t.cancel}</NativeButton>
      </NativeActionGroup>
    </form>
    <NativeOverlay open={!!discard} trigger={discardOpener} restoreFallback shouldRestoreFocus={()=>!discardCommitted.current}
      onDismiss={()=>setDiscard(undefined)} className={styles.confirmation} aria-label={discardLabel}>
      <h2>{discardLabel}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscard(undefined)}>{t.cancel}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{
          if(!discard)return;
          discardCommitted.current=true;dirtyRef.current=false;detachGuard.current?.();
          setDiscard(undefined);discard.commit();
        }}>{locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </section>;
}
