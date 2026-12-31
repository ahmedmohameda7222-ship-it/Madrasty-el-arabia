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
            touch(tab("Mehr"));touch(text("Unterricht und Aktivitäten"));compose.waitUntil(25_000){nav.value.page is WorkspacePage.AcademicWork}
            touch(text("Übersicht anzeigen"))
            fun within(section:String,matcher:SemanticsMatcher)=hasAnyAncestor(hasTestTag("lesson-summary-$section")) and matcher
            shown(within("attendance",text("Bestätigte Anwesenheit")))
            shown(within("attendance",hasText("Anwesend: 2",substring=true)))
            shown(within("teaching",hasText(a.getString("lessonTitle"),substring=true)))
            shown(within("teaching",hasText("Familien können eine neuere veröffentlichte Fassung sehen.",substring=true)))
            compose.onAllNodes(within("teaching",hasText(note,substring=true))).assertCountEquals(0)
            touch(within("teaching",text("Lehrkraftnotizen (schulintern)")));shown(within("teaching",hasText(note,substring=true)))
            shown(within("activities",hasText(a.getString("activityTitle"),substring=true)));shown(within("activities",text("Höchstpunktzahl: 10")))
            shown(within("homework",hasText(a.getString("homeworkTitle"),substring=true)))
            compose.onAllNodes(within("homework",hasText(a.getString("instructions"),substring=true))).assertCountEquals(0)
            touch(within("homework",text("Vorschau der für Familien sichtbaren Angaben")));shown(within("homework",hasText(a.getString("instructions"),substring=true)))
            screenshot("w11-saved-summary")
            touch(within("attendance",text("Anwesenheitsliste ansehen")))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Attendance&&nav.value.attendanceClass==classId&&nav.value.attendanceDate==day}
            compose.waitUntil(25_000){compose.onAllNodes(hasText(a.getString("className"),substring=true)).fetchSemanticsNodes().isNotEmpty()}
            val after=obj("/attendance/classes/$classId/days/$day");assertEquals(before.toString(),after.toString());assertEquals(actor,model.session?.actor)
            assertEquals(logBefore.toString(),obj("/academics/teaching-log/"+a.getString("logId")).toString());screenshot("w11-attendance-review")
            signOut();signIn("guardian-ar",Persona.Guardian)
            val child=a.getString("childId");val familyLesson=obj("/academics/lessons/"+a.getString("lessonId")+"?childId=$child")
            assertEquals(a.getString("lessonTitle"),familyLesson.getString("titleDe"));assertEquals(a.getString("lessonBody"),familyLesson.getString("bodyDe"));assertEquals(day,familyLesson.getString("latestDeliveryDate"));assertFalse(familyLesson.toString().contains(note))
            val work=obj("/academics/homework/"+a.getString("workId")+"?childId=$child");assertEquals(a.getString("instructions"),work.getString("instructions"))
            val mark=obj("/academics/activities/"+a.getString("activityId")+"?childId=$child");assertEquals(0.0,mark.getDouble("score"),0.0);assertEquals(10.0,mark.getDouble("maxScore"),0.0)
            try{api("/academics/teaching-log/"+a.getString("logId"));fail("Private teacher notes visible to guardian")}catch(error:HttpFailure){assertEquals(403,error.status)}
            denied("/academics/activities/"+a.getString("activityId")+"?childId="+a.getString("otherChildId"))
            signOut();signIn("guardian-other",Persona.Guardian);denied("/academics/lessons/"+a.getString("lessonId")+"?childId="+a.getString("strangerChildId"))
        }finally{cleanup()}
    }
}
