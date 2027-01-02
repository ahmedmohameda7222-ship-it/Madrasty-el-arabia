package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import android.provider.MediaStore
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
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
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeHomeworkCreateRetryTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private data class ImeWitness(val shownRoots:Int,val focusedRoots:Int,val insetOwners:Int,val visible:Boolean?,val bottomPx:Int)
    private fun imeWitness():ImeWitness{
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
    private fun hideOwnedIme(){
        instrumentation.runOnMainSync{
            WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.isShown&&it.hasWindowFocus()}
                .forEach{it.windowInsetsController?.hide(WindowInsets.Type.ime())}
        }
    }
    private fun activeWindowKind():String{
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
    private fun appOwnsActiveWindow():Boolean=imeWitness().focusedRoots>0&&activeWindowKind()=="app"
    private fun imeLog(stage:String,witness:ImeWitness=imeWitness()){
        android.util.Log.e("MadrastyNativeQA","homework-create-ime stage=$stage shown=${witness.shownRoots} focused=${witness.focusedRoots} owners=${witness.insetOwners} visible=${witness.visible} bottomPx=${witness.bottomPx} active=${activeWindowKind()}")
    }

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){appOwnsActiveWindow()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        if(!appOwnsActiveWindow()){
            bitmap.recycle()
            error("Unexpected external window obscured Native Homework capture")
        }
        persistCapture(stage,bitmap)
    }
    private fun persistCapture(stage:String,bitmap:Bitmap){
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"teacher-de-homework-create-retry-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0504NativeHomeworkSaveKeepsDraftAndRetriesOneConfirmedCreate(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("homework-create-retry",args.getString("homeworkCreateRetryGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("teacher")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
        val binding=fixture.getJSONObject("homeworkCreateRetry")
        val offering=binding.getString("offering").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val day=LocalDate.parse(binding.getString("day"))
        val title="Synthetische Hausaufgabe zur Wiederholung"
        val body="Isolierte Aufgabenstellung für den bestätigten Android Schreibvorgang."
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun marker(stage:String)=context.filesDir.resolve("native-qa-homework-create-"+stage)
        fun mark(stage:String){check(marker(stage).createNewFile())}
        var startedAt=0L
        fun timing(label:String){android.util.Log.e("MadrastyNativeQA","homework-create-clock stage=$label elapsedMs="+(SystemClock.elapsedRealtime()-startedAt))}
        fun ready(stage:String){
            val deadline=SystemClock.elapsedRealtime()+20_000
            while(!marker(stage).isFile&&SystemClock.elapsedRealtime()<deadline)Thread.sleep(25)
            assertTrue("Missing exact host marker $stage",marker(stage).isFile)
            timing(stage)
        }
        fun named(text:String)=hasText(text,substring=false)
        fun exact(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(15_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun button(text:String)=named(text) and hasClickAction()
        fun tap(match:SemanticsMatcher)=shown(match).assertIsEnabled().performTouchInput{click()}
        fun field(text:String)=named(text) and hasSetTextAction()
        // While the real form is disabled, Compose need not expose SetText or
        // Click actions. Identify the same exact label and value semantics.
        fun pendingField(text:String)=named(text) and SemanticsMatcher.keyIsDefined(SemanticsProperties.EditableText) and isNotEnabled()
        fun pendingDate(text:String)=named(text) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button) and isNotEnabled()
        fun step(name:String,block:()->Unit){
            try{block()}catch(error:Throwable){
                android.util.Log.e("MadrastyNativeQA","Native Homework create stage="+name+" failure="+error.javaClass.simpleName)
                throw error
            }
        }
        val display=day.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.GERMAN))
        fun selectDate(label:String){
            tap(button(label))
            val inPicker=hasAnyAncestor(isDialog())
            val textMode=inPicker and hasClickAction() and
                hasContentDescription("In den Texteingabemodus wechseln",substring=false)
            exact(textMode).assertIsDisplayed().assertIsEnabled().performClick()
            val entry=exact(inPicker and hasSetTextAction() and isEnabled()).assertIsDisplayed()
            // Material shows its own locale-aware delimiters; send only the
            // original exact day/month/year through the real keyboard editor.
            val digits=day.format(DateTimeFormatter.ofPattern("ddMMyyyy",Locale.ROOT))
            entry.performTextReplacement(digits)
            val choose=inPicker and button("Auswählen")
            compose.waitUntil(10_000){compose.onAllNodes(choose and isEnabled()).fetchSemanticsNodes().size==1}
            exact(choose).assertIsDisplayed().assertIsEnabled().performClick()
            compose.waitUntil(10_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
            shown(button(label)).assertTextContains(display,substring=true)
        }
        val saveLabel=named("Hausaufgabe speichern")
        val save=saveLabel and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
        val success=named("Gespeichert")
        val genericError=named("Daten konnten nicht geladen werden")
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
            assertEquals(Persona.Teacher,actor.persona)
            val scope=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/academics/offerings")).getJSONArray("data")
            }
            val exactCourse=(0 until scope.length()).map(scope::getJSONObject).single{it.getString("id")==offering}
            assertTrue(exactCourse.getBoolean("canPlan"))
            val subjectName=exactCourse.optString("subjectNameDe").takeIf{it.isNotBlank()}?:runBlocking(Dispatchers.Main.immediate){
                val subjects=JSONObject(model.schoolRequest("/academics/subjects?limit=100")).getJSONArray("data")
                (0 until subjects.length()).map(subjects::getJSONObject).single{it.getString("id")==exactCourse.getString("subjectId")}.getString("nameDe")
            }
            // Verify the exact course identity plus its visible class, subject and year,
            // not simply the first class label shared by several subject offerings.
            val course=hasClickAction() and hasText(exactCourse.getString("classNameDe"),substring=true) and
                hasText(exactCourse.getString("classCode"),substring=true) and hasText(subjectName,substring=true) and
                hasText(exactCourse.getString("yearStart"),substring=true) and hasText(exactCourse.getString("yearEnd"),substring=true) and
                SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
            fun draftHeld(scroll:Boolean=true){
                fun resolve(m:SemanticsMatcher)=if(scroll)shown(m)else exact(m)
                resolve(field("Titel der Hausaufgabe")).assertTextContains(title,substring=false)
                resolve(field("Aufgabenstellung")).assertTextContains(body,substring=false)
                resolve(button("Aufgegeben am")).assertTextContains(display,substring=true)
                resolve(button("Fällig am")).assertTextContains(display,substring=true)
                compose.onAllNodes(success).assertCountEquals(0)
                compose.runOnIdle{
                    assertEquals(WorkspacePage.Homework(),nav.page)
                    assertEquals(actor,model.session?.actor)
                }
            }
            fun prepareHomeworkTouch(){
                // Align the actual save footer, cancel a pending app-owned IME
                // request, then verify the real focused window and zero-inset
                // geometry through a stable interval before arming the hold.
                try{
                    shown(save).assertIsEnabled()
                    compose.waitUntil(10_000){imeWitness().visible!=null}
                    imeLog("before-hide")
                    hideOwnedIme()
                    shown(save).assertIsEnabled()
                    var last:androidx.compose.ui.geometry.Rect?=null
                    var since=0L
                    compose.waitUntil(10_000){
                        val bounds=compose.onAllNodes(save and isEnabled()).fetchSemanticsNodes().singleOrNull()?.boundsInWindow
                        val witness=imeWitness()
                        if(witness.visible==true||witness.bottomPx>0)hideOwnedIme()
                        val ready=witness.visible==false&&witness.bottomPx==0&&appOwnsActiveWindow()&&bounds!=null&&bounds.width>0f&&bounds.height>0f&&compose.onNode(save).isDisplayed()
                        if(!ready){last=null;false}else{
                            if(last!=bounds){last=bounds;since=SystemClock.elapsedRealtime()}
                            SystemClock.elapsedRealtime()-since>=450
                        }
                    }
                    imeLog("settled-before-arm")
                }catch(problem:Throwable){imeLog("blocked-before-arm");throw problem}
                draftHeld(scroll=false)
                exact(save).assertIsDisplayed().assertIsEnabled()
            }
            fun touchHomework(){
                startedAt=SystemClock.elapsedRealtime()
                timing("before-touch")
                compose.onNode(save and isEnabled()).performTouchInput{click()}
                timing("after-touch")
            }
            fun checkPending():SemanticsNodeInteraction{
                timing("before-pending-check")
                val action=compose.onNode(save)
                action.assertIsDisplayed()
                val nodes=compose.onAllNodes(SemanticsMatcher("actual merged homework editor semantics"){true}).fetchSemanticsNodes()
                fun unique(matcher:SemanticsMatcher)=nodes.single{matcher.matches(it)}
                val saveNode=unique(save)
                assertTrue("Actual homework save action must be disabled",isNotEnabled().matches(saveNode))
                assertEquals("Wird gespeichert",saveNode.config[SemanticsProperties.StateDescription])
                timing("disabled-busy-confirmed")
                // Same exact mounted form assertions, one coherent UI snapshot.
                assertEquals(androidx.compose.ui.text.AnnotatedString(title),unique(pendingField("Titel der Hausaufgabe")).config[SemanticsProperties.EditableText])
                assertEquals(androidx.compose.ui.text.AnnotatedString(body),unique(pendingField("Aufgabenstellung")).config[SemanticsProperties.EditableText])
                assertTrue(hasText(display,substring=true).matches(unique(pendingDate("Aufgegeben am"))))
                assertTrue(hasText(display,substring=true).matches(unique(pendingDate("Fällig am"))))
                assertEquals(0,nodes.count{success.matches(it)})
                instrumentation.runOnMainSync{
                    assertEquals(WorkspacePage.Homework(),nav.page)
                    assertEquals(actor,model.session?.actor)
                }
                return action
            }
            fun repeatWhileDisabled(){
                val disabled=checkPending()
                // Real hit on the actual disabled button, not a semantics click.
                disabled.performTouchInput{click()}
                checkPending()
            }
            fun captureHeld(stage:String,release:()->Unit){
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
            step("actual-homework-editor"){
                tap(button("Mehr") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
                compose.waitUntil(15_000){nav.tab==SchoolTab.More}
                tap(button("Hausaufgaben"))
                compose.waitUntil(15_000){nav.page==WorkspacePage.Homework()}
                // The native scope rows are in the real modal sheet, not in the
                // underlying screen (which shows the current scope caption).
                tap(button("Auswahl ändern"))
                shown(course).assertIsEnabled().performTouchInput{click()}
                shown(hasTestTag("homework-selected-course-$offering")).assertIsDisplayed()
                tap(button("Auswahl ändern"))
                shown(course).assertIsSelected().performTouchInput{click()}
                shown(hasTestTag("homework-selected-course-$offering")).assertIsDisplayed()
                tap(button("Hausaufgabe anlegen"))
                shown(field("Titel der Hausaufgabe")).performTextReplacement(title)
                shown(field("Aufgabenstellung")).performTextReplacement(body)
                tap(hasClickAction() and hasText("Ausgabe planen",substring=true))
                selectDate("Aufgegeben am")
                selectDate("Fällig am")
                draftHeld()
                shown(save).assertIsEnabled()
            }
            step("first-held-does-not-create"){
                prepareHomeworkTouch()
                touchHomework()
                ready("held")
                repeatWhileDisabled()
                captureHeld("held"){mark("reject")}
            }
            step("rejection-retains-form"){
                shown(genericError)
                draftHeld()
                shown(save).assertIsEnabled()
                capture("rejected")
            }
            step("retry-then-authoritative-held-201"){
                prepareHomeworkTouch()
                touchHomework()
                ready("retry-held")
                repeatWhileDisabled()
                mark("submit")
                ready("authoritative")
                repeatWhileDisabled()
                mark("deliver")
            }
            step("after-delivery-real-saved-detail"){
                shown(success)
                shown(named(de.madrasty.app.ui.isolate(title)))
                shown(named(de.madrasty.app.ui.isolate(body)))
                compose.onAllNodes(field("Titel der Hausaufgabe")).assertCountEquals(0)
                mark("finished")
                capture("confirmed")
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
