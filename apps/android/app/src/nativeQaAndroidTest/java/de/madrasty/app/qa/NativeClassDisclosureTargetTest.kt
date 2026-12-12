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
import de.madrasty.app.school.classLabel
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
import java.util.Locale

class NativeClassDisclosureTargetTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(lang:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val frame=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-$lang-class-disclosure-expanded.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(frame.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{frame.recycle()}
    }

    @Test fun uiT0203_nativeClassSettingsWholeRowOpensForTouchAndKeyboard() {
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val locale=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun rows(resource:String)=runBlocking(Dispatchers.Main.immediate){
            val list=JSONObject(model.schoolRequest(resource)).getJSONArray("data")
            List(list.length(),list::getJSONObject)
        }
        fun unique(matcher:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction {
            compose.waitUntil(25_000){compose.onAllNodes(matcher,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher,useUnmergedTree=unmerged)
        }
        fun control(label:String)=hasClickAction() and hasText(label,substring=false)
        fun tap(node:SemanticsNodeInteraction)=node.performScrollTo().assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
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
            assertEquals(Persona.Admin,actor.persona)
            val year=rows("/school/years").single{it.optString("state")=="active"}
            val classes="/school/classes?yearId=${year.getString("id")}&limit=100"
            val seeded=rows(classes).single{it.getString("code")=="QA_A"}
            val id=seeded.getString("id")
            val before=listOf("revision","nameDe","nameAr","capacity").map{seeded.optString(it)}
            for(lang in listOf("de","ar")){
                compose.runOnIdle{locale.value=lang}
                val localized=context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(Locale.forLanguageTag(lang))})
                val admin=control(localized.getString(R.string.nav_admin)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
                if(nav.tab!=SchoolTab.More)unique(admin).assertIsDisplayed().performTouchInput{click()}
                val entry=control(localized.getString(R.string.enrollments))
                val openLabel=if(lang=="de")"Klassendaten bearbeiten" else "تعديل بيانات الفصل"
                val closeLabel=localized.getString(R.string.close)
                val collapsed=SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,localized.getString(R.string.school_section_collapsed))
                val expanded=SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,localized.getString(R.string.school_section_expanded))
                val opening=control(openLabel) and collapsed
                val closing=control(closeLabel) and expanded
                fun hasEditor()=compose.onAllNodes(hasSetTextAction()).fetchSemanticsNodes().isNotEmpty()
                tap(unique(entry))
                compose.waitUntil(25_000){nav.page is WorkspacePage.Enrollment}
                val period="${year.getString("startsOn")} – ${year.getString("endsExclusive")}"
                tap(unique(control(period)))
                tap(unique(control(classLabel(seeded,lang))))
                for(method in listOf("label","center","outer-row","keyboard")){
                    val row=unique(opening).performScrollTo().assertIsDisplayed().assertHeightIsAtLeast(56.dp).assertWidthIsAtLeast(56.dp)
                    assertFalse(hasEditor())
                    val bounds=row.fetchSemanticsNode().boundsInWindow
                    when(method){
                        "label"->{
                            val text=unique(hasText(openLabel,substring=false),unmerged=true).fetchSemanticsNode().boundsInWindow
                            val local=text.center-bounds.topLeft
                            assertTrue(local.x in 0f..bounds.width&&local.y in 0f..bounds.height)
                            row.performTouchInput{click(local)}
                        }
                        "center"->row.performTouchInput{click(center)}
                        "outer-row"->row.performTouchInput{click(Offset(center.x*.30f,center.y))}
                        "keyboard"->{
                            var tabs=0
                            while(compose.onAllNodes(opening and isFocused()).fetchSemanticsNodes().isEmpty()&&tabs<48){
                                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                                compose.waitForIdle()
                                tabs++
                            }
                            row.assertIsFocused()
                            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
                        }
                    }
                    val open=unique(closing).assertIsDisplayed()
                    assertTrue(hasEditor())
                    assertEquals(0,compose.onAllNodes(opening).fetchSemanticsNodes().size)
                    val after=rows(classes).single{it.getString("id")==id}
                    assertEquals(before,listOf("revision","nameDe","nameAr","capacity").map{after.optString(it)})
                    if(method=="keyboard")capture(lang)
                    tap(open)
                    unique(opening).assertIsDisplayed()
                    assertFalse(hasEditor())
                }
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
                compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            }
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
