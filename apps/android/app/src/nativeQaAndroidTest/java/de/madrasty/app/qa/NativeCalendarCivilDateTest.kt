package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.content.res.Configuration
import android.graphics.Bitmap
import android.icu.text.DateFormat
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.espresso.Espresso
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.formatSchoolDate
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.Date
import java.util.Locale

class NativeCalendarCivilDateTest {
    @get:Rule val compose=createComposeRule()
    @Test fun uiT1004NativeCalendarCivilDateKeepsLeapAndYearAcrossLocale(){
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val scope=fixture.getJSONObject("civilCalendar")
        val yearId=scope.getString("yearId")
        val classId=scope.getString("classId")
        val start="2023-12-01"
        val end="2024-04-01"
        val leap="2024-02-29"
        val settingsPath="/school/settings"
        val yearsPath="/school/years"
        val daysPath=yearsPath+"/"+yearId+"/days"
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        val language=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        inst.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun api(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).get("data")}
        fun text(value:String)=hasText(value,substring=false)
        fun button(value:String)=hasClickAction() and text(value)
        fun unique(m:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            return compose.onNode(m)
        }
        fun shown(m:SemanticsMatcher):SemanticsNodeInteraction{
            val node=unique(m)
            if(!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun tap(m:SemanticsMatcher)=shown(m).assertIsEnabled().performTouchInput{click()}
        fun capture(stage:String){
            compose.waitForIdle()
            inst.waitForIdleSync()
            val image=requireNotNull(inst.uiAutomation.takeScreenshot())
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"civil-calendar-"+stage+".png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            try{
                requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(image.compress(Bitmap.CompressFormat.PNG,100,it))}
                resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
            }finally{image.recycle()}
        }
        var phase="setup"
        try{
            compose.setContent{InterfaceLanguageProvider(language.value,{}){
                SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}
            }}
            inst.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val settings=api(settingsPath) as JSONObject
            val years=api(yearsPath) as JSONArray
            val days=api(daysPath) as JSONArray
            val baseline=years.getJSONObject(0)
            assertEquals("Europe/Berlin",settings.getString("timezone"))
            assertEquals(1,years.length())
            assertEquals(yearId,baseline.getString("id"))
            assertEquals(start,baseline.getString("startsOn"))
            assertEquals(end,baseline.getString("endsExclusive"))
            assertEquals("[1,2,3,4,5]",baseline.getJSONArray("teachingWeekdays").toString())
            assertEquals(1,days.length())
            assertEquals(leap,days.getJSONObject(0).getString("schoolDate"))
            assertFalse(days.getJSONObject(0).getBoolean("teaching"))
            val reason=days.getJSONObject(0).getString("reason")
            assertEquals("QA signed leap-day exception",reason)
            fun unchanged(){
                assertTrue(settings.toString()==api(settingsPath).toString())
                assertTrue(years.toString()==api(yearsPath).toString())
                assertTrue(days.toString()==api(daysPath).toString())
                compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            }
            for(lang in listOf("de","ar")){
                compose.runOnIdle{language.value=lang}
                val locale=Locale.forLanguageTag(lang)
                val localized=context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(locale)})
                fun label(res:Int)=localized.getString(res)
                fun material(name:String):String{
                    val identifier=localized.resources.getIdentifier("m3c_date_picker_"+name,"string",context.packageName)
                    assertTrue("Expected published Material date picker resource $name",identifier!=0)
                    return localized.getString(identifier)
                }
                val adminTab=button(label(R.string.nav_admin)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
                if(nav.tab!=SchoolTab.More)tap(adminTab)
                phase="$lang-actual-calendar-inline"
                tap(button(label(R.string.school_calendar)))
                compose.waitUntil(20_000){nav.page==WorkspacePage.Calendar}
                tap(hasClickAction() and hasContentDescription(label(R.string.school_year_options),substring=false))
                tap(button(formatSchoolDate(start,locale)+" – "+formatSchoolDate(LocalDate.parse(end).minusDays(1).toString(),locale)))
                tap(button(label(R.string.school_edit_year)))
                val editable=hasSetTextAction()
                unique(editable and text(label(R.string.school_start))).assertTextContains(start,substring=false)
                unique(editable and text(label(R.string.school_end))).assertTextContains(LocalDate.parse(end).minusDays(1).toString(),substring=false)
                val names=listOf(R.string.school_week_1,R.string.school_week_2,R.string.school_week_3,R.string.school_week_4,
                    R.string.school_week_5,R.string.school_week_6,R.string.school_week_7)
                names.forEachIndexed{index,id->
                    val row=unique(text(label(id)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.ToggleableState))
                    if(index<5)row.assertIsOn() else row.assertIsOff()
                }
                tap(button(label(R.string.cancel)))
                tap(button(leap+" · "+label(R.string.school_cancelled)))
                shown(editable and text(label(R.string.school_day))).assertTextContains(leap,substring=false)
                unique(editable and text(label(R.string.school_reason))).assertTextContains(reason,substring=false)
                capture(lang+"-calendar-leap")
                unchanged()
                Espresso.pressBack()
                compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
                phase="$lang-actual-timetable-picker"
                tap(button(label(R.string.timetable_title)))
                compose.waitUntil(20_000){nav.page is WorkspacePage.Timetable}
                val className=scope.getString(if(lang=="de")"nameDe" else "nameAr")
                tap(button(isolate(scope.getString("code"))+" · "+isolate(className)+" ›"))
                val weekPath="/school/timetable?classId="+classId
                val initial=api(weekPath) as JSONObject
                assertEquals("Europe/Berlin",initial.getString("timezone"))
                val initialMonth=YearMonth.from(LocalDate.parse(initial.getString("weekOf")))
                val field=button(label(R.string.timetable_date))
                tap(field)
                val inDialog=hasAnyAncestor(isDialog())
                fun formatter(skeleton:String)=DateFormat.getInstanceForSkeleton(skeleton,locale).apply{
                    timeZone=android.icu.util.TimeZone.getTimeZone("UTC")
                }
                val monthFormat=formatter("yMMMM")
                val full=formatter("yMMMMEEEEd")
                fun utc(value:LocalDate)=Date(value.atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli())
                fun modelMonth(m:YearMonth)=monthFormat.format(utc(m.atDay(1)))
                fun monthReady(m:YearMonth){
                    compose.waitUntil(10_000){compose.onAllNodes(text(modelMonth(m)) and inDialog).fetchSemanticsNodes().isNotEmpty()}
                }
                val prev=hasContentDescription(material("switch_to_previous_month"),substring=false) and hasClickAction() and inDialog
                val next=hasContentDescription(material("switch_to_next_month"),substring=false) and hasClickAction() and inDialog
                var month=initialMonth
                val december=YearMonth.of(2023,12)
                assertTrue(kotlin.math.abs(ChronoUnit.MONTHS.between(month,december))<=60)
                monthReady(month)
                while(month!=december){
                    val backward=month>december
                    tap(if(backward)prev else next)
                    month=if(backward)month.minusMonths(1) else month.plusMonths(1)
                    monthReady(month)
                }
                capture(lang+"-december")
                tap(next);monthReady(YearMonth.of(2024,1))
                capture(lang+"-january")
                tap(prev);monthReady(december)
                tap(next);monthReady(YearMonth.of(2024,1))
                tap(next);monthReady(YearMonth.of(2024,2))
                phase="$lang-exact-material-leap-day"
                val selected=LocalDate.parse(leap)
                // Material3 Day publishes the full localized civil date in
                // merged Text semantics on its actual clickable day surface.
                val dayButton=text(full.format(utc(selected))) and hasClickAction() and inDialog and
                    SemanticsMatcher.expectValue(SemanticsProperties.Role,androidx.compose.ui.semantics.Role.Button)
                tap(dayButton)
                capture(lang+"-february")
                phase="$lang-confirm-selected-leap-day"
                tap(button(label(R.string.choose)) and inDialog)
                compose.waitUntil(20_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
                shown(field).assertTextContains(formatSchoolDate(leap,locale),substring=false)
                val actual=api("/school/timetable?weekOf="+leap+"&classId="+classId) as JSONObject
                assertEquals("2024-02-26",actual.getString("weekOf"))
                assertEquals("Europe/Berlin",actual.getString("timezone"))
                val dates=actual.getJSONArray("days")
                assertEquals(7,dates.length())
                (0..6).forEach{index->
                    val entry=dates.getJSONObject(index)
                    assertEquals(LocalDate.parse("2024-02-26").plusDays(index.toLong()).toString(),entry.getString("date"))
                    assertEquals(index<5&&index!=3,entry.getBoolean("teaching"))
                }
                capture(lang+"-selected")
                unchanged()
                Espresso.pressBack()
                compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
            }
        }catch(failure:Throwable){
            val where=failure.stackTrace.firstOrNull{it.className.startsWith(NativeCalendarCivilDateTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native Calendar civil stage=$phase sourceLine=$where type="+failure.javaClass.simpleName)
            throw failure
        }finally{inst.runOnMainSync{store.clear()}}
    }
}
