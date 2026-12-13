package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.IBinder
import android.provider.MediaStore
import android.view.View
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalView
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeImportMappingCommitTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    // This is the actual composed app host, not whichever accessibility
    // window UiAutomation chose for the current hierarchy snapshot.
    private var workspaceWindow:View?=null
    private fun focusedWorkspaceToken():IBinder?{
        var token:IBinder?=null
        instrumentation.runOnMainSync{
            val view=workspaceWindow
            if(view!=null&&view.context.packageName==context.packageName&&
                view.isAttachedToWindow&&view.isShown&&view.hasWindowFocus()){
                token=view.windowToken
            }
        }
        return token
    }
    private fun ownerDiagnostic(stage:String){
        var shown=0
        var focused=0
        var appFocused=0
        instrumentation.runOnMainSync{
            val roots=WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.isShown}
            shown=roots.size
            focused=roots.count{it.hasWindowFocus()}
            appFocused=roots.count{it.hasWindowFocus()&&it.context.packageName==context.packageName}
        }
        val root=instrumentation.uiAutomation.rootInActiveWindow
        val owner=try{when(root?.packageName?.toString()){
            null->"none"
            context.packageName->"app"
            "com.android.systemui"->"system-ui"
            "com.android.launcher3","com.google.android.apps.nexuslauncher"->"launcher"
            "android"->"android"
            else->"other"
        }}finally{root?.recycle()}
        android.util.Log.e("MadrastyNativeQA","Native Import capture stage=$stage shown=$shown focused=$focused appFocused=$appFocused a11yOwner=$owner")
    }
    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=try{
            compose.waitUntil(7_500){focusedWorkspaceToken()!=null}
            val token=requireNotNull(focusedWorkspaceToken())
            val image=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
            if(focusedWorkspaceToken()!=token){
                image.recycle()
                error("The focused Import workspace window changed during raster capture")
            }
            image
        }catch(error:Throwable){
            runCatching{ownerDiagnostic(stage)}
            throw error
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-de-import-edit-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0606NativeImportMappingEditCommitsExactReviewedRevision(){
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
        val priorRevision=item.getInt("revision")
        val familyQuery=android.net.Uri.encode(item.getString("familyName"))
        fun familyCount()=authority("/school/families?query=$familyQuery").getJSONArray("data").length()
        fun assertStatus(state:String,revision:Int){
            val status=authority("$job/status").getJSONObject("data")
            assertEquals(id,status.getString("id"))
            assertEquals(state,status.getString("state"))
            assertEquals(revision,status.getInt("revision"))
        }
        fun assertReview(guardian:String,revision:Int){
            val preview=authority("$job/preview").getJSONObject("data")
            assertEquals(id,preview.getString("id"))
            assertEquals(revision,preview.getInt("revision"))
            val counts=preview.getJSONObject("counts")
            for(key in listOf("new","existing","duplicate","conflict","revoked","skipped"))
                assertEquals(if(key=="new")1 else 0,counts.getInt(key))
            assertEquals(1,preview.getJSONArray("rows").length())
            val row=preview.getJSONArray("rows").getJSONObject(0).getJSONObject("display")
            assertEquals(item.getString("childName"),row.getString("childName"))
            assertEquals(guardian,row.getString("guardianName"))
        }
        fun committedFamily(guardianName:String):String{
            val rows=authority("/school/families?query=$familyQuery").getJSONArray("data")
            assertEquals(1,rows.length())
            val group=rows.getJSONObject(0)
            val groupId=group.getString("id")
            assertEquals(item.getString("familyName"),group.getString("displayName"))
            val detail=authority("/school/families/$groupId").getJSONObject("data")
            val guardians=detail.getJSONArray("guardians")
            val children=detail.getJSONArray("children")
            val links=detail.getJSONArray("links")
            assertEquals(1,guardians.length())
            assertEquals(1,children.length())
            assertEquals(1,links.length())
            val guardian=guardians.getJSONObject(0)
            val pupil=children.getJSONObject(0)
            val link=links.getJSONObject(0)
            assertEquals(guardianName,guardian.getString("displayName"))
            assertFalse(guardian.getBoolean("linkedAccount"))
            assertEquals(item.getString("childName"),pupil.getString("displayName"))
            assertEquals(guardian.getString("id"),link.getString("guardianId"))
            assertEquals(pupil.getString("id"),link.getString("studentId"))
            assertEquals("approved",link.getString("state"))
            return groupId
        }
        fun assertReceipt(){
            val receipt=authority("$job/receipt").getJSONObject("data")
            assertEquals(id,receipt.getString("id"))
            assertEquals(priorRevision+2,receipt.getInt("revision"))
            for(key in listOf("rowsCommitted","linksCreated","eligibleGuardians"))assertEquals(1,receipt.getInt(key))
        }
        try{
            compose.setContent{
                val actualHost=LocalView.current
                SideEffect{workspaceWindow=actualHost.rootView}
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
            fun <T> step(name:String,action:()->T):T {
                try{return action()}catch(error:Throwable){
                    // Fixed source stage only. No UI dumps, body, names or IDs.
                    android.util.Log.e("MadrastyNativeQA","Native Import edit stage="+name+
                        " failure="+error.javaClass.simpleName)
                    throw error
                }
            }
            fun clean(text:String)=text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")
            fun exactText(expected:String)=SemanticsMatcher("exact genuine import text"){node->
                if(SemanticsProperties.Text !in node.config)false else
                    node.config[SemanticsProperties.Text].any{clean(it.text)==expected}
            }
            fun row(guardian:String)=exactText(item.getString("childName")+" · "+guardian)
            fun mapping(column:Int,header:String)=exactText("Name der Sorgeberechtigten · $column · $header")
            val commit=label("Zeilen übernehmen") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            val consent=label("Ich habe die Verknüpfungen geprüft.") and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Checkbox)
            val initial=item.getString("guardianName")
            val revised=item.getString("revisedGuardianName")

            step("first-review"){
                tap(click("Familien importieren"))
                compose.waitUntil(20_000){nav.page==WorkspacePage.Import()}
                shown(label("CSV- oder XLSX-Datei auswählen · 1 / 4"))
                shown(hasText(item.getString("fileName"),substring=true))
                tap(click("Vorschau anzeigen"))
                shown(label("Zeilen prüfen · 3 / 4"))
                shown(row(initial))
                shown(commit).assertIsNotEnabled()
                assertStatus("review",priorRevision)
                assertEquals(0,familyCount())
            }
            step("mapping-edit"){
                tap(shown(consent))
                shown(commit).assertIsEnabled()
                tap(click("Spalten zuordnen"))
                shown(label("Spalten zuordnen · 2 / 4"))
                tap(shown(mapping(6,"guardianName")))
                val alternative=exactText("10 · guardianNameAlternate") and
                    SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton)
                tap(shown(alternative))
                shown(mapping(10,"guardianNameAlternate"))
                shown(exactText("Schülername · 4 · childName"))
                tap(click("Vorschau anzeigen"))
            }
            step("revised-review"){
                shown(label("Zeilen prüfen · 3 / 4"))
                shown(row(revised))
                compose.onNode(row(initial)).assertDoesNotExist()
                shown(consent).assertIsOff()
                shown(commit).assertIsNotEnabled()
                assertStatus("review",priorRevision+1)
                assertReview(revised,priorRevision+1)
                assertEquals(0,familyCount())
                capture("review")
            }
            fun receiptUI(){
                shown(label("Importergebnis · 4 / 4"))
                shown(label("Übernommene Zeilen: 1"))
                shown(label("Neue Verknüpfungen: 1"))
                shown(label("Einladungsberechtigte: 1"))
            }
            val committedId=step("commit"){
                tap(shown(consent))
                shown(consent).assertIsOn()
                tap(shown(commit))
                val ready=context.filesDir.resolve("native-qa-final-finance-ready")
                val release=context.filesDir.resolve("native-qa-final-finance-release")
                compose.waitUntil(20_000){ready.isFile}
                try{
                    shown(commit).assertIsNotEnabled()
                    shown(row(revised))
                    compose.onNode(label("Importergebnis · 4 / 4")).assertDoesNotExist()
                    // Touch the actual disabled button, not its semantics callback.
                    shown(commit).performTouchInput{click()}
                    shown(commit).assertIsNotEnabled()
                    compose.onNode(label("Importergebnis · 4 / 4")).assertDoesNotExist()
                    capture("held")
                }finally{
                    assertTrue(release.createNewFile())
                }
                receiptUI()
                assertStatus("committed",priorRevision+2)
                assertReceipt()
                val familyId=committedFamily(revised)
                capture("receipt")
                familyId
            }
            step("reopened-receipt"){
                tap(click("Zurück"))
                compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Students}
                tap(click("Familien importieren"))
                shown(label("CSV- oder XLSX-Datei auswählen · 1 / 4"))
                shown(hasText(item.getString("fileName"),substring=true))
                tap(click("Importergebnis"))
                receiptUI()
                assertReceipt()
                assertEquals(committedId,committedFamily(revised))
            }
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
