export const studentDetailFields = [
  {key:"officialNumber",max:80,de:"Schülernummer (offiziell)",ar:"رقم الطالب الرسمي"},
  {key:"givenName",max:200,de:"Vorname",ar:"الاسم الأول"},
  {key:"familyName",max:200,de:"Nachname",ar:"اسم العائلة"},
  {key:"nationality",max:100,de:"Staatsangehörigkeit",ar:"الجنسية"},
  {key:"gender",max:50,de:"Geschlecht",ar:"النوع"},
  {key:"homeLanguage",max:100,de:"Familiensprache",ar:"لغة المنزل"},
  {key:"authorizedPickupNote",max:500,de:"Abholhinweis (keine Berechtigung)",ar:"ملاحظة الاستلام (لا تمنح صلاحية)"},
  {key:"rawFatherName",max:200,de:"Name des Vaters (unbestätigt)",ar:"اسم الأب (غير مؤكد)"},
  {key:"rawMotherName",max:200,de:"Name der Mutter (unbestätigt)",ar:"اسم الأم (غير مؤكد)"},
  {key:"rawAddress",max:1000,de:"Adresse (unbestätigt)",ar:"العنوان (غير مؤكد)"},
  {key:"rawContactEmails",max:1000,de:"Originale E-Mail-Angaben (unbestätigt)",ar:"بيانات البريد الأصلية (غير مؤكدة)"},
  {key:"rawContactPhones",max:1000,de:"Originale Telefonangaben (unbestätigt)",ar:"بيانات الهاتف الأصلية (غير مؤكدة)"},
  {key:"contactEmails",max:2048,de:"Bestätigte Kontakt-E-Mails (eine pro Zeile, kein Login)",ar:"بريد التواصل المؤكد (عنوان في كل سطر، ليس حساب دخول)"},
  {key:"contactPhones",max:400,de:"Bestätigte Kontakttelefone (eines pro Zeile)",ar:"هواتف التواصل المؤكدة (رقم في كل سطر)"},
] as const;

export type StudentMetadataKey=(typeof studentDetailFields)[number]["key"];

export const studentMetadataList=(key:StudentMetadataKey)=>key==="contactEmails"||key==="contactPhones";
export const studentMetadataMultiline=(key:StudentMetadataKey)=>studentMetadataList(key)||key==="authorizedPickupNote"||key==="rawContactEmails"||key==="rawContactPhones"||key==="rawAddress";
export const studentMetadataFormText=(value:string|string[]|null|undefined)=>Array.isArray(value)?value.join("\n"):value??"";
export const studentMetadataFormValue=(key:StudentMetadataKey,value:string)=>{
  const trimmed=value.trim();if(!trimmed)return null;
  return studentMetadataList(key)?trimmed.split(/\r?\n/).map(line=>line.trim()).filter(Boolean):trimmed;
};
