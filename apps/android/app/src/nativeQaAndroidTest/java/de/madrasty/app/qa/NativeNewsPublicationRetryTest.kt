package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import androidx.compose.ui.geometry.Rect
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.comms.PublicationSection
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeNewsPublicationRetryTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String,schoolWide:Boolean){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            val role=if(schoolWide)"admin" else "teacher"
            put(MediaStore.MediaColumns.DISPLAY_NAME,"$role-de-news-publish-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0504_nativeTeacherClassNewsPublishRejectsAndRetriesOnce()=runPublish(schoolWide=false)
    @Test fun uiT0504_nativeAdminSchoolwideNewsPublishRejectsAndRetriesOnce()=runPublish(schoolWide=true)

    private fun runPublish(schoolWide:Boolean){
        val args=InstrumentationRegistry.getArguments()
        check(BuildConfig.API_ORIGIN=="https://127.0.0.1:4301"&&context.packageName=="de.madrasty.app.nativeqa")
        val mode=if(schoolWide)"schoolwide-news-retry" else "class-news-retry"
        check(args.getString("fixtureMode")=="private-file"&&args.getString("newsRetryGate")==mode)
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val role=if(schoolWide)"admin" else "teacher"
        val email=fixture.getJSONObject("emails").getString(role)
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.$role@madrasty\\.invalid")))
        val classId=fixture.getJSONObject("attendance").getString("classId")
        val title=if(schoolWide)"Synthetische Schulmitteilung zur Wiederholung" else "Synthetische Klassenmitteilung zur Wiederholung"
        val body="Ein isolierter Android-Test für die Veröffentlichung eines Entwurfs."
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun marker(stage:String)=context.filesDir.resolve("native-qa-news-retry-$stage")
        fun mark(stage:String){check(marker(stage).createNewFile())}
        fun ready(stage:String){compose.waitUntil(20_000){marker(stage).isFile}}
        fun data(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).get("data")}
        fun named(text:String)=hasText(text,substring=false)
        fun control(text:String)=named(text) and hasClickAction()
        fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun visible(match:SemanticsMatcher):SemanticsNodeInteraction{
            val node=exact(match)
            if(!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun tap(match:SemanticsMatcher)=visible(match).assertIsEnabled().performTouchInput{click()}
        data class PublicationTouchWindow(val focused:Int,val insetOwners:Int,val imeVisible:Boolean,val imeBottom:Int,val appOwned:Boolean)
        fun touchWindow(hideIme:Boolean=false):PublicationTouchWindow{
            var focused=0;var owners=0;var imeVisible=false;var bottom=0
            instrumentation.runOnMainSync{
                val windows=WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.isShown&&it.hasWindowFocus()}
                focused=windows.size
                for(window in windows){
                    val insets=window.rootWindowInsets?:continue
                    owners++
                    val ime=WindowInsets.Type.ime()
                    imeVisible=imeVisible||insets.isVisible(ime)
                    bottom=maxOf(bottom,insets.getInsets(ime).bottom)
                    if(hideIme&&(insets.isVisible(ime)||insets.getInsets(ime).bottom>0))window.windowInsetsController?.hide(ime)
                }
            }
            val root=instrumentation.uiAutomation.rootInActiveWindow
            val appOwned=try{root?.packageName?.toString()==context.packageName}finally{root?.recycle()}
            return PublicationTouchWindow(focused,owners,imeVisible,bottom,appOwned)
        }
        fun publicationTouch(match:SemanticsMatcher,stage:String):SemanticsNodeInteraction{
            // The real preview asks for focus and hides the IME; its scroll
            // owner can still be resizing even while a partial node is visible.
            // Settle the actual app window, explicitly align the full action,
            // then require stable enabled geometry before one real touch.
            val action=match and isEnabled()
            var prior:Rect?=null
            var stableSince=0L
            val minimum=44f*context.resources.displayMetrics.density
            try{
                compose.waitUntil(15_000){
                    val window=touchWindow(hideIme=true)
                    window.focused>0&&window.insetOwners>0&&window.appOwned&&!window.imeVisible&&window.imeBottom==0
                }
                exact(action).performScrollTo()
                compose.waitUntil(15_000){
                    val window=touchWindow(hideIme=true)
                    val bounds=compose.onAllNodes(action).fetchSemanticsNodes().singleOrNull()?.boundsInWindow
                    val ready=window.focused>0&&window.insetOwners>0&&window.appOwned&&!window.imeVisible&&window.imeBottom==0&&
                        bounds!=null&&bounds.width>=minimum&&bounds.height>=minimum&&compose.onNode(action).isDisplayed()
                    if(!ready){prior=null;false}else{
                        if(prior!=bounds){prior=bounds;stableSince=SystemClock.elapsedRealtime()}
                        SystemClock.elapsedRealtime()-stableSince>=450
                    }
                }
                android.util.Log.i("MadrastyNativeQA","Native News touch geometry stage=$stage stable=true widthPx=${prior?.width} heightPx=${prior?.height}")
                return exact(action).assertIsDisplayed().assertIsEnabled()
            }catch(problem:Throwable){
                val window=touchWindow()
                android.util.Log.e("MadrastyNativeQA","Native News touch geometry blocked stage=$stage appOwned=${window.appOwned} focused=${window.focused} owners=${window.insetOwners} ime=${window.imeVisible} inset=${window.imeBottom}")
                runCatching{capture("blocked-$stage",schoolWide)}
                throw problem
            }
        }
        fun tapPublication(match:SemanticsMatcher,stage:String)=publicationTouch(match,stage).performTouchInput{click()}
        fun fill(label:String,value:String){
            visible(named(label) and hasSetTextAction()).performTextReplacement(value)
        }
        val releaseAction=control("Veröffentlichen")
        val success=named("Veröffentlicht.")
        val error=named("Daten konnten nicht geladen werden")
        val draft=named("Entwurf")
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
            assertEquals(if(schoolWide)Persona.Admin else Persona.Teacher,actor.persona)
            val options=data("/school/publishing-options") as JSONObject
            val previewCounts=options.getJSONObject("notificationPreview").getJSONArray("counts")
            val count=(0 until previewCounts.length()).map(previewCounts::getJSONObject).single{row->
                if(schoolWide)row.isNull("classId") else row.optString("classId")==classId
            }.getInt("eligibleCount")
            assertTrue(count>0)
            val option=if(schoolWide){
                assertTrue(options.getBoolean("schoolWide"))
                control("Ganze Schule")
            }else{
                val classes=options.getJSONArray("classes")
                val target=(0 until classes.length()).map(classes::getJSONObject).single{it.getString("id")==classId}
                assertTrue(target.getBoolean("canWrite"))
                hasClickAction() and hasText(target.getString("code"),substring=true) and hasText(target.getString("nameDe"),substring=true)
            }
            // Admin Home uses its ordinary Communications Updates caller too.
            // Keep the genuine shared New action, but assert and use only the
            // independently authorized schoolwide audience in the Admin case.
            // Home feeds are read-only until their independently authorized read settles.
            // Wait for the real enabled control instead of touching a retained loading row.
            tap(control("Alle ansehen") and isEnabled())
            compose.waitUntil(20_000){nav.page==WorkspacePage.Updates}
            val manage=hasClickAction() and hasContentDescription("Veröffentlichen und verwalten",substring=false)
            val popupAction=hasAnyAncestor(isPopup()) and hasClickAction()
            val itemLabel=hasText("Neuer Beitrag",substring=false)
            val newNewsMenuItem=popupAction and itemLabel
            var menuPhase="feed-management-popup"
            try{
                // These two setup actions use the actual native accessible
                // controls. Do not send root-window coordinates to a Popup
                // child; publishing/retry below still uses real touch.
                visible(manage).assertIsEnabled().performClick()
                compose.waitUntil(12_000){compose.onAllNodes(isPopup()).fetchSemanticsNodes().size==1}
                menuPhase="new-news-popup-item"
                val localizedNew=exact(newNewsMenuItem).assertIsEnabled().assertIsDisplayed()
                exact(popupAction and named("Schulmitteilungen")).assertIsEnabled().assertIsDisplayed()
                exact(popupAction and named("Beiträge verwalten")).assertIsEnabled().assertIsDisplayed()
                for(label in listOf("منشور جديد","إعلانات المدرسة","إدارة المنشورات")){
                    compose.onAllNodes(popupAction and named(label)).assertCountEquals(0)
                }
                localizedNew.performClick()
                menuPhase="authorized-editor-transition"
                compose.waitUntil(20_000){nav.page==WorkspacePage.Publication(PublicationSection.News,create=true)}
            }catch(problem:Throwable){
                val diagnostic=runCatching{
                    val popup=compose.onAllNodes(isPopup(),useUnmergedTree=true).fetchSemanticsNodes().size
                    val german=compose.onAllNodes(itemLabel,useUnmergedTree=true).fetchSemanticsNodes().size
                    val actions=compose.onAllNodes(newNewsMenuItem).fetchSemanticsNodes().size
                    "popup="+popup+" germanLabel="+german+" matchingActions="+actions
                }.getOrDefault("bounded-observation-unavailable")
                android.util.Log.e("MadrastyNativeQA","Native News editor entry failed: phase=$menuPhase $diagnostic")
                runCatching{capture("blocked-"+menuPhase,schoolWide)}
                throw problem
            }
            tap(option)
            exact(option).assertIsSelected()
            fill("Titel",title)
            fill("Text der Mitteilung",body)
            tap(control("Vorschau"))
            visible(hasText("Speichern bleibt privat. Veröffentlichung unmittelbar nach Bestätigung; der Veranstaltungstermin ist kein Veröffentlichungszeitpunkt.",substring=false))
            val recipientLabel=hasText("Berechtigte Benachrichtigungsempfänger beim Laden der Optionen:",substring=true) and
                hasText(java.text.NumberFormat.getIntegerInstance(java.util.Locale.GERMANY).format(count),substring=true)
            visible(recipientLabel)
            visible(hasText(title,substring=true))
            val list="/news?limit=60&view=managed"+if(schoolWide)"" else "&classId=$classId"
            fun matchingDrafts():List<JSONObject>{
                val values=data(list) as org.json.JSONArray
                return (0 until values.length()).map(values::getJSONObject).filter{
                    it.optJSONObject("copy")?.optJSONObject("de")?.optString("title")==title
                }
            }
            assertTrue("No signed draft may exist before the first Save touch",matchingDrafts().isEmpty())
            publicationTouch(control("Speichern"),"ready-save")
            capture("ready-to-save",schoolWide)
            tapPublication(control("Speichern"),"save")
            try{
                visible(releaseAction).assertIsEnabled()
            }catch(problem:Throwable){
                val actual=runCatching{matchingDrafts().size}.getOrDefault(-1)
                val failure=compose.onAllNodes(error).fetchSemanticsNodes().size
                val saveAvailable=compose.onAllNodes(control("Speichern") and isEnabled()).fetchSemanticsNodes().size
                android.util.Log.e("MadrastyNativeQA","Native News save failed signedDrafts=$actual error=$failure saveAvailable=$saveAvailable")
                runCatching{capture("blocked-initial-save",schoolWide)}
                throw problem
            }
            fun assertAudience(record:JSONObject){
                val audience=record.getJSONObject("audience")
                assertEquals(if(schoolWide)"school" else "class",audience.getString("kind"))
                if(schoolWide)assertFalse(audience.has("classId")) else assertEquals(classId,audience.getString("classId"))
            }
            val seeded=matchingDrafts().single()
            val id=seeded.getString("id")
            val revision=seeded.getInt("revision")
            assertEquals("draft",seeded.getString("state"))
            assertAudience(seeded)
            // The first held desktop-host authority checks require the real
            // exact detail route. Read the legitimate draft here before
            // arming, so cold Next compilation is not part of a held write.
            // The independent gate still makes a fresh signed three-read
            // round trip for each genuine attempt.
            val before=data("/news/$id") as JSONObject
            assertEquals(id,before.getString("id"))
            assertEquals(revision,before.getInt("revision"))
            assertEquals("draft",before.getString("state"))
            assertAudience(before)
            assertEquals(title,before.getJSONObject("copy").getJSONObject("de").getString("title"))
            assertEquals(body,before.getJSONObject("copy").getJSONObject("de").getString("body"))
            marker("armed").writeText(id)
            fun waitHeld(stage:String){
                try{ready(stage)}catch(problem:Throwable){
                    val diagnostic=runCatching{
                        val actionable=compose.onAllNodes(releaseAction and isEnabled()).fetchSemanticsNodes().size
                        val pending=compose.onAllNodes(named("Veröffentlichen") and !isEnabled()).fetchSemanticsNodes().size
                        val failed=compose.onAllNodes(error).fetchSemanticsNodes().size
                        "active=$actionable pending=$pending rejected=$failed"
                    }.getOrDefault("bounded-observation-unavailable")
                    android.util.Log.e("MadrastyNativeQA","Native News phase=$stage $diagnostic")
                    runCatching{capture("blocked-"+stage,schoolWide)}
                    throw problem
                }
            }
            fun stateHeld(){
                visible(named("Veröffentlichen")).assertIsNotEnabled()
                compose.onAllNodes(success).assertCountEquals(0)
                compose.onAllNodes(named("Veröffentlicht")).assertCountEquals(0)
                exact(draft)
                compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            }
            tapPublication(releaseAction,"publish-first")
            waitHeld("held")
            stateHeld()
            exact(named("Veröffentlichen")).performTouchInput{click()}
            stateHeld()
            capture("held",schoolWide)
            stateHeld()
            mark("reject")
            visible(error)
            exact(draft)
            visible(hasText(title,substring=true))
            visible(hasText(body,substring=true))
            compose.onAllNodes(success).assertCountEquals(0)
            val persisted=data("/news/$id") as JSONObject
            assertEquals("draft",persisted.getString("state"))
            assertEquals(revision,persisted.getInt("revision"))
            visible(error)
            capture("rejected",schoolWide)
            tapPublication(releaseAction,"publish-retry")
            waitHeld("retry-held")
            stateHeld()
            mark("submit")
            if(schoolWide){
                // The independent host verifies committed provider state before
                // releasing the app response. Do not query via its busy model.
                waitHeld("committed-held")
                stateHeld()
                capture("committed-held",schoolWide)
                mark("deliver")
            }
            visible(success)
            visible(named("Veröffentlicht"))
            compose.onAllNodes(error).assertCountEquals(0)
            val published=data("/news/$id") as JSONObject
            assertEquals("published",published.getString("state"))
            assertEquals(revision+1,published.getInt("revision"))
            assertEquals(id,published.getString("id"))
            assertAudience(published)
            assertEquals(title,published.getJSONObject("copy").getJSONObject("de").getString("title"))
            assertEquals(body,published.getJSONObject("copy").getJSONObject("de").getString("body"))
            visible(success)
            capture("confirmed",schoolWide)
            mark("finished")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
