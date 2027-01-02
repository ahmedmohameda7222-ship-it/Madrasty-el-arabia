package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.Role
import java.util.Locale
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import androidx.compose.ui.test.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeChildHomeSummaryTest {
 @get:Rule val compose=createComposeRule()
 private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
 private val context get()=instrumentation.targetContext
 private fun capture(stage:String){
  compose.waitForIdle();instrumentation.waitForIdleSync()
  val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
  val resolver=context.contentResolver
  val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
   put(MediaStore.MediaColumns.DISPLAY_NAME,"native-w06-child-home-$stage.png")
   put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
   put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
   put(MediaStore.MediaColumns.IS_PENDING,1)
  }))
  try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}
  finally{bitmap.recycle()}
 }
 @Test fun nativeW06ChildHomeRapidSwitch(){
  assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
  assertEquals("de.madrasty.app.nativeqa",context.packageName)
  assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
  val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
  val item=fixture.getJSONObject("w06")
  val first=item.getJSONObject("first");val second=item.getJSONObject("second")
  val firstId=first.getString("id");val secondId=second.getString("id")
  val work=item.getJSONObject("work")
  val exam=item.getJSONObject("exam")
  val visible=item.getJSONObject("visible")
  fun marker(stage:String)=context.filesDir.resolve("native-qa-child-home-"+stage)
  listOf("armed","ready","release","released","finished").forEach{assertFalse(marker(it).exists())}
  val nav=SchoolNavigation().apply{switchRoot(SchoolTab.Home)}
  val store=ViewModelStore()
  lateinit var model:IdentityViewModel
  instrumentation.runOnMainSync{
   model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
  }
  fun signIn(principal:String,persona:Persona){
   val email=fixture.getJSONObject("emails").getString(principal)
   check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
   instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
   compose.waitUntil(45_000){!model.pending&&model.session?.actor?.persona==persona}
   assertNull(model.failure)
  }
  fun signOut(){
   instrumentation.runOnMainSync{model.signOut(false)}
   compose.waitUntil(30_000){!model.pending&&model.session==null}
  }
  fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
   compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
   return compose.onNode(match)
  }
  fun action(label:String)=exact(hasText(label,substring=false) and hasClickAction() and isEnabled())
  fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
   val node=exact(match);if(!node.isDisplayed())node.performScrollTo()
   return node.assertIsDisplayed()
  }
  fun tap(node:SemanticsNodeInteraction){
   // The Material modal may expose semantics before its opening animation
   // finishes. Await exact actionable geometry, then issue one real touch.
   compose.waitUntil(25_000){runCatching{if(!node.isDisplayed())node.performScrollTo();node.assertIsDisplayed().assertIsEnabled();true}.getOrDefault(false)}
   node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
  }
  fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
  fun children():Map<String,String>{
   val rows=read("/me/children?limit=100").getJSONArray("data")
   return (0 until rows.length()).map(rows::getJSONObject).associate{it.getString("id") to it.getString("displayName")}
  }
  val radio=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton)
  fun pick(id:String,choices:Map<String,String>){
   compose.waitUntil(25_000){nav.child in choices.keys}
   if(nav.child!=id){
    val current=choices.getValue(requireNotNull(nav.child))
    tap(exact(hasText(isolate(current),substring=true) and hasClickAction() and isEnabled()))
    val choice=exact(radio and hasText(choices.getValue(id),substring=true) and isEnabled())
    val classDetails=read("/me/children?limit=100").getJSONArray("data")
    val className=(0 until classDetails.length()).map(classDetails::getJSONObject).first{it.getString("id")==id}.getJSONObject("currentClass").getString("nameDe")
    choice.assert(hasText(className,substring=true))
    compose.onAllNodes(radio and hasText("Kommende Aufgaben",substring=true)).assertCountEquals(0)
    tap(choice)
   }
   compose.waitUntil(25_000){nav.child==id}
  }
  fun assertHomeMinimal(id:String){
   assertEquals(id,nav.child)
   val name=if(id==firstId)first.getString("displayName")else second.getString("displayName")
   shown(hasText(isolate(name),substring=true))
   compose.onAllNodesWithText("Schnellzugriff",substring=false,useUnmergedTree=true).assertCountEquals(0)
   for(part in listOf("attendance","homework","exam","fee","count","notice"))
    compose.onAllNodesWithTag("home-summary-$part",useUnmergedTree=true).assertCountEquals(0)
   for(label in listOf("Hausaufgaben","Prüfungen","Finanzen","Abwesenheit entschuldigen"))
    compose.onAllNodesWithText(label,substring=false,useUnmergedTree=true).assertCountEquals(0)
   compose.onAllNodesWithText(work.getString("title"),substring=true,useUnmergedTree=true).assertCountEquals(0)
   compose.onAllNodesWithText(exam.getString("title"),substring=true,useUnmergedTree=true).assertCountEquals(0)
  }
  fun firstVisible()=assertHomeMinimal(firstId)
  fun assertCurrentTimetable(id:String){
   val tag=hasTestTag("guardian-home-timetable-$id")
   shown(tag);shown(hasText("Wochenplan",substring=false) and hasClickAction() and isEnabled() and hasAnyAncestor(tag))
  }
  fun secondVisible(){assertHomeMinimal(secondId);assertCurrentTimetable(secondId)}
  fun scrollHome(){assertCurrentTimetable(requireNotNull(nav.child));shown(hasText("Unterricht heute",substring=false))}
  fun verifyKinderActions(id:String){
   tap(action("Kinder"));compose.waitUntil(25_000){nav.tab==SchoolTab.Children&&nav.child==id}
   for((label,target) in listOf(
    "Hausaufgaben" to WorkspacePage.Homework(id),"Prüfungen" to WorkspacePage.Exams(id),
    "Abwesenheit entschuldigen" to WorkspacePage.Excuse(id),"Anwesenheitsverlauf" to WorkspacePage.AttendanceHistory(child=id),
    "Finanzen" to WorkspacePage.FinanceReport(student=id))){
     tap(action(label));compose.waitUntil(25_000){nav.page==target||target is WorkspacePage.FinanceReport&&(nav.page as? WorkspacePage.FinanceReport)?.student==id}
     if(id==firstId&&label=="Hausaufgaben")shown(hasText(work.getString("title"),substring=true))
     if(id==firstId&&label=="Prüfungen")shown(hasText(exam.getString("title"),substring=true))
     instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
     compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children&&nav.child==id}
   }
   tap(action("Start"));compose.waitUntil(25_000){nav.tab==SchoolTab.Home&&nav.child==id}
   assertHomeMinimal(id)
  }
  try{
   compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{ model.session?.let{SchoolWorkspace(model,it,nav)} }}}}
   signIn("guardian-ar",Persona.Guardian)
   compose.runOnIdle{nav.switchRoot(SchoolTab.Home)}
   val linked=children();assertTrue(firstId in linked&&secondId in linked)
   // The native runner has already drained real pending communication events.
   // Preserve the actual server-authorized summary contract even though the
   // owner removed its Home presentation; the destinations now own these facts.
   val home=read("/me/children?limit=100&home=1").getJSONArray("data")
   val confirmed=(0 until home.length()).map(home::getJSONObject).associate{it.getString("id") to it.getJSONObject("homeSummary")}
   val a=confirmed.getValue(firstId);val b=confirmed.getValue(secondId)
   assertEquals("exam_scheduled",a.getJSONObject("recentChildNotice").getString("template"));assertTrue(b.isNull("recentChildNotice"))
   assertEquals(2,a.getInt("visibleItemCount"));assertEquals(1,b.getInt("visibleItemCount"))
   assertEquals("present",a.getJSONObject("attendance").getString("status"));assertEquals("not_recorded",b.getJSONObject("attendance").getString("state"))
   assertEquals(work.getString("id"),a.getJSONObject("homework").getString("id"));assertEquals(work.getString("dueOn"),a.getJSONObject("homework").getString("dueDate"));assertEquals("none",b.getJSONObject("homework").getString("state"))
   assertEquals(exam.getString("id"),a.getJSONObject("exam").getString("id"));assertEquals(exam.getString("date"),a.getJSONObject("exam").getString("date"));assertEquals("none",b.getJSONObject("exam").getString("state"))
   assertEquals("no_visible_open_invoice",a.getJSONObject("fee").getString("state"));assertEquals(visible.getString("id"),b.getJSONObject("fee").getString("id"));assertEquals(visible.getLong("balanceMinor"),b.getJSONObject("fee").getLong("balanceMinor"));assertEquals(visible.getString("dueDate"),b.getJSONObject("fee").getString("dueDate"))
   pick(secondId,linked);secondVisible()
   // Use real tab touches after switching, including a previously browsed sibling.
   verifyKinderActions(secondId)
   pick(firstId,linked);firstVisible()
   verifyKinderActions(firstId)
   pick(secondId,linked);secondVisible()
   // Only the exact A timetable 200 fetched by this real signed UI is held.
   marker("armed").writeText(firstId)
   pick(firstId,linked)
   compose.waitUntil(25_000){marker("ready").isFile}
   firstVisible()
   pick(secondId,linked)
   secondVisible()
   assertFalse(marker("release").exists())
   assertTrue(marker("release").createNewFile())
   compose.waitUntil(25_000){marker("released").isFile}
   assertTrue(marker("released").readText().trim() in setOf("forwarded","aborted"))
   repeat(10){
    compose.waitForIdle()
    assertEquals(secondId,nav.child)
    compose.onAllNodesWithText(work.getString("title"),substring=true,useUnmergedTree=true).assertCountEquals(0)
    compose.onAllNodesWithText(exam.getString("title"),substring=true,useUnmergedTree=true).assertCountEquals(0)
   }
   secondVisible();scrollHome();capture("second-after-release")
   tap(action("Wochenplan"));compose.waitUntil(25_000){(nav.page as? WorkspacePage.Timetable)?.child==secondId}
   instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Home&&nav.child==secondId}
   // The actual signed account feed stays separate from child summary, while
   // the owner-approved Home presentation shows each publication once, with
   // its actual date and complete body instead of source classification.
   val announcement=item.getJSONObject("announcement");val news=item.getJSONObject("news")
   val feed=read("/comms/feed?limit=2&locale=de&filter=all").getJSONArray("data")
   val entries=(0 until feed.length()).map(feed::getJSONObject)
   val formatter=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.GERMAN).withZone(ZoneId.systemDefault())
   for((entry,kind) in listOf(announcement to "announcement",news to "news")){
    val id=entry.getString("id")
    val signed=entries.single{it.getString("id")==id&&it.getString("kind")==kind}
    val copy=entry.getJSONObject("copy").getJSONObject("de")
    assertEquals(copy.getString("title"),signed.getString("title"));assertEquals(copy.getString("body"),signed.getString("body"))
    val tag=hasTestTag("guardian-home-update-$kind-$id")
    shown(tag)
    for(value in listOf(signed.getString("title"),signed.getString("body"),formatter.format(Instant.parse(signed.getString("publishedAt"))))){
     compose.onAllNodes(hasAnyAncestor(tag) and hasText(value,substring=true),useUnmergedTree=true).assertCountEquals(1)
    }
    compose.onAllNodesWithTag("home-update-source-$id",useUnmergedTree=true).assertCountEquals(0)
   }
   val ordered=entries.sortedByDescending{Instant.parse(it.getString("publishedAt"))}.map{entry->
    compose.onNodeWithTag("guardian-home-update-"+entry.getString("kind")+"-"+entry.getString("id"),useUnmergedTree=true).fetchSemanticsNode().positionInRoot.y
   }
   assertTrue(ordered.zipWithNext().all{(first,next)->first<next})
   compose.onAllNodesWithText("Erste Schritte",substring=true,useUnmergedTree=true).assertCountEquals(0)
   compose.onAllNodesWithText("Zuletzt bestätigt",substring=true,useUnmergedTree=true).assertCountEquals(0)
   capture("official-update-sources")
   val all=action("Alle ansehen");all.performScrollTo().assertIsDisplayed().assertHeightIsAtLeast(48.dp);tap(all)
   compose.waitUntil(25_000){nav.page==WorkspacePage.Updates}
   instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Home&&nav.child==secondId}
   pick(firstId,linked);firstVisible();scrollHome();capture("first-before-revocation")
   // Separate real signed Admin action on the newly created fixture link only.
   // No bearer credentials are embedded in the fixture; the original guardian
   // session is signed out and the exact denied route is tested on re-authentication.
   signOut();signIn("admin",Persona.Admin)
   val link=item.getJSONObject("link")
   val revoked=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/school/guardian-links/"+link.getString("id")+"/revoke",
    JSONObject().put("revision",link.getInt("revision")).put("reason","QA exact Native child Home revocation"),"POST",java.util.UUID.randomUUID().toString())).getJSONObject("data")}
   assertEquals("revoked",revoked.getString("state"))
   signOut();signIn("guardian-ar",Persona.Guardian)
   compose.runOnIdle{nav.switchRoot(SchoolTab.Home)}
   val remaining=children();assertFalse(firstId in remaining);assertTrue(secondId in remaining)
   try{read("/me/children/"+firstId);fail("Revoked child remained directly readable")}catch(error:HttpFailure){assertEquals(404,error.status)}
   // If the retained Home selection was revoked, the real recovery picker
   // has a neutral title instead of an old child, and only current choices.
   val fallback=hasClickAction() and hasText("Kind auswählen",substring=true) and isEnabled()
   compose.waitUntil(25_000){nav.child in remaining.keys||compose.onAllNodes(fallback).fetchSemanticsNodes().size==1}
   if(nav.child !in remaining.keys){
    val picker=exact(fallback)
    // A refused selection has no prior child summary or old personal academic values.
    compose.onAllNodesWithTag("home-summary-attendance",useUnmergedTree=true).assertCountEquals(0)
    compose.onAllNodesWithText(work.getString("title"),substring=true,useUnmergedTree=true).assertCountEquals(0)
    compose.onAllNodesWithText(exam.getString("title"),substring=true,useUnmergedTree=true).assertCountEquals(0)
    tap(picker);compose.onAllNodes(radio and hasText(first.getString("displayName"),substring=true)).assertCountEquals(0)
    tap(exact(radio and hasText(second.getString("displayName"),substring=true) and isEnabled()))
   }else pick(secondId,remaining)
   compose.waitUntil(25_000){nav.child==secondId}
   secondVisible();scrollHome();capture("second-recovered")
   assertTrue(marker("finished").createNewFile())
  }finally{
   if(!marker("release").exists())marker("release").createNewFile()
   if(model.session!=null)signOut()
   instrumentation.runOnMainSync{store.clear()}
  }
 }
}
