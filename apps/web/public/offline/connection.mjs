import {offlineLocale,offlineHome,offlineReturnPath,installOfflineRecovery} from "./recovery.mjs";

const copy={
  ar:{school:"مدرستي العربية",title:"تعذّر الاتصال بالمدرسة",detail:"تحقّق من الاتصال وحاول مرة أخرى.",retry:"إعادة المحاولة",back:"العودة إلى التطبيق"},
  de:{school:"Madrasty El Arabia",title:"Keine Verbindung zur Schule",detail:"Prüfen Sie die Verbindung und versuchen Sie es erneut.",retry:"Erneut versuchen",back:"Zurück zur App"},
};
const locale=offlineLocale(document.cookie,location.pathname);
const text=copy[locale];
document.documentElement.lang=locale;
document.documentElement.dir=locale==="ar"?"rtl":"ltr";
document.title=text.title+" · "+text.school;
document.getElementById("school-name").textContent=text.school;
document.getElementById("connection-title").textContent=text.title;
document.getElementById("connection-detail").textContent=text.detail;
const retry=document.getElementById("connection-retry");
retry.textContent=text.retry;
const back=document.getElementById("connection-back");
back.textContent=text.back;
back.href=offlineReturnPath(location.pathname,locale);
function reconnect(){
  if(location.pathname==="/offline/connection.html")location.replace(offlineHome(locale));
  else location.reload();
}
retry.addEventListener("click",installOfflineRecovery(reconnect));
