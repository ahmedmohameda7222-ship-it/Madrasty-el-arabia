package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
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
import de.madrasty.app.ui.isolate
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeInboxReselectionTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"guardian-de-light-inbox-clean-reselect-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0403_nativeCleanInboxReselectionScrollsItsOwnLiveList(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-ar")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-ar@madrasty\\.invalid")))
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val nav=SchoolNavigation()
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun api(path:String,body:JSONObject?=null,method:String="GET",key:String?=null)=
            runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path,body,method,key)).get("data")}
        fun JSONArray.objects()=(0 until length()).map(::getJSONObject)
        fun responseRows()=(api("/threads?limit=30&includeEmpty=false&archived=false&unread=false") as JSONArray).objects()
        fun state(rows:List<JSONObject>)=rows.map{row->
            listOf(row.getString("id"),row.getString("latestPreview"),row.getBoolean("pinned"),
                row.getBoolean("archived"),row.getBoolean("muted"),row.getInt("unread"))
        }
        try{
            // Same production shell and actual network list, constrained as a
            // short adaptive window. This uses a small existing synthetic
            // roster rather than fabricating Compose rows or altering physics.
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Box(Modifier.fillMaxWidth().height(400.dp)){
                            model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,nav)}}
                        }
                    }
                }
            }
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val seeded=responseRows()
            assertTrue("existing private synthetic fixture must contain the real teacher conversation",seeded.isNotEmpty())
            val directory=(api("/directory?limit=100") as JSONArray).objects()
            val offices=directory.map{it.getJSONObject("target")}.filter{it.getString("kind")=="office"}.distinctBy{it.getString("id")}
            assertTrue("at least one independently authorized office is required",offices.isNotEmpty())
            val officeIds=offices.mapIndexed{index,target->
                val created=api("/threads",JSONObject().put("target",target),"POST",UUID.randomUUID().toString()) as JSONObject
                val id=created.getString("threadId")
                val nonce=UUID.randomUUID().toString()
                api("/threads/$id/messages",JSONObject().put("clientMessageId",nonce)
                    .put("body","Native QA scoped Inbox reselection office "+(index+1)),"POST",nonce)
                id
            }
            val expected=responseRows()
            assertTrue("real scroll fixture needs at least two distinct authorized Inbox rows",expected.size>=2)
            assertTrue(expected.map{it.getString("id")}.containsAll(officeIds))
            val first=isolate(expected.first().getString("latestPreview"))
            val topRow=compose.onNode(hasClickAction() and hasText(first,substring=false))
            val contact=compose.onNode(hasClickAction() and hasText("Kontakt",substring=false))
            fun root(){
                assertEquals(WorkspacePage.Tabs,nav.page)
                assertEquals(SchoolTab.Messages,nav.tab)
                assertEquals(SchoolTab.Messages,nav.activeTab(Persona.Guardian))
                assertFalse(nav.hasTabCaller())
                assertEquals("chat",nav.communicationSection)
                assertEquals("all",nav.inbox.filter)
                assertEquals("",nav.inbox.search)
                assertEquals(actor,model.session?.actor)
            }
            contact.assertIsDisplayed().performTouchInput{click()}
            compose.waitUntil(25_000){nav.inbox.list.layoutInfo.totalItemsCount==expected.size}
            topRow.assertIsDisplayed()
            contact.assertIsSelected()
            compose.runOnIdle{
                root()
                assertEquals(0,nav.inbox.list.firstVisibleItemIndex)
                assertEquals(0,nav.inbox.list.firstVisibleItemScrollOffset)
                assertTrue("actual lazy Inbox must have an available downward scroll",nav.inbox.list.canScrollForward)
            }
            val scroll=compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
            scroll.assertIsDisplayed().performTouchInput{swipeUp()}
            compose.waitUntil(10_000){nav.inbox.list.firstVisibleItemIndex>0||nav.inbox.list.firstVisibleItemScrollOffset>35}
            compose.runOnIdle{root()}
            capture("scrolled")
            contact.assertIsSelected().performTouchInput{click()}
            compose.waitUntil(10_000){nav.inbox.list.firstVisibleItemIndex==0&&nav.inbox.list.firstVisibleItemScrollOffset<=1}
            topRow.assertIsDisplayed()
            contact.assertIsSelected()
            compose.runOnIdle{root();assertEquals(expected.size,nav.inbox.list.layoutInfo.totalItemsCount)}
            assertEquals(state(expected),state(responseRows()))
            capture("reset")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
