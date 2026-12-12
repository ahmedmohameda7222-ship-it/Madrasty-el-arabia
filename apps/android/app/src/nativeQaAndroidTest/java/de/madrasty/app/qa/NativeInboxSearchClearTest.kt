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

class NativeInboxSearchClearTest {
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
            error("Unexpected external window obscured Native Inbox capture")
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"guardian-de-inbox-search-clear-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0604NativeInboxVisibleClearRestoresAuthorizedQueryAndFocus(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-ar")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-ar@madrasty\\.invalid")))
        val binding=fixture.getJSONObject("inboxSearchClear")
        val first=binding.getString("first")
        val second=binding.getString("second")
        check(first!=second&&listOf(first,second).all{it.matches(Regex("[a-f0-9-]{36}"))})
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val rows=JSONObject(model.schoolRequest("/threads?limit=30&includeEmpty=false&archived=false&unread=false")).getJSONArray("data")
            (0 until rows.length()).map{index->
                val row=rows.getJSONObject(index)
                listOf(row.getString("id"),row.getString("latestPreview"),row.getBoolean("pinned"),
                    row.getBoolean("muted"),row.getBoolean("archived"),row.getInt("unread"))
            }
        }
        fun preview(id:String)=compose.onNodeWithTag("thread-row-preview-"+id,useUnmergedTree=true)
        fun <T> step(name:String,block:()->T):T{
            try{return block()}catch(error:Throwable){
                android.util.Log.e("MadrastyNativeQA","Native Inbox query stage="+name+" failure="+error.javaClass.simpleName)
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
            assertEquals(Persona.Guardian,actor.persona)
            val baseline=authority()
            assertEquals(setOf(first,second),baseline.map{it[0]}.toSet())
            assertEquals(2,baseline.size)
            val contact=compose.onNode(hasClickAction() and hasText("Kontakt",substring=false) and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab) and
                SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
            val field=compose.onNode(hasSetTextAction(),useUnmergedTree=true)
            val clear=compose.onNodeWithContentDescription("Suche zurücksetzen",useUnmergedTree=true)
            val empty=compose.onNodeWithText("Es gibt noch keine Einträge",substring=false)
            fun root(query:String)=compose.runOnIdle{
                assertEquals(WorkspacePage.Tabs,nav.page)
                assertEquals(SchoolTab.Messages,nav.tab)
                assertEquals(SchoolTab.Messages,nav.activeTab(Persona.Guardian))
                assertEquals("chat",nav.communicationSection)
                assertEquals("all",nav.inbox.filter)
                assertFalse(nav.hasTabCaller())
                assertEquals(query,nav.inbox.search)
                assertEquals(actor,model.session?.actor)
            }
            fun matching(id:String,other:String,query:String){
                compose.waitUntil(15_000){preview(id).isDisplayed()&&nav.inbox.list.layoutInfo.totalItemsCount==1}
                preview(id).assertIsDisplayed()
                preview(other).assertDoesNotExist()
                empty.assertDoesNotExist()
                field.assertIsFocused()
                root(query)
            }
            fun restored(){
                compose.waitUntil(15_000){preview(first).isDisplayed()&&preview(second).isDisplayed()&&nav.inbox.list.layoutInfo.totalItemsCount==2}
                field.assertIsFocused()
                clear.assertDoesNotExist()
                empty.assertDoesNotExist()
                root("")
            }
            step("baseline"){
                contact.assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(25_000){preview(first).isDisplayed()&&preview(second).isDisplayed()&&nav.inbox.list.layoutInfo.totalItemsCount==2}
                field.assertIsDisplayed().assertHeightIsAtLeast(56.dp)
                clear.assertDoesNotExist()
                root("")
            }
            step("first-match"){
                field.performTouchInput{click()}
                // Existing Inbox is debounced, not submit-based. No synthetic
                // Explorer navigation or forced keyboard/focus restoration.
                field.performTextInput("AsterProof")
                matching(first,second,"AsterProof")
                clear.assertIsDisplayed().assertIsEnabled().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
            }
            step("no-match"){
                // Single SetText edit from an existing focused text field avoids
                // inserting an unintended transient query or losing focus.
                field.performTextReplacement("NoSuchQAInboxTag")
                compose.waitUntil(15_000){empty.isDisplayed()}
                preview(first).assertDoesNotExist()
                preview(second).assertDoesNotExist()
                assertEquals(0,nav.inbox.list.layoutInfo.totalItemsCount)
                field.assertIsFocused()
                root("NoSuchQAInboxTag")
                capture("no-match")
            }
            step("visible-clear"){
                clear.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                restored()
                capture("restored")
            }
            step("focused-alternate"){
                field.performTextInput("BirchProof")
                matching(second,first,"BirchProof")
                clear.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                restored()
                assertEquals(baseline,authority())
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
