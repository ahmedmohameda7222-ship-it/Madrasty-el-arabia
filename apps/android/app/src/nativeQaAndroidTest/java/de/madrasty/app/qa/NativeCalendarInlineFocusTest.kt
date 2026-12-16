package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.KeyEvent
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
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
import de.madrasty.app.ui.formatSchoolDate
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeCalendarInlineFocusTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(locale:String, failureFrame:Boolean=false){
        if(!failureFrame) {
            compose.waitForIdle()
            instrumentation.waitForIdleSync()
        }
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,
                if(failureFrame)"calendar-inline-diagnostic-$locale.png" else "admin-$locale-calendar-weekdays-inline-focused.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0701_nativeCalendarWeekdaysUseInlineFocusAndReturnToAuthorizedCaller(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val locale=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun years():List<JSONObject>{
            val response=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/school/years")).getJSONArray("data")}
            return (0 until response.length()).map(response::getJSONObject)
        }
        fun resolve(match:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(match,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(match,useUnmergedTree=unmerged)
        }
        fun click(match:SemanticsMatcher,scroll:Boolean=false){
            val target=resolve(match)
            if(scroll)target.performScrollTo()
            target.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun clickable(label:String)=hasClickAction() and hasText(label,substring=false)
        val days=listOf(R.string.school_week_1,R.string.school_week_2,R.string.school_week_3,
            R.string.school_week_4,R.string.school_week_5,R.string.school_week_6,R.string.school_week_7)
        fun backFromInlineCalendar(){
            // A hardware Tab traversal may have passed a date field. Verify
            // the platform keyboard is not the recipient of the app Back.
            if(android.os.Build.VERSION.SDK_INT>=30){
                compose.waitUntil(15_000){
                    var ready=false
                    instrumentation.runOnMainSync{
                        val ime=android.view.WindowInsets.Type.ime()
                        val windows=android.view.inspector.WindowInspector.getGlobalWindowViews()
                            .filter{it.hasWindowFocus()&&it.rootWindowInsets!=null}
                        ready=windows.isNotEmpty()&&windows.none{it.rootWindowInsets?.isVisible(ime)==true}
                        if(!ready)windows.forEach{it.windowInsetsController?.hide(ime)}
                    }
                    ready
                }
            }
            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        }
        var phase="mount"
        var tabCount=0
        var verifiedWeekdayCount=0
        var localeId="de"
        var canCaptureFailure=false
        try{
            compose.setContent{
                // Change only the test's interface language between actual
                // localized workspace visits, not the actor or school scope.
                key(locale.value){
                    InterfaceLanguageProvider(locale.value,{}){
                        SchoolTheme(darkMode=false){
                            Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}
                        }
                    }
                }
            }
            phase="sign-in"
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            phase="baseline"
            val baseline=years().single{it.optString("state")=="active"}
            val year=baseline.getString("id")
            fun assertAuthority(){
                val actual=years().single{it.getString("id")==year}
                assertEquals(baseline.getInt("revision"),actual.getInt("revision"))
                assertEquals(baseline.getJSONArray("teachingWeekdays").toString(),actual.getJSONArray("teachingWeekdays").toString())
            }
            val authoritativeDays=baseline.getJSONArray("teachingWeekdays").let{array->
                (0 until array.length()).map{array.getInt(it)}.toSet()
            }
            val completedLocales=mutableListOf<String>()
            val inlineWeekdayCounts=mutableListOf<Int>()
            var unchangedDirtyBack=0
            for(lang in listOf("de","ar")){
                localeId=lang
                phase="$lang-select-admin"
                tabCount=0
                compose.runOnIdle{locale.value=lang}
                val language=Locale.forLanguageTag(lang)
                val localized=context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{setLocale(language)})
                fun label(res:Int)=localized.getString(res)
                val adminTab=clickable(label(R.string.nav_admin)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
                val opener=clickable(label(R.string.school_calendar))
                if(nav.tab!=SchoolTab.More)click(adminTab)
                fun caller(){
                    phase="$lang-authorized-caller"
                    compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
                    resolve(adminTab).assertIsSelected()
                    resolve(opener).performScrollTo().assertIsDisplayed()
                    compose.runOnIdle{assertEquals(actor,model.session?.actor)}
                }
                fun open(){
                    phase="$lang-open-calendar"
                    click(opener,scroll=true)
                    compose.waitUntil(25_000){nav.page==WorkspacePage.Calendar}
                    canCaptureFailure=true
                    compose.onNodeWithText(label(R.string.school_calendar),substring=false).assertExists()
                    resolve(clickable(label(R.string.back))).assertIsDisplayed().assertHeightIsAtLeast(48.dp)
                    val period="${formatSchoolDate(baseline.getString("startsOn"),language)} – ${formatSchoolDate(baseline.getString("endsExclusive"),language)}"
                    phase="$lang-expand-authoritative-year"
                    click(clickable(period),scroll=true)
                    phase="$lang-visible-inline-weekdays"
                    resolve(hasText(label(R.string.school_weekdays),substring=false)).performScrollTo().assertIsDisplayed()
                    compose.onAllNodes(isDialog()).assertCountEquals(0)
                }
                val role=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Checkbox)
                fun weekday(index:Int)=role and hasText(label(days[index]),substring=false) and hasClickAction()
                fun verifyWeekdays(){
                    verifiedWeekdayCount=0
                    for(index in days.indices){
                        phase="$lang-authoritative-weekday-${index+1}"
                        val checkbox=resolve(weekday(index)).assertHeightIsAtLeast(48.dp)
                        if(index+1 in authoritativeDays)checkbox.assertIsOn() else checkbox.assertIsOff()
                        verifiedWeekdayCount++
                    }
                }
                caller()
                open()
                verifyWeekdays()
                phase="$lang-reveal-monday"
                val monday=resolve(weekday(0))
                monday.performScrollTo().assertIsDisplayed()
                phase="$lang-calendar-input-owner"
                fun calendarInputOwner():Boolean{
                    var owned=false
                    instrumentation.runOnMainSync{
                        owned=android.view.inspector.WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()&&it.isShown}
                    }
                    return owned
                }
                assertTrue("Android Calendar must own focus; system interruptions do not exercise the app",calendarInputOwner())
                phase="$lang-keyboard-monday"
                var tabs=0
                while(compose.onAllNodes(weekday(0) and isFocused()).fetchSemanticsNodes().isEmpty()&&tabs<36){
                    instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                    compose.waitForIdle()
                    tabs++
                    tabCount=tabs
                }
                monday.assertIsFocused()
                phase="$lang-keyboard-tuesday"
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                resolve(weekday(1)).assertIsFocused().assertIsDisplayed()
                phase="$lang-capture-weekday"
                capture(lang)
                phase="$lang-stage-dirty-weekday"
                monday.performScrollTo().assertIsDisplayed().performTouchInput{click()}
                if(1 in authoritativeDays)monday.assertIsOff() else monday.assertIsOn()
                assertAuthority()
                phase="$lang-dirty-back-keep"
                val focusedWeekdayBeforeDiscard=days.indices.firstOrNull{
                    compose.onAllNodes(weekday(it) and isFocused()).fetchSemanticsNodes().size==1
                }
                backFromInlineCalendar()
                val keep=clickable(label(R.string.publish_keep_editing))
                val discard=clickable(label(R.string.publish_discard_changes))
                resolve(keep).assertIsDisplayed().assertIsFocused()
                compose.onAllNodes(isDialog()).assertCountEquals(1)
                click(keep)
                compose.onAllNodes(isDialog()).assertCountEquals(0)
                compose.runOnIdle{assertEquals(WorkspacePage.Calendar,nav.page)}
                focusedWeekdayBeforeDiscard?.let{resolve(weekday(it) and isFocused()).assertIsFocused().assertIsDisplayed()}
                val retained=resolve(weekday(0)).performScrollTo().assertIsDisplayed()
                if(1 in authoritativeDays)retained.assertIsOff() else retained.assertIsOn()
                assertAuthority()

                phase="$lang-dirty-visible-back-discard"
                click(hasTestTag("calendar-screen-back"),scroll=true)
                resolve(keep).assertIsDisplayed().assertIsFocused()
                click(discard)
                caller()
                assertAuthority()
                unchangedDirtyBack++
                open()
                verifyWeekdays()
                phase="$lang-system-back"
                backFromInlineCalendar()
                caller()

                // The existing touch/dirty path exercises caller identity and
                // authorized state. This separate keyboard pass proves native
                // focus restoration, without an app/test focus request or
                // corrective scroll after Back.
                fun tabTo(target:SemanticsMatcher):SemanticsNodeInteraction {
                    var steps=0
                    fun isTargetFocused()=compose.onAllNodes(target and isFocused()).fetchSemanticsNodes().size==1
                    while(!isTargetFocused()&&steps<60){
                        instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                        compose.waitForIdle()
                        steps++
                        tabCount=steps
                    }
                    return resolve(target).assertIsDisplayed().assertIsFocused()
                }
                tabCount=0
                phase="$lang-keyboard-focus-opener"
                tabTo(opener)
                phase="$lang-keyboard-open-calendar"
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Calendar}
                val keyboardPeriod="${formatSchoolDate(baseline.getString("startsOn"),language)} – ${formatSchoolDate(baseline.getString("endsExclusive"),language)}"
                phase="$lang-keyboard-focus-authorized-year"
                tabTo(clickable(keyboardPeriod))
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
                phase="$lang-keyboard-focus-inline-weekdays"
                resolve(hasText(label(R.string.school_weekdays),substring=false)).assertExists()
                compose.onAllNodes(isDialog()).assertCountEquals(0)
                verifyWeekdays()
                phase="$lang-keyboard-focus-inline-monday"
                tabTo(weekday(0))
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                resolve(weekday(1)).assertIsDisplayed().assertIsFocused()
                phase="$lang-keyboard-ime-recipient"
                fun calendarImeVisible():Boolean{
                    if(android.os.Build.VERSION.SDK_INT<30)return false
                    var visible=false
                    instrumentation.runOnMainSync{
                        val ime=android.view.WindowInsets.Type.ime()
                        val focusedWindows=android.view.inspector.WindowInspector.getGlobalWindowViews()
                            .filter{it.hasWindowFocus()&&it.rootWindowInsets!=null}
                        assertTrue("Android Calendar must own its window, not a system dialog",focusedWindows.isNotEmpty())
                        visible=focusedWindows.any{it.rootWindowInsets?.isVisible(ime)==true}
                    }
                    return visible
                }
                if(calendarImeVisible()){
                    // Exercise the real OS recipient once; never force-hide the
                    // keyboard or let a keyboard Back count as navigation.
                    instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                    compose.waitUntil(7_500){!calendarImeVisible()}
                    compose.runOnIdle{assertEquals(WorkspacePage.Calendar,nav.page)}
                    resolve(weekday(1)).assertIsDisplayed().assertIsFocused()
                }
                phase="$lang-keyboard-back"
                assertFalse("The app Back must not be sent to a still-visible IME",calendarImeVisible())
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                phase="$lang-natural-opener-after-back"
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
                resolve(adminTab).assertIsSelected()
                resolve(opener).assertIsDisplayed().assertIsFocused()
                compose.runOnIdle{assertEquals(actor,model.session?.actor)}
                assertAuthority()
                completedLocales.add(lang)
                inlineWeekdayCounts.add(verifiedWeekdayCount)
            }
            context.filesDir.resolve("native-qa-calendar-inline-focus-witness").writeText(JSONObject()
                .put("caseId","UI-T07-01").put("fixture","isolated-calendar-year-admin")
                .put("locales",org.json.JSONArray(completedLocales))
                .put("inlineWeekdayCounts",org.json.JSONArray(inlineWeekdayCounts))
                .put("naturalKeyboardBackReturns",completedLocales.size).put("unchangedDirtyBack",unchangedDirtyBack)
                .put("sameAuthorizedCaller",true).put("sameYearRevision",true).toString())
        }catch(failure:Throwable){
            // Restrict output to test code location, exception type, and QA
            // stage counts; never emit the exception message or semantics tree.
            val location=failure.stackTrace.firstOrNull{
                it.className==NativeCalendarInlineFocusTest::class.java.name ||
                    it.className.startsWith(NativeCalendarInlineFocusTest::class.java.name+"$")
            }?.lineNumber ?: -1
            val failureType=failure.javaClass.simpleName.take(64).ifEmpty{"Throwable"}
            val captureStatus=if(canCaptureFailure&&model.session!=null)
                runCatching{capture(localeId,failureFrame=true)}.isSuccess.toString() else "not-attempted"
            android.util.Log.e("MadrastyNativeQA",
                "Calendar inline check failed: phase=$phase sourceLine=$location type=$failureType tabs=$tabCount weekdays=$verifiedWeekdayCount frame=$captureStatus")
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
