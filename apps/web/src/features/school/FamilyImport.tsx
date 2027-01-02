"use client";

import { NativeActionGroup, NativeButton, NativeChoiceRow, NativeStepCaption } from "../../ui/NativeControls";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {useRouter} from "next/navigation";
import {AsyncSurface,type AsyncState} from "@/ui/AsyncSurface";
import {useAccountScope} from "@/ui/AccountScope";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeOverlay} from "@/ui/NativeOverlays";
import { z } from "zod";
import {
  guardianSchema, importColumns, importInspectionSchema, importPreviewSchema, importReceiptSchema,
  importVersionSchema, maxFamilyUploadBytes, studentSchema, type Locale,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";

const copy = {
  ar: {
    title:"استيراد الأسر", upload:"رفع الملف", template:"تنزيل قالب", instructions:"استبدل صفوف الأمثلة، واحفظ مفاتيح الأسر والطلاب وأولياء الأمور كنص. كل صف يربط طفلًا بولي أمر واحد.",
    file:"ملف CSV أو XLSX", worksheet:"ورقة العمل", delimiter:"فاصل CSV", noColumn:"غير مستخدم", mapping:"مطابقة الأعمدة",
    map:"معاينة البيانات", review:"مراجعة الصفوف", row:"صف", column:"عمود", decision:"القرار", save:"حفظ القرار",
    approve:"استخدم السجل الحالي", skip:"تخطّ الصف", restore:"اعتمد إعادة الربط", match_guardian:"اختر ولي أمر موجودًا",
    match_student:"اختر طالبًا موجودًا", payer:"مرشح للسداد", keep:"حسب الملف", yes:"نعم", no:"لا", find:"بحث",
    commit:"اعتماد الصفوف", receipt:"نتيجة الاستيراد", rows:"الصفوف المعتمدة", links:"الروابط المعتمدة الجديدة",
    eligible:"أولياء أمور مؤهلون للدعوة", sendNotice:"يمكن إرسال دعوات أولياء الأمور من هنا أو من ملفات الأسر.", next:"عرض صفوف إضافية",
    invalidFile:"راجع الملف واختر CSV أو XLSX صالحًا.", utf8:"احفظ CSV بترميز UTF-8.", workbookSize:"ملف Excel أكبر من الحدود المسموحة.",
    unsupportedWorkbook:"تركيب ملف Excel غير مدعوم.", worksheetError:"اختر ورقة عمل متاحة.", cellSize:"إحدى الخلايا أكبر من المسموح.",
    csvLayout:"راجع فاصل CSV والاقتباسات.", headers:"تأكد من وجود صف عناوين.", columnLimit:"الملف يتجاوز حد الأعمدة.", rowLimit:"الملف يتجاوز حد الصفوف.",
    familyKey:"مفتاح الأسرة (اختياري)",familyName:"اسم الأسرة (اختياري)",childKey:"مفتاح الطالب الخارجي", studentNumber:"رقم الطالب الداخلي (اختياري)", childName:"اسم الطالب", guardianKey:"مفتاح ولي الأمر",
    guardianName:"اسم ولي الأمر", email:"البريد الإلكتروني", communicationLocale:"لغة المراسلات", payerCandidate:"مرشح للسداد",
    studentOfficialNumber:"رقم الطالب الرسمي (اختياري)",studentGivenName:"الاسم الأول (اختياري)",studentFamilyName:"اسم العائلة (اختياري)",studentNationality:"الجنسية (اختياري)",studentGender:"النوع (اختياري)",studentHomeLanguage:"لغة المنزل (اختياري)",studentPickupNote:"ملاحظة الاستلام (لا تمنح صلاحية)",studentRawContactEmails:"بيانات البريد الأصلية (غير مؤكدة)",studentRawContactPhones:"بيانات الهاتف الأصلية (غير مؤكدة)",studentRawFatherName:"اسم الأب (غير مؤكد)",studentRawMotherName:"اسم الأم (غير مؤكد)",studentRawAddress:"العنوان (غير مؤكد)",
    new:"جديد", existing:"موجود", duplicate:"مكرر", conflict:"تعارض", revoked:"رابط ملغى", skipped:"متخطّى",
    invalid_value:"قيمة غير صالحة", identifier_needs_text:"احفظ المفتاح كنص للحفاظ على الأصفار", formula:"استبدل المعادلة بقيمة نصية",
    student_number_unknown:"رقم الطالب غير موجود", student_number_taken:"رقم الطالب مستخدم بالفعل أو محجوز", source_key_mismatch:"مفتاح المصدر مختلف", identity_fields_differ:"بيانات السجل مختلفة",
    conflicting_rows:"بيانات متعارضة بين الصفوف", link_revoked:"يتطلب إعادة اعتماد صريحة", guardian_email_collision:"البريد مرتبط بسجل آخر",
    decision_required:"اختر سجلًا صالحًا", inactive_student:"الطالب غير نشط", payer_conflict:"أكثر من مرشح للسداد", payer_missing:"لا يوجد مرشح للسداد",
  },
  de: {
    title:"Familien importieren", upload:"Datei hochladen", template:"Vorlage herunterladen",
    instructions:"Ersetzen Sie die Beispielzeilen. Speichern Sie Familien-, Schüler- und Sorgeberechtigten-Schlüssel als Text. Jede Zeile verknüpft ein Kind mit einer sorgeberechtigten Person.",
    file:"CSV- oder XLSX-Datei", worksheet:"Arbeitsblatt", delimiter:"CSV-Trennzeichen", noColumn:"Nicht verwendet", mapping:"Spalten zuordnen",
    map:"Vorschau anzeigen", review:"Zeilen prüfen", row:"Zeile", column:"Spalte", decision:"Entscheidung", save:"Entscheidung speichern",
    approve:"Bestehenden Eintrag übernehmen", skip:"Zeile überspringen", restore:"Verknüpfung erneut bestätigen", match_guardian:"Vorhandene Sorgeberechtigte auswählen",
    match_student:"Vorhandenen Schüler auswählen", payer:"Vorgeschlagener Zahler", keep:"Aus Datei", yes:"Ja", no:"Nein", find:"Suchen",
    commit:"Zeilen übernehmen", receipt:"Importergebnis", rows:"Übernommene Zeilen", links:"Neue bestätigte Verknüpfungen",
    eligible:"Einladungsberechtigte Sorgeberechtigte", sendNotice:"Elterneinladungen können hier oder im Familienprofil gesendet werden.", next:"Weitere Zeilen anzeigen",
    invalidFile:"Wählen Sie eine gültige CSV- oder XLSX-Datei.", utf8:"Speichern Sie die CSV-Datei als UTF-8.",
    workbookSize:"Die Excel-Datei überschreitet das Größenlimit.", unsupportedWorkbook:"Diese Excel-Struktur wird nicht unterstützt.",
    worksheetError:"Wählen Sie ein vorhandenes Arbeitsblatt.", cellSize:"Eine Zelle überschreitet die zulässige Größe.",
    csvLayout:"Prüfen Sie Trennzeichen und Anführungszeichen.", headers:"Prüfen Sie die Kopfzeile.",
    columnLimit:"Die Datei enthält zu viele Spalten.", rowLimit:"Die Datei enthält zu viele Zeilen.",
    familyKey:"Familienschlüssel (optional)",familyName:"Familienname (optional)",childKey:"Externer Schülerschlüssel", studentNumber:"Interne Schülernummer (optional)", childName:"Schülername", guardianKey:"Schlüssel der Sorgeberechtigten",
    guardianName:"Name der Sorgeberechtigten", email:"E-Mail-Adresse", communicationLocale:"Sprache für Mitteilungen", payerCandidate:"Vorgeschlagener Zahler",
    studentOfficialNumber:"Offizielle Schülernummer (optional)",studentGivenName:"Vorname (optional)",studentFamilyName:"Nachname (optional)",studentNationality:"Staatsangehörigkeit (optional)",studentGender:"Geschlecht (optional)",studentHomeLanguage:"Familiensprache (optional)",studentPickupNote:"Abholhinweis (keine Berechtigung)",studentRawContactEmails:"Originale E-Mail-Angaben (unbestätigt)",studentRawContactPhones:"Originale Telefonangaben (unbestätigt)",studentRawFatherName:"Name des Vaters (unbestätigt)",studentRawMotherName:"Name der Mutter (unbestätigt)",studentRawAddress:"Adresse (unbestätigt)",
    new:"Neu", existing:"Vorhanden", duplicate:"Duplikat", conflict:"Konflikt", revoked:"Widerrufen", skipped:"Übersprungen",
    invalid_value:"Ungültiger Wert", identifier_needs_text:"Schlüssel als Text speichern, damit führende Nullen erhalten bleiben",
    formula:"Formel durch einen Textwert ersetzen", student_number_unknown:"Schülernummer ist unbekannt", student_number_taken:"Schülernummer ist bereits vergeben oder reserviert", source_key_mismatch:"Quellschlüssel weicht ab",
    identity_fields_differ:"Bestehende Stammdaten weichen ab", conflicting_rows:"Widersprüchliche Zeilen", link_revoked:"Erneute Bestätigung erforderlich",
    guardian_email_collision:"Adresse gehört zu einem anderen Datensatz", decision_required:"Gültigen Eintrag auswählen",
    inactive_student:"Schüler inaktiv", payer_conflict:"Mehr als ein Zahlungsvorschlag", payer_missing:"Kein Zahlungsvorschlag",
  },
} as const;
const fields = Object.keys(importColumns.shape) as (keyof typeof importColumns.shape)[];
const optional = new Set(["studentNumber","payerCandidate","familyKey","familyName","studentOfficialNumber","studentGivenName","studentFamilyName","studentNationality","studentGender","studentHomeLanguage","studentPickupNote","studentRawContactEmails","studentRawContactPhones","studentRawFatherName","studentRawMotherName","studentRawAddress"]);
const lookup = z.union([studentSchema.array(), guardianSchema.array()]);
type Inspection = z.infer<typeof importInspectionSchema>;
type Preview = z.infer<typeof importPreviewSchema>;
type Review = Preview["rows"][number];
type Decision = "approve" | "skip" | "restore" | "match_guardian" | "match_student";
type Edit = { rowNo: number; decision: Decision; matchedId?: string; payerCandidate?: boolean };
const base = "/school/family-imports";
const readerErrors = {
  "imports.invalidFile":"invalidFile","imports.utf8":"utf8","imports.workbookSize":"workbookSize",
  "imports.unsupportedWorkbook":"unsupportedWorkbook","imports.worksheet":"worksheetError","imports.cellSize":"cellSize",
  "imports.csvLayout":"csvLayout","imports.headers":"headers","imports.columns":"columnLimit","imports.rows":"rowLimit",
} as const;

function encode(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16_384) binary += String.fromCharCode(...bytes.subarray(i, i + 16_384));
  return btoa(binary);
}

type JobVersion=z.infer<typeof importVersionSchema>;
type ImportColumnsDraft=Partial<Record<(typeof fields)[number],number>>;
type ImportOperation={controller:AbortController};
type ImportAction="upload"|"map"|"decide"|"commit";
type ImportNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
type ImportNavigate=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
const sameMapping=(left:ImportColumnsDraft,right:ImportColumnsDraft)=>fields.every(key=>left[key]===right[key]);

export function FamilyImport(props:{locale:Locale;job?:string}){
  const actor=useAccountScope();
  return <ScopedFamilyImport key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona])} {...props}/>;
}
function ScopedFamilyImport({locale,job}:{locale:Locale;job?:string}){
  const text=copy[locale],translated=dictionary(locale),command=useAdminCommand(),router=useRouter();
  const ar=locale==="ar",tr=(de:string,arabic:string)=>ar?arabic:de;
  const [file,setFile]=useState<File>(),[filePickerReady,setFilePickerReady]=useState(false);
  const [history,setHistory]=useState<JobVersion[]>([]),[historyAttempt,retryHistory]=useState(0);
  const [historyStatus,setHistoryStatus]=useState<"loading"|"ready"|"forbidden"|"offline"|"error">("loading");
  const [filter,setFilter]=useState("all"),[stage,setStage]=useState(1),[confirmed,setConfirmed]=useState(false);
  const [inspection,setInspection]=useState<Inspection>();
  const [mapping,setMapping]=useState<ImportColumnsDraft>({}),[mappingBaseline,setMappingBaseline]=useState<ImportColumnsDraft>({});
  const [preview,setPreview]=useState<Preview>(),[receipt,setReceipt]=useState<z.infer<typeof importReceiptSchema>>();
  const [limit,setLimit]=useState(40),[pending,setPending]=useState(!!job);
  const [pendingAction,setPendingAction]=useState<ImportAction>(),[pendingRow,setPendingRow]=useState<number>();
  const [reviewNeedsReload,setReviewNeedsReload]=useState(false),[rowEpoch,setRowEpoch]=useState(0),[dirtyRowCount,setDirtyRowCount]=useState(0);
  const dirtyRows=useRef(new Set<number>()),acceptedRevision=useRef<number|undefined>(undefined);
  const [error,setError]=useState(""),[errorField,setErrorField]=useState<"file"|keyof ImportColumnsDraft>(),[errorRow,setErrorRow]=useState<number>();
  const [currentJob,setCurrentJob]=useState<string>(),[jobDenied,setJobDenied]=useState(false),[resumeNeeded,setResumeNeeded]=useState(false);
  const [discard,setDiscard]=useState<{commit:()=>void}>();
  const activeJob=useRef<string|undefined>(undefined),loadedJob=useRef<string|undefined>(undefined),flight=useRef<ImportOperation|null>(null);
  const mounted=useRef(false),fileInput=useRef<HTMLInputElement>(null),stageHeading=useRef<HTMLHeadingElement>(null);
  const discardOpener=useRef<HTMLElement>(null),discardApplied=useRef(false);
  const approvedTraversal=useRef<string|null>(null);
  const presentationLocale=useRef(locale);presentationLocale.current=locale;
  const draft=useRef(false);
  draft.current=stage===1&&!!file||stage===2&&!sameMapping(mapping,mappingBaseline)||stage===3&&(confirmed||dirtyRows.current.size>0);
  const stageObserved=useRef(1),lastRouteJob=useRef(job);
  const discardLabel=tr("Nicht gespeicherte Änderungen verwerfen?","تجاهل التغييرات غير المحفوظة؟");
  useEffect(()=>{
    mounted.current=true;setFilePickerReady(true);
    return()=>{mounted.current=false;flight.current?.controller.abort();flight.current=null;};
  },[]);
  useLayoutEffect(()=>{
    if(stageObserved.current===stage)return;
    stageObserved.current=stage;
    document.querySelector(".school-content")?.scrollTo(0,0);window.scrollTo(0,0);
    stageHeading.current?.focus({preventScroll:true});
  },[stage]);
  useLayoutEffect(()=>{
    if(!pending&&error){
      const target=errorField==="file"?fileInput.current:errorField?document.getElementById(`import-column-${errorField}`):undefined;
      (target??document.getElementById("family-import-error"))?.focus();
    }
  },[error,errorField,pending]);

  function requestExit(origin:HTMLElement|null,commit:()=>void){
    if(flight.current)return;
    if(!draft.current){commit();return;}
    discardApplied.current=false;discardOpener.current=origin;setDiscard(value=>value??{commit});
  }
  useEffect(()=>{
    const guarded=()=>draft.current||!!flight.current;
    const unload=(event:BeforeUnloadEvent)=>{if(guarded()){event.preventDefault();event.returnValue="";}};
    const link=(event:MouseEvent)=>{
      if(!guarded()||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const url=new URL(anchor.href);
      if(url.origin!==window.location.origin||url.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      requestExit(anchor,()=>router.push(url.pathname+url.search+url.hash));
    };
    const nav=(window as Window&{navigation?:ImportNavigation}).navigation;
    const traverse=(raw:Event)=>{
      const event=raw as ImportNavigate;
      if(event.navigationType!=="traverse"||!event.destination?.sameDocument||!event.destination.key)return;
      const key=event.destination.key;
      // The form can render its still-staged file while the confirmed browser
      // traversal is queued. Honor that exact destination once, not other exits.
      if(approvedTraversal.current===key){approvedTraversal.current=null;return;}
      if(!guarded()||!event.cancelable)return;
      event.preventDefault();
      requestExit(document.activeElement instanceof HTMLElement?document.activeElement:null,()=>{
        if(!nav)return;
        approvedTraversal.current=key;
        const clearApproval=()=>{if(approvedTraversal.current===key)approvedTraversal.current=null;};
        try{
          const move=nav.traverseTo(key);
          void Promise.all([move.committed,move.finished]).then(clearApproval,clearApproval);
        }catch{clearApproval();}
      });
    };
    window.addEventListener("beforeunload",unload);document.addEventListener("click",link,true);nav?.addEventListener("navigate",traverse);
    const clear=()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);nav?.removeEventListener("navigate",traverse);};
    return clear;
  },[router]);

  useEffect(()=>{
    const controller=new AbortController();
    setHistoryStatus("loading");
    void requestApi(base,importVersionSchema.array(),{signal:controller.signal}).then(({data})=>{
      if(controller.signal.aborted)return;
      setHistory(data);setHistoryStatus("ready");
    }).catch(error=>{
      if(controller.signal.aborted)return;
      setHistory([]);
      if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))setHistoryStatus("forbidden");
      else setHistoryStatus(navigator.onLine?"error":"offline");
    });
    return()=>controller.abort();
  },[historyAttempt]);
  const historyState:AsyncState|undefined=historyStatus==="loading"?{kind:"initialLoading",shape:"directory"}
    :historyStatus==="forbidden"?{kind:"forbidden"}
    :historyStatus==="error"||historyStatus==="offline"?{kind:historyStatus,retry:()=>retryHistory(n=>n+1)}
    :history.length===0?{kind:"empty"}:undefined;

  function owns(operation:ImportOperation){return mounted.current&&flight.current===operation&&!operation.controller.signal.aborted;}
  function rememberJob(id?:string,writeUrl=true){
    activeJob.current=id;setCurrentJob(id);
    if(writeUrl){
      const url=new URL(window.location.href);
      if(id)url.searchParams.set("job",id);else url.searchParams.delete("job");
      window.history.replaceState(window.history.state,"",url);
    }
  }
  function clearReviewDrafts(){
    dirtyRows.current.clear();setDirtyRowCount(0);setRowEpoch(value=>value+1);acceptedRevision.current=undefined;setConfirmed(false);
  }
  function markRowDirty(rowNo:number,dirty:boolean){
    if(dirty){dirtyRows.current.add(rowNo);draft.current=true;acceptedRevision.current=undefined;setConfirmed(false);}
    else dirtyRows.current.delete(rowNo);
    setDirtyRowCount(dirtyRows.current.size);
  }
  function resetStage(){
    setStage(1);setFile(undefined);setInspection(undefined);setPreview(undefined);setReceipt(undefined);clearReviewDrafts();setReviewNeedsReload(false);
    loadedJob.current=undefined;setMapping({});setMappingBaseline({});setError("");setErrorField(undefined);setJobDenied(false);setResumeNeeded(false);setFilter("all");setLimit(40);
    if(fileInput.current)fileInput.current.value="";
  }
  async function run(action:(operation:ImportOperation)=>Promise<unknown>,visualAction?:ImportAction,rowNo?:number){
    if(flight.current)return;
    const operation={controller:new AbortController()};
    flight.current=operation;setError("");setErrorField(undefined);setErrorRow(undefined);setPendingAction(visualAction);setPendingRow(rowNo);setPending(true);
    try { await action(operation); }
    catch (failure) {
      if(!owns(operation))return;
      if(visualAction==="decide")setErrorRow(rowNo);
      const lang=presentationLocale.current;
      if(failure instanceof ApiResponseError){
        if([401,403].includes(failure.status)){resetStage();rememberJob();setJobDenied(true);}
        else if((visualAction==="commit"||visualAction==="decide")&&(failure.code==="stale_revision"||failure.status===404||failure.fields?.officialNumber==="error.student_number_taken")){
          setReviewNeedsReload(true);acceptedRevision.current=undefined;setConfirmed(false);
        }
        const reason=(failure.fields?.file??failure.fields?.fileName) as keyof typeof readerErrors;
        setError(failure.fields?.officialNumber==="error.student_number_taken"?copy[lang].student_number_taken:readerErrors[reason]?copy[lang][readerErrors[reason]]:localizedError(lang,failure.messageKey));
        if(readerErrors[reason]&&visualAction==="upload"&&!activeJob.current)setErrorField("file");
      }else setError(dictionary(lang)["error.unavailable"]);
    }finally{
      if(owns(operation)){flight.current=null;setPending(false);setPendingAction(undefined);setPendingRow(undefined);}
    }
  }
  async function inspect(id:string,option:{worksheet?:string;delimiter?:string}|undefined,operation:ImportOperation){
    const query=new URLSearchParams(option);
    const {data}=await requestApi(`${base}/${id}${query.size?`?${query}`:""}`,importInspectionSchema,{signal:operation.controller.signal});
    if(!owns(operation))return;
    if(activeJob.current!==id||data.id!==id)throw new Error("Import scope changed");
    const auto:ImportColumnsDraft={};
    for(const key of fields){
      const matches=data.columns.filter(({label})=>label.toLowerCase()===key.toLowerCase());
      if(matches.length===1)auto[key]=matches[0].index;
    }
    const next=data.savedColumnMap??auto;
    setInspection(data);setMapping(next);setMappingBaseline(next);setPreview(undefined);
    return data;
  }
  async function resume(id:string,operation:ImportOperation){
    const signal=operation.controller.signal;
    const {data:status}=await requestApi(`${base}/${id}/status`,importVersionSchema,{signal});
    if(!owns(operation))return;
    if(activeJob.current!==id||status.id!==id)throw new Error("Import scope changed");
    if(status.state==="committed"){
      const {data}=await requestApi(`${base}/${id}/receipt`,importReceiptSchema,{signal});
      if(!owns(operation))return;
      if(activeJob.current!==id||data.id!==id)throw new Error("Import scope changed");
      setReceipt(data);setStage(4);loadedJob.current=id;setResumeNeeded(false);return;
    }
    const info=await inspect(id,undefined,operation);
    if(!info||!owns(operation))return;
    setStage(2);
    if(info.state==="review"){
      const {data}=await requestApi(`${base}/${id}/preview`,importPreviewSchema,{signal});
      if(!owns(operation))return;
      if(activeJob.current!==id||data.id!==id)throw new Error("Import scope changed");
      setPreview(data);setStage(3);
    }
    loadedJob.current=id;setResumeNeeded(false);
  }
  async function restoreJob(id:string,operation:ImportOperation,writeUrl=true){
    resetStage();rememberJob(id,writeUrl);
    try{await resume(id,operation);}
    catch(error){if(owns(operation))setResumeNeeded(true);throw error;}
  }
  function resumeCurrent(id:string){
    void run(operation=>restoreJob(id,operation));
  }
  useEffect(()=>{
    const previous=lastRouteJob.current;
    lastRouteJob.current=job;
    if(!job){
      if(previous&&activeJob.current&&!flight.current){resetStage();rememberJob(undefined,false);}
      return;
    }
    if(loadedJob.current===job||flight.current)return;
    void run(operation=>restoreJob(job,operation,false));
  },[job]);

  const upload = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const selected = fileInput.current?.files?.[0] ?? file;
    if(flight.current)return;
    if(!selected||!selected.size||selected.size>maxFamilyUploadBytes||!(/\.(csv|xlsx)$/i.test(selected.name))){
      setErrorField("file");setError(text.invalidFile);return;
    }
    void run(async operation=>{
      const mime=/\.csv$/i.test(selected.name)?"text/csv":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      const bytes=new Uint8Array(await selected.arrayBuffer());
      if(!owns(operation))return;
      const result=await command(base,"POST",{fileName:selected.name,mime,bytesBase64: encode(bytes)},importVersionSchema);
      if(!owns(operation))return;
      setReceipt(undefined);setFile(undefined);
      if(fileInput.current)fileInput.current.value="";
      rememberJob(result.id);
      try{
        if(await inspect(result.id,undefined,operation)){loadedJob.current=result.id;setStage(2);setResumeNeeded(false);}
      }catch(error){if(owns(operation))setResumeNeeded(true);throw error;}
    },"upload");
  };

  const map = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(!inspection||activeJob.current!==inspection.id||flight.current)return;
    const cols = importColumns.safeParse(mapping);
    if(!cols.success){
      const candidate=cols.error.issues[0]?.path[0];
      setErrorField(typeof candidate==="string"&&fields.includes(candidate as keyof ImportColumnsDraft)?candidate as keyof ImportColumnsDraft:undefined);
      setError(translated["error.validation"]);return;
    }
    void run(async operation => {
      const next = await command(`${base}/${inspection.id}/mapping`, "PUT", {
        columnMap: cols.data, revision: inspection.revision,
        ...(inspection.worksheet && { worksheet: inspection.worksheet }),
        ...(inspection.delimiter && { delimiter: inspection.delimiter }),
      }, importPreviewSchema);
      if(!owns(operation)||activeJob.current!==inspection.id||next.id!==inspection.id)return;
      setPreview(next);setMappingBaseline(mapping);clearReviewDrafts();setReviewNeedsReload(false);
      setInspection({ ...inspection, revision: next.revision });
      setLimit(40);setStage(3);
    },"map");
  };

  const decide=(edit:Edit,rowSaved:()=>void)=>{
    if(!preview||!inspection||reviewNeedsReload||activeJob.current!==preview.id||flight.current)return;
    void run(async operation => {
      const next = await command(`${base}/${preview.id}/decisions`, "PATCH",
        { revision: preview.revision, rows: [edit] }, importPreviewSchema);
      if(!owns(operation)||activeJob.current!==preview.id||next.id!==preview.id)return;
      setPreview(next);acceptedRevision.current=undefined;setConfirmed(false);
      setInspection({ ...inspection, revision: next.revision });
      rowSaved();
    },"decide",edit.rowNo);
  };

  const rows=preview?.rows.filter(row=>filter==="all"||row.disposition===filter||dirtyRows.current.has(row.rowNo))??[];
  const commitAvailable=!!preview&&confirmed&&acceptedRevision.current===preview.revision&&!dirtyRowCount
    &&!dirtyRows.current.size&&!reviewNeedsReload&&!preview.counts.conflict&&!preview.counts.revoked&&preview.counts.new+preview.counts.existing>0;
  function commitReviewed(){
    if(!commitAvailable||!preview||flight.current)return;
    if(activeJob.current!==preview.id||acceptedRevision.current!==preview.revision||dirtyRows.current.size)return;
    void run(async operation=>{
      const result=await command(`${base}/${preview.id}/commit`,"POST",{reviewedRevision: preview.revision},importReceiptSchema);
      if(!owns(operation)||activeJob.current!==preview.id||result.id!==preview.id)return;
      setReceipt(result);setConfirmed(false);setStage(4);
      clearReviewDrafts();
    },"commit");
  }
  return <div className="family-workspace family-import">
    <ActiveTask/>
    <Link className="plain-button family-back" href={`/${locale}/school/students`} aria-disabled={pending||undefined} tabIndex={pending?-1:undefined}
      onClick={event=>{if(pending||flight.current)event.preventDefault();}}>{tr("Zurück","عودة")}</Link>
    <h1 ref={stage===1?stageHeading:undefined} tabIndex={-1}>{text.title}</h1>
    <NativeStepCaption label={tr("Schritt","الخطوة")} current={stage} total={4}
      title={[tr("Datei auswählen","اختيار الملف"),text.mapping,text.review,text.receipt][stage-1]??""}/>
    {stage===1&&<section className="auth-card" aria-busy={pending}>
      {jobDenied?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<>
        {historyState&&<AsyncSurface locale={locale} state={historyState.kind==="empty"?{kind:"empty",message:tr("Keine früheren Importe","لا توجد عمليات استيراد سابقة.")}:historyState}/>}
        {historyStatus==="ready"&&history.length>0&&<details className="family-import-history">
          <summary>{tr("Frühere Importe","الاستيرادات السابقة")}</summary>
          {history.map(item=><NativeButton key={item.id} disabled={pending}
            onClick={event=>requestExit(event.currentTarget,()=>resumeCurrent(item.id))}>
            <bdi>{item.fileName}</bdi> · {item.state==="committed"?text.receipt:tr("Fortsetzen","استكمال")}
          </NativeButton>)}
        </details>}
        <p>{text.instructions}</p>
        <div className="header-actions">
          <a className="plain-button" href="/templates/family-import-groups.csv" download>CSV · {ar?"قالب":"Vorlage"}</a>
          <a className="plain-button" href="/templates/family-import.xlsx" download>XLSX · {ar?"قالب":"Vorlage"}</a>
        </div>
        <form className="auth-form" method="post" onSubmit={upload}>
          <p id="family-import-file-hint">{text.file} · {tr("max. 2,5 MB","بحد أقصى ٢٫٥ ميجابايت")}</p>
          <label className="plain-button family-file-picker">
            <span className="family-file-name" aria-live="polite"><bdi>{file?.name??tr("Datei auswählen","اختيار الملف")}</bdi></span>
            <input ref={fileInput} type="file" aria-label={tr("Datei auswählen","اختيار الملف")} disabled={pending||!filePickerReady}
              aria-invalid={errorField==="file"||undefined} aria-describedby={errorField==="file"?"family-import-file-hint family-import-error":"family-import-file-hint"}
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={event=>{setFile(event.currentTarget.files?.[0]);setError("");setErrorField(undefined);}}/>
          </label>
          {error&&errorField==="file"&&<p className="notice" id="family-import-error" role="alert">{error}</p>}
          <NativeButton type="submit" variant="primary" disabled={pending||!file||!filePickerReady} busy={pending&&pendingAction==="upload"} busyLabel={translated.pending}>{text.upload}</NativeButton>
        </form>
      </>}
    </section>}
    {stage===2&&inspection&&!receipt&&<section className="auth-card" aria-busy={pending}>
      <h2 ref={stageHeading} tabIndex={-1}>{text.mapping}</h2>
      <p><bdi>{inspection.fileName}</bdi></p>
      {!!inspection.sampleRows?.length&&<details>
        <summary>{tr("Erste fünf Datenzeilen","أول خمسة صفوف من البيانات")}</summary>
        <ul className="group-list">{inspection.sampleRows.map(sample=><li key={sample.rowNo} className="family-hint">
          <strong>{text.row} {sample.rowNo}</strong>
          <ul>{sample.cells.map(cell=><li key={cell.index}><bdi>{cell.index} · {inspection.columns.find(column=>column.index===cell.index)?.label??text.column}</bdi>: <bdi>{cell.kind==="formula"?text.formula:(cell.value??"")+(cell.truncated?"…":"")}</bdi></li>)}</ul>
        </li>)}</ul>
      </details>}
      <p className="family-hint">{tr("Verwenden Sie einen eindeutigen externen Schülerschlüssel als Text. Ein gemeinsamer Vertrag für Geschwister gehört nicht in denselben Schülerschlüssel. Die optionale interne Schülernummer muss bereits in der Schule existieren, z. B. MA-000001. Lassen Sie dieses Feld unzugeordnet, wenn keine interne Nummer vorliegt.","استخدم مفتاحًا خارجيًا نصيًا فريدًا لكل طالب. لا تستخدم نفس مفتاح العقد لطالبين من الإخوة. رقم الطالب الداخلي اختياري ويجب أن يكون موجودًا في النظام مثل MA-000001. اترك هذا الحقل دون ربط إن لم يتوفر رقم داخلي.")}</p>
      <form className="auth-form" onSubmit={map}>
        <fieldset disabled={pending} className="family-import-fieldset">
          {inspection.worksheets.length>0&&<label>{text.worksheet}
            <select value={inspection.worksheet??""} onChange={event=>{
              const source=event.currentTarget,worksheet=source.value;
              requestExit(source,()=>void run(operation=>inspect(inspection.id,{worksheet},operation)));
            }}>
              {inspection.worksheets.map(sheet=><option key={sheet} value={sheet}>{sheet}</option>)}
            </select>
          </label>}
          {inspection.delimiter&&<label>{text.delimiter}
            <select value={inspection.delimiter} onChange={event=>{
              const source=event.currentTarget,delimiter=source.value;
              requestExit(source,()=>void run(operation=>inspect(inspection.id,{delimiter},operation)));
            }}>
              {[",",";","\t"].map(delimiter=><option key={delimiter} value={delimiter}>{delimiter==="\t"?"TAB":delimiter}</option>)}
            </select>
          </label>}
          {fields.map(column=><label key={column}>{text[column]}
            <select id={`import-column-${column}`} required={!optional.has(column)} value={mapping[column]??""}
              aria-invalid={errorField===column||undefined} aria-describedby={errorField===column?"family-import-error":undefined}
              onChange={event=>{
                const next=event.target.value;
                setMapping(current=>({...current,[column]:next?Number(next):undefined}));
                setPreview(undefined);setError("");setErrorField(undefined);
              }}>
              <option value="">{text.noColumn}</option>
              {inspection.columns.map(({index,label})=><option key={index} value={index}>{index} · {label}</option>)}
            </select>
            {error&&errorField===column&&<span className="notice" id="family-import-error" role="alert">{error}</span>}
          </label>)}
        </fieldset>
        {inspection.columns.filter(column=>!Object.values(mapping).includes(column.index)).length>0&&<p role="status" className="family-hint">
          {tr("Nicht zugeordnete Spalten werden nicht importiert:","لن تُستورد الأعمدة غير المرتبطة:")}{" "}
          {inspection.columns.filter(column=>!Object.values(mapping).includes(column.index)).map((column,index)=><span key={column.index}>{index>0?" · ":""}<bdi>{column.index} · {column.label}</bdi></span>)}
        </p>}
        <NativeButton type="submit" variant="primary" disabled={pending} busy={pending&&pendingAction==="map"} busyLabel={translated.pending}>{text.map}</NativeButton>
      </form>
    </section>}
    {stage===3&&preview&&!receipt&&<section className="auth-card" aria-busy={pending}>
      <h2 ref={stageHeading} tabIndex={-1}>{text.review}</h2>
      <dl className="family-import-counts">{Object.entries(preview.counts).map(([key,value])=><div key={key}><dt>{text[key as keyof typeof preview.counts]}</dt><dd>{value}</dd></div>)}</dl>
      {!!preview.rows.some(row=>row.reason)&&<NativeButton disabled={pending} onClick={()=>{
        // Export only row number and fixed problem codes, never raw personal data or formulas.
        const csv=["Row,Reason,Field",...preview.rows.flatMap(row=>(row.diagnostics?.length?row.diagnostics:row.reason?[{reason:row.reason,column:row.column}]:[]).map(issue=>[row.rowNo,issue.reason,Object.keys(importColumns.shape).includes(issue.column??"")?issue.column:""].join(",")))].join("\r\n");
        const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const anchor=document.createElement("a");anchor.href=url;anchor.download="import-diagnostics.csv";anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      }}>{tr("Fehlerbericht herunterladen","تنزيل تقرير الأخطاء")}</NativeButton>}
      <label>{tr("Status filtern","تصفية الحالة")}<select value={filter} disabled={pending} onChange={event=>{
        const trigger=event.currentTarget,next=trigger.value;
        requestExit(trigger,()=>{clearReviewDrafts();setFilter(next);setLimit(40);});
      }}><option value="all">{tr("Alle","الكل")}</option>{Object.keys(preview.counts).map(key=><option key={key} value={key}>{text[key as keyof typeof preview.counts]}</option>)}</select></label>
      {rows.length===0&&<AsyncSurface locale={locale} state={{kind:"empty",filtered:filter!=="all"}}/>}
      <ol className="group-list">
        {rows.slice(0,limit).map(row=><ImportRow key={`${preview.id}:${rowEpoch}:${row.rowNo}`} locale={locale} jobId={preview.id} row={row}
          busy={pending||reviewNeedsReload} rowPending={pending&&pendingAction==="decide"&&pendingRow===row.rowNo}
          commandError={errorRow===row.rowNo?error:undefined}
          onDirty={dirty=>markRowDirty(row.rowNo,dirty)} save={decide}/>)}
      </ol>
      {rows.length>limit&&<NativeButton disabled={pending} onClick={()=>setLimit(value=>value+40)}>{text.next}</NativeButton>}
      {dirtyRowCount>0&&<p role="status" className="notice">{tr("Speichern Sie die offenen Zeilenentscheidungen vor der Freigabe.","احفظ قرارات الصفوف المفتوحة قبل الاعتماد.")}</p>}
      {reviewNeedsReload&&<NativeActionGroup><NativeButton disabled={pending} onClick={event=>
        requestExit(event.currentTarget,()=>resumeCurrent(preview.id))}>{tr("Vorschau neu laden","إعادة تحميل المعاينة")}</NativeButton></NativeActionGroup>}
      <NativeChoiceRow className="family-import-confirm" checked={confirmed} disabled={pending||reviewNeedsReload||dirtyRowCount>0}
        onChange={event=>{acceptedRevision.current=event.target.checked?preview.revision:undefined;setConfirmed(event.target.checked);}}>{tr("Ich habe die Verknüpfungen geprüft.","راجعت روابط الطلاب وأولياء الأمور.")}</NativeChoiceRow>
      <NativeActionGroup className="family-import-review-actions">
        <NativeButton disabled={pending} onClick={event=>requestExit(event.currentTarget,()=>{
          clearReviewDrafts();setStage(2);
        })}>{tr("Zuordnung bearbeiten","تعديل الأعمدة")}</NativeButton>
        <NativeButton type="button" variant="primary" busy={pending&&pendingAction==="commit"} busyLabel={translated.pending}
          disabled={!commitAvailable||pending} onClick={commitReviewed}>{text.commit}</NativeButton>
      </NativeActionGroup>
    </section>}
    {stage===4&&receipt && <section className="auth-card">
      <h2 ref={stageHeading} tabIndex={-1}>{text.receipt}</h2>
      <dl className="family-import-receipt"><div><dt>{text.rows}</dt><dd>{receipt.rowsCommitted}</dd></div>
        <div><dt>{text.links}</dt><dd>{receipt.linksCreated}</dd></div>
        <div><dt>{text.eligible}</dt><dd>{receipt.eligibleGuardians}</dd></div></dl>
      <p>{text.sendNotice}</p>
      {receipt.eligibleGuardians > 0 && <Link className="plain-button" href={`/${locale}/school/students?batchId=${receipt.id}`}>{text.eligible}</Link>}
    </section>}
    {resumeNeeded&&currentJob&&!jobDenied&&<NativeActionGroup><NativeButton disabled={pending}
      onClick={event=>requestExit(event.currentTarget,()=>resumeCurrent(currentJob))}>{tr("Diesen Import fortsetzen","استكمال هذا الاستيراد")}</NativeButton></NativeActionGroup>}
    {(stage>1||currentJob)&&<NativeButton disabled={pending} onClick={event=>requestExit(event.currentTarget,()=>{
      rememberJob();resetStage();retryHistory(n=>n+1);
    })}>{tr("Neuer Import","استيراد جديد")}</NativeButton>}
    <div role={pendingAction?undefined:"status"} aria-hidden={!!pendingAction||undefined} className="family-import-pending">{pending&&<>
      <progress aria-hidden="true"/><span>{translated.pending}</span>
    </>}</div>
    {error&&!errorField&&!(stage===3&&rows.slice(0,limit).some(row=>row.rowNo===errorRow))&&<p id="family-import-error" role="alert" tabIndex={-1} className="notice">{error}</p>}
    <NativeOverlay open={!!discard} trigger={discardOpener} restoreFallback shouldRestoreFocus={()=>!discardApplied.current}
      onDismiss={()=>setDiscard(undefined)} className="family-import-discard" aria-label={discardLabel}>
      <h2>{discardLabel}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscard(undefined)}>{tr("Weiter bearbeiten","متابعة التعديل")}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{if(!discard)return;discardApplied.current=true;draft.current=false;setDiscard(undefined);discard.commit();}}>
          {tr("Änderungen verwerfen","تجاهل التغييرات")}
        </NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </div>;
}

function ImportRow({locale,jobId,row,busy,rowPending,commandError,onDirty,save}:{
  locale:Locale;jobId:string;row:Review;busy:boolean;rowPending:boolean;commandError?:string;
  onDirty:(dirty:boolean)=>void;save:(edit:Edit,rowSaved:()=>void)=>void;
}){
  const text=copy[locale],translated=dictionary(locale);
  const known:Decision[]=["approve","skip",...(row.disposition==="revoked"?["restore" as const]:[]),
    ...(row.display?["match_guardian" as const,"match_student" as const]:[])];
  const recorded=row.decision&&known.includes(row.decision)?row.decision:"approve";
  const [choice,setChoice]=useState<Decision>(recorded),[baseline,setBaseline]=useState<Decision>(recorded);
  const [criteria,setCriteria]=useState(""),[matchedId,setMatchedId]=useState(""),[payer,setPayer]=useState("");
  const [rowReceipt,setRowReceipt]=useState(false),[changed,setChanged]=useState(false);
  const [matchState,setMatchState]=useState<{key:string;state:AsyncState;items?:z.infer<typeof lookup>}>();
  const lookupRef=useRef<AbortController|null>(null),matchSelect=useRef<HTMLSelectElement>(null),needsMatchFocus=useRef(false);
  const rowFocusScope=useRef<HTMLFieldSetElement>(null);
  const dirtyRef=useRef(false);
  const key=JSON.stringify([jobId,row.rowNo,choice,criteria.trim()]);
  const expectsMatch=choice==="match_guardian"||choice==="match_student";
  const visibleMatch=matchState?.key===key?matchState:undefined;
  const confirmedMatches=visibleMatch?.items??[];
  const looking=visibleMatch?.state.kind==="initialLoading";
  const validMatch=!expectsMatch||confirmedMatches.some(item=>item.id===matchedId);
  useEffect(()=>()=>lookupRef.current?.abort(),[]);
  useLayoutEffect(()=>{
    if(!dirtyRef.current){setChoice(recorded);setBaseline(recorded);}
  },[recorded]);
  useLayoutEffect(()=>{
    if(needsMatchFocus.current&&visibleMatch?.state.kind==="ready"){
      needsMatchFocus.current=false;if(rowFocusScope.current?.contains(document.activeElement))matchSelect.current?.focus({preventScroll:true});
    }
  },[visibleMatch]);

  function markDraft(nextChoice:Decision,nextPayer:string,nextTarget:string){
    const dirty=nextChoice!==baseline||nextPayer!==""||nextTarget!=="";
    dirtyRef.current=dirty;setChanged(dirty);onDirty(dirty);setRowReceipt(false);
  }
  function clearMatches(){
    lookupRef.current?.abort();lookupRef.current=null;needsMatchFocus.current=false;setMatchState(undefined);setMatchedId("");
  }
  function find(){
    if(busy||!expectsMatch||lookupRef.current)return;
    const controller=new AbortController();
    lookupRef.current=controller;setMatchedId("");markDraft(choice,payer,"");
    setMatchState({key,state:{kind:"initialLoading",shape:"directory"}});
    void requestApi(`/school/${choice==="match_guardian"?"guardians":"students"}?query=${encodeURIComponent(criteria.trim())}`,lookup,{signal:controller.signal})
      .then(({data})=>{
        if(controller.signal.aborted||lookupRef.current!==controller)return;
        if(!data.length){setMatchState({key,state:{kind:"empty",filtered:!!criteria.trim()}});return;}
        needsMatchFocus.current=true;
        setMatchState({key,state:{kind:"ready",content:null},items:data});
      }).catch(failure=>{
        if(controller.signal.aborted||lookupRef.current!==controller)return;
        setMatchState({key,state:failure instanceof ApiResponseError&&[401,403,404].includes(failure.status)
          ?{kind:"forbidden"}:{kind:navigator.onLine?"error":"offline",retry:find}});
      }).finally(()=>{if(lookupRef.current===controller)lookupRef.current=null;});
  }
  function saveCurrent(){
    if(busy||looking||!validMatch||!known.includes(choice))return;
    if(expectsMatch&&!confirmedMatches.some(item=>item.id===matchedId))return;
    save({rowNo:row.rowNo,decision:choice,...(expectsMatch&&{matchedId}),...(payer!==""&&{payerCandidate:payer==="yes"})},()=>{
      clearMatches();setCriteria("");setPayer("");setBaseline(choice);dirtyRef.current=false;setChanged(false);onDirty(false);setRowReceipt(true);
    });
  }

  return <li className="import-row">
    <p>{text.row} {row.rowNo} · {text[row.disposition]}</p>
    {row.display&&<p>{row.display.studentOfficialNumber&&<><bdi>{row.display.studentOfficialNumber}</bdi> · </>}{row.display.familyName&&<><bdi>{row.display.familyName}</bdi> · </>}<bdi>{row.display.childName}</bdi> · <bdi>{row.display.guardianName}</bdi></p>}
    {row.diagnostics?.length?<ul>{row.diagnostics.map((issue,index)=><li key={index}>{text[issue.reason]}{issue.column&&<> · {text.column} <bdi>{text[issue.column as keyof typeof importColumns.shape]??issue.column}</bdi></>}</li>)}</ul>:row.reason&&<p>{text[row.reason]}{row.column&&<> · {text.column} <bdi>{text[row.column as keyof typeof importColumns.shape]??row.column}</bdi></>}</p>}
    <details>
      <summary>{text.decision}{row.decision&&<> · {text[row.decision]}</>}{changed&&<> · {locale==="ar"?"تعديل غير محفوظ":"Ungespeicherte Änderung"}</>}</summary>
      <fieldset disabled={busy} ref={rowFocusScope} className="family-import-fieldset">
        <label>{text.decision}<select value={choice} onChange={event=>{
          const next=event.target.value as Decision;
          if(!known.includes(next))return;
          clearMatches();setChoice(next);markDraft(next,payer,"");
        }}>
          {known.map(decision=><option key={decision} value={decision}>{text[decision]}</option>)}
        </select></label>
        {expectsMatch&&<>
          <label>{text.find}<input dir="auto" maxLength={120} value={criteria} onChange={event=>{
            clearMatches();setCriteria(event.target.value);markDraft(choice,payer,"");
          }}/></label>
          <NativeActionGroup><NativeButton busy={!!looking} busyLabel={translated.loading} onClick={find}>{text.find}</NativeButton></NativeActionGroup>
          {visibleMatch?.state&&visibleMatch.state.kind!=="ready"&&<AsyncSurface locale={locale} state={visibleMatch.state}/>}
          {!!confirmedMatches.length&&<label>{text[choice]}<select ref={matchSelect} dir="auto" value={matchedId} onChange={event=>{
            const id=event.target.value;
            if(id&&!confirmedMatches.some(item=>item.id===id))return;
            setMatchedId(id);markDraft(choice,payer,id);
          }}>
            <option value="">{text[choice]}</option>
            {confirmedMatches.map(item=><option value={item.id} key={item.id}>{item.displayName}{"studentNumber" in item?` · ${item.studentNumber}`:""}</option>)}
          </select></label>}
        </>}
        {row.display&&<label>{text.payer}<select value={payer} onChange={event=>{
          const next=event.target.value;setPayer(next);markDraft(choice,next,matchedId);
        }}>
          <option value="">{text.keep}</option><option value="yes">{text.yes}</option><option value="no">{text.no}</option>
        </select></label>}
        <NativeActionGroup><NativeButton variant="primary" disabled={!validMatch||looking} busy={rowPending} busyLabel={translated.pending}
          onClick={saveCurrent}>{text.save}</NativeButton></NativeActionGroup>
        {rowReceipt&&<p role="status">{translated.saved}</p>}
      </fieldset>
    </details>
    {commandError&&<p role="alert" className="notice" id="family-import-error" tabIndex={-1}>{commandError}</p>}
  </li>;
}
