package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeSavedImportResumeTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-de-saved-import-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0606NativeSavedImportResumesWithoutWrites(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val item=fixture.getJSONObject("savedImport")
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val id=item.getString("id").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val job="/school/family-imports/$id"
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun tap(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun label(text:String)=hasText(text,substring=false)
        fun click(text:String)=exact(label(text) and hasClickAction())
        fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun authority(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun validateAuthority(){
            val saved=authority("$job/status").getJSONObject("data")
            assertEquals(id,saved.getString("id"))
            assertEquals("review",saved.getString("state"))
            assertEquals(item.getInt("revision"),saved.getInt("revision"))
            val preview=authority("$job/preview").getJSONObject("data")
            assertEquals(1,preview.getJSONObject("counts").getInt("new"))
            assertEquals(1,preview.getJSONArray("rows").length())
            val row=preview.getJSONArray("rows").getJSONObject(0).getJSONObject("display")
            assertEquals(item.getString("childName"),row.getString("childName"))
            assertEquals(item.getString("guardianName"),row.getString("guardianName"))
            val familyQuery=android.net.Uri.encode(item.getString("familyName"))
            assertEquals(0,authority("/school/families?query=$familyQuery").getJSONArray("data").length())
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
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            tap(click("Schüler"))
            compose.waitUntil(20_000){nav.tab==SchoolTab.Students}
            fun resume(){
                tap(click("Familien importieren"))
                compose.waitUntil(20_000){nav.page==WorkspacePage.Import()}
                shown(label("CSV- oder XLSX-Datei auswählen · 1 / 4"))
                shown(hasText(item.getString("fileName"),substring=true))
                tap(click("Vorschau anzeigen"))
                shown(label("Zeilen prüfen · 3 / 4"))
                shown(label("Neu · 1"))
                val child=hasText(item.getString("childName"),substring=true)
                val guardian=hasText(item.getString("guardianName"),substring=true)
                shown(child and guardian)
                exact(label("Zeilen übernehmen") and hasClickAction()).assertIsNotEnabled()
            }
            resume()
            capture("review")
            tap(click("Zurück"))
            compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Students}
            resume()
            tap(click("Spalten zuordnen"))
            shown(label("Spalten zuordnen · 2 / 4"))
            // Compare the rendered saved control value to the actual fixture
            // column. Avoid matching list options that exist but are unopen.
            val savedColumn=SemanticsMatcher("saved mapping childName column 4"){node->
                if(SemanticsProperties.Text !in node.config)false else
                    node.config[SemanticsProperties.Text].any{
                        it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")=="Schülername · 4 · childName"
                    }
            }
            shown(savedColumn)
            capture("mapping")
            validateAuthority()
            assertEquals(actor,model.session?.actor)
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
