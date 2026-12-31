package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.Role
import de.madrasty.app.ui.formatMoney
import de.madrasty.app.ui.formatSchoolDate
import java.util.Locale
import androidx.compose.ui.test.*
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
  val amount=formatMoney(visible.getLong("balanceMinor"),visible.getString("currency"),Locale.GERMAN)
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
    tap(exact(radio and hasText(choices.getValue(id),substring=true) and isEnabled()))
   }
   compose.waitUntil(25_000){nav.child==id}
  }
  fun summaryPart(tag:String,value:String){
   val key=hasTestTag("home-summary-"+tag)
   val text=hasText(value,substring=true) and (key or hasAnyAncestor(key))
   compose.waitUntil(25_000){compose.onAllNodes(text,useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()}
  }
  fun assertDueOrder(order:List<String>){
   val positions=order.map{part->compose.onNodeWithTag("home-summary-"+part,useUnmergedTree=true).fetchSemanticsNode().positionInRoot.y}
   assertTrue(positions.zipWithNext().all{(first,next)->first<next})
  }
  fun firstVisible(){
   assertEquals(firstId,nav.child)
   summaryPart("attendance","Anwesend")
   summaryPart("count",": 2")
   summaryPart("notice","Prüfungstermin")
   summaryPart("homework",work.getString("title"))
   summaryPart("homework",formatSchoolDate(work.getString("dueOn"),Locale.GERMAN))
   summaryPart("exam",exam.getString("title"))
   summaryPart("exam",formatSchoolDate(exam.getString("date"),Locale.GERMAN))
   summaryPart("fee","Keine sichtbare offene Rechnung")
   assertDueOrder(if(work.getString("dueOn")<=exam.getString("date"))listOf("homework","exam","fee") else listOf("exam","homework","fee"))
  }
  fun secondVisible(){
   assertEquals(secondId,nav.child)
   summaryPart("attendance","Nicht erfasst")
   summaryPart("count",": 1")
   compose.onAllNodesWithTag("home-summary-notice",useUnmergedTree=true).assertCountEquals(0)
   summaryPart("homework","Keine kommende Hausaufgabe")
   summaryPart("exam","Keine kommende Prüfung")
   summaryPart("fee",amount)
   summaryPart("fee",formatSchoolDate(visible.getString("dueDate"),Locale.GERMAN))
   assertDueOrder(listOf("fee","homework","exam"))
   compose.onAllNodesWithText(work.getString("title"),substring=true,useUnmergedTree=true).assertCountEquals(0)
   compose.onAllNodesWithText(exam.getString("title"),substring=true,useUnmergedTree=true).assertCountEquals(0)
  }
  fun scrollSummary(){
   val node=exact(hasTestTag("home-summary-attendance"));if(!node.isDisplayed())node.performScrollTo()
   node.assertIsDisplayed()
  }
  try{
   compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{ model.session?.let{SchoolWorkspace(model,it,nav)} }}}}
   signIn("guardian-ar",Persona.Guardian)
   compose.runOnIdle{nav.switchRoot(SchoolTab.Home)}
   val linked=children();assertTrue(firstId in linked&&secondId in linked)
   // The native runner has already drained real pending communication events.
   // Assert the exact server-authorized most recent notice before testing its
   // rendered label, differentiating fixture ordering from UI failure.
   val home=read("/me/children?limit=100&home=1").getJSONArray("data")
   val confirmed=(0 until home.length()).map(home::getJSONObject).associate{it.getString("id") to it.getJSONObject("homeSummary")}
   assertEquals("exam_scheduled",confirmed.getValue(firstId).getJSONObject("recentChildNotice").getString("template"))
   assertTrue(confirmed.getValue(secondId).isNull("recentChildNotice"))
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
   secondVisible();scrollSummary();capture("second-after-release")
   // The server-authorized account feed is separate from the selected-child summary.
   // Its broadcast sender uses the institutional identity; news shows the channel.
   val announcement=item.getJSONObject("announcement");val news=item.getJSONObject("news")
   for((entry,label) in listOf(announcement to "Schulverwaltung",news to "Schulnachrichten")){
    val source=hasTestTag("home-update-source-"+entry.getString("id")) and hasText(label,substring=false)
    shown(source)
   }
   capture("official-update-sources")
   pick(firstId,linked);firstVisible();scrollSummary();capture("first-before-revocation")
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
   secondVisible();scrollSummary();capture("second-recovered")
   assertTrue(marker("finished").createNewFile())
  }finally{
   if(!marker("release").exists())marker("release").createNewFile()
   if(model.session!=null)signOut()
   instrumentation.runOnMainSync{store.clear()}
  }
 }
}
