import "server-only";
import {invitationToken,providerInviteProof,type Locale} from "@madrasty/contracts";
import {ApiError} from "@/server/http";

const escape=(value:string)=>value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const copy={
 de:{subject:"Bestätige deine E-Mail-Adresse | Madrasty El Arabia",heading:"Willkommen bei Madrasty El Arabia!",body:"Die Schule hat dich eingeladen. Bestätige deine E-Mail-Adresse und lege dein Passwort fest, um dein Konto zu aktivieren.",existing:"Hast du bereits ein Konto? Du kannst die Einladung mit deinem bestehenden Konto verbinden.",cta:"E-Mail-Adresse bestätigen",fallback:"Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:",ignore:"Wenn du diese Einladung nicht erwartet hast, kannst du diese E-Mail ignorieren.",school:"Madrasty El Arabia",existingSubject:"Einladung zu Madrasty El Arabia",existingBody:"Die Schule hat dich eingeladen. Bestätige deine Einladung mit der E-Mail-Adresse und dem Passwort deines bestehenden Kontos.",existingCta:"Einladung bestätigen"},
 ar:{subject:"تأكيد بريدك الإلكتروني | مدرستي العربية",heading:"أهلًا بك في مدرستي العربية!",body:"أرسلت لك المدرسة دعوة. أكّد بريدك الإلكتروني وعيّن كلمة السر لتفعيل حسابك.",existing:"هل لديك حساب بالفعل؟ يمكنك ربط الدعوة بحسابك الحالي.",cta:"تأكيد البريد الإلكتروني",fallback:"إذا لم يعمل الزر، انسخ هذا الرابط إلى متصفحك:",ignore:"إذا لم تكن تتوقع هذه الدعوة، يمكنك تجاهل هذه الرسالة.",school:"مدرستي العربية",existingSubject:"دعوة إلى مدرستي العربية",existingBody:"أرسلت لك المدرسة دعوة. أكّد الدعوة باستخدام البريد الإلكتروني وكلمة سر حسابك الحالي.",existingCta:"تأكيد الدعوة"},
} as const;

/** Exact invitation URL comes from the existing authorized delivery store. Never substitute a verification link that consumes OTP on GET. */
export function renderInvitationMail(locale:Locale,link:string){
 const config=process.env.APP_ORIGIN;if(!config)throw new ApiError("unavailable");
 const origin=new URL(config),target=new URL(link);
 if(origin.protocol!=="https:"||origin.username||origin.password||target.origin!==origin.origin||target.username||target.password||target.pathname!==`/${locale}/invite`||target.search||!target.hash)throw new ApiError("unavailable");
 const fragment=new URLSearchParams(target.hash.slice(1));
 if(fragment.getAll("token").length!==1||!invitationToken.safeParse(fragment.get("token")).success||fragment.getAll("proof").length>1||(fragment.has("proof")&&!providerInviteProof.safeParse(fragment.get("proof")).success)||[...fragment.keys()].some(key=>key!=="token"&&key!=="proof"))throw new ApiError("unavailable");
 const logo=new URL("/school-512.png",origin).href,href=escape(link),content=copy[locale],rtl=locale==="ar";
 const existing=!fragment.has("proof"),body=existing?content.existingBody:content.body,cta=existing?content.existingCta:content.cta;
 const lines=[content.heading,body,...(existing?[]:[content.existing]),cta,link,content.ignore,content.school];
 const html=`<!doctype html><html lang="${locale}" dir="${rtl?"rtl":"ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f4f7f6;color:#152421;font-family:Arial,sans-serif;">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f7f6;"><tr><td align="center" style="padding:28px 16px;">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #dfe9e5;border-radius:20px;">
 <tr><td align="center" style="padding:28px 24px 12px;"><img src="${escape(logo)}" width="84" height="84" alt="${escape(content.school)}" style="display:block;border:0;border-radius:12px;width:84px;height:84px;"></td></tr>
 <tr><td dir="${rtl?"rtl":"ltr"}" style="padding:12px 28px 0;text-align:${rtl?"right":"left"};"><h1 style="font-size:24px;line-height:1.35;margin:0 0 16px;color:#152421;">${escape(content.heading)}</h1><p style="font-size:16px;line-height:1.65;margin:0 0 14px;">${escape(body)}</p>${existing?"":`<p style="font-size:15px;line-height:1.6;margin:0;color:#455950;">${escape(content.existing)}</p>`}</td></tr>
 <tr><td align="center" style="padding:24px 28px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#076e61" align="center" style="border-radius:12px;"><a href="${href}" rel="noopener noreferrer" style="display:block;padding:15px 20px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border:1px solid #076e61;border-radius:12px;line-height:1.4;">${escape(cta)}</a></td></tr></table></td></tr>
 <tr><td dir="${rtl?"rtl":"ltr"}" style="padding:0 28px 26px;text-align:${rtl?"right":"left"};"><p style="margin:0 0 8px;font-size:13px;line-height:1.55;color:#455950;">${escape(content.fallback)}</p><p dir="ltr" style="margin:0 0 18px;font-size:12px;line-height:1.5;overflow-wrap:anywhere;word-break:break-all;"><a href="${href}" rel="noopener noreferrer" style="color:#076e61;text-decoration:underline;">${href}</a></p><p style="margin:0;border-top:1px solid #dfe9e5;padding-top:16px;font-size:13px;line-height:1.55;color:#455950;">${escape(content.ignore)}</p></td></tr>
 </table><p style="font-size:12px;color:#455950;margin:16px 0 0;">${escape(content.school)}</p></td></tr></table></body></html>`;
 return {subject:existing?content.existingSubject:content.subject,text:lines.join("\n\n"),html};
}
