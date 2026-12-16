package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.espresso.Espresso
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import java.util.UUID
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeTimetableDayReturnTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(lang:String,stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val pixels=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-$lang-timetable-day-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{pixels.recycle()}
    }

    @Test fun uiT1006NativeTimetableReturnsFromActualLessonEditor(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        val config=context.resources.configuration
        assertTrue(config.screenWidthDp in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val language=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun api(path:String,body:JSONObject?=null)=runBlocking(Dispatchers.Main.immediate){
            JSONObject(model.schoolRequest(path,body,if(body==null)"GET" else "POST",
                if(body==null)null else UUID.randomUUID().toString())).get("data")
        }
        fun JSONArray.rows()=(0 until length()).map(::getJSONObject)
        fun text(value:String)=hasText(value,substring=false)
        fun button(value:String)=text(value) and hasClickAction()
        fun exact(match:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(match,useUnmergedTree=unmerged)
        }
        fun tap(node:SemanticsNodeInteraction,permitScroll:Boolean=true){
            if(permitScroll&&!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        var phase="setup"
        var lang="de"
        try{
            compose.setContent{
                key(language.value){
                    InterfaceLanguageProvider(language.value,{}){
                        SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            assertEquals(Persona.Admin,requireNotNull(model.session).actor.persona)
            val year=(api("/school/years") as JSONArray).rows().single{it.getString("state")=="active"}
            val yearId=year.getString("id")
            val klass=(api("/school/classes?yearId=$yearId&limit=100") as JSONArray).rows().single{it.getString("code")=="QA_A"}
            val classId=klass.getString("id")
            val room=(api("/school/rooms") as JSONArray).rows().single{it.getString("code")=="QA_ROOM"}
            val people=fixture.getJSONObject("emails")
            // Reuse the standard synthetic school seed's existing qualified teacher.
            // Find the existing FIQH assignment's staff, not a random tenant staff row.
            check(people.getString("teacher").endsWith("@madrasty.invalid"))
            val existing=(api("/school/classes/$classId/assignments") as JSONArray).rows().single{
                it.getString("kind")=="subject"&&!it.isNull("subjectId")
            }
            val basePath="/school/timetable?classId=$classId"
            val current=LocalDate.parse((api(basePath) as JSONObject).getString("weekOf"))
            val next=current.plusWeeks(1)
            val day=next.plusDays(3)
            val end=day.plusDays(1)
            assertFalse(day.isBefore(LocalDate.parse(year.getString("startsOn"))))
            assertTrue(day.isBefore(LocalDate.parse(year.getString("endsExclusive"))))
            val deName="Fächerübergreifende Projektwerkstatt zur Entwicklung naturwissenschaftlicher und gesellschaftlicher Lösungsstrategien"
            val arName="ورشة مشروعات متعددة التخصصات لتطوير استراتيجيات علمية واجتماعية لحل المشكلات"
            val subject=api("/academics/subjects",JSONObject().put("code","QA_TT_"+UUID.randomUUID().toString().replace("-","").take(15).uppercase(Locale.ROOT))
                .put("nameDe",deName).put("nameAr",arName).put("descriptionDe","").put("descriptionAr","")) as JSONObject
            val assignment=api("/school/classes/$classId/assignments",JSONObject()
                .put("staffId",existing.getString("staffId")).put("kind","subject").put("subjectId",subject.getString("id"))
                .put("from",year.getString("startsOn")).put("untilExclusive",year.getString("endsExclusive"))
                .put("capabilities",JSONArray(listOf("academics.plan","academics.log","academics.grade","academics.publish")))) as JSONObject
            val slot=JSONObject().put("assignmentId",assignment.getString("id")).put("subjectId",subject.getString("id"))
                .put("roomId",room.getString("id")).put("weekday",4).put("start",555).put("end",615)
                .put("from",day.toString()).put("untilExclusive",end.toString())
            val preview=api("/school/timetable/preview",JSONObject().put("yearId",yearId).put("slots",JSONArray().put(slot))) as JSONObject
            assertTrue(preview.getBoolean("canSave"))
            val saved=api("/school/timetable",JSONObject().put("yearId",yearId).put("yearRevision",preview.getInt("yearRevision"))
                .put("slots",JSONArray().put(preview.getJSONArray("entries").getJSONObject(0).getJSONObject("slot")))) as JSONObject
            val slotId=saved.getJSONArray("ids").getString(0)
            val detailPath="/school/timetable/$slotId?date=$day"
            val weekPath="$basePath&weekOf=$next"
            val beforeDetail=api(detailPath) as JSONObject
            val beforeWeek=api(weekPath) as JSONObject
            val selectedRow=beforeWeek.getJSONArray("slots").rows().first{it.getString("date")==day.toString()}
            assertEquals(slotId,selectedRow.getString("id"))
            assertTrue(selectedRow.getBoolean("teaching"))
            assertFalse(beforeDetail.getBoolean("canceled"))
            assertEquals(555,beforeDetail.getInt("start"))
            assertEquals(615,beforeDetail.getInt("end"))
            val empty=beforeWeek.getJSONArray("days").rows().single{it.getString("date")==next.toString()}
            assertTrue(empty.getBoolean("teaching"))
            assertTrue(beforeWeek.getJSONArray("slots").rows().none{it.getString("date")==next.toString()})
            for(locale in listOf("de","ar")){
                lang=locale
                phase="week-navigation"
                compose.runOnIdle{language.value=locale}
                val loc=Locale.forLanguageTag(locale)
                val localized=context.createConfigurationContext(Configuration(config).apply{setLocale(loc)})
                fun label(res:Int)=localized.getString(res)
                val admin=button(label(R.string.nav_admin)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
                if(nav.tab!=SchoolTab.More)tap(exact(admin),permitScroll=false)
                phase="actual-timetable-opener"
                tap(exact(button(label(R.string.timetable_title))))
                compose.waitUntil(20_000){nav.page is WorkspacePage.Timetable}
                val className=klass.getString(if(locale=="de")"nameDe" else "nameAr")
                phase="scoped-class-picker"
                tap(exact(button("\u2066${klass.getString("code")}\u2069 · ${isolate(className)}")))
                phase="next-week-button-ready"
                val nextButton=hasContentDescription(label(R.string.timetable_next)) and hasClickAction()
                tap(exact(nextButton and isEnabled()))
                phase="non-current-week-rendered"
                val rangeDate=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(loc)
                val weekLabel=isolate(next.format(rangeDate)+" – "+next.plusDays(6).format(rangeDate))
                exact(text(weekLabel)).assertExists()
                phase="selected-day-and-date"
                val formatter=DateTimeFormatter.ofPattern("EEEE, d MMMM",loc)
                val dayButton=exact(hasContentDescription(day.format(formatter)) and hasClickAction())
                dayButton.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,label(R.string.timetable_has_lessons)))
                tap(dayButton)
                dayButton.assertIsSelected()
                val dateValue=next // week picker tracks date used for fetch; weekday is separate chip
                val dateControl=exact(button(label(R.string.timetable_date)))
                dateControl.assert(hasText(dateValue.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(loc)),substring=false))
                val edit=exact(button(label(R.string.timetable_edit)))
                val name=if(locale=="de")deName else arName
                val subjectText=exact(text(isolate(name)) and SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult),true)
                val time=exact(text(isolate("09:15 – 10:15")) and SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult),true)
                if(!edit.isDisplayed())edit.performScrollTo()
                edit.assertIsDisplayed()
                fun geometry(node:SemanticsNodeInteraction,expected:String):TextLayoutResult{
                    val layouts=mutableListOf<TextLayoutResult>()
                    node.performSemanticsAction(SemanticsActions.GetTextLayoutResult){assertTrue(it(layouts))}
                    val layout=layouts.single()
                    assertEquals(isolate(expected),layout.layoutInput.text.text)
                    assertFalse(layout.didOverflowHeight)
                    assertEquals(layout.layoutInput.text.length,layout.getLineEnd(layout.lineCount-1,visibleEnd=true))
                    for(line in 0 until layout.lineCount){
                        assertFalse(layout.isLineEllipsized(line))
                        assertTrue(layout.getLineLeft(line)>=-.01f)
                        assertTrue(layout.getLineRight(line)<=layout.size.width+.01f)
                    }
                    return layout
                }
                phase="visible-lesson-time-and-subject"
                val timeBounds=time.getUnclippedBoundsInRoot()
                val timeWidth=(timeBounds.right-timeBounds.left).value
                assertTrue("Actual time column width in dp: $timeWidth",timeWidth>=76f)
                geometry(time,"09:15 – 10:15")
                val lines=geometry(subjectText,name).lineCount
                assertTrue("Long real subject actually wraps",lines>=2)
                val anchor=edit.getUnclippedBoundsInRoot().top.value
                capture(locale,"before")
                for(dismiss in listOf("system-back","editor-close")){
                    phase="open-$dismiss"
                    tap(edit,permitScroll=false)
                    val input=exact(hasSetTextAction() and text(label(R.string.timetable_start)) and text("09:15"))
                    input.assertExists() // populated owner proves we reached the persisted occurrence, not Create.
                    phase="return-$dismiss"
                    if(dismiss=="system-back") Espresso.pressBack() else tap(exact(button(label(R.string.close))))
                    compose.waitUntil(20_000){compose.onAllNodes(hasSetTextAction() and text(label(R.string.timetable_start))).fetchSemanticsNodes().isEmpty()}
                    assertTrue(nav.page is WorkspacePage.Timetable)
                    dayButton.assertIsSelected()
                    exact(text(weekLabel)).assertExists()
                    dateControl.assert(hasText(dateValue.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(loc)),substring=false))
                    capture(locale,dismiss)
                    val returned=edit.getUnclippedBoundsInRoot().top.value
                    phase="unchanged-anchor-$dismiss"
                    if(abs(anchor-returned)>1f)android.util.Log.e("MadrastyNativeQA",
                        "Timetable anchor check locale=$locale phase=$dismiss oldDp=$anchor returnedDp=$returned")
                    assertTrue("No corrective scroll: $locale $dismiss anchor $anchor -> $returned dp",abs(anchor-returned)<=1f)
                    edit.assertIsDisplayed()
                    assertTrue(beforeDetail.toString()==api(detailPath).toString())
                    assertTrue(beforeWeek.toString()==api(weekPath).toString())
                }
                phase="empty-teaching-day"
                val emptyChip=exact(hasContentDescription(next.format(formatter)) and hasClickAction())
                emptyChip.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,label(R.string.school_teaching)))
                tap(emptyChip)
                emptyChip.assertIsSelected()
                val emptyLabel=exact(text(label(R.string.timetable_empty)))
                if(!emptyLabel.isDisplayed())emptyLabel.performScrollTo()
                emptyLabel.assertIsDisplayed()
                compose.onNode(text(isolate(name))).assertDoesNotExist()
                compose.onNode(button(label(R.string.timetable_edit))).assertDoesNotExist()
                capture(locale,"empty")
                assertTrue(beforeDetail.toString()==api(detailPath).toString())
                assertTrue(beforeWeek.toString()==api(weekPath).toString())
                Espresso.pressBack()
                compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs}
            }
        }catch(error:Throwable){
            val where=error.stackTrace.firstOrNull{it.className.startsWith(NativeTimetableDayReturnTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Timetable phase=$phase locale=$lang sourceLine=$where type="+error.javaClass.simpleName)
            runCatching{capture(lang,"failure")}
            throw AssertionError("T10-06 Native Timetable phase=$phase locale=$lang",error)
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
}
