package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.KeyEvent
import androidx.compose.material3.Surface
import androidx.compose.ui.geometry.Offset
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
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeGuardianBrowseAnchorTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(phase:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-browse-anchor-$phase.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0402GuardianKinderKeepsActualAnchorAndKeyboardFocusAcrossCleanTabs(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-ar")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-ar@madrasty\\.invalid")))
        val ids=fixture.getJSONObject("ids")
        val expectedChildren=setOf(ids.getString("ahmed"),ids.getString("omar"))
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }

        data class Child(val id:String,val name:String,val number:String)
        fun authorizedChildren():Set<Child>{
            val rows=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/me/children?limit=100")).getJSONArray("data")
            }
            return (0 until rows.length()).mapTo(mutableSetOf()){ index->
                val row=rows.getJSONObject(index)
                Child(row.getString("id"),row.getString("displayName"),row.getString("studentNumber"))
            }
        }
        fun matches(matcher:SemanticsMatcher)=compose.onAllNodes(matcher).fetchSemanticsNodes()
        fun resolve(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){matches(matcher).size==1}
            return compose.onNode(matcher)
        }
        fun click(matcher:SemanticsMatcher)=resolve(matcher).assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        fun clickable(label:String)=hasClickAction() and hasText(label,substring=false)
        fun tab(label:String)=clickable(label) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
        val kinder=tab("Kinder")
        val kontakt=tab("Kontakt")
        val anchor=clickable("Veranstaltungskalender")
        val viewport=SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange) and hasAnyDescendant(anchor)
        fun positiveBounds(matcher:SemanticsMatcher)=matches(matcher).singleOrNull()?.boundsInRoot?.let{
            it.width>0f&&it.height>0f
        }==true
        fun geometry():Pair<Float,Float>?{
            val row=matches(anchor).singleOrNull()?.boundsInRoot ?: return null
            val owner=matches(viewport).singleOrNull() ?: return null
            if(row.width<=0f||row.height<=0f)return null
            return owner.config[SemanticsProperties.VerticalScrollAxisRange].value() to (row.top-owner.boundsInRoot.top)
        }

        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){
                        Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val children=authorizedChildren()
            assertEquals(expectedChildren,children.map{it.id}.toSet())
            click(kinder)
            compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children&&nav.child in expectedChildren}
            val initial=children.single{it.id==nav.child}
            val chosen=children.single{it.id!=initial.id}
            val trigger=hasClickAction() and hasText(initial.name,substring=true)
            click(trigger)
            val option=hasClickAction() and hasText(chosen.name,substring=true)
            click(option)
            compose.waitUntil(20_000){nav.child==chosen.id&&positiveBounds(hasText(chosen.number,substring=true))}
            resolve(kinder).assertIsSelected()

            val scroll=resolve(viewport)
            for(attempt in 0 until 6){
                if(positiveBounds(anchor))break
                scroll.performTouchInput{
                    swipe(Offset(center.x,height*.79f),Offset(center.x,height*.24f),durationMillis=400L)
                }
                compose.waitForIdle()
            }
            resolve(anchor).assertIsDisplayed()
            // Establish real keyboard focus. Do not use RequestFocus semantics:
            // the production Keyboard/DPAD route must be available to a user.
            for(attempt in 0 until 40){
                if(matches(anchor and isFocused()).size==1)break
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                compose.waitForIdle()
            }
            assertTrue("Baseline: real Tab traversal never focused the Kinder anchor",matches(anchor and isFocused()).size==1)
            val before=requireNotNull(geometry()){ "Baseline: missing visible Kinder row/scroll owner" }
            assertTrue("Baseline: Kinder was not actually scrolled",before.first>40f)
            capture("before")

            // Keep the keyboard modality while changing tabs. Touching a
            // tab after Tab focus would legitimately enter touch mode.
            fun navigateByKeyboard(tab:SemanticsMatcher){
                for(attempt in 0 until 40){
                    if(matches(tab and isFocused()).size==1)break
                    instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                    compose.waitForIdle()
                }
                assertTrue("Real Tab traversal did not reach the tab button",matches(tab and isFocused()).size==1)
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
            }
            navigateByKeyboard(kontakt)
            compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Messages}
            resolve(kontakt).assertIsSelected()
            navigateByKeyboard(kinder)
            compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children&&nav.child==chosen.id}
            // Resolving the row only awaits the real signed content. There is
            // deliberately no focus, scroll, or keyboard correction here.
            resolve(anchor)
            resolve(kinder).assertIsSelected()
            capture("after")
            val after=geometry()
            val focused=matches(anchor and isFocused()).size==1
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(chosen.id,nav.child)}
            assertEquals(children,authorizedChildren())
            val beforeAndAfterMatch=after!=null&&abs(after.first-before.first)<=3f&&abs(after.second-before.second)<=3f
            assertTrue(
                "Kinder on natural return: anchorRetained=$beforeAndAfterMatch, keyboardFocusRetained=$focused; before=$before, after=$after",
                beforeAndAfterMatch&&focused,
            )
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
