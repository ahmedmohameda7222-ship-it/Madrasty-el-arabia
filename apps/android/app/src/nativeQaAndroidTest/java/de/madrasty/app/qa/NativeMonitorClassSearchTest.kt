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

    private fun capture(stage:String){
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
            put(MediaStore.Downloads.DISPLAY_NAME,"admin-de-monitor-class-clear-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0604NativeMonitorKeepsLocalClassSearchAndRestoresSignedRows(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val binding=fixture.getJSONObject("monitorClassClear")
        val year=binding.getString("yearId").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val yearLabel=binding.getString("startsOn")+" – "+binding.getString("endsExclusive")
        val expected=binding.getJSONArray("expected")
        fun classes(json:org.json.JSONArray):List<List<Any>> = (0 until json.length()).map{index->
            val row=json.getJSONObject(index)
            listOf(row.getString("classId"),row.getString("code"),row.getString("nameDe"),row.getInt("studentCount"))
        }
        val wanted=classes(expected)
        assertEquals(setOf("QA_A","QA_B"),wanted.map{it[1]}.toSet())
        assertEquals(2,wanted.size)
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            classes(JSONObject(model.schoolRequest("/school/monitor/classes?yearId=$year")).getJSONArray("data"))
        }
        fun clean(value:String)=value.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")
        fun label(value:String)=SemanticsMatcher("exact logical confirmed Monitor label"){node->
            if(SemanticsProperties.Text !in node.config)false else
                node.config[SemanticsProperties.Text].any{clean(it.text)==value}
        }
        fun rowMatcher(code:String):SemanticsMatcher{
            val entity=wanted.single{it[1]==code}
            return label(code+" · "+entity[2]) and hasClickAction()
        }
        fun row(code:String)=compose.onNode(rowMatcher(code))
        fun shown(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed()
        }
        fun <T> step(name:String,block:()->T):T{
            try{return block()}catch(error:Throwable){
                android.util.Log.e("MadrastyNativeQA","Native Monitor class query stage="+name+" failure="+error.javaClass.simpleName)
                throw error
            }
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Box(Modifier.fillMaxSize()){
                            model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,nav)}}
                        }
                    }
                }
            }
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val admin=compose.onNode(hasClickAction() and hasText("Admin",substring=false) and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
            val title=compose.onNodeWithText("Klassenübersicht",substring=false)
            val entry=compose.onNode(hasClickAction() and hasText("Klassenübersicht",substring=false))
            val selectedYear=compose.onNode(label(yearLabel) and isSelected())
            val field=compose.onNode(hasSetTextAction(),useUnmergedTree=true)
            val clear=compose.onNodeWithContentDescription("Suche zurücksetzen",useUnmergedTree=true)
            val empty=compose.onNodeWithText("Keine Treffer für diese Suche",substring=false)
            fun root(){
                compose.runOnIdle{
                    assertEquals(WorkspacePage.AcademicMonitor,nav.page)
                    assertEquals(SchoolTab.More,nav.tab)
                    assertEquals(actor,model.session?.actor)
                }
                selectedYear.assertIsSelected()
            }
            fun matching(result:String,excluded:String){
                shown(row(result))
                row(excluded).assertDoesNotExist()
                empty.assertDoesNotExist()
                field.assertIsFocused()
                root()
            }
            fun restored(){
                field.assertIsFocused()
                clear.assertDoesNotExist()
                empty.assertDoesNotExist()
                shown(row("QA_A"))
                shown(row("QA_B"))
                field.assertIsFocused()
                root()
            }
            step("signed-monitor"){
                admin.assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(20_000){nav.tab==SchoolTab.More}
                compose.waitUntil(20_000){entry.isDisplayed()||compose.onAllNodes(hasClickAction() and hasText("Klassenübersicht",substring=false)).fetchSemanticsNodes().size==1}
                shown(entry)
                entry.performTouchInput{click()}
                compose.waitUntil(25_000){nav.page==WorkspacePage.AcademicMonitor&&
                    compose.onAllNodes(hasSetTextAction(),useUnmergedTree=true).fetchSemanticsNodes().size==1}
                shown(title)
                // The input mounts after the year list, before the independent
                // signed class read resolves. Wait for the real decoded rows,
                // not just the input, before scrolling to their exact targets.
                compose.waitUntil(25_000){
                    listOf("QA_A","QA_B").all{code->
                        compose.onAllNodes(rowMatcher(code)).fetchSemanticsNodes().size==1
                    }
                }
                shown(row("QA_A"))
                shown(row("QA_B"))
                root()
                shown(field)
                field.assertHeightIsAtLeast(56.dp)
                clear.assertDoesNotExist()
            }
            step("local-trimmed-match"){
                field.performTouchInput{click()}
                field.performTextInput(" qa_a ")
                matching("QA_A","QA_B")
                clear.assertIsDisplayed().assertIsEnabled().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
            }
            step("local-no-match"){
                field.performTextReplacement("ZZNoSuchClass")
                empty.assertIsDisplayed()
                row("QA_A").assertDoesNotExist()
                row("QA_B").assertDoesNotExist()
                field.assertIsFocused()
                root()
                capture("no-match")
            }
            step("actual-clear"){
                clear.assertIsDisplayed().performTouchInput{click()}
                restored()
                capture("restored")
            }
            step("focused-alternate"){
                field.performTextInput("QA_B")
                matching("QA_B","QA_A")
                clear.assertIsDisplayed().performTouchInput{click()}
                restored()
                assertEquals(wanted,authority())
            }
        }finally{
            if(model.session!=null){
                compose.runOnIdle{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
