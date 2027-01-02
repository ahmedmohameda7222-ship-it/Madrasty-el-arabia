package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.View
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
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
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeOwnedDetailReselectionTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private fun JSONArray.objects()=(0 until length()).map(::getJSONObject)
    private fun tab(label:String)=hasClickAction() and
        (hasText(label,substring=false) or hasContentDescription(label,substring=false)) and
        SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
    private fun unique(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        return compose.onNode(match)
    }
    private fun label(text:String)=hasText(text,substring=false)
    private fun action(text:String)=label(text) and hasClickAction()
    private fun visible(node:SemanticsNodeInteraction):SemanticsNodeInteraction{
        if(!node.isDisplayed())node.performScrollTo()
        return node.assertIsDisplayed()
    }
    private fun tap(node:SemanticsNodeInteraction)=visible(node).assertIsEnabled().performTouchInput{click()}
    private fun appWindow():View{
        compose.waitUntil(8000){
            instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()==context.packageName&&
                compose.runOnIdle{WindowInspector.getGlobalWindowViews().count{it.hasWindowFocus()}==1}
        }
        return compose.runOnIdle{WindowInspector.getGlobalWindowViews().single{it.hasWindowFocus()}}
    }
    private fun capture(name:String,host:View){
        assertSame(host,appWindow())
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        try{
            assertSame(host,appWindow())
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"$name.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    private fun signed(
        who:String,persona:Persona,navigation:(JSONObject)->SchoolNavigation={SchoolNavigation()},
        exercise:(JSONObject,IdentityViewModel,SchoolNavigation)->Unit,
    ){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString(who)
        check(email.matches(Regex("qa-[a-f0-9]{32}\\."+Regex.escape(who)+"@madrasty\\.invalid")))
        val nav=navigation(fixture)
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            assertEquals(persona,model.session?.actor?.persona)
            exercise(fixture,model,nav)
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    private fun data(model:IdentityViewModel,path:String)=runBlocking(Dispatchers.Main.immediate){
        JSONObject(model.schoolRequest(path)).get("data")
    }
    private fun assertRoot(nav:SchoolNavigation,persona:Persona,owner:SchoolTab)=compose.runOnIdle{
        assertEquals(WorkspacePage.Tabs,nav.page)
        assertEquals(owner,nav.tab)
        assertEquals(owner,nav.activeTab(persona))
        assertFalse("The selected detail's single caller must be consumed",nav.hasTabCaller())
    }

    @Test fun uiT0403_nativeCleanDirectoryReselectionPopsToItsAuthorizedInbox(){
        signed("guardian-ar",Persona.Guardian){fixture,model,nav->
            val actor=requireNotNull(model.session).actor
            val chat=fixture.getJSONObject("chat")
            val thread=chat.getString("thread")
            val authorizedThreads="/threads?limit=30&includeEmpty=false&archived=false&unread=false"
            val messagePath="/threads/$thread/messages?limit=30"
            fun threadState()=(data(model,authorizedThreads) as JSONArray).objects().map{
                listOf(it.getString("id"),it.getString("latestPreview"),it.getBoolean("pinned"),
                    it.getBoolean("archived"),it.getBoolean("muted"),it.getInt("unread"))
            }
            fun messageState()=(data(model,messagePath) as JSONArray).objects().map{
                listOf(it.getString("id"),it.optString("body"),it.getJSONArray("attachments").length())
            }
            val originalThreads=threadState()
            assertTrue(originalThreads.any{it.first()==thread})
            val originalTranscript=messageState()
            assertTrue(originalTranscript.any{it[1]==chat.getString("greeting")})
            val directoryPath="/directory?limit=30&view=mine&query="
            fun allowedContacts()=(data(model,directoryPath) as JSONArray).objects().map{
                it.getString("id") to it.getString("displayName")
            }
            val contacts=allowedContacts()
            val teacher=contacts.single{it.second=="يوسف عبد الرحمن محمود"}.second

            tap(unique(tab("Kontakt")).assertIsNotSelected())
            assertRoot(nav,Persona.Guardian,SchoolTab.Messages)
            val host=appWindow()
            val threadRow=compose.onNodeWithTag("thread-row-preview-"+thread,useUnmergedTree=true)
            compose.waitUntil(25_000){threadRow.isDisplayed()}
            tap(unique(hasTestTag("contact-compose")))
            compose.runOnIdle{
                assertEquals(WorkspacePage.Directory,nav.page)
                assertTrue(nav.hasTabCaller())
                assertEquals(actor,model.session?.actor)
            }
            compose.onAllNodes(action("Alle Personen")).assertCountEquals(0)
            visible(unique(hasText(teacher,substring=true)))
            val directoryField=hasSetTextAction() and label("Name oder Funktion")
            unique(directoryField)
            unique(tab("Kontakt")).assertIsDisplayed().assertIsSelected()
            capture("guardian-de-directory-reselect-detail",host)
            unique(tab("Kontakt")).assertIsDisplayed().assertIsSelected().performTouchInput{click()}
            compose.waitUntil(25_000){threadRow.isDisplayed()}
            assertRoot(nav,Persona.Guardian,SchoolTab.Messages)
            compose.onAllNodes(directoryField).assertCountEquals(0)
            unique(tab("Kontakt")).assertIsSelected()
            compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            assertSame(host,appWindow())
            assertTrue(threadState()==originalThreads&&messageState()==originalTranscript&&allowedContacts()==contacts)
            capture("guardian-de-directory-reselect-root",host)
        }
    }

    @Test fun uiT0403_nativeApprovedAttendanceHistoryReselectionPopsToItsOwnRoster(){
        signed("teacher",Persona.Teacher,navigation={fixture->
            val scope=fixture.getJSONObject("monitorAttendance")
            // Reuse the approved root fixture's existing Home entry inputs;
            // do not select a tab, open an overlay or mutate any roster.
            SchoolNavigation().apply{attendanceClass=scope.getString("classId");attendanceDate=LocalDate.parse(scope.getString("date")).toString()}
        }){fixture,model,nav->
            val actor=requireNotNull(model.session).actor
            val approved=fixture.getJSONObject("monitorAttendance")
            val classroom=approved.getString("classId")
            val date=approved.getString("date")
            val rowId=approved.getString("rowId")
            fun schoolDay()=data(model,"/attendance/classes/$classroom/days/$date") as JSONObject
            fun history()=data(model,"/attendance/rows/$rowId/history") as JSONObject
            val baseline=schoolDay()
            val records=baseline.getJSONArray("rows").objects()
            assertEquals("approved",baseline.getString("state"))
            assertTrue(records.size>=2)
            val index=records.indexOfFirst{it.getString("id")==rowId}
            check(index>=0)
            val pupil=records[index]
            val previous=history()
            assertEquals(rowId,previous.getJSONObject("row").getString("id"))
            assertEquals(date,previous.getString("schoolDate"))
            assertEquals(baseline.getString("id"),previous.getString("sheetId"))
            assertTrue(previous.getJSONArray("revisions").length()>0)
            tap(unique(tab("Anwesenheit")).assertIsNotSelected())
            assertRoot(nav,Persona.Teacher,SchoolTab.Attendance)
            val host=appWindow()
            unique(label("Liste bestätigt"))
            unique(hasText(pupil.getString("studentNumber"),substring=true))
            val historyButtons=action("Bestätigung und Korrekturen")
            compose.waitUntil(25_000){compose.onAllNodes(historyButtons).fetchSemanticsNodes().size==records.size}
            tap(compose.onAllNodes(historyButtons)[index])
            compose.runOnIdle{
                assertEquals(WorkspacePage.AttendanceHistory(classId=classroom,rowId=rowId),nav.page)
                assertTrue(nav.hasTabCaller())
                assertEquals(actor,model.session?.actor)
            }
            visible(unique(label("Anwesenheitsverlauf")))
            visible(unique(hasText(pupil.getString("displayName"),substring=true)))
            visible(unique(label("Ursprüngliche Bestätigung")))
            unique(tab("Anwesenheit")).assertIsDisplayed().assertIsSelected()
            capture("teacher-de-attendance-history-reselect-detail",host)
            unique(tab("Anwesenheit")).assertIsDisplayed().assertIsSelected().performTouchInput{click()}
            assertRoot(nav,Persona.Teacher,SchoolTab.Attendance)
            visible(unique(label("Liste bestätigt")))
            unique(tab("Anwesenheit")).assertIsSelected()
            compose.onAllNodes(label("Anwesenheitsverlauf") and !hasClickAction()).assertCountEquals(0)
            compose.onAllNodes(label("Ursprüngliche Bestätigung")).assertCountEquals(0)
            compose.runOnIdle{
                assertEquals(actor,model.session?.actor)
                assertEquals(classroom,nav.attendanceClass)
                assertEquals(date,nav.attendanceDate)
            }
            assertSame(host,appWindow())
            assertEquals("approved",schoolDay().getString("state"))
            assertTrue(schoolDay().getJSONArray("rows").toString()==baseline.getJSONArray("rows").toString())
            assertTrue(history().toString()==previous.toString())
            capture("teacher-de-attendance-history-reselect-root",host)
        }
    }
}
