package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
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
import java.time.LocalDate
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Actual native UI exercises existing signed APIs in the private disposable fixture only. */
class NativeScheduleReportOwnerTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val nav=mutableStateOf(SchoolNavigation())
    private lateinit var fixture:JSONObject
    private lateinit var store:ViewModelStore
    private lateinit var model:IdentityViewModel
    private val german=Locale.GERMANY
    private fun JSONArray.rows()=(0 until length()).map(::getJSONObject)
    private fun id(name:String)=fixture.getJSONObject("ids").getString(name)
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
    private fun api(path:String,body:JSONObject?=null,method:String=if(body==null)"GET" else "POST"):Any=runBlocking(Dispatchers.Main.immediate){
        JSONObject(model.schoolRequest(path,body,method,if(method=="GET")null else UUID.randomUUID().toString())).get("data")
    }
    private fun obj(path:String,body:JSONObject?=null,method:String=if(body==null)"GET" else "POST")=api(path,body,method) as JSONObject
    private fun list(path:String)=(api(path) as JSONArray).rows()
    private fun denied(path:String){try{api(path);fail("Unauthorized native scope unexpectedly returned content")}catch(error:HttpFailure){assertEquals(404,error.status)}}
    private fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        return compose.onNode(match)
    }
    private fun text(label:String)=hasText(label,substring=false)
    private fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
    private fun touch(match:SemanticsMatcher){shown(match and hasClickAction()).assertIsEnabled().performTouchInput{click()}}
    private fun tab(label:String)=text(label) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
    private fun screenshot(stage:String){
        compose.waitForIdle();instrumentation.waitForIdleSync()
        val pixels=captureStableAppOwnedRaster(instrumentation,context.packageName,stage);val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"native-owner-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{pixels.recycle()}
    }

    @Test fun w02ActualTeacherHomeCurrentLessonAndScopedActions(){
        init()
        try{
            val binding=fixture.getJSONObject("teacherHomeAcceptance")
            val day=binding.getString("day");val tomorrow=binding.getString("tomorrow")
            val a=binding.getString("a");val b=binding.getString("b")
            val classA=binding.getString("classAName");val classB=binding.getString("classBName")
            signIn("teacher",Persona.Teacher)
            val actor=requireNotNull(model.session).actor
            val today=obj("/school/timetable?view=today")
            assertEquals(day,today.getString("date"));assertEquals(binding.getString("timezone"),today.getString("timezone"))
            val slots=today.getJSONArray("slots").rows();assertEquals(2,slots.size)
            assertEquals(binding.getJSONArray("slotIds").let{array->(0 until array.length()).map(array::getString).toSet()},slots.map{it.getString("id")}.toSet())
            assertEquals(listOf(a,b),slots.map{it.getString("classId")});assertTrue(slots.all{it.getBoolean("teaching")})
            assertEquals(listOf(0 to 720,720 to 1440),slots.map{it.getInt("start") to it.getInt("end")})
            val allowed=obj("/attendance/classes?date=$day").getJSONArray("classes").rows().map{it.getString("id")}
            assertTrue(a in allowed);assertFalse(b in allowed);denied("/attendance/classes/$b/days/$day")
            val before=obj("/attendance/classes/$a/days/$day")
            val zone=ZoneId.of(today.getString("timezone"))
            fun minute():Int{val now=Instant.now().atZone(zone);assertEquals(day,now.toLocalDate().toString());return now.hour*60+now.minute}
            fun currentId():String{val now=minute();return slots.single{it.getInt("start")<=now&&now<it.getInt("end")}.getString("classId")}
            val current=currentId();val name=if(current==a)classA else classB
            val heading=text("Jetzt") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
            shown(heading)
            val action=if(current==a)"Unterrichtsstunde öffnen" else "Wochenplan"
            val currentRow=hasText("Jetzt",substring=false) and hasText(name,substring=true) and hasClickAction()
            shown(currentRow).assertIsEnabled();assertEquals(current,currentId())
            compose.onAllNodes(text("Als Nächstes")).assertCountEquals(0)
            screenshot("w02-current")
            val first=hasText("00:00 – 12:00",substring=true) and hasText(classA,substring=true) and hasClickAction()
            val second=hasText("12:00 – 24:00",substring=true) and hasText(classB,substring=true) and hasClickAction()
            shown(text("Geplante Unterrichtsstunden: 2"))
            // Clock-derived phase is not a claim that learning/attendance records were completed.
            if(current==a)shown(second and hasText("Später heute",substring=false))
            else shown(first and hasText("Zeitfenster beendet",substring=false))
            // Actual current hero action uses the exact current class and authority.
            if(current==a){touch(text(action) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button));compose.waitUntil(25_000){nav.value.tab==SchoolTab.Attendance&&nav.value.attendanceClass==a&&nav.value.attendanceDate==day};touch(tab("Start"))}
            else {
                // The hero and lower timetable CTA share the label. Prove the
                // upper action follows the actual hero heading, then touch it.
                val heroHeading=shown(heading)
                val timetableButtons=compose.onAllNodes(text(action) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button))
                timetableButtons.assertCountEquals(2)
                val top=timetableButtons[0]
                if(!top.isDisplayed())top.performScrollTo()
                top.assertIsDisplayed().assertIsEnabled()
                heroHeading.assertIsDisplayed()
                val heroBounds=heroHeading.fetchSemanticsNode().boundsInWindow
                val actionBounds=top.fetchSemanticsNode().boundsInWindow
                assertFalse(heroBounds.isEmpty);assertFalse(actionBounds.isEmpty)
                assertTrue(heroBounds.bottom<=actionBounds.top)
                // Off-screen controls can have clipped/empty bounds in Compose.
                // Only compare actual visible geometry, never an invisible CTA.
                val lower=timetableButtons[1]
                if(lower.isDisplayed()){
                    val lowerBounds=lower.fetchSemanticsNode().boundsInWindow
                    assertFalse(lowerBounds.isEmpty);assertTrue(actionBounds.bottom<=lowerBounds.top)
                }
                top.performTouchInput{click()}
                compose.waitUntil(25_000){nav.value.page is WorkspacePage.Timetable}
                androidx.test.espresso.Espresso.pressBack()
                compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Home}
            }
            // The currently running lesson has a second exact, signed academic destination;
            // it must not select another class or open a generic offering fallback.
            val active=currentId()
            val follow=binding.getJSONArray("contexts").rows().single{it.getString("classId")==active}
            val offeringId=follow.getString("offeringId");val assignmentId=follow.getString("assignmentId")
            val academicBefore=list("/academics/teaching-log/assignments?offeringId=$offeringId&date=$day")
            assertEquals(1,academicBefore.count{it.getString("id")==assignmentId})
            val followAction=text("Unterricht nachbereiten") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            shown(followAction).assertIsEnabled();touch(followAction)
            compose.waitUntil(25_000){(nav.value.page as? WorkspacePage.AcademicWork)?.context?.let{it.offeringId==offeringId&&it.assignmentId==assignmentId&&it.classId==active&&it.date==day}==true}
            shown(text("Datum der Einträge"))
            assertEquals(actor,model.session?.actor);screenshot("w02-exact-academic-follow-up")
            androidx.test.espresso.Espresso.pressBack()
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Home}
            assertEquals(academicBefore.map{it.toString()},list("/academics/teaching-log/assignments?offeringId=$offeringId&date=$day").map{it.toString()})
            val correction=fixture.getJSONObject("correctionAcceptance")
            val taskSummary=obj("/academics/grading/summary")
            assertEquals(correction.getInt("correctionsNeeded"),taskSummary.getInt("correctionsNeeded"))
            val correctionCount=hasTestTag("home-teacher-corrections-needed") and text("1 Abgabe wartet auf Korrektur")
            shown(correctionCount)
            val missingCount=java.text.NumberFormat.getIntegerInstance(german).format(taskSummary.getInt("missingTeachingGroups"))
            if(taskSummary.getInt("missingTeachingGroups")>0)shown(hasTestTag("home-teacher-missing-groups") and text("Heutige Einsätze ohne Unterrichtsprotokoll: $missingCount"))
            else compose.onAllNodes(hasTestTag("home-teacher-missing-groups")).assertCountEquals(0)
            screenshot("u11-correction-count")
            touch(text("Jetzt korrigieren"))
            compose.waitUntil(25_000){nav.value.page is WorkspacePage.Gradebook}
            shown(hasText("QA U11 received and not received",substring=true))
            androidx.test.espresso.Espresso.pressBack()
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Home}
            touch(first);compose.waitUntil(25_000){nav.value.tab==SchoolTab.Attendance&&nav.value.attendanceClass==a&&nav.value.attendanceDate==day}
            val after=obj("/attendance/classes/$a/days/$day");assertEquals(before.getString("state"),after.getString("state"));assertEquals(before.getJSONArray("rows").toString(),after.getJSONArray("rows").toString())
            touch(tab("Start"));touch(second);compose.waitUntil(25_000){nav.value.page is WorkspacePage.Timetable};assertEquals(actor,model.session?.actor);shown(hasTestTag("teacher-timetable-ready"));compose.onAllNodes(hasTestTag("teacher-timetable-loading")).assertCountEquals(0);screenshot("w02-subject-only")
            signOut();signIn("teacher-other",Persona.Teacher);assertEquals(0,obj("/school/timetable?view=today").getJSONArray("slots").length())
            shown(text("Für heute sind keine Stunden geplant."));compose.onAllNodes(heading).assertCountEquals(0);screenshot("w02-empty")
            val none=obj("/academics/grading/summary")
            assertEquals(0,none.getInt("correctionsNeeded"));assertEquals(0,none.getInt("missingTeachingGroups"))
            shown(hasTestTag("home-teacher-corrections-needed") and text("0 Abgaben warten auf Korrektur"))
            compose.onAllNodes(hasTestTag("home-teacher-missing-groups")).assertCountEquals(0)
            compose.onAllNodes(text("Jetzt korrigieren")).assertCountEquals(0)
            signOut();signIn("substitute",Persona.Teacher)
            assertTrue(list("/me/teaching").any{it.getString("classId")==a&&it.getBoolean("substitute")&&it.getString("untilExclusive")==tomorrow})
            obj("/attendance/classes/$a/days/$day");denied("/attendance/classes/$a/days/$tomorrow")
        }finally{cleanup()}
    }

    @Test fun w24AuthorizedLessonOpensClassDayAndEventStaysEvent(){
        init()
        try{
            val binding=fixture.getJSONObject("scheduleAcceptance")
            val day=LocalDate.parse(binding.getString("day"));val a=binding.getString("a");val b=binding.getString("b")
            val eventId=binding.getString("eventId");val title=binding.getString("title")
            val slotIds=(0 until binding.getJSONArray("slotIds").length()).map{binding.getJSONArray("slotIds").getString(it)}.toSet()
            signIn("teacher",Persona.Teacher)
            val actor=requireNotNull(model.session).actor
            val week=obj("/school/timetable?weekOf=$day")
            val todays=week.getJSONArray("slots").rows().filter{it.getString("date")==day.toString()}
            assertEquals(setOf(a,b),todays.map{it.getString("classId")}.toSet());assertEquals(2,todays.size);assertEquals(slotIds,todays.map{it.getString("id")}.toSet())
            assertTrue(todays.all{it.getBoolean("teaching")})
            val catalog=obj("/attendance/classes?date=$day")
            assertEquals(day.toString(),catalog.getString("date"));assertTrue(catalog.getJSONArray("classes").rows().any{it.getString("id")==a});assertTrue(catalog.getJSONArray("classes").rows().none{it.getString("id")==b})
            denied("/attendance/classes/$b/days/$day")
            val before=obj("/attendance/classes/$a/days/$day")
            touch(tab("Mehr"));touch(text("Wochenplan"))
            compose.waitUntil(25_000){nav.value.page is WorkspacePage.Timetable}
            val dayLabel=day.format(DateTimeFormatter.ofPattern("EEEE, d MMMM",german))
            touch(hasContentDescription(dayLabel,substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
            val open=text("Klassenanwesenheit öffnen") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            shown(open).assertIsEnabled()
            compose.onAllNodes(open).assertCountEquals(1)
            compose.onAllNodesWithText("Unterrichtsstunde",substring=false).assertCountEquals(2)
            screenshot("w24-lesson")
            touch(open)
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Attendance&&nav.value.attendanceClass==a&&nav.value.attendanceDate==day.toString()}
            compose.waitUntil(25_000){compose.onAllNodes(hasText(binding.getString("className"),substring=true) and hasText(binding.getString("classCode"),substring=true)).fetchSemanticsNodes().isNotEmpty()}
            val after=obj("/attendance/classes/$a/days/$day")
            assertEquals(before.getString("state"),after.getString("state"));assertEquals(before.getJSONArray("rows").toString(),after.getJSONArray("rows").toString())
            touch(tab("Mehr"))
            compose.waitUntil(25_000){nav.value.page is WorkspacePage.Timetable}
            assertEquals(day.toString(),nav.value.teacherTimetableDay(nav.value.page as WorkspacePage.Timetable))
            shown(open).assertIsEnabled();assertEquals(actor,model.session?.actor)
            signOut();signIn("guardian-de",Persona.Guardian)
            val published=obj("/events/$eventId")
            assertEquals(eventId,published.getString("id"));assertEquals("published",published.getString("state"))
            val eventCopy=published.getJSONObject("copy").getJSONObject("de")
            assertEquals(title,eventCopy.getString("title"));assertEquals(binding.getString("body"),eventCopy.getString("body"))
            touch(tab("Kalender"))
            val eventRow=hasText(title,substring=true) and hasText("Veranstaltung",substring=true) and hasClickAction()
            shown(eventRow).assertIsEnabled();screenshot("w24-event")
            touch(eventRow)
            // Calendar uses embedded PublicationFeedState detail selection, not
            // an outer WorkspacePage.Publication. The exact linked heading and
            // body must now replace the actual feed row in Calendar itself.
            val detailTitle=hasText(de.madrasty.app.ui.isolate(title),substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
            shown(detailTitle)
            shown(hasText(de.madrasty.app.ui.isolate(binding.getString("body")),substring=false))
            assertEquals(WorkspacePage.Tabs,nav.value.page);assertEquals(SchoolTab.Calendar,nav.value.tab)
            compose.onAllNodes(eventRow).assertCountEquals(0)
            compose.onAllNodes(open).assertCountEquals(0)
            screenshot("w24-event-detail")
            signOut();signIn("guardian-other",Persona.Guardian);denied("/events/$eventId")
        }finally{cleanup()}
    }

    @Test fun w26ActualReportCurrentRangeAndPublishedZero(){
        init()
        try{
            signIn("teacher",Persona.Teacher)
            val actor=requireNotNull(model.session).actor
            val binding=fixture.getJSONObject("reportAcceptance")
            val today=obj("/school/timetable?view=today").getString("date")
            assertEquals(binding.getString("day"),today)
            val from=binding.getString("from");val title=binding.getString("title");val examId=binding.getString("examId")
            val path="/academics/exams/$examId"
            val roster=list("$path/marks?limit=30")
            val zero=roster.single{it.getString("studentId")==id("ahmed")};val missing=roster.single{it.getString("studentId")==id("omar")}
            assertEquals(0.0,zero.getDouble("score"),0.0001);assertEquals(binding.getInt("markRevision"),zero.getInt("revision"));assertTrue(missing.isNull("score"))
            val query="from=$from&to=$today"
            fun report(pupil:String)=obj("/academics/reports/students/$pupil?$query")
            fun examSources(report:JSONObject)=report.getJSONArray("sources").rows().filter{it.optString("resourceId")==examId&&it.getString("kind")=="exam"}
            assertTrue(examSources(report(id("ahmed"))).isEmpty())
            val pupils=list("/academics/reports/students?$query&limit=30")
            fun pupilRow(id:String):SemanticsMatcher{val pupil=pupils.single{it.getString("id")==id};return hasText(pupil.getString("displayName"),substring=true) and hasText(pupil.getString("studentNumber"),substring=true) and hasClickAction()}
            val zeroRow=pupilRow(id("ahmed"));val missingRow=pupilRow(id("omar"))
            touch(tab("Mehr"));touch(text("Lernbericht"))
            compose.waitUntil(25_000){nav.value.page is WorkspacePage.Report}
            val dateFormat=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(german)
            shown(hasText("Ab Datum",substring=false) and hasText(LocalDate.parse(from).format(dateFormat),substring=true) and hasClickAction())
            shown(hasText("Bis Datum",substring=false) and hasText(LocalDate.parse(today).format(dateFormat),substring=true) and hasClickAction())
            touch(zeroRow);shown(text("Im gewählten Zeitraum liegen keine veröffentlichten oder bestätigten Einträge vor."));compose.onAllNodesWithText(title,substring=true).assertCountEquals(0)
            obj("$path/results/publish",JSONObject().put("revision",binding.getInt("revision")).put("reviewedRows",JSONArray().put(JSONObject().put("studentId",id("ahmed")).put("revision",binding.getInt("markRevision")))))
            val source=examSources(report(id("ahmed"))).single();assertEquals(0.0,source.getDouble("numerator"),0.0001);assertEquals(25.0,source.getDouble("maximum"),0.0001);assertTrue(source.getBoolean("included"));assertEquals("published",source.getString("visibility"))
            assertTrue(examSources(report(id("omar"))).isEmpty())
            touch(text("Bericht aktualisieren"));shown(hasText(title,substring=true));shown(hasText(de.madrasty.app.ui.isolate("0 / 25"),substring=false));screenshot("w26-published-zero")
            touch(missingRow);shown(text("Im gewählten Zeitraum liegen keine veröffentlichten oder bestätigten Einträge vor."));compose.waitUntil(25_000){compose.onAllNodesWithText(title,substring=true).fetchSemanticsNodes().isEmpty()}
            assertEquals(actor,model.session?.actor)
            signOut();signIn("guardian-de",Persona.Guardian)
            val currentYear=list("/academics/reports/students/${id("ahmed")}/years").single{it.getBoolean("current")}
            val family=obj("/academics/reports/students/${id("ahmed")}?yearId=${currentYear.getString("id")}")
            assertEquals(binding.getString("yearId"),currentYear.getString("id"));assertEquals(0.0,examSources(family).single().getDouble("numerator"),0.0001)
            touch(tab("Kinder"));touch(text("Lernbericht"));shown(text("Quellen des Berichts"));touch(text("Quellen des Berichts"));shown(hasText(title,substring=true));screenshot("w26-family-zero")
            signOut();signIn("guardian-other",Persona.Guardian);denied("/academics/reports/students/${id("ahmed")}?$query")
        }finally{cleanup()}
    }
    @Test fun w26ActualReportManualRangeFailureRetry(){
        init()
        val armed=context.filesDir.resolve("native-qa-w26-manual-range-arm")
        val retried=context.filesDir.resolve("native-qa-w26-manual-range-retry")
        try{
            signIn("teacher",Persona.Teacher)
            val actor=requireNotNull(model.session).actor
            val binding=fixture.getJSONObject("reportAcceptance")
            val today=obj("/school/timetable?view=today").getString("date")
            assertEquals(binding.getString("day"),today)
            val defaults=binding.getString("from");val manual=binding.getString("manualFrom")
            assertNotEquals(defaults,manual);assertTrue(manual<=today)
            val title=binding.getString("title")
            val dateFormat=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(german)
            fun display(day:String)=LocalDate.parse(day).format(dateFormat)
            fun dateField(label:String,day:String)=shown(text(label) and hasText(display(day),substring=true) and hasClickAction())
            fun selectStart(){
                touch(text("Ab Datum"))
                val inPicker=hasAnyAncestor(isDialog())
                val textMode=inPicker and hasClickAction() and hasContentDescription("In den Texteingabemodus wechseln",substring=false)
                shown(textMode).assertIsEnabled().performClick()
                val entry=shown(inPicker and hasSetTextAction() and isEnabled())
                val digits=LocalDate.parse(manual).format(DateTimeFormatter.ofPattern("ddMMyyyy",Locale.ROOT))
                entry.performTextReplacement(digits)
                val choose=inPicker and text("Auswählen") and hasClickAction()
                compose.waitUntil(10_000){compose.onAllNodes(choose and isEnabled()).fetchSemanticsNodes().size==1}
                shown(choose).assertIsEnabled().performClick()
                compose.waitUntil(10_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
                dateField("Ab Datum",manual)
            }
            touch(tab("Mehr"));touch(text("Lernbericht"))
            compose.waitUntil(25_000){nav.value.page is WorkspacePage.Report}
            dateField("Ab Datum",defaults);dateField("Bis Datum",today)
            selectStart();touch(text("Zeitraum anzeigen"))
            dateField("Ab Datum",manual);dateField("Bis Datum",today)
            val pupil=list("/academics/reports/students?from=$manual&to=$today&limit=30").single{it.getString("id")==id("ahmed")}
            val row=hasText(pupil.getString("displayName"),substring=true) and hasText(pupil.getString("studentNumber"),substring=true) and hasClickAction()
            shown(row).assertIsEnabled();screenshot("w26-manual-selected")
            // No direct detail read here: the actual UI must issue the one exact
            // armed failure, and only its explicit retry may reach the provider.
            assertTrue(armed.createNewFile());touch(row)
            val failed=text("Daten konnten nicht geladen werden")
            val empty=text("Im gewählten Zeitraum liegen keine veröffentlichten oder bestätigten Einträge vor.")
            shown(failed);compose.onAllNodes(empty).assertCountEquals(0)
            compose.onAllNodesWithText(title,substring=true).assertCountEquals(0)
            dateField("Ab Datum",manual);dateField("Bis Datum",today)
            shown(failed);screenshot("w26-manual-failed")
            assertTrue(retried.createNewFile());touch(text("Bericht aktualisieren"))
            shown(hasText(title,substring=true))
            shown(hasText(de.madrasty.app.ui.isolate("0 / 25"),substring=false))
            compose.onAllNodes(failed).assertCountEquals(0)
            compose.onAllNodes(empty).assertCountEquals(0)
            dateField("Ab Datum",manual);dateField("Bis Datum",today)
            assertEquals(actor,model.session?.actor);assertTrue(nav.value.page is WorkspacePage.Report)
            shown(hasText(de.madrasty.app.ui.isolate("0 / 25"),substring=false));screenshot("w26-manual-retry")
        }finally{armed.delete();retried.delete();cleanup()}
    }

}
