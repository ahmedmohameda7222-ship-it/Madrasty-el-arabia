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
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.formatSchoolDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import java.util.Locale
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeTransferDateCapacityTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private fun capture(stage:String){
        compose.waitForIdle();instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-native-w14-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}
        finally{bitmap.recycle()}
    }

    @Test fun nativeW14TransferDateCapacity(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val item=fixture.getJSONObject("w14")
        val student=item.getString("student")
        val source=item.getJSONObject("berry")
        val target=item.getJSONObject("destination")
        val alternative=item.getJSONObject("alternative")
        val historyPath="/school/students/$student/enrollments"
        val store=ViewModelStore()
        val nav=SchoolNavigation().apply{open(WorkspacePage.Family(student=student))}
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
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun history()=read(historyPath).getJSONArray("data")
        fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun tap(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun action(label:String)=exact(hasText(label,substring=false) and hasClickAction() and isEnabled())
        fun text(value:String)=exact(hasText(value,substring=false))
        fun field(label:String)=exact(hasText(label,substring=false) and hasSetTextAction()).performScrollTo()
        fun edit(label:String,value:String){
            val input=field(label);input.performTextReplacement(value);input.assertTextContains(value)
            androidx.test.espresso.Espresso.closeSoftKeyboard()
            compose.waitForIdle()
        }
        fun classRow(label:String,capacity:Boolean)=exact(hasText(label,substring=true) and hasClickAction() and
            SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected) and
            (if(capacity)hasText("Kapazität",substring=true)else !hasText("Kapazität",substring=true)))
        fun yearLabel(row:JSONObject)=isolate(formatSchoolDate(row.getString("startsOn"),Locale.GERMAN))+" – "+isolate(formatSchoolDate(row.getString("endsExclusive"),Locale.GERMAN))
        fun openTarget(row:JSONObject){val pick=classRow(row.getString("code"),true);if(!pick.isDisplayed())pick.performScrollTo();tap(pick);pick.assertIsSelected()}
        fun seats(day:String,free:Int,limit:Int):SemanticsNodeInteraction{
            val label="Freie Plätze am "+isolate(day)+": "+isolate(free.toString())+" von "+isolate(limit.toString())+"."
            val node=text(label);if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed()
            compose.onNodeWithText(item.getString("occupantName"),substring=false).assertDoesNotExist()
            return node
        }
        fun rejected(){
            val failure="Der Eintrag wurde geändert. Prüfen Sie die Werte vor dem Speichern."
            compose.onNodeWithText(failure,substring=false).assertDoesNotExist()
            tap(action("Speichern"))
            text(failure).assertExists()
            assertEquals(item.getJSONArray("originalHistory").toString(),history().toString())
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            signIn("admin",Persona.Admin)
            assertEquals(item.getJSONArray("originalHistory").toString(),history().toString())
            tap(action("Klasse ändern"))
            compose.waitUntil(25_000){nav.page==WorkspacePage.Enrollment(student)}
            tap(action("Optionen"))
            val selectedYear=exact(hasText(yearLabel(item.getJSONObject("year")),substring=false) and SemanticsMatcher.expectValue(SemanticsProperties.Selected,true))
            selectedYear.assertIsSelected()
            exact(hasText(yearLabel(item.getJSONObject("second")),substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)).assertIsNotSelected()
            exact(hasText(source.getString("code"),substring=true) and hasClickAction() and !hasText("Kapazität",substring=true) and SemanticsMatcher.expectValue(SemanticsProperties.Selected,true)).assertIsSelected()
            tap(action("Optionen"))
            // Source pupil and class are selected by actual profile scope.
            edit("Datum (JJJJ-MM-TT)",item.getString("day"))
            tap(action("Liste öffnen"))
            tap(action("Versetzen"))
            // Existing profile source must not open an unrelated placement-discard dialog.
            field("Grund").assertIsDisplayed()
            compose.onNodeWithText("Ungespeicherte Änderungen verwerfen?",substring=false).assertDoesNotExist()
            edit("Grund","QA approved dated transfer")
            val early=item.getString("early")
            val late=item.getString("late")
            edit("Gültig ab (JJJJ-MM-TT)",early)
            openTarget(target)
            seats(early,1,1);capture("early-date-advisory")
            rejected() // future occupancy is still checked by the write.
            edit("Gültig ab (JJJJ-MM-TT)",late)
            seats(late,0,1);capture("full-future-advisory")
            rejected()
            openTarget(alternative)
            seats(late,2,2)
            tap(action("Speichern"))
            val receipt=text("Versetzen · Gespeichert")
            if(!receipt.isDisplayed())receipt.performScrollTo()
            receipt.assertIsDisplayed()
            val updated=history()
            val rows=List(updated.length(),updated::getJSONObject)
            val ended=rows.single{it.getString("id")==item.getJSONObject("original").getString("id")}
            val next=rows.single{it.getString("classId")==alternative.getString("id")}
            assertEquals(late,ended.getString("effectiveUntil"))
            assertEquals(student,next.getString("studentId"))
            assertEquals(late,next.getString("effectiveFrom"))
            assertEquals(item.getJSONObject("original").getString("effectiveUntil"),next.getString("effectiveUntil"))
            val beforeRoster=read("/school/classes/"+source.getString("id")+"/roster?date="+item.getString("day")).getJSONObject("data").getJSONArray("rows")
            assertTrue((0 until beforeRoster.length()).any{beforeRoster.getJSONObject(it).getJSONObject("enrollment").getString("id")==ended.getString("id")})
            capture("confirmed-transfer")
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(30_000){!model.pending&&model.session==null}
            signIn("teacher-other",Persona.Teacher)
            val actual=read(item.getString("attendancePath")).getJSONObject("data")
            assertEquals("approved",actual.getString("state"))
            assertEquals(item.getJSONObject("approved").toString(),actual.toString())
        }finally{
            if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(30_000){!model.pending}}
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
