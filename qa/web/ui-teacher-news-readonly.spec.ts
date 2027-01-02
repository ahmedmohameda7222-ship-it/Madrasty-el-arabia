import {randomUUID} from "node:crypto";
import {test,expect} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

test("Teacher read-only Aktuelles combines exact authorized news and announcements with no authoring or duplicate index",async({page,context})=>{
  test.setTimeout(60_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher"),
      parent=await school.bearer("guardian-de","guardian"),outside=await school.bearer("guardian-other","guardian");
    const {apple,berry}=await setUpCalendar(school,admin);
    const text="Ein vollständiger Bericht. ".repeat(16)+"Letzter Satz des vollständigen Berichts.";
    const nonce=randomUUID().slice(0,8),copies=(title:string)=>({de:{title,body:text},ar:{title,body:"خبر اختبار"}});
    const make=async(classId:string|null,title:string,publish:boolean)=>{
      const saved=(await fixtureApi(school,"/news",{token:admin,persona:"admin",method:"POST",key:randomUUID(),status:201,body:{audience:classId?{kind:"class",classId}:{kind:"school"},sourceLocale:"de",copy:copies(title)}})).payload.data;
      if(!publish)return saved;
      return (await fixtureApi(school,"/news/"+saved.id,{token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{action:"publish",revision:saved.revision}})).payload.data;
    };
    const own=await make(apple.id,`QA relevant ${nonce}`,true),foreign=await make(berry.id,`QA unrelated ${nonce}`,true),
      draft=await make(apple.id,`QA draft ${nonce}`,false);
    const broadcastCopy=copies(`QA announcement ${nonce}`);
    const preview=(await fixtureApi(school,"/broadcasts/preview",{token:admin,persona:"admin",method:"POST",status:201,body:{audience:{kind:"all_teachers"},copy:broadcastCopy}})).payload.data;
    const announcement=(await fixtureApi(school,"/broadcasts",{token:admin,persona:"admin",method:"POST",key:randomUUID(),status:201,body:{previewId:preview.previewId}})).payload.data;
    for(const id of [draft.id,foreign.id])await fixtureApi(school,"/news/"+id,{token:teacher,persona:"teacher",status:404});
    await fixtureApi(school,"/news?view=managed",{token:teacher,persona:"teacher",status:403});
    await fixtureApi(school,"/news",{token:teacher,persona:"teacher",method:"POST",key:randomUUID(),status:403,body:{audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:copies("Denied")}});
    await fixtureApi(school,"/news/"+own.id,{token:teacher,persona:"teacher",method:"PATCH",key:randomUUID(),status:403,body:{action:"withdraw",revision:own.revision}});
    await fixtureApi(school,"/broadcasts/preview",{token:teacher,persona:"teacher",method:"POST",status:403,body:{audience:{kind:"class_guardians",classId:apple.id},copy:broadcastCopy}});
    const feed=(await fixtureApi(school,"/comms/feed?limit=100&locale=de&filter=all",{token:teacher,persona:"teacher"})).payload.data;
    expect(feed.find((item:{id:string})=>item.id===own.id)).toMatchObject({kind:"news",body:text,canManage:false,document:null});
    expect(feed.find((item:{id:string})=>item.id===announcement.publicationId)).toMatchObject({kind:"announcement",canManage:false});
    expect(feed.some((item:{id:string})=>[foreign.id,draft.id].includes(item.id))).toBe(false);
    await fixtureApi(school,"/news/"+own.id,{token:parent,persona:"guardian",status:200});
    await fixtureApi(school,"/news/"+own.id,{token:outside,persona:"guardian",status:404});
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    ]);
    await page.goto("/de/school/home");
    await page.getByRole("link",{name:"Alle ansehen",exact:true}).click();
    await expect(page).toHaveURL(/\/school\/more\/updates$/);
    const root=page.locator("[data-teacher-feed=true]");
    const newsCard=root.locator(".comms-feed-card").filter({hasText:`QA relevant ${nonce}`});
    await expect(newsCard.locator("p")).toHaveText(text);
    await expect(root.locator(".comms-feed-card").filter({hasText:`QA announcement ${nonce}`})).toHaveCount(1);
    await expect(root.locator(".comms-feed-filters")).toHaveCount(0);
    await expect(root.getByRole("button",{name:"Veröffentlichen & verwalten"})).toHaveCount(0);
    for(const old of ["/de/school/more/news?view=managed","/de/school/more/news?create=1","/de/school/more/broadcasts"]){
      await page.goto(old);await expect(page).toHaveURL(/\/school\/more\/updates$/);await expect(newsCard).toBeVisible();
    }
    await page.goto("/de/school/more/news?item="+own.id);
    const detail=page.locator(".comms-news-detail[data-news-detail-ready=true]");
    await expect(detail.getByText(text,{exact:true})).toBeVisible();await expect(detail.getByRole("button",{name:"Bearbeiten"})).toHaveCount(0);
  }finally{await school.close();}
});
