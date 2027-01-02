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

    @Test fun retiredParentActivitiesKeepTeacherWork(){
        init()
        try{
            signIn("guardian-de",Persona.Guardian)
            val child=id("ahmed")
            assertEquals(listOf(child),list("/me/children?limit=100").map{it.getString("id")})
            val before=list("/academics/activities?limit=30&childId=$child").map{it.getString("id")}
            touch(tab("Kinder"))
            shown(text("Wochenplan"))
            compose.onAllNodes(text("Bewertete Aktivitäten")).assertCountEquals(0)
            compose.runOnIdle{nav.value.open(WorkspacePage.AcademicWork(child,before.firstOrNull()))}
            shown(text("Dieser Inhalt ist für Ihr Konto nicht mehr verfügbar."))
            compose.onAllNodes(text("Bewertete Aktivitäten")).assertCountEquals(0)
            screenshot("guardian-activity-unavailable")
            androidx.test.espresso.Espresso.pressBack()
            shown(text("Wochenplan"))
            assertEquals(before,list("/academics/activities?limit=30&childId=$child").map{it.getString("id")})
            signOut()
            signIn("teacher",Persona.Teacher)
            touch(tab("Mehr"))
            compose.onAllNodes(text("Bewertete Aktivitäten")).assertCountEquals(0)
            touch(text("Unterricht"))
            shown(text("Heute"))
            shown(text("Planung"))
            screenshot("teacher-unterricht-canonical")
            // A retained actual record, when present in the disposable fixture, keeps its exact authorized legacy deep link.
            before.firstOrNull()?.let { activity ->
                val record=obj("/academics/activities/$activity")
                assertEquals(activity,record.getString("id"))
                compose.runOnIdle{nav.value.open(WorkspacePage.AcademicWork(activity=activity))}
                shown(text(de.madrasty.app.ui.isolate(record.getString("title"))))
                shown(text("Historischer Eintrag · Nur lesen"))
                screenshot("teacher-activity-preserved")
            }
        }finally{cleanup()}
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
            val current=currentId()
            val activeSlot=slots.single{it.getString("classId")==current}.getString("id")
            val inactiveSlot=slots.single{it.getString("classId")!=current}.getString("id")
            shown(hasAnyAncestor(hasTestTag("home-teacher-lesson-$activeSlot")) and text("Jetzt"))
            assertEquals(current,currentId());compose.onAllNodes(text("Als Nächstes")).assertCountEquals(0)
            shown(hasAnyAncestor(hasTestTag("home-teacher-lesson-$inactiveSlot")) and text(if(current==a)"Später heute" else "Zeitfenster beendet"))
            screenshot("w02-current")
            // No class-day fallback can fabricate a per-occurrence attendance action.
            val occurrenceAttendance=obj("/attendance/lesson-day?date=$day")
            val ids=if(occurrenceAttendance.getBoolean("active"))occurrenceAttendance.getJSONArray("lessons").rows().filter{it.getBoolean("teaching")&&it.getString("state")!="cancelled"}.map{it.getString("slotId")}.toSet()else emptySet()
            for(slot in slots){
                val id=slot.getString("id")
                if(id in ids)shown(hasTestTag("home-teacher-attendance-$id")).assertIsEnabled()
                else compose.onAllNodesWithTag("home-teacher-attendance-$id").assertCountEquals(0)
            }
            // Exact actual offering/date/slot from the signed timetable, never a generic course fallback.
            val follow=binding.getJSONArray("contexts").rows().single{it.getString("classId")==current}
            val offeringId=follow.getString("offeringId");val assignmentId=follow.getString("assignmentId")
            val exactPath="/academics/unterricht/$activeSlot?date=$day"
            val academicBefore=obj(exactPath)
            val occurrence=academicBefore.getJSONObject("occurrence")
            assertEquals(offeringId,occurrence.getString("offeringId"));assertEquals(assignmentId,occurrence.getString("assignmentId"));assertEquals(current,occurrence.getString("classId"))
            touch(hasTestTag("home-teacher-unterricht-$activeSlot"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Unterricht(activeSlot,day)}
            shown(hasTestTag("unterricht-occurrence-$activeSlot"))
            assertEquals(actor,model.session?.actor);screenshot("w02-exact-academic-follow-up")
            androidx.test.espresso.Espresso.pressBack()
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Home}
            assertEquals(academicBefore.toString(),obj(exactPath).toString())
            val correction=fixture.getJSONObject("correctionAcceptance");val taskSummary=obj("/academics/grading/summary")
            assertEquals(correction.getInt("correctionsNeeded"),taskSummary.getInt("correctionsNeeded"))
            shown(hasTestTag("home-teacher-corrections-needed") and text("1 Abgabe wartet auf Korrektur"))
            val active=taskSummary.optBoolean("lessonOccurrenceTasksActive")
            val count=if(active&&!taskSummary.isNull("missingTeachingOccurrences"))taskSummary.getInt("missingTeachingOccurrences")else if(!active)taskSummary.getInt("missingTeachingGroups")else null
            val tag=if(active)"home-teacher-missing-occurrences" else "home-teacher-missing-groups"
            if(count!=null&&count>0){
                val number=java.text.NumberFormat.getIntegerInstance(german).format(count)
                shown(hasTestTag(tag) and text((if(active)"Heute noch nicht dokumentierte Unterrichtsstunden" else "Heutige Einsätze ohne Unterrichtsprotokoll")+": "+number))
            }else compose.onAllNodesWithTag(tag).assertCountEquals(0)
            screenshot("u11-correction-count")
            touch(text("Jetzt korrigieren"));compose.waitUntil(25_000){nav.value.page is WorkspacePage.Gradebook}
            shown(hasText("QA U11 received and not received",substring=true))
            androidx.test.espresso.Espresso.pressBack()
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Home}
            touch(hasTestTag("home-teacher-unterricht-$inactiveSlot"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Unterricht(inactiveSlot,day)}
            shown(hasTestTag("unterricht-occurrence-$inactiveSlot"));assertEquals(actor,model.session?.actor);screenshot("w02-other-occurrence")
            val after=obj("/attendance/classes/$a/days/$day");assertEquals(before.getString("state"),after.getString("state"));assertEquals(before.getJSONArray("rows").toString(),after.getJSONArray("rows").toString())
            signOut();signIn("teacher-other",Persona.Teacher);assertEquals(0,obj("/school/timetable?view=today").getJSONArray("slots").length())
            shown(text("Für heute sind keine Stunden geplant."));compose.onAllNodes(text("Jetzt")).assertCountEquals(0);screenshot("w02-empty")
            val none=obj("/academics/grading/summary")
            assertEquals(0,none.getInt("correctionsNeeded"));assertEquals(0,none.getInt("missingTeachingGroups"))
            compose.onAllNodesWithTag("home-teacher-corrections-needed").assertCountEquals(0)
            compose.onAllNodesWithTag("home-teacher-missing-groups").assertCountEquals(0)
            compose.onAllNodesWithTag("home-teacher-missing-occurrences").assertCountEquals(0)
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
            val primary=todays.single{it.getString("classId")==a};val subject=todays.single{it.getString("classId")==b}
            val primaryOpen=hasTestTag("teacher-timetable-slot-$day-${primary.getString("id")}")
            val subjectOpen=hasTestTag("teacher-timetable-slot-$day-${subject.getString("id")}")
            shown(primaryOpen).assertIsEnabled();shown(subjectOpen).assertIsEnabled()
            compose.onAllNodesWithText("Klassenanwesenheit öffnen",substring=false).assertCountEquals(0)
            screenshot("w24-lesson")
            for(slot in listOf(primary,subject)){
                val id=slot.getString("id");touch(hasTestTag("teacher-timetable-slot-$day-$id"))
                compose.waitUntil(25_000){nav.value.page==WorkspacePage.Unterricht(id,day.toString())}
                val detail=obj("/academics/unterricht/$id?date=$day").getJSONObject("occurrence")
                assertEquals(id,detail.getString("slotId"));assertEquals(day.toString(),detail.getString("date"));assertEquals(slot.getString("classId"),detail.getString("classId"))
                shown(hasTestTag("unterricht-occurrence-$id"))
                androidx.test.espresso.Espresso.pressBack()
                compose.waitUntil(25_000){nav.value.page is WorkspacePage.Timetable}
                shown(hasTestTag("teacher-timetable-slot-$day-$id")).assertIsEnabled();assertEquals(actor,model.session?.actor)
            }
            // Legacy class-day authorization was independently verified; opening
            // Unterricht must not create/modify any class-day attendance record.
            val after=obj("/attendance/classes/$a/days/$day")
            assertEquals(before.getString("state"),after.getString("state"));assertEquals(before.getJSONArray("rows").toString(),after.getJSONArray("rows").toString())
            signOut();signIn("guardian-de",Persona.Guardian)
            val published=obj("/events/$eventId")
            assertEquals(eventId,published.getString("id"));assertEquals("published",published.getString("state"))
            val eventCopy=published.getJSONObject("copy").getJSONObject("de")
            assertEquals(title,eventCopy.getString("title"));assertEquals(binding.getString("body"),eventCopy.getString("body"))
            touch(tab("Kalender"))
            val eventRow=hasText(title,substring=true) and hasClickAction()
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
            compose.onAllNodes(primaryOpen).assertCountEquals(0)
            compose.onAllNodes(subjectOpen).assertCountEquals(0)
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
            assertTrue(pupils.any{it.getString("id")==id("ahmed")});assertTrue(pupils.any{it.getString("id")==id("omar")})
            touch(tab("Mehr"));shown(text("Hausaufgaben"));compose.onAllNodesWithText("Lernbericht",substring=false).assertCountEquals(0)
            compose.runOnIdle{nav.value.open(WorkspacePage.Report(id("ahmed")))}
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.More}
            shown(text("Hausaufgaben"));compose.onAllNodesWithText(title,substring=true).assertCountEquals(0);screenshot("w26-teacher-report-retired")
            obj("$path/results/publish",JSONObject().put("revision",binding.getInt("revision")).put("reviewedRows",JSONArray().put(JSONObject().put("studentId",id("ahmed")).put("revision",binding.getInt("markRevision")))))
            val source=examSources(report(id("ahmed"))).single();assertEquals(0.0,source.getDouble("numerator"),0.0001);assertEquals(25.0,source.getDouble("maximum"),0.0001);assertTrue(source.getBoolean("included"));assertEquals("published",source.getString("visibility"))
            assertTrue(examSources(report(id("omar"))).isEmpty())
            assertEquals(actor,model.session?.actor)
            signOut();signIn("guardian-de",Persona.Guardian)
            val currentYear=list("/academics/reports/students/${id("ahmed")}/years").single{it.getBoolean("current")}
            val family=obj("/academics/reports/students/${id("ahmed")}?yearId=${currentYear.getString("id")}")
            assertEquals(binding.getString("yearId"),currentYear.getString("id"));assertEquals(0.0,examSources(family).single().getDouble("numerator"),0.0001)
            touch(tab("Kinder"));shown(text("Prüfungen"));compose.onAllNodesWithText("Lernbericht",substring=false).assertCountEquals(0);screenshot("w26-family-report-retired")
            signOut();signIn("guardian-other",Persona.Guardian);denied("/academics/reports/students/${id("ahmed")}?$query")
            signOut();signIn("admin",Persona.Admin);compose.runOnIdle{nav.value.open(WorkspacePage.Report())};shown(text("Klassenübersicht"));screenshot("w26-admin-oversight-retained")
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
            touch(tab("Mehr"));shown(text("Hausaufgaben"));compose.onAllNodesWithText("Lernbericht",substring=false).assertCountEquals(0)
            compose.runOnIdle{nav.value.open(WorkspacePage.Report(id("ahmed")))}
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.More}
            screenshot("w26-manual-retired")
            // Formal UI is retired. Preserve the signed existing API recovery
            // witness at the exact same manual range, without pretending that
            // the former report UI still displays the retry or a result.
            val exactPath="/academics/reports/students/${id("ahmed")}?from=$manual&to=$today"
            assertTrue(armed.createNewFile())
            try{obj(exactPath);fail("Expected the isolated exact range 503") }catch(error:HttpFailure){assertEquals(503,error.status)}
            assertTrue(retried.createNewFile())
            val returned=obj(exactPath)
            assertEquals(manual,returned.getString("from"));assertEquals(today,returned.getString("to"))
            val source=returned.getJSONArray("sources").rows().single{it.optString("resourceId")==binding.getString("examId")&&it.getString("kind")=="exam"}
            assertEquals(0.0,source.getDouble("numerator"),0.0001);assertEquals(25.0,source.getDouble("maximum"),0.0001);assertTrue(source.getBoolean("included"))
            assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Tabs,nav.value.page)
            compose.onAllNodesWithText(title,substring=true).assertCountEquals(0)
        }finally{armed.delete();retried.delete();cleanup()}
    }

    /** Isolated lesson-cutover fixture, not a legacy daily sheet. The two
     * occurrences use the same class and day, but never share a roster. */
    @Test fun nativeActualLessonAttendanceAllRoles(){
        init()
        try{
            val binding=fixture.getJSONObject("lessonAttendanceAcceptance")
            val day=binding.getString("day");val child=binding.getString("child")
            val first=binding.getString("firstSlot");val second=binding.getString("secondSlot")
            fun schoolDay()=obj("/attendance/lesson-day?date="+day)
            fun slotRecord(slot:String)=schoolDay().getJSONArray("lessons").rows().single{it.getString("slotId")==slot}
            fun sheet(slot:String)=obj("/attendance/lessons/"+slot+"/days/"+day)
            signIn("guardian-de",Persona.Guardian)
            val options=obj("/children/"+child+"/attendance/lesson-excuses?date="+day)
            assertTrue(options.getBoolean("active"))
            val eligible=options.getJSONArray("lessons").rows()
            assertTrue(eligible.any{it.getJSONObject("lesson").getString("slotId")==first&&it.getBoolean("eligible")})
            val firstLesson=eligible.single{it.getJSONObject("lesson").getString("slotId")==first}.getJSONObject("lesson")
            compose.runOnIdle{nav.value.open(WorkspacePage.Excuse(child,day))}
            touch(text("Einzelne Stunde"))
            val label=de.madrasty.app.attendance.lessonLabel(firstLesson,true)+" · "+de.madrasty.app.attendance.lessonDetails(firstLesson)
            touch(hasText(label,substring=true))
            shown(hasSetTextAction() and hasText("Grund",substring=true)).performTextReplacement("QA isolierter Grund")
            touch(text("Entschuldigung senden"));touch(text("Bestätigen"))
            shown(text("Entschuldigung gesendet."))
            val receipt=obj("/children/"+child+"/attendance/lesson-excuses?date="+day).getJSONArray("receipts").rows().single{it.getString("reason")=="QA isolierter Grund"}
            assertEquals(listOf(first),receipt.getJSONArray("targets").rows().map{it.getJSONObject("lesson").getString("slotId")})
            screenshot("lesson-guardian-excuse-first")
            signOut();signIn("teacher",Persona.Teacher)
            assertEquals("unstarted",slotRecord(second).getString("state"))
            compose.runOnIdle{nav.value.switchRoot(SchoolTab.Attendance);nav.value.attendanceSlot=first;nav.value.attendanceClass=null;nav.value.attendanceDate=day}
            // A guardian excuse can legitimately materialize this exact sheet already.
            if(slotRecord(first).getString("state")=="unstarted")touch(text("Anwesenheit öffnen"))
            shown(text("Entschuldigung geschützt"))
            val opened=sheet(first)
            val childRow=opened.getJSONArray("rows").rows().single{it.getString("studentId")==child}
            assertEquals("absent_excused",childRow.getString("status"));assertTrue(childRow.getBoolean("locked"))
            val unmarked=opened.getJSONArray("rows").rows().filter{it.isNull("status")&&!it.getBoolean("locked")}
            if(unmarked.isNotEmpty())touch(text("Alle anwesend (nur nicht erfasste)") and isEnabled())
            // Approval becomes enabled only after the actual authorized roster GET
            // reconciles the bulk command. Verify exact row effects before approval.
            shown(text("Anwesenheit bestätigen") and isEnabled())
            val marked=sheet(first).getJSONArray("rows").rows()
            val preserved=marked.single{it.getString("id")==childRow.getString("id")}
            assertEquals("absent_excused",preserved.getString("status"));assertTrue(preserved.getBoolean("locked"))
            assertEquals(childRow.getInt("revision"),preserved.getInt("revision"))
            unmarked.forEach{prior->
                val actual=marked.single{it.getString("id")==prior.getString("id")}
                assertEquals("present",actual.getString("status"));assertTrue(actual.getInt("revision")>prior.getInt("revision"))
            }
            touch(text("Anwesenheit bestätigen") and isEnabled());touch(text("Bestätigen") and isEnabled())
            shown(text("Bestätigt"))
            assertEquals("approved",sheet(first).getJSONObject("lesson").getString("state"))
            assertEquals("unstarted",slotRecord(second).getString("state"))
            screenshot("lesson-teacher-approved-first")
            signOut();signIn("admin",Persona.Admin)
            assertTrue(slotRecord(second).isNull("counts"));assertFalse(slotRecord(second).getBoolean("canMark"))
            assertEquals("approved",slotRecord(first).getString("state"))
            compose.runOnIdle{nav.value.open(WorkspacePage.AttendanceReview(date=day))}
            shown(hasText("Bestätigte / geplante Stunden: 1 / 2",substring=true))
            compose.onAllNodes(text("Bestätigte Anwesenheit") and hasClickAction()).assertCountEquals(1)
            compose.onAllNodes(text("Anwesenheit bestätigen") and hasClickAction()).assertCountEquals(0)
            screenshot("lesson-admin-approved-count")
            signOut();signIn("guardian-de",Persona.Guardian)
            val history=obj("/children/"+child+"/attendance/lessons?from="+day+"&to="+day+"&limit=30")
            val entries=history.getJSONArray("entries").rows()
            assertTrue(entries.any{it.getJSONObject("lesson").getString("slotId")==first&&it.getString("publication")=="approved"&&it.getString("status")=="absent_excused"})
            assertFalse(entries.any{it.getJSONObject("lesson").getString("slotId")==second&&it.getString("publication")=="approved"})
            compose.runOnIdle{nav.value.open(WorkspacePage.AttendanceHistory(child=child))}
            shown(text("Anwesenheit je Unterrichtsstunde"))
            shown(text("Entschuldigt") and !hasClickAction())
            screenshot("lesson-guardian-confirmed-first")
        }finally{cleanup()}
    }

}
