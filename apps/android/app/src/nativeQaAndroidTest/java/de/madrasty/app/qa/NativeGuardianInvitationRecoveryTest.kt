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

class NativeGuardianInvitationRecoveryTest {
 @get:Rule val compose=createComposeRule()
 private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
 private val context get()=instrumentation.targetContext
 private fun capture(stage:String){
  compose.waitForIdle();instrumentation.waitForIdleSync()
  val bitmap=captureStableAppOwnedRaster(instrumentation,context.packageName,stage)
  val resolver=context.contentResolver
  val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
   put(MediaStore.MediaColumns.DISPLAY_NAME,"native-w04-invite-$stage.png")
   put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
   put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
   put(MediaStore.MediaColumns.IS_PENDING,1)
  }))
  try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}
  finally{bitmap.recycle()}
 }
 @Test fun nativeW04InvitationRecovery()=runRecovery(false)
 @Test fun nativeW04BouncedInvitationRecovery()=runRecovery(true)
 private fun runRecovery(expectBounce:Boolean){
  assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
  assertEquals("de.madrasty.app.nativeqa",context.packageName)
  assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
  val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
  val item=fixture.getJSONObject("w04")
  val guardian=item.getString("guardian")
  val email=item.getString("email")
  val path="/school/guardians/$guardian/invitations"
  val children=item.getJSONArray("children")
  val nav=SchoolNavigation()
  val store=ViewModelStore()
  lateinit var model:IdentityViewModel
  instrumentation.runOnMainSync{
   model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
  }
  fun signIn(principal:String,persona:Persona){
   val address=fixture.getJSONObject("emails").getString(principal)
   check(address.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
   instrumentation.runOnMainSync{model.signIn(address,fixture.getString("password"))}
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
  fun rows()=read(path).getJSONArray("data")
  fun transport(row:JSONObject)=when(row.getString("delivery")){
   "ready"->"Zum Versand vorbereitet";"queued"->"Versand eingeplant"
   "sent"->"Versand bestätigt, Zustellung nicht bestätigt";"bounced"->"Einladung konnte nicht zugestellt werden"
   else->error("Unexpected actual invitation transport")
  }
  fun unchangedChildren(){
   for(i in 0 until children.length()){
    val before=children.getJSONObject(i)
    val current=read("/school/students/"+before.getString("id")).getJSONObject("data")
    assertEquals(before.getString("studentNumber"),current.getString("studentNumber"))
    assertEquals(before.getInt("revision"),current.getInt("revision"))
    assertEquals(before.getJSONObject("currentClass").getString("id"),current.getJSONObject("currentClass").getString("id"))
    val placements=item.getJSONObject("placements").getJSONArray(before.getString("id"))
    val afterPlacements=read("/school/students/"+before.getString("id")+"/enrollments").getJSONArray("data")
    assertEquals(placements.toString(),afterPlacements.toString())
    val beforeLinks=before.getJSONArray("guardianRelationships")
    val links=current.getJSONArray("guardianRelationships")
    assertEquals(beforeLinks.length(),links.length())
    for(j in 0 until beforeLinks.length()){val old=beforeLinks.getJSONObject(j);val actual=(0 until links.length()).map(links::getJSONObject).single{it.getString("id")==old.getString("id")};assertEquals(old.getInt("revision"),actual.getInt("revision"));assertEquals(old.getString("state"),actual.getString("state"))}
   }
  }
  try{
   compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{ model.session?.let{SchoolWorkspace(model,it,nav)} }}}}
   signIn("admin",Persona.Admin)
   compose.runOnIdle{nav.open(WorkspacePage.Family(guardian=guardian))}
   if(expectBounce){
    assertEquals(1,rows().length())
    val expected=item.getJSONObject("bounced");val actual=rows().getJSONObject(0)
    assertEquals(expected.toString(),actual.toString());assertEquals("bounced",actual.getString("delivery"))
    assertEquals("pending",actual.getString("validity"));assertEquals(1,actual.getInt("generation"))
    shown(hasText("Einladung konnte nicht zugestellt werden",substring=false));unchangedChildren()
   }else{
    assertEquals(0,rows().length())
    shown(hasText("Noch keine Einladung",substring=false))
    capture("none")
    tap(action("Einladung zum Versand vormerken"))
   }
   shown(hasText("Einladung ausstehend",substring=false))
   val first=rows().getJSONObject(0)
   assertEquals(guardian,first.getString("recipientId"));assertEquals(email,first.getString("email"))
   shown(hasText(transport(first),substring=false))
   // Reissue is enabled only after the actual authoritative post-command list GET.
   action("Neu ausstellen").assertIsEnabled()
   compose.onNodeWithText("Einladung zum Versand vormerken",substring=false).assertDoesNotExist()
   capture(if(expectBounce)"bounced" else "queued")
   tap(action("Neu ausstellen"))
   val deadline=android.os.SystemClock.elapsedRealtime()+25_000
   var after=rows()
   while(after.length()!=2&&android.os.SystemClock.elapsedRealtime()<deadline){Thread.sleep(150);after=rows()}
   shown(hasText("Einladung ausstehend",substring=false))
   assertEquals(2,after.length())
   val latest=after.getJSONObject(0);val replaced=after.getJSONObject(1)
   assertEquals(first.getString("id"),replaced.getString("id"))
   assertEquals("replaced",replaced.getString("validity"))
   if(expectBounce)assertEquals("bounced",replaced.getString("delivery"))
   assertEquals(first.getInt("generation")+1,latest.getInt("generation"))
   assertEquals(guardian,latest.getString("recipientId"));assertEquals(email,latest.getString("email"))
   shown(hasText(transport(latest),substring=false));action("Neu ausstellen").assertIsEnabled();unchangedChildren()
   capture("reissued")
   signOut();signIn("guardian-de",Persona.Guardian)
   try{read(path);fail("Out-of-scope invitation read succeeded")}catch(error:HttpFailure){assertEquals(403,error.status)}
  }finally{if(model.session!=null)signOut();instrumentation.runOnMainSync{store.clear()}}
 }
}
