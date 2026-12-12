package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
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
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeAttendanceNumericPresentationTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        compose.waitUntil(7500){instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()==context.packageName&&
            compose.runOnIdle{WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()}}}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        try{
            assertEquals(context.packageName,instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString())
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-attendance-numeric-$stage.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT1213NativeAttendanceShowsConfirmedCountsOnlyAfterAuthorizedRead(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("attendance-numeric-read",args.getString("attendanceNumericGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        val child=fixture.getJSONObject("ids").getString("ahmed")
        val expectedDay=fixture.getJSONObject("monitorAttendance").getString("date")
        val classId=fixture.getJSONObject("monitorAttendance").getString("classId")
        val path="/children/$child/attendance?limit=30"
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun marker(stage:String)=context.filesDir.resolve("native-qa-attendance-numeric-$stage")
        fun mark(stage:String){check(marker(stage).createNewFile())}
        fun read()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun text(value:String)=hasText(value,substring=false)
        fun tap(action:SemanticsMatcher){
            compose.waitUntil(20_000){compose.onAllNodes(action).fetchSemanticsNodes().size==1}
            val node=compose.onNode(action)
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun literal(value:String)=SemanticsMatcher("exact Attendance metric $value"){node->
            SemanticsProperties.Text in node.config&&node.config[SemanticsProperties.Text].any{
                it.text.replace(Regex("[\\u061c\\u200e\\u200f\\u2066-\\u2069]"),"")
                    .replace(Regex("[\\u00a0\\u202f]")," ").trim().replace(" %","%")==value
            }
        }
        val countLabels=listOf("Anwesend","Verspätet","Entschuldigt abwesend","Unentschuldigt abwesend")
        val anyCount=SemanticsMatcher("rendered Attendance count or rate"){node->
            SemanticsProperties.Text in node.config&&node.config[SemanticsProperties.Text].any{entry->
                countLabels.any{entry.text.contains("$it · ")}||entry.text.contains('%')
            }
        }
        val loading=text("Wird geladen") or text("Daten werden weiterhin geladen")
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val baseline=read()
            val summary=baseline.getJSONObject("summary")
            assertEquals(expectedDay,summary.getString("schoolDate"))
            assertEquals(1,summary.getInt("present"))
            for(key in listOf("late","absent_excused","absent_unexcused"))assertEquals(0,summary.getInt(key))
            val entries=baseline.getJSONArray("entries")
            assertEquals(1,entries.length())
            val approved=entries.getJSONObject(0)
            assertEquals(expectedDay,approved.getString("schoolDate"))
            assertEquals(child,approved.getString("studentId"))
            assertEquals(classId,approved.getString("classId"))
            assertEquals("present",approved.getString("status"))
            assertFalse(approved.getBoolean("cancelled"))
            assertEquals(0,baseline.getJSONArray("ownPreliminary").length())
            tap(text("Kinder") and hasClickAction())
            compose.waitUntil(20_000){nav.child==child}
            tap(text("Anwesenheitsverlauf") and hasClickAction())
            compose.waitUntil(20_000){nav.page==WorkspacePage.AttendanceHistory(child=child)}
            tap(text("Dieser Monat ⌄") and hasClickAction())
            mark("armed")
            tap(text("Alle") and hasClickAction())
            compose.waitUntil(20000){marker("held").isFile}
            compose.waitUntil(4000){compose.onAllNodes(loading).fetchSemanticsNodes().isNotEmpty()}
            compose.onAllNodes(anyCount).assertCountEquals(0)
            compose.onAllNodes(text("Noch keine bestätigte Anwesenheit")).assertCountEquals(0)
            compose.onNode(text("Alle ⌄")).assertIsDisplayed()
            capture("unknown")
            mark("release")
            val indicators=listOf("Anwesend · 1","Verspätet · 0","Entschuldigt abwesend · 0","Unentschuldigt abwesend · 0","100%")
            for(expected in indicators){
                val match=literal(expected)
                compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
                val node=compose.onNode(match)
                if(!node.isDisplayed())node.performScrollTo()
                node.assertIsDisplayed()
            }
            compose.onAllNodes(literal("Anwesend · 0") or literal("0%") or loading).assertCountEquals(0)
            compose.onAllNodes(text("Noch keine bestätigte Anwesenheit")).assertCountEquals(0)
            compose.runOnIdle{
                assertEquals(WorkspacePage.AttendanceHistory(child=child),nav.page)
                assertEquals(actor,model.session?.actor)
            }
            capture("confirmed")
            assertTrue(marker("armed").delete())
            assertTrue("Read-only Attendance history must preserve exact authority",read().toString()==baseline.toString())
            mark("finished")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
