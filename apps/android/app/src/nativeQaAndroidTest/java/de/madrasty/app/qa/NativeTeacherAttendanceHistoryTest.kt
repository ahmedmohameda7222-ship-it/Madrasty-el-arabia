package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Actual native UI exercises existing signed APIs in the private disposable fixture only. */
class NativeTeacherAttendanceHistoryTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val nav=mutableStateOf(SchoolNavigation())
    private lateinit var fixture:JSONObject
    private lateinit var store:ViewModelStore
    private lateinit var model:IdentityViewModel
    private fun JSONArray.rows()=(0 until length()).map(::getJSONObject)
    private fun init(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText());store=ViewModelStore()
        instrumentation.runOnMainSync{model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]}
        compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav.value)}}}}}
    }
    private fun signIn(principal:String,persona:Persona){
        val email=fixture.getJSONObject("emails").getString(principal)
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        compose.runOnIdle{nav.value=SchoolNavigation();model.signIn(email,fixture.getString("password"))}
        compose.waitUntil(45_000){!model.pending&&model.session!=null}
        assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
    }
    private fun signOut(){compose.runOnIdle{model.signOut(false)};compose.waitUntil(45_000){!model.pending&&model.session==null};assertNull(model.failure)}
    private fun cleanup(){
        if(::model.isInitialized&&model.session!=null)signOut()
        if(::store.isInitialized)instrumentation.runOnMainSync{store.clear()}
    }
    private fun api(path:String,body:JSONObject?=null):Any=runBlocking(Dispatchers.Main.immediate){
        JSONObject(model.schoolRequest(path,body,if(body==null)"GET" else "POST",if(body==null)null else java.util.UUID.randomUUID().toString())).get("data")
    }
    private fun obj(path:String)=api(path) as JSONObject
    private fun list(path:String)=(api(path) as JSONArray).rows()
    private fun denied(path:String){try{api(path);fail("Unauthorized native scope unexpectedly returned content")}catch(error:HttpFailure){assertEquals(404,error.status)}}
    private fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        return compose.onNode(match)
    }
    private fun text(label:String)=hasText(label,substring=false)
    private fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
    private fun touch(match:SemanticsMatcher){shown(match and hasClickAction()).assertIsEnabled().performTouchInput{click()}}
    // German Attendance is the compact bottom-tab label "Anwes." with
    // cleared text semantics; SchoolNavigationBar exposes the full localized
    // accessible name as the tab's content description.
    private fun tab(label:String)=hasContentDescription(label,substring=false) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
    private fun screenshot(stage:String){
        compose.waitForIdle();instrumentation.waitForIdleSync()
        val pixels=captureStableAppOwnedRaster(instrumentation,context.packageName,stage);val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"native-owner-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{pixels.recycle()}
    }

    @Test fun teacherActualAttendanceHistory(){
        init()
        try{
            val a=fixture.getJSONObject("lessonAttendanceAcceptance");val day=a.getString("day")
            val first=a.getString("firstSlot");val second=a.getString("secondSlot");val child=a.getString("child")
            signIn("teacher",Persona.Teacher)
            fun history()=obj("/attendance/lesson-history?limit=25").getJSONArray("lessons").rows()
            fun sheet(slot:String)=obj("/attendance/lessons/$slot/days/$day")
            fun approve(slot:String){
                val path="/attendance/lessons/$slot/days/$day"
                val opened=api(path+"/open",JSONObject()) as JSONObject
                val id=opened.getJSONObject("lesson").getString("sheetId")
                fun selection(rows:JSONArray)=JSONArray().apply{rows.rows().forEach{put(JSONObject().put("rowId",it.getString("id")).put("revision",it.getInt("revision")))}}
                api("/attendance/lesson-sheets/$id/mark-present",JSONObject().put("rows",selection(opened.getJSONArray("rows"))))
                val ready=sheet(slot)
                api("/attendance/lesson-sheets/$id/approve",JSONObject().put("approvalRevision",ready.getInt("approvalRevision")).put("expectedRows",selection(ready.getJSONArray("rows"))))
            }
            assertTrue(history().isEmpty())
            approve(first);assertEquals(listOf(first),history().map{it.getString("slotId")})
            approve(second);assertEquals(listOf(second,first),history().map{it.getString("slotId")})
            val otherBefore=sheet(second)
            touch(tab("Anwesenheit"))
            compose.waitUntil(25_000){nav.value.tab==SchoolTab.Attendance}
            val historyFilter=hasTestTag("teacher-attendance-history-filter") and text("Verlauf") and hasClickAction() and isEnabled()
            shown(historyFilter).assertIsNotSelected().performClick()
            compose.waitUntil(25_000){nav.value.teacherAttendanceHistory}
            shown(historyFilter).assertIsSelected()
            shown(hasTestTag("teacher-attendance-history-$day/$second"));shown(hasTestTag("teacher-attendance-history-$day/$first"))
            screenshot("teacher-attendance-history-approved")
            touch(hasTestTag("teacher-attendance-history-$day/$first"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.TeacherAttendanceRecord(first,day)}
            val correction=hasAnyAncestor(hasTestTag("teacher-lesson-pupil-$child")) and text("Korrigieren")
            shown(correction and isEnabled());touch(correction)
            val dialog=hasAnyAncestor(isDialog())
            touch(dialog and text("Verspätet") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
            shown(dialog and text("Grund") and hasSetTextAction()).performTextReplacement("QA tatsächliche verspätete Ankunft")
            screenshot("teacher-attendance-correction-review")
            touch(dialog and text("Bestätigen"))
            compose.waitUntil(25_000){sheet(first).getJSONArray("rows").rows().single{it.getString("studentId")==child}.getString("status")=="late"}
            assertEquals(otherBefore.toString(),sheet(second).toString())
            androidx.test.espresso.Espresso.pressBack()
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.teacherAttendanceHistory}
            shown(hasTestTag("teacher-attendance-history-$day/$first") and hasText("Verspätet: 1",substring=true))
            screenshot("teacher-attendance-corrected-history")
            signOut();signIn("guardian-de",Persona.Guardian)
            try{api("/attendance/lesson-history?limit=25");fail("Guardian may not access teacher attendance history")}catch(problem:HttpFailure){assertTrue(problem.status in setOf(403,404))}
        }finally{cleanup()}
    }
}
