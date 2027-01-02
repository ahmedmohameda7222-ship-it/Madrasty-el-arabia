import "server-only";
import sharp from "sharp";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import type { InvoiceDetail, ReceiptDetail, Locale, CashbookMonth } from "@madrasty/contracts";

const W=1240,H=1754,M=92,C=W-2*M,bottom=1570;
const accent="#07523d",ink="#203a36",muted="#516962",rule="#d5e0dc",wash="#eaf4ef";
const labels={
  de:{invoice:"Rechnung",receipt:"Zahlungsbestätigung",number:"Nummer",payer:"Rechnungsempfänger",student:"Schüler",studentNumber:"Schülernummer",period:"Abrechnungsmonat",issued:"Rechnungsdatum",due:"Fälligkeit",status:"Status",unpaid:"Offen",partial:"Teilweise bezahlt",paid:"Bezahlt",cancelled:"Storniert",position:"Rechnungspositionen",total:"Ursprünglicher Rechnungsbetrag",allocated:"Zugeordnete Zahlungen",balance:"Offener Betrag",adjusted:"Aktueller Gebührenbetrag",method:"Zahlungsart",cash:"Barzahlung",bank:"Banküberweisung",received:"Eingangsdatum",receiptAmount:"Ursprünglicher Zahlungseingang",active:"Aktuell erfasster Betrag",applied:"Aktuell zugeordnet",reversed:"Zuordnung aufgehoben",voided:"Storniert",needs_matching:"Noch nicht vollständig zugeordnet",allocatedState:"Vollständig zugeordnet",allocations:"Rechnungszuordnungen",transfer:"Überweisungsdaten",reference:"Verwendungszweck",beneficiary:"Empfänger",thanks:"Vielen Dank für Ihre Unterstützung.",snapshot:"Stand",page:"Seite"},
  ar:{invoice:"فاتورة",receipt:"إثبات سداد",number:"الرقم",payer:"مسؤول السداد",student:"الطالب",studentNumber:"رقم الطالب",period:"شهر الاشتراك",issued:"تاريخ إصدار الفاتورة",due:"موعد السداد",status:"الحالة",unpaid:"مستحقة",partial:"مسددة جزئيًا",paid:"مسددة",cancelled:"ملغاة",position:"بنود الفاتورة",total:"قيمة الفاتورة الأصلية",allocated:"المبالغ المخصصة",balance:"المبلغ المتبقي",adjusted:"الرسوم الحالية",method:"طريقة الدفع",cash:"نقدي",bank:"تحويل بنكي",received:"تاريخ الاستلام",receiptAmount:"المبلغ المستلم الأصلي",active:"المبلغ المثبت حاليًا",applied:"المبلغ المخصص حاليًا",reversed:"تم إلغاء التخصيص",voided:"ملغى",needs_matching:"لم يخصص بالكامل",allocatedState:"مخصص بالكامل",allocations:"تخصيصات الفواتير",transfer:"بيانات التحويل",reference:"مرجع التحويل",beneficiary:"المستفيد",thanks:"شكرًا لدعمكم للمدرسة.",snapshot:"حالة الحساب بتاريخ",page:"صفحة"},
} as const;
const esc=(s:string)=>s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
// Consistent European accounting numerals in both locales. Isolate values from
// labels in separate raster columns so dates, invoice numbers and IBANs remain LTR.
const date=(s:string)=>new Intl.DateTimeFormat("de-DE",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"Europe/Berlin"}).format(new Date(s.length===10?s+"T12:00:00Z":s));
const money=(n:number,currency:string)=>{
  const fmt=new Intl.NumberFormat("de-DE",{style:"currency",currency});
  return fmt.format(n/10**(fmt.resolvedOptions().maximumFractionDigits??2));
};
const month=(s:string,locale:Locale)=>new Intl.DateTimeFormat(locale==="ar"?"ar-EG-u-nu-latn":"de-DE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(s+"-01T12:00:00Z"));

async function fontPath(){
  const root=join(process.cwd(),"node_modules","@fontsource","ibm-plex-sans-arabic");
  const arabic=join(root,"files","ibm-plex-sans-arabic-arabic-400-normal.woff2");
  // Register both subsets with Pango before drawing mixed-language records.
  await sharp({text:{text:"Madrasty",font:"IBM Plex Sans Arabic 22",fontfile:join(root,"files","ibm-plex-sans-arabic-latin-400-normal.woff2"),rgba:true}}).png().toBuffer();
  return arabic;
}
type PdfTextRun={text:string;left:number;top:number;width:number;height:number};

// ActualText preserves the logical Unicode text rather than re-shaping Arabic glyphs.
// Invisible placeholder glyphs locate the text without changing the printed page.
function textLayer(runs:readonly PdfTextRun[]){
  return runs.filter(run=>run.text.trim()).map(run=>{
    const unicode="FEFF"+Buffer.from(run.text,"utf16le").swap16().toString("hex").toUpperCase();
    const x=(run.left*595.28/W).toFixed(3);
    const y=(841.89-(run.top+run.height*.8)*841.89/H).toFixed(3);
    const h=Math.max(1,run.height*841.89/H).toFixed(3);
    const w=Math.max(1,run.width*595.28/W*2).toFixed(3);
    return `/Span << /ActualText <${unicode}> >> BDC\nBT /F1 1 Tf 3 Tr ${w} 0 0 ${h} ${x} ${y} Tm (x) Tj ET\nEMC\n`;
  }).join("");
}

// A4 image-backed layout with a Unicode extraction/search layer. Byte-accurate offsets.
// This is not a fully tagged PDF/UA document.
export function imagePdf(pages:Buffer[],textPages:readonly (readonly PdfTextRun[])[]=[],locale:Locale="de"){
  const objects:Buffer[]=[];
  const add=(s:string|Buffer)=>objects.push(typeof s==="string"?Buffer.from(s,"ascii"):s);
  add("<< /Type /Catalog /Pages 2 0 R /Lang ("+locale+") >>");
  add("<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
  const font=3+pages.length*3;
  for(let i=0;i<pages.length;i++){
    const p=3+i*3,im=p+1,stream=p+2;
    add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im "+im+" 0 R >> /Font << /F1 "+font+" 0 R >> >> /Contents "+stream+" 0 R >>");
    add(Buffer.concat([Buffer.from("<< /Type /XObject /Subtype /Image /Width "+W+" /Height "+H+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+pages[i].length+" >>\nstream\n"),pages[i],Buffer.from("\nendstream")]));
    const body="q\n595.28 0 0 841.89 0 0 cm\n/Im Do\nQ\n"+textLayer(textPages[i]??[]);
    add("<< /Length "+Buffer.byteLength(body)+" >>\nstream\n"+body+"endstream");
  }
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const chunks=[Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n","latin1")],offsets=[0];
  let offset=chunks[0].length;
  for(let i=0;i<objects.length;i++){
    offsets.push(offset);const chunk=Buffer.concat([Buffer.from((i+1)+" 0 obj\n"),objects[i],Buffer.from("\nendobj\n")]);
    chunks.push(chunk);offset+=chunk.length;
  }
  chunks.push(Buffer.from("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+offset+"\n%%EOF\n"));
  return Buffer.concat(chunks);
}

type Layer={input:Buffer;left:number;top:number};
type Page={layers:Layer[];runs:PdfTextRun[]};
type Align="left"|"right";
type Raster={text:string;data:Buffer;w:number;h:number};
type RecordRow={label:string;value:string;secondary?:string;emphasis?:boolean};
type Status={label:string;tone:"success"|"attention"|"neutral"};

class FinanceDocument {
  private pages:Page[]=[];
  private page!:Page;
  private y=0;
  private readonly rtl:boolean;
  private readonly startAlign:Align;
  private readonly endAlign:Align;
  private constructor(private readonly locale:Locale,private readonly title:string,private readonly number:string,
    private readonly logo:Buffer,private readonly fontfile:string,private readonly status?:Status){
    this.rtl=locale==="ar";this.startAlign=this.rtl?"right":"left";this.endAlign=this.rtl?"left":"right";
  }
  static async create(locale:Locale,title:string,number:string,status?:Status){
    const fontfile=await fontPath();
    const logo=await readFile(join(process.cwd(),"public","school-192.png")).then(b=>sharp(b).resize(92,92,{fit:"contain"}).png().toBuffer());
    const doc=new FinanceDocument(locale,title,number,logo,fontfile,status);
    await doc.start();return doc;
  }
  private x(offset:number,width:number){return this.rtl?W-M-offset-width:M+offset;}
  private async raster(text:string,width:number,size=24,color=ink,bold=false,align:Align=this.startAlign):Promise<Raster>{
    const markup='<span foreground="'+color+'">'+(bold?"<b>":"")+esc(text||" ")+(bold?"</b>":"")+"</span>";
    const {data,info}=await sharp({text:{text:markup,font:"IBM Plex Sans Arabic "+size,fontfile:this.fontfile,width:Math.floor(width),align,rgba:true,wrap:"word-char"}}).png().toBuffer({resolveWithObject:true});
    return {text,data,w:info.width,h:info.height};
  }
  private place(r:Raster,offset:number,top:number,width:number,align:Align=this.startAlign){
    const left=this.x(offset,width)+(align==="right"?width-r.w:0);
    if(left<0||top<0||left+r.w>W||top+r.h>H)throw new Error("Finance PDF layout exceeds A4 page");
    this.page.layers.push({input:r.data,left:Math.round(left),top:Math.round(top)});
    this.page.runs.push({text:r.text,left:Math.round(left),top:Math.round(top),width:r.w,height:r.h});
  }
  private async text(text:string,offset:number,top:number,width:number,size=24,color=ink,bold=false,align:Align=this.startAlign){
    const r=await this.raster(text,width,size,color,bold,align);this.place(r,offset,top,width,align);return r.h;
  }
  private async box(offset:number,top:number,width:number,height:number,fill:string,stroke=fill,radius=0){
    width=Math.round(width);height=Math.round(height);
    const input=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><rect x="1" y="1" width="'+(width-2)+'" height="'+(height-2)+'" rx="'+radius+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="2"/></svg>')).png().toBuffer();
    this.page.layers.push({input,left:Math.round(this.x(offset,width)),top:Math.round(top)});
  }
  private async divider(top:number,offset=0,width=C,color=rule){
    const input=await sharp({create:{width:Math.round(width),height:2,channels:3,background:color}}).png().toBuffer();
    this.page.layers.push({input,left:Math.round(this.x(offset,width)),top:Math.round(top)});
  }
  private async start(){
    this.page={layers:[],runs:[]};this.pages.push(this.page);
    this.page.layers.push({input:this.logo,left:this.x(0,92),top:66});
    await this.text(this.rtl?"مدرستي العربية":"Madrasty El Arabia",116,72,C-116,32,accent,true);
    await this.text(this.rtl?"إدارة المدرسة والحسابات":"Schulverwaltung · Buchhaltung",116,120,C-116,19,muted);
    await this.divider(184);
    const title=await this.text(this.title,0,208,C,this.pages.length===1?52:39,ink,true);
    const numberY=208+title+9;
    const number=await this.text(this.number,0,numberY,Math.floor(C*.61),22,muted);
    let statusBottom=numberY+number;
    if(this.status){
      const palette=this.status.tone==="success"?["#e8f4ef","#cce4da",accent]:this.status.tone==="attention"?["#fbf6e8","#e6d4ad","#79571c"]:["#f2f4f3","#d5e0dc",muted];
      const status=await this.raster(this.status.label,Math.floor(C*.35)-28,21,palette[2],false,this.endAlign);
      const width=Math.max(138,status.w+36),height=Math.max(44,status.h+20),top=numberY-6;
      await this.box(C-width,top,width,height,palette[0],palette[1],16);
      this.place(status,C-width+(width-status.w)/2,top+(height-status.h)/2,status.w,"left");
      statusBottom=Math.max(statusBottom,top+height);
    }
    this.y=statusBottom+25;
  }
  private async room(height:number){
    if(this.y+height>bottom)await this.start();
    if(this.y+height>bottom)throw new Error("Finance PDF section exceeds printable area");
  }
  async hero(label:string,amount:string,rightLabel?:string,rightValue?:string){
    const a=await this.raster(label,Math.floor(C*.57)-44,21,muted);
    const b=await this.raster(amount,Math.floor(C*.57)-44,48,accent,true);
    const rightW=Math.floor(C*.39)-40;
    const r1=rightLabel?await this.raster(rightLabel,rightW,21,muted,false,this.endAlign):undefined;
    const r2=rightValue?await this.raster(rightValue,rightW,27,ink,true,this.endAlign):undefined;
    const h=Math.max(128,a.h+b.h+56,(r1?.h??0)+(r2?.h??0)+56);
    await this.room(h);
    await this.box(0,this.y,C,h,wash,"#cce4da",18);
    this.place(a,27,this.y+23,Math.floor(C*.57)-44);
    this.place(b,27,this.y+32+a.h,Math.floor(C*.57)-44);
    if(r1&&r2){const y=this.y+(h-r1.h-r2.h-8)/2;this.place(r1,C-rightW-27,y,rightW,this.endAlign);this.place(r2,C-rightW-27,y+r1.h+8,rightW,this.endAlign);}
    this.y+=h+24;
  }
  async details(groups:{title:string;fields:[string,string][]}[]){
    const w=groups.length>1?Math.floor((C-44)/2):C;
    const columns=await Promise.all(groups.map(async group=>({
      heading:await this.raster(group.title,w,22,accent,true),
      fields:await Promise.all(group.fields.map(async ([label,value])=>({a:await this.raster(label,w,19,muted),b:await this.raster(value,w,22,ink,true)})))
    })));
    const height=Math.max(...columns.map(col=>col.heading.h+10+col.fields.reduce((sum,{a,b})=>sum+a.h+b.h+10,0)));
    await this.room(height);
    columns.forEach((col,index)=>{
      const offset=index*(w+44);let y=this.y;
      this.place(col.heading,offset,y,w);y+=col.heading.h+10;
      for(const row of col.fields){this.place(row.a,offset,y,w);y+=row.a.h+2;this.place(row.b,offset,y,w);y+=row.b.h+8;}
    });
    this.y+=height+20;
  }
  private async measuredRows(rows:RecordRow[],labelW:number,valueW:number){
    return Promise.all(rows.map(async row=>{
      const a=await this.raster(row.label,labelW,row.emphasis?24:22,row.emphasis?accent:ink,!!row.emphasis);
      const b=await this.raster(row.value,valueW,row.emphasis?24:22,row.emphasis?accent:ink,!!row.emphasis,this.endAlign);
      const c=row.secondary?await this.raster(row.secondary,labelW,18,muted):undefined;
      return {a,b,c,row,height:Math.max(a.h+(c?c.h+5:0),b.h)+24};
    }));
  }
  async table(title:string,columns:[string,string],rows:RecordRow[]){
    const leftW=Math.floor(C*.70)-35,rightW=C-leftW-55;
    const measured=await this.measuredRows(rows,leftW,rightW);
    const head=await this.raster(title,C,22,accent,true);
    const first=await this.raster(columns[0],leftW,21,"#ffffff",true);
    const second=await this.raster(columns[1],rightW,21,"#ffffff",true,this.endAlign);
    const headerH=Math.max(first.h,second.h)+24;
    const headH=head.h+14+headerH;
    const header=async()=>{
      await this.room(headH);
      this.place(head,0,this.y,C);this.y+=head.h+9;
      await this.box(0,this.y,C,headerH,accent);
      this.place(first,18,this.y+12,leftW);this.place(second,C-rightW-18,this.y+12,rightW,this.endAlign);this.y+=headerH;
    };
    if(measured[0])await this.room(headH+measured[0].height);
    await header();
    for(const row of measured){
      if(this.y+row.height>bottom){await this.start();await header();}
      if(this.y+row.height>bottom)throw new Error("Finance PDF row exceeds printable area");
      this.place(row.a,18,this.y+11,leftW);
      this.place(row.b,C-rightW-18,this.y+11,rightW,this.endAlign);
      if(row.c)this.place(row.c,18,this.y+16+row.a.h,leftW);
      this.y+=row.height;await this.divider(this.y-2);
    }
    this.y+=20;
  }
  async summary(rows:RecordRow[],full=false,title?:string){
    const width=full?C:Math.floor(C*.55),offset=full?0:C-width,labelW=Math.floor(width*.62),valueW=width-labelW-14;
    const measured=await this.measuredRows(rows,labelW,valueW);
    const head=title?await this.raster(title,width,22,accent,true):undefined;
    const height=measured.reduce((sum,row)=>sum+row.height,0)+(head?head.h+12:0);
    await this.room(height);
    if(head){this.place(head,offset,this.y,width);this.y+=head.h+10;}
    for(const row of measured){
      if(row.row.emphasis)await this.divider(this.y,offset,width,accent);
      this.place(row.a,offset,this.y+10,labelW);
      this.place(row.b,offset+width-valueW,this.y+10,valueW,this.endAlign);
      this.y+=row.height;if(!row.row.emphasis)await this.divider(this.y-2,offset,width);
    }
    this.y+=18;
  }
  async transfer(title:string,rows:RecordRow[]){
    const labelW=245,valueW=C-labelW-35;
    const head=await this.raster(title,C,22,accent,true);
    const measured=await this.measuredRows(rows,labelW,valueW);
    const height=head.h+15+measured.reduce((sum,row)=>sum+row.height,0);
    await this.room(height);
    this.place(head,0,this.y,C);this.y+=head.h+12;
    for(const row of measured){this.place(row.a,0,this.y+10,labelW);this.place(row.b,C-valueW,this.y+10,valueW,this.endAlign);this.y+=row.height;}
    this.y+=8;
  }
  async closing(message:string,note?:string){
    const a=await this.raster(message,C,21,accent,true);
    const b=note?await this.raster(note,C,19,muted):undefined;
    await this.room(20+a.h+(b?b.h+6:0));
    await this.divider(this.y);this.y+=12;this.place(a,0,this.y,C);this.y+=a.h+6;
    if(b){this.place(b,0,this.y,C);this.y+=b.h;}
  }
  async finish(){
    const t=labels[this.locale],snapshot=t.snapshot+": "+date(new Date().toISOString());
    const images:Buffer[]=[],runs:PdfTextRun[][]=[];
    for(let i=0;i<this.pages.length;i++){
      this.page=this.pages[i];await this.divider(1625);
      await this.text(snapshot,0,1647,C-200,18,muted);
      await this.text(t.page+" \u2066"+(i+1)+" / "+this.pages.length+"\u2069",C-180,1647,180,18,muted,false,this.endAlign);
      runs.push(this.page.runs);
      images.push(await sharp({create:{width:W,height:H,channels:3,background:"#ffffff"}}).composite(this.page.layers).jpeg({quality:94,chromaSubsampling:"4:4:4"}).toBuffer());
    }
    return imagePdf(images,runs,this.locale);
  }
}

export async function invoicePdf(item:InvoiceDetail,locale:Locale){
  const ar=locale==="ar",t=labels[locale],m=(n:number)=>money(n,item.currency);
  const doc=await FinanceDocument.create(locale,t.invoice,item.invoiceNumber,{label:t[item.state],tone:item.state==="paid"?"success":item.state==="cancelled"?"neutral":"attention"});
  await doc.hero(t.balance,m(item.balanceMinor),t.due,date(item.dueDate));
  await doc.details([{title:ar?"بيانات الطالب ومسؤول السداد":"Rechnungsempfänger",fields:[[ar?t.payer:"Zahler",item.payerName],[t.student,item.studentName],[t.studentNumber,item.studentNumber]]},
    {title:ar?"بيانات الفاتورة":"Rechnungsdaten",fields:[[t.period,month(item.period,locale)],[t.issued,date(item.issuedAt)]]}]);
  await doc.table(t.position,[ar?"البند":"Beschreibung",ar?"المبلغ":"Betrag"],item.lines.map(line=>({label:ar?line.titleAr:line.titleDe,value:m(line.amountMinor)})));
  const adjusted=item.state!=="cancelled"&&item.allocatedMinor+item.balanceMinor!==item.totalMinor;
  const totals:RecordRow[]=[{label:ar?"إجمالي الفاتورة":"Rechnungsbetrag",value:m(item.totalMinor)},{label:ar?"المبلغ المدفوع":"Bereits bezahlt",value:m(-item.allocatedMinor||0)}];
  if(item.state==="cancelled")totals.push({label:ar?"المبلغ الملغى":"Stornierter Betrag",value:m(-(item.totalMinor-item.allocatedMinor)||0)});
  if(adjusted)totals.push({label:t.adjusted,value:m(item.allocatedMinor+item.balanceMinor)});
  totals.push({label:t.balance,value:m(item.balanceMinor),emphasis:true});
  await doc.summary(totals);
  if(item.paymentInstructions&&item.balanceMinor>0&&item.state!=="cancelled"){
    const i=item.paymentInstructions;
    await doc.transfer(t.transfer,[{label:t.beneficiary,value:i.beneficiary},{label:"IBAN",value:i.iban},{label:t.reference,value:i.reference}]);
  }
  await doc.closing(t.thanks,ar?"تعكس هذه الفاتورة حالة السداد حتى التاريخ الموضح أدناه.":"Diese Rechnung zeigt den Zahlungsstand zum unten angegebenen Datum.");
  return doc.finish();
}
export async function receiptPdf(item:ReceiptDetail,locale:Locale){
  const ar=locale==="ar",t=labels[locale],m=(n:number)=>money(n,item.currency);
  const status=item.scope==="staff"?{label:item.state==="allocated"?t.allocatedState:t[item.state],tone:(item.state==="allocated"?"success":item.state==="voided"?"neutral":"attention") as Status["tone"]}:undefined;
  const doc=await FinanceDocument.create(locale,t.receipt,item.receiptNumber,status);
  await doc.hero(t.applied,m(item.appliedMinor),t.received,date(item.receivedDate));
  await doc.details([{title:ar?"بيانات السداد":"Zahlungsdaten",fields:[[t.method,t[item.method]],[t.receiptAmount,m(item.amountMinor)],...(item.scope==="staff"?[[t.active,m(item.activeMinor)] as [string,string]]:[])]}]);
  if(item.refunds?.length)await doc.table(ar?"المبالغ المرتجعة":"Erstattungen",[ar?"تاريخ الاسترداد":"Datum",ar?"المبلغ":"Betrag"],item.refunds.map(refund=>({label:date(refund.refundedDate),value:m(refund.amountMinor)})));
  await doc.table(t.allocations,[ar?"الطالب والفاتورة":"Schüler und Rechnung",ar?"المبلغ":"Betrag"],item.allocations.map(a=>({label:a.studentName+" · "+a.invoiceNumber,secondary:month(a.period,locale)+(a.reversedAt?" · "+t.reversed+" · "+date(a.reversedAt):""),value:m(a.amountMinor)})));
  await doc.summary([{label:t.applied,value:m(item.appliedMinor),emphasis:true}]);
  await doc.closing(t.thanks);
  return doc.finish();
}
export async function cashbookPdf(item:CashbookMonth,locale:Locale){
  const ar=locale==="ar",m=(v:number)=>money(v,item.currency),t=ar?{opening:"رصيد البداية",income:"المقبوضات",expenses:"المصروفات",deposit:"الإيداعات البنكية",refund:"المبالغ المرتجعة",correction:"التصحيحات",closing:"رصيد النهاية",entries:"الحركات"}:{opening:"Anfangsbestand",income:"Einnahmen",expenses:"Ausgaben",deposit:"Bankeinzahlungen",refund:"Erstattungen",correction:"Korrekturen",closing:"Endbestand",entries:"Buchungen"};
  const doc=await FinanceDocument.create(locale,ar?"دفتر الخزنة":"Kassenbuch",month(item.month,locale));
  await doc.hero(t.closing,m(item.closingMinor),t.opening,m(item.openingMinor));
  await doc.summary([{label:t.income,value:m(item.incomeMinor)},{label:t.expenses,value:m(item.expenseMinor)},{label:t.deposit,value:m(item.depositsMinor)},{label:t.refund,value:m(item.refundsMinor)},{label:t.correction,value:m(item.correctionsMinor)},{label:t.closing,value:m(item.closingMinor),emphasis:true}],true,ar?"ملخص الشهر":"Monatsübersicht");
  await doc.table(t.entries,[ar?"البيان والتاريخ":"Buchung und Datum",ar?"المبلغ":"Betrag"],item.entries.map(e=>({label:(e.reversalOf?t.correction+" · ":"")+e.description,secondary:date(e.date),value:m(e.signedMinor)})));
  return doc.finish();
}

export function pdfResponse(body:Buffer,filename:string){
  return new Response(new Uint8Array(body),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="'+filename.replace(/[^A-Za-z0-9_.-]/g,"_")+'.pdf"',"X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store"}});
}
