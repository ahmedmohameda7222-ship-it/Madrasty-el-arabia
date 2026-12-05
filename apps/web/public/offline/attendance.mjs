import {
  activeAttendanceScope, clearAttendanceVault, listAttendanceVaultRecords, readAttendanceVault, removeAttendanceVaultRecord, writeAttendanceVault,
} from "/attendance-vault.mjs";
import {offlineLocale,offlineHome} from "./recovery.mjs";

const copy={
  ar:{school:"مدرستي العربية",retry:"إعادة المحاولة",home:"الصفحة الرئيسية",title:"مسودات الحضور على الجهاز",offline:"النسخة المحفوظة على الجهاز للاستخدام بدون اتصال.",empty:"فيه اتصال مطلوب قبل عرض أي كشف محفوظ.",
    last:"آخر تأكيد من المدرسة",back:"رجوع",unsent:"تعديلات غير مُرسلة",reason:"سبب الغياب",kept:"المسودة محفوظة على الجهاز.",
    error:"تعذّر حفظ المسودة على هذا الجهاز.",lock:"إزالة المسودات من الجهاز",warning:"إزالة المسودات والتسجيل المحفوظ من هذا الجهاز؟",
    reconnect:"افتح النسخة المتصلة",locked:"الحالة مقفولة",readonly:"الكشف للعرض فقط.",arrival:"حضور فعلي مؤكد.",
    marks:{"":"بدون تسجيل",present:"حاضر",late:"متأخر",absent_unexcused:"غائب بدون عذر",absent_excused:"غائب بعذر"}},
  de:{school:"Madrasty El Arabia",retry:"Erneut versuchen",home:"Zur Startseite",title:"Anwesenheitsentwürfe auf dem Gerät",offline:"Auf diesem Gerät���q�^