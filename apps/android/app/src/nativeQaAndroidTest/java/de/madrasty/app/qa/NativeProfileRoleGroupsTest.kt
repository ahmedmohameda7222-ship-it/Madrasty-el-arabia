package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.view.WindowInsets
import android.view.inspector.WindowInspector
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

class NativeProfileRoleGroupsTest {
 @get:Rule val compose=createComposeRule()
 private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
 private val context get()=instrumentation.targetContext
 private fun capture(stage:String){
  compose.waitForIdle();instrumentation.waitForIdleSync()
  val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
  val resolver=context.contentResolver
  val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
   put(MediaStore.MediaColumns.DISPLAY_NAME,"native-w19-profile-$stage.png")
   put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
   put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
   put(MediaStore.MediaColumns.IS_PENDING,1)
  }))
  try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}
  finally{bitmap.recycle()}
 }
 @Test fun nativeW19ProfileRoleGroups(){
  assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
  assertEquals("de.madrasty.app.nativeqa",context.packageName)
  assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
  val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
  val item=fixture.getJSONObject("w19")
  val first=item.getJSONObject("first");val second=item.getJSONObject("second")
  val student=second.getString("id")
  val metadata=item.getJSONObject("metadata")
  val child=item.getString("child")
  val nav=SchoolNavigation().apply{switchRoot(SchoolTab.Students)}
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
   // Acquire the exact visible enabled node after IME/scope transitions. Never
   // repeat the actual touch; all failing geometry/authority assertions remain.
   compose.waitUntil(25_000){runCatching{if(!node.isDisplayed())node.performScrollTo();node.assertIsDisplayed().assertIsEnabled();true}.getOrDefault(false)}
   node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
  }
  fun settleIme(){
   var hiddenSince:Long?=null
   compose.waitUntil(12_000){
    var stable=false
    instrumentation.runOnMainSync{
     val focused=WindowInspector.getGlobalWindowViews().filter{it.hasWindowFocus()&&it.rootWindowInsets!=null}
     val ime=WindowInsets.Type.ime()
     val visible=focused.filter{it.rootWindowInsets?.isVisible(ime)==true||it.rootWindowInsets?.getInsets(ime)?.bottom!=0}
     visible.forEach{it.windowInsetsController?.hide(ime)}
     val now=SystemClock.elapsedRealtime()
     if(focused.isEmpty()||visible.isNotEmpty())hiddenSince=null else if(hiddenSince==null)hiddenSince=now
     stable=hiddenSince?.let{now-it>=450}==true
    }
    stable
   }
  }
  fun heading(label:String)=hasText(label,substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
  fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
  fun denied(path:String,status:Int){
   try{read(path);fail("Out-of-scope request succeeded")}catch(error:HttpFailure){assertEquals(status,error.status)}
  }
  try{
   compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
    model.session?.let{SchoolWorkspace(model,it,nav)}
   }}}}
   signIn("admin",Persona.Admin)
   compose.runOnIdle{nav.switchRoot(SchoolTab.Students)}
   val search=hasSetTextAction() and hasText("Nach Name, Schülernummer oder Erziehungsberechtigten suchen",substring=false)
   shown(search).performTextReplacement(item.getString("query"))
   androidx.test.espresso.Espresso.closeSoftKeyboard();settleIme()
   val rows=hasTestTag("native-student-directory-row")
   // The compact directory resolves the debounced authorized query without
   // a redundant search button.
   compose.waitUntil(25_000){compose.onAllNodes(rows and isEnabled()).fetchSemanticsNodes().size==2}
   exact(rows and hasText(isolate(first.getString("displayName")),substring=false)).assertExists()
   exact(rows and hasText(isolate(second.getString("displayName")),substring=false)).assertExists()
   compose.onNodeWithText("Suchen",substring=false).assertDoesNotExist()
   compose.waitUntil(25_000){compose.onAllNodes(rows and isEnabled()).fetchSemanticsNodes().size==2}
   exact(rows and hasText(isolate(first.getString("displayName")),substring=false)).assertExists()
   tap(exact(rows and hasText(isolate(second.getString("displayName")),substring=false)))
   shown(heading(isolate(second.getString("displayName"))))
   val academic=shown(heading("Schule"))
   val finance=exact(heading("Finanzen und Teilnahme"))
   val monitor=action("Schülerakte")
   val confirmed=read("/school/students/$student").getJSONObject("data")
   assertEquals(second.getString("studentNumber"),confirmed.getString("studentNumber"))
   assertEquals(metadata.getString("officialNumber"),confirmed.getString("officialNumber"))
   assertEquals(metadata.getString("nationality"),confirmed.getString("nationality"))
   shown(hasText(metadata.getString("officialNumber"),substring=true))
   shown(hasText(metadata.getString("nationality"),substring=true))
   capture("admin-official-nationality")
   assertEquals(item.getString("classId"),confirmed.getJSONObject("currentClass").getString("id"))
   assertTrue(academic.getUnclippedBoundsInRoot().top<monitor.getUnclippedBoundsInRoot().top)
   assertTrue(monitor.getUnclippedBoundsInRoot().top<finance.getUnclippedBoundsInRoot().top)
   capture("admin-grouped-actions")
   compose.onAllNodesWithTag("native-student-editor").assertCountEquals(0)
   tap(action("Bearbeiten"))
   val metadataToggle=action("Weitere Schülerdaten (optional)")
   tap(metadataToggle)
   fun metadataField(label:String)=shown(hasText(label,substring=false) and hasSetTextAction())
   shown(hasText("Offizielle Schülernummer",substring=false)).assertTextContains(metadata.getString("officialNumber")).assertIsNotEnabled()
   metadataField("Staatsangehörigkeit").assertTextContains(metadata.getString("nationality"))
   metadataField("Name des Vaters (unbestätigt)").assertTextContains(metadata.getString("rawFatherName"))
   metadataField("Name der Mutter (unbestätigt)").assertTextContains(metadata.getString("rawMotherName"))
   metadataField("Adresse (unbestätigt)").assertTextContains(metadata.getString("rawAddress"))
   metadataField("Originale E-Mail-Angaben (unbestätigt)").assertTextContains(metadata.getString("rawContactEmails"))
   metadataField("Originale Telefonangaben (unbestätigt)").assertTextContains(metadata.getString("rawContactPhones"))
   val emails=metadataField("Bestätigte Kontakt-E-Mails (eine pro Zeile, kein Login)")
   val emailValues=metadata.getJSONArray("contactEmails")
   for(index in 0 until emailValues.length())emails.assertTextContains(emailValues.getString(index),substring=true)
   val phones=metadataField("Bestätigte Kontakttelefone (eines pro Zeile)")
   val phoneValues=metadata.getJSONArray("contactPhones")
   for(index in 0 until phoneValues.length())phones.assertTextContains(phoneValues.getString(index),substring=true)
   capture("admin-contact-metadata")
   tap(metadataToggle)
   tap(action("Abbrechen"))
   tap(monitor)
   compose.waitUntil(25_000){nav.page==WorkspacePage.StudentMonitor(item.getString("classId"),student)}
   shown(hasText(isolate(second.getString("displayName")),substring=false))
   instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
   compose.waitUntil(25_000){nav.page==WorkspacePage.Family(student=student)}
   shown(heading(isolate(second.getString("displayName"))))
   instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
   compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Students}
   shown(search).assertTextContains(item.getString("query"))
   // The remounted list must perform and finish a fresh authorized read of the
   // retained query; do not assume rows are ready just because the field exists.
   compose.waitUntil(25_000){compose.onAllNodes(rows and isEnabled()).fetchSemanticsNodes().size==2}
   exact(rows and hasText(isolate(first.getString("displayName")),substring=false)).assertExists()
   exact(rows and hasText(isolate(second.getString("displayName")),substring=false)).assertExists()
   capture("admin-directory-restored")
   shown(search).performTextReplacement(metadata.getString("officialNumber"))
   androidx.test.espresso.Espresso.closeSoftKeyboard();settleIme()
   compose.waitUntil(25_000){compose.onAllNodes(rows and isEnabled()).fetchSemanticsNodes().size==1}
   exact(rows and hasText(isolate(second.getString("displayName")),substring=false)).assertExists()
   compose.onNodeWithText("Suchen",substring=false).assertDoesNotExist()
   compose.waitUntil(25_000){compose.onAllNodes(rows and isEnabled()).fetchSemanticsNodes().size==1}
   exact(rows and hasText(isolate(second.getString("displayName")),substring=false)).assertExists()
   signOut()
   signIn("guardian-de",Persona.Guardian)
   compose.runOnIdle{nav.switchRoot(SchoolTab.Children);nav.child=child}
   shown(hasText(item.getString("childOfficial"),substring=true))
   val own=read("/me/children/$child").getJSONObject("data")
   assertEquals(item.getString("childOfficial"),own.getString("officialNumber"))
   for(field in listOf("nationality","rawFatherName","rawMotherName","rawAddress","rawContactEmails","rawContactPhones","contactEmails","contactPhones"))assertFalse(own.has(field))
   compose.onNodeWithText(metadata.getString("nationality"),substring=true).assertDoesNotExist()
   capture("guardian-official-only")
   val quick=shown(heading("Schnellzugriff"))
   val homework=action("Hausaufgaben")
   val excuse=action("Abwesenheit entschuldigen")
   val bills=action("Finanzen")
   val progress=exact(heading("Lernfortschritt"))
   assertTrue(quick.getUnclippedBoundsInRoot().top<homework.getUnclippedBoundsInRoot().top)
   assertTrue(homework.getUnclippedBoundsInRoot().top<excuse.getUnclippedBoundsInRoot().top)
   assertTrue(excuse.getUnclippedBoundsInRoot().top<bills.getUnclippedBoundsInRoot().top)
   assertTrue(bills.getUnclippedBoundsInRoot().top<progress.getUnclippedBoundsInRoot().top)
   capture("guardian-priority-actions")
   denied("/school/students/$child",403)
   denied("/school/monitor/classes/"+item.getString("classId")+"/students/$child",403)
   tap(homework)
   compose.waitUntil(25_000){nav.page==WorkspacePage.Homework(child)}
   instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
   compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.child==child}
   shown(heading("Schnellzugriff"))
   signOut()
   signIn("teacher",Persona.Teacher)
   compose.runOnIdle{nav.open(WorkspacePage.Report(child))}
   compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
   val report=item.getJSONObject("reportStudent")
   val actual=read("/academics/reports/students/$child?from="+item.getString("day")+"&to="+item.getString("day")).getJSONObject("data")
   assertEquals(report.getString("displayName"),actual.getJSONObject("student").getString("displayName"))
   assertEquals(item.getString("childOfficial"),actual.getJSONObject("student").getString("officialNumber"))
   denied("/school/students/$child",403)
   denied("/school/monitor/classes/"+item.getString("classId")+"/students/$child",403)
   compose.runOnIdle{nav.open(WorkspacePage.Unterricht())}
   compose.waitUntil(25_000){nav.page==WorkspacePage.Unterricht()}
   shown(hasText("Unterricht",substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
   capture("teacher-authorized-unterricht")
   val other=item.getString("other")
   denied("/academics/reports/students/$other?from="+item.getString("day")+"&to="+item.getString("day"),404)
   compose.runOnIdle{nav.replace(WorkspacePage.Report(other))}
   compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
   compose.onNodeWithText("Klassen im Bericht:",substring=true).assertDoesNotExist()
   compose.onNodeWithText("Zahlungspflichtige Person",substring=false).assertDoesNotExist()
  }finally{
   if(model.session!=null)signOut()
   instrumentation.runOnMainSync{store.clear()}
  }
 }
}
