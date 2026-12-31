package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsProperties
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

class NativeStaffAssignmentDayTest {
 @get:Rule val compose=createComposeRule()
 private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
 private val context get()=instrumentation.targetContext
 private fun capture(stage:String){
  compose.waitForIdle();instrumentation.waitForIdleSync()
  val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
  val resolver=context.contentResolver
  val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
   put(MediaStore.MediaColumns.DISPLAY_NAME,"native-w15-assignment-$stage.png")
   put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
   put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
   put(MediaStore.MediaColumns.IS_PENDING,1)
  }))
  try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}
  finally{bitmap.recycle()}
 }
 @Test fun nativeW15StaffAssignmentStatus(){
  assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
  assertEquals("de.madrasty.app.nativeqa",context.packageName)
  assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
  val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
  val item=fixture.getJSONObject("w15")
  val target=item.getJSONObject("target")
  val staffId=target.getString("id")
  val name=target.getString("displayName")
  val day=item.getString("day")
  val tomorrow=item.getString("tomorrow")
  val attendance="/attendance/classes/"+item.getString("classId")+"/days/"
  val nav=SchoolNavigation()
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
  fun tap(node:SemanticsNodeInteraction){if(!node.isDisplayed())node.performScrollTo();node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}}
  fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
  fun denied(path:String,status:Int){
   try{read(path);fail("Out-of-scope request succeeded")}catch(error:HttpFailure){assertEquals(status,error.status)}
  }
  fun staffState(expected:String){
   val rows=read("/school/staff?limit=100").getJSONArray("data")
   val row=(0 until rows.length()).map(rows::getJSONObject).single{it.getString("id")==staffId}
   val status=row.getJSONObject("assignmentToday")
   assertEquals(day,status.getString("asOf"));assertEquals(expected,status.getString("state"))
  }
  val row=hasText(isolate(name),substring=false) and hasClickAction() and isEnabled()
  try{
   compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{ model.session?.let{SchoolWorkspace(model,it,nav)} }}}}
   signIn("admin",Persona.Admin)
   compose.runOnIdle{nav.open(WorkspacePage.Assignments())}
   staffState("missing")
   val missing=shown(row)
   missing.assertTextContains("Keine Zuordnung am",substring=true)
   missing.assertTextContains(de.madrasty.app.ui.formatSchoolDate(day,java.util.Locale.GERMAN),substring=true)
   capture("missing")
   tap(missing)
   tap(action("Zuordnung vervollständigen"))
   val mode=exact(hasText("Klasseneinsätze",substring=false) and hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
   mode.assertIsSelected()
   val profiles=shown(hasText("Mitarbeitende",substring=false) and hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
   val tabA=profiles.fetchSemanticsNode().boundsInRoot;val tabB=mode.fetchSemanticsNode().boundsInRoot
   assertTrue(tabA.width>0f&&tabB.width>0f&&kotlin.math.abs(tabA.top-tabB.top)<2f&&kotlin.math.abs(tabA.width-tabB.width)<2f)
   shown(hasTestTag("staff-assignment-context-name") and hasText(isolate(name),substring=false))
   val years=read("/school/years").getJSONArray("data")
   val active=(0 until years.length()).map(years::getJSONObject).single{it.getString("state")=="active"}
   val display=de.madrasty.app.ui.formatSchoolDate(active.getString("startsOn"),java.util.Locale.GERMAN)+" – "+de.madrasty.app.ui.formatSchoolDate(active.getString("endsExclusive"),java.util.Locale.GERMAN)
   val yearSelector=hasTestTag("assignment-year-selector") and hasClickAction() and isEnabled()
   val readyYear=shown(yearSelector)
   readyYear.assertTextContains(isolate(display),substring=false)
   tap(readyYear)
   val selectedYear=shown(hasText(isolate(display),substring=false) and hasClickAction() and isSelected())
   selectedYear.assertIsSelected();tap(selectedYear)
   val classSelector=hasTestTag("assignment-class-selector") and hasClickAction() and isEnabled()
   shown(classSelector).assertTextContains("Klasse auswählen",substring=false)
   shown(yearSelector).assertTextContains(isolate(display),substring=false)
   capture("correction")
   val primary=item.getJSONObject("primary")
   val body=JSONObject().put("staffId",staffId).put("from",day).put("untilExclusive",tomorrow).put("revision",primary.getInt("revision"))
      .put("capabilities",org.json.JSONArray(listOf("attendance.read","attendance.mark")))
   // Actual signed synthetic API mutation, not a fabricated fixture response.
   runBlocking(Dispatchers.Main.immediate){model.schoolRequest("/school/assignments/"+primary.getString("id")+"/substitutes",body,"POST",java.util.UUID.randomUUID().toString())}
   staffState("assigned")
   tap(action("Mitarbeitende"))
   val assigned=shown(row)
   assigned.assertTextContains(isolate(name),substring=false)
   compose.onAllNodes(row and hasText("Keine Zuordnung am",substring=true)).assertCountEquals(0)
   tap(assigned)
   compose.onNodeWithText("Zuordnung vervollständigen",substring=false).assertDoesNotExist()
   capture("assigned")
   signOut();signIn("substitute",Persona.Teacher)
   denied("/school/staff?limit=100",403);read(attendance+day);denied(attendance+tomorrow,404)
   signOut();signIn("guardian-de",Persona.Guardian)
   denied("/school/staff?limit=100",403)
  }finally{if(model.session!=null)signOut();instrumentation.runOnMainSync{store.clear()}}
 }
}
