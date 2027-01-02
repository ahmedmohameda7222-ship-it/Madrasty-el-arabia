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
import androidx.compose.ui.unit.dp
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

class NativeMonitorClassSearchTest {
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

    private fun capture(stage:String,prefix:String="admin-de-monitor-class-clear-"){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){appOwnsActiveWindow()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        if(!appOwnsActiveWindow()){
            bitmap.recycle()
            error("Unexpected external window obscured Native Monitor capture")
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"$prefix$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    /** New canonical attendance acceptance; the retired class-first Monitor browse is not tested as a pass. */
    @Test fun nativeW20CanonicalApprovedLessonAttendance(){
        val fixture=verifiedFixture()
        val binding=fixture.getJSONObject("monitorLessonSchedule")
        val day=binding.getString("day");val future=binding.getString("future")
        val first=binding.getString("first");val second=binding.getString("second")
        val classroom=binding.getString("classId")
        withAdmin(fixture){model,nav->
            fun authority(date:String)=read(model,"/attendance/lesson-day?date="+date)
            val actual=authority(day)
            assertEquals(day,actual.getString("schoolDate"))
            assertTrue(actual.getBoolean("active"))
            val rows=actual.getJSONArray("lessons").rows()
            assertEquals(setOf(first,second),rows.map{it.getString("slotId")}.toSet())
            val approved=rows.single{it.getString("slotId")==first}
            val open=rows.single{it.getString("slotId")==second}
            assertEquals(classroom,approved.getString("classId"));assertEquals(classroom,open.getString("classId"))
            assertEquals("approved",approved.getString("state"));assertEquals("open",open.getString("state"))
            assertTrue(open.isNull("counts"));assertFalse(open.getBoolean("canMark"));assertFalse(open.getBoolean("canApprove"));assertFalse(open.getBoolean("canCorrect"))
            assertEquals(0,read(model,"/attendance/lessons/$second/days/$day").getJSONArray("rows").length())
            openAdmin(nav)
            compose.onNodeWithText("Klassenübersicht",substring=false).assertDoesNotExist()
            click(action(label(de.madrasty.app.R.string.attendance_review)))
            compose.waitUntil(25_000){nav.page is WorkspacePage.AttendanceReview}
            fun checkDay(){
                shown(text("Bestätigte / geplante Stunden: 1 / 2"))
                shown(text(de.madrasty.app.attendance.lessonDetails(approved)))
                shown(text(de.madrasty.app.attendance.lessonDetails(open)))
                shown(text("Bestätigt"));shown(text("Erfassung läuft"))
                compose.onAllNodes(action("Bestätigte Anwesenheit")).assertCountEquals(1)
                noMutationActions()
            }
            checkDay()
            capture("current","admin-de-canonical-lesson-attendance-")
            click(action("Bestätigte Anwesenheit"))
            val confirmed=read(model,"/attendance/lessons/$first/days/$day")
            assertEquals("approved",confirmed.getJSONObject("lesson").getString("state"))
            assertEquals(approved.getString("sheetId"),confirmed.getJSONObject("lesson").getString("sheetId"))
            val published=binding.getJSONArray("approvedRows").rows()
            assertEquals(published.map{it.getString("id")}.toSet(),confirmed.getJSONArray("rows").rows().map{it.getString("id")}.toSet())
            for(row in published)shown(text(row.getString("displayName")+" · Anwesend"))
            noMutationActions();capture("approved-roster","admin-de-canonical-lesson-attendance-")
            click(action("Alle Unterrichtsstunden"));checkDay()
            capture("returned","admin-de-canonical-lesson-attendance-")
            // Use the real canonical date picker, not the retired Monitor
            // browse state or a direct mutation of selected date.
            chooseDate(day,future)
            shown(text("Bestätigte / geplante Stunden: 0 / 0"))
            shown(text("Für diesen Tag sind keine Unterrichtsstunden verfügbar."))
            compose.onAllNodes(action("Bestätigte Anwesenheit")).assertCountEquals(0)
            assertEquals(0,authority(future).getJSONArray("lessons").length())
            capture("future-empty","admin-de-canonical-lesson-attendance-")
            chooseDate(future,day);checkDay()
            compose.runOnIdle{nav.open(WorkspacePage.AttendanceReview(date=day,classId=binding.getString("otherClassId")))}
            shown(text("Bestätigte / geplante Stunden: 0 / 0"))
            compose.onNode(text(de.madrasty.app.attendance.lessonDetails(approved))).assertDoesNotExist()
            compose.onAllNodes(action("Bestätigte Anwesenheit")).assertCountEquals(0)
            capture("other-class-empty","admin-de-canonical-lesson-attendance-")
            assertEquals(actual.toString(),authority(day).toString())
            assertEquals(confirmed.toString(),read(model,"/attendance/lessons/$first/days/$day").toString())
        }
    }

    /** New sole Klassen directory and class detail caller proof, not a search retest. */
    @Test fun nativeCanonicalClassDirectoryExactDetailAndReturn(){
        val fixture=verifiedFixture();val binding=fixture.getJSONObject("monitorClassClear")
        val year=binding.getString("yearId");val first=binding.getString("firstClassId")
        val expected=binding.getJSONArray("expected").rows()
        withAdmin(fixture){model,nav->
            openAdmin(nav)
            compose.onNodeWithText("Klassenübersicht",substring=false).assertDoesNotExist()
            click(action(label(de.madrasty.app.R.string.enrollments)))
            compose.waitUntil(25_000){nav.page==WorkspacePage.Enrollment()}
            for(row in expected)shown(action(row.getString("code")+" · "+row.getString("nameDe")))
            val selected=expected.single{it.getString("id")==first}
            val other=expected.single{it.getString("id")!=first}
            click(action(selected.getString("code")+" · "+selected.getString("nameDe")))
            shown(text(selected.getString("nameDe")))
            click(action("Unterricht & Leistungen"))
            compose.waitUntil(25_000){nav.page==WorkspacePage.ClassMonitor(year,first)}
            shown(text(selected.getString("code")+" · "+selected.getString("nameDe")))
            shown(textContains("Nur ansehen"))
            compose.onNode(text(other.getString("code")+" · "+other.getString("nameDe"))).assertDoesNotExist()
            capture("exact-class","admin-de-canonical-class-directory-")
            instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            compose.waitUntil(25_000){nav.page==WorkspacePage.Enrollment()}
            shown(action("Unterricht & Leistungen"));shown(text(selected.getString("nameDe")))
            capture("caller-restored","admin-de-canonical-class-directory-")
            val actual=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/school/classes?yearId=$year&limit=100")).getJSONArray("data").rows()}
            assertEquals(expected.map{it.getString("id")}.toSet(),actual.map{it.getString("id")}.toSet())
        }
    }

    private fun verifiedFixture():JSONObject{
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        return JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText()).also{
            check(it.getJSONObject("emails").getString("admin").matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        }
    }
    private fun withAdmin(fixture:JSONObject,block:(IdentityViewModel,SchoolNavigation)->Unit){
        val store=ViewModelStore();val nav=SchoolNavigation();lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Box(Modifier.fillMaxSize()){
                model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,nav)}}
            }}}}
            compose.runOnIdle{model.signIn(fixture.getJSONObject("emails").getString("admin"),fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure);assertEquals(Persona.Admin,model.session?.actor?.persona)
            val actor=model.session!!.actor;block(model,nav);assertEquals(actor,model.session?.actor)
        }finally{
            if(model.session!=null){compose.runOnIdle{model.signOut(false)};compose.waitUntil(45_000){!model.pending}}
            instrumentation.runOnMainSync{store.clear()}
        }
    }
    private fun read(model:IdentityViewModel,path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
    private fun org.json.JSONArray.rows()=(0 until length()).map(::getJSONObject)
    private fun clean(value:String)=value.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")
    private fun text(value:String)=SemanticsMatcher("exact logical signed label"){node->SemanticsProperties.Text in node.config&&node.config[SemanticsProperties.Text].any{clean(it.text)==value}}
    private fun textContains(value:String)=SemanticsMatcher("signed label contains"){node->SemanticsProperties.Text in node.config&&node.config[SemanticsProperties.Text].any{clean(it.text).contains(value)}}
    private fun action(value:String)=text(value) and hasClickAction()
    private fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        val node=compose.onNode(match);if(!node.isDisplayed())node.performScrollTo()
        return node.assertIsDisplayed()
    }
    private fun click(match:SemanticsMatcher)=shown(match).assertIsEnabled().performTouchInput{click()}
    private fun label(id:Int)=context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{setLocale(java.util.Locale.GERMAN)}).getString(id)
    private fun openAdmin(nav:SchoolNavigation){
        click(action("Admin") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
        compose.waitUntil(20_000){nav.tab==SchoolTab.More}
    }
    private fun chooseDate(from:String,target:String){
        click(action(label(de.madrasty.app.R.string.attendance_date)))
        val dialog=hasAnyAncestor(isDialog())
        val locale=java.util.Locale.GERMAN
        val localized=context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{setLocale(locale)})
        fun material(name:String):String{
            val res=localized.resources.getIdentifier("m3c_date_picker_"+name,"string",context.packageName)
            assertTrue(res!=0);return localized.getString(res)
        }
        fun formatter(skeleton:String)=android.icu.text.DateFormat.getInstanceForSkeleton(skeleton,locale).apply{
            timeZone=android.icu.util.TimeZone.getTimeZone("UTC")
        }
        fun utc(value:java.time.LocalDate)=java.util.Date(value.atStartOfDay().toInstant(java.time.ZoneOffset.UTC).toEpochMilli())
        val targetDate=java.time.LocalDate.parse(target)
        val targetMonth=java.time.YearMonth.from(targetDate)
        val monthFormat=formatter("yMMMM")
        var month=java.time.YearMonth.from(java.time.LocalDate.parse(from))
        while(month!=targetMonth){
            val forward=month<targetMonth
            click(hasContentDescription(material(if(forward)"switch_to_next_month" else "switch_to_previous_month"),substring=false) and hasClickAction() and dialog)
            month=if(forward)month.plusMonths(1)else month.minusMonths(1)
            compose.waitUntil(20_000){compose.onAllNodes(hasText(monthFormat.format(utc(month.atDay(1))),substring=false) and dialog).fetchSemanticsNodes().isNotEmpty()}
        }
        val exact=formatter("yMMMMEEEEd").format(utc(targetDate))
        val now=material("today_description")+", "+exact
        val labels=hasText(exact,substring=false) or hasText(now,substring=false) or hasContentDescription(exact,substring=false) or hasContentDescription(now,substring=false)
        click(labels and hasClickAction() and dialog and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button))
        click(action("Auswählen") and dialog)
        compose.waitUntil(20_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
    }
    private fun noMutationActions(){
        for(name in listOf("Anwesenheit öffnen","Anwesenheit bestätigen","Änderungen speichern","Korrigieren","Entschuldigung ansehen"))
            compose.onAllNodes(action(name)).assertCountEquals(0)
    }
}
