package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.util.Log
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.Role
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
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeGradeBulkSaveRetryTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        persistCapture(stage,bitmap)
    }
    private fun persistCapture(stage:String,bitmap:Bitmap){
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"teacher-de-grade-bulk-retry-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }


    @Test fun uiT0503NativeBulkGradeSaveRejectsAndRetriesOneExactCommand(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("grade-bulk-retry",args.getString("gradeSaveRetryGate"))
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("teacher")
        check(email.matches(Regex("""qa-[a-f0-9]{32}\.teacher@madrasty\.invalid""")))
        val scope=fixture.getJSONObject("gradeBulkRetry")
        val work=scope.getString("work")
        val pupil=scope.getString("student")
        val navigation=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        var phase="setup"
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun flag(name:String)=context.filesDir.resolve("native-qa-grade-save-retry-$name")
        fun mark(name:String){check(flag(name).createNewFile())}
        var startedAt=0L
        fun timing(label:String){Log.e("MadrastyNativeQA","grade-bulk-clock stage=$label elapsedMs="+(SystemClock.elapsedRealtime()-startedAt))}
        fun waitMark(name:String){
            val deadline=SystemClock.elapsedRealtime()+20_000
            // Marker belongs to the independent host, not Compose's idle clock.
            while(!flag(name).isFile&&SystemClock.elapsedRealtime()<deadline)Thread.sleep(25)
            assertTrue("Missing exact host marker $name",flag(name).isFile)
            timing(name)
        }
        data class ImeWitness(val shownRoots:Int,val focusedRoots:Int,val insetOwners:Int,val visible:Boolean?,val bottomPx:Int)
        fun imeWitness():ImeWitness{
            var result=ImeWitness(0,0,0,null,0)
            instrumentation.runOnMainSync{
                val shown=WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.isShown}
                val focused=shown.filter{it.hasWindowFocus()}
                val owners=focused.mapNotNull{it.rootWindowInsets}
                result=ImeWitness(shown.size,focused.size,owners.size,
                    if(owners.isEmpty())null else owners.any{it.isVisible(WindowInsets.Type.ime())},
                    owners.maxOfOrNull{it.getInsets(WindowInsets.Type.ime()).bottom}?:0)
            }
            return result
        }
        fun hideOwnedIme(){
            instrumentation.runOnMainSync{
                WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.isShown&&it.hasWindowFocus()}
                    .forEach{it.windowInsetsController?.hide(WindowInsets.Type.ime())}
            }
        }
        fun activeWindowKind():String{
            val root=instrumentation.uiAutomation.rootInActiveWindow
            try{return when(val name=root?.packageName?.toString()){
                null->"missing"
                context.packageName->"app"
                "com.android.systemui"->"system-ui"
                "com.android.documentsui","com.google.android.documentsui"->"document-picker"
                android.provider.Settings.Secure.getString(context.contentResolver,android.provider.Settings.Secure.DEFAULT_INPUT_METHOD)?.substringBefore('/') -> "ime"
                else->"other"
            }}finally{root?.recycle()}
        }
        fun appOwnsActiveWindow():Boolean=imeWitness().focusedRoots>0&&activeWindowKind()=="app"
        fun imeLog(stage:String,witness:ImeWitness=imeWitness()){
            Log.e("MadrastyNativeQA","grade-bulk-ime stage=$stage shown=${witness.shownRoots} focused=${witness.focusedRoots} owners=${witness.insetOwners} visible=${witness.visible} bottomPx=${witness.bottomPx} active=${activeWindowKind()}")
        }
        fun rows():Map<String,JSONObject>{
            val data=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/academics/homework/$work/grades?limit=35")).getJSONArray("data")
            }
            return (0 until data.length()).map(data::getJSONObject).associateBy{it.getString("studentId")}
        }
        fun label(value:String)=hasText(value,substring=false)
        fun exact(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun visible(matcher:SemanticsMatcher)=exact(matcher).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun open(m:SemanticsMatcher)=visible(m and hasClickAction()).assertIsEnabled().performTouchInput{click()}
        val bulk=label("Ausgewählte Punkte speichern") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
        val error=label("Daten konnten nicht geladen werden")
        val genericSaved=label("Gespeichert")
        val summary=hasText("Bewertete Schülerinnen und Schüler",substring=true) and hasText("1 / 2",substring=true)
        val pendingMark=label("Noch keine Punktzahl erfasst")
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){
                SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,navigation)}}}
            }}
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Teacher,actor.persona)
            val before=rows()
            assertEquals(2,before.size)
            assertTrue(before.values.all{it.isNull("feedback")&&it.isNull("score")&&!it.getBoolean("visible")&&it.getBoolean("canEdit")})
            val target=before.getValue(pupil)
            assertEquals(scope.getInt("revision"),target.getInt("revision"))
            val other=before.keys.single{it!=pupil}
            val edit=hasSetTextAction() and hasContentDescription(isolate(target.getString("studentNumber")),substring=false)
            val untouched=hasSetTextAction() and hasContentDescription(isolate(before.getValue(other).getString("studentNumber")),substring=false)
            val pendingEditable=SemanticsMatcher.keyIsDefined(SemanticsProperties.EditableText) and isNotEnabled()
            val pendingEdit=pendingEditable and hasContentDescription(isolate(target.getString("studentNumber")),substring=false)
            val pendingUntouched=pendingEditable and hasContentDescription(isolate(before.getValue(other).getString("studentNumber")),substring=false)
            phase="actual-bulk-roster"
            open(label("Mehr"))
            open(label("Hausaufgaben korrigieren"))
            open(hasText(scope.getString("title"),substring=true))
            visible(edit)
            compose.onAllNodes(bulk).assertCountEquals(0)
            compose.onAllNodes(pendingMark).assertCountEquals(2)
            // Use the live bulk score field's SetText semantics; there is no
            // individual editor and no simulated keyboard or grade API write.
            visible(edit).performTextReplacement("7")
            fun draft(){exact(edit).assertTextContains("7"); exact(untouched).assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText,androidx.compose.ui.text.AnnotatedString("")))}
            fun prepareBulkTouch(){
                // Close only a real owned IME, before arming the bounded hold.
                try{
                    visible(bulk).assertIsEnabled()
                    // Multiple focused app roots are not a missing owner. A
                    // missing focused inset or an external active window is
                    // still an explicit failed witness, never assumed hidden.
                    compose.waitUntil(10_000){imeWitness().visible!=null}
                    imeLog("before-hide")
                    // A zero-inset snapshot immediately after text entry is not
                    // proof the asynchronous IME show has finished. Cancel the
                    // app-owned request and re-hide any late appearing inset,
                    // never send Back into the editor or another active window.
                    hideOwnedIme()
                    visible(bulk).assertIsEnabled()
                    var last:androidx.compose.ui.geometry.Rect?=null
                    var since=0L
                    compose.waitUntil(10_000){
                        val bounds=compose.onAllNodes(bulk and isEnabled()).fetchSemanticsNodes().singleOrNull()?.boundsInWindow
                        val witness=imeWitness()
                        if(witness.visible==true||witness.bottomPx>0)hideOwnedIme()
                        val ready=witness.visible==false&&witness.bottomPx==0&&appOwnsActiveWindow()&&bounds!=null&&bounds.width>0f&&bounds.height>0f&&compose.onNode(bulk).isDisplayed()
                        if(!ready){last=null;false}else{
                            if(last!=bounds){last=bounds;since=SystemClock.elapsedRealtime()}
                            SystemClock.elapsedRealtime()-since>=450
                        }
                    }
                    imeLog("settled-before-arm")
                }catch(problem:Throwable){imeLog("blocked-before-arm");throw problem}
                draft()
                compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Gradebook(),navigation.page)}
                exact(bulk).assertIsDisplayed().assertIsEnabled()
            }
            fun touchBulk(){
                startedAt=SystemClock.elapsedRealtime()
                timing("before-touch")
                // Geometry, displayed state, exact actor and draft were proved
                // immediately before arming in prepareBulkTouch.
                compose.onNode(bulk and isEnabled()).performTouchInput{click()}
                timing("after-touch")
            }
            fun checkPending():SemanticsNodeInteraction{
                timing("before-pending-check")
                val action=compose.onNode(bulk)
                action.assertIsDisplayed()
                // Fetch ONE real merged semantics snapshot for all pending/draft
                // assertions. Calling waitUntil and synchronized selectors for
                // every assertion can consume the whole external response lease.
                val nodes=compose.onAllNodes(SemanticsMatcher("actual merged gradebook semantics"){true}).fetchSemanticsNodes()
                fun unique(matcher:SemanticsMatcher)=nodes.single{matcher.matches(it)}
                val saveNode=unique(bulk)
                assertTrue("Actual bulk action must be disabled",isNotEnabled().matches(saveNode))
                assertEquals("Wird gespeichert",saveNode.config[SemanticsProperties.StateDescription])
                timing("disabled-busy-confirmed")
                assertEquals(0,nodes.count{genericSaved.matches(it)})
                assertEquals(0,nodes.count{summary.matches(it)})
                assertEquals(2,nodes.count{pendingMark.matches(it)})
                assertEquals(androidx.compose.ui.text.AnnotatedString("7"),unique(pendingEdit).config[SemanticsProperties.EditableText])
                assertEquals(androidx.compose.ui.text.AnnotatedString(""),unique(pendingUntouched).config[SemanticsProperties.EditableText])
                instrumentation.runOnMainSync{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Gradebook(),navigation.page)}
                return action
            }
            fun captureHeld(stage:String,release:()->Unit){
                // All pending semantics were freshly proved immediately before
                // the actual raster. Copy pixels while held, release only after
                // checking those semantics again, and compress afterward.
                imeLog("$stage-before-raster")
                assertTrue("Actual app must own the held-window raster",appOwnsActiveWindow())
                val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
                try{
                    assertTrue("No external window may obscure the held raster",appOwnsActiveWindow())
                    checkPending()
                    timing("$stage-frame")
                    release()
                }catch(problem:Throwable){bitmap.recycle();throw problem}
                persistCapture(stage,bitmap)
            }
            draft()
            prepareBulkTouch()
            flag("armed").writeText("$work/$pupil")
            phase="first-bulk-held"
            touchBulk()
            waitMark("held")
            val disabled=checkPending()
            // The same actually displayed, disabled action receives a real touch.
            disabled.performTouchInput{click()}
            checkPending()
            captureHeld("held"){mark("held-frame");mark("reject")}
            phase="rejected-bulk-draft"
            visible(error)
            visible(bulk).assertIsEnabled()
            draft()
            compose.onAllNodes(genericSaved).assertCountEquals(0)
            compose.onAllNodes(summary).assertCountEquals(0)
            compose.onAllNodes(pendingMark).assertCountEquals(2)
            val rejected=rows()
            assertTrue(before.keys==rejected.keys&&before.keys.all{before.getValue(it).toString()==rejected.getValue(it).toString()})
            visible(error)
            capture("rejected")
            mark("rejected-frame")
            phase="genuine-bulk-retry"
            prepareBulkTouch()
            touchBulk()
            waitMark("retry-held")
            checkPending()
            mark("submit")
            waitMark("committed-held")
            checkPending()
            captureHeld("committed-held"){mark("deliver")}
            phase="confirmed-only-after-delivery"
            visible(summary)
            compose.onAllNodes(bulk).assertCountEquals(0)
            compose.onAllNodes(error).assertCountEquals(0)
            // The aggregate comes directly from the accepted command; the
            // individual row comes from the ensuing signed roster refresh.
            // Observe that natural rebind before asserting its exact count.
            phase="confirmed-roster-rebind"
            val recordedMark=label(isolate("7 / 20"))
            compose.waitUntil(20_000){
                compose.onAllNodes(recordedMark).fetchSemanticsNodes().size==1&&
                    compose.onAllNodes(pendingMark).fetchSemanticsNodes().size==1
            }
            compose.onAllNodes(pendingMark).assertCountEquals(1)
            visible(recordedMark)
            val after=rows()
            assertEquals(before.keys,after.keys)
            assertTrue(before.getValue(other).toString()==after.getValue(other).toString())
            val recorded=after.getValue(pupil)
            assertEquals(target.getInt("revision")+1,recorded.getInt("revision"))
            assertEquals(7.0,recorded.getDouble("score"),0.0)
            assertTrue(recorded.getBoolean("visible")&&recorded.isNull("feedback"))
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Gradebook(),navigation.page)}
            visible(summary)
            capture("confirmed")
            mark("finished")
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(NativeGradeBulkSaveRetryTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native bulk grade phase=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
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
