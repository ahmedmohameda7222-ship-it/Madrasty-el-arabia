package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeAttendanceSaveRetryTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun appOwnsActiveWindow():Boolean {
        var focused=false
        instrumentation.runOnMainSync{
            focused=android.view.inspector.WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()}
        }
        val root=instrumentation.uiAutomation.rootInActiveWindow
        try{return focused&&root?.packageName?.toString()==context.packageName}finally{root?.recycle()}
    }

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){appOwnsActiveWindow()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        if(!appOwnsActiveWindow()){
            bitmap.recycle()
            error("Unexpected external window obscured Native Attendance capture")
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"teacher-de-attendance-save-retry-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0503_nativeAttendanceSaveRejectsToDurableDraftAndRetriesOnce(){
        val args=InstrumentationRegistry.getArguments()
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("attendance-save-retry",args.getString("attendanceSaveRetryGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val binding=fixture.getJSONObject("attendanceSaveRetry")
        val classId=binding.getString("classId")
        val day=binding.getString("day")
        val sheetId=binding.getString("sheetId")
        val rowId=binding.getString("rowId")
        val email=fixture.getJSONObject("emails").getString("teacher")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
        val attendancePath="/attendance/classes/$classId/days/$day"
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun marker(stage:String)=context.filesDir.resolve("native-qa-attendance-save-$stage")
        fun mark(stage:String){check(marker(stage).createNewFile())}
        fun ready(stage:String){compose.waitUntil(20_000){marker(stage).isFile}}
        fun exact(m:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            return compose.onNode(m)
        }
        fun shown(m:SemanticsMatcher)=exact(m).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun named(label:String)=hasText(label,substring=false)
        fun tap(m:SemanticsMatcher)=shown(m).assertIsEnabled().performTouchInput{click()}
        fun data(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        val save=named("Entwurf speichern") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
        val selected=hasTestTag("attendance-mark-$rowId-present") and named("Anwesend")
        val queued=named("Der Entwurf wurde auf dem Gerät gespeichert und wartet auf Abgleich.")
        val success=named("Gespeichert")
        var phase="auth-and-target"
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Box(Modifier.fillMaxSize()){
                model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,nav)}}
            }}}}
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Teacher,actor.persona)
            // The compact attendance label is deliberately removed from the
            // tab semantics; its full accessible name is the description.
            tap(hasClickAction() and hasContentDescription("Anwesenheit",substring=false) and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
            compose.waitUntil(20_000){nav.tab==SchoolTab.Attendance&&nav.page==WorkspacePage.Tabs}
            val readyDay=data("/attendance/classes")
            assertEquals(day,readyDay.getString("date"))
            val classes=readyDay.getJSONArray("classes")
            val classroom=(0 until classes.length()).map(classes::getJSONObject).single{it.getString("id")==classId}
            val classChoice=hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected) and
                hasText(classroom.getString("code"),substring=true) and hasText(classroom.getString("nameDe"),substring=true)
            tap(named("Auswahl ändern") and hasClickAction())
            shown(classChoice).assertIsEnabled().performClick()
            shown(named("Anwesenheitsentwurf"))
            compose.onAllNodes(named("Anwesenheitsliste öffnen")).assertCountEquals(0)
            val before=data(attendancePath)
            assertEquals(sheetId,before.getString("id"));assertTrue(before.getBoolean("canMark"));assertEquals("open",before.getString("state"))
            tap(selected)
            shown(selected).assertIsSelected()
            fun noEarlySuccess(){
                exact(selected).assertIsSelected()
                exact(named("Anwesend · 0"))
                compose.onAllNodes(success).assertCountEquals(0)
                compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(SchoolTab.Attendance,nav.tab);assertEquals(WorkspacePage.Tabs,nav.page)}
            }
            fun busy(){
                shown(save).assertIsNotEnabled().assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,"Wird gespeichert"))
                noEarlySuccess()
            }
            phase="first-held"
            mark("armed");tap(save and isEnabled());ready("held")
            busy();shown(save).performTouchInput{click()};busy();capture("held");busy();mark("reject")
            phase="rejected-durable"
            shown(queued);shown(save).assertIsEnabled();noEarlySuccess()
            capture("queued")
            phase="retry-held-authoritative"
            mark("explicit-retry");tap(save and isEnabled());ready("committed-held")
            busy();capture("committed-held");busy();mark("deliver")
            phase="confirmed-on-delivery"
            shown(success)
            exact(named("Anwesend · 1"));shown(selected).assertIsSelected()
            shown(save).assertIsNotEnabled();compose.onAllNodes(queued).assertCountEquals(0)
            val after=data(attendancePath)
            val rows=after.getJSONArray("rows")
            val target=(0 until rows.length()).map(rows::getJSONObject).single{it.getString("id")==rowId}
            assertEquals("present",target.getString("status"));assertEquals(binding.getInt("revision")+1,target.getInt("revision"))
            capture("confirmed");mark("finished")
        }catch(error:Throwable){
            android.util.Log.e("MadrastyNativeQA","Native Attendance Save phase=$phase failure=${error.javaClass.simpleName}")
            throw error
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
