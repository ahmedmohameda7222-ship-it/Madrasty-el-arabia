import {
  activeAttendanceScope, clearAttendanceVault, listAttendanceVaultRecords, readAttendanceVault, removeAttendanceVaultRecord, writeAttendanceVault,
} from "/attendance-vault.mjs";
import {offlineLocale,offlineHome} from "./recovery.mjs";

const copy={
  ar:{loading:"جارٍ التحميل",stillLoading:"جارٍ تحميل البيانات",refreshing:"جارٍ التحديث",pending:"جارٍ الحفظ",loadError:"تعذّر تحميل البيانات",school:"مدرستي العربية",retry:"إعادة المحاولة",home:"الصفحة الرئيسية",title:"مسودات الحضور على الجهاز",offline:"النسخة المحفوظة على الجهاز للاستخدام بدون اتصال.",empty:"فيه اتصال مطلوب قبل عرض أي كشف محفوظ.",
    last:"آخر تأكيد من المدرسة",back:"رجوع",unsent:"تعديلات غير مُرسلة",reason:"سبب الغياب",note:"ملاحظات إضافية (اختياري)",kept:"المسودة محفوظة على الجهاز.",
    error:"تعذّر حفظ المسودة على هذا الجهاز.",lock:"إزالة المسودات من الجهاز",cancel:"إلغاء",warning:"إزالة المسودات والتسجيل المحفوظ من هذا الجهاز؟",
    reconnect:"افتح النسخة المتصلة",closed:"لا يمكن إرسال عذر لليوم ده.",locked:"الحالة مقفولة",readonly:"الكشف للعرض فقط.",arrival:"حضور فعلي مؤكد.",
    marks:{"":"بدون تسجيل",present:"حاضر",late:"متأخر",absent_unexcused:"غائب بدون عذر",absent_excused:"غائب بعذر"}},
  de:{loading:"Wird geladen",stillLoading:"Daten werden weiterhin geladen",refreshing:"Wird aktualisiert",pending:"Wird gespeichert",loadError:"Daten konnten nicht geladen werden",school:"Madrasty El Arabia",retry:"Erneut versuchen",home:"Zur Startseite",title:"Anwesenheitsentwürfe auf dem Gerät",offline:"Auf diesem Gerät gespeicherte Daten für die Nutzung ohne Verbindung.",empty:"Vor dem Anzeigen gespeicherter Listen ist eine Verbindung erforderlich.",
    last:"Zuletzt von der Schule bestätigt",back:"Zurück",unsent:"Ungesendete Änderungen",reason:"Grund der Abwesenheit",note:"Zusätzliche Anmerkungen (optional)",kept:"Der Entwurf wurde auf dem Gerät gespeichert.",
    error:"Der Entwurf konnte auf diesem Gerät nicht gespeichert werden.",lock:"Entwürfe vom Gerät entfernen",cancel:"Abbrechen",warning:"Entwürfe und gespeicherte Anwesenheit von diesem Gerät entfernen?",
    reconnect:"Verbundene Ansicht öffnen",closed:"Für diesen Tag kann keine Entschuldigung gesendet werden.",locked:"Status gesperrt",readonly:"Die Liste kann nur gelesen werden.",arrival:"Ankunft bestätigt.",
    marks:{"":"Ohne Eintrag",present:"Anwesend",late:"Verspätet",absent_unexcused:"Unentschuldigt abwesend",absent_excused:"Entschuldigt abwesend"}},
};
// The shared offline document has no verified persona until the encrypted
// scope resolves. Only a verified guardian scope gets excuse-specific copy.
const neutral={ar:{title:"مسودات محفوظة على الجهاز",offline:"بيانات محلية للاستخدام بدون اتصال."},de:{title:"Entwürfe auf dem Gerät",offline:"Lokale Daten für die Nutzung ohne Verbindung."}};
const excuseCopy={
  ar:{title:"مسودات أعذار الغياب",detail:"مسودة عذر غياب",offline:"مسودات محفوظة على هذا الجهاز. لم يُؤكَّد استلام المدرسة لها هنا.",empty:"لا توجد مسودات أعذار محفوظة متاحة على هذا الجهاز.",retry:"إعادة محاولة الاتصال",kept:"المسودة محفوظة على هذا الجهاز.",unsent:"محفوظ على هذا الجهاز ولم يُرسل إلى المدرسة.",unconfirmed:"محفوظ على هذا الجهاز. لم يُؤكَّد استلام المدرسة للعذر.",warning:"إزالة مسودات الأعذار المحفوظة من هذا الجهاز؟"},
  de:{title:"Entschuldigungsentwürfe",detail:"Entwurf der Entschuldigung",offline:"Auf diesem Gerät gespeicherte Entwürfe. Der Empfang durch die Schule ist hier nicht bestätigt.",empty:"Keine gespeicherten Entschuldigungsentwürfe auf diesem Gerät verfügbar.",retry:"Verbindung erneut versuchen",kept:"Der Entwurf ist auf diesem Gerät gespeichert.",unsent:"Auf diesem Gerät gespeichert und nicht an die Schule gesendet.",unconfirmed:"Auf diesem Gerät gespeichert. Der Empfang durch die Schule ist nicht bestätigt.",warning:"Gespeicherte Entschuldigungsentwürfe von diesem Gerät entfernen?"},
};
const ua=navigator.userAgent;
document.documentElement.dataset.platform=/Android/i.test(ua)?"android":/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1)?"ios":"web";
const container=document.getElementById("attendance-offline");
let selected=null;
let workspace=null;
let expiration;
let saveTail=Promise.resolve();
let generation=0;
let leaving=false;
let locking=false;
let currentLock=null;
let lockConfirmation=null;
let recordFocus=null;

function node(tag,value){
  const element=document.createElement(tag);
  if(value!==undefined)element.textContent=String(value);
  return element;
}
function isolated(value,direction){
  const element=node("bdi",value);
  if(direction)element.dir=direction;
  return element;
}
function button(value,action,busyCapable=false){
  const control=node("button",value);control.type="button";
  if(busyCapable){
    control.dataset.busyCapable="true";
    const spinner=node("span");spinner.className="offline-action-spinner";spinner.setAttribute("aria-hidden","true");
    const label=node("span",value);label.className="offline-action-label";
    control.replaceChildren(spinner,label);
  }
  control.addEventListener("click",event=>{if(control.getAttribute("aria-busy")!=="true")action(event);});
  return control;
}
function actionLabel(control,value){control.querySelector(".offline-action-label").textContent=value;}
function actionBusy(control,busy,announce=true){
  if(!control)return;
  control.setAttribute("aria-busy",String(busy));
  if(busy)control.setAttribute("aria-disabled","true");
  else control.removeAttribute("aria-disabled");
  if(announce)actionStatus.textContent=busy?copy[renderedLocale].loading:"";
}
// Keep navigation controls attached while authorization/drafts refresh asynchronously.
// Replacing a pressed button during pageshow/visibilitychange can consume the click.
let renderedLocale=offlineLocale(document.cookie,location.pathname);
const initialCopy={...copy[renderedLocale],...neutral[renderedLocale]};
const title=node("h1",initialCopy.title),description=node("p",initialCopy.offline),retryControl=button(initialCopy.retry,reconnect,true);
const homeControl=button(initialCopy.home,()=>leave(()=>location.replace(offlineHome(renderedLocale)),homeControl),true);
title.tabIndex=-1;
retryControl.className="offline-primary";
homeControl.className="offline-secondary";
document.documentElement.lang=renderedLocale;
document.documentElement.dir=renderedLocale==="ar"?"rtl":"ltr";
const initialHeader=document.querySelector("header strong");
if(initialHeader)initialHeader.textContent=initialCopy.school;
const content=node("div");
content.className="offline-action-content";
const actions=node("div");
actions.className="offline-actions";
actions.append(retryControl,homeControl);
const loadStatus=node("p");loadStatus.className="offline-load-status";loadStatus.setAttribute("role","status");loadStatus.dataset.slow="false";
const actionStatus=node("p");actionStatus.className="offline-action-status";actionStatus.setAttribute("role","status");
container.replaceChildren(title,description,actions,loadStatus,actionStatus,content);
function dismissLockConfirmation(){
  if(lockConfirmation?.open)lockConfirmation.close("cancel");
}
function confirmLock(text,opener,version){
  const dialog=node("dialog");
  // Offline documents cannot load the application overlay. Use browser-native
  // modal focus/inertness when available; preserve the original confirm fallback.
  if(typeof dialog.showModal!=="function")return Promise.resolve(window.confirm(text.warning));
  dialog.className="offline-lock-dialog";
  const heading=node("h2",text.warning);heading.id="offline-lock-title";
  dialog.setAttribute("aria-labelledby",heading.id);
  dialog.setAttribute("aria-modal","true");
  const group=node("div");group.className="offline-actions";
  const cancel=button(text.cancel,()=>dialog.close("cancel"));cancel.autofocus=true;
  const confirm=button(text.lock,()=>dialog.close("confirmed"));confirm.className="offline-destructive";
  group.append(cancel,confirm);dialog.append(heading,group);
  return new Promise(resolve=>{
    dialog.addEventListener("close",()=>{
      const accepted=dialog.returnValue==="confirmed";
      if(lockConfirmation===dialog)lockConfirmation=null;
      dialog.remove();
      if(!leaving){
        if(version===generation&&opener.isConnected)opener.focus();
        else title.focus();
      }
      resolve(accepted);
    });
    container.append(dialog);lockConfirmation=dialog;
    try{dialog.showModal();cancel.focus();}
    catch{lockConfirmation=null;dialog.remove();resolve(window.confirm(text.warning));}
  });
}
function selectRecord(slot,scope,detail){
  recordFocus={slot,partition:scope.partition,epoch:scope.epoch,detail};
  selected=detail?slot:null;
  void render();
}
function leave(navigate,control){
  // A queued reconnect must not overwrite an explicit Home navigation.
  if(leaving)return;
  leaving=true;
  recordFocus=null;
  dismissLockConfirmation();
  actionBusy(control,true);
  void saveTail.finally(()=>{try{navigate();}finally{actionBusy(control,false);}});
}
function pathFor(scope,slot){
  const [type,id,date]=slot.split("/");
  if(type==="excuse")return `/${scope.locale}/school/children/${id}/excuse?date=${date}`;
  const base=scope.persona==="admin"?"more/attendance":"attendance";
  return `/${scope.locale}/school/${base}?class=${id}&date=${date}`;
}
function recordTitle(record,locale){
  if(record.kind==="excuse")return record.child.displayName;
  return locale==="de"?record.classroom.nameDe:record.classroom.nameAr;
}
function armExpiration(scope,record){
  clearTimeout(expiration);
  if(scope){
    const deadline=Math.min(scope.expiresAt,record?.validUntil??scope.expiresAt);
    expiration=setTimeout(()=>{
      const hadFocus=content.contains(document.activeElement);
      content.replaceChildren();selected=null;recordFocus=null;
      if(hadFocus)title.focus();
      void render();
    },Math.max(0,deadline-Date.now()+10));
  }
}
async function stillAuthorized(scope,slot){
  if(!navigator.onLine)return true;
  const [kind,id,date]=slot.split("/");
  const api=kind==="excuse" ? `/api/v1/children/${id}/attendance/excuses?date=${date}`
    : `/api/v1/attendance/classes/${id}/days/${date}`;
  const cancel=new AbortController();
  const timer=setTimeout(()=>cancel.abort(),2500);
  try{
    const session=await fetch("/api/v1/auth/session",{cache:"no-store",signal:cancel.signal});
    if(session.status===401||session.status===403){await clearAttendanceVault();return false;}
    if(!session.ok)return true;
    const account=(await session.json()).data;
    if([account.accountId,account.sessionId,account.activePersona].join("/")!==scope.partition){
      await clearAttendanceVault();
      return false;
    }
    const result=await fetch(api,{cache:"no-store",signal:cancel.signal,headers:{"X-School-Persona":scope.persona}});
    if(result.status===401||result.status===403||result.status===404){
      const slots=await listAttendanceVaultRecords(scope);
      await Promise.all(slots.filter((item)=>item.startsWith(`${kind}/${id}/`)).map((item)=>removeAttendanceVaultRecord(scope,item)));
      return false;
    }
    if(result.ok){location.replace(pathFor(scope,slot));return false;}
    return result.status>=500;
  }catch{return true;}
  finally{clearTimeout(timer);}
}
function save(scope,slot,record,status,text){
  const snapshot=structuredClone(record);
  const version=String(Number(status.dataset.saveVersion||0)+1);
  status.dataset.saveVersion=version;
  status.textContent=text.pending;status.dataset.result="pending";
  const showResult=ok=>{
    if(status.dataset.saveVersion!==version)return;
    status.textContent=ok?text.kept:text.error;
    status.dataset.result=ok?"success":"error";
  };
  saveTail=saveTail.catch(()=>{}).then(async()=>{
    const ok=await writeAttendanceVault(scope,slot,snapshot);
    showResult(ok);
  }).catch(()=>{showResult(false);});
}

async function render(){
  const version=++generation;
  dismissLockConfirmation();
  const started=performance.now();
  const refresh=content.hasChildNodes();
  content.setAttribute("aria-busy","true");
  loadStatus.dataset.slow="false";
  loadStatus.textContent=copy[renderedLocale][refresh?"refreshing":"loading"];
  function showPending(){
    if(version!==generation||leaving||performance.now()-started<180)return;
    retryControl.dataset.refreshing="true";
    if(!content.hasChildNodes())content.dataset.pendingShape=selected?"detail":"list";
  }
  const reveal=setTimeout(showPending,180);
  const slow=setTimeout(()=>{
    if(version!==generation||leaving)return;
    loadStatus.dataset.slow="true";loadStatus.textContent=copy[renderedLocale].stillLoading;
  },2500);
  try{
  const found=await activeAttendanceScope(undefined).catch(()=>null);
  if(version!==generation||leaving)return;
  const hadPrivateFocus=content.contains(document.activeElement);
  const changedScope=workspace&&(!found||workspace.partition!==found.partition||workspace.epoch!==found.epoch);
  const restoreHeading=changedScope&&(hadPrivateFocus||recordFocus);
  if(changedScope){selected=null;recordFocus=null;}
  workspace=found;
  const scope=found;
  if(recordFocus&&(!scope||recordFocus.partition!==scope.partition||recordFocus.epoch!==scope.epoch))recordFocus=null;
  const locale=offlineLocale(document.cookie,location.pathname,scope?.locale);
  const text={...copy[locale],...(!scope?neutral[locale]:scope.persona==="guardian"?excuseCopy[locale]:{})};
  document.documentElement.lang=locale;
  document.documentElement.dir=locale==="ar"?"rtl":"ltr";
  const header=document.querySelector("header strong");
  if(header)header.textContent=text.school;
  renderedLocale=locale;
  title.textContent=text.title;
  description.textContent=text.offline;
  actionLabel(retryControl,text.retry);
  actionLabel(homeControl,text.home);
  loadStatus.textContent=loadStatus.dataset.slow==="true"?text.stillLoading:text[refresh?"refreshing":"loading"];
  // Do not retain private record DOM past the existing scope/record revalidation boundary.
  content.replaceChildren();
  if(restoreHeading||(hadPrivateFocus&&!recordFocus))title.focus();
  showPending();
  armExpiration(scope);
  if(!scope){selected=null;recordFocus=null;content.append(node("p",text.empty));return;}

  const slot=selected;
  if(slot){
    const permitted=await stillAuthorized(scope,slot);
    const record=permitted?await readAttendanceVault(scope,slot).catch(()=>null):null;
    if(version!==generation||leaving)return;
    if(!record){if(recordFocus?.slot===slot)recordFocus.detail=false;selected=null;void render();return;}
    armExpiration(scope,record);
    if(scope.persona==="guardian"&&record.kind==="excuse")title.textContent=excuseCopy[locale].detail;
    const panel=node("section");panel.className="offline-record-panel";
    const recordHeading=node("h2");recordHeading.tabIndex=-1;recordHeading.append(isolated(recordTitle(record,locale)));
    panel.append(button(text.back,()=>selectRecord(slot,scope,false)),recordHeading,isolated(record.schoolDate,"ltr"));
    const last=node("p",text.last+" · ");
    const confirmed=node("time");
    confirmed.dateTime=record.confirmedAt;
    confirmed.append(isolated(new Date(record.confirmedAt).toLocaleString(locale)));
    last.className="offline-record-status";
    last.append(confirmed);
    panel.append(last);
    const status=node("p");
    status.className="offline-save-status";
    status.setAttribute("role","status");
    if(record.kind==="sheet"){
      if(record.readonly)panel.append(node("p",text.readonly));
      const pending=node("p",text.unsent+" · ");
      const count=isolated(new Intl.NumberFormat(locale).format(Object.keys(record.drafts).length));
      pending.append(count);
      pending.className="offline-pending-count";
      pending.setAttribute("role","status");
      panel.append(pending,status);
      const roster=node("ul");roster.className="offline-roster";roster.setAttribute("role","list");
      for(const row of record.rows){
        const item=node("li");
        item.className="offline-row";
        const name=node("strong");name.append(isolated(row.displayName));
        item.append(name,isolated(row.studentNumber,"ltr"));
        if(record.readonly||row.locked||row.arrival){
          item.append(node("p",text.marks[row.status??""]));
          if(row.locked)item.append(node("p",text.locked));
          if(row.arrival)item.append(node("p",text.arrival));
        }else{
          const label=node("label");
          const labelText=node("span");labelText.className="offline-visually-hidden";labelText.append(isolated(row.displayName));
          label.append(labelText);
          const input=node("select");
          for(const [key,value] of Object.entries(text.marks)){const option=node("option",value);option.value=key;input.append(option);}
          const draft=record.drafts[row.id];
          input.value=(draft?draft.status:row.status)??"";
          input.addEventListener("change",()=>{
            const value=input.value||null;
            if(value===row.status)delete record.drafts[row.id];
            else record.drafts[row.id]={revision:row.revision,status:value};
            record.sync=true;
            count.textContent=new Intl.NumberFormat(locale).format(Object.keys(record.drafts).length);
            save(scope,slot,record,status,text);
          });
          label.append(input);item.append(label);
        }
        roster.append(item);
      }
      if(roster.hasChildNodes())panel.append(roster);
    }else if(record.teachingDay){
      const group=node("label",text.reason);
      const input=node("textarea");
      input.maxLength=500;
      input.value=record.reason;
      input.addEventListener("input",()=>{record.reason=input.value;save(scope,slot,record,status,text);});
      group.append(input);
      const noteGroup=node("label",text.note),noteInput=node("textarea");
      noteInput.maxLength=500;noteInput.value=record.note??"";
      noteInput.addEventListener("input",()=>{record.note=noteInput.value;save(scope,slot,record,status,text);});
      noteGroup.append(noteInput);panel.append(group,noteGroup,node("p",scope.persona==="guardian"&&record.inFlight?excuseCopy[locale].unconfirmed:text.unsent));
    }else panel.append(node("p",text.closed));
    const reconnect=node("a",text.reconnect);
    reconnect.href=pathFor(scope,slot);
    reconnect.className="offline-reconnect";
    if(record.kind!=="sheet")panel.append(status);
    panel.append(reconnect);
    content.append(panel);
    if(recordFocus?.detail&&recordFocus.slot===slot){recordFocus=null;recordHeading.focus();}
    return;
  }

  const slots=await listAttendanceVaultRecords(scope).catch(()=>[]);
  const records=await Promise.all(slots.map(async(key)=>({key,record:await readAttendanceVault(scope,key)})));
  if(version!==generation||leaving)return;
  if(!records.some(({record})=>record))content.append(node("p",text.empty));
  const list=node("ul");
  list.className="offline-record-list";
  list.setAttribute("role","list");
  let focusRow=null;
  for(const {key,record} of records){
    if(record){
      const shape=button(undefined,()=>selectRecord(key,scope,true));
      if(recordFocus&&!recordFocus.detail&&recordFocus.slot===key)focusRow=shape;
      shape.className="offline-list-action";
      const last=node("span",text.last+" · ");
      const confirmed=node("time");
      confirmed.dateTime=record.confirmedAt;
      confirmed.append(isolated(new Date(record.confirmedAt).toLocaleString(locale)));
      last.append(confirmed);
      const name=node("strong");
      name.append(isolated(recordTitle(record,locale)));
      shape.append(name,isolated(record.schoolDate,"ltr"),last);
      const item=node("li");
      item.append(shape);list.append(item);
    }
  }
  if(list.hasChildNodes())content.append(list);
  const lock=button(text.lock,async()=>{
    if(locking||lockConfirmation||!await confirmLock(text,lock,version))return;
    if(locking||leaving||version!==generation||currentLock!==lock)return;
    locking=true;actionBusy(lock,true);
    try{
      await saveTail.catch(()=>{});
      await clearAttendanceVault();
      selected=null;
      await render();
    }finally{
      locking=false;actionBusy(lock,false);
      if(currentLock!==lock)actionBusy(currentLock,false,false);
    }
  },true);
  lock.className="offline-destructive";
  currentLock=lock;actionBusy(lock,locking,false);
  content.append(lock);
  if(recordFocus){recordFocus=null;(focusRow??title).focus();}
  }catch(error){
    if(version===generation&&!leaving){
      const alert=node("p",copy[renderedLocale].loadError);
      alert.setAttribute("role","alert");alert.className="offline-save-status";alert.dataset.result="error";
      content.replaceChildren(alert);
      if(recordFocus){recordFocus=null;title.focus();}
    }
  }finally{
    clearTimeout(reveal);clearTimeout(slow);
    if(version===generation){
      delete content.dataset.pendingShape;delete retryControl.dataset.refreshing;
      content.setAttribute("aria-busy","false");loadStatus.dataset.slow="false";loadStatus.textContent="";
    }
  }
}

function reconnect(event){
  const route=workspace&&selected?pathFor(workspace,selected):null;
  leave(()=>{
    if(route)location.replace(route);
    else if(location.pathname==="/offline/attendance.html")location.replace(offlineHome(offlineLocale(document.cookie,location.pathname,workspace?.locale)));
    else location.reload();
  },event?.currentTarget===retryControl?retryControl:undefined);
}
window.addEventListener("online",reconnect);
window.addEventListener("pageshow",event=>{if(event.persisted){leaving=false;actionBusy(retryControl,false);actionBusy(homeControl,false);}void render();});
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="visible")void render();
});
void render();
