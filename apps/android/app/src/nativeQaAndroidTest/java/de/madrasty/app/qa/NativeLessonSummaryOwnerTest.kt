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
class NativeLessonSummaryOwnerTest {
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
    private fun api(path:String):Any=runBlocking(Dispatchers.Main.immediate){
        JSONObject(model.schoolRequest(path)).get("data")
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
    private fun tab(label:String)=text(label) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
    private fun screenshot(stage:String){
        compose.waitForIdle();instrumentation.waitForIdleSync()
        val pixels=captureStableAppOwnedRaster(instrumentation,context.packageName,stage);val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"native-owner-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{pixels.recycle()}
    }

    @Test fun w11NativeLessonSummaryFamilyAndAttendance(){
        init()
        try{
            val a=fixture.getJSONObject("lessonSummaryAcceptance");val day=a.getString("day");val classId=a.getString("classId")
            val offering=a.getString("offeringId");val note=a.getString("privateNote")
            signIn("teacher",Persona.Teacher);val actor=requireNotNull(model.session).actor
            val scopes=list("/academics/offerings").filter{it.getBoolean("canLog")};assertEquals(listOf(offering),scopes.map{it.getString("id")})
            val before=obj("/attendance/classes/$classId/days/$day");assertEquals("approved",before.getString("state"));assertEquals(2,before.getJSONObject("counts").getInt("present"))
            val logBefore=obj("/academics/teaching-log/"+a.getString("logId"));assertEquals(note,logBefore.getString("deliveredNotes"));assertEquals(a.getString("publicationId"),logBefore.getString("lessonVersionId"))
            touch(tab("Mehr"));shown(text("Unterricht"))
            compose.onAllNodes(text("Unterricht und Aktivitäten")).assertCountEquals(0)
            compose.runOnIdle{nav.value.open(WorkspacePage.Curriculum(lesson=a.getString("lessonId")))}
            shown(text("Historischer Eintrag · Nur lesen"));shown(hasText(a.getString("lessonTitle"),substring=true))
            shown(hasText(a.getString("lessonBody"),substring=true))
            compose.onAllNodes(hasText(note,substring=true)).assertCountEquals(0)
            compose.onAllNodes(text("Unterricht bearbeiten")).assertCountEquals(0)
            screenshot("w11-historical-lesson")
            compose.runOnIdle{nav.value.back();nav.value.open(WorkspacePage.AcademicWork(activity=a.getString("activityId")))}
            shown(text("Historischer Eintrag · Nur lesen"));shown(hasText(a.getString("activityTitle"),substring=true))
            shown(hasText("Höchstpunktzahl",substring=true) and hasText("10",substring=true))
            screenshot("w11-historical-activity")
            val after=obj("/attendance/classes/$classId/days/$day");assertEquals(before.toString(),after.toString());assertEquals(actor,model.session?.actor)
            assertEquals(logBefore.toString(),obj("/academics/teaching-log/"+a.getString("logId")).toString())
            signOut();signIn("guardian-ar",Persona.Guardian)
            val child=a.getString("childId");val familyLesson=obj("/academics/lessons/"+a.getString("lessonId")+"?childId=$child")
            assertEquals(a.getString("lessonTitle"),familyLesson.getString("titleDe"));assertEquals(a.getString("lessonBody"),familyLesson.getString("bodyDe"));assertEquals(day,familyLesson.getString("latestDeliveryDate"));assertFalse(familyLesson.toString().contains(note))
            // The identical signed publication is now reached through the
            // real parent Unterricht subject/history controls, not fixtures
            // standing in for screen state.
            val history=list("/academics/lessons?limit=25&offeringId=$offering&childId=$child&history=chronological")
            val delivered=history.single{it.getString("id")==a.getString("lessonId")}
            assertEquals("delivered",delivered.getString("guardianHistoryState"));assertEquals(day,delivered.getString("guardianHistoryDate"))
            val subjects=list("/academics/offerings?childId=$child")
            val current=subjects.single{it.getString("id")==offering}
            assertEquals(day,current.getJSONObject("lastTaught").getString("date"))
            compose.runOnIdle{nav.value.child=child}
            touch(tab("Kinder"))
            touch(text("Unterricht"))
            val subject=hasTestTag("guardian-curriculum-subject-$offering")
            shown(subject and hasText(a.getString("lessonTitle"),substring=true))
            compose.onAllNodes(text("Keine kommende Stunde veröffentlicht.")).assertCountEquals(0)
            screenshot("guardian-unterricht-subjects")
            touch(subject)
            val row=hasTestTag("curriculum-history-row-"+a.getString("lessonId"))
            shown(hasTestTag("guardian-curriculum-phase-delivered"))
            shown(row and hasText(a.getString("lessonTitle"),substring=true))
            screenshot("guardian-unterricht-history")
            touch(row)
            shown(text(a.getString("lessonTitle")));shown(text(a.getString("lessonBody")))
            compose.onAllNodes(hasText("laut Stundenplan",substring=true)).assertCountEquals(0)
            compose.onAllNodes(hasText(note,substring=true)).assertCountEquals(0)
            screenshot("guardian-unterricht-detail")
            androidx.test.espresso.Espresso.pressBack();shown(row)
            androidx.test.espresso.Espresso.pressBack();shown(subject)
            androidx.test.espresso.Espresso.pressBack();shown(text("Unterricht"))
            // Existing homework or notice destination remains legal only for
            // the signed child; direct publication retains its exact Back.
            compose.runOnIdle{nav.value.open(WorkspacePage.Curriculum(child,a.getString("lessonId")))}
            shown(text(a.getString("lessonBody")))
            androidx.test.espresso.Espresso.pressBack()
            shown(text("Unterricht"))

            val work=obj("/academics/homework/"+a.getString("workId")+"?childId=$child");assertEquals(a.getString("instructions"),work.getString("instructions"))
            val mark=obj("/academics/activities/"+a.getString("activityId")+"?childId=$child");assertEquals(0.0,mark.getDouble("score"),0.0);assertEquals(10.0,mark.getDouble("maxScore"),0.0)
            try{api("/academics/teaching-log/"+a.getString("logId"));fail("Private teacher notes visible to guardian")}catch(error:HttpFailure){assertEquals(403,error.status)}
            denied("/academics/activities/"+a.getString("activityId")+"?childId="+a.getString("otherChildId"))
            signOut();signIn("guardian-other",Persona.Guardian);denied("/academics/lessons/"+a.getString("lessonId")+"?childId="+a.getString("strangerChildId"))
        }finally{cleanup()}
    }

    @Test fun w11NativeTeacherUnterrichtAtomicPlanDelivery(){
        init()
        try{
            val a=fixture.getJSONObject("unterrichtAcceptance");val day=a.getString("day")
            val first=a.getString("firstSlot");val second=a.getString("secondSlot");val offering=a.getString("offeringId")
            val firstPath="/academics/unterricht/$first?date=$day";val secondPath="/academics/unterricht/$second?date=$day"
            val title="QA Native Unterricht Plan";val body="QA öffentlicher Unterrichtsinhalt";val note="QA vertrauliche interne Notiz"
            signIn("teacher",Persona.Teacher)
            val actor=requireNotNull(model.session).actor
            val unrelatedBefore=obj(secondPath)
            assertEquals("empty",obj(firstPath).getJSONObject("occurrence").getString("state"))
            touch(tab("Mehr"));touch(text("Unterricht"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Unterricht()}
            shown(text("Heute"));shown(text("Planung"))
            touch(hasText("09:00",substring=true) and hasText("Nicht geplant",substring=true) and hasClickAction())
            shown(hasTestTag("unterricht-occurrence-$first"))
            // Public plan review contains the exact content and no persisted row until confirmation.
            shown(text("Titel auf Deutsch") and hasSetTextAction()).performTextReplacement(title)
            shown(text("Unterrichtstext auf Deutsch") and hasSetTextAction()).performTextReplacement(body)
            touch(text("Planung veröffentlichen"));shown(hasAnyAncestor(hasTestTag("unterricht-review")) and hasText(title,substring=true))
            assertEquals(0,obj(firstPath).getJSONObject("occurrence").getInt("revision"));screenshot("w11-unterricht-plan-review")
            touch(text("Veröffentlichung bestätigen"));shown(text("Unterrichtsplanung veröffentlicht."))
            val planned=obj(firstPath);val initial=planned.getJSONObject("content")
            assertEquals("planned",planned.getJSONObject("occurrence").getString("state"));assertEquals(1,planned.getJSONObject("occurrence").getInt("revision"))
            assertTrue(initial.isNull("deliveredAt"));assertEquals(title,initial.getString("titleDe"));assertEquals(body,initial.getString("bodyDe"))
            val lesson=initial.getString("lessonId");val publication=initial.getString("publicationId")
            screenshot("w11-unterricht-planned")
            shown(text("Titel auf Deutsch") and hasSetTextAction()).assertTextContains(title)
            shown(text("Unterrichtstext auf Deutsch") and hasSetTextAction()).assertTextContains(body)
            shown(text("Interne Notiz (optional)") and hasSetTextAction()).performTextReplacement(note)
            touch(text("Unterricht bestätigen"));shown(hasAnyAncestor(hasTestTag("unterricht-review")) and hasText(note,substring=true))
            assertEquals("planned",obj(firstPath).getJSONObject("occurrence").getString("state"));screenshot("w11-unterricht-delivery-review")
            touch(text("Veröffentlichung bestätigen"));shown(text("Unterricht bestätigt und veröffentlicht."))
            val delivered=obj(firstPath);val content=delivered.getJSONObject("content")
            assertEquals("delivered",delivered.getJSONObject("occurrence").getString("state"));assertEquals(2,delivered.getJSONObject("occurrence").getInt("revision"))
            assertEquals(lesson,content.getString("lessonId"));assertEquals(publication,content.getString("publicationId"));assertEquals(note,content.getString("internalNote"));assertFalse(content.isNull("deliveredAt"));assertEquals(unrelatedBefore.toString(),obj(secondPath).toString())
            screenshot("w11-unterricht-delivered")
            val attendancePath="/attendance/lessons/$first/days/$day";val attendanceBefore=obj(attendancePath)
            touch(text("Anwesenheit öffnen"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.UnterrichtAttendance(first,day)}
            shown(hasText("QA_A",substring=true));assertEquals(attendanceBefore.toString(),obj(attendancePath).toString())
            androidx.test.espresso.Espresso.pressBack();compose.waitUntil(25_000){nav.value.page==WorkspacePage.Unterricht()}
            // A direct Home-style route is bound to the exact occurrence and opens Homework with a contextual date only.
            compose.runOnIdle{nav.value.open(WorkspacePage.Unterricht(first,day))}
            shown(hasTestTag("unterricht-occurrence-$first"))
            touch(text("Hausaufgabe erstellen"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Homework(offering=offering,create=true,lesson=lesson,contextDate=day)}
            shown(hasText("Unterricht am",substring=true));assertEquals(actor,model.session?.actor);screenshot("w11-unterricht-homework-context")
            signOut();signIn("guardian-ar",Persona.Guardian)
            val child=a.getString("child")
            val family=obj("/academics/lessons/$lesson?childId=$child")
            assertEquals(title,family.getString("titleDe"));assertEquals(body,family.getString("bodyDe"));assertEquals(day,family.getString("latestDeliveryDate"));assertFalse(family.toString().contains(note))
            try{api(firstPath);fail("Guardian may not access teacher occurrence or private note")}catch(error:HttpFailure){assertTrue(error.status in setOf(403,404))}
            signOut();signIn("guardian-other",Persona.Guardian);denied("/academics/lessons/$lesson?childId="+a.getString("strangerChildId"))
        }finally{cleanup()}
    }

}
