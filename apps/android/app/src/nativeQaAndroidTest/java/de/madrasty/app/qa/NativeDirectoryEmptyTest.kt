package de.madrasty.app.qa

import android.app.Application
import android.content.res.Configuration
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.KeyEvent
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeDirectoryEmptyTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(lang:String,state:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val frame=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-directory-empty-$lang-$state.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(frame.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{frame.recycle()}
    }

    @Test fun uiT0908NativeDirectoryShowsAuthorizedTrueEmpty()=runExact(true)
    @Test fun uiT0908NativeDirectoryDistinguishesFilteredAndOfficeOnly()=runExact(false)

    private fun runExact(trueEmpty:Boolean){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        assertEquals(fixture.getString("directoryFixture")+".guardian-de@madrasty.invalid",email)
        assertEquals(if(trueEmpty)"empty" else "populated",fixture.getString("directoryScope"))
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val locale=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){
            val rows=JSONObject(model.schoolRequest(path)).getJSONArray("data")
            List(rows.length(),rows::getJSONObject)
        }
        fun people(term:String,view:String="all")=read("/directory?limit=30&view="+view+"&query="+android.net.Uri.encode(term))
        fun offices(term:String)=read("/directory?role=office&limit=10&query="+android.net.Uri.encode(term))
        fun one(matcher:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher,useUnmergedTree=unmerged)
        }
        fun button(label:String)=hasClickAction() and hasText(label,substring=false)
        val mismatches=mutableListOf<String>()
        var stage="mount"
        try{
            compose.setContent{
                key(locale.value){
                    InterfaceLanguageProvider(locale.value,{}){
                        SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            stage="signed-baseline"
            val baseline=people("")
            val officeBaseline=offices("")
            val mine=people("","mine")
            if(trueEmpty){
                assertTrue(baseline.isEmpty()&&officeBaseline.isEmpty()&&mine.isEmpty())
            }else{
                assertTrue(baseline.isNotEmpty()&&officeBaseline.isNotEmpty())
            }
            for(lang in listOf("de","ar")){
                compose.runOnIdle{locale.value=lang}
                val resources=context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(Locale.forLanguageTag(lang))})
                fun label(res:Int)=resources.getString(res)
                stage="$lang-directory"
                if(nav.tab!=SchoolTab.Messages)one(button(if(lang=="de")"Kontakt" else label(R.string.nav_messages))).performTouchInput{click()}
                one(hasTestTag("contact-compose")).performTouchInput{click()}
                compose.waitUntil(25_000){nav.page==WorkspacePage.Directory}
                val all=one(button(label(R.string.comms_all_people)))
                all.performTouchInput{click()}
                all.assertIsSelected()
                val empty=hasText(label(R.string.empty),substring=false)
                val filtered=hasText(label(R.string.directory_empty),substring=false)
                if(trueEmpty){
                    val visible=one(empty or filtered).assertIsDisplayed().assertHasNoClickAction()
                    capture(lang,"true-empty")
                    if(compose.onAllNodes(empty).fetchSemanticsNodes().size!=1)mismatches.add("$lang true empty uses filtered wording")
                    assertFalse(visible.fetchSemanticsNode().boundsInWindow.isEmpty)
                }else{
                    val search=one(hasSetTextAction() and hasText(label(R.string.directory_query),substring=false))
                    val name=baseline.first{it.optString("displayName").isNotBlank()}.getString("displayName")
                    one(hasText(name,substring=true)).assertExists()
                    val missing="QA Directory Trefferlos 8642031"
                    assertTrue(people(missing).isEmpty()&&offices(missing).isEmpty())
                    stage="$lang-filter"
                    search.performTouchInput{click()}
                    search.performTextReplacement(missing)
                    one(filtered).assertIsDisplayed().assertHasNoClickAction()
                    compose.onAllNodes(empty).assertCountEquals(0)
                    capture(lang,"filtered")
                    val clear=one(hasContentDescription(label(R.string.clear_filter),substring=false) and hasClickAction(),true)
                    clear.assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp).performTouchInput{click()}
                    search.assertIsFocused()
                    one(hasText(name,substring=true)).assertExists()
                    val office=officeBaseline.first()
                    val title=office.getString(if(lang=="de")"titleDe" else "titleAr")
                    assertTrue(people(title).isEmpty())
                    assertEquals(officeBaseline.map{it.getString("id")},offices(title).map{it.getString("id")})
                    stage="$lang-office-only"
                    search.performTextReplacement(title)
                    compose.waitUntil(25_000){compose.onAllNodes(hasText(title,substring=true) and hasClickAction() and !hasSetTextAction()).fetchSemanticsNodes().isNotEmpty() &&
                        compose.onAllNodes(hasText(name,substring=true)).fetchSemanticsNodes().isEmpty()}
                    capture(lang,"office-only")
                    if(compose.onAllNodes(empty or filtered).fetchSemanticsNodes().isNotEmpty())mismatches.add("$lang office-only incorrectly shows empty")
                    one(hasContentDescription(label(R.string.clear_filter),substring=false) and hasClickAction(),true).performTouchInput{click()}
                    search.assertIsFocused()
                    one(hasText(name,substring=true)).assertExists()
                }
                compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Directory,nav.page)}
                stage="$lang-return"
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                compose.waitForIdle()
                if(nav.page==WorkspacePage.Directory)instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs}
            }
            assertEquals(baseline.map{it.getString("id")},people("").map{it.getString("id")})
            assertEquals(officeBaseline.map{it.getString("id")},offices("").map{it.getString("id")})
            assertTrue(mismatches.joinToString("; "),mismatches.isEmpty())
        }catch(failure:Throwable){
            android.util.Log.e("MadrastyNativeQA","Guardian Directory exact stage=$stage")
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
