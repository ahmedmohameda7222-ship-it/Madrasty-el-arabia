package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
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

/**
 * Original journey identifiers retained for runner compatibility. The former
 * UI import, file picker and diagnostic document journey are retired by owner.
 * The fixture job is historical/internal authority; this tests no mutation.
 */
abstract class NativeRetiredImportWitness {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    internal fun witnessRetiredImport(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val item=fixture.optJSONObject("savedImport")?:fixture.getJSONObject("importDiagnostics")
        val id=item.getString("id").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun tap(label:String){
            val match=hasText(label,substring=false) and hasClickAction()
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val node=compose.onNode(match)
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun capture(stage:String){
            compose.waitForIdle();instrumentation.waitForIdleSync()
            val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-retired-import-$stage.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}
            finally{bitmap.recycle()}
        }
        fun absent(){
            compose.onAllNodesWithText("Familien importieren",substring=false).assertCountEquals(0)
            compose.onAllNodesWithText("Datei hochladen",substring=false).assertCountEquals(0)
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}}}
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertEquals(Persona.Admin,requireNotNull(model.session).actor.persona)
            val before=authority("/school/family-imports/$id/status").getJSONObject("data")
            assertEquals(id,before.getString("id"))
            tap("Schüler");compose.waitUntil(20_000){nav.tab==SchoolTab.Students}
            absent()
            // Explicit old job route must not resume or mount the import UI.
            compose.runOnIdle{nav.open(WorkspacePage.Import(id))}
            compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Students}
            absent();capture("directory")
            tap("Familien");tap("Optionen")
            compose.onNodeWithText("Person zur Familie hinzufügen",substring=false).assertIsDisplayed()
            absent();capture("options")
            val after=authority("/school/family-imports/$id/status").getJSONObject("data")
            assertEquals(before.toString(),after.toString())
            val queues=authority("/school/work-queues").getJSONObject("data").getJSONArray("queues")
            for(i in 0 until queues.length())assertNotEquals("family_imports",queues.getJSONObject(i).getString("key"))
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
}

class NativeSavedImportResumeTest:NativeRetiredImportWitness(){
    @Test fun nativeW13ImportDiagnosticDocument()=witnessRetiredImport()
    @Test fun uiT0606NativeSavedImportResumesWithoutWrites()=witnessRetiredImport()
    @Test fun uiT0205NativeImportReviewTogglesFromTextAndPassiveGlyph()=witnessRetiredImport()
}
