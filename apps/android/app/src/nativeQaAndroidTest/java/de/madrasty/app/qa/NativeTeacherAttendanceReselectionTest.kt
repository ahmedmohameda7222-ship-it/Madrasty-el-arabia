package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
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
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeTeacherAttendanceReselectionTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"teacher-de-attendance-clean-reselect-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0403TeacherApprovedAttendanceReselectionResetsItsOwnRosterViewport(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertEquals(320,context.resources.configuration.screenWidthDp)
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("teacher")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
        val approvedFixture=fixture.getJSONObject("monitorAttendance")
        val classroom=approvedFixture.getString("classId")
        require(classroom.matches(Regex("[a-f0-9-]{36}")))
        val date=LocalDate.parse(approvedFixture.getString("date")).toString()
        // Seed the same class/date entry inputs as the existing Home action.
        // Do not seed the selected tab, scroll state, rows or read result.
        val nav=SchoolNavigation().apply{attendanceClass=classroom;attendanceDate=date}
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun sheet()=runBlocking(Dispatchers.Main.immediate){
            JSONObject(model.schoolRequest("/attendance/classes/$classroom/days/$date")).getJSONObject("data")
        }
        fun rows(value:JSONObject)=value.getJSONArray("rows").let{array->(0 until array.length()).map(array::getJSONObject)}
        fun revisionAndRows(value:JSONObject)=value.getString("id") to rows(value).map{
            Triple(it.getString("id"),it.getInt("revision"),it.optString("status"))
        }
        fun resolve(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        val attendance=hasClickAction() and hasContentDescription("Anwesenheit",substring=false) and
            SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
        val classChooser=hasClickAction() and hasText("Auswahl ändern",substring=false)

        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){
                        Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Teacher,actor.persona)
            val baseline=sheet()
            assertEquals("approved",baseline.getString("state"))
            assertTrue("The fixture must have actual approved roster rows",rows(baseline).size>=2)
            val approvedMatches=hasText("Liste bestätigt",substring=false)
            val firstRow=hasText(rows(baseline).first().getString("studentNumber"),substring=true)
            val viewport=SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange) and
                hasAnyDescendant(classChooser) and hasAnyDescendant(firstRow)
            fun root(){
                assertEquals(WorkspacePage.Tabs,nav.page)
                assertFalse(nav.hasTabCaller())
                assertEquals(SchoolTab.Attendance,nav.tab)
                assertEquals(classroom,nav.attendanceClass)
                assertEquals(date,nav.attendanceDate)
                assertEquals(actor,model.session?.actor)
            }
            resolve(attendance).assertIsDisplayed().assertIsNotSelected().performTouchInput{click()}
            resolve(attendance).assertIsSelected()
            compose.runOnIdle{root()}
            resolve(approvedMatches)
            val scroll=resolve(viewport)
            val viewportId=scroll.fetchSemanticsNode().id
            fun axis()=scroll.fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange]
            assertTrue("Approved roster viewport must actually have space to scroll",axis().maxValue()>35f)
            assertTrue("Approved roster viewport starts at its real top",axis().value()<=1f)
            resolve(classChooser).assertIsDisplayed()
            scroll.performTouchInput{
                swipe(Offset(center.x,height*.80f),Offset(center.x,height*.27f),durationMillis=400)
            }
            compose.waitUntil(10_000){axis().value()>35f}
            val scrolled=axis().value()
            resolve(attendance).assertIsSelected()
            compose.runOnIdle{root()}
            capture("scrolled")
            // No scroll-to, test-state mutation, or restorative action after
            // this one real tap on the already-selected navigation tab.
            resolve(attendance).assertIsSelected().performTouchInput{click()}
            compose.waitUntil(10_000){axis().value()<=1f}
            val restored=axis().value()
            assertEquals("Reselection must not remount its roster viewport",viewportId,scroll.fetchSemanticsNode().id)
            resolve(classChooser).assertIsDisplayed()
            resolve(attendance).assertIsSelected()
            resolve(approvedMatches)
            compose.runOnIdle{root()}
            val after=sheet()
            assertEquals("approved",after.getString("state"))
            assertEquals(baseline.getInt("approvalRevision"),after.getInt("approvalRevision"))
            assertEquals(revisionAndRows(baseline),revisionAndRows(after))
            assertTrue("Same actual viewport offset must drop to top: before=$scrolled after=$restored",scrolled>35f&&restored<=1f)
            capture("reset")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
